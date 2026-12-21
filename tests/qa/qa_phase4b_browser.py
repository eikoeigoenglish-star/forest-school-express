"""Phase 4B browser QA: existing walk clips + waypoint patrol in Train Corridor / Ship Aft Observation Deck.
Usage: python3 tests/qa/qa_phase4b_browser.py <base_url> <out_dir> [parts=0,1,2,3,4,5,6] [chrome=/usr/bin/google-chrome] [perfTag=phase4b]
  0 = runtime clip inventory (all 9 residents: GLB loaded, clips, idle playing, walk prepared) + stride / foot-slip measurement
  1 = focus times x train/ship: movement status, Phase 4A checks (schedule == zone == actual), simulated patrol (several round trips)
      collision QA (walls / doors / rails / floor / overlap), real-time observation with fixed ?time, screenshots before / after
  2 = runtime transitions with DHT.debug.setTime (static <-> movement), vehicle switch (no carry-over), culling pause / resume
  3 = interaction while walking, stationary fallback interaction, animation ownership (weights / single mixer update path)
  4 = mobile smoke (portrait / landscape)
  5 = performance (FPS / draws / tris / active mixers / moving residents / movement update ms)
  6 = evidence screenshots before / after (6 s of the real update path) + position log"""
import asyncio, sys, json, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.async_api import async_playwright
import qa_phase4a_browser as A

BASE, OUT = sys.argv[1], sys.argv[2]
OPT = dict(a.split('=', 1) for a in sys.argv[3:] if '=' in a)
PARTS = OPT.get('parts', '0,1,2,3,4,5').split(',')
CHROME = OPT.get('chrome', '/usr/bin/google-chrome')
ARGS = A.ARGS
FOCUS = ['0530', '0830', '1530', '1730', '2230', '0230']
SHOTS = {'0530', '0830', '1530', '2230'}
os.makedirs(OUT, exist_ok=True)
PATH = f'{OUT}/phase4b_qa_results.json'
R = json.load(open(PATH)) if os.path.exists(PATH) else {}
for k, d in [('inventory', {}), ('stride', {}), ('focus', {}), ('transitions', {}), ('interaction', {}), ('ownership', {}), ('mobile', {}), ('perf', {}), ('mismatches', []), ('errors', [])]:
    R.setdefault(k, d)
def save(): json.dump(R, open(PATH, 'w'), ensure_ascii=False, indent=1)
def log(*a): print(*a, flush=True)
MOVE_LOC = {'train': 'Corridor', 'ship': 'Aft Observation Deck'}
MOVE_ZONE = {'train': 'corridor', 'ship': 'aft'}

async def load(ctx, q):
    pg = await A.load(ctx, q)
    pg.on('pageerror', lambda e: R['errors'].append(f'{q}: {e}'))
    pg.on('console', lambda m: m.type == 'error' and 'Failed to load resource' not in m.text and R['errors'].append(f'{q}: console {m.text}'))  # 外部 CDN（sandbox で遮断）は除く
    await pg.evaluate("""async () => { try { const m = await import('./js/interior/residentmovement.js'); window.__MV = m; const a = await import('./js/interior/data/residentanimations.js'); window.__ANIM = a.RESIDENT_ANIMATIONS; } catch { /* Phase 4A の比較用ビルド */ } }""")
    return pg

# ---------------------------------------------------------------- part 0
INV_JS = r"""() => { const I = window.DHT.interior, out = {};
  for (const [id, c] of Object.entries(I.characters)) {
    const a = c.anim, reg = window.__ANIM[id];
    out[id] = { placeholder: c.isPlaceholder, loaded: !c.isPlaceholder, clips: Object.keys(c.clips ?? {}), registryClips: reg.clips.map(x => x.name),
      clipsMatch: JSON.stringify(Object.keys(c.clips ?? {})) === JSON.stringify(reg.clips.map(x => x.name)),
      playing: a ? a.mixer._actions.filter(x => x.isRunning() && x.getEffectiveWeight() > 0.01).map(x => x.getClip().name) : [],
      idle: a?.idleClip ?? null, registryIdle: reg.idle, walk: reg.walk, mixer: !!a, durations: Object.fromEntries(Object.values(c.clips ?? {}).map(k => [k.name, +k.duration.toFixed(4)])) };
  }
  return out; }"""

STRIDE_JS = r"""async (ids) => {
  const THREE = window.__THREE; const I = window.DHT.interior; const out = {};
  for (const id of ids) {
    const c = I.characters[id]; const walk = c.clips?.Walk; if (!walk) { out[id] = null; continue; }
    const holder = c.body, root = c.anim.root, tmp = new THREE.AnimationMixer(root), act = tmp.clipAction(walk); act.play();
    const feet = ['HindToe.L','HindToe.R','FrontPaw.L','FrontPaw.R','Toes_L','Toes_R'].map(n => [n, root.getObjectByName(n) ?? root.getObjectByName(n.replace('.', ''))]).filter(x => x[1]);
    const N = 60, T = walk.duration, inv = new THREE.Matrix4(); const rows = [];
    for (let k = 0; k <= N; k++) { tmp.setTime(T * k / N); holder.updateMatrixWorld(true); inv.copy(holder.matrixWorld).invert();
      rows.push(feet.map(([n, o]) => o.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv))); }
    act.stop(); tmp.uncacheRoot(root); c.anim.mixer.update(0);
    const speeds = {};
    feet.forEach(([n], f) => { const ys = rows.map(r => r[f].y), fmin = Math.min(...ys); const v = [];
      for (let k = 0; k < N; k++) if (ys[k] < fmin + 0.015 && ys[k + 1] < fmin + 0.015) v.push((rows[k + 1][f].z - rows[k][f].z) / (T / N));
      v.sort((a, b) => a - b); speeds[n] = { stanceFrames: v.length, stanceSpeed: v.length ? +v[v.length >> 1].toFixed(4) : null, strideZ: +(Math.max(...rows.map(r => r[f].z)) - Math.min(...rows.map(r => r[f].z))).toFixed(4), lift: +(Math.max(...ys) - fmin).toFixed(4) }; });
    out[id] = { duration: T, feet: speeds };
  }
  return out; }"""

