"""Phase 4C browser QA: seven walking residents (C / S / H / Y / A / Sy / M) — Train CORRIDOR (1 shared route) / Ship PORT + STARBOARD.
Usage: python3 tests/qa/qa_phase4c_browser.py <base_url> <out_dir> [parts=0,1,2,3,5,6] [chrome=/usr/bin/google-chrome] [perfTag=phase4c]
  0 = runtime inventory (9 residents, clips == registry) + walk stride / stance / contact / body box (7 walkers, runtime scale)
  1 = probe times x train / ship: movement status (7 walkers, D none), route assignment, Phase 4A checks, 12 s real time with fixed ?time,
      simulated patrol (several round trips through the real update path): wall / door / rail / furniture / floor / teleport / NaN /
      zone, walker-walker distance, route crossing (ship), facing (head / toes ahead of the body), foot slip, collider / talk anchor follow
  2 = schedule transitions (DHT.debug.setTime, boundaries), debug.setTime jumps, vehicle switch, zone culling pause / resume
  3 = interaction while walking (all 7), dialogue == schedule dialogue
  5 = performance (FPS / draws / tris / active mixers / walkers / movement update ms / per walker)  [run against baseline and Phase 4C]
  6 = visual QA screenshots (side / oblique / front following each walker; C / H first)"""
import asyncio, sys, json, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.async_api import async_playwright
import qa_phase4a_browser as A

BASE, OUT = sys.argv[1], sys.argv[2]
OPT = dict(a.split('=', 1) for a in sys.argv[3:] if '=' in a)
PARTS = OPT.get('parts', '0,1,2,3,6').split(',')
CHROME = OPT.get('chrome', '/usr/bin/google-chrome')
os.makedirs(OUT, exist_ok=True)
PATH = f'{OUT}/phase4c_qa_results.json'
R = json.load(open(PATH)) if os.path.exists(PATH) else {}
for k, d in [('inventory', {}), ('stride', {}), ('probes', {}), ('transitions', {}), ('setTime', {}), ('switch', {}), ('culling', {}), ('interaction', {}), ('perf', {}), ('shots', {}), ('mismatches', []), ('errors', [])]:
    R.setdefault(k, d)
def save(): json.dump(R, open(PATH, 'w'), ensure_ascii=False, indent=1)
def log(*a): print(*a, flush=True)
MOVE_LOC = {'train': 'Corridor', 'ship': 'Aft Observation Deck'}
MOVE_ZONE = {'train': 'corridor', 'ship': 'aft'}
WALKERS = ['monkey', 'squirrel', 'duck', 'dog', 'cat', 'tiger', 'rabbit']
CODE = {'monkey': 'C', 'squirrel': 'S', 'duck': 'H', 'dog': 'Y', 'cat': 'A', 'tiger': 'Sy', 'rabbit': 'M', 'pony': 'D', 'rin': 'Rin'}
TRAIN_PROBES = {'0230': ['tiger'], '0530': ['squirrel'], '0630': ['cat'], '0830': ['dog'], '1030': ['rabbit'], '1130': ['monkey'], '1530': ['squirrel'], '1630': ['rabbit'], '1730': ['cat'], '2030': ['duck'], '2230': ['tiger']}
SHIP_PROBES = {'0230': ['tiger'], '0530': ['cat', 'rabbit'], '0630': ['cat', 'rabbit'], '0830': ['dog'], '1030': ['monkey'], '1530': ['squirrel'], '1630': ['squirrel', 'rabbit'], '1730': ['cat'], '2030': ['duck'], '2230': ['tiger']}
PAIRS = {'0530', '0630', '1630'}
FEET = "['HindToe.L','HindToe.R','FrontPaw.L','FrontPaw.R','Toes_L','Toes_R','toe_L','toe_R','paw_L','paw_R','toes_L','toes_R','hand_L','hand_R','hind_toes_L','hind_toes_R','front_paw_L','front_paw_R']"

async def load(ctx, q):
    pg = await A.load(ctx, q)
    pg.on('pageerror', lambda e: R['errors'].append(f'{q}: {e}'))
    pg.on('console', lambda m: m.type == 'error' and 'Failed to load resource' not in m.text and R['errors'].append(f'{q}: console {m.text}'))
    await pg.evaluate("""async () => { try { const m = await import('./js/interior/residentmovement.js'); window.__MV = m; const a = await import('./js/interior/data/residentanimations.js'); window.__ANIM = a.RESIDENT_ANIMATIONS; } catch { } }""")
    return pg

STATUS_JS = r"""() => { const I = window.DHT.interior; const snap = I.residentPlacementSnapshot(); const m = window.DHT.schedule.getScheduleTime().minutesOfDay;
  return snap.map(p => { const s = window.DHT.residents.getResidentState(p.id, m, I.kind); const c = I.characters[p.id], a = c.anim, pt = I.mover.patrols.get(p.id);
    const g = c.group.position; const cols = c.colliders.map(({ col }) => Math.hypot((col.min.x + col.max.x) / 2 - g.x, (col.min.z + col.max.z) / 2 - g.z));
    const k = c.def.talkAhead ?? 0, ax = c.seat.x - Math.sin(c.facing) * k, az = c.seat.z - Math.cos(c.facing) * k;
    return { id: p.id, schedule: s.location, zone: p.roomId, actualZone: p.actualZone, movement: p.movement?.movement ?? null, reason: p.movement?.reason ?? null, route: p.movement?.route ?? null, clip: p.clip, waypoint: p.movement?.waypoint ?? null,
      walking: !!a?.walking, walkWeight: a?.walk ? +(a.walk.isRunning() ? a.walk.getEffectiveWeight() : 0).toFixed(3) : null, idleWeight: a ? +(a.idle.isRunning() ? a.idle.getEffectiveWeight() : 0).toFixed(3) : null,
      pos: [+g.x.toFixed(3), +g.y.toFixed(3), +g.z.toFixed(3)], visible: p.visible, moving: !!c.moving, pts: pt ? JSON.stringify(pt.pts) : null,
      colliderMaxDist: cols.length ? +Math.max(...cols).toFixed(3) : null, anchorErr: +Math.hypot(c.target.anchor.x - ax, c.target.anchor.z - az).toFixed(6), seatErr: +Math.hypot(g.x - c.seat.x, g.z - c.seat.z).toFixed(6),
      dialogueOk: (c.schedule?.dialogue ?? null) === (s.dialogue ?? null), nan: [g.x, g.y, g.z, c.group.rotation.y].some(v => !Number.isFinite(v)) }; }); }"""

