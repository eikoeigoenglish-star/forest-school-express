"""Snapshot Mode browser QA（Journey Progress の 3 つ目の表示状態）.
Usage: python3 -I tests/qa/qa_snapshot_browser.py <url> <out_dir> [before=<baseline_url>] [parts=flow,dist,names,time,state,perf] [chrome=/usr/bin/google-chrome]
  flow  = Train / Ship × PC（1440×900）/ mobile（390×844・?touch=1）/ tablet（1024×768・768×1024）：
          Bubble → ⛶ → Snapshot（Pane の矩形・車両の screen-space 位置・文字の大きさ）→ ↩ → Bubble（投影が元に戻る）
  dist  = 5 / 110 / 999 / 1325 / 1500 / 2062 km（PC・mobile）：数字がペインからはみ出さない・吹き出しと同じ値
  names = 長い駅名・現在地（PC・mobile）：折り返してペインに収まる
  time  = morning / day / evening / night：Snapshot 中も tod.mode と環境光が Bubble と同じ
  state = TRAIN_JOURNEY / SHIP_JOURNEY / JOURNEY_COMPLETE / PRELAUNCH_EMPTY
  perf  = draw calls・triangles・frame ms（Bubble と Snapshot、同じ位置。before= があれば baseline の Bubble も）
Writes <out_dir>/snapshot_qa_results.json + screenshots. Nothing here changes production code."""
import asyncio, sys, json, os, math, statistics
from playwright.async_api import async_playwright

URL, OUT = sys.argv[1], sys.argv[2]
OPT = dict(a.split('=', 1) for a in sys.argv[3:] if '=' in a)
BEFORE = OPT.get('before')
PARTS = OPT.get('parts', 'flow,dist,names,time,state,perf').split(',')
CHROME = OPT.get('chrome', '/usr/bin/google-chrome')
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
os.makedirs(OUT, exist_ok=True)
PATH = f'{OUT}/snapshot_qa_results.json'
R = json.load(open(PATH)) if os.path.exists(PATH) else {}
for k in ['flow', 'dist', 'names', 'time', 'state', 'perf', 'runtime']:
    R.setdefault(k, {})
R['failures'] = [f for f in R.get('failures', []) if f.split(':')[0] not in PARTS]
def save(): json.dump(R, open(PATH, 'w'), ensure_ascii=False, indent=1)
def log(*a): print(*a, flush=True)
def expect(tag, cond, msg):
    if not cond:
        R['failures'].append(f'{tag}: {msg}'); log('  FAIL', tag, msg)

READY = "document.getElementById('loading')?.classList.contains('is-done') && window.DHT && window.DHT.journeyState && window.DHT.vehicles && window.DHT.vehicles.plan"
VIEWPORTS = {
    'pc': dict(viewport={'width': 1440, 'height': 900}),
    'mobile': dict(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True),
    'tablet_land': dict(viewport={'width': 1024, 'height': 768}, has_touch=True),
    'tablet_port': dict(viewport={'width': 768, 'height': 1024}, has_touch=True),
}
TOUCH = {'pc': '', 'mobile': '&touch=1', 'tablet_land': '&touch=1', 'tablet_port': '&touch=1'}

# Snapshot Pane・景観ペイン・車両・文字の測定（描画に使っている投影 = ずらし込みでの車両位置）
MEASURE = r"""
(() => {
  const s = DHT.snapshotStatus();
  const pane = document.getElementById('dht-snapshot');
  const r = pane.getBoundingClientRect();
  const W = innerWidth, H = innerHeight;
  const q = (sel) => pane.querySelector(sel);
  const box = (el) => { const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, right: b.right, bottom: b.bottom }; };
  const fs = (el) => parseFloat(getComputedStyle(el).fontSize);
  const btn = (sel) => { const b = document.querySelector(sel); return b ? { text: b.innerText.trim(), aria: b.getAttribute('aria-label'), visible: !!b.offsetParent && getComputedStyle(b).visibility !== 'hidden' } : null; };
  const vis = (sel) => { const n = document.querySelector(sel); return !!n && n.offsetParent !== null && getComputedStyle(n).visibility !== 'hidden'; };
  const cam = DHT.camera;
  const texts = [...pane.querySelectorAll('[data-snap]')].map((n) => n.textContent);
  return {
    W, H, status: s, hidden: pane.hidden,
    pane: { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom },
    km: box(q('.snap__km')), station: box(q('.snap__station')), place: box(q('.snap__place')), back: box(q('.snap__back')),
    fontKm: fs(q('[data-snap=km]')), fontStation: fs(q('.snap__station')), fontPlace: fs(q('.snap__place')),
    fontBubbleKm: fs(document.querySelector('.jp .dht-hud__today b')),
    texts, nan: texts.some((t) => /NaN|Infinity|undefined/.test(t)),
    snapBtn: btn('.jp__snap'), backBtn: btn('.snap__back'),
    overlays: { top: vis('.panel--top'), presets: vis('#presets'), help: vis('#help'), bubble: vis('#dht-progress') },
    view: cam.view && cam.view.enabled ? { ox: cam.view.offsetX, oy: cam.view.offsetY } : null,
    mode: DHT.mode(), camPos: cam.position.toArray(), tod: DHT.tod.mode, journey: DHT.journeyState.state,
    bodySnap: document.body.classList.contains('is-snapshot'),
  };
})()
"""

