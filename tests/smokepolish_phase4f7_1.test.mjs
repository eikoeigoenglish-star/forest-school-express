// 【Phase 4F-7.1】Smoke Polish（node --test tests/smokepolish_phase4f7_1.test.mjs）
//   mystery_red / mystery_green の煙だけを「遠くからでも分かる太いもくもくした煙柱」に変えた。
//   形（高さ・横幅・膨らみ・蛇行）・puff ごとのばらつき・不透明度・色・1 draw call・logdepth・
//   煙の無い料理・煙以外は無変更（md5）を確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { revertUX, readRevertedUX, UX_NEW_FILES } from './fixtures/ux/revert.mjs'; // 【UX】UX 5 点の行（【UX】印・begin〜end・UX_REPLACEMENTS）を先に戻してから従来どおり md5 を確かめる（期待値は変更なし）
import { revertVoice, VOICE_NEW_FILES } from './fixtures/voice/revert.mjs'; // 【Voice】フルボイスの行（【Voice】印・begin〜end）を先に戻してから従来どおり確かめる（期待値は変更なし）
import * as THREE from '../js/vendor/three.module.js';
import { SmokePlume, SMOKE_STYLE, puffTexture, MealPropLayer } from '../js/interior/mealvisual.js';
import { MEAL_SMOKE, MEAL_TYPES, listMealSlots, assignMeals } from '../js/mealprops.js';
import { getAllResidentStates, VEHICLE_TYPES } from '../js/residentschedule.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const md5 = (x) => createHash('md5').update(x).digest('hex');

/** 一定時間ぶんの puff の状態を集める（局所座標：料理の面 = y 0） */
function sample(color, secs = 14, dt = 1 / 30) {
  const p = new SmokePlume(THREE, color);
  const frames = [];
  for (let i = 0; i < secs / dt; i++) {
    p.update(dt);
    frames.push(p.particles.map((q) => ({ ...q, h: (q.y - SMOKE_STYLE.base) / SMOKE_STYLE.rise })));
  }
  return { p, frames, all: frames.flat() };
}
const band = (all, lo, hi) => all.filter((q) => q.h >= lo && q.h < hi && q.alpha > 0.05);
/** 見た目の半幅：puff の中心のずれ + 雲の見える半径（テクスチャの雲は四角形の約 0.35 倍の半径。透明な余白は数えない）の 80 パーセンタイル */
const halfWidth = (qs) => qs.map((q) => Math.abs(q.x) + q.size * 0.35).sort((a, b) => a - b)[Math.floor(qs.length * 0.8)];

test('煙柱の高さ：器から上へ rise 0.78 m。丸テーブル（0.60）なら上端 ≒ 1.4 m（座ったリンさんの胸〜肩）。天井（≒ 2.3 m）には届かない', () => {
  assert.equal(SMOKE_STYLE.rise, 0.78);
  const { all } = sample('red');
  const vis = all.filter((q) => q.alpha > 0.05);
  const top = Math.max(...vis.map((q) => q.y));
  assert.ok(top > SMOKE_STYLE.base + SMOKE_STYLE.rise * 0.85, `上端 ${top}`);
  // 実際に赤／緑の煙が出る slot（リンさん）：世界の高さ
  const slots = VEHICLE_TYPES.flatMap((v) => {
    const keys = new Set();
    for (let m = 0; m < 1440; m++) for (const x of assignMeals(v, getAllResidentStates(m, v)).meals.values()) if (MEAL_SMOKE[x.type]) keys.add(x.slot.key);
    return listMealSlots(v).filter((s) => keys.has(s.key));
  });
  assert.deepEqual(slots.map((s) => s.key).sort(), ['ship/Dining & Lounge/armchair-1', 'train/Dining & Lounge/lounge-4']);
  for (const s of slots) {
    const worldTop = s.y + top;
    assert.ok(worldTop > 1.2 && worldTop < 1.5, `${s.key} 上端 ${worldTop.toFixed(2)} m（胸〜肩）`);
    assert.ok(s.y + top + SMOKE_STYLE.size1 / 2 < 2.0, `${s.key} 天井まで届かない`);
  }
});

