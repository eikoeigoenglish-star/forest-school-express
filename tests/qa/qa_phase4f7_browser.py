"""Phase 4F-7 browser QA: Meal Props (fixed meal slots, red / green smoke, banana, generic breakfast / lunch / dinner).
Usage: python3 tests/qa/qa_phase4f7_browser.py <url> <out_dir> [before=<baseline_url>] [chrome=/usr/bin/google-chrome]
  A = train lunch 12:30: Rin mystery_red (+ smoke) / C lunch / S lunch, dialogue = red-smoke lines
  B = dinner 18:30 (train and ship): Rin mystery_green (+ smoke) / H dinner, dialogue = green-smoke lines
  C = C's View Room banana 18:30 (train and ship)
  D = PRELAUNCH_READY / PRELAUNCH_EMPTY: no meal props
  E = 2027-01-01 (New Year's Day): no meal props
  F = generic breakfast 07:30 / lunch 13:30 / dinner 19:30 (train dining table, ship table4, D on the floor)
  G = non-meal times 10:00 / 15:00 / 22:30: no meal props; minute boundary 12:59 -> 13:00 hides Rin's dish
  H = meal props / smoke: not colliders, not interaction targets, raycast never hits them
  I = performance (static draw calls / triangles vs baseline), runtime errors, NaN / Infinity
  + reload-free date switching with DHT.debug.setJourney (2027-01-03 -> 2027-01-01 -> 2026-12-31 -> 2027-01-02)
Writes <out_dir>/phase4f7_qa_results.json + screenshots. Nothing here changes production code."""
import asyncio, sys, json, os
from playwright.async_api import async_playwright

URL, OUT = sys.argv[1], sys.argv[2]
OPT = dict(a.split('=', 1) for a in sys.argv[3:] if '=' in a)
BEFORE = OPT.get('before')
CHROME = OPT.get('chrome', '/usr/bin/google-chrome')
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
os.makedirs(OUT, exist_ok=True)
R = {'scenes': {}, 'none': {}, 'switch': [], 'interaction': {}, 'smoke': {}, 'perf': {}, 'errors': [], 'failures': [], 'nan': 0, 'infinity': 0}
def save(): json.dump(R, open(f'{OUT}/phase4f7_qa_results.json', 'w'), ensure_ascii=False, indent=1)
def log(*a): print(*a, flush=True)
def expect(tag, cond, msg=''):
    if not cond:
        R['failures'].append(f'{tag}: {msg}'); log('  FAIL', tag, msg)

async def load(ctx, base, q, errs=True):
    pg = await ctx.new_page()
    if errs:
        pg.on('pageerror', lambda e: R['errors'].append(f'pageerror {e}'))
        pg.on('console', lambda m: m.type == 'error' and 'Failed to load resource' not in m.text and 'ERR_' not in m.text and R['errors'].append(f'console {m.text}'))
    await pg.goto(base + q)
    await pg.wait_for_function("document.getElementById('loading')?.classList.contains('is-done') && window.DHT && window.DHT.journeyState", timeout=240000)
    return pg

async def enter(pg, kind):
    await pg.evaluate(f"(async () => {{ const b = window.DHT.boarding; if (b.inRoom && b.kind !== '{kind}') await b.leave(); if (!b.inRoom) {{ b.openDialog('{kind}'); await b.board(); }} }})()")
    await pg.wait_for_function("window.DHT.boarding.state === 'room'", timeout=120000)
    await pg.wait_for_function("Object.values(window.DHT.interior.characters).every(c => !c.isPlaceholder || c.unplaced)", timeout=240000)
    await pg.wait_for_timeout(400)

async def set_time(pg, hhmm):
    await pg.evaluate(f"window.DHT.debug.setTime('{hhmm}')")
    await pg.evaluate("() => { const I = window.DHT.interior; I.update(1/60); }")

