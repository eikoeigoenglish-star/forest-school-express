// 【Phase 4C】7 人の walking resident・Train 1 route / Ship PORT + STARBOARD の単体テスト（repo のルートから：node --test tests/residentmovement_phase4c.test.mjs）
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { revertUX, readRevertedUX, UX_NEW_FILES } from './fixtures/ux/revert.mjs'; // 【UX】UX 5 点の行（【UX】印・begin〜end・UX_REPLACEMENTS）を先に戻してから従来どおり md5 を確かめる（期待値は変更なし）
import { RESIDENT_ANIMATIONS } from '../js/interior/data/residentanimations.js';
import {
  MOVEMENT_LOCATIONS, MOVEMENT_ROUTES, ROUTES, ROUTE_ASSIGNMENT, WALKING_RESIDENTS, WALK_TUNING, movementEligibility,
  routeLength, pointAt, projectOnRoute, stepPatrol, ResidentMover,
} from '../js/interior/residentmovement.js';
import { RESIDENT_PLACEMENTS } from '../js/interior/residentplacement.js';
import { getAllResidentStates, getResidentState, RESIDENT_IDS, VEHICLE_TYPES, validateResidentSchedule, getAllRoomStates } from '../js/residentschedule.js';
import { inventory, classify } from '../tools/glb_anim_inventory.mjs';

const CODE = { monkey: 'C', squirrel: 'S', duck: 'H', dog: 'Y', cat: 'A', tiger: 'Sy', rabbit: 'M', pony: 'D', rin: 'Rin' };
const SEVEN = ['monkey', 'squirrel', 'duck', 'dog', 'cat', 'tiger', 'rabbit'];
// 【Phase 4D】asset / fixture のパスは repo のルート（このファイルの 1 つ上）基準。どこから実行しても同じ（process.cwd() に依存しない）
const fromRoot = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const md5 = (p) => createHash('md5').update(readRevertedUX(fromRoot(p))).digest('hex'); // 【UX】
const inZone = (v, m) => getAllResidentStates(m, v).filter((s) => s.location === MOVEMENT_LOCATIONS[v]).map((s) => s.residentId);
/** 【FullVoiceV5】実際に歩く住人：movement zone にいて、同じ route をまだ誰も使っていない（置く順 = RESIDENT_IDS の順。後の方は静止） */
const walkersAt = (v, m) => {
  const used = new Set();
  return inZone(v, m).filter((id) => {
    const r = ROUTE_ASSIGNMENT[v][id];
    if (!r || used.has(r)) return false;
    used.add(r);
    return true;
  });
};

/**
 * 歩いているときの体の大きさ（実ブラウザ：tests/qa/qa_phase4c_browser.py part 1 の sim、列車 11 + 船 10 の probe の最大を 1 cm 切り上げ）[m]
 *   R … walk 中の Box3 の、group の位置からいちばん遠い角までの距離（曲がり角・折り返しで向きを変える間も含む）
 *   HX / HZ … Box3 の group からの半幅（x / z、全姿勢の最大）。along / across … まっすぐ歩くときの進行方向 / 横方向の半幅
 */
const BODY = {
  monkey: { R: 0.26, HX: 0.20, HZ: 0.20, along: 0.20, across: 0.18 },
  squirrel: { R: 0.37, HX: 0.31, HZ: 0.31, along: 0.30, across: 0.19 },
  duck: { R: 0.27, HX: 0.22, HZ: 0.22, along: 0.22, across: 0.15 },
  dog: { R: 0.40, HX: 0.35, HZ: 0.35, along: 0.35, across: 0.15 },
  cat: { R: 0.40, HX: 0.34, HZ: 0.33, along: 0.34, across: 0.18 },
  tiger: { R: 0.37, HX: 0.34, HZ: 0.34, along: 0.34, across: 0.14 },
  pony: { R: 0.50, HX: 0.48, HZ: 0.48, along: 0.48, across: 0.15 }, // 【PonyWalk】実ブラウザの walkBox 0.29 × 0.94 m を切り上げ
  rabbit: { R: 0.28, HX: 0.24, HZ: 0.24, along: 0.24, across: 0.14 },
};
const BODY_R = Object.fromEntries(Object.entries(BODY).map(([k, v]) => [k, v.R]));
const SAFETY = 0.3; // 2 人の体の間に残す余裕 [m]

