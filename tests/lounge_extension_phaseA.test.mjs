// 【Phase A】列車 Dining & Lounge の延長（最後部側へ 1 区画 = 3.6 m）。
//   - 寸法：x 9.12〜21.12 → 9.12〜24.72（幅・天井高・入口は同じ）
//   - 家具：x ≥ LOUNGE_SHIFT_X の既存の家具はそのまま +LOUNGE_BAY 平行移動（当たり判定も v12〜Phase 4F の値 + 3.6 と完全一致）
//   - 将来の季節装飾用：右舷の空き床（x 11.6〜15.4・z 0.3〜1.5）に家具・当たり判定が無い。台座・anchor・seasonal logic は作らない
//   - 住人の席・料理の slot：x だけ +LOUNGE_BAY（それ以外は無変更 = Phase A の差分を戻すと baseline の md5 に一致）
//   - 歩行：入口から延長区画・空き床・食卓・ラウンジの奥まで歩ける（空き床を将来ふさいでも主な動線は残る）
// lounge.js は three.js を import するので、このファイルの中だけ 'three' を js/vendor の three.js へ解決する（node --test はファイルごとに別プロセス）
import test from 'node:test';
import { revertYearEnd } from './fixtures/yearend/revert.mjs'; // 【YearEnd】
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { revertPhaseC } from './fixtures/phaseC/revert.mjs'; // 【Phase C】Phase C の行（季節テーマ・装飾の組み込み）を戻してから確かめる
import { revertUX } from './fixtures/ux/revert.mjs'; // 【UX】UX 5 点の差分を先に戻す（md5 の期待値は変更なし）
import { revertVoice, VOICE_NEW_FILES } from './fixtures/voice/revert.mjs'; // 【Voice】フルボイスの行（【Voice】印・begin〜end）を先に戻してから従来どおり確かめる（期待値は変更なし）
import { revertRoom1 } from './fixtures/room1/revert.mjs'; // 【Room1Desk】
import { revertTrainJs } from './fixtures/phaseB/revert.mjs'; // 【Phase B】train.js の Phase B の差分（スロットの debug の箱・PointLight 7 つ）を戻してから Phase A を確かめる

const root = fileURLToPath(new URL('../', import.meta.url));
const vendor = pathToFileURL(root + 'js/vendor/').href;
register(
  'data:text/javascript,' +
    encodeURIComponent(`export async function resolve(s, c, n) {
  if (s === 'three') return { url: ${JSON.stringify(vendor)} + 'three.module.js', shortCircuit: true };
  if (s.startsWith('three/addons/')) return { url: ${JSON.stringify(vendor)} + 'addons/' + s.slice(13), shortCircuit: true };
  return n(s, c);
}`),
);
const THREE = await import(vendor + 'three.module.js');
const { LOUNGE, LOUNGE_BAY, LOUNGE_SHIFT_X, LOUNGE_DOOR, CORRIDOR, ZONES, SPAWN, JUMP_POINTS, WALL, loungeCeil } = await import('../js/interior/layout.js');
const { buildLounge, LOUNGE_WINDOWS, LOUNGE_SEATS, DINING_TABLE, HOLOGRAM_POS } = await import('../js/interior/lounge.js');
const { RESIDENT_PLACEMENTS, validateResidentPlacements } = await import('../js/interior/residentplacement.js');
const { MEAL_SLOTS } = await import('../js/mealprops.js');

const read = (f) => readFileSync(root + f, 'utf8');
const md5 = (s) => createHash('md5').update(s).digest('hex');
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;

/* ---------------------------------------------------------------------- */
/* lounge.js を three.js だけで組み立てる（GPU・DOM なしの Builder の代役）     */
/* ---------------------------------------------------------------------- */
function probe() {
  const meshes = [];
  const colls = [];
  const bb = (geo, m) => {
    geo.computeBoundingBox();
    const b = geo.boundingBox.clone();
    if (m) b.applyMatrix4(m);
    return { x0: b.min.x, x1: b.max.x, y0: b.min.y, y1: b.max.y, z0: b.min.z, z1: b.max.z };
  };
  const b = {
    sec: 'lounge',
    section(n) {
      const p = this.sec;
      this.sec = n;
      return p;
    },
    B(key, x0, x1, y0, y1, z0, z1) {
      meshes.push({ key, x0, x1, y0, y1, z0, z1 });
    },
    RB(key, w, h, d, r, x, y, z) {
      meshes.push({ key, x0: x - w / 2, x1: x + w / 2, y0: y - h / 2, y1: y + h / 2, z0: z - d / 2, z1: z + d / 2 });
    },
    add(key, geo, m) {
      meshes.push({ key, ...bb(geo, m) });
    },
    finish() {},
    foliage(R, x, y, z, r) {
      meshes.push({ key: 'foliage', x0: x - r, x1: x + r, y0: y, y1: y + r, z0: z - r, z1: z + r });
    },
    ivy() {},
    coll(x0, x1, z0, z1, o = {}) {
      colls.push({ x0, x1, z0, z1, ...o });
    },
    ring: (ow, oh, d) => new THREE.BoxGeometry(d, oh, ow).rotateY(Math.PI / 2),
    curtain: (w, h) => new THREE.BoxGeometry(w, h, 0.05).translate(0, h / 2, 0),
    rbGeo: (w, h, d) => new THREE.BoxGeometry(w, h, d),
  };
  const ret = buildLounge(b);
  return { meshes, colls, ret };
}
const P = probe();

