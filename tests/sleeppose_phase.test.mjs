// 【SleepPose】2026-12-30：睡眠中の寝姿（C・S・H・Y・A・Sy・M）。実際の GLB の骨で検査する（描画はブラウザで確認）
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../js/vendor/three.module.js';
import { SLEEP_POSES } from '../js/interior/data/sleepposes.js';
import { getResidentState } from '../js/residentschedule.js';
import { SleepPose, applyOps, keepsPoseAwake } from '../js/interior/sleeppose.js';
import { smoothSkin } from '../js/interior/skinsmooth.js';
import { buildBlanket } from '../js/interior/sleepblanket.js';
import { SleepVisual } from '../js/interior/sleepvisual.js';

const GLB = { monkey: 'monkey', squirrel: 'squirrel', duck: 'duck', dog: 'dog', cat: 'hachiware_cat', tiger: 'baby_tiger', rabbit: 'rabbit' };

/** GLB の骨だけを three.js の Bone で組む（名前は GLTFLoader と同じく . を除く） */
function skeleton(file) {
  const b = readFileSync(new URL(`../models/characters/${file}.glb`, import.meta.url));
  const j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8'));
  const joints = new Set(j.skins[0].joints);
  const make = (i) => {
    const n = j.nodes[i];
    const o = joints.has(i) ? new THREE.Bone() : new THREE.Group();
    o.name = (n.name ?? '').replace(/[[\].:/]/g, '');
    if (n.translation) o.position.fromArray(n.translation);
    if (n.rotation) o.quaternion.fromArray(n.rotation);
    if (n.scale) o.scale.fromArray(n.scale);
    for (const c of n.children ?? []) o.add(make(c));
    return o;
  };
  const root = new THREE.Group();
  for (const i of j.scenes[0].nodes) root.add(make(i));
  return root;
}

/** RoomCharacter のうち SleepPose が使う部分だけ */
function character(id) {
  const root = skeleton(GLB[id]);
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.4, 8, 8, 40)); // 接地の計測の相手
  root.add(box);
  const yawed = new THREE.Group();
  yawed.rotation.y = Math.PI;
  yawed.position.set(0.01, 0.02, 0.03);
  yawed.add(root);
  const group = new THREE.Group();
  group.add(yawed);
  const log = [];
  const idle = { stop() { log.push('stop'); }, reset() { return this; }, setEffectiveWeight() { return this; }, play() { log.push('play'); } };
  return { id, group, _yawed: yawed, sleepVis: new SleepVisual(null, 0.5), anim: { root, idle, walking: false, restOffset: yawed.position.clone() }, log };
}
const state = (c) => {
  const o = [...c._yawed.position.toArray(), ...c._yawed.quaternion.toArray(), ...c.anim.restOffset.toArray(), c.sleepVis.height, c.sleepVis.anchorX, c.sleepVis.anchorZ];
  c.anim.root.traverse((b) => b.isBone && o.push(...b.position.toArray(), ...b.quaternion.toArray(), ...b.scale.toArray()));
  return o;
};

test('対象は 7 匹だけ（リンさん・D は今までどおり）。定義の骨はすべて実際の GLB にある', () => {
  assert.deepEqual(Object.keys(SLEEP_POSES).sort(), Object.keys(GLB).sort());
  assert.equal(SleepPose.create(THREE, { id: 'pony', anim: { idle: {} }, _yawed: {} }, 'train'), null);
  assert.equal(SleepPose.create(THREE, { id: 'rin' }, 'train'), null);
  for (const [id, file] of Object.entries(GLB)) assert.deepEqual(applyOps(THREE, skeleton(file), SLEEP_POSES[id].ops, new THREE.Quaternion()), [], id);
});

test('起床で完全に元へ戻る。30 回くり返しても寝姿・通常の姿勢とも累積しない（7 匹 × 列車・船）', () => {
  for (const v of ['train', 'ship']) for (const id of Object.keys(GLB)) {
    const c = character(id);
    const sp = SleepPose.create(THREE, c, v);
    const rest = state(c);
    let posed = null;
    for (let i = 0; i < 30; i++) {
      c.sleepVis.setSleeping(true);
      sp.sync(0);
      assert.equal(sp.on, true);
      const s = state(c);
      assert.notDeepEqual(s, rest);
      posed ??= s;
      assert.deepEqual(s, posed, `${v} ${id} ${i}`);
      sp.sync(0.4); // 寝息で胸が動いた状態から起きる
      c.sleepVis.setSleeping(false);
      sp.release();
      assert.deepEqual(state(c), rest, `${v} ${id} ${i}`);
      assert.equal(c.log.at(-1), 'play');
    }
    assert.equal(c.group.children.filter((o) => o.name === 'sleep-blanket').length, id === 'cat' ? 1 : 0);
  }
});

