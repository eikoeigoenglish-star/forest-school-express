"""【FullVoiceV5】ブラウザ UAT（PC 1440x900。列車・船）：v5 スケジュールのフルボイスと特殊イベント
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
PATH = f'{OUT}/fullvoicev5_qa_results_{VP}.json'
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

# 乗り物ごとの座標（カメラ）
CAM = {
    'train': {
        'room1': (-3.4, 1.75, -5.4, 1.9, -16), 'room1_desk': (-4.1, 1.5, -2.5, 0.6, -14), 'room2': (0.15, 1.1, 1.7, 0.95, -12),
        'lounge': (20.9, 2.2, 23.9, 2.3, -13), 'room2_home': (0.2, 1.4, -1.7, 1.2, -12),
    },
    'ship': {
        'room1': (-2.9, 1.9, -4.4, 1.1, -16), 'room1_desk': (-3.0, 2.6, -4.6, 2.1, -14), 'room2': (-2.6, 6.4, -3.6, 7.6, -18),
        'lounge': (11.2, 4.5, 12.0, 6.4, -24), 'room2_home': (2.4, 1.7, 0.9, 0.9, -14),
    },
}
VOICES = {  # v5 の行 → 期待する voiceId（音声監査 tests/fullvoicev5_phase.test.mjs と同じ対応）
    'rin0730': 'Rin_0730_r009', 'c0930': 'C_0930_r055', 's0930': 'S_0930_r097', 'rin2015': 'Rin_2015_r036', 'c2015': 'C_2015_r078',
    's2200': 'S_2200_r122', 's2215': 'S_2215_r123', 'rin1500': 'Rin_1500_r024', 'rin2030': 'Rin_2030_r037', 'y1000': '05_dog_normal_03',
}

async def run(browser, kind):
    tag = f'{kind}-{VP}'
    log(f'== {tag}')
    P = Page(browser, tag)
    km = '200' if kind == 'train' else '1500'
    pg = await P.open(f'?date=2027-01-05&km={km}&prev={km}&time=0730&debug=1')
    await P.ev(PAD)
    await P.board(kind)
    cam = CAM[kind]
    sx = lambda k, name, wait=2500: P.look(*cam[k], name=f'{tag}_{name}', wait=wait)

    # ---- 1. 通常セリフの再生（新規の音声）・二重再生の防止
    await P.ev("DHT.interior.jumpTo('room1')")
    await P.at('0730', 2500)
    await P.wait_models(['rin'])
    n, s = await P.talk('rin')
    expect(tag, n['target'] == 'rin' and s and s['voiceId'] == VOICES['rin0730'] and s['status'] == 'playing', '通常セリフ：07:30 リンさん（Room1）の新規音声を再生', [n, s])
    t = await P.ev(TALK)
    expect(tag, t['on'] and t['text'] == t['dialogue'] and '憤死' in (t['dialogue'] or ''), '通常セリフ：吹き出しは v5 のセリフ（全文を即表示）', t)
    tok = s['token'] if s else None
    for _ in range(3):
        if VP == 'sp': await pg.tap('[data-room1="act"]')
        else: await pg.keyboard.press('KeyE')
        await pg.wait_for_timeout(100)
    s2 = await P.ev(SESS)
    st = await P.ev(STATS)
    expect(tag, s2 and s2['token'] == tok and s2['status'] == 'playing' and st['maxConcurrent'] == 1, '二重再生の防止：再生中の E ×3 は無視（同じセリフを頭から繰り返さない・同時 1 本）', [s2, st])
    await P.close_talk()

    # ---- 2. C・S の朝の訪問（9:30–10:30）
    await P.at('0940', 2500)
    await P.wait_models(['monkey', 'squirrel'])
    S = await P.ev(STATE)
    c, sq = S['pl']['monkey'], S['pl']['squirrel']
    expect(tag, c['schedule'] == 'Room1' and 'room1-bed' in c['slot'] and abs(c['pos'][1] - 0.52) < 0.01 and c['visible'], '朝の訪問：C はリンさんのベッドの上（マットレスの上面 0.52）', c)
    expect(tag, sq['schedule'] == 'Room1' and ('room1-bench' in sq['slot'] or 'room1-floor' in sq['slot']) and math.hypot(c['pos'][0] - sq['pos'][0], c['pos'][2] - sq['pos'][2]) > 0.9, '朝の訪問：S は C と重ならない位置', sq)
    expect(tag, not S['events']['bouncing'], '朝の訪問：跳ねない（跳ねるのは 20:15–20:30 だけ）', S['events'])
    await sx('room1', 'visit_morning', 4000)
    n, s = await P.talk('monkey')
    expect(tag, s and s['voiceId'] == VOICES['c0930'] and s['status'] == 'playing', '朝の訪問：C の音声（9:30 の行）', [n, s])
    # C（ベッド）と S（ベンチ / 床）は 1 m 以上離れている → S の前へ移ると C の音声は会話距離の外で止まる。吹き出しを閉じて S に話しかける
    await P.ev(NEAR, 'squirrel')
    await pg.wait_for_timeout(300)
    s1 = await P.ev(SESS)
    expect(tag, s1 and s1['charId'] == 'monkey' and s1['status'] == 'stopped' and s1['reason'] == 'player-out-of-range', 'キャラクター選択：S の前へ移ると C の音声は止まる（後から鳴らない）', s1)
    await pg.keyboard.press('Escape') if VP == 'pc' else await P.close_talk()
    await pg.wait_for_timeout(200)
    n, s = await P.talk('squirrel')
    st = await P.ev(STATS)
    expect(tag, s and s['voiceId'] == VOICES['s0930'] and s['status'] == 'playing' and st['maxConcurrent'] == 1 and st['concurrent'] <= 1, '別の住人へ話しかける：S の音声（同時 1 本・C は鳴らない）', [n, s, st])
    await P.close_talk()

    # ---- 3. Y の書道の額（10:00–10:30）
    await P.at('1010', 2500)
    await P.ev(f"DHT.interior.jumpTo('{'room2' if kind == 'train' else 'room3'}')")
    await P.wait_models(['dog'])
    await P.pg.wait_for_timeout(1500)
    S = await P.ev(STATE)
    expect(tag, S['events']['calligraphy'] and S['events']['frameVisible'], '書道の額：10:10 に Y の横に表示', S['events'])
    fw = S['events']['frameWorld']
    y = S['pl']['dog']['pos']
    expect(tag, fw and math.hypot(fw[0] - y[0], fw[2] - y[2]) > 0.3 and math.hypot(fw[0] - y[0], fw[2] - y[2]) < 0.8, '書道の額：Y の横（重ならない・近く）', [fw, y])
    tex = await P.ev("(() => { const f = DHT.interior.events.frame; const m = f && f.paper.material.map; return m && m.image ? { w: m.image.width, h: m.image.height } : null; })()")
    expect(tag, tex and tex['w'] == 320 and tex['h'] == 640, '書道の額：紙面のテクスチャ（弩変態・縦書き 320×640）が読み込まれている', tex)
    await sx('room2', 'calligraphy', 4000)
    n, s = await P.talk('dog')
    expect(tag, s and s['voiceId'] == VOICES['y1000'], '書道：Y の既存音声「一筆描きました。「弩変態」です。」', s)
    await P.close_talk()
    await P.at('1031', 1500)
    S = await P.ev(STATE)
    expect(tag, not S['events']['frameVisible'], 'イベント終了：10:31 に額は非表示', S['events'])

    # ---- 4. 赤煙料理（12:00–13:00）
    await P.ev("DHT.interior.jumpTo('lounge')")
    await P.at('1210', 2500)
    await P.wait_models(['rin', 'monkey', 'squirrel'])
    S = await P.ev(STATE)
    rin = [m for m in S['meals'] if m[0] == 'rin']
    expect(tag, rin and rin[0][1] == 'mystery_red' and rin[0][2] == 'red', '赤煙料理：12:10 リンさんの前に赤い煙の料理', S['meals'])
    expect(tag, S['pl']['monkey']['schedule'] == 'Dining & Lounge' and S['pl']['squirrel']['schedule'] == 'Dining & Lounge', '赤煙料理：C・S はラウンジ（すすめる側）', [S['pl']['monkey'], S['pl']['squirrel']])
    await sx('lounge', 'red', 5000)
    await P.at('1245', 1500)
    S = await P.ev(STATE)
    expect(tag, any(m[0] == 'rin' and m[1] == 'mystery_red' for m in S['meals']), '赤煙料理：12:45（「何であの子たちは…」の行）も同じ料理', S['meals'])
    await P.at('1300', 1500)
    S = await P.ev(STATE)
    expect(tag, not any(m[1].startswith('mystery') for m in S['meals']), 'イベント終了：13:00 に赤い煙の料理は消える', S['meals'])

    # ---- 5. 紫煙カレー（15:00–15:30）
    await P.at('1505', 2500)
    await P.wait_models(['rin', 'dog', 'cat', 'rabbit'])
    S = await P.ev(STATE)
    rin = [m for m in S['meals'] if m[0] == 'rin']
    expect(tag, rin and rin[0][1] == 'mystery_purple_curry' and rin[0][2] == 'purple', '紫煙カレー：リンさんの前にカレーライス（紫の煙）', S['meals'])
    pl = S['pl']
    near = all(pl[i]['schedule'] == 'Dining & Lounge' and math.hypot(pl[i]['pos'][0] - pl['rin']['pos'][0], pl[i]['pos'][2] - pl['rin']['pos'][2]) < 3.0 for i in ['dog', 'cat', 'rabbit'])
    expect(tag, near, '紫煙カレー：Y・A・M はリンさんのテーブルのまわり', {i: pl[i] for i in ['rin', 'dog', 'cat', 'rabbit']})
    await sx('lounge', 'curry', 5000)
    n, s = await P.talk('rin')
    expect(tag, s and s['voiceId'] == VOICES['rin1500'], '紫煙カレー：リンさんの手動収録音声（15:00）', s)
    await P.close_talk()
    await P.at('1530', 2000)
    S = await P.ev(STATE)
    expect(tag, not any(m[1].startswith('mystery') for m in S['meals']) and S['pl']['cat']['schedule'] != 'Dining & Lounge', 'イベント終了：15:30 にカレー・煙は消え、A は部屋へ戻る', [S['meals'], S['pl']['cat']])

    # ---- 6. 緑煙料理（18:00–19:00）
    await P.at('1810', 2500)
    await P.wait_models(['rin', 'duck'])
    S = await P.ev(STATE)
    rin = [m for m in S['meals'] if m[0] == 'rin']
    expect(tag, rin and rin[0][1] == 'mystery_green' and rin[0][2] == 'green', '緑煙料理：18:10 リンさんの前に緑の煙の料理（スムージーではない）', S['meals'])
    expect(tag, any(m[0] == 'duck' and m[1] == 'dinner' for m in S['meals']), '緑煙料理：H は夕食（すすめる側）', S['meals'])
    await sx('lounge', 'green', 5000)
    await P.at('1900', 1500)
    S = await P.ev(STATE)
    expect(tag, not any(m[1].startswith('mystery') for m in S['meals']), 'イベント終了：19:00 に緑の煙の料理は消える', S['meals'])

    # ---- 7. C の夜の訪問（20:00–20:30）・ベッドの跳躍（20:15–20:30）
    await P.ev("DHT.interior.jumpTo('room1')")
    await P.at('2005', 2500)
    await P.wait_models(['monkey', 'rin'])
    S = await P.ev(STATE)
    c = S['pl']['monkey']
    expect(tag, c['schedule'] == 'Room1' and 'room1-bed' in c['slot'] and abs(c['pos'][1] - 0.52) < 0.01 and not S['events']['bouncing'], '夜の訪問：20:05 C はベッドの上に座る（まだ跳ねない）', [c, S['events']])
    await sx('room1', 'visit_night', 3500)
    await P.at('2020', 1500)
    ys = []
    for _ in range(14):
        ys.append(await P.ev("DHT.interior.characters.monkey.group.position.y"))
        await pg.wait_for_timeout(110)
    S = await P.ev(STATE)
    base = S['events']['baseY']
    expect(tag, S['events']['bouncing'] and max(ys) > base + 0.08 and min(ys) >= base - 1e-6 and max(ys) <= base + 0.241, f'ベッドの跳躍：20:20 C はベッドの上で跳ねる（y {min(ys):.3f}〜{max(ys):.3f}・ベッドの上面 {base}）', ys)
    expect(tag, max(ys) + 0.5 < 2.6, '跳躍：天井に届かない', max(ys))
    pos0 = S['pl']['monkey']['pos']
    expect(tag, abs(pos0[0] - c['pos'][0]) < 1e-6 and abs(pos0[2] - c['pos'][2]) < 1e-6, '跳躍：横には動かない（壁・家具にめり込まない）', [c['pos'], pos0])
    await sx('room1', 'bounce', 600)
    n, s = await P.talk('rin')
    expect(tag, s and s['voiceId'] == VOICES['rin2015'], '跳躍：リンさん「私のベッドの上で跳ねないでください！」（20:15 の手動収録）と同じ場面', s)
    await P.close_talk()
    n, s = await P.talk('monkey')
    expect(tag, s and s['voiceId'] == VOICES['c2015'], '跳躍：C「ベッド、よく弾むね！」（20:15）', s)
    await P.close_talk()
    await P.at('2030', 2000)
    S = await P.ev(STATE)
    c = S['pl']['monkey']
    seatY = await P.ev("DHT.interior.characters.monkey.seat.y")
    expect(tag, c['schedule'] == 'Room2' and not S['events']['bouncing'] and abs(c['pos'][1] - seatY) < 1e-6 and abs(await P.ev("DHT.interior.characters.monkey.group.scale.y") - 1) < 1e-6, 'イベント終了：20:30 C は Room2 の席へ戻り、高さ・scale も元どおり', [c, seatY])

    # ---- 8. 緑煙スムージー（20:30–21:00）
    await P.ev("DHT.interior.jumpTo('lounge')")
    await P.at('2035', 2500)
    await P.wait_models(['rin', 'duck', 'pony', 'tiger'])
    S = await P.ev(STATE)
    rin = [m for m in S['meals'] if m[0] == 'rin']
    expect(tag, rin and rin[0][1] == 'mystery_green_smoothie' and rin[0][2] == 'green', '緑煙スムージー：20:35 リンさんの前にスムージーのグラス（緑の煙）', S['meals'])
    pl = S['pl']
    expect(tag, all(pl[i]['schedule'] == 'Dining & Lounge' for i in ['duck', 'pony', 'tiger']), '緑煙スムージー：H・D・Sy はラウンジ', {i: pl[i] for i in ['duck', 'pony', 'tiger']})
    await sx('lounge', 'smoothie', 6000)
    n, s = await P.talk('rin')
    expect(tag, s and s['voiceId'] == VOICES['rin2030'], '緑煙スムージー：リンさんの手動収録音声（20:30）', s)
    await P.close_talk()
    await P.at('2100', 1500)
    S = await P.ev(STATE)
    expect(tag, not any(m[1].startswith('mystery') for m in S['meals']), 'イベント終了：21:00 にスムージー・煙は消える（18 時台の緑の料理は出ない）', S['meals'])

    # ---- 9. S の夜の訪問（22:00–22:30）
    await P.ev("DHT.interior.jumpTo('room1')")
    await P.at('2210', 2500)
    await P.wait_models(['squirrel'])
    S = await P.ev(STATE)
    sq = S['pl']['squirrel']
    expect(tag, sq['schedule'] == 'Room1' and S['pl']['monkey']['schedule'] != 'Room1', 'S の夜の訪問：22:10 S は Room1（C は来ない）', sq)
    await sx('room1', 'visit_s_night', 3500)
    n, s = await P.talk('squirrel')
    expect(tag, s and s['voiceId'] == VOICES['s2200'], 'S の夜の訪問：22:00 の音声', s)
    await P.close_talk()
    await P.at('2216', 1200)
    n, s = await P.talk('squirrel')
    t = await P.ev(TALK)
    expect(tag, s and s['voiceId'] == VOICES['s2215'] and '⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️に過ごせましたか' in (t['dialogue'] or ''), 'S 22:15：手動収録時の変更後のセリフ・音声', [s, t])
    await P.close_talk()
    await P.at('2230', 1500)
    S = await P.ev(STATE)
    expect(tag, S['pl']['squirrel']['schedule'] == 'Room2', 'イベント終了：22:30 S は Room2 へ戻る', S['pl']['squirrel'])

    # ---- 10. 時刻変更での状態の整合（reload なしで任意の時刻へ）
    seq = [('2020', {'bounce': True, 'frame': False, 'rin': None}), ('0940', {'bounce': False, 'frame': False, 'rin': None}), ('1505', {'bounce': False, 'frame': False, 'rin': 'mystery_purple_curry'}),
           ('2035', {'bounce': False, 'frame': False, 'rin': 'mystery_green_smoothie'}), ('1010', {'bounce': False, 'frame': True, 'rin': None}), ('1210', {'bounce': False, 'frame': False, 'rin': 'mystery_red'}),
           ('0300', {'bounce': False, 'frame': False, 'rin': None}), ('1815', {'bounce': False, 'frame': False, 'rin': 'mystery_green'})]
    bad = []
    for hhmm, want in seq:
        await P.at(hhmm, 900)
        S = await P.ev(STATE)
        cons = await P.ev(CONSIST)
        rin = next((m[1] for m in S['meals'] if m[0] == 'rin'), None)
        got = {'bounce': S['events']['bouncing'], 'frame': S['events']['frameVisible'], 'rin': rin}
        if got != want or cons: bad.append([hhmm, got, want, cons])
    expect(tag, not bad, '時刻変更：8 つの時刻へ飛んでも、跳躍・額・料理・置き場所が schedule と一致（前の時刻の状態が残らない）', bad)

    # ---- 11. 乗り物を降りるとボイス停止
    await P.at('0730', 1500)
    await P.ev("DHT.interior.jumpTo('room1')")
    await P.pg.wait_for_timeout(1200)
    await P.talk('rin')
    await P.press('[data-room1="back"]')
    await pg.wait_for_function("DHT.boarding.state === 'map'", timeout=30000)
    await pg.wait_for_timeout(500)
    s = await P.ev(SESS)
    expect(tag, s and s['status'] == 'stopped' and s['reason'] == 'scene:map', 'MAP へ戻る：前の乗り物の音声は即停止（残らない）', s)
    R['data'][tag] = {'audioRequests': len(P.audio_req), 'stats': await P.ev("DHT.audio.player.stats")}
    expect(tag, 0 < len([u for u in P.audio_req if u.endswith('.mp3')]) < 60, f'音声は必要な分だけ読み込む（起動時に全 MP3 を読まない）：{len([u for u in P.audio_req if u.endswith(".mp3")])} 本', None)
    await P.runtime(tag)
    await P.close()

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=CHROME, args=ARGS)
        for kind in (['train', 'ship'] if not ONLY else [ONLY]):
            try:
                await run(browser, kind)
            except Exception as e:
                expect(f'{kind}-{VP}', False, f'例外で中断：{e}')
        await browser.close()
    R['meta']['finished'] = time.strftime('%Y-%m-%dT%H:%M:%S')
    R['meta']['summary'] = f"{sum(c['ok'] for c in R['checks'])}/{len(R['checks'])}"
    save()
    log('SUMMARY', R['meta']['summary'], 'failures', len(R['failures']))
asyncio.run(main())
