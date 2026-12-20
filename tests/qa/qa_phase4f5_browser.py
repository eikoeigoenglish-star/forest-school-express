"""Phase 4F-5 browser QA: awake blink of A (cat) / Y (dog) / Rin + Sleep Polish + other residents' regression.
Usage: python3 tests/qa/qa_phase4f5_browser.py <after_url> <out_dir> [before=<before_url>] [parts=1,2,3,4,5,6,7] [chrome=/usr/bin/google-chrome]
  Residents are stepped inside the page at a fixed dt (1/30 s, synchronous, the same code path as the app:
  Train._tickResidents for walkers in a visible zone, RoomCharacter.update otherwise), so a 0.3 s blink is never missed
  even on SwiftShader. Eye state is read from the real morph weights (RoomCharacter.blinkDebug / morphTargetInfluences).
  1 = A: awake walking (06:30 Corridor) and awake idle (05:30 Room 3), 30 s each — before vs after
  2 = Y: awake walking (08:00 Corridor) and awake seated (10:30 Room 2), 30 s each — before vs after
  3 = Rin: awake (08:00 Room 1), 30 s — before vs after
  4 = sleeping (A 09:00 / Y 01:00 / Rin 01:00): eyes closed every frame + Zzz; sleep -> awake and awake -> sleep (mid-blink)
      with DHT.debug.setTime (no reload); face screenshots (open / closed / sleeping)
  5 = other residents (C / S / H / D / Sy / M): awake blink + sleeping, before vs after
  6 = runtime smoke (MAP / Train / Ship) + Journey State (TRAIN / SHIP / COMPLETE)
  7 = performance (Train Room 3, 05:30): draw calls / triangles / frame ms before vs after + blink update cost
  8 = sleeping face screenshots: A 12:30 (Room 3 OPEN) / Y 14:30 (Room 2 OPEN) in the room;
      Rin 01:00 (Room 1 is always LOCKED while she sleeps → her Group alone is shown for the photo only)
Writes <out_dir>/phase4f5_qa_results.json + screenshots. Nothing here changes production code."""
import asyncio, sys, json, os, statistics
from playwright.async_api import async_playwright

AFTER, OUT = sys.argv[1], sys.argv[2]
OPT = dict(a.split('=', 1) for a in sys.argv[3:] if '=' in a)
BEFORE = OPT.get('before')
PARTS = OPT.get('parts', '1,2,3,4,5,6,7').split(',')
CHROME = OPT.get('chrome', '/usr/bin/google-chrome')
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
os.makedirs(OUT, exist_ok=True)
PATH = f'{OUT}/phase4f5_qa_results.json'
R = json.load(open(PATH)) if os.path.exists(PATH) else {}
for k, d in [('cat', {}), ('dog', {}), ('rin', {}), ('sleep', {}), ('others', {}), ('runtime', {}), ('perf', {}), ('errors', []), ('failures', [])]:
    R.setdefault(k, d)
def save(): json.dump(R, open(PATH, 'w'), ensure_ascii=False, indent=1)
def log(*a): print(*a, flush=True)
def fail(tag, msg):
    R['failures'].append(f'{tag}: {msg}'); log('  FAIL', tag, msg)
def expect(tag, cond, msg):
    if not cond: fail(tag, msg)

async def load(ctx, base, q, tag):
    pg = await ctx.new_page()
    errs = R['errors'] if base == AFTER else []
    pg.on('pageerror', lambda e: errs.append(f'{tag}: pageerror {e}'))
    pg.on('console', lambda m: m.type == 'error' and 'Failed to load resource' not in m.text and 'ERR_' not in m.text and errs.append(f'{tag}: console {m.text}'))
    await pg.goto(base + q)
    await pg.wait_for_function("document.getElementById('loading')?.classList.contains('is-done') && window.DHT && window.DHT.journeyState", timeout=240000)
    return pg

async def enter(pg, kind, zone=None):
    await pg.evaluate(f"(async () => {{ const b = window.DHT.boarding; if (b.inRoom && b.kind !== '{kind}') await b.leave(); if (!b.inRoom) {{ b.openDialog('{kind}'); await b.board(); }} }})()")
    await pg.wait_for_function("window.DHT.boarding.state === 'room'", timeout=120000)
    await pg.wait_for_function("Object.values(window.DHT.interior.characters).every(c => !c.isPlaceholder || c.unplaced)", timeout=240000)
    if zone:
        await pg.evaluate(f"window.DHT.interior.jumpTo('{zone}')")
    await pg.wait_for_timeout(800)

