"""Phase 4F-1 browser QA: Journey State Control (date x cumulative distance).
Usage: python3 tests/qa/qa_phase4f1_browser.py <base_url> <out_dir> [parts=1,2,3] [chrome=/usr/bin/google-chrome] [shots=1]
  1 = the 9 QA URLs (?date=&km=, schedule time 01:00 and 11:30): journey state, Ship button / model, MAP train km,
      Train / Ship interior (residents placed / visible / colliders / interaction targets / sleeping / Zzz / walking / Lock /
      dialogue / scenery km / scenery offset moving), Ship boarding blocked when unavailable, NaN, runtime errors
  2 = runtime transitions with DHT.debug.setJourney (no reload): 2026-12-31 -> 2027-01-01 inside the train,
      1325 -> 1326 inside the train, Train <-> Ship switching (duplicates / colliders / interaction / walking / scenery),
      2061 -> 2062 inside the ship, 1326 -> 1325 back
  3 = invalid ?date= fallback and ?km= without ?date= (GSS today unavailable in the sandbox -> PRELAUNCH_EMPTY)
Writes <out_dir>/phase4f1_qa_results.json (+ screenshots when shots=1)."""
import asyncio, sys, json, os, math
from playwright.async_api import async_playwright

BASE, OUT = sys.argv[1], sys.argv[2]
OPT = dict(a.split('=', 1) for a in sys.argv[3:] if '=' in a)
PARTS = OPT.get('parts', '1,2,3').split(',')
CHROME = OPT.get('chrome', '/usr/bin/google-chrome')
SHOTS = OPT.get('shots', '1') == '1'
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
os.makedirs(OUT, exist_ok=True)
PATH = f'{OUT}/phase4f1_qa_results.json'
R = json.load(open(PATH)) if os.path.exists(PATH) else {}
for k, d in [('urls', {}), ('transitions', {}), ('fallback', {}), ('errors', []), ('failures', [])]:
    R.setdefault(k, d)
def save(): json.dump(R, open(PATH, 'w'), ensure_ascii=False, indent=1)
def log(*a): print(*a, flush=True)

QA_URLS = [
    ('2026-12-25', None), ('2026-12-26', None), ('2026-12-31', None),
    ('2027-01-01', 0), ('2027-01-01', 1325), ('2027-01-01', 1326),
    ('2027-01-01', 2061), ('2027-01-01', 2062), ('2027-01-01', 2063),
]

# 室内の状態（住人・collider・interaction target・sleeping・Zzz・walk・Lock・会話・景色・NaN）
INTERIOR = """async () => {
  const I = window.DHT.interior;
  const ch = Object.values(I.characters);
  const s0 = I.scenery.offset;
  await new Promise(r => setTimeout(r, 1200));
  const s1 = I.scenery.offset;
  const names = []; I.scene.traverse(o => { if (o.name?.startsWith('char-')) names.push(o.name); });
  const pos = ch.flatMap(c => [c.group.position.x, c.group.position.y, c.group.position.z]);
  const res = {};
  for (const [id, c] of Object.entries(I.characters)) {
    res[id] = { placed: !c.unplaced, visible: c.group.visible, roomId: c.unplaced ? null : c.roomId, sleeping: !c.unplaced && c.sleeping,
      zzz: !!c.sleepVisual?.on, zzzVisible: !!c.sleepVisual?.zzz, eyesClosed: !!c.sleepVisual?.eyesClosed, moving: !!c.moving, line: c.lines[0] ?? null,
      colliders: c.colliders.filter(x => x.col.enabled).length, location: c.schedule?.location ?? null, override: c.schedule?.journeyOverride ?? null };
  }
  const st = window.DHT.journeyStatus();
  return {
    kind: I.kind, journeyKm: I.journeyKm, sceneId: I.sceneId, frozen: !!I.scenery.frozen, sceneryMoving: I.sceneryMoving,
    sceneryDelta: +(s1 - s0).toFixed(3),
    placed: ch.filter(c => !c.unplaced).length, visible: ch.filter(c => c.group.visible).length,
    collidersEnabled: ch.reduce((n, c) => n + c.colliders.filter(x => x.col.enabled).length, 0),
    sleeping: ch.filter(c => !c.unplaced && c.sleeping).length, zzz: ch.filter(c => c.sleepVisual?.on).length, zzzVisible: ch.filter(c => c.sleepVisual?.zzz).length,
    eyesClosed: ch.filter(c => c.sleepVisual?.eyesClosed).length,
    walking: ch.filter(c => !c.unplaced && c.moving).length,
    talkTargets: I.targets.filter(t => t.kind === 'char' && t.char.group.visible).length,
    locks: Object.fromEntries(Object.values(I.access.rooms).map(r => [r.roomId, r.locked])),
    charGroups: names.length, dupGroups: names.filter((n, i) => names.indexOf(n) !== i),
    nan: pos.some(v => !Number.isFinite(v)) || !Number.isFinite(I.scenery.offset),
    residents: res, status: st,
  };
}"""