test('煙柱の太さ：下は器の幅程度、中部〜上部は器より広く膨らむ（下 < 中 < 上）', () => {
  const { all } = sample('red');
  const BOWL_R = 0.072; // 怪しい器の半径（MEAL_SHAPES の bowl）
  const low = halfWidth(band(all, 0, 0.12));
  const mid = halfWidth(band(all, 0.4, 0.6));
  const up = halfWidth(band(all, 0.7, 0.9));
  assert.ok(low >= BOWL_R * 0.8 && low <= BOWL_R * 1.6, `下 ${low.toFixed(3)}（器の幅程度）`);
  assert.ok(mid > BOWL_R * 2.5, `中 ${mid.toFixed(3)}（器より広い）`);
  assert.ok(up > mid, `上 ${up.toFixed(3)} > 中 ${mid.toFixed(3)}（上ほど拡散）`);
  // puff の大きさも上で膨らむ
  const avg = (qs) => qs.reduce((a, q) => a + q.size, 0) / qs.length;
  assert.ok(avg(band(all, 0.7, 0.9)) > avg(band(all, 0, 0.12)) * 2.2);
});

test('もくもく感：puff ごとに 横ずれ・サイズ差・上昇速度差・不透明度差・位相差・回転。煙柱は蛇行する（直線の柱ではない）', () => {
  const { p, frames } = sample('green', 10);
  const spreadOf = (k) => {
    const v = p.seeds.map((s) => s[k]);
    return Math.max(...v) - Math.min(...v);
  };
  assert.equal(p.seeds.length, 40);
  assert.ok(spreadOf('speed') > 0.4, '上昇速度差');
  assert.ok(spreadOf('scale') > 0.5, 'サイズ差');
  assert.ok(spreadOf('opacity') > 0.25, '不透明度差');
  assert.ok(spreadOf('phase') > 0.9, '位相差');
  assert.ok(spreadOf('dir') > 4, '横へ漂う向き');
  assert.ok(spreadOf('spinV') > 0.5, '回転');
  // 同じ高さ帯の中心（x 平均）が時間で左右に揺れる → 蛇行
  const centers = frames.map((f) => {
    const qs = f.filter((q) => q.h > 0.5 && q.h < 0.8);
    return qs.reduce((a, q) => a + q.x, 0) / qs.length;
  });
  assert.ok(Math.max(...centers) - Math.min(...centers) > 0.03, `蛇行 ${(Math.max(...centers) - Math.min(...centers)).toFixed(3)} m`);
  // 生成 → 上昇 → 消える → 再生成：1 つの puff の高さが周期的に下へ戻る
  const ys = frames.map((f) => f[0].y);
  const resets = ys.filter((y, i) => i > 0 && y < ys[i - 1] - SMOKE_STYLE.rise * 0.5).length;
  assert.ok(resets >= 2, `再生成 ${resets}`);
});

test('不透明度：puff ごとに 0.6 以下（完全不透明にしない）。湧くときと上端は薄く、器の上〜中部が濃い', () => {
  const { all } = sample('red');
  const max = Math.max(...all.map((q) => q.alpha));
  assert.ok(max <= SMOKE_STYLE.opacity + 1e-9 && max > 0.4, `max ${max}`);
  const mean = (qs) => qs.reduce((a, q) => a + q.alpha, 0) / qs.length;
  const at = (lo, hi) => mean(all.filter((q) => q.h >= lo && q.h < hi));
  assert.ok(at(0.1, 0.4) > at(0.85, 1.0) * 2, '上部は薄い');
  assert.ok(at(0.0, 0.02) < at(0.1, 0.4), '器から湧くときはふっと出る');
  // 中心部ほど濃い：軸に近い puff の平均不透明度 > 外側
  const mid = all.filter((q) => q.h > 0.3 && q.h < 0.8);
  const r = (q) => Math.hypot(q.x, q.z);
  const med = mid.map(r).sort((a, b) => a - b)[mid.length >> 1];
  assert.ok(mean(mid.filter((q) => r(q) < med)) > mean(mid.filter((q) => r(q) >= med)), '中心が濃く外側は薄い');
});

