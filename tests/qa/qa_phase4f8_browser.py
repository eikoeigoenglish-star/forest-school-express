"""Phase 4F-8 browser QA: Regional Map Fidelity Patch（川崎・横浜・三浦 / 静岡 / 名古屋 / 沖縄本島南部）.
Usage: python3 tests/qa/qa_phase4f8_browser.py <after_url> <out_dir> before=<before_url> [parts=1,2,3,4,5] [chrome=/usr/bin/google-chrome]
  1 = before / after with the same camera (app.goPreset, same lat / lon / dist / polar / azimuth, same date / time), day:
      overview + close for each region, patch-edge close-ups; per view: draw calls / triangles, visible detail patches, screenshots
  2 = night (Kawasaki-Yokohama-Miura overview + Kawasaki seam with tokyo-bay + Yokohama port close): screenshots, draw calls
  3 = buildings: instance positions of the city InstancedMeshes inside the 4 new patch rects (before / after) -> <out_dir>/buildings_*.json
      (classified against N03 offline by tools/terrain_detail/../ QA script), plus in-page terrain height under each building
  4 = runtime: terrain patches loaded (15), rect slots (16), patch vertex arrays finite, MAP -> Train -> Ship -> MAP, NaN / undefined in HUD
  5 = performance A/B (before vs after): 4 region overviews + 東京都心 + 関西 (existing patches): draw calls / triangles / frame ms
Writes <out_dir>/phase4f8_qa_results.json + screenshots. Nothing here changes production code."""
import asyncio, sys, json, os, statistics
from playwright.async_api import async_playwright

AFTER, OUT = sys.argv[1], sys.argv[2]
OPT = dict(a.split('=', 1) for a in sys.argv[3:] if '=' in a)
BEFORE = OPT.get('before')
PARTS = OPT.get('parts', '1,2,3,4,5').split(',')
ONLY = OPT.get('views', '').split(',') if OPT.get('views') else None
CHROME = OPT.get('chrome', '/usr/bin/google-chrome')
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
os.makedirs(OUT, exist_ok=True)
PATH = f'{OUT}/phase4f8_qa_results.json'
R = json.load(open(PATH)) if os.path.exists(PATH) else {}
for k, d in [('views', {}), ('night', {}), ('buildings', {}), ('runtime', {}), ('perf', {}), ('errors', []), ('failures', [])]:
    R.setdefault(k, d)
R['errors'] = []
R['failures'] = []
def save(): json.dump(R, open(PATH, 'w'), ensure_ascii=False, indent=1)
def log(*a): print(*a, flush=True)
def expect(tag, cond, msg):
    if not cond:
        R['failures'].append(f'{tag}: {msg}'); log('  FAIL', tag, msg)

