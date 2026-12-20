"""Phase 4F-6 browser QA: New Year's Day Special Mode (2027-01-01 TRAIN_JOURNEY only).
Usage: python3 tests/qa/qa_phase4f6_browser.py <url> <out_dir> [chrome=/usr/bin/google-chrome]
  1 = ?date=2027-01-01&km=120 (URL path): journeyStatus (TRAIN_JOURNEY, calendarMode NEW_YEAR_DAY), Ship button hidden,
      Room 1 / 2 / 3: residents placed in their own room, awake (no closed eyes / no Zzz), not walking, special dialogue
      via the real talk UI (_openTalk -> #talk text), room OPEN (Door not blocked / Warp enabled / jumpTo works), culling
      00:00 / 06:00 / 12:00 / 18:00 / 23:59 via DHT.debug.setTime (no reload): same rooms, awake, no walk, OPEN
      blink: A / Y / Rin stepped 20 s at dt 1/30 through RoomCharacter.update (real morph weights) at 01:00
  2 = same session, no reload: 2026-12-31 -> 2027-01-01 -> 2027-01-02 -> 2027-01-01 (DHT.debug.setJourney)
      PRELAUNCH behaviour -> New Year's Day behaviour -> normal schedule (== resolver: location / walk / sleep / Lock / dialogue)
      + 2027-01-01 with km 1326 / 2062 (SHIP_JOURNEY / JOURNEY_COMPLETE unchanged)
  3 = performance: Room 3 static draw calls / triangles: 2027-01-01 vs 2026-12-31 (same layout) + frame ms
Writes <out_dir>/phase4f6_qa_results.json + screenshots. Nothing here changes production code."""
import asyncio, sys, json, os
from playwright.async_api import async_playwright

URL, OUT = sys.argv[1], sys.argv[2]
OPT = dict(a.split('=', 1) for a in sys.argv[3:] if '=' in a)
CHROME = OPT.get('chrome', '/usr/bin/google-chrome')
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
os.makedirs(OUT, exist_ok=True)
R = {'status': {}, 'rooms': {}, 'times': {}, 'blink': {}, 'switch': {}, 'ship': {}, 'perf': {}, 'errors': [], 'failures': [], 'nan': 0, 'infinity': 0}
def save(): json.dump(R, open(f'{OUT}/phase4f6_qa_results.json', 'w'), ensure_ascii=False, indent=1)
def log(*a): print(*a, flush=True)
def expect(tag, cond, msg=''):
    if not cond:
        R['failures'].append(f'{tag}: {msg}'); log('  FAIL', tag, msg)

ROOMS = {'room1': ['rin'], 'room2': ['monkey', 'squirrel', 'duck', 'dog'], 'room3': ['cat', 'pony', 'tiger', 'rabbit']}

async def load(ctx, q):
    pg = await ctx.new_page()
    pg.on('pageerror', lambda e: R['errors'].append(f'pageerror {e}'))
    pg.on('console', lambda m: m.type == 'error' and 'Failed to load resource' not in m.text and 'ERR_' not in m.text and R['errors'].append(f'console {m.text}'))
    await pg.goto(URL + q)
    await pg.wait_for_function("document.getElementById('loading')?.classList.contains('is-done') && window.DHT && window.DHT.journeyState", timeout=240000)
    return pg

async def enter(pg):
    await pg.evaluate("(async () => { const b = window.DHT.boarding; if (!b.inRoom) { b.openDialog('train'); await b.board(); } })()")
    await pg.wait_for_function("window.DHT.boarding.state === 'room'", timeout=120000)
    await pg.wait_for_function("Object.values(window.DHT.interior.characters).every(c => !c.isPlaceholder || c.unplaced)", timeout=240000)
    await pg.wait_for_timeout(500)

