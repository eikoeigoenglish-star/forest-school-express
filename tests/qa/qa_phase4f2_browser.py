"""Phase 4F-2 browser QA: HUD / Branding Unification (visual only).
Usage: python3 tests/qa/qa_phase4f2_browser.py <after_url> <out_dir> [before=<before_url>] [parts=1,2,3,4,5,6] [chrome=/usr/bin/google-chrome]
  1 = before / after MAP screenshots (same camera / date / km / timeMode; Journey Progress expanded + compact today)
  2 = the 6 spec URLs + morning (timeMode QA, Journey State QA, Ship hidden @1325 / visible @1326, HUD DOM/CSS checks, overlap)
  3 = today digits 1 / 15 / 99 / 100 / 999 / 1000 / 1325 / 2062 via DHT.debug.setJourney (dynamic update, overflow, clipping, overlap)
  4 = responsive (1280x760, 1024x700, 820x1000 tablet, 700x900): overlap / overflow, expanded and compact
  5 = PRELAUNCH_EMPTY / READY states (HUD + mode buttons)
  6 = Train / Ship interior visual QA (zone plate, dialogue, controls, Aft Observation Deck)
Writes <out_dir>/phase4f2_qa_results.json + screenshots."""
import asyncio, sys, json, os
from playwright.async_api import async_playwright

AFTER, OUT = sys.argv[1], sys.argv[2]
OPT = dict(a.split('=', 1) for a in sys.argv[3:] if '=' in a)
BEFORE = OPT.get('before')
PARTS = OPT.get('parts', '1,2,3,4,5,6').split(',')
CHROME = OPT.get('chrome', '/usr/bin/google-chrome')
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
os.makedirs(OUT, exist_ok=True)
PATH = f'{OUT}/phase4f2_qa_results.json'
R = json.load(open(PATH)) if os.path.exists(PATH) else {}
for k, d in [('beforeAfter', {}), ('urls', {}), ('digits', {}), ('responsive', {}), ('prelaunch', {}), ('interior', {}), ('errors', []), ('failures', [])]:
    R.setdefault(k, d)
def save(): json.dump(R, open(PATH, 'w'), ensure_ascii=False, indent=1)
def log(*a): print(*a, flush=True)
def fail(tag, msg):
    R['failures'].append(f'{tag}: {msg}'); log('  FAIL', tag, msg)
def expect(tag, cond, msg):
    if not cond: fail(tag, msg)

