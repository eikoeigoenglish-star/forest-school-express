// 【Phase B】季節装飾スロット（Train / Ship の Dining & Lounge に 1 か所ずつ）と、その前提の確認。
//   0. polished 版の monkey.glb・squirrel.glb（正式採用）の md5
//   1. スロットの定義（共通の形・vehicle に依存しない API・装飾は置かない）
//   2. Train：Lounge の中・床の上・天井の下・家具 / メッシュ / ホログラム / 本棚 / 住人 / 料理 / 主な歩行ルートに重ならない・窓に大きく掛からない
//   3. Ship：同じ確認（船首側・左舷）
//   4. Train の延長区画の微調整（吊りランプ 1 つ・PointLight 7 つ・天井のリブのピッチ）と、差分がそれだけであること（戻すと Phase A の md5）
// lounge.js・shipbuild.js は three.js を import するので、このファイルの中だけ 'three' を js/vendor の three.js へ解決する
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { SLIM_REMOVED_FILES } from './fixtures/slim/revert.mjs'; // 【Slim】減量で同梱をやめたファイル（当時の md5 を記録）
import { createHash } from 'node:crypto';
import { revertUX, readRevertedUX, UX_NEW_FILES } from './fixtures/ux/revert.mjs'; // 【UX】UX 5 点の行（【UX】印・begin〜end・UX_REPLACEMENTS）を先に戻してから従来どおり md5 を確かめる（期待値は変更なし）
import { revertPhaseC } from './fixtures/phaseC/revert.mjs'; // 【Phase C】Phase C の行（季節テーマ・装飾の組み込み）を戻してから確かめる
import { revertSnapshot, SNAPSHOT_NEW_FILES } from './fixtures/snapshot/revert.mjs'; // 【Snapshot Mode】Snapshot の行（【Snapshot】印・begin〜end）を戻してから確かめる
import { revertVoice, VOICE_NEW_FILES } from './fixtures/voice/revert.mjs'; // 【Voice】フルボイスの行（【Voice】印・begin〜end）を先に戻してから従来どおり確かめる（期待値は変更なし）
import { revertTrainJs, revertLoungeJs, revertMainJs } from './fixtures/phaseB/revert.mjs';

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
const SL = await import('../js/interior/seasonalslots.js');
const { SEASONAL_DECORATION_SLOTS, SEASONAL_SLOT_ENVELOPE, SEASONAL_SLOT_ROOMS, getSeasonalDecorationSlot, listSeasonalDecorationSlots, seasonalSlotBox, fitsSeasonalSlot, placeInSeasonalSlot } = SL;
const { LOUNGE, LOUNGE_DOOR, CORRIDOR, WALL, loungeCeil } = await import('../js/interior/layout.js');
const { SLOUNGE, BEAM, SH, SHIP_HOLO, SCORR } = await import('../js/interior/shiplayout.js');
const { buildLounge, LOUNGE_WINDOWS, HOLOGRAM_POS } = await import('../js/interior/lounge.js');
const { buildShipLounge, SHIP_LOUNGE_DOOR, SHIP_AFT_DOOR } = await import('../js/interior/shipbuild.js');
const { RESIDENT_PLACEMENTS, BODY_RADIUS } = await import('../js/interior/residentplacement.js');
const { MEAL_SLOTS } = await import('../js/mealprops.js');
const { ROUTES } = await import('../js/interior/residentmovement.js');

const read = (f) => readFileSync(root + f, 'utf8');
const md5 = (s) => createHash('md5').update(s).digest('hex');
const md5f = (f) => md5(readRevertedUX(root + f)); // 【UX】
const PLAYER_R = 0.15; // train.js の PLAYER.radius

