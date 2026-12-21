"""Phase 4F-4 browser QA: Kyoto rivers (鴨川・桂川・宇治川・木津川・大堰川) + regression smoke.
Usage: python3 tests/qa/qa_phase4f4_browser.py <after_url> <out_dir> [before=<before_url>] [parts=1,2,3,4,5,6] [chrome=/usr/bin/google-chrome]
  1 = Kyoto views, before vs after with the same camera (app goPreset): wide (京都・琵琶湖・大阪), 京都周辺, 京都市街 close, 南部, 西部,
      山科（旧淀川の経路）; day + night (+ morning / evening at 京都周辺): river items / mesh / triangles, which river labels are shown,
      real DOM overlap of river labels with city / station / landmark / route labels, NaN, screenshots
  2 = Journey State smoke: PRELAUNCH_READY / TRAIN_JOURNEY / SHIP_JOURNEY / JOURNEY_COMPLETE (+ Ship button 1325 / 1326)
  3 = Sleep Polish smoke (train 13:00 Room 2 OPEN, H sleeping)
  4 = runtime smoke: MAP / Train interior / Ship interior
  5 = performance A/B (before vs after): MAP over Kyoto (京都周辺 preset) and MAP 東京都心 — draw calls / triangles / frame ms, river triangles
  6 = Tokyo 0 km regression (Phase 4F-3.1): label vs Journey Progress callout dot at 0 km dist 25 / 14
Writes <out_dir>/phase4f4_qa_results.json + screenshots. Nothing here changes production code."""
import asyncio, sys, json, os, statistics
from playwright.async_api import async_playwright

AFTER, OUT = sys.argv[1], sys.argv[2]
OPT = dict(a.split('=', 1) for a in sys.argv[3:] if '=' in a)
BEFORE = OPT.get('before')
PARTS = OPT.get('parts', '1,2,3,4,5,6').split(',')
CHROME = OPT.get('chrome', '/usr/bin/google-chrome')
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
os.makedirs(OUT, exist_ok=True)
PATH = f'{OUT}/phase4f4_qa_results.json'
R = json.load(open(PATH)) if os.path.exists(PATH) else {}
for k, d in [('kyoto', {}), ('tokyo0km', {}), ('branding', {}), ('journey', {}), ('sleep', {}), ('runtime', {}), ('perf', {}), ('errors', []), ('failures', [])]:
    R.setdefault(k, d)
def save(): json.dump(R, open(PATH, 'w'), ensure_ascii=False, indent=1)
def log(*a): print(*a, flush=True)
def fail(tag, msg):
    R['failures'].append(f'{tag}: {msg}'); log('  FAIL', tag, msg)
def expect(tag, cond, msg):
    if not cond: fail(tag, msg)

async def load(ctx, base, q, tag, minimized=False):
    await ctx.add_init_script("try{localStorage.setItem('dht.journeyProgress.minimized', '%s')}catch(e){}" % ('1' if minimized else '0'))
    pg = await ctx.new_page()
    errs = R['errors'] if base == AFTER else []
    pg.on('pageerror', lambda e: errs.append(f'{tag}: pageerror {e}'))
    pg.on('console', lambda m: m.type == 'error' and 'Failed to load resource' not in m.text and 'ERR_' not in m.text and errs.append(f'{tag}: console {m.text}'))
    await pg.goto(base + q)
    await pg.wait_for_function("document.getElementById('loading')?.classList.contains('is-done') && window.DHT && window.DHT.vehicles.plan && window.DHT.journeyState", timeout=240000)
    await pg.wait_for_function("!window.DHT.vehicles.playing", timeout=60000)
    await pg.evaluate("async () => { window.__THREE = await import('./js/vendor/three.module.js'); }")
    await pg.wait_for_timeout(1500)
    return pg