async def part0(b):
    ctx = await b.new_context(viewport={'width': 1100, 'height': 700})
    pg = await load(ctx, '?debug=1&time=0530')
    for kind in ['train', 'ship']:
        await A.enter(pg, kind)
        inv = await pg.evaluate(INV_JS)
        e = []
        for id, v in inv.items():
            if not v['loaded']: e.append(f'{kind} {id} GLB not loaded')
            if not v['clipsMatch']: e.append(f'{kind} {id} clip list differs from registry {v["clips"]} vs {v["registryClips"]}')
            # 仔馬は v14 から idle を首・頭・耳だけに絞った派生 clip（quadpose.js filterIdle → 'idle-upper'）を再生している（Phase 4B の変更ではない）
            if v['idle'] != v['registryIdle'] and v['idle'] != f"{v['registryIdle']}-upper": e.append(f'{kind} {id} idle {v["idle"]} != registry {v["registryIdle"]}')
        R['inventory'][kind] = {'residents': inv, 'errors': e, 'residentMissing': 9 - len(inv), 'glbLoadFailure': sum(1 for v in inv.values() if not v['loaded']), 'clipInventoryFailure': sum(1 for v in inv.values() if not v['clipsMatch'])}
        R['mismatches'] += e
        log(kind, 'inventory errors', e)
        if kind == 'train':
            st = await pg.evaluate(STRIDE_JS, ['squirrel', 'dog', 'monkey', 'duck'])
            R['stride'] = st
            log('stride', json.dumps(st)[:600])
        await A.leave(pg)
    save(); await ctx.close()

