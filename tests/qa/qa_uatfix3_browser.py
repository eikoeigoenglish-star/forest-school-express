"""【UATFix3】10:15–10:30 Room1 のしりとりのブラウザ確認（軽い確認。共通部分は tests/qa/qa_uatfix_browser.py と同じ）
【UATFix2】本番 UAT 後の追加修正のブラウザ確認（共通部分は tests/qa/qa_uatfix_browser.py と同じ）
【UATFix】（共通部分は tests/qa/qa_fullvoicev5_browser.py と同じ）
【FullVoiceV5】ブラウザ UAT（PC 1440x900。列車・船）：v5 スケジュールのフルボイスと特殊イベント
Usage: python3 -I tests/qa/qa_fullvoicev5_browser.py <url> <out_dir> [chrome=/usr/bin/google-chrome] [only=train|ship] [vp=pc|sp]
  通常セリフの再生 / 赤煙料理 / 紫煙カレー / 緑煙料理 / 緑煙スムージー / C・S の朝の訪問 / C の夜の訪問 / ベッドの跳躍 / S の夜の訪問 /
  Y の書道の額 / イベント終了後の消去 / 二重再生の防止 / 時刻変更での状態の整合 / 乗り物の切替でボイス停止 /
  runtime error・unhandled rejection・同一オリジン 404 = 0
  時刻は ?debug=1 の DHT.debug.setTime（reload なし）。音声は実ファイルを読み込み、再生の状態は DHT.audio.player で確かめる。
  swiftshader では描画が遅いので、再生中の確認のためだけにデコード済みの音声の後ろへ無音を足す（qa_fullvoice_browser.py と同じ PAD。production は変えない）
Writes <out_dir>/fullvoicev5_qa_results.json + screenshots. Nothing here changes production code."""
import asyncio, sys, json, os, time, math
from playwright.async_api import async_playwright

BASE, OUT = sys.argv[1].rstrip('/'), sys.argv[2]
OPT = dict(a.split('=', 1) for a in sys.argv[3:] if '=' in a)
CHROME = OPT.get('chrome', '/usr/bin/google-chrome')
ONLY = OPT.get('only')
VP = OPT.get('vp', 'pc')
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
os.makedirs(OUT, exist_ok=True)
PATH = f'{OUT}/uatfix3_qa_results_{VP}.json'
R = {'checks': [], 'failures': [], 'runtime': {}, 'data': {}, 'meta': {'base': BASE, 'vp': VP, 'started': time.strftime('%Y-%m-%dT%H:%M:%S')}}
def save(): json.dump(R, open(PATH, 'w'), ensure_ascii=False, indent=1)
def log(*a): print(*a, flush=True)
def expect(tag, cond, msg, data=None):
    R['checks'].append({'tag': tag, 'ok': bool(cond), 'msg': msg, **({'data': data} if data is not None else {})})
    if not cond:
        R['failures'].append(f'{tag}: {msg} {json.dumps(data, ensure_ascii=False, default=str)[:500] if data is not None else ""}')
        log('  FAIL', tag, msg, json.dumps(data, ensure_ascii=False, default=str)[:700] if data is not None else '')
    else:
        log('  ok  ', tag, msg)
    save()

READY = "document.getElementById('loading')?.classList.contains('is-done') && window.DHT && DHT.vehicles && DHT.vehicles.plan && DHT.audio && DHT.audio.manifestStatus === 'ready'"
EXTERNAL = ('ERR_TUNNEL_CONNECTION_FAILED', 'jsonp load error', 'ランキングを取得できませんでした', 'GPU stall', 'GL Driver Message')
VPS = {'pc': dict(viewport={'width': 1440, 'height': 900}), 'sp': dict(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2)}
INIT = """
window.__qa = { rejections: [], errors: [] };
addEventListener('unhandledrejection', (e) => window.__qa.rejections.push(String(e.reason && (e.reason.stack || e.reason))));
addEventListener('error', (e) => window.__qa.errors.push(String(e.message)));
"""
PAD = """(() => { const be = DHT.audio.backend; if (be.__padded) return; const L = be.load.bind(be);
  be.load = async (u) => { const b = await L(u); const ctx = be.context(); const n = Math.max(b.length, Math.round(b.sampleRate * 120));
    const out = ctx.createBuffer(b.numberOfChannels, n, b.sampleRate); for (let c = 0; c < b.numberOfChannels; c++) out.copyToChannel(b.getChannelData(c), c); return out; };
  be.__padded = true; })()"""