NEW = ['kawasaki-yokohama-miura', 'shizuoka', 'nagoya', 'southern-okinawa']
DAY = '?date=2027-01-01&km=0&timeMode=day&time=1200'
NIGHT = '?date=2027-01-01&km=0&timeMode=night'
# name, lat, lon, dist(km), polar(°, 0 = 真上), azimuth(°, 0 = 南から北を見る = 北が上)
VIEWS = [
    ('A_overview', 35.325, 139.655, 62, 12, 0),      # 東京湾 → 川崎 → 横浜 → 横須賀 → 三浦半島先端
    ('A_yokohama', 35.455, 139.665, 16, 30, 0),      # 横浜港・大黒ふ頭・本牧・MM21
    ('A_kawasaki', 35.505, 139.735, 12, 30, 0),      # 川崎の埋立地（扇島・東扇島・浮島）と tokyo-bay との継ぎ目
    ('A_miura', 35.205, 139.655, 20, 25, 0),         # 横須賀・観音崎・三浦半島先端・城ヶ島
    ('B_overview', 34.975, 138.455, 30, 12, 0),      # 清水港・三保半島・駿河区の海岸・安倍川河口
    ('B_miho', 35.005, 138.505, 11, 30, 0),          # 三保半島・折戸湾・清水港
    ('C_overview', 35.05, 136.85, 24, 12, 0),        # 名古屋港・埋立地・伊勢湾奥
    ('C_port', 35.065, 136.855, 11, 30, 0),          # 金城ふ頭・ガーデンふ頭・潮見・藤前干潟
    ('D_overview', 26.17, 127.735, 34, 12, 0),       # 那覇〜糸満〜南城〜知念
    ('D_naha', 26.205, 127.675, 12, 30, 0),          # 那覇港・那覇空港・瀬長島・漫湖
    # patch edge（継ぎ目）重点
    ('edge_A_north_tokyobay', 35.525, 139.74, 6, 40, 0),
    ('edge_A_west', 35.30, 139.535, 8, 40, 90),
    ('edge_B_west', 34.95, 138.36, 6, 40, 90),
    ('edge_C_south', 34.976, 136.89, 7, 40, 0),
    ('edge_D_north', 26.268, 127.74, 7, 40, 0),
    ('edge_D_east', 26.16, 127.84, 6, 40, 270),
    ('edge_C_west_close_e', 35.06, 136.7655, 2.5, 55, 90),
    ('edge_C_west_close_w', 35.06, 136.7655, 2.5, 55, 270),
]
NIGHT_VIEWS = ['A_overview', 'A_kawasaki', 'A_yokohama']
PERF_VIEWS = [('A_overview',), ('B_overview',), ('C_overview',), ('D_overview',), ('tokyo-center',), ('kansai',)]


async def load(ctx, base, q, tag):
    await ctx.add_init_script("try{localStorage.setItem('dht.journeyProgress.minimized', '1')}catch(e){}")
    pg = await ctx.new_page()
    errs = R['errors'] if base == AFTER else []
    pg.on('pageerror', lambda e: errs.append(f'{tag}: pageerror {e}'))
    pg.on('console', lambda m: m.type == 'error' and 'Failed to load resource' not in m.text and 'ERR_' not in m.text and errs.append(f'{tag}: console {m.text[:300]}'))
    await pg.goto(base + q)
    await pg.wait_for_function("document.getElementById('loading')?.classList.contains('is-done') && window.DHT && window.DHT.vehicles.plan && window.DHT.journeyState", timeout=240000)
    await pg.wait_for_function("!window.DHT.vehicles.playing", timeout=60000)
    await pg.wait_for_timeout(800)
    return pg

GO = r"""async ([lat, lon, dist, polar, az]) => { const app = window.DHT;
  app.goPreset({ id: 'qa4f8', label: 'qa', lat, lon, dist, polar, azimuth: az }); const t0 = performance.now();
  await new Promise(r => setTimeout(r, 300)); while (app.rig.anim && performance.now() - t0 < 60000) await new Promise(r => setTimeout(r, 200));
  await new Promise(r => setTimeout(r, 1500)); const c = app.camera.position; return [c.x, c.y, c.z].map(v => +v.toFixed(3)); }"""
GOID = r"""async ([id]) => { const app = window.DHT; app.goPreset(app.presets.find(p => p.id === id)); const t0 = performance.now();
  await new Promise(r => setTimeout(r, 300)); while (app.rig.anim && performance.now() - t0 < 60000) await new Promise(r => setTimeout(r, 200));
  await new Promise(r => setTimeout(r, 1500)); }"""
STABLE = r"""async () => { const app = window.DHT; let last = null, same = 0;
  for (let i = 0; i < 160 && same < 4; i++) { await new Promise(r => setTimeout(r, 500));
    const busy = (app.terrain.hiPending?.size ?? 0) + (app.cities.genQueue?.length ?? 0); app.renderer.render(app.scene, app.camera);
    const d = app.renderer.info.render.calls + ':' + app.renderer.info.render.triangles;
    if (!busy && d === last) same++; else same = 0; last = d; }
  const t = app.terrain; return { snap: last, detailVisible: t.patches.filter(p => p.mesh && p.mesh.visible).map(p => p.id),
    patchCount: t.patches.length, camera: [app.camera.position.x, app.camera.position.y, app.camera.position.z].map(v => +v.toFixed(3)) }; }"""