# 室内の住人・部屋の状態（実物の RoomCharacter / RoomAccess / Door）
SNAP = r"""() => {
  const I = window.DHT.interior, out = { residents: {}, rooms: {}, mode: null, nan: 0, inf: 0 };
  const num = (v) => { if (Number.isNaN(v)) out.nan++; else if (!Number.isFinite(v)) out.inf++; };
  for (const [id, c] of Object.entries(I.characters)) {
    const p = c.group.position; num(p.x); num(p.y); num(p.z);
    out.residents[id] = { roomId: c.roomId, unplaced: !!c.unplaced, visible: c.group.visible, moving: !!c.moving, sleeping: c.sleeping,
      eyesClosed: c.sleepVis.eyesClosed, sleepLock: !!c.sleepVis.on, zzz: !!c.sleepVisual?.zzz || !!(c.sleepVis.indicator?.visible && c.group.visible),
      dialogue: c.schedule?.dialogue ?? null, scheduleSleeping: !!c.schedule?.sleeping, location: c.schedule?.location ?? null,
      calendarOverride: c.schedule?.calendarOverride ?? null, journeyOverride: c.schedule?.journeyOverride ?? null,
      collidersEnabled: c.colliders.filter((x) => x.col.enabled).length, colliders: c.colliders.length };
  }
  for (const z of I.access.zoneIds) out.rooms[z] = { locked: I.access.isLocked(z), lockedOut: I.access.isLockedOut(z),
    doorBlocked: !!I.access.doorRoomZone(`${z}-door`) && I.access.isLockedOut(z), journeyMode: I.access.journeyMode ?? null };
  out.mode = I.placer.mode;
  return out; }"""

async def talk(pg, rid):
    return await pg.evaluate("""(id) => { const I = window.DHT.interior, c = I.characters[id];
      if (c.sleeping || !c.lines.length) return { sleeping: true };
      I._openTalk(c); const t = { name: I.$talkName.textContent, text: I.$talkText.textContent, on: I.$talk.classList.contains('is-on') }; I._closeTalk(); return t; }""", rid)

async def resolver(pg, date, minute):
    """Node と同じ resolver / calendar の期待値（ページ内の module を import）"""
    return await pg.evaluate("""async ([date, m]) => {
      const cal = await import('./js/calendarmode.js'), rs = await import('./js/residentschedule.js'), js = await import('./js/journeystate.js');
      const out = { newYear: cal.isNewYearDay(date), dialogue: { ...cal.NEW_YEAR_DIALOGUE }, prelaunch: { ...js.PRELAUNCH_DIALOGUE }, schedule: {}, rooms: {} };
      for (const id of rs.RESIDENT_IDS) { const s = rs.getResidentState(id, m, 'train'); out.schedule[id] = { location: s.location, sleeping: s.sleeping, dialogue: s.dialogue }; }
      for (const r of rs.getVehicleRooms('train')) out.rooms[r.toLowerCase()] = rs.getRoomState(r, m, 'train').locked;
      return out; }""", [date, minute])

def count_nan(tag, s):
    R['nan'] += s['nan']; R['infinity'] += s['inf']
    expect(tag, s['nan'] == 0 and s['inf'] == 0, f"NaN {s['nan']} Inf {s['inf']}")

def check_newyear(tag, s, exp):
    count_nan(tag, s)
    expect(tag, s['mode'] == 'newyear', f"placer mode {s['mode']}")
    for room, ids in ROOMS.items():
        expect(tag, s['rooms'][room]['locked'] is False and s['rooms'][room]['doorBlocked'] is False, f'{room} not OPEN {s["rooms"][room]}')
        for rid in ids:
            r = s['residents'][rid]
            expect(tag, r['roomId'] == room and not r['unplaced'], f'{rid} at {r["roomId"]}')
            expect(tag, not r['moving'], f'{rid} walking')
            # 閉眼の固定（sleep）が無いこと。瞬きの途中の 1 フレームは閉じて見えることがあるので eyesClosed は記録だけ（開眼の割合は blink の 20 s 計測で確認）
            expect(tag, not r['sleeping'] and not r['sleepLock'] and not r['zzz'], f'{rid} sleep visual {r}')
            expect(tag, r['dialogue'] == exp['dialogue'][rid], f'{rid} dialogue {r["dialogue"]}')
            expect(tag, r['collidersEnabled'] == r['colliders'], f'{rid} collider off')  # 既存：collider はリンさん 2・D 1（他の動物は近接 interaction のみ）

