"""【YearEnd】12/24 からのキャラクター登場と年末の限定イベントのブラウザ確認（PC 1440×900・スマートフォン 390×844 のエミュレーション）
Usage: python3 -I tests/qa/qa_yearend_browser.py <url> <out_dir> only=boundary|talk|shots|ship|special vp=pc|sp
  共通部分（Page・ニュースの GAS のモック・tap など）は tests/qa/qa_demure_browser.py の先頭（async def run の前まで）を読み込んで使う。
  boundary … 境界 7 つ（日付は DHT.debug.setJourney、時刻は DHT.debug.setTime "HHMM"）。乗ったまま切り替えて、住人・席・会話・料理・煙・Lock・重複を確かめる
  talk     … クリスマス・大晦日・除夜の鐘で 9 人全員に話しかけ、字幕と音声（voiceId・再生）が一致すること
  shots    … 代表スクリーンショット（ケーキと赤い煙・年越しそばと緑の煙・湯気・除夜の鐘のソファー・View Room）
  ship     … 出発前（12/24・12/25・12/31）は船に乗れない（Ship ボタンなし・住人 0）。既存の進行仕様のまま
  reach    … 区画の入口から歩いて（家具・住人の当たり判定を通らずに）全員に話しかけられること（2026-12-21：リンさんに話しかけられなくならないか）
  special  … DIALOGUE COLLECTION の SPECIAL DIALOGUES（12/25 公開前・12/26 クリスマス公開・12/31 / 1/1 大晦日と除夜の鐘）・再生
"""
import sys, os, json, time, asyncio

HERE = os.path.dirname(os.path.abspath(__file__))
_src = open(os.path.join(HERE, 'qa_demure_browser.py'), encoding='utf-8').read()
exec(compile(_src[:_src.index('async def run(browser, kind):')], 'qa_demure_browser.py', 'exec'))
PATH = f'{OUT}/yearend_qa_results_{ONLY}_{VP}.json'
R = {'checks': [], 'failures': [], 'runtime': {}, 'data': {}, 'meta': {'base': BASE, 'vp': VP, 'only': ONLY, 'started': time.strftime('%Y-%m-%dT%H:%M:%S')}}
def save(): json.dump(R, open(PATH, 'w'), ensure_ascii=False, indent=1)
def expect(tag, cond, msg, data=None):
    R['checks'].append({'tag': tag, 'ok': bool(cond), 'msg': msg, **({'data': data} if data is not None else {})})
    if not cond:
        R['failures'].append(f'{tag}: {msg} {json.dumps(data, ensure_ascii=False, default=str)[:600] if data is not None else ""}')
        log('  FAIL', tag, msg, json.dumps(data, ensure_ascii=False, default=str)[:900] if data is not None else '')
    else:
        log('  ok  ', tag, msg)
    save()

HIDE = "(() => { const d = document.getElementById('schedule-debug'); if (d) d.style.visibility = 'hidden'; })()"

async def set_time(P, hhmm, wait=1500):
    ok = await P.ev(f"DHT.debug.setTime('{hhmm}')")
    await P.pg.wait_for_timeout(wait)
    m = await P.ev("DHT.interior?.placer?.minute ?? null")
    want = int(hhmm[:2]) * 60 + int(hhmm[2:])
    if ok is not True or m != want:
        expect(f'time-{VP}', False, f'schedule clock を {hhmm} にできない', {'ok': ok, 'placerMinute': m})

async def set_date(P, date, wait=1500):
    r = await P.ev(f"DHT.debug.setJourney({{ date: '{date}', km: 0 }})")
    await P.pg.wait_for_timeout(wait)
    if not r or not r.get('ok'):
        expect(f'date-{VP}', False, f'日付を {date} にできない', r)
    return r