MEALS = "() => { const I = window.DHT.interior; I.meals.update(0); return I.mealPropSnapshot(); }"
DIALOGUE = "(ids) => Object.fromEntries(ids.map((id) => [id, window.DHT.interior.characters[id].schedule?.dialogue ?? null]))"

async def meals(pg):
    return {m['residentId']: m for m in await pg.evaluate(MEALS)}

async def photo(pg, name, cam, look, zone):
    await pg.evaluate(f"""() => {{ const I = window.DHT.interior; I.jumpTo('{zone}'); I._freeze = true;
      I.camera.position.set({cam[0]}, {cam[1]}, {cam[2]}); I.camera.lookAt({look[0]}, {look[1]}, {look[2]}); I._visKey = null; }}""")
    await pg.wait_for_timeout(1200)  # 煙が動いている状態で撮る
    await pg.screenshot(path=f'{OUT}/{name}.png')
    await pg.evaluate("() => { window.DHT.interior._freeze = false; }")

def check_scene(tag, got, want):
    have = {k: v['type'] for k, v in got.items()}
    expect(tag, have == want, f'{have} != {want}')
    for rid, m in got.items():
        expect(tag, (m['smoke'] is not None) == m['type'].startswith('mystery'), f'{rid} smoke {m["smoke"]}')
        for v in m['position'].values():
            if v != v: R['nan'] += 1

async def smoke_probe(pg, tag):
    """煙の Sprite が実際に上昇・透明度変化しているか（数フレーム進めて比べる）。NaN / Infinity なし"""
    r = await pg.evaluate("""() => { const I = window.DHT.interior, out = [];
      for (const s of I.meals.slots.values()) { if (!s.type?.startsWith('mystery')) continue;
        const p = Object.values(s.smoke).find((x) => x.group.visible); const a = p.particles.map((q) => [q.y, q.alpha]); // 【Phase 4F-7.1】puff を 1 Mesh にまとめた煙
        for (let i = 0; i < 20; i++) I.meals.update(1 / 30);
        const b = p.particles.map((q) => [q.y, q.alpha]);
        const bad = [...a, ...b].flat().filter((v) => !Number.isFinite(v)).length;
        out.push({ slot: s.def.slot, color: p.group.name, puffs: p.particles.length, moved: a.some((v, i) => Math.abs(v[0] - b[i][0]) > 1e-4), maxOpacity: Math.max(...b.map((v) => v[1])), maxY: Math.max(...b.map((v) => v[0])), bad,
          additive: p.material.blending !== 1, depthWrite: p.material.depthWrite }); }
      return out; }""")
    for s in r:
        R['nan'] += s['bad']
        expect(tag, s['moved'] and s['bad'] == 0 and 0 < s['maxOpacity'] <= 0.6 and not s['additive'] and not s['depthWrite'], s)
    R['smoke'][tag] = r
    return r