/* ---------------------------------------------------------------------- */
/* Builder の代役（GPU・DOM なし）：メッシュの外接箱と当たり判定を集める          */
/* ---------------------------------------------------------------------- */
function probe(build) {
  const meshes = [];
  const colls = [];
  const bb = (geo, m) => {
    geo.computeBoundingBox();
    const b = geo.boundingBox.clone();
    if (m) b.applyMatrix4(m);
    return b;
  };
  const t = {
    sec: 'lounge',
    section(n) {
      const p = this.sec;
      this.sec = n;
      return p;
    },
    B(key, x0, x1, y0, y1, z0, z1) {
      meshes.push({ key, sec: this.sec, x0, x1, y0, y1, z0, z1 });
    },
    RB(key, w, h, d, r, x, y, z) {
      meshes.push({ key, sec: this.sec, x0: x - w / 2, x1: x + w / 2, y0: y - h / 2, y1: y + h / 2, z0: z - d / 2, z1: z + d / 2 });
    },
    add(key, geo, m) {
      const q = bb(geo, m);
      if (Number.isFinite(q.min.x)) meshes.push({ key, sec: this.sec, x0: q.min.x, x1: q.max.x, y0: q.min.y, y1: q.max.y, z0: q.min.z, z1: q.max.z });
    },
    coll(x0, x1, z0, z1, o = {}) {
      colls.push({ x0, x1, z0, z1, ...o });
    },
    foliage(R, x, y, z, r) {
      meshes.push({ key: 'foliage', sec: this.sec, x0: x - r, x1: x + r, y0: y, y1: y + r, z0: z - r, z1: z + r });
    },
    ivy() {},
    finish() {},
    plate: () => new THREE.Mesh(),
    doorPanel: () => new THREE.Group(),
    ring: (ow, oh, d) => new THREE.BoxGeometry(d, oh, ow).rotateY(Math.PI / 2),
    curtain: (w, h) => new THREE.BoxGeometry(w, h, 0.05).translate(0, h / 2, 0),
    rbGeo: (w, h, d) => new THREE.BoxGeometry(w, h, d),
  };
  const b = new Proxy(t, { get: (o, k) => (k in o ? o[k] : () => new THREE.BufferGeometry()) });
  const ret = build(b);
  return { meshes, colls, ret };
}
const TR = probe(buildLounge);
const SP = probe(buildShipLounge);

const TS = getSeasonalDecorationSlot('train');
const SS = getSeasonalDecorationSlot('ship');
const TB = seasonalSlotBox(TS);
const SB = seasonalSlotBox(SS);
const ovXZ = (a, b, e = 0) => a.x0 < b.x1 - e && b.x0 < a.x1 - e && a.z0 < b.z1 - e && b.z0 < a.z1 - e;
const ov3 = (a, b) => ovXZ(a, b) && a.y0 < b.y1 && b.y0 < a.y1;
/** 箱と点の水平距離 */
const dist = (b, x, z) => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1));
/** 箱と線分（[x, z] → [x, z]）の水平距離（細かく刻んで最小） */
const distSeg = (b, [ax, az], [bx, bz]) => {
  let d = Infinity;
  for (let i = 0; i <= 200; i++) d = Math.min(d, dist(b, ax + ((bx - ax) * i) / 200, az + ((bz - az) * i) / 200));
  return d;
};
const holoBox = (p) => ({ x0: p.x - 0.42, x1: p.x + 0.42, z0: p.z - 0.42, z1: p.z + 0.42 }); // train.js _buildHologram の Collider

/** 格子の上で 葉っぱ（半径 0.15）が start から届く点の集合。blocks = 当たり判定（+ 追加の箱） */
function walkGrid(blocks, area, start) {
  const h = 0.05;
  const nx = Math.round((area.x1 - area.x0) / h);
  const nz = Math.round((area.z1 - area.z0) / h);
  const free = (x, z) => {
    if (z < area.z0 + PLAYER_R || z > area.z1 - PLAYER_R || x > area.x1 - PLAYER_R || x < area.x0 + PLAYER_R) return false;
    for (const b of blocks) if (dist(b, x, z) < PLAYER_R - 1e-9) return false;
    return true;
  };
  const seen = new Uint8Array((nx + 1) * (nz + 1));
  const idx = (x, z) => [Math.round((x - area.x0) / h), Math.round((z - area.z0) / h)];
  const [si, sj] = idx(...start);
  assert.ok(free(area.x0 + si * h, area.z0 + sj * h), 'start は空いている');
  const q = [[si, sj]];
  seen[si * (nz + 1) + sj] = 1;
  while (q.length) {
    const [i, j] = q.pop();
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di;
      const c = j + dj;
      if (a < 0 || c < 0 || a > nx || c > nz || seen[a * (nz + 1) + c]) continue;
      if (!free(area.x0 + a * h, area.z0 + c * h)) continue;
      seen[a * (nz + 1) + c] = 1;
      q.push([a, c]);
    }
  }
  return (x, z) => {
    const [i, j] = idx(x, z);
    return !!seen[i * (nz + 1) + j];
  };
}

