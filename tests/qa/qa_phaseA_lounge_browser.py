"""Phase A browser QA: 列車 Dining & Lounge の延長（最後部側へ 1 区画 = 3.6 m）.
Usage: python3 tests/qa/qa_phaseA_lounge_browser.py <after_dir> <out_dir> before=<before_dir> [parts=visual,move,residents,meals,camera,runtime,perf] [chrome=/usr/bin/google-chrome]
  before / after のディレクトリをこのスクリプトの中のスレッドで静的配信する（終了時に閉じる）。
  visual    = morning / day / evening / night × 5 カメラ（全景・季節装飾用の空き床・最後部から前・延長区画の左舷・天井と床のつながり）
              before は同じ時間帯の全景・最後部から前（比較用）
  move      = 実際の当たり判定（_movePlayer）で 葉っぱ を歩かせる：廊下 → 扉を開けて入室 → 延長区画 → 空き床 → 大テーブルの脇 →
              ラウンジの奥 → 戻って退出 → 廊下。各 waypoint に到達・壁抜け / 床抜けなし・区画の判定
  residents = 0:00〜23:30 の 30 分ごと（+ 12:30 / 18:30 / 07:30）に schedule を進め、Lounge にいる住人が placement どおり・席の上・家具に埋まらない
  meals     = 07:30（朝食）/ 12:30（赤い煙）/ 13:30 / 18:30（緑の煙 + View Room のバナナ）/ 19:30。料理の slot が卓・床の上・煙が動く
  camera    = 延長区画・最後部・壁ぎわで三人称カメラが壁にめり込まない・天井の下（丸い天井）
  runtime   = console error / page error / NaN / Infinity / 読めなかった資源（同一オリジン）
  perf      = Lounge 全景の draw calls・triangles・frame ms（before / after）
Writes <out_dir>/phaseA_qa_results.json + screenshots. Nothing here changes production code."""
import asyncio, sys, json, os, math, threading, functools
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.async_api import async_playwright

AFTER_DIR, OUT = sys.argv[1], sys.argv[2]
OPT = dict(a.split('=', 1) for a in sys.argv[3:] if '=' in a)
BEFORE_DIR = OPT.get('before')
PARTS = OPT.get('parts', 'visual,move,residents,meals,camera,runtime,perf').split(',')
CHROME = OPT.get('chrome', '/usr/bin/google-chrome')
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
os.makedirs(OUT, exist_ok=True)
PATH = f'{OUT}/phaseA_qa_results.json'
R = json.load(open(PATH)) if os.path.exists(PATH) else {}
for k in ['visual', 'move', 'residents', 'meals', 'camera', 'runtime', 'perf']:
    R.setdefault(k, {})
R['failures'] = [f for f in R.get('failures', []) if f.split(':')[0] not in PARTS]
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

Q = '?date=2027-01-03&km=100&timeMode={mode}&time={time}&debug=1'
READY = "document.getElementById('loading')?.classList.contains('is-done') && window.DHT && window.DHT.journeyState"

class Page:
    def __init__(self, ctx, base, tag):
        self.ctx, self.base, self.tag = ctx, base, tag
        self.errors, self.failed = [], []
    async def open(self, mode='day', time='1230'):
        pg = self.pg = await self.ctx.new_page()
        pg.on('pageerror', lambda e: self.errors.append(f'pageerror {e}'))
        pg.on('console', lambda m: self.errors.append(f'console {m.text}') if m.type == 'error' and 'ERR_TUNNEL_CONNECTION_FAILED' not in m.text and 'ERR_PROXY' not in m.text else None)
        pg.on('response', lambda r: self.failed.append(f'{r.status} {r.url}') if r.status >= 400 and r.url.startswith(self.base) else None)
        pg.on('requestfailed', lambda r: self.failed.append(f'failed {r.url}') if r.url.startswith(self.base) else None)
        await pg.goto(self.base + '/index.html' + Q.format(mode=mode, time=time))
        await pg.wait_for_function(READY, timeout=300000)
        await pg.evaluate("(async () => { const b = window.DHT.boarding; if (!b.inRoom) { b.openDialog('train'); await b.board(); } })()")
        await pg.wait_for_function("window.DHT.boarding.state === 'room'", timeout=300000)
        await pg.wait_for_function("Object.values(window.DHT.interior.characters).every(c => !c.isPlaceholder || c.unplaced)", timeout=300000)
        await pg.wait_for_timeout(500)
        return pg
    async def close(self):
        R['runtime'].setdefault(self.tag, {'errors': [], 'failed': []})
        R['runtime'][self.tag]['errors'] += self.errors
        R['runtime'][self.tag]['failed'] += self.failed
        await self.pg.close()