MAP = """() => {
  const D = window.DHT, v = D.vehicles;
  const btn = document.querySelector('.mode[data-vehicle="ship"]');
  return { status: D.journeyStatus(), trainKm: v.train.userData.km, shipKm: v.ship.userData.km, trainVisible: v.train.visible,
    shipVisible: v.ship.visible, progressError: !window.DHT.progress, shipTag: v.tags?.ship?.style.display ?? null, follow: v.followTarget()?.kind ?? null,
    shipBtnHidden: btn ? btn.hidden : null, shipBtnDisplay: btn ? getComputedStyle(btn).display : null,
    hudToday: document.querySelector('.dht-hud__today b')?.textContent ?? null,
    debugJourney: document.querySelector('[data-sched="journey"]')?.textContent ?? null,
    debugDist: document.querySelector('[data-sched="jdist"]')?.textContent ?? null };
}"""

async def load(ctx, q, tag):
    pg = await ctx.new_page()
    pg.on('pageerror', lambda e: R['errors'].append(f'{tag}: pageerror {e}'))
    pg.on('console', lambda m: m.type == 'error' and 'Failed to load resource' not in m.text and 'ERR_' not in m.text and R['errors'].append(f'{tag}: console {m.text}'))
    await pg.goto(BASE + q)
    await pg.wait_for_function("document.getElementById('loading')?.classList.contains('is-done') && window.DHT && window.DHT.vehicles.plan && window.DHT.journeyState", timeout=240000)
    await pg.wait_for_function("!window.DHT.vehicles.playing", timeout=60000)  # 「昨日 → 今日」の再生が終わってから
    await pg.wait_for_timeout(600)
    return pg

async def enter(pg, kind):
    ok = await pg.evaluate(f"(async () => {{ const b = window.DHT.boarding; b.openDialog('{kind}'); if (b.state !== 'dialog') return false; await b.board(); return true; }})()")
    if not ok: return False
    await pg.wait_for_function("window.DHT.boarding.state === 'room'", timeout=120000)
    await pg.wait_for_function("Object.values(window.DHT.interior.characters).every(c => !c.isPlaceholder || c.unplaced)", timeout=240000)
    await pg.wait_for_timeout(500)
    return True

async def leave(pg):
    await pg.evaluate("window.DHT.boarding.leave()")
    await pg.wait_for_function("window.DHT.boarding.state === 'map'", timeout=30000)
    await pg.wait_for_timeout(300)

async def set_time(pg, hhmm):
    await pg.evaluate(f"window.DHT.debug.setTime('{hhmm}')")
    await pg.wait_for_timeout(300)

def fail(tag, msg):
    R['failures'].append(f'{tag}: {msg}')
    log('  FAIL', tag, msg)

def expect(tag, cond, msg):
    if not cond: fail(tag, msg)

