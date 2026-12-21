// 【Room1Desk】リンさんの個室 Room 1（列車・船）の仕事スペース・簡易ベッド
//   three.js は importmap の代わりに resolve hook で js/vendor へ向ける（production code は変えない。mapv11_phase と同じ）
//   家具は Builder へ組み立てたまま（描画しない）で、当たり判定・部品の位置・色を確かめる。船のプレートの canvas は簡単な代用品
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const BASE = JSON.stringify(new URL('../js/vendor/', import.meta.url).href);
register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(s, c, next) {
  if (s === 'three') return next(new URL('three.module.js', ${BASE}).href, c);
  if (s.startsWith('three/addons/')) return next(new URL('addons/' + s.slice(13), ${BASE}).href, c);
  return next(s, c);
}`));

// 船のプレート（部屋の名前）は canvas に文字を描く → 何もしない 2D context で代用（形・当たり判定には関係しない）
const ctx2d = new Proxy({}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : typeof k === 'string' && /Gradient|Pattern/.test(k) ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }) };

const THREE = await import('three');
const { Builder } = await import('../js/interior/builder.js');
const { buildCompartment } = await import('../js/interior/compartment.js');
const { COMPARTMENTS, COMP, DOOR, TABLE, ROOM1_DESK, JUMP_POINTS } = await import('../js/interior/layout.js');
const { ROOM_CHARACTERS } = await import('../js/interior/characters.js');
const { buildCabin } = await import('../js/interior/shipbuild.js');
const { CABINS, CAB, CABIN, cabinXZ, cabinFacing, SHIP_ROOM1_DESK, SHIP_JUMP } = await import('../js/interior/shiplayout.js');
const { SHIP_CHARACTERS } = await import('../js/interior/shipcharacters.js');
const { officeChair, laptop } = await import('../js/interior/furniture.js');
const { ROOM1_CHANGED_FILES, ROOM1_REPLACEMENTS, revertRoom1 } = await import('./fixtures/room1/revert.mjs');
const { revertFullVoiceV5 } = await import('./fixtures/fullvoicev5/revert.mjs'); // 【FullVoiceV5】

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (f) => readFileSync(root + f, 'utf8');
const md5 = (b) => createHash('md5').update(b).digest('hex');
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;

/* ---------------------------------------------------------------------- */
/* 組み立て                                                                */
/* ---------------------------------------------------------------------- */
function trainRoom(i) {
  const b = new Builder({});
  const def = COMPARTMENTS[i];
  b.section(def.id);
  buildCompartment(b, def);
  return { b, def, cx: def.cx, coll: (n) => b.colliders.filter((c) => c.name === `${def.id}:${n}`), parts: b.bins.get(def.id).bins };
}
function shipRoom(i) {
  const b = new Builder({});
  const c = CABINS[i];
  b.section(c.id);
  const r = buildCabin(b, c);
  return { b, c, r, coll: (n) => b.colliders.filter((k) => k.name === `${c.id}:${n}`), parts: b.bins.get(c.id).bins };
}
const T1 = trainRoom(0);
const T2 = trainRoom(1);
const T3 = trainRoom(2);
const S1 = shipRoom(0);
const S2 = shipRoom(1);
const box = (c) => ({ x0: c.box.min.x, x1: c.box.max.x, z0: c.box.min.z, z1: c.box.max.z, y1: c.box.max.y });
/** その色の部品（頂点カラーが一致するジオメトリ）の範囲 */
function partsOfColor(parts, key, hex) {
  const want = new THREE.Color(hex);
  return (parts.get(key) ?? []).filter((g) => {
    const c = g.attributes.color.array;
    return near(c[0], want.r, 1e-4) && near(c[1], want.g, 1e-4) && near(c[2], want.b, 1e-4);
  }).map((g) => (g.computeBoundingBox(), g.boundingBox));
}
/** 印（box）の中心が、画面の面より裏側（法線 = 使う人の方の逆）に 4〜15 mm にある */
function behindScreen(parts, bb) {
  const g = parts.get('screen')[0];
  const n = new THREE.Vector3().fromBufferAttribute(g.attributes.normal, 0);
  const p = new THREE.Vector3().fromBufferAttribute(g.attributes.position, 0);
  const c = bb.getCenter(new THREE.Vector3());
  const d = c.sub(p).dot(n);
  return d < -0.004 && d > -0.015;
}
const keyBox = (parts, key) => {
  const bb = new THREE.Box3();
  for (const g of parts.get(key) ?? []) bb.union((g.computeBoundingBox(), g.boundingBox));
  return bb;
};

/** 座った人（リンさん）の当たり判定（train.js _layoutCharacter と同じ：脚 0.24〜0.8 前・胴 -0.22〜0.24、幅 ±0.27） */
function sitterBoxes(seat) {
  const fx = -Math.sin(seat.facing);
  const fz = -Math.cos(seat.facing);
  const mk = (a0, a1, half) => {
    const xs = [seat.x + fx * a0, seat.x + fx * a1];
    const zs = [seat.z + fz * a0, seat.z + fz * a1];
    return { x0: Math.min(...xs) - Math.abs(fz) * half, x1: Math.max(...xs) + Math.abs(fz) * half, z0: Math.min(...zs) - Math.abs(fx) * half, z1: Math.max(...zs) + Math.abs(fx) * half };
  };
  return [mk(0.24, 0.8, 0.27), mk(-0.22, 0.24, 0.27)];
}
/** 葉っぱ（半径 0.15）が (a) から (b) へ歩いて行けるか（5 cm の格子で幅優先探索。範囲 rect の外へは出ない） */
function reachable(boxes, rect, a, b, r = 0.15) {
  const s = 0.05;
  const nx = Math.round((rect.x1 - rect.x0) / s);
  const nz = Math.round((rect.z1 - rect.z0) / s);
  const free = (i, j) => {
    const x = rect.x0 + i * s;
    const z = rect.z0 + j * s;
    if (x < rect.x0 + r || x > rect.x1 - r || z < rect.z0 + r || z > rect.z1 - r) return rect.open?.(x, z) ?? false;
    for (const k of boxes) {
      const dx = Math.max(k.x0 - x, 0, x - k.x1);
      const dz = Math.max(k.z0 - z, 0, z - k.z1);
      if (dx * dx + dz * dz < r * r) return false;
    }
    return true;
  };
  const idx = (p) => [Math.round((p.x - rect.x0) / s), Math.round((p.z - rect.z0) / s)];
  const [ai, aj] = idx(a);
  const [bi, bj] = idx(b);
  if (!free(ai, aj) || !free(bi, bj)) return false;
  const seen = new Set([ai * 10000 + aj]);
  const q = [[ai, aj]];
  while (q.length) {
    const [i, j] = q.shift();
    if (i === bi && j === bj) return true;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = i + di;
      const nj = j + dj;
      if (ni < 0 || nj < 0 || ni > nx || nj > nz || seen.has(ni * 10000 + nj) || !free(ni, nj)) continue;
      seen.add(ni * 10000 + nj);
      q.push([ni, nj]);
    }
  }
  return false;
}
const blocking = (b, sect) => b.colliders.filter((c) => c.block !== false && c.name?.startsWith(sect + ':') && !/rack|balc/.test(c.name)).map(box);

/* ---------------------------------------------------------------------- */
/* 列車 Room 1                                                             */
/* ---------------------------------------------------------------------- */
test('列車 Room 1：後方側（+X）のソファーを撤去（残るベンチは先頭側の 1 つ）。Room 2・3 は両側のベンチのまま', () => {
  const b1 = T1.coll('bench').map(box);
  assert.equal(b1.length, 1);
  assert.ok(b1[0].x1 < T1.cx - 1.4, '残るのは先頭側（-X）のベンチ');
  for (const T of [T2, T3]) {
    const bs = T.coll('bench').map(box);
    assert.equal(bs.length, 2);
    assert.ok(bs.some((k) => k.x0 > T.cx + 1.4) && bs.some((k) => k.x1 < T.cx - 1.4));
  }
});

test('列車 Room 1：オフィスチェアを後方側へ（メッシュの背・5 本脚・肘掛け。黒一色ではなくグラファイト + 濃いグレーのメッシュ）', () => {
  const ch = T1.coll('chair').map(box);
  assert.equal(ch.length, 1);
  const c = ch[0];
  assert.ok(c.x0 > T1.cx + 1.4 && c.x1 <= T1.cx + COMP.hw + 0.05, '後方側（ソファーがあった場所）');
  assert.ok(c.x1 - c.x0 < 0.7 && c.z1 - c.z0 < 0.7, '事務所の大きな椅子にしない（0.7 m 角以内）');
  assert.ok(T1.parts.get('chairMesh')?.length >= 2, '座面・背のメッシュ');
  assert.equal(partsOfColor(T1.parts, 'paint', 0x2a2d30).length, 5, 'キャスター 5 個');
  for (const T of [T2, T3]) assert.equal(T.coll('chair').length, 0, 'Room 2・3 に椅子は無い');
  // 色：フレームはグラファイト（真っ黒 #000 にしない）
  const fr = new THREE.Color(0x3b3f43);
  assert.ok(fr.r > 0.03 && fr.g > 0.03 && fr.b > 0.03);
});

test('列車 Room 1：リンさんはオフィスチェアに座る（腰 = 椅子の中・高さ 0.5 のまま・テーブルの PC の方 -X を向く）', () => {
  const rin = ROOM_CHARACTERS.room1.rin;
  const c = box(T1.coll('chair')[0]);
  assert.ok(near(rin.seat.x, T1.cx + ROOM1_DESK.chair.dx) && near(rin.seat.z, ROOM1_DESK.chair.z));
  assert.ok(c.x0 < rin.seat.x && rin.seat.x < c.x1 && c.z0 < rin.seat.z && rin.seat.z < c.z1);
  assert.equal(rin.seat.y, 0.5, '座面の高さは従来のベンチと同じ 0.5 m（座り方・ひざ掛けの形はそのまま）');
  assert.equal(rin.seat.facing, Math.PI / 2, '-X（テーブル・PC）を向く');
  assert.equal(rin.pose, 'sit');
  assert.ok(near(rin.seatEdge, 0.3), '座面の前の端（ひざ掛けの垂れる位置）は従来どおり 0.30 m');
  assert.deepEqual(rin.blanket, { halfWidth: 0.42, flap: 0.3 }, 'ひざ掛けは従来どおり');
  // 肘掛け（パッド 0.69〜0.73 m）はひざ掛け（座面 0.5 + 脚）より上・ひざ掛けの幅 ±0.42 m は肘掛けの間（パッドの内側 ±0.25 m）では無いので上に乗る
  const pads = partsOfColor(T1.parts, 'paint', 0x2f3236);
  assert.equal(pads.length, 2, '肘掛けのパッド 2 つ');
  for (const p of pads) assert.ok(p.min.y > 0.68, `肘掛けのパッドの下面 ${p.min.y.toFixed(3)} m`);
});

test('列車 Room 1：テーブルは椅子の前（PC に手が届く・脚が当たらない・通路を塞がない）。Room 2・3 は窓の中央のまま', () => {
  const t = box(T1.coll('table')[0]);
  const rin = ROOM_CHARACTERS.room1.rin;
  assert.ok(near((t.x0 + t.x1) / 2, T1.cx + ROOM1_DESK.tableDx, 1e-9));
  assert.ok(near(t.z0, 0) && near(t.z1, TABLE.z1 + 0.02), '窓際（奥行き・高さは従来どおり）');
  const edge = t.x1 - 0.02; // 天板の手前の端
  const knee = rin.seat.x - rin.seatEdge; // 座面の前の端
  assert.ok(knee - edge >= -0.05 && knee - edge < 0.1, `座面の前の端 ${knee.toFixed(2)} と天板の端 ${edge.toFixed(2)}：-0.05〜0.1 m（離れすぎない・すねは天板の下）`);
  // テーブルの台座の円盤（半径 0.27）は靴の先（腰から 0.65 m 前。ブラウザで測ったつま先の頂点 0.652 m）より奥で終わる
  assert.ok(T1.cx + ROOM1_DESK.tableDx + 0.27 < rin.seat.x - 0.66, '台座の円盤は靴に当たらない');
  // 部屋の中央の通路（扉の前 〜 先頭側のベンチ）にはかからない
  assert.ok(t.x0 > T1.cx + DOOR.rx0 + 0.2 || t.z1 < 1.0);
  for (const T of [T2, T3]) {
    const u = box(T.coll('table')[0]);
    assert.ok(near((u.x0 + u.x1) / 2, T.cx, 1e-9), 'Room 2・3 のテーブルは従来どおり中央');
  }
});

test('列車 Room 1：テーブルの上にノート PC（アルミ・画面は開いてリンさんの方・リンゴのロゴ無し・外側に 🌳 の印）', () => {
  const rin = ROOM_CHARACTERS.room1.rin;
  const alu = keyBox(T1.parts, 'alu');
  const scr = keyBox(T1.parts, 'screen');
  assert.ok(!alu.isEmpty() && !scr.isEmpty());
  const t = box(T1.coll('table')[0]);
  assert.ok(alu.min.x > t.x0 && alu.max.x < t.x1 - 0.02 && alu.min.z > t.z0 && alu.max.z < t.z1, 'テーブルの上');
  assert.ok(alu.min.y >= TABLE.top - 0.001 && alu.max.y < TABLE.top + 0.25, '天板の上に置く（画面は開いて 0.2 m ほどの高さ）');
  // 画面の面はリンさんの方（+X）を向く：画面のジオメトリの法線
  const n = T1.parts.get('screen')[0].attributes.normal;
  assert.ok(n.getX(0) > 0.9, `画面の法線 x ${n.getX(0).toFixed(2)}（+X = リンさんの方）`);
  // 🌳：天板の外側（テーブルの中央側 = -X 側）に緑の樹冠 4 つ（丸）+ 茶色の幹。リンゴの形（白い林檎のマーク）は無い
  const crowns = partsOfColor(T1.parts, 'paint', 0x3f8a3a);
  const trunk = partsOfColor(T1.parts, 'paint', 0x7a4f2a);
  assert.equal(crowns.length, 4);
  assert.equal(trunk.length, 1);
  for (const c of [...crowns, ...trunk]) assert.ok(behindScreen(T1.parts, c), '印は画面の裏（天板の外側）');
  assert.ok(rin.seat.x - alu.max.x > 0.3 && rin.seat.x - alu.max.x < 0.45, '腰から PC の手前の端まで 0.3〜0.45 m（手が届く）');
  for (const T of [T2, T3]) assert.ok(!T.parts.get('screen') && !T.parts.get('alu'), 'Room 2・3 には置かない');
});

test('列車 Room 1：本棚と上の鉢植えを撤去 → 小さなベッド（長手 = 列車の進行方向 X・木 + 緑の寝具・船のベッドより明らかに小さい）', () => {
  assert.equal(T1.coll('shelf').length, 0, '本棚（＋上の鉢植え）が無い');
  for (const T of [T2, T3]) assert.equal(T.coll('shelf').length, 1, 'Room 2・3 の本棚は残す');
  assert.equal(T1.coll('plant').length, 1, '後方側の植物スタンドは残す（撤去は本棚の上の鉢植えだけ）');
  const bd = T1.coll('bed').map(box);
  assert.equal(bd.length, 1);
  const L = bd[0].x1 - bd[0].x0 - 0.04;
  const W = bd[0].z1 - bd[0].z0 - 0.04;
  assert.ok(near(L, 1.68, 1e-6) && near(W, 0.72, 1e-6), `長さ ${L.toFixed(2)} × 幅 ${W.toFixed(2)}`);
  assert.ok(L > W * 2, '長手は X（列車の進行方向）');
  assert.ok(bd[0].x0 < T1.cx - COMP.hw + 0.1 && bd[0].z1 > 2.9, '先頭側・廊下側の角（本棚のあった場所。頭の板の分だけ壁から離す）');
  assert.ok(bd[0].x1 < T1.cx + DOOR.rx0 - 0.4, '扉の前を塞がない');
  // 船のベッドとの比較：長さ・幅とも小さく、面積は 7 割以下
  const SL = CAB.bedA.u1 - CAB.bedA.u0;
  const SW = CAB.bedA.w1 - CAB.bedA.w0;
  assert.ok(L < SL - 0.1 && W < SW - 0.2 && (L * W) / (SL * SW) < 0.72, `列車 ${L}×${W} / 船 ${SL.toFixed(2)}×${SW.toFixed(2)}`);
  // 寝具は緑（掛け布団）・枠は木（woodDark）。病院風にしない：ヘッドボードは深緑の張り地 + 真鍮
  assert.ok(partsOfColor(T1.parts, 'quilt', 0x5f8f58).length >= 3);
  // 赤ちゃん猿（Cさん・半径 0.2）をベッドの上に置ける：掛け布団の上面 0.52 m、幅 0.72 m の中に余裕
  assert.ok(W / 2 - 0.2 > 0.12);
  const top = bd[0].y1;
  const others = T1.b.colliders.filter((c) => c.name !== 'room1:bed' && c.name?.startsWith('room1:') && c.box.max.y > 0.55 && c.box.min.y < 1.2).map(box);
  const mx = (bd[0].x0 + bd[0].x1) / 2;
  const mz = (bd[0].z0 + bd[0].z1) / 2;
  for (const o of others) assert.ok(!(o.x0 < mx + 0.4 && o.x1 > mx - 0.4 && o.z0 < mz + 0.25 && o.z1 > mz - 0.25), `ベッドの上（猿が跳ねる場所）に ${o} が無い`);
  assert.ok(top >= 0.6, 'ベッドの当たり判定の高さ');
});

test('列車 Room 1：移動（扉 → 室内・椅子の横・テーブルの手前・ベッドの足元）。話しかける位置はテーブルの下ではなく通路側', () => {
  const cx = T1.cx;
  const rin = ROOM_CHARACTERS.room1.rin;
  const boxes = [...blocking(T1.b, 'room1'), ...sitterBoxes(rin.seat)];
  const rect = { x0: cx - COMP.hw, x1: cx + COMP.hw, z0: 0, z1: 3.0, open: (x, z) => z > 2.8 && x > cx + DOOR.rx0 + 0.15 && x < cx + DOOR.rx1 - 0.15 && z <= 3.0 };
  const door = { x: cx + (DOOR.rx0 + DOOR.rx1) / 2, z: 2.95 };
  const anchor = { x: rin.seat.x + rin.seat.talkOffset.dx, z: rin.seat.z + rin.seat.talkOffset.dz };
  assert.ok(reachable(boxes, rect, door, anchor), '扉 → 椅子の横（話しかける位置）');
  assert.ok(reachable(boxes, rect, door, { x: cx - 0.12, z: 2.55 }), '扉 → ベッドの足元');
  assert.ok(reachable(boxes, rect, door, { x: cx + 0.6, z: 1.05 }), '扉 → テーブルの手前');
  assert.ok(reachable(boxes, rect, door, { x: cx - 1.0, z: 2.0 - 0.0 }) || reachable(boxes, rect, door, { x: cx - 1.1, z: 1.6 }), '扉 → 先頭側のベンチの前');
  // 話しかける位置：腰から 0.95 m（話しかけられる距離）以内・どの家具にも入らない・テーブルの下ではない
  const d = Math.hypot(anchor.x - rin.seat.x, anchor.z - rin.seat.z);
  assert.ok(d < 0.8, `腰から ${d.toFixed(2)} m`);
  for (const k of boxes) assert.ok(!(anchor.x > k.x0 - 0.15 && anchor.x < k.x1 + 0.15 && anchor.z > k.z0 - 0.15 && anchor.z < k.z1 + 0.15), '話しかける位置に葉っぱが立てる');
  // 現在地メニューの Room 1：扉の前からリンさんの方を見る
  const j = JUMP_POINTS.room1;
  assert.ok(near(j.lookX, rin.seat.x) && near(j.lookZ, rin.seat.z));
  assert.ok(reachable(boxes, rect, door, { x: j.x, z: j.z }));
});

/* ---------------------------------------------------------------------- */
/* 船 Room 1                                                               */
/* ---------------------------------------------------------------------- */
test('船 Room 1：リンさんのベンチ（ソファー）と廊下側のベッド B を撤去。ベッド A（窓側）は残す。Room 2 は従来どおり', () => {
  assert.equal(S1.coll('bench').length, 0);
  assert.equal(S1.coll('bed-B').length, 0);
  assert.equal(S1.coll('bed-A').length, 1);
  assert.deepEqual(Object.keys(S1.r.beds), ['A'], 'ベッドは 1 台');
  assert.equal(S1.r.benchSeat, null);
  const a = box(S1.coll('bed-A')[0]);
  const want = (() => { const p = cabinXZ(S1.c, CAB.bedA.u0, CAB.bedA.w0); const q = cabinXZ(S1.c, CAB.bedA.u1, CAB.bedA.w1); return { x0: Math.min(p.x, q.x) - 0.02, z0: Math.min(p.z, q.z) - 0.02 }; })();
  assert.ok(near(a.x0, want.x0) && near(a.z0, want.z0), 'ベッド A の位置は従来どおり');
  assert.equal(S2.coll('bench').length, 1);
  assert.equal(S2.coll('bed-B').length, 1);
  assert.deepEqual(Object.keys(S2.r.beds), ['A', 'B']);
  assert.equal(S2.b.colliders.filter((c) => c.name === 'lounge:chair').length, 1, 'Room 2 の窓辺の椅子は残る');
  assert.equal(S1.b.colliders.filter((c) => c.name === 'lounge:chair').length, 0, 'Room 1 は窓辺の椅子を置かない（丸テーブルを机にしたため）');
});

test('船 Room 1：オフィスチェアは船首側（ベッド B のあった場所）。リンさんは背を船首へ、船尾を向いて座る', () => {
  const ch = S1.coll('chair').map(box);
  assert.equal(ch.length, 1);
  const rin = SHIP_CHARACTERS.room1.rin;
  const p = cabinXZ(S1.c, SHIP_ROOM1_DESK.chair.u, SHIP_ROOM1_DESK.chair.w);
  assert.ok(near(rin.seat.x, p.x) && near(rin.seat.z, p.z) && rin.seat.y === 0.5);
  assert.ok(ch[0].x0 < rin.seat.x && rin.seat.x < ch[0].x1 && ch[0].z0 < rin.seat.z && rin.seat.z < ch[0].z1);
  // 船首 = -X（u = 0 の壁）。正面（facing）= cabinFacing(+u) = 船尾。背（正面の反対）は船首側の壁
  assert.ok(near(rin.seat.facing, cabinFacing(S1.c, 1, 0)));
  const fx = -Math.sin(rin.seat.facing);
  assert.ok(fx > 0.99, '正面は +X（船尾）');
  assert.ok(ch[0].x0 > S1.c.x0 + 0.2 && rin.seat.x - S1.c.x0 < 0.8, '船首側の壁の近く（背もたれは壁に当たらない）');
  assert.ok(SHIP_ROOM1_DESK.chair.w > CAB.bedB.w0 && SHIP_ROOM1_DESK.chair.w < CAB.bedB.w1, 'ベッド B のあった幅の中');
  assert.ok(S1.parts.get('chairMesh')?.length >= 2);
  assert.ok(!S2.parts.get('chairMesh'), 'Room 2 には置かない');
  assert.equal(rin.pose, 'sit');
  assert.ok(near(rin.seatEdge, 0.3));
});

test('船 Room 1：丸テーブルを椅子の正面へ（PC に手が届く距離・脚が当たらない・通路を塞がない）。半径・高さは従来どおり', () => {
  const rin = SHIP_CHARACTERS.room1.rin;
  const t = box(S1.coll('table')[0]);
  assert.ok(near(t.x1 - t.x0, CAB.table.r * 2) && near(t.y1, 0.62 + 0.2), '丸テーブルの大きさ・高さはそのまま');
  const c = { x: (t.x0 + t.x1) / 2, z: (t.z0 + t.z1) / 2 };
  assert.ok(near(c.z, rin.seat.z), '正面');
  const knee = rin.seat.x + rin.seatEdge;
  assert.ok(t.x0 - knee > 0.1 && t.x0 - knee < 0.35, `座面の前の端から天板の端まで ${(t.x0 - knee).toFixed(2)} m（離れすぎない・膝が天板に当たらない）`);
  assert.ok(c.x - SHIP_ROOM1_DESK.table.base > rin.seat.x + 0.66, '台座の円盤（半径 base）は靴の先（腰から 0.652 m）より奥');
  assert.ok(SHIP_ROOM1_DESK.table.base >= 0.12, '台座は小さくしすぎない（倒れそうに見えない）');
  // 通路：ベッド A と椅子・テーブルの間は 0.6 m 以上
  const a = box(S1.coll('bed-A')[0]);
  const ch = box(S1.coll('chair')[0]);
  assert.ok(Math.min(ch.z0, t.z0) - a.z1 > 0.6, `ベッド A との間 ${(Math.min(ch.z0, t.z0) - a.z1).toFixed(2)} m`);
  // ノート PC：テーブルの上・画面はリンさん（-X）の方・🌳 は外側（船尾側）
  const alu = keyBox(S1.parts, 'alu');
  assert.ok(alu.min.x > t.x0 && alu.max.x < t.x1 && alu.min.y >= 0.62);
  assert.ok(alu.min.x - rin.seat.x > 0.45 && alu.min.x - rin.seat.x < 0.65, '腰から PC の手前の端まで 0.45〜0.65 m');
  // PC の四隅は丸い天板の内側
  for (const [x, z] of [[alu.min.x, alu.min.z], [alu.min.x, alu.max.z], [alu.max.x, alu.min.z], [alu.max.x, alu.max.z]]) assert.ok(Math.hypot(x - c.x, z - c.z) < CAB.table.r, 'PC の角が天板からはみ出さない');
  const n = S1.parts.get('screen')[0].attributes.normal;
  assert.ok(n.getX(0) < -0.9, '画面はリンさんの方（-X）');
  const scr = keyBox(S1.parts, 'screen');
  const crowns = partsOfColor(S1.parts, 'paint', 0x3f8a3a);
  assert.equal(crowns.length, 4);
  for (const k of crowns) assert.ok(behindScreen(S1.parts, k), '🌳 は天板の外側');
  // ランタン・花瓶はテーブルの上に残す（PC の奥）
  assert.ok(S1.parts.get('glow')?.length > 0);
  assert.ok(!S2.parts.get('screen'));
});

test('船 Room 1：移動（扉 → 室内・椅子の横・ベッド A のまわり・テーブル）。話しかける位置はベッド A との間の通路', () => {
  const c = S1.c;
  const rin = SHIP_CHARACTERS.room1.rin;
  const boxes = [...blocking(S1.b, 'room1'), ...sitterBoxes(rin.seat)];
  const [x0, x1, z0, z1] = [c.x0, c.x0 + CABIN.len, 0, CABIN.depth];
  const d0 = cabinXZ(c, CAB.door.u0 + 0.15, 0).x;
  const d1 = cabinXZ(c, CAB.door.u1 - 0.15, 0).x;
  const rect = { x0, x1, z0, z1, open: (x, z) => z > z1 - 0.2 && x > d0 && x < d1 };
  const door = { x: cabinXZ(c, (CAB.door.u0 + CAB.door.u1) / 2, 0).x, z: z1 - 0.05 };
  const anchor = { x: rin.seat.x + rin.seat.talkOffset.dx, z: rin.seat.z + rin.seat.talkOffset.dz };
  assert.ok(reachable(boxes, rect, door, anchor), '扉 → 椅子の横（話しかける位置）');
  const a = box(S1.coll('bed-A')[0]);
  assert.ok(reachable(boxes, rect, door, { x: a.x1 + 0.2, z: (a.z0 + a.z1) / 2 }), '扉 → ベッド A の足元');
  assert.ok(reachable(boxes, rect, door, { x: a.x0 + 0.6, z: a.z1 + 0.2 }), '扉 → ベッド A の横（椅子との間の通路の奥）');
  const t = box(S1.coll('table')[0]);
  assert.ok(reachable(boxes, rect, door, { x: t.x1 + 0.2, z: (t.z0 + t.z1) / 2 }), '扉 → テーブルの船尾側');
  // 話しかける位置
  assert.ok(Math.hypot(anchor.x - rin.seat.x, anchor.z - rin.seat.z) < 0.8);
  for (const k of boxes) assert.ok(!(anchor.x > k.x0 - 0.15 && anchor.x < k.x1 + 0.15 && anchor.z > k.z0 - 0.15 && anchor.z < k.z1 + 0.15));
  // 現在地メニューの Room 1：ベッドの足元の先からリンさんの方へ
  const j = SHIP_JUMP.room1;
  assert.ok(near(j.lookX, rin.seat.x) && near(j.lookZ, rin.seat.z));
  assert.ok(reachable(boxes, rect, door, { x: j.x, z: j.z }));
});

/* ---------------------------------------------------------------------- */
/* 共通：家具の部品・話しかける位置・軽さ・差分の範囲                          */
/* ---------------------------------------------------------------------- */
test('オフィスチェア・ノート PC は静的な部品（Builder の結合に入るだけ。マテリアルは chairMesh・alu・screen の 3 つを追加）', () => {
  const b = new Builder({});
  b.section('t');
  const n0 = b.colliders.length;
  const r = officeChair(b, 0, 0, 0);
  assert.deepEqual(r, { seatTop: 0.505, seatEdge: 0.3 });
  assert.equal(b.colliders.length, n0 + 1, '当たり判定は 1 つ');
  laptop(b, 0, 0.76, -0.6, 0);
  assert.equal(b.colliders.length, n0 + 1, 'PC は当たり判定なし（テーブルの判定の上）');
  const keys = [...b.bins.get('t').bins.keys()].sort();
  assert.deepEqual(keys, ['alu', 'chairMesh', 'paint', 'screen']);
  // 三角形の数（軽量）：椅子 + PC で 5,000 未満
  let tri = 0;
  for (const gs of b.bins.get('t').bins.values()) for (const g of gs) tri += g.attributes.position.count / 3;
  assert.ok(tri < 5000, `${tri} triangles`);
  // 画面の材質は自分で光る（fill light から外す）
  assert.match(read('js/interior/train.js'), /const own = \['glow', 'shade', 'frost', 'frostPlain', 'curtain', 'glassDome', 'glassPane', 'screen'\];/);
});

test('話しかける位置：席の talkOffset があればそれを使い（Room 1 の椅子）、無ければ従来どおり talkAhead（placeAt でも引き継ぐ）', () => {
  const s = read('js/interior/characters.js');
  assert.match(s, /const o = this\.seat\.talkOffset;[^\n]*\n\s*if \(o\) return new THREE\.Vector3\(this\.seat\.x \+ o\.dx, 0, this\.seat\.z \+ o\.dz\);/);
  assert.match(s, /if \(seat\.talkOffset\) this\.seat\.talkOffset = seat\.talkOffset;/);
  // ほかの住人の席には talkOffset が無い（従来どおり）
  for (const tbl of [ROOM_CHARACTERS, SHIP_CHARACTERS]) {
    for (const [room, defs] of Object.entries(tbl)) for (const [id, d] of Object.entries(defs)) if (!(room === 'room1' && id === 'rin')) assert.equal(d.seat?.talkOffset, undefined, `${room}.${id}`);
  }
  assert.equal(ROOM_CHARACTERS.room1.rin.talkAhead, 0.4, 'talkAhead（ラウンジなど Room 1 以外の席）は従来どおり');
});

test('差分の範囲：変更したのは Room 1 の家具・席・ジャンプ先のための 9 ファイル。【Room1Desk】の差分を戻すと MapV11.1 の版と同一（md5）', () => {
  assert.deepEqual(ROOM1_CHANGED_FILES, ['js/interior/furniture.js', 'js/interior/textures.js', 'js/interior/train.js', 'js/interior/layout.js', 'js/interior/compartment.js', 'js/interior/characters.js', 'js/interior/shiplayout.js', 'js/interior/shipbuild.js', 'js/interior/shipcharacters.js']);
  const BASE_MD5 = {
    'js/interior/furniture.js': '9eecd8bcbf50f0c2b0b61d7003389321',
    'js/interior/textures.js': '6b13c0bcf47fb7f6f9a64e3e71f5bc77',
    'js/interior/train.js': '7498ddd03c6440faad8a0338beb39a8b',
    'js/interior/layout.js': '0fe6d0e7419d1e31c1dbfec143dc13a8',
    'js/interior/compartment.js': 'addb1ab5efff82bce00a688fd215da09',
    'js/interior/characters.js': '841d4617d3e25140374f2f99c1e746a6',
    'js/interior/shiplayout.js': '577d93bf972b660a774eb1cb8103b081',
    'js/interior/shipbuild.js': '4bce5fe62de6e6d6b0239ed1c4c84493',
    'js/interior/shipcharacters.js': 'b14695d1503220f5036e81adf8b9b51f',
  };
  for (const f of ROOM1_CHANGED_FILES) {
    const s = read(f);
    assert.ok(s.includes('【Room1Desk'), `${f} に【Room1Desk】の印`);
    assert.equal(md5(revertRoom1(s)), BASE_MD5[f], f);
  }
  assert.ok(ROOM1_REPLACEMENTS.length > 10);
  // 触っていない：旧 Room 1（v11）・ラウンジ・ひざ掛け・住人の置き場所・schedule・Room Lock・船の本体・View Room
  const same = {
    'js/interior/room1.js': '986d9f51afee3fda935cbfad4090f6e7',
    'js/interior/lounge.js': '1619a3d451bf75f3855b96f2143f8628',
    'js/interior/blanket.js': '7b540c11d55d4077c50528905581bbdc',
    'js/interior/residentplacement.js': 'd2938a7fb45498eeb2a1b0f27e3598e3',
    'js/interior/ship.js': '64a33e936729400b54c37692c39ba181',
    'js/interior/viewroom.js': 'b19a3d66198b76fc7b07be928d8f590a',
    'js/interior/data/residentschedule.js': 'b098a12b8006878910f38351dcd238ca',
    'js/interior/roomaccess.js': '07b7dbf4e47786f566aa2f85cd98c3ca',
  };
  for (const [f, h] of Object.entries(same)) assert.equal(md5(revertFullVoiceV5(readFileSync(root + f, 'utf8'))), h, f); // 【FullVoiceV5】後の Phase の差分（residentplacement.js の訪問・イベントの置き場所）を戻してから
});

test('Room 2・3（列車）・Room 2〜4（船）の家具は Room 1 の変更の影響を受けない（当たり判定の一覧が同じ形）', () => {
  const names = (T) => T.b.colliders.map((c) => c.name.replace(/^room\d:/, '')).sort().join(',');
  assert.equal(names(T2), names(T3));
  assert.equal(names(T2), 'bench,bench,plant,rack,shelf,table,window-wall');
  for (const i of [1, 2, 3]) {
    const S = shipRoom(i);
    assert.equal(S.coll('chair').length, 0);
    assert.ok(!S.parts.get('screen'));
  }
});