ROUTES_JS = "() => ({ routes: window.__MV.ROUTES, assign: window.__MV.ROUTE_ASSIGNMENT, tune: window.__MV.WALK_TUNING })"

def check_status(tag, kind, st, cfg, settled=True):
    e = []
    for r in st:
        inzone = r['schedule'] == MOVE_LOC[kind]
        if r['zone'] != r['actualZone']: e.append(f'{tag} {CODE[r["id"]]} zone {r["zone"]} actual {r["actualZone"]}')
        if r['nan']: e.append(f'{tag} {CODE[r["id"]]} NaN position')
        if not r['dialogueOk']: e.append(f'{tag} {CODE[r["id"]]} dialogue != schedule')
        if r['anchorErr'] > 1e-5 or r['seatErr'] > 1e-5: e.append(f'{tag} {CODE[r["id"]]} talk anchor / seat not following {r["anchorErr"]} {r["seatErr"]}')
        if r['colliderMaxDist'] is not None and r['colliderMaxDist'] > 0.6: e.append(f'{tag} {CODE[r["id"]]} collider far from model {r["colliderMaxDist"]}')
        if inzone and r['id'] in WALKERS:
            want = cfg['assign'][kind][r['id']]
            if r['movement'] != 'patrol': e.append(f'{tag} {CODE[r["id"]]} should patrol: {r["movement"]} {r["reason"]}')
            elif r['route'] != want or r['pts'] != json.dumps(cfg['routes'][kind][want], separators=(',', ':')): e.append(f'{tag} {CODE[r["id"]]} route {r["route"]} != {want}')
            if settled and (r['walkWeight'] is None or r['walkWeight'] < 0.99 or r['idleWeight'] > 0.01): e.append(f'{tag} {CODE[r["id"]]} weights walk {r["walkWeight"]} idle {r["idleWeight"]}')
        elif inzone:
            e.append(f'{tag} {CODE[r["id"]]} non-walker in movement zone ({r["movement"]})')
        else:
            if r['movement'] not in ('static', None) or r['moving'] or r['pts']: e.append(f'{tag} {CODE[r["id"]]} outside movement zone but {r["movement"]} moving={r["moving"]}')
            if settled and r['walkWeight'] not in (None, 0.0): e.append(f'{tag} {CODE[r["id"]]} walk weight {r["walkWeight"]} in static zone')
    return e

# ---------------------------------------------------------------- part 0
INV_JS = r"""() => { const I = window.DHT.interior, out = {};
  for (const [id, c] of Object.entries(I.characters)) { const a = c.anim, reg = window.__ANIM[id];
    out[id] = { loaded: !c.isPlaceholder, clips: Object.keys(c.clips ?? {}), clipsMatch: JSON.stringify(Object.keys(c.clips ?? {})) === JSON.stringify(reg.clips.map(x => x.name)),
      idle: a?.idleClip ?? null, registryIdle: reg.idle, walk: reg.walk, walkDuration: c.clips?.[reg.walk]?.duration ?? null, tuning: window.__MV.WALK_TUNING[id] ?? null,
      trainRoute: window.__MV.ROUTE_ASSIGNMENT.train[id] ?? null, shipRoute: window.__MV.ROUTE_ASSIGNMENT.ship[id] ?? null }; }
  return out; }"""

STRIDE_JS = r"""async (ids) => {
  const THREE = window.__THREE, I = window.DHT.interior, out = {};
  const EFF = """ + FEET + r""".concat(['Foot_L','Foot_R','foot_L','foot_R','hind_foot_L','hind_foot_R']);
  for (const id of ids) {
    const c = I.characters[id]; const walk = c.clips?.Walk; if (!walk) { out[id] = null; continue; }
    const root = c.anim.root, holder = c.body;
    const feet = EFF.map(n => [n, root.getObjectByName(n) ?? root.getObjectByName(n.replace('.', ''))]).filter(x => x[1]);
    const tmp = new THREE.AnimationMixer(root), act = tmp.clipAction(walk); act.play();
    const N = 128, T = walk.duration, inv = new THREE.Matrix4(); const rows = [];
    for (let k = 0; k <= N; k++) { tmp.setTime(T * k / N); holder.updateMatrixWorld(true); inv.copy(holder.matrixWorld).invert(); rows.push(feet.map(([n, o]) => o.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv))); }
    act.stop(); tmp.uncacheRoot(root); c.anim.mixer.update(0);
    const gmin = Math.min(...rows.flat().map(v => v.y)); const eff = {};
    feet.forEach(([n], f) => { const ys = rows.map(r => r[f].y), zs = rows.map(r => r[f].z), fmin = Math.min(...ys); const contact = [], v = [];
      for (let k = 0; k < N; k++) { const on = ys[k] < fmin + 0.015; contact.push(on); if (on && ys[k + 1] < fmin + 0.015) v.push((zs[k + 1] - zs[k]) / (T / N)); }
      v.sort((a, b) => a - b); const starts = []; for (let k = 0; k < N; k++) if (contact[k] && !contact[(k + N - 1) % N]) starts.push(+(k / N).toFixed(3));
      if (fmin - gmin < 0.03) eff[n] = { minY: +(fmin - gmin).toFixed(4), lift: +(Math.max(...ys) - fmin).toFixed(4), strideZ: +(Math.max(...zs) - Math.min(...zs)).toFixed(4), contactFrac: +(contact.filter(Boolean).length / N).toFixed(3), contactStartPhase: starts, stanceSpeed: v.length ? +Math.abs(v[v.length >> 1]).toFixed(4) : null }; });
    out[id] = { duration: +T.toFixed(4), effectors: eff, walkGroundRange: c.anim.walkGroundRange?.map(x => +x.toFixed(4)) ?? null };
  }
  return out; }"""

