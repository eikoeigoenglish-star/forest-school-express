"""Phase 4F-7.1 browser QA: Smoke Polish (mystery_red / mystery_green only).
Usage: python3 tests/qa/qa_phase4f7_1_smoke_browser.py <url> <out_dir> [before=<phase4f7_url>] [chrome=/usr/bin/google-chrome]
  scenes: train 12:30 (Rin mystery_red), train 18:30 + ship 18:30 (Rin mystery_green), ship 12:30 (mystery_red)
  views : close / normal (seat-row distance) / far (other end of the lounge)
  visibility: same frame, plume on vs off -> count of strongly red / green pixels added (and with the Phase 4F-7 smoke for comparison)
  height: world top of the visible plume vs table / Rin's chest-shoulder
  non-target: breakfast / lunch / dinner / banana slots have no smoke
  perf: same-frame draw calls / triangles with smoke on vs off (after) and old smoke on vs off (before)
  runtime errors / NaN / Infinity
Writes <out_dir>/phase4f7_1_smoke_qa.json + screenshots. Nothing here changes production code."""
import asyncio, sys, json, os
from playwright.async_api import async_playwright

URL, OUT = sys.argv[1], sys.argv[2]
OPT = dict(a.split('=', 1) for a in sys.argv[3:] if '=' in a)
BEFORE = OPT.get('before')
CHROME = OPT.get('chrome', '/usr/bin/google-chrome')
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
os.makedirs(OUT, exist_ok=True)
R = {'scenes': {}, 'nonTarget': {}, 'perf': {}, 'errors': [], 'failures': [], 'nan': 0, 'infinity': 0}
def save(): json.dump(R, open(f'{OUT}/phase4f7_1_smoke_qa.json', 'w'), ensure_ascii=False, indent=1)
def log(*a): print(*a, flush=True)
def expect(tag, cond, msg=''):
    if not cond:
        R['failures'].append(f'{tag}: {msg}'); log('  FAIL', tag, msg)

SCENES = [
    # tag, kind, query, color, views {name: (cam, look)}
    ('train_1230_red', 'train', '?date=2027-01-03&km=100&timeMode=day&time=1230&debug=1', 'red',
     {'close': ((18.75, 1.35, 2.15), (20.3, 0.85, 2.15)), 'normal': ((17.3, 1.6, 2.0), (20.3, 0.95, 2.3)), 'far': ((14.6, 1.65, 1.9), (20.3, 0.95, 2.3))}),
    ('train_1830_green', 'train', '?date=2027-01-03&km=100&timeMode=day&time=1830&debug=1', 'green',
     {'normal': ((17.3, 1.6, 2.0), (20.3, 0.95, 2.3)), 'far': ((14.6, 1.65, 1.9), (20.3, 0.95, 2.3))}),
    ('ship_1830_green', 'ship', '?date=2027-02-01&km=1500&timeMode=day&time=1830&debug=1', 'green',
     {'close': ((11.95, 1.45, 4.5), (11.95, 0.75, 6.35)), 'normal': ((11.0, 1.6, 3.3), (11.95, 0.8, 6.35)), 'far': ((9.4, 1.65, 2.2), (11.95, 0.8, 6.35))}),
    ('ship_1230_red', 'ship', '?date=2027-02-01&km=1500&timeMode=day&time=1230&debug=1', 'red',
     {'normal': ((11.0, 1.6, 3.3), (11.95, 0.8, 6.35)), 'far': ((9.4, 1.65, 2.2), (11.95, 0.8, 6.35))}),
]

async def load(ctx, base, q, errs=True):
    pg = await ctx.new_page()
    if errs:
        pg.on('pageerror', lambda e: R['errors'].append(f'pageerror {e}'))
        pg.on('console', lambda m: m.type == 'error' and 'Failed to load resource' not in m.text and 'ERR_' not in m.text and R['errors'].append(f'console {m.text[:400]}'))
    await pg.goto(base + q)
    await pg.wait_for_function("document.getElementById('loading')?.classList.contains('is-done') && window.DHT && window.DHT.journeyState", timeout=240000)
    return pg