/** v12〜Phase 4F（baseline）の lounge.js の当たり判定 [name, x0, x1, z0, z1, wall] */
const BASE_COLLIDERS = [
  ['lounge:front-a', 8.98, 9.12, -0.4, 3.25, true],
  ['lounge:front-b', 8.98, 9.12, 4.15, 4.7, true],
  ['lounge:starboard', 8.82, 21.42, -0.5, 0, true],
  ['lounge:port', 8.82, 21.42, 4.3, 4.8, true],
  ['lounge:rear', 21.12, 21.62, -0.4, 4.7, true],
  ['lounge:table', 11.88, 14.92, 1.4, 2.5, false],
  ['lounge:chair', 12.11, 12.59, 0.71, 1.19, false],
  ['lounge:chair', 13.16, 13.64, 0.71, 1.19, false],
  ['lounge:chair', 14.21, 14.69, 0.71, 1.19, false],
  ['lounge:chair', 12.11, 12.59, 2.71, 3.19, false],
  ['lounge:chair', 13.16, 13.64, 2.71, 3.19, false],
  ['lounge:chair', 14.21, 14.69, 2.71, 3.19, false],
  ['lounge:armchair', 16.75, 17.55, 0.45, 1.25, false],
  ['lounge:armchair', 18.35, 19.15, 0.45, 1.25, false],
  ['lounge:armchair', 19.9, 20.7, 0.8, 1.6, false],
  ['lounge:armchair', 19.9, 20.7, 2.7, 3.5, false],
  ['lounge:side-table', 17.65, 18.25, 0.55, 1.15, false],
  ['lounge:side-table', 19.96, 20.64, 1.81, 2.49, false],
  ['lounge:counter', 12.28, 16.92, 3.64, 4.3, false],
  ['lounge:sideboard', 9.12, 9.61, 0.08, 1.55, false],
  ['lounge:bookcase', 9.12, 9.5, 1.75, 2.95, false],
  ['lounge:plant', 20.6, 21, 0.12, 0.52, false],
  ['lounge:plant', 16.82, 17.18, 3.77, 4.13, false],
  ['lounge:plant', 11.69, 12.01, 3.82, 4.14, false],
  ['lounge:floor-lamp', 20.57, 20.93, 3.77, 4.13, false],
];

/** 季節装飾用の空き床（右舷）：ホログラムの像の端 〜 最初の食卓の椅子の手前。窓ぎわの壁の厚み（カーテン・窓台 z < 0.3）は除く */
const SEASONAL = { x0: 11.6, x1: 15.4, z0: 0.3, z1: 1.5, y1: 2.2 };

/* ---------------------------------------------------------------------- */
/* 1. 寸法                                                                   */
/* ---------------------------------------------------------------------- */
test('寸法：Dining & Lounge は x 9.12〜24.72（長手方向へ 1 区画 = 3.6 m）。幅・天井高・入口・廊下・出発点は同じ', () => {
  assert.equal(LOUNGE_BAY, 3.6);
  assert.equal(LOUNGE_SHIFT_X, 11.5);
  assert.equal(LOUNGE.x0, 9.12);
  assert.ok(near(LOUNGE.x1, 24.72, 1e-9));
  assert.ok(near(LOUNGE.x1 - LOUNGE.x0, 15.6, 1e-9), '長さ 12.0 → 15.6 m');
  assert.deepEqual([LOUNGE.z0, LOUNGE.z1, LOUNGE.wallTop, LOUNGE.crown], [0, 4.3, 2.35, 2.98]);
  assert.deepEqual(LOUNGE_DOOR, { z0: 3.25, z1: 4.15, h: 2.05, slide: 0.98 });
  assert.deepEqual(CORRIDOR, { x0: -8, x1: 9.0, z0: 3.1, z1: 4.3 });
  const zone = ZONES.find((z) => z.id === 'lounge');
  assert.equal(zone.x1, LOUNGE.x1);
  assert.equal(zone.x0, LOUNGE.x0 - 0.13);
  // 丸い天井（z だけの関数）は同じ：中央 2.98・側壁の上 2.35 付近
  assert.ok(near(loungeCeil(2.15), 2.98, 1e-9));
  assert.ok(loungeCeil(0) > 2.35 && loungeCeil(0) < 2.5);
  // 出発点・現在地メニューの lounge（ホログラムの前）とホログラムは据え置き
  assert.deepEqual(SPAWN, { x: 10.75, z: 2.6, heading: 0, pitch: -3 });
  assert.deepEqual(JUMP_POINTS.lounge, { x: 10.75, z: 2.6, lookX: 10.75, lookZ: 0.6, pitch: -3 });
  assert.deepEqual([HOLOGRAM_POS.x, HOLOGRAM_POS.y, HOLOGRAM_POS.z], [10.75, 0, 0.6]);
});

