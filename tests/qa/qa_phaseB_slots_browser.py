"""Phase B browser QA: Train / Ship の季節装飾スロット（debug の箱）と、Train の延長区画の照明・リブの微調整.
Usage: python3 tests/qa/qa_phaseB_slots_browser.py <after_dir> <out_dir> before=<phaseA_dir> [parts=debug,train,ship,light,perf] [chrome=/usr/bin/google-chrome]
  before / after のディレクトリをこのスクリプトの中のスレッドで静的配信する（終了時に閉じる）。
  debug = 箱は ?debug=1&seasonalSlots=1 か DHT.debug.seasonalSlots(true) のときだけ。?debug=1 だけ・?seasonalSlots=1 だけ（debug なし）では作らない
  train = 箱を表示して撮影（4 方向）。実行時の当たり判定（扉・ホログラム・住人の体を含む）・住人（30 分ごと）・料理と箱が重ならない。
          葉っぱを実際の当たり判定で歩かせる（入口 → 箱の前・両脇 → 食卓 → ラウンジ → 戻って退出）。スロットの上に箱と同じ大きさの
          当たり判定を一時的に置いても（将来の装飾の想定）同じ所へ歩ける
  ship  = 同じ確認（廊下 → ラウンジ → 箱の前・両脇 → 食卓・ソファー・カウンター → Aft Deck のガラス戸）
  light = Train のスロットの周り（延長区画）を morning / day / evening / night で Phase A と同じカメラから撮影し、明るさ（画素の平均）を比べる
  perf  = Train / Ship の Lounge の draw calls・triangles・frame ms（Phase A / Phase B、箱なし / 箱あり）
  runtime（常に）= console error / page error / 読めなかった資源 / NaN / Infinity
Writes <out_dir>/phaseB_qa_results.json + screenshots. Nothing here changes production code."""
import asyncio, sys, json, os, math, threading, functools
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.async_api import async_playwright

AFTER_DIR, OUT = sys.argv[1], sys.argv[2]
OPT = dict(a.split('=', 1) for a in sys.argv[3:] if '=' in a)
BEFORE_DIR = OPT.get('before')
PARTS = OPT.get('parts', 'debug,train,ship,light,perf').split(',')
CHROME = OPT.get('chrome', '/usr/bin/google-chrome')
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
os.makedirs(OUT, exist_ok=True)
PATH = f'{OUT}/phaseB_qa_results.json'
R = json.load(open(PATH)) if os.path.exists(PATH) else {}
for k in ['debug', 'train', 'ship', 'light', 'perf', 'runtime']:
    R.setdefault(k, {})
R['failures'] = [f for f in R.get('failures', []) if f.split(':')[0] not in PARTS + ['runtime']]
def save(): json.dump(R, open(PATH, 'w'), ensure_ascii=False, indent=1)
def log(*a): print(*a, flush=True)
def expect(tag, cond, msg=''):
    if not cond:
        R['failures'].append(f'{tag}: {msg}'); log('  FAIL', tag, msg)

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
def serve(d):
    srv = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=d))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f'http://127.0.0.1:{srv.server_address[1]}'

TRIP = {'train': 'date=2027-01-03&km=100', 'ship': 'date=2027-02-01&km=1500'}
READY = "document.getElementById('loading')?.classList.contains('is-done') && window.DHT && window.DHT.journeyState"