/* ---------------------------------------------------------------------- */
/* 0. polished 版の character asset                                          */
/* ---------------------------------------------------------------------- */
test('asset：monkey.glb・squirrel.glb は正式採用の polished 版（旧版は *_before.glb として同梱のまま）。GLB は増えていない', () => {
  assert.equal(md5f('models/characters/monkey.glb'), '718031283449d9dee651d31ee87f0b99');
  assert.equal(md5f('models/characters/squirrel.glb'), '2dc05c3246a0c98c9479aca62f5dae9a');
  // 【Slim】旧版（*_before.glb・綴り違いの重複 monkey_bofore.glb）はアプリから読まれないので 2026-12-20 の減量で同梱をやめた（原本は退避 ZIP）。
  //   削除時の md5 が当時の旧版と同じこと・もう置いていないことを確かめる（旧：md5f('models/characters/monkey_before.glb') === 'f6f78aba…'・md5f('models/characters/squirrel_before.glb') === '4aef79fa…'）
  const removed = Object.fromEntries(SLIM_REMOVED_FILES.map((e) => [e.path, e.md5]));
  assert.equal(removed['models/characters/monkey_before.glb'], 'f6f78abaef8540b4bdabf19d2901bc8d');
  assert.equal(removed['models/characters/squirrel_before.glb'], '4aef79fadd5101d26e169c976d773b2c');
  for (const f of ['models/characters/monkey_before.glb', 'models/characters/monkey_bofore.glb', 'models/characters/squirrel_before.glb']) assert.ok(!existsSync(root + f), f);
  const glb = (d) => readdirSync(root + d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? glb(`${d}/${e.name}`) : e.name.endsWith('.glb') ? [`${d}/${e.name}`] : []));
  assert.equal(glb('models').length, 14 - 3, '季節装飾の GLB は足していない'); // 【Slim】旧版の GLB 3 つ（monkey_before・monkey_bofore・squirrel_before）を削除（旧：14）
});

/* ---------------------------------------------------------------------- */
/* 1. スロットの定義                                                           */
/* ---------------------------------------------------------------------- */
test('定義：Train / Ship の Lounge に 1 つずつ。position・rotationY・facing・width / depth / height・floorY・vehicle・zone・location を持ち、同じ外形', () => {
  assert.deepEqual(Object.keys(SEASONAL_DECORATION_SLOTS).sort(), ['ship', 'train']);
  assert.deepEqual(listSeasonalDecorationSlots().map((s) => s.id), ['train-lounge', 'ship-lounge']);
  assert.deepEqual(SEASONAL_SLOT_ENVELOPE, { width: 1.3, depth: 1.2, height: 2.1 });
  for (const [v, s] of [['train', TS], ['ship', SS]]) {
    assert.equal(s.vehicle, v);
    assert.equal(s.zone, 'lounge');
    assert.equal(s.location, 'Dining & Lounge');
    assert.equal(RESIDENT_PLACEMENTS[v][s.location] !== undefined, true, 'schedule の location 名と同じ');
    for (const k of ['x', 'y', 'z']) assert.ok(Number.isFinite(s.position[k]), `${v} position.${k}`);
    assert.ok(Number.isFinite(s.rotationY));
    assert.equal(s.floorY, 0);
    assert.equal(s.position.y, s.floorY);
    assert.ok(s.width > 0 && s.depth > 0 && s.height > 0);
    assert.deepEqual([s.width, s.depth, s.height], [1.3, 1.2, 2.1]);
    assert.ok(s.height >= 1.9 && s.height <= 2.2, '高さ 2 m 前後の縦長のもの');
    // facing（正面の向き）= ローカル +Z を rotationY 回した向き（three.js の rotation.y）
    assert.ok(Math.abs(Math.sin(s.rotationY) - s.facing.x) < 1e-9 && Math.abs(Math.cos(s.rotationY) - s.facing.z) < 1e-9, `${v} facing`);
    assert.ok(Object.isFrozen(s) && Object.isFrozen(s.position));
  }
  assert.equal(getSeasonalDecorationSlot('train', 'lounge'), TS);
  assert.equal(getSeasonalDecorationSlot('ship', 'viewroom'), null);
  assert.equal(getSeasonalDecorationSlot('plane'), null);
});

test('API：vehicle に依存しない（同じ関数で置く・収まるか判定）。外接箱・fits・place', () => {
  assert.ok(fitsSeasonalSlot(TS, { width: 1.2, depth: 1.1, height: 2.0 }));
  assert.ok(fitsSeasonalSlot(SS, { width: 1.3, depth: 1.2, height: 2.1 }));
  assert.ok(!fitsSeasonalSlot(TS, { width: 1.31, depth: 1, height: 1 }));
  assert.ok(!fitsSeasonalSlot(SS, { width: 1, depth: 1, height: 2.2 }));
  assert.ok(!fitsSeasonalSlot(SS, { width: 0, depth: 1, height: 1 }));
  for (const s of [TS, SS]) {
    const o = placeInSeasonalSlot(s, new THREE.Object3D());
    assert.deepEqual([o.position.x, o.position.y, o.position.z, o.rotation.y], [s.position.x, s.floorY, s.position.z, s.rotationY]);
    // 置いた装飾のローカルの外接箱（幅 × 高さ × 奥行）のワールドの箱 = seasonalSlotBox
    o.add(new THREE.Mesh(new THREE.BoxGeometry(s.width, s.height, s.depth).translate(0, s.height / 2, 0)));
    o.updateMatrixWorld(true);
    const w = new THREE.Box3().setFromObject(o);
    const b = seasonalSlotBox(s);
    for (const [a, c] of [[w.min.x, b.x0], [w.max.x, b.x1], [w.min.y, b.y0], [w.max.y, b.y1], [w.min.z, b.z0], [w.max.z, b.z1]]) assert.ok(Math.abs(a - c) < 1e-6, `${s.id} ${a} ${c}`);
  }
  for (const [k, v] of Object.entries({ x0: 12.65, x1: 13.95, y0: 0, y1: 2.1, z0: 0.35, z1: 1.55 })) assert.ok(Math.abs(TB[k] - v) < 1e-9, `train ${k} ${TB[k]}`);
  for (const [k, v] of Object.entries({ x0: 8.1, x1: 9.4, y0: 0, y1: 2.1, z0: 6.6, z1: 7.8 })) assert.ok(Math.abs(SB[k] - v) < 1e-9, `ship ${k} ${SB[k]}`);
});