async def train_part(b):
    ctx = await b.new_context(viewport={'width': 1100, 'height': 700})
    pg = await load(ctx, URL, '?date=2027-01-03&km=100&timeMode=day&time=1230&debug=1')
    await enter(pg, 'train')
    # A：昼食 12:30（リンさん・C・S）
    m = await meals(pg)
    check_scene('A train 12:30', m, {'rin': 'mystery_red', 'monkey': 'lunch', 'squirrel': 'lunch'})
    d = await pg.evaluate(DIALOGUE, ['rin', 'monkey', 'squirrel'])
    expect('A dialogue', all('赤い煙' in (d[k] or '') for k in d), d)
    R['scenes']['A_train_lunch_1230'] = {'meals': m, 'dialogue': d, 'smoke': await smoke_probe(pg, 'A')}
    await photo(pg, 'A_train_lounge_1230_red_smoke', (18.75, 1.35, 2.15), (20.3, 0.62, 2.15), 'lounge')
    # B：夕食 18:30（リンさん・H）＋ C：View Room のバナナ
    await set_time(pg, '1830')
    m = await meals(pg)
    check_scene('B/C train 18:30', m, {'rin': 'mystery_green', 'duck': 'dinner', 'monkey': 'banana'})
    d = await pg.evaluate(DIALOGUE, ['rin', 'duck', 'monkey'])
    expect('B dialogue', '緑' in d['rin'] and '緑の煙' in d['duck'], d)
    expect('C dialogue', 'バナナ' in d['monkey'], d)
    expect('C location', m['monkey']['location'] == 'View Room' and m['monkey']['zone'] == 'viewroom', m['monkey'])
    R['scenes']['B_C_train_1830'] = {'meals': m, 'dialogue': d, 'smoke': await smoke_probe(pg, 'B')}
    await photo(pg, 'B_train_lounge_1830_green_smoke', (18.75, 1.35, 2.15), (20.3, 0.62, 2.15), 'lounge')
    await photo(pg, 'C_train_viewroom_1830_banana', (-12.0, 1.15, 1.05), (-10.64, 0.5, 1.75), 'viewroom')
    # F：汎用（朝 07:30・昼 13:30・夜 19:30）
    for hhmm, want in [('0730', {'cat': 'breakfast', 'pony': 'breakfast', 'tiger': 'breakfast', 'rabbit': 'breakfast'}),
                       ('1330', {'dog': 'lunch', 'cat': 'lunch', 'tiger': 'lunch'}),
                       ('1930', {'dog': 'dinner', 'cat': 'dinner', 'tiger': 'dinner'})]:
        await set_time(pg, hhmm)
        m = await meals(pg)
        check_scene(f'F train {hhmm}', m, want)
        R['scenes'][f'F_train_{hhmm}'] = {'meals': m}
        await photo(pg, f'F_train_dining_{hhmm}', (12.9, 1.55, 4.0), (12.9, 0.7, 1.9), 'lounge')
    await set_time(pg, '0730')
    await photo(pg, 'F_train_pony_floor_0730', (16.9, 1.2, 3.7), (15.4, 0.15, 2.4), 'lounge')
    # G：食事時間外 + 分の境界
    for hhmm in ['1000', '1500', '2230']:
        await set_time(pg, hhmm)
        m = await meals(pg)
        expect(f'G train {hhmm}', m == {}, m)
        R['none'][f'G_train_{hhmm}'] = len(m)
    await set_time(pg, '1259')
    a = await meals(pg)
    await set_time(pg, '1300')
    c = await meals(pg)
    expect('G boundary', 'rin' in a and 'rin' not in c, f'{list(a)} -> {list(c)}')
    R['none']['G_boundary_1259_1300'] = {'1259': {k: v['type'] for k, v in a.items()}, '1300': {k: v['type'] for k, v in c.items()}}
    await set_time(pg, '1500')
    await photo(pg, 'G_train_lounge_1500_none', (18.75, 1.35, 2.15), (20.3, 0.62, 2.15), 'lounge')
    # H：collider / interaction / raycast
    R['interaction']['train'] = await pg.evaluate("""() => { const I = window.DHT.interior, THREE_R = I.camera.constructor;
      const objs = []; for (const s of I.meals.slots.values()) s.group.traverse((o) => { if (o !== s.group) objs.push(o); });
      const names = new Set(objs.map((o) => o.uuid));
      const colliderHits = I.colliders.filter((c) => /meal/i.test(c.name ?? '')).length;
      const targetHits = I.targets.filter((t) => /meal/i.test(t.kind ?? '') || /meal/i.test(t.label ?? '')).length;
      // 料理・煙そのものへ raycast（Mesh / Sprite の raycast が空 → 当たらない）
      const hits = []; for (const o of objs) { const arr = []; o.raycast?.({ ray: null, camera: I.camera, params: {} }, arr); hits.push(...arr); }
      // 葉っぱを丸テーブルの横へ。いちばん近い話しかけ相手は住人（料理ではない）
      I.teleport(19.4, 2.6, -Math.PI / 2); I.update(1 / 60);
      const near = I._nearestTarget();
      return { mealObjects: objs.length, decorative: objs.every((o) => o.userData.decorative), colliderHits, targetHits, raycastHits: hits.length,
        nearestTarget: near ? { kind: near.kind, id: near.char?.id ?? near.door?.id ?? null } : null, colliders: I.colliders.length, targets: I.targets.length }; }""")
    t = R['interaction']['train']
    expect('H train', t['mealObjects'] > 0 and t['decorative'] and t['colliderHits'] == 0 and t['targetHits'] == 0 and t['raycastHits'] == 0 and (t['nearestTarget'] or {}).get('kind') != 'meal', t)
    # 日付の切り替え（reload なし）
    await set_time(pg, '1230')
    for date, km in [('2027-01-03', 100), ('2027-01-01', 100), ('2026-12-31', 0), ('2027-01-02', 100)]:
        st = await pg.evaluate(f"window.DHT.debug.setJourney({{ date: '{date}', km: {km} }})")
        await pg.evaluate("() => window.DHT.interior.update(1/60)")
        m = await meals(pg)
        rec = {'date': date, 'state': st['currentJourneyState'], 'calendarMode': st['calendarMode'], 'meals': {k: v['type'] for k, v in m.items()}}
        R['switch'].append(rec)
        if date in ('2027-01-01', '2026-12-31'): expect(f'switch {date}', m == {}, rec)
        else: expect(f'switch {date}', rec['meals'] == {'rin': 'mystery_red', 'monkey': 'lunch', 'squirrel': 'lunch'}, rec)
    log('switch', R['switch'])
    await ctx.close()