# 見えているラベル（DOM の実寸）・Journey Progress・HUD・列車モデルの画面上の bbox
LABELS = r"""() => {
  const T = window.__THREE, app = window.DHT, cam = app.camera, W = innerWidth, H = innerHeight;
  const rect = (el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  const shown = [...document.querySelectorAll('#labels-layer .label')].filter(l => l.style.display !== 'none' && getComputedStyle(l).display !== 'none' && +(l.style.opacity || 1) > 0.05)
    .map(l => ({ text: l.innerText.replace(/\s+/g, ' ').trim(), cls: l.className, rect: rect(l), opacity: +(l.style.opacity || 1) }));
  const start = app.labels.items.find(i => i.id === 'dht-start');
  const startShown = start && start.shown;
  const startEl = start?.el;
  const startRect = startShown ? rect(startEl) : null;
  const panels = {};
  const jp = document.querySelector('#dht-progress');
  const slab = jp.classList.contains('is-min') ? jp.querySelector('.jp__mini') : jp.querySelector('.jp__slab');
  for (const [k, el] of [['journeyProgress', slab], ['top', document.querySelector('.panel--top')], ['presets', document.querySelector('#presets')], ['help', document.querySelector('#help')], ['info', document.querySelector('#info')]]) {
    if (el && el.getClientRects().length && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden') { const r = rect(el); if (r.w && r.h) panels[k] = r; }
  }
  // 列車モデルの画面上の bbox（world の Box3 の 8 頂点を投影）
  let train = null;
  const tr = app.vehicles.train;
  if (tr && tr.visible !== false) {
    tr.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(tr);
    if (!box.isEmpty()) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, front = 0;
      for (const cx of [box.min.x, box.max.x]) for (const cy of [box.min.y, box.max.y]) for (const cz of [box.min.z, box.max.z]) {
        const v = new T.Vector3(cx, cy, cz).project(cam); if (v.z < 1) front++;
        const sx = (v.x * 0.5 + 0.5) * W, sy = (-v.y * 0.5 + 0.5) * H; x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
      }
      if (front === 8) train = { x: x0, y: y0, r: x1, b: y1, w: x1 - x0, h: y1 - y0 };
    }
  }
  const hit = (a, b) => a && b && a.x < b.r - 0.5 && b.x < a.r - 0.5 && a.y < b.b - 0.5 && b.y < a.b - 0.5;
  // Journey Progress の吹き出し：ノッチ（三角）と先端の点（.jp__notch::after、6px）。progress.js が書く --nx / --na / --nl から画面座標を出す
  let dot = null, notchPts = [];
  if (jp.classList.contains('is-anchored') && !jp.classList.contains('is-min')) {
    const pr = jp.getBoundingClientRect(), flip = jp.classList.contains('is-flip');
    const nx = parseFloat(jp.style.getPropertyValue('--nx')), na = parseFloat(jp.style.getPropertyValue('--na')), nl = parseFloat(jp.style.getPropertyValue('--nl'));
    const bx = pr.left + nx, by = flip ? pr.top + 1 : pr.bottom - 1;
    const ux = flip ? Math.sin(na) : -Math.sin(na), uy = flip ? -Math.cos(na) : Math.cos(na);
    dot = { cx: bx + ux * nl, cy: by + uy * nl, r: 3 };
    for (let i = 0; i <= 20; i++) { const t = i / 20, hw = 11 * (1 - t); notchPts.push({ x: bx + ux * nl * t, y: by + uy * nl * t, hw }); }
  }
  const rectDist = (r, x, y) => r ? Math.hypot(Math.max(r.x - x, 0, x - r.r), Math.max(r.y - y, 0, y - r.b)) : null;
  const dotGap = startRect && dot ? rectDist(startRect, dot.cx, dot.cy) - dot.r : null; // < 0 = 点がラベルに重なる
  const notchGap = startRect && notchPts.length ? Math.min(...notchPts.map(p => rectDist(startRect, p.x, p.y) - p.hw)) : null;
  // ルートの発光ノード（10km ノード）の画面位置（ラベルが線の上に乗っていても重なりではないが、記録する）
  const vref = app.follow && app.vehicles.followTarget ? app.vehicles.followTarget() : null;
  let trainPt = null; if (vref) { const v = new T.Vector3(vref.x, vref.y + 0.02, vref.z).project(cam); trainPt = { x: (v.x + 1) * 0.5 * W, y: (1 - v.y) * 0.5 * H }; }
  const overlapLabels = startRect ? shown.filter(s => !/FOREST SCHOOL EXPRESS|DHT EXPRESS/.test(s.text) && hit(startRect, s.rect)).map(s => s.text) : [];
  const overlapPanels = startRect ? Object.entries(panels).filter(([k, r]) => hit(startRect, r)).map(([k]) => k) : [];
  const fs = startEl ? getComputedStyle(startEl).fontSize : null;
  const smallFs = startEl?.querySelector('small') ? getComputedStyle(startEl.querySelector('small')).fontSize : null;
  return {
    dot, dotGap, notchGap, dotOverlap: dotGap != null && dotGap < 0, notchOverlap: notchGap != null && notchGap < 0, trainPt,
    title: document.title, stemRight: startEl ? getComputedStyle(startEl, '::after').right : null, translateProp: startEl ? getComputedStyle(startEl).translate : null,
    startText: startEl ? startEl.innerText.replace(/\n/g, ' / ') : null, startShown, startRect, startFont: fs, startSubFont: smallFs, startColor: startEl ? getComputedStyle(startEl).color : null,
    startBg: startEl ? getComputedStyle(startEl).backgroundColor : null, startWpxEstimate: start?.wPx ?? null, startDist: start?.dist ?? null,
    startInViewport: !!(startRect && startRect.x >= 0 && startRect.r <= W && startRect.y >= 0 && startRect.b <= H),
    overlapLabels, overlapPanels, trainRect: train, overlapTrain: !!(startRect && train && hit(startRect, train)),
    tokyoShown: shown.filter(s => /東京/.test(s.text)).map(s => s.text),
    shownCount: shown.length, shownTexts: shown.map(s => s.text),
    dhtVisible: shown.filter(s => /DHT EXPRESS/i.test(s.text)).length,
    // ラベル同士の実寸での重なり（全体。declutter は推定幅で行うので、実寸で重なっていないことを確かめる）
    pairOverlaps: (() => { const o = []; for (let i = 0; i < shown.length; i++) for (let j = i + 1; j < shown.length; j++) if (hit(shown[i].rect, shown[j].rect)) o.push([shown[i].text, shown[j].text]); return o; })(),
    nan: /NaN/.test(document.querySelector('#labels-layer').innerText + document.querySelector('#dht-progress').innerText),
    journey: app.journeyStatus(), vw: W, vh: H,
  };
}"""

