"""【MapV11.1】targeted Browser QA（PC 1440x900・smartphone 390x844）：MAP の星空の視認性の強化・竹生島
Usage: python3 -I tests/qa/qa_mapv111_browser.py <url> <out_dir> [chrome=/usr/bin/google-chrome] [only=pc|sp]
  PC : 通常の夜の MAP・地平線の見える低いカメラ（星の光の量を前の版の記録と比べる・地平線より下に出ない・draw call は点群 1 つ）・
       朝 / 昼 / 夕方は描かない・夕方 → 夜は既存の補間で現れる・東京の夜景・地方の夜景・琵琶湖（広域 / 中域）・竹生島（ラベル・モデル）・
       近江八幡 / 近江八幡の水郷 / 竹生島のラベルが重ならない・runtime error 0
  SP : 星が十分見える・ノイズにならない（明るくなる画素は空の面積の数 % 以下）・竹生島のラベルが画面内・runtime error 0
前の版（MapV11）の同じ視点（sky）の記録：明るくなった画素 PC 207・SP 221（しきい値 6）。
Writes <out_dir>/mapv111_qa_results.json + screenshots. Nothing here changes production code."""
import asyncio, sys, json, os, time
from playwright.async_api import async_playwright
from PIL import Image

BASE, OUT = sys.argv[1].rstrip('/'), sys.argv[2]
OPT = dict(a.split('=', 1) for a in sys.argv[3:] if '=' in a)
CHROME = OPT.get('chrome', '/usr/bin/google-chrome')
OLD = OPT.get('old')  # 前の版（MapV11）を配信している URL。あれば同じ視点・同じ測り方で星の光の量を比べる
ONLY = OPT.get('only')
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
os.makedirs(OUT, exist_ok=True)
PATH = f'{OUT}/mapv111_qa_results.json'
R = {'checks': [], 'failures': [], 'runtime': {}, 'meta': {'base': BASE, 'started': time.strftime('%Y-%m-%dT%H:%M:%S')}}
def save(): json.dump(R, open(PATH, 'w'), ensure_ascii=False, indent=1)
def log(*a): print(*a, flush=True)
def expect(tag, cond, msg, data=None):
    R['checks'].append({'tag': tag, 'ok': bool(cond), 'msg': msg, **({'data': data} if data is not None else {})})
    if not cond:
        R['failures'].append(f'{tag}: {msg} {json.dumps(data, ensure_ascii=False, default=str)[:400] if data is not None else ""}')
        log('  FAIL', tag, msg, json.dumps(data, ensure_ascii=False, default=str)[:600] if data is not None else '')
    else:
        log('  ok  ', tag, msg)
    save()

READY = "document.getElementById('loading')?.classList.contains('is-done') && window.DHT && DHT.cities && DHT.cities.cities.length > 0 && DHT.landmarks && DHT.landmarks.items.length > 0 && DHT.vehicles && DHT.vehicles.plan && DHT.audio && DHT.audio.manifestStatus === 'ready'"
EXTERNAL = ('ERR_TUNNEL_CONNECTION_FAILED', 'jsonp load error', 'ランキングを取得できませんでした', 'GPU stall', 'GL Driver Message')
VPS = {'pc': dict(viewport={'width': 1440, 'height': 900}), 'sp': dict(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2)}
INIT = """
window.__qa = { rejections: [], errors: [] };
addEventListener('unhandledrejection', (e) => window.__qa.rejections.push(String(e.reason && (e.reason.stack || e.reason))));
addEventListener('error', (e) => window.__qa.errors.push(String(e.message)));
"""
NEW = ['館山', '鴨川', '茂原', '銚子', '三浦', '近江八幡', '猿島']
# 表示中のラベル（名前・矩形）
LABELS = """() => [...document.querySelectorAll('.labels > *')].filter((e) => e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden' && Number(getComputedStyle(e).opacity) > 0.05)
  .map((e) => { const r = e.getBoundingClientRect(); return { t: e.textContent.trim(), x: r.x, y: r.y, w: r.width, h: r.height }; })"""