# 室内の状態：住人（置き場所・会話・表示）・アプリの判定（journeyresidents）との一致・料理と煙・Lock・重複
STATE = """async () => {
  const I = DHT.interior;
  const JR = await import('./js/journeyresidents.js');
  const PL = await import('./js/interior/residentplacement.js');
  const m = I.placer.minute;
  const want = JR.getJourneyAllResidentStates(m, I.kind);
  const snap = Object.fromEntries(I.residentPlacementSnapshot().map((p) => [p.id, p]));
  const res = {};
  const bad = [];
  for (const [id, c] of Object.entries(I.characters)) {
    const w = want.find((s) => s.residentId === id) ?? null;
    const p = snap[id];
    res[id] = { loc: c.schedule?.location ?? null, slot: p?.placement ?? null, zone: p?.actualZone ?? null, visible: !!p?.visible, unplaced: !!p?.unplaced, dlg: c.schedule?.dialogue ?? null, scene: c.schedule ? (c.schedule.yearEndScene ?? (c.schedule.journeyOverride ? 'prelaunch' : c.schedule.calendarOverride ? 'newyear' : 'schedule')) : 'none' };
    if (!w) { if (c.schedule || !p?.unplaced) bad.push(id + ':should-be-absent'); continue; }
    if (c.schedule !== w) bad.push(id + ':state');
    const r = PL.resolvePlacement(I.kind, id, w.location, w);
    const key = r.ok ? r.key : null;
    if (p?.placement !== key) bad.push(id + ':placement ' + p?.placement + ' != ' + key);
    if (p?.unplaced || !p?.visible && false) bad.push(id + ':unplaced');
    if (r.ok && p?.expectedZone && p.roomId !== p.expectedZone) bad.push(id + ':zone ' + p.roomId + '!=' + p.expectedZone);
  }
  // 料理・煙（見えている slot）と、同じ slot に 2 つ以上の料理・煙が出ていないこと
  const meals = I.mealPropSnapshot().map((x) => [x.residentId, x.type, x.smoke, x.slot]);
  let dupMeal = 0, smokeShown = 0;
  for (const s of I.meals.slots.values()) {
    const vm = Object.values(s.meshes).filter((x) => x.visible).length;
    const vs = Object.values(s.smoke).filter((x) => x.group.visible).length;
    if (s.group.visible && vm !== 1) dupMeal++;
    if (vs > 1) dupMeal++;
    if (s.group.visible) smokeShown += vs;
  }
  // Room Lock（部屋は全員 awake → Lock なし）
  const locked = Object.values(I.access.rooms).filter((r) => r.locked).map((r) => r.roomId);
  // 3D の住人の重複（住人の Group が scene の中に 1 つずつ）
  let groupsInScene = 0;
  for (const c of Object.values(I.characters)) { let n = 0; I.scene.traverse((o) => { if (o === c.group) n++; }); groupsInScene += n === 1 ? 1 : 100; }
  return { minute: m, mode: I.placer.mode, count: want.length, res, bad, meals, dupMeal, smokeShown, locked, groups: Object.values(I.characters).length, groupsInScene };
}"""

EXPECT_MEALS = {
    'christmas': [['rin', 'xmas_cake', 'red', 'lounge-4']],
    'omisoka': [['rin', 'toshikoshi_soba_green', 'green', 'lounge-4'], ['duck', 'toshikoshi_soba', 'steam', 'lounge-3'], ['cat', 'toshikoshi_soba', 'steam', 'floor-roundtable']],
}