async def part0(b):
    ctx = await b.new_context(viewport={'width': 1100, 'height': 700})
    pg = await load(ctx, '?debug=1&time=1230')
    for kind in ['train', 'ship']:
        await A.enter(pg, kind)
        inv = await pg.evaluate(INV_JS)
        e = []
        for id, v in inv.items():
            if not v['loaded']: e.append(f'{kind} {id} GLB not loaded')
            if not v['clipsMatch']: e.append(f'{kind} {id} clips != registry')
            if v['idle'] != v['registryIdle'] and v['idle'] != f"{v['registryIdle']}-upper": e.append(f'{kind} {id} idle {v["idle"]} != {v["registryIdle"]}')
            if id in WALKERS and not (v['walk'] and v['tuning'] and v['trainRoute'] and v['shipRoute']): e.append(f'{kind} {id} missing movement configuration {v}')
            if id in ('pony', 'rin') and (v['walk'] or v['tuning'] or v['trainRoute'] or v['shipRoute']): e.append(f'{kind} {id} should not walk {v}')
        R['inventory'][kind] = {'residents': inv, 'errors': e}
        R['mismatches'] += e
        log(kind, 'inventory', {CODE[k]: (v['walk'], v['trainRoute'], v['shipRoute']) for k, v in inv.items()}, e)
        if kind == 'train':
            R['stride'] = await pg.evaluate(STRIDE_JS, WALKERS)
            for id, v in R['stride'].items(): log('stride', CODE[id], v['duration'], {n: (x['stanceSpeed'], x['contactFrac'], x['strideZ']) for n, x in v['effectors'].items()})
        await A.leave(pg)
    save(); await ctx.close()