# 目の閉じ具合（0 = 開いた目、1 = 閉じた目）：両目の blink と、片目の morph（左右とも）の大きい方。blinkDebug が無い baseline でも同じ式
SIM = r"""([ids, secs, dt, tick, setTimeAt]) => {
  const I = window.DHT.interior, out = {};
  const eye = (c) => {
    if (!c.__eye) {
      const ms = []; c.body.traverse(o => { if (o.morphTargetDictionary && o.morphTargetInfluences) { const d = o.morphTargetDictionary;
        const main = Object.keys(d).find(k => /^blink$/i.test(k)); if (main === undefined) return;
        const sides = Object.keys(d).filter(k => /^blink[_.\s-]?(l|r|left|right)$/i.test(k)).map(k => d[k]); ms.push({ o, main: d[main], sides }); } });
      c.__eye = ms;
    }
    let v = 0; for (const m of c.__eye) { const inf = m.o.morphTargetInfluences; const side = m.sides.length ? Math.min(...m.sides.map(k => inf[k])) : 0; v = Math.max(v, inf[m.main], side); if (!Number.isFinite(inf[m.main])) v = NaN; }
    return v;
  };
  for (const id of ids) out[id] = { n: 0, open: 0, closed: 0, nan: 0, episodes: 0, walking: 0, sleeping: 0, zzz: 0, zzzWhileAwake: 0, longestClosed: 0, maxEye: 0, _run: 0, _prev: 0, loc: null, mode: null };
  const steps = Math.round(secs / dt);
  for (let s = 0; s < steps; s++) {
    if (setTimeAt && s === setTimeAt[0]) window.DHT.debug.setTime(setTimeAt[1]);
    if (tick) I._tickResidents(dt); else for (const id of ids) I.characters[id].update(dt, false);
    for (const id of ids) {
      const c = I.characters[id], o = out[id], v = eye(c);
      o.n++; if (!Number.isFinite(v)) { o.nan++; continue; }
      o.maxEye = Math.max(o.maxEye, v);
      if (v <= 0.05) o.open++; if (v >= 0.95) o.closed++;
      if (v >= 0.5 && o._prev < 0.5) o.episodes++;
      o._run = v >= 0.5 ? o._run + 1 : 0; o.longestClosed = Math.max(o.longestClosed, o._run);
      o._prev = v;
      if (c.anim?.walking) o.walking++;
      if (c.sleepVis.on) o.sleeping++;
      const z = c.sleepVis.indicator; let drawn = z.visible; for (let p = z.parent; p && drawn; p = p.parent) if (!p.visible) drawn = false;
      if (z.visible) o.zzz++; if (z.visible && !c.sleepVis.on) o.zzzWhileAwake++;
      o.loc = c.schedule?.location ?? null; o.mode = c.blinkDebug?.mode ?? null;
    }
  }
  for (const o of Object.values(out)) { o.openFrac = +(o.open / o.n).toFixed(3); o.closedFrac = +(o.closed / o.n).toFixed(3); o.walkingFrac = +(o.walking / o.n).toFixed(3);
    o.sleepingFrac = +(o.sleeping / o.n).toFixed(3); o.zzzFrac = +(o.zzz / o.n).toFixed(3); o.longestClosedS = +(o.longestClosed * dt).toFixed(2); o.blinksPerMin = +(o.episodes * 60 / (o.n * dt)).toFixed(1);
    delete o._run; delete o._prev; }
  return out;
}"""

# 顔の写真：頭の骨の前（world の前方向 = group の回転 facing で -Z を回したもの）から。I._freeze で固定して 1 枚だけ描く
FACE = r"""([id, dist, side, force]) => { const I = window.DHT.interior, c = I.characters[id]; let head = null;
  c.body.traverse(o => { if (!head && o.isBone && /^head$/i.test(o.name)) head = o; });
  c.group.updateMatrixWorld(true); const T = window.__THREE;
  const hp = head ? head.getWorldPosition(new T.Vector3()) : c.group.getWorldPosition(new T.Vector3()).add(new T.Vector3(0, c.sleepVis.height * 0.85, 0));
  const f = c.group.rotation.y + side; const fw = new T.Vector3(-Math.sin(f), 0, -Math.cos(f));
  I._freeze = true; I.camera.position.copy(hp).addScaledVector(fw, dist).add(new T.Vector3(0, 0.03, 0)); I.camera.lookAt(hp);
  I._visKey = null; I.update(0); if (force) c.group.visible = true; I.render(); return [hp.x, hp.y, hp.z]; }"""

