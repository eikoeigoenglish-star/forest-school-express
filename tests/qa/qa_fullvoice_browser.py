"""【Voice】フルボイス + 音声設定 UI の Browser QA（PC 1440x900 と smartphone 390x844 の両方）.
Usage: python3 -I tests/qa/qa_fullvoice_browser.py <url> <out_dir> [parts=ui,voice,fail] [chrome=/usr/bin/google-chrome]
  ui    = 歯車の位置（MAP / Train / Ship で同じ）・モーダルが画面内・トグル・slider・% 表示・OFF で disabled・
          × / 外側クリック / Esc で閉じる・モーダル中はゲーム操作が止まる・localStorage の保存と復元（reload）
  voice = 実際のキー入力（E / Esc）での再生・二重再生なし・再生後 E で再再生・別キャラ切替・停止条件（閉じる・距離外・相手が距離外・
          相手が別部屋・部屋移動・MAP 遷移・tab hidden・ボイス OFF）・継続条件（時刻境界・sleep 移行・debug の日付変更・モーダル中）・
          音量の即時反映・preload（今いる部屋の住人だけ・並列）・Ship・出発前（PRELAUNCH_READY）・元日
  fix   = 追加修正：会話吹き出しの案内文（PC「Esc / クリックで閉じる」・SP「タップで閉じる」・1 行・案内どおりに閉じる）と、
          Snapshot Mode の間だけ歯車を隠す（開始で非表示・↩ / Esc で終了すると再表示・設定値は不変）・Train / Ship は通常どおり表示
  fail  = 読み込み待ち（遅い回線）のキャンセル・自動再生 / 音声 404 の fallback（テキストは表示・例外なし・warn だけ）
すべての part で runtime error・unhandled rejection・NaN / Infinity を数える。voice / ui の part では音声の 404 も 0 であること。
外部の GSS / ランキング API（この環境では到達できない）の ERR_TUNNEL_CONNECTION_FAILED は既存 QA と同じく除外する。
Writes <out_dir>/fullvoice_qa_results.json + screenshots. Nothing here changes production code."""
import asyncio, sys, json, os, time
from playwright.async_api import async_playwright

BASE, OUT = sys.argv[1].rstrip('/'), sys.argv[2]
OPT = dict(a.split('=', 1) for a in sys.argv[3:] if '=' in a)
PARTS = OPT.get('parts', 'fix,ui,voice,fail').split(',')
CHROME = OPT.get('chrome', '/usr/bin/google-chrome')
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
os.makedirs(OUT, exist_ok=True)
PATH = f'{OUT}/fullvoice_qa_results.json'
R = {'checks': [], 'failures': [], 'runtime': {}, 'meta': {'base': BASE, 'parts': PARTS, 'started': time.strftime('%Y-%m-%dT%H:%M:%S')}}
def save(): json.dump(R, open(PATH, 'w'), ensure_ascii=False, indent=1)
def log(*a): print(*a, flush=True)
def expect(tag, cond, msg, data=None):
    R['checks'].append({'tag': tag, 'ok': bool(cond), 'msg': msg, **({'data': data} if data is not None else {})})
    if not cond:
        R['failures'].append(f'{tag}: {msg}' + (f' {json.dumps(data, ensure_ascii=False)[:300]}' if data is not None else ''))
        log('  FAIL', tag, msg, data if data is not None else '')
    else:
        log('  ok  ', tag, msg)

READY = "document.getElementById('loading')?.classList.contains('is-done') && window.DHT && window.DHT.journeyState && window.DHT.vehicles && window.DHT.vehicles.plan && window.DHT.audio && DHT.audio.manifestStatus === 'ready'"
EXTERNAL = ('ERR_TUNNEL_CONNECTION_FAILED', 'jsonp load error', 'ランキングを取得できませんでした', 'GPU stall', 'GL Driver Message')
VPS = {'pc': dict(viewport={'width': 1440, 'height': 900}), 'sp': dict(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2)}

# QA 用の計測補助（production には入れない）：swiftshader の遅い描画でも「再生中」の確認が時間切れにならないよう、
#   デコード済みの音声の後ろに無音を足して 120 秒にする（音声の中身・読み込み・URL・404 の数え方は変えない）。voice part だけで使う
PAD = """(() => { const be = DHT.audio.backend; if (be.__padded) return; const L = be.load.bind(be);
  be.load = async (u) => { const b = await L(u); const ctx = be.context(); const n = Math.max(b.length, Math.round(b.sampleRate * 120));
    const out = ctx.createBuffer(b.numberOfChannels, n, b.sampleRate); for (let c = 0; c < b.numberOfChannels; c++) out.copyToChannel(b.getChannelData(c), c); return out; };
  be.__padded = true; })()"""

INIT = """
window.__qa = { rejections: [], errors: [] };
addEventListener('unhandledrejection', (e) => window.__qa.rejections.push(String(e.reason && (e.reason.stack || e.reason))));
addEventListener('error', (e) => window.__qa.errors.push(String(e.message)));
"""

class Page:
    def __init__(self, browser, tag, vp='pc'):
        self.b, self.tag, self.vp = browser, tag, vp
        self.errors, self.warns, self.audio_req, self.audio_bad, self.bad = [], [], [], [], []
        self.expected_404, self.expected_404_logs = [], []
    async def open(self, q, ctx=None, route=None):
        self.ctx = ctx or await self.b.new_context(**VPS[self.vp])
        await self.ctx.add_init_script(INIT)
        self.pg = await self.ctx.new_page()
        pg = self.pg
        if route: await route(pg)
        pg.on('pageerror', lambda e: self.errors.append(f'pageerror {e}'))
        def con(m):
            t = m.text
            if any(x in t for x in EXTERNAL): return
            # fail part：意図的に 404 を返した MP3 についてのブラウザ自身のネットワーク・ログ（アプリのコードではない）は除外し、件数だけ残す
            if 'Failed to load resource' in t and any(n in (m.location or {}).get('url', '') for n in self.expected_404):
                self.expected_404_logs.append(t); return
            if m.type == 'error': self.errors.append(f'console {t[:300]}')
            elif m.type == 'warning': self.warns.append(t[:300])
        pg.on('console', con)
        def resp(r):
            u = r.url
            if '/audio/' in u:
                self.audio_req.append((r.status, u.split('/audio/')[-1]))
                if r.status >= 400: self.audio_bad.append(f'{r.status} {u}')
            elif u.startswith(BASE) and r.status >= 400: self.bad.append(f'{r.status} {u}')
        pg.on('response', resp)
        await pg.goto(f'{BASE}/index.html{q}', wait_until='load')
        await pg.wait_for_function(READY, timeout=300000)
        await pg.wait_for_timeout(800)
        return pg
    async def ev(self, js, arg=None):
        return await self.pg.evaluate(js, arg) if arg is not None else await self.pg.evaluate(js)
    async def board(self, kind):
        pg = self.pg
        await self.ev(f"DHT.boarding.openDialog('{kind}')")
        await pg.wait_for_function("DHT.boarding.state === 'dialog'", timeout=10000)
        await pg.click('#board-dialog [data-act="yes"]')
        await pg.wait_for_function("DHT.boarding.state === 'room'", timeout=300000)
        await pg.wait_for_timeout(1500)
    async def leave(self):
        await self.pg.click('[data-room1="back"]')
        await self.pg.wait_for_function("DHT.boarding.state === 'map'", timeout=30000)
        await self.pg.wait_for_timeout(500)
    async def runtime(self, tag, allow_audio_404=False):
        q = await self.ev("({ rej: window.__qa.rejections, err: window.__qa.errors, nan: /\\bNaN\\b|Infinity/.test(document.body.innerText), audio: DHT.audio.snapshot() })")
        nan_voice = 'NaN' in json.dumps(q['audio']) or 'Infinity' in json.dumps(q['audio'])
        R['runtime'][tag] = {'errors': self.errors[:20], 'rejections': q['rej'][:20], 'nanText': q['nan'], 'nanAudio': nan_voice, 'audio404': self.audio_bad, 'other404': self.bad[:20], 'audioRequests': len(self.audio_req), 'warnings': [w for w in self.warns if '[voice]' in w or '[audio]' in w or '[bgm]' in w][:20]}
        expect(tag, not self.errors and not q['err'], 'runtime error 0', self.errors[:5] + q['err'][:5])
        expect(tag, not q['rej'], 'unhandled rejection 0', q['rej'][:5])
        expect(tag, not q['nan'] and not nan_voice, 'NaN / Infinity 0')
        expect(tag, not self.bad, '同一オリジンの 404 0', self.bad[:5])
    async def close(self):
        await self.ctx.close()