/* ---------------------------------------------------------------------- */
/* 2. 家具：作り直さず平行移動だけ                                             */
/* ---------------------------------------------------------------------- */
test('家具の当たり判定 = baseline の値（x ≥ 11.5 の家具だけ +3.6・側壁は延長・最後部の壁は +3.6）。数も名前も同じ', () => {
  // 【UX】左舷側（+Z）の食卓の椅子 3 脚（dining-p1〜p3）を撤去した（最後部への通路。仕様変更）→ baseline からその 3 つの当たり判定だけを除く
  const portChairs = BASE_COLLIDERS.filter(([name, , , z0]) => name === 'lounge:chair' && z0 > (DINING_TABLE.z0 + DINING_TABLE.z1) / 2 - LOUNGE.z0);
  assert.equal(portChairs.length, 3);
  const exp = BASE_COLLIDERS.filter((c) => !portChairs.includes(c)).map(([name, x0, x1, z0, z1, wall]) => {
    if (name === 'lounge:starboard' || name === 'lounge:port') x1 += LOUNGE_BAY;
    else if (name === 'lounge:rear' || (!wall && x0 >= LOUNGE_SHIFT_X)) [x0, x1] = [x0 + LOUNGE_BAY, x1 + LOUNGE_BAY];
    return [name, +x0.toFixed(3), +x1.toFixed(3), z0, z1, wall];
  });
  const got = P.colls.map((c) => [c.name, +c.x0.toFixed(3), +c.x1.toFixed(3), +c.z0.toFixed(3), +c.z1.toFixed(3), !!c.wall]);
  const key = (a) => a.join('|');
  assert.deepEqual(got.map(key).sort(), exp.map(key).sort());
  // 据え置き：前の壁際の低い棚・本棚（とホログラム。train.js の当たり判定 x 10.33〜11.17）
  assert.ok(P.colls.some((c) => c.name === 'lounge:bookcase' && c.x0 === LOUNGE.x0));
  assert.ok(P.colls.some((c) => c.name === 'lounge:sideboard' && c.x0 === LOUNGE.x0));
});

test('家具同士が重ならない（baseline から同じ 1 組：カウンターの端と植物の鉢だけ）・すべて車内', () => {
  const f = P.colls.filter((c) => !c.wall);
  const ov = (a, b, e = 0.005) => a.x0 < b.x1 - e && b.x0 < a.x1 - e && a.z0 < b.z1 - e && b.z0 < a.z1 - e;
  const pairs = [];
  for (let i = 0; i < f.length; i++) for (let j = i + 1; j < f.length; j++) if (ov(f[i], f[j])) pairs.push([f[i].name, f[j].name].sort().join('+'));
  assert.deepEqual(pairs, ['lounge:counter+lounge:plant']);
  const holo = { name: 'hologram', x0: HOLOGRAM_POS.x - 0.42, x1: HOLOGRAM_POS.x + 0.42, z0: HOLOGRAM_POS.z - 0.42, z1: HOLOGRAM_POS.z + 0.42 };
  for (const c of f) {
    assert.ok(!ov(c, holo), `${c.name} とホログラム`);
    assert.ok(c.x0 >= LOUNGE.x0 - 1e-9 && c.x1 <= LOUNGE.x1 + 1e-9 && c.z0 >= LOUNGE.z0 && c.z1 <= LOUNGE.z1 + 1e-9, `${c.name} 車内`);
  }
});