async def face(pg, id, name, dist=0.55, side=0.0, force=False):
    await pg.evaluate("async () => { window.__THREE ??= await import('./js/vendor/three.module.js'); }")
    await pg.evaluate(FACE, [id, dist, side, force])
    await pg.wait_for_timeout(150)
    await pg.screenshot(path=f'{OUT}/{name}.png')
    await pg.evaluate("() => { window.DHT.interior._freeze = false; }")

async def observe(b, base, which, time, zone, ids, tick, secs=30, shots=None):
    ctx = await b.new_context(viewport={'width': 960, 'height': 600})
    pg = await load(ctx, base, f'?date=2027-01-01&km=15&timeMode=day&time={time}&debug=1', f'{which} {time} {ids}')
    await enter(pg, 'train', zone)
    res = await pg.evaluate(SIM, [ids, secs, 1 / 30, tick, None])
    if shots:
        for fn in shots: await fn(pg)
    await ctx.close()
    return res

def check_awake(tag, o, walking=None, min_open=0.9):
    expect(tag, o['nan'] == 0, 'NaN')
    expect(tag, o['sleepingFrac'] == 0, 'should be awake')
    expect(tag, o['openFrac'] >= min_open, f'eyes open only {o["openFrac"]}')
    expect(tag, o['closedFrac'] <= 0.05, f'fully closed {o["closedFrac"]}')
    expect(tag, o['episodes'] >= 4, f'blinks {o["episodes"]} in 30 s')
    expect(tag, o['longestClosedS'] <= 0.5, f'closed run {o["longestClosedS"]} s')
    expect(tag, o['zzzFrac'] == 0, 'Zzz while awake')
    if walking is not None: expect(tag, (o['walkingFrac'] > 0.5) == walking, f'walking {o["walkingFrac"]}')

async def part_resident(b, key, cases):
    for name, time, zone, tick, walking, *rest in cases:
        min_open = rest[0] if rest else 0.9
        for which, base in [('before', BEFORE), ('after', AFTER)]:
            if not base: continue
            shots = None
            if which == 'after' and name in ('walk', 'room'):
                async def shots_fn(pg, key=key, name=name):
                    await face(pg, key, f'face_{key}_{name}_awake')
                shots = [shots_fn]
            res = await observe(b, base, which, time, zone, [key], tick, 30, shots)
            o = res[key]
            R[key][f'{name}_{which}'] = o
            log(key, name, which, {k: o[k] for k in ('openFrac', 'closedFrac', 'episodes', 'blinksPerMin', 'longestClosedS', 'walkingFrac', 'loc', 'mode')})
            if which == 'after': check_awake(f'{key} {name}', o, walking, min_open)
            save()

async def part1(b): await part_resident(b, 'cat', [('walk', '0630', 'corridor', True, True), ('room', '0530', 'room3', True, False, 0.8)])  # 部屋：idle の瞬き + blink clip（D と同じ構造・変更なし）
async def part2(b): await part_resident(b, 'dog', [('walk', '0800', 'corridor', True, True), ('room', '1030', 'room2', True, False)])
async def part3(b): await part_resident(b, 'rin', [('room', '0800', 'room1', True, False)])