STAR = "(() => { const s = DHT.env.stars; return { visible: s.visible, u: s.material.uniforms.uStars.value, mode: DHT.tod.mode, calls: DHT.renderer.info.render.calls }; })()"
# 画面上の地平線の高さ（カメラの水平方向 4000 km 先を投影した y。CSS px）
HORIZON = "(() => { const v = new (DHT.camera.position.constructor)(); const d = new (DHT.camera.position.constructor)(); DHT.camera.getWorldDirection(d); d.y = 0; d.normalize(); v.copy(DHT.camera.position).addScaledVector(d, 4000); v.project(DHT.camera); return (1 - v.y) * 0.5 * innerHeight; })()"
VIEWS = {
    'tokyo': dict(lat=35.68, lon=139.77, dist=28, polar=62, azimuth=200),
    'regional': dict(lat=34.98, lon=138.38, dist=40, polar=60, azimuth=190),
    'biwawide': dict(lat=35.25, lon=136.12, dist=70, polar=55, azimuth=185),
    'biwamid': dict(lat=35.3, lon=136.13, dist=32, polar=52, azimuth=200),
    'chikubu': dict(lat=35.4214, lon=136.1444, dist=2.2, polar=55, azimuth=200),
    'chikubusp': dict(lat=35.41, lon=136.15, dist=14, polar=50, azimuth=200),
    'sky': dict(lat=34.8, lon=137.5, dist=180, polar=84, azimuth=180),
    'tokyobay': dict(lat=35.35, lon=139.8, dist=45, polar=58, azimuth=200),
    'sarushima': dict(lat=35.2966, lon=139.7105, dist=7, polar=52, azimuth=200),
    'boso': dict(lat=35.25, lon=140.15, dist=110, polar=50, azimuth=180),
    'choshi': dict(lat=35.73, lon=140.83, dist=22, polar=55, azimuth=190),
    'omihachiman': dict(lat=35.13, lon=136.1, dist=24, polar=55, azimuth=190),
}

def overlaps(ls):
    bad = []
    for i, a in enumerate(ls):
        for b in ls[i + 1:]:
            if a['x'] < b['x'] + b['w'] - 1 and b['x'] < a['x'] + a['w'] - 1 and a['y'] < b['y'] + b['h'] - 1 and b['y'] < a['y'] + a['h'] - 1:
                bad.append((a['t'], b['t']))
    return bad

# 同じフレームの状態のまま、星あり / 星なしを続けて描き、canvas の画像を 2 枚取る（時間で変わる灯台・街の瞬きの差を入れない）
TWO = """(() => { const r = DHT.renderer, s = DHT.env.stars, was = s.visible;
  s.visible = true; r.render(DHT.scene, DHT.camera); const a = r.domElement.toDataURL('image/png');
  s.visible = false; r.render(DHT.scene, DHT.camera); const b = r.domElement.toDataURL('image/png');
  s.visible = was; return { a, b, w: r.domElement.width, h: r.domElement.height, cssH: r.domElement.clientHeight }; })()"""

async def two_shots(P, name):
    import base64
    x = await P.ev(TWO)
    pa, pb = f'{OUT}/{name}_canvas_stars.png', f'{OUT}/{name}_canvas_nostars.png'
    open(pa, 'wb').write(base64.b64decode(x['a'].split(',', 1)[1]))
    open(pb, 'wb').write(base64.b64decode(x['b'].split(',', 1)[1]))
    return pa, pb, x['h'] / x['cssH']

def diff_stats(a, b, y_split, ratio=1, thr=6):
    """星あり / 星なし の差：地平線より上で明るくなった画素の数・明るさの差の合計（星の光の量）・地平線より下の画素の数"""
    A = Image.open(a).convert('L'); B = Image.open(b).convert('L')
    pa, pb = A.load(), B.load()
    up = down = 0; light = 0
    ys = int(y_split * ratio)
    for y in range(A.height):
        for x in range(A.width):
            d = pa[x, y] - pb[x, y]
            if d > thr:
                if y < ys: up += 1; light += d
                else: down += 1
    sky = A.width * max(1, min(ys, A.height))
    return {'up': up, 'down': down, 'light': light, 'skyPx': sky, 'ratio': ratio}

def diff_pixels(a, b, y_split, ratio=1, thr=6):
    """星あり / 星なしの 2 枚の差（明るくなった画素）を、地平線より上・下で数える（HUD・ラベルは両方に同じく写るので消える）"""
    A = Image.open(a).convert('L'); B = Image.open(b).convert('L')
    pa, pb = A.load(), B.load()
    up = down = 0
    ys = int(y_split * ratio)
    for y in range(0, A.height, 1):
        for x in range(0, A.width, 1):
            if pa[x, y] - pb[x, y] > thr:
                if y < ys: up += 1
                else: down += 1
    return up, down