async def check(P, tag, label, scene):
    s = await P.ev(STATE)
    R['data'][f'{tag}:{label}'] = s
    scenes = sorted(set(v['scene'] for v in s['res'].values()))
    if scene == 'none':
        expect(tag, s['count'] == 0 and all(v['unplaced'] for v in s['res'].values()), f'{label}：住人なし（全員非表示）', s['res'])
    else:
        expect(tag, s['count'] == 9 and scenes == [scene] and not s['bad'], f'{label}：9 人とも「{scene}」・置き場所と会話がアプリの判定と一致', {'scenes': scenes, 'bad': s['bad']})
        # visible は見えている区画だけ（culling）なので、置き場所があること（unplaced でない）で確かめる
        expect(tag, all(not v['unplaced'] for v in s['res'].values()), f'{label}：9 人とも置き場所あり（非表示の人なし）', {k: [v['loc'], v['slot']] for k, v in s['res'].items() if v['unplaced']})
    got = sorted(s['meals'])
    want = sorted(EXPECT_MEALS.get(scene, []))
    expect(tag, got == want, f'{label}：料理と煙 {want if want else "なし"}', got)
    expect(tag, s['dupMeal'] == 0 and s['smokeShown'] == len([m for m in want if m[2]]), f'{label}：料理・煙の重複なし（煙 {s["smokeShown"]}）', [s['dupMeal'], s['smokeShown']])
    if scene != 'schedule':  # 1/2 からは通常の schedule（睡眠中の部屋は Lock：既存仕様）
        expect(tag, not s['locked'], f'{label}：Lock された部屋なし', s['locked'])
    expect(tag, s['groups'] == 9 and s['groupsInScene'] == 9, f'{label}：住人のモデルは 9 体・重複なし', [s['groups'], s['groupsInScene']])
    return s

async def boundary(browser):
    tag = f'boundary-train-{VP}'
    log('==', tag)
    P = Page(browser, tag)
    pg = await P.open('?date=2026-12-23&debug=1')
    await P.board('train')
    st = await P.ev("DHT.journeyStatus()")
    expect(tag, st['currentJourneyState'] == 'PRELAUNCH_EMPTY' and st['trainResidentCount'] == 0, '12/23：出発前・無人', [st['currentJourneyState'], st['trainResidentCount']])
    steps = [
        ('2026-12-23', '2359', 'none', '12/23 23:59'), ('2026-12-24', '0000', 'prelaunch', '12/24 00:00'),
        ('2026-12-24', '2359', 'prelaunch', '12/24 23:59'), ('2026-12-25', '0000', 'christmas', '12/25 00:00'),
        ('2026-12-25', '2359', 'christmas', '12/25 23:59'), ('2026-12-26', '0000', 'prelaunch', '12/26 00:00'),
        ('2026-12-31', '1159', 'prelaunch', '12/31 11:59'), ('2026-12-31', '1200', 'omisoka', '12/31 12:00'),
        ('2026-12-31', '2059', 'omisoka', '12/31 20:59'), ('2026-12-31', '2100', 'joya', '12/31 21:00'),
        ('2026-12-31', '2359', 'joya', '12/31 23:59'), ('2027-01-01', '0000', 'newyear', '1/1 00:00'),
        ('2027-01-01', '2359', 'newyear', '1/1 23:59'), ('2027-01-02', '0000', 'schedule', '1/2 00:00'),
    ]
    cur = '2026-12-23'
    for date, hhmm, scene, label in steps:
        if date != cur:
            # 日付が変わる：時刻を先に 00:00 にしてから日付（日付の境界と同じ順）
            await set_time(P, hhmm, 300)
            await set_date(P, date)
            cur = date
        await set_time(P, hhmm)
        await P.wait_models(['rin', 'monkey', 'squirrel', 'duck', 'dog', 'cat', 'pony', 'tiger', 'rabbit'], timeout=60000)
        await check(P, tag, label, scene)
    # 12/31：TIME SETTINGS（ユーザー向けの時刻）で変えても同じ判定・日付は変わらない
    await set_date(P, '2026-12-31')
    for m, scene in ((700, 'prelaunch'), (760, 'omisoka'), (1300, 'joya')):
        await P.ev(f"DHT.timeControl.set({m})")
        await pg.wait_for_timeout(1500)
        s = await P.ev(STATE)
        sc = sorted(set(v['scene'] for v in s['res'].values()))
        st = await P.ev("DHT.journeyStatus().date")
        expect(tag, sc == [scene] and st == '2026-12-31', f'TIME SETTINGS {m // 60:02d}:{m % 60:02d}：{scene}（日付は 12/31 のまま）', [sc, st])
    await P.ev("DHT.timeControl.reset?.()")  # TIME SETTINGS を戻す
    await P.runtime(tag)
    await P.close()