test('装飾は置かない：スロットの定義に日付・季節・装飾の種類の知識が無い・lounge の中にスロットの箱の中のメッシュが無い', () => {
  const src = read('js/interior/seasonalslots.js');
  assert.doesNotMatch(src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''), /Date|getMonth|month|season(al)?Theme|kadomatsu|christmas|halloween|tanabata|sakura|\.glb|GLTFLoader/i);
  assert.doesNotMatch(src, /from 'three'|document\.|window\./);
  // train.js の debug の箱は ?debug=1 のときだけ（関数の入口で確かめる）・通常表示では作らない
  const t = read('js/interior/train.js');
  const fn = t.slice(t.indexOf('  showSeasonalSlots(on) {'), t.indexOf('    this._seasonalSlotDebug = g;'));
  assert.match(fn, /if \(!on \|\| !s \|\| !\/\[\?&\]debug=1\\b\/\.test\(location\.search\)\) return false;/);
  assert.match(t, /if \(\/\[\?&\]seasonalSlots=1\\b\/\.test\(location\.search\)\) this\.showSeasonalSlots\(true\);/);
  assert.match(read('js/main.js'), /seasonalSlots: \(on = true\) => \(boarding\.inRoom \? boarding\.room\?\.showSeasonalSlots\?\.\(on\)/);
  // main.js の DHT.debug は ui.debug（?debug=1）のときだけ作られる（既存）
  const m = read('js/main.js');
  assert.ok(m.indexOf('if (ui.debug) {') < m.indexOf('seasonalSlots: (on = true)'));
});

/* ---------------------------------------------------------------------- */
/* 2. Train                                                                  */
/* ---------------------------------------------------------------------- */
test('Train：Dining & Lounge の中・右舷側・床の上・天井（側壁の上端 2.35・丸い天井）の下。ホログラムと食卓の間', () => {
  const R = SEASONAL_SLOT_ROOMS.train.lounge;
  assert.ok(TB.x0 > R.x0 && TB.x1 < R.x1 && TB.z0 > R.z0 && TB.z1 < R.z1, 'Lounge の中');
  assert.equal(TS.side, 'starboard');
  assert.ok(TB.z1 < (LOUNGE.z0 + LOUNGE.z1) / 2, '右舷の半分');
  assert.ok(TB.y0 >= 0);
  for (let z = TB.z0; z <= TB.z1 + 1e-9; z += 0.05) assert.ok(loungeCeil(z) - TB.y1 >= 0.25, `天井まで 0.25 m 以上 z ${z}`);
  assert.ok(TB.y1 <= TS.ceilingY && TS.ceilingY === LOUNGE.wallTop);
  // ホログラム（当たり判定・像の幅 1.48 m）と大テーブル・最初の椅子の間
  assert.ok(TB.x0 - (HOLOGRAM_POS.x + 0.74) >= 0.4, 'ホログラムの像から 0.4 m 以上');
  const table = TR.colls.find((c) => c.name === 'lounge:table');
  const chairs = TR.colls.filter((c) => c.name === 'lounge:chair');
  assert.ok(table.x0 - TB.x1 >= 1.4 && Math.min(...chairs.map((c) => c.x0)) - TB.x1 >= 1.4, '食卓・椅子から 1.4 m 以上');
  // Phase A で空けた床（x 11.6〜15.4）の中
  assert.ok(TB.x0 >= 11.6 && TB.x1 <= 15.4);
});

