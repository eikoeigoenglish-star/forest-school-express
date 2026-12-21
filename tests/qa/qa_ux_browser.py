"""【UX】UX 5 点の targeted Browser QA（PC 1440x900・smartphone 390x844）.
Usage: python3 -I tests/qa/qa_ux_browser.py <url> <out_dir> [chrome=/usr/bin/google-chrome]
  PC : fresh storage で BGM 20%・保存済みの値の維持・Snapshot の再生ボタン・Snapshot から Train / Ship の乗車（キャンセル・Esc・はい）・
       案内バルーン（当日 0 km・未再生でも MAP 表示から 2 秒・停止から 2 秒・Snapshot では出さず終了から 2 秒・確認ダイアログを開いた乗り物はこのページでは再表示しない・
       文言・1 個だけ・位置）・車両クリック → 乗車ダイアログ・列車の左舷の通路を最後部まで歩く・
       M / Y の食事位置・BGM と ボイスの smoke・runtime error 0
  SP : 当日 0 km で 2 秒後に表示・Snapshot では出さず終了から 2 秒・Snapshot の再生ボタン（タップ）・Train / Ship のタップ → 乗車ダイアログ・「タップして乗車 / 乗船できます」・バルーンが画面内・
       M / Y の食事位置・runtime error 0
Writes <out_dir>/ux_qa_results.json + screenshots. Nothing here changes production code."""
import asyncio, sys, json, os, time
from playwright.async_api import async_playwright

BASE, OUT = sys.argv[1].rstrip('/'), sys.argv[2]
OPT = dict(a.split('=', 1) for a in sys.argv[3:] if '=' in a)
CHROME = OPT.get('chrome', '/usr/bin/google-chrome')
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
os.makedirs(OUT, exist_ok=True)
PATH = f'{OUT}/ux_qa_results.json'
R = {'checks': [], 'failures': [], 'runtime': {}, 'meta': {'base': BASE, 'started': time.strftime('%Y-%m-%dT%H:%M:%S')}}
def save(): json.dump(R, open(PATH, 'w'), ensure_ascii=False, indent=1)
def log(*a): print(*a, flush=True)
def expect(tag, cond, msg, data=None):
    R['checks'].append({'tag': tag, 'ok': bool(cond), 'msg': msg, **({'data': data} if data is not None else {})})
    if not cond:
        R['failures'].append(f'{tag}: {msg} {json.dumps(data, ensure_ascii=False, default=str)[:300] if data is not None else ""}')
        log('  FAIL', tag, msg, data if data is not None else '')
    else:
        log('  ok  ', tag, msg)

READY = "document.getElementById('loading')?.classList.contains('is-done') && window.DHT && window.DHT.journeyState && window.DHT.vehicles && window.DHT.vehicles.plan && window.DHT.audio && DHT.audio.manifestStatus === 'ready'"
EXTERNAL = ('ERR_TUNNEL_CONNECTION_FAILED', 'jsonp load error', 'ランキングを取得できませんでした', 'GPU stall', 'GL Driver Message')
VPS = {'pc': dict(viewport={'width': 1440, 'height': 900}), 'sp': dict(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2)}
INIT = """
window.__qa = { rejections: [], errors: [] };
addEventListener('unhandledrejection', (e) => window.__qa.rejections.push(String(e.reason && (e.reason.stack || e.reason))));
addEventListener('error', (e) => window.__qa.errors.push(String(e.message)));
// 【UX】案内バルーンの条件の記録：読み込み完了・移動中・条件（boardHint.ready）・表示・Snapshot・boarding.state の変化を毎フレーム（performance.now）
(function () { const L = (window.__hlog = []); let st = {};
  const tick = () => { const D = window.DHT; if (D && D.boardHint && D.vehicles && D.boarding) { const now = performance.now();
      const cur = { load: !!(document.getElementById('loading') && document.getElementById('loading').classList.contains('is-done')), playing: !!D.vehicles.playing, ready: !!D.boardHint.ready,
        visible: !!D.boardHint.visible, canBoard: !!D.boarding.o.canBoard(), snap: document.body.classList.contains('is-snapshot'), state: D.boarding.state };
      for (const k in cur) if (cur[k] !== st[k]) L.push([now, k, cur[k]]); st = cur; }
    requestAnimationFrame(tick); };
  requestAnimationFrame(tick); })();
"""
KEY = 'forestSchoolExpress.audioSettings.v1'
# 停止 → バルーンの時刻を毎フレーム記録（performance.now）
WATCH = """(() => { const w = (window.__hint = { stopAt: null, shownAt: null, playing: [], frames: 0 }); let was = DHT.vehicles.playing;
  const tick = () => { const p = DHT.vehicles.playing; const now = performance.now(); w.frames++;
    if (was && !p && w.stopAt == null) w.stopAt = now;
    if (w.stopAt != null && w.shownAt == null && DHT.boardHint.visible) w.shownAt = now;
    if (p && w.shownAt == null) w.sawPlaying = true; was = p; requestAnimationFrame(tick); }; requestAnimationFrame(tick); })()"""