# 近景カメラ：アプリ自身の goPreset（MAP mode へ切り替えて flyTo）。preset id か、0 km の始点を中心にした臨時 preset
PRESET = r"""async ([id, dist, polar, az]) => { const app = window.DHT; let p = app.presets.find(x => x.id === id);
  if (!p) { const m = app.labels.items.find(i => i.id === 'dht-start').meta; p = { id, label: id, lat: m.routeLat ?? m.lat, lon: m.routeLon ?? m.lon, dist, polar, azimuth: az }; }
  app.goPreset(p); const t0 = performance.now(); await new Promise(r => setTimeout(r, 300));
  while (app.rig.anim && performance.now() - t0 < 60000) await new Promise(r => setTimeout(r, 200));
  await new Promise(r => setTimeout(r, 2500)); const c = app.camera.position; return { mode: app.mode(), cam: [c.x, c.y, c.z].map(v => +v.toFixed(2)) }; }"""

KYOTO_IDS = {'river-kamo': '鴨川', 'river-ooi-kameoka': '大堰川', 'river-katsura': '桂川', 'river-uji': '宇治川', 'river-kizu': '木津川'}
KYOTO = r"""([ids]) => {
  const app = window.DHT, Wt = app.water, W = innerWidth, H = innerHeight;
  const rect = (el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, r: r.right, b: r.bottom }; };
  const shown = [...document.querySelectorAll('#labels-layer .label')].filter(l => l.style.display !== 'none' && getComputedStyle(l).display !== 'none' && +(l.style.opacity || 1) > 0.05)
    .map(l => ({ text: l.innerText.replace(/\s+/g, ' ').trim(), cls: l.className, rect: rect(l) }));
  const hit = (a, b) => a.x < b.r - 0.5 && b.x < a.r - 0.5 && a.y < b.b - 0.5 && b.y < a.b - 0.5;
  const names = Object.values(ids);
  const river = shown.filter(s => /label--river/.test(s.cls));
  const kyotoRiver = river.filter(s => names.includes(s.text));
  const pairs = [];
  for (let i = 0; i < shown.length; i++) for (let j = i + 1; j < shown.length; j++) if (hit(shown[i].rect, shown[j].rect)) pairs.push([shown[i].text, shown[j].text]);
  const riverOverlaps = pairs.filter(([a, b]) => names.includes(a) || names.includes(b));
  const items = Wt.rivers.filter(r => ids[r.id]).map(r => ({ id: r.id, name: r.name, pts: r.pts.length, nan: r.pts.some(p => !Number.isFinite(p.x + p.z + p.h + p.hw)) }));
  const labelItems = app.labels.items.filter(i => i.type === 'river' && ids[i.meta?.id]).map(i => i.name);
  const g = Wt.riverMesh.geometry, pos = g.attributes.position.array;
  let bad = 0; for (let i = 0; i < pos.length; i++) if (!Number.isFinite(pos[i])) bad++;
  const ccy = g.attributes.aCoarseY.array; for (let i = 0; i < ccy.length; i++) if (!Number.isFinite(ccy[i])) bad++;
  const nearby = ['京都', '亀岡', '大津', '草津', '高槻', '宇治', '京都駅（丸の内駅舎）'];
  return {
    items, labelItems, riverMeshes: Wt.group.children.filter(c => c.name === 'rivers').length, waterMeshes: Wt.group.children.map(c => c.name),
    riverTris: Wt.stats.riverTris, riverCount: Wt.rivers.length, nonFiniteVertices: bad,
    kyotoRiverLabels: kyotoRiver.map(s => s.text), riverLabelsShown: river.map(s => s.text), riverOverlaps, pairOverlaps: pairs.length,
    nearbyShown: shown.filter(s => nearby.some(n => s.text.startsWith(n))).map(s => s.text), shownCount: shown.length,
    nan: /NaN|Infinity/.test(document.querySelector('#labels-layer').innerText + document.querySelector('#dht-progress').innerText),
    title: document.title, journey: app.journeyStatus().currentJourneyState, mode: app.mode(),
  };
}"""
STABLE_MAP = r"""async () => { const app = window.DHT; let last = null, same = 0;
  for (let i = 0; i < 120 && same < 4; i++) { await new Promise(r => setTimeout(r, 500));
    const busy = app.terrain.hiPending?.size ?? 0; app.renderer.render(app.scene, app.camera);
    const d = app.renderer.info.render.calls + ':' + app.renderer.info.render.triangles + ':' + app.labels.stats.shown;
    if (!busy && d === last) same++; else same = 0; last = d; }
  return last; }"""