test('メッシュはすべて延長後の車体の中（前の壁の廊下側の枠を除く）。延長部分の床・天井・側壁・コーニス・梁は x0〜x1 を 1 枚で通す（継ぎ目なし）', () => {
  for (const m of P.meshes.filter((q) => q.key !== 'foliage')) { // 葉の茂み（b.foliage）はこの代役では半径の外接箱しか分からないので除く
    assert.ok(m.x0 >= LOUNGE.x0 - WALL - 0.08 && m.x1 <= LOUNGE.x1 + WALL + 0.13, `${m.key} x ${m.x0}〜${m.x1}`);
    assert.ok(m.z0 >= -WALL - 0.01 && m.z1 <= LOUNGE.z1 + WALL + 0.01, `${m.key} z ${m.z0}〜${m.z1}`);
  }
  const spans = (k, pred = () => true) => P.meshes.filter((m) => m.key === k && pred(m) && near(m.x0, LOUNGE.x0, 1e-6) && near(m.x1, LOUNGE.x1, 1e-6));
  assert.equal(spans('floor').length, 1, '床');
  assert.ok(spans('wood', (m) => m.y0 > 2.8).length >= 1, '天井の中央の梁');
  assert.equal(spans('brass', (m) => m.y0 > 2.8).length, 2, '真鍮の帯');
  assert.equal(spans('wood', (m) => m.y1 < 2.5 && m.y0 > 2.2).length, 2, '側壁の上端のコーニス（右舷・左舷）');
  // 丸い天井：円筒 1 本が x0 - 0.12 〜 x1 + 0.12
  const vault = P.meshes.filter((m) => m.key === 'vault');
  assert.equal(vault.length, 1);
  assert.ok(near(vault[0].x0, LOUNGE.x0 - 0.12, 1e-6) && near(vault[0].x1, LOUNGE.x1 + 0.12, 1e-6));
  // 天井の木のリブは 1.5 m ごと（延長部分も同じ間隔で続く）
  const ribs = P.meshes.filter((m) => m.key === 'vaultWood').map((m) => (m.x0 + m.x1) / 2).sort((a, b) => a - b);
  assert.equal(ribs.length, 10); // baseline 8 本（x 9.87〜20.37）→ 延長後 10 本（〜23.37）
  for (let i = 1; i < ribs.length; i++) assert.ok(near(ribs[i] - ribs[i - 1], 1.5, 1e-6));
  // 側壁（漆喰）：窓の下・上の帯は x0〜x1 を 1 枚、窓の高さは窓と窓の間を隙間なく埋める
  for (const [side, zi, wins] of [['starboard', 0, LOUNGE_WINDOWS.starboard], ['port', LOUNGE.z1, LOUNGE_WINDOWS.port]]) {
    const wall = P.meshes.filter((m) => m.key === 'plaster' && near(Math.min(Math.abs(m.z0 - zi), Math.abs(m.z1 - zi)), 0, 1e-6) && m.z1 - m.z0 <= WALL + 1e-6);
    assert.equal(wall.filter((m) => near(m.x0, LOUNGE.x0, 1e-6) && near(m.x1, LOUNGE.x1, 1e-6)).length, 2, `${side} 窓の下・上`);
    const mid = wall.filter((m) => near(m.y0, LOUNGE_WINDOWS.y0, 1e-6) && near(m.y1, LOUNGE_WINDOWS.y1, 1e-6)).sort((a, b) => a.x0 - b.x0);
    const cover = [];
    let x = LOUNGE.x0;
    for (const m of mid) {
      assert.ok(near(m.x0, x, 1e-6), `${side} すき間 ${x} → ${m.x0}`);
      const w = wins.find((q) => near(q.x0, m.x1, 1e-6));
      x = w ? w.x1 : m.x1;
      cover.push([m.x0, m.x1]);
    }
    assert.ok(near(x, LOUNGE.x1, 1e-6), `${side} 最後部まで`);
    assert.equal(mid.length, wins.length + 1);
  }
});

test('窓：右舷 4 枚（延長区画に v12 と同じ 2.4 m の窓）・左舷 3 枚。高さ・枠は同じ。窓の光だまり（sun windows）は右舷 4 枚', () => {
  const W = LOUNGE_WINDOWS;
  assert.deepEqual([W.y0, W.y1], [0.85, 2.2]);
  assert.deepEqual(W.rear, { z0: 0.35, z1: 3.95, y0: 0.7, y1: 2.45 });
  const r = (l) => l.map((w) => [+w.x0.toFixed(3), +w.x1.toFixed(3)]);
  assert.deepEqual(r(W.starboard), [[10.4, 12.8], [13.8, 16.2], [17.4, 19.8], [21.0, 23.4]]);
  assert.deepEqual(r(W.port), [[9.9, 11.5], [12.6, 15.0], [21.2, 23.6]]);
  for (const list of [W.starboard, W.port]) {
    for (let i = 0; i < list.length; i++) {
      assert.ok(list[i].x0 > LOUNGE.x0 + 0.3 && list[i].x1 < LOUNGE.x1 - 0.3);
      if (i) assert.ok(list[i].x0 - list[i - 1].x1 >= 0.9 - 1e-9, '窓と窓の間 0.9 m 以上');
    }
  }
  // 延長区画の窓は空き床の前
  assert.ok(W.starboard[1].x0 >= SEASONAL.x0 && W.starboard[1].x1 <= SEASONAL.x1 + 0.9);
  // 窓枠（木の輪）は窓ごとに 1 つ：右舷 4 + 左舷 3 + 最後部 1
  const rings = P.meshes.filter((m) => m.key === 'wood' && m.y1 - m.y0 > 1.3 && m.x1 - m.x0 > 1.5 && (m.z1 - m.z0 < 0.3));
  assert.equal(rings.length, 7);
  assert.equal(P.ret.windows.length, 4);
  for (const w of P.ret.windows) assert.equal(w.maxDepth, LOUNGE.z1 - 0.1);
});