# ------------------------------------------------------------------------------------------------
# 共通の JS（室内）
# ------------------------------------------------------------------------------------------------
NEAR = """(id) => { const I = DHT.interior; const c = I.characters[id]; const a = c.anchor;
  const dx = I.player.pos.x - a.x, dz = I.player.pos.z - a.z, d = Math.hypot(dx, dz) || 1;
  I.teleport(a.x + 0.25 * (Math.abs(dx) + Math.abs(dz) > 0 ? dx / d : 0), a.z + 0.25 * (Math.abs(dx) + Math.abs(dz) > 0 ? dz / d : 1)); I.update(0);
  const t = I._nearestTarget(); return { target: t && t.kind === 'char' ? t.id : t && t.kind, d: Math.hypot(I.player.pos.x - a.x, I.player.pos.z - a.z) }; }"""
SESS = "(() => { const s = DHT.audio.player.current; return s ? { voiceId: s.voiceId, charId: s.charId, status: s.status, reason: s.reason, token: s.token } : null; })()"
TALK = "(() => ({ on: document.querySelector('[data-room1=\"talk\"]').classList.contains('is-on'), name: document.querySelector('[data-room1=\"talk-name\"]').textContent, text: document.querySelector('[data-room1=\"talk-text\"]').textContent, dialogue: DHT.interior.talk ? DHT.interior.talk.ch.schedule.dialogue : null }))()"
STATS = "({ ...DHT.audio.player.stats, active: DHT.audio.player.playing, ducked: DHT.audio.bgm.ducked, ctx: DHT.audio.backend.ctx ? DHT.audio.backend.ctx.state : null })"

async def wait_status(P, status, timeout=20000):
    try:
        await P.pg.wait_for_function(f"(() => {{ const s = DHT.audio.player.current; return s && s.status === '{status}'; }})()", timeout=timeout)
        return True
    except Exception:
        return False

async def talk_to(P, cid, tap=False):
    n = await P.ev(NEAR, cid)
    if tap:  # スマートフォン：右下の操作ボタン（E と同じ _primaryAction）をタップ
        await P.pg.wait_for_timeout(150)
        await P.pg.tap('[data-room1="act"]')
    else:
        await P.pg.keyboard.press('KeyE')
    await P.pg.wait_for_timeout(150)
    return n

# ------------------------------------------------------------------------------------------------
# ui
# ------------------------------------------------------------------------------------------------
GEAR = "(() => { const r = document.getElementById('audio-gear').getBoundingClientRect(); const s = getComputedStyle(document.getElementById('audio-gear')); return { x: r.x, y: r.y, w: r.width, h: r.height, vis: s.visibility !== 'hidden' && s.display !== 'none' && r.width > 0, top: document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('#audio-gear') != null, label: document.getElementById('audio-gear').getAttribute('aria-label'), text: document.getElementById('audio-gear').textContent.trim() }; })()"
MODAL = """(() => { const m = document.getElementById('audio-settings'); const c = m.querySelector('.aset__card').getBoundingClientRect();
  const v = (k) => ({ on: m.querySelector(`[data-aset="${k}Enabled"]`).getAttribute('aria-checked'), state: m.querySelector(`[data-aset="${k}Enabled"] .aset__state`).textContent,
    value: m.querySelector(`[data-aset="${k}Volume"]`).value, disabled: m.querySelector(`[data-aset="${k}Volume"]`).disabled, pct: m.querySelector(`[data-aset-out="${k}Volume"]`).textContent,
    grey: m.querySelector(`[data-aset="${k}Enabled"]`).closest('.aset__row').classList.contains('is-off') });
  return { open: !m.hidden, card: { x: c.x, y: c.y, w: c.width, h: c.height, r: c.right, b: c.bottom }, vw: innerWidth, vh: innerHeight, bgm: v('bgm'), voice: v('voice'), settings: DHT.audio.settings.snapshot(),
    stored: localStorage.getItem('forestSchoolExpress.audioSettings.v1'), focusIn: m.contains(document.activeElement) }; })()"""