class Page:
    def __init__(self, ctx, base, tag):
        self.ctx, self.base, self.tag = ctx, base, tag
        self.errors, self.failed = [], []
    async def open(self, kind, extra='debug=1', mode='day', time='1230'):
        pg = self.pg = await self.ctx.new_page()
        pg.on('pageerror', lambda e: self.errors.append(f'pageerror {e}'))
        pg.on('console', lambda m: self.errors.append(f'console {m.text}') if m.type == 'error' and 'ERR_TUNNEL_CONNECTION_FAILED' not in m.text and 'ERR_PROXY' not in m.text else None)
        pg.on('response', lambda r: self.failed.append(f'{r.status} {r.url}') if r.status >= 400 and r.url.startswith(self.base) else None)
        pg.on('requestfailed', lambda r: self.failed.append(f'failed {r.url}') if r.url.startswith(self.base) else None)
        q = f'?{TRIP[kind]}&timeMode={mode}&time={time}' + (f'&{extra}' if extra else '')
        await pg.goto(self.base + '/index.html' + q)
        await pg.wait_for_function(READY, timeout=300000)
        await pg.evaluate(f"(async () => {{ const b = window.DHT.boarding; if (!b.inRoom) {{ b.openDialog('{kind}'); await b.board(); }} }})()")
        await pg.wait_for_function("window.DHT.boarding.state === 'room'", timeout=300000)
        await pg.wait_for_function("Object.values(window.DHT.interior.characters).every(c => !c.isPlaceholder || c.unplaced)", timeout=300000)
        await pg.wait_for_timeout(500)
        return pg
    async def close(self):
        R['runtime'].setdefault(self.tag, {'errors': [], 'failed': []})
        R['runtime'][self.tag]['errors'] += self.errors
        R['runtime'][self.tag]['failed'] += self.failed
        await self.pg.close()

SLOTBOX = "() => { const g = window.DHT.interior._seasonalSlotDebug; return g ? { box: g.userData.box, slot: g.userData.slot, meshes: (() => { let n = 0; g.traverse((o) => { if (o.isMesh || o.isLine) n++; }); return n; })(), inScene: !!g.parent } : null; }"

async def shot(pg, name, cam, look, zone='lounge'):
    await pg.evaluate(f"""() => {{ const I = window.DHT.interior; I.jumpTo('{zone}'); I.teleport({cam[0]}, {cam[2]}); I.update(1/60);
      I._freeze = true; I.camera.position.set({cam[0]}, {cam[1]}, {cam[2]}); I.camera.lookAt({look[0]}, {look[1]}, {look[2]}); I._visKey = null; I.update(0); }}""")
    await pg.wait_for_timeout(700)
    await pg.screenshot(path=f'{OUT}/{name}.png')
    await pg.evaluate("() => { window.DHT.interior._freeze = false; }")

async def set_time(pg, hhmm):
    await pg.evaluate(f"window.DHT.debug.setTime('{hhmm}')")
    await pg.evaluate("() => { window.DHT.interior.update(1/60); }")

# ---------------------------------------------------------------------- debug ON / OFF
async def part_debug(ctx, A):
    out = {}
    for kind in ['train', 'ship']:
        for extra, want in [('', False), ('debug=1', False), ('seasonalSlots=1', False), ('debug=1&seasonalSlots=1', True)]:
            P = Page(ctx, A, 'after'); pg = await P.open(kind, extra)
            got = await pg.evaluate(SLOTBOX)
            api = await pg.evaluate("() => typeof window.DHT.debug?.seasonalSlots")
            out[f'{kind} ?{extra or "(none)"}'] = {'box': got is not None, 'debugApi': api}
            expect('debug', (got is not None) == want, f'{kind} {extra}: box {got is not None}')
            expect('debug', (api == 'function') == ('debug=1' in extra), f'{kind} {extra}: DHT.debug.seasonalSlots {api}')
            if extra == 'debug=1':
                on = await pg.evaluate("() => window.DHT.debug.seasonalSlots(true)")
                b1 = await pg.evaluate(SLOTBOX)
                off = await pg.evaluate("() => window.DHT.debug.seasonalSlots(false)")
                b2 = await pg.evaluate(SLOTBOX)
                n = await pg.evaluate("() => { let n = 0; window.DHT.interior.scene.traverse((o) => { if (o.name === 'phaseB-seasonal-slot-debug') n++; }); return n; }")
                out[f'{kind} toggle'] = {'on': on, 'afterOn': b1 is not None, 'off': off, 'afterOff': b2 is not None, 'leftInScene': n}
                expect('debug', on and b1 and not off and b2 is None and n == 0, out[f'{kind} toggle'])
            await P.close()
    R['debug'] = out; save()