class Page:
    def __init__(self, browser, base, tag):
        self.b, self.base, self.tag = browser, base, tag
        self.errors, self.failed = [], []
    async def open(self, q, vp='pc'):
        self.ctx = await self.b.new_context(**VIEWPORTS[vp])
        self.pg = await self.ctx.new_page()
        self.pg.on('pageerror', lambda e: self.errors.append(f'pageerror {e}'))
        self.pg.on('console', lambda m: self.errors.append(f'console {m.text}') if m.type == 'error' else None)
        self.pg.on('requestfailed', lambda r: self.failed.append(r.url) if r.url.startswith(self.base) else None)
        self.pg.on('response', lambda r: self.failed.append(f'{r.status} {r.url}') if r.status >= 400 and r.url.startswith(self.base) else None)
        await self.pg.goto(f'{self.base}/index.html{q}{TOUCH[vp]}', wait_until='load')
        await self.pg.wait_for_function(READY, timeout=300000)
        await self.pg.wait_for_function('!DHT.vehicles.playing && !DHT.rig.animating', timeout=300000)
        await self.pg.wait_for_timeout(800)
        return self.pg
    async def snapshot(self, on):
        await self.pg.click('.jp__snap' if on else '.snap__back')
        await self.pg.wait_for_function('!DHT.rig.animating', timeout=120000)
        await self.pg.wait_for_function(f'DHT.snapFraming.weight === {1 if on else 0}', timeout=60000)
        await self.pg.wait_for_timeout(600)
    async def close(self):
        await self.ctx.close()

def check_snapshot(tag, m, vp, kind):
    W, H = m['W'], m['H']
    side = W > H
    p = m['pane']
    expect(tag, m['status']['viewMode'] == 'SNAPSHOT', f"viewMode {m['status']['viewMode']}")
    expect(tag, m['status']['layout'] == ('side' if side else 'stack'), f"layout {m['status']['layout']}")
    if side:
        expect(tag, abs(p['x'] - W / 2) <= 1 and abs(p['right'] - W) <= 1 and p['y'] <= 0.5 and abs(p['bottom'] - H) <= 1, f'pane not right half {p}')
        sc = {'x': 0, 'w': W / 2, 'y': 0, 'h': H}
    else:
        expect(tag, p['x'] <= 0.5 and abs(p['right'] - W) <= 1 and p['y'] <= 0.5 and abs(p['bottom'] - H / 2) <= 1, f'pane not top half {p}')
        sc = {'x': 0, 'w': W, 'y': H / 2, 'h': H / 2}
    v = m['status']['vehicle']
    expect(tag, v is not None, 'no vehicle')
    if v:
        cx = sc['x'] + sc['w'] / 2
        expect(tag, v['kind'] in ([kind, 'transfer'] if kind else [v['kind']]), f"vehicle kind {v['kind']} (want {kind})")
        expect(tag, abs(v['x'] - cx) <= sc['w'] * 0.05, f"vehicle x {v['x']:.1f} not at scenery center {cx:.1f}")
        expect(tag, abs(v['x'] - W / 2) > W * 0.15 or not side, f"vehicle at screen center {v['x']:.1f}")
        expect(tag, sc['y'] <= v['y'] <= sc['y'] + sc['h'], f"vehicle y {v['y']:.1f} outside scenery pane")
        m['vehicleDx'] = round(v['x'] - cx, 2)
    for k in ['km', 'station', 'place', 'back']:
        b = m[k]
        expect(tag, b['x'] >= p['x'] - 0.5 and b['right'] <= p['right'] + 0.5 and b['y'] >= p['y'] - 0.5 and b['bottom'] <= p['bottom'] + 0.5, f'{k} overflows pane {b}')
    expect(tag, m['fontKm'] > m['fontStation'] > m['fontPlace'], f"hierarchy {m['fontKm']} {m['fontStation']} {m['fontPlace']}")
    expect(tag, m['fontKm'] > m['fontBubbleKm'], f"snapshot km {m['fontKm']} not larger than bubble {m['fontBubbleKm']}")
    expect(tag, m['backBtn']['text'] == '' and m['backBtn']['aria'], f"back button text {m['backBtn']}")
    expect(tag, not m['nan'], f"NaN/Infinity in {m['texts']}")
    vals = m['status']['values']
    expect(tag, [vals['km'], vals['announce'], vals['target'], vals['place']] == [vals['bubble'][k] for k in ['km', 'announce', 'target', 'place']], f'values differ {vals}')
    expect(tag, m['view'] is not None, 'no view offset while snapshot')
    expect(tag, m['mode'] == 'vehicle', f"mode {m['mode']}")
    expect(tag, not any(m['overlays'].values()), f"overlays visible {m['overlays']}")

