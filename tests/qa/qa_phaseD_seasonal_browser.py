"""Phase D browser QA: 年間 17 テーマの季節装飾（Phase C の QA を年間へ拡張）.
Usage: python3 tests/qa/qa_phaseD_seasonal_browser.py <after_dir> <out_dir> before=<phaseC_dir> [parts=sheet,journey,themes,debug,memory,time,perf] [chrome=/usr/bin/google-chrome]
  sheet   = 17 テーマを同じカメラ（Train / Ship）で撮って contact sheet（PIL）にまとめる（debug override で切り替え）
  memory  = テーマの切り替えを繰り返しても装飾が積み重ならない・geometry が増え続けない・同時に 2 つ出ない
  before / after のディレクトリをこのスクリプトの中のスレッドで静的配信する（終了時に閉じる）。
  journey = MAP だけで DHT.journeyStatus() を Phase B と比べる（PRELAUNCH_EMPTY / READY・元日・TRAIN / SHIP_JOURNEY・JOURNEY_COMPLETE）。
            seasonalTheme 以外の field は同一。元日は New Year Day mode と NEW_YEAR の装飾が両立
  themes  = 2027-01-03 / 03-25 / 07-05 / 10-15 / 12-20 / 12-28 / 08-15 を Train（km 100）と Ship（km 1500）で：テーマ・装飾の位置
            （スロットの中・床に接する・天井の下）・実行時の当たり判定（家具・扉・ホログラム・住人の体）・住人（30 分ごと）・料理・
            葉っぱの歩行（装飾の当たり判定あり）・撮影。NONE は lounge に装飾が 1 つも無い
  debug   = DHT.debug.seasonalTheme() / setSeasonalTheme()（?debug=1 だけ）・debug 枠の「Seasonal Theme」・debug なしでも装飾は出る
  time    = CHRISTMAS（Train）・TANABATA（Ship）・NEW_YEAR（Train）を morning / day / evening / night で撮影し、装飾の明るさを測る
  perf    = テーマごとの draw calls・triangles・frame ms（Train / Ship、NONE と比べる）
  runtime（常に）= console error / page error / 読めなかった資源 / NaN / Infinity
Writes <out_dir>/phaseD_qa_results.json + screenshots. Nothing here changes production code."""
import asyncio, sys, json, os, math, threading, functools
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.async_api import async_playwright

AFTER_DIR, OUT = sys.argv[1], sys.argv[2]
OPT = dict(a.split('=', 1) for a in sys.argv[3:] if '=' in a)
BEFORE_DIR = OPT.get('before')
PARTS = OPT.get('parts', 'sheet,journey,themes,debug,memory,time,perf').split(',')
CHROME = OPT.get('chrome', '/usr/bin/google-chrome')
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
os.makedirs(OUT, exist_ok=True)
PATH = f'{OUT}/phaseD_qa_results.json'
R = json.load(open(PATH)) if os.path.exists(PATH) else {}
for k in ['sheet', 'journey', 'themes', 'debug', 'memory', 'time', 'perf', 'runtime']:
    R.setdefault(k, {})
R['failures'] = [f for f in R.get('failures', []) if f.split(':')[0] not in PARTS + ['runtime']]
def save(): json.dump(R, open(PATH, 'w'), ensure_ascii=False, indent=1)
def log(*a): print(*a, flush=True)
def expect(tag, cond, msg=''):
    if not cond:
        R['failures'].append(f'{tag}: {msg}'); log('  FAIL', tag, msg)

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
def serve(d):
    srv = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=d))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f'http://127.0.0.1:{srv.server_address[1]}'

READY = "document.getElementById('loading')?.classList.contains('is-done') && window.DHT && window.DHT.journeyState && window.DHT.journeyStatus().currentJourneyState !== 'PENDING'"
KM = {'train': 100, 'ship': 1500}

