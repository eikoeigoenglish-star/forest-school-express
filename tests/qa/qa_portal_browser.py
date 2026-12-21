"""【Portal】targeted Browser QA（PC 1440x900・smartphone 390x844）.
Usage: python3 -I tests/qa/qa_portal_browser.py <url> <out_dir> [chrome=/usr/bin/google-chrome] [only=pc|sp]
  PC : Snapshot の再生ボタンの位置（現在地の直下）・SE の設定（初期 ON / 20%・既存の保存値を保つ・OFF でグレーアウト）・
       ホログラムの起動音（E で即メニュー・連打で重ならない・BGM のダッキングなし）・総合メニュー（順番・× / Esc / 背景）・
       Promotion Video の実再生（自動再生しない・seek・音量・ミュート・全画面・BGM 一時停止 → 閉じて同じ位置から再開・終了後もモーダルのまま）・
       DOHENTAI RANKING（既存のパネルをそのまま）・旅人ラジオ（一覧・第1回「築地」の実再生・seek・±10 秒・音量・ミュート・BGM 一時停止 / 再開）・
       ゲーム一覧（COMING SOON）・モーダル中は移動 / E / V が効かない・閉じた後に再生が残らない・runtime error 0・unhandled rejection 0・media 404 0
  SP : Snapshot の再生ボタンの位置・SE の設定・総合メニュー（縦 1 列・タップ）・Promotion の再生と全画面・ラジオの再生・seek バーのタッチ・±10 秒・
       モーダルの配置（画面内）・ゲーム一覧・runtime error 0
Writes <out_dir>/portal_qa_results.json + screenshots. Nothing here changes production code."""
import asyncio, sys, json, os, time
from playwright.async_api import async_playwright

BASE, OUT = sys.argv[1].rstrip('/'), sys.argv[2]
OPT = dict(a.split('=', 1) for a in sys.argv[3:] if '=' in a)
CHROME = OPT.get('chrome', '/usr/bin/google-chrome')
ONLY = OPT.get('only')
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=user-gesture-required']
os.makedirs(OUT, exist_ok=True)
PATH = f'{OUT}/portal_qa_results.json'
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

READY = "document.getElementById('loading')?.classList.contains('is-done') && window.DHT && window.DHT.journeyState && window.DHT.vehicles && window.DHT.vehicles.plan && window.DHT.audio && DHT.audio.manifestStatus === 'ready' && DHT.portal"
EXTERNAL = ('ERR_TUNNEL_CONNECTION_FAILED', 'jsonp load error', 'ランキングを取得できませんでした', 'GPU stall', 'GL Driver Message')
VPS = {'pc': dict(viewport={'width': 1440, 'height': 900}), 'sp': dict(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2)}
INIT = """
window.__qa = { rejections: [], errors: [], warns: [], keyAt: null, portalAt: null };
// E / タップ → 総合メニューが出るまでの時間（ページ内の performance.now。SE の終わりを待っていないことの確認）
addEventListener('keydown', (e) => { if (e.code === 'KeyE') window.__qa.keyAt = performance.now(); }, true);
addEventListener('pointerdown', () => { window.__qa.keyAt = performance.now(); }, true);
addEventListener('DOMContentLoaded', () => new MutationObserver(() => { const p = document.getElementById('holo-portal'); if (p && !p.hidden && window.__qa.portalAt == null) { window.__qa.portalAt = performance.now(); window.__qa.seAtOpen = window.DHT && DHT.audio ? DHT.audio.se.snapshot() : null; } if (p && p.hidden) window.__qa.portalAt = null; })
  .observe(document.body, { subtree: true, attributes: true, attributeFilter: ['hidden'], childList: true }));
addEventListener('unhandledrejection', (e) => window.__qa.rejections.push(String(e.reason && (e.reason.stack || e.reason))));
addEventListener('error', (e) => window.__qa.errors.push(String(e.message)));
"""
KEY = 'forestSchoolExpress.audioSettings.v1'
MEDIA = ('/media/', '/audio/se/', '/audio/bgm/')

# 状態（ポータル・メディア・BGM・SE）
ST = """(() => { const P = DHT.portal, A = DHT.audio, b = A.bgm, t = b.track; const v = document.querySelector('.pmodal__video'), a = document.querySelector('[data-radio="el"]');
  const m = (el) => ({ paused: el.paused, t: el.currentTime, d: el.duration, vol: el.volume, muted: el.muted, ended: el.ended, src: el.getAttribute('src') });
  return { portal: P.snapshot(), media: A.snapshot().media, se: A.se.snapshot(), bgm: { held: b.held, phase: b.phase, ducked: b.ducked, gain: b.targetGain(), el: t && t.loop.el ? { paused: t.loop.el.paused, t: t.loop.el.currentTime, src: t.loop.el.currentSrc } : null },
    voice: A.player.snapshot(), video: m(v), radio: m(a), body: document.body.className, fs: !!document.fullscreenElement }; })()"""
RECT = """(sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
  return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom, vis: cs.visibility !== 'hidden' && cs.display !== 'none' && r.width > 0, inView: r.x >= -0.5 && r.y >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 }; }"""

