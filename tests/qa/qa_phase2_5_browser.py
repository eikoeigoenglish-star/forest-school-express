"""Phase 2.5 browser QA: train / ship resident schedules in the real app.
Usage: python3 tests/qa/qa_phase2_5_browser.py <base_url> <out_dir> [times=0830,2130|all] [parts=1,2,3,4,5]
  parts: 1 = key times in train/ship interiors, 2 = MAP vehicle, 3 = hologram/timeMode/perf, 4 = regression, 5 = mobile
  Results are merged into <out_dir>/browser_qa_results.json (so a long run can be resumed part by part).
Needs: node tests/qa/qa_phase2_5_schedule.mjs <out_dir> first (expected states = schedule_qa.json)."""
import asyncio, sys, json, base64
from playwright.async_api import async_playwright
BASE, OUT = sys.argv[1], sys.argv[2]
OPT = dict(a.split('=', 1) for a in sys.argv[3:] if '=' in a)
TIMES = None if OPT.get('times', 'all') == 'all' else OPT['times'].split(',')
PARTS = set(OPT.get('parts', '1,2,3,4,5').split(','))
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
EXP = json.load(open(f'{OUT}/schedule_qa.json'))['keyTimes']
INIT = """(() => { window.__qa = { usp: 0, dateNow: 0 }; const U = URLSearchParams;
  window.URLSearchParams = class extends U { constructor(...a) { super(...a); window.__qa.usp++; } };
  const dn = Date.now.bind(Date); Date.now = () => { window.__qa.dateNow++; return dn(); }; })();"""
PANEL_JS = """() => { const el = document.getElementById('schedule-debug'); const q = (k) => el.querySelector(`[data-sched=${k}]`)?.textContent;
  return { visible: getComputedStyle(el).display !== 'none', vehicle: q('vehicle'), time: q('time'), override: q('override'), km: q('km'), visual: q('visual'), view: q('view'),
    rows: [...el.querySelectorAll('li[data-resident]')].map(li => ({ id: li.dataset.resident, code: li.querySelector('.sched-debug__code').textContent,
      location: li.querySelector('.sched-debug__loc').textContent, lockShown: !li.querySelector('.sched-debug__tag--lock').hidden, sleepShown: !li.querySelector('.sched-debug__tag--sleep').hidden })),
    rooms: [...el.querySelectorAll('.sched-debug__room')].map(s => ({ room: s.dataset.room, locked: s.dataset.locked === 'true', text: s.textContent })) }; }"""
DETAIL_JS = """() => { const d = document.querySelector('.sched-debug__detail');
  return { resident: d.dataset.resident, head: d.querySelector('b')?.textContent ?? null,
    dialogue: d.querySelector('.sched-debug__dialogue')?.textContent ?? null, note: d.querySelector('.sched-debug__note')?.textContent ?? null }; }"""
CHAR_POS = """() => Object.fromEntries(Object.entries(window.DHT.interior.characters).map(([id, c]) => [id, c.group.getWorldPosition(new c.group.position.constructor()).toArray().map(v => +v.toFixed(4))]))"""
RECT = "(s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return r.width ? [Math.round(r.top), Math.round(r.bottom), Math.round(r.left), Math.round(r.right)] : null; }"

async def load(ctx, q, errors):
    pg = await ctx.new_page()
    pg.on('pageerror', lambda e: errors.append(f'{q}: {e}'))
    await pg.goto(BASE + q)
    await pg.wait_for_function("document.getElementById('loading')?.classList.contains('is-done') && window.DHT && window.DHT.vehicles.plan", timeout=180000)
    await pg.wait_for_timeout(1500)
    return pg

async def enter(pg, kind):
    await pg.evaluate(f"(async () => {{ const b = window.DHT.boarding; b.openDialog('{kind}'); await b.board(); }})()")
    await pg.wait_for_function("window.DHT.boarding.state === 'room'", timeout=120000)
    await pg.wait_for_timeout(1300)  # SCHEDULE DEBUG は 1 秒ごとに乗り物の変化を拾う