# ---------------------------------------------------------------- part 1
# 歩いている住人を、実際の経路（mover.update → _tickResidents）で dt ずつ進めて、衝突・床・重なり・teleport を調べる
SIM_JS = r"""({ seconds, dt, every }) => { const THREE = window.__THREE, I = window.DHT.interior, M = I.mover;
  const walkers = [...M.patrols.keys()]; const out = { walkers, steps: 0, samples: 0, maxStep: 0, issues: [], tracks: {}, turns: {}, ends: {}, zones: {}, footSlip: {}, minDistOthers: {} };
  if (!walkers.length) return out;
  // 歩いている住人を描く（見える区画）状態に：プレイヤーを movement zone に
  const own = new Set(Object.values(I.characters).flatMap(c => c.colliders.map(q => q.col)));
  const statics = Object.values(I.characters).filter(c => !walkers.includes(c.id) && c.group.visible && !c.isPlaceholder).map(c => ({ id: c.id, zone: c.roomId, box: new THREE.Box3().setFromObject(c.body, true) }));
  const prev = {}; for (const id of walkers) { const g = I.characters[id].group; prev[id] = g.position.clone(); out.tracks[id] = []; out.turns[id] = 0; out.ends[id] = new Set(); out.zones[id] = new Set(); out.minDistOthers[id] = Infinity; }
  const feetOf = (c) => ['HindToe.L','HindToe.R','FrontPaw.L','FrontPaw.R','Toes_L','Toes_R'].map(n => c.anim.root.getObjectByName(n) ?? c.anim.root.getObjectByName(n.replace('.', ''))).filter(Boolean);
  const feet = Object.fromEntries(walkers.map(id => [id, feetOf(I.characters[id])])); const footPrev = {}; const slips = Object.fromEntries(walkers.map(id => [id, []]));
  const N = Math.round(seconds / dt);
  for (let k = 0; k < N; k++) {
    I._tickResidents(dt); out.steps++;
    for (const id of walkers) {
      const c = I.characters[id], p = c.group.position, st = M.patrols.get(id)?.state;
      if (!st) { out.issues.push(`${id} patrol vanished at step ${k}`); continue; }
      const d = p.distanceTo(prev[id]); out.maxStep = Math.max(out.maxStep, d);
      if (d > M.patrols.get(id).speed * dt * 1.01 + 1e-6) out.issues.push(`${id} teleport ${d.toFixed(3)} at ${k}`);
      prev[id].copy(p);
      if (st.turning) out.turns[id]++; if (st.dir !== (out.lastDir ??= {})[id]) { out.reversals = out.reversals ?? {}; out.reversals[id] = (out.reversals[id] ?? -1) + 1; out.lastDir[id] = st.dir; }
      if (st.s <= 1e-6) out.ends[id].add('start'); if (st.s >= M.patrols.get(id).L - 1e-6) out.ends[id].add('end');
      if (c.roomId !== window.DHT.placementZones[I.kind][window.__MV.MOVEMENT_LOCATIONS[I.kind]]) out.issues.push(`${id} zone ownership ${c.roomId}`);
      // 接地している足の床の上での滑り（world の水平速度）
      c.group.updateMatrixWorld(true);
      const fw = feet[id].map(o => o.getWorldPosition(new THREE.Vector3()));
      if (footPrev[id]) fw.forEach((w, i) => { const lowest = Math.min(...fw.map(q => q.y)); if (w.y < lowest + 0.006 && !st.turning) slips[id].push(Math.hypot(w.x - footPrev[id][i].x, w.z - footPrev[id][i].z) / dt); });
      footPrev[id] = fw;
    }
    if (k % every) continue;
    out.samples++;
    const boxes = {};
    for (const id of walkers) {
      const c = I.characters[id]; const box = new THREE.Box3().setFromObject(c.body, true); boxes[id] = box;
      const pos = c.group.position; out.tracks[id].push([+pos.x.toFixed(3), +pos.z.toFixed(3), +c.group.rotation.y.toFixed(3), M.patrols.get(id).state.s.toFixed(2)]);
      out.zones[id].add(I.zoneAt(pos.x, pos.z).id);
      if (Math.abs(box.min.y) > 0.035) out.issues.push(`${id} floor ${box.min.y.toFixed(3)} at ${pos.x.toFixed(2)},${pos.z.toFixed(2)}`);
      for (const col of I.colliders) { if (own.has(col)) continue;
        const ox = Math.min(box.max.x, col.max.x) - Math.max(box.min.x, col.min.x), oz = Math.min(box.max.z, col.max.z) - Math.max(box.min.z, col.min.z), oy = Math.min(box.max.y, col.max.y) - Math.max(box.min.y, col.min.y);
        if (ox > 0.01 && oz > 0.01 && oy > 0) out.issues.push(`${id} hits ${col.name} (${Math.min(ox, oz).toFixed(3)}) at ${pos.x.toFixed(2)},${pos.z.toFixed(2)}`); }
      for (const s of statics) { if (s.zone !== c.roomId) continue;
        const ox = Math.min(box.max.x, s.box.max.x) - Math.max(box.min.x, s.box.min.x), oz = Math.min(box.max.z, s.box.max.z) - Math.max(box.min.z, s.box.min.z);
        const dd = Math.hypot((box.min.x + box.max.x) / 2 - (s.box.min.x + s.box.max.x) / 2, (box.min.z + box.max.z) / 2 - (s.box.min.z + s.box.max.z) / 2);
        out.minDistOthers[id] = Math.min(out.minDistOthers[id], dd);
        if (ox > 0.02 && oz > 0.02) out.issues.push(`${id} overlaps ${s.id} (${ox.toFixed(2)}x${oz.toFixed(2)})`); }
    }
    for (let i = 0; i < walkers.length; i++) for (let j = i + 1; j < walkers.length; j++) { const a = boxes[walkers[i]], bb = boxes[walkers[j]];
      if (Math.min(a.max.x, bb.max.x) - Math.max(a.min.x, bb.min.x) > 0.02 && Math.min(a.max.z, bb.max.z) - Math.max(a.min.z, bb.min.z) > 0.02) out.issues.push(`${walkers[i]} overlaps walker ${walkers[j]}`); }
  }
  for (const id of walkers) { out.ends[id] = [...out.ends[id]]; out.zones[id] = [...out.zones[id]]; const v = slips[id].sort((a, b) => a - b);
    out.footSlip[id] = { n: v.length, median: v.length ? +v[v.length >> 1].toFixed(3) : null, p75: v.length ? +v[Math.floor(v.length * 0.75)].toFixed(3) : null, speed: M.patrols.get(id).speed }; out.minDistOthers[id] = +out.minDistOthers[id].toFixed(3); }
  out.issues = [...new Set(out.issues)].slice(0, 40);
  return out; }"""

STATUS_JS = r"""() => { const I = window.DHT.interior; const snap = I.residentPlacementSnapshot(); const m = window.DHT.schedule.getScheduleTime().minutesOfDay;
  return snap.map(p => { const s = window.DHT.residents.getResidentState(p.id, m, I.kind); const c = I.characters[p.id], a = c.anim;
    return { id: p.id, code: p.code, schedule: s.location, zone: p.roomId, actualZone: p.actualZone, movement: p.movement?.movement ?? null, reason: p.movement?.reason ?? null, clip: p.clip, waypoint: p.movement?.waypoint ?? null,
      walking: !!a?.walking, walkWeight: a?.walk ? +(a.walk.isRunning() ? a.walk.getEffectiveWeight() : 0).toFixed(3) : null, idleWeight: a ? +(a.idle.isRunning() ? a.idle.getEffectiveWeight() : 0).toFixed(3) : null,
      pos: p.pos, visible: p.visible, moving: !!c.moving }; }); }"""