VIEWS = [
    # name, lat, lon, dist, polar, azimuth
    ('wide', 34.93, 135.78, 120, 52, 200),        # 京都・琵琶湖・大阪方面
    ('kyoto', 34.96, 135.72, 55, 56, 200),        # 京都周辺：5 河川の位置関係
    ('city', 35.00, 135.745, 16, 60, 200),        # 京都市街 close：鴨川・桂川と市街
    ('south', 34.88, 135.79, 30, 58, 200),        # 南部：宇治川・木津川
    ('west', 35.04, 135.62, 30, 58, 160),         # 西部：大堰川・桂川（渡月橋）
    ('yamashina', 34.97, 135.82, 18, 60, 200),    # 山科：旧淀川の誤った経路（谷の埋め戻し）
]

async def part1(b):
    K = R['kyoto']
    cases = [(v, tm) for v in VIEWS for tm in ('day', 'night')] + [(VIEWS[1], 'morning'), (VIEWS[1], 'evening')]
    for (name, lat, lon, dist, polar, az), tm in cases:
        for which, base in [('before', BEFORE), ('after', AFTER)]:
            if not base: continue
            ctx = await b.new_context(viewport={'width': 1280, 'height': 760})
            pg = await load(ctx, base, f'?date=2027-01-01&km=15&timeMode={tm}', f'{which} kyoto {name} {tm}', True)
            await pg.evaluate("""async ([lat, lon, dist, polar, az]) => { const app = window.DHT; app.goPreset({ id: 'qa', label: 'qa', lat, lon, dist, polar, azimuth: az });
              const t0 = performance.now(); await new Promise(r => setTimeout(r, 300)); while (app.rig.anim && performance.now() - t0 < 60000) await new Promise(r => setTimeout(r, 200)); }""", [lat, lon, dist, polar, az])
            await pg.evaluate(STABLE_MAP)
            await pg.wait_for_timeout(800)
            h = await pg.evaluate(KYOTO, [KYOTO_IDS])
            f = f'kyoto_{name}_{tm}_{which}.png'
            await pg.screenshot(path=f'{OUT}/{f}')
            h['screenshot'] = f
            K[f'{name}_{tm}_{which}'] = h
            log(name, tm, which, 'labels', h['kyotoRiverLabels'], 'riverOv', h['riverOverlaps'], 'pairs', h['pairOverlaps'], 'tris', h['riverTris'], 'items', len(h['items']), 'nearby', h['nearbyShown'])
            tag = f'kyoto {name} {tm} {which}'
            expect(tag, not h['nan'] and h['nonFiniteVertices'] == 0, 'NaN / Infinity')
            expect(tag, h['pairOverlaps'] == 0, f'label overlaps {h["pairOverlaps"]}')
            if which == 'after':
                expect(tag, len(h['items']) == 5 and not any(i['nan'] for i in h['items']), f'items {h["items"]}')
                expect(tag, sorted(h['labelItems']) == sorted(KYOTO_IDS.values()), f'label items {h["labelItems"]}')
                expect(tag, h['riverMeshes'] == 1, 'river mesh count')
                expect(tag, h['title'] == 'FOREST SCHOOL EXPRESS — Stage', 'title')
            await ctx.close()
            save()