/** 2 本の折れ線の最短距離（線分どうし） */
function segDist(a, b, c, d) {
  const pd = (p, q, r) => { const dx = r[0] - q[0], dz = r[1] - q[1], L = dx * dx + dz * dz; const t = L ? Math.max(0, Math.min(1, ((p[0] - q[0]) * dx + (p[1] - q[1]) * dz) / L)) : 0; return Math.hypot(q[0] + dx * t - p[0], q[1] + dz * t - p[1]); };
  const cross = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  if (Math.sign(cross(a, b, c)) !== Math.sign(cross(a, b, d)) && Math.sign(cross(c, d, a)) !== Math.sign(cross(c, d, b))) return 0;
  return Math.min(pd(a, c, d), pd(b, c, d), pd(c, a, b), pd(d, a, b));
}
function polyDist(P, Q) {
  let m = Infinity;
  for (let i = 1; i < P.length; i++) for (let j = 1; j < Q.length; j++) m = Math.min(m, segDist(P[i - 1], P[i], Q[j - 1], Q[j]));
  return m;
}

test('7 resident Walk availability：C・S・H・Y・A・Sy・M に GLB 実在の Walk（ループ・in-place）、inventory 生成物と GLB が一致', () => {
  for (const id of SEVEN) {
    const reg = RESIDENT_ANIMATIONS[id];
    assert.equal(reg.walk, 'Walk', id);
    assert.match(reg.walkRootMotion, /^in-place/, id);
    const cl = classify(inventory(fromRoot(reg.model)));
    assert.equal(cl.walk, 'Walk', id);
    assert.deepEqual(cl.clips, reg.clips.map((c) => c.name), id);
  }
  // 統合した 3 つの asset の clip（実 GLB）
  assert.deepEqual(RESIDENT_ANIMATIONS.tiger.clips.map((c) => c.name), ['idle', 'tail_wag', 'blink', 'Walk']);
  assert.deepEqual(RESIDENT_ANIMATIONS.cat.clips.map((c) => c.name), ['idle', 'blink', 'tail_wag', 'Walk']);
  assert.deepEqual(RESIDENT_ANIMATIONS.rabbit.clips.map((c) => c.name), ['idle', 'blink', 'ear_twitch', 'nose_twitch', 'Walk']);
  // 統合した GLB は添付の完成 asset そのもの（再 retarget・再制作していない）
  assert.equal(md5('models/characters/baby_tiger.glb'), '25ab47d7675dd5a1fd6a3ade5115e68d');
  assert.equal(md5('models/characters/hachiware_cat.glb'), 'c8cdc21faf0c9594c7649f93b1ba0224');
  assert.equal(md5('models/characters/rabbit.glb'), '399b82b3c4b3ffa8786a90d3ddd64f3d');
  // 既存 Walk の 4 人の GLB は無変更
  // 【Phase B】monkey.glb・squirrel.glb は Phase A より前に正式採用した polished 版へ差し替え済み（旧版は同梱の monkey_before.glb = f6f78aba… / squirrel_before.glb = 4aef79fa…）
  assert.equal(md5('models/characters/monkey.glb'), '718031283449d9dee651d31ee87f0b99');
  assert.equal(md5('models/characters/squirrel.glb'), '2dc05c3246a0c98c9479aca62f5dae9a');
  assert.equal(md5('models/characters/duck.glb'), '3949686d175ffd3eba010869ab72a923');
  assert.equal(md5('models/characters/dog.glb'), 'f55d93b60865bd0d7efc95d9d9fc3d1d');
  assert.deepEqual([...WALKING_RESIDENTS].sort(), [...SEVEN, 'pony'].sort()); // 【PonyWalk】+ D
  const missing = RESIDENT_IDS.filter((id) => RESIDENT_ANIMATIONS[id].walk == null).sort();
  assert.deepEqual(missing, ['rin']); // missing Walk はリンさんだけ【PonyWalk】旧：D・リンさん
});

test('D walker【PonyWalk】：Walk・route・WALK_TUNING あり。movement zone にいるのは 12:15–12:45 の 30 分だけ（列車・船）。リンさんは対象外のまま', () => {
  // 旧：D non-walker（Walk なし・route なし・WALK_TUNING なし・schedule 0 分）。2026-12-24 のご指示で D も歩く
  assert.equal(RESIDENT_ANIMATIONS.pony.walk, 'Walk');
  assert.ok(WALK_TUNING.pony.speed > 0);
  for (const v of VEHICLE_TYPES) {
    assert.equal(ROUTE_ASSIGNMENT[v].pony, v === 'train' ? 'CORRIDOR_D' : 'PORT');
    assert.equal(movementEligibility(v, 'pony').eligible, true);
    const at = [];
    for (let m = 0; m < 1440; m++) if (inZone(v, m).includes('pony')) at.push(m);
    assert.deepEqual([at.length, at[0], at.at(-1)], [30, 735, 764], v);
  }
  assert.equal(WALK_TUNING.rin, undefined);
  for (const v of VEHICLE_TYPES) assert.equal(ROUTE_ASSIGNMENT[v].rin, undefined);
});