test('Train：家具・当たり判定・メッシュ（床以外）・本棚・ホログラムに重ならない。吊りランプはスロットの上に無い', () => {
  for (const c of [...TR.colls.filter((q) => !q.wall), { ...holoBox(HOLOGRAM_POS), name: 'hologram' }]) assert.ok(!ovXZ(TB, c), `${c.name}`);
  for (const c of TR.colls.filter((q) => q.wall)) assert.ok(!ovXZ(TB, c), `wall ${c.name}`);
  const hits = TR.meshes.filter((m) => m.key !== 'floor' && m.key !== 'vault' && ov3(TB, m));
  assert.deepEqual(hits.map((m) => m.key), []);
  const book = TR.colls.find((c) => c.name === 'lounge:bookcase');
  assert.ok(TB.x0 - book.x1 > 3);
  // 天井：吊りランプ（glow の大きい球）・ランプの PointLight はスロットの外接箱の外
  for (const m of TR.meshes.filter((q) => q.key === 'glow' && q.x1 - q.x0 > 0.3)) assert.ok(!ovXZ(TB, m), `pendant ${m.x0}`);
});

test('Train：窓に大きく掛からない（右舷の窓の柱の前。掛かるのは窓の端 0.15 m ずつ）・窓枠 / カーテンから離れている', () => {
  const W = LOUNGE_WINDOWS.starboard;
  let cover = 0;
  for (const w of W) {
    const c = Math.max(0, Math.min(TB.x1, w.x1) - Math.max(TB.x0, w.x0));
    assert.ok(c / (w.x1 - w.x0) <= 0.1, `窓 ${w.x0}〜${w.x1} に ${c.toFixed(2)} m`);
    cover += c;
  }
  assert.ok(Math.abs(cover - 0.3) < 1e-9);
  assert.ok(Math.abs(TS.position.x - (W[0].x1 + W[1].x0) / 2) < 1e-9, 'x は 1 枚目と 2 枚目の窓の間の柱の中心（実装の窓の位置から）');
  const near = TR.meshes.filter((m) => m.z1 < 0.3 && m.y1 > 0.5 && m.x1 > TB.x0 - 0.5 && m.x0 < TB.x1 + 0.5);
  assert.ok(near.length > 0 && Math.max(...near.map((m) => m.z1)) < TB.z0 - 0.1, '窓枠・カーテン・壁ランプ・バナーから 0.1 m 以上');
});

test('Train：住人の席・料理の slot・住人の歩行ルートに重ならない', () => {
  for (const [loc, ps] of Object.entries(RESIDENT_PLACEMENTS.train)) {
    if (ps === 'home') continue;
    for (const [id, p] of Object.entries(ps)) assert.ok(dist(TB, p.x, p.z) >= BODY_RADIUS[id] + 0.3, `${loc} ${id}`);
  }
  for (const [loc, ss] of Object.entries(MEAL_SLOTS.train)) for (const [k, s] of Object.entries(ss)) assert.ok(dist(TB, s.x, s.z) >= 0.3, `${loc} ${k}`);
  for (const pts of Object.values(ROUTES.train)) for (let i = 1; i < pts.length; i++) assert.ok(distSeg(TB, pts[i - 1], pts[i]) > 3, '住人は Corridor だけを歩く');
});

test('Train：主な歩行ルート（入口 → 延長区画の通路 → 食卓の左舷 → ラウンジ）から 0.5 m 以上。スロットをふさいでも入口・食卓・ソファー（アームチェア）・ホログラム・出口へ歩ける', () => {
  const MAIN = [[9.6, 3.7], [11.2, 3.2], [13.4, 2.6], [15.2, 2.95], [19.2, 3.35], [21.4, 2.3], [22.7, 2.2]];
  for (let i = 1; i < MAIN.length; i++) assert.ok(distSeg(TB, MAIN[i - 1], MAIN[i]) >= PLAYER_R + 0.35, `区間 ${i}`);
  const area = { x0: 7.5, x1: LOUNGE.x1, z0: 0, z1: LOUNGE.z1 };
  const corridorWall = { x0: 6.0, x1: LOUNGE.x0 - WALL, z0: -1, z1: CORRIDOR.z0 }; // 廊下の右舷側の壁（配膳室）
  const base = [...TR.colls, holoBox(HOLOGRAM_POS), corridorWall];
  const reach = walkGrid([...base, TB], area, [8.2, 3.7]);
  const goals = {
    'enter (door)': [9.6, 3.7],
    'hologram front': [10.75, 2.6],
    'dining starboard chair front (15.4, 0.95)': [15.4, 0.95],
    'dining starboard aisle (window ↔ chairs)': [17.0, 0.4],
    'dining port aisle (chairs ↔ counter)': [19.2, 3.35],
    'sofa / armchairs (lounge area)': [21.4, 2.3],
    'rear round table': [23.15, 2.15],
    'slot front (+Z)': [13.3, 1.8],
    'slot side (hologram side)': [12.35, 0.9],
    'slot side (table side)': [14.25, 0.9],
  };
  for (const [k, p] of Object.entries(goals)) assert.ok(reach(...p), k);
});

