"""Phase 3 browser QA: Room Lock → Door / Warp / Zone culling in the real app.
Usage: python3 tests/qa/qa_phase3_browser.py <base_url> <out_dir> [parts=1,2,3,4,5] [times=0230,0830|all] [baseline=<url of Phase 2.5 build>]
  1 = §36 URLs × train/ship (state, menu, door prompt, culling; physical door + warp at the 5 key times)
  2 = player inside a room when it turns OPEN → LOCK (train Room3 07:59→08:00, ship Room2 20:59→21:00 incl. balcony)
  3 = performance: Phase 2.5 baseline vs Phase 3 at 02:30 / 18:30 (all room doors opened from the corridor)
  4 = mobile (touch): warp menu tap + door action button
  5 = regression (MAP / invalid time / timeMode / km / hologram slides / no debug)
Results are merged into <out_dir>/browser_qa_results.json."""
import asyncio, sys, json, os, time
from playwright.async_api import async_playwright
BASE, OUT = sys.argv[1], sys.argv[2]
OPT = dict(a.split('=', 1) for a in sys.argv[3:] if '=' in a)
PARTS = set(OPT.get('parts', '1,2,3,4,5').split(','))
TIMES = None if OPT.get('times', 'all') == 'all' else OPT['times'].split(',')
BASELINE = OPT.get('baseline')
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
URL_TIMES = ['0230', '0459', '0500', '0830', '1159', '1200', '1530', '1559', '1600', '2059', '2100', '2130', '2259', '2300', '2330']
KEY_TIMES = {'0230', '0830', '1530', '2130', '2330'}
PATH = f'{OUT}/browser_qa_results.json'
R = json.load(open(PATH)) if os.path.exists(PATH) else {}
for k, d in [('urls', {}), ('physical', {}), ('playerInside', {}), ('perf', {}), ('mobile', {}), ('regression', {}), ('mismatches', []), ('errors', [])]:
    R.setdefault(k, d)
def save(): json.dump(R, open(PATH, 'w'), ensure_ascii=False, indent=1)

STATE_JS = """(v) => { const I = window.DHT.interior, m = window.DHT.schedule.getScheduleTime().minutesOfDay;
  const truth = window.DHT.residents.getAllRoomStates(m, v).map(r => [r.roomId, r.locked]);
  const snap = I.roomAccessSnapshot();
  const menu = [...document.querySelectorAll('[data-room1=zone-menu] [data-zone]')].map(b => ({ zone: b.dataset.zone, text: b.textContent, disabled: b.disabled, aria: b.getAttribute('aria-disabled') }));
  const doors = I.access.zoneIds.map(z => ({ zone: z, blocked: !!I._lockedOutDoorZone(I.doorById[z + '-door']) }));
  return { minute: m, label: window.DHT.schedule.getScheduleTime().label, vehicle: I.kind, zone: I.zone?.id, truth, snap, menu, doors, visible: [...I.visible].sort(),
    activeMixers: Object.values(I.characters).filter(c => c.group.visible).length }; }"""

def check_state(tag, st):
    errs = []
    truth = dict(st['truth'])
    for s in st['snap']:
        t = truth[s['roomId']]
        if s['locked'] != t: errs.append(f'{tag} {s["roomId"]} snapshot locked {s["locked"]} != {t}')
        if (s['door'] == 'blocked') != t or (s['warp'] == 'disabled') != t: errs.append(f'{tag} {s["roomId"]} door/warp {s["door"]}/{s["warp"]} vs locked {t}')
        if t and not s['playerInside'] and s['zoneActive']: errs.append(f'{tag} {s["roomId"]} locked but zone active from outside')
        if t and not s['playerInside'] and s['zone'] != 'culled': errs.append(f'{tag} {s["roomId"]} zone {s["zone"]}')
    for d in st['doors']:
        t = truth['Room' + d['zone'][4:]]
        if d['blocked'] != t: errs.append(f'{tag} {d["zone"]} door prompt blocked {d["blocked"]} != {t}')
    for b in st['menu']:
        if b['zone'].startswith('room'):
            t = truth['Room' + b['zone'][4:]]
            if b['disabled'] != t or b['aria'] != str(t).lower() or (('🔒' in b['text']) != t): errs.append(f'{tag} menu {b}')
        elif b['disabled']: errs.append(f'{tag} public area disabled: {b}')
    return errs