test('movement configuration coverage：movement zone にいる全 resident-minute で Walk clip・route・WALK_TUNING・route assignment がそろう（missing = 0）', () => {
  for (const v of VEHICLE_TYPES) {
    let entries = 0, missing = 0;
    for (let m = 0; m < 1440; m++) for (const id of inZone(v, m)) {
      entries++;
      const el = movementEligibility(v, id);
      if (!(el.eligible && el.clip === 'Walk' && el.route && el.tune && el.routeId === ROUTE_ASSIGNMENT[v][id])) missing++;
    }
    assert.equal(missing, 0, v);
    assert.ok(entries > 0);
  }
});

test('Train route coverage：7 人とも同じ 1 本の CORRIDOR route。Corridor の walker は各分 1 人以下', () => {
  assert.deepEqual(Object.keys(ROUTES.train), ['CORRIDOR', 'CORRIDOR_D']); // 【PonyWalk】D 専用の CORRIDOR_D（旧：CORRIDOR だけ）
  for (const id of SEVEN) {
    assert.equal(ROUTE_ASSIGNMENT.train[id], 'CORRIDOR');
    assert.equal(MOVEMENT_ROUTES.train[id], ROUTES.train.CORRIDOR); // 同じ配列
  }
  const seen = new Set();
  for (let m = 0; m < 1440; m++) {
    const w = inZone('train', m);
    // 【FullVoiceV5】v5 は 15:30–16:00 だけ S と M が同時に Corridor（master の行どおり）。1 本の route を歩くのは 1 人（M は静止：walkersAt）
    // 【UATFix】M の運動を 14:00–14:30 へ移した → S と M が同時に Corridor にいる分は無い（旧：15:30–16:00 は ['squirrel', 'rabbit']）
    assert.ok(w.length <= 1, `train ${m} ${w}`);
    assert.ok(walkersAt('train', m).length <= 1, `train walkers ${m}`);
    w.forEach((id) => seen.add(id));
  }
  assert.deepEqual([...seen].sort(), [...SEVEN, 'pony'].sort()); // 【PonyWalk】+ D。7 人全員が列車で歩く時間がある
  // 指定の時刻（§12）【FullVoiceV5】v5 の時刻（H の散歩は 20:00–20:30・20:30 はスムージーのイベントでラウンジ。旧：'2030': 'duck'）
  const want = { '0230': 'tiger', '0530': 'squirrel', '0630': 'cat', '0830': 'dog', '1030': 'rabbit', '1130': 'monkey', '1630': 'rabbit', '1730': 'cat', '2000': 'duck', '2200': 'tiger' }; // 【UATFix3】Sy は 22:30 から Dining & Lounge（散歩は 22:00–22:30 まで。旧：'2230': 'tiger'）
  for (const [t, id] of Object.entries(want)) assert.deepEqual(inZone('train', +t.slice(0, 2) * 60 + +t.slice(2)), [id], t);
  assert.deepEqual(walkersAt('train', 930), ['squirrel']);
  // 扉（z 2.94〜3.2）と外側の壁（z 4.2）の間・ラウンジの扉（x 8.94）・View Room の通路（x -6.54）の手前
  for (const [x, z] of ROUTES.train.CORRIDOR) assert.ok(z - 0.2 > 3.2 && z + 0.2 < 4.2 && x > -6.0 && x < 8.5);
});

test('Ship PORT assignment：A・S・C・Sy', () => {
  const port = Object.entries(ROUTE_ASSIGNMENT.ship).filter(([, r]) => r === 'PORT').map(([id]) => CODE[id]).sort();
  assert.deepEqual(port, ['A', 'C', 'D', 'S', 'Sy']); // 【PonyWalk】+ D
  for (const [x, z] of ROUTES.ship.PORT) assert.ok(z > 4.07); // 左舷（+Z）側
});

test('Ship STARBOARD assignment：M・Y・H', () => {
  const sb = Object.entries(ROUTE_ASSIGNMENT.ship).filter(([, r]) => r === 'STARBOARD').map(([id]) => CODE[id]).sort();
  assert.deepEqual(sb, ['H', 'M', 'Y']);
  for (const [x, z] of ROUTES.ship.STARBOARD) assert.ok(z < 4.07); // 右舷（-Z）側
});