SIM = r"""([ids, secs, dt]) => {
  const I = window.DHT.interior, out = {};
  for (const id of ids) out[id] = { n: 0, open: 0, closed: 0, episodes: 0, nan: 0, prev: 0, sleeping: 0 };
  for (let s = 0; s < Math.round(secs / dt); s++) for (const id of ids) {
    const c = I.characters[id]; c.update(dt, false);
    const b = c.blinkDebug, o = out[id];
    const v = Math.max(b.blinkWeight ?? 0, b.sideWeights.length ? Math.min(...b.sideWeights) : 0);
    o.n++; if (!Number.isFinite(v)) { o.nan++; continue; }
    if (v <= 0.05) o.open++; if (v >= 0.95) o.closed++; if (v >= 0.5 && o.prev < 0.5) o.episodes++; o.prev = v; if (b.sleeping) o.sleeping++;
  }
  for (const o of Object.values(out)) delete o.prev; return out; }"""

async def part1(b):
    ctx = await b.new_context(viewport={'width': 1100, 'height': 700})
    pg = await load(ctx, '?date=2027-01-01&km=120&timeMode=day&time=0100&debug=1')
    st = await pg.evaluate("window.DHT.journeyStatus()")
    R['status']['url'] = {k: st[k] for k in ['currentJourneyState', 'date', 'dateSource', 'rawDistance', 'effectiveDistance', 'effectiveTrainDistance', 'trainSceneryMoving', 'shipAvailable', 'shipButtonVisible', 'residentMode', 'calendarMode', 'newYearDaySpecial', 'finalResidentMode', 'trainResidentCount', 'shipResidentCount']}
    log('status', R['status']['url'])
    expect('url', st['currentJourneyState'] == 'TRAIN_JOURNEY' and st['calendarMode'] == 'NEW_YEAR_DAY' and st['newYearDaySpecial'] is True, 'state')
    expect('url', st['effectiveDistance'] == 120 and st['trainSceneryMoving'] is True, 'distance / scenery unchanged')
    expect('url', st['shipButtonVisible'] is False and st['shipAvailable'] is False, 'ship button hidden')
    expect('url', st['residentMode'] == {'train': 'schedule', 'ship': 'absent'}, 'journey residentMode field unchanged')
    expect('url', st['finalResidentMode'] == {'train': 'newyear', 'ship': 'absent'}, 'final mode')
    hud = await pg.evaluate("document.title")
    expect('branding', hud == 'FOREST SCHOOL EXPRESS — Stage', hud)
    await enter(pg)
    exp = await resolver(pg, '2027-01-01', 60)
    # Room 1 / 2 / 3：Warp（jumpTo）で入り、会話・culling・screenshot
    for room, ids in ROOMS.items():
        ok = await pg.evaluate(f"window.DHT.interior.jumpTo('{room}')")
        expect(room, ok is not False, 'warp refused')
        await pg.evaluate("() => { const I = window.DHT.interior; I._visKey = null; I.update(1/60); I.render(); }")
        await pg.wait_for_timeout(400)
        s = await pg.evaluate(SNAP)
        check_newyear(room, s, exp)
        talks = {rid: await talk(pg, rid) for rid in ids}
        for rid, t in talks.items():
            expect(room, t.get('on') and t.get('text') == exp['dialogue'][rid], f'{rid} talk {t}')
        others = [rid for r2, ids2 in ROOMS.items() if r2 != room for rid in ids2]
        culled = [rid for rid in others if not s['residents'][rid]['visible']]
        expect(room, len(culled) == len(others), f'culling: visible others {set(others) - set(culled)}')
        R['rooms'][room] = {'residents': {rid: s['residents'][rid] for rid in ids}, 'room': s['rooms'][room], 'talk': talks, 'otherRoomResidentsCulled': f'{len(culled)}/{len(others)}'}
        await pg.screenshot(path=f'{OUT}/phase4f6_{room}_2027-01-01_0100.png')
        log(room, 'ok' if not [f for f in R['failures'] if f.startswith(room)] else 'FAIL')
    # 時刻を変えても（reload なし）同じ
    for hhmm in ['0000', '0600', '1200', '1800', '2359']:
        await pg.evaluate(f"window.DHT.debug.setTime('{hhmm}')")
        await pg.evaluate("() => { const I = window.DHT.interior; I.update(1/60); }")
        s = await pg.evaluate(SNAP)
        check_newyear(f'time {hhmm}', s, exp)
        R['times'][hhmm] = {rid: s['residents'][rid]['roomId'] for rid in s['residents']} | {'locked': [z for z, r in s['rooms'].items() if r['locked']], 'walking': [k for k, r in s['residents'].items() if r['moving']], 'sleeping': [k for k, r in s['residents'].items() if r['sleeping']]}
    log('times', R['times'])
    # 瞬き（01:00 = 通常なら sleeping）：A・Y・Rin + 他 6 人
    await pg.evaluate("window.DHT.debug.setTime('0100')")
    await pg.evaluate("() => window.DHT.interior.update(1/60)")
    R['blink'] = await pg.evaluate(SIM, [['cat', 'dog', 'rin', 'monkey', 'squirrel', 'duck', 'pony', 'tiger', 'rabbit'], 20, 1 / 30])
    for rid, o in R['blink'].items():
        R['nan'] += o['nan']
        expect(f'blink {rid}', o['sleeping'] == 0 and o['open'] / o['n'] > 0.8, f'{o}')
        if rid in ('cat', 'dog', 'rin'): expect(f'blink {rid}', o['episodes'] >= 2, f'episodes {o["episodes"]}')
    log('blink', {k: (v['episodes'], round(v['open'] / v['n'], 3)) for k, v in R['blink'].items()})
    save()
    return pg