TALK_PLAN = {
    'christmas': ('2026-12-25', '1000'),
    'omisoka': ('2026-12-31', '1300'),
    'joya': ('2026-12-31', '2130'),
}
DIR = {'rin': 'Rin', 'monkey': 'C', 'squirrel': 'S', 'duck': 'H', 'dog': 'Y', 'cat': 'A', 'pony': 'D', 'tiger': 'Sy', 'rabbit': 'M'}
VTAG = {'christmas': 'xmas2026', 'omisoka': 'omisoka2026', 'joya': 'joya2026'}

async def talk(browser):
    for scene, (date, hhmm) in TALK_PLAN.items():
        tag = f'talk-{scene}-{VP}'
        log('==', tag)
        P = Page(browser, tag)
        pg = await P.open(f'?date={date}&debug=1')
        await P.board('train')
        await set_time(P, hhmm)
        await P.wait_models(list(DIR), timeout=120000)
        await P.ev("DHT.audio.settings.voiceEnabled = true")
        await P.ev(PAD)
        lines = await P.ev("async () => (await import('./js/calendarmode.js')).YEAR_END_DIALOGUE")
        ok_all = []
        for cid in DIR:
            loc = await P.ev(f"DHT.interior.characters['{cid}'].schedule.location")
            zone = await P.ev(f"(async () => (await import('./js/interior/residentplacement.js')).LOCATION_ZONES.train[{json.dumps(loc)}])()")
            await P.ev(f"DHT.interior.jumpTo('{zone}')")
            await pg.wait_for_timeout(900)
            n, sess = await P.talk(cid)
            await pg.wait_for_timeout(300)
            t = await P.ev(TALK)
            want_v = f'{DIR[cid]}_{VTAG[scene]}'
            ok = n['target'] == cid and sess and sess['voiceId'] == want_v and sess['status'] == 'playing' and t['on'] and t['text'].strip() == lines[scene][cid].strip()
            ok_all.append(ok)
            expect(tag, ok, f'{cid}（{loc}）：話しかけられる・字幕 = ご指示の本文・音声 {want_v} を再生', {'near': n, 'sess': sess, 'text': t['text'][:60]})
            if cid in ('rin', 'squirrel') and scene in ('christmas', 'joya'):
                await pg.screenshot(path=f'{OUT}/{tag}_{cid}_talking.png')
            await P.close_talk()
            if VP == 'pc': await pg.keyboard.press('Escape')
            await P.ev("DHT.audio.player.stop?.()")
            await pg.wait_for_timeout(200)
        expect(tag, all(ok_all), f'{scene}：9 人全員の会話と音声', ok_all)
        await P.runtime(tag)
        await P.close()