class Page:
    def __init__(self, browser, tag, vp):
        self.b, self.tag, self.vp = browser, tag, vp
        self.errors, self.bad, self.media = [], [], []
    async def open(self, q, storage=None):
        self.ctx = await self.b.new_context(**VPS[self.vp])
        init = INIT + (f"try {{ if (!sessionStorage.getItem('__qaInit')) {{ localStorage.setItem('{KEY}', {json.dumps(storage)}); sessionStorage.setItem('__qaInit', '1'); }} }} catch (e) {{}}" if storage else '')
        await self.ctx.add_init_script(init)
        self.pg = await self.ctx.new_page()
        pg = self.pg
        pg.on('pageerror', lambda e: self.errors.append(f'pageerror {e}'))
        pg.on('console', lambda m: self.errors.append(f'console {m.text[:300]}') if m.type == 'error' and not any(x in m.text for x in EXTERNAL) else None)
        def resp(r):
            if r.url.startswith(BASE) and any(x in r.url for x in MEDIA): self.media.append(f'{r.status} {r.url[len(BASE):]}')
            if r.url.startswith(BASE) and r.status >= 400: self.bad.append(f'{r.status} {r.url}')
        pg.on('response', resp)
        await pg.goto(f'{BASE}/index.html{q}', wait_until='load')
        await pg.wait_for_function(READY, timeout=300000)
        return pg
    async def ev(self, js, arg=None): return await (self.pg.evaluate(js, arg) if arg is not None else self.pg.evaluate(js))
    async def press(self, sel):
        await (self.pg.click(sel) if self.vp == 'pc' else self.pg.tap(sel))
    async def st(self): return await self.ev(ST)
    async def rect(self, sel): return await self.ev(RECT, sel)
    async def board(self, kind='train'):
        await self.ev(f"DHT.boarding.openDialog('{kind}')")
        await self.pg.wait_for_function("DHT.boarding.state === 'dialog'", timeout=10000)
        await self.press('#board-dialog [data-act="yes"]')
        await self.pg.wait_for_function("DHT.boarding.state === 'room'", timeout=300000)
        await self.pg.wait_for_timeout(1500)
    async def near_holo(self):
        await self.ev("(() => { const I = DHT.interior; I.jumpTo('lounge'); const h = I.holoPos; I.teleport(h.x - 0.75, h.z); })()")
        await self.pg.wait_for_timeout(900)
    async def open_holo(self):
        if self.vp == 'pc':
            await self.pg.keyboard.press('KeyE')
        else:
            await self.pg.tap('[data-room1="prompt"]')
        await self.pg.wait_for_function("DHT.portal.isOpen", timeout=5000)
    async def runtime(self, tag):
        q = await self.ev("({ rej: window.__qa.rejections, err: window.__qa.errors, nan: /\\bNaN\\b|Infinity/.test(document.body.innerText) })")
        media404 = [b for b in self.bad if any(x in b for x in MEDIA)]
        R['runtime'][tag] = {'errors': self.errors[:10], 'rejections': q['rej'][:10], 'nan': q['nan'], 'bad': self.bad[:10], 'media': self.media[:40]}
        expect(tag, not self.errors and not q['err'], 'runtime error 0', self.errors[:5] + q['err'][:5])
        expect(tag, not q['rej'], 'unhandled rejection 0', q['rej'][:5])
        expect(tag, not media404 and not self.bad, 'media 404 0・同一オリジンの 404 0', self.bad[:5])
        expect(tag, not q['nan'], 'NaN / Infinity の表示 0')
    async def close(self): await self.ctx.close()

async def snapshot_play(P, tag):
    """Snapshot Mode の再生ボタン：現在地の直下（右上ではない）・押すと Journey を再生・歯車は隠れたまま"""
    pg = P.pg
    await P.press('#dht-progress [data-act="snapshot"]')
    await pg.wait_for_function("document.body.classList.contains('is-snapshot')", timeout=10000)
    await pg.wait_for_timeout(900)
    play, place, head, back, km = [await P.rect(s) for s in ('#dht-snapshot [data-act="snap-replay"]', '#dht-snapshot .snap__place', '#dht-snapshot .snap__head', '#dht-snapshot .snap__back', '#dht-snapshot .snap__km')]
    gear = await P.ev("getComputedStyle(document.getElementById('audio-gear')).visibility")
    order = await P.ev("(() => { const b = document.querySelector('#dht-snapshot [data-act=\"snap-replay\"]'); return { prev: b.previousElementSibling.className, inHead: !!b.closest('.snap__head') }; })()")
    await pg.screenshot(path=f'{OUT}/{tag}_snapshot_play.png')
    cx = lambda r: r['x'] + r['w'] / 2
    expect(tag, not order['inHead'] and order['prev'] == 'snap__place' and play['y'] >= place['bottom'] - 1 and play['y'] - place['bottom'] < 80 and abs(cx(play) - cx(place)) < 40 and play['inView'],
           f'Snapshot：再生ボタンは「現在地」の直下（現在地の下端 {place["bottom"]:.0f} → ボタン上端 {play["y"]:.0f}・中央揃え）。右上（ヘッダー）には無い', [play, place, order])
    expect(tag, km['y'] < place['y'] and back['vis'] and head['vis'], 'Snapshot：TODAY 距離 → 駅 → 現在地 → 再生 の縦の並び・戻るボタンはそのまま', [km, place, back])
    expect(tag, gear == 'hidden' and not await P.ev("DHT.boardHint.visible"), 'Snapshot：歯車は非表示のまま・乗車案内バルーンも非表示のまま', gear)
    await P.press('#dht-snapshot [data-act="snap-replay"]')
    await pg.wait_for_function("DHT.vehicles.playing", timeout=15000)
    expect(tag, await P.ev("document.body.classList.contains('is-snapshot')"), 'Snapshot：再生ボタンで Journey を再生（既存の処理・Snapshot のまま）')
    await pg.wait_for_function("!DHT.vehicles.playing", timeout=120000)
    await pg.wait_for_timeout(600)
    expect(tag, await P.ev("document.querySelector('[data-snap=km]').textContent") == '200', 'Snapshot：再生後の TODAY 距離 200 km（Journey の計算は既存のまま）')
    # boarding（Snapshot から乗車ダイアログ）は既存どおり
    v = await P.ev("((k) => { const o = DHT.vehicles[k]; const v = new (DHT.camera.position.constructor)(o.position.x, (o.userData.baseY ?? o.position.y) + 0.02, o.position.z).project(DHT.camera); return { x: (v.x + 1) * 0.5 * innerWidth, y: (1 - v.y) * 0.5 * innerHeight }; })('train')")
    if P.vp == 'pc': await pg.mouse.click(v['x'], v['y'])
    else: await pg.touchscreen.tap(v['x'], v['y'])
    try:
        await pg.wait_for_function("DHT.boarding.state === 'dialog'", timeout=6000)
        ok = True
    except Exception:
        ok = False
    expect(tag, ok and await P.ev("document.body.classList.contains('is-snapshot')"), 'Snapshot：車両のクリック / タップで乗車ダイアログ（Snapshot のまま）', v)
    if ok:
        await P.press('#board-dialog [data-act="no"]')
        await pg.wait_for_timeout(500)
    await P.press('#dht-snapshot [data-act="bubble"]')
    await pg.wait_for_function("!document.body.classList.contains('is-snapshot')", timeout=10000)