# ---------------------------------------------------------------- part 1
SIM_JS = r"""({ seconds, dt, every, mid }) => { const THREE = window.__THREE, I = window.DHT.interior, M = I.mover;
  const walkers = [...M.patrols.keys()]; const out = { walkers, steps: 0, samples: 0, issues: [], ends: {}, zones: {}, footSlip: {}, reversals: {}, turnSteps: {}, extent: {}, facing: {}, minPair: null, crossing: 0, turnPairMin: null, maxStep: {}, colliderMax: {}, floor: {} };
  if (!walkers.length) return out;
  const own = new Set(Object.values(I.characters).flatMap(c => c.colliders.map(q => q.col)));
  const zoneId = window.DHT.placementZones[I.kind][window.__MV.MOVEMENT_LOCATIONS[I.kind]];
  const bone = (c, n) => c.anim.root.getObjectByName(n) ?? c.anim.root.getObjectByName(n.replace('.', ''));
  const FE = """ + FEET + r""";
  const prev = {}, lastDir = {}, feet = {}, footPrev = {}, slips = {}, head = {}, hips = {}, toeft = {};
  for (const id of walkers) { const c = I.characters[id]; prev[id] = c.group.position.clone(); lastDir[id] = M.patrols.get(id).state.dir; out.ends[id] = new Set(); out.zones[id] = new Set(); out.reversals[id] = 0; out.turnSteps[id] = 0;
    out.extent[id] = { hx: 0, hz: 0, hxAlongX: 0, hzAlongX: 0, hxAlongZ: 0, hzAlongZ: 0, maxR: 0 }; out.facing[id] = { n: 0, headAhead: 0, toeAhead: 0, maxYawErr: 0 }; out.maxStep[id] = 0; out.colliderMax[id] = 0; out.floor[id] = { min: Infinity, max: -Infinity };
    feet[id] = FE.map(n => bone(c, n)).filter(Boolean); slips[id] = [];
    head[id] = bone(c, 'Head') ?? bone(c, 'head'); hips[id] = bone(c, 'Hips') ?? bone(c, 'hips');
    toeft[id] = [['Toes_L', 'Foot_L'], ['Toes_R', 'Foot_R']].map(([t, f]) => [bone(c, t), bone(c, f)]).filter(([t, f]) => t && f); }
  const N = Math.round(seconds / dt); const V = () => new THREE.Vector3();
  const boxOf = (id) => new THREE.Box3().setFromObject(I.characters[id].body, true);
  for (let k = 0; k < N; k++) {
    I._tickResidents(dt); out.steps++;
    let anyTurn = false;
    for (const id of walkers) {
      const c = I.characters[id], p = c.group.position, pt = M.patrols.get(id), st = pt?.state;
      if (!st) { out.issues.push(`${id} patrol vanished at step ${k}`); continue; }
      if (![p.x, p.y, p.z, c.group.rotation.y, st.s].every(Number.isFinite)) out.issues.push(`${id} NaN at ${k}`);
      const d = p.distanceTo(prev[id]); out.maxStep[id] = Math.max(out.maxStep[id], d);
      if (d > pt.speed * dt * 1.01 + 1e-6) out.issues.push(`${id} teleport ${d.toFixed(3)} at ${k}`);
      const vx = p.x - prev[id].x, vz = p.z - prev[id].z; prev[id].copy(p);
      if (st.turning) { out.turnSteps[id]++; anyTurn = true; }
      if (st.dir !== lastDir[id]) { out.reversals[id]++; lastDir[id] = st.dir; }
      if (st.s <= 1e-6) out.ends[id].add('start'); if (st.s >= pt.L - 1e-6) out.ends[id].add('end');
      if (c.roomId !== zoneId) out.issues.push(`${id} zone ownership ${c.roomId}`);
      c.group.updateMatrixWorld(true);
      // 向き：進んでいる方向に頭（四足）・つま先（二足）が出ている。曲がり角・折り返しは除く
      if (!st.turning && Math.hypot(vx, vz) > 1e-4) { const ux = vx / Math.hypot(vx, vz), uz = vz / Math.hypot(vx, vz); const F = out.facing[id]; F.n++;
        if (head[id] && hips[id]) { const h = head[id].getWorldPosition(V()), q = hips[id].getWorldPosition(V()); if ((h.x - q.x) * ux + (h.z - q.z) * uz > 0) F.headAhead++; }
        if (toeft[id].length) { let ok = 0; for (const [t, f] of toeft[id]) { const a = t.getWorldPosition(V()), bb = f.getWorldPosition(V()); if ((a.x - bb.x) * ux + (a.z - bb.z) * uz > 0) ok++; } if (ok === toeft[id].length) F.toeAhead++; }
        // 曲がり角（途中の waypoint から 0.4 m 以内）は向きを変えながらゆっくり進む設計なので、向きのずれはまっすぐの区間だけで測る
        const nearCorner = pt.pts.slice(1, -1).some(([x, z]) => Math.hypot(x - p.x, z - p.z) < 0.4);
        const yawMove = Math.atan2(-ux, -uz), yerr = Math.abs(Math.atan2(Math.sin(yawMove - c.group.rotation.y), Math.cos(yawMove - c.group.rotation.y)));
        if (nearCorner) F.cornerYawErr = Math.max(F.cornerYawErr ?? 0, yerr); else F.maxYawErr = Math.max(F.maxYawErr, yerr); }
      const fw = feet[id].map(o => o.getWorldPosition(V()));
      if (footPrev[id]) { const lowest = Math.min(...fw.map(q => q.y)); fw.forEach((w, i) => { if (w.y < lowest + 0.006 && !st.turning) slips[id].push(Math.hypot(w.x - footPrev[id][i].x, w.z - footPrev[id][i].z) / dt); }); }
      footPrev[id] = fw;
      for (const { col } of c.colliders) out.colliderMax[id] = Math.max(out.colliderMax[id], Math.hypot((col.min.x + col.max.x) / 2 - p.x, (col.min.z + col.max.z) / 2 - p.z));
    }
    if (k % every && !(anyTurn && k % 2 === 0)) continue;
    out.samples++;
    const boxes = {};
    for (const id of walkers) {
      const c = I.characters[id], box = boxOf(id), pos = c.group.position; boxes[id] = box;
      out.zones[id].add(I.zoneAt(pos.x, pos.z).id);
      out.floor[id].min = Math.min(out.floor[id].min, box.min.y); out.floor[id].max = Math.max(out.floor[id].max, box.min.y);
      if (Math.abs(box.min.y) > 0.035 || Math.abs(pos.y) > 1e-6) out.issues.push(`${id} floor ${box.min.y.toFixed(3)} at ${pos.x.toFixed(2)},${pos.z.toFixed(2)}`);
      const E = out.extent[id], hx = Math.max(pos.x - box.min.x, box.max.x - pos.x), hz = Math.max(pos.z - box.min.z, box.max.z - pos.z);
      E.hx = Math.max(E.hx, hx); E.hz = Math.max(E.hz, hz); E.maxR = Math.max(E.maxR, Math.hypot(hx, hz));
      const ry = ((c.group.rotation.y % Math.PI) + Math.PI) % Math.PI; const alongX = Math.abs(ry - Math.PI / 2) < 0.15;
      if (alongX) { E.hxAlongX = Math.max(E.hxAlongX, hx); E.hzAlongX = Math.max(E.hzAlongX, hz); } else if (ry < 0.15 || ry > Math.PI - 0.15) { E.hxAlongZ = Math.max(E.hxAlongZ, hx); E.hzAlongZ = Math.max(E.hzAlongZ, hz); }
      for (const col of I.colliders) { if (own.has(col) || !col.enabled) continue;
        const ox = Math.min(box.max.x, col.max.x) - Math.max(box.min.x, col.min.x), oz = Math.min(box.max.z, col.max.z) - Math.max(box.min.z, col.min.z), oy = Math.min(box.max.y, col.max.y) - Math.max(box.min.y, col.min.y);
        if (ox > 0 && oz > 0 && oy > 0) out.issues.push(`${id} hits ${col.name} (${Math.min(ox, oz).toFixed(3)}) at ${pos.x.toFixed(2)},${pos.z.toFixed(2)}`); }
      for (const o of Object.values(I.characters)) { if (walkers.includes(o.id) || !o.group.visible || o.roomId !== c.roomId || o.isPlaceholder) continue;
        const ob = boxOf(o.id); if (Math.min(box.max.x, ob.max.x) - Math.max(box.min.x, ob.min.x) > 0 && Math.min(box.max.z, ob.max.z) - Math.max(box.min.z, ob.min.z) > 0) out.issues.push(`${id} overlaps static ${o.id}`); }
    }
    // 歩いている 2 人：体（Box3）の隙間・中心距離・中心線をまたがない（船）
    for (let i = 0; i < walkers.length; i++) for (let j = i + 1; j < walkers.length; j++) {
      const a = boxes[walkers[i]], bb = boxes[walkers[j]];
      const gx = Math.max(a.min.x - bb.max.x, bb.min.x - a.max.x, 0), gz = Math.max(a.min.z - bb.max.z, bb.min.z - a.max.z, 0), gap = Math.hypot(gx, gz);
      const pa = I.characters[walkers[i]].group.position, pb = I.characters[walkers[j]].group.position, cd = Math.hypot(pa.x - pb.x, pa.z - pb.z);
      if (!out.minPair || gap < out.minPair.gap) out.minPair = { a: walkers[i], b: walkers[j], gap: +gap.toFixed(3), centerDist: +cd.toFixed(3), at: [[+pa.x.toFixed(2), +pa.z.toFixed(2)], [+pb.x.toFixed(2), +pb.z.toFixed(2)]] };
      if (anyTurn && (!out.turnPairMin || gap < out.turnPairMin.gap)) out.turnPairMin = { gap: +gap.toFixed(3), centerDist: +cd.toFixed(3) };
      if (gap <= 0) out.issues.push(`${walkers[i]} overlaps walker ${walkers[j]}`);
    }
    if (mid != null) for (const id of walkers) { const r = M.patrols.get(id).routeId, b = boxes[id];
      if (r === 'PORT' && b.min.z <= mid || r === 'STARBOARD' && b.max.z >= mid) { out.crossing++; out.issues.push(`${id} (${r}) body crosses deck centre line z ${mid}`); } }
  }
  for (const id of walkers) { out.ends[id] = [...out.ends[id]]; out.zones[id] = [...out.zones[id]]; const v = slips[id].sort((a, b) => a - b);
    out.footSlip[id] = { n: v.length, median: v.length ? +v[v.length >> 1].toFixed(4) : null, p75: v.length ? +v[Math.floor(v.length * 0.75)].toFixed(4) : null, p95: v.length ? +v[Math.floor(v.length * 0.95)].toFixed(4) : null, speed: M.patrols.get(id).speed };
    for (const k of Object.keys(out.extent[id])) out.extent[id][k] = +out.extent[id][k].toFixed(3);
    const F = out.facing[id]; out.facing[id] = { samples: F.n, headAheadRatio: F.n ? +(F.headAhead / F.n).toFixed(3) : null, toeAheadRatio: toeft[id].length && F.n ? +(F.toeAhead / F.n).toFixed(3) : null, maxYawErrDeg: +(F.maxYawErr * 180 / Math.PI).toFixed(1), cornerYawErrDeg: F.cornerYawErr == null ? null : +(F.cornerYawErr * 180 / Math.PI).toFixed(1) };
    out.maxStep[id] = +out.maxStep[id].toFixed(4); out.colliderMax[id] = +out.colliderMax[id].toFixed(3); out.floor[id] = [+out.floor[id].min.toFixed(3), +out.floor[id].max.toFixed(3)]; }
  out.issues = [...new Set(out.issues)].slice(0, 40);
  return out; }"""