test('テクスチャ：もくもくした雲形（芯は濃い・四隅と縁は透明 → 板ポリゴンが見えない）。全部の煙で 1 枚を共有', () => {
  const t = puffTexture(THREE);
  const n = t.image.width;
  const a = (x, y) => t.image.data[(y * n + x) * 4 + 3];
  for (const [x, y] of [[0, 0], [n - 1, 0], [0, n - 1], [n - 1, n - 1], [0, n >> 1], [n >> 1, 0], [n - 1, n >> 1], [n >> 1, n - 1]]) assert.equal(a(x, y), 0, `縁 ${x},${y}`);
  assert.ok(a(n >> 1, n >> 1) > 150, '芯は濃い');
  // ふくらみの間の陰影（明るさに差がある）
  const shades = [];
  for (let i = 0; i < n * n; i++) if (t.image.data[i * 4 + 3] > 60) shades.push(t.image.data[i * 4]);
  assert.ok(Math.max(...shades) - Math.min(...shades) > 25, '陰影');
  const r = new SmokePlume(THREE, 'red');
  const g = new SmokePlume(THREE, 'green');
  assert.equal(r.material.uniforms.map.value, g.material.uniforms.map.value);
  assert.equal(r.material.uniforms.map.value, t);
});

test('色：赤は赤〜赤橙、緑は緑〜黄緑。緑の内装（#2f5a2b 付近）に埋もれない明度・彩度。ネオンのような最大値ではない', () => {
  const hsl = (c) => new THREE.Color(c).getHSL({}, THREE.SRGBColorSpace);
  for (const c of SMOKE_STYLE.colors.red) {
    const h = hsl(c);
    assert.ok(h.h * 360 <= 25 || h.h * 360 >= 350, `${c} hue ${h.h * 360}`);
    assert.ok(h.s > 0.7 && h.l > 0.45 && h.l < 0.75, `${c} s ${h.s} l ${h.l}`);
  }
  const wall = hsl('#2f5a2b');
  for (const c of SMOKE_STYLE.colors.green) {
    const h = hsl(c);
    assert.ok(h.h * 360 >= 80 && h.h * 360 <= 130, `${c} hue ${h.h * 360}`);
    assert.ok(h.s > 0.6 && h.l > 0.45 && h.l < 0.75, `${c} s ${h.s} l ${h.l}`);
    assert.ok(h.l > wall.l + 0.2, `${c} は内装より十分明るい`);
  }
  const r = new SmokePlume(THREE, 'red');
  assert.equal(r.material.blending, THREE.NormalBlending, '加算合成（発光）しない');
  assert.equal(r.material.depthWrite, false);
  assert.ok(r.material.transparent);
});

test('performance：1 皿 = 1 Mesh（puff 40 個 × 2 三角形 = 80 三角形・1 draw call）。geometry を毎フレーム作り直さない', () => {
  const p = new SmokePlume(THREE, 'red');
  const meshes = [];
  p.group.traverse((o) => { if (o.isMesh || o.isSprite || o.isPoints) meshes.push(o); });
  assert.equal(meshes.length, 1, '描画 object は 1 つ');
  assert.equal(p.mesh.geometry.index.count / 3, SMOKE_STYLE.puffs * 2);
  const g = p.mesh.geometry;
  const center = g.attributes.center;
  for (let i = 0; i < 300; i++) p.update(1 / 60);
  assert.equal(p.mesh.geometry, g);
  assert.equal(g.attributes.center, center, '属性も同じ（中身だけ更新）');
  assert.ok(g.boundingSphere && Number.isFinite(g.boundingSphere.radius), 'frustum culling 用の範囲（固定）');
  const t0 = performance.now();
  for (let i = 0; i < 2000; i++) p.update(1 / 60);
  const us = (performance.now() - t0) / 2000 * 1000;
  assert.ok(us < 200, `update 1 回 ${us.toFixed(1)} µs`);
});