test('Ship：同時に歩く住人はいない（【Collection】旧：A+M（05:00–07:00）・S+M（16:00–17:00）だけ）。同じ route を同時に 2 人が使う分 = 0。Aft の walker は 2 人以下', () => {
  const pairs = {};
  for (let m = 0; m < 1440; m++) {
    const w = inZone('ship', m);
    assert.ok(w.length <= 2, `ship ${m} ${w}`);
    const byRoute = {};
    for (const id of w) byRoute[ROUTE_ASSIGNMENT.ship[id]] = (byRoute[ROUTE_ASSIGNMENT.ship[id]] ?? 0) + 1;
    for (const n of Object.values(byRoute)) assert.ok(n <= 1, `ship ${m} same route ${w}`);
    if (w.length === 2) { const k = w.map((id) => CODE[id]).sort().join('+'); pairs[k] = (pairs[k] ?? 0) + 1; }
  }
  // 【UATFix】M の 15:30–16:00 の運動を 14:00 へ移した（S+M は 16:00–16:30 だけ。旧：60）
  // 【Collection】船の時間割を列車にそろえた（A・M の 5:00 台は自分の部屋・S の 16:00 は Room2）→ 船も同時に歩くのは 0 分（旧：{ 'A+M': 120, 'M+S': 30 }）
  assert.deepEqual(pairs, {});
});

test('Ship route 完全非交差：PORT / STARBOARD は path・曲がり角・端点・折り返しを共有しない（中心線 z 4.07 の両側）', () => {
  const P = ROUTES.ship.PORT, S = ROUTES.ship.STARBOARD;
  assert.equal(P.length, 4);
  assert.equal(S.length, 4);
  const d = polyDist(P, S);
  assert.ok(d > 2.5, `min distance ${d}`);
  for (const p of P) for (const q of S) assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) > 2.5); // waypoint（曲がり角・端点）どうし
  assert.ok(Math.min(...P.map((p) => p[1])) > 4.07 && Math.max(...S.map((p) => p[1])) < 4.07);
});

/** 2 人を同時に ping-pong させて（実際の開始位置 = Phase 4A の置き場所を route へ投影した点から）、中心距離の最小を返す */
function pairSim(a, b, seconds = 1200, dt = 0.05) {
  const mk = (id) => { const pts = MOVEMENT_ROUTES.ship[id], L = routeLength(pts), seat = RESIDENT_PLACEMENTS.ship['Aft Observation Deck'][id]; const s = projectOnRoute(pts, seat.x, seat.z); return { id, pts, L, sp: WALK_TUNING[id].speed, st: { s, dir: s < L / 2 ? 1 : -1, turning: false }, rev: 0 }; };
  const A = mk(a), B = mk(b);
  let minD = Infinity, crossing = 0;
  for (let t = 0; t < seconds; t += dt) {
    for (const w of [A, B]) { const d0 = w.st.dir; stepPatrol(w.st, w.pts, w.L, w.sp, dt, w.st.turning ? 0.1 : 0); if (w.st.dir !== d0) w.rev++; }
    const p = pointAt(A.pts, A.st.s), q = pointAt(B.pts, B.st.s);
    minD = Math.min(minD, Math.hypot(p.x - q.x, p.z - q.z));
    if (Math.sign(p.z - 4.07) === Math.sign(q.z - 4.07)) crossing++;
  }
  return { minD, crossing, revA: A.rev, revB: B.rev };
}

test('A+M route separation：体の半径の和 + 余裕より離れている（数往復）', () => {
  const r = pairSim('cat', 'rabbit');
  assert.ok(r.revA >= 6 && r.revB >= 6, JSON.stringify(r)); // 3 往復以上
  assert.equal(r.crossing, 0);
  assert.ok(r.minD > BODY_R.cat + BODY_R.rabbit + SAFETY, JSON.stringify(r));
});

test('S+M route separation：体の半径の和 + 余裕より離れている（数往復）', () => {
  const r = pairSim('squirrel', 'rabbit');
  assert.ok(r.revA >= 6 && r.revB >= 6, JSON.stringify(r));
  assert.equal(r.crossing, 0);
  assert.ok(r.minD > BODY_R.squirrel + BODY_R.rabbit + SAFETY, JSON.stringify(r));
  // どの 2 人の組み合わせでも（PORT 4 人 × STARBOARD 3 人）route の最短距離が体の半径の和 + 余裕より大きい
  const d = polyDist(ROUTES.ship.PORT, ROUTES.ship.STARBOARD);
  for (const p of ['cat', 'squirrel', 'monkey', 'tiger']) for (const s of ['rabbit', 'dog', 'duck']) assert.ok(d > BODY_R[p] + BODY_R[s] + SAFETY, `${p}+${s}`);
});

