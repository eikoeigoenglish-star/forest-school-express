"""Phase 1 browser QA: ?time=HHMM schedule clock. Usage: python3 qa_phase1.py <base_url> <out_dir>"""
import asyncio, sys, json, time
from playwright.async_api import async_playwright
BASE, OUT = sys.argv[1], sys.argv[2]
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
# Test-only instrumentation (not part of the app): count URLSearchParams constructions and Date.now calls
INIT = """
(() => {
  window.__qa = { usp: 0, dateNow: 0 };
  const U = URLSearchParams;
  window.URLSearchParams = class extends U { constructor(...a) { super(...a); window.__qa.usp++; } };
  const dn = Date.now.bind(Date);
  Date.now = () => { window.__qa.dateNow++; return dn(); };
})();
"""
STATE_JS = """() => {
  const D = window.DHT, t = D.schedule.getScheduleTime(), el = document.getElementById('schedule-debug');
  return { t: {...t}, override: {...D.schedule.getScheduleOverride()}, tod: D.tod.mode, todForced: D.tod.forced,
    km: D.progress?.progress?.currentKm ?? null, kmSource: D.progress?.source ?? null,
    panelVisible: !!el && getComputedStyle(el).display !== 'none', panel: el ? el.innerText.replace(/\\n+/g, ' | ') : null,
    frame: D.renderer.info.render.frame, view: D.boarding.inRoom ? D.boarding.kind : 'map', debugBody: document.body.classList.contains('debug') };
}"""

async def load(ctx, q, errors):
    pg = await ctx.new_page()
    pg.on('pageerror', lambda e: errors.append(f'{q}: {e}'))
    warns = []
    pg.on('console', lambda m: warns.append(m.text) if '[schedule]' in m.text else None)
    await pg.goto(BASE + q)
    await pg.wait_for_function("document.getElementById('loading')?.classList.contains('is-done') && window.DHT", timeout=180000)
    await pg.wait_for_function("window.DHT.progress || window.DHT.vehicles?.liveKm != null", timeout=60000)
    await pg.wait_for_timeout(1500)
    return pg, warns

async def render_alive(pg):
    f0 = await pg.evaluate("window.DHT.boarding.inRoom ? -1 : window.DHT.renderer.info.render.frame")
    await pg.wait_for_timeout(800)
    f1 = await pg.evaluate("window.DHT.boarding.inRoom ? -1 : window.DHT.renderer.info.render.frame")
    return f1 > f0 if f0 >= 0 else True

async def enter(pg, kind):
    await pg.evaluate(f"(async () => {{ const b = window.DHT.boarding; b.openDialog('{kind}'); await b.board(); }})()")
    await pg.wait_for_function("window.DHT.boarding.state === 'room'", timeout=120000)
    await pg.wait_for_timeout(1200)

async def leave(pg):
    await pg.evaluate("window.DHT.boarding.leave()")
    await pg.wait_for_function("window.DHT.boarding.state === 'map'", timeout=30000)
    await pg.wait_for_timeout(700)