# HUD の DOM / CSS（見た目の検査。値は DOM から読むだけ）
HUD = """() => {
  const q = (s) => document.querySelector(s);
  const rect = (el) => { if (!el || el.offsetParent === null && getComputedStyle(el).position !== 'fixed') return null; const r = el.getBoundingClientRect(); return r.width && r.height ? { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom } : null; };
  const cs = (el) => el ? getComputedStyle(el) : null;
  const jp = q('#dht-progress'), slab = q('.jp__slab'), today = q('.dht-hud__today b'), todayKm = q('.dht-hud__today small'), prev = q('.dht-hud__prev b');
  const mini = q('.jp__mini'), miniKm = q('.jp__mini-km'), miniSmall = q('.jp__mini small'), cap = q('.dht-hud__cap--today');
  const ship = q('.mode[data-vehicle="ship"]'), top = q('.panel--top');
  // HUD に見えている文字・title（ラベル層・debug 枠は除く）
  const hudEls = [...document.querySelectorAll('.panel, .room-hud, .board-dialog')];
  const hudText = hudEls.map(e => e.innerText + ' ' + [...e.querySelectorAll('[title]')].map(n => n.title).join(' ')).join(' ');
  const labelsDht = [...document.querySelectorAll('#labels-layer .label')].filter(l => l.style.display !== 'none' && /DHT EXPRESS/.test(l.textContent)).length;
  const fs = (el) => el ? parseFloat(cs(el).fontSize) : null;
  const overflow = (el) => el ? el.scrollWidth > el.clientWidth + 1 : null;
  const minimized = jp.classList.contains('is-min');
  const tr = rect(minimized ? miniKm : today);
  const boxes = { top: rect(top), presets: rect(q('#presets')), help: rect(q('#help')), jp: rect(minimized ? mini : slab), info: rect(q('#info')) };
  const hit = (a, b) => a && b && a.x < b.r && b.x < a.r && a.y < b.b && b.y < a.b;
  const overlaps = []; for (const k of ['top', 'presets', 'help', 'info']) if (hit(boxes.jp, boxes[k])) overlaps.push(k);
  const slabR = rect(slab);
  return {
    dhtBrandInHud: /DHT EXPRESS/i.test(hudText), brandMarkEl: !!q('.brand__mark'), dhtRouteLabelsVisible: labelsDht,
    theme: jp.dataset.hudTheme, jpHasDarkClass: jp.classList.contains('hud-dark'),
    slabBg: cs(slab).backgroundColor, slabBackdrop: cs(slab).backdropFilter, slabShadow: cs(slab).boxShadow, slabRadius: cs(slab).borderRadius,
    miniBg: cs(mini).backgroundColor, miniBackdrop: cs(mini).backdropFilter, topBg: cs(top).backgroundColor,
    todayFont: cs(today).fontFamily, miniFont: cs(miniKm).fontFamily, todayFontVar: getComputedStyle(document.documentElement).getPropertyValue('--hud-num-font').trim(),
    todayTransform: cs(today).transform, miniTransform: cs(miniKm).transform,
    todaySize: fs(today), todayKmSize: fs(todayKm), prevSize: fs(prev), capSize: fs(cap), miniSize: fs(miniKm), miniKmSize: fs(miniSmall), miniCapSize: fs(q('.jp__mini-cap')),
    todayText: today.textContent, miniText: miniKm.textContent, prevText: prev.textContent,
    todayRect: tr, slabRect: slabR, minimized,
    todayInside: !!(tr && (minimized ? rect(mini) : slabR) && tr.x >= (minimized ? rect(mini) : slabR).x - 0.5 && tr.r <= (minimized ? rect(mini) : slabR).r + 0.5),
    distOverflow: overflow(q('.jp__dist')), todayColOverflow: overflow(q('.jp__col--today')), todayWraps: today && tr ? tr.h > fs(today) * 1.6 : null,
    overlaps, boxes,
    shipHidden: ship.hidden, shipDisplay: cs(ship).display, shipWidth: ship.getBoundingClientRect().width, modesWidth: q('.modes').getBoundingClientRect().width,
    visibleModes: [...document.querySelectorAll('.mode')].filter(b => cs(b).display !== 'none').map(b => b.dataset.vehicle || b.dataset.mode),
    activeMode: [...document.querySelectorAll('.mode.is-active')].map(b => b.dataset.vehicle || b.dataset.mode), activeBg: cs(q('.mode.is-active') ?? top).backgroundColor,
    ledText: [...document.querySelectorAll('.jp__led-text')].map(e => e.textContent), ledColor: cs(q('.jp__led-text')).color, ledTgtColor: cs(q('.jp__led-tgt')).color,
    playBorder: cs(q('.jp__play')).borderColor, playBg: cs(q('.jp__play')).backgroundColor,
    journey: window.DHT.journeyStatus(),
    vw: innerWidth,
    nan: /NaN/.test(today.textContent + miniKm.textContent + prev.textContent),
  };
}"""

async def load(ctx, base, q, tag, minimized=False):
    await ctx.add_init_script("try{localStorage.setItem('dht.journeyProgress.minimized', '%s')}catch(e){}" % ('1' if minimized else '0'))
    pg = await ctx.new_page()
    pg.on('pageerror', lambda e: R['errors'].append(f'{tag}: pageerror {e}'))
    pg.on('console', lambda m: m.type == 'error' and 'Failed to load resource' not in m.text and 'ERR_' not in m.text and R['errors'].append(f'{tag}: console {m.text}'))
    await pg.goto(base + q)
    await pg.wait_for_function("document.getElementById('loading')?.classList.contains('is-done') && window.DHT && window.DHT.vehicles.plan && window.DHT.journeyState", timeout=240000)
    await pg.wait_for_function("!window.DHT.vehicles.playing", timeout=60000)
    await pg.wait_for_timeout(1500)
    return pg