class Page:
    def __init__(self, ctx, base, tag):
        self.ctx, self.base, self.tag = ctx, base, tag
        self.errors, self.failed = [], []
    async def open(self, q):
        pg = self.pg = await self.ctx.new_page()
        pg.on('pageerror', lambda e: self.errors.append(f'pageerror {e}'))
        pg.on('console', lambda m: self.errors.append(f'console {m.text}') if m.type == 'error' and 'ERR_TUNNEL_CONNECTION_FAILED' not in m.text and 'ERR_PROXY' not in m.text else None)
        pg.on('response', lambda r: self.failed.append(f'{r.status} {r.url}') if r.status >= 400 and r.url.startswith(self.base) else None)
        pg.on('requestfailed', lambda r: self.failed.append(f'failed {r.url}') if r.url.startswith(self.base) else None)
        await pg.goto(self.base + '/index.html' + q, timeout=300000)
        await pg.wait_for_function(READY, timeout=300000)
        return pg
    async def board(self, kind):
        pg = self.pg
        await pg.evaluate(f"(async () => {{ const b = window.DHT.boarding; if (!b.inRoom) {{ b.openDialog('{kind}'); await b.board(); }} }})()")
        await pg.wait_for_function("window.DHT.boarding.state === 'room'", timeout=300000)
        await pg.wait_for_function("Object.values(window.DHT.interior.characters).every(c => !c.isPlaceholder || c.unplaced)", timeout=300000)
        await pg.wait_for_timeout(500)
    async def close(self):
        R['runtime'].setdefault(self.tag, {'errors': [], 'failed': []})
        R['runtime'][self.tag]['errors'] += self.errors
        R['runtime'][self.tag]['failed'] += self.failed
        await self.pg.close()

async def shot(pg, name, cam, look, zone='lounge'):
    await pg.evaluate(f"""() => {{ const I = window.DHT.interior; I.jumpTo('{zone}'); I.teleport({cam[0]}, {cam[2]}); I.update(1/60);
      I._freeze = true; I.camera.position.set({cam[0]}, {cam[1]}, {cam[2]}); I.camera.lookAt({look[0]}, {look[1]}, {look[2]}); I._visKey = null; I.update(0); }}""")
    await pg.wait_for_timeout(700)
    await pg.screenshot(path=f'{OUT}/{name}.png')
    await pg.evaluate("() => { window.DHT.interior._freeze = false; }")

async def set_time(pg, hhmm):
    await pg.evaluate(f"window.DHT.debug.setTime('{hhmm}')")
    await pg.evaluate("() => { window.DHT.interior.update(1/60); }")

def luma(path, box):
    from PIL import Image
    im = Image.open(path).convert('L').crop(box)
    h = im.histogram(); n = sum(h)
    return round(sum(i * c for i, c in enumerate(h)) / n, 2)

# ---------------------------------------------------------------------- journey（MAP だけ・Phase B と比較）
JCASES = [('2026-12-20', 0, 'PRELAUNCH_EMPTY', 'CHRISTMAS'), ('2026-12-28', 0, 'PRELAUNCH_READY', 'YEAR_END'), ('2027-01-01', 50, 'TRAIN_JOURNEY', 'NEW_YEAR'),
          ('2027-01-03', 100, 'TRAIN_JOURNEY', 'NEW_YEAR'), ('2027-02-01', 1500, 'SHIP_JOURNEY', 'SETSUBUN'), ('2027-03-01', 2100, 'JOURNEY_COMPLETE', 'HINAMATSURI'), ('2027-08-15', 100, 'TRAIN_JOURNEY', 'SUMMER_FESTIVAL')]
STATUS = "() => { const s = window.DHT.journeyStatus(); return JSON.parse(JSON.stringify(s)); }"

async def part_journey(ctx, A, B):
    out = {}
    for date, km, state, theme in JCASES:
        res = {}
        for tag, base in [('after', A), ('before', B)]:
            if not base: continue
            P = Page(ctx, base, tag); pg = await P.open(f'?date={date}&km={km}&timeMode=day&time=1230&debug=1')
            res[tag] = await pg.evaluate(STATUS)
            await P.close()
        a = res['after']
        expect('journey', a['currentJourneyState'] == state and a.get('seasonalTheme') == theme, f'{date} {a["currentJourneyState"]} {a.get("seasonalTheme")}')
        if B:
            b = res['before']
            diff = sorted(k for k in set(a) | set(b) if k != 'seasonalTheme' and a.get(k) != b.get(k))
            res['diffExceptSeasonalTheme'] = diff
            expect('journey', diff == [], f'{date} journeyStatus differs from Phase B: {diff}')
        if date == '2027-01-01':
            expect('journey', a['calendarMode'] == 'NEW_YEAR_DAY' and a['newYearDaySpecial'], 'New Year Day mode')
        out[date] = res
    R['journey'] = out; save()