test('照明：吊りランプ・カウンターの灯は家具と一緒に +3.6、壁ランプは窓の間ごと（右舷 4・左舷 4）。PointLight の位置は車内', () => {
  const L = P.ret.lights.map((v) => [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)]);
  // 【Phase B】5 つ目に延長区画の吊りランプ（13.3）を足した。Phase A の 4 つは同じ位置・同じ順
  assert.deepEqual(L.slice(0, 4), [[16.25, 2.35, 2.15], [17.75, 2.35, 2.15], [22.55, 2.3, 2.15], [18.2, 2, 3.85]]);
  assert.deepEqual(L.slice(4), [[13.3, 2.35, 2.15]]);
  for (const [x] of L) assert.ok(x > LOUNGE.x0 && x < LOUNGE.x1);
  const glows = P.meshes.filter((m) => m.key === 'glow' && near(m.y1 - m.y0, 0.144, 0.01)); // 壁ランプの電球（半径 0.06 × 1.2）
  const xs = (zf) => glows.filter(zf).map((m) => +((m.x0 + m.x1) / 2).toFixed(2)).sort((a, b) => a - b);
  assert.deepEqual(xs((m) => m.z1 < 0.3), [13.3, 16.8, 20.4, 24.2]); // 右舷の壁（前の壁の棚の上のランプ x 9.26 は除く）
  assert.deepEqual(xs((m) => m.z0 > 4.0), [12, 15.6, 20.6, 24.2]);
  // Phase A では延長区画の天井に吊りランプを足さなかった（数 3）。【Phase B】延長区画の通路の上（x 13.3・z 2.15）に同じ吊りランプを 1 つ足して 4。
  //   季節装飾スロット（z ≤ 1.55）の上には掛からない（tests/seasonal_slots_phaseB.test.mjs）
  const pend = P.meshes.filter((m) => m.key === 'glow' && m.x1 - m.x0 > 0.3).map((m) => +((m.x0 + m.x1) / 2).toFixed(2)).sort((a, b) => a - b);
  assert.deepEqual(pend, [13.3, 16.25, 17.75, 22.55]);
});

/* ---------------------------------------------------------------------- */
/* 3. 季節装飾用の空き床                                                      */
/* ---------------------------------------------------------------------- */
test('季節装飾用の空き床（右舷 x 11.6〜15.4・z 0.3〜1.5・高さ 2.2 m まで）に家具・小物・当たり判定が何も無い（台座・anchor も作らない）', () => {
  const hit = (m) => m.x0 < SEASONAL.x1 && m.x1 > SEASONAL.x0 && m.z0 < SEASONAL.z1 && m.z1 > SEASONAL.z0 && m.y1 > 0.02 && m.y0 < SEASONAL.y1;
  assert.deepEqual(P.meshes.filter(hit).map((m) => m.key), []);
  assert.deepEqual(P.colls.filter((c) => c.x0 < SEASONAL.x1 && c.x1 > SEASONAL.x0 && c.z0 < SEASONAL.z1 && c.z1 > 0).map((c) => c.name), []);
  assert.ok(SEASONAL.x0 > HOLOGRAM_POS.x + 0.42 + 0.4, 'ホログラム（当たり判定・像の幅 1.48 m）の外');
  const firstChair = Math.min(...LOUNGE_SEATS.filter((s) => s.kind === 'dining').map((s) => s.x)) - 0.24;
  assert.ok(SEASONAL.x1 <= firstChair, `最初の椅子 ${firstChair} の手前`);
  assert.ok(SEASONAL.x1 - SEASONAL.x0 >= 3.6 && SEASONAL.z1 - SEASONAL.z0 >= 1.2, '中型〜やや大型の縦長のもの（ツリー・笹・門松）が置ける広さ');
  // 将来の季節装飾の名前・slot・anchor は Phase A では作っていない
  //   【Phase B】スロットの定義は js/interior/seasonalslots.js に、debug の箱だけ train.js にある（装飾・logic は無い）。train.js は Phase B の差分を戻して確かめる
  //   【YearEnd】2026-12-20 の年末の限定イベント（クリスマスの席・ケーキ。calendarOverride）は季節装飾ではないので、その差分を戻してから確かめる（旧：read(f)）
  for (const f of ['js/interior/lounge.js', 'js/interior/layout.js', 'js/interior/residentplacement.js', 'js/mealprops.js']) {
    assert.doesNotMatch(revertYearEnd(read(f)), /seasonalDecoration|decorationAnchor|seasonal(Slot|Logic)|kadomatsu|christmas/i, f);
  }
  assert.doesNotMatch(revertTrainJs(revertPhaseC(read('js/interior/train.js'))), /seasonalDecoration|decorationAnchor|seasonal(Slot|Logic)|kadomatsu|christmas/i, 'train.js');
  assert.doesNotMatch(revertPhaseC(read('js/interior/train.js')), /kadomatsu|christmas|decorationAnchor/i, 'train.js（Phase B）'); // 【Phase C】装飾の組み込みは js/interior/seasonaldecor.js
});