async def enter(pg, kind):
    await pg.evaluate(f"(async () => {{ const b = window.DHT.boarding; b.openDialog('{kind}'); await b.board(); }})()")
    await pg.wait_for_function("window.DHT.boarding.state === 'room'", timeout=120000)
    await pg.wait_for_function("Object.values(window.DHT.interior.characters).every(c => !c.isPlaceholder || c.unplaced)", timeout=240000)
    await pg.wait_for_timeout(500)

POSE = """([cam, look]) => { const I = window.DHT.interior; I.jumpTo('lounge'); I._freeze = true;
  I.camera.position.set(...cam); I.camera.lookAt(...look); I._visKey = null; I.update(0); }"""

# 同じフレームで煙 on / off → 強い赤 or 緑のピクセルの増分（canvas 全体）。draw calls / triangles も
MEASURE = """([color]) => { const I = window.DHT.interior, gl = I.renderer.getContext();
  const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, px = new Uint8Array(W * H * 4);
  const plumes = []; for (const s of I.meals.slots.values()) if (s.type && s.type.startsWith('mystery')) for (const p of Object.values(s.smoke)) plumes.push(p);
  const objs = plumes.flatMap((p) => p.group.children.length ? p.group.children : [p.group]);
  const hit = (r, g, b) => color === 'red' ? (r > 150 && r > g * 1.7 && r > b * 1.7) : (g > 120 && g > r * 1.25 && g > b * 1.6);
  const shot = () => { I.render(); const i = I.renderer.info.render; const calls = i.calls, tris = i.triangles;
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px); let n = 0; for (let k = 0; k < px.length; k += 4) if (hit(px[k], px[k + 1], px[k + 2])) n++; return { n, calls, tris }; };
  const on = shot(); const prev = objs.map((o) => o.visible); objs.forEach((o) => (o.visible = false)); const off = shot(); objs.forEach((o, k) => (o.visible = prev[k]));
  return { plumes: plumes.length, onPixels: on.n, offPixels: off.n, addedPixels: on.n - off.n, addedPct: +((on.n - off.n) / (W * H) * 100).toFixed(2), deltaCalls: on.calls - off.calls, deltaTris: on.tris - off.tris }; }"""

# 煙柱の世界の高さ（見えている puff）と、リンさんの胸〜肩・机の高さ。NaN / Infinity
HEIGHT = """() => { const I = window.DHT.interior; let out = null;
  for (const s of I.meals.slots.values()) { if (!s.type?.startsWith('mystery')) continue; const p = Object.values(s.smoke).find((x) => x.group.visible);
    const tops = [], bad = []; for (let i = 0; i < 240; i++) { I.meals.update(1 / 30); for (const q of p.particles) { for (const v of [q.x, q.y, q.z, q.size, q.alpha]) if (!Number.isFinite(v)) bad.push(v); if (q.alpha > 0.05) tops.push(q.y); } }
    const rin = I.characters.rin.group; const box = new rin.position.constructor();
    out = { slot: s.def.slot, table: s.def.y, plumeTopWorld: +(s.def.y + Math.max(...tops)).toFixed(3), puffs: p.particles.length,
      maxAlpha: +Math.max(...p.particles.map((q) => q.alpha)).toFixed(3), nan: bad.filter((v) => Number.isNaN(v)).length, inf: bad.filter((v) => !Number.isNaN(v)).length,
      rinY: +rin.position.y.toFixed(3), blending: p.material.blending, depthWrite: p.material.depthWrite, objects: p.group.children.length }; }
  return out; }"""