async def ui_part(browser):
    for vp in ['pc', 'sp']:
        tag = f'ui:{vp}'
        log(f'== {tag}')
        P = Page(browser, tag, vp)
        await P.open('?date=2027-02-10&km=1400')  # SHIP_JOURNEY：MAP・Train・Ship のすべてに入れる日付
        pg = P.pg
        gears = {}
        gears['map'] = await P.ev(GEAR)
        await pg.screenshot(path=f'{OUT}/{vp}_map_gear.png')
        expect(tag, gears['map']['vis'] and gears['map']['top'], 'MAP：歯車が見えていて押せる（最前面）', gears['map'])
        expect(tag, gears['map']['label'] == '設定' and gears['map']['text'] == '', '歯車は記号だけ（文字なし）・aria-label="設定"', gears['map'])
        # --- 初期値（初回アクセス）
        await pg.click('#audio-gear')
        await pg.wait_for_timeout(350)
        m = await P.ev(MODAL)
        await pg.screenshot(path=f'{OUT}/{vp}_map_modal.png')
        expect(tag, m['open'] and m['card']['x'] >= 0 and m['card']['y'] >= 0 and m['card']['r'] <= m['vw'] and m['card']['b'] <= m['vh'], 'モーダルが画面内（はみ出さない）', m['card'])
        expect(tag, m['bgm'] == {'on': 'true', 'state': 'ON', 'value': '20', 'disabled': False, 'pct': '20%', 'grey': False} and m['voice'] == {'on': 'true', 'state': 'ON', 'value': '100', 'disabled': False, 'pct': '100%', 'grey': False}, '初期設定：BGM ON 20% / ボイス ON 100%（【UX】BGM の初期値 20%）', [m['bgm'], m['voice']])
        expect(tag, m['focusIn'], 'フォーカスはモーダルの中')
        # --- モーダル中はゲーム操作を止める（MAP のショートカット 1 / 2 / H・矢印）
        mode0 = await P.ev("DHT.mode()")
        help0 = await P.ev("document.getElementById('help-toggle').getAttribute('aria-expanded')")
        for k in ['Digit2', 'Digit1', 'KeyH', 'KeyL']:
            await pg.keyboard.press(k)
        await pg.wait_for_timeout(200)
        expect(tag, await P.ev("DHT.mode()") == mode0 and await P.ev("document.getElementById('help-toggle').getAttribute('aria-expanded')") == help0, 'モーダル中は MAP のキー操作（1 / 2 / H / L）が効かない')
        # --- slider（マウス：トラックの 30% の位置をクリック → 約 30%）
        box = await pg.locator('input[data-aset="bgmVolume"]').bounding_box()
        await pg.mouse.click(box['x'] + box['width'] * 0.3, box['y'] + box['height'] / 2) if vp == 'pc' else await pg.tap('input[data-aset="bgmVolume"]', position={'x': box['width'] * 0.3, 'y': box['height'] / 2})
        await pg.wait_for_timeout(150)
        m = await P.ev(MODAL)
        bv = m['settings']['bgmVolume']
        expect(tag, 22 <= bv <= 38 and m['bgm']['pct'] == f'{bv}%' and json.loads(m['stored'])['bgmVolume'] == bv, f'BGM slider の操作 → {bv}%（表示・保存が即時に一致）', m['bgm'])
        # キーボード：矢印で 1% ずつ
        await pg.focus('input[data-aset="voiceVolume"]')
        for _ in range(3): await pg.keyboard.press('ArrowLeft')
        await pg.wait_for_timeout(100)
        m = await P.ev(MODAL)
        expect(tag, m['settings']['voiceVolume'] == 97 and m['voice']['pct'] == '97%' and m['open'], 'ボイス slider（矢印キー 3 回 → 97%）。矢印キーでモーダルは閉じない', m['voice'])
        # トグル OFF → slider disabled・グレー
        await pg.click('[data-aset="voiceEnabled"]') if vp == 'pc' else await pg.tap('[data-aset="voiceEnabled"]')
        await pg.click('[data-aset="bgmEnabled"]') if vp == 'pc' else await pg.tap('[data-aset="bgmEnabled"]')
        await pg.wait_for_timeout(200)
        m = await P.ev(MODAL)
        await pg.screenshot(path=f'{OUT}/{vp}_map_modal_off.png')
        expect(tag, m['voice']['on'] == 'false' and m['voice']['state'] == 'OFF' and m['voice']['disabled'] and m['voice']['grey'], 'ボイス OFF：slider はグレーアウト・disabled', m['voice'])
        expect(tag, m['bgm']['on'] == 'false' and m['bgm']['disabled'] and m['bgm']['grey'], 'BGM OFF：slider はグレーアウト・disabled', m['bgm'])
        # disabled の slider は操作できない
        box = await pg.locator('input[data-aset="voiceVolume"]').bounding_box()
        await pg.mouse.click(box['x'] + box['width'] * 0.8, box['y'] + box['height'] / 2) if vp == 'pc' else await pg.tap('input[data-aset="voiceVolume"]', position={'x': box['width'] * 0.8, 'y': box['height'] / 2}, force=True)
        await pg.wait_for_timeout(100)
        expect(tag, (await P.ev("DHT.audio.settings.voiceVolume")) == 97, 'OFF の slider は押しても値が変わらない')
        # --- 閉じ方 3 つ
        await pg.keyboard.press('Escape')
        await pg.wait_for_timeout(200)
        expect(tag, not (await P.ev(MODAL))['open'], 'Esc で閉じる')
        await pg.click('#audio-gear') if vp == 'pc' else await pg.tap('#audio-gear')
        await pg.wait_for_timeout(300)
        await pg.click('#audio-settings .aset__close') if vp == 'pc' else await pg.tap('#audio-settings .aset__close')
        await pg.wait_for_timeout(200)
        expect(tag, not (await P.ev(MODAL))['open'], '右上の × で閉じる')
        await pg.click('#audio-gear') if vp == 'pc' else await pg.tap('#audio-gear')
        await pg.wait_for_timeout(300)
        await pg.mouse.click(6, m['vh'] - 6) if vp == 'pc' else await pg.tap('#audio-settings', position={'x': 6, 'y': m['vh'] - 6})
        await pg.wait_for_timeout(200)
        expect(tag, not (await P.ev(MODAL))['open'], 'モーダルの外のクリックで閉じる')
        # --- reload → 復元（MAP から開始・音声設定だけ）
        saved = await P.ev("DHT.audio.settings.snapshot()")
        await pg.reload(wait_until='load')
        await pg.wait_for_function(READY, timeout=300000)
        await pg.wait_for_timeout(600)
        after = await P.ev("({ s: DHT.audio.settings.snapshot(), restored: DHT.audio.settings.restored, state: DHT.boarding.state, session: DHT.audio.player.current })")
        expect(tag, after['s'] == saved and after['restored'], 'reload 後に localStorage から 4 項目を復元', [saved, after['s']])
        expect(tag, after['state'] == 'map' and after['session'] is None, 'reload 後は MAP から・会話 / ボイスは復元しない')
        await pg.click('#audio-gear') if vp == 'pc' else await pg.tap('#audio-gear')
        await pg.wait_for_timeout(300)
        m = await P.ev(MODAL)
        expect(tag, m['voice']['on'] == 'false' and m['voice']['value'] == '97' and m['bgm']['value'] == str(saved['bgmVolume']) and m['voice']['disabled'], '開き直したモーダルにも現在値（復元値）を表示', [m['bgm'], m['voice']])
        # 初期値へ戻す（次の確認のため）
        await P.ev("DHT.audio.settings.set({ bgmEnabled: true, bgmVolume: 50, voiceEnabled: true, voiceVolume: 100 })")
        await pg.keyboard.press('Escape')
        # --- Train・Ship でも同じ位置
        for kind in ['train', 'ship']:
            await P.board(kind)
            gears[kind] = await P.ev(GEAR)
            await pg.screenshot(path=f'{OUT}/{vp}_{kind}_gear.png')
            if kind == 'train':
                # 車内：モーダル中は移動（W / ↑）・E が効かない
                pos0 = await P.ev("({ x: DHT.interior.player.pos.x, z: DHT.interior.player.pos.z })")
                await pg.click('#audio-gear') if vp == 'pc' else await pg.tap('#audio-gear')
                await pg.wait_for_timeout(300)
                await pg.screenshot(path=f'{OUT}/{vp}_{kind}_modal.png')
                await pg.keyboard.down('KeyW')
                await pg.wait_for_timeout(700)
                await pg.keyboard.up('KeyW')
                await pg.keyboard.press('KeyE')
                await pg.keyboard.press('KeyV')
                pos1 = await P.ev("({ x: DHT.interior.player.pos.x, z: DHT.interior.player.pos.z, ov: DHT.interior.overview, holo: DHT.interior.holoOpen })")
                expect(tag, abs(pos1['x'] - pos0['x']) < 1e-6 and abs(pos1['z'] - pos0['z']) < 1e-6 and not pos1['ov'] and not pos1['holo'], '車内：モーダル中は移動・E・V が効かない（3D の描画は継続）', [pos0, pos1])
                fr0 = await P.ev("DHT.interior.stats.frames + DHT.interior.stats.fps")
                await pg.wait_for_timeout(600)
                fr1 = await P.ev("DHT.interior.stats.frames + DHT.interior.stats.fps")
                expect(tag, fr1 != fr0, 'モーダル中も 3D の描画ループは動く', [fr0, fr1])
                await pg.keyboard.press('Escape')
                await pg.wait_for_timeout(200)
                expect(tag, not (await P.ev(MODAL))['open'] and await P.ev("DHT.boarding.state") == 'room', 'Esc はモーダルだけを閉じる（車内のまま）')
            await P.leave()
        g = gears
        same = all(abs(g[k]['x'] - g['map']['x']) < 0.5 and abs(g[k]['y'] - g['map']['y']) < 0.5 and abs(g[k]['w'] - g['map']['w']) < 0.5 for k in ['train', 'ship'])
        expect(tag, same and all(g[k]['vis'] and g[k]['top'] for k in g), '歯車は MAP / Train / Ship で同じ位置・同じ大きさ・押せる', {k: {kk: round(v[kk], 1) for kk in ['x', 'y', 'w', 'h']} for k, v in g.items()})
        R.setdefault('gear', {})[vp] = g
        # Snapshot Mode の中でも見える（参考：重なりを記録）
        await P.ev("DHT.hud && DHT.hud.setSnapshot && DHT.hud.setSnapshot(true, true)")
        await pg.wait_for_timeout(600)
        R.setdefault('gearSnapshotMode', {})[vp] = await P.ev(GEAR)
        await pg.screenshot(path=f'{OUT}/{vp}_map_snapshotmode_gear.png')
        await P.ev("DHT.hud.setSnapshot(false, true)")
        await P.runtime(tag)
        expect(tag, not P.audio_bad, '音声の 404 0')
        await P.close()
        save()