/* ---------------------------------------------------------------------- */
/* 4. 歩行：格子の上で 葉っぱ（半径 0.15）が届くか                              */
/* ---------------------------------------------------------------------- */
function walkGrid(extraBlocks = []) {
  const h = 0.05;
  const r = 0.15;
  const x0 = 7.5;
  const x1 = LOUNGE.x1;
  const z0 = 0;
  const z1 = LOUNGE.z1;
  const nx = Math.round((x1 - x0) / h);
  const nz = Math.round((z1 - z0) / h);
  const blocks = [
    ...P.colls,
    { x0: HOLOGRAM_POS.x - 0.42, x1: HOLOGRAM_POS.x + 0.42, z0: HOLOGRAM_POS.z - 0.42, z1: HOLOGRAM_POS.z + 0.42 },
    { x0: x0 - 1, x1: LOUNGE.x0 - WALL, z0: -1, z1: CORRIDOR.z0 }, // 廊下の右舷側の壁（配膳室）
    ...extraBlocks,
  ];
  const free = (x, z) => {
    if (z < r || z > z1 - r || x > x1 - r) return false;
    for (const b of blocks) {
      const dx = Math.max(b.x0 - x, 0, x - b.x1);
      const dz = Math.max(b.z0 - z, 0, z - b.z1);
      if (dx * dx + dz * dz < r * r - 1e-9) return false;
    }
    return true;
  };
  const idx = (x, z) => [Math.round((x - x0) / h), Math.round((z - z0) / h)];
  const seen = new Uint8Array((nx + 1) * (nz + 1));
  const [sx, sz] = idx(8.2, 3.7); // 廊下の突き当たり（扉は開いている）
  const q = [[sx, sz]];
  seen[sx * (nz + 1) + sz] = 1;
  while (q.length) {
    const [i, j] = q.pop();
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di;
      const c = j + dj;
      if (a < 0 || c < 0 || a > nx || c > nz || seen[a * (nz + 1) + c]) continue;
      if (!free(x0 + a * h, z0 + c * h)) continue;
      seen[a * (nz + 1) + c] = 1;
      q.push([a, c]);
    }
  }
  return (x, z) => {
    const [i, j] = idx(x, z);
    return !!seen[i * (nz + 1) + j];
  };
}

test('歩行：廊下から入口を通って延長区画・空き床・食卓の両側・ラウンジの奥へ届く。空き床を将来ふさいでも食卓・ラウンジ・出口へは届く', () => {
  const goals = {
    'enter': [9.6, 3.7],
    'new-bay-aisle': [13.4, 2.6],
    'seasonal-space': [13.4, 0.9],
    'dining-port (chairs ↔ counter)': [19.2, 3.35],
    'dining-starboard (window ↔ chairs)': [17.0, 0.4],
    'lounge-area': [21.4, 2.3],
    'rear-round-table': [23.15, 2.15],
    'hologram-front': [10.75, 2.6],
  };
  const reach = walkGrid();
  for (const [k, [x, z]] of Object.entries(goals)) assert.ok(reach(x, z), k);
  // 将来、空き床にツリーなどを置いた想定（空き床の全体をふさぐ）でも、主な動線は残る
  const reach2 = walkGrid([{ x0: SEASONAL.x0, x1: SEASONAL.x1, z0: 0, z1: SEASONAL.z1 + 0.2 }]);
  for (const k of ['enter', 'new-bay-aisle', 'dining-port (chairs ↔ counter)', 'dining-starboard (window ↔ chairs)', 'lounge-area', 'rear-round-table', 'hologram-front']) assert.ok(reach2(...goals[k]), `空き床をふさいでも ${k}`);
});

/* ---------------------------------------------------------------------- */
/* 5. 住人の席・料理の slot                                                   */
/* ---------------------------------------------------------------------- */
/** baseline（Phase 4F-9）の列車 Dining & Lounge の placement [id, x, y, z, facing, slot] */
const BASE_PLACEMENTS = [
  ['rin', 20.3, 0.5, 3.1, 0, 'lounge-4'],
  ['monkey', 20.3, 0.49, 1.2, Math.PI, 'lounge-3'],
  ['duck', 20.3, 0.49, 1.2, Math.PI, 'lounge-3'],
  ['squirrel', 19.45, 0, 2.15, -Math.PI / 2, 'floor-roundtable'],
  ['dog', 18.75, 0.49, 0.85, Math.PI / 2, 'lounge-2'],
  ['cat', 12.35, 0.52, 0.95, Math.PI, 'dining-s1'],
  ['tiger', 13.4, 0.52, 0.95, Math.PI, 'dining-s2'],
  ['rabbit', 17.15, 0.49, 0.85, -Math.PI / 2, 'lounge-1'], // 【UX】M の食事位置：左舷の椅子 dining-p2（13.4, 0.52, 2.95, 0）→ 窓辺のアームチェアの先頭側 lounge-1（仕様変更）
  ['pony', 15.9, 0, 2.4, Math.PI / 2, 'floor-mid'],
];
/** baseline の列車 Dining & Lounge の meal slot [slot, x, y, z, yaw] */
const BASE_MEALS = [
  ['lounge-4', 20.3, 0.6, 2.4, 0],
  ['lounge-3', 20.3, 0.6, 1.9, Math.PI],
  ['floor-roundtable', 19.72, 0, 2.15, -Math.PI / 2],
  ['lounge-2', 18.08, 0.55, 0.99, Math.PI / 2],
  ['dining-s1', 12.35, 0.777, 1.62, Math.PI],
  ['dining-s2', 13.4, 0.777, 1.62, Math.PI],
  ['lounge-1', 17.82, 0.55, 0.99, -Math.PI / 2], // 【UX】M の料理：dining-p2（13.4, 0.777, 2.28, 0）→ 窓辺の小卓の先頭側 lounge-1（仕様変更）
  ['floor-mid', 15.15, 0, 2.4, Math.PI / 2],
];