async def scenes(b):
    for tag, kind, q, color, views in SCENES:
        ctx = await b.new_context(viewport={'width': 1100, 'height': 700})
        pg = await load(ctx, URL, q)
        await enter(pg, kind)
        snap = {m['residentId']: m['type'] for m in await pg.evaluate("() => { const I = window.DHT.interior; I.meals.update(0); return I.mealPropSnapshot(); }")}
        want = 'mystery_red' if color == 'red' else 'mystery_green'
        expect(tag, snap.get('rin') == want, f'scene meals {snap}')
        rec = {'meals': snap, 'views': {}}
        for name, (cam, look) in views.items():
            await pg.evaluate(POSE, [list(cam), list(look)])
            await pg.wait_for_timeout(1800)  # 煙が動いている状態で
            m = await pg.evaluate(MEASURE, [color])
            await pg.screenshot(path=f'{OUT}/{tag}_{name}.png')
            rec['views'][name] = m
            # 遠景でも「あの皿から煙」：煙で増える強い色のピクセルが canvas の 0.15% 以上（遠景）／ 0.5% 以上（通常・近景）
            need = 0.15 if name == 'far' else 0.5
            expect(f'{tag} {name}', m['addedPct'] >= need, m)
            expect(f'{tag} {name} draw', m['deltaCalls'] == m['plumes'], f'1 皿 1 draw call {m}')
        h = await pg.evaluate(HEIGHT)
        R['nan'] += h['nan']; R['infinity'] += h['inf']
        rec['height'] = h
        expect(f'{tag} height', 1.2 < h['plumeTopWorld'] < 1.55, h)
        expect(f'{tag} look', h['maxAlpha'] <= 0.6 and h['blending'] == 1 and not h['depthWrite'] and h['objects'] == 1, h)
        R['scenes'][tag] = rec
        log(tag, {k: (v['addedPct'], v['deltaCalls'], v['deltaTris']) for k, v in rec['views'].items()}, 'top', h['plumeTopWorld'])
        await ctx.close()
        save()

async def non_target(b):
    ctx = await b.new_context(viewport={'width': 900, 'height': 600})
    pg = await load(ctx, URL, '?date=2027-01-03&km=100&timeMode=day&time=0730&debug=1')
    await enter(pg, 'train')
    for hhmm in ['0730', '1230', '1330', '1830', '1930']:
        await pg.evaluate(f"window.DHT.debug.setTime('{hhmm}')")
        r = await pg.evaluate("""() => { const I = window.DHT.interior; I.update(1/60); I.meals.update(0);
          const out = []; for (const s of I.meals.slots.values()) { if (!s.type) continue; let plumes = 0;
            s.group.traverse((o) => { if (/meal-smoke/.test(o.name) && o.visible) { let v = true; for (let p = o; p && p !== s.group; p = p.parent) v = v && p.visible; if (v && o.isMesh) plumes++; } });
            out.push([s.residentId, s.type, plumes]); } return out; }""")
        R['nonTarget'][hhmm] = r
        for rid, t, n in r:
            expect(f'nonTarget {hhmm}', (n == 1) == t.startswith('mystery'), f'{rid} {t} plumes {n}')
    log('nonTarget', R['nonTarget'])
    await ctx.close()

async def perf(b):
    if not BEFORE: return
    for which, base in [('before', BEFORE), ('after', URL)]:
        for tag, kind, q, color, views in [SCENES[0], SCENES[2]]:
            ctx = await b.new_context(viewport={'width': 1100, 'height': 700})
            pg = await load(ctx, base, q, errs=(which == 'after'))
            await enter(pg, kind)
            cam, look = views['normal']
            await pg.evaluate(POSE, [list(cam), list(look)])
            await pg.wait_for_timeout(1500)
            m = await pg.evaluate(MEASURE, [color])
            if which == 'before': await pg.screenshot(path=f'{OUT}/BEFORE_phase4f7_{tag}_normal.png')
            ft = await pg.evaluate("""() => { const I = window.DHT.interior, gl = I.renderer.getContext(), px = new Uint8Array(4); const run = (n) => { const t0 = performance.now(); for (let i = 0; i < n; i++) { I.update(1/60); I.render(); } gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px); return (performance.now() - t0) / n; }; run(10); const r = [run(30), run(30), run(30)].sort((a,b)=>a-b); return +r[1].toFixed(1); }""")
            R['perf'].setdefault(tag, {})[which] = {**m, 'frameMs': ft}
            await ctx.close()
    for tag, d in R['perf'].items():
        log('perf', tag, d)
        expect(f'perf {tag}', d['after']['deltaCalls'] <= d['before']['deltaCalls'] and d['after']['deltaTris'] <= 200, d)
        expect(f'visibility {tag}', d['after']['addedPct'] > d['before']['addedPct'] * 3, f"after {d['after']['addedPct']}% vs before {d['before']['addedPct']}%")
    save()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=ARGS)
        for part in (scenes, non_target, perf):
            await part(b)
            save()
        await b.close()
    R['runtimeErrors'] = len(R['errors'])
    save()
    log('failures', len(R['failures']), R['failures'][:20])
    log('errors', R['errors'][:10])

asyncio.run(main())