def star_pixels(path, box, ratio=1):
    """空の領域（box = x0,y0,x1,y1 の CSS px）で、周りより明るい小さな点（星）の数"""
    im = Image.open(path).convert('L')
    x0, y0, x1, y1 = [int(v * ratio) for v in box]
    px = im.load()
    n = 0
    for y in range(y0 + 2, y1 - 2, 1):
        for x in range(x0 + 2, x1 - 2, 1):
            v = px[x, y]
            bg = (px[x - 2, y] + px[x + 2, y] + px[x, y - 2] + px[x, y + 2]) / 4
            if v - bg > 14 and v >= max(px[x - 1, y], px[x + 1, y], px[x, y - 1], px[x, y + 1]): n += 1
    return n

class Page:
    def __init__(self, browser, tag, vp):
        self.b, self.tag, self.vp = browser, tag, vp
        self.errors, self.bad = [], []
    async def open(self, q):
        self.ctx = await self.b.new_context(**VPS[self.vp])
        await self.ctx.add_init_script(INIT)
        self.pg = await self.ctx.new_page()
        pg = self.pg
        pg.on('pageerror', lambda e: self.errors.append(f'pageerror {e}'))
        pg.on('console', lambda m: self.errors.append(f'console {m.text[:300]}') if m.type == 'error' and not any(x in m.text for x in EXTERNAL) else None)
        pg.on('response', lambda r: self.bad.append(f'{r.status} {r.url}') if r.url.startswith(BASE) and r.status >= 400 else None)
        await pg.goto(f'{BASE}/index.html{q}', wait_until='load')
        await pg.wait_for_function(READY, timeout=300000)
        return pg
    async def ev(self, js, arg=None): return await (self.pg.evaluate(js, arg) if arg is not None else self.pg.evaluate(js))
    async def view(self, name, wait=9000):
        await self.ev("(v) => DHT.goPreset({ id: 'qa', label: 'qa', ...v })", VIEWS[name])
        await self.pg.wait_for_timeout(wait)
    async def rect_label(self, name):
        return await self.ev("""(n) => { const e = [...document.querySelectorAll('.labels > *')].find((x) => x.textContent.trim().replace(/^★/, '') === n && x.offsetParent !== null && getComputedStyle(x).visibility !== 'hidden' && Number(getComputedStyle(x).opacity) > 0.05);
          if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, inView: r.x >= 0 && r.y >= 0 && r.right <= innerWidth && r.bottom <= innerHeight }; }""", name)
    async def runtime(self, tag):
        q = await self.ev("({ rej: window.__qa.rejections, err: window.__qa.errors })")
        R['runtime'][tag] = {'errors': self.errors[:10], 'rejections': q['rej'][:10], 'bad': self.bad[:10]}
        expect(tag, not self.errors and not q['err'], 'runtime error 0', self.errors[:5] + q['err'][:5])
        expect(tag, not q['rej'], 'unhandled rejection 0', q['rej'][:5])
        expect(tag, not self.bad, '同一オリジンの 404 0', self.bad[:5])
    async def close(self): await self.ctx.close()


PREV = {'pc': 207, 'sp': 221}  # MapV11 の QA（同じ視点・同じしきい値）

async def stars_check(P, tag, name):
    pg = P.pg
    await P.view(name)
    horizon = await P.ev(HORIZON)
    await pg.screenshot(path=f'{OUT}/{tag}_night_{name}.png')
    pa, pb, ratio = await two_shots(P, f'{tag}_{name}')
    return diff_stats(pa, pb, horizon, ratio), horizon

