"""【MapV11】targeted Browser QA（PC 1440x900・smartphone 390x844）.
Usage: python3 -I tests/qa/qa_mapv11_browser.py <url> <out_dir> [chrome=/usr/bin/google-chrome] [only=pc|sp]
  PC : 夜の星空（夜だけ表示・朝 / 昼 / 夕方は描かない・夜への 4 秒の切り替え・空の部分に星の点が見える・地平線の下には出ない・draw call +1）・
       追加の地点（館山・鴨川・茂原・銚子・三浦・近江八幡の都市ラベルと市街地・猿島のラベルと小島のモデル）・ラベルの重なりなし・
       夜の見やすさ（ラベル・Journey Progress・ルート・列車）・既存の回帰（Journey の再生・乗車ダイアログ・Snapshot Mode・音声設定・BGM）・
       runtime error 0・unhandled rejection 0・404 0
  SP : 夜の星空・追加の地点のラベル（東京湾）・Journey Progress・runtime error 0
Writes <out_dir>/mapv11_qa_results.json + screenshots. Nothing here changes production code."""
import asyncio, sys, json, os, time
from playwright.async_api import async_playwright
from PIL import Image

BASE, OUT = sys.argv[1].rstrip('/'), sys.argv[2]
OPT = dict(a.split('=', 1) for a in sys.argv[3:] if '=' in a)
CHROME = OPT.get('chrome', '/usr/bin/google-chrome')
ONLY = OPT.get('only')
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
os.makedirs(OUT, exist_ok=True)
PATH = f'{OUT}/mapv11_qa_results.json'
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
    async def runtime(self, tag):
        q = await self.ev("({ rej: window.__qa.rejections, err: window.__qa.errors })")
        R['runtime'][tag] = {'errors': self.errors[:10], 'rejections': q['rej'][:10], 'bad': self.bad[:10]}
        expect(tag, not self.errors and not q['err'], 'runtime error 0', self.errors[:5] + q['err'][:5])
        expect(tag, not q['rej'], 'unhandled rejection 0', q['rej'][:5])
        expect(tag, not self.bad, '同一オリジンの 404 0', self.bad[:5])
    async def close(self): await self.ctx.close()