async def part4(b):
    S = R['sleep']
    for key, t_sleep, zone, wake_from, wake_to, sleep_from, sleep_to in [x for x in [
        ('cat', '0900', 'room3', '1259', '1300', '1330', '1400'),
        ('dog', '0100', 'room2', '1459', '1500', '1200', '1400'),
        ('rin', '0100', 'room1', '0459', '0500', '0800', '0100'),
    ] if not ONLY or x[0] in ONLY.split(',')]:
        ctx = await b.new_context(viewport={'width': 960, 'height': 600})
        pg = await load(ctx, AFTER, f'?date=2027-01-01&km=15&timeMode=day&time={t_sleep}&debug=1', f'sleep {key}')
        await enter(pg, 'train', zone)
        o = (await pg.evaluate(SIM, [[key], 20, 1 / 30, False, None]))[key]
        S[f'{key}_sleeping'] = o
        tag = f'sleep {key}'
        expect(tag, o['sleepingFrac'] == 1 and o['closedFrac'] == 1, f'not closed every frame {o["closedFrac"]}')
        expect(tag, o['zzzFrac'] == 1, 'Zzz')
        expect(tag, o['nan'] == 0, 'NaN')
        await face(pg, key, f'face_{key}_sleeping', 0.7)
        # sleep → awake（reload なし）：3 s 眠ったまま → setTime → 25 s 起きる
        await pg.evaluate(f"window.DHT.debug.setTime('{wake_from}')")
        o = (await pg.evaluate(SIM, [[key], 28, 1 / 30, False, [90, wake_to]]))[key]
        dbg = await pg.evaluate(f"() => window.DHT.interior.characters['{key}'].blinkDebug")
        S[f'{key}_sleep_to_awake'] = {**o, 'after': dbg}
        tag = f'sleep->awake {key}'
        expect(tag, o['sleeping'] == 90, f'sleeping frames before setTime {o["sleeping"]}')
        expect(tag, (o['n'] - o['sleeping']) / o['n'] > 0.85, 'awake after setTime')
        expect(tag, o['episodes'] >= 4, f'blinks resumed {o["episodes"]}')  # 起きた瞬間の 1 回（閉→開）+ 再開した瞬き
        expect(tag, not dbg['sleeping'] and dbg['eyeState'] != 'closed' or dbg['blinkActive'], f'state {dbg}')
        expect(tag, o['zzzWhileAwake'] == 0, 'Zzz left after wake')
        # awake → sleeping：瞬きの途中で setTime
        await pg.evaluate(f"window.DHT.debug.setTime('{sleep_from}')")
        await pg.evaluate(SIM, [[key], 1, 1 / 30, False, None])
        mid = await pg.evaluate(f"""() => {{ const c = window.DHT.interior.characters['{key}'];
          if (c.procBlink) c.procBlink.forceBlink(); else c.body.userData.blink?.reset().play();
          for (let i = 0; i < 3; i++) c.update(1 / 30, false);
          const before = c.blinkDebug; window.DHT.debug.setTime('{sleep_to}'); const atSwitch = c.blinkDebug;
          c.update(1 / 30, false); return {{ before, atSwitch, next: c.blinkDebug }}; }}""")
        o = (await pg.evaluate(SIM, [[key], 10, 1 / 30, False, None]))[key]
        S[f'{key}_awake_to_sleep'] = {'mid': mid, 'after': o}
        tag = f'awake->sleep {key}'
        expect(tag, mid['before']['blinkActive'] and not mid['before']['sleeping'], f'not mid-blink {mid["before"]}')
        expect(tag, mid['atSwitch']['sleeping'] and mid['atSwitch']['eyeState'] == 'closed', f'not closed at switch {mid["atSwitch"]}')
        expect(tag, o['closedFrac'] == 1 and o['zzzFrac'] == 1, f'not held closed {o["closedFrac"]}')
        log('sleep', key, S[f'{key}_sleeping']['closedFrac'], 'wake blinks', S[f'{key}_sleep_to_awake']['episodes'], 'mid', mid['atSwitch']['eyeState'])
        await ctx.close()
        save()

OTHERS = [  # id, awake time, awake zone, sleeping time, sleeping zone, min open fraction
    ('monkey', '0600', 'room2', '0300', 'room2', 0.85), ('squirrel', '0800', 'room2', '0300', 'room2', 0.85), ('duck', '0530', 'room2', '1300', 'room2', 0.85),
    # D：idle の中の瞬き + blink clip（A の部屋と同じ構造）→ 半分閉じたフレームがあるので 0.8
    ('pony', '0600', 'room3', '0300', 'room3', 0.8), ('tiger', '1700', 'room3', '0900', 'room3', 0.85), ('rabbit', '0600', 'room3', '1300', 'room3', 0.85),
]
ONLY = OPT.get('only')