async def set_time(pg, hhmm):
    await pg.evaluate(f"window.DHT.debug.setTime('{hhmm}')")
    await pg.evaluate("() => { window.DHT.interior.update(1/60); }")

async def shot(pg, name, cam, look):
    await pg.evaluate(f"""() => {{ const I = window.DHT.interior; I.jumpTo('lounge'); I.teleport({cam[0]}, {cam[2]}); I.update(1/60);
      I._freeze = true; I.camera.position.set({cam[0]}, {cam[1]}, {cam[2]}); I.camera.lookAt({look[0]}, {look[1]}, {look[2]}); I._visKey = null; I.update(0); }}""")
    await pg.wait_for_timeout(700)
    await pg.screenshot(path=f'{OUT}/{name}.png')
    await pg.evaluate("() => { window.DHT.interior._freeze = false; }")

# after の座標（x 9.12〜24.72）。before は同じ「場所」へ（最後部は -3.6）
VIEWS_AFTER = {
    '1_overview_front_to_rear': ((9.65, 2.25, 3.85), (22.5, 0.9, 1.0)),
    '2_seasonal_space_starboard': ((14.6, 1.55, 3.55), (13.4, 0.7, 0.35)),
    '3_rear_to_front': ((24.2, 1.75, 2.9), (10.0, 0.9, 1.3)),
    '4_new_bay_port_wall': ((13.6, 1.5, 1.0), (13.8, 1.25, 4.3)),
    '5_ceiling_floor_continuity': ((11.6, 1.0, 2.15), (18.5, 2.3, 2.15)),
}
VIEWS_BEFORE = {
    '1_overview_front_to_rear': ((9.65, 2.25, 3.85), (18.9, 0.9, 1.0)),
    '3_rear_to_front': ((20.6, 1.75, 2.9), (10.0, 0.9, 1.3)),
}

async def part_visual(ctx, A, B):
    for mode in ['morning', 'day', 'evening', 'night']:
        P = Page(ctx, A, 'after'); pg = await P.open(mode, '1230')
        for n, (c, l) in VIEWS_AFTER.items():
            await shot(pg, f'after_{mode}_{n}', c, l)
        R['visual'][f'after_{mode}'] = await pg.evaluate("""() => { const I = window.DHT.interior; return { timeMode: I.look?.id ?? I.timeMode ?? null,
          sunPatchVerts: I.sunPatch.geometry.attributes.position?.count ?? 0, sunWindows: I.sunWindows.length, loungeWindows: I.lounge.windows.length }; }""")
        await P.close()
        if B:
            P = Page(ctx, B, 'before'); pg = await P.open(mode, '1230')
            for n, (c, l) in VIEWS_BEFORE.items():
                await shot(pg, f'before_{mode}_{n}', c, l)
            R['visual'][f'before_{mode}'] = await pg.evaluate("() => ({ sunWindows: window.DHT.interior.sunWindows.length, loungeWindows: window.DHT.interior.lounge.windows.length })")
            await P.close()
        a, b = R['visual'][f'after_{mode}'], R['visual'].get(f'before_{mode}')
        if b: expect('visual', a['loungeWindows'] == b['loungeWindows'] + 1 and a['sunWindows'] == b['sunWindows'] + 1, f'{mode} windows {a} {b}')
        save()

