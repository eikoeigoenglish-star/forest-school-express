"""【Omiya】【City】大宮始発・4 大都市圏の都市景観のブラウザ確認（PC / スマートフォン幅）
python3 tests/qa/qa_city_browser.py <base_url> <out_dir> vp=pc|sp
"""
import asyncio, sys, json, time
from playwright.async_api import async_playwright
BASE, OUT = sys.argv[1], sys.argv[2]
OPT = dict(a.split('=', 1) for a in sys.argv[3:] if '=' in a)
VP = OPT.get('vp', 'pc')
CHROME = '/usr/bin/google-chrome'
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox']
R = {'meta': {'base': BASE, 'vp': VP, 'started': time.strftime('%Y-%m-%dT%H:%M:%S')}, 'checks': [], 'data': {}}
def expect(tag, ok, msg, detail=None):
    R['checks'].append({'tag': tag, 'ok': bool(ok), 'msg': msg, 'detail': detail})
    print(('  ok   ' if ok else '  FAIL ') + f'[{tag}] {msg}' + ('' if ok else f'  {json.dumps(detail, ensure_ascii=False)[:600]}'), flush=True)

VIEW = {  # 近距離・中距離・広域（同じ角度）
    'tokyo': (35.684, 139.760, 200), 'osaka': (34.688, 135.505, 200), 'nagoya': (35.170, 136.895, 190), 'fukuoka': (33.588, 130.395, 200),
}
DIST = {'near': (6, 55), 'mid': (25, 50), 'wide': (90, 45)}

async def go(pg, lat, lon, dist, polar, az):
    await pg.evaluate(f"DHT.goPreset({{ id: 'x', label: 'x', lat: {lat}, lon: {lon}, dist: {dist}, polar: {polar}, azimuth: {az} }})")
    await pg.wait_for_timeout(500)
    await pg.wait_for_function("!DHT.rig.animating", timeout=60000)
    t1 = time.time()
    for _ in range(240):
        await pg.wait_for_timeout(500)
        busy = await pg.evaluate("!!(DHT.urban.gen || DHT.urban.genQueue.length || DHT.urban.metros.some((m) => m.state === 'loading'))")
        if not busy and time.time() - t1 > 2.5: break
    await pg.wait_for_timeout(1200)