test('住人の席：列車 Dining & Lounge の 9 人は x だけ +3.6（y・z・向き・slot は同じ）。LOUNGE_SEATS の椅子と一致し、床の住人は家具に掛からない', () => {
  const T = RESIDENT_PLACEMENTS.train['Dining & Lounge'];
  assert.deepEqual(Object.keys(T).sort(), BASE_PLACEMENTS.map((p) => p[0]).sort());
  for (const [id, x, y, z, facing, slot] of BASE_PLACEMENTS) {
    const p = T[id];
    assert.ok(near(p.x, x + LOUNGE_BAY, 1e-9) && p.y === y && p.z === z && p.facing === facing && p.slot === slot, `${id} ${JSON.stringify(p)}`);
    const seat = LOUNGE_SEATS.find((s) => s.id === slot);
    if (seat) assert.ok(near(seat.x, p.x, 1e-9) && near(seat.z, p.z, 1e-9), `${id} は ${slot} の上`);
    else {
      // 床（S・D）：家具の当たり判定から体の半径ぶん離れている（D は伏せた体 1.16 m を包む 0.58）
      const rad = id === 'pony' ? 0.58 : 0.18;
      for (const c of P.colls.filter((q) => !q.wall)) {
        const dx = Math.max(c.x0 - p.x, 0, p.x - c.x1);
        const dz = Math.max(c.z0 - p.z, 0, p.z - c.z1);
        assert.ok(Math.hypot(dx, dz) >= (id === 'pony' ? 0.25 : rad) - 1e-9, `${id} と ${c.name}`);
      }
    }
    assert.ok(p.x > LOUNGE.x0 && p.x < LOUNGE.x1 && p.z > 0 && p.z < LOUNGE.z1);
  }
  // 船・View Room・Corridor・Room は 1 つも変えていない（下の md5 の検査でも）
  assert.deepEqual(RESIDENT_PLACEMENTS.train['View Room'].rin, { x: -12.35, y: 0.5, z: 0.78, facing: Math.PI / 2 - 0.3, slot: 'armchair-s' });
  assert.equal(RESIDENT_PLACEMENTS.ship['Dining & Lounge'].rin.x, 10.65);
  // 全分の検証（slot の共有・未定義の location）は Phase 4A の validator がそのまま通る
  for (const v of ['train', 'ship']) {
    const r = validateResidentPlacements(v);
    assert.ok(r.ok, `${v} ${JSON.stringify({ ...r, locations: undefined }).slice(0, 400)}`);
  }
});

test('料理の slot：列車 Dining & Lounge の 8 slot は x だけ +3.6。丸テーブル・窓辺の小卓・大テーブルの天板の上（はみ出さない）', () => {
  const M = MEAL_SLOTS.train['Dining & Lounge'];
  assert.deepEqual(Object.keys(M).sort(), BASE_MEALS.map((m) => m[0]).sort());
  for (const [slot, x, y, z, yaw] of BASE_MEALS) {
    const s = M[slot];
    assert.ok(near(s.x, x + LOUNGE_BAY, 1e-9) && s.y === y && s.z === z && s.yaw === yaw, `${slot} ${JSON.stringify(s)}`);
  }
  // 小さな丸テーブル（lounge.js の当たり判定 = 天板の外接正方形）の天板の上
  const rounds = P.colls.filter((c) => c.name === 'lounge:side-table').map((c) => ({ x: (c.x0 + c.x1) / 2, z: (c.z0 + c.z1) / 2, r: (c.x1 - c.x0) / 2 }));
  for (const [slot, round] of [['lounge-4', 1], ['lounge-3', 1], ['lounge-2', 0], ['lounge-1', 0]]) { // 【UX】lounge-1（M）も窓辺の小卓の上
    const s = M[slot];
    const t = rounds.sort((a, b) => a.x - b.x)[round];
    assert.ok(Math.hypot(s.x - t.x, s.z - t.z) + 0.09 <= t.r + 0.035, `${slot} は丸テーブル（${t.x}, ${t.z}）の上`);
  }
  for (const slot of ['dining-s1', 'dining-s2']) { // 【UX】dining-p2 は lounge-1 へ移した
    const s = M[slot];
    assert.ok(s.x > DINING_TABLE.x0 && s.x < DINING_TABLE.x1 && s.z > DINING_TABLE.z0 && s.z < DINING_TABLE.z1, `${slot} は大テーブルの上`);
  }
  // View Room のバナナ・船の slot は同じ
  assert.deepEqual(MEAL_SLOTS.train['View Room']['sofa-2'], { x: -10.64, y: 0.49, z: 1.62, yaw: Math.PI / 2 });
  assert.equal(MEAL_SLOTS.ship['Dining & Lounge']['armchair-1'].x, 11.8);
});

/* ---------------------------------------------------------------------- */
/* 6. 差分が Phase A の延長だけであること（差分を戻すと baseline の md5）        */
/* ---------------------------------------------------------------------- */
/** Phase A で足した行（【Phase A】の印がある行）を消し、+ LOUNGE_BAY を外し、書き換えた説明の行を元へ戻す */
const revert = (s, pairs = []) => {
  let t = s
    .split('\n')
    .filter((l) => !l.includes('【Phase A】'))
    .join('\n')
    .replaceAll(' + LOUNGE_BAY', '');
  for (const [a, b] of pairs) {
    assert.ok(t.includes(a), `revert: ${a}`);
    t = t.replace(a, b);
  }
  return t;
};