async def flow(browser):
    cases = [('train', 'pc', '?date=2027-01-10&km=110&prev=100'), ('ship', 'pc', '?date=2027-02-10&km=1500&prev=1480'),
             ('train', 'mobile', '?date=2027-01-10&km=110&prev=100'), ('ship', 'mobile', '?date=2027-02-10&km=1500&prev=1480'),
             ('train', 'tablet_land', '?date=2027-01-10&km=110&prev=100'), ('ship', 'tablet_port', '?date=2027-02-10&km=1500&prev=1480')]
    for kind, vp, q in cases:
        tag = f'flow:{kind}_{vp}'
        log(tag)
        P = Page(browser, URL, tag)
        pg = await P.open(q, vp)
        b0 = await pg.evaluate(MEASURE)
        expect(tag, b0['status']['viewMode'] == 'BUBBLE', f"start {b0['status']['viewMode']}")
        expect(tag, b0['snapBtn']['visible'] and b0['snapBtn']['text'] == '' and b0['snapBtn']['aria'], f"snapshot button {b0['snapBtn']}")
        expect(tag, b0['view'] is None, 'view offset in bubble')
        await pg.screenshot(path=f'{OUT}/{kind}_{vp}_1_bubble.png')
        await P.snapshot(True)
        m = await pg.evaluate(MEASURE)
        check_snapshot(tag, m, vp, kind)
        await pg.screenshot(path=f'{OUT}/{kind}_{vp}_2_snapshot.png')
        await P.snapshot(False)
        b1 = await pg.evaluate(MEASURE)
        expect(tag, b1['status']['viewMode'] == 'BUBBLE' and b1['hidden'] and b1['view'] is None and not b1['bodySnap'], f"back {b1['status']['viewMode']} view {b1['view']}")
        expect(tag, b1['overlays']['bubble'] and b1['overlays']['top'], f"overlays after back {b1['overlays']}")
        await pg.screenshot(path=f'{OUT}/{kind}_{vp}_3_back_bubble.png')
        # 既存の最小化 / 再展開（regression）
        await pg.click('.jp__min')
        mn = await pg.evaluate('DHT.hud.viewMode')
        dis = await pg.evaluate("getComputedStyle(document.querySelector('.jp__snap')).display")
        await pg.click('.jp__mini')
        ex = await pg.evaluate('DHT.hud.viewMode')
        expect(tag, mn == 'MINIMIZED' and ex == 'BUBBLE', f'minimize {mn} expand {ex}')
        R['flow'][f'{kind}_{vp}'] = {'snapshot': m, 'bubble_before': {k: b0[k] for k in ['status', 'snapBtn', 'view']}, 'bubble_after': {k: b1[k] for k in ['status', 'view', 'overlays']}, 'minimize': [mn, ex], 'errors': P.errors, 'failed': P.failed}
        expect(tag, not P.errors and not P.failed, f'errors {P.errors} failed {P.failed}')
        save()
        await P.close()