test('歩いている間は寝姿にしない。寝姿のまま歩き出しても idle は再開しない', () => {
  const c = character('squirrel');
  const sp = SleepPose.create(THREE, c, 'train');
  c.sleepVis.setSleeping(true);
  c.anim.walking = true;
  sp.sync(0);
  assert.equal(sp.on, false);
  c.anim.walking = false;
  sp.sync(0);
  assert.equal(sp.on, true);
  c.anim.walking = true;
  sp.release();
  assert.equal(c.log.at(-1), 'stop');
});

test('A の 10:15–10:30 だけは起きていて寝姿のまま（列車・船の全分・全員）。限定イベントの行は対象外', () => {
  for (const v of ['train', 'ship']) for (const id of Object.keys(GLB)) for (let m = 0; m < 1440; m++) {
    assert.equal(keepsPoseAwake(SLEEP_POSES[id], getResidentState(id, m, v)), id === 'cat' && m >= 615 && m < 630, `${v} ${id} ${m}`);
  }
  const s = getResidentState('cat', 615, 'train');
  assert.match(s.dialogue, /^毛布のちょうどいい温度ってあるのよ。/);
  assert.equal(keepsPoseAwake(SLEEP_POSES.cat, { ...s, calendarOverride: 'osoji' }), false);
  // 眠り → 会話 → 10:30：寝姿のまま目だけ起き、最後に元へ戻る
  const c = character('cat');
  const sp = SleepPose.create(THREE, c, 'train');
  const rest = state(c);
  const go = (m) => { c.schedule = getResidentState('cat', m, 'train'); c.sleepVis.setSleeping(c.schedule.sleeping); if (!sp.wanted) sp.release(); sp.sync(0); };
  go(600);
  go(615);
  assert.deepEqual([sp.on, c.sleepVis.on, sp.applied], [true, false, 1]);
  go(630);
  assert.equal(sp.on, false);
  assert.deepEqual(state(c), rest);
});

test('ウェイトのならし：合計 1・最大 4 本・離れた頂点は変えない', () => {
  const N = 40; // 1 列の帯。真ん中で骨 0 → 骨 1 へ急に変わる
  const position = [], skinIndex = [], skinWeight = [], index = [];
  for (let i = 0; i < N; i++) for (const y of [0, 0.01]) {
    position.push(i * 0.01, y, 0);
    skinIndex.push(i < N / 2 ? 0 : 1, 0, 0, 0);
    skinWeight.push(1, 0, 0, 0);
  }
  for (let i = 0; i < N - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  const r = smoothSkin({ position, skinIndex, skinWeight, index, bones: 2 });
  const w1 = (i) => [0, 1, 2, 3].reduce((s, k) => s + (r.skinIndex[i * 8 + k] === 1 ? r.skinWeight[i * 8 + k] : 0), 0);
  for (let i = 0; i < N * 2; i++) assert.ok(Math.abs([0, 1, 2, 3].reduce((s, k) => s + r.skinWeight[i * 4 + k], 0) - 1) < 1e-5);
  assert.equal(w1(0), 0);
  assert.equal(w1(N - 1), 1);
  for (let i = 1; i < N; i++) assert.ok(Math.abs(w1(i) - w1(i - 1)) < 0.3, `${i}`);
});

test('毛布：raycast の対象にしない・座面より下へ出ない・体の後ろまで覆う', () => {
  const pts = [];
  for (let x = -0.1; x <= 0.1; x += 0.01) for (let z = -0.2; z <= 0.25; z += 0.01) pts.push(new THREE.Vector3(x, 0.18, z));
  const g = buildBlanket(THREE, pts, { front: 0.05 });
  const box = new THREE.Box3().setFromObject(g);
  assert.ok(box.min.y > -0.02 && box.max.y < 0.24 && box.max.z > 0.25);
  g.traverse((o) => o.isMesh && assert.equal(new THREE.Raycaster(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -1, 0)).intersectObject(o).length, 0));
});
