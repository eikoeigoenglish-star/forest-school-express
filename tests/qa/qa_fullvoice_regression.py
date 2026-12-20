"""【Voice】Regression QA：フルボイス前（baseline）と後（after）で、既存機能の state が同一であることを確かめる.
Usage: python3 -I tests/qa/qa_fullvoice_regression.py <before_url> <after_url> <out_dir> [chrome=/usr/bin/google-chrome]
  同じ URL（?date= / km= / prev= / time=。prev = km にして「昨日 → 今日」の再生アニメーションを止め、時間で変わらない状態で比べる）・同じ操作で、MAP と Train / Ship の state を JSON で集め、before と after を比較する。
    Journey 状態（PRELAUNCH_EMPTY / PRELAUNCH_READY / TRAIN_JOURNEY / New Year / SHIP_JOURNEY / JOURNEY_COMPLETE）・MAP（mode・カメラ・
    Ship ボタン・乗り物）・resident schedule（住人の location / zone / sleeping / 会話の有無）・walking（movement の mode）・room lock・sleep
    （Zzz・閉じた目）・meal props・seasonal decor・snapshot mode・scenery（sceneId・景色の流れ）・camera・mobile controls（タッチ UI）
  時間で変わる値（歩行中の座標・fps・時刻）は比較から外す。スクリーンショットは before / after を並べて保存（目視用）。
Writes <out_dir>/fullvoice_regression_results.json + screenshots. Nothing here changes production code."""
import asyncio, sys, json, os
from playwright.async_api import async_playwright

BEFORE, AFTER, OUT = sys.argv[1].rstrip('/'), sys.argv[2].rstrip('/'), sys.argv[3]
OPT = dict(a.split('=', 1) for a in sys.argv[4:] if '=' in a)
CHROME = OPT.get('chrome', '/usr/bin/google-chrome')
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
os.makedirs(OUT, exist_ok=True)
READY = "document.getElementById('loading')?.classList.contains('is-done') && window.DHT && window.DHT.journeyState && window.DHT.vehicles && window.DHT.vehicles.plan"
EXTERNAL = ('ERR_TUNNEL_CONNECTION_FAILED', 'jsonp load error', 'ランキングを取得できませんでした')
VPS = {'pc': dict(viewport={'width': 1440, 'height': 900}), 'sp': dict(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2)}

SCEN = [
    ('prelaunch_empty', '?date=2026-12-20&time=1000', []),
    ('prelaunch_ready', '?date=2026-12-28&time=1000', ['train']),
    ('train_lunch', '?date=2027-01-05&km=200&prev=200&time=1210', ['train']),
    ('train_night_lock', '?date=2027-01-05&km=200&prev=200&time=0230', ['train']),
    ('train_walk', '?date=2027-01-05&km=200&prev=200&time=1105', ['train']),
    ('new_year', '?date=2027-01-01&km=0&prev=0&time=1000', ['train']),
    ('ship_lunch', '?date=2027-02-10&km=1400&prev=1400&time=1210', ['ship']),
    ('ship_evening', '?date=2027-02-10&km=1400&prev=1400&time=2130', ['ship']),
    ('journey_complete', '?date=2027-03-20&km=2100&prev=2100&time=1900', ['ship']),
    ('seasonal_xmas', '?date=2027-12-20&km=2100&prev=2100&time=1210', ['ship']),
]

MAP_STATE = """(() => { const j = DHT.journeyStatus(); const c = DHT.camera;
  const r = (v) => Math.round(v * 1000) / 1000;
  return { journey: j, mode: DHT.mode(), cam: [c.position.x, c.position.y, c.position.z].map(r), camFov: r(c.fov),
    shipBtn: !!document.querySelector('.mode[data-vehicle="ship"]') && getComputedStyle(document.querySelector('.mode[data-vehicle="ship"]')).display,
    touch: document.body.classList.contains('is-touch'), snapshot: DHT.snapshotStatus ? (({ viewMode, layout }) => ({ viewMode, layout }))(DHT.snapshotStatus()) : null,
    hudText: document.querySelector('#dht-progress .jp__led')?.innerText ?? null }; })()"""