# ---------------------------------------------------------------------- themes
DATES = [('2027-01-15', 'WINTER'), ('2027-02-02', 'SETSUBUN'), ('2027-02-20', 'UME_EARLY_SPRING'), ('2027-03-02', 'HINAMATSURI'), ('2027-04-25', 'NEW_GREEN'), ('2027-05-03', 'CHILDRENS_DAY'),
         ('2027-06-15', 'RAINY_SEASON'), ('2027-07-20', 'MIDSUMMER'), ('2027-08-15', 'SUMMER_FESTIVAL'), ('2027-09-15', 'TSUKIMI'), ('2027-11-15', 'AUTUMN_LEAVES'),
         ('2027-01-03', 'NEW_YEAR'), ('2027-03-25', 'SAKURA'), ('2027-07-05', 'TANABATA'), ('2027-10-15', 'HALLOWEEN'), ('2027-12-20', 'CHRISTMAS'), ('2027-12-28', 'YEAR_END')]
ALL_THEMES = ['NEW_YEAR', 'WINTER', 'SETSUBUN', 'UME_EARLY_SPRING', 'HINAMATSURI', 'SAKURA', 'NEW_GREEN', 'CHILDRENS_DAY', 'RAINY_SEASON', 'TANABATA', 'MIDSUMMER', 'SUMMER_FESTIVAL', 'TSUKIMI', 'HALLOWEEN', 'AUTUMN_LEAVES', 'CHRISTMAS', 'YEAR_END']
CHECK = r"""async () => { const I = window.DHT.interior;
  const snap = I.seasonalDecorSnapshot();
  const inLounge = []; I.sections.lounge.traverse((o) => { if (o.isMesh && /^seasonal-/.test(o.name)) inLounge.push(o.name); });
  const box = snap.box;
  const slotMod = await import('./js/interior/seasonalslots.js');
  const s = slotMod.getSeasonalDecorationSlot(I.kind); const S = slotMod.seasonalSlotBox(s);
  const ceil = I.zoneAt(s.position.x, s.position.z).ceil(s.position.z);
  let cols = [];
  if (box) { const ov = (c) => c.min.x < box.x1 && c.max.x > box.x0 && c.min.z < box.z1 && c.max.z > box.z0;
    cols = I.colliders.filter((c) => c.enabled && c.name !== 'seasonal:decoration' && ov(c)).map((c) => c.name || '?'); }
  return { snap, inLounge, slotBox: S, ceil, collidersOverlap: cols, theme: window.DHT.journeyStatus().seasonalTheme }; }"""
RESIDENTS = r"""() => { const I = window.DHT.interior, b = I.seasonalDecorSnapshot().box; if (!b) return [];
  I.meals.update(0);
  const meals = I.mealPropSnapshot().filter((m) => m.position).map((m) => ({ id: m.residentId, d: Math.hypot(Math.max(b.x0 - m.position.x, 0, m.position.x - b.x1), Math.max(b.z0 - m.position.z, 0, m.position.z - b.z1)) }));
  const res = I.residentPlacementSnapshot().filter((s) => !s.unplaced).map((s) => { const [x, , z] = s.pos; return { id: s.id, zone: s.actualZone, d: Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1)) }; });
  return { meals, res }; }"""
WALK = r"""async ([pts, tol]) => { const I = window.DHT.interior, p = I.player; const legs = []; let nan = 0;
  for (const [tx, tz, label] of pts) { let t = 0;
    while (t < 40) { const dx = tx - p.pos.x, dz = tz - p.pos.z; if (Math.hypot(dx, dz) < tol) break;
      for (const dd of I.doors) { const a = dd.collider; if (Math.hypot(p.pos.x - (a.min.x + a.max.x) / 2, p.pos.z - (a.min.z + a.max.z) / 2) < 1.3) dd.target = 1; }
      p.heading = Math.atan2(-dx, -dz); p.group.rotation.y = p.heading; p.angVel = 0; I.keys.add('f'); I.update(1 / 60); t += 1 / 60;
      if (!Number.isFinite(p.pos.x) || !Number.isFinite(p.pos.z)) nan++; }
    I.keys.delete('f'); for (let i = 0; i < 10; i++) I.update(1 / 60);
    legs.push({ label, reached: Math.hypot(tx - p.pos.x, tz - p.pos.z) < tol + 0.05, secs: +t.toFixed(2) }); }
  return { legs, nan }; }"""