test('shader：室内の renderer は logarithmicDepthBuffer → common と logdepthbuf の chunk を必ず入れる（無いと家具の奥に隠れて見えない）', () => {
  const p = new SmokePlume(THREE, 'green');
  const v = p.material.vertexShader;
  const f = p.material.fragmentShader;
  for (const [src, chunks] of [[v, ['common', 'logdepthbuf_pars_vertex', 'logdepthbuf_vertex']], [f, ['common', 'logdepthbuf_pars_fragment', 'logdepthbuf_fragment']]]) {
    for (const c of chunks) assert.ok(src.includes(`#include <${c}>`), c);
  }
  assert.ok(v.indexOf('#include <common>') < v.indexOf('#include <logdepthbuf_vertex>'));
  assert.match(v, /position\.xy/, 'attribute 0（position）を使う');
  assert.equal(p.mesh.raycast.length, 0, 'raycast は空（decorative）');
});

test('煙が出るのは mystery_red / mystery_green だけ（breakfast / lunch / dinner / banana には出ない）', () => {
  // 【FullVoiceV5】煙の出る料理に紫のカレーライス・緑のスムージーを追加（煙の出ない 4 種類は従来どおり出ない）
  assert.deepEqual({ ...MEAL_SMOKE }, { mystery_red: 'red', mystery_green: 'green', mystery_purple_curry: 'purple', mystery_green_smoothie: 'blue', xmas_cake: 'red', toshikoshi_soba_green: 'green', toshikoshi_soba: 'steam' }); // 【UATFix】スムージーの煙は青（旧：'green'）。【YearEnd】+ 年末の 3 種（煙の出ない 4 種類は従来どおり出ない）
  const sections = { lounge: new THREE.Group(), viewroom: new THREE.Group() };
  const I = { kind: 'train', sections, scene: new THREE.Scene(), characters: {}, placer: { minute: 0, mode: 'schedule' } };
  const L = new MealPropLayer(I, { THREE, material: new THREE.MeshStandardMaterial({ vertexColors: true }) });
  for (const type of MEAL_TYPES) {
    for (const s of L.slots.values()) L._apply(s, type, 'x');
    let plumes = 0;
    for (const s of L.slots.values()) s.group.traverse((o) => { if (o.isMesh && /meal-smoke-plume/.test(o.name) && o.visible && o.parent.visible) plumes++; });
    assert.equal(plumes > 0, !!MEAL_SMOKE[type], type);
  }
});

test('煙以外は Phase 4F-7 のまま：meal resolver・slot（mealprops.js）・料理の形・MealPropLayer・train.js（md5）', () => {
  // 【Phase A】列車 Lounge の延長：mealprops.js は列車 Lounge の slot の x + LOUNGE_BAY、train.js は最後部の回り込み光の x + LOUNGE_BAY（とコメント）だけ。
  //   差分を戻すと Phase 4F-7 の b4f59000… / 0dbcc58f… に一致することは tests/lounge_extension_phaseA.test.mjs で確認
  assert.equal(md5(readRevertedUX(root + 'js/mealprops.js')), '16c149983cc0b8c2c8ea8f924edb8c4c'); // 【UX】M の meal slot の移動を戻してから
  // 【Phase B】train.js：季節装飾スロットの debug の箱（?debug=1 のときだけ）・列車の PointLight 7 つ。差分を戻すと Phase A の 7cc66499… に一致することは
  //   tests/seasonal_slots_phaseB.test.mjs で確認（meal・煙のコードは無変更）
  // 【Phase C】train.js：季節装飾の組み込み（【Phase C】の 5 行だけ）。戻すと Phase B の 326b0ddb… に一致することは tests/seasonal_decor_phaseC.test.mjs で確認
  assert.equal(md5(revertVoice(readFileSync(root + 'js/interior/train.js', 'utf8'))), 'c890a244b6e6d2b60ac7c0bafa49dd49'); // 【Voice】フルボイスの 8 行を戻してから
  const s = revertUX(readFileSync(root + 'js/interior/mealvisual.js', 'utf8')); // 【FullVoiceV5】紫のカレー・スムージー・紫の煙の行を戻してから（期待値は変更なし）
  const shapes = s.slice(s.indexOf('/* 料理の形'), s.indexOf('/* ---', s.indexOf('export function buildMealGeometry')));
  const layer = s.slice(s.indexOf('const geometryCache'));
  assert.equal(md5(shapes), '06e466458f9726451d469375d8b15b1e', '料理の形・buildMealGeometry');
  assert.equal(md5(layer), 'cca8529450a7ce9ba2c8483d519b50a8', 'MealPropLayer');
});