/* ---------------------------------------------------------------------- */
/* 3. Ship                                                                   */
/* ---------------------------------------------------------------------- */
test('Ship：Dining & Lounge の中・船首側・左舷側・床の上・天井（梁の下面 2.64）の下', () => {
  const R = SEASONAL_SLOT_ROOMS.ship.lounge;
  assert.ok(SB.x0 > R.x0 && SB.x1 < R.x1 && SB.z0 > R.z0 && SB.z1 < R.z1, 'Lounge の中');
  assert.equal(SS.side, 'port');
  assert.ok(SB.z0 > BEAM / 2, '左舷の半分');
  assert.ok((SB.x0 + SB.x1) / 2 < (SLOUNGE.x0 + SLOUNGE.x1) / 2, '船首側の半分');
  assert.ok(SB.y0 >= 0 && SB.y1 <= SS.ceilingY && SS.ceilingY < SH);
  // スロットの真上にあるもの（天井の梁・天井）の下面まで
  const above = SP.meshes.filter((m) => m.y0 > SB.y1 && ovXZ(SB, m));
  assert.ok(above.length > 0 && Math.min(...above.map((m) => m.y0)) - SB.y1 >= 0.5, `天井の梁まで 0.5 m 以上（${Math.min(...above.map((m) => m.y0))}）`);
});

test('Ship：家具・当たり判定・メッシュ（床以外）・カウンター・アームチェア・ホログラムに重ならない。カウンターの前・アームチェアの後ろに通れる幅を残す', () => {
  for (const c of [...SP.colls, { ...holoBox(SHIP_HOLO), name: 'hologram' }]) assert.ok(!ovXZ(SB, c), `${c.name}`);
  const hits = SP.meshes.filter((m) => !['floor', 'carpet'].includes(m.key) && !(m.y0 >= SH - 0.1) && ov3(SB, m));
  assert.deepEqual(hits.map((m) => m.key), []);
  const counter = SP.colls.find((c) => c.name === 'sl:counter');
  const arm = SP.colls.filter((c) => c.name === 'lounge:armchair');
  assert.ok(SB.x0 - counter.x1 >= 0.6, `カウンターの前 ${(SB.x0 - counter.x1).toFixed(2)} m`);
  assert.ok(Math.min(...arm.map((c) => c.x0)) - SB.x1 >= 0.6, 'アームチェアの後ろ');
  // カーペット（ラウンジの敷物）にも掛からない
  for (const m of SP.meshes.filter((q) => q.key === 'carpet')) assert.ok(!ovXZ(SB, m), `carpet ${m.x0}`);
});

test('Ship：窓を完全には塞がない（左舷の 1 枚目の窓 7.9〜9.9 の前。両端に 0.2 m・0.5 m 残る。ほかの窓には掛からない）・窓台 / 窓枠 / カーテンから 0.15 m 以上', () => {
  const glass = SP.meshes.filter((m) => m.key === 'brass' && m.z0 > BEAM - 0.1 && m.y1 - m.y0 > 1.2); // 左舷の窓の真鍮の枠（ガラスの外周）
  assert.equal(glass.length, 2);
  const [w1, w2] = glass.sort((a, b) => a.x0 - b.x0).map((m) => ({ x0: m.x0 + 0.02, x1: m.x1 - 0.02 }));
  assert.ok(Math.abs(w1.x0 - 7.9) < 0.01 && Math.abs(w1.x1 - 9.9) < 0.01);
  const c1 = Math.min(SB.x1, w1.x1) - Math.max(SB.x0, w1.x0);
  assert.ok(c1 / (w1.x1 - w1.x0) <= 0.66, `窓の幅の ${((100 * c1) / 2).toFixed(0)} %`);
  assert.ok(SB.x0 - w1.x0 >= 0.19 && w1.x1 - SB.x1 >= 0.49, '窓の両端は見える');
  assert.ok(Math.min(SB.x1, w2.x1) - Math.max(SB.x0, w2.x0) <= 0, '2 枚目の窓には掛からない');
  const near = SP.meshes.filter((m) => m.z0 > BEAM - 0.3 && m.y1 > 0.5 && m.x1 > SB.x0 - 0.5 && m.x0 < SB.x1 + 0.5 && m.y0 < 2.6);
  assert.ok(near.length > 0 && Math.min(...near.map((m) => m.z0)) - SB.z1 >= 0.15, '窓台・窓枠・カーテンから 0.15 m 以上');
});