SHOTCAM = {'train': dict(player=(-7.4, 3.75), cam=[-7.7, 1.9, 3.75, 8.0, 0.15, 3.6]), 'ship': dict(player=(15.3, 4.1), cam=[15.0, 3.4, 4.07, 19.4, 0.1, 4.07])}

async def shot_zone(pg, kind, path):
    c = SHOTCAM[kind]
    await pg.evaluate("""([p, cam]) => { const I = window.DHT.interior; I._freeze = false; I.teleport(p[0], p[1]); I.update(0.016);
      I._freeze = true; I.camera.position.set(cam[0], cam[1], cam[2]); I.camera.lookAt(cam[3], cam[4], cam[5]); I._visKey = null; I.update(0.016); }""", [c['player'], c['cam']])
    await pg.wait_for_timeout(400)
    await pg.screenshot(path=path)
    await pg.evaluate("window.DHT.interior._freeze = false")

async def part1(b):
    cfg = None
    for kind, probes in [('train', TRAIN_PROBES), ('ship', SHIP_PROBES)]:
        if kind not in OPT.get('kinds', 'train,ship').split(','): continue
        sel = OPT.get('times')
        ctx = await b.new_context(viewport={'width': 1280, 'height': 800})
        pg = await load(ctx, '?debug=1&time=0230&timeMode=day')
        await A.enter(pg, kind)
        cfg = await pg.evaluate(ROUTES_JS)
        for t, expect in probes.items():
            if sel and t not in sel.split(','): continue
            await pg.evaluate(f"window.DHT.debug.setTime('{t}')")
            await pg.evaluate(f"window.DHT.interior.jumpTo('{MOVE_ZONE[kind]}')")
            await pg.wait_for_timeout(400)
            ev = await pg.evaluate(A.EVAL_JS, {})
            e = A.check_eval(f'{kind} {t}', ev)
            st = await pg.evaluate(STATUS_JS)
            e += check_status(f'{kind} {t}', kind, st, cfg)
            patrol = sorted(r['id'] for r in st if r['movement'] == 'patrol')
            if patrol != sorted(expect): e.append(f'{kind} {t} walkers {patrol} != expected {sorted(expect)}')
            # 実時間 12 秒（?time= で schedule の時刻は固定のまま、通常の描画ループで歩き続ける）
            m0 = await pg.evaluate("window.DHT.schedule.getScheduleTime().minutesOfDay")
            ST = "() => Object.fromEntries([...window.DHT.interior.mover.patrols].map(([id, p]) => [id, { s: +p.state.s.toFixed(3), turning: p.state.turning, seg: p.seg, frames: window.DHT.interior.stats?.frames ?? null }]))"
            q0 = await pg.evaluate(ST)
            p0 = await pg.evaluate("() => Object.fromEntries([...window.DHT.interior.mover.patrols.keys()].map(id => [id, window.DHT.interior.characters[id].group.position.toArray()]))")
            await shot_zone(pg, kind, f'{OUT}/{kind}_{t}_{MOVE_ZONE[kind]}_before.png')
            POS = "() => Object.fromEntries([...window.DHT.interior.mover.patrols.keys()].map(id => [id, window.DHT.interior.characters[id].group.position.toArray()]))"
            path, last = {id: 0.0 for id in p0}, p0
            for _ in range(12):  # 1 秒ごとの位置で道のり（端で折り返すと始点と終点の距離は小さくなるので道のりで見る）
                await pg.wait_for_timeout(1000)
                cur = await pg.evaluate(POS)
                for id in path:
                    if id in cur: path[id] += math.dist(last[id], cur[id])
                last = cur
            p1 = last
            m1 = await pg.evaluate("window.DHT.schedule.getScheduleTime().minutesOfDay")
            q1 = await pg.evaluate(ST)
            rt = {CODE[id]: round(path[id], 3) for id in p0}
            for id, v in rt.items():
                if not v or v < 0.05: e.append(f'{kind} {t} {id} did not move in 12 s real time (path {v} m)')
            if m0 != m1: e.append(f'{kind} {t} schedule time not fixed {m0} -> {m1}')
            # 実際の update 経路で数往復（ペアは 3 往復以上、1 人は 2 往復以上）
            secs = 520 if kind == 'ship' else 620
            sim = await pg.evaluate(SIM_JS, {'seconds': secs, 'dt': 0.05, 'every': 6 if t in PAIRS else 10, 'mid': 4.07 if kind == 'ship' else None})
            e += [f'{kind} {t} sim {x}' for x in sim['issues']]
            for id in sim['walkers']:
                if set(sim['ends'][id]) != {'start', 'end'}: e.append(f'{kind} {t} {CODE[id]} did not reach both route ends')
                if sim['zones'][id] != [MOVE_ZONE[kind]]: e.append(f'{kind} {t} {CODE[id]} left movement zone {sim["zones"][id]}')
                f = sim['facing'][id]
                if f['headAheadRatio'] is not None and id not in ('monkey', 'duck', 'squirrel') and f['headAheadRatio'] < 0.99: e.append(f'{kind} {t} {CODE[id]} head not ahead {f}')
                if f['toeAheadRatio'] is not None and f['toeAheadRatio'] < 0.95: e.append(f'{kind} {t} {CODE[id]} toes not pointing forward {f}')
                if f['maxYawErrDeg'] > 25: e.append(f'{kind} {t} {CODE[id]} facing error {f}')
            if t in PAIRS and kind == 'ship':
                for id in sim['walkers']:
                    if sim['reversals'][id] < 6: e.append(f'ship {t} {CODE[id]} only {sim["reversals"][id]} reversals (< 3 round trips)')
            st2 = await pg.evaluate(STATUS_JS)
            e += check_status(f'{kind} {t} after sim', kind, st2, cfg)
            await shot_zone(pg, kind, f'{OUT}/{kind}_{t}_{MOVE_ZONE[kind]}_after.png')
            R['probes'][f'{kind}_{t}'] = {'expected': [CODE[x] for x in expect], 'walkers': [CODE[x] for x in patrol], 'routes': {CODE[r['id']]: r['route'] for r in st if r['movement'] == 'patrol'}, 'realtime12s': rt, 'realtimeState': {'t0': q0, 't12s': q1}, 'sim': sim, 'errors': e}
            R['mismatches'] += e
            log(kind, t, 'walk', [CODE[x] for x in patrol], 'rt', rt, 'rev', sim['reversals'], 'pair', sim['minPair'], 'slip', {CODE[k]: v['median'] for k, v in sim['footSlip'].items()}, 'errors', len(e))
            for x in e[:6]: log('   ', x)
            save()
        await ctx.close()