async def dist(browser):
    for vp in ['pc', 'mobile']:
        out = {}
        for km in [5, 110, 999, 1325, 1500, 2062]:
            tag = f'dist:{vp}_{km}'
            date = '2027-01-10' if km <= 1325 else '2027-02-10'
            P = Page(browser, URL, tag)
            pg = await P.open(f'?date={date}&km={km}&prev={km}&snapshot=1', vp)
            await pg.wait_for_function('DHT.snapFraming.weight === 1 && !DHT.rig.animating', timeout=120000)
            await pg.wait_for_timeout(600)
            m = await pg.evaluate(MEASURE)
            check_snapshot(tag, m, vp, None)
            await pg.screenshot(path=f'{OUT}/dist_{vp}_{km}.png')
            out[km] = {'texts': m['texts'], 'km': m['km'], 'pane': m['pane'], 'fontKm': m['fontKm'], 'journey': m['journey'], 'vehicle': m['status']['vehicle'], 'vehicleDx': m.get('vehicleDx'), 'errors': P.errors}
            expect(tag, not P.errors, f'errors {P.errors}')
            await P.close()
        R['dist'][vp] = out
        save()

async def names(browser):
    LONG = r"""(() => { const p = document.getElementById('dht-snapshot');
      p.querySelector('[data-snap=ann]').textContent = 'まもなく';
      p.querySelector('[data-snap=target]').textContent = '鹿児島中央駅・鹿児島新港（マルエーフェリー乗り場）';
      p.querySelector('[data-snap=place]').textContent = '静岡県富士市・富士川の東岸（新幹線富士川橋梁の手前・とても長い地名の確認）'; })()"""
    for vp in ['pc', 'mobile']:
        tag = f'names:{vp}'
        P = Page(browser, URL, tag)
        pg = await P.open('?date=2027-01-10&km=1320&prev=1320&snapshot=1', vp)
        await pg.wait_for_function('DHT.snapFraming.weight === 1 && !DHT.rig.animating', timeout=120000)
        real = await pg.evaluate(MEASURE)
        await pg.evaluate(LONG)  # 表示の確認だけ（値は次の setLive で元の値に戻る。再生していないので上書きされない）
        await pg.wait_for_timeout(300)
        m = await pg.evaluate(MEASURE)
        for k in ['km', 'station', 'place']:
            b, p = m[k], m['pane']
            expect(tag, b['x'] >= p['x'] - 0.5 and b['right'] <= p['right'] + 0.5 and b['bottom'] <= p['bottom'] + 0.5, f'{k} overflows {b}')
        sc = await pg.evaluate("[...document.querySelectorAll('#dht-snapshot .snap__station-text, #dht-snapshot .snap__place-text')].map(n => [n.scrollWidth, n.clientWidth, n.getClientRects().length, n.getBoundingClientRect().height])")
        expect(tag, all(s[0] <= s[1] + 1 for s in sc), f'horizontal overflow {sc}')
        await pg.screenshot(path=f'{OUT}/names_{vp}_long.png')
        R['names'][vp] = {'real': real['texts'], 'station': m['station'], 'place': m['place'], 'pane': m['pane'], 'scroll': sc}
        save()
        await P.close()

ENV = "(() => { const e = DHT.env; const o = {}; for (const k of ['sun','hemi','ambient']) { const l = e[k]; if (l && l.color) o[k] = [l.color.getHexString(), +(l.intensity ?? 0).toFixed(4)]; } o.fog = DHT.scene.fog ? DHT.scene.fog.color.getHexString() : null; o.bg = DHT.scene.background && DHT.scene.background.getHexString ? DHT.scene.background.getHexString() : null; o.exposure = DHT.renderer.toneMappingExposure; return o; })()"

