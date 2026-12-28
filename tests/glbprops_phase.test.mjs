/**
 * 【GLBProps】GLB アセット置換（2026-12-19）：バナナ・ドングリ・サウナハット・ニンジンを受領の GLB に。
 *   私物（列車・船）4 種と View Room の C のバナナ（食事）。配置・日付・食事の条件・ほかの私物は変えない。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';

import { PERSONAL_ITEMS, GLB_ITEMS, BANANA_BUNCH, CARROT_BUNDLE, BANANA_STEM, ITEM_RADIUS, OWNER_SEATS, relativeToSeat, ownerOf, PERSONAL_ITEMS_FROM } from '../js/interior/personalitems.js';
import { MEAL_GLB, MEAL_SHAPES } from '../js/interior/mealvisual.js';
import { MEAL_SLOTS } from '../js/mealprops.js';
import { BODY_RADIUS } from '../js/interior/residentplacement.js';

const root = new URL('../', import.meta.url);
const read = (f) => readFileSync(new URL(f, root), 'utf8');
const sha = (f) => createHash('sha256').update(readFileSync(new URL(f, root))).digest('hex');

/** GLB の JSON チャンク */
function glbJson(f) {
  const b = readFileSync(new URL(f, root));
  assert.equal(b.toString('ascii', 0, 4), 'glTF');
  const len = b.readUInt32LE(12);
  assert.equal(b.readUInt32LE(16), 0x4e4f534a);
  return JSON.parse(b.toString('utf8', 20, 20 + len));
}

// 受領の GLB（バイト列のまま。受領名 B489_01_sauna_hat.glb → sauna_hat.glb）
const RECEIVED = {
  'media/models/props/banana.glb': { sha: '4d54d937c25abaf0eca7066c47be49bd783a93d1e8496d141083f91e1521ef8a', bytes: 706292, tris: 14480, license: 'CC0-1.0' },
  'media/models/props/acorn.glb': { sha: 'ece8c341fb73a973f2989c13cbf5e55c48b8e5e6b458ebce7f5e7dcead27a519', bytes: 718616, tris: 10944, license: 'CC0-1.0' },
  'media/models/props/carrot.glb': { sha: 'd2317141f5dfb1fb7a034724a5b54e6ca91c303726500937c1c6044402603b6c', bytes: 717716, tris: 7776, license: 'CC0-1.0' },
  'media/models/props/sauna_hat.glb': { sha: 'b01dc5bf97e88ddaec560841921b32038c2617cde93f81aea93d6769e2cde887', bytes: 2255376, tris: 8940, license: null },
};

test('GLB：受領のファイルをそのまま保存（sha256・サイズ）。1 メッシュ・1 マテリアル・三角形の数・出典とライセンスの記録', () => {
  for (const [f, e] of Object.entries(RECEIVED)) {
    assert.equal(sha(f), e.sha, f);
    assert.equal(statSync(new URL(f, root)).size, e.bytes, f);
    const J = glbJson(f);
    assert.equal(J.meshes.length, 1, f);
    assert.equal(J.materials.length, 1, f);
    const pr = J.meshes[0].primitives;
    assert.equal(pr.length, 1, f);
    assert.equal(J.accessors[pr[0].indices].count / 3, e.tris, f);
    const lic = J.nodes.map((n) => n.extras?.license).find(Boolean) ?? null;
    assert.equal(lic, e.license, f);
    if (lic) assert.equal(J.nodes.find((n) => n.extras?.license).extras.source, 'grab3d.com');
  }
  const doc = read('js/interior/propmodels.js');
  for (const f of Object.keys(RECEIVED)) assert.ok(doc.includes(`'${f}'`), f);
  assert.match(doc, /CC0-1\.0・grab3d\.com/);
  assert.match(doc, /GLB に出典・ライセンスの記載なし/);
});

test('GLB：URL ごとに 1 回だけ読む（キャッシュ）。テクスチャは 512 px に縮める（ファイルは加工しない）。失敗しても例外を出さず null（手作りの形へ）', () => {
  const src = read('js/interior/propmodels.js');
  assert.match(src, /const cache = new Map\(\);/);
  assert.match(src, /if \(cache\.has\(key\)\) return cache\.get\(key\);/);
  assert.match(src, /export const PROP_TEXTURE_MAX = 512;/);
  assert.match(src, /await capTextures\(material, PROP_TEXTURE_MAX\);/);
  assert.match(src, /\}\)\(\)\.catch\(\(e\) => \{\n {4}status\.set\(key, 'failed'\);/);
  assert.match(src, /return null;\n {2}\}\);\n {2}cache\.set\(key, p\);/);
  assert.match(src, /m\.raycast = \(\) => \{\};/, '当たり判定・raycast なし');
  assert.match(src, /m\.userData\.sharedProp = true;/);
  assert.doesNotMatch(src, /\.clone\(\)\.applyMatrix4[\s\S]*material\.clone\(\)/, 'マテリアルは複製しない（共有）');
  // 私物の層：three.js を使わない Node のテストから読めるよう、GLB の読み込みは動的 import
  const pi = read('js/interior/personalitems.js');
  assert.doesNotMatch(pi, /^import .*propmodels/m);
  assert.match(pi, /const \{ loadPropModel, arrangeProp \} = await import\('\.\/propmodels\.js'\);/);
  assert.doesNotMatch(read('js/interior/mealvisual.js'), /^import .*propmodels/m);
});