async def leave(pg):
    await pg.evaluate("window.DHT.boarding.leave()")
    await pg.wait_for_function("window.DHT.boarding.state === 'map'", timeout=30000)
    await pg.wait_for_timeout(1300)

async def holo_png(pg, path, slide_kind='brand'):
    url = await pg.evaluate("""(k) => { const h = window.DHT.interior.hologram; const i = h.signage.slides.findIndex(s => s.kind === k);
      if (i < 0) return null; h.mode = 'signage'; h.slide = i; h._draw(); return h.canvas.toDataURL('image/png'); }""", slide_kind)
    if url: open(path, 'wb').write(base64.b64decode(url.split(',')[1]))
    return url is not None

def compare(tag, panel, exp, vehicle, source):
    errs = []
    want_v = f'{vehicle.upper()} ({source})'
    if panel['vehicle'] != want_v: errs.append(f'{tag}: vehicle {panel["vehicle"]!r} != {want_v!r}')
    for r, e in zip(panel['rows'], exp['residents']):
        if (r['id'], r['location'], r['lockShown'], r['sleepShown']) != (e['id'], e['location'], e['locked'], e['sleeping']):
            errs.append(f'{tag} {r["code"]}: panel {r} != {e["location"]} lock={e["locked"]} sleep={e["sleeping"]}')
    if len(panel['rows']) != 9: errs.append(f'{tag}: {len(panel["rows"])} rows')
    got_rooms = [(x['room'], x['locked']) for x in panel['rooms']]
    want_rooms = [(x['roomId'], x['locked']) for x in exp['rooms']]
    if got_rooms != want_rooms: errs.append(f'{tag}: rooms {got_rooms} != {want_rooms}')
    return errs

async def check_details(pg, tag, exp, vehicle):
    errs, ok = [], 0
    for e in exp['residents']:
        await pg.click(f'li[data-resident="{e["id"]}"]')
        d = await pg.evaluate(DETAIL_JS)
        want_d = e['dialogue'] if e['dialogue'] is not None else '-'
        want_n = f"note: {e['note'] if e['note'] else '-'}"
        if d['resident'] != e['id'] or d['dialogue'] != want_d or d['note'] != want_n or f"({vehicle} TSV row {e['row']})" not in (d['head'] or ''):
            errs.append(f'{tag} {e["code"]} detail {d} != {want_d} / {want_n} / {vehicle} row {e["row"]}')
        else: ok += 1
    await pg.click(f'li[data-resident="{exp["residents"][-1]["id"]}"]')  # 選択を外す
    return errs, ok

