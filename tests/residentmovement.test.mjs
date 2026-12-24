// 【Phase 4B】Animation Inventory・movement eligibility・waypoint の単体テスト（node --test tests/residentmovement.test.mjs）
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { writeFileSync, mkdirSync } from 'node:fs';
import { RESIDENT_ANIMATIONS } from '../js/interior/data/residentanimations.js';
import { MOVEMENT_LOCATIONS, MOVEMENT_ROUTES, WALK_TUNING, movementEligibility, routeLength, pointAt, projectOnRoute, stepPatrol, headingOf, ResidentMover } from '../js/interior/residentmovement.js';
import { RESIDENT_PLACEMENTS, LOCATION_ZONES } from '../js/interior/residentplacement.js';
import { getAllResidentStates, RESIDENT_IDS, VEHICLE_TYPES, getResidentState } from '../js/residentschedule.js';
import { inventory, classify } from '../tools/glb_anim_inventory.mjs';

// 【Phase 4D】asset / fixture のパスは repo のルート（このファイルの 1 つ上）基準。どこから実行しても同じ（process.cwd() に依存しない）
const fromRoot = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const OUT = process.env.QA_OUT;

test('Animation Inventory：9 人全員の GLB を解析でき、生成ファイルと一致（resident missing / GLB load failure / clip inventory failure = 0）', () => {
  let missing = 0, loadFail = 0, invFail = 0;
  const rows = {};
  for (const id of RESIDENT_IDS) {
    const reg = RESIDENT_ANIMATIONS[id];
    if (!reg) { missing++; continue; }
    let inv;
    try { inv = inventory(fromRoot(reg.model)); } catch { loadFail++; continue; }
    const cl = classify(inv);
    if (JSON.stringify(cl.clips) !== JSON.stringify(reg.clips.map((c) => c.name)) || cl.walk !== reg.walk || cl.idle !== reg.idle) invFail++;
    rows[id] = { bones: inv.bones, clips: inv.clips.map((c) => `${c.name} ${c.duration}s`), idle: cl.idle, walk: cl.walk, rootMotion: cl.walkRootMotion };
  }
  assert.equal(missing, 0);
  assert.equal(loadFail, 0);
  assert.equal(invFail, 0);
  if (OUT) { mkdirSync(OUT, { recursive: true }); writeFileSync(`${OUT}/inventory_static.json`, JSON.stringify(rows, null, 1)); }
});

test('walk clip は GLB の実データで判定（名前を決め打ちしない）：Walk を持つのは C・S・H・Y・A・Sy・M・D、root motion なし', () => {
  const walkers = RESIDENT_IDS.filter((id) => RESIDENT_ANIMATIONS[id].walk);
  // 【Phase 4C】A・Sy・M の Walk asset を統合（hachiware_cat / baby_tiger / rabbit.glb）。D・リンさんは Walk なし
  assert.deepEqual(walkers.sort(), ['cat', 'dog', 'duck', 'monkey', 'pony', 'rabbit', 'squirrel', 'tiger']);
  for (const id of walkers) assert.match(RESIDENT_ANIMATIONS[id].walkRootMotion, /^in-place/);
  assert.equal(RESIDENT_ANIMATIONS.rin.walk, null); // 【PonyWalk】D に Walk を追加（旧：D・リンさんとも null）
  assert.equal(RESIDENT_ANIMATIONS.rin.clips.length, 0); // リンさんは clip 無し（骨を回した座り姿勢）
});

test('全 1440 分 × 9 人 × train / ship：movement zone に入った住人の walk 可否が必ず決まる（unknown movement state = 0）', () => {
  const res = {};
  for (const v of VEHICLE_TYPES) {
    let entries = 0, unknown = 0, patrol = 0, stationary = 0;
    const who = {};
    for (let m = 0; m < 1440; m++) for (const s of getAllResidentStates(m, v)) {
      if (s.location !== MOVEMENT_LOCATIONS[v]) continue;
      entries++;
      const el = movementEligibility(v, s.residentId);
      if (!el.known) unknown++;
      else if (el.eligible) patrol++;
      else stationary++;
      who[s.residentId] = el.eligible ? 'patrol' : `stationary (${el.reason})`;
    }
    res[v] = { checked: 1440 * 9, movementEntries: entries, unknown, patrolMinutes: patrol, stationaryMinutes: stationary, residents: who };
    assert.equal(unknown, 0);
    // 【schedule 改定】movement zone に入るのは Walk 対象の 7 人（C・S・H・Y・A・Sy・M）【PonyWalk】+ D（12:15–12:45）
    assert.deepEqual(Object.keys(who).sort(), ['cat', 'dog', 'duck', 'monkey', 'pony', 'rabbit', 'squirrel', 'tiger']);
    // 【Phase 4C】7 人全員が patrol（missing movement configuration = 0）
    for (const id of ['cat', 'dog', 'duck', 'monkey', 'pony', 'rabbit', 'squirrel', 'tiger']) assert.equal(who[id], 'patrol', `${v} ${id}`);
    assert.equal(stationary, 0);
  }
  if (OUT) writeFileSync(`${OUT}/movement_mapping.json`, JSON.stringify(res, null, 1));
});