EXP = {
    'PRELAUNCH_EMPTY': dict(ship=False, train_res=0, ship_res=0, train_km=0, ship_km=None, train_moving=False, ship_moving=False),
    'PRELAUNCH_READY': dict(ship=False, train_res=9, ship_res=0, train_km=0, ship_km=None, train_moving=False, ship_moving=False),
    'TRAIN_JOURNEY': dict(ship=False, train_res=9, ship_res=0, train_moving=True, ship_moving=False),
    'SHIP_JOURNEY': dict(ship=True, train_res=0, ship_res=9, train_km=1325, train_moving=False, ship_moving=True),
    'JOURNEY_COMPLETE': dict(ship=True, train_res=0, ship_res=9, train_km=1325, ship_km=2062, train_moving=False, ship_moving=False),
}
STATE_OF = {('2026-12-25', None): 'PRELAUNCH_EMPTY', ('2026-12-26', None): 'PRELAUNCH_READY', ('2026-12-31', None): 'PRELAUNCH_READY',
    ('2027-01-01', 0): 'TRAIN_JOURNEY', ('2027-01-01', 1325): 'TRAIN_JOURNEY', ('2027-01-01', 1326): 'SHIP_JOURNEY',
    ('2027-01-01', 2061): 'SHIP_JOURNEY', ('2027-01-01', 2062): 'JOURNEY_COMPLETE', ('2027-01-01', 2063): 'JOURNEY_COMPLETE'}
PRE_ROOMS = {'rin': 'room1', 'monkey': 'room2', 'squirrel': 'room2', 'duck': 'room2', 'dog': 'room2', 'cat': 'room3', 'pony': 'room3', 'tiger': 'room3', 'rabbit': 'room3'}

def check_interior(tag, st, kind, ev, exp_res):
    expect(tag, ev['placed'] == exp_res, f'{kind} placed {ev["placed"]} != {exp_res}')
    expect(tag, ev['visible'] <= ev['placed'], f'{kind} visible {ev["visible"]} > placed')
    expect(tag, not ev['dupGroups'], f'{kind} duplicate char groups {ev["dupGroups"]}')
    expect(tag, not ev['nan'], f'{kind} NaN')
    if exp_res == 0:
        expect(tag, ev['collidersEnabled'] == 0, f'{kind} stale colliders {ev["collidersEnabled"]}')
        expect(tag, ev['talkTargets'] == 0, f'{kind} stale interaction targets {ev["talkTargets"]}')
        expect(tag, ev['zzz'] == 0 and ev['sleeping'] == 0 and ev['walking'] == 0, f'{kind} stale zzz/sleep/walk')
        expect(tag, not any(ev['locks'].values()), f'{kind} empty rooms locked {ev["locks"]}')
    e = EXP[st]
    moving = e['train_moving'] if kind == 'train' else e['ship_moving']
    km = e.get('train_km') if kind == 'train' else e.get('ship_km')
    expect(tag, ev['frozen'] == (not moving), f'{kind} frozen {ev["frozen"]} expected {not moving}')
    expect(tag, (abs(ev['sceneryDelta']) > 0.5) == moving, f'{kind} scenery delta {ev["sceneryDelta"]} moving={moving}')
    if km is not None and kind == 'train': expect(tag, abs(ev['journeyKm'] - km) < 1e-6, f'train journeyKm {ev["journeyKm"]} != {km}')
    if km is not None and kind == 'ship': expect(tag, abs(ev['journeyKm'] - km) < 1e-6, f'ship journeyKm {ev["journeyKm"]} != {km}')