async def main():
    results = {'urls': [], 'boundaries': [], 'views': [], 'reload': None, 'perf': None, 'mobile': [], 'nodebug': None, 'errors': []}
    errors = results['errors']
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS)
        ctx = await b.new_context(viewport={'width': 1280, 'height': 800})
        await ctx.add_init_script(INIT)

        # 1) §16 URL matrix
        urls = ['?debug=1&time=0000', '?debug=1&time=0459', '?debug=1&time=0500', '?debug=1&time=0645', '?debug=1&time=1200',
                '?debug=1&time=1645', '?debug=1&time=1830', '?debug=1&time=2359',
                '?debug=1&time=1645&km=750', '?debug=1&time=0230&km=1500', '?debug=1&time=0230&timeMode=day', '?debug=1&time=1830&timeMode=night',
                '?debug=1&time=2400', '?debug=1&time=2360', '?debug=1&time=9999', '?debug=1&time=abcd', '?debug=1&time=930',
                '?debug=1&time=2500', '?debug=1&time=1260', '?debug=1&time=', '?debug=1&timeMode=evening&km=1200']
        shots = {'?debug=1&time=1645': '01_time1645_map.png', '?debug=1&time=0230&timeMode=day': '02_time0230_timeModeDay.png',
                 '?debug=1&time=1645&km=750': '03_time1645_km750.png', '?debug=1&time=2500': '04_invalid2500_fallback.png'}
        for q in urls:
            pg, warns = await load(ctx, q, errors)
            s = await pg.evaluate(STATE_JS)
            s['q'] = q; s['renderAlive'] = await render_alive(pg); s['scheduleConsole'] = warns
            results['urls'].append(s)
            print(q, '→', s['t']['label'], 'ovr' if s['t']['overridden'] else 'clock', s['tod'], s['km'], 'alive' if s['renderAlive'] else 'DEAD', warns)
            if q in shots: await pg.screenshot(path=f'{OUT}/{shots[q]}')
            await pg.close()

        # 2) boundaries (§15) in the real browser
        for hhmm in ['0459', '0500', '0559', '0600', '1159', '1200', '1259', '1300', '1759', '1800', '2059', '2100', '2259', '2300', '2359', '0000']:
            pg, _ = await load(ctx, f'?time={hhmm}', errors)
            t = await pg.evaluate("({...window.DHT.schedule.getScheduleTime()})")
            results['boundaries'].append({'time': hhmm, **t})
            await pg.close()
        print('boundaries', [(r['time'], r['minutesOfDay']) for r in results['boundaries']])

        # 3) MAP → Train → MAP → Ship → MAP (+ view mode switches), same override; perf counters
        pg, _ = await load(ctx, '?debug=1&time=1645&km=1500', errors)
        async def snap(label, shot=None):
            s = await pg.evaluate(STATE_JS); s['step'] = label; results['views'].append(s)
            print('view', label, s['view'], s['t']['label'], s['panel'])
            if shot: await pg.screenshot(path=f'{OUT}/{shot}')
        await snap('map-initial')
        # perf: steady state 5 s in MAP
        await pg.evaluate("window.__qa.usp = 0; window.__qa.dateNow = 0; window.__qa.mut = 0; new MutationObserver((l) => window.__qa.mut += l.length).observe(document.getElementById('schedule-debug'), {subtree: true, childList: true, characterData: true});")
        f0 = await pg.evaluate("window.DHT.renderer.info.render.frame")
        await pg.wait_for_timeout(5000)
        f1 = await pg.evaluate("window.DHT.renderer.info.render.frame")
        results['perf'] = {**(await pg.evaluate("({...window.__qa})")), 'frames': f1 - f0, 'seconds': 5}
        print('perf', results['perf'])
        await pg.evaluate("window.DHT.setMode('map')"); await pg.wait_for_timeout(1500); await snap('map-mode')
        await enter(pg, 'train'); await snap('train', '05_train_interior_time1645.png')
        await pg.evaluate("window.__qa.usp = 0"); await pg.wait_for_timeout(3000)
        results['perf']['uspInTrain3s'] = await pg.evaluate("window.__qa.usp")
        await leave(pg); await snap('map-after-train')
        await enter(pg, 'ship'); await snap('ship', '06_ship_interior_time1645.png')
        await leave(pg); await snap('map-after-ship')
        await enter(pg, 'train'); await snap('train-again')
        await leave(pg)
        # 4) reload keeps override (URL is the only source)
        await pg.reload()
        await pg.wait_for_function("document.getElementById('loading')?.classList.contains('is-done') && window.DHT", timeout=180000)
        await pg.wait_for_timeout(1000)
        results['reload'] = await pg.evaluate(STATE_JS); print('reload', results['reload']['t'])
        results['reload']['localStorageKeys'] = await pg.evaluate("Object.keys(localStorage)")
        await pg.close()

        # 5) invalid in Train/Ship too
        pg, _ = await load(ctx, '?debug=1&time=2500', errors)
        await enter(pg, 'ship'); await snap('ship-invalid2500', '07_ship_invalid2500.png'); await leave(pg); await pg.close()

        # 6) no debug → panel not shown, but clock still works
        pg, _ = await load(ctx, '?time=1645', errors)
        results['nodebug'] = await pg.evaluate(STATE_JS); print('nodebug', results['nodebug']['panelVisible'], results['nodebug']['t']['label'])
        await pg.screenshot(path=f'{OUT}/08_nodebug_time1645.png')
        await pg.close()
        await ctx.close()

        # 7) mobile (touch) portrait + landscape: MAP and Train
        for name, vp in [('portrait', {'width': 390, 'height': 844}), ('landscape', {'width': 844, 'height': 390})]:
            mctx = await b.new_context(viewport=vp, is_mobile=True, has_touch=True, device_scale_factor=2)
            pg, _ = await load(mctx, '?debug=1&time=1645&km=750', errors)
            await pg.screenshot(path=f'{OUT}/09_mobile_{name}_map.png')
            m = {'vp': name, 'map': await pg.evaluate(STATE_JS), 'touch': await pg.evaluate("document.body.classList.contains('is-touch')"),
                 'rect': await pg.evaluate("(() => { const r = document.getElementById('schedule-debug').getBoundingClientRect(); return {x:r.x,y:r.y,w:r.width,h:r.height, vw: innerWidth, vh: innerHeight}; })()")}
            await enter(pg, 'train')
            await pg.screenshot(path=f'{OUT}/10_mobile_{name}_train.png')
            m['train'] = await pg.evaluate(STATE_JS)
            m['rectTrain'] = await pg.evaluate("(() => { const r = document.getElementById('schedule-debug').getBoundingClientRect(); return {x:r.x,y:r.y,w:r.width,h:r.height}; })()")
            results['mobile'].append(m); print('mobile', name, m['rect'], m['train']['t']['label'], m['touch'])
            await pg.close(); await mctx.close()
        await b.close()
    json.dump(results, open(f'{OUT}/qa_results.json', 'w'), ensure_ascii=False, indent=1)
    print('page errors:', errors)
asyncio.run(main())