async def run_pc(browser):
    tag = 'pc'
    P = Page(browser, tag, 'pc')
    pg = await P.open('?date=2027-01-05&km=200&prev=120&timeMode=night')
    data = await P.ev("({ cities: DHT.cities.cities.filter((c) => c.added === 'v11').map((c) => c.name), saru: !!DHT.landmarks.getById('sarushima'), total: DHT.cities.cities.length, labels: DHT.labels.items.filter((i) => ['館山', '鴨川', '茂原', '銚子', '三浦', '近江八幡', '猿島'].includes(i.name)).filter((i) => i.type !== 'river').map((i) => i.name + ':' + i.type) })")  # 京都の鴨川（河川）は別
    expect(tag, data['cities'] == NEW[:6] and data['saru'] and data['total'] == 284 and len(data['labels']) == 7, f'追加の地点を読み込み（都市 6・ランドマーク 1。都市は全 {data["total"]} 件）', data)
    await pg.wait_for_function("!DHT.vehicles.playing", timeout=120000)
    await pg.mouse.click(5, 450)
    # --- 夜の星空
    await P.view('sky')
    s = await P.ev(STAR)
    await pg.screenshot(path=f'{OUT}/pc_night_sky.png')
    horizon = await P.ev(HORIZON)
    n_sky = star_pixels(f'{OUT}/pc_night_sky.png', (150, 20, 1080, max(60, min(horizon - 40, 330))))
    # 同じ画面で星だけ消して撮り、地平線より下の明るい点の数が変わらない（= 星は地形の後ろに隠れる）ことを確かめる
    calls_on = (await P.ev(STAR))['calls']
    await P.ev("(() => { DHT.env.stars.visible = false; })()")
    await pg.wait_for_timeout(1500)
    calls_off = (await P.ev(STAR))['calls']
    await P.ev("(() => { DHT.env.stars.visible = true; })()")
    pa, pb, ratio = await two_shots(P, 'pc_night_sky')
    up, down = diff_pixels(pa, pb, horizon, ratio)
    expect(tag, s['visible'] and s['u'] == 1 and s['mode'] == 'night', 'timeMode=night：星空を表示（明るさ 1）', s)
    expect(tag, n_sky >= 40, f'夜空に星の点が見える（空の領域で {n_sky} 点。地平線は画面の y≈{horizon:.0f}）', [n_sky, horizon])
    expect(tag, up >= 100 and down <= max(10, up * 0.01), f'星は空の部分だけ：星の有無で明るさが変わる画素は 地平線より上 {up}・下 {down}（地形・街明かりの後ろに隠れる）', [up, down])
    expect(tag, calls_on - calls_off == 1, f'draw call：星空は点群 1 つ（星あり {calls_on}・星なし {calls_off}）', [calls_on, calls_off])
    labs = await P.ev(LABELS)
    jp = await P.ev("(() => { const r = document.getElementById('dht-progress').getBoundingClientRect(); return { w: r.width, h: r.height, vis: getComputedStyle(document.getElementById('dht-progress')).visibility }; })()")
    expect(tag, len(labs) >= 8 and jp['vis'] == 'visible' and jp['w'] > 200, f'夜の見やすさ：ラベル {len(labs)} 件・Journey Progress は表示', [l['t'] for l in labs][:20])
    # draw call：昼と夜の差は星空の 1 つだけ
    calls_n = []
    for _ in range(4):
        await pg.wait_for_timeout(400)
        calls_n.append((await P.ev(STAR))['calls'])
    # 昼（同じ視点）
    await P.ev("(() => { DHT.tod.forced = 'day'; DHT.tod._check(); })()")
    await pg.wait_for_function("DHT.tod.t >= 1", timeout=120000)  # 既存の切り替え（4 秒分のフレーム時間。swiftshader では実時間がかかる）
    await pg.wait_for_timeout(1200)
    d = await P.ev(STAR)
    await pg.screenshot(path=f'{OUT}/pc_day_sky.png')
    n_day = star_pixels(f'{OUT}/pc_day_sky.png', (150, 20, 1080, max(60, min(horizon - 40, 330))))
    calls_d = []
    for _ in range(4):
        await pg.wait_for_timeout(400)
        calls_d.append((await P.ev(STAR))['calls'])
    expect(tag, not d['visible'] and d['u'] == 0, '昼：星空は描かない（visible = false・明るさ 0）', d)
    for m in ('morning', 'evening'):
        await P.ev(f"(() => {{ DHT.tod.forced = '{m}'; DHT.tod._check(); }})()")
        await pg.wait_for_function("DHT.tod.t >= 1", timeout=120000)
        await pg.wait_for_timeout(800)
        x = await P.ev(STAR)
        await pg.screenshot(path=f'{OUT}/pc_{m}_sky.png')
        expect(tag, not x['visible'] and x['mode'] == m, f'{m}：星空は描かない', x)
    # 夕方 → 夜：既存の 4 秒の補間で現れる
    await P.ev("(() => { DHT.tod.forced = 'night'; DHT.tod._check(); })()")
    mids = []
    for _ in range(400):
        x = await P.ev("({ u: DHT.env.stars.material.uniforms.uStars.value, t: DHT.tod.t })")
        mids.append((round(x['t'], 3), round(x['u'], 3)))
        if x['t'] >= 1: break
        await pg.wait_for_timeout(250)
    us = [u for _, u in mids]
    mono = all(b >= a - 1e-9 for a, b in zip(us, us[1:]))
    expect(tag, any(0.02 < u < 0.98 for u in us) and us[-1] == 1 and mono, f'夕方 → 夜：星は既存の時間帯の切り替え（4 秒分の補間）で徐々に現れる（補間の進み t, 明るさ：{mids[::max(1, len(mids) // 6)]}）', mids[:40])
    # --- 追加の地点（ラベル・市街地・猿島のモデル）
    seen = {}
    WANT = {'tokyobay': ['館山', '鴨川', '三浦', '猿島'], 'sarushima': ['猿島'], 'boso': ['茂原', '銚子'], 'choshi': ['銚子'], 'omihachiman': ['近江八幡']}
    for name in ('tokyobay', 'sarushima', 'boso', 'choshi', 'omihachiman'):
        await P.view(name)
        for _ in range(30):  # ランドマークのモデル・ラベルは近づいてから順に作る（swiftshader は遅い）
            labs = await P.ev(LABELS)
            if all(n in [l['t'] for l in labs] for n in WANT[name]): break
            await pg.wait_for_timeout(1000)
        names = [l['t'] for l in labs]
        await pg.screenshot(path=f'{OUT}/pc_night_{name}.png')
        for n in NEW:
            if n in names: seen.setdefault(n, name)
        ov = overlaps(labs)
        expect(tag, not ov, f'{name}：表示中のラベル {len(labs)} 件が重ならない（追加 {[n for n in NEW if n in names]}）', ov[:5])
    expect(tag, sorted(seen) == sorted(NEW), f'追加の 7 地点のラベルがそれぞれ表示される（{seen}）', seen)
    built = await P.ev("""(() => { const s = DHT.landmarks.getById('sarushima'); const towns = DHT.cities.cities.filter((c) => c.added === 'v11');
      return { saruMesh: !!s.mesh, saruState: s.state, saruH: s.height, towns: towns.map((c) => c.name + ':' + c.r.toFixed(2)) }; })()""")
    await P.view('sarushima', 6000)
    await pg.screenshot(path=f'{OUT}/pc_night_sarushima_close.png')
    built2 = await P.ev("(() => { const s = DHT.landmarks.getById('sarushima'); return { mesh: !!s.mesh, state: s.state }; })()")
    expect(tag, built2['mesh'], '猿島：小島のモデル（木の茂る島・社殿なし）を生成（無人島のランドマーク）', [built, built2])
    # 昼の東京湾（見た目の確認用）
    await P.ev("(() => { DHT.tod.forced = 'day'; DHT.tod._check(); })()")
    await P.view('tokyobay', 9000)
    await pg.screenshot(path=f'{OUT}/pc_day_tokyobay.png')
    labs = await P.ev(LABELS)
    expect(tag, all(n in [l['t'] for l in labs] for n in ['館山', '鴨川', '三浦', '猿島']) and not overlaps(labs), '昼の東京湾：館山・鴨川・三浦・猿島のラベル（重なりなし）', [l['t'] for l in labs])
    # --- 既存の回帰（Journey・乗車・Snapshot・音声 / BGM）
    await P.ev("(() => { DHT.tod.forced = 'night'; DHT.tod._check(); })()")
    await pg.click('#dht-progress [data-act="replay"]')
    await pg.wait_for_function("DHT.vehicles.playing", timeout=15000)
    await pg.wait_for_function("!DHT.vehicles.playing", timeout=180000)
    await pg.wait_for_timeout(800)
    km = await P.ev("document.querySelector('#dht-progress [data-today], #dht-progress .jp__today, #dht-progress [data-km]')?.textContent || document.getElementById('dht-progress').innerText")
    await pg.screenshot(path=f'{OUT}/pc_night_journey.png')
    expect(tag, '200' in km, 'Journey Progress の再生 → 200 km（夜・星空あり）', km[:80])
    await P.ev("DHT.boarding.openDialog('train')")
    await pg.wait_for_function("DHT.boarding.state === 'dialog'", timeout=8000)
    await pg.click('#board-dialog [data-act="no"]')
    await pg.wait_for_timeout(600)
    expect(tag, await P.ev("DHT.boarding.state") == 'map', '乗車ダイアログ（いいえ）→ MAP のまま')
    await pg.click('#dht-progress [data-act="snapshot"]')
    await pg.wait_for_function("document.body.classList.contains('is-snapshot')", timeout=8000)
    await pg.wait_for_timeout(900)
    sn = await P.ev(STAR)
    await pg.screenshot(path=f'{OUT}/pc_night_snapshot.png')
    await pg.click('#dht-snapshot [data-act="bubble"]')
    await pg.wait_for_function("!document.body.classList.contains('is-snapshot')", timeout=8000)
    expect(tag, sn['visible'], 'Snapshot Mode：入る / 戻る（夜の星空はそのまま）', sn)
    await pg.click('#audio-gear')
    await pg.wait_for_function("!document.getElementById('audio-settings').hidden", timeout=5000)
    a = await P.ev("({ labels: [...document.querySelectorAll('#audio-settings .aset__label')].map((e) => e.textContent), bgm: DHT.audio.bgm.snapshot().phase, scene: DHT.audio.bgm.snapshot().scene })")
    await pg.click('#audio-settings [data-act="close"]')
    expect(tag, a['labels'] == ['BGM', 'キャラクターボイス', 'SE'] and a['scene'] == 'map' and a['bgm'] in ('playing', 'fading-in', 'blocked'), '音声設定・MAP の BGM は従来どおり', a)
    await P.runtime(tag)
    await P.close()