async def part2(b):
    J = R['journey']
    cases = [('PRELAUNCH_READY', '?date=2026-12-26&timeMode=day'), ('TRAIN_JOURNEY', '?date=2027-01-01&km=1325&timeMode=day'),
             ('SHIP_JOURNEY', '?date=2027-01-01&km=1326&timeMode=day'), ('JOURNEY_COMPLETE', '?date=2027-01-01&km=2062&timeMode=day'),
             ('PRELAUNCH_EMPTY', '?date=2026-12-25&timeMode=day')]
    for want, q in cases:
        ctx = await b.new_context(viewport={'width': 1280, 'height': 760})
        pg = await load(ctx, AFTER, q, f'journey {want}')
        s = await pg.evaluate("""() => { const ship = document.querySelector('.mode[data-vehicle="ship"]'); return { status: window.DHT.journeyStatus(),
          shipHidden: ship.hidden || getComputedStyle(ship).display === 'none', today: document.querySelector('.dht-hud__today b')?.textContent ?? null,
          nan: /NaN/.test(document.querySelector('#dht-progress').innerText) }; }""")
        J[want] = s
        st = s['status'].get('currentJourneyState')
        expect(f'journey {want}', st == want, f'state {st}')
        expect(f'journey {want}', not s['nan'], 'NaN')
        if want == 'TRAIN_JOURNEY': expect('ship button d=1325', s['shipHidden'], 'Ship visible at 1325')
        if want == 'SHIP_JOURNEY': expect('ship button d=1326', not s['shipHidden'], 'Ship hidden at 1326')
        log(want, st, 'shipHidden', s['shipHidden'])
        await ctx.close()
    save()

SLEEP = r"""() => { const I = window.DHT.interior, m = window.DHT.schedule.getScheduleTime().minutesOfDay, out = {};
  const drawn = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
  for (const [id, c] of Object.entries(I.characters)) { const s = c.schedule, loc = s?.location ?? null, v = c.sleepVis, z = v.indicator;
    const room = loc && /^Room\d/.test(loc) ? window.DHT.residents.getRoomState(loc.replace(/\(Lock\)/, ''), m, I.kind) : null;
    out[id] = { sleeping: s?.sleeping === true, location: loc, roomLocked: room ? room.locked : null, on: v.on, eyesClosed: v.eyesClosed, eyeMorphs: v.morphs.length,
      zzzFlag: z.visible, zzzDrawn: drawn(z), residentDrawn: drawn(c.group), zzzChildOfGroup: z.parent === c.group, zzzDecorative: !!z.userData.decorative };
  } return { minute: m, res: out }; }"""