HINT = """(() => { const el = document.getElementById('board-hint'); const r = el.getBoundingClientRect(); const s = DHT.boardHint.snapshot();
  const jp = document.getElementById('dht-progress'); const jr = jp.getBoundingClientRect(); const jpVis = getComputedStyle(jp).visibility !== 'hidden' && !jp.hidden;
  const k = s.kind || 'train'; const o = DHT.vehicles[k]; const v = new (DHT.camera.position.constructor)(o.position.x, (o.userData.baseY ?? o.position.y) + 0.02, o.position.z).project(DHT.camera);
  const vx = (v.x + 1) * 0.5 * innerWidth, vy = (1 - v.y) * 0.5 * innerHeight;
  const ov = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  return { ...s, count: document.querySelectorAll('#board-hint, .board-hint').length, hidden: el.hidden, rect: { x: r.x, y: r.y, w: r.width, h: r.height }, inView: r.x >= 0 && r.y >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
    overJP: jpVis && ov(r, jr), coversVehicle: vx > r.left && vx < r.right && vy > r.top && vy < r.bottom, vehicle: { x: vx, y: vy }, dom: el.textContent }; })()"""
VEH = """((k) => { const o = DHT.vehicles[k]; const v = new (DHT.camera.position.constructor)(o.position.x, (o.userData.baseY ?? o.position.y) + 0.02, o.position.z).project(DHT.camera);
  return { x: (v.x + 1) * 0.5 * innerWidth, y: (1 - v.y) * 0.5 * innerHeight, behind: v.z > 1 }; })"""

def last_t(L, k, v, before=None):
    ts = [t for t, kk, vv in L if kk == k and vv == v and (before is None or t <= before)]
    return ts[-1] if ts else None
def first_t(L, k, v, after=0):
    ts = [t for t, kk, vv in L if kk == k and vv == v and t >= after]
    return ts[0] if ts else None
def ever(L, k, v, a=0, b=float('inf')): return any(kk == k and vv == v and a <= t <= b for t, kk, vv in L)

# 記録（__hlog）の最後の visible が true になるまで待つ（表示されたフレームを記録が拾ってから読む）
LOGVIS = "(() => { const v = (window.__hlog || []).filter((e) => e[1] === 'visible'); return v.length > 0 && v[v.length - 1][2] === true; })()"

class Page:
    def __init__(self, browser, tag, vp):
        self.b, self.tag, self.vp = browser, tag, vp
        self.errors, self.bad = [], []
    async def open(self, q, storage=None):
        self.ctx = await self.b.new_context(**VPS[self.vp])
        init = INIT + (f"try {{ if (!sessionStorage.getItem('__qaInit')) {{ localStorage.setItem('{KEY}', {json.dumps(storage)}); sessionStorage.setItem('__qaInit', '1'); }} }} catch (e) {{}}" if storage else '')
        await self.ctx.add_init_script(init)
        self.pg = await self.ctx.new_page()
        pg = self.pg
        pg.on('pageerror', lambda e: self.errors.append(f'pageerror {e}'))
        pg.on('console', lambda m: self.errors.append(f'console {m.text[:300]}') if m.type == 'error' and not any(x in m.text for x in EXTERNAL) else None)
        pg.on('response', lambda r: self.bad.append(f'{r.status} {r.url}') if r.url.startswith(BASE) and r.status >= 400 else None)
        await pg.goto(f'{BASE}/index.html{q}', wait_until='load')
        await pg.wait_for_function(READY, timeout=300000)
        return pg
    async def ev(self, js, arg=None): return await (self.pg.evaluate(js, arg) if arg is not None else self.pg.evaluate(js))
    async def press(self, sel):
        await (self.pg.click(sel) if self.vp == 'pc' else self.pg.tap(sel))
    async def at(self, x, y):
        if self.vp == 'pc': await self.pg.mouse.click(x, y)
        else: await self.pg.touchscreen.tap(x, y)
    async def wait_stop_and_hint(self, timeout=90000):
        await self.pg.wait_for_function("window.__hint && window.__hint.shownAt != null", timeout=timeout)
        return await self.ev("({ stopAt: window.__hint.stopAt, shownAt: window.__hint.shownAt, delay: (window.__hint.shownAt - window.__hint.stopAt) / 1000, frames: window.__hint.frames })")
    async def runtime(self, tag):
        q = await self.ev("({ rej: window.__qa.rejections, err: window.__qa.errors, nan: /\\bNaN\\b|Infinity/.test(document.body.innerText) })")
        R['runtime'][tag] = {'errors': self.errors[:10], 'rejections': q['rej'][:10], 'nan': q['nan'], 'bad': self.bad[:10]}
        expect(tag, not self.errors and not q['err'], 'runtime error 0', self.errors[:5] + q['err'][:5])
        expect(tag, not q['rej'], 'unhandled rejection 0', q['rej'][:5])
        expect(tag, not self.bad and not q['nan'], '同一オリジンの 404 0・NaN / Infinity 0', self.bad[:5])
    async def close(self): await self.ctx.close()
    async def hlog(self): return await self.ev("window.__hlog")