async def shots(browser):
    tag = f'shots-{VP}'
    log('==', tag)
    P = Page(browser, tag)
    pg = await P.open('?date=2026-12-25&debug=1')
    await P.board('train')
    await set_time(P, '1000')
    await P.wait_models(list(DIR), timeout=120000)
    await P.ev("DHT.interior.player.group.visible = false")
    # 列車 Dining & Lounge の丸テーブル（20.3 + 3.6, 2.15）・View Room のソファー（-10.64, 1.95）
    T = (23.9, 2.15)
    near = (21.6, 3.3) if VP == 'pc' else (21.2, 3.4)
    await P.ev("DHT.interior.jumpTo('lounge')"); await pg.wait_for_timeout(800)
    await P.look(near[0], near[1], T[0], T[1], -18, f'{tag}_christmas_lounge_cake')
    await P.look(T[0] - 0.9, T[1] + 0.55, T[0], T[1] + 0.2, -32, f'{tag}_christmas_cake_close')
    await P.ev("DHT.interior.jumpTo('viewroom')"); await pg.wait_for_timeout(800)
    await P.look(-11.85, 0.35, -10.6, 2.4, -14, f'{tag}_christmas_viewroom')  # 展望窓の側からソファーの方を見る
    await set_date(P, '2026-12-31')
    await set_time(P, '1300')
    await P.ev("DHT.interior.jumpTo('lounge')"); await pg.wait_for_timeout(800)
    await P.look(near[0], near[1], T[0], T[1], -18, f'{tag}_omisoka_lounge_soba')
    await P.look(T[0] - 0.9, T[1] + 0.3, T[0], T[1], -34, f'{tag}_omisoka_soba_close')
    await P.ev("DHT.interior.jumpTo('viewroom')"); await pg.wait_for_timeout(800)
    await P.look(-11.85, 0.35, -10.6, 2.2, -14, f'{tag}_omisoka_viewroom')
    await set_time(P, '2130')
    await P.ev("DHT.interior.jumpTo('viewroom')"); await pg.wait_for_timeout(800)
    await P.look(-11.95, 1.95, -10.6, 1.95, -14, f'{tag}_joya_viewroom_sofa')
    await P.ev("DHT.interior.jumpTo('lounge')"); await pg.wait_for_timeout(800)
    await P.look(20.6, 3.7, 23.2, 1.0, -16, f'{tag}_joya_lounge')
    # 前後の比較：12/23（無人）・12/24（出発前・自分の部屋）
    await set_date(P, '2026-12-23')
    await set_time(P, '1000')
    await P.ev("DHT.interior.jumpTo('lounge')"); await pg.wait_for_timeout(800)
    await P.look(near[0], near[1], T[0], T[1], -18, f'{tag}_1223_lounge_empty')
    await set_date(P, '2026-12-24')
    await set_time(P, '1000')
    await P.ev("DHT.interior.jumpTo('room2')"); await pg.wait_for_timeout(900)
    await P.ev(HIDE)
    await pg.screenshot(path=f'{OUT}/{tag}_1224_room2_prelaunch.png')
    await P.runtime(tag)
    await P.close()

async def ship(browser):
    tag = f'ship-{VP}'
    log('==', tag)
    for date in ('2026-12-24', '2026-12-25', '2026-12-31'):
        P = Page(browser, tag)
        pg = await P.open(f'?date={date}&debug=1')
        st = await P.ev("DHT.journeyStatus()")
        expect(tag, not st['shipAvailable'] and not st['shipButtonVisible'] and st['shipResidentCount'] == 0 and st['finalResidentMode']['ship'] == 'absent',
               f'{date}：出発前は船に乗れない（Ship ボタンなし・船の住人 0）。既存の進行仕様のまま', {k: st[k] for k in ('currentJourneyState', 'shipAvailable', 'shipButtonVisible', 'shipResidentCount', 'finalResidentMode', 'calendarMode')})
        await P.ev(HIDE)
        await pg.screenshot(path=f'{OUT}/{tag}_{date}_map.png')
        await P.runtime(f'{tag}-{date}')
        await P.close()