async def part2(pg):
    async def go(date, km):
        r = await pg.evaluate(f"window.DHT.debug.setJourney({{ date: '{date}', km: {km} }})")
        await pg.evaluate("() => { const I = window.DHT.interior; I.update(1/60); I.render(); }")
        return r
    minute, hhmm = 11 * 60 + 30, '1130'  # 11:30（通常は C が Corridor を歩く時刻）
    await pg.evaluate(f"window.DHT.debug.setTime('{hhmm}')")
    seq = []
    for date, km in [('2026-12-31', 0), ('2027-01-01', 40), ('2027-01-02', 80), ('2027-01-01', 40)]:
        st = await go(date, km)
        s = await pg.evaluate(SNAP)
        count_nan(date, s)
        exp = await resolver(pg, date, minute)
        tag = f'switch {date}'
        rec = {'state': st['currentJourneyState'], 'calendarMode': st['calendarMode'], 'placerMode': s['mode'], 'effectiveDistance': st['effectiveDistance'],
               'walking': [k for k, r in s['residents'].items() if r['moving']], 'sleeping': [k for k, r in s['residents'].items() if r['sleeping']],
               'locked': [z for z, r in s['rooms'].items() if r['locked']]}
        if date == '2026-12-31':
            expect(tag, st['currentJourneyState'] == 'PRELAUNCH_READY' and s['mode'] == 'prelaunch' and st['newYearDaySpecial'] is False, rec)
            for room, ids in ROOMS.items():
                for rid in ids: expect(tag, s['residents'][rid]['dialogue'] == exp['prelaunch'][rid] and s['residents'][rid]['roomId'] == room, rid)
        elif date == '2027-01-01':
            check_newyear(tag, s, exp)
            expect(tag, st['effectiveDistance'] == km, 'distance')
        else:  # 2027-01-02：resolver と一致
            expect(tag, s['mode'] == 'schedule' and st['newYearDaySpecial'] is False, rec)
            ZONE = {'Room1': 'room1', 'Room2': 'room2', 'Room3': 'room3', 'Corridor': 'corridor', 'Dining & Lounge': 'lounge', 'View Room': 'viewroom'}
            for rid, e in exp['schedule'].items():
                r = s['residents'][rid]
                expect(tag, r['location'] == e['location'] and r['roomId'] == ZONE.get(e['location'], r['roomId']), f"{rid} {r['location']} vs {e['location']}")
                expect(tag, r['sleeping'] == (e['dialogue'] is None) and r['dialogue'] == e['dialogue'], f'{rid} dialogue')
                expect(tag, r['moving'] == (e['location'] == 'Corridor'), f'{rid} walk')
                expect(tag, r['dialogue'] not in exp['dialogue'].values(), f'{rid} stale new-year line')
            for z, lk in exp['rooms'].items(): expect(tag, s['rooms'][z]['locked'] == lk, f'{z} lock')
            expect(tag, 'monkey' in rec['walking'], 'C walks again')
            # 1 月 2 日 01:00：sleeping・Zzz・Lock が通常どおり
            await pg.evaluate("window.DHT.debug.setTime('0100')")
            await pg.evaluate("() => window.DHT.interior.update(1/60)")
            s2 = await pg.evaluate(SNAP)
            e2 = await resolver(pg, date, 60)
            for rid, e in e2['schedule'].items():
                expect(tag + ' 0100', s2['residents'][rid]['scheduleSleeping'] == e['sleeping'] and s2['residents'][rid]['sleepLock'] == e['sleeping'] and (s2['residents'][rid]['eyesClosed'] or not e['sleeping']), rid)
            for z, lk in e2['rooms'].items(): expect(tag + ' 0100', s2['rooms'][z]['locked'] == lk, z)
            rec['at0100'] = {'sleeping': [k for k, r in s2['residents'].items() if r['scheduleSleeping']], 'locked': [z for z, r in s2['rooms'].items() if r['locked']]}
            await pg.evaluate(f"window.DHT.debug.setTime('{hhmm}')")
        seq.append({'date': date, **rec})
        log('switch', date, rec)
    R['switch'] = seq
    # 元日 × 異常距離（debug）：SHIP_JOURNEY / JOURNEY_COMPLETE は既存どおり。Ship button は MAP の HUD なので MAP へ戻ってから確認
    await pg.evaluate("window.DHT.boarding.leave()")
    await pg.wait_for_timeout(1500)
    for km, want in [(1326, 'SHIP_JOURNEY'), (2062, 'JOURNEY_COMPLETE')]:
        st = await pg.evaluate(f"window.DHT.debug.setJourney({{ date: '2027-01-01', km: {km} }})")
        R['ship'][str(km)] = {k: st[k] for k in ['currentJourneyState', 'calendarMode', 'newYearDaySpecial', 'residentMode', 'finalResidentMode', 'trainResidentCount', 'shipResidentCount', 'shipButtonVisible']}
        expect(f'ship {km}', st['currentJourneyState'] == want and st['newYearDaySpecial'] is False and st['finalResidentMode'] == st['residentMode'] and st['trainResidentCount'] == 0 and st['shipResidentCount'] == 9 and st['shipButtonVisible'], R['ship'][str(km)])
    log('ship', R['ship'])
    save()