async def dialog_title(P):
    await P.pg.wait_for_function("DHT.boarding.state === 'dialog'", timeout=10000)
    return await P.ev("document.getElementById('board-dialog-title').textContent")

async def click_vehicle(P, kind):
    v = await P.ev(VEH + f"('{kind}')")
    await P.at(v['x'], v['y'])
    return v

# ------------------------------------------------------------------------------------------------
async def pc(browser):
    tag = 'pc'
    log('== pc')
    # --- (1) fresh storage：BGM 20%
    P = Page(browser, 'pc:bgm', 'pc')
    pg = await P.open('?date=2027-01-05&km=200&prev=200')
    s = await P.ev("({ s: DHT.audio.settings.snapshot(), stored: localStorage.getItem('forestSchoolExpress.audioSettings.v1') })")
    # --- (4) 当日 0 km（prev = km）・Journey 未再生・最初から止まっている → MAP 表示から 2 秒後にバルーン
    await pg.wait_for_function(LOGVIS, timeout=30000)
    L = await P.hlog()
    h0 = await P.ev(HINT)
    z = await P.ev("({ raw: DHT.journeyState.rawDistance, live: DHT.vehicles.liveKm, playing: DHT.vehicles.playing })")
    await pg.screenshot(path=f'{OUT}/pc_0km_hint.png')
    tl, tr, tv = first_t(L, 'load', True), last_t(L, 'ready', True), first_t(L, 'visible', True)
    R['zeroKm'] = {'load': tl, 'ready': tr, 'shown': tv, 'log': L[:40]}
    expect(tag, not ever(L, 'playing', True) and z['raw'] == 200 and float(z['live']) == 200, '当日 0 km：Journey は再生されず（一度も動かない）車両は最初から止まっている', z)
    tc = last_t(L, 'canBoard', True, tv)
    expect(tag, 1.95 <= (tv - tr) / 1000 <= 3.5 and tc is not None and abs(tc - tr) < 1, f'当日 0 km・未再生でも、MAP が操作できるようになって（読み込み完了 → 最初のカメラ移動が終わり車両をクリックできる = {(tc - tl) / 1000:.2f} 秒）から {(tv - tr) / 1000:.2f} 秒でバルーン', R['zeroKm'])
    expect(tag, h0['text'] == '列車をクリックして乗車できます' and h0['count'] == 1 and h0['inView'] and not h0['overJP'] and not h0['coversVehicle'], f'0 km の文言・1 個・画面内・Journey Progress と車両を避ける：{h0["text"]}', h0)
    await P.at(5, 450)
    await pg.wait_for_timeout(1800)
    g = await P.ev("(() => { const el = DHT.audio.bgm.buffers.get('./audio/bgm/map.mp3'); return el && el.__fseGain ? { gain: el.__fseGain.gain.value, paused: el.paused } : null; })()")
    expect(tag, s['s'] == {'bgmEnabled': True, 'bgmVolume': 20, 'voiceEnabled': True, 'voiceVolume': 100} and s['stored'] is None, 'fresh storage：BGM 20%・ボイス 100%（読んだだけでは保存しない）', s)
    expect(tag, g and not g['paused'] and abs(g['gain'] - 0.2) < 0.01, f'MAP BGM が 20%（gain {g and g["gain"]}）で鳴る', g)
    await pg.click('#audio-gear')
    await pg.wait_for_timeout(300)
    pct = await P.ev("document.querySelector('[data-aset-out=bgmVolume]').textContent + ' / ' + document.querySelector('input[data-aset=bgmVolume]').value")
    await pg.screenshot(path=f'{OUT}/pc_settings_default20.png')
    expect(tag, pct == '20% / 20', f'設定モーダル：BGM {pct}', pct)
    await pg.keyboard.press('Escape')
    await P.runtime('pc:bgm')
    await P.close()
    # --- (1) 保存済みの 30% / 80% はそのまま
    for v in [30, 80]:
        raw = json.dumps({'bgmEnabled': True, 'bgmVolume': v, 'voiceEnabled': True, 'voiceVolume': 100})
        P = Page(browser, f'pc:bgm{v}', 'pc')
        pg = await P.open('?date=2027-01-05&km=200&prev=200', storage=raw)
        s = await P.ev("({ v: DHT.audio.settings.bgmVolume, stored: localStorage.getItem('forestSchoolExpress.audioSettings.v1') })")
        await pg.reload(wait_until='load')
        await pg.wait_for_function(READY, timeout=300000)
        s2 = await P.ev("({ v: DHT.audio.settings.bgmVolume, stored: localStorage.getItem('forestSchoolExpress.audioSettings.v1') })")
        expect(tag, s['v'] == v and s['stored'] == raw and s2['v'] == v and s2['stored'] == raw, f'保存済みの BGM {v}% はそのまま（再読み込み後も・保存値を書き換えない）', [s, s2])
        await P.close()

    # --- (4) Train が止まって 2 秒後のバルーン・(3) 車両クリック → 乗車ダイアログ
    P = Page(browser, 'pc:train', 'pc')
    pg = await P.open('?date=2027-01-05&km=200&prev=120&time=0700&debug=1')  # 列車が 120 → 200 km を動く。07:00 は M の朝食（Dining & Lounge）
    await P.ev(WATCH)
    early = await P.ev("DHT.boardHint.snapshot()")
    t = await P.wait_stop_and_hint()
    h = await P.ev(HINT)
    await pg.screenshot(path=f'{OUT}/pc_train_hint.png')
    expect(tag, not early['visible'], '移動中（読み込み直後〜再生中）はバルーンを出さない', early)
    expect(tag, 1.95 <= t['delay'] <= 3.5, f'停止から {t["delay"]:.2f} 秒後に表示（2 秒 + 描画 1 フレーム以内。swiftshader は 1 フレーム約 0.8 秒）', t)
    expect(tag, h['text'] == '列車をクリックして乗車できます' and h['dom'] == h['text'] and h['kind'] == 'train', f'Train の文言（PC）：{h["text"]}', h)
    expect(tag, h['count'] == 1 and h['inView'] and not h['overJP'] and not h['coversVehicle'], 'バルーンは 1 個・画面内・Journey Progress に掛からない・車両を隠さない', h)
    await pg.wait_for_timeout(2500)
    h2 = await P.ev(HINT)
    expect(tag, h2['shows'] == 1 and h2['count'] == 1 and h2['visible'], '数秒たっても 1 個のまま（同じ停止イベント）', h2)
    # 再生ボタン → 再び動く → 消える → 止まって 2 秒後にまた 1 個
    await P.ev("document.querySelector('#dht-progress [data-act=replay]').click()")
    await pg.wait_for_function("DHT.vehicles.playing", timeout=10000)
    hv = await P.ev("DHT.boardHint.snapshot()")
    expect(tag, not hv['visible'], '再生ボタンで再び動くとバルーンは消える', hv)
    await P.ev(WATCH)
    t2 = await P.wait_stop_and_hint()
    h3 = await P.ev(HINT)
    expect(tag, h3['visible'] and h3['shows'] == 2 and h3['count'] == 1 and 1.95 <= t2['delay'] <= 3.5, f'次の停止でまた 1 個（{t2["delay"]:.2f} 秒後）', [h3['shows'], t2])
    # 車両クリック → 乗車ダイアログ → バルーンは消える。キャンセルしても戻らない
    v = await click_vehicle(P, 'train')
    title = await dialog_title(P)
    hd = await P.ev("DHT.boardHint.snapshot()")
    expect(tag, '乗車しますか' in title and not hd['visible'], f'列車をクリック → 「{title}」・バルーンは消える', [v, hd])
    await pg.click('#board-dialog [data-act="no"]')
    await pg.wait_for_timeout(1200)
    await pg.wait_for_timeout(4500)
    L = await P.hlog()
    tm = last_t(L, 'state', 'map')
    st = await P.ev("({ v: DHT.boardHint.visible, state: DHT.boarding.state, ack: DHT.boardHint.snapshot().acknowledged })")
    expect(tag, st['state'] == 'map' and not st['v'] and not ever(L, 'visible', True, tm) and st['ack'] == ['train'], 'いいえ → MAP に戻って 4.5 秒たっても再表示しない（確認ダイアログを開いた列車はこのページでは案内しない）', st)
    # 再生ボタンで動いて止まっても、ダイアログを開いた列車には出さない
    await P.ev("document.querySelector('#dht-progress [data-act=replay]').click()")
    await pg.wait_for_function("DHT.vehicles.playing", timeout=10000)
    await pg.wait_for_function("!DHT.vehicles.playing", timeout=120000)
    await pg.wait_for_timeout(4500)
    L = await P.hlog()
    expect(tag, not await P.ev("DHT.boardHint.visible") and not ever(L, 'visible', True, tm), 'ダイアログを開いたあとは、動いて止まっても再表示しない')
    # --- (2)(3) Snapshot Mode：再生ボタン・Train の乗車（いいえ / Esc / はい）
    await pg.click('#dht-progress [data-act="snapshot"]')
    await pg.wait_for_function("document.body.classList.contains('is-snapshot')", timeout=10000)
    await pg.wait_for_timeout(900)
    sp = await P.ev("""(() => { const b = document.querySelector('#dht-snapshot [data-act=snap-replay]'); const r = b.getBoundingClientRect(); const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return { vis: getComputedStyle(b).visibility, w: r.width, hittable: !!(hit && hit.closest('[data-act=snap-replay]')), gear: getComputedStyle(document.getElementById('audio-gear')).visibility,
        jp: getComputedStyle(document.getElementById('dht-progress')).visibility, top: getComputedStyle(document.querySelector('.panel--top')).visibility, km: document.querySelector('[data-snap=km]').textContent }; })()""")
    await pg.screenshot(path=f'{OUT}/pc_snapshot_play.png')
    expect(tag, sp['vis'] == 'visible' and sp['hittable'] and sp['w'] > 30, 'Snapshot：再生ボタンが見えて押せる', sp)
    expect(tag, sp['gear'] == 'hidden' and sp['jp'] == 'hidden' and sp['top'] == 'hidden', 'Snapshot：歯車・吹き出し・左上の HUD は従来どおり非表示', sp)
    await P.ev(WATCH)
    await pg.click('#dht-snapshot [data-act="snap-replay"]')
    await pg.wait_for_function("DHT.vehicles.playing", timeout=10000)
    mid = await P.ev("({ km: document.querySelector('[data-snap=km]').textContent, live: DHT.vehicles.liveKm, snap: document.body.classList.contains('is-snapshot') })")
    await pg.wait_for_function("!DHT.vehicles.playing", timeout=120000)
    await pg.wait_for_timeout(4000)
    end = await P.ev("({ km: document.querySelector('[data-snap=km]').textContent, live: DHT.vehicles.liveKm, raw: DHT.journeyState.rawDistance, snap: document.body.classList.contains('is-snapshot'), hint: DHT.boardHint.snapshot() })")
    await pg.screenshot(path=f'{OUT}/pc_snapshot_after_play_hint.png')
    expect(tag, mid['snap'] and float(mid['live']) < 200 and end['km'] == '200' and end['raw'] == 200 and end['snap'], f'Snapshot の再生ボタン → Journey を再生（{mid["km"]} km → {end["km"]} km）・距離の計算は同じ・Snapshot のまま', [mid, end])
    expect(tag, not end['hint']['visible'], 'Snapshot：再生が終わって止まっても案内バルーンは出さない', end['hint'])
    await click_vehicle(P, 'train')
    title = await dialog_title(P)
    snap_dlg = await P.ev("document.body.classList.contains('is-snapshot')")
    await pg.click('#board-dialog [data-act="no"]')
    await pg.wait_for_timeout(800)
    after_no = await P.ev("({ snap: document.body.classList.contains('is-snapshot'), state: DHT.boarding.state, view: DHT.snapshotStatus().viewMode })")
    expect(tag, '乗車しますか' in title and snap_dlg and after_no['snap'] and after_no['state'] == 'map', f'Snapshot で列車をクリック → 「{title}」→ いいえ → Snapshot のまま', after_no)
    await click_vehicle(P, 'train')
    await dialog_title(P)
    await pg.keyboard.press('Escape')
    await pg.wait_for_timeout(800)
    after_esc = await P.ev("({ snap: document.body.classList.contains('is-snapshot'), state: DHT.boarding.state })")
    expect(tag, after_esc['snap'] and after_esc['state'] == 'map', 'ダイアログを Esc で閉じても Snapshot のまま（Snapshot の Esc は従来どおり Snapshot だけを閉じる）', after_esc)
    L = await P.hlog()
    ts = last_t(L, 'snap', True)
    expect(tag, not ever(L, 'visible', True, ts) and not await P.ev("DHT.boardHint.visible"), 'Snapshot Mode の間（再生・停止・ダイアログを挟んで）一度もバルーンを出していない', L[-12:])
    # Snapshot を終える（Esc）→ この列車は確認ダイアログを開いたので、通常の MAP に戻っても出さない
    await pg.keyboard.press('Escape')
    await pg.wait_for_function("!document.body.classList.contains('is-snapshot')", timeout=10000)
    await pg.wait_for_timeout(4500)
    L = await P.hlog()
    tx = last_t(L, 'snap', False)
    expect(tag, not ever(L, 'visible', True, tx), 'Snapshot を終えても、確認ダイアログを開いた列車には再表示しない', L[-8:])
    # 「はい」の確認のため Snapshot に入り直す（入るとバルーンは消える）
    await pg.click('#dht-progress [data-act="snapshot"]')
    await pg.wait_for_function("document.body.classList.contains('is-snapshot')", timeout=10000)
    await pg.wait_for_timeout(900)
    await click_vehicle(P, 'train')
    await dialog_title(P)
    await pg.click('#board-dialog [data-act="yes"]')
    await pg.wait_for_function("DHT.boarding.state === 'room'", timeout=300000)
    await pg.wait_for_timeout(1500)
    rs = await P.ev("({ kind: DHT.boarding.kind, snap: document.body.classList.contains('is-snapshot'), hint: DHT.boardHint.visible, scene: DHT.audio.scene })")
    expect(tag, rs['kind'] == 'train' and not rs['snap'] and not rs['hint'] and rs['scene'] == 'train', 'Snapshot から「はい」→ 通常どおり乗車（Snapshot は閉じる・バルーンなし・BGM は Train）', rs)
    # --- (5) 列車：左舷の椅子 3 脚が無い・左舷の通路を最後部まで歩ける・M / Y の食事位置
    cols = await P.ev("DHT.interior.colliders.filter((c) => c.name === 'lounge:chair').map((c) => [Math.round((c.min.x + c.max.x) * 50) / 100, Math.round((c.min.z + c.max.z) * 50) / 100])")
    expect(tag, len(cols) == 3 and all(z < 2 for x, z in cols), f'車内の当たり判定：食卓の椅子は右舷の 3 脚だけ（左舷 0）', cols)
    await P.ev("DHT.interior.jumpTo('lounge')")
    await pg.wait_for_timeout(400)
    await P.ev("(() => { const I = DHT.interior; I.teleport(10.2, 3.0, -Math.PI / 2); I.yawOffset = 0; I.viewPitch = -0.2; })()")  # 入口の左舷側から最後部（+X）を向く
    await pg.wait_for_timeout(500)
    await pg.screenshot(path=f'{OUT}/pc_train_port_aisle_start.png')
    await pg.keyboard.down('ShiftLeft')
    await pg.keyboard.down('KeyW')
    track = []
    for i in range(120):  # swiftshader は 1 フレームが重く、室内の 1 フレームの dt は 0.1 秒が上限なので実時間より遅く進む
        await pg.wait_for_timeout(600)
        p = await P.ev("({ x: DHT.interior.player.pos.x, z: DHT.interior.player.pos.z })")
        track.append([round(p['x'], 2), round(p['z'], 2)])
        if p['x'] > 21.0: break
    await pg.keyboard.up('KeyW')
    await pg.keyboard.up('ShiftLeft')
    await pg.screenshot(path=f'{OUT}/pc_train_port_aisle_end.png')
    R['aisleTrack'] = track
    zs = [z for x, z in track]
    expect(tag, track[-1][0] > 21.0 and max(zs) - min(zs) < 0.2, f'左舷の通路を前進だけで最後部側（x {track[-1][0]}）まで歩けた（横へ押し戻されない：z {min(zs)}〜{max(zs)}）', track[-6:])
    await placement_check(P, tag, 'pc')
    # --- voice smoke
    await P.ev("DHT.debug.setTime('1210')")
    await pg.wait_for_timeout(500)
    await P.ev("(() => { const I = DHT.interior; const a = I.characters.rin.anchor; I.teleport(a.x, a.z + 0.25); I.update(0); })()")
    await pg.wait_for_function("DHT.audio.player.cacheStatus(DHT.interior.voice.voiceFor(DHT.interior.characters.rin)) === 'ready'", timeout=30000)
    await pg.keyboard.press('KeyE')
    await pg.wait_for_timeout(300)
    vs = await P.ev("({ s: DHT.audio.player.current && DHT.audio.player.current.status, id: DHT.audio.player.current && DHT.audio.player.current.voiceId, duck: DHT.audio.bgm.ducked, bgm: DHT.audio.bgm.phase })")
    expect(tag, vs['s'] == 'playing' and vs['duck'] and vs['bgm'] in ('playing', 'fading-in'), f'smoke：ボイス 1 件（{vs["id"]}）が鳴り、BGM（Train）は下がる', vs)
    await pg.keyboard.press('Escape')
    await P.runtime('pc:train')
    await P.close()

    # --- (4) Ship が止まって 2 秒後・(3) Snapshot から Ship の乗船
    P = Page(browser, 'pc:ship', 'pc')
    pg = await P.open('?date=2027-02-10&km=1400&prev=1360')
    await P.ev(WATCH)
    t = await P.wait_stop_and_hint()
    h = await P.ev(HINT)
    await pg.screenshot(path=f'{OUT}/pc_ship_hint.png')
    expect(tag, h['text'] == '船をクリックして乗船できます' and h['kind'] == 'ship' and h['count'] == 1 and h['inView'] and not h['overJP'] and not h['coversVehicle'] and 1.95 <= t['delay'] <= 3.5,
           f'Ship：停止から {t["delay"]:.2f} 秒後「{h["text"]}」・1 個・画面内・Journey Progress と車両を避ける', [h, t])
    await pg.click('#dht-progress [data-act="snapshot"]')
    await pg.wait_for_function("document.body.classList.contains('is-snapshot')", timeout=10000)
    await pg.wait_for_timeout(4500)
    L = await P.hlog()
    expect(tag, not await P.ev("DHT.boardHint.visible") and not ever(L, 'visible', True, last_t(L, 'snap', True)), 'Snapshot に入るとバルーンは消え、止まっていても 4.5 秒出さない')
    # Snapshot を終える（Esc）→ 船はまだクリックされていないので、終えてから 2 秒でバルーン
    await pg.keyboard.press('Escape')
    await pg.wait_for_function("!document.body.classList.contains('is-snapshot')", timeout=10000)
    await pg.wait_for_function(LOGVIS, timeout=30000)
    L = await P.hlog()
    tx = last_t(L, 'snap', False); tv = first_t(L, 'visible', True, tx)
    hx = await P.ev(HINT)
    await pg.screenshot(path=f'{OUT}/pc_snapshot_exit_hint.png')
    expect(tag, 1.95 <= (tv - tx) / 1000 <= 3.5 and hx['count'] == 1 and hx['inView'] and not hx['overJP'] and hx['kind'] == 'ship', f'Snapshot を終えて通常の MAP に戻ってから {(tv - tx) / 1000:.2f} 秒でバルーン（1 個・画面内）', hx)
    await pg.click('#dht-progress [data-act="snapshot"]')
    await pg.wait_for_function("document.body.classList.contains('is-snapshot')", timeout=10000)
    await pg.wait_for_timeout(900)
    await click_vehicle(P, 'ship')
    title = await dialog_title(P)
    await pg.click('#board-dialog [data-act="no"]')
    await pg.wait_for_timeout(600)
    snap = await P.ev("document.body.classList.contains('is-snapshot')")
    expect(tag, '乗船しますか' in title and snap, f'Snapshot で船をクリック → 「{title}」→ いいえ → Snapshot のまま', title)
    await click_vehicle(P, 'ship')
    await dialog_title(P)
    await pg.click('#board-dialog [data-act="yes"]')
    await pg.wait_for_function("DHT.boarding.state === 'room'", timeout=300000)
    await pg.wait_for_timeout(1200)
    rs = await P.ev("({ kind: DHT.boarding.kind, snap: document.body.classList.contains('is-snapshot'), scene: DHT.audio.scene })")
    expect(tag, rs['kind'] == 'ship' and not rs['snap'] and rs['scene'] == 'ship', 'Snapshot から「はい」→ 通常どおり乗船', rs)
    await pg.click('[data-room1="back"]')
    await pg.wait_for_function("DHT.boarding.state === 'map'", timeout=60000)
    await pg.wait_for_timeout(600)
    L = await P.hlog()
    tb = last_t(L, 'state', 'room')
    expect(tag, tb is not None and not ever(L, 'visible', True, first_t(L, 'state', 'dialog', 0) or 0, last_t(L, 'state', 'map')), '乗船確認ダイアログ〜船内の間はバルーンを出さない（ダイアログを開いた時点で消える）', L[-14:])
    await pg.wait_for_timeout(4500)
    L = await P.hlog()
    tm = last_t(L, 'state', 'map')
    await pg.screenshot(path=f'{OUT}/pc_ship_back_to_map_no_hint.png')
    expect(tag, not ever(L, 'visible', True, tm) and not await P.ev("DHT.boardHint.visible"), '船内から MAP に戻っても、確認ダイアログを開いた船には再表示しない（4.5 秒）', L[-6:])
    await P.runtime('pc:ship')
    await P.close()
    save()