test('経路は甲板 / 廊下の当たり判定から体の半径以上離れている（手すり・ベンチ・係船柱・旗竿・扉・壁）', () => {
  const ship = [
    ['rail-s', 14.72, -2.05, 20, -1.48], ['rail-p', 14.72, 9.62, 20, 10.19], ['rail-stern', 19.93, -1.55, 20.5, 9.69], ['bench-s', 15.45, 0.8, 16.05, 2.6], ['bench-p', 15.45, 5.54, 16.05, 7.34],
    ['bollard', 19.55, -1.3, 19.75, -1.1], ['bollard', 19.55, 9.24, 19.75, 9.44], ['bollard', 19.55, 2.37, 19.75, 2.57], ['bollard', 19.55, 5.57, 19.75, 5.77], ['flagpole', 19.62, -1.28, 19.78, -1.12], ['gate-s', 14.28, -1.55, 14.85, -0.12], ['gate-p', 14.28, 8.26, 14.85, 9.69],
  ];
  const train = [['room1:door', -4.19, 2.94, -3.25, 3.2], ['room2:door', 0.13, 2.94, 1.07, 3.2], ['room3:door', 4.45, 2.94, 5.39, 3.2], ['corridor-inner', -6.54, 2.96, 9, 3.1], ['corridor-outer', -8.3, 4.2, 9, 4.82], ['partition', -6.56, -0.5, -6.4, 3]];
  const overlaps = (bx0, bz0, bx1, bz1, [, x0, z0, x1, z1]) => bx0 < x1 && bx1 > x0 && bz0 < z1 && bz1 > z0;
  for (const [v, cols] of [['ship', ship], ['train', train]]) for (const [rid, pts] of Object.entries(ROUTES[v])) {
    if (rid === 'CORRIDOR_D') continue; // 【PonyWalk】体の長い D は、向きまで追って tests/ponywalk_phase.test.mjs で確かめる（この箱は斜めの体を大きく見積もるため）
    const who = Object.entries(ROUTE_ASSIGNMENT[v]).filter(([, r]) => r === rid).map(([id]) => BODY[id]);
    const mx = (k) => Math.max(...who.map((b) => b[k]));
    // 向きを変える点：端点と、向きが変わる途中の waypoint（列車の途中の waypoint は一直線なので向きを変えない）
    const turns = pts.filter((p, i) => i === 0 || i === pts.length - 1 || Math.abs(Math.atan2(pts[i + 1][1] - p[1], pts[i + 1][0] - p[0]) - Math.atan2(p[1] - pts[i - 1][1], p[0] - pts[i - 1][0])) > 1e-3);
    const L = routeLength(pts);
    for (let s = 0; s <= L + 1e-9; s += 0.02) {
      const q = pointAt(pts, s);
      const turning = turns.some(([x, z]) => Math.hypot(x - q.x, z - q.z) < 0.4);
      // 向きを変える場所：全姿勢の箱（HX × HZ）。まっすぐ：進行方向 along × 横 across の箱
      const [hx, hz] = turning ? [mx('HX'), mx('HZ')] : Math.abs(q.dx) > 0.5 ? [mx('along'), mx('across')] : [mx('across'), mx('along')];
      for (const c of cols) assert.ok(!overlaps(q.x - hx, q.z - hz, q.x + hx, q.z + hz, c), `${v} ${rid} ${q.x.toFixed(2)},${q.z.toFixed(2)} body box hits ${c[0]}`);
    }
  }
});

/* ResidentMover（3D 無しのモック） */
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
/** ResidentPlacer.sync と同じ順番（characters の順）で全員を置き直し、最後に afterPlaced */
function syncAt(I, M, minute) {
  for (const [id, c] of Object.entries(I.characters)) {
    const s = getResidentState(id, minute, I.kind);
    const pl = RESIDENT_PLACEMENTS[I.kind][s.location];
    if (pl && pl !== 'home' && pl[id]) Object.assign(c.seat, pl[id]);
    M.onPlaced(c, s.location);
  }
  M.afterPlaced();
}
/** 1 フレーム（train.js の向きの補間の代わりに、向きをすぐ目標へ） */
function upd(M, I, dt = 0.05) {
  M.update(dt);
  for (const c of Object.values(I.characters)) c.group.rotation.y = c.facing;
}
const hhmm = (t) => +t.slice(0, 2) * 60 + +t.slice(2);