async def main():
    import os
    path = f'{OUT}/browser_qa_results.json'
    R = json.load(open(path)) if os.path.exists(path) and (TIMES or PARTS != set('12345')) else {}
    for k, d in [('keyTimes', []), ('mismatches', []), ('mapVehicle', []), ('hologram', []), ('glb', {}), ('perf', {}), ('regression', []), ('mobile', []), ('errors', [])]:
        R.setdefault(k, d)
    def save(): json.dump(R, open(path, 'w'), ensure_ascii=False, indent=1)
    errors = R['errors']
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS)
        ctx = await b.new_context(viewport={'width': 1280, 'height': 800})
        await ctx.add_init_script(INIT)

        # 1) §35/§36: 11 時刻 × Train / Ship interior
        SHOT = {'0830', '1530', '2130', '2330'}
        SELECT = {'2130': 'monkey', '2330': 'tiger', '0830': 'tiger', '1530': 'duck'}
        for hhmm in (EXP if '1' in PARTS else []):
            if TIMES and hhmm not in TIMES: continue
            R['keyTimes'] = [k for k in R['keyTimes'] if k['time'] != hhmm]
            pg = await load(ctx, f'?debug=1&time={hhmm}', errors)
            entry = {'time': hhmm}
            for v in ['train', 'ship']:
                await enter(pg, v)
                panel = await pg.evaluate(PANEL_JS)
                mism = compare(f'{hhmm} {v}', panel, EXP[hhmm][v], v, 'interior')
                derr, dok = await check_details(pg, f'{hhmm} {v}', EXP[hhmm][v], v)
                mism += derr
                R['mismatches'] += mism
                entry[v] = {'vehicle': panel['vehicle'], 'view': panel['view'], 'rooms': panel['rooms'], 'rows': panel['rows'], 'dialogueChecked': dok, 'ok': not mism}
                print(hhmm, v, panel['vehicle'], [r['text'] for r in panel['rooms']], 'OK' if not mism else mism, f'dialogue {dok}/9', flush=True)
                if hhmm in SHOT:
                    await pg.click(f'li[data-resident="{SELECT[hhmm]}"]')
                    await pg.mouse.move(900, 700)
                    await pg.screenshot(path=f'{OUT}/{hhmm}_{v}.png')
                    await pg.click(f'li[data-resident="{SELECT[hhmm]}"]')
                if hhmm == '0830':
                    R['glb'][f'{v}_0830'] = await pg.evaluate(CHAR_POS)
                if hhmm == '2130':
                    R['glb'][f'{v}_2130'] = await pg.evaluate(CHAR_POS)
                await leave(pg)
            R['keyTimes'].append(entry)
            save()
            await pg.close()
        if all(f'{v}_{t}' in R['glb'] for v in ['train', 'ship'] for t in ['0830', '2130']):
            R['glb']['unchanged'] = {v: R['glb'][f'{v}_0830'] == R['glb'][f'{v}_2130'] for v in ['train', 'ship']}
            print('GLB positions identical 08:30 vs 21:30:', R['glb']['unchanged'], flush=True)

        # 2) MAP: 既存の vehicles.plan.ship.active を使う（km 750 → train、km 1500 → ship）。室内では km に関係なく乗った乗り物
        for km, want in ([(750, 'train'), (1500, 'ship')] if '2' in PARTS else []):
            pg = await load(ctx, f'?debug=1&time=0830&km={km}', errors)
            panel = await pg.evaluate(PANEL_JS)
            active = await pg.evaluate("window.DHT.vehicles.plan.ship.active ? 'ship' : 'train'")
            mism = compare(f'MAP km={km}', panel, EXP['0830'][want], want, 'MAP: journey')
            await pg.screenshot(path=f'{OUT}/map_0830_km{km}.png')
            other = 'train' if want == 'ship' else 'ship'
            await enter(pg, other)  # §29/§30: 室内は km ではなく乗った乗り物
            p2 = await pg.evaluate(PANEL_JS)
            mism += compare(f'MAP km={km} → {other} interior', p2, EXP['0830'][other], other, 'interior')
            await leave(pg)
            p3 = await pg.evaluate(PANEL_JS)
            mism += compare(f'back to MAP km={km}', p3, EXP['0830'][want], want, 'MAP: journey')
            R['mismatches'] += mism
            R['mapVehicle'].append({'km': km, 'planShipActive': active, 'panelVehicle': panel['vehicle'], 'interiorOther': p2['vehicle'], 'backToMap': p3['vehicle'], 'kmRow': panel['km'], 'ok': not mism})
            print('MAP km', km, active, panel['vehicle'], '→', p2['vehicle'], '→', p3['vehicle'], panel['km'], 'OK' if not mism else mism, flush=True)
            await pg.close()

        # 3) hologram clock (train & ship) / timeMode independence / perf
        save()
        for _ in ([1] if '3' in PARTS else []):
          pg = await load(ctx, '?debug=1&time=1645&km=750', errors)
          for v in ['train', 'ship']:
              await enter(pg, v)
              await holo_png(pg, f'{OUT}/hologram_{v}_1645.png')
              lbl = await pg.evaluate("window.DHT.schedule.getScheduleTime().label")
              R['hologram'].append({'vehicle': v, 'label': lbl, 'png': f'hologram_{v}_1645.png'})
              if v == 'ship':
                  for k in ['cm', 'ranking', 'guide', 'news']: await holo_png(pg, f'{OUT}/hologram_ship_slide_{k}.png', k)
                  await pg.evaluate("window.DHT.interior.hologram.slide = 0; window.__qa.usp = 0; window.__qa.dateNow = 0; window.__qa.mut = 0; new MutationObserver((l) => window.__qa.mut += l.length).observe(document.getElementById('schedule-debug'), {subtree: true, childList: true, characterData: true, attributes: true});")
                  await pg.wait_for_timeout(4000)
                  R['perf']['ship4s'] = await pg.evaluate("({...window.__qa})")
              await leave(pg)
          await pg.evaluate("window.__qa.usp = 0; window.__qa.dateNow = 0; window.__qa.mut = 0;")
          await pg.wait_for_timeout(5000)
          R['perf']['map5s'] = await pg.evaluate("({...window.__qa})")
          print('hologram', R['hologram'], 'perf', R['perf'], flush=True)
          await pg.close()
          pg = await load(ctx, '?debug=1&time=0230&timeMode=day', errors)
          await enter(pg, 'ship')
          st = await pg.evaluate("({ tod: window.DHT.tod.mode, forced: window.DHT.tod.forced, label: window.DHT.schedule.getScheduleTime().label })")
          p = await pg.evaluate(PANEL_JS)
          R['mismatches'] += compare('0230 timeMode=day ship', p, EXP['0230']['ship'], 'ship', 'interior')
          await holo_png(pg, f'{OUT}/hologram_ship_0230_timeModeDay.png')
          await pg.screenshot(path=f'{OUT}/ship_0230_timeModeDay.png')
          R['regression'].append({'q': '?debug=1&time=0230&timeMode=day (ship)', **st, 'visual': p['visual']})
          print('timeMode day ship', st, p['visual'], flush=True)
          await pg.close()

        # 4) regression: invalid time / no debug / plain
        save()
        for q in (['?debug=1&time=2500', '?debug=1&time=abcd', '?time=2130', '?timeMode=evening&km=1200', ''] if '4' in PARTS else []):
            pg = await load(ctx, q, errors)
            panel = await pg.evaluate(PANEL_JS)
            st = await pg.evaluate("({ tod: window.DHT.tod.mode, km: window.DHT.progress?.progress?.currentKm ?? null, t: window.DHT.schedule.getScheduleTime(), ctx: window.DHT.residents.getVehicleContext(), n: window.DHT.residents.getCurrentResidentStates().length, panelChildren: document.getElementById('schedule-debug').childElementCount })")
            R['regression'].append({'q': q, 'panelVisible': panel['visible'], 'rows': len(panel['rows']), **st})
            print('regr', q or '(none)', panel['visible'], panel['vehicle'], st['tod'], st['km'], st['t']['label'], st['t']['overridden'], st['ctx'], st['n'], flush=True)
            if q == '?debug=1&time=2500': await pg.screenshot(path=f'{OUT}/invalid2500.png')
            await pg.close()
        await ctx.close()

        # 5) mobile portrait / landscape in ship (Room4 / Aft deck visible) with a resident selected
        save()
        for name, vp in ([('portrait', {'width': 390, 'height': 844}), ('landscape', {'width': 844, 'height': 390})] if '5' in PARTS else []):
            mctx = await b.new_context(viewport=vp, is_mobile=True, has_touch=True, device_scale_factor=2)
            pg = await load(mctx, '?debug=1&time=0830&km=1500', errors)
            m = {'vp': name, 'mapPanel': await pg.evaluate(RECT, '#schedule-debug'), 'presets': await pg.evaluate(RECT, '#presets')}
            await enter(pg, 'ship')
            await pg.tap('li[data-resident="tiger"]')
            m.update({'shipPanel': await pg.evaluate(RECT, '#schedule-debug'), 'plate': await pg.evaluate(RECT, '.room-hud__plate'), 'stick': await pg.evaluate(RECT, '.room-stick'), 'back': await pg.evaluate(RECT, '.room-hud__back'), 'vehicle': (await pg.evaluate(PANEL_JS))['vehicle']})
            await pg.screenshot(path=f'{OUT}/mobile_{name}_ship_0830.png')
            R['mobile'].append(m); print('mobile', m, flush=True)
            await pg.close(); await mctx.close()
        await b.close()
    save()
    print('MISMATCHES:', R['mismatches']); print('PAGE ERRORS:', errors)
asyncio.run(main())