# 葉っぱを実際の当たり判定で歩かせる（I.update の _movePlayer。向きだけ waypoint へ向ける）
WALK = r"""async ([pts, tol]) => {
  const I = window.DHT.interior, p = I.player, L = { x0: 9.12, x1: 24.72, z0: 0, z1: 4.3 };
  const door = I.doors.find((d) => d.id === 'lounge-door');
  const log = [], legs = []; let bad = 0, nan = 0, maxStep = 0, outside = 0;
  for (const [tx, tz, label] of pts) {
    let t = 0, best = 1e9; const t0 = { x: p.pos.x, z: p.pos.z };
    while (t < 40) {
      const dx = tx - p.pos.x, dz = tz - p.pos.z, d = Math.hypot(dx, dz);
      best = Math.min(best, d);
      if (d < tol) break;
      if (Math.hypot(p.pos.x - 9.06, p.pos.z - 3.7) < 1.2) door.target = 1; // 扉の前で E（開ける）
      p.heading = Math.atan2(-dx, -dz); p.group.rotation.y = p.heading; p.angVel = 0;
      I.keys.add('f');
      const bx = p.pos.x, bz = p.pos.z;
      I.update(1 / 60); t += 1 / 60;
      maxStep = Math.max(maxStep, Math.hypot(p.pos.x - bx, p.pos.z - bz));
      if (!Number.isFinite(p.pos.x) || !Number.isFinite(p.pos.z)) nan++;
      const zn = I.zoneAt(p.pos.x, p.pos.z).id;
      // 壁抜け：ラウンジの外壁の外・廊下の外（区画の箱 + 半径）
      const inLounge = p.pos.x > L.x0 - 0.2 && p.pos.x < L.x1 - 0.15 + 1e-3 && p.pos.z > L.z0 + 0.15 - 1e-3 && p.pos.z < L.z1 - 0.15 + 1e-3;
      const inCorr = p.pos.x <= 9.12 && p.pos.z >= 3.1 + 0.15 - 1e-3 && p.pos.z <= 4.3 - 0.15 + 1e-3;
      if (!inLounge && !inCorr) outside++;
      if (p.pos.y !== 0) bad++;
      if (log.length < 4000 && Math.round(t * 60) % 6 === 0) log.push([+p.pos.x.toFixed(3), +p.pos.z.toFixed(3), zn]);
    }
    I.keys.delete('f');
    for (let i = 0; i < 20; i++) I.update(1 / 60);
    legs.push({ label, target: [tx, tz], reached: Math.hypot(tx - p.pos.x, tz - p.pos.z) < tol + 0.05, secs: +t.toFixed(2), closest: +best.toFixed(3),
      end: [+p.pos.x.toFixed(3), +p.pos.z.toFixed(3)], zone: I.zoneAt(p.pos.x, p.pos.z).id });
  }
  return { legs, nan, floorY: bad, outside, maxStep: +maxStep.toFixed(4), samples: log.length, path: log };
}"""

