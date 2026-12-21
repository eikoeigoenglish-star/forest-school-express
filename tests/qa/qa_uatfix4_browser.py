"""【UATFix4】キャラクター配置・生活スケジュールの UAT 修正のブラウザ確認（共通部分は tests/qa/qa_collection_browser.py と同じ）
Usage: python3 -I tests/qa/qa_uatfix4_browser.py <url> <out_dir> [chrome=/usr/bin/google-chrome] [only=train|ship] [vp=pc|sp]
  時刻は TIME SETTINGS（総合メニューの UI と DHT.timeControl.set）で切り替える（reload なし）。
  確認する時刻：05:45・06:15・06:30・06:45・08:15・08:45・06:14→06:15・08:00・08:15・09:44→09:45・10:14→10:15・12:15・12:29→12:30・13:00・16:30・19:30・20:30・21:30・22:00
  M 05:30 の再収録の再生・A の睡眠・席替え（View Room）・話しかけの取り違えなし・D の当たり判定・コレクション総数 363・
  runtime error・unhandled rejection・同一オリジン 404 = 0。席替えのスクリーンショット（列車・船）
Writes <out_dir>/uatfix4_qa_results_<vp>.json + screenshots. Nothing here changes production code."""
import asyncio, sys, json, os, time, math
from playwright.async_api import async_playwright

BASE, OUT = sys.argv[1].rstrip('/'), sys.argv[2]
OPT = dict(a.split('=', 1) for a in sys.argv[3:] if '=' in a)
CHROME = OPT.get('chrome', '/usr/bin/google-chrome')
ONLY = OPT.get('only')
VP = OPT.get('vp', 'pc')
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
os.makedirs(OUT, exist_ok=True)
PATH = f'{OUT}/uatfix4_qa_results_{ONLY or "all"}_{VP}.json'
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



COLL = "(() => { const c = DHT.collection; const s = c.summary(); return { got: s.got, total: s.total, rate: s.rate, per: Object.fromEntries(s.characters.map((p) => [p.character, [p.got, p.total]])) }; })()"
TS = "(() => { const t = DHT.timeControl.status(); const chip = document.querySelector('[data-room1=\"timeset\"]'); return { ...t, chip: chip && !chip.hidden, chipText: chip && chip.textContent.trim() }; })()"

async def portal_open(P):
    await P.ev("(() => { DHT.portal.close(); DHT.portal.open({}); })()")
    await P.pg.wait_for_timeout(500)

async def tap(P, sel):
    await (P.pg.click(sel) if VP == 'pc' else P.pg.tap(sel))
    await P.pg.wait_for_timeout(350)

async def set_time_ui(P, hh, mm):
    await portal_open(P)
    await tap(P, '#holo-portal [data-item="time"]')
    await P.pg.select_option('#holo-portal [data-tset="h"]', hh)
    await P.pg.select_option('#holo-portal [data-tset="m"]', mm)
    await tap(P, '#holo-portal [data-act="time-apply"]')
    return await P.ev(TS)


CH = """(ids) => Object.fromEntries(ids.map((id) => { const I = DHT.interior; const c = I.characters[id]; const p = I.residentPlacementSnapshot().find((x) => x.id === id);
  return [id, { loc: c.schedule && c.schedule.location, sleeping: !!(c.schedule && c.schedule.sleeping), start: c.schedule && c.schedule.startMinutes, slot: p && p.placement, zone: p && p.actualZone, visible: p && p.visible,
    pos: [+c.anchor.x.toFixed(2), +c.anchor.z.toFixed(2)], pose: c.pose || c.def.pose || null, voice: c.schedule && !c.schedule.sleeping ? DHT.audio.catalog?.resolve?.(c.schedule, I.vehicleKind ?? null) ?? null : null }]; }))"""