# ---------------------------------------------------------------------- overlap / walking（train・ship 共通）
OVERLAP = r"""() => { const I = window.DHT.interior, b = I._seasonalSlotDebug.userData.box;
  const ov = (c) => c.min.x < b.x1 && c.max.x > b.x0 && c.min.z < b.z1 && c.max.z > b.z0;
  const cols = I.colliders.filter((c) => c.enabled && ov(c)).map((c) => c.name ?? '?');
  const meals = I.mealPropSnapshot().filter((m) => m.position && m.position.x > b.x0 - 0.3 && m.position.x < b.x1 + 0.3 && m.position.z > b.z0 - 0.3 && m.position.z < b.z1 + 0.3).map((m) => m.residentId);
  return { box: b, collidersInBox: cols, mealsNear: meals }; }"""
RESIDENTS = r"""() => { const I = window.DHT.interior, b = I._seasonalSlotDebug.userData.box;
  return I.residentPlacementSnapshot().filter((s) => !s.unplaced && s.actualZone === 'lounge').map((s) => {
    const [x, , z] = s.pos; const d = Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1)); return { id: s.id, pos: s.pos, d: +d.toFixed(3) }; }); }"""
WALK = r"""async ([pts, tol, block]) => {
  const I = window.DHT.interior, p = I.player, b = I._seasonalSlotDebug.userData.box;
  let tmp = null;
  if (block) { tmp = { min: { x: b.x0, z: b.z0, y: 0 }, max: { x: b.x1, z: b.z1, y: 2.1 }, enabled: true, block: true, name: 'qa:future-decoration' };
    const C = I.colliders[0].constructor; tmp = new C(b.x0, b.x1, b.z0, b.z1, 0, 2.1, { name: 'qa:future-decoration' }); I.colliders.push(tmp); }
  const legs = []; let nan = 0, inBox = 0;
  for (const [tx, tz, label] of pts) {
    let t = 0, best = 1e9;
    while (t < 40) {
      const dx = tx - p.pos.x, dz = tz - p.pos.z, d = Math.hypot(dx, dz);
      best = Math.min(best, d); if (d < tol) break;
      for (const dd of I.doors) { const a = dd.collider; const cx = (a.min.x + a.max.x) / 2, cz = (a.min.z + a.max.z) / 2; if (Math.hypot(p.pos.x - cx, p.pos.z - cz) < 1.3) dd.target = 1; }
      p.heading = Math.atan2(-dx, -dz); p.group.rotation.y = p.heading; p.angVel = 0; I.keys.add('f');
      I.update(1 / 60); t += 1 / 60;
      if (!Number.isFinite(p.pos.x) || !Number.isFinite(p.pos.z)) nan++;
      if (block && p.pos.x > b.x0 && p.pos.x < b.x1 && p.pos.z > b.z0 && p.pos.z < b.z1) inBox++;
    }
    I.keys.delete('f'); for (let i = 0; i < 10; i++) I.update(1 / 60);
    legs.push({ label, reached: Math.hypot(tx - p.pos.x, tz - p.pos.z) < tol + 0.05, secs: +t.toFixed(2), closest: +best.toFixed(3), end: [+p.pos.x.toFixed(3), +p.pos.z.toFixed(3)], zone: I.zoneAt(p.pos.x, p.pos.z).id });
  }
  if (tmp) I.colliders.splice(I.colliders.indexOf(tmp), 1);
  return { legs, nan, inBox }; }"""