test('経路：movement zone の中・Phase 4A の静止している住人の slot から離れている・手すり / 扉から離れている', () => {
  const zoneRect = { train: { x0: -8, x1: 9, z0: 3.1, z1: 4.3 }, ship: { x0: 14.85, x1: 19.93, z0: -1.48, z1: 9.62 } };
  const inZoneMinutes = Object.fromEntries(VEHICLE_TYPES.map((v) => [v, Object.fromEntries(RESIDENT_IDS.map((id) => [id, 0]))]));
  for (const v of VEHICLE_TYPES) for (let m = 0; m < 1440; m++) for (const s of getAllResidentStates(m, v)) if (s.location === MOVEMENT_LOCATIONS[v]) inZoneMinutes[v][s.residentId]++;
  for (const v of VEHICLE_TYPES) {
    const statics = RESIDENT_PLACEMENTS[v][MOVEMENT_LOCATIONS[v]];
    for (const [id, pts] of Object.entries(MOVEMENT_ROUTES[v])) {
      const L = routeLength(pts);
      for (let s = 0; s <= L; s += 0.05) {
        const q = pointAt(pts, s);
        const r = zoneRect[v];
        assert.ok(q.x > r.x0 + 0.5 && q.x < r.x1 - 0.5 && q.z > r.z0 + 0.25 && q.z < r.z1 - 0.5, `${v} ${id} ${q.x},${q.z}`);
        for (const [sid, p] of Object.entries(statics)) {
          if (movementEligibility(v, sid).eligible) continue; // 歩く住人どうし（同時にいない）は別に
          if (!inZoneMinutes[v][sid]) continue; // 【Phase 4C】その場所に来ない住人の slot（D は schedule 改定で 0 分）は静止している住人ではない
          const clear = sid === 'pony' ? 0.4 : 0.35;
          assert.ok(Math.hypot(q.x - p.x, q.z - p.z) > clear, `${v} ${id} near ${sid} at ${q.x.toFixed(2)},${q.z.toFixed(2)}`);
        }
      }
    }
  }
  // 列車：扉（z 2.94〜3.2）・仔馬の当たり判定（z 3.70〜）の間の lane
  // 【PonyWalk】D は両端だけ廊下の中央へ寄る別の route（壁との距離は tests/ponywalk_phase.test.mjs で体の向きごと確かめる）
  for (const [id, pts] of Object.entries(MOVEMENT_ROUTES.train)) if (id !== 'pony') for (const [, z] of pts) assert.ok(z - 0.2 > 3.2 && z + 0.2 < 3.7);
  // 船：手すり z -1.48 / 9.62・船尾 x 19.93 から 0.6 m 以上
  for (const pts of Object.values(MOVEMENT_ROUTES.ship)) for (const [x, z] of pts) assert.ok(z > -1.48 + 0.6 && z < 9.62 - 0.6 && x < 19.93 - 0.6 && x > 16.05 + 0.6);
});

test('ping-pong：端で反転（teleport しない）・一定の速さ・往復が決定論的', () => {
  const pts = MOVEMENT_ROUTES.train.squirrel;
  const L = routeLength(pts);
  const run = () => {
    const st = { s: projectOnRoute(pts, -2.4, 3.95), dir: 1, turning: false };
    const xs = [];
    let prev = pointAt(pts, st.s), maxStep = 0, reversals = 0, lastDir = 1;
    for (let k = 0; k < 20000; k++) {
      stepPatrol(st, pts, L, WALK_TUNING.squirrel.speed, 0.05, st.turning ? 0.1 : 0);
      const q = pointAt(pts, st.s);
      maxStep = Math.max(maxStep, Math.hypot(q.x - prev.x, q.z - prev.z));
      prev = q;
      if (st.dir !== lastDir) { reversals++; lastDir = st.dir; }
      if (k % 500 === 0) xs.push(+q.x.toFixed(4));
    }
    return { xs, maxStep, reversals };
  };
  const a = run(), b = run();
  assert.deepEqual(a.xs, b.xs); // 乱数なし
  assert.ok(a.maxStep <= WALK_TUNING.squirrel.speed * 0.05 + 1e-9);
  assert.ok(a.reversals >= 4);
});

test('速さ・timeScale：stance（実ブラウザで測った接地中の足の速さ）× timeScale、極端な値でない', () => {
  for (const [id, t] of Object.entries(WALK_TUNING)) {
    assert.ok(Math.abs(t.speed - t.stance * t.timeScale) < 0.005, id);
    assert.ok(t.timeScale >= 0.8 && t.timeScale <= 1.3, id);
    assert.ok(t.speed > 0.08 && t.speed < 0.6, id);
  }
});

test('heading：進む方向を向く（0 = -Z、+π/2 = -X）', () => {
  assert.ok(Math.abs(headingOf(0, -1)) < 1e-9);
  assert.ok(Math.abs(headingOf(-1, 0) - Math.PI / 2) < 1e-9);
  assert.ok(Math.abs(Math.abs(headingOf(0, 1)) - Math.PI) < 1e-9);
});