ROUTES = {
    'train': {'start': (6.6, 3.7, -math.pi / 2), 'pts': [(8.4, 3.7, 'corridor-end'), (9.6, 3.7, 'enter'), (11.2, 3.2, 'past-bookcase'), (13.3, 2.6, 'aisle-in-front'),
        (12.3, 1.85, 'front-left'), (12.3, 0.9, 'side-hologram'), (12.3, 1.85, 'back'), (14.3, 1.85, 'front-right'), (14.3, 0.9, 'side-table'), (15.3, 0.4, 'dining-starboard-front'),
        (14.3, 1.85, 'back2'), (15.2, 2.95, 'dining-port'), (19.2, 3.35, 'chairs-counter'), (21.4, 2.3, 'armchairs'), (19.2, 3.35, 'back3'), (15.2, 2.95, 'back4'),
        (13.3, 2.6, 'aisle'), (10.75, 2.6, 'hologram'), (9.6, 3.7, 'door'), (8.2, 3.7, 'exit'), (5.0, 3.7, 'corridor')]},
    'ship': {'start': (4.8, 4.07, -math.pi / 2), 'pts': [(6.3, 4.07, 'corridor-end'), (7.2, 4.07, 'enter'), (8.75, 4.6, 'aisle'), (8.75, 6.2, 'front'),
        (7.75, 6.2, 'front-counter-side'), (7.75, 7.3, 'side-counter'), (7.75, 6.2, 'back'), (7.6, 5.6, 'counter'), (9.75, 6.2, 'front-armchair-side'), (9.75, 7.3, 'side-armchair'),
        (9.75, 6.2, 'back2'), (11.35, 5.0, 'armchair-front'), (12.55, 7.4, 'sofa'), (11.35, 5.0, 'back3'), (10.4, 3.4, 'hologram'), (8.3, 3.4, 'table1'), (12.6, 3.4, 'table2'),
        (14.0, 4.07, 'to-aft'), (15.3, 4.07, 'aft-deck'), (13.0, 4.07, 'back-in'), (7.2, 4.07, 'front'), (6.0, 4.07, 'exit')]},
}
VIEWS = {
    'train': {'front': ((13.3, 1.55, 3.7), (13.3, 0.85, 0.5)), 'door': ((9.7, 2.0, 3.8), (14.5, 0.8, 0.8)), 'table': ((16.6, 1.6, 1.7), (12.6, 0.8, 0.8))},
    'ship': {'front': ((8.75, 1.55, 4.3), (8.75, 0.95, 7.9)), 'door': ((7.0, 1.9, 3.6), (9.2, 0.9, 7.4)), 'armchairs': ((11.6, 1.6, 6.4), (7.8, 0.9, 7.1))},
}