async def special(browser):
    tag = f'special-{VP}'
    log('==', tag)
    async def page(q):
        P = Page(browser, tag)
        pg = await P.open(q)
        await P.board('train')
        await pg.wait_for_function("(() => { try { return !!DHT.portal.getCollection()?.special; } catch { return false; } })()", timeout=30000)
        return P, pg
    async def coll(P, pg, name):
        await portal_open(P)
        await P.ev("DHT.portal.select('collection')")
        await pg.wait_for_timeout(500)
        await P.ev("document.querySelector('[data-coll=\"special\"]')?.scrollIntoView({ block: 'center' })")
        await pg.wait_for_timeout(300)
        await shot(P, f'{tag}_{name}')
        return await P.ev("(() => ({ total: document.querySelector('[data-coll=\"total\"]').textContent.replace(/\\s+/g, ' '), events: Object.fromEntries([...document.querySelectorAll('.coll__spevent')].map((e) => [e.dataset.event, { open: e.classList.contains('is-open'), text: e.innerText.replace(/\\s+/g, ' ') }])), html: document.querySelector('[data-coll=\"special\"]').innerHTML }))()")
    want = {
        '2026-12-25': {'christmas-2026': False, 'prelaunch-2026': False, 'omisoka-2026': False, 'joya-2026': False, 'newyear-2027': False},
        '2026-12-26': {'christmas-2026': True, 'prelaunch-2026': False, 'omisoka-2026': False, 'joya-2026': False, 'newyear-2027': False},
        '2026-12-31': {'christmas-2026': True, 'prelaunch-2026': False, 'omisoka-2026': False, 'joya-2026': False, 'newyear-2027': False},
        '2027-01-01': {'christmas-2026': True, 'prelaunch-2026': True, 'omisoka-2026': True, 'joya-2026': True, 'newyear-2027': False},
    }
    for date, w in want.items():
        q = f'?date={date}' + ('&km=200&prev=200' if date >= '2027' else '')
        P, pg = await page(q)
        await P.ev("DHT.portal.now = () => new Date('2027-06-01T12:00:00+09:00')")  # 端末の時計が先でも ?date= を優先
        heard0 = await P.ev("localStorage.getItem('forestSchoolExpress.dialogueCollection.v1')")
        c = await coll(P, pg, date)
        got = {k: v['open'] for k, v in c['events'].items()}
        expect(tag, got == w, f'?date={date}：公開状態', got)
        expect(tag, '/ 365' in c['total'] or c['total'].replace(' ', '').endswith('/3650.0%'), f'{date}：通常会話の総数 365 のまま', c['total'])
        locked_texts = []
        lines = await P.ev("async () => (await import('./js/calendarmode.js')).YEAR_END_DIALOGUE")
        for ev, scene in (('christmas-2026', 'christmas'), ('omisoka-2026', 'omisoka'), ('joya-2026', 'joya')):
            if not w[ev]:
                locked_texts += [t for t in lines[scene].values() if t in c['html']]
                locked_texts += [v for v in ('_xmas2026', '_omisoka2026', '_joya2026') if v in c['html'] and not w.get({'_xmas2026': 'christmas-2026', '_omisoka2026': 'omisoka-2026', '_joya2026': 'joya-2026'}[v])]
        expect(tag, not locked_texts, f'{date}：公開前の字幕・音声を出さない', locked_texts[:3])
        # 公開済みの年末イベントを開いて 9 件・再生
        for ev, scene in (('christmas-2026', 'christmas'), ('omisoka-2026', 'omisoka'), ('joya-2026', 'joya')):
            if not w[ev]:
                continue
            await tap(P, f'.coll__spevent[data-event="{ev}"]', 600)
            lst = await P.ev("[...document.querySelectorAll('.coll--special .dlg')].map((d) => ({ text: d.querySelector('.dlg__text').textContent, voice: d.querySelector('[data-act=\"dlg-play\"]').dataset.voice }))")
            expect(tag, len(lst) == 9 and [x['text'].strip() for x in lst] == [lines[scene][k].strip() for k in DIR] and all(x['voice'].endswith('_' + VTAG[scene]) for x in lst), f'{date} {ev}：9 件（字幕・音声）', lst[:2])
            await shot(P, f'{tag}_{date}_{scene}_list')
            await P.ev("DHT.audio.settings.voiceEnabled = true")
            await tap(P, '.coll--special [data-act="dlg-play"]', 300)
            try:
                await pg.wait_for_function("(() => { const s = DHT.audio.player.current; return s && (s.status === 'playing' || s.status === 'failed'); })()", timeout=30000)
            except Exception:
                pass
            sess = await P.ev(SESS)
            expect(tag, sess and sess['voiceId'] == f'Rin_{VTAG[scene]}' and sess['status'] == 'playing', f'{date} {ev}：リンさんの音声を再生', sess)
            await P.ev("DHT.audio.player.stop?.()")
            await portal_open(P)
            await P.ev("DHT.portal.select('collection')")
            await pg.wait_for_timeout(400)
        heard1 = await P.ev("localStorage.getItem('forestSchoolExpress.dialogueCollection.v1')")
        expect(tag, heard0 == heard1, f'{date}：限定会話の表示・再生で取得履歴は変えない', [heard0, heard1])
        await P.runtime(f'{tag}-{date}')
        await P.close()