def check_common(tag, h):
    expect(tag, not h['dhtBrandInHud'] and not h['brandMarkEl'], 'DHT EXPRESS still in HUD')
    expect(tag, h['theme'] == 'dark' and h['jpHasDarkClass'], f'progress theme {h["theme"]}')
    expect(tag, h['slabBackdrop'] in ('none', '') and h['miniBackdrop'] in ('none', ''), f'backdrop-filter still on progress {h["slabBackdrop"]}/{h["miniBackdrop"]}')
    expect(tag, 'rgba(12, 22, 36' in h['slabBg'] and 'rgba(12, 22, 36' in h['miniBg'], f'progress bg not MAP dark {h["slabBg"]}/{h["miniBg"]}')
    expect(tag, 'Senobi Gothic' in h['todayFont'] and 'Senobi Gothic' in h['miniFont'], f'today font hook {h["todayFont"]}')
    expect(tag, h['todayTransform'] == 'none' and h['miniTransform'] == 'none', 'today number transformed')
    if not h['minimized']:
        expect(tag, h['todaySize'] >= (61 if h['vw'] > 760 else 40), f'today size {h["todaySize"]}')  # v15 34px の約 2 倍（小画面は v15 25px の約 2 倍）
        expect(tag, h['todayKmSize'] < h['todaySize'] / 2 and h['prevSize'] < h['todaySize'] / 2 and h['capSize'] < h['todaySize'] / 3, 'size hierarchy')
        expect(tag, not h['distOverflow'] and not h['todayColOverflow'] and not h['todayWraps'] and h['todayInside'], f'today overflow/clip {h["distOverflow"]}/{h["todayColOverflow"]}/{h["todayWraps"]}/{h["todayInside"]}')
    else:
        expect(tag, h['miniKmSize'] < h['miniSize'] / 2 and h['miniCapSize'] < h['miniSize'] / 2, 'mini hierarchy')
        expect(tag, h['todayInside'], 'mini number clipped')
    expect(tag, not h['overlaps'], f'overlap with {h["overlaps"]}')
    expect(tag, not h['nan'], 'NaN in HUD')

SPEC = [('day', '?date=2027-01-01&km=15&timeMode=day'), ('evening', '?date=2027-01-01&km=15&timeMode=evening'),
        ('night', '?date=2027-01-01&km=15&timeMode=night'), ('morning', '?date=2027-01-01&km=15&timeMode=morning'),
        ('boundary_train', '?date=2027-01-01&km=1325&timeMode=day'), ('boundary_ship', '?date=2027-01-01&km=1326&timeMode=day'),
        ('completed', '?date=2027-01-01&km=2062&timeMode=day')]
EXPECT_STATE = {'boundary_train': 'TRAIN_JOURNEY', 'boundary_ship': 'SHIP_JOURNEY', 'completed': 'JOURNEY_COMPLETE'}

async def part1(b):
    for tm in ['day', 'night']:
        for mini in [False, True]:
            for name, base in [('before', BEFORE), ('after', AFTER)]:
                if not base: continue
                ctx = await b.new_context(viewport={'width': 1280, 'height': 760})
                pg = await load(ctx, base, f'?date=2027-01-01&km=15&timeMode={tm}', f'{name} {tm}', mini)
                f = f'{OUT}/compare_{tm}_{"compact" if mini else "expanded"}_{name}.png'
                await pg.screenshot(path=f)
                R['beforeAfter'][f'{tm}_{"compact" if mini else "expanded"}_{name}'] = os.path.basename(f)
                await ctx.close()
    save()

async def part2(b):
    for name, q in SPEC:
        for mini in [False, True]:
            ctx = await b.new_context(viewport={'width': 1280, 'height': 760})
            tag = f'{name}{" compact" if mini else ""}'
            pg = await load(ctx, AFTER, q + '&debug=1' if False else q, tag, mini)
            h = await pg.evaluate(HUD)
            check_common(tag, h)
            st = h['journey']['currentJourneyState']
            expect(tag, st == EXPECT_STATE.get(name, 'TRAIN_JOURNEY'), f'state {st}')
            ship_on = st in ('SHIP_JOURNEY', 'JOURNEY_COMPLETE')
            expect(tag, (h['shipDisplay'] != 'none') == ship_on and h['shipHidden'] == (not ship_on), f'ship button {h["shipDisplay"]}')
            if not ship_on: expect(tag, h['shipWidth'] == 0, 'hidden ship still takes space')
            expect(tag, h['visibleModes'][:1] == ['train'] and 'map' in h['visibleModes'], f'modes {h["visibleModes"]}')
            km = int(q.split('km=')[1].split('&')[0])
            shown = (h['miniText'] if mini else h['todayText']).replace(',', '')
            expect(tag, shown == str(km), f'today shows {shown} != {km}')
            expect(tag, len(h['activeMode']) == 1 and h['activeBg'].startswith('rgb(255, 194, 74'), f'selected state {h["activeMode"]} {h["activeBg"]}')
            await pg.screenshot(path=f'{OUT}/map_{name}{"_compact" if mini else ""}.png')
            R['urls'][tag] = {'query': q, **{k: h[k] for k in ['theme', 'slabBg', 'slabBackdrop', 'todayFont', 'todaySize', 'todayKmSize', 'prevSize', 'capSize', 'miniSize', 'miniKmSize', 'todayText', 'miniText', 'overlaps', 'shipHidden', 'shipDisplay', 'visibleModes', 'activeMode', 'ledText', 'ledColor', 'ledTgtColor', 'dhtBrandInHud', 'dhtRouteLabelsVisible', 'minimized']}, 'state': st}
            await ctx.close()
    save()