async def part1(b):
    for date, km in QA_URLS:
        st = STATE_OF[(date, km)]
        q = f'?date={date}' + (f'&km={km}' if km is not None else '') + '&debug=1&time=0100'
        tag = q
        log('URL', q, st)
        ctx = await b.new_context(viewport={'width': 1280, 'height': 760})
        pg = await load(ctx, q, tag)
        out = {'query': q, 'expected': st}
        m = await pg.evaluate(MAP)
        out['map'] = m
        s = m['status']
        e = EXP[st]
        expect(tag, s['currentJourneyState'] == st, f'state {s["currentJourneyState"]}')
        expect(tag, s['shipAvailable'] == e['ship'], f'shipAvailable {s["shipAvailable"]}')
        expect(tag, (m['shipBtnDisplay'] != 'none') == e['ship'], f'ship button display {m["shipBtnDisplay"]}')
        expect(tag, m['shipVisible'] == e['ship'], f'ship model visible {m["shipVisible"]}')
        expect(tag, m['trainVisible'], 'train hidden')
        expect(tag, s['trainResidentCount'] == e['train_res'] and s['shipResidentCount'] == e['ship_res'], f'resident counts {s["trainResidentCount"]}/{s["shipResidentCount"]}')
        # HUD：?km= があれば 0（prelaunch の effective）。API に届かない（sandbox）ときは既存の fallback 表示（0 km 表示のエラー）
        if st.startswith('PRELAUNCH'): expect(tag, m['trainKm'] == 0 and (m['hudToday'] == '0' or m['progressError']), f'prelaunch train km {m["trainKm"]} hud {m["hudToday"]}')
        if st == 'TRAIN_JOURNEY': expect(tag, abs(m['trainKm'] - km) < 1e-6, f'MAP train km {m["trainKm"]}')
        expect(tag, m['follow'] == ('ship' if e['ship'] else 'train'), f'follow {m["follow"]}')
        if SHOTS: await pg.screenshot(path=f'{OUT}/map_{date}_{km}.png')
        # Ship が使えない状態では乗船ダイアログも開かない
        if not e['ship']:
            blocked = await pg.evaluate("(() => { const b = window.DHT.boarding; b.openDialog('ship'); const s = b.state; if (s === 'dialog') b.closeDialog(); return s; })()")
            expect(tag, blocked == 'map', f'ship dialog opened while unavailable ({blocked})')
            out['shipBoardingBlocked'] = blocked == 'map'
        # Train interior @01:00 / 11:30
        for kind in ['train', 'ship']:
            if kind == 'ship' and not e['ship']: continue
            await set_time(pg, '0100')
            assert await enter(pg, kind)
            ev1 = await pg.evaluate(INTERIOR)
            exp_res = e['train_res'] if kind == 'train' else e['ship_res']
            check_interior(f'{tag} {kind} 01:00', st, kind, ev1, exp_res)
            await set_time(pg, '1130' if kind == 'train' else '1030')
            ev2 = await pg.evaluate(INTERIOR)
            check_interior(f'{tag} {kind} {"11:30" if kind == "train" else "10:30"}', st, kind, ev2, exp_res)
            if st == 'PRELAUNCH_READY' and kind == 'train':
                for ev, t in [(ev1, '01:00'), (ev2, '11:30')]:
                    expect(tag, ev['sleeping'] == 0 and ev['zzz'] == 0 and ev['eyesClosed'] == 0 and ev['walking'] == 0, f'READY {t} sleep/zzz/eyes/walk {ev["sleeping"]}/{ev["zzz"]}/{ev["eyesClosed"]}/{ev["walking"]}')
                    expect(tag, not any(ev['locks'].values()), f'READY {t} locks {ev["locks"]}')
                    for rid, r in ev['residents'].items():
                        expect(tag, r['roomId'] == PRE_ROOMS[rid], f'READY {t} {rid} room {r["roomId"]}')
                        expect(tag, r['override'] == 'PRELAUNCH_READY' and r['line'] and ('旅' in r['line'] or '出発' in r['line']), f'READY {t} {rid} line {r["line"]}')
                expect(tag, ev1['residents']['rin']['line'] == ev2['residents']['rin']['line'], 'READY dialogue changed with time')
            if exp_res == 9 and not st.startswith('PRELAUNCH'):
                # 通常 schedule：01:00 は sleeping・Zzz・Lock がある、日中は walk する住人がいる（Phase 4E の挙動が残っている）
                expect(tag, ev1['sleeping'] > 0 and ev1['zzz'] > 0 and any(ev1['locks'].values()), f'{kind} 01:00 schedule sleep/zzz/lock missing {ev1["sleeping"]}/{ev1["zzz"]}/{ev1["locks"]}')
                expect(tag, ev2['walking'] >= 1, f'{kind} daytime walker missing {ev2["walking"]}')
                expect(tag, all(r['override'] is None for r in ev2['residents'].values()), f'{kind} override leaked into schedule')
            out[f'{kind}_0100'] = {k: v for k, v in ev1.items() if k != 'residents'} | {'residents': ev1['residents']}
            out[f'{kind}_day'] = {k: v for k, v in ev2.items() if k != 'residents'} | {'residents': ev2['residents']}
            if SHOTS and kind == 'train' and st in ('PRELAUNCH_READY', 'PRELAUNCH_EMPTY', 'SHIP_JOURNEY'):
                await pg.evaluate("window.DHT.interior.jumpTo('room2')")
                await pg.wait_for_timeout(400)
                await pg.screenshot(path=f'{OUT}/train_{date}_{km}.png')
            await leave(pg)
        R['urls'][q] = out
        save()
        await ctx.close()