# 歩いて話しかけられるか：区画の入口（jumpTo の位置）から、プレイヤーの円（半径 0.15）が家具・住人の当たり判定に重ならない格子（5 cm）を
#   幅優先でたどり、たどり着ける位置のうち「話しかける相手」（_nearestTarget）がその住人になる位置の数・相手の話しかける位置との最短距離を数える
REACH = """() => {
  const I = DHT.interior;
  const p = I.player.pos;
  const save = { x: p.x, z: p.z, h: I.player.heading };
  const zone = I.zoneAt(p.x, p.z).id;
  const R = 0.15, STEP = 0.05;
  const cols = I.colliders.filter((c) => c.enabled && c.block);
  const free = (x, z) => cols.every((c) => { const cx = Math.max(c.min.x, Math.min(x, c.max.x)); const cz = Math.max(c.min.z, Math.min(z, c.max.z)); return (x - cx) ** 2 + (z - cz) ** 2 >= R * R; });
  const key = (i, k) => i + ',' + k;
  const seen = new Set([key(0, 0)]);
  const q = [[0, 0]];
  const per = {};
  let cells = 0;
  while (q.length && cells < 60000) {
    const [i, k] = q.shift();
    const x = save.x + i * STEP, z = save.z + k * STEP;
    cells++;
    p.x = x; p.z = z;
    const t = I._nearestTarget();
    if (t && t.kind === 'char') {
      const a = t.anchor;
      const d = Math.hypot(a.x - x, a.z - z);
      const e = (per[t.id] ??= { cells: 0, minD: 9 });
      e.cells++; e.minD = Math.min(e.minD, d);
    }
    for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = i + di, nk = k + dk;
      if (seen.has(key(ni, nk))) continue;
      const nx = save.x + ni * STEP, nz = save.z + nk * STEP;
      if (I.zoneAt(nx, nz).id !== zone || !free(nx, nz)) continue;
      seen.add(key(ni, nk));
      q.push([ni, nk]);
    }
  }
  p.x = save.x; p.z = save.z; I.player.heading = save.h; I.update(0);
  const here = Object.values(I.characters).filter((c) => c.group.visible && I.zoneAt(c.seat.x, c.seat.z).id === zone).map((c) => c.id);
  return { zone, cells, here, per };
}"""

async def reach(browser):
    for scene, (date, hhmm) in TALK_PLAN.items():
        tag = f'reach-{scene}-{VP}'
        log('==', tag)
        P = Page(browser, tag)
        pg = await P.open(f'?date={date}&debug=1')
        await P.board('train')
        await set_time(P, hhmm)
        await P.wait_models(list(DIR), timeout=120000)
        for zone in ('lounge', 'viewroom'):
            await P.ev(f"DHT.interior.jumpTo('{zone}')")
            await pg.wait_for_timeout(900)
            r = await P.ev(REACH)
            R['data'][f'{tag}:{zone}'] = r
            for cid in r['here']:
                e = r['per'].get(cid)
                # 座っている人の話しかける位置は家具の手前で、立てる所から 0.4〜0.55 m（既存の席も同じ）。相手になる位置が 30 箇所（5 cm 格子 = 約 0.08 m²）以上あること
                expect(tag, e and e['cells'] >= 30, f'{zone} {cid}：入口から歩いて話しかけられる（相手になる位置 {e and e["cells"]} 箇所・話しかける位置から最短 {e and round(e["minD"], 2)} m）', e)
            expect(tag, set(r['per']) <= set(r['here']), f'{zone}：ほかの区画の住人が相手にならない', [r['here'], list(r['per'])])
        await P.runtime(tag)
        await P.close()

async def main():
    from playwright.async_api import async_playwright
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=CHROME, args=ARGS)
        fn = {'boundary': boundary, 'talk': talk, 'shots': shots, 'ship': ship, 'special': special, 'reach': reach}[ONLY]
        try:
            await fn(browser)
        except Exception as e:
            expect(f'{ONLY}-{VP}', False, f'exception {e!r}')
        await browser.close()
    R['meta']['finished'] = time.strftime('%Y-%m-%dT%H:%M:%S')
    save()
    log('done', sum(c['ok'] for c in R['checks']), '/', len(R['checks']), 'failures', len(R['failures']))

asyncio.run(main())