/* ResidentMover（3D 無しのモック）：movement zone で walk がある住人だけ patrol、出たら止める、vehicle 別 */
function mock(kind) {
  const I = { kind, characters: {}, _layoutCharacter() {} };
  for (const id of RESIDENT_IDS) {
    const walk = RESIDENT_ANIMATIONS[id].walk;
    I.characters[id] = {
      id, isPlaceholder: false, anim: {}, moving: false, walking: false, seat: { x: 0, y: 0, z: 0, facing: 0 }, facing: 0,
      group: { visible: true, position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }, rotation: { y: 0 } },
      currentClip: 'idle', prepareWalk: (n) => n === walk, setWalking(on) { this.walking = on; }, setWalkRate() {},
    };
  }
  return I;
}

test('ResidentMover：Corridor の S → patrol、リンさん → stationary（walk clip なし）、Room → static（walk 停止）', () => {
  const I = mock('train');
  const M = new ResidentMover(I);
  const S = I.characters.squirrel;
  Object.assign(S.seat, RESIDENT_PLACEMENTS.train.Corridor.squirrel);
  M.onPlaced(S, 'Corridor');
  assert.equal(M.status.squirrel.movement, 'patrol');
  assert.ok(S.walking && S.moving);
  assert.ok(Math.abs(S.group.position.z - 3.47) < 1e-9); // 【Phase 4C】列車は 1 本の CORRIDOR route（z 3.47）を共有
  assert.equal(M.status.squirrel.route, 'CORRIDOR');
  const x0 = S.group.position.x;
  for (let i = 0; i < 40; i++) M.update(0.05);
  assert.notEqual(S.group.position.x, x0);
  // 【Phase 4C】A は Walk を持つので patrol の対象。walk clip の無いリンさん（Corridor に来ない。【PonyWalk】旧：D）を直接置いて stationary fallback を確認
  M.onPlaced(I.characters.rin, 'Corridor');
  assert.equal(M.status.rin.movement, 'stationary');
  assert.equal(M.status.rin.reason, 'no usable walk clip');
  assert.equal(I.characters.rin.moving, false);
  M.onPlaced(S, 'Room2');
  assert.equal(M.status.squirrel.movement, 'static');
  assert.ok(!S.walking && !S.moving && !M.patrols.has('squirrel'));
  // 見えない間は進まない
  M.onPlaced(S, 'Corridor');
  S.group.visible = false;
  const s0 = M.patrols.get('squirrel').state.s;
  for (let i = 0; i < 40; i++) M.update(0.05);
  assert.equal(M.patrols.get('squirrel').state.s, s0);
  assert.equal(M.updatedCount, 0);
});

test('ResidentMover：船は Aft Observation Deck（Corridor では歩かない）・船の経路', () => {
  const I = mock('ship');
  const M = new ResidentMover(I);
  const Y = I.characters.dog;
  Object.assign(Y.seat, RESIDENT_PLACEMENTS.ship['Aft Observation Deck'].dog);
  M.onPlaced(Y, 'Aft Observation Deck');
  assert.equal(M.status.dog.movement, 'patrol');
  assert.deepEqual(M.patrols.get('dog').pts, MOVEMENT_ROUTES.ship.dog);
  M.onPlaced(I.characters.squirrel, 'Corridor'); // 船の schedule には無い location → static
  assert.equal(M.status.squirrel.movement, 'static');
  // 【schedule 改定】Dさんは甲板に来ない（08:30 は Dining & Lounge）
  assert.equal(getResidentState('pony', 510, 'ship').location, 'Dining & Lounge');
  assert.equal(getResidentState('rabbit', 600, 'ship').location, 'Aft Observation Deck'); // 【Collection】船の M の 5:00 台は列車と同じ自分の部屋・10:00 から Aft（旧：330）
  // 【Phase 4C】Y と M はどちらも STARBOARD。schedule では同時に来ないが、万一同時に来たら後から来た M は静止（route を 2 人で使わない）
  M.onPlaced(I.characters.rabbit, 'Aft Observation Deck');
  assert.equal(M.status.rabbit.movement, 'stationary');
  assert.match(M.status.rabbit.reason, /route STARBOARD occupied by dog/);
  // 05:30 の実際の組み合わせ（Y は甲板にいない）：A = PORT・M = STARBOARD で 2 人とも patrol
  //   【Collection】v5 の schedule では 5:00 台の A・M は自分の部屋（S が PORT を歩く）。ここは route の排他の確認として残す
  M.onPlaced(Y, 'Room2');
  M.onPlaced(I.characters.rabbit, 'Aft Observation Deck');
  assert.equal(M.status.rabbit.movement, 'patrol');
  assert.equal(M.status.rabbit.route, 'STARBOARD');
  assert.equal(LOCATION_ZONES.ship[MOVEMENT_LOCATIONS.ship], 'aft');
});
