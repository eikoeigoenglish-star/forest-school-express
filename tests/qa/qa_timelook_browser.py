"""【TimeLook】TIME SETTINGS の時刻で空・照明が切り替わることのブラウザ確認（共通部分は qa_collection_browser.py と同じ）
【Collection】DIALOGUE COLLECTION・TIME SETTINGS・会話の共通化のブラウザ確認（共通部分は tests/qa/qa_uatfix_browser.py と同じ）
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
PATH = f'{OUT}/timelook_qa_results_{VP}.json'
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



COLL = "(() => DHT.collection.summary().got)()"
LOOK = """(async () => { const { modeAt } = await import('./js/timeofday.js'); const I = DHT.interior; const tc = DHT.timeControl;
  let objs = 0, lights = 0, vis = 0; I.scene.traverse((o) => { objs++; if (o.isLight) lights++; }); I.scene.traverseVisible(() => { vis++; });
  let mobjs = 0; DHT.scene.traverse(() => { mobjs++; });
  const chip = document.querySelector('[data-room1="timeset"]');
  return { set: tc.status().set, current: tc.status().current, real: tc.status().real, todMode: DHT.tod.mode, expect: modeAt(tc.visualNow()).mode, realMode: modeAt(Date.now()).mode,
    roomMode: I.timeMode, lookKey: I.lookKey, hemi: +I.hemi.intensity.toFixed(3), sun: +I.sun.intensity.toFixed(3), exposure: +DHT.renderer.toneMappingExposure.toFixed(3),
    fog: I.scene.fog ? '#' + I.scene.fog.color.getHexString() : null, vehicleLit: DHT.tod.look.vehicle, objs, vis, lights, mobjs, zone: I.zone?.id, chip: chip && !chip.hidden,
    sched: I.residentPlacementSnapshot().map((p) => p.id + ':' + p.schedule + ':' + p.placement).sort().join(','),
    meals: JSON.stringify(I.mealPropSnapshot().map((m) => [m.residentId, m.type, m.smoke, m.slot]).sort()), events: JSON.stringify(I.events.snapshot()) }; })()"""
TIMES = [('00', '00'), ('03', '00'), ('06', '00'), ('09', '00'), ('12', '00'), ('15', '00'), ('17', '30'), ('19', '00'), ('23', '59')]
SHOTS = {'06:00': '早朝0600', '12:00': '昼1200', '17:30': '夕方1730', '03:00': '深夜0300', '07:30': '朝の時間帯0730', '16:30': '夕方の時間帯1630'}
VIEW = {'train': 'viewroom', 'ship': 'aft'}

async def portal_open(P):
    await P.ev("(() => { DHT.portal.close(); DHT.portal.open({}); })()")
    await P.pg.wait_for_timeout(500)

async def tap(P, sel):
    await (P.pg.click(sel) if VP == 'pc' else P.pg.tap(sel))
    await P.pg.wait_for_timeout(250)

async def set_ui(P, hh, mm):
    """TIME SETTINGS を画面から操作して適用（直後＝次のフレームを待たずに状態を読む）"""
    await portal_open(P)
    await tap(P, '#holo-portal [data-item="time"]')
    await P.pg.select_option('#holo-portal [data-tset="h"]', hh)
    await P.pg.select_option('#holo-portal [data-tset="m"]', mm)
    await (P.pg.click if VP == 'pc' else P.pg.tap)('#holo-portal [data-act="time-apply"]')
    return await P.ev(LOOK)

async def reset_ui(P):
    await portal_open(P)
    await tap(P, '#holo-portal [data-item="time"]')
    await (P.pg.click if VP == 'pc' else P.pg.tap)('#holo-portal [data-act="time-reset"]')
    return await P.ev(LOOK)

async def shot(P, tag, name, kind=None):
    await P.ev("DHT.portal.close()")
    if kind: await P.ev(f"DHT.interior.jumpTo('{VIEW[kind]}')")  # 比較のため毎回同じ位置・向き
    await P.pg.wait_for_timeout(1800)
    await P.ev("(() => { const d = document.getElementById('schedule-debug'); if (d) d.style.visibility = 'hidden'; })()")
    await P.pg.screenshot(path=f'{OUT}/{tag}_{name}.png')
    await P.ev("(() => { const d = document.getElementById('schedule-debug'); if (d) d.style.visibility = ''; })()")

def ok_look(L):
    return L['todMode'] == L['expect'] and L['roomMode'] == L['todMode']

async def run(browser, kind):
    tag = f'{kind}-{VP}'
    log(f'== {tag}')
    P = Page(browser, tag)
    km = '200' if kind == 'train' else '1500'
    pg = await P.open(f'?date=2027-01-05&km={km}&prev={km}')
    await pg.wait_for_function("!!DHT.collection && !!DHT.tod", timeout=60000)
    await P.ev(PAD)
    await P.board(kind)
    await P.ev(f"DHT.interior.jumpTo('{VIEW[kind]}')")
    await pg.wait_for_timeout(1500)
    L0 = await P.ev(LOOK)
    expect(tag, not L0['set'] and L0['todMode'] == L0['realMode'] and L0['roomMode'] == L0['realMode'], '初回は実時間の空・照明（実時間モード）', L0)
    J = "JSON.stringify((() => { const j = DHT.journeyStatus(); return ['currentJourneyState','date','rawDistance','effectiveDistance','effectiveTrainDistance','effectiveShipDistance','trainAvailable','shipAvailable'].map((k) => j[k]); })()) + '|' + (DHT.vehicles.liveKm ?? '') + '|' + new Date().toISOString().slice(0, 10)"
    j0 = await P.ev(J)
    # 会話を 1 件取得しておく（取得履歴が残るかの確認用）
    await P.ev("DHT.timeControl.set(615)")
    await P.ev("DHT.interior.jumpTo('room1')")
    await pg.wait_for_timeout(1500)
    await P.wait_models(['rin'])
    await P.talk('rin')
    await P.close_talk()
    got0 = await P.ev(COLL)
    expect(tag, got0 >= 1, '会話を取得（取得履歴の確認用）', got0)
    await P.ev("DHT.timeControl.reset()")
    await P.ev(f"DHT.interior.jumpTo('{VIEW[kind]}')")
    await pg.wait_for_timeout(1200)
    base = await P.ev(LOOK)
    R['data'][tag] = {'times': {}}
    # ---- 指定の 9 時刻（画面から操作）
    for hh, mm in TIMES:
        L = await set_ui(P, hh, mm)
        R['data'][tag]['times'][f'{hh}:{mm}'] = L
        expect(tag, L['current'] == f'{hh}:{mm}' and L['set'] and ok_look(L), f'{hh}:{mm}：空・照明 = {L["todMode"]}（既存の判定どおり）・車内も同じ look に即時', {k: L[k] for k in ('todMode', 'expect', 'roomMode', 'lookKey', 'hemi', 'exposure', 'fog')})
        expect(tag, L['lights'] == base['lights'] and L['mobjs'] == base['mobjs'], f'{hh}:{mm}：照明の数・MAP のオブジェクト数は変わらない（ライトの重複なし）', [L['lights'], L['mobjs'], base['lights'], base['mobjs']])
        if f'{hh}:{mm}' in SHOTS: await shot(P, tag, SHOTS[f'{hh}:{mm}'], kind)
    for hh, mm in (('07', '30'), ('16', '30')):
        L = await set_ui(P, hh, mm)
        R['data'][tag]['times'][f'{hh}:{mm}'] = L
        expect(tag, ok_look(L), f'{hh}:{mm}（参考：朝 / 夕方の時間帯）：{L["todMode"]}', {k: L[k] for k in ('todMode', 'expect', 'roomMode')})
        await shot(P, tag, SHOTS[f'{hh}:{mm}'], kind)
    # ---- 2 周目：同じ時刻なら表示中のオブジェクト数も同じ・全体の数も増え続けない（料理・小物は時刻で出し入れ。重複・残留なし）
    first = R['data'][tag]['times']
    second = {}
    for hh, mm in TIMES:
        await P.ev(f"DHT.timeControl.set({{ hour: {int(hh)}, minute: {int(mm)} }})")
        await pg.wait_for_timeout(700)
        second[f'{hh}:{mm}'] = await P.ev(LOOK)
    diff = {k: [x for x in ('todMode', 'roomMode', 'hemi', 'fog', 'exposure', 'sched', 'meals', 'events') if first[k][x] != second[k][x]] for k in second}
    diff = {k: v for k, v in diff.items() if v}
    # 3 周目：オブジェクトの総数が 2 周目と同じ（初めて出す料理・小物の作成は 1 周目〜2 周目で済む。その後は増えない）
    third = {}
    for hh, mm in TIMES:
        await P.ev(f"DHT.timeControl.set({{ hour: {int(hh)}, minute: {int(mm)} }})")
        await pg.wait_for_timeout(700)
        third[f'{hh}:{mm}'] = await P.ev(LOOK)
    R['data'][tag]['objsByCycle'] = [first['23:59']['objs'], second['23:59']['objs'], third['23:59']['objs']]
    expect(tag, not diff and third['23:59']['objs'] == second['23:59']['objs'] and all(x['lights'] == base['lights'] for x in second.values()), '2 周目・3 周目：各時刻の空・照明・配置・料理 / 煙・イベントが 1 周目と同じ、照明の数は不変、オブジェクトの総数は 2 周目以降増えない（重複・残留なし）', {'diff': diff, 'objs': R['data'][tag]['objsByCycle']})
    # ---- 重点：12:00 → 03:00 → 12:00、23:59 → 00:00
    a = await set_ui(P, '12', '00'); b = await set_ui(P, '03', '00'); c = await set_ui(P, '12', '00')
    expect(tag, a['todMode'] == c['todMode'] == 'day' and b['todMode'] == 'night' and all(ok_look(x) for x in (a, b, c)) and a['hemi'] == c['hemi'] and a['fog'] == c['fog'] and a['exposure'] == c['exposure'], '12:00 → 03:00 → 12:00：昼 → 夜 → 昼（12:00 の見た目に正確に戻る）', [(x['todMode'], x['hemi'], x['fog'], x['exposure']) for x in (a, b, c)])
    d = await set_ui(P, '23', '59'); e = await set_ui(P, '00', '00')
    expect(tag, d['todMode'] == e['todMode'] == 'night' and ok_look(d) and ok_look(e) and e['current'] == '00:00', '23:59 → 00:00：夜のまま（日付は変わらない）', [d['todMode'], e['todMode'], e['current']])
    # ---- 短時間に繰り返し変更（API・1 フレームも待たない）
    seq = [180, 720, 1050, 360, 1439, 0, 540, 900, 1140, 720, 200, 1000]
    await P.ev("(seq) => { for (const m of seq) DHT.timeControl.set(m); }", seq)
    f = await P.ev(LOOK)
    await pg.wait_for_timeout(1500)
    f2 = await P.ev(LOOK)
    expect(tag, f['current'] == '16:40' and ok_look(f) and ok_look(f2) and f2['hemi'] == f['hemi'] and f2['lights'] == base['lights'], '短時間の連続変更：最後の時刻（16:40）の見た目で止まる・重複なし', [f['todMode'], f2['todMode'], f2['objs'], f2['lights']])
    # ---- 設定時刻のまま部屋を移動
    await P.ev("DHT.timeControl.set(180)")
    for z in (['room1', 'lounge', 'corridor', 'viewroom'] if kind == 'train' else ['room4', 'lounge', 'viewroom', 'aft']):
        await P.ev(f"DHT.interior.jumpTo('{z}')")
        await pg.wait_for_timeout(900)
        L = await P.ev(LOOK)
        expect(tag, L['current'] == '03:00' and L['todMode'] == 'night' and ok_look(L) and L['lights'] == base['lights'], f'03:00 のまま {z} へ移動：夜の見た目を保つ', {k: L[k] for k in ('zone', 'todMode', 'roomMode', 'lights')})
    # ---- 実時間に戻す
    r = await reset_ui(P)
    expect(tag, not r['set'] and r['todMode'] == r['realMode'] and r['roomMode'] == r['realMode'] and not r['chip'] and r['current'] == r['real'], '実時間に戻す：住人・空・照明とも現在の JST へ', {k: r[k] for k in ('current', 'real', 'todMode', 'realMode', 'roomMode', 'chip')})
    j1 = await P.ev(J)
    expect(tag, j0 == j1, '日付・旅の進み具合・列車 / 船の位置（km）は変わらない', [j0, j1])
    # ---- 再読み込み：実時間・取得履歴は残る
    await P.ev("DHT.timeControl.set(180)")
    await pg.reload(wait_until='load')
    await pg.wait_for_function(READY, timeout=300000)
    await pg.wait_for_function("!!DHT.collection && !!DHT.tod", timeout=60000)
    await P.ev(PAD)
    await P.board(kind)
    L = await P.ev(LOOK)
    got1 = await P.ev(COLL)
    expect(tag, not L['set'] and L['todMode'] == L['realMode'] and L['roomMode'] == L['realMode'] and got1 == got0, '再読み込み：実時間の空・照明に戻り、DIALOGUE COLLECTION の取得履歴は残る', [L['todMode'], L['realMode'], got0, got1])
    await P.runtime(tag)
    await P.close()

async def run_shots(browser, kind):
    """比較スクリーンショットだけ（同じ位置・向きで時刻だけ変える）"""
    tag = f'{kind}-{VP}'
    P = Page(browser, tag)
    km = '200' if kind == 'train' else '1500'
    pg = await P.open(f'?date=2027-01-05&km={km}&prev={km}')
    await pg.wait_for_function("!!DHT.collection && !!DHT.tod", timeout=60000)
    await P.ev(PAD)
    await P.board(kind)
    await P.ev("DHT.timeControl.set(0)")  # 住人の少ない時刻で基準の位置・向きを取る
    await P.ev(f"DHT.interior.jumpTo('{VIEW[kind]}')")
    await pg.wait_for_timeout(1200)
    cam = await P.ev("(() => { const p = DHT.interior.player; return { x: p.pos.x, z: p.pos.z, h: p.heading, pitch: DHT.interior.viewPitch }; })()")
    for hh, mm in [('06', '00'), ('07', '30'), ('12', '00'), ('16', '30'), ('17', '30'), ('03', '00')]:
        L = await set_ui(P, hh, mm)
        expect(tag, ok_look(L), f'shot {hh}:{mm} {L["todMode"]}', None)
        await P.ev("DHT.portal.close()")
        await P.ev("(c) => { const I = DHT.interior; I.teleport(c.x, c.z, c.h); I.viewPitch = c.pitch; }", cam)  # 比較のため毎回同じ位置・向き
        await shot(P, tag, SHOTS[f'{hh}:{mm}'])
    await P.runtime(tag)
    await P.close()

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=CHROME, args=ARGS)
        for kind in (['train', 'ship'] if not ONLY else [ONLY]):
            try:
                await (run_shots if OPT.get('shots') else run)(browser, kind)
            except Exception as e:
                expect(f'{kind}-{VP}', False, f'exception {e!r}')
        await browser.close()
    R['meta']['finished'] = time.strftime('%Y-%m-%dT%H:%M:%S')
    R['meta']['passed'] = sum(1 for c in R['checks'] if c['ok'])
    R['meta']['total'] = len(R['checks'])
    save()
    log(f"done {R['meta']['passed']}/{R['meta']['total']}")

asyncio.run(main())