async def ship_part(b):
    ctx = await b.new_context(viewport={'width': 1100, 'height': 700})
    pg = await load(ctx, URL, '?date=2027-02-01&km=1500&timeMode=day&time=1230&debug=1')
    await enter(pg, 'ship')
    m = await meals(pg)
    check_scene('A ship 12:30', m, {'rin': 'mystery_red', 'monkey': 'lunch', 'squirrel': 'lunch'})
    R['scenes']['A_ship_lunch_1230'] = {'meals': m, 'smoke': await smoke_probe(pg, 'A ship')}
    await photo(pg, 'A_ship_lounge_1230_red_smoke', (11.95, 1.45, 4.5), (11.95, 0.48, 6.35), 'lounge')
    await set_time(pg, '1830')
    m = await meals(pg)
    check_scene('B/C ship 18:30', m, {'rin': 'mystery_green', 'duck': 'dinner', 'monkey': 'banana'})
    R['scenes']['B_C_ship_1830'] = {'meals': m, 'dialogue': await pg.evaluate(DIALOGUE, ['rin', 'duck', 'monkey']), 'smoke': await smoke_probe(pg, 'B ship')}
    await photo(pg, 'B_ship_lounge_1830_green_smoke', (11.95, 1.45, 4.5), (11.95, 0.48, 6.35), 'lounge')
    await photo(pg, 'C_ship_viewroom_1830_banana', (-9.7, 1.15, 1.0), (-8.24, 0.5, 2.0), 'viewroom')
    await set_time(pg, '0730')
    m = await meals(pg)
    check_scene('F ship 07:30', m, {'cat': 'breakfast', 'pony': 'breakfast', 'tiger': 'breakfast', 'rabbit': 'breakfast'})
    R['scenes']['F_ship_0730'] = {'meals': m}
    await photo(pg, 'F_ship_table_0730', (8.3, 1.55, 4.0), (8.3, 0.7, 2.05), 'lounge')
    await photo(pg, 'F_ship_pony_floor_0730', (13.0, 1.2, 4.2), (14.15, 0.1, 2.5), 'lounge')
    for hhmm in ['1000', '1500', '2230']:
        await set_time(pg, hhmm)
        m = await meals(pg)
        expect(f'G ship {hhmm}', m == {}, m)
        R['none'][f'G_ship_{hhmm}'] = len(m)
    await ctx.close()