NEAR = """(id) => { const I = DHT.interior; const c = I.characters[id]; const a = c.anchor;
  const dx = I.player.pos.x - a.x, dz = I.player.pos.z - a.z, d = Math.hypot(dx, dz) || 1;
  I.teleport(a.x + 0.25 * (dx / d), a.z + 0.25 * (dz / d)); I.update(0);
  const t = I._nearestTarget(); return { target: t && t.kind === 'char' ? t.id : t && t.kind, d: Math.hypot(I.player.pos.x - a.x, I.player.pos.z - a.z) }; }"""
SESS = "(() => { const s = DHT.audio.player.current; return s ? { voiceId: s.voiceId, charId: s.charId, status: s.status, reason: s.reason, token: s.token } : null; })()"
STATS = "({ ...DHT.audio.player.stats, active: DHT.audio.player.playing })"
TALK = "(() => ({ on: document.querySelector('[data-room1=\"talk\"]').classList.contains('is-on'), text: document.querySelector('[data-room1=\"talk-text\"]').textContent, dialogue: DHT.interior.talk ? DHT.interior.talk.ch.schedule.dialogue : null }))()"
STATE = """(() => { const I = DHT.interior; const pl = Object.fromEntries(I.residentPlacementSnapshot().map((p) => [p.id, p]));
  return { minute: I.placer.minute, events: I.events.snapshot(), meals: I.mealPropSnapshot().map((m) => [m.residentId, m.type, m.smoke, m.slot]),
    pl: Object.fromEntries(Object.entries(pl).map(([k, p]) => [k, { schedule: p.schedule, zone: p.actualZone, slot: p.placement, pos: p.pos, visible: p.visible, unplaced: p.unplaced }])) }; })()"""
# 住人の state（resolver）と ResidentPlacer の置き場所の突き合わせ
CONSIST = """(() => { const I = DHT.interior; const bad = [];
  for (const p of I.residentPlacementSnapshot()) { const c = I.characters[p.id]; const s = c.schedule;
    if (!s) { bad.push(p.id + ':no-state'); continue; }
    if (p.schedule !== s.location) bad.push(p.id + ':' + p.schedule + '!=' + s.location);
    if (!p.unplaced && p.expectedZone && p.roomId !== p.expectedZone) bad.push(p.id + ':zone ' + p.roomId + '!=' + p.expectedZone);
    if (s.location === 'Room1' && p.id === 'monkey' && !/room1-bed/.test(p.placement || '')) bad.push('C not on bed');
  } return bad; })()"""