async def enter(pg, kind):
    await pg.evaluate(f"(async () => {{ const b = window.DHT.boarding; if (b.inRoom && b.kind !== '{kind}') await b.leave(); if (!b.inRoom) {{ b.openDialog('{kind}'); await b.board(); }} }})()")
    await pg.wait_for_function("window.DHT.boarding.state === 'room'", timeout=120000)
    await pg.wait_for_function("Object.values(window.DHT.interior.characters).every(c => !c.isPlaceholder || c.unplaced)", timeout=240000)
    await pg.wait_for_timeout(800)

async def part3(b):
    S = R['sleep']
    ctx = await b.new_context(viewport={'width': 1280, 'height': 760})
    pg = await load(ctx, AFTER, '?date=2027-01-01&km=15&timeMode=day&time=1300&debug=1', 'sleep')
    await enter(pg, 'train')
    await pg.evaluate("window.DHT.interior.jumpTo('room2')")
    await pg.wait_for_timeout(1500)
    st = await pg.evaluate(SLEEP)
    h = st['res']['duck']
    S['train_1300_room2_H'] = h
    tag = 'sleep train 13:00 Room2 H'
    expect(tag, h['sleeping'] and h['roomLocked'] is False, f'not sleeping in OPEN room {h}')
    expect(tag, h['on'] and h['eyesClosed'] and h['zzzFlag'], f'eyes/Zzz {h}')
    expect(tag, h['residentDrawn'] and h['zzzDrawn'], f'drawn {h}')
    expect(tag, h['zzzChildOfGroup'] and h['zzzDecorative'], 'Zzz not decorative child of group')
    for id in ('monkey', 'squirrel'):
        r = st['res'][id]; expect(f'sleep awake {id}', not r['sleeping'] and not r['eyesClosed'] and not r['zzzFlag'], f'{r}')
    # Zzz の位置で画面を撮る
    await pg.evaluate(r"""() => { const I = window.DHT.interior, c = I.characters.duck, g = c.group.position; I._freeze = true;
      I.camera.position.set(g.x - 1.6, 1.25, g.z + 1.2); I.camera.lookAt(g.x, 0.7, g.z); I._visKey = null; I.update(0); I.render(); }""")
    await pg.wait_for_timeout(300)
    await pg.screenshot(path=f'{OUT}/sleep_train_1300_room2_H.png')
    await pg.evaluate("() => { window.DHT.interior._freeze = false; }")
    # DHT.debug.setTime の往復（reload なし）
    seq = []
    for t, want in [('1159', False), ('1200', True), ('1600', False), ('1300', True)]:
        await pg.evaluate(f"window.DHT.debug.setTime('{t}')")
        r = (await pg.evaluate(SLEEP))['res']['duck']
        seq.append({'t': t, 'want': want, 'on': r['on'], 'eyesClosed': r['eyesClosed'], 'zzz': r['zzzFlag']})
        expect(f'setTime {t}', r['on'] == want and r['eyesClosed'] == want and r['zzzFlag'] == want, f'{r}')
    S['debug_setTime_H'] = seq
    # 全住人：見た目 = schedule（この時刻）
    mism = [f'{k}: {v}' for k, v in st['res'].items() if v['on'] != v['sleeping'] or v['zzzFlag'] != v['sleeping'] or (v['eyeMorphs'] and v['eyesClosed'] != v['sleeping']) or (v['zzzDrawn'] and not v['residentDrawn'])]
    S['mismatches_1300'] = mism
    expect('sleep all residents 13:00', not mism, f'{mism}')
    log('sleep', h, seq)
    await ctx.close()
    save()

NANCHK = r"""() => { const t = [...document.querySelectorAll('.panel, .room-hud, #dht-progress, #labels-layer')].map(e => e.innerText).join(' '); return { nan: /NaN/.test(t), undef: /undefined/.test(t) }; }"""