ROOM_STATE = """(() => { const I = DHT.interior; const r = (v) => Math.round(v * 1000) / 1000;
  const pl = (I.residentPlacementSnapshot() || []).map((p) => { const m = p.movement || {}; return { id: p.id, location: p.location ?? p.scheduleLocation ?? null, zone: p.zone ?? p.actualZone ?? null, placed: p.placed ?? null, sleeping: p.sleeping ?? null, dialogue: !!(p.dialogue), absent: p.absent ?? null, journeyMode: p.journeyMode ?? null, movement: m.mode ?? m.kind ?? (typeof m === 'string' ? m : null) }; });
  const ch = Object.values(I.characters).map((c) => ({ id: c.id, room: c.roomId, unplaced: !!c.unplaced, sleeping: c.sleeping, moving: !!c.moving, sleepVisual: c.sleepVisual ? { sleeping: c.sleepVisual.sleeping, eyesClosed: c.sleepVisual.eyesClosed, zzz: c.sleepVisual.zzz } : null, seat: c.moving ? null : [r(c.seat.x), r(c.seat.z)], lines: c.lines }));
  return { kind: I.kind, placement: pl, characters: ch, access: I.roomAccessSnapshot ? I.roomAccessSnapshot() : null, meals: I.mealPropSnapshot ? I.mealPropSnapshot() : null,
    decor: I.seasonalDecorSnapshot ? I.seasonalDecorSnapshot() : null, sceneId: I.sceneId ?? null, sceneryMoving: I.sceneryMoving ?? null, km: I.journeyKm ?? null, zone: I.zone?.id ?? null,
    touchUI: !!I.touchUI, stick: getComputedStyle(document.querySelector('[data-room1="stick"]')).display, act: !!document.querySelector('[data-room1="act"]'),
    menu: [...document.querySelectorAll('[data-room1="zone-menu"] [data-zone]')].map((b) => [b.dataset.zone, b.disabled]), cam: [I.camera.fov].map(r) }; })()"""

DYNAMIC = {'t', 'time', 'now', 'fps', 'ms', 'elapsed', 'updatedAt', 'clock', 'clockText', 'generatedAt', 'progress', 'phase', 'puffs', 'smokeT', 'wp', 'waypoint', 'pos', 'x', 'z', 'speed', 'heading', 'liveKm', 'buildMs'}
def norm(o):
    if isinstance(o, dict): return {k: norm(v) for k, v in sorted(o.items()) if k not in DYNAMIC}
    if isinstance(o, list): return [norm(v) for v in o]
    if isinstance(o, float): return round(o, 3)
    return o
def diff(a, b, path=''):
    out = []
    if type(a) != type(b): return [f'{path}: {json.dumps(a, ensure_ascii=False)[:120]} != {json.dumps(b, ensure_ascii=False)[:120]}']
    if isinstance(a, dict):
        for k in sorted(set(a) | set(b)):
            if k not in a or k not in b: out.append(f'{path}.{k}: missing on {"before" if k not in a else "after"}')
            else: out += diff(a[k], b[k], f'{path}.{k}')
    elif isinstance(a, list):
        if len(a) != len(b): return [f'{path}: len {len(a)} != {len(b)}']
        for i, (x, y) in enumerate(zip(a, b)): out += diff(x, y, f'{path}[{i}]')
    elif a != b: out.append(f'{path}: {json.dumps(a, ensure_ascii=False)[:120]} != {json.dumps(b, ensure_ascii=False)[:120]}')
    return out