test('residentplacement.js・mealprops.js・train.js は Phase A の差分（席・slot・光の x + LOUNGE_BAY と説明）を戻すと baseline と同一（md5）', () => {
  assert.equal(
    md5(
      revert(revertUX(read('js/interior/residentplacement.js')), [
        ['// Dining & Lounge（x 9.12〜24.72・z 0〜4.3）。', '// Dining & Lounge（x 9.12〜21.12・z 0〜4.3）。'],
        ['最後部の丸テーブル（20.3 + BAY, 2.15）', '最後部の丸テーブル（20.3, 2.15）'],
      ]),
    ),
    '33572bcbb02ff05b852542f600c13727',
  );
  assert.equal(
    md5(revert(revertUX(read('js/mealprops.js')), [['丸テーブル（20.3 + BAY, 2.15・天板 0.60）・窓辺の小卓（17.95 + BAY, 0.85・0.55）', '丸テーブル（20.3, 2.15・天板 0.60）・窓辺の小卓（17.95, 0.85・0.55）']])),
    'b4f5900074641c5f2c562bd962206d48',
  );
  assert.equal(
    md5(
      revert(revertTrainJs(revertPhaseC(revertVoice(read('js/interior/train.js')))), [
        ['LOUNGE_DOOR, LOUNGE_BAY, CREW_DOOR', 'LOUNGE_DOOR, CREW_DOOR'],
        ['  /* 窓から床に落ちる光だまり（個室 3 + ラウンジ右舷 4。窓の一覧から作る）    */', '  /* 窓から床に落ちる光だまり（個室 3 + ラウンジ右舷 3）                     */'],
      ]),
    ),
    '0dbcc58fb24a61f04b27799c32503302',
  );
});

test('layout.js は Phase A の差分（LOUNGE_BAY・LOUNGE_SHIFT_X・LOUNGE.x1・見取り図）を戻すと baseline と同一（md5）。ほかの寸法は 1 つも変えていない', () => {
  const s = revertRoom1(read('js/interior/layout.js')); // 【Room1Desk】Room 1 の仕事スペースの差分（ROOM1_DESK・ジャンプ先の向き）を先に戻す
  const start = s.indexOf('/**\n * 【Phase A】');
  const end = s.indexOf('/** Dining & Lounge（最後部の車両。車体の全幅） */');
  assert.ok(start > 0 && end > start);
  const t = (s.slice(0, start) + s.slice(end))
    .replace('  x1: 21.12 + LOUNGE_BAY, // 最後部の壁の内面（【Phase A】v12〜の 21.12 + 1 区画 = 24.72）', '  x1: 21.12, // 最後部の壁の内面')
    .replace(' *   │ROOM││ リンさん ││  4 匹    ││ (空き)   ││        ││ ﾎﾛｸﾞﾗﾑ [空き] 大テーブル ラウンジ│', ' *   │ROOM││ リンさん ││  4 匹    ││ (空き)   ││        ││ 大テーブル 6 席 ラウンジ 4 席│')
    .replace(' *   └────┘└───🚪───┘└───🚪───┘└───🚪───┘└────────┘│ 本棚  【Phase A】+3.6 m カウンター│パノラマ', ' *   └────┘└───🚪───┘└───🚪───┘└───🚪───┘└────────┘│ ホログラム  カウンター   │パノラマ');
  assert.equal(md5(t), '357f7bc2dda8877b71d33301e8752454');
});

test('scope：季節装飾・schedule・Room Lock・movement・sleep・blink・Journey State・船・MAP は触っていない（md5）', () => {
  const m = (f) => createHash('md5').update(revertRoom1(readFileSync(root + f, 'utf8'))).digest('hex'); // 【FullVoiceV5】v5 の差分（revertRoom1 の中で先に revertFullVoiceV5）を戻してから
  assert.equal(m('js/interior/residentmovement.js'), '6fd4bf937c397b5f44402fd11b16b605');
  assert.equal(m('js/interior/roomaccess.js'), '07b7dbf4e47786f566aa2f85cd98c3ca');
  assert.equal(m('js/residentschedule.js'), 'a6276544174ec62cc13fff8b5974aa1e');
  assert.equal(m('js/interior/data/residentschedule.js'), 'b098a12b8006878910f38351dcd238ca');
  assert.equal(m('js/interior/sleepvisual.js'), '1ae84229f6c060ae421685fd7a7bd964');
  assert.equal(m('js/interior/blinkcontroller.js'), '4a50b2a619bc083645dfa1adb9221f4d');
  assert.equal(m('js/journeystate.js'), 'f66b68af9d092b004cb4a395ae2de2e8');
  assert.equal(m('data/water.json'), '65bbe2d43524266698922cb624e71690'); // 【MapSeto】瀬戸内 4 河川（高梁川・旭川・吉井川・太田川＋旧太田川）を追加。旧値 237de1290dce5cb3dc78e9f6f157911e
});