for (const id of ['monkey', 'duck', 'cat', 'tiger', 'rabbit']) {
  test(`${CODE[id]} walking：列車 Corridor と船 Aft で patrol（Walk・WALK_TUNING の速さ・割り当てた route）・進む・ping-pong`, () => {
    for (const v of VEHICLE_TYPES) {
      const I = mock(v);
      const M = new ResidentMover(I);
      const c = I.characters[id];
      Object.assign(c.seat, RESIDENT_PLACEMENTS[v][MOVEMENT_LOCATIONS[v]][id]); // Phase 4A の静止 placement を出発点に
      M.onPlaced(c, MOVEMENT_LOCATIONS[v]);
      assert.equal(M.status[id].movement, 'patrol', v);
      assert.equal(M.status[id].route, ROUTE_ASSIGNMENT[v][id]);
      const p = M.patrols.get(id);
      assert.equal(p.speed, WALK_TUNING[id].speed);
      assert.equal(p.pts, ROUTES[v][ROUTE_ASSIGNMENT[v][id]]);
      assert.ok(Math.abs(p.state.s - projectOnRoute(p.pts, RESIDENT_PLACEMENTS[v][MOVEMENT_LOCATIONS[v]][id].x, RESIDENT_PLACEMENTS[v][MOVEMENT_LOCATIONS[v]][id].z)) < 1e-9);
      assert.ok(c.walking && c.moving);
      const x0 = c.group.position.x, z0 = c.group.position.z;
      let rev = 0, d0 = p.state.dir;
      for (let i = 0; i < 6000; i++) { upd(M, I); if (p.state.dir !== d0) { rev++; d0 = p.state.dir; } }
      assert.ok(Math.hypot(c.group.position.x - x0, c.group.position.z - z0) > 0 || rev > 0);
      assert.ok(rev >= 2, `${v} ${id} reversals ${rev}`);
    }
  });
}

test('time transition：境目の分（§26）で walker の集合・route が schedule と一致し、前の route / animation / patrol state が残らない（交代も同じ分で）', () => {
  const B = ['0559', '0600', '0659', '0700', '0959', '1000', '1059', '1100', '1559', '1600', '1659', '1700', '1759', '1800', '1959', '2000', '2059', '2100', '2159', '2200'];
  for (const v of VEHICLE_TYPES) {
    const I = mock(v);
    const M = new ResidentMover(I);
    for (const t of B) {
      syncAt(I, M, hhmm(t));
      for (let i = 0; i < 20; i++) M.update(0.05);
      const want = walkersAt(v, hhmm(t)).sort(); // 【FullVoiceV5】旧：inZone（v5 の列車 15:30–16:00 は S が歩き M は静止）
      assert.deepEqual([...M.patrols.keys()].sort(), want, `${v} ${t}`);
      for (const id of RESIDENT_IDS) {
        const c = I.characters[id];
        if (want.includes(id)) { assert.equal(M.status[id].route, ROUTE_ASSIGNMENT[v][id]); assert.ok(c.walking && c.moving); }
        else { assert.ok(!c.walking && !c.moving, `${v} ${t} ${id} still walking`); assert.ok(!M.patrols.has(id)); }
      }
      assert.equal(M._blocked.size, inZone(v, hhmm(t)).length - want.length); // 【FullVoiceV5】静止で待つのは同じ route の 2 人目だけ（旧：0）
    }
  }
});

test('debug.setTime 相当：任意の時刻へ飛んでも、その場で walker・route が決まる（順番に依存しない・前の時刻の route が残らない）', () => {
  const J = ['0230', '1630', '0530', '2030', '1130', '1030', '0630', '1730', '0830', '2230', '1230', '0230'];
  for (const v of VEHICLE_TYPES) {
    const I = mock(v);
    const M = new ResidentMover(I);
    for (const t of J) {
      syncAt(I, M, hhmm(t));
      const want = walkersAt(v, hhmm(t)).sort(); // 【FullVoiceV5】旧：inZone
      assert.deepEqual([...M.patrols.keys()].sort(), want, `${v} ${t}`);
      for (const id of want) assert.equal(M.patrols.get(id).pts, ROUTES[v][ROUTE_ASSIGNMENT[v][id]]);
    }
  }
});

test('vehicle switch：列車と船の mover は別。船の patrol は船の route だけ、列車の route 座標を持ち込まない（逆も）', () => {
  const T = mock('train'), S = mock('ship');
  const MT = new ResidentMover(T), MS = new ResidentMover(S);
  // 【FullVoiceV5】v5 で船の S・M が同時に甲板を歩くのは 15:30–16:30（列車の 16:00 は M だけ）→ 16:00 で確認（旧：16:30）
  syncAt(T, MT, hhmm('1630')); // 【AromaNight】旧：1600
  for (let i = 0; i < 400; i++) MT.update(0.05);
  syncAt(S, MS, hhmm('1630')); // 【AromaNight】M の運動は 16:30 から（旧：1600）
  for (let i = 0; i < 400; i++) MS.update(0.05);
  const trainPts = new Set(Object.values(ROUTES.train)), shipPts = new Set(Object.values(ROUTES.ship));
  assert.deepEqual([...MT.patrols.keys()], ['rabbit']);
  assert.deepEqual([...MS.patrols.keys()].sort(), ['rabbit']); // 【Collection】船の S の 16:00 は列車と同じ Room2（旧：['rabbit', 'squirrel']）
  for (const p of MT.patrols.values()) assert.ok(trainPts.has(p.pts) && !shipPts.has(p.pts));
  for (const p of MS.patrols.values()) assert.ok(shipPts.has(p.pts) && !trainPts.has(p.pts));
  assert.ok(T.characters.rabbit.group.position.x < 9 && S.characters.rabbit.group.position.x > 14.8);
  MT.dispose();
  assert.equal(MT.patrols.size, 0);
  assert.ok(!T.characters.rabbit.moving);
  assert.equal(MS.patrols.size, 1); // 列車の dispose は船に影響しない（【Collection】旧：2）
});