# ------------------------------------------------------------------------------------------------
# voice
# ------------------------------------------------------------------------------------------------
async def voice_part(browser):
    for vp in ['pc', 'sp']:
        tag = f'voice:{vp}'
        log(f'== {tag}')
        P = Page(browser, tag, vp)
        # 列車 12:10（リンさん・C・S が Dining & Lounge で昼食）。?debug=1：DHT.debug.setTime / setJourney を使う
        await P.open('?date=2027-01-05&km=200&time=1210&debug=1')
        pg = P.pg
        await P.ev(PAD)
        await P.board('train')
        # --- preload：今いる部屋（Dining & Lounge）の住人の今の音声だけ・並列
        await pg.wait_for_function("Object.values(DHT.audio.player.snapshot().cache).every((s) => s !== 'loading') && Object.keys(DHT.audio.player.snapshot().cache).length > 0", timeout=60000)
        snap = await P.ev("DHT.audio.player.snapshot()")
        want = await P.ev("DHT.interior.voice.roomVoiceIds()")
        expect(tag, sorted(snap['cache']) == sorted(want) == sorted(['01_rin_normal_04', '02_monkey_normal_05', '03_squirrel_normal_05']) and all(v == 'ready' for v in snap['cache'].values()), 'preload：Dining & Lounge の 3 人の 12:00 の音声だけ（ready）', snap['cache'])
        reqs = [u for s, u in P.audio_req if u.endswith('.mp3')]
        expect(tag, len(reqs) == 3 and snap['stats']['loads'] == 3, '起動〜乗車で読み込んだ MP3 は 3 本だけ（99 本を一括で読まない）', reqs)
        expect(tag, any(e['type'] == 'preload' and len(e['ids']) == 3 for e in await P.ev("DHT.audio.player.log")), '3 本は 1 回の preload で並列に要求')
        # --- E：テキスト即全文表示 + 音声開始
        n = await talk_to(P, 'rin', tap=(vp == 'sp'))
        t = await P.ev(TALK)
        s = await P.ev(SESS)
        expect(tag, n['target'] == 'rin' and t['on'] and t['text'] == t['dialogue'] and s and s['voiceId'] == '01_rin_normal_04' and s['status'] == 'playing', 'E：テキストを即全文表示・同時に 01_rin_normal_04 を再生', [t, s])
        st = await P.ev(STATS)
        expect(tag, st['ctx'] == 'running' and st['ducked'], 'AudioContext running（E のユーザー操作）・BGM ダッキング状態', st)
        # --- 再生中に同じ住人へ E：無視
        tok = s['token']
        for _ in range(3):
            await pg.keyboard.press('KeyE')
            await pg.wait_for_timeout(80)
        s2 = await P.ev(SESS)
        st = await P.ev(STATS)
        t = await P.ev(TALK)
        expect(tag, s2['token'] == tok and s2['status'] == 'playing' and st['plays'] == 1 and st['maxConcurrent'] == 1 and t['on'], '再生中の E ×3：無視（二重再生・頭出し・停止・吹き出しを閉じる、のどれもしない）', [s2, st])
        await pg.screenshot(path=f'{OUT}/{vp}_train_talk_playing.png')
        # --- 再生終了 → 吹き出しは閉じない → E で最初から
        ended = await wait_status(P, 'ended', 150000)
        t = await P.ev(TALK)
        expect(tag, ended and t['on'] and not (await P.ev(STATS))['ducked'], '再生終了：吹き出しは開いたまま・ダッキング解除')
        await (pg.tap('[data-room1="act"]') if vp == 'sp' else pg.keyboard.press('KeyE'))
        await pg.wait_for_timeout(150)
        s3 = await P.ev(SESS)
        st = await P.ev(STATS)
        expect(tag, s3['token'] == tok + 1 and s3['status'] == 'playing' and s3['voiceId'] == '01_rin_normal_04' and st['plays'] == 2 and st['maxConcurrent'] == 1, '再生終了後の E：最初から再生（吹き出し表示中）', [s3, st])
        # --- 音量を再生中に変える（モーダルを開いてもボイスは継続）
        await P.ev("(() => { const pb = DHT.audio.player.playback; const f = pb.setGain; window.__gains = []; pb.setGain = (v) => { window.__gains.push(v); f(v); }; })()")
        await pg.click('#audio-gear') if vp == 'pc' else await pg.tap('#audio-gear')
        await pg.wait_for_timeout(250)
        s4 = await P.ev(SESS)
        expect(tag, s4['status'] == 'playing' and s4['token'] == s3['token'], '設定モーダルを開いてもボイスは継続', s4)
        await pg.focus('input[data-aset="voiceVolume"]')
        for _ in range(5): await pg.keyboard.press('ArrowLeft')
        await pg.wait_for_timeout(100)
        gains = await P.ev("window.__gains")
        expect(tag, gains and abs(gains[-1] - 0.95) < 1e-9 and (await P.ev(SESS))['status'] == 'playing', '音量 slider → 再生中のボイスの gain に即時反映（0.95）', gains)
        await pg.screenshot(path=f'{OUT}/{vp}_train_modal_while_playing.png')
        # --- 再生中にボイス OFF → 即停止・ダッキング解除（描画の遅い環境で自然に終わっていたら、まず E で最初から再生し直す）
        if (await P.ev(SESS))['status'] != 'playing':
            await pg.keyboard.press('Escape')  # モーダルを閉じて
            await pg.keyboard.press('KeyE')    # 吹き出しは開いたまま → 最初から
            await pg.wait_for_timeout(150)
            await pg.click('#audio-gear') if vp == 'pc' else await pg.tap('#audio-gear')
            await pg.wait_for_timeout(250)
        expect(tag, (await P.ev(SESS))['status'] == 'playing', '（前提）ボイス再生中にモーダルを開いている')
        plays_off = (await P.ev(STATS))['plays']
        await pg.click('[data-aset="voiceEnabled"]') if vp == 'pc' else await pg.tap('[data-aset="voiceEnabled"]')
        await pg.wait_for_timeout(100)
        s5 = await P.ev(SESS)
        st = await P.ev(STATS)
        expect(tag, s5['status'] == 'stopped' and s5['reason'] == 'voice-off' and not st['active'] and not st['ducked'] and await P.ev("DHT.audio.bgm.targetGain()") == 0.5, 'ボイス OFF：即停止・ダッキング解除・BGM は設定音量（0.5）', [s5, st])
        await pg.screenshot(path=f'{OUT}/{vp}_train_modal_voice_off.png')
        await pg.click('[data-aset="voiceEnabled"]') if vp == 'pc' else await pg.tap('[data-aset="voiceEnabled"]')
        await pg.keyboard.press('Escape')
        await pg.wait_for_timeout(400)
        expect(tag, (await P.ev(SESS))['status'] == 'stopped' and (await P.ev(STATS))['plays'] == plays_off, 'ON に戻しても途中から再生しない', await P.ev(SESS))
        # --- ボイス OFF のまま会話：テキストだけ
        await P.ev("DHT.audio.settings.set({ voiceEnabled: false })")
        await pg.keyboard.press('Escape')
        await talk_to(P, 'monkey')
        t = await P.ev(TALK)
        st = await P.ev(STATS)
        expect(tag, t['on'] and t['text'] == t['dialogue'] and st['plays'] == plays_off and not st['ducked'], 'ボイス OFF：E 会話のテキストは通常どおり・音声なし・ダッキングなし', [t['text'][:20], st])
        await pg.keyboard.press('Escape')
        await P.ev("DHT.audio.settings.set({ voiceEnabled: true, voiceVolume: 100 })")
        # --- 別の住人へ：旧音声を即停止。置き直しで吹き出しが閉じた（ボイスは継続中の）リンさんの横から、両方に届く位置で S へ E
        #     （リンさんと S の席は約 1.0 m。両方の会話距離 0.95 m に入る点を探す。C との間はテーブルで立てない）
        await talk_to(P, 'rin')
        mid = await P.ev("""(() => { const I = DHT.interior, c = I.characters.rin; I._placeResident(c, { ...c.seat }, c.roomId, 'Dining & Lounge');
          const a = c.anchor, b = I.characters.squirrel.anchor, nx = -(b.z - a.z), nz = b.x - a.x, L = Math.hypot(nx, nz) || 1;
          const d = (id) => Math.hypot(I.characters[id].anchor.x - I.player.pos.x, I.characters[id].anchor.z - I.player.pos.z);
          let ok = false;
          for (let f = 0.5; f <= 0.66 && !ok; f += 0.02) for (const o of [0, 0.1, -0.1, 0.2, -0.2]) {
            I.teleport(a.x + (b.x - a.x) * f + nx / L * o, a.z + (b.z - a.z) * f + nz / L * o); I.update(0);
            if (d('rin') < 0.93 && d('squirrel') < 0.93 && I._nearestTarget()?.id === 'squirrel') { ok = true; break; } }
          return { rin: d('rin'), squirrel: d('squirrel'), target: I._nearestTarget()?.id, playing: DHT.audio.player.current.status }; })()""")
        await pg.keyboard.press('KeyE')
        await pg.wait_for_timeout(150)
        lg = await P.ev("DHT.audio.player.log.slice(-4)")
        s6 = await P.ev(SESS)
        st = await P.ev(STATS)
        expect(tag, mid['rin'] < 0.95 and mid['squirrel'] < 0.95 and mid['target'] == 'squirrel' and mid['playing'] == 'playing', '（前提）リンさんの音声が鳴っている間に、両方の会話距離内で S が最寄り', mid)
        expect(tag, s6['charId'] == 'squirrel' and s6['status'] == 'playing' and any(e['type'] == 'stop' and e.get('charId') == 'rin' and e.get('reason') == 'replaced' for e in lg) and st['maxConcurrent'] == 1, '別キャラ：リンさんを即停止 → S の音声（同時再生 1 本）', [s6, lg])
        # --- 会話を閉じる（Esc）→ 停止
        await pg.keyboard.press('Escape')
        await pg.wait_for_timeout(100)
        s7 = await P.ev(SESS)
        expect(tag, s7['status'] == 'stopped' and s7['reason'] == 'talk-closed' and not (await P.ev(TALK))['on'], 'Esc で会話を閉じる → 即停止', s7)
        # 吹き出しのクリック / タップで閉じる → 停止
        await talk_to(P, 'squirrel')
        await (pg.click('[data-room1="talk"]') if vp == 'pc' else pg.tap('[data-room1="talk"]'))
        await pg.wait_for_timeout(100)
        s8 = await P.ev(SESS)
        expect(tag, s8['status'] == 'stopped' and s8['reason'] == 'talk-closed', '吹き出しのクリック / タップで閉じる → 即停止', s8)
        # --- ユーザーが距離外（置き直しで吹き出しが閉じた後、ボイス継続中に歩いて離れる）
        await talk_to(P, 'rin')
        await P.ev("(() => { const I = DHT.interior, c = I.characters.rin; I._placeResident(c, { ...c.seat }, c.roomId, 'Dining & Lounge'); })()")
        await pg.wait_for_timeout(100)
        s9 = await P.ev(SESS)
        expect(tag, s9['status'] == 'playing' and not (await P.ev(TALK))['on'], '同じ席への置き直し（吹き出しは既存どおり閉じる）ではボイス継続', s9)
        await P.ev("(() => { const I = DHT.interior, a = I.characters.rin.anchor; I.teleport(a.x - 1.6, a.z); })()")
        await pg.wait_for_timeout(150)
        s10 = await P.ev(SESS)
        expect(tag, s10['status'] == 'stopped' and s10['reason'] == 'player-out-of-range', 'ユーザーが会話可能距離の外へ → 即停止', s10)
        # --- 相手が距離外（同じ部屋の離れた席へ）
        await talk_to(P, 'squirrel')
        await P.ev("(() => { const I = DHT.interior, c = I.characters.squirrel; I._placeResident(c, { ...c.seat, x: c.seat.x - 3 }, c.roomId, 'Dining & Lounge'); })()")
        await pg.wait_for_timeout(150)
        s11 = await P.ev(SESS)
        expect(tag, s11['status'] == 'stopped' and s11['reason'] == 'partner-out-of-range', '相手が会話可能距離の外へ → 即停止', s11)
        await P.ev("DHT.interior.refreshSchedule(); DHT.debug.setTime('1211'); DHT.debug.setTime('1210');")
        # --- 相手が別の部屋へ
        await talk_to(P, 'monkey')
        await P.ev("(() => { const I = DHT.interior, c = I.characters.monkey; I._placeResident(c, c.homeSeat, 'room2', 'Room2'); })()")
        await pg.wait_for_timeout(150)
        s12 = await P.ev(SESS)
        expect(tag, s12['status'] == 'stopped' and s12['reason'] == 'partner-room', '相手の住人が別の部屋へ → 即停止', s12)
        await P.ev("DHT.debug.setTime('1211'); DHT.debug.setTime('1210');")
        await pg.wait_for_timeout(200)
        # --- tab hidden → 停止・再表示で自動再開しない
        await talk_to(P, 'rin')
        await P.ev("(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); })()")
        s13 = await P.ev(SESS)
        await P.ev("(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')); })()")
        await pg.wait_for_timeout(400)
        s14 = await P.ev(SESS)
        expect(tag, s13['status'] == 'stopped' and s13['reason'] == 'tab-hidden' and s14['status'] == 'stopped' and not (await P.ev(STATS))['active'], 'タブ非表示 → 即停止。再表示しても自動再開しない', [s13, s14])
        await pg.keyboard.press('Escape')
        # --- 部屋移動（現在地メニューの Warp）→ 停止
        await talk_to(P, 'rin')
        await P.ev("DHT.interior.jumpTo('corridor')")
        await pg.wait_for_timeout(150)
        s15 = await P.ev(SESS)
        expect(tag, s15['status'] == 'stopped' and s15['reason'] == 'talk-closed', '別の部屋へ移動（Warp）→ 即停止', s15)
        # --- 時刻の境界（同じ場所でセリフが変わる）：継続。C Room2 06:59 → 07:00
        await P.ev("DHT.debug.setTime('0659')")
        await P.ev("DHT.interior.jumpTo('room2')")
        await pg.wait_for_timeout(300)
        await pg.wait_for_function("DHT.audio.player.cacheStatus(DHT.interior.voice.voiceFor(DHT.interior.characters.monkey)) === 'ready'", timeout=30000)
        await talk_to(P, 'monkey')
        s16 = await P.ev(SESS)
        d0 = await P.ev("DHT.interior.characters.monkey.schedule.dialogue")
        await P.ev("DHT.debug.setTime('0700')")
        await pg.wait_for_timeout(250)
        s17 = await P.ev(SESS)
        d1 = await P.ev("DHT.interior.characters.monkey.schedule.dialogue")
        expect(tag, s16['status'] == 'playing' and s17['status'] == 'playing' and s17['token'] == s16['token'] and d0 != d1, '時刻境界（06:59 → 07:00・schedule のセリフが変わる）：再生開始済みの音声は継続', [s16['voiceId'], s17, d0[:12], d1[:12]])
        await pg.keyboard.press('Escape')
        # --- sleep への移行：継続。C Room2 20:59 → 21:00（sleeping）
        await P.ev("DHT.debug.setTime('2059')")
        await pg.wait_for_timeout(300)
        await pg.wait_for_function("DHT.audio.player.cacheStatus(DHT.interior.voice.voiceFor(DHT.interior.characters.monkey)) === 'ready'", timeout=30000)
        await talk_to(P, 'monkey')
        s18 = await P.ev(SESS)
        await P.ev("DHT.debug.setTime('2100')")
        await pg.wait_for_timeout(250)
        s19 = await P.ev(SESS)
        expect(tag, s18['status'] == 'playing' and s19['status'] == 'playing' and s19['token'] == s18['token'] and await P.ev("DHT.interior.characters.monkey.sleeping"), '会話中に睡眠状態へ（20:59 → 21:00）：継続', [s18, s19])
        await pg.keyboard.press('Escape')
        # --- MAP へ戻る → 停止
        await P.ev("DHT.debug.setTime('1210')")
        await P.ev("DHT.interior.jumpTo('lounge')")
        await pg.wait_for_timeout(300)
        await talk_to(P, 'rin')
        await (pg.click('[data-room1="back"]') if vp == 'pc' else pg.tap('[data-room1="back"]'))
        await pg.wait_for_timeout(80)
        s20 = await P.ev(SESS)
        await pg.wait_for_function("DHT.boarding.state === 'map'", timeout=30000)
        expect(tag, s20['status'] == 'stopped' and s20['reason'] == 'scene:map' and await P.ev("DHT.audio.scene") == 'map', '「← MAPへ戻る」→ 即停止（画面遷移の最初に）', s20)
        await P.runtime(tag + ':train')
        # --- Ship：Train → MAP → Ship の切替。船の音声（ship の usage）
        await P.ev("DHT.debug.setJourney({ date: '2027-02-10', km: 1400 })")
        await pg.wait_for_timeout(800)
        await P.board('ship')
        await pg.wait_for_timeout(1500)
        info = await P.ev("Object.values(DHT.interior.characters).filter((c) => !c.unplaced && c.group.visible && c.lines.length).map((c) => ({ id: c.id, v: DHT.interior.voice.voiceFor(c) }))")
        ok_ship = False
        if info:
            cid = info[0]['id']
            await pg.wait_for_function(f"DHT.audio.player.cacheStatus(DHT.interior.voice.voiceFor(DHT.interior.characters['{cid}'])) === 'ready'", timeout=30000)
            await talk_to(P, cid)
            s21 = await P.ev(SESS)
            ok_ship = s21 and s21['status'] == 'playing' and s21['voiceId'] == info[0]['v']
            await pg.screenshot(path=f'{OUT}/{vp}_ship_talk_playing.png')
            ship_usage = await P.ev(f"DHT.audio.catalog.entry('{info[0]['v']}').usages.some((u) => u.vehicle === 'ship')")
            ok_ship = ok_ship and ship_usage
        expect(tag, ok_ship, 'Ship：Dining & Lounge の住人の船の音声を再生', info)
        await P.leave()
        s22 = await P.ev(SESS)
        expect(tag, s22['status'] in ('stopped', 'ended') and (s22['status'] == 'ended' or s22['reason'] == 'scene:map'), 'Ship → MAP（Train / Ship の切替は MAP 経由）で停止', s22)
        # --- 出発前（PRELAUNCH_READY）と元日：自分の部屋で prelaunch / newyear。debug の日付変更でも再生中の音声は継続
        await P.ev("DHT.debug.setJourney({ date: '2026-12-28', km: 0 })")
        await pg.wait_for_timeout(800)
        await P.board('train')
        await P.ev("DHT.interior.jumpTo('room1')")
        await pg.wait_for_timeout(400)
        await pg.wait_for_function("DHT.audio.player.cacheStatus('01_rin_prelaunch') === 'ready'", timeout=30000)
        await talk_to(P, 'rin')
        s23 = await P.ev(SESS)
        expect(tag, s23['voiceId'] == '01_rin_prelaunch' and s23['status'] == 'playing', 'PRELAUNCH_READY：リンさん（Room1）→ 01_rin_prelaunch', s23)
        await P.ev("DHT.debug.setJourney({ date: '2027-01-01' })")
        await pg.wait_for_timeout(300)
        s24 = await P.ev(SESS)
        expect(tag, s24['status'] == 'playing' and s24['token'] == s23['token'] and await P.ev("DHT.journeyState.state") == 'TRAIN_JOURNEY', 'debug で日付を変更（出発前 → 元日）しても再生開始済みの音声は継続', s24)
        await wait_status(P, 'ended', 150000)
        await pg.keyboard.press('Escape')
        await pg.wait_for_function("DHT.audio.player.cacheStatus('01_rin_newyear') === 'ready'", timeout=30000)
        await talk_to(P, 'rin')
        s25 = await P.ev(SESS)
        expect(tag, s25['voiceId'] == '01_rin_newyear' and s25['status'] == 'playing', '元日（2027-01-01）：01_rin_newyear', s25)
        await pg.screenshot(path=f'{OUT}/{vp}_train_newyear_talk.png')
        await pg.keyboard.press('Escape')
        await P.leave()
        R.setdefault('voiceLog', {})[vp] = await P.ev("DHT.audio.player.log.map((e) => [e.type, e.voiceId || (e.ids || []).join(','), e.reason || ''].join(' '))")
        R.setdefault('voiceStats', {})[vp] = await P.ev("DHT.audio.player.stats")
        st = R['voiceStats'][vp]
        expect(tag, st['maxConcurrent'] == 1, '全体を通して同時に鳴った会話音声は最大 1 本', st)
        expect(tag, st['loads'] < 99 and st['failed'] == 0, f'読み込んだ MP3 は {st["loads"]} 本（99 本未満）・失敗 0', st)
        await P.runtime(tag)
        expect(tag, not P.audio_bad, '音声の 404 0', P.audio_bad)
        await P.close()
        save()