# ---------------------------------------------------------------- part 2
BOUNDARIES = [('0559', '0600'), ('0659', '0700'), ('0959', '1000'), ('1059', '1100'), ('1559', '1600'), ('1659', '1700'), ('1759', '1800'), ('1959', '2000'), ('2059', '2100'), ('2159', '2200')]
JUMPS = ['0230', '1630', '0530', '2030', '1130', '1030', '0630', '1730', '0830', '2230', '1230']

async def tick(pg, n=12):
    await pg.evaluate(f"() => {{ const I = window.DHT.interior; I.jumpTo(I.kind === 'ship' ? 'aft' : 'corridor'); for (let i = 0; i < {n}; i++) I._tickResidents(0.05); }}")

async def part2(b):
    ctx = await b.new_context(viewport={'width': 1280, 'height': 800})
    pg = await load(ctx, '?debug=1&time=0530')
    cfg = None
    for kind in ['train', 'ship']:
        await A.enter(pg, kind)
        cfg = await pg.evaluate(ROUTES_JS)
        steps = []
        for a, bnd in BOUNDARIES:
            await pg.evaluate(f"window.DHT.debug.setTime('{a}')")
            await tick(pg, 40)
            sa = await pg.evaluate(STATUS_JS)
            await pg.evaluate(f"window.DHT.debug.setTime('{bnd}')")
            sb = await pg.evaluate(STATUS_JS)  # 直後（reload なし・tick なし）
            e = check_status(f'{kind} {a}->{bnd} immediate', kind, sb, cfg, settled=True)
            await tick(pg, 12)
            sc = await pg.evaluate(STATUS_JS)
            e += check_status(f'{kind} {a}->{bnd} +0.6s', kind, sc, cfg)
            ev = await pg.evaluate(A.EVAL_JS, {})
            e += A.check_eval(f'{kind} {bnd}', ev)
            before = sorted(CODE[r['id']] for r in sa if r['movement'] == 'patrol'); after = sorted(CODE[r['id']] for r in sb if r['movement'] == 'patrol')
            steps.append({'from': a, 'to': bnd, 'walkersBefore': before, 'walkersAfter': after, 'routesAfter': {CODE[r['id']]: r['route'] for r in sb if r['movement'] == 'patrol'}, 'errors': e})
            R['mismatches'] += e
            log(kind, a, '->', bnd, before, '->', after, len(e))
        R['transitions'][kind] = steps
        # debug.setTime：任意の時刻へ飛ぶ（reload なし）。位置・route・animation・collider がその場で変わる
        jumps = []
        for t in JUMPS:
            await pg.evaluate(f"window.DHT.debug.setTime('{t}')")
            st = await pg.evaluate(STATUS_JS)
            e = check_status(f'{kind} setTime {t}', kind, st, cfg)
            ev = await pg.evaluate(A.EVAL_JS, {})
            e += A.check_eval(f'{kind} setTime {t}', ev)
            jumps.append({'time': t, 'walkers': {CODE[r['id']]: r['route'] for r in st if r['movement'] == 'patrol'}, 'errors': e})
            R['mismatches'] += e
        R['setTime'][kind] = jumps
        log(kind, 'setTime', [(j['time'], j['walkers'], len(j['errors'])) for j in jumps])
        # culling：movement zone を描かない場所へ → 歩いている住人は描かれず、movement も animation も止まる → 戻ると続きから
        ct = '1630' if kind == 'ship' else '1530'
        await pg.evaluate(f"window.DHT.debug.setTime('{ct}')")
        cul = await pg.evaluate("""() => { const I = window.DHT.interior, M = I.mover; const ids = [...M.patrols.keys()];
          I.jumpTo(I.kind === 'ship' ? 'aft' : 'corridor'); for (let i = 0; i < 40; i++) I.update(0.05);
          const s0 = Object.fromEntries(ids.map(id => [id, M.patrols.get(id).state.s])); const t0 = Object.fromEntries(ids.map(id => [id, I.characters[id].anim.mixer.time]));
          I.jumpTo(I.kind === 'ship' ? 'corridor' : 'lounge'); const d = I.doorById['lounge-door']; if (d) { d.target = 0; d.open = 0; I._applyDoor(d); }
          I._visKey = null; for (let i = 0; i < 60; i++) I.update(0.05);
          const hidden = ids.every(id => !I.characters[id].group.visible), s1 = Object.fromEntries(ids.map(id => [id, M.patrols.get(id).state.s])), t1 = Object.fromEntries(ids.map(id => [id, I.characters[id].anim.mixer.time])), upd = M.updatedCount;
          I.jumpTo(I.kind === 'ship' ? 'aft' : 'corridor'); for (let i = 0; i < 20; i++) I.update(0.05);
          const s2 = Object.fromEntries(ids.map(id => [id, M.patrols.get(id).state.s])), t2 = Object.fromEntries(ids.map(id => [id, I.characters[id].anim.mixer.time]));
          return { walkers: ids, playerZoneWhileHidden: I.kind === 'ship' ? 'corridor' : 'lounge', hidden, updatedWhileCulled: upd,
            movementFrozen: ids.every(id => Math.abs(s1[id] - s0[id]) < 0.3), animationFrozen: ids.every(id => Math.abs(t1[id] - t0[id]) < 1e-9),
            resumed: ids.every(id => Math.abs(s2[id] - s1[id]) > 0.01 && Math.abs(s2[id] - s1[id]) < 0.5 && Math.abs(t2[id] - t1[id]) > 1e-4), visibleAfter: ids.every(id => I.characters[id].group.visible), s0, s1, s2 }; }""")
        e = []
        if not (cul['hidden'] and cul['updatedWhileCulled'] == 0 and cul['movementFrozen'] and cul['animationFrozen'] and cul['resumed'] and cul['visibleAfter']) or len(cul['walkers']) != (2 if kind == 'ship' else 1): e.append(f'{kind} culling {cul}')
        R['culling'][kind] = {**cul, 'errors': e}
        R['mismatches'] += e
        log(kind, 'culling', {k: cul[k] for k in ('walkers', 'hidden', 'updatedWhileCulled', 'movementFrozen', 'animationFrozen', 'resumed')}, e)
        await A.leave(pg)
    await ctx.close()
    # 乗り物の切り替え：同じページで train → ship → train。経路・animation・collider を持ち越さない
    ctx = await b.new_context(viewport={'width': 1280, 'height': 800})
    pg = await load(ctx, '?debug=1&time=1630')
    sw = []
    for kind in ['train', 'ship', 'train', 'ship']:
        await A.enter(pg, kind)
        await tick(pg, 200)
        st = await pg.evaluate(STATUS_JS)
        info = await pg.evaluate("""() => { const I = window.DHT.interior, M = I.mover, R = window.__MV.ROUTES; const other = I.kind === 'ship' ? 'train' : 'ship';
          const otherPts = new Set(Object.values(R[other]).map(p => JSON.stringify(p)));
          const walkers = [...M.patrols.values()].map(p => ({ id: p.id, route: p.routeId, foreign: otherPts.has(JSON.stringify(p.pts)), x: +I.characters[p.id].group.position.x.toFixed(2), z: +I.characters[p.id].group.position.z.toFixed(2) }));
          const cols = I.colliders.filter(q => q.name?.startsWith?.('char')).length;
          return { kind: I.kind, walkers, mover: M.vehicle, foreignCoords: walkers.filter(w => I.kind === 'train' ? w.x > 9.5 || w.z < 2.9 : w.x < 14.8).length, interiorUid: I.uuid ?? null, charCount: Object.keys(I.characters).length }; }""")
        e = check_status(f'switch {kind}', kind, st, cfg)
        exp = ['rabbit'] if kind == 'train' else ['rabbit', 'squirrel']
        if sorted(w['id'] for w in info['walkers']) != exp or any(w['foreign'] for w in info['walkers']) or info['foreignCoords'] or info['mover'] != kind: e.append(f'switch {kind} {info}')
        sw.append({**info, 'errors': e})
        R['mismatches'] += e
        log('switch', kind, info['walkers'], e)
        await A.leave(pg)
    R['switch'] = sw
    save(); await ctx.close()