async def collect(browser, base, q, rooms, vp, shots):
    ctx = await browser.new_context(**VPS[vp])
    pg = await ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(f'pageerror {e}'))
    pg.on('console', lambda m: errs.append(m.text[:200]) if m.type == 'error' and not any(x in m.text for x in EXTERNAL) else None)
    await pg.goto(f'{base}/index.html{q}&debug=1', wait_until='load')
    await pg.wait_for_function(READY, timeout=300000)
    await pg.wait_for_timeout(1500)
    # カメラの導入アニメーション（rig.animating）が終わってから比べる（途中の値は時間で変わる）
    try: await pg.wait_for_function("!DHT.rig.animating", timeout=30000)
    except Exception: pass
    await pg.wait_for_timeout(1000)
    st = {'map': await pg.evaluate(MAP_STATE)}
    if shots: await pg.screenshot(path=shots + '_map.png')
    for kind in rooms:
        await pg.evaluate(f"(async () => {{ const b = DHT.boarding; b.openDialog('{kind}'); await b.board(); }})()")
        await pg.wait_for_function("DHT.boarding.state === 'room'", timeout=300000)
        await pg.wait_for_timeout(2000)
        st[kind] = await pg.evaluate(ROOM_STATE)
        if shots: await pg.screenshot(path=shots + f'_{kind}.png')
        await pg.evaluate("DHT.boarding.leave()")
        await pg.wait_for_function("DHT.boarding.state === 'map'", timeout=60000)
        await pg.wait_for_timeout(500)
        st[f'{kind}_back_map'] = {k: v for k, v in (await pg.evaluate(MAP_STATE)).items() if k in ('journey', 'mode', 'shipBtn', 'touch')}
    # snapshot mode（MAP の吹き出し → スナップショット → 戻す）
    if not rooms or rooms == ['train']:
        st['snapshotMode'] = await pg.evaluate("(() => { try { const s = DHT.debug.snapshotMode(true); const v = DHT.snapshotStatus(); DHT.debug.snapshotMode(false); return { on: s && { viewMode: s.viewMode, layout: s.layout }, values: v.values }; } catch (e) { return String(e); } })()")
    st['errors'] = errs
    await ctx.close()
    return st

async def main():
    R = {'scenarios': {}, 'failures': []}
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=ARGS)
        for vp in ['pc', 'sp']:
            for name, q, rooms in SCEN:
                if OPT.get('only') and name not in OPT['only'].split(','): continue  # 再確認用：only=train_night_lock など
                if vp == 'sp' and name not in ('train_lunch', 'ship_lunch', 'prelaunch_ready'): continue
                tag = f'{vp}:{name}'
                print('==', tag, flush=True)
                shots = name in ('train_lunch', 'ship_lunch', 'new_year', 'prelaunch_ready')
                a = await collect(b, BEFORE, q, rooms, vp, f'{OUT}/{vp}_{name}_before' if shots else None)
                c = await collect(b, AFTER, q, rooms, vp, f'{OUT}/{vp}_{name}_after' if shots else None)
                d = diff(norm({k: v for k, v in a.items() if k != 'errors'}), norm({k: v for k, v in c.items() if k != 'errors'}))
                R['scenarios'][tag] = {'diff': d, 'errorsBefore': a['errors'], 'errorsAfter': c['errors'], 'after': norm(c)}
                ok = not d and not c['errors']
                print('  ', 'same' if ok else 'DIFF', d[:6], c['errors'][:3], flush=True)
                if not ok: R['failures'].append(tag)
                json.dump(R, open(f'{OUT}/fullvoice_regression_results.json', 'w'), ensure_ascii=False, indent=1)
        await b.close()
    R['summary'] = {'scenarios': len(R['scenarios']), 'identical': len(R['scenarios']) - len(R['failures']), 'failures': R['failures']}
    json.dump(R, open(f'{OUT}/fullvoice_regression_results.json', 'w'), ensure_ascii=False, indent=1)
    print('SUMMARY', R['summary'])

asyncio.run(main())
