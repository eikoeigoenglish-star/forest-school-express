"""【BGM】BGM（MAP = audio/bgm/map.mp3・Train / Ship = audio/bgm/interior.mp3）の Browser QA（PC 1440x900・smartphone 390x844）.
Usage: python3 -I tests/qa/qa_bgm_browser.py <url> <out_dir> [chrome=/usr/bin/google-chrome]
  実際の production を配信した URL で、添付の MP3 が HTTP 200 で読み込まれ、ブラウザで鳴っていることを
  BGM の GainNode につないだ AnalyserNode の RMS（音の大きさ）・<audio> の再生位置・GainNode の値で確かめる。
  確認：autoplay 制限（最初の操作まで待つ・エラーなし）・MAP / Train / Ship の BGM・ループ（曲の終わり → 先頭）・音量の即時反映・
        OFF で停止 / ON で再開・ボイス中のダッキング（× 30%）と復帰・画面切替（フェードアウト → フェードイン・2 曲が同時に鳴らない）・
        ボイス中の画面切替・Snapshot Mode で BGM 継続・再読み込み後の設定復元・runtime error / unhandled rejection / BGM 404 / NaN が 0
  【MP3 差し替え】PC は全項目 + map.mp3 / interior.mp3 のループ境界の録音、smartphone 幅は lite（MAP / Interior BGM・ON/OFF・ボイス + ducking・runtime）だけ
Writes <out_dir>/bgm_qa_results.json + screenshots. Nothing here changes production code."""
import asyncio, sys, json, os, time
from playwright.async_api import async_playwright