async def load(ctx, q):
    pg = await ctx.new_page()
    pg.on('pageerror', lambda e: R['errors'].append(f'{q}: {e}'))
    await pg.goto(BASE + q)
    await pg.wait_for_function("document.getElementById('loading')?.classList.contains('is-done') && window.DHT && window.DHT.vehicles.plan", timeout=180000)
    await pg.wait_for_timeout(1000)
    return pg

async def enter(pg, kind):
    await pg.evaluate(f"(async () => {{ const b = window.DHT.boarding; b.openDialog('{kind}'); await b.board(); }})()")
    await pg.wait_for_function("window.DHT.boarding.state === 'room'", timeout=120000)
    await pg.wait_for_timeout(1300)

async def leave(pg):
    await pg.evaluate("window.DHT.boarding.leave()")
    await pg.wait_for_function("window.DHT.boarding.state === 'map'", timeout=30000)
    await pg.wait_for_timeout(500)

RESET_DOORS = "() => { const I = window.DHT.interior; for (const d of I.doors) { d.open = d.target = 0; I._applyDoor(d); } I._visKey = null; }"

async def door_test(pg, zone, shot=None):
    """廊下から扉まで実際に歩いて近づき（↑キー）、表示を読み、E を押し、さらに前へ歩いて入れるか"""
    await pg.evaluate("window.DHT.interior.jumpTo('corridor')")
    await pg.evaluate(RESET_DOORS)
    # 扉の前（廊下側）から廊下に沿って 1.2 m 離れた位置。扉の方を向いて立つ（headless の SwiftShader は数 fps なので歩きは条件待ち）
    await pg.evaluate("""(z) => { const I = window.DHT.interior, t = I.targets.find(t => t.id === z + '-door'), c = I.zones.find(q => q.id === 'corridor');
      const cz = (c.z0 + c.z1) / 2, x = t.anchor.x - 1.2, ax = t.anchor.x, az = t.anchor.z + (cz - t.anchor.z) * 0.35;
      I.teleport(x, cz, Math.atan2(-(ax - x), -(az - cz))); I.update(0); }""", zone)
    await pg.wait_for_timeout(300)
    await pg.keyboard.down('ArrowUp')
    t0 = time.time(); focused = False
    while time.time() - t0 < 30:
        focused = await pg.evaluate("(z) => window.DHT.interior.focus?.id === z + '-door'", zone)
        if focused: break
        await pg.wait_for_timeout(40)
    await pg.keyboard.up('ArrowUp')
    await pg.wait_for_timeout(250)
    walked = await pg.evaluate("() => +window.DHT.interior.player.pos.x.toFixed(2)")
    prompt = await pg.evaluate("() => { const p = document.querySelector('[data-room1=prompt]'); return { text: p.textContent, on: p.classList.contains('is-on') }; }")
    await pg.evaluate("() => { document.querySelector('[data-room1=toast]').textContent = ''; }")  # トーストは 2.2 秒で消えるので文字で確かめる
    await pg.keyboard.press('e')
    try:  # 開く扉は開ききるまで、Lock 中の扉はトーストが出るまで
        await pg.wait_for_function("(z) => { const I = window.DHT.interior, d = I.doorById[z + '-door']; return d.open > 0.6 || document.querySelector('[data-room1=toast]').textContent !== ''; }", arg=zone, timeout=15000)
    except Exception: pass
    await pg.wait_for_timeout(800)
    after = await pg.evaluate("""(z) => { const I = window.DHT.interior, d = I.doorById[z + '-door'], t = document.querySelector('[data-room1=toast]');
      return { open: +d.open.toFixed(2), target: d.target, toast: t.textContent || null }; }""", zone)
    if shot:  # 扉の正面に立ち（表示が画面に入る向き）、E を押した直後を撮る：🔒 の表示 + 入れない理由のトースト
        await pg.evaluate("""(z) => { const I = window.DHT.interior, t = I.targets.find(t => t.id === z + '-door'), c = I.zones.find(q => q.id === 'corridor');
          const cz = (c.z0 + c.z1) / 2, sz = t.anchor.z + (cz - t.anchor.z) * 0.75; I.teleport(t.anchor.x + 0.35, sz, Math.atan2(0.35, -(t.anchor.z - sz))); I.update(0); }""", zone)
        await pg.wait_for_timeout(1200)
        if await pg.evaluate("(z) => !!window.DHT.interior._lockedOutDoorZone(window.DHT.interior.doorById[z + '-door'])", zone):
            await pg.keyboard.press('e')  # Lock 中だけ：入れない理由のトーストも写す（開く扉は開いたまま写す）
            await pg.wait_for_timeout(500)
        await pg.screenshot(path=shot)
    # 扉の正面（廊下側）から部屋の方へまっすぐ歩く
    await pg.evaluate("""(z) => { const I = window.DHT.interior, t = I.targets.find(t => t.id === z + '-door'), c = I.zones.find(q => q.id === 'corridor');
      const cz = (c.z0 + c.z1) / 2, x = t.anchor.x, sz = t.anchor.z + (cz - t.anchor.z) * 0.8; I.teleport(x, sz, Math.atan2(0, -(t.anchor.z - sz))); I.update(0); }""", zone)
    await pg.keyboard.down('ArrowUp')
    t0 = time.time()
    while time.time() - t0 < 14:  # 部屋に入れたら止める。Lock 中なら扉の当たり判定で止まったまま
        if await pg.evaluate("(z) => window.DHT.interior.zone.id === z", zone): break
        await pg.wait_for_timeout(100)
    await pg.keyboard.up('ArrowUp')
    await pg.wait_for_timeout(300)
    entered = await pg.evaluate("() => window.DHT.interior.zone.id")
    vis = await pg.evaluate("(z) => window.DHT.interior.visible.has(z)", zone)
    await pg.evaluate("window.DHT.interior.jumpTo('corridor')")
    await pg.evaluate(RESET_DOORS)
    await pg.wait_for_timeout(200)
    return {'focused': focused, 'walkedToX': walked, 'prompt': prompt, 'afterE': after, 'zoneAfterWalk': entered, 'roomVisibleAfterWalk': vis}