async def timeq(browser):
    for tm in ['morning', 'day', 'evening', 'night']:
        tag = f'time:{tm}'
        P = Page(browser, URL, tag)
        pg = await P.open(f'?date=2027-01-10&km=150&prev=150&timeMode={tm}', 'pc')
        e0 = await pg.evaluate(ENV)
        t0 = await pg.evaluate('DHT.tod.mode')
        await P.snapshot(True)
        e1 = await pg.evaluate(ENV)
        t1 = await pg.evaluate('DHT.tod.mode')
        await pg.screenshot(path=f'{OUT}/time_{tm}_snapshot.png')
        expect(tag, t0 == t1 == tm, f'tod {t0} {t1}')
        expect(tag, e0 == e1, f'lighting changed {e0} vs {e1}')
        R['time'][tm] = {'tod': [t0, t1], 'env_bubble': e0, 'env_snapshot': e1, 'errors': P.errors}
        expect(tag, not P.errors, f'errors {P.errors}')
        save()
        await P.close()

async def state(browser):
    cases = {'TRAIN_JOURNEY': '?date=2027-01-10&km=110&prev=100', 'SHIP_JOURNEY': '?date=2027-02-10&km=1500&prev=1480',
             'JOURNEY_COMPLETE': '?date=2027-03-20&km=2062&prev=2050', 'PRELAUNCH_EMPTY': '?date=2026-12-20&km=0&prev=0'}
    for st, q in cases.items():
        tag = f'state:{st}'
        P = Page(browser, URL, tag)
        pg = await P.open(q, 'pc')
        js = await pg.evaluate('DHT.journeyState.state')
        expect(tag, js == st, f'state {js}')
        b0 = await pg.evaluate(MEASURE)
        rec = {'state': js, 'bubble_visible': b0['overlays']['bubble'], 'snap_button_visible': b0['snapBtn']['visible'], 'bubble_values': b0['status']['values']['bubble']}
        if b0['snapBtn']['visible']:
            await P.snapshot(True)
            m = await pg.evaluate(MEASURE)
            check_snapshot(tag, m, 'pc', None)
            rec['snapshot_texts'] = m['texts']
            rec['vehicle'] = m['status']['vehicle']
            await pg.screenshot(path=f'{OUT}/state_{st}_snapshot.png')
            await P.snapshot(False)
        rec['errors'] = P.errors
        expect(tag, not P.errors, f'errors {P.errors}')
        R['state'][st] = rec
        save()
        await P.close()

PERF = r"""
(async () => {
  const r = DHT.renderer; const frames = []; let calls = 0, tris = 0, n = 0;
  await new Promise((res) => { let last = performance.now(); const end = last + 4000;
    const f = () => { const t = performance.now(); frames.push(t - last); last = t; calls += r.info.render.calls; tris += r.info.render.triangles; n++;
      if (t < end) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
  frames.shift(); frames.sort((a, b) => a - b);
  return { frames: frames.length, medianMs: +frames[frames.length >> 1].toFixed(2), meanMs: +(frames.reduce((a, b) => a + b, 0) / frames.length).toFixed(2), drawCalls: Math.round(calls / n), triangles: Math.round(tris / n), canvases: document.querySelectorAll('canvas').length };
})()
"""

async def perf(browser):
    for vp in ['pc', 'mobile']:
        out = {}
        for kind, q in [('train', '?date=2027-01-10&km=110&prev=100'), ('ship', '?date=2027-02-10&km=1500&prev=1480')]:
            P = Page(browser, URL, f'perf:{vp}_{kind}')
            pg = await P.open(q, vp)
            await pg.wait_for_timeout(1500)
            a = await pg.evaluate(PERF)
            await P.snapshot(True)
            await pg.wait_for_timeout(1500)
            b = await pg.evaluate(PERF)
            out[kind] = {'bubble': a, 'snapshot': b}
            expect(f'perf:{vp}_{kind}', b['canvases'] == a['canvases'] == 1, f"canvases {a['canvases']} {b['canvases']}")
            await P.close()
            if BEFORE:
                P0 = Page(browser, BEFORE, f'perf:{vp}_{kind}_before')
                pg0 = await P0.open(q, vp)
                await pg0.wait_for_timeout(1500)
                out[kind]['baseline_bubble'] = await pg0.evaluate(PERF)
                await P0.close()
        R['perf'][vp] = out
        save()

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=CHROME, args=ARGS)
        for part, fn in [('flow', flow), ('dist', dist), ('names', names), ('time', timeq), ('state', state), ('perf', perf)]:
            if part in PARTS:
                await fn(browser)
        await browser.close()
    R['ok'] = not R['failures']
    save()
    log('failures:', len(R['failures']))
    for f in R['failures']:
        log(' ', f)

asyncio.run(main())