async def part3(b):
    D = {}
    for mini in [False, True]:
        ctx = await b.new_context(viewport={'width': 1280, 'height': 760})
        pg = await load(ctx, AFTER, '?date=2027-01-01&km=1&timeMode=day&debug=1', f'digits{" compact" if mini else ""}', mini)
        for km in [1, 15, 99, 100, 999, 1000, 1325, 1326, 2062]:
            r = await pg.evaluate(f"window.DHT.debug.setJourney({{ km: {km} }})")
            await pg.wait_for_timeout(700)
            h = await pg.evaluate(HUD)
            tag = f'digits {km}{" compact" if mini else ""}'
            check_common(tag, h)
            shown = (h['miniText'] if mini else h['todayText']).replace(',', '')
            expect(tag, shown == str(km), f'dynamic update shows {shown}')
            expect(tag, h['journey']['currentJourneyState'] == r['currentJourneyState'], 'state mismatch')
            if km in (1325, 1326): expect(tag, (h['shipDisplay'] != 'none') == (km == 1326), f'ship button at {km}: {h["shipDisplay"]}')
            D[tag] = {'today': h['todayText'] if not mini else h['miniText'], 'state': h['journey']['currentJourneyState'], 'todayRect': h['todayRect'], 'panel': h['boxes']['jp'], 'overflow': h['distOverflow'], 'wraps': h['todayWraps'], 'inside': h['todayInside'], 'overlaps': h['overlaps'], 'shipDisplay': h['shipDisplay']}
            if km in (1, 1000) or (km == 2062 and not mini): await pg.screenshot(path=f'{OUT}/digits_{km}{"_compact" if mini else ""}.png')
        await ctx.close()
    R['digits'] = D
    save()

async def part4(b):
    for (w, hh) in [(1280, 760), (1024, 700), (820, 1000), (700, 900)]:
        for mini in [False, True]:
            for km in [15, 1325]:
                ctx = await b.new_context(viewport={'width': w, 'height': hh})
                tag = f'{w}x{hh} km{km}{" compact" if mini else ""}'
                pg = await load(ctx, AFTER, f'?date=2027-01-01&km={km}&timeMode=day', tag, mini)
                # 開いた CAMERA / CONTROLS とも重ならないか（開いた状態でも確認）
                h = await pg.evaluate(HUD)
                check_common(tag, h)
                await pg.evaluate("document.getElementById('help-toggle').click(); document.getElementById('presets-toggle').click()")
                await pg.wait_for_timeout(500)
                h2 = await pg.evaluate(HUD)
                R['responsive'][tag] = {'jp': h['boxes']['jp'], 'today': h['todayRect'], 'todaySize': h['todaySize'] if not mini else h['miniSize'], 'overlaps': h['overlaps'], 'overlapsFoldsOpen': h2['overlaps'], 'overflow': h['distOverflow']}
                if km == 1325: await pg.screenshot(path=f'{OUT}/responsive_{w}x{hh}{"_compact" if mini else ""}.png')
                await ctx.close()
    save()

async def part5(b):
    for date in ['2026-12-25', '2026-12-26']:
        ctx = await b.new_context(viewport={'width': 1280, 'height': 760})
        pg = await load(ctx, AFTER, f'?date={date}&km=15&timeMode=day', date)
        h = await pg.evaluate(HUD)
        check_common(date, h)
        st = h['journey']['currentJourneyState']
        expect(date, st == ('PRELAUNCH_EMPTY' if date.endswith('25') else 'PRELAUNCH_READY'), f'state {st}')
        expect(date, h['shipDisplay'] == 'none' and h['todayText'].replace(',', '') == '0', f'prelaunch ship {h["shipDisplay"]} today {h["todayText"]}')
        R['prelaunch'][date] = {'state': st, 'today': h['todayText'], 'shipDisplay': h['shipDisplay'], 'visibleModes': h['visibleModes']}
        await pg.screenshot(path=f'{OUT}/map_{st}.png')
        await ctx.close()
    save()