async def run_pc(browser):
    tag = 'pc'
    P = Page(browser, tag, 'pc')
    pg = await P.open('?date=2027-01-05&km=200&prev=200&timeMode=night')
    await pg.mouse.click(5, 450)
    await pg.wait_for_timeout(4000)
    s = await P.ev(STAR)
    await pg.screenshot(path=f'{OUT}/pc_night_default.png')
    labs = await P.ev(LABELS)
    expect(tag, s['visible'] and s['u'] == 1 and len(labs) >= 5 and not overlaps(labs), f'通常の夜の MAP：星空を表示・ラベル {len(labs)} 件（重なりなし）', [s, [l['t'] for l in labs][:15]])
    st, hz = await stars_check(P, tag, 'sky')
    R['sky_pc'] = st
    old = R.get('old_pc')
    k = st['light'] / old['light'] if old else None
    expect(tag, old and k >= 2 and st['down'] == 0, f'地平線の見える低いカメラ：星の光の量（明るくなった量の合計）は前の版の {k:.1f} 倍（{old["light"]} → {st["light"]}）・明るくなった画素 {old["up"]} → {st["up"]}・地平線より下 {st["down"]}', [old, st])
    expect(tag, st['up'] / st['skyPx'] < 0.03, f'星は空の {100 * st["up"] / st["skyPx"]:.2f}%（夜空を覆わない・天の川のような帯なし）', st)
    cc = await P.ev("(() => { const r = DHT.renderer, s = DHT.env.stars; s.visible = true; r.render(DHT.scene, DHT.camera); const on = r.info.render.calls; s.visible = false; r.render(DHT.scene, DHT.camera); const off = r.info.render.calls; s.visible = true; return [on, off]; })()")
    calls_on, calls_off = cc
    expect(tag, calls_on - calls_off == 1, f'draw call：星空は点群 1 つ（{calls_on} / {calls_off}）', [calls_on, calls_off])
    jp = await P.ev("getComputedStyle(document.getElementById('dht-progress')).visibility")
    labs = await P.ev(LABELS)
    expect(tag, jp == 'visible' and len(labs) >= 8 and not overlaps(labs), f'低いカメラでもラベル {len(labs)} 件・Journey Progress は表示（HTML は星より手前）', [l['t'] for l in labs][:20])
    for m in ('morning', 'day', 'evening'):
        await P.ev(f"(() => {{ DHT.tod.forced = '{m}'; DHT.tod._check(); }})()")
        await pg.wait_for_function("DHT.tod.t >= 1", timeout=120000)
        await pg.wait_for_timeout(600)
        x = await P.ev(STAR)
        if m == 'day': await pg.screenshot(path=f'{OUT}/pc_day_sky.png')
        expect(tag, not x['visible'] and x['u'] == 0 and x['mode'] == m, f'{m}：星空は描かない', x)
    await P.ev("(() => { DHT.tod.forced = 'night'; DHT.tod._check(); })()")
    us = []
    for _ in range(400):
        x = await P.ev("({ u: DHT.env.stars.material.uniforms.uStars.value, t: DHT.tod.t })")
        us.append(round(x['u'], 3))
        if x['t'] >= 1: break
        await pg.wait_for_timeout(250)
    expect(tag, any(0.05 < u < 0.95 for u in us) and us[-1] == 1 and all(b >= a - 1e-9 for a, b in zip(us, us[1:])), f'夕方 → 夜：既存の補間で徐々に現れる（{us[::max(1, len(us) // 6)]}）', us[:30])
    # 東京・地方の夜景（星は空だけ・ラベルの重なりなし）
    for name in ('tokyo', 'regional'):
        st, hz = await stars_check(P, tag, name)
        labs = await P.ev(LABELS)
        expect(tag, st['down'] == 0 and not overlaps(labs) and len(labs) >= 5, f'{name} の夜景：ラベル {len(labs)} 件（重なりなし）・星で変わる画素 空 {st["up"]} / 地上 {st["down"]}', [st, [l['t'] for l in labs][:15]])
    # 琵琶湖：広域・中域・竹生島
    shown = {}
    for name in ('biwawide', 'biwamid', 'chikubu'):
        await P.view(name)
        want = {'biwawide': [], 'biwamid': ['竹生島'], 'chikubu': ['竹生島']}[name]
        for _ in range(30):
            labs = await P.ev(LABELS)
            if all(n in [l['t'] for l in labs] for n in want): break
            await pg.wait_for_timeout(1000)
        await pg.screenshot(path=f'{OUT}/pc_night_{name}.png')
        names = [l['t'] for l in labs]
        shown[name] = [n for n in names if n in ('竹生島', '近江八幡', '近江八幡の水郷', '安土城跡', '長浜', '彦根城', '琵琶湖')]
        expect(tag, not overlaps(labs) and all(n in names for n in want), f'{name}：ラベル {len(labs)} 件が重ならない（周辺：{shown[name]}）', [l['t'] for l in labs][:30])
    m = await P.ev("(() => { const c = DHT.landmarks.getById('chikubushima'); const s = DHT.landmarks.getById('sarushima'); return { mesh: !!c.mesh, h: c.height, saru: !!s }; })()")
    r = await P.rect_label('竹生島')
    expect(tag, m['mesh'] and m['saru'] and r and r['inView'], '竹生島：小島のモデル（森・社殿・湖岸の鳥居）とラベルが画面内（猿島もそのまま）', [m, r])
    # 昼の竹生島（見た目の確認用）
    await P.ev("(() => { DHT.tod.forced = 'day'; DHT.tod._check(); })()")
    await pg.wait_for_function("DHT.tod.t >= 1", timeout=120000)
    await P.view('chikubu', 6000)
    await pg.screenshot(path=f'{OUT}/pc_day_chikubu.png')
    await P.view('biwamid', 8000)
    await pg.screenshot(path=f'{OUT}/pc_day_biwamid.png')
    j = await P.ev("({ next: document.getElementById('dht-progress').innerText, stations: (DHT.journeyState && JSON.stringify(DHT.journeyState).includes('竹生島')) })")
    expect(tag, '竹生島' not in j['next'] and not j['stations'], '竹生島は Journey Progress・次の駅・journey state に出ない', j['next'][:80])
    await P.runtime(tag)
    await P.close()