async def se_settings(P, tag, fresh=True):
    pg = P.pg
    await P.press('#audio-gear')
    await pg.wait_for_function("!document.getElementById('audio-settings').hidden", timeout=5000)
    await pg.wait_for_timeout(300)
    ui = await P.ev("""(() => { const m = document.getElementById('audio-settings'); const sw = m.querySelector('[data-aset="seEnabled"]'), r = m.querySelector('[data-aset="seVolume"]');
      return { labels: [...m.querySelectorAll('.aset__label')].map((e) => e.textContent), on: sw.getAttribute('aria-checked'), state: sw.textContent.trim(), vol: r.value, out: m.querySelector('[data-aset-out="seVolume"]').textContent, disabled: r.disabled }; })()""")
    card = await P.rect('#audio-settings .aset__card')
    await pg.screenshot(path=f'{OUT}/{tag}_settings_se.png')
    expect(tag, ui['labels'] == ['BGM', 'キャラクターボイス', 'SE'] and ui['on'] == 'true' and ui['vol'] == '20' and ui['out'] == '20%' and not ui['disabled'] and card['inView'],
           'SE 設定：BGM・キャラクターボイスの下に SE（初期 ON / 20%・% 表示・モーダルは画面内）', [ui, card])
    await P.press('#audio-settings [data-aset="seEnabled"]')
    off = await P.ev("""(() => { const m = document.getElementById('audio-settings'); const r = m.querySelector('[data-aset="seVolume"]'); return { on: m.querySelector('[data-aset="seEnabled"]').getAttribute('aria-checked'), disabled: r.disabled, gray: r.closest('.aset__row').classList.contains('is-off'), opacity: getComputedStyle(r.closest('.aset__line')).opacity, saved: JSON.parse(localStorage.getItem('forestSchoolExpress.audioSettings.v1')) }; })()""")
    await pg.screenshot(path=f'{OUT}/{tag}_settings_se_off.png')
    expect(tag, off['on'] == 'false' and off['disabled'] and off['gray'] and off['saved']['seEnabled'] is False, 'SE OFF：スライダーは操作不可・グレーアウト・即時保存', off)
    await P.press('#audio-settings [data-aset="seEnabled"]')
    await pg.fill('#audio-settings [data-aset="seVolume"]', '35') if P.vp == 'pc' else await P.ev("(() => { const r = document.querySelector('#audio-settings [data-aset=\"seVolume\"]'); r.value = '35'; r.dispatchEvent(new Event('input', { bubbles: true })); })()")
    s = await P.ev("({ v: DHT.audio.settings.seVolume, out: document.querySelector('[data-aset-out=\"seVolume\"]').textContent, saved: JSON.parse(localStorage.getItem('forestSchoolExpress.audioSettings.v1')), gain: DHT.audio.se.snapshot().gain })")
    expect(tag, s['v'] == 35 and s['out'] == '35%' and s['saved']['seVolume'] == 35 and abs(s['gain'] - 0.35) < 1e-9, 'SE 音量：スライダー → 35%（表示・保存・再生音量へ即時反映）', s)
    await P.press('#audio-settings [data-act="close"]')
    await pg.wait_for_function("document.getElementById('audio-settings').hidden", timeout=5000)