def check_status(tag, kind, st, settled=True):
    e = []
    for r in st:
        inzone = r['schedule'] == MOVE_LOC[kind]
        reg_walk = r['id'] in ('squirrel', 'dog', 'monkey', 'duck')
        if r['zone'] != r['actualZone']: e.append(f'{tag} {r["code"]} zone {r["zone"]} actual {r["actualZone"]}')
        if inzone and reg_walk:
            if r['movement'] != 'patrol': e.append(f'{tag} {r["code"]} should patrol: {r["movement"]} {r["reason"]}')
            if settled and (r['walkWeight'] < 0.99 or r['idleWeight'] > 0.01): e.append(f'{tag} {r["code"]} weights walk {r["walkWeight"]} idle {r["idleWeight"]}')
        elif inzone:
            if r['movement'] != 'stationary' or r['reason'] != 'no usable walk clip': e.append(f'{tag} {r["code"]} should be stationary fallback: {r["movement"]} {r["reason"]}')
            if r['moving']: e.append(f'{tag} {r["code"]} moving without walk')
        else:
            if r['movement'] not in ('static', None) or r['moving']: e.append(f'{tag} {r["code"]} outside movement zone but {r["movement"]}')
            if settled and r['walkWeight'] not in (None, 0.0): e.append(f'{tag} {r["code"]} walk weight {r["walkWeight"]} in static zone')
        if r['movement'] == 'unknown' or (inzone and r['movement'] is None): e.append(f'{tag} {r["code"]} unknown movement state')
    return e

SHOTCAM = {'train': dict(player=(-7.4, 3.75), cam=[-7.7, 1.9, 3.75, 8.0, 0.15, 3.6]), 'ship': dict(player=(19.3, 9.0), cam=[19.7, 3.0, 9.35, 16.7, 0.1, 3.4])}
SHOTCAM_E = {'train': dict(player=(8.6, 3.75), cam=[8.75, 1.9, 3.8, -4.0, 0.1, 3.45])}

async def shot(pg, kind, path, sel=None, cams=SHOTCAM):
    c = cams[kind]
    await pg.evaluate("""([p, cam]) => { const I = window.DHT.interior; I._freeze = false; I.teleport(p[0], p[1]); I.update(0.016);
      I._freeze = true; I.camera.position.set(cam[0], cam[1], cam[2]); I.camera.lookAt(cam[3], cam[4], cam[5]); I._visKey = null; I.update(0.016); }""", [c['player'], c['cam']])
    if sel: await pg.evaluate(f"window.DHT.scheduleDebug.select('{sel}')")
    await pg.evaluate("window.DHT.scheduleDebug.update()")
    await pg.wait_for_timeout(600)
    await pg.screenshot(path=path)

async def part1(b):
    for kind in ['train', 'ship']:
        ctx = await b.new_context(viewport={'width': 1280, 'height': 800})
        pg = await load(ctx, f'?debug=1&time=0530&timeMode=day')
        await A.enter(pg, kind)
        await pg.evaluate("window.DHT.debug.placementMarkers(true)")
        for t in FOCUS:
            await pg.evaluate(f"window.DHT.debug.setTime('{t}')")
            await pg.evaluate(f"window.DHT.interior.jumpTo('{MOVE_ZONE[kind]}')")
            await pg.wait_for_timeout(500)
            ev = await pg.evaluate(A.EVAL_JS, {})
            e = A.check_eval(f'{kind} {t}', ev)
            st = await pg.evaluate(STATUS_JS)
            e += check_status(f'{kind} {t}', kind, st)
            sel = next((r['id'] for r in st if r['movement'] == 'patrol'), next((r['id'] for r in st if r['movement'] == 'stationary'), None))
            # 実時間の観察（?time= 固定のまま 12 秒。通常の描画ループ）
            p0 = await pg.evaluate("() => Object.fromEntries([...window.DHT.interior.mover.patrols.keys()].map(id => [id, window.DHT.interior.characters[id].group.position.toArray()]))")
            stat0 = await pg.evaluate("() => Object.fromEntries(Object.values(window.DHT.interior.characters).map(c => [c.id, c.group.position.toArray()]))")
            if t in SHOTS: await shot(pg, kind, f'{OUT}/{kind}_{t}_{MOVE_ZONE[kind]}_before.png', sel)
            await pg.evaluate("window.DHT.interior._freeze = false")
            await pg.wait_for_timeout(12000)
            p1 = await pg.evaluate("() => Object.fromEntries([...window.DHT.interior.mover.patrols.keys()].map(id => [id, window.DHT.interior.characters[id].group.position.toArray()]))")
            stat1 = await pg.evaluate("() => Object.fromEntries(Object.values(window.DHT.interior.characters).map(c => [c.id, c.group.position.toArray()]))")
            realtime = {id: {'t0': p0[id], 't12s': p1.get(id), 'moved': round(math.dist(p0[id], p1[id]), 4) if id in p1 else None} for id in p0}
            for id, v in realtime.items():
                if not v['moved'] or v['moved'] < 0.003: e.append(f'{kind} {t} {id} did not move in 12 s real time: {v}')
            for id in stat0:
                if id not in p0 and math.dist(stat0[id], stat1[id]) > 1e-6: e.append(f'{kind} {t} non-walker {id} moved {stat0[id]} -> {stat1[id]}')
            # 歩いている住人を数往復（実際の update 経路を dt = 0.05 で進める）
            sim = await pg.evaluate(SIM_JS, {'seconds': 660 if kind == 'train' else 640, 'dt': 0.05, 'every': 10})  # リスでも 3 往復（14.1 m × 6 ÷ 0.134 m/s）
            e += [f'{kind} {t} sim {x}' for x in sim['issues']]
            for id in sim['walkers']:
                if set(sim['ends'][id]) != {'start', 'end'}: e.append(f'{kind} {t} {id} did not reach both route ends {sim["ends"][id]}')
                if sim['zones'][id] != [MOVE_ZONE[kind]]: e.append(f'{kind} {t} {id} left movement zone {sim["zones"][id]}')
            st2 = await pg.evaluate(STATUS_JS)
            e += check_status(f'{kind} {t} after sim', kind, st2)
            if t in SHOTS:
                await shot(pg, kind, f'{OUT}/{kind}_{t}_{MOVE_ZONE[kind]}_after.png', sel)
                if kind == 'train': await shot(pg, kind, f'{OUT}/{kind}_{t}_{MOVE_ZONE[kind]}_east.png', sel, SHOTCAM_E)
                await pg.evaluate("window.DHT.interior._freeze = false")
            R['focus'][f'{kind}_{t}'] = {'status': st, 'statusAfterSim': st2, 'realtime12s': realtime, 'sim': {k: v for k, v in sim.items() if k != 'tracks'}, 'track': {id: tr[::3] for id, tr in sim['tracks'].items()}, 'errors': e}
            R['mismatches'] += e
            log(kind, t, 'walk', sim['walkers'], 'stationary', [r['code'] for r in st if r['movement'] == 'stationary'], 'rt', {k: v['moved'] for k, v in realtime.items()}, 'slip', sim['footSlip'], 'errors', len(e))
            for x in e[:6]: log('   ', x)
            save()
        await ctx.close()