INTERIOR = """() => {
  const q = (s) => document.querySelector(s), cs = (e) => getComputedStyle(e);
  const plate = q('.room-hud__plate'), keys = q('.room-hud__keys'), talk = q('.room-hud__talk'), back = q('.room-hud__back');
  const r = (e) => { const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; };
  return { kind: window.DHT.interior.kind, zone: q('[data-room1="zone"]').textContent, brand: q('[data-room1="brand"]').textContent,
    plateRadius: cs(plate).borderRadius, plateBorder: cs(plate).borderTopColor, plateBg: cs(plate).backgroundColor, plateSmallFont: cs(plate.querySelector('small')).font,
    trainIcon: cs(q('.room-hud__train')).display, shipIcon: cs(q('.room-hud__ship')).display, iconSize: r(q(window.DHT.interior.kind === 'ship' ? '.room-hud__ship' : '.room-hud__train')),
    keysBg: cs(keys).backgroundColor, keysRadius: cs(keys).borderRadius, talkOn: talk.classList.contains('is-on'), talkRadius: cs(talk).borderRadius,
    talkText: q('[data-room1="talk-text"]').textContent, backTitle: back.title, plate: r(plate), back: r(back), keys: r(keys),
    hudTheme: q('#room1-hud').dataset.hudTheme, dhtInHud: /DHT EXPRESS/i.test(q('#room1-hud').innerText + ' ' + back.title) };
}"""

async def part6(b):
    ctx = await b.new_context(viewport={'width': 1280, 'height': 760})
    pg = await load(ctx, AFTER, '?date=2027-01-01&km=1500&timeMode=day&time=1030&debug=0', 'interior')
    I = {}
    for kind, zone in [('train', 'room2'), ('ship', 'aft'), ('ship', 'lounge')]:
        await pg.evaluate(f"(async () => {{ const b = window.DHT.boarding; if (b.inRoom && b.kind !== '{kind}') await b.leave(); if (!b.inRoom) {{ b.openDialog('{kind}'); await b.board(); }} }})()")
        await pg.wait_for_function("window.DHT.boarding.state === 'room'", timeout=120000)
        await pg.wait_for_function("Object.values(window.DHT.interior.characters).every(c => !c.isPlaceholder || c.unplaced)", timeout=240000)
        await pg.evaluate(f"window.DHT.interior.jumpTo('{zone}')")
        await pg.wait_for_timeout(1500)
        # 会話：見えている住人がいれば開く（無人の列車は開かない = Phase 4F-1 の仕様）
        await pg.evaluate("(() => { const I = window.DHT.interior; const c = Object.values(I.characters).find(c => c.group.visible && c.lines.length); if (c) I._openTalk(c); })()")
        await pg.wait_for_timeout(400)
        h = await pg.evaluate(INTERIOR)
        tag = f'{kind} {zone}'
        expect(tag, h['hudTheme'] == 'light' and not h['dhtInHud'], 'interior theme / brand')
        expect(tag, h['plateRadius'] == '16px' and h['keysRadius'] == '12px', f'radius {h["plateRadius"]}/{h["keysRadius"]}')
        expect(tag, 'rgba(12, 22, 36' in h['keysBg'], f'controls bg {h["keysBg"]}')
        expect(tag, abs(h['iconSize']['w'] - 34) < 0.5, f'icon {h["iconSize"]}')
        I[tag] = h
        await pg.screenshot(path=f'{OUT}/interior_{kind}_{zone}.png')
        await pg.evaluate("window.DHT.interior._closeTalk()")
    await pg.evaluate("window.DHT.boarding.leave()")
    await pg.wait_for_function("window.DHT.boarding.state === 'map'", timeout=30000)
    await pg.wait_for_timeout(800)
    h = await pg.evaluate(HUD)
    check_common('after interior → MAP', h)
    await pg.screenshot(path=f'{OUT}/map_after_interior.png')
    R['interior'] = I
    save()
    await ctx.close()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=ARGS)
        for n, fn in [('1', part1), ('2', part2), ('3', part3), ('4', part4), ('5', part5), ('6', part6)]:
            if n in PARTS:
                log('part', n); await fn(b)
        await b.close()
    R['summary'] = {'failures': len(R['failures']), 'errors': len(R['errors'])}
    save()
    log('DONE failures', len(R['failures']), 'errors', len(R['errors']))

asyncio.run(main())