async def part2(b):
    ctx = await b.new_context(viewport={'width': 1280, 'height': 760})
    tag = 'transitions'
    pg = await load(ctx, '?date=2026-12-31&debug=1&time=0100', tag)
    T = {}
    # 2026-12-31 -> 2027-01-01 inside the train (01:00: READY は全員 awake / OPEN、通常 journey は sleeping / Lock)
    await enter(pg, 'train')
    a = await pg.evaluate(INTERIOR)
    r = await pg.evaluate("window.DHT.debug.setJourney({ date: '2027-01-01', km: 0 })")
    await pg.wait_for_timeout(400)
    c = await pg.evaluate(INTERIOR)
    T['1231_to_0101'] = {'before': {k: a[k] for k in ['placed', 'sleeping', 'zzz', 'locks', 'frozen']}, 'after': {k: c[k] for k in ['placed', 'sleeping', 'zzz', 'locks', 'frozen', 'sceneryDelta']}, 'state': r.get('currentJourneyState')}
    expect(tag, a['sleeping'] == 0 and not any(a['locks'].values()) and a['frozen'], '12-31 not READY')
    expect(tag, c['placed'] == 9 and c['sleeping'] > 0 and c['zzz'] > 0 and any(c['locks'].values()) and not c['frozen'] and abs(c['sceneryDelta']) > 0.5, f'01-01 not normal journey {T["1231_to_0101"]["after"]}')
    # 1325 -> 1326 inside the train（Train は選べるまま。住人だけ消え、景色は 1325 で静止）
    await set_time(pg, '1130')
    await pg.evaluate("window.DHT.debug.setJourney({ km: 1325 })")
    await pg.wait_for_timeout(300)
    a = await pg.evaluate(INTERIOR)
    await pg.evaluate("window.DHT.debug.setJourney({ km: 1326 })")
    await pg.wait_for_timeout(400)
    c = await pg.evaluate(INTERIOR)
    m = await pg.evaluate(MAP)
    T['1325_to_1326_in_train'] = {'before': {k: a[k] for k in ['placed', 'walking', 'journeyKm', 'frozen']}, 'after': {k: c[k] for k in ['placed', 'visible', 'collidersEnabled', 'talkTargets', 'walking', 'zzz', 'journeyKm', 'frozen', 'sceneryDelta']}, 'inRoom': await pg.evaluate("window.DHT.boarding.inRoom"), 'shipBtn': m['shipBtnDisplay']}
    expect(tag, a['placed'] == 9 and a['walking'] >= 1, '1325 train residents/walker')
    expect(tag, c['placed'] == 0 and c['visible'] == 0 and c['collidersEnabled'] == 0 and c['talkTargets'] == 0 and c['walking'] == 0 and c['zzz'] == 0, f'1326 train stale {T["1325_to_1326_in_train"]["after"]}')
    expect(tag, c['journeyKm'] == 1325 and c['frozen'] and abs(c['sceneryDelta']) < 1e-6, '1326 train scenery not fixed at 1325')
    expect(tag, m['shipBtnDisplay'] != 'none', '1326 ship button hidden')
    if SHOTS: await pg.screenshot(path=f'{OUT}/transition_1326_train_empty.png')
    await leave(pg)
    # Train <-> Ship switching（3 往復）
    sw = []
    for i in range(3):
        await enter(pg, 'ship')
        s = await pg.evaluate(INTERIOR)
        await leave(pg)
        await enter(pg, 'train')
        t = await pg.evaluate(INTERIOR)
        await leave(pg)
        sw.append({'ship': {k: s[k] for k in ['placed', 'charGroups', 'dupGroups', 'walking', 'frozen', 'journeyKm']}, 'train': {k: t[k] for k in ['placed', 'charGroups', 'collidersEnabled', 'talkTargets', 'walking', 'frozen', 'journeyKm']}})
        expect(tag, s['placed'] == 9 and not s['dupGroups'] and not s['frozen'] and s['journeyKm'] >= 1326, f'switch {i} ship {sw[-1]["ship"]}')
        expect(tag, t['placed'] == 0 and t['collidersEnabled'] == 0 and t['talkTargets'] == 0 and t['walking'] == 0 and t['frozen'] and t['journeyKm'] == 1325, f'switch {i} train {sw[-1]["train"]}')
    T['vehicle_switch'] = sw
    # 2061 -> 2062 inside the ship（景色 moving → fixed、住人の schedule は継続）
    await pg.evaluate("window.DHT.debug.setJourney({ km: 2061 })")
    await enter(pg, 'ship')
    a = await pg.evaluate(INTERIOR)
    await pg.evaluate("window.DHT.debug.setJourney({ km: 2062 })")
    await pg.wait_for_timeout(400)
    c = await pg.evaluate(INTERIOR)
    T['2061_to_2062_in_ship'] = {'before': {k: a[k] for k in ['placed', 'walking', 'journeyKm', 'frozen', 'sceneryDelta']}, 'after': {k: c[k] for k in ['placed', 'walking', 'journeyKm', 'frozen', 'sceneryDelta', 'sceneId']}}
    expect(tag, not a['frozen'] and abs(a['sceneryDelta']) > 0.5 and a['journeyKm'] == 2061, '2061 ship not moving')
    expect(tag, c['frozen'] and abs(c['sceneryDelta']) < 1e-6 and c['journeyKm'] == 2062 and c['placed'] == 9, '2062 ship not fixed / residents')
    await pg.evaluate("window.DHT.debug.setJourney({ km: 5000 })")
    await pg.wait_for_timeout(300)
    c2 = await pg.evaluate(INTERIOR)
    T['5000_in_ship'] = {k: c2[k] for k in ['placed', 'journeyKm', 'frozen', 'sceneryDelta']}
    expect(tag, c2['journeyKm'] == 2062 and c2['frozen'], '5000 ship scenery not fixed at 2062')
    # 1326 -> 1325 while inside the ship → Ship が使えなくなるので MAP へ戻る
    await pg.evaluate("window.DHT.debug.setJourney({ km: 1325 })")
    await pg.wait_for_function("window.DHT.boarding.state === 'map'", timeout=30000)
    m = await pg.evaluate(MAP)
    T['ship_to_1325'] = {'state': m['status']['currentJourneyState'], 'shipBtn': m['shipBtnDisplay'], 'shipVisible': m['shipVisible'], 'follow': m['follow']}
    expect(tag, m['shipBtnDisplay'] == 'none' and not m['shipVisible'] and m['follow'] == 'train', f'back to 1325 {T["ship_to_1325"]}')
    await enter(pg, 'train')
    c = await pg.evaluate(INTERIOR)
    T['back_to_train_1325'] = {k: c[k] for k in ['placed', 'walking', 'frozen', 'journeyKm']}
    expect(tag, c['placed'] == 9 and not c['frozen'] and c['walking'] >= 1, f'back to train {T["back_to_train_1325"]}')
    await leave(pg)
    R['transitions'] = T
    save()
    await ctx.close()

async def part3(b):
    F = {}
    for q, want in [('?date=2026-13-40&km=1500&debug=1', 'PRELAUNCH_EMPTY'), ('?km=1500&debug=1', 'PRELAUNCH_EMPTY'), ('?date=2027-01-01&debug=1', None)]:
        ctx = await b.new_context(viewport={'width': 1100, 'height': 700})
        pg = await load(ctx, q, q)
        s = await pg.evaluate("window.DHT.journeyStatus()")
        F[q] = {k: s[k] for k in ['currentJourneyState', 'date', 'dateSource', 'rawDistance', 'distanceSource', 'effectiveTrainDistance', 'shipAvailable']}
        if want: expect(q, s['currentJourneyState'] == want, f'state {s["currentJourneyState"]}')
        await ctx.close()
    R['fallback'] = F
    save()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=ARGS)
        if '1' in PARTS: await part1(b)
        if '2' in PARTS: await part2(b)
        if '3' in PARTS: await part3(b)
        await b.close()
    R['summary'] = {'failures': len(R['failures']), 'errors': len(R['errors'])}
    save()
    log('DONE failures', len(R['failures']), 'errors', len(R['errors']))

asyncio.run(main())