test('movement zone culling：見えない間は進まない（update しない）、見えると続きから進む', () => {
  const I = mock('ship');
  const M = new ResidentMover(I);
  // 【Collection】船の 5:30 に甲板を歩くのは列車と同じ S だけ（旧：A・M の 2 人）
  syncAt(I, M, hhmm('0530'));
  assert.deepEqual([...M.patrols.keys()].sort(), ['squirrel']);
  for (let i = 0; i < 20; i++) M.update(0.05);
  const s0 = Object.fromEntries([...M.patrols].map(([id, p]) => [id, p.state.s]));
  for (const id of ['squirrel']) I.characters[id].group.visible = false;
  for (let i = 0; i < 100; i++) M.update(0.05);
  assert.equal(M.updatedCount, 0);
  for (const [id, p] of M.patrols) assert.equal(p.state.s, s0[id]);
  for (const id of ['squirrel']) I.characters[id].group.visible = true;
  for (let i = 0; i < 10; i++) M.update(0.05);
  assert.equal(M.updatedCount, 1);
  for (const [id, p] of M.patrols) { const d = Math.abs(p.state.s - s0[id]); assert.ok(d > 0 && d <= p.speed * 0.5 + 1e-9, `${id} ${d}`); }
});

test('C / H placement：schedule 改定で追加した静止 placement（Corridor / Aft）を維持し、歩き始めの位置はそこを route へ投影した点', () => {
  assert.deepEqual(RESIDENT_PLACEMENTS.train.Corridor.monkey, RESIDENT_PLACEMENTS.train.Corridor.squirrel); // corr-b を共有
  assert.deepEqual(RESIDENT_PLACEMENTS.train.Corridor.duck, RESIDENT_PLACEMENTS.train.Corridor.cat); // corr-c
  assert.deepEqual(RESIDENT_PLACEMENTS.ship['Aft Observation Deck'].monkey, RESIDENT_PLACEMENTS.ship['Aft Observation Deck'].squirrel); // bench-s1
  assert.deepEqual(RESIDENT_PLACEMENTS.ship['Aft Observation Deck'].duck, RESIDENT_PLACEMENTS.ship['Aft Observation Deck'].rabbit); // bench-p1
  assert.equal(md5('js/interior/residentplacement.js'), '1cff931fc7c16920845b8c773d1d7ea8'); // Phase 4C で無変更。【Phase A】列車 Lounge の延長で席の x を +LOUNGE_BAY（差分を戻すと baseline 33572bcb… に一致することは tests/lounge_extension_phaseA.test.mjs で確認）
});