# ------------------------------------------------------------------------------------------------
# fail：遅い回線での読み込み待ち（自動再生・キャンセル）と 404 の fallback
# ------------------------------------------------------------------------------------------------
async def fail_part(browser):
    for vp in ['pc', 'sp']:
        tag = f'fail:{vp}'
        log(f'== {tag}')
        held = {}
        async def route(pg):
            async def slow(r):
                name = r.request.url.split('/')[-1]
                if name.startswith('02_monkey_normal_05') or name.startswith('03_squirrel_normal_05'):
                    held[name] = r  # 返さずに保留（後で fulfill）
                    return
                if name.startswith('01_rin_normal_04'):
                    await r.fulfill(status=404, body='not found')
                    return
                await r.continue_()
            await pg.route('**/audio/voice/**/*.mp3', slow)  # 【Slim】人物ごとのフォルダ（旧：'**/audio/voice/*.mp3'）
        P = Page(browser, tag, vp)
        P.expected_404 = ['01_rin_normal_04.mp3']
        await P.open('?date=2027-01-05&km=200&time=1210&debug=1', route=route)
        pg = P.pg
        await P.board('train')
        await pg.wait_for_timeout(800)
        # --- 404：テキストは即表示・例外なし・warn だけ・E は既存どおり
        await talk_to(P, 'rin')
        await pg.wait_for_timeout(500)
        t = await P.ev(TALK)
        s = await P.ev(SESS)
        expect(tag, t['on'] and t['text'] == t['dialogue'] and s['status'] == 'failed' and not (await P.ev(STATS))['ducked'], '音声 404：テキスト会話は通常どおり・status failed・ダッキングなし', [t['text'][:16], s])
        expect(tag, any('01_rin_normal_04' in w for w in P.warns) and not P.errors, 'console.warn に警告だけ（error なし・ユーザー向け表示なし）', [w for w in P.warns if 'voice' in w][:3])
        toast = await P.ev("document.querySelector('[data-room1=\"toast\"]').classList.contains('is-on')")
        expect(tag, not toast, 'ユーザー向けのエラー表示（toast）は出さない')
        await pg.keyboard.press('KeyE')
        await pg.wait_for_timeout(100)
        expect(tag, not (await P.ev(TALK))['on'], '失敗した会話の E は既存の動き（次へ → 閉じる）')
        # --- 読み込み待ち → 完了後に自動再生
        await talk_to(P, 'monkey')
        s1 = await P.ev(SESS)
        t = await P.ev(TALK)
        expect(tag, s1['status'] == 'pending' and t['on'], '読み込み中に E：テキストは即表示・音声は pending', s1)
        await pg.keyboard.press('KeyE')
        await pg.wait_for_timeout(100)
        expect(tag, (await P.ev(SESS))['status'] == 'pending' and (await P.ev(TALK))['on'], '読み込み待ちの間の E は無視')
        for _ in range(50):
            if any(k.startswith('02_monkey_normal_05') for k in held): break
            await pg.wait_for_timeout(100)
        k = next((k for k in held if k.startswith('02_monkey_normal_05')), None)
        if k:
            await held.pop(k).continue_()
        ok = await wait_status(P, 'playing', 15000)
        expect(tag, ok and (await P.ev(SESS))['voiceId'] == '02_monkey_normal_05', '読み込み完了 → 自動再生', await P.ev(SESS))
        await pg.keyboard.press('Escape')
        # --- 読み込み待ちのキャンセル：閉じる → 後から鳴らない
        await talk_to(P, 'squirrel')
        s2 = await P.ev(SESS)
        await pg.keyboard.press('Escape')
        await pg.wait_for_timeout(100)
        s3 = await P.ev(SESS)
        plays = (await P.ev(STATS))['plays']
        for _ in range(50):
            if any(k.startswith('03_squirrel_normal_05') for k in held): break
            await pg.wait_for_timeout(100)
        k = next((k for k in held if k.startswith('03_squirrel_normal_05')), None)
        if k:
            await held.pop(k).continue_()
        await pg.wait_for_function("DHT.audio.player.cacheStatus('03_squirrel_normal_05') === 'ready'", timeout=15000)
        await pg.wait_for_timeout(500)
        st = await P.ev(STATS)
        expect(tag, s2['status'] == 'pending' and s3['status'] == 'cancelled' and st['plays'] == plays and not st['active'], '読み込み待ちに会話を閉じる → 取り消し。読み込み完了後も鳴らない（幽霊再生なし）', [s2, s3, st])
        await P.runtime(tag, allow_audio_404=True)
        R['runtime'][tag]['note'] = '01_rin_normal_04 は意図的に 404 を返す（fallback の確認用）。他の part の 404 音声は 0'
        R['runtime'][tag]['expected404BrowserLogs'] = len(P.expected_404_logs)
        expect(tag, len(P.audio_bad) == 1 and '01_rin_normal_04' in P.audio_bad[0], '404 は意図的に返した 1 本だけ', P.audio_bad)
        await P.close()
        save()