async def none_part(b):
    for tag, q in [('D_PRELAUNCH_READY', '?date=2026-12-28&km=0&time=1230&debug=1'), ('D_PRELAUNCH_EMPTY', '?date=2026-12-20&km=0&time=1230&debug=1'), ('E_NEW_YEAR_DAY', '?date=2027-01-01&km=30&time=1230&debug=1')]:
        ctx = await b.new_context(viewport={'width': 1100, 'height': 700})
        pg = await load(ctx, URL, q)
        st = await pg.evaluate("window.DHT.journeyStatus()")
        await enter(pg, 'train')
        rows = []
        for hhmm in ['0730', '1230', '1830', '1930']:
            await set_time(pg, hhmm)
            rows.append(len(await meals(pg)))
        R['none'][tag] = {'state': st['currentJourneyState'], 'calendarMode': st['calendarMode'], 'mealCounts': rows}
        expect(tag, sum(rows) == 0, R['none'][tag])
        if tag != 'D_PRELAUNCH_EMPTY':
            await set_time(pg, '1230')
            await photo(pg, f'{tag}_train_lounge_1230_none', (18.75, 1.35, 2.15), (20.3, 0.62, 2.15), 'lounge')
        log(tag, R['none'][tag])
        await ctx.close()

INTRUN = r"""([n]) => { const I = window.DHT.interior, info = I.renderer.info, gl = I.renderer.getContext(), px = new Uint8Array(4);
  const t0 = performance.now(); for (let i = 0; i < n; i++) { I.update(1 / 60); I.render(); } gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  return { frameMs: (performance.now() - t0) / n }; }"""

async def perf_part(b):
    if not BEFORE: return
    P = R['perf']
    for kind, q, zone, cam, look in [('train', '?date=2027-01-03&km=100&timeMode=day&time=1230&debug=1', 'lounge', (18.75, 1.35, 2.15), (20.3, 0.62, 2.15)),
                                     ('train', '?date=2027-01-03&km=100&timeMode=day&time=0730&debug=1', 'lounge', (12.9, 1.55, 4.0), (12.9, 0.7, 1.9)),
                                     ('ship', '?date=2027-02-01&km=1500&timeMode=day&time=1830&debug=1', 'lounge', (11.95, 1.45, 4.5), (11.95, 0.48, 6.35))]:
        tag = f"{kind}_{q.split('time=')[1][:4]}"
        for which, base in [('before', BEFORE), ('after', URL)]:
            ctx = await b.new_context(viewport={'width': 960, 'height': 600})
            pg = await load(ctx, base, q, errs=(which == 'after'))
            await enter(pg, kind)
            await pg.evaluate(f"""() => {{ const I = window.DHT.interior; I.jumpTo('{zone}'); I._freeze = true; I.camera.position.set({cam[0]}, {cam[1]}, {cam[2]}); I.camera.lookAt({look[0]}, {look[1]}, {look[2]}); I._visKey = null; I.update(0); }}""")
            snap = await pg.evaluate("() => { const I = window.DHT.interior; I.update(0); I.render(); const i = I.renderer.info.render; return { calls: i.calls, tris: i.triangles }; }")
            await pg.evaluate(INTRUN, [20])
            runs = [await pg.evaluate(INTRUN, [40]) for _ in range(3)]
            P.setdefault(tag, {})[which] = {**snap, 'frameMs': round(sorted(r['frameMs'] for r in runs)[1], 2)}
            await ctx.close()
        d = P[tag]
        d['deltaCalls'] = d['after']['calls'] - d['before']['calls']
        d['deltaTris'] = d['after']['tris'] - d['before']['tris']
        expect(f'perf {tag}', 0 <= d['deltaCalls'] <= 30 and d['deltaTris'] < 20000, d)
        log('perf', tag, d)
    save()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=ARGS)
        for part in (train_part, ship_part, none_part, perf_part):
            await part(b)
            save()
        await b.close()
    R['runtimeErrors'] = len(R['errors'])
    save()
    log('failures', len(R['failures']), R['failures'][:20])
    log('errors', R['errors'][:10])

asyncio.run(main())