MAPRUN = r"""([n]) => { const app = window.DHT, r = app.renderer, info = r.info; r.info.autoReset = true; const gl = r.getContext(), px = new Uint8Array(4);
  const t0 = performance.now(); for (let i = 0; i < n; i++) { app.labels.update(app.camera, innerWidth, innerHeight); r.render(app.scene, app.camera); } gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  return { frameMs: (performance.now() - t0) / n, draws: info.render.calls, tris: info.render.triangles }; }"""
FREEZE = "() => { const app = window.DHT; app.mapCtl.disable?.(); }"
# 飛行後、before / after で完全に同じカメラにする：注視点の高さを地形（＝変更対象）ではなく海面 0 に固定し、同じ距離・俯角・方位から lookAt
PIN = r"""([lat, lon, dist, polar, az]) => { const app = window.DHT, T = app.camera; app.mapCtl.disable?.(); app.mapCtl.update = () => {}; // QA だけ：注視点を地表へ寄せる処理を止め、before / after を同じカメラに固定
  const w = app.geo.latLonToWorld(lat, lon), D = Math.PI / 180, p = polar * D, a = az * D;
  T.position.set(w.x + Math.sin(a) * Math.sin(p) * dist, Math.cos(p) * dist, w.z + Math.cos(a) * Math.sin(p) * dist);
  T.up.set(0, 1, 0); T.lookAt(w.x, 0, w.z); T.updateMatrixWorld(true); app.mapCtl.target?.set(w.x, 0, w.z);
  return [T.position.x, T.position.y, T.position.z, T.quaternion.x, T.quaternion.y, T.quaternion.z, T.quaternion.w].map(v => +v.toFixed(5)); }"""
NANCHK = r"""() => { const t = [...document.querySelectorAll('.panel, .room-hud, #dht-progress, #labels-layer')].map(e => e.innerText).join(' '); return { nan: /NaN|Infinity/.test(t), undef: /undefined/.test(t) }; }"""


async def shoot(b, base, q, view, tag, which):
    name, lat, lon, dist, polar, az = view
    ctx = await b.new_context(viewport={'width': 1280, 'height': 800})
    pg = await load(ctx, base, q, f'{which} {name} {tag}')
    await pg.evaluate(GO, [lat, lon, dist, polar, az])
    cam = await pg.evaluate(PIN, [lat, lon, dist, polar, az])
    st = await pg.evaluate(STABLE)
    cam2 = await pg.evaluate("() => { const T = window.DHT.camera; return [T.position.x, T.position.y, T.position.z, T.quaternion.x, T.quaternion.y, T.quaternion.z, T.quaternion.w].map(v => +v.toFixed(5)); }")
    expect(f'pin {name} {which}', cam == cam2, f'camera moved after pin {cam} -> {cam2}')
    await pg.screenshot(path=f'{OUT}/{name}_{tag}_{which}.png')
    nan = await pg.evaluate(NANCHK)
    await ctx.close()
    return {'cameraPinned': cam, **st, **nan}


async def part1(b):
    for v in VIEWS:
        if ONLY and v[0] not in ONLY: continue
        res = {}
        for which, base in [('before', BEFORE), ('after', AFTER)]:
            res[which] = await shoot(b, base, DAY, v, 'day', which)
        R['views'][v[0]] = res
        log('view', v[0], {k: (x['snap'], x['detailVisible']) for k, x in res.items()})
        expect(f'view {v[0]}', res['before']['cameraPinned'] == res['after']['cameraPinned'], f'camera differs {res["before"]["cameraPinned"]} / {res["after"]["cameraPinned"]}')
        expect(f'view {v[0]}', not res['after']['nan'], 'NaN in HUD')
        save()


async def part2(b):
    for name in NIGHT_VIEWS:
        v = next(x for x in VIEWS if x[0] == name)
        res = {}
        for which, base in [('before', BEFORE), ('after', AFTER)]:
            res[which] = await shoot(b, base, NIGHT, v, 'night', which)
        R['night'][name] = res
        log('night', name, {k: x['snap'] for k, x in res.items()})
        save()