# ------------------------------------------------------------------------------------------------
# fix（追加修正）：会話吹き出しの案内文・Snapshot Mode 中だけ歯車を隠す
# ------------------------------------------------------------------------------------------------
HINT = """(() => { const sm = document.querySelector('[data-room1="talk"] small'); const vis = (el) => el && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0;
  const pc = sm.querySelector('.only-pc'), tc = sm.querySelector('.only-touch'); const shown = [pc, tc].filter(vis).map((e) => e.textContent);
  const r = sm.getBoundingClientRect(), card = document.querySelector('[data-room1="talk"]').getBoundingClientRect(); const lh = parseFloat(getComputedStyle(sm).lineHeight) || 16;
  return { shown, text: sm.innerText, oneLine: r.height <= lh * 1.6, inCard: r.left >= card.left - 0.5 && r.right <= card.right + 0.5, inView: card.left >= 0 && card.right <= innerWidth && card.bottom <= innerHeight, h: r.height, lh }; })()"""
SNAPRECT = "(() => { const r = document.getElementById('dht-snapshot').getBoundingClientRect(); return { hidden: document.getElementById('dht-snapshot').hidden, x: r.x, y: r.y, w: r.width, h: r.height, body: document.body.classList.contains('is-snapshot') }; })()"
GEARVIS = "(() => { const g = document.getElementById('audio-gear'); const r = g.getBoundingClientRect(); const s = getComputedStyle(g); const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { visibility: s.visibility, display: s.display, pe: s.pointerEvents, hittable: !!(hit && hit.closest('#audio-gear')), x: r.x, y: r.y }; })()"