async def part5(b):
    O = R['others']
    for id, ta, za, ts, zs, min_open in OTHERS:
        if ONLY and id not in ONLY.split(','): continue
        for which, base in [('before', BEFORE), ('after', AFTER)]:
            if not base: continue
            a = (await observe(b, base, which, ta, za, [id], False, 30))[id]
            s = (await observe(b, base, which, ts, zs, [id], False, 10))[id]
            O[f'{id}_{which}'] = {'awake': a, 'sleeping': s}
            log('other', id, which, 'awake', {k: a[k] for k in ('openFrac', 'episodes', 'blinksPerMin', 'mode')}, 'sleep', s['closedFrac'], s['zzzFrac'])
            tag = f'other {id} {which}'
            expect(tag, a['openFrac'] >= min_open and a['closedFrac'] <= 0.05 and a['episodes'] >= 3 and a['nan'] == 0, f'awake {a["openFrac"]} {a["episodes"]}')
            expect(tag, s['closedFrac'] == 1 and s['zzzFrac'] == 1, f'sleep {s["closedFrac"]}')
            if which == 'after': expect(tag, a['mode'] == 'clip', f'mode {a["mode"]}')
            save()

NANCHK = r"""() => { const t = [...document.querySelectorAll('.panel, .room-hud, #dht-progress, #labels-layer')].map(e => e.innerText).join(' '); return { nan: /NaN|Infinity/.test(t), undef: /undefined/.test(t) }; }"""

async def part6(b):
    T = R['runtime']
    ctx = await b.new_context(viewport={'width': 1280, 'height': 760})
    before_err = len(R['errors'])
    pg = await load(ctx, AFTER, '?date=2027-01-01&km=1500&timeMode=day&time=1030', 'runtime')
    await pg.wait_for_function("!window.DHT.vehicles.playing", timeout=60000)
    T['map'] = await pg.evaluate(NANCHK); await pg.screenshot(path=f'{OUT}/smoke_map.png')
    await enter(pg, 'train'); T['train'] = await pg.evaluate(NANCHK); await pg.screenshot(path=f'{OUT}/smoke_train.png')
    await enter(pg, 'ship'); T['ship'] = await pg.evaluate(NANCHK); await pg.screenshot(path=f'{OUT}/smoke_ship.png')
    T['ship_blink'] = await pg.evaluate("() => Object.fromEntries(['cat', 'dog', 'rin'].map(id => [id, window.DHT.interior.characters[id]?.blinkDebug?.mode ?? null]))")
    await pg.evaluate("window.DHT.boarding.leave()")
    await pg.wait_for_function("window.DHT.boarding.state === 'map'", timeout=30000)
    T['map_after'] = await pg.evaluate(NANCHK)
    await ctx.close()
    for k in ('map', 'train', 'ship', 'map_after'): expect(f'runtime {k}', not T[k]['nan'] and not T[k]['undef'], f'{T[k]}')
    expect('ship blink modes', T['ship_blink'] == {'cat': 'clip', 'dog': 'procedural', 'rin': 'procedural'}, f'{T["ship_blink"]}')
    J = {}
    for want, q in [('TRAIN_JOURNEY', '?date=2027-01-01&km=1325&timeMode=day'), ('SHIP_JOURNEY', '?date=2027-01-01&km=1326&timeMode=day'), ('JOURNEY_COMPLETE', '?date=2027-01-01&km=2062&timeMode=day')]:
        ctx = await b.new_context(viewport={'width': 1280, 'height': 760})
        pg = await load(ctx, AFTER, q, f'journey {want}')
        s = await pg.evaluate("() => { const ship = document.querySelector('.mode[data-vehicle=\"ship\"]'); return { state: window.DHT.journeyStatus().currentJourneyState, shipHidden: ship.hidden || getComputedStyle(ship).display === 'none' }; }")
        J[want] = s
        expect(f'journey {want}', s['state'] == want, f'{s}')
        await ctx.close()
    expect('ship button', J['TRAIN_JOURNEY']['shipHidden'] and not J['SHIP_JOURNEY']['shipHidden'], f'{J}')
    T['journey'] = J
    T['errors'] = R['errors'][before_err:]
    log('runtime', T)
    save()

INTRUN = r"""([n]) => { const I = window.DHT.interior, info = I.renderer.info, gl = I.renderer.getContext(), px = new Uint8Array(4);
  const t0 = performance.now(); for (let i = 0; i < n; i++) { I.update(1 / 60); I.render(); } gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  return { frameMs: (performance.now() - t0) / n, draws: info.render.calls, tris: info.render.triangles }; }"""