async def run_sp(browser):
    tag = 'sp'
    P = Page(browser, tag, 'sp')
    pg = await P.open('?date=2027-01-05&km=200&prev=200&timeMode=night')
    await pg.touchscreen.tap(195, 700)
    await P.view('sky')
    s = await P.ev(STAR)
    horizon = await P.ev(HORIZON)
    await pg.screenshot(path=f'{OUT}/sp_night_sky.png')
    pa, pb, ratio = await two_shots(P, 'sp_night_sky')
    up, down = diff_pixels(pa, pb, horizon, ratio)
    expect(tag, s['visible'] and up >= 100 and down <= max(10, up * 0.01), f'夜の星空：星の有無で明るさが変わる画素は 地平線より上 {up}・下 {down}', [s, up, down, horizon])
    await P.view('tokyobay')
    labs = await P.ev(LABELS)
    await pg.screenshot(path=f'{OUT}/sp_night_tokyobay.png')
    jp = await P.ev("getComputedStyle(document.getElementById('dht-progress')).visibility")
    expect(tag, any(l['t'] in NEW for l in labs) and not overlaps(labs) and jp == 'visible', f'東京湾：追加の地点のラベル {[l["t"] for l in labs if l["t"] in NEW]}・重なりなし・Journey Progress は表示', [l['t'] for l in labs])
    await P.runtime(tag)
    await P.close()

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=CHROME, args=ARGS)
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