ROUTES = {
    'train': {'start': (6.6, 3.7, -math.pi / 2), 'pts': [
        (8.4, 3.7, 'corridor-end'), (9.6, 3.7, 'enter-lounge'), (11.2, 3.2, 'past-bookcase'), (13.3, 2.6, 'aisle-in-front-of-slot'),
        (13.3, 1.85, 'slot-front'), (12.3, 1.85, 'slot-front-left'), (12.3, 0.9, 'slot-side-hologram'), (12.3, 1.85, 'back-left'),
        (14.3, 1.85, 'slot-front-right'), (14.3, 0.9, 'slot-side-table'), (15.3, 0.4, 'to-dining-starboard'), (17.0, 0.4, 'dining-starboard-aisle'),
        (15.3, 0.4, 'back'), (14.3, 1.85, 'back-front-right'), (15.2, 2.95, 'dining-port-front'), (19.2, 3.35, 'between-chairs-counter'),
        (21.4, 2.3, 'lounge-armchairs'), (23.15, 2.15, 'rear-round-table'), (21.4, 2.3, 'back-lounge'), (19.2, 3.35, 'back-between-chairs-counter'), (15.2, 2.95, 'back-dining'),
        (13.3, 2.6, 'aisle-again'), (10.75, 2.6, 'hologram-front'), (9.6, 3.7, 'door-inside'), (8.2, 3.7, 'exit-to-corridor'), (5.0, 3.7, 'corridor')]},
    'ship': {'start': (4.8, 4.07, -math.pi / 2), 'pts': [
        (6.3, 4.07, 'corridor-end'), (7.2, 4.07, 'enter-lounge'), (8.75, 4.6, 'aisle'), (8.75, 6.25, 'slot-front'),
        (7.75, 6.25, 'slot-front-counter-side'), (7.75, 7.3, 'slot-side-counter'), (7.75, 6.25, 'back'), (7.6, 5.6, 'counter-front'),
        (9.75, 6.25, 'slot-front-armchair-side'), (9.75, 7.3, 'slot-side-armchair'), (9.75, 6.25, 'back2'), (11.35, 5.0, 'armchair-front'),
        (12.55, 7.4, 'sofa-front'), (11.35, 5.0, 'back3'), (10.4, 3.4, 'hologram-front'), (8.3, 3.4, 'table1'), (12.6, 3.4, 'table2'),
        (14.0, 4.07, 'to-aft-door'), (15.3, 4.07, 'aft-deck'), (13.0, 4.07, 'back-in'), (7.2, 4.07, 'front'), (6.0, 4.07, 'exit-to-corridor')]},
}
VIEWS = {
    'train': {'a_from_aisle': ((13.3, 1.7, 3.6), (13.3, 0.9, 0.4)), 'b_from_door': ((9.7, 2.0, 3.8), (14.5, 0.8, 0.8)), 'c_from_table': ((16.6, 1.7, 1.6), (12.0, 0.9, 0.7)), 'd_overview': ((9.65, 2.25, 3.85), (22.5, 0.9, 1.0))},
    'ship': {'a_from_aisle': ((8.75, 1.7, 4.4), (8.75, 0.9, 7.9)), 'b_from_door': ((7.0, 2.0, 3.6), (9.4, 0.9, 7.4)), 'c_from_armchairs': ((11.6, 1.7, 6.4), (7.6, 0.9, 7.0)), 'd_overview': ((7.0, 2.2, 0.5), (12.5, 0.8, 7.0))},
}