test('Ship：住人の席・料理の slot・住人の歩行ルート（Aft Observation Deck）に重ならない', () => {
  for (const [loc, ps] of Object.entries(RESIDENT_PLACEMENTS.ship)) {
    if (ps === 'home') continue;
    for (const [id, p] of Object.entries(ps)) assert.ok(dist(SB, p.x, p.z) >= BODY_RADIUS[id] + 0.3, `${loc} ${id}`);
  }
  for (const [loc, ss] of Object.entries(MEAL_SLOTS.ship)) for (const [k, s] of Object.entries(ss)) assert.ok(dist(SB, s.x, s.z) >= 0.3, `${loc} ${k}`);
  for (const pts of Object.values(ROUTES.ship)) for (let i = 1; i < pts.length; i++) assert.ok(distSeg(SB, pts[i - 1], pts[i]) > 5, '住人は Aft Deck だけを歩く');
});

test('Ship：主な歩行ルート（廊下の入口 → 中央の通路 → Aft Deck のガラス戸）から 2 m 以上。スロットをふさいでも食卓・ソファー・アームチェア・カウンター・出入口へ歩ける', () => {
  const zc = (SHIP_LOUNGE_DOOR.z0 + SHIP_LOUNGE_DOOR.z1) / 2;
  const MAIN = [[SLOUNGE.x0 + 0.2, zc], [SLOUNGE.x1 - 0.2, (SHIP_AFT_DOOR.z0 + SHIP_AFT_DOOR.z1) / 2]];
  assert.ok(distSeg(SB, MAIN[0], MAIN[1]) >= 2.0);
  const area = { x0: SLOUNGE.x0 - 1.2, x1: SLOUNGE.x1 + 1.0, z0: 0, z1: BEAM };
  const walls = [
    { x0: area.x0 - 1, x1: SLOUNGE.x0 - 0.12, z0: -1, z1: SCORR.z0 }, // 廊下の外（船室）
    { x0: area.x0 - 1, x1: SLOUNGE.x0 - 0.12, z0: SCORR.z1, z1: BEAM + 1 },
    { x0: SLOUNGE.x1 + 0.12, x1: area.x1 + 1, z0: -1, z1: SHIP_AFT_DOOR.z0 }, // Aft Deck 側の壁の外
    { x0: SLOUNGE.x1 + 0.12, x1: area.x1 + 1, z0: SHIP_AFT_DOOR.z1, z1: BEAM + 1 },
  ];
  const reach = walkGrid([...SP.colls, holoBox(SHIP_HOLO), ...walls, SB], area, [SLOUNGE.x0 - 0.6, zc]);
  const goals = {
    'enter (door)': [SLOUNGE.x0 + 0.4, zc],
    'aft door': [SLOUNGE.x1 + 0.5, zc],
    'hologram front': [10.4, 2.75],
    'table 1 (bow)': [8.3, 3.4],
    'table 2 (aft)': [12.6, 3.4],
    'sofa front': [12.55, 7.4],
    'armchair front': [11.35, 5.1],
    'counter front': [7.6, 5.6],
    'slot front (-Z)': [8.75, 6.3],
    'slot side (counter side)': [7.8, 7.2],
    'slot side (armchair side)': [9.75, 7.2],
  };
  for (const [k, p] of Object.entries(goals)) assert.ok(reach(...p), k);
});