# ---------------------------------------------------------------- part 3
TALK_JS = r"""(id) => { const I = window.DHT.interior, c = I.characters[id];
  I.jumpTo(I.kind === 'ship' ? 'aft' : 'corridor'); for (let i = 0; i < 10; i++) I._tickResidents(0.05);
  const a = c.target.anchor.clone();
  let best = null;
  for (let k = 0; k < 48 && !best; k++) { const ang = k / 48 * Math.PI * 2; for (const d of [0.45, 0.6, 0.75]) { const x = a.x + Math.cos(ang) * d, z = a.z + Math.sin(ang) * d;
    if (I.colliders.some(q => q.enabled && q.block && x > q.min.x - 0.15 && x < q.max.x + 0.15 && z > q.min.z - 0.15 && z < q.max.z + 0.15)) continue;
    if (I.zoneAt(x, z).id !== c.roomId) continue;
    I.teleport(x, z); I._tickResidents(0.0); I.update(0.0); const t = I._nearestTarget(); if (t?.char === c) { best = [x, z]; break; } } }
  if (!best) return { id, reachable: false };
  I._interact(); const m = window.DHT.schedule.getScheduleTime().minutesOfDay, s = window.DHT.residents.getResidentState(id, m, I.kind);
  const r = { id, reachable: true, talkOpen: !!I.talk, match: I.$talkText.textContent === s.dialogue, text: I.$talkText.textContent, moving: !!c.moving };
  const s0 = I.mover.patrols.get(id)?.state.s; for (let i = 0; i < 10; i++) I._tickResidents(0.05);
  const g = c.group.position, k = c.def.talkAhead ?? 0;
  r.keepsWalking = Math.abs((I.mover.patrols.get(id)?.state.s ?? 0) - s0) > 0.001; r.talkStillOpen = I.talk?.ch === c;
  r.anchorFollows = Math.hypot(c.target.anchor.x - (c.seat.x - Math.sin(c.facing) * k), c.target.anchor.z - (c.seat.z - Math.cos(c.facing) * k)) < 1e-6 && Math.hypot(g.x - c.seat.x, g.z - c.seat.z) < 1e-6;
  r.colliderFollows = c.colliders.every(({ col }) => Math.hypot((col.min.x + col.max.x) / 2 - g.x, (col.min.z + col.max.z) / 2 - g.z) < 0.6);
  I._closeTalk(); return r; }"""

async def part3(b):
    ctx = await b.new_context(viewport={'width': 1280, 'height': 800})
    pg = await load(ctx, '?debug=1&time=0530')
    for kind, probes in [('train', TRAIN_PROBES), ('ship', SHIP_PROBES)]:
        await A.enter(pg, kind)
        r, e, done = {}, [], set()
        for t, ids in probes.items():
            for id in ids:
                if id in done: continue
                done.add(id)
                await pg.evaluate(f"window.DHT.debug.setTime('{t}')")
                x = await pg.evaluate(TALK_JS, id)
                r[f'{t}_{CODE[id]}'] = x
                if not (x.get('reachable') and x.get('match') and x.get('moving') and x.get('keepsWalking') and x.get('talkStillOpen') and x.get('anchorFollows') and x.get('colliderFollows')): e.append(f'{kind} {t} talk {CODE[id]} {x}')
        R['interaction'][kind] = {'talk': r, 'errors': e}
        R['mismatches'] += e
        log(kind, 'interaction', {k: (v.get('match'), v.get('keepsWalking'), v.get('anchorFollows'), v.get('colliderFollows')) for k, v in r.items()}, e)
        await A.leave(pg)
    save(); await ctx.close()