class Page:
    def __init__(self, browser, tag):
        self.b, self.tag = browser, tag
        self.errors, self.bad, self.audio_bad, self.audio_req = [], [], [], []
    async def open(self, q):
        self.ctx = await self.b.new_context(**VPS[VP])
        await self.ctx.add_init_script(INIT)
        self.pg = await self.ctx.new_page()
        pg = self.pg
        pg.on('pageerror', lambda e: self.errors.append(f'pageerror {e}'))
        pg.on('console', lambda m: self.errors.append(f'console {m.text[:300]}') if m.type == 'error' and not any(x in m.text for x in EXTERNAL) else None)
        def resp(r):
            u = r.url
            if '/audio/' in u:
                self.audio_req.append(u.split('/audio/')[-1])
                if r.status >= 400: self.audio_bad.append(f'{r.status} {u}')
            elif u.startswith(BASE) and r.status >= 400: self.bad.append(f'{r.status} {u}')
        pg.on('response', resp)
        await pg.goto(f'{BASE}/index.html{q}', wait_until='load')
        await pg.wait_for_function(READY, timeout=300000)
        return pg
    async def ev(self, js, arg=None): return await (self.pg.evaluate(js, arg) if arg is not None else self.pg.evaluate(js))
    async def press(self, sel): await (self.pg.click(sel) if VP == 'pc' else self.pg.tap(sel))
    async def board(self, kind):
        await self.ev(f"DHT.boarding.openDialog('{kind}')")
        await self.pg.wait_for_function("DHT.boarding.state === 'dialog'", timeout=10000)
        await self.press('#board-dialog [data-act="yes"]')
        await self.pg.wait_for_function("DHT.boarding.state === 'room'", timeout=300000)
        await self.pg.wait_for_timeout(1500)
    async def at(self, hhmm, wait=1200):
        await self.ev(f"DHT.debug.setTime('{hhmm}')")
        await self.pg.wait_for_timeout(wait)
    async def look(self, x, z, tx, tz, pitch, name, wait=2500):
        await self.ev("(s) => { const I = DHT.interior; I.teleport(s.x, s.z, Math.atan2(-(s.tx - s.x), -(s.tz - s.z))); I.viewPitch = s.pitch * Math.PI / 180; }", dict(x=x, z=z, tx=tx, tz=tz, pitch=pitch))
        await self.pg.wait_for_timeout(wait)
        await self.ev("(() => { const d = document.getElementById('schedule-debug'); if (d) d.style.visibility = 'hidden'; })()")  # スクリーンショットだけ debug 枠を隠す
        await self.pg.screenshot(path=f'{OUT}/{name}.png')
        await self.ev("(() => { const d = document.getElementById('schedule-debug'); if (d) d.style.visibility = ''; })()")
    async def wait_models(self, ids, timeout=120000):
        try:
            await self.pg.wait_for_function("(ids) => ids.every((id) => { const c = DHT.interior.characters[id]; return c && !c.isPlaceholder; })", arg=ids, timeout=timeout)
        except Exception:
            pass
    async def talk(self, cid):
        n = await self.ev(NEAR, cid)
        await self.pg.wait_for_timeout(120)
        if VP == 'sp': await self.pg.tap('[data-room1="act"]')
        else: await self.pg.keyboard.press('KeyE')
        try:
            await self.pg.wait_for_function("(() => { const s = DHT.audio.player.current; return s && (s.status === 'playing' || s.status === 'failed'); })()", timeout=60000)
        except Exception:
            pass
        return n, await self.ev(SESS)
    async def close_talk(self):
        await self.ev("DHT.interior._closeTalk()")
        await self.pg.wait_for_timeout(150)
    async def runtime(self, tag):
        q = await self.ev("({ rej: window.__qa.rejections, err: window.__qa.errors })")
        R['runtime'][tag] = {'errors': self.errors[:10], 'rejections': q['rej'][:10], 'bad': self.bad[:10], 'audio404': self.audio_bad[:10], 'audioRequests': len(self.audio_req)}
        expect(tag, not self.errors and not q['err'], 'runtime error 0', self.errors[:5] + q['err'][:5])
        expect(tag, not q['rej'], 'unhandled rejection 0', q['rej'][:5])
        expect(tag, not self.bad and not self.audio_bad, '同一オリジンの 404 0（音声を含む）', (self.bad + self.audio_bad)[:5])
    async def close(self): await self.ctx.close()




# 【UATFix3】10:20 Room1：3 人の位置・字幕・音声（列車・船）と、10:05 は前のままであること
LINES = {
    'rin': ('Rin_1015_u408', 'じゃあ、しりとりでもしましょうか。「りんご」からですよ。'),
    'monkey': ('C_1015_u409', 'ゴリラ！ ラッコ！ こ、こ、後楽園！ あっ、しまった！'),
    'squirrel': ('S_1015_u099', 'Cパイセン、岡山愛が強すぎて負けちゃいましたね。もう一回やりましょうか。'),
}
OLD = {'rin': 'Rin_1000_r014', 'monkey': 'C_1000_r056', 'squirrel': 'S_1000_r098'}
CAMS = {'train': [('play_room', (-3.4, 1.75, -5.4, 1.2, -16)), ('play_corner', (-4.0, 2.2, -5.3, 2.4, -15)), ('play_bed', (-5.0, 0.6, -5.45, 2.4, -8))],
        'ship': [('play_room', (-2.6, 1.9, -4.0, 0.9, -16)), ('play_side', (-2.7, 1.2, -4.3, 1.0, -10)), ('play_bed', (-4.2, 2.4, -4.3, 0.95, -14))]}
WANT = {'train': {'rin': ('room1-bed', [-5.45, 0.52, 2.4]), 'monkey': ('room1-window', [-4.9, 0, 0.45]), 'squirrel': ('room1-bench', [-6.06, 0.5, 1.42])},
        'ship': {'rin': ('room1-bed', [-4.3, 0.52, 0.95]), 'monkey': ('room1-window', [-3.05, 0, 0.45]), 'squirrel': ('room1-floor', [-3.05, 0, 2.45])}}