COLLIDE = """(id) => { const I = DHT.interior; const c = I.characters[id]; const mine = c.colliders.map((x) => x.col);
  const out = []; for (const col of I.colliders || []) { if (mine.includes(col) || !col.enabled || col.wall === undefined && false) continue;
    if (col.name && /^(view|sv):/.test(col.name)) { for (const m of mine) { if (m.min.x < col.max.x && col.min.x < m.max.x && m.min.z < col.max.z && col.min.z < m.max.z) out.push(col.name); } } }
  return { n: (I.colliders || []).length, hits: out, box: mine.map((m) => [m.min.x, m.max.x, m.min.z, m.max.z].map((v) => +v.toFixed(2))) }; }"""
LOCK = "(z) => DHT.interior.access ? DHT.interior.access.isLocked(z) : null"
SLOTS = {
  'train': {'r1': 'sofa-1', 'r2': 'sofa-2', 'r3': 'sofa-3', 'look': (-12.05, 1.95, -10.6, 2.3), 'walk': 'Corridor', 'walkzone': 'corridor'},
  'ship': {'r1': 'sofa-s1', 'r2': 'sofa-s2', 'r3': 'sofa-s3', 'look': (-10.0, 2.6, -8.2, 3.1), 'walk': 'Aft Observation Deck', 'walkzone': 'aft'},
}
slot_of = lambda s: (s or '').split('/')[2] if s and s.count('/') >= 2 else s

async def settime(P, m):
    ok = await P.ev(f"DHT.timeControl.set({m})")
    await P.pg.wait_for_timeout(1300)
    return ok

async def talk_check(P, tag, cid, want_voice, label):
    n, s = await P.talk(cid)
    expect(tag, n['target'] == cid and s and s['charId'] == cid and s['status'] == 'playing' and (want_voice is None or s['voiceId'] == want_voice), f'{label}：{cid} に話しかける（取り違えなし）→ {want_voice or "再生"}', [n, s])
    await P.close_talk()
    if VP == 'pc': await P.pg.keyboard.press('Escape')