async def part_themes(ctx, A):
    out = {}
    for kind in ['train', 'ship']:
        for date, theme in DATES:
            P = Page(ctx, A, 'after'); pg = await P.open(f'?date={date}&km={KM[kind]}&timeMode=day&time=1230&debug=1')
            await P.board(kind)
            c = await pg.evaluate(CHECK)
            tag = f'{kind} {date}'
            res = {'check': c}
            expect('themes', c['theme'] == theme and c['snap']['theme'] == theme, f'{tag} theme {c["theme"]} / {c["snap"]["theme"]}')
            if theme == 'NONE':
                expect('themes', c['inLounge'] == [] and c['snap']['box'] is None and not c['snap']['collider'], f'{tag} NONE must be empty {c["inLounge"]}')
            else:
                b, S = c['snap']['box'], c['slotBox']
                expect('themes', c['snap']['visible'] and len(c['inLounge']) == c['snap']['meshes'] >= 2, f'{tag} visible {c["snap"]}')
                expect('themes', b['x0'] >= S['x0'] and b['x1'] <= S['x1'] and b['z0'] >= S['z0'] and b['z1'] <= S['z1'], f'{tag} inside slot (walls / windows) {b} {S}')
                expect('themes', -1e-4 <= b['y0'] <= 0.005, f'{tag} on floor {b["y0"]}')
                expect('themes', b['y1'] <= min(S['y1'], c['ceil']) - 0.15, f'{tag} under ceiling {b["y1"]} ceil {c["ceil"]}')
                expect('themes', c['collidersOverlap'] == [], f'{tag} overlaps {c["collidersOverlap"]}')
                expect('themes', abs(c['snap']['rotationY'] - (0 if kind == 'train' else math.pi)) < 1e-9, f'{tag} facing')
                minR, minM = 9, 9
                for m in list(range(0, 1440, 120)) + [450, 750, 1110, 810, 1170]:
                    await set_time(pg, f'{m // 60:02d}{m % 60:02d}')
                    rr = await pg.evaluate(RESIDENTS)
                    for s in rr['res']:
                        if s['zone'] == 'lounge': minR = min(minR, s['d'])
                    for s in rr['meals']: minM = min(minM, s['d'])
                res['residentMinDistance'] = round(minR, 3); res['mealMinDistance'] = round(minM, 3)
                expect('themes', minR >= 0.3 and minM >= 0.3, f'{tag} residents {minR} meals {minM}')
                await set_time(pg, '1000')
            for n, (cam, look) in VIEWS[kind].items():
                await shot(pg, f'{kind}_{theme}_{n}', cam, look)
            if theme in ('WINTER', 'HINAMATSURI', 'RAINY_SEASON', 'AUTUMN_LEAVES'):
                await pg.evaluate("() => window.DHT.debug.seasonalSlots(true)")
                await shot(pg, f'{kind}_{theme}_front_with_debug_box', *VIEWS[kind]['front'])
                await pg.evaluate("() => window.DHT.debug.seasonalSlots(false)")
            if theme != 'NONE':
                st = ROUTES[kind]['start']
                await pg.evaluate(f"() => {{ const I = window.DHT.interior; I.jumpTo('corridor'); I.teleport({st[0]}, {st[1]}, {st[2]}); I.update(1/60); }}")
                w = await pg.evaluate(WALK, [ROUTES[kind]['pts'], 0.12])
                res['walk'] = f"{sum(l['reached'] for l in w['legs'])}/{len(w['legs'])}"
                for l in w['legs']: expect('themes', l['reached'], f'{tag} walk {l}')
                expect('themes', w['nan'] == 0, f'{tag} walk nan')
            out[f'{kind} {date} {theme}'] = res
            await P.close(); save()
    R['themes'] = out; save()

# ---------------------------------------------------------------------- debug
async def part_debug(ctx, A):
    out = {}
    P = Page(ctx, A, 'after'); pg = await P.open('?date=2027-12-20&km=100&timeMode=day&time=1230')
    await P.board('train')
    out['noDebug'] = await pg.evaluate("() => ({ api: typeof window.DHT.debug, theme: window.DHT.journeyStatus().seasonalTheme, decor: window.DHT.interior.seasonalDecorSnapshot().theme, panel: !!document.querySelector('#schedule-debug:not([hidden])') && document.getElementById('schedule-debug').offsetParent !== null })")
    expect('debug', out['noDebug']['api'] == 'undefined' and out['noDebug']['decor'] == 'CHRISTMAS', out['noDebug'])
    await P.close()
    P = Page(ctx, A, 'after'); pg = await P.open('?date=2027-12-20&km=100&timeMode=day&time=1230&debug=1')
    await P.board('train')
    await pg.wait_for_timeout(1500)
    out['status'] = await pg.evaluate("() => window.DHT.debug.seasonalTheme()")
    out['panel'] = await pg.evaluate("() => { const d = [...document.querySelectorAll('#schedule-debug dt')].find((e) => e.textContent === 'Seasonal Theme:'); return [d ? `${d.textContent} ${d.nextElementSibling?.textContent}` : 'missing']; }")
    expect('debug', out['status']['theme'] == 'CHRISTMAS' and out['status']['date'] == '2027-12-20' and out['status']['override'] is None, out['status'])
    expect('debug', any('CHRISTMAS' in l for l in out['panel']), out['panel'])
    seq = []
    for t in ['HALLOWEEN', 'NONE', 'WINTER', 'BOGUS', None]:
        ok = await pg.evaluate(f"() => window.DHT.debug.setSeasonalTheme({json.dumps(t)})")
        await pg.evaluate("() => window.DHT.interior.update(1/60)")
        s = await pg.evaluate("() => window.DHT.interior.seasonalDecorSnapshot()")
        seq.append({'set': t, 'ok': ok, 'decor': s['theme'], 'meshes': s['meshes']})
    out['override'] = seq
    expect('debug', [x['decor'] for x in seq] == ['HALLOWEEN', 'NONE', 'WINTER', 'WINTER', 'CHRISTMAS'] and seq[3]['ok'] is False and seq[1]['meshes'] == 0, seq)
    await pg.wait_for_timeout(1500)
    out['panelAfter'] = await pg.evaluate("() => { const d = [...document.querySelectorAll('#schedule-debug dt')].find((e) => e.textContent === 'Seasonal Theme:'); return [d ? `${d.textContent} ${d.nextElementSibling?.textContent}` : 'missing']; }")
    # 実行時に日付を変える（DHT.debug.setJourney）→ 同じ effective date で装飾が変わる
    out['setJourney'] = await pg.evaluate("async () => { window.DHT.debug.setJourney({ date: '2027-09-15' }); window.DHT.interior.update(1/60); return [window.DHT.journeyStatus().seasonalTheme, window.DHT.interior.seasonalDecorSnapshot().theme]; }")
    expect('debug', out['setJourney'] == ['TSUKIMI', 'TSUKIMI'], out['setJourney'])
    await P.close()
    R['debug'] = out; save()