async def part_vehicle(ctx, A, kind):
    res = {}
    P = Page(ctx, A, 'after'); pg = await P.open(kind, 'debug=1&seasonalSlots=1', 'day', '1230')
    res['slot'] = await pg.evaluate(SLOTBOX)
    for n, (c, l) in VIEWS[kind].items():
        await shot(pg, f'{kind}_slot_{n}', c, l)
    # 実行時の当たり判定・料理（12:30 / 7:30 / 18:30 など）・住人（30 分ごと）
    res['overlap'] = {}
    res['residents'] = {}
    minD = 9
    for m in list(range(0, 1440, 30)) + [450, 750, 1110]:
        hhmm = f'{m // 60:02d}{m % 60:02d}'
        await set_time(pg, hhmm)
        await pg.evaluate("() => { window.DHT.interior.meals.update(0); }")
        o = await pg.evaluate(OVERLAP)
        rs = await pg.evaluate(RESIDENTS)
        res['overlap'][hhmm] = {'colliders': o['collidersInBox'], 'mealsNear': o['mealsNear']}
        res['residents'][hhmm] = rs
        expect(kind, o['collidersInBox'] == [], f'{hhmm} colliders in slot {o["collidersInBox"]}')
        expect(kind, o['mealsNear'] == [], f'{hhmm} meals near slot {o["mealsNear"]}')
        for s in rs:
            minD = min(minD, s['d'])
            expect(kind, s['d'] >= 0.3, f'{hhmm} resident {s["id"]} {s["d"]} m from slot')
    res['residentMinDistance'] = minD
    res['residentSamples'] = sum(len(v) for v in res['residents'].values())
    await set_time(pg, '1000')
    st = ROUTES[kind]['start']
    for block in [False, True]:
        await pg.evaluate(f"() => {{ const I = window.DHT.interior; I.jumpTo('corridor'); I.teleport({st[0]}, {st[1]}, {st[2]}); I.update(1/60); }}")
        w = await pg.evaluate(WALK, [ROUTES[kind]['pts'], 0.12, block])
        res['walk_blocked' if block else 'walk'] = w
        for leg in w['legs']:
            expect(kind, leg['reached'], f"walk{' (slot blocked)' if block else ''} {leg['label']} {leg}")
        expect(kind, w['nan'] == 0 and w['inBox'] == 0, f"walk nan {w['nan']} inBox {w['inBox']}")
    R[kind] = res
    await P.close(); save()

# ---------------------------------------------------------------------- light（Train の延長区画）
LIGHT_VIEWS = {'slot_area': ((13.3, 1.7, 3.6), (13.3, 0.9, 0.4)), 'new_bay_overview': ((9.65, 2.25, 3.85), (16.5, 0.6, 1.2)), 'ceiling_ribs': ((11.6, 1.0, 2.15), (18.5, 2.3, 2.15)), 'rear_ribs': ((20.0, 1.2, 2.15), (24.7, 2.4, 2.15))}

def luma(path, box=None):
    from PIL import Image
    im = Image.open(path).convert('L')
    if box: im = im.crop(box)
    h = im.histogram(); n = sum(h)
    return round(sum(i * c for i, c in enumerate(h)) / n, 2)

async def part_light(ctx, A, B):
    out = {}
    for mode in ['morning', 'day', 'evening', 'night']:
        for tag, base in [('after', A), ('before', B)]:
            if not base: continue
            P = Page(ctx, base, tag); pg = await P.open('train', '', mode, '1000')
            for n, (c, l) in LIGHT_VIEWS.items():
                if tag == 'before' and n == 'rear_ribs':
                    c = (c[0] - 0.0, c[1], c[2])
                f = f'light_{tag}_{mode}_{n}'
                await shot(pg, f, c, l)
                # 画面の中央（HUD・debug 枠を避ける）と、延長区画の床・壁（下半分の中央）
                out[f] = {'center': luma(f'{OUT}/{f}.png', (320, 120, 960, 660)), 'lower': luma(f'{OUT}/{f}.png', (380, 420, 900, 700))}
            await P.close()
        if B:
            a, b = out[f'light_after_{mode}_slot_area'], out[f'light_before_{mode}_slot_area']
            ratio = a['center'] / max(b['center'], 1e-6)
            out[f'ratio_{mode}_slot_area'] = round(ratio, 3)
            expect('light', 1.0 <= ratio <= 1.6, f'{mode} slot area brightness Phase B / Phase A = {ratio:.3f}')
        save()
    # 夜：延長区画が昼より明るくならない（夜だけ異常に光らない）・夕方〜昼の順序が Phase A と同じ
    if B:
        for tag in ['after', 'before']:
            seq = [out[f'light_{tag}_{m}_slot_area']['center'] for m in ['night', 'evening', 'morning', 'day']]
            out[f'{tag}_order_night_evening_morning_day'] = seq
        expect('light', out['light_after_night_slot_area']['center'] <= out['light_after_day_slot_area']['center'], 'night brighter than day')
    R['light'] = out; save()