async def warp_test(pg, locked_rooms, open_target, shot=None):
    """メニューを開き、Lock 中の部屋（disabled）を押しても移動しないこと・開いている先へは移動できること"""
    res = {'lockedClicks': [], 'openClick': None}
    await pg.evaluate("window.DHT.interior.jumpTo('lounge')")
    await pg.click('[data-room1="zone-btn"]')
    await pg.wait_for_timeout(250)
    if shot: await pg.screenshot(path=shot)
    for z in locked_rooms:
        await pg.click(f'[data-room1="zone-menu"] [data-zone="{z}"]', force=True)  # disabled のボタンを強制的に押す（マウス）
        await pg.wait_for_timeout(200)
        z2 = await pg.evaluate("() => window.DHT.interior.zone.id")
        jt = await pg.evaluate("(z) => window.DHT.interior.jumpTo(z)", z)  # 直接呼んでも移動しない（二重の防ぎ）
        res['lockedClicks'].append({'zone': z, 'zoneAfterClick': z2, 'jumpToResult': jt, 'zoneAfterJump': await pg.evaluate("() => window.DHT.interior.zone.id")})
        if not await pg.evaluate("() => !document.querySelector('[data-room1=zone-menu]').hidden"): await pg.click('[data-room1="zone-btn"]')
    if not await pg.evaluate("() => !document.querySelector('[data-room1=zone-menu]').hidden"): await pg.click('[data-room1="zone-btn"]')
    await pg.click(f'[data-room1="zone-menu"] [data-zone="{open_target}"]')
    await pg.wait_for_timeout(400)
    res['openClick'] = {'zone': open_target, 'zoneAfter': await pg.evaluate("() => window.DHT.interior.zone.id")}
    await pg.evaluate("window.DHT.interior.jumpTo('lounge')")
    return res

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS)
        ctx = await b.new_context(viewport={'width': 1280, 'height': 800})

        # ---------------- 1) URL × train / ship ----------------
        for hhmm in (URL_TIMES if '1' in PARTS else []):
            if TIMES and hhmm not in TIMES: continue
            pg = await load(ctx, f'?debug=1&time={hhmm}')
            R['urls'][hhmm] = {}
            for v in ['train', 'ship']:
                await enter(pg, v)
                st = await pg.evaluate(STATE_JS, v)
                errs = check_state(f'{hhmm} {v}', st)
                entry = {'locked': [r for r, l in st['truth'] if l], 'menuDisabled': [m['zone'] for m in st['menu'] if m['disabled']],
                         'doorBlocked': [d['zone'] for d in st['doors'] if d['blocked']], 'snap': st['snap'], 'visible': st['visible'], 'activeMixers': st['activeMixers'], 'ok': not errs}
                if hhmm in KEY_TIMES:
                    phys = {'doors': {}, 'warp': None}
                    locked = [s['zoneId'] for s in st['snap'] if s['locked']]
                    for s in st['snap']:
                        z = s['zoneId']
                        shot = f'{OUT}/{v}_{hhmm}_door_{z}.png' if (hhmm, v, z) in {('0830', 'train', 'room3'), ('0830', 'ship', 'room3'), ('0830', 'ship', 'room4'), ('2130', 'train', 'room2'), ('2130', 'ship', 'room2'), ('1530', 'ship', 'room4'), ('0230', 'ship', 'room1'), ('2330', 'ship', 'room3')} else None
                        r = await door_test(pg, z, shot)
                        phys['doors'][z] = r
                        if s['locked']:
                            ok = r['focused'] and r['prompt']['text'].startswith('🔒') and r['afterE']['open'] == 0 and r['afterE']['toast'] and '入室できません' in r['afterE']['toast'] and r['zoneAfterWalk'] != z and not r['roomVisibleAfterWalk']
                        else:
                            ok = r['focused'] and r['prompt']['text'] == 'E：ドアを開ける' and r['afterE']['open'] > 0.5 and r['zoneAfterWalk'] == z
                        if not ok: errs.append(f'{hhmm} {v} door {z} locked={s["locked"]}: {r}')
                        r['ok'] = ok
                    open_target = next((s['zoneId'] for s in st['snap'] if not s['locked']), 'aft' if v == 'ship' else 'viewroom')
                    # debug の詳細欄：Lock している部屋（無ければ Room2）を選んでから メニューを開いて撮る
                    sel = next((s['roomId'] for s in st['snap'] if s['locked']), 'Room2')
                    await pg.click(f'.sched-debug__room[data-room="{sel}"]')
                    w = await warp_test(pg, locked, open_target, shot=f'{OUT}/{v}_{hhmm}_warp_menu.png' if hhmm in {'0830', '2130', '1530', '0230', '2330'} else None)
                    phys['warp'] = w
                    phys['debugDetail'] = await pg.evaluate("() => document.querySelector('.sched-debug__detail').innerText")
                    await pg.click(f'.sched-debug__room[data-room="{sel}"]')
                    for c in w['lockedClicks']:
                        if c['zoneAfterClick'] == c['zone'] or c['jumpToResult'] or c['zoneAfterJump'] == c['zone']: errs.append(f'{hhmm} {v} warp into locked {c}')
                    if w['openClick']['zoneAfter'] != open_target: errs.append(f'{hhmm} {v} warp to open {w["openClick"]}')
                    entry['physical'] = phys
                    st2 = await pg.evaluate(STATE_JS, v)
                    errs += check_state(f'{hhmm} {v} after physical', st2)
                entry['ok'] = not errs
                R['urls'][hhmm][v] = entry
                R['mismatches'] += errs
                print(hhmm, v, 'locked', entry['locked'], 'menu', entry['menuDisabled'], 'door', entry['doorBlocked'], 'OK' if not errs else errs, flush=True)
                await leave(pg)
            save()
            await pg.close()

        # ---------------- 2) player inside when the room turns OPEN → LOCK ----------------
        for v, z, t0, t1 in ([('train', 'room3', '0759', '0800'), ('ship', 'room2', '2059', '2100'), ('ship', 'room4', '0759', '0800')] if '2' in PARTS else []):
            pg = await load(ctx, f'?debug=1&time={t0}')
            await enter(pg, v)
            res = {'vehicle': v, 'room': z, 'from': t0, 'to': t1}
            res['jumped'] = await pg.evaluate("(z) => window.DHT.interior.jumpTo(z)", z)
            if v == 'ship' and z == 'room2':  # バルコニーに出てから Lock させる
                await pg.evaluate("""(z) => { const I = window.DHT.interior, d = I.doorById[z + '-bdoor']; d.target = 1; }""", z)
                await pg.wait_for_timeout(1000)
                await pg.evaluate("""(z) => { const I = window.DHT.interior, t = I.targets.find(t => t.id === z + '-bdoor'); I.teleport(t.anchor.x, t.anchor.z - 0.9, Math.PI); I.update(0); }""", z)
                await pg.wait_for_timeout(300)
            pos0 = await pg.evaluate("() => { const p = window.DHT.interior.player.pos; return [+p.x.toFixed(3), +p.z.toFixed(3), window.DHT.interior.zone.id]; }")
            await pg.screenshot(path=f'{OUT}/inside_{v}_{z}_{t0}_open.png')
            await pg.evaluate(f"window.DHT.debug.setTime('{t1}')")
            await pg.wait_for_timeout(1600)  # 0.5 秒ごとの tick + debug パネルの 1 秒
            st = await pg.evaluate(STATE_JS, v)
            pos1 = await pg.evaluate("() => { const p = window.DHT.interior.player.pos; return [+p.x.toFixed(3), +p.z.toFixed(3), window.DHT.interior.zone.id]; }")
            await pg.click(f'.sched-debug__room[data-room="Room{z[4:]}"]')
            await pg.wait_for_timeout(300)
            await pg.screenshot(path=f'{OUT}/inside_{v}_{z}_{t1}_locked_still_rendered.png')
            s = next(x for x in st['snap'] if x['zoneId'] == z)
            sections = await pg.evaluate("(z) => { const I = window.DHT.interior; return { room: I.sections[z].visible, balcony: I.sections[z + 'b']?.visible ?? null }; }", z)
            res.update({'posBefore': pos0, 'posAfter': pos1, 'teleported': pos0[:2] != pos1[:2], 'snapAfterLock': s, 'sectionsVisible': sections, 'menuDisabled': [m['zone'] for m in st['menu'] if m['disabled']]})
            # 退出：部屋の中から扉まで歩いて E（開く）→ 廊下へ出る
            # 部屋の中、廊下側の扉の 0.56 m 手前で扉の方を向く（船室では扉の横にトイレ・シャワーの札がある）
            await pg.evaluate("""(z) => { const I = window.DHT.interior, t = I.targets.find(t => t.id === z + '-door'), c = I.zones.find(q => q.id === z);
              const inward = (c.z0 + c.z1) / 2 < t.anchor.z ? -1 : 1; const x = t.anchor.x, sz = t.anchor.z + inward * 0.56;
              I.teleport(x, sz, Math.atan2(0, -(t.anchor.z - sz))); I.update(0); }""", z)
            await pg.wait_for_timeout(300)
            res['promptInside'] = await pg.evaluate("() => document.querySelector('[data-room1=prompt]').textContent")
            await pg.keyboard.press('e')
            try: await pg.wait_for_function("(z) => window.DHT.interior.doorById[z + '-door'].open > 0.6", arg=z, timeout=15000)
            except Exception: pass
            res['doorFromInside'] = await pg.evaluate("(z) => +window.DHT.interior.doorById[z + '-door'].open.toFixed(2)", z)
            await pg.keyboard.down('ArrowUp')
            t0 = time.time()
            while time.time() - t0 < 20:
                if await pg.evaluate("() => window.DHT.interior.zone.id === 'corridor'"): break
                await pg.wait_for_timeout(100)
            await pg.keyboard.down('ArrowUp'); await pg.wait_for_timeout(800); await pg.keyboard.up('ArrowUp'); await pg.wait_for_timeout(200)
            res['zoneAfterExit'] = await pg.evaluate("() => window.DHT.interior.zone.id")
            # 廊下を少し離れる（扉の敷居から 0.45 m 以上）→ 扉が自動で閉まる → Lock 中なので描かない・入れない
            await pg.evaluate("""() => { const I = window.DHT.interior, c = I.zones.find(q => q.id === 'corridor'); const p = I.player.pos; I.teleport(p.x - 1.2, (c.z0 + c.z1) / 2, Math.PI / 2); I.update(0); }""")
            try: await pg.wait_for_function("(z) => window.DHT.interior.doorById[z + '-door'].open === 0", arg=z, timeout=15000)
            except Exception: pass
            await pg.wait_for_timeout(500)
            st2 = await pg.evaluate(STATE_JS, v)
            s2 = next(x for x in st2['snap'] if x['zoneId'] == z)
            res['afterExit'] = {'doorOpen': await pg.evaluate("(z) => +window.DHT.interior.doorById[z + '-door'].open.toFixed(2)", z), 'snap': s2, 'roomVisible': z in st2['visible']}
            r = await door_test(pg, z, shot=f'{OUT}/inside_{v}_{z}_reentry_blocked.png')
            res['reentry'] = r
            jt = await pg.evaluate("(z) => window.DHT.interior.jumpTo(z)", z)
            res['warpReentry'] = {'jumpTo': jt, 'zone': await pg.evaluate("() => window.DHT.interior.zone.id")}
            ok = (res['jumped'] and not res['teleported'] and s['locked'] and s['playerInside'] and s['zoneActive'] and s['zone'] == 'kept (player inside)'
                  and sections['room'] and res['doorFromInside'] > 0.5 and res['zoneAfterExit'] == 'corridor' and res['afterExit']['doorOpen'] == 0
                  and not res['afterExit']['roomVisible'] and res['afterExit']['snap']['zone'] == 'culled' and r['afterE']['open'] == 0 and r['zoneAfterWalk'] != z
                  and not jt and res['warpReentry']['zone'] != z and z in res['menuDisabled'])
            if v == 'ship' and z == 'room2': ok = ok and pos0[2] == 'room2b' and sections['balcony']
            res['ok'] = bool(ok)
            if not ok: R['mismatches'].append(f'player-inside {v} {z}: {res}')
            R['playerInside'][f'{v}_{z}'] = res
            print('inside', v, z, 'OK' if ok else res, flush=True)
            save()
            await pg.close()

        # ---------------- 3) performance: Phase 2.5 vs Phase 3 ----------------
        async def perf_run(base, tag, hhmm, v):
            pg = await ctx.new_page()
            await pg.goto(base + f'?debug=1&time={hhmm}')
            await pg.wait_for_function("document.getElementById('loading')?.classList.contains('is-done') && window.DHT && window.DHT.vehicles.plan", timeout=180000)
            await enter(pg, v)
            # 廊下の中央で、すべての個室の扉を開けた状態（Phase 3 では Lock 中の部屋の扉は葉っぱが離れているので閉まる）
            await pg.evaluate("""() => { const I = window.DHT.interior; I.jumpTo('corridor'); for (const d of I.doors) if (/^room\\d-door$/.test(d.id)) d.target = 1; }""")
            await pg.wait_for_timeout(2500)
            out = await pg.evaluate("""async () => { const I = window.DHT.interior; const r = window.DHT.renderer; let calls = 0, tris = 0, n = 0;
              const t0 = performance.now(); let frames = 0;
              await new Promise((res) => { const f = () => { frames++; calls += r.info.render.calls; tris += r.info.render.triangles; n++; if (performance.now() - t0 < 4000) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
              const rooms = Object.keys(I.sections).filter(k => /^room\\d$/.test(k));
              return { fps: +(frames / ((performance.now() - t0) / 1000)).toFixed(1), drawCalls: Math.round(calls / n), triangles: Math.round(tris / n),
                activeMixers: Object.values(I.characters).filter(c => c.group.visible).length, totalCharacters: Object.keys(I.characters).length,
                activeRoomZones: rooms.filter(k => I.visible.has(k)), visibleZones: [...I.visible].sort(),
                roomDoorsOpen: I.doors.filter(d => /^room\\d-door$/.test(d.id) && d.open > 0.5).map(d => d.id) }; }""")
            await pg.close()
            return out
        for hhmm in (['0230', '1830'] if '3' in PARTS else []):
            for v in ['train', 'ship']:
                key = f'{v}_{hhmm}'
                R['perf'][key] = {'phase3': await perf_run(BASE, 'p3', hhmm, v)}
                if BASELINE: R['perf'][key]['phase2_5'] = await perf_run(BASELINE, 'p25', hhmm, v)
                print('perf', key, R['perf'][key], flush=True)
                save()

        # ---------------- 4) mobile (touch) ----------------
        for name, vp in ([('portrait', {'width': 390, 'height': 844}), ('landscape', {'width': 844, 'height': 390})] if '4' in PARTS else []):
            mctx = await b.new_context(viewport=vp, is_mobile=True, has_touch=True, device_scale_factor=2)
            pg = await mctx.new_page()
            pg.on('pageerror', lambda e: R['errors'].append(f'mobile: {e}'))
            await pg.goto(BASE + '?debug=1&time=2130')
            await pg.wait_for_function("document.getElementById('loading')?.classList.contains('is-done') && window.DHT && window.DHT.vehicles.plan", timeout=180000)
            await enter(pg, 'ship')
            m = {'touch': await pg.evaluate("document.body.classList.contains('is-touch')")}
            await pg.tap('[data-room1="zone-btn"]'); await pg.wait_for_timeout(300)
            await pg.screenshot(path=f'{OUT}/mobile_{name}_ship_2130_warp_menu.png')
            await pg.tap('[data-room1="zone-menu"] [data-zone="room2"]', force=True); await pg.wait_for_timeout(300)
            m['tapLockedRoom2'] = await pg.evaluate("() => window.DHT.interior.zone.id")
            if not await pg.evaluate("() => !document.querySelector('[data-room1=zone-menu]').hidden"): await pg.tap('[data-room1="zone-btn"]'); await pg.wait_for_timeout(200)
            await pg.tap('[data-room1="zone-menu"] [data-zone="room1"]'); await pg.wait_for_timeout(500)
            m['tapOpenRoom1'] = await pg.evaluate("() => window.DHT.interior.zone.id")
            # 扉の前に立つ → 右下のアクションボタンの表示 → タップしても開かない
            await pg.evaluate("""() => { const I = window.DHT.interior; I.jumpTo('corridor'); const t = I.targets.find(t => t.id === 'room2-door'), c = I.zones.find(q => q.id === 'corridor');
              const cz = (c.z0 + c.z1) / 2; I.teleport(t.anchor.x, t.anchor.z + (cz - t.anchor.z) * 0.6, Math.atan2(0, -(t.anchor.z - cz))); I.update(0); }""")
            await pg.wait_for_timeout(600)
            m['actionLabel'] = await pg.evaluate("() => { const b = document.querySelector('[data-room1=act]'); return b && !b.hidden ? b.textContent : null; }")
            await pg.screenshot(path=f'{OUT}/mobile_{name}_ship_2130_door_room2.png')
            await pg.evaluate("() => { document.querySelector('[data-room1=toast]').textContent = ''; }")
            await pg.tap('[data-room1="act"]')  # 右下のアクションボタンをタップ
            try: await pg.wait_for_function("() => document.querySelector('[data-room1=toast]').textContent !== ''", timeout=10000)
            except Exception: pass
            await pg.wait_for_timeout(1500)
            m['doorAfterTap'] = await pg.evaluate("() => +window.DHT.interior.doorById['room2-door'].open.toFixed(2)")
            m['toast'] = await pg.evaluate("() => document.querySelector('[data-room1=toast]').textContent")
            m['ok'] = m['touch'] and m['tapLockedRoom2'] != 'room2' and m['tapOpenRoom1'] == 'room1' and m['doorAfterTap'] == 0 and '🔒' in (m['actionLabel'] or '')
            if not m['ok']: R['mismatches'].append(f'mobile {name}: {m}')
            R['mobile'][name] = m
            print('mobile', name, m, flush=True)
            save()
            await pg.close(); await mctx.close()

        # ---------------- 5) regression ----------------
        if '5' in PARTS:
            for q in ['', '?debug=1&time=2500', '?debug=1&time=0230&timeMode=day&km=1500', '?time=0830']:
                pg = await load(ctx, q)
                st = await pg.evaluate("({ tod: window.DHT.tod.mode, km: window.DHT.progress?.progress?.currentKm ?? null, t: window.DHT.schedule.getScheduleTime().label, ov: window.DHT.schedule.getScheduleTime().overridden, panel: document.getElementById('schedule-debug').childElementCount, debugApi: !!window.DHT.debug?.setTime })")
                for v in ['train', 'ship']:
                    await enter(pg, v)
                    st[v] = await pg.evaluate(STATE_JS, v)
                    st[v] = {'locked': [r for r, l in st[v]['truth'] if l], 'menuDisabled': [m['zone'] for m in st[v]['menu'] if m['disabled']], 'errs': check_state(q, st[v])}
                    if q == '?debug=1&time=0230&timeMode=day&km=1500' and v == 'ship':
                        slides = {}
                        for k in ['brand', 'cm', 'ranking', 'guide', 'news']:
                            url = await pg.evaluate("""(k) => { const h = window.DHT.interior.hologram; const i = h.signage.slides.findIndex(s => s.kind === k); if (i < 0) return null; h.mode = 'signage'; h.slide = i; h._draw(); return h.canvas.toDataURL('image/png'); }""", k)
                            if url:
                                import base64; open(f'{OUT}/hologram_ship_{k}.png', 'wb').write(base64.b64decode(url.split(',')[1])); slides[k] = True
                        st['hologramSlides'] = slides
                    await leave(pg)
                R['regression'][q or '(none)'] = st
                R['mismatches'] += st['train']['errs'] + st['ship']['errs']
                print('regr', q or '(none)', st['tod'], st['km'], st['t'], st['ov'], st['panel'], st['debugApi'], st['train']['locked'], st['ship']['locked'], flush=True)
                if q == '?debug=1&time=2500': await pg.screenshot(path=f'{OUT}/regression_invalid2500_map.png')
                await pg.close()
            save()
        await b.close()
    save()
    print('MISMATCHES:', R['mismatches']); print('PAGE ERRORS:', R['errors'])
asyncio.run(main())