# ---------------------------------------------------------------------- time modes
async def part_time(ctx, A):
    out = {}
    for kind, date, theme, view in [('train', '2027-01-15', 'WINTER', 'front'), ('ship', '2027-03-02', 'HINAMATSURI', 'front'), ('train', '2027-06-15', 'RAINY_SEASON', 'front'),
                                    ('ship', '2027-08-15', 'SUMMER_FESTIVAL', 'front'), ('train', '2027-09-15', 'TSUKIMI', 'front'), ('ship', '2027-11-15', 'AUTUMN_LEAVES', 'front')]:
        for mode in ['morning', 'day', 'evening', 'night']:
            P = Page(ctx, A, 'after'); pg = await P.open(f'?date={date}&km={KM[kind]}&timeMode={mode}&time=1000')
            await P.board(kind)
            f = f'time_{kind}_{theme}_{mode}'
            await shot(pg, f, *VIEWS[kind][view])
            out[f] = {'decor': luma(f'{OUT}/{f}.png', (500, 250, 780, 620)), 'scene': luma(f'{OUT}/{f}.png', (0, 0, 1280, 700))}
            await P.close()
        d = {m: out[f'time_{kind}_{theme}_{m}'] for m in ['morning', 'day', 'evening', 'night']}
        if theme != 'NONE':
            for m, v in d.items():
                expect('time', v['decor'] >= 25, f'{kind} {theme} {m} too dark {v}')
            expect('time', d['night']['decor'] <= d['day']['decor'] * 1.1, f'{kind} {theme} night brighter than day {d}')
        save()
    R['time'] = out; save()

# ---------------------------------------------------------------------- perf
PERF = r"""async ([cam, look, dur]) => { const I = window.DHT.interior; I.setSceneryMoving(false); I.jumpTo('lounge'); I.teleport(cam[0], cam[2]); I.update(1/60); // 車窓の景色を止めて計測（流れる景色で三角形の数が変わるため）
  I._freeze = true; I.camera.position.set(...cam); I.camera.lookAt(...look); I._visKey = null; I.update(0);
  for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r));
  const info = I.renderer.info; let n = 0, draws = 0, tris = 0, ms = []; let last = performance.now(); const t0 = last;
  while (performance.now() - t0 < dur) { await new Promise((r) => requestAnimationFrame(r)); const now = performance.now(); ms.push(now - last); last = now; draws += info.render.calls; tris += info.render.triangles; n++; }
  ms.sort((a, b) => a - b); I._freeze = false;
  return { frames: n, draws: Math.round(draws / n), tris: Math.round(tris / n), frameMsMedian: +ms[Math.floor(ms.length / 2)].toFixed(1) }; }"""