BASE, OUT = sys.argv[1].rstrip('/'), sys.argv[2]
OPT = dict(a.split('=', 1) for a in sys.argv[3:] if '=' in a)
CHROME = OPT.get('chrome', '/usr/bin/google-chrome')
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
os.makedirs(OUT, exist_ok=True)
PATH = f'{OUT}/bgm_qa_results.json'
R = {'checks': [], 'failures': [], 'runtime': {}, 'timelines': {}, 'meta': {'base': BASE, 'started': time.strftime('%Y-%m-%dT%H:%M:%S')}}
def save(): json.dump(R, open(PATH, 'w'), ensure_ascii=False, indent=1)
def log(*a): print(*a, flush=True)
def expect(tag, cond, msg, data=None):
    R['checks'].append({'tag': tag, 'ok': bool(cond), 'msg': msg, **({'data': data} if data is not None else {})})
    if not cond:
        R['failures'].append(f'{tag}: {msg} {json.dumps(data, ensure_ascii=False)[:300] if data is not None else ""}')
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
"""
MAPURL, INTURL = './audio/bgm/map.mp3', './audio/bgm/interior.mp3'
# BGM の状態と、いま鳴っている音の大きさ（BGM の GainNode の後ろの AnalyserNode。ボイスは別経路なので混ざらない）
LEVEL = """(async () => { const b = DHT.audio.bgm; const ctx = DHT.audio.backend.ctx; const out = { phase: b.phase, scene: b.scene, setting: DHT.audio.settings.snapshot() };
  const els = {}; for (const [u, el] of b.buffers) { if (!el || !el.__fseGain) continue;
    if (!el.__qaAn) { const an = ctx.createAnalyser(); an.fftSize = 2048; el.__fseGain.connect(an); el.__qaAn = an; }
    els[u] = el; }
  await new Promise((r) => setTimeout(r, 250));
  out.tracks = {}; for (const [u, el] of Object.entries(els)) { const a = new Float32Array(el.__qaAn.fftSize); el.__qaAn.getFloatTimeDomainData(a); let s = 0; for (const v of a) s += v * v;
    out.tracks[u] = { paused: el.paused, time: el.currentTime, dur: el.duration, loop: el.loop, gain: el.__fseGain.gain.value, rms: Math.sqrt(s / a.length) }; }
  out.track = b.track ? b.track.url : null; out.ctx = ctx ? ctx.state : null; return out; })()"""
# 画面切替の間の 2 曲の gain・再生状態を 60 ms ごとに記録
TIMELINE_START = """(() => { const b0 = DHT.audio.bgm; if (!b0.__qaNote) { const f = b0._note.bind(b0); b0._note = (type, data) => { (window.__notes ||= []).push({ type, at: DHT.audio.backend.ctx ? DHT.audio.backend.ctx.currentTime : null, ...(data || {}) }); return f(type, data); }; b0.__qaNote = true; } window.__notes = [];
  window.__tl = []; const b = DHT.audio.bgm; const t0 = performance.now();
  window.__tlId = setInterval(() => { const row = { t: Math.round(performance.now() - t0) }; for (const [u, el] of b.buffers) if (el && el.__fseGain) row[u.split('/').pop()] = el.paused ? -1 : Math.round(el.__fseGain.gain.value * 1000) / 1000; window.__tl.push(row); }, 60); })()"""
TIMELINE_STOP = "(() => { clearInterval(window.__tlId); return { rows: window.__tl, notes: window.__notes }; })()"
SESS = "(() => { const s = DHT.audio.player.current; return s ? { voiceId: s.voiceId, status: s.status, reason: s.reason } : null; })()"

class Page:
    def __init__(self, browser, tag, vp):
        self.b, self.tag, self.vp = browser, tag, vp
        self.errors, self.bgm_resp, self.bad = [], [], []
    async def open(self, q, ctx=None):
        self.ctx = ctx or await self.b.new_context(**VPS[self.vp])
        await self.ctx.add_init_script(INIT)
        self.pg = await self.ctx.new_page()
        pg = self.pg
        pg.on('pageerror', lambda e: self.errors.append(f'pageerror {e}'))
        pg.on('console', lambda m: self.errors.append(f'console {m.text[:300]}') if m.type == 'error' and not any(x in m.text for x in EXTERNAL) else None)
        def resp(r):
            if '/audio/bgm/' in r.url: self.bgm_resp.append((r.status, r.url.split('/')[-1], r.headers.get('content-type')))
            if r.url.startswith(BASE) and r.status >= 400: self.bad.append(f'{r.status} {r.url}')
        pg.on('response', resp)
        await pg.goto(f'{BASE}/index.html{q}', wait_until='load')
        await pg.wait_for_function(READY, timeout=300000)
        await pg.wait_for_timeout(1500)
        return pg
    async def ev(self, js): return await self.pg.evaluate(js)
    async def close(self): await self.ctx.close()
    async def gesture(self):
        if self.vp == 'pc': await self.pg.mouse.click(5, self.pg.viewport_size['height'] // 2)
        else: await self.pg.touchscreen.tap(5, self.pg.viewport_size['height'] // 2)
    async def board(self, kind):
        await self.ev(f"DHT.boarding.openDialog('{kind}')")
        await self.pg.wait_for_function("DHT.boarding.state === 'dialog'", timeout=10000)
        await (self.pg.click('#board-dialog [data-act="yes"]') if self.vp == 'pc' else self.pg.tap('#board-dialog [data-act="yes"]'))
        await self.pg.wait_for_function("DHT.boarding.state === 'room'", timeout=300000)
    async def leave(self):
        await (self.pg.click('[data-room1="back"]') if self.vp == 'pc' else self.pg.tap('[data-room1="back"]'))
        await self.pg.wait_for_function("DHT.boarding.state === 'map'", timeout=60000)
    async def runtime(self, tag):
        q = await self.ev("({ rej: window.__qa.rejections, err: window.__qa.errors, nan: /\\bNaN\\b|Infinity/.test(document.body.innerText), snap: JSON.stringify(DHT.audio.snapshot()) })")
        bgm404 = [r for r in self.bgm_resp if r[0] >= 400]
        R['runtime'][tag] = {'errors': self.errors[:10], 'rejections': q['rej'][:10], 'nan': q['nan'], 'bgmResponses': self.bgm_resp[:20], 'other404': self.bad[:10]}
        expect(tag, not self.errors and not q['err'], 'runtime error 0', self.errors[:5] + q['err'][:5])
        expect(tag, not q['rej'], 'unhandled rejection 0', q['rej'][:5])
        expect(tag, not bgm404 and not self.bad, 'BGM 404 0（同一オリジンの 404 も 0）', bgm404 + self.bad[:5])
        expect(tag, not q['nan'] and 'NaN' not in q['snap'] and 'Infinity' not in q['snap'], 'NaN / Infinity 0')

# ループ境界の録音：<audio loop> → GainNode の出力を MediaRecorder で録り（曲末の 1.5 秒前から 3.5 秒）、10 ms ごとの音量（dBFS）を返す。
#   曲の先頭へ戻った位置は <audio> の currentTime の巻き戻りで分かる。境界の前後で -60 dBFS 未満が続いた長さ（途切れ）を測る
LOOPREC = """(async (url) => { const b = DHT.audio.bgm, el = b.buffers.get(url), ctx = DHT.audio.backend.ctx;
  const dest = ctx.createMediaStreamDestination(); el.__fseGain.connect(dest);
  const rec = new MediaRecorder(dest.stream); const chunks = []; rec.ondataavailable = (e) => chunks.push(e.data);
  await new Promise((r) => { el.addEventListener('seeked', r, { once: true }); el.currentTime = Math.max(0, el.duration - 1.5); });
  const marks = []; const t0 = performance.now(); let last = el.currentTime; const startAt = last;
  const onTu = () => { const c = el.currentTime; if (c < last - 1) marks.push({ wrapAtMs: Math.round(performance.now() - t0), from: last, to: c }); last = c; };
  el.addEventListener('timeupdate', onTu); rec.start();
  await new Promise((r) => setTimeout(r, 3500)); el.removeEventListener('timeupdate', onTu); const endAt = el.currentTime; rec.stop(); await new Promise((r) => (rec.onstop = r)); el.__fseGain.disconnect(dest);
  const buf = await ctx.decodeAudioData(await new Blob(chunks).arrayBuffer()); const d = buf.getChannelData(0), d1 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : d;
  const W = Math.round(buf.sampleRate / 100), env = [];
  for (let i = 0; i + W <= d.length; i += W) { let s = 0; for (let j = i; j < i + W; j++) s += (d[j] * d[j] + d1[j] * d1[j]) / 2; env.push(Math.round(10 * Math.log10(s / W + 1e-12) * 10) / 10); }
  return { env, marks, startAt, endAt, wrapped: endAt < startAt - 1, dur: el.duration, recSec: buf.duration, paused: el.paused, loop: el.loop }; })"""

def loop_gap(r):
    """録音の 10 ms 音量から：-60 dBFS 未満が続いた最長の区間（ms）とその位置。曲末 → 先頭の位置（録音開始から約 1.35 秒）付近を見る"""
    env = r['env']
    if len(env) < 50: return None
    best, cur, at = 0, 0, None
    for i, v in enumerate(env):
        if v < -60:
            cur += 1
            if cur > best: best, at = cur, i - cur + 1
        else: cur = 0
    lo = min(range(len(env)), key=lambda i: env[i])
    return {'longestSilenceMs': best * 10, 'silenceAtMs': (at or 0) * 10, 'minDb': env[lo], 'minAtMs': lo * 10,
            'tailDb': env[max(0, 120):130], 'headDb': env[140:150]}

def audible(t, lo=0.005): return t and not t['paused'] and t['rms'] > lo

async def flow(browser, vp):
    tag = f'bgm:{vp}'
    log(f'== {tag}')
    P = Page(browser, tag, vp)
    pg = await P.open('?date=2027-01-05&km=200&prev=200&time=1210&debug=1')  # 列車旅（Train に住人がいる）。Ship は後で DHT.debug.setJourney
    # --- autoplay 制限：最初の操作まで待つ（エラーなし・設定は ON のまま）
    s0 = await P.ev("DHT.audio.bgm.snapshot()")
    expect(tag, s0['phase'] in ('blocked', 'fading-in', 'playing') and s0['scene'] == 'map', f'起動直後：MAP の BGM を用意（phase={s0["phase"]}。ユーザー操作の前は blocked）', s0)
    expect(tag, await P.ev("DHT.audio.settings.bgmEnabled") is True and not P.errors, 'autoplay 制限：エラーなし・BGM 設定は ON のまま')
    await P.gesture()
    await pg.wait_for_timeout(1600)
    L = await P.ev(LEVEL)
    m = L['tracks'].get(MAPURL)
    expect(tag, L['phase'] == 'playing' and L['track'] == MAPURL and audible(m) and abs(m['gain'] - 0.5) < 0.02 and L['ctx'] == 'running', '最初の操作で MAP BGM（日本各地の旅）が鳴る・音量 50%', L)
    expect(tag, any(r[0] in (200, 206) and r[1] == 'map.mp3' for r in P.bgm_resp) and not any(r[0] >= 400 for r in P.bgm_resp), 'map.mp3 は HTTP 200（Range 対応サーバーでは 206 Partial Content）', P.bgm_resp)
    await pg.screenshot(path=f'{OUT}/{vp}_map_bgm.png')
    if vp == 'pc':
        r = await P.ev(LOOPREC + f"('{MAPURL}')")
        g = loop_gap(r)
        R.setdefault('loopBoundary', {})['map.mp3'] = {'gap': g, 'marks': r['marks'], 'startAt': r['startAt'], 'endAt': r['endAt'], 'env': r['env'], 'dur': r['dur']}
        expect(tag, r['wrapped'] and not r['paused'] and r['loop'] and g is not None, f'map.mp3 のループ境界を録音（曲末 → 先頭へ戻った・最長の無音 {(g or {}).get("longestSilenceMs")} ms）', {'gap': g, 'startAt': r['startAt'], 'endAt': r['endAt'], 'marks': r['marks'][:1]})
    # --- ループ：曲の終わりの 1 秒前 → 先頭から続く
    await P.ev(f"(() => {{ const el = DHT.audio.bgm.buffers.get('{MAPURL}'); el.currentTime = el.duration - 1.0; }})()")
    await pg.wait_for_timeout(2600)
    L = await P.ev(LEVEL)
    m = L['tracks'][MAPURL]
    expect(tag, audible(m) and m['loop'] and m['time'] < 10.0, f'ループ：最後まで来たら先頭から（再生位置 {m["time"]:.2f}s / {m["dur"]:.1f}s）', m)
    # --- 音量：設定の slider → 再生中の BGM へ即時
    await (pg.click('#audio-gear') if vp == 'pc' else pg.tap('#audio-gear'))
    await pg.wait_for_timeout(300)
    await pg.focus('input[data-aset="bgmVolume"]')
    for _ in range(20): await pg.keyboard.press('ArrowLeft')
    g = await P.ev(f"(async () => {{ await new Promise((r) => setTimeout(r, 60)); return DHT.audio.bgm.buffers.get('{MAPURL}').__fseGain.gain.value; }})()")
    expect(tag, abs(g - 0.30) < 0.005 and await P.ev("DHT.audio.settings.bgmVolume") == 30, f'音量 slider 50% → 30%：再生中の BGM の gain が即 {g:.3f}', g)
    for _ in range(20): await pg.keyboard.press('ArrowRight')
    # --- OFF で停止・ON で再開（現在の画面 = MAP）
    await (pg.click('[data-aset="bgmEnabled"]') if vp == 'pc' else pg.tap('[data-aset="bgmEnabled"]'))
    await pg.wait_for_timeout(300)
    L = await P.ev(LEVEL)
    m = L['tracks'][MAPURL]
    stored = json.loads(await P.ev("localStorage.getItem('forestSchoolExpress.audioSettings.v1')"))
    expect(tag, L['phase'] == 'off' and m['paused'] and m['rms'] < 1e-4 and stored['bgmEnabled'] is False, 'BGM OFF：即停止・OFF を保存', [L['phase'], m, stored])
    await (pg.click('[data-aset="bgmEnabled"]') if vp == 'pc' else pg.tap('[data-aset="bgmEnabled"]'))
    await pg.wait_for_timeout(1500)
    L = await P.ev(LEVEL)
    expect(tag, L['phase'] == 'playing' and audible(L['tracks'][MAPURL]) and abs(L['tracks'][MAPURL]['gain'] - 0.5) < 0.02, 'BGM ON：MAP の BGM を再開', L)
    await pg.keyboard.press('Escape')
    # --- Snapshot Mode：BGM は止めない（歯車は非表示）
    await (pg.click('#dht-progress [data-act="snapshot"]') if vp == 'pc' else pg.tap('#dht-progress [data-act="snapshot"]'))
    await pg.wait_for_function("document.body.classList.contains('is-snapshot')", timeout=10000)
    await pg.wait_for_timeout(800)
    L = await P.ev(LEVEL)
    gear = await P.ev("getComputedStyle(document.getElementById('audio-gear')).visibility")
    expect(tag, L['phase'] == 'playing' and audible(L['tracks'][MAPURL]) and gear == 'hidden', 'Snapshot Mode：BGM は継続・歯車は非表示', [L['phase'], L['tracks'][MAPURL], gear])
    await pg.screenshot(path=f'{OUT}/{vp}_snapshot_bgm.png')
    await pg.keyboard.press('Escape') if vp == 'pc' else await pg.tap('#dht-snapshot [data-act="bubble"]')
    await pg.wait_for_timeout(500)
    # --- MAP → Train：フェードアウト → 切替 → フェードイン（2 曲が同時に鳴らない）
    await P.ev(TIMELINE_START)
    await P.board('train')
    await pg.wait_for_timeout(1800)
    tl = await P.ev(TIMELINE_STOP)
    R['timelines'][f'{vp}:map→train'] = tl
    L = await P.ev(LEVEL)
    i = L['tracks'].get(INTURL)
    expect(tag, L['track'] == INTURL and audible(i) and abs(i['gain'] - 0.5) < 0.02 and L['tracks'][MAPURL]['paused'], 'Train：Interior BGM（ラウンジの午後）が鳴る・MAP BGM は停止', L)
    expect(tag, any(r[0] in (200, 206) and r[1] == 'interior.mp3' for r in P.bgm_resp) and not any(r[0] >= 400 for r in P.bgm_resp), 'interior.mp3 は HTTP 200（Range 対応サーバーでは 206 Partial Content）', P.bgm_resp)
    expect(tag, check_sequential(tl, 'map.mp3', 'interior.mp3'), 'MAP → Train：map.mp3 が 0 まで下がってから interior.mp3 が 0 から上がる（クロスフェードなし）', summarize(tl))
    await pg.screenshot(path=f'{OUT}/{vp}_train_bgm.png')
    if vp == 'pc':
        r = await P.ev(LOOPREC + f"('{INTURL}')")
        g = loop_gap(r)
        R.setdefault('loopBoundary', {})['interior.mp3'] = {'gap': g, 'marks': r['marks'], 'startAt': r['startAt'], 'endAt': r['endAt'], 'env': r['env'], 'dur': r['dur']}
        expect(tag, r['wrapped'] and not r['paused'] and r['loop'] and g is not None, f'interior.mp3 のループ境界を録音（曲末 → 先頭へ戻った・最長の無音 {(g or {}).get("longestSilenceMs")} ms）', {'gap': g, 'startAt': r['startAt'], 'endAt': r['endAt'], 'marks': r['marks'][:1]})
        L2 = await P.ev(LEVEL)
        expect(tag, audible(L2['tracks'][INTURL]) and L2['tracks'][INTURL]['time'] < 30, f'interior.mp3 ループ：先頭から続く（再生位置 {L2["tracks"][INTURL]["time"]:.2f}s / {L2["tracks"][INTURL]["dur"]:.1f}s）', L2['tracks'][INTURL])
    # --- ボイス中のダッキング（× 30%）と復帰
    await P.ev("""(() => { const I = DHT.interior; const c = Object.values(I.characters).find((c) => !c.unplaced && c.group.visible && c.lines.length); window.__qaChar = c.id; const a = c.anchor; I.teleport(a.x, a.z + 0.25); I.update(0); })()""")
    await pg.wait_for_function("Object.values(DHT.audio.player.snapshot().cache).length > 0 && Object.values(DHT.audio.player.snapshot().cache).every((s) => s !== 'loading')", timeout=60000)
    await P.ev(TIMELINE_START)
    await pg.keyboard.press('KeyE') if vp == 'pc' else await pg.tap('[data-room1="act"]')
    await pg.wait_for_timeout(700)
    gd = await P.ev(f"DHT.audio.bgm.buffers.get('{INTURL}').__fseGain.gain.value")
    sv = await P.ev(SESS)
    expect(tag, sv and sv['status'] == 'playing' and abs(gd - 0.15) < 0.01 and await P.ev("DHT.audio.bgm.ducked"), f'ボイス再生中：BGM を 50% → {gd:.3f}（× 30%）へ下げる', [sv, gd])
    await pg.wait_for_function("DHT.audio.player.current && DHT.audio.player.current.status === 'ended'", timeout=30000)
    await pg.wait_for_timeout(700)
    tl = await P.ev(TIMELINE_STOP)
    R['timelines'][f'{vp}:duck'] = tl
    gu = await P.ev(f"DHT.audio.bgm.buffers.get('{INTURL}').__fseGain.gain.value")
    dn = [n for n in tl['notes'] if n['type'] in ('duck', 'unduck')]
    expect(tag, abs(gu - 0.5) < 0.01 and not await P.ev("DHT.audio.bgm.ducked"), f'ボイス終了：BGM を設定音量 {gu:.3f} へ戻す', gu)
    expect(tag, [n['type'] for n in dn] == ['duck', 'unduck'] and all(n['sec'] == 0.4 for n in dn) and abs(dn[0]['to'] - 0.15) < 1e-9 and abs(dn[1]['to'] - 0.5) < 1e-9,
           'ダッキング：0.4 秒の ramp で 0.15 へ・終了後 0.4 秒で 0.5 へ（既存の setDucked）', dn)
    # --- ボイス中の画面遷移：ボイス即停止 → ダッキング解除 → フェードアウト → MAP BGM フェードイン
    await pg.keyboard.press('Escape') if vp == 'pc' else await pg.tap('[data-room1="talk"]')
    await pg.wait_for_timeout(200)
    await P.ev("(() => { const I = DHT.interior, a = I.characters[window.__qaChar].anchor; I.teleport(a.x, a.z + 0.25); I.update(0); })()")
    await pg.keyboard.press('KeyE') if vp == 'pc' else await pg.tap('[data-room1="act"]')
    await pg.wait_for_timeout(200)
    await P.ev(TIMELINE_START)
    # ボイス再生中を確かめたその場で「← MAPへ戻る」と同じ leave()（描画の遅い環境でクリックの待ちの間に 5 秒の音声が終わらないように）
    r = await P.ev("(() => { const ducked = DHT.audio.bgm.ducked && DHT.audio.player.current.status === 'playing'; document.querySelector('[data-room1=\"back\"]').click(); const s = DHT.audio.player.current; return { ducked, sv: { voiceId: s.voiceId, status: s.status, reason: s.reason }, duckedAfter: DHT.audio.bgm.ducked }; })()")
    await pg.wait_for_function("DHT.boarding.state === 'map'", timeout=60000)
    ducked, sv = r['ducked'], r['sv']
    expect(tag, not r['duckedAfter'], 'ボイス中に MAP へ：ダッキング解除（フェードアウトの前）', r)
    await pg.wait_for_timeout(1800)
    tl = await P.ev(TIMELINE_STOP)
    R['timelines'][f'{vp}:train→map(voice)'] = tl
    L = await P.ev(LEVEL)
    expect(tag, ducked and sv['status'] == 'stopped' and sv['reason'] == 'scene:map', 'ボイス中に MAP へ：ボイス即停止', sv)
    expect(tag, check_sequential(tl, 'interior.mp3', 'map.mp3') and L['track'] == MAPURL and audible(L['tracks'][MAPURL]) and L['tracks'][INTURL]['paused'], 'Train → MAP：interior.mp3 をフェードアウトしてから map.mp3 をフェードイン', summarize(tl))
    # --- MAP → Ship（Interior BGM）→ MAP
    await P.ev("DHT.debug.setJourney({ date: '2027-02-10', km: 1400 })")
    await pg.wait_for_timeout(1000)
    await P.ev(TIMELINE_START)
    await P.board('ship')
    await pg.wait_for_timeout(1800)
    tl = await P.ev(TIMELINE_STOP)
    R['timelines'][f'{vp}:map→ship'] = tl
    L = await P.ev(LEVEL)
    expect(tag, L['track'] == INTURL and L['scene'] == 'ship' and audible(L['tracks'][INTURL]) and L['tracks'][MAPURL]['paused'] and check_sequential(tl, 'map.mp3', 'interior.mp3'), 'MAP → Ship：Interior BGM（Train と同じ音源）をフェードイン', L)
    await pg.screenshot(path=f'{OUT}/{vp}_ship_bgm.png')
    await P.ev(TIMELINE_START)
    await P.leave()
    await pg.wait_for_timeout(1800)
    tl = await P.ev(TIMELINE_STOP)
    R['timelines'][f'{vp}:ship→map'] = tl
    L = await P.ev(LEVEL)
    expect(tag, L['track'] == MAPURL and audible(L['tracks'][MAPURL]) and L['tracks'][INTURL]['paused'] and check_sequential(tl, 'interior.mp3', 'map.mp3'), 'Ship → MAP：MAP BGM へ戻る', L)
    # --- 設定の再読み込み後の復元（BGM 音量 20%）
    await P.ev("DHT.audio.settings.set({ bgmVolume: 20 })")
    await pg.reload(wait_until='load')
    await pg.wait_for_function(READY, timeout=300000)
    await pg.wait_for_timeout(1200)
    await P.gesture()
    await pg.wait_for_timeout(1600)
    L = await P.ev(LEVEL)
    expect(tag, L['setting']['bgmVolume'] == 20 and L['track'] == MAPURL and audible(L['tracks'][MAPURL], 0.001) and abs(L['tracks'][MAPURL]['gain'] - 0.2) < 0.01 and DHTstate_ok(L), '再読み込み後：保存した BGM 音量 20% を復元して MAP BGM', L)
    await P.ev("DHT.audio.settings.set({ bgmEnabled: false, bgmVolume: 50 })")
    await pg.reload(wait_until='load')
    await pg.wait_for_function(READY, timeout=300000)
    await pg.wait_for_timeout(1200)
    await P.gesture()
    await pg.wait_for_timeout(1200)
    L = await P.ev(LEVEL)
    expect(tag, L['setting']['bgmEnabled'] is False and L['phase'] == 'off' and not any(not t['paused'] for t in L['tracks'].values()), '再読み込み後：保存した BGM OFF を復元（鳴らない）', L)
    await P.ev("DHT.audio.settings.set({ bgmEnabled: true, bgmVolume: 50 })")
    await P.runtime(tag)
    await P.close()
    save()

def DHTstate_ok(L): return L['phase'] in ('playing', 'fading-in')

def summarize(tl):
    return {'notes': tl['notes'], 'rows': tl['rows'][:12]}

def check_sequential(tl, a, b):
    """BgmController の記録（AudioContext の時刻）：a の fade-out（0 へ 0.8 秒）→ 0.8 秒以上あとに b の fade-in（0 から）。
       60 ms ごとの記録：b が鳴り始めた後に a が鳴っている行が無い（2 曲が同時に鳴らない）。
       （描画の遅い swiftshader では 60 ms の記録は飛び飛びになるので、順序と時刻は audio 側の時計で確かめる）"""
    notes, rows = tl['notes'], tl['rows']
    fo = next((n for n in notes if n['type'] == 'fade-out'), None)
    fi = next((n for n in notes if n['type'] == 'fade-in'), None)
    if not fo or not fi or fo['at'] is None or fi['at'] is None: return False
    gap_ok = fi['at'] - fo['at'] >= 0.8 - 0.05 and fo.get('sec') == 0.8 and fi.get('sec') == 0.8
    b_start = next((r['t'] for r in rows if r.get(b, -1) > 0), None)
    overlap = b_start is not None and any(r['t'] >= b_start and r.get(a, -1) > 0.01 for r in rows)
    return gap_ok and not overlap

def ramp_time(tl, k, hi, lo):
    """hi → lo（ダッキング）の変化に掛かった時間（秒）"""
    vals = [(r['t'], r.get(k, -1)) for r in tl['rows']]
    start = next((t for t, v in vals if 0 <= v < hi - 0.01), None)
    end = next((t for t, v in vals if 0 <= v <= lo + 0.01), None)
    if start is None or end is None: return None
    return round((end - start) / 1000 + 0.06, 2)

async def lite(browser, vp='sp'):
    """smartphone 幅：MAP BGM・Interior BGM・ON/OFF・ボイス + ducking・runtime だけ"""
    tag = f'bgm:{vp}'
    log(f'== {tag}（lite）')
    P = Page(browser, tag, vp)
    pg = await P.open('?date=2027-01-05&km=200&prev=200&time=1210&debug=1')
    await P.gesture()
    await pg.wait_for_timeout(1600)
    L = await P.ev(LEVEL)
    expect(tag, L['track'] == MAPURL and audible(L['tracks'].get(MAPURL)), 'MAP BGM（map.mp3）が鳴る', L)
    await pg.tap('#audio-gear')
    await pg.wait_for_timeout(300)
    await pg.tap('[data-aset="bgmEnabled"]')
    await pg.wait_for_timeout(300)
    L = await P.ev(LEVEL)
    off_ok = L['phase'] == 'off' and L['tracks'][MAPURL]['paused']
    await pg.tap('[data-aset="bgmEnabled"]')
    await pg.wait_for_timeout(1500)
    L = await P.ev(LEVEL)
    expect(tag, off_ok and L['phase'] == 'playing' and audible(L['tracks'][MAPURL]), 'BGM OFF で停止・ON で再開', L)
    await pg.tap('#audio-settings .aset__close')
    await P.board('train')
    await pg.wait_for_timeout(1800)
    L = await P.ev(LEVEL)
    expect(tag, L['track'] == INTURL and audible(L['tracks'].get(INTURL)), 'Interior BGM（interior.mp3）が鳴る', L)
    await P.ev("""(() => { const I = DHT.interior; const c = Object.values(I.characters).find((c) => !c.unplaced && c.group.visible && c.lines.length); const a = c.anchor; I.teleport(a.x, a.z + 0.25); I.update(0); })()""")
    await pg.wait_for_function("Object.values(DHT.audio.player.snapshot().cache).length > 0 && Object.values(DHT.audio.player.snapshot().cache).every((s) => s !== 'loading')", timeout=60000)
    await pg.tap('[data-room1="act"]')
    await pg.wait_for_timeout(700)
    gd = await P.ev(f"DHT.audio.bgm.buffers.get('{INTURL}').__fseGain.gain.value")
    sv = await P.ev(SESS)
    await pg.wait_for_function("DHT.audio.player.current && DHT.audio.player.current.status === 'ended'", timeout=30000)
    await pg.wait_for_timeout(700)
    gu = await P.ev(f"DHT.audio.bgm.buffers.get('{INTURL}').__fseGain.gain.value")
    expect(tag, sv and sv['status'] == 'playing' and abs(gd - 0.15) < 0.01 and abs(gu - 0.5) < 0.01, f'ボイス + ducking：再生中 {gd:.3f} → 終了後 {gu:.3f}', [sv, gd, gu])
    await P.runtime(tag)
    await P.close()
    save()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=ARGS)
        await flow(b, 'pc')
        await lite(b, 'sp')
        await b.close()
    R['meta']['finished'] = time.strftime('%Y-%m-%dT%H:%M:%S')
    R['summary'] = {'checks': len(R['checks']), 'passed': sum(c['ok'] for c in R['checks']), 'failed': len(R['failures'])}
    save()
    log('SUMMARY', R['summary'])

asyncio.run(main())