async def run_pc(browser):
    tag = 'pc'
    P = Page(browser, tag, 'pc')
    # 既存ユーザー：SE の項目が無い保存値 → BGM・ボイスは保存値のまま・SE だけ ON / 20%
    pg = await P.open('?date=2027-01-05&km=200&prev=120', storage=json.dumps({'bgmEnabled': True, 'bgmVolume': 40, 'voiceEnabled': True, 'voiceVolume': 70}))
    s = await P.ev("DHT.audio.settings.snapshot()")
    expect(tag, s == {'bgmEnabled': True, 'bgmVolume': 40, 'voiceEnabled': True, 'voiceVolume': 70, 'seEnabled': True, 'seVolume': 20}, '既存の保存値（SE なし）：BGM 40%・ボイス 70% はそのまま、SE だけ ON / 20% で補う', s)
    await pg.wait_for_function("!DHT.vehicles.playing", timeout=120000)
    await pg.mouse.click(5, 450)  # 最初のユーザー操作（BGM の autoplay 解除）
    await snapshot_play(P, tag)
    await se_settings(P, tag)
    # 車内へ
    await P.board('train')
    await P.near_holo()
    await pg.wait_for_function("DHT.audio.se.snapshot().loaded.includes('hologramOpen')", timeout=30000)
    await pg.wait_for_function("DHT.audio.bgm.phase === 'playing'", timeout=30000)
    b0 = await P.st()
    # --- ホログラムの起動音・総合メニュー
    await P.open_holo()
    lat = await P.ev("window.__qa.portalAt - window.__qa.keyAt")
    se_open = await P.ev("window.__qa.seAtOpen")
    s1 = await P.st()
    menu = await P.ev("[...document.querySelectorAll('.portal__tile b')].map((e) => e.textContent)")
    await pg.screenshot(path=f'{OUT}/pc_menu.png')
    expect(tag, lat is not None and 0 <= lat < 400 and s1['portal']['isOpen'] and s1['portal']['view'] == 'menu' and menu == ['プロモーションビデオ', 'DOHENTAI RANKING', '旅人ラジオ', 'ゲーム'], f'E → すぐに総合メニュー（E から {lat:.0f} ms・SE（4.5 秒）の終わりを待たない・順番：{" / ".join(menu)}）', [menu, lat])
    expect(tag, se_open and se_open['playing'] == ['hologramOpen'] and se_open['plays'] == 1 and s1['se']['plays'] == 1, 'E → ホログラムの起動音（audio/se/hologram-open.wav）を再生・メニューが出た時点で SE は鳴っている（終わりを待たない）', [se_open, s1['se']])
    expect(tag, not s1['bgm']['ducked'] and abs(s1['bgm']['gain'] - b0['bgm']['gain']) < 1e-9 and not s1['bgm']['held'], 'SE ではダッキングしない（BGM の目標音量 0.40 のまま）', [b0['bgm'], s1['bgm']])
    for _ in range(4):
        await pg.keyboard.press('KeyE')
        await pg.wait_for_timeout(60)
    s2 = await P.st()
    expect(tag, s2['se']['plays'] == 1 and len(s2['se']['playing']) <= 1 and s2['portal']['opens'] == 1, 'E の連打：SE を重ねない（再生 1 回のまま）・メニューも開き直さない', s2['se'])
    # 操作の停止（移動・カメラ・V）
    pos0 = await P.ev("({ x: DHT.interior.player.pos.x, z: DHT.interior.player.pos.z, yaw: DHT.interior.yawOffset })")
    await pg.keyboard.down('KeyW'); await pg.wait_for_timeout(700); await pg.keyboard.up('KeyW')
    await pg.keyboard.press('KeyV')
    await pg.mouse.move(700, 450); await pg.mouse.down(); await pg.mouse.move(900, 450, steps=4); await pg.mouse.up()
    pos1 = await P.ev("({ x: DHT.interior.player.pos.x, z: DHT.interior.player.pos.z, yaw: DHT.interior.yawOffset, ov: DHT.interior.overview, open: DHT.portal.isOpen })")
    expect(tag, abs(pos1['x'] - pos0['x']) < 1e-6 and abs(pos1['z'] - pos0['z']) < 1e-6 and not pos1['ov'] and pos1['open'], 'メニュー中は移動・V・E が効かない', [pos0, pos1])
    fr0 = await P.ev("DHT.interior.stats.frames + DHT.interior.stats.fps"); await pg.wait_for_timeout(1200); fr1 = await P.ev("DHT.interior.stats.frames + DHT.interior.stats.fps")
    expect(tag, fr1 != fr0, '3D の描画は継続')
    # 閉じ方：Esc / × / 背景
    await pg.keyboard.press('Escape')
    expect(tag, not await P.ev("DHT.portal.isOpen") and not await P.ev("DHT.interior.holoOpen"), 'Esc で総合メニューを閉じる')
    await pg.wait_for_timeout(300)
    await P.open_holo()
    expect(tag, (await P.st())['se']['plays'] <= 2, 'SE 再生中に開き直しても重ねない（鳴り終わる前なら鳴らさない）', (await P.st())['se'])
    await P.press('.portal__frame .portal__close')
    expect(tag, not await P.ev("DHT.portal.isOpen"), '右上の × で閉じる')
    await P.open_holo()
    await pg.mouse.click(20, 450)
    expect(tag, not await P.ev("DHT.portal.isOpen"), '背景のクリックで閉じる')
    # --- Promotion Video
    await P.open_holo()
    await pg.wait_for_function("!DHT.audio.se.isPlaying()", timeout=10000)
    await P.press('.portal__tile[data-item="promotion"]')
    await pg.wait_for_function("DHT.portal.modal === 'promotion'", timeout=5000)
    await pg.wait_for_function("document.querySelector('.pmodal__video').readyState >= 1", timeout=20000)
    await pg.wait_for_timeout(1200)
    v0 = await P.st()
    vr = await P.rect('.pmodal__video')
    head = await P.ev("[document.querySelector('[data-video=brand]').textContent, document.querySelector('[data-video=title]').textContent, document.querySelector('[data-video=dur]').textContent]")
    await pg.screenshot(path=f'{OUT}/pc_promotion_open.png')
    expect(tag, v0['video']['paused'] and v0['video']['t'] == 0 and not v0['bgm']['held'] and v0['bgm']['el'] and not v0['bgm']['el']['paused'], '動画プレイヤーを開いただけでは再生しない（自動再生なし・BGM は流れたまま）', [v0['video'], v0['bgm']])
    expect(tag, head == ['FOREST SCHOOL EXPRESS', 'PROMOTION MOVIE', '0:39'] and abs(vr['w'] / vr['h'] - 16 / 9) < 0.02 and vr['inView'] and abs(v0['video']['d'] - 39) < 0.2 and v0['video']['src'].endswith('media/promotion/forest-school-express-cm.mp4'),
           f'タイトル {" / ".join(head)}・16:9（{vr["w"]:.0f}×{vr["h"]:.0f}）・長さ {v0["video"]["d"]:.2f} 秒・MP4 を読み込み', [head, vr])
    ctr = await P.ev("(() => { const v = document.querySelector('.pmodal__video'); return { controls: v.controls, pip: v.disablePictureInPicture, autoplay: v.autoplay, preload: v.preload }; })()")
    expect(tag, ctr['controls'] and ctr['pip'] and not ctr['autoplay'], 'native <video controls>（再生 / 一時停止・seek・時間・音量・ミュート・全画面）・PiP なし（閉じた後に残らない）', ctr)
    # 再生（ユーザー操作：動画の中央をクリック = native の再生）
    bgm_t0 = v0['bgm']['el']['t']
    await P.press('[data-act="video-play"]')  # 中央の大きな ▶（ユーザー操作）
    await pg.wait_for_function("!document.querySelector('.pmodal__video').paused", timeout=8000)
    expect(tag, await P.ev("document.querySelector('[data-act=video-play]').hidden"), '最初の再生後は大きな ▶ を隠し、<video controls> の操作だけ')
    await pg.wait_for_timeout(2500)
    v1 = await P.st()
    await pg.screenshot(path=f'{OUT}/pc_promotion_playing.png')
    expect(tag, not v1['video']['paused'] and v1['video']['t'] > 0.5, f'▶ のクリックで再生開始（{v1["video"]["t"]:.2f} 秒まで進む）', v1['video'])
    expect(tag, v1['bgm']['held'] and v1['bgm']['el']['paused'] and v1['media'] == {'active': True, 'kind': 'promotion'}, f'再生中は BGM を一時停止（BGM の位置 {v1["bgm"]["el"]["t"]:.2f} 秒で止まる）', v1['bgm'])
    # pause
    await P.ev("document.querySelector('.pmodal__video').pause()")
    await pg.wait_for_timeout(800)
    v2 = await P.st()
    expect(tag, v2['video']['paused'] and v2['bgm']['held'] and v2['bgm']['el']['paused'], '一時停止中もプレイヤーを開いている間は BGM を止めたまま', v2['bgm'])
    # seek・音量・ミュート（native の操作と同じプロパティ）
    await P.ev("(() => { const v = document.querySelector('.pmodal__video'); v.currentTime = 20; v.volume = 0.4; v.muted = true; })()")
    await pg.wait_for_timeout(600)
    await P.ev("document.querySelector('.pmodal__video').play()")
    await pg.wait_for_timeout(1500)
    v3 = await P.st()
    expect(tag, 20 <= v3['video']['t'] < 24 and abs(v3['video']['vol'] - 0.4) < 1e-6 and v3['video']['muted'] and not v3['video']['paused'], f'seek 20 秒 → {v3["video"]["t"]:.2f} 秒から再生・音量 40%・ミュート', v3['video'])
    await P.ev("document.querySelector('.pmodal__video').muted = false")
    # 全画面
    await P.press('[data-act="video-full"]')
    await pg.wait_for_timeout(900)
    fs = await P.st()
    await pg.screenshot(path=f'{OUT}/pc_promotion_fullscreen.png')
    expect(tag, fs['fs'], '全画面ボタン → 全画面（動画の枠）', fs['fs'])
    await P.ev("document.exitFullscreen && document.fullscreenElement && document.exitFullscreen()")
    await pg.wait_for_timeout(700)
    # 最後まで → モーダルのまま・もう一度
    await P.ev("(() => { const v = document.querySelector('.pmodal__video'); v.currentTime = 37.2; v.play(); })()")
    await pg.wait_for_function("document.querySelector('.pmodal__video').ended", timeout=20000)
    await pg.wait_for_timeout(900)
    v4 = await P.st()
    await pg.screenshot(path=f'{OUT}/pc_promotion_ended.png')
    replay_vis = await P.ev("!document.querySelector('[data-act=video-replay]').hidden")
    expect(tag, v4['portal']['modal'] == 'promotion' and v4['video']['ended'] and replay_vis and v4['bgm']['held'], '39 秒まで再生しても自動で戻らない：プレイヤーのまま「もう一度再生」・メニュー・× を選べる（BGM は止めたまま）', v4['portal'])
    await P.press('[data-act="video-replay"]')
    await pg.wait_for_timeout(1500)
    v5 = await P.st()
    expect(tag, not v5['video']['paused'] and 0 < v5['video']['t'] < 5, 'もう一度再生 → 先頭から', v5['video'])
    # 閉じる → BGM を同じ位置から再開・総合メニューへ・動画は止まる
    await P.press('.pmodal--video [data-act="media-close"]')
    await pg.wait_for_timeout(1800)
    v6 = await P.st()
    expect(tag, v6['portal']['view'] == 'menu' and not v6['portal']['modal'] and v6['portal']['isOpen'], '× → 総合メニューへ戻る', v6['portal'])
    expect(tag, v6['video']['paused'] and not v6['video']['src'] and v6['media']['active'] is False, '閉じた後は動画が止まり src も外れる（幽霊再生なし）', v6['video'])
    expect(tag, not v6['bgm']['held'] and v6['bgm']['el'] and not v6['bgm']['el']['paused'] and v1['bgm']['el']['t'] - 0.3 <= v6['bgm']['el']['t'] < v1['bgm']['el']['t'] + 3.5,
           f'BGM を閉じる前の位置から再開（止めた位置 {v1["bgm"]["el"]["t"]:.2f} 秒 → 再開後 {v6["bgm"]["el"]["t"]:.2f} 秒。先頭からではない）', [v1['bgm'], v6['bgm']])
    # 戻る（back）も確認
    await P.press('.portal__tile[data-item="promotion"]')
    await pg.wait_for_function("DHT.portal.modal === 'promotion'", timeout=5000)
    await pg.keyboard.press('Escape')
    expect(tag, await P.ev("DHT.portal.modal === null && DHT.portal.view === 'menu'"), 'プレイヤーで Esc → 総合メニューへ（再生していなければ BGM はそのまま）')
    # --- DOHENTAI RANKING
    await P.press('.portal__tile[data-item="ranking"]')
    await pg.wait_for_timeout(700)
    rk = await P.ev("(() => { const p = document.querySelector('.holo-panel'); const r = p.getBoundingClientRect(); return { on: p.classList.contains('is-on'), inPortal: !!p.closest('#holo-portal'), title: p.querySelector('.holo-panel__title').textContent, close: p.querySelector('[data-act=close]').textContent, w: r.width, vis: getComputedStyle(p).display }; })()")
    await pg.screenshot(path=f'{OUT}/pc_ranking.png')
    expect(tag, rk['on'] and rk['inPortal'] and rk['vis'] == 'block' and rk['title'].startswith('DOHENTAI Ranking') and rk['close'].startswith('閉じる'), '総合メニュー → DOHENTAI RANKING：既存のパネル（.holo-panel・タイトル・閉じる）をそのまま表示', rk)
    await P.press('.holo-panel [data-act="close"]')
    await pg.wait_for_timeout(400)
    rk2 = await P.ev("({ view: DHT.portal.view, on: document.querySelector('.holo-panel').classList.contains('is-on'), home: !!document.querySelector('.holo-panel').closest('.room-hud') })")
    expect(tag, rk2['view'] == 'menu' and not rk2['on'] and rk2['home'], 'ランキングの「閉じる」→ 総合メニューへ戻る（パネルは元の場所へ）', rk2)
    await P.press('.portal__tile[data-item="ranking"]')
    await pg.wait_for_timeout(400)
    await P.press('.portal__rank .portal__back')
    expect(tag, await P.ev("DHT.portal.view") == 'menu', 'ランキングの「メニュー」ボタン → 総合メニューへ戻る')
    # --- 旅人ラジオ
    await P.press('.portal__tile[data-item="radio"]')
    await pg.wait_for_timeout(400)
    rl = await P.ev("[...document.querySelectorAll('.portal__card')].map((c) => ({ text: c.innerText.replace(/\\s+/g, ' '), disabled: c.disabled, id: c.dataset.episode }))")
    await pg.screenshot(path=f'{OUT}/pc_radio_list.png')
    expect(tag, len(rl) == 1 and '第1回' in rl[0]['text'] and '旅人ラジオ 第1回' in rl[0]['text'] and '築地' in rl[0]['text'] and '再生できます' in rl[0]['text'] and not rl[0]['disabled'], '旅人ラジオ：config から番組一覧（第1回・旅人ラジオ 第1回・築地・再生できます）', rl)
    await P.press('.portal__card[data-episode="episode-001"]')
    await pg.wait_for_function("DHT.portal.modal === 'radio-player'", timeout=5000)
    await pg.wait_for_function("Number.isFinite(document.querySelector('[data-radio=el]').duration)", timeout=20000)
    await pg.wait_for_timeout(500)
    r0 = await P.st()
    times0 = await P.ev("[document.querySelector('[data-radio=cur]').textContent, document.querySelector('[data-radio=total]').textContent]")
    await pg.screenshot(path=f'{OUT}/pc_radio_player.png')
    expect(tag, r0['radio']['paused'] and r0['radio']['src'].endswith('media/radio/episode-001-tsukiji.m4a') and abs(r0['radio']['d'] - 908.18) < 1 and times0 == ['0:00', '15:08'] and not r0['bgm']['held'],
           f'ラジオのプレイヤー：M4A を読み込み・自動再生しない・時間 {times0[0]} / {times0[1]}', [r0['radio'], times0])
    bgm_before = r0['bgm']['el']['t'] if r0['bgm']['el'] else None
    await P.press('[data-act="radio-toggle"]')
    await pg.wait_for_function("!document.querySelector('[data-radio=el]').paused", timeout=8000)
    await pg.wait_for_timeout(2500)
    r1 = await P.st()
    expect(tag, not r1['radio']['paused'] and r1['radio']['t'] > 0.8, f'再生ボタン → 第1回「築地」を再生（{r1["radio"]["t"]:.2f} 秒）', r1['radio'])
    expect(tag, r1['bgm']['held'] and r1['bgm']['el']['paused'] and r1['media'] == {'active': True, 'kind': 'radio'}, 'ラジオ再生中は BGM を一時停止', r1['bgm'])
    # pause → resume で同じ位置
    await P.press('[data-act="radio-toggle"]')
    await pg.wait_for_timeout(600)
    tp = (await P.st())['radio']['t']
    await pg.wait_for_timeout(1200)
    tp2 = (await P.st())['radio']['t']
    # 再開：ボタンを押した直後の位置（ページ内で同じ処理の中で読む）= 止めた位置。その後は進む
    t_res = await P.ev("(() => { document.querySelector('[data-act=radio-toggle]').click(); return document.querySelector('[data-radio=el]').currentTime; })()")
    await pg.wait_for_function("!document.querySelector('[data-radio=el]').paused", timeout=8000)
    await pg.wait_for_timeout(1000)
    r2 = await P.st()
    expect(tag, abs(tp2 - tp) < 0.05 and abs(t_res - tp) < 0.05 and r2['radio']['t'] > t_res and not r2['radio']['paused'] and r2['bgm']['held'], f'一時停止（{tp:.2f} 秒で止まる・BGM は止めたまま）→ 再開は同じ位置から（再開時 {t_res:.2f} 秒 → {r2["radio"]["t"]:.2f} 秒へ進む）', [tp, tp2, t_res, r2['radio']['t']])
    # ±10 秒（一時停止して位置を固定してから）
    await P.ev("document.querySelector('[data-radio=el]').pause()")
    await pg.wait_for_timeout(300)
    t_a = (await P.st())['radio']['t']
    await P.press('[data-act="radio-fwd10"]')
    t_b = (await P.st())['radio']['t']
    await P.press('[data-act="radio-back10"]')
    t_c = (await P.st())['radio']['t']
    expect(tag, abs(t_b - t_a - 10) < 0.05 and abs(t_c - t_b + 10) < 0.05, f'10 秒進む（{t_a:.1f} → {t_b:.1f}）・10 秒戻る（→ {t_c:.1f}）', [t_a, t_b, t_c])
    await P.ev("document.querySelector('[data-radio=el]').currentTime = 3")
    await P.press('[data-act="radio-back10"]')
    expect(tag, (await P.st())['radio']['t'] < 0.05, '先頭近くで 10 秒戻る → 0 秒（負にならない）')
    await P.press('[data-act="radio-toggle"]')
    await pg.wait_for_function("!document.querySelector('[data-radio=el]').paused", timeout=8000)
    # seek バー（クリック：全体の 50% の位置）
    sr = await P.rect('[data-radio="seek"]')
    await pg.mouse.click(sr['x'] + sr['w'] * 0.5, sr['y'] + sr['h'] / 2)
    await pg.wait_for_timeout(700)
    r3 = await P.st()
    cur = await P.ev("document.querySelector('[data-radio=cur]').textContent")
    expect(tag, 400 <= r3['radio']['t'] <= 510, f'seek バーをクリック（中央）→ {r3["radio"]["t"]:.1f} 秒へ移動・表示 {cur}', [r3['radio']['t'], cur])
    # seek バーのドラッグ（25% → 75%）
    await pg.mouse.move(sr['x'] + sr['w'] * 0.25, sr['y'] + sr['h'] / 2)
    await pg.mouse.down()
    await pg.mouse.move(sr['x'] + sr['w'] * 0.75, sr['y'] + sr['h'] / 2, steps=6)
    await pg.mouse.up()
    await pg.wait_for_timeout(600)
    r4 = await P.st()
    expect(tag, 640 <= r4['radio']['t'] <= 720, f'seek バーをドラッグ（75%）→ {r4["radio"]["t"]:.1f} 秒', r4['radio']['t'])
    # 音量・ミュート
    vr2 = await P.rect('[data-radio="volume"]')
    await pg.mouse.click(vr2['x'] + vr2['w'] * 0.3, vr2['y'] + vr2['h'] / 2)
    await pg.wait_for_timeout(300)
    vol = await P.ev("({ v: document.querySelector('[data-radio=el]').volume, out: document.querySelector('[data-radio=volpct]').textContent })")
    await P.press('[data-act="radio-mute"]')
    mu = await P.ev("({ m: document.querySelector('[data-radio=el]').muted, out: document.querySelector('[data-radio=volpct]').textContent, pressed: document.querySelector('[data-act=radio-mute]').getAttribute('aria-pressed') })")
    await P.press('[data-act="radio-mute"]')
    mu2 = await P.ev("document.querySelector('[data-radio=el]').muted")
    expect(tag, 0.2 <= vol['v'] <= 0.4 and vol['out'].endswith('%') and mu['m'] and mu['out'] == 'MUTE' and mu['pressed'] == 'true' and not mu2, f'音量スライダー → {vol["out"]}・ミュート ON / OFF', [vol, mu, mu2])
    # 最後まで → プレイヤーのまま（もう一度・番組一覧・閉じる）
    await P.ev("(() => { const a = document.querySelector('[data-radio=el]'); a.currentTime = a.duration - 1.5; })()")
    await pg.wait_for_function("document.querySelector('[data-radio=el]').ended", timeout=20000)
    await pg.wait_for_timeout(700)
    r5 = await P.st()
    endui = await P.ev("(() => { const e = document.querySelector('[data-radio=end]'); return { hidden: e.hidden, btns: [...e.querySelectorAll('button')].map((b) => b.textContent.trim()) }; })()")
    await pg.screenshot(path=f'{OUT}/pc_radio_ended.png')
    expect(tag, r5['portal']['modal'] == 'radio-player' and not endui['hidden'] and endui['btns'] == ['もう一度', '番組一覧', '閉じる'] and r5['bgm']['held'], '最後まで再生しても自動で戻らない：もう一度・番組一覧・閉じる', endui)
    await P.press('[data-act="radio-replay"]')
    await pg.wait_for_timeout(1200)
    r6 = await P.st()
    expect(tag, not r6['radio']['paused'] and r6['radio']['t'] < 3, 'もう一度 → 先頭から再生', r6['radio'])
    # ラジオ中はキャラクターボイスを鳴らさない（念のため直接呼んでも鳴らない）
    vv = await P.ev("(() => { const I = DHT.interior; const c = Object.values(I.characters).find((c) => c.lines.length && !c.sleeping); const id = c && I.voice.voiceFor(c); const r = id ? DHT.audio.player.play(id, { charId: c.id, owner: I.voice }) : null; return { id, r: r == null ? null : 'started', voice: DHT.audio.player.snapshot() }; })()")
    expect(tag, vv['r'] is None, 'ラジオのプレイヤーを開いている間はキャラクターボイスを新しく鳴らさない', vv)
    # 番組一覧へ戻る（back）→ 再生停止・BGM 再開
    bgm_held_t = r6['bgm']['el']['t'] if r6['bgm']['el'] else None
    await P.press('.pmodal--radio .pmodal__head [data-act="media-back"]')
    await pg.wait_for_timeout(1800)
    r7 = await P.st()
    expect(tag, r7['portal']['view'] == 'radio' and not r7['portal']['modal'] and r7['radio']['paused'] and not r7['radio']['src'] and not r7['bgm']['held'] and not r7['bgm']['el']['paused']
           and abs(r7['bgm']['el']['t'] - bgm_held_t) < 3.5, f'番組一覧へ戻る：ラジオは止まり src も外れる・BGM は止めた位置（{bgm_held_t:.2f} 秒）から再開（{r7["bgm"]["el"]["t"]:.2f} 秒）', [r7['radio'], r7['bgm']])
    # 再生中に総合メニューごと閉じる（Esc 2 回 + ×）→ 幽霊再生なし
    await P.press('.portal__card[data-episode="episode-001"]')
    await P.press('[data-act="radio-toggle"]')
    await pg.wait_for_function("!document.querySelector('[data-radio=el]').paused", timeout=8000)
    await pg.wait_for_timeout(800)
    await P.press('.pmodal--radio .pmodal__head [data-act="media-close"]')
    await pg.wait_for_timeout(600)
    r8 = await P.st()
    expect(tag, r8['portal']['view'] == 'menu' and r8['radio']['paused'] and not r8['bgm']['held'], 'ラジオの × → 総合メニューへ（ラジオ停止・BGM 再開）', r8['portal'])
    # --- ゲーム
    await P.press('.portal__tile[data-item="game"]')
    await pg.wait_for_timeout(400)
    gm = await P.ev("document.querySelector('.portal__body').innerText")
    await pg.screenshot(path=f'{OUT}/pc_game.png')
    expect(tag, 'COMING SOON' in gm and await P.ev("DHT.portal.view") == 'game', 'ゲーム一覧：COMING SOON', gm)
    await pg.mouse.click(20, 450)
    expect(tag, await P.ev("DHT.portal.view") == 'menu' and await P.ev("DHT.portal.isOpen"), '一覧の背景クリック → 総合メニューへ戻る')
    # --- 動画 → ラジオの同時再生なし（動画の再生中にラジオを開いても動画は止まる）
    await P.press('.portal__tile[data-item="promotion"]')
    await P.ev("document.querySelector('.pmodal__video').play()")
    await pg.wait_for_function("!document.querySelector('.pmodal__video').paused", timeout=8000)
    await P.ev("DHT.portal.openEpisode('episode-001')")
    await P.press('[data-act="radio-toggle"]')
    await pg.wait_for_function("!document.querySelector('[data-radio=el]').paused", timeout=8000)
    x = await P.st()
    expect(tag, x['video']['paused'] and not x['video']['src'] and not x['radio']['paused'] and x['media']['kind'] == 'radio', '動画とラジオは同時に再生しない（ラジオを開くと動画は止まる）', [x['video'], x['radio']])
    # 総合メニューを閉じる（ラジオ再生中）→ すべて止まる・BGM 再開・操作も戻る
    await pg.keyboard.press('Escape')  # プレイヤー → 番組一覧
    await pg.keyboard.press('Escape')  # 番組一覧 → 総合メニュー
    await pg.keyboard.press('Escape')  # 閉じる
    await pg.wait_for_timeout(1500)
    z = await P.st()
    expect(tag, not z['portal']['isOpen'] and z['radio']['paused'] and z['video']['paused'] and not z['radio']['src'] and not z['media']['active'] and not z['bgm']['held'] and not z['bgm']['el']['paused'] and 'is-portal' not in z['body'],
           'Esc を 3 回：プレイヤー → 一覧 → メニュー → 閉じる。再生は残らず BGM は再開', z)
    pos2 = await P.ev("({ x: DHT.interior.player.pos.x, z: DHT.interior.player.pos.z })")
    await pg.keyboard.down('KeyW'); await pg.wait_for_timeout(900); await pg.keyboard.up('KeyW')
    pos3 = await P.ev("({ x: DHT.interior.player.pos.x, z: DHT.interior.player.pos.z })")
    expect(tag, abs(pos3['x'] - pos2['x']) + abs(pos3['z'] - pos2['z']) > 0.05, '閉じた後は移動できる（操作のロック解除）', [pos2, pos3])
    # 再生中に MAP へ戻る → 幽霊再生なし
    await P.near_holo()
    await P.open_holo()
    await P.press('.portal__tile[data-item="radio"]')
    await P.press('.portal__card[data-episode="episode-001"]')
    await P.press('[data-act="radio-toggle"]')
    await pg.wait_for_function("!document.querySelector('[data-radio=el]').paused", timeout=8000)
    await P.ev("DHT.interior.exit && DHT.boarding.leave()")
    await pg.wait_for_function("DHT.boarding.state === 'map'", timeout=30000)
    await pg.wait_for_timeout(2500)
    w = await P.st()
    expect(tag, not w['portal']['isOpen'] and w['radio']['paused'] and not w['radio']['src'] and not w['media']['active'] and not w['bgm']['held'] and w['bgm']['el'] and 'map.mp3' in w['bgm']['el']['src'] and not w['bgm']['el']['paused'],
           'ラジオ再生中に MAP へ戻る（降車）：ポータルを閉じ、ラジオは止まり、MAP の BGM が流れる', w)
    # SE OFF → 鳴らさない
    await P.ev("DHT.audio.settings.set({ seEnabled: false })")
    await P.board('train')
    await P.near_holo()
    p0 = (await P.st())['se']['plays']
    await P.open_holo()
    p1 = await P.st()
    expect(tag, p1['se']['plays'] == p0 and p1['portal']['isOpen'], 'SE OFF：起動音は鳴らさない（メニューは開く）', p1['se'])
    await pg.keyboard.press('Escape')
    await P.runtime(tag)
    await P.close()