# ---------------------------------------------------------------- part 2
async def part2(b):
    ctx = await b.new_context(viewport={'width': 1280, 'height': 800})
    pg = await load(ctx, '?debug=1&time=0459')
    res = {}
    for kind in ['train', 'ship']:
        await A.enter(pg, kind)
        steps = []
        for t, expect in [('0459', {}), ('0500', {'squirrel': 'patrol', 'cat': 'stationary', 'rabbit': 'stationary'}), ('0559', {'squirrel': 'patrol'}), ('0600', {'squirrel': 'static'}),
                          ('0659', {'dog': 'static'}), ('0700', {'dog': 'patrol'}), ('0959', {'dog': 'patrol'}), ('1000', {'dog': 'static'}), ('1500', {'squirrel': 'patrol'}), ('1700', {'squirrel': 'static'})]:
            await pg.evaluate(f"window.DHT.debug.setTime('{t}')")
            st = await pg.evaluate(STATUS_JS)
            e = check_status(f'{kind} setTime {t}', kind, st, settled=False)
            for id, mv in expect.items():
                r = next(x for x in st if x['id'] == id)
                if r['movement'] != mv: e.append(f'{kind} {t} {id} expected {mv} got {r["movement"]}')
            # 少し進めて（0.6 s）クロスフェードが終わった状態も確認
            await pg.evaluate("() => { const I = window.DHT.interior; I.jumpTo(I.kind === 'ship' ? 'aft' : 'corridor'); for (let i = 0; i < 12; i++) I._tickResidents(0.05); }")
            st2 = await pg.evaluate(STATUS_JS)
            e += check_status(f'{kind} setTime {t} +0.6s', kind, st2)
            ev = await pg.evaluate(A.EVAL_JS, {})
            e += A.check_eval(f'{kind} setTime {t}', ev)
            # static へ戻った住人は Phase 4A の置き場所・dialogue も今の schedule
            back = await pg.evaluate("""() => { const I = window.DHT.interior, m = window.DHT.schedule.getScheduleTime().minutesOfDay; return Object.values(I.characters).filter(c => !c.moving).map(c => { const s = window.DHT.residents.getResidentState(c.id, m, I.kind);
                return { id: c.id, dialogueOk: (c.schedule?.dialogue ?? null) === (s.dialogue ?? null), atPlacement: !I.mover.patrols.has(c.id) }; }); }""")
            e += [f'{kind} {t} {x["id"]} dialogue/placement' for x in back if not (x['dialogueOk'] and x['atPlacement'])]
            steps.append({'time': t, 'status': {r['code']: [r['schedule'], r['movement'], r['clip'], r['walkWeight']] for r in st2}, 'errors': e})
            R['mismatches'] += e
            log(kind, t, {r['code']: r['movement'] for r in st2 if r['movement'] != 'static'}, len(e))
        # culling：プレイヤーが movement zone の外（扉を閉めたラウンジ / 個室）→ 歩いている住人は描かれず、進み具合も止まる → 戻ると続きから
        await pg.evaluate("window.DHT.debug.setTime('1530')")
        cul = await pg.evaluate("""() => { const I = window.DHT.interior, M = I.mover, id = 'squirrel';
          I.jumpTo(I.kind === 'ship' ? 'aft' : 'corridor'); for (let i = 0; i < 40; i++) I.update(0.05);
          const p = M.patrols.get(id); const s0 = p.state.s;
          I.jumpTo(I.kind === 'ship' ? 'corridor' : 'lounge'); const d = I.doorById['lounge-door']; d.target = 0; d.open = 0; I._applyDoor(d);
          I._visKey = null; for (let i = 0; i < 60; i++) I.update(0.05);
          const hidden = !I.characters[id].group.visible, s1 = p.state.s, upd = M.updatedCount;
          I.jumpTo(I.kind === 'ship' ? 'aft' : 'corridor'); for (let i = 0; i < 20; i++) I.update(0.05);
          return { door: d?.id ?? null, hidden, s0: +s0.toFixed(4), sWhileCulled: +s1.toFixed(4), updatedWhileCulled: upd, sAfterReturn: +p.state.s.toFixed(4), visibleAfter: I.characters[id].group.visible, continued: Math.abs(p.state.s - s1) > 0.01 && Math.abs(p.state.s - s1) < 0.5 }; }""")
        e = []
        if not cul['hidden'] or cul['sWhileCulled'] != cul['s0'] and abs(cul['sWhileCulled'] - cul['s0']) > 0.3: e.append(f'{kind} culling {cul}')
        if cul['updatedWhileCulled'] != 0 or not cul['continued'] or not cul['visibleAfter']: e.append(f'{kind} culling resume {cul}')
        R['mismatches'] += e
        res[kind] = {'steps': steps, 'culling': cul, 'cullingErrors': e}
        log(kind, 'culling', cul, e)
        await A.leave(pg)
    # 乗り物の切り替え：列車で歩いた進み具合を船へ持ち越さない（船は船の経路・Phase 4A の船の置き場所を投影した点から）
    #   船の室内を初めて作るページで確かめる（同じページで船に乗ったことがあると、船自身の進み具合から再開するのが正しい動き）
    await ctx.close()
    ctx = await b.new_context(viewport={'width': 1280, 'height': 800})
    pg = await load(ctx, '?debug=1&time=0530')
    await A.enter(pg, 'train')
    tr = await pg.evaluate("() => { const I = window.DHT.interior; I.jumpTo('corridor'); for (let i = 0; i < 400; i++) I._tickResidents(0.05); const p = I.mover.patrols.get('squirrel'); return { s: p.state.s, dir: p.state.dir, pos: I.characters.squirrel.group.position.toArray(), route: p.pts }; }")
    await A.leave(pg)
    await A.enter(pg, 'ship')
    sh = await pg.evaluate("""() => { const I = window.DHT.interior, M = window.__MV, p = I.mover.patrols.get('squirrel'); const anchor = (window.__PL ?? null);
      return { s: p.state.s, pos: I.characters.squirrel.group.position.toArray(), route: p.pts, zone: I.characters.squirrel.roomId, shipRoute: JSON.stringify(p.pts) === JSON.stringify(M.MOVEMENT_ROUTES.ship.squirrel) }; }""")
    exp = await pg.evaluate("""async () => { const P = await import('./js/interior/residentplacement.js'), M = window.__MV; const a = P.RESIDENT_PLACEMENTS.ship['Aft Observation Deck'].squirrel; return M.projectOnRoute(M.MOVEMENT_ROUTES.ship.squirrel, a.x, a.z); }""")
    e = []
    if not sh['shipRoute'] or sh['zone'] != 'aft' or abs(sh['s'] - exp) > 0.5: e.append(f'vehicle switch carry-over: train {tr["s"]} ship {sh} expected s {exp}')
    res['switch'] = {'train': {k: tr[k] for k in ('s', 'dir', 'pos')}, 'ship': {k: sh[k] for k in ('s', 'pos', 'zone', 'shipRoute')}, 'expectedShipStartS': exp, 'errors': e}
    R['mismatches'] += e
    log('switch', res['switch'])
    await A.leave(pg)
    R['transitions'] = res
    save(); await ctx.close()