async def part_perf(ctx, A):
    out = {}
    views = {'train': ((9.65, 2.25, 3.85), (22.5, 0.9, 1.0)), 'ship': ((11.6, 1.7, 3.2), (7.5, 0.9, 7.4))}
    for kind in ['train', 'ship']:
        P = Page(ctx, A, 'after'); pg = await P.open(f'?date=2027-08-15&km={KM[kind]}&timeMode=day&time=1230&debug=1')
        await P.board(kind)
        c, l = views[kind]
        for t in ['NONE'] + ALL_THEMES + ['NONE']:
            await pg.evaluate(f"() => {{ window.DHT.debug.setSeasonalTheme({json.dumps(t)}); window.DHT.interior.update(1/60); }}")  # NONE も debug で強制（Phase D では有効な日付に NONE が無い）
            r = await pg.evaluate(PERF, [list(c), list(l), 2500])
            s = await pg.evaluate("() => window.DHT.interior.seasonalDecorSnapshot()")
            r['decorMeshes'], r['decorTris'] = s['meshes'], s['triangles']
            key = f'{kind} {t}' if f'{kind} {t}' not in out else f'{kind} {t} (again)'
            out[key] = r
            save()
        base = out[f'{kind} NONE']
        for t in ALL_THEMES:
            r = out[f'{kind} {t}']
            r['deltaDraws'] = r['draws'] - base['draws']; r['deltaTris'] = r['tris'] - base['tris']
            expect('perf', 0 <= r['deltaDraws'] <= 4 and r['deltaTris'] <= 6000, f'{kind} {t} {r}')
        await P.close()
    R['perf'] = out; save()