test('私物：4 種だけ GLB（バナナ 3 本の房・ニンジン 3 本・ドングリのセット・サウナハット）。ほかの私物は手作りのまま', () => {
  assert.deepEqual(Object.keys(GLB_ITEMS).sort(), ['acorns', 'banana', 'carrot', 'saunaHat']);
  assert.deepEqual(Object.fromEntries(Object.entries(GLB_ITEMS).map(([k, v]) => [k, [v.model, v.pieces.length]])), { banana: ['banana', 3], acorns: ['acorn', 1], saunaHat: ['saunaHat', 1], carrot: ['carrot', 3] });
  for (const v of ['train', 'ship']) {
    const glbItems = PERSONAL_ITEMS[v].filter((i) => GLB_ITEMS[i.kind]).map((i) => `${ownerOf(i)}:${i.kind}`).sort();
    assert.deepEqual(glbItems, ['cat:saunaHat', 'monkey:banana', 'rabbit:carrot', 'squirrel:acorns'], v);
  }
  // 3 本は重ならず・離れすぎない（位置と向きが少しずつ違う。房：軸の近くに集まる）
  for (const pcs of [BANANA_BUNCH, CARROT_BUNDLE]) {
    const keys = pcs.map((p) => JSON.stringify([p.p, p.r]));
    assert.equal(new Set(keys).size, 3);
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
      const d = Math.hypot(pcs[i].p[0] - pcs[j].p[0], pcs[i].p[1] - pcs[j].p[1], pcs[i].p[2] - pcs[j].p[2]);
      const a = Math.abs(pcs[i].r[1] - pcs[j].r[1]) + Math.abs(pcs[i].r[0] - pcs[j].r[0]);
      assert.ok((d > 0.015 || a > 0.15) && d < 0.09, `${i}-${j} d=${d} a=${a}`);
    }
  }
  // バナナの房は軸（BANANA_STEM）を中心に開く：3 本とも軸の位置が同じ所へ来る
  for (const p of BANANA_BUNCH) {
    const [x, , z] = BANANA_STEM;
    const c = Math.cos(p.r[1]);
    const s = Math.sin(p.r[1]);
    assert.ok(Math.hypot(p.p[0] + x * c + z * s - x, p.p[2] - x * s + z * c - z) < 0.02, '軸がそろう');
  }
});

test('私物：配置（部屋・家具・左右）と日付は変えない。大きくしたドングリ・ニンジンも持ち主と重ならない（1 cm 以上）', () => {
  assert.equal(PERSONAL_ITEMS_FROM, '2027-01-02');
  for (const v of ['train', 'ship']) {
    for (const it of PERSONAL_ITEMS[v].filter((i) => i.side)) {
      const o = ownerOf(it);
      const rel = relativeToSeat(OWNER_SEATS[v][o], it.x, it.z);
      assert.ok(it.side === 'right' ? rel.right > 0.2 : rel.right < -0.2, it.id);
      assert.ok(Math.hypot(rel.right, rel.forward) - BODY_RADIUS[o] - ITEM_RADIUS[it.kind] >= 0.01, it.id);
    }
  }
  // GLB の大きさ（倍率 × 受領の寸法）と ITEM_RADIUS（重なりの判定）の対応
  const half = { banana: 0.0882, acorns: 0.0724, carrot: 0.1081, saunaHat: 0.1524 }; // 受領の GLB の最大の半径（m。中心からの xz）
  for (const [k, r] of Object.entries(half)) assert.ok(r * GLB_ITEMS[k].scale <= ITEM_RADIUS[k] + 0.005, `${k}：${r * GLB_ITEMS[k].scale} ≤ ${ITEM_RADIUS[k]}`);
  assert.ok(GLB_ITEMS.acorns.scale >= 1.5, 'ドングリは通常のカメラ距離で殻斗が見える大きさへ拡大');
});

test('View Room の C のバナナ：小皿 + GLB のバナナ 3 本の房（読めなければ従来の形）。出る・消える条件（食事の slot・メモ）は変えない', () => {
  assert.deepEqual(Object.keys(MEAL_GLB), ['banana']);
  assert.equal(MEAL_GLB.banana.pieces, BANANA_BUNCH);
  assert.equal(MEAL_GLB.banana.base.length, 1, '皿だけ');
  assert.equal(MEAL_SHAPES.banana.length, 4, '手作りの形（GLB を読めないとき）はそのまま');
  assert.deepEqual(Object.keys(MEAL_SLOTS.train['View Room']), ['sofa-2', 'sofa-2-share', 'soba-rabbit', 'soba-squirrel', 'soba-monkey']); // 【Soba2】大晦日のそばの位置 3 つ（旧：['sofa-2', 'sofa-2-share']）
  assert.deepEqual(Object.keys(MEAL_SLOTS.ship['View Room']), ['sofa-s2']);
  const mv = read('js/interior/mealvisual.js');
  assert.match(mv, /if \(MEAL_GLB\[type\]\) this\._upgradeGlb\(mesh, type\); \/\/ 【GLBProps】/);
  assert.match(mv, /mesh\.geometry = mealBaseGeometry\(this\.THREE, type\);\n {6}const bunch = arrangeProp\(model, g\);/, '読めたら皿だけのジオメトリに替えてから房を載せる（二重表示なし）');
  assert.match(read('js/mealprops.js'), /Object\.freeze\(\{ type: 'banana', note: \/バナナ\/ \}\),/);
});