# ---------------------------------------------------------------- part 3
TALK_JS = r"""(id) => { const I = window.DHT.interior, c = I.characters[id];
  I.jumpTo(I.kind === 'ship' ? 'aft' : 'corridor'); for (let i = 0; i < 10; i++) I._tickResidents(0.05);
  const a = c.target.anchor.clone(); const g = c.group.position.clone();
  const anchorFollows = Math.hypot(a.x - (c.seat.x - Math.sin(c.facing) * (c.def.talkAhead ?? 0)), a.z - (c.seat.z - Math.cos(c.facing) * (c.def.talkAhead ?? 0))) < 1e-6 && Math.hypot(g.x - c.seat.x, g.z - c.seat.z) < 1e-6;
  let best = null;
  for (let k = 0; k < 48 && !best; k++) { const ang = k / 48 * Math.PI * 2; for (const d of [0.45, 0.6, 0.75]) { const x = a.x + Math.cos(ang) * d, z = a.z + Math.sin(ang) * d;
    if (I.colliders.some(q => q.enabled && q.block && x > q.min.x - 0.15 && x < q.max.x + 0.15 && z > q.min.z - 0.15 && z < q.max.z + 0.15)) continue;
    if (I.zoneAt(x, z).id !== c.roomId) continue;
    I.teleport(x, z); I._tickResidents(0.0); I.update(0.0); const t = I._nearestTarget(); if (t?.char === c) { best = [x, z]; break; } } }
  if (!best) return { id, reachable: false, anchorFollows };
  I._interact(); const m = window.DHT.schedule.getScheduleTime().minutesOfDay, s = window.DHT.residents.getResidentState(id, m, I.kind);
  const r = { id, reachable: true, anchorFollows, talkOpen: !!I.talk, text: I.$talkText.textContent, expected: s.dialogue, match: I.$talkText.textContent === s.dialogue, moving: !!c.moving };
  // 会話中も歩き続ける（進む方向を向いたまま）。数フレーム後も会話の枠は開いたまま・相手は同じ
  const s0 = I.mover.patrols.get(id)?.state.s; for (let i = 0; i < 10; i++) I._tickResidents(0.05);
  r.keepsWalkingWhileTalking = c.moving ? Math.abs((I.mover.patrols.get(id)?.state.s ?? 0) - s0) > 0.001 : null; r.talkStillOpen = I.talk?.ch === c;
  I._closeTalk(); return r; }"""