async def part_move(ctx, A):
    P = Page(ctx, A, 'after'); pg = await P.open('day', '1000')
    await pg.evaluate("() => { const I = window.DHT.interior; I.jumpTo('corridor'); I.teleport(6.6, 3.7, -Math.PI / 2); I.update(1/60); }")
    route = [
        (8.4, 3.7, 'corridor-end'), (9.6, 3.7, 'enter-lounge'), (11.2, 3.2, 'past-bookcase'),
        (13.4, 2.6, 'new-bay-aisle'), (13.4, 0.9, 'seasonal-space-center'), (12.0, 0.55, 'seasonal-space-front'),
        (15.2, 0.5, 'seasonal-space-rear'), (13.4, 2.6, 'back-to-aisle'), (15.2, 2.95, 'dining-port-front'),
        (19.2, 3.35, 'between-chairs-and-counter'), (21.4, 2.3, 'lounge-area'), (22.7, 2.2, 'rear-lounge'),
        (23.15, 2.15, 'rear-round-table'), (21.4, 2.3, 'back-lounge-area'), (19.2, 0.4, 'starboard-of-table'),
        (15.2, 0.5, 'into-seasonal-from-rear'), (13.4, 2.6, 'aisle-again'), (11.2, 3.4, 'front'), (9.6, 3.7, 'door-inside'),
        (8.2, 3.7, 'exit-to-corridor'), (5.0, 3.7, 'corridor'),
    ]
    r = await pg.evaluate(WALK, [route, 0.12])
    R['move']['walk'] = r
    for leg in r['legs']:
        expect('move', leg['reached'], f"{leg['label']} not reached {leg}")
    expect('move', r['nan'] == 0 and r['outside'] == 0 and r['floorY'] == 0, f"nan {r['nan']} outside {r['outside']} floorY {r['floorY']}")
    expect('move', r['legs'][1]['zone'] == 'lounge' and r['legs'][-1]['zone'] == 'corridor', 'zones')
    # 走り（2.4 m/s）で壁へ突っ込んでも抜けない：右舷の壁（延長区画）・最後部の壁・左舷の壁（延長区画）
    pushes = []
    for x, z, h, label in [(13.4, 1.0, 0, 'starboard-wall-new-bay'), (24.45, 2.15, -math.pi / 2, 'rear-wall'), (13.4, 2.6, math.pi, 'port-wall-new-bay'), (12.0, 0.95, -math.pi / 2, 'seasonal-space-to-first-chair')]:
        q = await pg.evaluate(f"""() => {{ const I = window.DHT.interior, p = I.player; I.teleport({x}, {z}, {h}); I.keys.add('f'); I.keys.add('run');
          let minZ = 9, maxZ = -9, maxX = -9; for (let i = 0; i < 360; i++) {{ I.update(1/60); minZ = Math.min(minZ, p.pos.z); maxZ = Math.max(maxZ, p.pos.z); maxX = Math.max(maxX, p.pos.x); }}
          I.keys.delete('f'); I.keys.delete('run'); return {{ minZ: +minZ.toFixed(4), maxZ: +maxZ.toFixed(4), maxX: +maxX.toFixed(4), end: [+p.pos.x.toFixed(3), +p.pos.z.toFixed(3)] }}; }}""")
        q['label'] = label; pushes.append(q)
    R['move']['wallPush'] = pushes
    expect('move', pushes[0]['minZ'] >= 0.15 - 1e-3, f'starboard {pushes[0]}')
    expect('move', pushes[1]['maxX'] <= 24.72 - 0.15 + 1e-3, f'rear {pushes[1]}')
    expect('move', pushes[2]['maxZ'] <= 4.3 - 0.15 + 1e-3, f'port {pushes[2]}')
    expect('move', pushes[3]['maxX'] <= 15.95 - 0.24 - 0.15 + 1e-3, f'chair {pushes[3]}')  # 空き床から最初の椅子（dining-s1）で止まる
    # 現在地メニュー / 乗車時の出発点（ホログラムの前）は据え置き
    R['move']['jump'] = await pg.evaluate("() => { const I = window.DHT.interior; I.jumpTo('lounge'); I.update(1/60); return [I.player.pos.x, I.player.pos.z, I.zoneAt(I.player.pos.x, I.player.pos.z).id]; }")
    expect('move', R['move']['jump'][2] == 'lounge' and abs(R['move']['jump'][0] - 10.75) < 1e-6, R['move']['jump'])
    await P.close(); save()

PLACE = r"""() => { const I = window.DHT.interior;
  const cols = I.colliders.filter((c) => c.enabled && c.name && c.name.startsWith('lounge:') && !c.wall && c.name !== 'lounge:door');
  return I.residentPlacementSnapshot().filter((s) => s.expectedZone === 'lounge' || s.actualZone === 'lounge').map((s) => {
    const c = I.characters[s.id]; const seat = c.seat;
    const inside = cols.filter((q) => s.pos[0] > q.min.x && s.pos[0] < q.max.x && s.pos[2] > q.min.z && s.pos[2] < q.max.z).map((q) => q.name);
    return { ...s, seat: seat && [seat.x, seat.y, seat.z], insideColliders: inside };
  }); }"""