async def run_sp(browser):
    tag = 'sp'
    P = Page(browser, tag, 'sp')
    pg = await P.open('?date=2027-01-05&km=200&prev=200&timeMode=night')
    await pg.touchscreen.tap(195, 700)
    st, hz = await stars_check(P, tag, 'sky')
    R['sky_sp'] = st
    old = R.get('old_sp')
    k = st['light'] / old['light'] if old else None
    expect(tag, old and k >= 2 and st['down'] == 0, f'星が十分見える：星の光の量は前の版の {k:.1f} 倍（{old["light"]} → {st["light"]}）・明るくなった画素 {old["up"]} → {st["up"]}・地平線より下 {st["down"]}', [old, st])
    expect(tag, st['up'] / st['skyPx'] < 0.03, f'ノイズにならない：星は空の {100 * st["up"] / st["skyPx"]:.2f}%', st)
    await P.view('chikubusp')
    for _ in range(30):
        r = await P.rect_label('竹生島')
        if r: break
        await pg.wait_for_timeout(1000)
    labs = await P.ev(LABELS)
    await pg.screenshot(path=f'{OUT}/sp_night_chikubu.png')
    expect(tag, r and r['inView'] and not overlaps(labs), '竹生島のラベルが画面内（重なりなし）', [r, [l['t'] for l in labs]])
    await P.runtime(tag)
    await P.close()

async def measure_old(browser):
    """前の版（MapV11）を同じ視点で開き、同じ測り方で星の光の量を記録（比較用。production は変えない）"""
    global BASE
    keep = BASE
    BASE = OLD.rstrip('/')
    try:
        for tag, vp in (('pc', 'pc'), ('sp', 'sp')):
            if ONLY and ONLY != tag: continue
            P = Page(browser, f'old-{tag}', vp)
            await P.open('?date=2027-01-05&km=200&prev=200&timeMode=night')
            st, hz = await stars_check(P, f'old_{tag}', 'sky')
            R[f'old_{tag}'] = st
            log('  old', tag, st)
            await P.close()
    finally:
        BASE = keep

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=CHROME, args=ARGS)
        if OLD: await measure_old(browser)
        for name, fn in (('pc', run_pc), ('sp', run_sp)):
            if ONLY and ONLY != name: continue
            try:
                await fn(browser)
            except Exception as e:
                import traceback
                traceback.print_exc()
                expect(name, False, f'QA の実行が止まりました: {e}')
        await browser.close()
    n = len(R['checks']); f = len(R['failures'])
    R['summary'] = {'checks': n, 'passed': n - f, 'failed': f}
    save()
    log(f'\n{n - f} / {n} pass')
    sys.exit(1 if f else 0)

asyncio.run(main())