async def part4(b):
    T = R['runtime']
    ctx = await b.new_context(viewport={'width': 1280, 'height': 760})
    before_err = len(R['errors'])
    pg = await load(ctx, AFTER, '?date=2027-01-01&km=1500&timeMode=day&time=1030', 'runtime')
    T['map'] = await pg.evaluate(NANCHK); await pg.screenshot(path=f'{OUT}/smoke_map.png')
    await enter(pg, 'train'); T['train'] = await pg.evaluate(NANCHK); await pg.screenshot(path=f'{OUT}/smoke_train.png')
    await enter(pg, 'ship'); T['ship'] = await pg.evaluate(NANCHK); await pg.screenshot(path=f'{OUT}/smoke_ship.png')
    await pg.evaluate("window.DHT.boarding.leave()")
    await pg.wait_for_function("window.DHT.boarding.state === 'map'", timeout=30000)
    await pg.wait_for_timeout(800)
    T['map_after'] = await pg.evaluate(NANCHK)
    T['errors'] = R['errors'][before_err:]
    for k in ('map', 'train', 'ship', 'map_after'): expect(f'runtime {k}', not T[k]['nan'] and not T[k]['undef'], f'{T[k]}')
    log('runtime', T)
    await ctx.close(); save()

MAPRUN = r"""([n]) => { const app = window.DHT, r = app.renderer, info = r.info; r.info.autoReset = true; const gl = r.getContext(), px = new Uint8Array(4);
  const t0 = performance.now(); for (let i = 0; i < n; i++) { app.labels.update(app.camera, innerWidth, innerHeight); r.render(app.scene, app.camera); } gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  return { frameMs: (performance.now() - t0) / n, draws: info.render.calls, tris: info.render.triangles }; }"""
INTRUN = r"""([n]) => { const I = window.DHT.interior, info = I.renderer.info, gl = I.renderer.getContext(), px = new Uint8Array(4);
  const t0 = performance.now(); for (let i = 0; i < n; i++) { I.update(1 / 60); I.render(); } gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  return { frameMs: (performance.now() - t0) / n, draws: info.render.calls, tris: info.render.triangles }; }"""

INTSETUP = r"""() => { const I = window.DHT.interior, c = I.characters.duck, g = c.group.position; I._freeze = false;
  I.teleport(c.seat.x - Math.sin(c.facing), c.seat.z - Math.cos(c.facing)); I.update(0.016);
  I._freeze = true; I.camera.position.set(g.x - 2.2, 1.2, 1.5); I.camera.lookAt(g.x, 0.8, g.z); I._visKey = null; I.update(0); }"""
STABLE = r"""async ([which]) => { const app = window.DHT; let last = null, same = 0;
  for (let i = 0; i < 120 && same < 4; i++) { await new Promise(r => setTimeout(r, 500));
    const busy = which === 'map' ? (app.terrain.hiPending?.size ?? 0) : 0;
    let d; if (which === 'map') { app.renderer.render(app.scene, app.camera); d = app.renderer.info.render.calls + ':' + app.renderer.info.render.triangles; }
    else { const I = app.interior; I.update(0); I.render(); d = I.renderer.info.render.calls + ':' + I.renderer.info.render.triangles; }
    if (!busy && d === last) same++; else same = 0; last = d; }
  return last; }"""