async def placement_check(P, tag, vp):
    pg = P.pg
    out = {}
    for t, who in [('0700', 'rabbit'), ('0600', 'dog')]:
        await P.ev(f"DHT.debug.setTime('{t}')")
        await pg.wait_for_timeout(500)
        out[who] = await P.ev(f"""(() => {{ const p = DHT.interior.residentPlacementSnapshot().find((q) => q.id === '{who}'); const c = DHT.interior.characters['{who}']; const meal = DHT.interior.mealPropSnapshot().find((m) => m.residentId === '{who}');
          return {{ zone: c.roomId, x: Math.round(c.seat.x * 100) / 100, z: Math.round(c.seat.z * 100) / 100, slot: p && (p.slot || (p.placement && p.placement.slot)), meal: meal && meal.slot, visible: c.group.visible }}; }})()""")
        await P.ev("(() => { const I = DHT.interior; I.teleport(15.6 + 3.6, 2.2, -Math.PI / 2); I.yawOffset = 0; I.viewPitch = -0.35; })()")
        await pg.wait_for_timeout(700)
        await pg.screenshot(path=f'{OUT}/{vp}_{who}_meal_{t}.png')
    r, d = out['rabbit'], out['dog']
    expect(tag, r['zone'] == 'lounge' and abs(r['x'] - 20.75) < 0.01 and abs(r['z'] - 0.85) < 0.01 and r['meal'] == 'lounge-1', f'M（07:00 朝食）：窓辺のアームチェアの先頭側 lounge-1（x {r["x"]}, z {r["z"]}）・料理も lounge-1', r)
    expect(tag, d['zone'] == 'lounge' and abs(d['x'] - 22.35) < 0.01 and abs(d['z'] - 0.85) < 0.01 and d['meal'] == 'lounge-2', f'Y（06:00 朝食）：後尾側 lounge-2（x {d["x"]}, z {d["z"]}）のまま', d)
    expect(tag, r['x'] < d['x'] and abs(r['x'] - d['x']) > 1.0, 'M は先頭側・Y は後尾側で重ならない', [r, d])