COST = r"""() => { const I = window.DHT.interior, out = {};
  for (const id of ['cat', 'dog', 'rin']) { const c = I.characters[id]; const N = 100000;
    const f = c.procBlink ? () => c.procBlink.update(1 / 60, true) : c.eyeGuard ? () => c.eyeGuard.update() : null;
    if (!f) { out[id] = null; continue; }
    const t0 = performance.now(); for (let i = 0; i < N; i++) f(); out[id] = +(((performance.now() - t0) / N) * 1000).toFixed(3); // µs / call
  } return out; }"""

async def part7(b):
    if not BEFORE: return
    P = R['perf']
    pages = {}
    for tag, base in [('before', BEFORE), ('after', AFTER)]:
        ctx = await b.new_context(viewport={'width': 960, 'height': 600})
        pg = await load(ctx, base, '?date=2027-01-01&km=15&timeMode=day&time=0530&debug=1', f'perf {tag}')
        await enter(pg, 'train', 'room3')
        await pg.evaluate("() => { const I = window.DHT.interior; I._freeze = true; I._visKey = null; I.update(0); }")
        # 静止 snapshot（時間を進めない 1 フレーム）：draw call / 三角形（歩く住人の出入りで揺れない比較）
        P.setdefault('staticSnapshot', {})[tag] = await pg.evaluate("() => { const I = window.DHT.interior; I.update(0); I.render(); const i = I.renderer.info.render; return i.calls + ':' + i.triangles; }")
        await pg.evaluate(INTRUN, [20])
        pages[tag] = pg
    rounds = {'before': [], 'after': []}
    for r in range(5):
        for tag in (['before', 'after'] if r % 2 == 0 else ['after', 'before']):
            rounds[tag].append(await pages[tag].evaluate(INTRUN, [40]))
    for t, v in rounds.items():
        P[t] = {'frameMsMedian': round(statistics.median(x['frameMs'] for x in v), 3), 'draws': [min(x['draws'] for x in v), max(x['draws'] for x in v)], 'tris': [min(x['tris'] for x in v), max(x['tris'] for x in v)]}
    P['frameMsDeltaPct'] = round((P['after']['frameMsMedian'] - P['before']['frameMsMedian']) / P['before']['frameMsMedian'] * 100, 1)
    P['blinkUpdateCostUsPerCall'] = await pages['after'].evaluate(COST)
    for pg in pages.values(): await pg.context.close()
    log('perf', P)
    expect('perf', P['staticSnapshot']['before'] == P['staticSnapshot']['after'], f'static snapshot {P["staticSnapshot"]}')
    expect('perf', abs(P['frameMsDeltaPct']) < 10, f'{P["frameMsDeltaPct"]}')
    save()

async def part8(b):
    S = R['sleep']
    for key, t, zone, force in [('cat', '1230', 'room3', False), ('dog', '1430', 'room2', False), ('rin', '0100', None, True)]:
        ctx = await b.new_context(viewport={'width': 960, 'height': 600})
        pg = await load(ctx, AFTER, f'?date=2027-01-01&km=15&timeMode=day&time={t}&debug=1', f'sleepface {key}')
        await enter(pg, 'train', zone)
        o = (await pg.evaluate(SIM, [[key], 5, 1 / 30, False, None]))[key]
        dbg = await pg.evaluate(f"() => window.DHT.interior.characters['{key}'].blinkDebug")
        S[f'{key}_face_{t}'] = {'closedFrac': o['closedFrac'], 'zzzFrac': o['zzzFrac'], 'debug': dbg, 'forcedGroupVisibleForPhoto': force}
        expect(f'sleepface {key}', o['closedFrac'] == 1 and o['zzzFrac'] == 1 and dbg['sleeping'], f'{o["closedFrac"]} {dbg}')
        await face(pg, key, f'face_{key}_sleeping', 0.8, 0.0, force)
        await ctx.close()
        log('sleepface', key, t, o['closedFrac'], o['zzzFrac'])
    save()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=ARGS)
        for n, fn in [('1', part1), ('2', part2), ('3', part3), ('4', part4), ('5', part5), ('6', part6), ('7', part7), ('8', part8)]:
            if n in PARTS:
                log('part', n); await fn(b)
        await b.close()
    R['summary'] = {'failures': len(R['failures']), 'errors': len(R['errors'])}
    save()
    log('summary', R['summary'])

asyncio.run(main())