async def part5(b):
    if not BEFORE: return
    P = R['perf']
    for scene, q, kind in [('map_kyoto_day', '?date=2027-01-01&km=15&timeMode=day', 'kyoto'), ('map_tokyo_center_day', '?date=2027-01-01&km=0&timeMode=day', None)]:
        pages = {}
        for tag, base in [('before', BEFORE), ('after', AFTER)]:
            ctx = await b.new_context(viewport={'width': 960, 'height': 600})
            pg = await load(ctx, base, q, f'perf {tag}')
            if kind == 'kyoto':
                await pg.evaluate("""async () => { const app = window.DHT; app.goPreset({ id: 'qa', label: 'qa', lat: 34.96, lon: 135.72, dist: 55, polar: 56, azimuth: 200 });
                  const t0 = performance.now(); await new Promise(r => setTimeout(r, 300)); while (app.rig.anim && performance.now() - t0 < 60000) await new Promise(r => setTimeout(r, 200)); }""")
            else:
                await pg.evaluate(PRESET, ['tokyo-center', 0, 0, 0])
            await pg.evaluate("() => { window.DHT.mapCtl.disable?.(); }")
            st = await pg.evaluate(STABLE, ['map'])
            run = MAPRUN
            pages_tris = await pg.evaluate("() => ({ riverTris: window.DHT.water.stats.riverTris, riverCount: window.DHT.water.rivers.length, waterMeshes: window.DHT.water.group.children.length })")
            await pg.evaluate(run, [10])
            pages[tag] = (pg, run, st)
            P.setdefault(scene + '_water', {})[tag] = pages_tris
        rounds = {'before': [], 'after': []}
        for r in range(5):
            for tag in (['before', 'after'] if r % 2 == 0 else ['after', 'before']):
                pg, run, _ = pages[tag]
                rounds[tag].append(await pg.evaluate(run, [30]))
        P[scene] = {t: {'frameMsMedian': round(statistics.median(x['frameMs'] for x in v), 3), 'drawsRange': [min(x['draws'] for x in v), max(x['draws'] for x in v)],
                        'trisRange': [min(x['tris'] for x in v), max(x['tris'] for x in v)], 'staticSnapshot': pages[t][2]} for t, v in rounds.items()}
        bb, aa = P[scene]['before'], P[scene]['after']
        P[scene]['frameMsDeltaPct'] = round((aa['frameMsMedian'] - bb['frameMsMedian']) / bb['frameMsMedian'] * 100, 1)
        log('perf', scene, P[scene])
        # 静止 snapshot（時間を進めない 1 frame）の draws / tris。interior は一致を要求。MAP は雲・光などの時間変化で ±数 draw 揺れるので範囲の重なりで判定
        d0, d1 = [int(x.split(':')[0]) for x in (bb['staticSnapshot'], aa['staticSnapshot'])]
        expect(f'perf {scene}', abs(d0 - d1) <= 2, f'draws differ {d0} / {d1}')
        expect(f'perf {scene}', abs(P[scene]['frameMsDeltaPct']) < 10, f'frame ms {P[scene]["frameMsDeltaPct"]}%')
        for pg, _, _ in pages.values(): await pg.context.close()
    save()

async def part6(b):
    T = R['tokyo0km']
    for pid, extra in [('start25', (25, 60, 205)), ('start14', (14, 60, 200))]:
        ctx = await b.new_context(viewport={'width': 1280, 'height': 760})
        pg = await load(ctx, AFTER, '?date=2027-01-01&km=0&timeMode=day', f'tokyo {pid}')
        await pg.evaluate(PRESET, [pid, *extra]); await pg.wait_for_timeout(1500)
        h = await pg.evaluate(LABELS)
        await pg.screenshot(path=f'{OUT}/tokyo0km_{pid}.png')
        T[pid] = {k: h[k] for k in ('startText', 'startShown', 'dotGap', 'notchGap', 'overlapLabels', 'overlapPanels', 'startFont', 'title')}
        log('tokyo', pid, T[pid])
        expect(f'tokyo {pid}', h['startShown'] and h['startText'].startswith('FOREST SCHOOL EXPRESS 0 km'), 'label')
        expect(f'tokyo {pid}', h['dotGap'] is not None and h['dotGap'] >= 10, f'dot gap {h["dotGap"]}')
        expect(f'tokyo {pid}', h['notchGap'] is not None and h['notchGap'] >= 0, f'notch gap {h["notchGap"]}')
        await ctx.close()
    save()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=ARGS)
        for n, fn in [('1', part1), ('2', part2), ('3', part3), ('4', part4), ('5', part5), ('6', part6)]:
            if n in PARTS:
                log('part', n); await fn(b)
        await b.close()
    R['summary'] = {'failures': len(R['failures']), 'errors': len(R['errors'])}
    save()
    log('summary', R['summary'])

asyncio.run(main())