# ---------------------------------------------------------------- part 5
async def part5(b):
    tag = OPT.get('perfTag', 'phase4c')
    ctx = await b.new_context(viewport={'width': 1280, 'height': 800})
    res = {}
    for kind, times in [('train', ['0530', '1030', '1130', '2030']), ('ship', ['0530', '1630', '1030', '2030'])]:
        for t in times:
            pg = await load(ctx, f'?debug=1&time={t}')
            await A.enter(pg, kind)
            r = await pg.evaluate("""async (zone) => { const I = window.DHT.interior; I.jumpTo(zone); I._visKey = null; await new Promise(r => setTimeout(r, 1500));
              let draws = 0, tris = 0, n = 0, mv = 0, mvN = 0; const t0 = performance.now();
              while (performance.now() - t0 < 6000) { await new Promise(r => requestAnimationFrame(r)); draws += I.renderer.info.render.calls; tris += I.renderer.info.render.triangles; n++; if (I.mover) { mv += I.mover.updateMs; mvN++; } }
              const sec = (performance.now() - t0) / 1000;
              const walkers = I.mover ? [...I.mover.patrols.keys()].filter(id => I.characters[id].group.visible) : [];
              let unit = null; if (I.mover) { const s0 = performance.now(); for (let i = 0; i < 2000; i++) I.mover.update(0.016); unit = (performance.now() - s0) / 2000; }
              let tickMs = null; { const s0 = performance.now(); for (let i = 0; i < 200; i++) I._tickResidents(0.016); tickMs = (performance.now() - s0) / 200; }
              return { fps: +(n / sec).toFixed(2), draws: Math.round(draws / n), tris: Math.round(tris / n), activeMixers: Object.values(I.characters).filter(c => c.group.visible && c.anim).length,
                walkers, movementUpdateMsAvgFrame: I.mover ? +(mv / Math.max(1, mvN)).toFixed(4) : null, movementUpdateMsUnit: unit == null ? null : +unit.toFixed(5),
                perWalkerMs: unit != null && walkers.length ? +(unit / walkers.length).toFixed(5) : null, tickResidentsMs: +tickMs.toFixed(4) }; }""", MOVE_ZONE[kind])
            res[f'{kind}_{t}'] = r
            log('perf', tag, kind, t, r)
            await pg.close()
    R['perf'][tag] = res
    save(); await ctx.close()

# ---------------------------------------------------------------- part 6
FOLLOW_JS = r"""([id, view, dist]) => { const I = window.DHT.interior, c = I.characters[id]; const g = c.group.position, yaw = c.group.rotation.y;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);  // 正面（facing）
  const base = { side: Math.PI / 2, oblique: Math.PI / 4, front: 0, back: Math.PI }[view];
  // 左右どちらから見るか：カメラが同じ区画の中・壁や家具の当たり判定の外に入る方（列車の廊下は幅 1.2 m なので近めに）
  const free = (x, z) => I.zoneAt(x, z).id === c.roomId && !I.colliders.some(q => q.enabled && x > q.min.x - 0.05 && x < q.max.x + 0.05 && z > q.min.z - 0.05 && z < q.max.z + 0.05);
  let pick = null;
  for (const d of [dist, dist * 0.8, dist * 0.65, dist * 0.5]) { for (const sgn of [1, -1]) { const ang = base * sgn; const dx = fx * Math.cos(ang) - fz * Math.sin(ang), dz = fx * Math.sin(ang) + fz * Math.cos(ang);
    if (free(g.x + dx * d, g.z + dz * d)) { pick = [dx * d, dz * d]; break; } } if (pick) break; }
  if (!pick) { const dx = fx * Math.cos(base) - fz * Math.sin(base), dz = fx * Math.sin(base) + fz * Math.cos(base); pick = [dx * dist * 0.5, dz * dist * 0.5]; }
  const h = c.anim?.walkBox?.h ?? 0.5;
  I._freeze = true; I.camera.position.set(g.x + pick[0], h * 0.75, g.z + pick[1]); I.camera.lookAt(g.x, h * 0.45, g.z); I._visKey = null; I.update(0.0);
  return { pos: [+g.x.toFixed(2), +g.z.toFixed(2)], yaw: +yaw.toFixed(3), walking: !!c.anim?.walking, clip: c.currentClip }; }"""

async def part6(b):
    order = ['monkey', 'duck', 'squirrel', 'dog', 'cat', 'tiger', 'rabbit']
    when = {'train': {'monkey': '1130', 'duck': '2030', 'squirrel': '1530', 'dog': '0830', 'cat': '1730', 'tiger': '0230', 'rabbit': '1030'},
            'ship': {'monkey': '1030', 'duck': '2030', 'squirrel': '1530', 'dog': '0830', 'cat': '1730', 'tiger': '2230', 'rabbit': '0630'}}
    for kind in OPT.get('shotKinds', 'train,ship').split(','):
        ctx = await b.new_context(viewport={'width': 960, 'height': 640})
        pg = await load(ctx, '?debug=1&time=1130&timeMode=day')
        await A.enter(pg, kind)
        for id in order:
            await pg.evaluate(f"window.DHT.debug.setTime('{when[kind][id]}')")
            await tick(pg, 60)
            views = ['side', 'oblique', 'front'] if id in ('monkey', 'duck') else ['side', 'oblique']
            frames = 4 if id in ('monkey', 'duck') else 2
            info = []
            for f in range(frames):
                await tick(pg, 3 if id == 'duck' else 4)  # 1 周を数コマに分ける
                for v in views:
                    x = await pg.evaluate(FOLLOW_JS, [id, v, 0.95 if kind == 'train' else 1.3])  # 列車は廊下の中に入る距離まで近づける
                    await pg.wait_for_timeout(150)
                    p = f'{OUT}/walk_{kind}_{CODE[id]}_{v}_{f}.png'  # 配布の ZIP では容量のため JPEG に変換
                    await pg.screenshot(path=p)
                    info.append({'view': v, 'frame': f, **x, 'file': os.path.basename(p)})
            await pg.evaluate("window.DHT.interior._freeze = false")
            R['shots'][f'{kind}_{CODE[id]}'] = info
            log('shot', kind, CODE[id], len(info))
        await ctx.close()
    save()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=A.ARGS)
        for part in PARTS:
            await {'0': part0, '1': part1, '2': part2, '3': part3, '5': part5, '6': part6}[part](b)
        await b.close()
    save()
    log('TOTAL mismatches', len(R['mismatches']), 'page errors', len(R['errors']))

if __name__ == '__main__':
    asyncio.run(main())