PERF = r"""async ([cam, look, zone]) => { const I = window.DHT.interior; I.jumpTo(zone); I.teleport(cam[0], cam[2]); I.update(1/60);
  I._freeze = true; I.camera.position.set(...cam); I.camera.lookAt(...look); I._visKey = null; I.update(0);
  const info = I.renderer.info; let n = 0, draws = 0, tris = 0, ms = []; let last = performance.now(); const t0 = last;
  while (performance.now() - t0 < 5000) { await new Promise((r) => requestAnimationFrame(r)); const now = performance.now(); ms.push(now - last); last = now; draws += info.render.calls; tris += info.render.triangles; n++; }
  ms.sort((a, b) => a - b); I._freeze = false;
  return { frames: n, draws: Math.round(draws / n), tris: Math.round(tris / n), frameMsMedian: +ms[Math.floor(ms.length / 2)].toFixed(1), lamps: I.lamps.length, lampsOn: I.lamps.filter((l) => l.intensity > 0).length }; }"""

async def part_perf(ctx, A, B):
    out = {}
    views = {'train': ((9.65, 2.25, 3.85), (22.5, 0.9, 1.0)), 'ship': ((7.0, 2.2, 0.5), (12.5, 0.8, 7.0))}
    for kind in ['train', 'ship']:
        for tag, base, extra in [('after', A, ''), ('after_debugbox', A, 'debug=1&seasonalSlots=1'), ('before', B, '')]:
            if not base: continue
            P = Page(ctx, base, tag.split('_')[0]); pg = await P.open(kind, extra, 'day', '1230')
            c, l = views[kind]
            out[f'{kind}_{tag}'] = await pg.evaluate(PERF, [list(c), list(l), 'lounge'])
            if tag != 'after_debugbox':
                out[f'{kind}_{tag}_loungeSection'] = await pg.evaluate("""() => { const g = window.DHT.interior.sections.lounge; let t = 0, m = 0; g.traverse((o) => { if (o.isMesh) { m++; const gg = o.geometry; t += (gg.index ? gg.index.count : gg.attributes.position.count) / 3; } }); return { meshes: m, tris: Math.round(t) }; }""")
            await P.close(); save()
    R['perf'] = out
    expect('perf', out['train_after']['lamps'] == 7 and out['ship_after']['lamps'] == 6, 'lamp count')
    if B:
        expect('perf', out['ship_after']['draws'] == out['ship_before']['draws'] and abs(out['ship_after']['tris'] - out['ship_before']['tris']) < 50, 'ship unchanged')
        expect('perf', out['train_after_loungeSection']['meshes'] == out['train_before_loungeSection']['meshes'], 'train lounge mesh count')
    save()

async def main():
    sa, A = serve(AFTER_DIR)
    sb, B = serve(BEFORE_DIR) if BEFORE_DIR else (None, None)
    try:
        async with async_playwright() as p:
            browser = await p.chromium.launch(executable_path=CHROME, args=ARGS)
            ctx = await browser.new_context(viewport={'width': 1280, 'height': 780})
            for part in PARTS:
                log('==', part)
                if part == 'debug': await part_debug(ctx, A)
                elif part in ('train', 'ship'): await part_vehicle(ctx, A, part)
                elif part == 'light': await part_light(ctx, A, B)
                elif part == 'perf': await part_perf(ctx, A, B)
                save()
            await browser.close()
    finally:
        sa.shutdown(); sb and sb.shutdown()
    for tag, v in R['runtime'].items():
        expect('runtime', v['errors'] == [], f'{tag} errors {v["errors"][:5]}')
        expect('runtime', v['failed'] == [], f'{tag} failed {v["failed"][:5]}')
    blob = json.dumps({k: R[k] for k in ['debug', 'train', 'ship', 'light', 'perf']})
    R['nan'] = blob.count('NaN'); R['infinity'] = blob.count('Infinity')
    expect('runtime', R['nan'] == 0 and R['infinity'] == 0, f"NaN {R['nan']} Inf {R['infinity']}")
    save()
    log('failures:', len(R['failures']))
    for f in R['failures'][:40]: log(' ', f)

asyncio.run(main())