BLD = r"""([rects]) => { const app = window.DHT, t = app.terrain, out = {};
  for (const [id, x0, z0, x1, z1] of rects) out[id] = { n: 0, pts: [], seaUnder: 0 };
  for (const tile of app.cities.tiles) { const m = tile.mesh, a = m.instanceMatrix.array, n = m.instanceMatrix.count;
    for (let k = 0; k < n; k++) { const x = a[k * 16 + 12], z = a[k * 16 + 14];
      for (const [id, x0, z0, x1, z1] of rects) if (x >= x0 && x <= x1 && z >= z0 && z <= z1) {
        const o = out[id]; o.n++; o.pts.push([+x.toFixed(4), +z.toFixed(4)]); if (t.getHeightMeters(x, z) <= 0) o.seaUnder++; } } }
  return out; }"""

async def part3(b):
    man = json.load(open(os.path.join(os.path.dirname(__file__), '..', '..', 'data/terrain/detail/manifest.json')))
    rects = [[p['id'], p['x0'], p['z0'], p['x0'] + (p['nx'] - 1) * p['step'], p['z0'] + (p['nz'] - 1) * p['step']] for p in man['patches'] if p['id'] in NEW]
    centers = {'kawasaki-yokohama-miura': [('A_yokohama',), ('A_kawasaki',), ('A_miura',)], 'shizuoka': [('B_miho',), ('B_overview',)], 'nagoya': [('C_port',)], 'southern-okinawa': [('D_naha',), ('D_overview',)]}
    for which, base in [('before', BEFORE), ('after', AFTER)]:
        ctx = await b.new_context(viewport={'width': 1280, 'height': 800})
        pg = await load(ctx, base, DAY, f'{which} buildings')
        agg = {}
        for pid, vs in centers.items():
            for (vn,) in vs:
                v = next(x for x in VIEWS if x[0] == vn)
                await pg.evaluate(GO, list(v[1:]))
                await pg.evaluate(STABLE)
            got = await pg.evaluate(BLD, [[r for r in rects if r[0] == pid]])
            agg[pid] = got[pid]
        json.dump(agg, open(f'{OUT}/buildings_{which}.json', 'w'))
        R['buildings'][which] = {k: {'n': v['n'], 'terrainSeaUnder': v['seaUnder']} for k, v in agg.items()}
        log('buildings', which, R['buildings'][which])
        await ctx.close()
    save()


RT = r"""() => { const app = window.DHT, t = app.terrain; const ids = t.patches.map(p => p.id);
  let bad = 0, verts = {}; for (const p of t.patches) { const a = p.mesh.geometry.attributes.position.array; for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) bad++;
    if (['kawasaki-yokohama-miura', 'shizuoka', 'nagoya', 'southern-okinawa'].includes(p.id)) verts[p.id] = { vertices: a.length / 3, triangles: p.mesh.geometry.index.count / 3, material: p.mesh.material.name }; }
  return { ids, count: ids.length, slots: t.constructor && window.__slots, nonFinite: bad, verts, uDetailCount: null }; }"""