async def fix_part(browser):
    for vp in ['pc', 'sp']:
        tag = f'fix:{vp}'
        log(f'== {tag}')
        P = Page(browser, tag, vp)
        await P.open('?date=2027-02-10&km=1400&prev=1400&time=1210&debug=1')
        pg = P.pg
        await P.ev(PAD)
        audio0 = await P.ev("({ s: DHT.audio.settings.snapshot(), stored: localStorage.getItem('forestSchoolExpress.audioSettings.v1') })")
        g = await P.ev(GEARVIS)
        expect(tag, g['visibility'] == 'visible' and g['hittable'], 'MAP（通常）：歯車は表示・押せる', g)
        # --- Snapshot Mode：開始で非表示・終了で再表示（設定値・audio state は不変）
        await (pg.click('#dht-progress [data-act="snapshot"]') if vp == 'pc' else pg.tap('#dht-progress [data-act="snapshot"]'))
        await pg.wait_for_function("document.body.classList.contains('is-snapshot')", timeout=10000)
        await pg.wait_for_timeout(700)
        g1 = await P.ev(GEARVIS)
        sr = await P.ev(SNAPRECT)
        await pg.screenshot(path=f'{OUT}/{vp}_fix_snapshot_no_gear.png')
        expect(tag, g1['visibility'] == 'hidden' and not g1['hittable'] and g1['pe'] == 'none', 'Snapshot Mode 開始 → 歯車は非表示（押せない）', g1)
        expect(tag, g1['x'] == g['x'] and g1['y'] == g['y'], '非表示は visibility だけ（レイアウトは動かない）', [g, g1])
        R.setdefault('fix', {}).setdefault(vp, {})['snapshotRect'] = sr
        await (pg.click('#dht-snapshot [data-act="bubble"]') if vp == 'pc' else pg.tap('#dht-snapshot [data-act="bubble"]'))
        await pg.wait_for_function("!document.body.classList.contains('is-snapshot')", timeout=10000)
        await pg.wait_for_timeout(500)
        g2 = await P.ev(GEARVIS)
        expect(tag, g2['visibility'] == 'visible' and g2['hittable'] and g2['x'] == g['x'] and g2['y'] == g['y'], 'Snapshot Mode 終了（↩）→ 歯車を再表示・同じ位置', g2)
        # Esc で抜けたときも
        await P.ev("DHT.hud.setSnapshot(true, true)")
        await pg.wait_for_timeout(500)
        hidden_again = (await P.ev(GEARVIS))['visibility'] == 'hidden'
        await pg.keyboard.press('Escape')
        await pg.wait_for_timeout(500)
        g3 = await P.ev(GEARVIS)
        expect(tag, hidden_again and g3['visibility'] == 'visible' and g3['hittable'], 'Snapshot Mode を Esc で終了しても歯車を再表示', g3)
        audio1 = await P.ev("({ s: DHT.audio.settings.snapshot(), stored: localStorage.getItem('forestSchoolExpress.audioSettings.v1') })")
        expect(tag, audio1 == audio0, 'Snapshot Mode の出入りで設定値・保存値は変わらない', [audio0, audio1])
        # 歯車はそのまま使える
        await (pg.click('#audio-gear') if vp == 'pc' else pg.tap('#audio-gear'))
        await pg.wait_for_timeout(300)
        expect(tag, await P.ev("!document.getElementById('audio-settings').hidden"), 'Snapshot Mode の後も歯車からモーダルを開ける')
        await pg.keyboard.press('Escape')
        # --- Train / Ship：歯車は表示・案内文
        for kind in ['train', 'ship']:
            if kind == 'train': await P.ev("DHT.debug.setJourney({ date: '2027-01-05', km: 200 })"); await pg.wait_for_timeout(800)
            else: await P.ev("DHT.debug.setJourney({ date: '2027-02-10', km: 1400 })"); await pg.wait_for_timeout(800)
            await P.board(kind)
            gk = await P.ev(GEARVIS)
            expect(tag, gk['visibility'] == 'visible' and gk['hittable'] and gk['x'] == g['x'] and gk['y'] == g['y'], f'{kind}（通常）：歯車は表示・MAP と同じ位置', gk)
            await pg.wait_for_function("Object.values(DHT.audio.player.snapshot().cache).length > 0 && Object.values(DHT.audio.player.snapshot().cache).every((s) => s === 'ready')", timeout=60000)
            await talk_to(P, 'rin', tap=(vp == 'sp'))
            h = await P.ev(HINT)
            s0 = await P.ev(SESS)
            await pg.screenshot(path=f'{OUT}/{vp}_fix_{kind}_talk_hint.png')
            want = 'タップで閉じる' if vp == 'sp' else 'Esc / クリックで閉じる'
            expect(tag, h['shown'] == [want] and h['oneLine'] and h['inCard'] and h['inView'], f'{kind}：案内文「{want}」・1 行で吹き出しの中に収まる', h)
            expect(tag, 'Enter' not in h['text'] and '次へ' not in h['text'], f'{kind}：E / Enter を「次へ / 閉じる」と案内しない', h['text'])
            expect(tag, s0 and s0['status'] == 'playing', f'{kind}：会話でボイス再生（従来どおり）', s0)
            # 案内どおりの操作で閉じる：PC = Esc（1 回目）とクリック（2 回目）、SP = タップ
            if vp == 'pc':
                await pg.keyboard.press('KeyE')  # 再生中の E は無視（閉じない）
                await pg.wait_for_timeout(100)
                still = (await P.ev(TALK))['on'] and (await P.ev(SESS))['status'] == 'playing'
                await pg.keyboard.press('Escape')
                await pg.wait_for_timeout(150)
                ok1 = not (await P.ev(TALK))['on'] and (await P.ev(SESS))['reason'] == 'talk-closed'
                await talk_to(P, 'rin')
                await pg.click('[data-room1="talk"]')
                await pg.wait_for_timeout(150)
                ok2 = not (await P.ev(TALK))['on'] and (await P.ev(SESS))['reason'] == 'talk-closed'
                expect(tag, still and ok1 and ok2, f'{kind}：E では閉じず、案内どおり Esc / クリックで閉じる（ボイスも停止）', [still, ok1, ok2])
            else:
                await pg.tap('[data-room1="talk"]')
                await pg.wait_for_timeout(150)
                expect(tag, not (await P.ev(TALK))['on'] and (await P.ev(SESS))['reason'] == 'talk-closed', f'{kind}：案内どおりタップで閉じる（ボイスも停止）', await P.ev(SESS))
            await P.leave()
        await P.runtime(tag)
        expect(tag, not P.audio_bad, '音声の 404 0', P.audio_bad)
        await P.close()
        save()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=ARGS)
        if 'fix' in PARTS: await fix_part(b)
        if 'ui' in PARTS: await ui_part(b)
        if 'voice' in PARTS: await voice_part(b)
        if 'fail' in PARTS: await fail_part(b)
        await b.close()
    R['meta']['finished'] = time.strftime('%Y-%m-%dT%H:%M:%S')
    R['summary'] = {'checks': len(R['checks']), 'passed': sum(c['ok'] for c in R['checks']), 'failed': len(R['failures'])}
    save()
    log('SUMMARY', R['summary'])

asyncio.run(main())