test('schedule regression：TSV・生成物・resolver は baseline と同一。gap 0・overlap 0・定員超過 0・Lock mismatch 0・Lock 区間 unchanged・movement の在席 = 承認済みの表', () => {
  assert.equal(md5('data/residents/dht_express_resident_schedule_train_with_dynamic_lock.tsv'), '8e72946a089cd55bc56ea4ea9d7e55bd');
  assert.equal(md5('data/residents/dht_express_resident_schedule_ship_with_dynamic_lock.tsv'), '01f31f765af8c9ee7bc1df5af0924c8f');
  assert.equal(md5('js/interior/data/residentschedule.js'), 'b098a12b8006878910f38351dcd238ca');
  assert.equal(md5('js/residentschedule.js'), 'a6276544174ec62cc13fff8b5974aa1e');
  assert.equal(md5('js/interior/roomaccess.js'), '07b7dbf4e47786f566aa2f85cd98c3ca');
  let checked = 0;
  for (const v of VEHICLE_TYPES) {
    const r = validateResidentSchedule({ vehicle: v });
    assert.ok(r.ok, v);
    assert.equal(r.gaps.length + r.overlaps.length + r.mismatches.length + r.overCapacity.length + r.lockMismatches.length + r.lockOutsideRoom.length, 0);
    checked += r.checked;
    // Lock 区間（schedule 改定の after と同じ）
    // 【FullVoiceV5】v5 の承認済みの表（tests/fixtures/fullvoicev5/lock_intervals_v5.csv・tools/build_v5_fixtures.mjs）。旧：schedule_revision/lock_intervals_after_revision.csv
    // 【UATFix】UAT 後の表（tests/fixtures/uatfix/lock_intervals_uatfix.csv：リンさんの睡眠 1:00〜・夜中の 15 分は 4:30。旧：fullvoicev5/lock_intervals_v5.csv）
    // 【UATFix3】Sy の夜の Dining & Lounge を反映した表（tests/fixtures/uatfix3/lock_intervals_uatfix3.csv。Lock 区間は UATFix と同じ。旧：uatfix/lock_intervals_uatfix.csv）
    // 【Collection】会話の共通化（船の 5:00 台・16:00）を反映した表（tests/fixtures/collection/lock_intervals_collection.csv。旧：uatfix3/lock_intervals_uatfix3.csv）
    // 【UATFix4】A の起床 06:30・二度寝 09:45–10:15・昼寝 12:30–13:00 を反映した表（tests/fixtures/uatfix4/lock_intervals_uatfix4.csv：列車 Room3 に 09:45–10:15 の Lock が増える。旧：collection/lock_intervals_collection.csv）
    // 【DemureBreaker】列車の D は 09:30–11:00 に Room 3 で起きている → A・Sy の二度寝（09:45–10:15）でも Lock しない（tests/fixtures/demure/lock_intervals_demure.csv。旧：uatfix4/lock_intervals_uatfix4.csv）
    const csv = readFileSync(fromRoot('tests/fixtures/demure/lock_intervals_demure.csv'), 'utf8').trim().split('\n').slice(1).map((l) => l.match(/^(\w+),(\w+),"([^"]*)"/)).filter((m) => m[1] === v);
    assert.equal(csv.length, v === 'train' ? 3 : 4);
    for (const [, , room, after] of csv) assert.equal(r.lockTimes[room].join(' / '), after, `${v} ${room}`);
    // Lock = 「1 人以上・全員睡眠中」と TSV の Lock 列が全分一致
    for (let m = 0; m < 1440; m++) for (const rs of getAllRoomStates(m, v)) assert.equal(rs.locked, rs.tsvLocked, `${v} ${m} ${rs.roomId}`);
  }
  assert.equal(checked, 25920);
  // movement zone の在席（分ごと）= schedule 改定の QA の表
  // 【FullVoiceV5】v5 の表（tests/fixtures/fullvoicev5/movement_occupancy_v5.csv）。旧：schedule_revision/movement_occupancy_by_minute.csv
  // 【UATFix】UAT 後の表（tests/fixtures/uatfix/movement_occupancy_uatfix.csv。旧：fullvoicev5/movement_occupancy_v5.csv）
  // 【UATFix3】Sy は 3:30–4:00・22:30–24:00 に Corridor / Aft にいない（tests/fixtures/uatfix3/movement_occupancy_uatfix3.csv。旧：uatfix/movement_occupancy_uatfix.csv）
  // 【Collection】tests/fixtures/collection/movement_occupancy_collection.csv（旧：uatfix3/movement_occupancy_uatfix3.csv）
  // 【UATFix4】A の Corridor / Aft は 06:30–07:00（tests/fixtures/uatfix4/movement_occupancy_uatfix4.csv。旧：collection/movement_occupancy_collection.csv の 06:00–07:00）
  // 【PonyWalk】D の 12:15–12:45 を足した表（旧：uatfix4/movement_occupancy_uatfix4.csv。ほかの分は同じ）
  // 【AromaNight】M は 16:00–16:30 が Room3（旧：ponywalk/movement_occupancy_ponywalk.csv。ほかの分は同じ）
  const rows = readFileSync(fromRoot('tests/fixtures/aroma/movement_occupancy_aroma.csv'), 'utf8').trim().split('\n').slice(1).map((l) => l.split(','));
  assert.equal(rows.length, 1440);
  let maxT = 0, maxS = 0;
  for (const [m, , tc, tr, sc, sr] of rows) {
    const t = inZone('train', +m).map((id) => CODE[id]).sort(), s = inZone('ship', +m).map((id) => CODE[id]).sort();
    assert.equal(t.length, +tc);
    assert.equal(s.length, +sc);
    assert.deepEqual(t, (tr ? tr.split(/[+ ]+/) : []).sort(), `train ${m}`);
    assert.deepEqual(s, (sr ? sr.split(/[+ ]+/) : []).sort(), `ship ${m}`);
    maxT = Math.max(maxT, t.length);
    maxS = Math.max(maxS, s.length);
  }
  assert.equal(maxT, 1); // 【FullVoiceV5】列車 15:30–16:00 の S+M（旧：1）。歩くのは 1 人（上の Train route coverage）。【UATFix】S+M の重なりを解消（旧：2）
  assert.equal(maxS, 1); // 【Collection】船の甲板も同時に 1 人まで（列車と同じ時間割。旧：2）
});