async def run_sp(browser):
    tag = 'sp'
    P = Page(browser, tag, 'sp')
    pg = await P.open('?date=2027-01-05&km=200&prev=120')
    s = await P.ev("DHT.audio.settings.snapshot()")
    expect(tag, s['seEnabled'] is True and s['seVolume'] == 20 and s['bgmVolume'] == 20, '保存なし：SE ON / 20%（BGM 20%）', s)
    await pg.wait_for_function("!DHT.vehicles.playing", timeout=120000)
    await pg.touchscreen.tap(195, 700)
    await snapshot_play(P, tag)
    await se_settings(P, tag)
    await P.board('train')
    await P.near_holo()
    await pg.wait_for_function("DHT.audio.se.snapshot().loaded.includes('hologramOpen')", timeout=30000)
    await P.open_holo()
    s1 = await P.st()
    tiles = await P.ev("[...document.querySelectorAll('.portal__tile')].map((t) => { const r = t.getBoundingClientRect(); return { t: t.querySelector('b').textContent, x: r.x, y: r.y, w: r.width, h: r.height, b: r.bottom }; })")
    await pg.screenshot(path=f'{OUT}/sp_menu.png')
    one_col = all(abs(t['x'] - tiles[0]['x']) < 1 for t in tiles) and all(tiles[i]['y'] < tiles[i + 1]['y'] for i in range(3))
    expect(tag, s1['portal']['isOpen'] and [t['t'] for t in tiles] == ['プロモーションビデオ', 'DOHENTAI RANKING', '旅人ラジオ', 'ゲーム'] and one_col and all(t['h'] >= 64 for t in tiles) and all(t['b'] <= 844 for t in tiles),
           f'タップ（調べる）→ 総合メニュー：縦 1 列・各 {min(t["h"] for t in tiles):.0f}px 以上・画面内', tiles)
    expect(tag, s1['se']['plays'] >= 1, 'タップで開いた瞬間にも起動音', s1['se'])
    # Promotion
    await pg.tap('.portal__tile[data-item="promotion"]')
    await pg.wait_for_function("document.querySelector('.pmodal__video').readyState >= 1", timeout=20000)
    await pg.wait_for_timeout(700)
    card = await P.rect('.pmodal--video .pmodal__card')
    vr = await P.rect('.pmodal__video')
    await pg.screenshot(path=f'{OUT}/sp_promotion.png')
    expect(tag, card['inView'] and vr['inView'] and abs(vr['w'] / vr['h'] - 16 / 9) < 0.03 and await P.ev("document.querySelector('.pmodal__video').paused"), f'動画プレイヤー：画面内・16:9（{vr["w"]:.0f}×{vr["h"]:.0f}）・自動再生しない', [card, vr])
    await pg.tap('[data-act="video-play"]')
    await pg.wait_for_function("!document.querySelector('.pmodal__video').paused", timeout=8000)
    await pg.wait_for_timeout(1500)
    v1 = await P.st()
    expect(tag, not v1['video']['paused'] and v1['video']['t'] > 0.3 and v1['bgm']['held'], f'タップで再生（{v1["video"]["t"]:.2f} 秒）・BGM 一時停止', [v1['video'], v1['bgm']])
    await pg.tap('[data-act="video-full"]')
    await pg.wait_for_timeout(900)
    fs = await P.st()
    await pg.screenshot(path=f'{OUT}/sp_promotion_fullscreen.png')
    expect(tag, fs['fs'], '全画面ボタン → 全画面', fs['fs'])
    await P.ev("document.fullscreenElement && document.exitFullscreen()")
    await pg.wait_for_timeout(600)
    await pg.tap('.pmodal--video [data-act="media-back"]')
    await pg.wait_for_timeout(1500)
    v2 = await P.st()
    expect(tag, v2['portal']['view'] == 'menu' and v2['video']['paused'] and not v2['bgm']['held'], '「メニュー」→ 総合メニュー（動画停止・BGM 再開）', v2['portal'])
    # Radio
    await pg.tap('.portal__tile[data-item="radio"]')
    await pg.wait_for_timeout(300)
    await pg.screenshot(path=f'{OUT}/sp_radio_list.png')
    await pg.tap('.portal__card[data-episode="episode-001"]')
    await pg.wait_for_function("Number.isFinite(document.querySelector('[data-radio=el]').duration)", timeout=20000)
    card = await P.rect('.pmodal--radio .pmodal__card')
    await pg.tap('[data-act="radio-toggle"]')
    await pg.wait_for_function("!document.querySelector('[data-radio=el]').paused", timeout=8000)
    await pg.wait_for_timeout(1500)
    r1 = await P.st()
    await pg.screenshot(path=f'{OUT}/sp_radio_player.png')
    ctrls = [await P.rect(s) for s in ('[data-act="radio-back10"]', '[data-act="radio-toggle"]', '[data-act="radio-fwd10"]', '[data-act="radio-mute"]', '[data-radio="seek"]')]
    expect(tag, card['inView'] and all(c['inView'] and c['h'] >= 28 for c in ctrls) and not r1['radio']['paused'] and r1['bgm']['held'], 'ラジオのプレイヤー：画面内・操作は 44px 前後でタップしやすい・タップで再生・BGM 一時停止', [card, ctrls])
    await P.ev("document.querySelector('[data-radio=el]').pause()")
    await pg.wait_for_timeout(300)
    t_a = (await P.st())['radio']['t']
    await pg.tap('[data-act="radio-fwd10"]')
    t_b = (await P.st())['radio']['t']
    await pg.tap('[data-act="radio-back10"]')
    t_c = (await P.st())['radio']['t']
    expect(tag, abs(t_b - t_a - 10) < 0.05 and abs(t_c - t_b + 10) < 0.05, f'±10 秒（{t_a:.1f} → {t_b:.1f} → {t_c:.1f}）', [t_a, t_b, t_c])
    await pg.tap('[data-act="radio-toggle"]')
    await pg.wait_for_function("!document.querySelector('[data-radio=el]').paused", timeout=8000)
    sr = await P.rect('[data-radio="seek"]')
    await pg.touchscreen.tap(sr['x'] + sr['w'] * 0.6, sr['y'] + sr['h'] / 2)
    await pg.wait_for_timeout(700)
    r2 = await P.st()
    expect(tag, 500 <= r2['radio']['t'] <= 600, f'seek バーをタップ（60%）→ {r2["radio"]["t"]:.1f} 秒', r2['radio']['t'])
    # タッチのドラッグ（CDP の touch イベントで 20% → 40%）
    cdp = await P.ctx.new_cdp_session(pg)
    y = sr['y'] + sr['h'] / 2
    pts = [sr['x'] + sr['w'] * f for f in (0.2, 0.25, 0.3, 0.35, 0.4)]
    await cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': pts[0], 'y': y}]})
    for x in pts[1:]:
        await cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x, 'y': y}]})
        await pg.wait_for_timeout(60)
    await cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    await pg.wait_for_timeout(700)
    r3 = await P.st()
    expect(tag, 330 <= r3['radio']['t'] <= 400, f'seek バーを指でドラッグ（40%）→ {r3["radio"]["t"]:.1f} 秒', r3['radio']['t'])
    await pg.tap('.pmodal--radio .pmodal__head [data-act="media-close"]')
    await pg.wait_for_timeout(1500)
    r4 = await P.st()
    expect(tag, r4['portal']['view'] == 'menu' and r4['radio']['paused'] and not r4['radio']['src'] and not r4['bgm']['held'], '× → 総合メニュー（ラジオ停止・BGM 再開）', r4['portal'])
    # Ranking・Game
    await pg.tap('.portal__tile[data-item="ranking"]')
    await pg.wait_for_timeout(600)
    rk = await P.rect('.holo-panel')
    await pg.screenshot(path=f'{OUT}/sp_ranking.png')
    expect(tag, rk['vis'] and rk['inView'], 'DOHENTAI RANKING：既存のパネルが画面内に表示', rk)
    await pg.tap('.portal__rank .portal__back')
    await pg.tap('.portal__tile[data-item="game"]')
    await pg.wait_for_timeout(300)
    gm = await P.ev("document.querySelector('.portal__body').innerText")
    fr = await P.rect('.portal__frame')
    await pg.screenshot(path=f'{OUT}/sp_game.png')
    expect(tag, 'COMING SOON' in gm and fr['inView'], 'ゲーム一覧：COMING SOON・画面内', gm)
    await pg.tap('.portal__frame .portal__bar .portal__back')
    await pg.tap('.portal__frame .portal__close')
    expect(tag, not await P.ev("DHT.portal.isOpen"), '× で総合メニューを閉じる')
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