INTRUSION = """((id) => {
  const u = DHT.urban, c = DHT.cities, t = DHT.terrain;
  const M = u.metros.find((m) => m.id === id);
  const excl = (c.exclusions ?? []).filter((e) => e.x + e.r > M.rect.minX && e.x - e.r < M.rect.maxX && e.z + e.r > M.rect.minZ && e.z - e.r < M.rect.maxZ);
  const inPoly = (x, z, ring) => { let ins = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const a = ring[i], b = ring[j]; if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) ins = !ins; } return ins; };
  const r = { buildings: 0, park: 0, parkWater: 0, water: 0, sea: 0, rail: 0, route: 0, landmark: 0, maxH: 0 };
  const m = new Float32Array(16);
  for (const tl of M.tiles) {
    if (!tl.mesh) continue;
    const a = tl.mesh.instanceMatrix.array;
    for (let k = 0; k < tl.total; k++) {
      const x = a[k * 16 + 12], z = a[k * 16 + 14], h = a[k * 16 + 5];
      r.buildings++;
      if (M.parkPolys.some((P) => inPoly(x, z, P.ring))) r.park++;
      if (M.parkPolys.some((P) => P.water.some((w) => inPoly(x, z, w)))) r.parkWater++;
      if (c.waterMask && c.waterMask(x, z, 0)) r.water++;
      if (t.getHeightMeters(x, z) < 0.5) r.sea++;
      const mk = u._masked(M, x, z);
      if (mk & 2) r.rail++;
      if (mk & 8) r.route++;
      if (excl.length && c._inExclusion(x, z, excl)) r.landmark++;
      r.maxH = Math.max(r.maxH, h * 1000 / 3 - 120 / 3);
    }
  }
  return r;
})"""

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=ARGS)
        ctx = await b.new_context(viewport={'width': 1440, 'height': 900} if VP == 'pc' else {'width': 390, 'height': 844}, device_scale_factor=1, is_mobile=VP == 'sp', has_touch=VP == 'sp')
        pg = await ctx.new_page()
        errs, rej, bad = [], [], []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: (rej.append(m.text) if 'Unhandled' in m.text or 'unhandled' in m.text else None) if m.type == 'error' else None)
        pg.on('response', lambda r: bad.append(f'{r.status} {r.url}') if r.status >= 400 and 'localhost' in r.url else None)
        await pg.add_init_script("window.__rej = []; addEventListener('unhandledrejection', (e) => window.__rej.push(String(e.reason)));")
        await pg.goto(f'{BASE}/index.html?date=2027-01-05&km=0&prev=0', wait_until='load')
        await pg.wait_for_function("!!window.DHT && !!DHT.journey && DHT.urban.metros.length === 4", timeout=300000)
        await pg.wait_for_function("!!DHT.vehicles.train && !!DHT.vehicles.plan", timeout=300000)
        await pg.evaluate("DHT.timeControl.set(720)")
        tag = f'route-{VP}'
        # ---- 大宮始発 ----
        RT = await pg.evaluate("""(() => { const J = DHT.journey; const p0 = J.getJourneyPosition(0); const st = J.stops.slice(0, 4).map((s) => [s.id, s.journeyKm]);
          const lab = DHT.labels.items.find((it) => it.id === 'dht-start'); const tr = DHT.vehicles.train; const om = DHT.geo.latLonToWorld(35.90617, 139.623097);
          return { lat: p0.lat, lon: p0.lon, st, transfer: J.transferKm, total: J.totalKm, label: lab && [lab.name, lab.sub], trainKm: tr.userData.km, trainD: Math.hypot(tr.position.x - om.x, tr.position.z - om.z),
            nodes: DHT.journeyLayer.railNodes.filter((n) => n.tier !== 'rail-end').map((n) => n.km).slice(0, 3), nNodes: DHT.journeyLayer.railNodes.length, ferry: [DHT.journeyLayer.ferryNodes[0].km, DHT.journeyLayer.ferryNodes.at(-1).km, DHT.journeyLayer.ferryNodes.length],
            guide: DHT.guide.board(0).line1, place: DHT.guide.board(0).place }; })()""")
        R['data']['route'] = RT
        expect(tag, abs(RT['lat'] - 35.9062) < 0.001 and abs(RT['lon'] - 139.6231) < 0.001, '0 km は大宮駅', RT)
        expect(tag, [s[0] for s in RT['st']] == ['omiya', 'ueno', 'tokyo', 'shinagawa'] and RT['st'][2][1] == 31.3, '大宮 → 上野 → 東京（31.3 km）→ 品川の順', RT['st'])
        expect(tag, RT['transfer'] == 1357.2 and RT['total'] == 2092.2, '鹿児島中央 = 鹿児島新港 1357.2 km・那覇 2092.2 km', [RT['transfer'], RT['total']])
        expect(tag, RT['label'] == ['FOREST SCHOOL EXPRESS 0 km', '大宮 START'], 'START 表示：FOREST SCHOOL EXPRESS 0 km / 大宮 START', RT['label'])
        expect(tag, RT['trainKm'] == 0 and RT['trainD'] < 0.3, '0 km の列車は大宮駅にいる', [RT['trainKm'], RT['trainD']])
        expect(tag, RT['nodes'] == [0, 10, 20] and RT['nNodes'] == 137 and RT['ferry'] == [1360, 2090, 74], '10 km 光ノード（大宮起点 0〜1350 + 終点、航路 1360〜2090）', [RT['nodes'], RT['nNodes'], RT['ferry']])
        expect(tag, RT['guide'] == 'ただ今　大宮駅' and RT['place'] == '大宮駅', '案内：ただ今 大宮駅', [RT['guide'], RT['place']])
        # 鹿児島での列車・船の切り替え（debug で km を指定）
        sw = await pg.evaluate("""(() => { const v = DHT.vehicles; v.setProgress({ previousKm: 1350, currentKm: 1370 }); const pl = v.plan; const r = { trainTo: pl.train.to, shipFrom: pl.ship.from, shipTo: pl.ship.to, shipActive: pl.ship.active };
          v.setProgress({ previousKm: 0, currentKm: 0 }); return r; })()""")
        expect(tag, sw['trainTo'] == 1357.2 and sw['shipFrom'] == 1357.2 and sw['shipTo'] == 1370 and sw['shipActive'], '鹿児島中央（1357.2）で列車 → 船', sw)
        # Omiya START のスクリーンショット
        await go(pg, 35.906, 139.624, 4, 55, 200)
        await pg.screenshot(path=f'{OUT}/{VP}_omiya_start.png')
        # ---- 4 都市圏 ----
        for mid, (lat, lon, az) in VIEW.items():
            tag = f'{mid}-{VP}'
            for dname in ('wide', 'mid', 'near'):
                dist, polar = DIST[dname]
                await go(pg, lat, lon, dist, polar, az)
                st = await pg.evaluate(f"""(() => {{ const M = DHT.urban.metros.find((m) => m.id === '{mid}'); return {{ dist: M.dist, state: M.state, lines: Object.fromEntries(Object.entries(M.lines).map(([k, l]) => [k, l.visible ? Math.round(l.material.opacity * 100) / 100 : 0])), parks: !!M.parks?.visible, trees: !!M.trees?.visible, drawn: M.tiles.reduce((s, t) => s + (t.mesh?.visible ? t.mesh.count : 0), 0), blocks: M.tiles.reduce((s, t) => s + (t.blocks?.visible ? t.blocks.count : 0), 0), total: M.tiles.reduce((s, t) => s + t.total, 0) }}; }})()""")
                R['data'][f'{tag}-{dname}'] = st
                if dname == 'wide':
                    expect(tag, st['state'] == 'ready' and all(v == 0 for v in st['lines'].values()) and st['drawn'] == 0 and st['blocks'] > 0, '広域：線は出さない・建物は街区の塊（高い順）だけ（地形・主要都市・FSE ルート中心）', st)
                elif dname == 'mid':
                    expect(tag, st['lines'].get('railSurface', 0) > 0.5 and st['parks'] and st['blocks'] > 200 and all(st['lines'].get(k, 0) == 0 for k in ('street', 'arterial', 'expressway')) and not st['trees'], '中距離：建物群（街区の塊）・主要鉄道・公園（道路・樹木は出さない）', st)
                else:
                    keys = [k for k in ('railSurface', 'expressway', 'arterial', 'street') if k in st['lines']]
                    expect(tag, all(st['lines'][k] > 0.5 for k in keys) and st['parks'] and st['trees'] and st['drawn'] > 3000, '近距離：詳細な建物・道路・公園・樹木・駅名', st)
                await pg.screenshot(path=f'{OUT}/{VP}_{mid}_{dname}_day.png')
            # 近距離のまま夜（TIME SETTINGS 22:00）→ 昼に戻す
            day = await pg.evaluate(f"(() => {{ const M = DHT.urban.metros.find((m) => m.id === '{mid}'); return M.lines.arterial ? '#' + M.lines.arterial.material.color.getHexString() : null; }})()")
            await pg.evaluate("DHT.timeControl.set(1320)")
            await pg.wait_for_timeout(1500)
            night = await pg.evaluate(f"(() => {{ const M = DHT.urban.metros.find((m) => m.id === '{mid}'); return {{ road: M.lines.arterial ? '#' + M.lines.arterial.material.color.getHexString() : null, city: DHT.tod.look.city, mode: DHT.tod.mode }}; }})()")
            await pg.screenshot(path=f'{OUT}/{VP}_{mid}_near_night.png')
            expect(tag, night['mode'] == 'night' and night['road'] != day and night['city'] > 0.5, '夜（TIME SETTINGS 22:00）：道路の灯り・窓明かり・夜の空', [day, night])
            await pg.evaluate("DHT.timeControl.set(720)")
            await pg.wait_for_timeout(1200)
            back = await pg.evaluate(f"(() => {{ const M = DHT.urban.metros.find((m) => m.id === '{mid}'); return M.lines.arterial ? '#' + M.lines.arterial.material.color.getHexString() : null; }})()")
            expect(tag, back == day, '昼に戻すと道路の色も昼に戻る（残らない）', [day, back])
            # 建物の侵入（全棟）
            await pg.evaluate("DHT.urban.flush()")
            I = await pg.evaluate(INTRUSION + f"('{mid}')")
            R['data'][f'{tag}-intrusion'] = I
            expect(tag, I['buildings'] > 3000 and I['park'] == 0 and I['parkWater'] == 0 and I['water'] == 0 and I['sea'] == 0 and I['rail'] == 0 and I['route'] == 0 and I['landmark'] == 0,
                   f"建物 {I['buildings']} 棟：公園・池・川・海・鉄道・FSE の線路・ランドマークへの侵入 0", I)
            if mid == 'fukuoka':
                expect(tag, I['maxH'] <= 101, '福岡は空港の高さ制限（100m 以下）', I['maxH'])
        # ---- ラベルの重複（今回足したラベル）----
        L = await pg.evaluate("""(() => { const it = DHT.labels.items; const mine = it.filter((x) => ['urbanstation', 'district', 'park', 'road'].includes(x.type));
          const dup = mine.filter((a) => it.some((b) => b !== a && b.name === a.name && Math.hypot(a.x - b.x, a.z - b.z) < 5)).map((a) => a.name);
          return { n: mine.length, dup, types: mine.reduce((o, x) => (o[x.type] = (o[x.type] || 0) + 1, o), {}) }; })()""")
        R['data']['labels'] = L
        expect(f'labels-{VP}', L['n'] > 60 and not L['dup'], f"今回のラベル {L['n']} 件：同じ地名の重複なし（新幹線の駅名・既存ラベルと重ねない）", L)
        # 画面に同時に出ている同名ラベル
        await go(pg, 35.684, 139.760, 6, 55, 200)
        vis = await pg.evaluate("(() => { const s = DHT.labels.items.filter((x) => x.shown && ['urbanstation', 'district', 'park', 'road'].includes(x.type)).map((x) => x.name); return { shown: s, dup: s.filter((n, i) => s.indexOf(n) !== i) }; })()")
        expect(f'labels-{VP}', not vis['dup'] and len(vis['shown']) > 3, '東京都心の近距離：表示中のラベルに重複なし', vis)
        R['runtime'] = {'errors': errs, 'rejections': rej + await pg.evaluate("window.__rej"), 'bad': bad}
        expect(f'runtime-{VP}', not errs and not R['runtime']['rejections'] and not bad, 'Runtime error 0・Unhandled rejection 0・404 0', R['runtime'])
        await b.close()
    R['meta']['passed'] = sum(c['ok'] for c in R['checks'])
    R['meta']['total'] = len(R['checks'])
    json.dump(R, open(f'{OUT}/city_qa_results_{VP}.json', 'w'), ensure_ascii=False, indent=1)
    print(f"done {R['meta']['passed']}/{R['meta']['total']}")
asyncio.run(main())