async def part4(b):
    T = R['runtime']
    ctx = await b.new_context(viewport={'width': 1280, 'height': 760})
    n0 = len(R['errors'])
    pg = await load(ctx, AFTER, '?date=2027-01-01&km=1500&timeMode=day&time=1030', 'runtime')
    T['terrain'] = await pg.evaluate(RT)
    T['slots'] = await pg.evaluate("async () => { const m = await import('./js/terrain.js'); return { slots: m.DETAIL_RECT_SLOTS, rects: m.TERRAIN_DETAIL_UNIFORMS.uDetailRects.value.length, count: m.TERRAIN_DETAIL_UNIFORMS.uDetailCount.value }; }")
    T['map'] = await pg.evaluate(NANCHK)
    await pg.evaluate("(async () => { const b = window.DHT.boarding; b.openDialog('train'); await b.board(); })()")
    await pg.wait_for_function("window.DHT.boarding.state === 'room'", timeout=120000)
    await pg.wait_for_timeout(1500)
    T['train'] = await pg.evaluate(NANCHK); await pg.screenshot(path=f'{OUT}/smoke_train.png')
    await pg.evaluate("window.DHT.boarding.leave()")
    await pg.wait_for_function("window.DHT.boarding.state === 'map'", timeout=30000)
    await pg.evaluate("(async () => { const b = window.DHT.boarding; b.openDialog('ship'); await b.board(); })()")
    await pg.wait_for_function("window.DHT.boarding.state === 'room'", timeout=120000)
    await pg.wait_for_timeout(1500)
    T['ship'] = await pg.evaluate(NANCHK); await pg.screenshot(path=f'{OUT}/smoke_ship.png')
    await pg.evaluate("window.DHT.boarding.leave()")
    await pg.wait_for_function("window.DHT.boarding.state === 'map'", timeout=30000)
    await pg.wait_for_timeout(800)
    T['map_after'] = await pg.evaluate(NANCHK)
    T['errors'] = R['errors'][n0:]
    expect('runtime patches', T['terrain']['count'] == 15, T['terrain']['ids'])
    expect('runtime finite', T['terrain']['nonFinite'] == 0, T['terrain']['nonFinite'])
    expect('runtime slots', T['slots']['rects'] == 16 and T['slots']['count'] == 15, T['slots'])
    for k in ('map', 'train', 'ship', 'map_after'): expect(f'runtime {k}', not T[k]['nan'] and not T[k]['undef'], f'{T[k]}')
    log('runtime', {k: v for k, v in T.items() if k != 'errors'}, 'errors', len(T['errors']))
    await ctx.close(); save()


async def part5(b):
    P = R['perf']
    for (vn,) in PERF_VIEWS:
        pages = {}
        for which, base in [('before', BEFORE), ('after', AFTER)]:
            ctx = await b.new_context(viewport={'width': 960, 'height': 600})
            pg = await load(ctx, base, DAY, f'perf {which} {vn}')
            v = next((x for x in VIEWS if x[0] == vn), None)
            if v: await pg.evaluate(GO, list(v[1:])); await pg.evaluate(PIN, list(v[1:]))
            else:
                await pg.evaluate(GOID, [vn]); pr = await pg.evaluate("([id]) => { const p = window.DHT.presets.find(x => x.id === id); return [p.lat, p.lon, p.dist, p.polar, p.azimuth]; }", [vn])
                await pg.evaluate(PIN, pr)
            st = await pg.evaluate(STABLE)
            await pg.evaluate(MAPRUN, [8])
            pages[which] = (pg, st)
        rounds = {'before': [], 'after': []}
        for r in range(5):
            for which in (['before', 'after'] if r % 2 == 0 else ['after', 'before']):
                rounds[which].append(await pages[which][0].evaluate(MAPRUN, [20]))
        P[vn] = {w: {'frameMsMedian': round(statistics.median(x['frameMs'] for x in v), 2), 'draws': [min(x['draws'] for x in v), max(x['draws'] for x in v)],
                     'tris': [min(x['tris'] for x in v), max(x['tris'] for x in v)], 'staticSnapshot': pages[w][1]['snap'], 'detailVisible': pages[w][1]['detailVisible']} for w, v in rounds.items()}
        bb, aa = P[vn]['before'], P[vn]['after']
        P[vn]['frameMsDeltaPct'] = round((aa['frameMsMedian'] - bb['frameMsMedian']) / bb['frameMsMedian'] * 100, 1)
        log('perf', vn, P[vn])
        for pg, _ in pages.values(): await pg.context.close()
        save()


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=ARGS)
        for n, fn in [('1', part1), ('2', part2), ('3', part3), ('4', part4), ('5', part5)]:
            if n in PARTS:
                log('part', n); await fn(b)
        await b.close()
    R['summary'] = {'failures': len(R['failures']), 'errors': len(R['errors'])}
    save()
    log('summary', R['summary'])

asyncio.run(main())