async def run(browser, kind):
    tag = f'{kind}-{VP}'
    log(f'== {tag}')
    K = SLOTS[kind]
    P = Page(browser, tag)
    km = '200' if kind == 'train' else '1500'
    pg = await P.open(f'?date=2027-01-05&km={km}&prev={km}')
    await pg.wait_for_function("!!DHT.collection", timeout=60000)
    await P.ev(PAD)
    await P.board(kind)
    c0 = await P.ev(COLL)
    expect(tag, c0['total'] == 365 and c0['per']['cat'][1] == 40 and c0['per']['rabbit'][1] == 39, 'コレクション総数 365（A 40・M 39：会話は消えていない）', c0)
    ALL = ['rin', 'monkey', 'squirrel', 'duck', 'dog', 'cat', 'pony', 'tiger', 'rabbit']
    # ---- 05:45（TIME SETTINGS の UI）：A は自室で睡眠・M は起きている（再収録の音声）
    t = await set_time_ui(P, '05', '45')
    expect(tag, t['set'] and t['current'] == '05:45', 'TIME SETTINGS：05:45 を適用', t)
    await P.ev("DHT.portal.close()")
    await P.ev("DHT.interior.jumpTo('room3')")
    await pg.wait_for_timeout(1500)
    await P.wait_models(['cat', 'rabbit'])
    C = await P.ev(CH, ['cat', 'rabbit'])
    expect(tag, C['cat']['loc'] == 'Room3' and C['cat']['sleeping'] and C['rabbit']['loc'] == 'Room3' and not C['rabbit']['sleeping'], '05:45：A は Room3 で睡眠・M は Room3 で起きている', C)
    expect(tag, (await P.ev(LOCK, 'room3')) is False, '05:45：Room3 は Lock しない（M が起きている）')
    await talk_check(P, tag, 'rabbit', 'M_0530_u341', '05:45 M')
    txt = await P.ev(TALK)
    await pg.screenshot(path=f'{OUT}/{tag}_0545_room3.png')
    # ---- 06:14 → 06:15：A は起床（Room3「朝って、どうしてこんなに早く来るのかしら」）
    await settime(P, 374)
    C = await P.ev(CH, ['cat'])
    expect(tag, C['cat']['loc'] == 'Room3' and C['cat']['sleeping'], '06:14：A は Room3 で睡眠', C)
    await settime(P, 375)
    await P.ev("DHT.interior.jumpTo('room3')")
    await pg.wait_for_timeout(1200)
    C = await P.ev(CH, ['cat'])
    expect(tag, C['cat']['loc'] == 'Room3' and not C['cat']['sleeping'] and C['cat']['start'] == 375, '06:15：A は Room3 で起きている（06:15–06:30）', C)
    await talk_check(P, tag, 'cat', '06_cat_normal_01', '06:15 A「朝って…」')
    # ---- 06:30・06:45：A は散歩（旧 06:00 / 06:30 のセリフ）
    for m, hh, voice in ((390, '06:30', '06_cat_normal_02'), (405, '06:45', 'A_0630_r217')):
        await settime(P, m)
        await P.ev(f"DHT.interior.jumpTo('{K['walkzone']}')")
        await pg.wait_for_timeout(1500)
        await P.wait_models(['cat'])
        C = await P.ev(CH, ['cat'])
        expect(tag, C['cat']['loc'] == K['walk'] and not C['cat']['sleeping'] and C['cat']['start'] == m, f'{hh}：A は {K["walk"]}（{hh} 開始の区間）', C)
        await talk_check(P, tag, 'cat', voice, f'{hh} A')
    # ---- 08:15・08:45：M は 3 人掛けの左端（C の左隣 / H と同じソファー）
    await P.ev("DHT.interior.jumpTo('viewroom')")
    for m, hh, mates in ((495, '08:15', ('monkey', 'duck', 'rabbit')), (525, '08:45', ('duck', 'rabbit'))):
        t = await set_time_ui(P, hh[:2], hh[3:]) if hh == '08:15' else None
        if t: await P.ev("DHT.portal.close()")
        else: await settime(P, m)
        await P.ev("DHT.interior.jumpTo('viewroom')")
        await pg.wait_for_timeout(1500)
        await P.wait_models(list(mates))
        C = await P.ev(CH, list(mates))
        want = {'monkey': K['r2'], 'duck': K['r1'], 'rabbit': K['r3']}
        expect(tag, all(slot_of(C[i]['slot']) == want[i] for i in mates), f'{hh}：' + '・'.join(f'{i} {want[i]}' for i in mates), {i: C[i]['slot'] for i in mates})
        lx, lz, tx, tz = K['look']
        await P.look(lx, lz, tx, tz, -12, f'{tag}_{hh.replace(":", "")}_viewroom')
        for cid in mates: await talk_check(P, tag, cid, None, f'{hh} View Room')
    # ---- 08:15：A は Room3「ドーミーインの朝風呂」（旧 05:30 の会話）
    await settime(P, 495)
    await P.ev("DHT.interior.jumpTo('room3')")
    await pg.wait_for_timeout(1500)
    await P.wait_models(['cat'])
    await talk_check(P, tag, 'cat', 'A_0530_r215', '08:15 A「ドーミーインの朝風呂」')
    await settime(P, 480)
    C = await P.ev(CH, ['cat'])
    expect(tag, C['cat']['start'] == 480 and C['cat']['loc'] == 'Room3', '08:00：A は Room3「大浴場」（08:00–08:15）', C)
    # ---- 09:44 → 09:45：A は「今から寝る」→ 睡眠（列車は同室の Sy も寝ている → Lock）
    await settime(P, 584)
    C = await P.ev(CH, ['cat'])
    expect(tag, C['cat']['loc'] == 'Room3' and not C['cat']['sleeping'] and C['cat']['voice'] in (None, 'A_0930_r223'), '09:44：A は起きている（「今から寝る」）', C)
    await settime(P, 585)
    C = await P.ev(CH, ['cat'])
    lk = await P.ev(LOCK, 'room3')
    # 【DemureBreaker】列車の D が 09:30–11:00 に Room 3 で起きている → 列車でも Lock しない（旧：Lock = kind == 'train'）
    expect(tag, C['cat']['sleeping'] and C['cat']['loc'] == 'Room3' and lk is False, '09:45：A は Room3 で睡眠（Room3 は Lock しない：列車は D・船は Y が起きている）', [C, lk])
    # ---- 10:14 → 10:15
    await settime(P, 614)
    C = await P.ev(CH, ['cat'])
    expect(tag, C['cat']['sleeping'], '10:14：A は睡眠', C)
    await settime(P, 615)
    C = await P.ev(CH, ['cat'])
    expect(tag, not C['cat']['sleeping'] and C['cat']['start'] == 615 and (await P.ev(LOCK, 'room3')) is False, '10:15：A は起きる（「毛布」）・Room3 は Lock していない', C)
    # ---- 12:15：787 のセリフ（既存の収録）
    await settime(P, 735)
    await P.ev("DHT.interior.jumpTo('room3')")
    await pg.wait_for_timeout(1500)
    await P.wait_models(['cat'])
    await talk_check(P, tag, 'cat', 'A_1230_r229', '12:15 A')
    txt = await P.ev(TALK)
    # （閉じた後なので字幕は state から）
    st = await P.ev("DHT.interior.characters.cat.schedule.dialogue")
    expect(tag, st == '飛行機は斜め前から見る787が好きね。あの翼の反り方が綺麗なのよ。', '12:15：A の字幕は 787 のセリフ', st)
    # ---- 12:29 → 12:30 → 13:00
    await settime(P, 749)
    C = await P.ev(CH, ['cat'])
    expect(tag, not C['cat']['sleeping'] and C['cat']['start'] == 735, '12:29：A は起きている（787）', C)
    await settime(P, 750)
    C = await P.ev(CH, ['cat'])
    expect(tag, C['cat']['sleeping'] and C['cat']['loc'] == 'Room3', '12:30：A は Room3 で昼寝', C)
    await settime(P, 780)
    C = await P.ev(CH, ['cat'])
    expect(tag, not C['cat']['sleeping'] and C['cat']['loc'] == 'Dining & Lounge', '13:00：A は Dining & Lounge（既存どおり）', C)
    # ---- 16:15：C（sofa-2・16:00–16:30）がいる時刻。D の体が C の前を塞がず、C に話しかけられる
    await settime(P, 975)
    await P.ev("DHT.interior.jumpTo('viewroom')")
    await pg.wait_for_timeout(1500)
    await P.wait_models(['monkey', 'pony'])
    C = await P.ev(CH, ['monkey', 'pony'])
    expect(tag, slot_of(C['monkey']['slot']) == K['r2'] and slot_of(C['pony']['slot']) == 'floor-sofa-left', f'16:15：C {K["r2"]}・D はソファーの左側の床', C)
    lx, lz, tx, tz = K['look']
    await P.look(lx, lz, tx, tz, -14, f'{tag}_1615_viewroom')
    await talk_check(P, tag, 'monkey', None, '16:15 C（D の当たり判定が塞がない）')
    await talk_check(P, tag, 'pony', None, '16:15 D')
    # ---- 16:30：D はソファーの左側の床・C/H/Y/D に話しかけられる
    t = await set_time_ui(P, '16', '30')
    await P.ev("DHT.portal.close()")
    await P.ev("DHT.interior.jumpTo('viewroom')")
    await pg.wait_for_timeout(1500)
    vr = [i for i in ALL if (await P.ev(CH, [i]))[i]['loc'] == 'View Room']
    await P.wait_models(vr)
    C = await P.ev(CH, vr)
    col = await P.ev(COLLIDE, 'pony')
    expect(tag, slot_of(C['pony']['slot']) == 'floor-sofa-left' and not col['hits'], '16:30：D はソファーの左側の床（家具の当たり判定と重ならない）', [C['pony'], col])
    lx, lz, tx, tz = K['look']
    await P.look(lx, lz, tx, tz, -14, f'{tag}_1630_viewroom')
    for cid in vr: await talk_check(P, tag, cid, None, f'16:30 View Room（{"+".join(vr)}）')
    R['data'][f'{tag}_1630'] = {'occupants': vr, 'pony': C['pony'], 'collide': col}
    # ---- 19:30：リンさんは左端・M は右端
    await settime(P, 1170)
    await P.ev("DHT.interior.jumpTo('viewroom')")
    await pg.wait_for_timeout(1500)
    await P.wait_models(['rin', 'rabbit'])
    C = await P.ev(CH, ['rin', 'rabbit'])
    expect(tag, slot_of(C['rin']['slot']) == K['r3'] + '-rin' and slot_of(C['rabbit']['slot']) == K['r1'], f'19:30：リンさん {K["r3"]}（左端）・M {K["r1"]}（右端）', C)
    await P.look(lx, lz, tx, tz, -12, f'{tag}_1930_viewroom')
    rx, rz = C['rin']['pos']
    await P.look(rx - 0.45, rz + 1.3, rx - 0.35, rz, -16, f'{tag}_1930_rin_side')  # 横から：ひざ掛けとソファーの座面・前の縁（貫通しない）
    for cid in ('rin', 'rabbit'): await talk_check(P, tag, cid, None, '19:30 View Room')
    # ---- 20:30・21:30：M は右端（A は sofa-3）
    for m, hh in ((1230, '20:30'), (1290, '21:30')):
        await settime(P, m)
        await P.ev("DHT.interior.jumpTo('viewroom')")
        await pg.wait_for_timeout(1500)
        vr = [i for i in ALL if (await P.ev(CH, [i]))[i]['loc'] == 'View Room']
        await P.wait_models(vr)
        C = await P.ev(CH, vr)
        expect(tag, slot_of(C['rabbit']['slot']) == K['r1'] and ('cat' not in C or slot_of(C['cat']['slot']) == K['r3']), f'{hh}：M {K["r1"]}（右端）・A {K["r3"]}', {i: C[i]['slot'] for i in vr})
        await P.look(lx, lz, tx, tz, -12, f'{tag}_{hh.replace(":", "")}_viewroom')
        for cid in vr: await talk_check(P, tag, cid, None, f'{hh} View Room（{"+".join(vr)}）')
    # ---- 22:00：M は自室・View Room の席は元へ
    await settime(P, 1320)
    C = await P.ev(CH, ['rabbit', 'rin'])
    expect(tag, C['rabbit']['loc'] == 'Room3' and C['rin']['loc'] == 'Room1', '22:00：M は Room3・リンさんは Room1（席替えは残らない）', C)
    # ---- 時間外は元の置き場所（M 10:00 散歩・D 17:00 Dining・リンさん View Room に戻らない）
    await settime(P, 600)
    C = await P.ev(CH, ['rabbit'])
    expect(tag, C['rabbit']['loc'] == K['walk'], '10:00：M は散歩（ソファーに残らない）', C)
    await settime(P, 1020)
    C = await P.ev(CH, ['pony'])
    expect(tag, C['pony']['loc'] == 'Dining & Lounge' and 'floor-sofa-left' not in (C['pony']['slot'] or ''), '17:00：D は Dining & Lounge（床の席替えは残らない）', C)
    cons = await P.ev(CONSIST)
    expect(tag, not cons, '住人の state と置き場所が一致', cons)
    await P.runtime(tag)
    R['data'][tag] = {'audioRequests': len(P.audio_req)}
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