async def sp(browser):
    tag = 'sp'
    log('== sp')
    P = Page(browser, 'sp:train', 'sp')
    pg = await P.open('?date=2027-01-05&km=200&prev=120&time=0700&debug=1')
    await P.ev(WATCH)
    t = await P.wait_stop_and_hint()
    h = await P.ev(HINT)
    await pg.screenshot(path=f'{OUT}/sp_train_hint.png')
    expect(tag, h['text'] == '列車をタップして乗車できます' and h['count'] == 1 and h['inView'] and not h['overJP'] and not h['coversVehicle'], f'Train：「{h["text"]}」・1 個・画面内（{h["rect"]}）・Journey Progress と車両を避ける', h)
    # Snapshot：再生ボタン（タップ）・列車をタップ → ダイアログ → いいえ → Snapshot のまま → はい → 乗車
    await pg.tap('#dht-progress [data-act="snapshot"]')
    await pg.wait_for_function("document.body.classList.contains('is-snapshot')", timeout=10000)
    await pg.wait_for_timeout(900)
    await P.ev(WATCH)
    await pg.tap('#dht-snapshot [data-act="snap-replay"]')
    await pg.wait_for_function("DHT.vehicles.playing", timeout=10000)
    await pg.wait_for_function("!DHT.vehicles.playing", timeout=120000)
    await pg.wait_for_timeout(4000)
    L = await P.hlog()
    await pg.screenshot(path=f'{OUT}/sp_snapshot_play_no_hint.png')
    expect(tag, not await P.ev("DHT.boardHint.visible") and not ever(L, 'visible', True, last_t(L, 'snap', True)) and await P.ev("document.querySelector('[data-snap=km]').textContent") == '200',
           'Snapshot：再生ボタンのタップで Journey を再生・止まって 4 秒たってもバルーンは出さない')
    # Snapshot を終える（吹き出しに戻すボタンをタップ）→ 2 秒でバルーン → Snapshot に入り直す
    await pg.tap('#dht-snapshot [data-act=bubble]')
    await pg.wait_for_function("!document.body.classList.contains('is-snapshot')", timeout=10000)
    await pg.wait_for_function(LOGVIS, timeout=30000)
    L = await P.hlog()
    tx = last_t(L, 'snap', False); tv = first_t(L, 'visible', True, tx)
    hs = await P.ev(HINT)
    await pg.screenshot(path=f'{OUT}/sp_snapshot_exit_hint.png')
    expect(tag, 1.95 <= (tv - tx) / 1000 <= 3.5 and hs['text'] == '列車をタップして乗車できます' and hs['inView'] and hs['count'] == 1, f'Snapshot を終えてから {(tv - tx) / 1000:.2f} 秒で「タップして乗車できます」（画面内）', hs)
    await pg.tap('#dht-progress [data-act="snapshot"]')
    await pg.wait_for_function("document.body.classList.contains('is-snapshot')", timeout=10000)
    await pg.wait_for_timeout(900)
    await click_vehicle(P, 'train')
    title = await dialog_title(P)
    await pg.tap('#board-dialog [data-act="no"]')
    await pg.wait_for_timeout(600)
    snap = await P.ev("document.body.classList.contains('is-snapshot')")
    expect(tag, '乗車しますか' in title and snap, f'Snapshot で列車をタップ → 「{title}」→ いいえ → Snapshot のまま', title)
    await click_vehicle(P, 'train')
    await dialog_title(P)
    await pg.tap('#board-dialog [data-act="yes"]')
    await pg.wait_for_function("DHT.boarding.state === 'room'", timeout=300000)
    await pg.wait_for_timeout(1200)
    expect(tag, await P.ev("DHT.boarding.kind") == 'train', 'タップ → はい → 乗車')
    await placement_check(P, tag, 'sp')
    await P.runtime('sp:train')
    await P.close()
    P = Page(browser, 'sp:0km', 'sp')
    pg = await P.open('?date=2027-01-05&km=200&prev=200')
    await pg.wait_for_function(LOGVIS, timeout=30000)
    L = await P.hlog()
    h = await P.ev(HINT)
    tl, tr, tv = first_t(L, 'load', True), last_t(L, 'ready', True), first_t(L, 'visible', True)
    await pg.screenshot(path=f'{OUT}/sp_0km_hint.png')
    expect(tag, not ever(L, 'playing', True) and 1.95 <= (tv - tr) / 1000 <= 3.5 and h['text'] == '列車をタップして乗車できます' and h['inView'] and h['count'] == 1,
           f'当日 0 km（未再生）：MAP が操作できるようになってから {(tv - tr) / 1000:.2f} 秒で「{h["text"]}」（画面内。読み込み完了からは {(tv - tl) / 1000:.2f} 秒）', h)
    await P.runtime('sp:0km')
    await P.close()
    P = Page(browser, 'sp:ship', 'sp')
    pg = await P.open('?date=2027-02-10&km=1400&prev=1360')
    await P.ev(WATCH)
    t = await P.wait_stop_and_hint()
    h = await P.ev(HINT)
    await pg.screenshot(path=f'{OUT}/sp_ship_hint.png')
    expect(tag, h['text'] == '船をタップして乗船できます' and h['count'] == 1 and h['inView'] and not h['overJP'], f'Ship：「{h["text"]}」・画面内', h)
    await click_vehicle(P, 'ship')
    title = await dialog_title(P)
    expect(tag, '乗船しますか' in title, f'船をタップ → 「{title}」', title)
    await pg.tap('#board-dialog [data-act="no"]')
    await P.runtime('sp:ship')
    await P.close()
    save()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=ARGS)
        await pc(b)
        await sp(b)
        await b.close()
    R['meta']['finished'] = time.strftime('%Y-%m-%dT%H:%M:%S')
    R['summary'] = {'checks': len(R['checks']), 'passed': sum(c['ok'] for c in R['checks']), 'failed': len(R['failures'])}
    save()
    log('SUMMARY', R['summary'])

asyncio.run(main())