INTRUN = r"""([n]) => { const I = window.DHT.interior, info = I.renderer.info, gl = I.renderer.getContext(), px = new Uint8Array(4);
  const t0 = performance.now(); for (let i = 0; i < n; i++) { I.update(1 / 60); I.render(); } gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  return { frameMs: (performance.now() - t0) / n, draws: info.render.calls, tris: info.render.triangles }; }"""

async def part3(b):
    P = R['perf']
    for date in ['2026-12-31', '2027-01-01']:
        ctx = await b.new_context(viewport={'width': 960, 'height': 600})
        pg = await load(ctx, f'?date={date}&km=15&timeMode=day&time=1200&debug=1')
        await enter(pg)
        await pg.evaluate("window.DHT.interior.jumpTo('room3')")
        await pg.evaluate("() => { const I = window.DHT.interior; I._freeze = true; I._visKey = null; I.update(0); }")
        P.setdefault('staticSnapshot', {})[date] = await pg.evaluate("() => { const I = window.DHT.interior; I.update(0); I.render(); const i = I.renderer.info.render; return i.calls + ':' + i.triangles; }")
        await pg.evaluate(INTRUN, [20])
        runs = [await pg.evaluate(INTRUN, [60]) for _ in range(3)]
        P.setdefault('frameMs', {})[date] = round(sorted(r['frameMs'] for r in runs)[1], 3)
        await ctx.close()
    P['drawCallDelta'] = 0 if P['staticSnapshot']['2026-12-31'] == P['staticSnapshot']['2027-01-01'] else 'differs'
    expect('perf', P['drawCallDelta'] == 0, P['staticSnapshot'])
    log('perf', P)
    save()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=ARGS)
        pg = await part1(b)
        await part2(pg)
        await part3(b)
        await b.close()
    R['runtimeErrors'] = len(R['errors'])
    save()
    log('failures', len(R['failures']), R['failures'][:20])
    log('errors', R['errors'][:10])

asyncio.run(main())