# ---------------------------------------------------------------------- contact sheet
SHEET_VIEWS = {'train': ((13.3, 1.15, 3.7), (13.3, 0.85, 0.6)), 'ship': ((8.75, 1.15, 4.3), (8.75, 0.85, 7.6))}
async def part_sheet(ctx, A):
    from PIL import Image, ImageDraw, ImageFont
    out = {}
    for kind in ['train', 'ship']:
        P = Page(ctx, A, 'after'); pg = await P.open(f'?date=2027-01-15&km={KM[kind]}&timeMode=day&time=1000&debug=1')
        await P.board(kind)
        await pg.evaluate("() => { const p = document.getElementById('schedule-debug'); if (p) p.style.display = 'none'; }")
        files = []
        for t in ALL_THEMES:
            await pg.evaluate(f"() => {{ window.DHT.debug.setSeasonalTheme('{t}'); window.DHT.interior.update(1/60); }}")
            s = await pg.evaluate("() => window.DHT.interior.seasonalDecorSnapshot()")
            expect('sheet', s['theme'] == t and s['meshes'] >= 2, f'{kind} {t} {s}')
            f = f'{OUT}/sheet_{kind}_{t}.png'
            await shot(pg, f'sheet_{kind}_{t}', *SHEET_VIEWS[kind])
            files.append((t, f))
        await pg.evaluate("() => window.DHT.debug.setSeasonalTheme(null)")
        await P.close()
        months = {'NEW_YEAR': '01', 'WINTER': '01', 'SETSUBUN': '02', 'UME_EARLY_SPRING': '02', 'HINAMATSURI': '03', 'SAKURA': '03', 'NEW_GREEN': '04', 'CHILDRENS_DAY': '05', 'RAINY_SEASON': '06', 'TANABATA': '07', 'MIDSUMMER': '07', 'SUMMER_FESTIVAL': '08', 'TSUKIMI': '09', 'HALLOWEEN': '10', 'AUTUMN_LEAVES': '11', 'CHRISTMAS': '12', 'YEAR_END': '12'}
        W, H, cols = 420, 334, 6
        sheet = Image.new('RGB', (W * cols, (H + 30) * 3), (24, 26, 30))
        d = ImageDraw.Draw(sheet)
        try: font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 18)
        except Exception: font = ImageFont.load_default()
        for i, (t, f) in enumerate(files):
            im = Image.open(f).crop((200, 0, 1080, 700)).resize((W, H))
            x, y = (i % cols) * W, (i // cols) * (H + 30)
            sheet.paste(im, (x, y + 30))
            d.text((x + 8, y + 6), f'{months[t]} {t}', fill=(240, 240, 240), font=font)
        sheet.save(f'{OUT}/contact_sheet_{kind}.png')
        out[kind] = f'contact_sheet_{kind}.png'
    R['sheet'] = out; save()

# ---------------------------------------------------------------------- memory / disposal
MEM = r"""async (rounds) => { const I = window.DHT.interior, T = ['NEW_YEAR', 'WINTER', 'SETSUBUN', 'UME_EARLY_SPRING', 'HINAMATSURI', 'SAKURA', 'NEW_GREEN', 'CHILDRENS_DAY', 'RAINY_SEASON', 'TANABATA', 'MIDSUMMER', 'SUMMER_FESTIVAL', 'TSUKIMI', 'HALLOWEEN', 'AUTUMN_LEAVES', 'CHRISTMAS', 'YEAR_END', 'NONE'];
  const count = () => { let groups = 0, meshes = 0; I.scene.traverse((o) => { if (/^seasonal-/.test(o.name) && o.isGroup) groups++; if (o.isMesh && /^seasonal-/.test(o.name)) meshes++; }); return { groups, meshes }; };
  const render = () => { I.update(1/60); I.renderer.render(I.scene, I.camera); };
  window.DHT.debug.setSeasonalTheme('NONE'); render();
  const m0 = { ...I.renderer.info.memory }, c0 = count(), colls0 = I.colliders.length;
  const samples = []; let maxGroups = 0;
  for (let r = 0; r < rounds; r++) for (const t of T) { window.DHT.debug.setSeasonalTheme(t); render(); const c = count(); maxGroups = Math.max(maxGroups, c.groups); if (t === 'NONE') samples.push({ round: r, geometries: I.renderer.info.memory.geometries, groups: c.groups, meshes: c.meshes }); }
  window.DHT.debug.setSeasonalTheme('CHRISTMAS'); render(); const one = count();
  window.DHT.debug.setSeasonalTheme(null); render();
  return { before: { geometries: m0.geometries, textures: m0.textures, ...c0, colliders: colls0 }, samples, maxGroupsAtOnce: maxGroups, christmas: one, collidersAfter: I.colliders.length, programs: I.renderer.info.programs?.length ?? null, builds: I.seasonalDecorSnapshot().builds }; }"""
async def part_memory(ctx, A):
    out = {}
    for kind in ['train', 'ship']:
        P = Page(ctx, A, 'after'); pg = await P.open(f'?date=2027-01-15&km={KM[kind]}&timeMode=day&time=1000&debug=1')
        await P.board(kind)
        await pg.evaluate("() => { const I = window.DHT.interior; I.jumpTo('lounge'); I.update(1/60); }")
        r = await pg.evaluate(MEM, 5)
        out[kind] = r
        geo = [s['geometries'] for s in r['samples']]
        expect('memory', all(s['groups'] == 0 and s['meshes'] == 0 for s in r['samples']), f'{kind} NONE leaves decorations {r["samples"]}')
        expect('memory', max(geo) - min(geo) == 0 and geo[-1] == r['before']['geometries'], f'{kind} geometries grow {geo} vs {r["before"]["geometries"]}')
        expect('memory', r['maxGroupsAtOnce'] == 1 and r['christmas']['groups'] == 1, f'{kind} multiple themes at once {r["maxGroupsAtOnce"]}')
        expect('memory', r['collidersAfter'] == r['before']['colliders'], f'{kind} colliders grow')
        await P.close(); save()
    R['memory'] = out; save()

async def main():
    sa, A = serve(AFTER_DIR)
    sb, B = serve(BEFORE_DIR) if BEFORE_DIR else (None, None)
    try:
        async with async_playwright() as p:
            browser = await p.chromium.launch(executable_path=CHROME, args=ARGS)
            ctx = await browser.new_context(viewport={'width': 1280, 'height': 780})
            for part in PARTS:
                log('==', part)
                if part == 'sheet': await part_sheet(ctx, A)
                elif part == 'memory': await part_memory(ctx, A)
                elif part == 'journey': await part_journey(ctx, A, B)
                elif part == 'themes': await part_themes(ctx, A)
                elif part == 'debug': await part_debug(ctx, A)
                elif part == 'time': await part_time(ctx, A)
                elif part == 'perf': await part_perf(ctx, A)
                save()
            await browser.close()
    finally:
        sa.shutdown(); sb and sb.shutdown()
    for tag, v in R['runtime'].items():
        expect('runtime', v['errors'] == [], f'{tag} errors {v["errors"][:5]}')
        expect('runtime', v['failed'] == [], f'{tag} failed {v["failed"][:5]}')
    blob = json.dumps({k: R[k] for k in ['sheet', 'journey', 'themes', 'debug', 'memory', 'time', 'perf']})
    R['nan'] = blob.count('NaN'); R['infinity'] = blob.count('Infinity')
    expect('runtime', R['nan'] == 0 and R['infinity'] == 0, f"NaN {R['nan']} Inf {R['infinity']}")
    save()
    log('failures:', len(R['failures']))
    for f in R['failures'][:40]: log(' ', f)

asyncio.run(main())