async def run(browser, kind):
    tag = f'{kind}-{VP}'
    log(f'== {tag}')
    P = Page(browser, tag)
    km = '200' if kind == 'train' else '1500'
    pg = await P.open(f'?date=2027-01-05&km={km}&prev={km}&time=1020&debug=1')
    await P.ev(PAD)
    await P.board(kind)
    await P.ev("DHT.interior.jumpTo('room1')")
    await P.at('1020', 2500)
    await P.wait_models(['rin', 'monkey', 'squirrel'])
    S = await P.ev(STATE)
    for cid, (slot, pos) in WANT[kind].items():
        p = S['pl'][cid]
        expect(tag, p['schedule'] == 'Room1' and slot in p['slot'] and all(abs(a - b) < 1e-3 for a, b in zip(p['pos'], pos)) and p['visible'], f'10:20：{cid} は {slot} {pos}', p)
    for name, cam in CAMS[kind]:
        await P.look(*cam, name=f'{tag}_{name}', wait=3000)
    for cid, (vid, text) in LINES.items():
        n, s = await P.talk(cid)
        t = await P.ev(TALK)
        expect(tag, n['target'] == cid and s and s['voiceId'] == vid and s['status'] == 'playing' and t['on'] and t['text'] == text, f'10:20：{cid} の字幕・音声 {vid}', [n, s, t['text']])
        await P.close_talk()
        if VP == 'pc': await pg.keyboard.press('Escape')
    await P.at('1005', 1500)
    S = await P.ev(STATE)
    expect(tag, S['pl']['rin']['slot'].endswith('/home/Rin') and 'room1-bed' in S['pl']['monkey']['slot'], '10:05：前のまま（リンさんはオフィスチェア・C はベッドの上）', [S['pl']['rin'], S['pl']['monkey']])
    for cid, vid in OLD.items():
        n, s = await P.talk(cid)
        expect(tag, n['target'] == cid and s and s['voiceId'] == vid and s['status'] == 'playing', f'10:05：{cid} は前の音声 {vid}', [n, s])
        await P.close_talk()
        if VP == 'pc': await pg.keyboard.press('Escape')
    # Sy：3:30–4:00・22:30–24:00 は Dining & Lounge（散歩と関係のないセリフ）
    await P.ev("DHT.interior.jumpTo('lounge')")
    for hhmm, vid in (('0340', 'Sy_0330_r304'), ('2240', 'Sy_2230_r334'), ('2310', 'Sy_2300_r335'), ('2340', 'Sy_2330_r336')):
        await P.at(hhmm, 1500)
        await P.wait_models(['tiger'])
        S = await P.ev(STATE)
        p = S['pl']['tiger']
        expect(tag, p['schedule'] == 'Dining & Lounge' and p['zone'] == 'lounge' and p['visible'], f'{hhmm}：Sy は Dining & Lounge', p)
        n, s = await P.talk('tiger')
        expect(tag, n['target'] == 'tiger' and s and s['voiceId'] == vid and s['status'] == 'playing', f'{hhmm}：Sy の音声 {vid}（セリフ・音声は同じ）', [n, s])
        await P.close_talk()
        if VP == 'pc': await pg.keyboard.press('Escape')
        if hhmm == '2310': await P.look(*({'train': (20.0, 2.0, 16.8, 0.95, -10), 'ship': (9.6, 3.6, 7.98, 2.8, -12)}[kind]), name=f'{tag}_sy_lounge_2310', wait=2500)
    await P.runtime(tag)
    R['data'][tag] = {'audioRequests': len(P.audio_req), 'stats': await P.ev(STATS)}
    await P.close()

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=CHROME, args=ARGS)
        for kind in (['train', 'ship'] if not ONLY else [ONLY]):
            try:
                await run(browser, kind)
            except Exception as e:
                expect(f'{kind}-{VP}', False, f'exception {e!r}')
        await browser.close()
    R['meta']['finished'] = time.strftime('%Y-%m-%dT%H:%M:%S')
    R['meta']['passed'] = sum(1 for c in R['checks'] if c['ok'])
    R['meta']['total'] = len(R['checks'])
    save()
    log(f"done {R['meta']['passed']}/{R['meta']['total']}")

asyncio.run(main())