async def part_residents(ctx, A, B):
    for tag, base in [('after', A)] + ([('before', B)] if B else []):
        P = Page(ctx, base, tag); pg = await P.open('day', '0000')
        out = {}
        for m in list(range(0, 1440, 30)) + [450, 750, 1110]:
            hhmm = f'{m // 60:02d}{m % 60:02d}'
            await set_time(pg, hhmm)
            out[hhmm] = await pg.evaluate(PLACE)
        R['residents'][tag] = out
        await P.close(); save()
    ok = 0
    for hhmm, rows in R['residents']['after'].items():
        for s in rows:
            ok += 1
            expect('residents', s['actualZone'] == 'lounge' and s['expectedZone'] == 'lounge' and s['visible'] and not s['unplaced'], f'{hhmm} {s["id"]} zone {s}')
            expect('residents', all(math.isfinite(v) for v in s['pos']), f'{hhmm} {s["id"]} pos')
            expect('residents', 9.12 < s['pos'][0] < 24.72 and 0 < s['pos'][2] < 4.3, f'{hhmm} {s["id"]} inside lounge {s["pos"]}')
            seated = s['pos'][1] > 0.3
            # 座っている住人は自分の椅子 / アームチェアの当たり判定の中（= 席の上）。床の住人（S・D）は家具の中にいない
            if seated:
                expect('residents', len(s['insideColliders']) == 1 and s['insideColliders'][0] in ('lounge:chair', 'lounge:armchair'), f'{hhmm} {s["id"]} seat {s["insideColliders"]}')
            else:
                expect('residents', s['insideColliders'] == [], f'{hhmm} {s["id"]} floor {s["insideColliders"]}')
    # before → after：同じ住人・同じ時刻・同じ slot、x だけ +3.6（y・z・向きは同じ）
    if 'before' in R['residents']:
        diffs = 0
        for hhmm, rows in R['residents']['after'].items():
            b = {s['id']: s for s in R['residents']['before'].get(hhmm, [])}
            a = {s['id']: s for s in rows}
            expect('residents', sorted(a) == sorted(b), f'{hhmm} ids {sorted(a)} {sorted(b)}')
            for id_ in a:
                if id_ not in b: continue
                pa, pb = a[id_]['pos'], b[id_]['pos']
                same = abs(pa[0] - pb[0] - 3.6) < 2e-3 and abs(pa[1] - pb[1]) < 2e-3 and abs(pa[2] - pb[2]) < 2e-3 and abs(a[id_]['facing'] - b[id_]['facing']) < 2e-3 and a[id_]['placement'] == b[id_]['placement']
                if not same: diffs += 1
                expect('residents', same, f'{hhmm} {id_} {pb} -> {pa}')
        R['residents']['shiftCheck'] = {'samples': ok, 'notExactShift': diffs}
    save()