OWN_JS = r"""async () => { const I = window.DHT.interior; I.jumpTo(I.kind === 'ship' ? 'aft' : 'corridor');
  // mixer の update 回数を数える（1 フレームに 1 回 = 既存の RoomCharacter.update の経路だけ）
  const counts = {}; const restore = [];
  for (const c of Object.values(I.characters)) { const m = c.anim?.mixer; if (!m) continue; counts[c.id] = 0; const orig = m.update.bind(m); m.update = (dt) => { counts[c.id]++; return orig(dt); }; restore.push(() => { m.update = orig; }); }
  const frames0 = I.stats.frames; const N = 20; for (let i = 0; i < N; i++) I.update(0.05);
  restore.forEach(f => f());
  const visible = Object.values(I.characters).filter(c => c.group.visible).map(c => c.id);
  const weights = Object.fromEntries(Object.values(I.characters).filter(c => c.anim).map(c => [c.id, c.anim.mixer._actions.filter(a => a.isRunning() && a.getEffectiveWeight() > 0.001 && !/blink/i.test(a.getClip().name)).map(a => [a.getClip().name, +a.getEffectiveWeight().toFixed(3), +a.timeScale.toFixed(3)])]));
  const mixersPerChar = Object.fromEntries(Object.values(I.characters).filter(c => c.anim).map(c => [c.id, c.body.userData.mixer === c.anim.mixer]));
  return { frames: N, updateCounts: counts, visible, weights, mixersPerChar, newClipsCreated: Object.values(I.characters).some(c => c.anim && c.anim.mixer._actions.some(a => !Object.values(c.clips).includes(a.getClip()) && !/-upper$/.test(a.getClip().name))) }; }"""

async def part3(b):
    ctx = await b.new_context(viewport={'width': 1280, 'height': 800})
    pg = await load(ctx, '?debug=1&time=0530')
    res = {}
    for kind in ['train', 'ship']:
        await A.enter(pg, kind)
        r = {}
        e = []
        for t, ids in [('0530', ['squirrel', 'cat', 'rabbit']), ('0830', ['dog', 'pony'])]:
            await pg.evaluate(f"window.DHT.debug.setTime('{t}')")
            for id in ids:
                x = await pg.evaluate(TALK_JS, id)
                r[f'{t}_{id}'] = x
                if not x.get('reachable') or not x.get('match') or not x.get('anchorFollows'): e.append(f'{kind} {t} talk {id} {x}')
                if x.get('moving') and (not x.get('keepsWalkingWhileTalking') or not x.get('talkStillOpen')): e.append(f'{kind} {t} talk while walking {id} {x}')
                if id in ('cat', 'rabbit', 'pony') and x.get('moving'): e.append(f'{kind} {t} {id} stationary fallback moving')
            own = await pg.evaluate(OWN_JS)
            for id in own['visible']:
                if id in own['updateCounts'] and own['updateCounts'][id] != own['frames']: e.append(f'{kind} {t} {id} mixer updated {own["updateCounts"][id]} times in {own["frames"]} frames')
            for id, ws in own['weights'].items():
                tot = sum(w for _, w, _ in ws)
                if len([1 for _, w, _ in ws if w > 0.99]) > 1 or tot > 1.01: e.append(f'{kind} {t} {id} two actions at full weight {ws}')
            if own['newClipsCreated']: e.append(f'{kind} {t} new AnimationClip created')
            res.setdefault('ownership', {})[f'{kind}_{t}'] = own
        await pg.screenshot(path=f'{OUT}/{kind}_0830_talk_walking.png')
        res[kind] = {'talk': r, 'errors': e}
        R['mismatches'] += e
        log(kind, 'interaction', {k: (v.get('match'), v.get('moving'), v.get('keepsWalkingWhileTalking')) for k, v in r.items()}, e)
        await A.leave(pg)
    R['interaction'] = res
    save(); await ctx.close()

# ---------------------------------------------------------------- part 4
async def part4(b):
    res = {}
    for name, vp in [('portrait', {'width': 390, 'height': 844}), ('landscape', {'width': 844, 'height': 390})]:
        ctx = await b.new_context(viewport=vp, is_mobile=True, has_touch=True, device_scale_factor=2)
        pg = await load(ctx, '?debug=1&time=0830')
        await A.enter(pg, 'ship')
        e = []
        if await pg.query_selector('[data-room1="zone-btn"]'): await pg.tap('[data-room1="zone-btn"]')
        await pg.wait_for_timeout(300)
        btn = await pg.query_selector('[data-room1="zone-menu"] [data-zone="aft"]')
        if btn: await btn.tap()
        await pg.wait_for_timeout(1500)
        st = await pg.evaluate(STATUS_JS)
        e += check_status(f'mobile {name}', 'ship', st)
        p0 = await pg.evaluate("() => window.DHT.interior.characters.dog.group.position.toArray()")
        await pg.wait_for_timeout(8000)
        p1 = await pg.evaluate("() => window.DHT.interior.characters.dog.group.position.toArray()")
        info = await pg.evaluate("() => { const I = window.DHT.interior; return { zone: I.zone.id, touchUI: !!I.touchUI, room4Disabled: document.querySelector('[data-room1=zone-menu] [data-zone=room4]')?.disabled ?? null }; }")
        if info['zone'] != 'aft' or math.dist(p0, p1) < 0.002: e.append(f'mobile {name} {info} dog moved {math.dist(p0, p1)}')
        await pg.screenshot(path=f'{OUT}/mobile_{name}_ship_0830_aft.png')
        res[name] = {'info': info, 'dogMoved8s': round(math.dist(p0, p1), 4), 'movement': {r['code']: r['movement'] for r in st if r['movement'] != 'static'}, 'errors': e}
        R['mismatches'] += e
        log('mobile', name, res[name])
        await ctx.close()
    R['mobile'] = res
    save()