/* ---------------------------------------------------------------------- */
/* 4. Train の延長区画の微調整と差分                                           */
/* ---------------------------------------------------------------------- */
test('Train 照明：延長区画の通路の上に大テーブルと同じ吊りランプを 1 つ（x 13.3・z 2.15）。PointLight は列車 7 つ（船は 6 つのまま）', () => {
  const pend = TR.meshes.filter((m) => m.key === 'glow' && m.x1 - m.x0 > 0.3);
  const p = pend.find((m) => Math.abs((m.x0 + m.x1) / 2 - 13.3) < 1e-6);
  const dining = pend.find((m) => Math.abs((m.x0 + m.x1) / 2 - 16.25) < 1e-6);
  assert.ok(p && dining);
  assert.ok(Math.abs(p.x1 - p.x0 - (dining.x1 - dining.x0)) < 1e-9 && Math.abs(p.y0 - dining.y0) < 1e-9, '同じ大きさ・同じ高さ');
  assert.ok(Math.abs((p.z0 + p.z1) / 2 - (LOUNGE.z0 + LOUNGE.z1) / 2) < 1e-9);
  const L = TR.ret.lights.at(-1);
  assert.deepEqual([L.x, L.y, L.z], [13.3, 2.35, (LOUNGE.z0 + LOUNGE.z1) / 2]);
  const t = read('js/interior/train.js');
  assert.match(t, /const n = this\.kind === 'train' \? 7 : 6;\n {4}for \(let i = 0; i < n; i\+\+\) \{\n {6}const l = new THREE\.PointLight\(0xffc985, 2\.4, 9, 2\);/);
  // lounge の PointLight の置き場所 = lounge.lights 5 + 前（ホログラム）+ 最後部 = 7（ほかのゾーンは 6 つ、7 つ目は intensity 0）
  assert.match(t, /if \(zone\.id === 'lounge'\) pts = \[\.\.\.this\.lounge\.lights, new THREE\.Vector3\(10\.3, 2\.3, 1\.6\), new THREE\.Vector3\(20\.2 \+ LOUNGE_BAY, 2\.2, 2\.6\)\];/);
  assert.equal(TR.ret.lights.length + 2, 7);
  // 船の照明（ship.js）は変えていない
  assert.equal(md5f('js/interior/ship.js'), '64a33e936729400b54c37692c39ba181');
  assert.match(read('js/interior/ship.js'), /PointLight 6 つを移す先/);
});

test('Train 天井のリブ：既存のピッチ 1.5 m のまま、前後の余りを同じに（10 本・両端 1.05 m）。埋め込み灯はリブの真ん中。12 m なら v12 と同じ並び', () => {
  const ribs = TR.meshes.filter((m) => m.key === 'vaultWood').map((m) => (m.x0 + m.x1) / 2).sort((a, b) => a - b);
  assert.equal(ribs.length, 10);
  for (let i = 1; i < ribs.length; i++) assert.ok(Math.abs(ribs[i] - ribs[i - 1] - 1.5) < 1e-9);
  assert.ok(Math.abs(ribs[0] - LOUNGE.x0 - (LOUNGE.x1 - ribs.at(-1))) < 1e-9, '前後の余りが同じ');
  assert.ok(Math.abs(ribs[0] - LOUNGE.x0 - 1.05) < 1e-9);
  const down = TR.meshes.filter((m) => m.key === 'glow' && m.x1 - m.x0 < 0.1 && m.y0 > 2.3).map((m) => +((m.x0 + m.x1) / 2).toFixed(3));
  const xs = [...new Set(down)].sort((a, b) => a - b);
  assert.equal(xs.length, 9);
  for (let i = 0; i < xs.length; i++) assert.ok(Math.abs(xs[i] - (ribs[i] + 0.75)) < 1e-6, 'リブとリブの真ん中');
  // 同じ式で 12.0 m（v12〜Phase 4F）のときは x0 + 0.75 から 8 本・埋め込み灯 x0 + 1.5 から 7 つ（v12 と同じ）
  const len = 12.0;
  const n = Math.floor(len / 1.5);
  assert.deepEqual([n, (len - (n - 1) * 1.5) / 2], [8, 0.75]);
});

test('差分は Phase B の分だけ：train.js・lounge.js・main.js は Phase B の差分を戻すと Phase A と同一（md5）。layout・residentplacement・mealprops・ship は無変更', () => {
  assert.equal(md5(revertTrainJs(revertPhaseC(revertVoice(read('js/interior/train.js'))))), '7cc664993c1c99ba606e44e8f8dc4215'); // 【Voice】
  assert.equal(md5(revertLoungeJs(revertUX(read('js/interior/lounge.js')))), 'b666d5b088d43f19a11d596d2e4c620d');
  assert.equal(md5(revertMainJs(revertPhaseC(revertSnapshot(revertVoice(revertUX(read('js/main.js'))))))), '1a47cff217fd3c8629d37258da7b6e69'); // 【Voice】 // 【Snapshot Mode】Snapshot の行も戻す
  assert.equal(md5f('js/interior/layout.js'), '0fe6d0e7419d1e31c1dbfec143dc13a8');
  assert.equal(md5f('js/interior/shiplayout.js'), '577d93bf972b660a774eb1cb8103b081');
  assert.equal(md5f('js/interior/shipbuild.js'), '4bce5fe62de6e6d6b0239ed1c4c84493');
  assert.equal(md5f('js/interior/ship.js'), '64a33e936729400b54c37692c39ba181');
  for (const [f, h] of [
    ['js/interior/residentplacement.js', '1cff931fc7c16920845b8c773d1d7ea8'],
    ['js/mealprops.js', '16c149983cc0b8c2c8ea8f924edb8c4c'],
    ['js/interior/residentmovement.js', '6fd4bf937c397b5f44402fd11b16b605'],
    ['js/interior/roomaccess.js', '07b7dbf4e47786f566aa2f85cd98c3ca'],
    ['js/interior/sleepvisual.js', '1ae84229f6c060ae421685fd7a7bd964'],
    ['js/interior/blinkcontroller.js', '4a50b2a619bc083645dfa1adb9221f4d'],
    ['js/journeystate.js', 'f66b68af9d092b004cb4a395ae2de2e8'],
    ['js/residentschedule.js', 'a6276544174ec62cc13fff8b5974aa1e'],
  ]) assert.equal(md5f(f), h, f);
});