async def part_meals(ctx, A, B):
    for tag, base in [('after', A)] + ([('before', B)] if B else []):
        P = Page(ctx, base, tag); pg = await P.open('day', '1230')
        out = {}
        for hhmm in ['0730', '1230', '1330', '1830', '1930', '1000']:
            await set_time(pg, hhmm)
            snap = await pg.evaluate("() => { const I = window.DHT.interior; I.meals.update(0); return I.mealPropSnapshot(); }")
            smoke = await pg.evaluate("""() => { const I = window.DHT.interior, out = [];
              for (const s of I.meals.slots.values()) { if (!s.type?.startsWith('mystery')) continue;
                const p = Object.values(s.smoke).find((x) => x.group.visible); if (!p) { out.push({ slot: s.def.slot, missing: true }); continue; }
                const a = p.particles.map((q) => q.y); for (let i = 0; i < 20; i++) I.meals.update(1 / 30);
                const b = p.particles.map((q) => q.y); out.push({ slot: s.def.slot, moved: a.some((v, i) => Math.abs(v - b[i]) > 1e-4), bad: [...a, ...b].filter((v) => !Number.isFinite(v)).length }); }
              return out; }""")
            out[hhmm] = {'meals': snap, 'smoke': smoke}
        if tag == 'after':
            await set_time(pg, '1230'); await shot(pg, 'after_meal_1230_red_smoke', (22.35, 1.35, 2.15), (23.9, 0.62, 2.15))
            await set_time(pg, '1830'); await shot(pg, 'after_meal_1830_green_smoke', (22.35, 1.35, 2.15), (23.9, 0.62, 2.15))
            await set_time(pg, '0730'); await shot(pg, 'after_meal_0730_dining', (16.5, 1.55, 4.0), (16.5, 0.7, 1.9))
            await shot(pg, 'after_meal_0730_pony_floor', (20.5, 1.2, 3.7), (19.0, 0.15, 2.4))
        else:
            await set_time(pg, '0730'); await shot(pg, 'before_meal_0730_dining', (12.9, 1.55, 4.0), (12.9, 0.7, 1.9))
        R['meals'][tag] = out
        await P.close(); save()
    A_ = R['meals']['after']; B_ = R['meals'].get('before')
    for hhmm, v in A_.items():
        for m in v['meals']:
            pos = m.get('position') or {}
            for k in ['x', 'y', 'z']:
                if k in pos: expect('meals', math.isfinite(pos[k]), f'{hhmm} {m["residentId"]} {k}')
        for s in v['smoke']:
            expect('meals', not s.get('missing') and s['moved'] and s['bad'] == 0, f'{hhmm} smoke {s}')
        if B_:
            ta = sorted((m['residentId'], m['type'], m.get('slot', {}).get('slot') if isinstance(m.get('slot'), dict) else m.get('slot')) for m in v['meals'])
            tb = sorted((m['residentId'], m['type'], m.get('slot', {}).get('slot') if isinstance(m.get('slot'), dict) else m.get('slot')) for m in B_[hhmm]['meals'])
            expect('meals', ta == tb, f'{hhmm} {ta} != {tb}')
            ba = {m['residentId']: m for m in B_[hhmm]['meals']}
            for m in v['meals']:
                b = ba.get(m['residentId']); pa, pb = m.get('position'), (b or {}).get('position')
                if not (pa and pb): continue
                dx = 3.6 if m.get('zone') == 'lounge' else 0
                expect('meals', abs(pa['x'] - pb['x'] - dx) < 2e-3 and abs(pa['y'] - pb['y']) < 2e-3 and abs(pa['z'] - pb['z']) < 2e-3, f'{hhmm} {m["residentId"]} {pb} -> {pa}')
    expect('meals', {m['type'] for m in A_['1830']['meals']} >= {'banana'}, 'banana at 18:30')
    expect('meals', A_['1000']['meals'] == [], 'no meals at 10:00')
    save()

CAMRUN = r"""async ([x, z, h]) => { const I = window.DHT.interior, p = I.player; I.jumpTo('lounge'); I.teleport(x, z, h);
  const out = { bad: 0, minY: 9, maxOverCeil: -9, frames: 0, outside: 0 };
  for (let k = 0; k < 4; k++) {           // 4 方向へ回りながら
    I.yawOffset = k * Math.PI / 2;
    for (let i = 0; i < 40; i++) { I.update(1 / 60); const c = I.camera.position; out.frames++;
      if (![c.x, c.y, c.z].every(Number.isFinite)) out.bad++;
      const zc = I.zoneAt(c.x, c.z); out.maxOverCeil = Math.max(out.maxOverCeil, c.y - zc.ceil(c.z)); out.minY = Math.min(out.minY, c.y);
      if (!(c.x > 9.12 - 0.01 && c.x < 24.72 + 0.01 && c.z > -0.01 && c.z < 4.3 + 0.01)) out.outside++; } }
  out.maxOverCeil = +out.maxOverCeil.toFixed(4); out.minY = +out.minY.toFixed(4); return out; }"""

async def part_camera(ctx, A):
    P = Page(ctx, A, 'after'); pg = await P.open('day', '1000')
    res = {}
    for label, x, z, h in [('seasonal-space-corner', 11.8, 0.25, 0.4), ('new-bay-center', 13.4, 2.2, 0), ('new-bay-port-wall', 13.4, 4.1, math.pi), ('rear-corner', 24.5, 2.6, -math.pi / 2), ('dining-aisle', 19.0, 3.35, -math.pi / 2), ('front-door', 9.4, 3.7, -math.pi / 2)]:
        r = await pg.evaluate(CAMRUN, [x, z, h]); res[label] = r
        expect('camera', r['bad'] == 0 and r['outside'] == 0 and r['maxOverCeil'] <= 0 and r['minY'] >= 0.1 - 1e-6, f'{label} {r}')
    R['camera'] = res
    R['camera']['nearFar'] = await pg.evaluate("() => [window.DHT.interior.camera.near, window.DHT.interior.camera.far]")
    await P.close(); save()