# ---------------------------------------------------------------- part 5
async def part5(b):
    tag = OPT.get('perfTag', 'phase4b')
    ctx = await b.new_context(viewport={'width': 1280, 'height': 800})
    res = {}
    for kind in ['train', 'ship']:
        for t in ['0530', '0830', '1530']:
            pg = await load(ctx, f'?debug=1&time={t}')
            await A.enter(pg, kind)
            r = await pg.evaluate("""async (zone) => { const I = window.DHT.interior; I.jumpTo(zone); I._visKey = null; await new Promise(r => setTimeout(r, 1500));
              let draws = 0, tris = 0, n = 0, mv = 0, mvN = 0; const t0 = performance.now();
              while (performance.now() - t0 < 5000) { await new Promise(r => requestAnimationFrame(r)); draws += I.renderer.info.render.calls; tris += I.renderer.info.render.triangles; n++; if (I.mover) { mv += I.mover.updateMs; mvN++; } }
              const sec = (performance.now() - t0) / 1000;
              // movement update の単体コスト（歩いている住人だけ・1 フレーム分。1000 回の平均）
              let unit = null; if (I.mover) { const s0 = performance.now(); for (let i = 0; i < 1000; i++) I.mover.update(0.016); unit = (performance.now() - s0) / 1000; }
              return { fps: +(n / sec).toFixed(2), draws: Math.round(draws / n), tris: Math.round(tris / n), activeMixers: Object.values(I.characters).filter(c => c.group.visible && (c.anim || c.body?.userData?.mixer)).map(c => c.id),
                movingResidents: I.mover ? [...I.mover.patrols.keys()].filter(id => I.characters[id].group.visible) : [], movementUpdateMsAvgFrame: I.mover ? +(mv / Math.max(1, mvN)).toFixed(4) : null, movementUpdateMsUnit: unit == null ? null : +unit.toFixed(4) }; }""", MOVE_ZONE[kind])
            res[f'{kind}_{t}'] = r
            log('perf', tag, kind, t, r)
            await pg.close()
    R['perf'][tag] = res
    save(); await ctx.close()

# ---------------------------------------------------------------- part 6
async def part6(b):
    """証拠用のスクリーンショット：同じ構図で before → 実際の update 経路で 6 秒（dt 0.05）→ after。位置のログも"""
    out = R.setdefault('shots', {})
    for kind in OPT.get('shotKinds', 'train,ship').split(','):
        ctx = await b.new_context(viewport={'width': 1280, 'height': 800})
        pg = await load(ctx, '?debug=1&time=0530&timeMode=day')
        await A.enter(pg, kind)
        await pg.evaluate("window.DHT.debug.placementMarkers(true)")
        for t in ['0530', '0830', '1530', '2230']:
            await pg.evaluate(f"window.DHT.debug.setTime('{t}')")
            st = await pg.evaluate(STATUS_JS)
            sel = next((r['id'] for r in st if r['movement'] == 'patrol'), next((r['id'] for r in st if r['movement'] == 'stationary'), None))
            pos = "() => Object.fromEntries(Object.values(window.DHT.interior.characters).filter(c => c.group.visible).map(c => [c.id, [+c.group.position.x.toFixed(3), +c.group.position.z.toFixed(3), +c.group.rotation.y.toFixed(3), c.currentClip]]))"
            await shot(pg, kind, f'{OUT}/{kind}_{t}_{MOVE_ZONE[kind]}_before.png', sel)
            p0 = await pg.evaluate(pos)
            await pg.evaluate("() => { const I = window.DHT.interior; for (let i = 0; i < 120; i++) I._tickResidents(0.05); I.update(0.0); }")
            await shot(pg, kind, f'{OUT}/{kind}_{t}_{MOVE_ZONE[kind]}_after.png', sel)
            p1 = await pg.evaluate(pos)
            out[f'{kind}_{t}'] = {'before': p0, 'after6s': p1, 'moved': {k: round(math.dist(p0[k][:2], p1[k][:2]), 4) for k in p0 if k in p1}}
            log('shot', kind, t, out[f'{kind}_{t}']['moved'])
            await pg.evaluate("window.DHT.interior._freeze = false")
        await ctx.close()
    save()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=ARGS)
        for part in PARTS:
            await {'0': part0, '1': part1, '2': part2, '3': part3, '4': part4, '5': part5, '6': part6}[part](b)
        await b.close()
    save()
    log('TOTAL mismatches', len(R['mismatches']), 'page errors', len(R['errors']))

if __name__ == '__main__':
    asyncio.run(main())
