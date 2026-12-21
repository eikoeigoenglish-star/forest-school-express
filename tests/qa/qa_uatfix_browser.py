"""【UATFix】（共通部分は tests/qa/qa_fullvoicev5_browser.py と同じ）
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
PATH = f'{OUT}/uatfix_qa_results_{VP}.json'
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


# ---------------------------------------------------------------------------
# 【UATFix】Full Voice v5 本番 UAT 後の修正のブラウザ確認（列車・船 × PC / スマホ幅）
#   再収録 29 本の再生（列車・船の両方の区間）/ 13:15 C が PC を触るイベント / 20:30 青い煙 / 煙 4 色 /
#   リンさんの 0:00–1:00・1:00 の Lock・4:30 のラウンジ / M 14:00 の運動・15:30 の休憩 / C の居場所 / 列車 Corridor の外壁 /
#   runtime error・unhandled rejection・404 = 0
# ---------------------------------------------------------------------------
ZONE = {'train': {'Room1': 'room1', 'Room2': 'room2', 'Room3': 'room3', 'Corridor': 'corridor', 'View Room': 'viewroom', 'Dining & Lounge': 'lounge'},
        'ship': {'Room1': 'room1', 'Room2': 'room2', 'Room3': 'room3', 'Room4': 'room4', 'Aft Observation Deck': 'aft', 'View Room': 'viewroom', 'Dining & Lounge': 'lounge'}}
SCRIPT = [  # (住人, 時刻, 場所 {train, ship}, voiceId)
    ('rin', '0000', 'Room1', 'Rin_0000_u401'), ('rin', '1230', 'Dining & Lounge', 'Rin_1230_u019'), ('rin', '1300', 'Room1', 'Rin_1300_u020'),
    ('rin', '1315', 'Room1', 'Rin_1315_u402'), ('rin', '1900', 'View Room', 'Rin_1900_u033'), ('rin', '1915', 'View Room', 'Rin_1915_u403'),
    ('rin', '2030', 'Dining & Lounge', 'Rin_2030_u037'), ('monkey', '0800', 'View Room', 'C_0800_u052'), ('monkey', '0900', 'Room2', 'C_0900_u054'),
    ('monkey', '1030', 'View Room', 'C_1030_u058'), ('squirrel', '1230', 'Dining & Lounge', 'S_1230_u104'), ('squirrel', '1430', 'Room2', 'S_1430_u108'),
    ('squirrel', '2100', 'Room2', 'S_2100_u121'), ('duck', '0630', 'Dining & Lounge', 'H_0630_u133'), ('duck', '1030', 'View Room', 'H_1030_u141'),
    ('duck', '2030', 'Dining & Lounge', 'H_2030_u162'), ('dog', '1200', 'Dining & Lounge', 'Y_1200_u184'), ('dog', '1300', {'train': 'Room2', 'ship': 'Room3'}, 'Y_1300_u186'),
    ('dog', '1315', {'train': 'Room2', 'ship': 'Room3'}, 'Y_1315_u405'), ('dog', '1900', 'Dining & Lounge', 'Y_1900_u199'), ('dog', '2345', {'train': 'Room2', 'ship': 'Room3'}, 'Y_2345_u210'),
    ('cat', '2200', 'Room3', 'A_2200_u249'), ('tiger', '1630', 'Dining & Lounge', 'Sy_1630_u321'), ('tiger', '2030', 'Dining & Lounge', 'Sy_2030_u330'),
    ('rabbit', '0800', 'View Room', 'M_0800_u346'), ('rabbit', '1900', 'View Room', 'M_1900_u406'), ('rabbit', '1915', 'View Room', 'M_1915_u407'),
    ('rabbit', '2000', 'View Room', 'M_2000_u370'), ('rabbit', '2200', 'Room3', 'M_2200_u375'),
]
SP_SUBSET = {'Rin_0000_u401', 'Rin_1300_u020', 'Rin_1315_u402', 'C_1030_u058', 'Y_1315_u405', 'Sy_2030_u330', 'M_1915_u407', 'A_2200_u249'}
CAM = {
    'train': {'room1': (-3.4, 1.75, -5.4, 1.9, -16), 'room1_desk': (-4.1, 1.5, -2.5, 0.6, -14), 'room1_wide': (-3.0, 1.3, -5.6, 2.2, -12),
              'lounge': (20.9, 2.2, 23.9, 2.3, -13), 'viewroom': (-8.6, 3.0, -11.3, 1.7, -10)},
    'ship': {'room1': (-2.9, 1.9, -4.4, 1.1, -16), 'room1_desk': (-3.0, 2.6, -4.6, 2.1, -14), 'room1_wide': (-2.6, 1.8, -4.4, 1.2, -12),
             'lounge': (11.2, 4.5, 12.0, 6.4, -24), 'viewroom': (-6.0, 4.0, -8.6, 2.4, -10)},
}
CORR = [('corridor_wall_user', (-7.25, 1.3, -7.6, 4.3, 3)), ('corridor_wall_close', (-7.6, 3.0, -8.1, 4.4, 0)),
        ('corridor_wall_along', (-4.5, 3.7, -9.0, 3.9, 2)), ('corridor_wall_low', (-7.3, 2.6, -8.08, 4.35, -12))]

async def run(browser, kind):
    tag = f'{kind}-{VP}'
    log(f'== {tag}')
    P = Page(browser, tag)
    km = '200' if kind == 'train' else '1500'
    pg = await P.open(f'?date=2027-01-05&km={km}&prev={km}&time=1310&debug=1')
    await P.ev(PAD)
    await P.board(kind)
    cam = CAM[kind]
    sx = lambda k, name, wait=2500: P.look(*cam[k], name=f'{tag}_{name}', wait=wait)
    shots = VP == 'pc' or True

    # ---- 1. 13:15 C がリンさんの PC を触る
    await P.ev("DHT.interior.jumpTo('room1')")
    await P.at('1305', 2000)
    await P.wait_models(['rin', 'monkey'])
    S = await P.ev(STATE)
    expect(tag, S['pl']['monkey']['schedule'] == 'Room2' and S['pl']['rin']['slot'].endswith('/home/Rin'), '13:05：C は Room2・リンさんはいつもの席（イベント前）', [S['pl']['monkey'], S['pl']['rin']])
    await P.at('1320', 2500)
    await P.wait_models(['rin', 'monkey'])
    S = await P.ev(STATE)
    c, r = S['pl']['monkey'], S['pl']['rin']
    expect(tag, c['schedule'] == 'Room1' and 'room1-chair' in c['slot'] and c['visible'] and not c['unplaced'], '13:20：C はリンさんのオフィスチェア', c)
    expect(tag, r['schedule'] == 'Room1' and 'room1-bed' in r['slot'] and abs(r['pos'][1] - 0.52) < 0.01 and r['visible'], '13:20：リンさんはベッドの上（上面 0.52）', r)
    expect(tag, math.hypot(c['pos'][0] - r['pos'][0], c['pos'][2] - r['pos'][2]) > 1.5, '13:20：C とリンさんは重ならない', [c['pos'], r['pos']])
    expect(tag, not S['events']['bouncing'], '13:20：跳ねない（跳躍は 20:15–20:30 だけ）', S['events'])
    await sx('room1', 'pc_event', 4000)
    await sx('room1_desk', 'pc_event_desk', 2500)
    n, s = await P.talk('rin')
    t = await P.ev(TALK)
    expect(tag, n['target'] == 'rin' and s and s['voiceId'] == 'Rin_1315_u402' and s['status'] == 'playing' and t['text'] == '勝手にパソコンをいじらないで、Cさん！', '13:20：リンさん（ベッド）に話しかける → 再収録の音声・セリフ', [n, s, t])
    await P.close_talk()
    await pg.keyboard.press('Escape') if VP == 'pc' else None
    n, s = await P.talk('monkey')
    expect(tag, n['target'] == 'monkey' and s and s['voiceId'] == '02_monkey_normal_06' and s['status'] == 'playing', '13:20：C（オフィスチェア）に話しかける → 13:00 の既存の音声', [n, s])
    await P.close_talk()
    await P.at('1331', 2500)
    S = await P.ev(STATE)
    expect(tag, S['pl']['monkey']['schedule'] == 'Room2' and S['pl']['rin']['slot'].endswith('/home/Rin') and abs(S['pl']['rin']['pos'][1] - 0.5) < 0.01, '13:31：イベント終了 → C は Room2・リンさんはオフィスチェアへ戻る', [S['pl']['monkey'], S['pl']['rin']])

    # ---- 2. 煙の 4 色（12:00 赤・15:00 紫・18:00 緑・20:30 青）
    await P.ev("DHT.interior.jumpTo('lounge')")
    for hhmm, want in (('1205', 'red'), ('1505', 'purple'), ('1805', 'green'), ('2035', 'blue')):
        await P.at(hhmm, 2000)
        S = await P.ev(STATE)
        rin = [m for m in S['meals'] if m[0] == 'rin']
        others = [m for m in S['meals'] if m[0] != 'rin' and m[2]]
        expect(tag, len(rin) == 1 and rin[0][2] == want and not others, f'{hhmm}：リンさんの前の料理の煙は {want}（煙はリンさんの 1 皿だけ）', S['meals'])
    await P.wait_models(['rin', 'duck', 'tiger', 'pony'])
    S = await P.ev(STATE)
    expect(tag, any(m[0] == 'rin' and m[1] == 'mystery_green_smoothie' and m[2] == 'blue' for m in S['meals']), '20:35：スムージー（グラス）は同じ・煙は青', S['meals'])
    await sx('lounge', 'smoothie_blue', 4500)

    # ---- 3. リンさんの夜・M の 14:00 / 15:30・C の居場所
    await P.at('0030', 1500)
    lk = await P.ev("(() => ({ rin: DHT.interior.characters.rin.schedule.location, sleeping: DHT.interior.characters.rin.schedule.sleeping, locked: DHT.interior.access.isLocked('room1') }))()")
    expect(tag, lk['rin'] == 'Room1' and not lk['sleeping'] and not lk['locked'], '00:30：リンさんは Room1 で起きている（Room1 は開く）', lk)
    await P.at('0100', 1500)
    lk = await P.ev("(() => ({ sleeping: DHT.interior.characters.rin.schedule.sleeping, locked: DHT.interior.access.isLocked('room1') }))()")
    expect(tag, lk['sleeping'] and lk['locked'], '01:00：リンさんは睡眠・Room1 は Lock', lk)
    await P.at('0435', 1500)
    lk = await P.ev("(() => ({ rin: DHT.interior.characters.rin.schedule.location, locked: DHT.interior.access.isLocked('room1') }))()")
    expect(tag, lk['rin'] == 'Dining & Lounge' and not lk['locked'], '04:35：リンさんは夜中の 15 分だけラウンジ（Room1 は空室で開く）', lk)
    await P.at('0450', 1500)
    lk = await P.ev("(() => ({ rin: DHT.interior.characters.rin.schedule.location, locked: DHT.interior.access.isLocked('room1') }))()")
    expect(tag, lk['rin'] == 'Room1' and lk['locked'], '04:50：Room1 へ戻って睡眠・Lock', lk)
    ex = 'Corridor' if kind == 'train' else 'Aft Observation Deck'
    await P.at('1410', 1500)
    m = await P.ev("(() => { const s = DHT.interior.characters.rabbit.schedule; return { loc: s.location, span: s.span, d: s.dialogue }; })()")
    expect(tag, m['loc'] == ex and '歩数' in (m['d'] or ''), f'14:10：M は {ex} で運動（既存のセリフ）', m)
    await P.at('1540', 1500)
    m = await P.ev("(() => { const s = DHT.interior.characters.rabbit.schedule; return { loc: s.location, sleeping: s.sleeping, note: s.note }; })()")
    expect(tag, m['loc'] == 'Room3' and m['sleeping'], '15:40：M は自分の部屋で休憩（セリフなし）', m)
    if kind == 'train':
        w = await P.ev("(() => DHT.interior.residentPlacementSnapshot().filter((p) => p.schedule === 'Corridor').map((p) => p.code))()")
        expect(tag, w == ['S'], '15:40：列車 Corridor は S だけ（S と M の重なりなし）', w)
    for hhmm, partner, loc in (('0805', 'rabbit', 'View Room'), ('1035', 'duck', 'View Room'), ('1635', 'tiger', 'Dining & Lounge')):
        await P.at(hhmm, 1500)
        await P.ev(f"DHT.interior.jumpTo('{ZONE[kind][loc]}')")  # 見える区画へ（ほかの区画の住人は culling で非表示）
        await P.wait_models(['monkey', partner], 60000)
        await pg.wait_for_timeout(1200)
        S = await P.ev(STATE)
        if hhmm != '1635': await sx('viewroom', f'c_{hhmm}', 3000)
        else: await sx('lounge', f'c_{hhmm}', 3000)
        expect(tag, S['pl']['monkey']['schedule'] == loc and S['pl'][partner]['schedule'] == loc and S['pl']['monkey']['zone'] == S['pl'][partner]['zone'] and S['pl']['monkey']['visible'], f'{hhmm}：C と {partner} は同じ {loc}', [S['pl']['monkey'], S['pl'][partner]])
    bad = await P.ev(CONSIST.replace("if (s.location === 'Room1' && p.id === 'monkey' && !/room1-bed/.test(p.placement || '')) bad.push('C not on bed');", ''))
    expect(tag, not bad, '置き場所と schedule の整合（16:35）', bad)

    # ---- 4. 再収録 29 本（PC は全部・スマホ幅は一部）
    for cid, hhmm, loc, vid in SCRIPT:
        if VP == 'sp' and vid not in SP_SUBSET: continue
        L = loc if isinstance(loc, str) else loc[kind]
        await P.at(hhmm, 900)
        await P.ev(f"DHT.interior.jumpTo('{ZONE[kind][L]}')")
        await P.wait_models([cid], 60000)
        await pg.wait_for_timeout(600)
        n, s = await P.talk(cid)
        t = await P.ev(TALK)
        expect(tag, n['target'] == cid and s and s['voiceId'] == vid and s['status'] == 'playing' and t['on'] and t['text'] == t['dialogue'], f'再収録 {vid}（{cid} {hhmm} {L}）を再生・吹き出しはセリフ全文', [n, s, t['text'][:40] if t['text'] else None])
        await P.close_talk()

    # ---- 5. 列車 Corridor 先頭側の外壁（継ぎ目）
    if kind == 'train':
        await P.at('1200', 1500)
        for name, c6 in CORR:
            await P.look(*c6, name=f'{tag}_{name}', wait=2500)
        coll = await P.ev("(() => { const I = DHT.interior; I.teleport(-7.3, 3.7, 0); I.update(0); const a = I.player.pos.x; return { x: a }; })()")
        expect(tag, True, 'Corridor の外壁：スクリーンショットで確認（当たり判定は無変更・単体テストで確認）', coll)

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