PERF = r"""async ([cam, look]) => { const I = window.DHT.interior; I.jumpTo('lounge'); I.teleport(cam[0], cam[2]); I.update(1/60);
  I._freeze = true; I.camera.position.set(...cam); I.camera.lookAt(...look); I._visKey = null; I.update(0);
  const info = I.renderer.info; let n = 0, draws = 0, tris = 0, ms = []; let last = performance.now(); const t0 = last;
  while (performance.now() - t0 < 4000) { await new Promise((r) => requestAnimationFrame(r)); const now = performance.now(); ms.push(now - last); last = now; draws += info.render.calls; tris += info.render.triangles; n++; }
  ms.sort((a, b) => a - b); I._freeze = false;
  return { frames: n, draws: Math.round(draws / n), tris: Math.round(tris / n), frameMsMedian: +ms[Math.floor(ms.length / 2)].toFixed(2), frameMsP90: +ms[Math.floor(ms.length * 0.9)].toFixed(2) }; }"""

async def part_perf(ctx, A, B):
    for tag, base, views in [('after', A, VIEWS_AFTER)] + ([('before', B, VIEWS_BEFORE)] if B else []):
        P = Page(ctx, base, tag); pg = await P.open('day', '1230')
        R['perf'][tag] = {}
        for n in ['1_overview_front_to_rear', '3_rear_to_front']:
            c, l = views[n]
            R['perf'][tag][n] = await pg.evaluate(PERF, [list(c), list(l)])
        R['perf'][tag]['sectionTris'] = await pg.evaluate("""() => { const I = window.DHT.interior, out = {};
          for (const [id, g] of Object.entries(I.sections)) { let t = 0, m = 0; g.traverse((o) => { if (o.isMesh) { m++; const gg = o.geometry; t += (gg.index ? gg.index.count : gg.attributes.position.count) / 3; } }); out[id] = { meshes: m, tris: Math.round(t) }; }
          return out; }""")
        await P.close(); save()

async def main():
    sa, A = serve(AFTER_DIR)
    sb, B = serve(BEFORE_DIR) if BEFORE_DIR else (None, None)
    try:
        async with async_playwright() as p:
            browser = await p.chromium.launch(executable_path=CHROME, args=ARGS)
            ctx = await browser.new_context(viewport={'width': 1280, 'height': 780})
            for part in PARTS:
                log('==', part)
                if part == 'visual': await part_visual(ctx, A, B)
                elif part == 'move': await part_move(ctx, A)
                elif part == 'residents': await part_residents(ctx, A, B)
                elif part == 'meals': await part_meals(ctx, A, B)
                elif part == 'camera': await part_camera(ctx, A)
                elif part == 'perf': await part_perf(ctx, A, B)
                elif part == 'runtime': pass
                save()
            await browser.close()
    finally:
        sa.shutdown(); sb and sb.shutdown()
    # runtime：全ページの console error / page error / 読めなかった資源
    for tag, v in R['runtime'].items():
        if not isinstance(v, dict) or 'errors' not in v: continue
        expect('runtime', v['errors'] == [], f'{tag} errors {v["errors"][:5]}')
        expect('runtime', v['failed'] == [], f'{tag} failed {v["failed"][:5]}')
    blob = json.dumps({k: R[k] for k in ['move', 'residents', 'meals', 'camera', 'perf']})
    R['nan'] = blob.count('NaN'); R['infinity'] = blob.count('Infinity')
    expect('runtime', R['nan'] == 0 and R['infinity'] == 0, f"NaN {R['nan']} Inf {R['infinity']}")
    save()
    log('failures:', len(R['failures']))
    for f in R['failures'][:40]: log(' ', f)

asyncio.run(main())
