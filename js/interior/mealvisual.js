/**
 * interior/mealvisual.js — 【Phase 4F-7】Meal Props の見た目（固定 meal slot の料理・赤／緑の煙）
 * ---------------------------------------------------------------------------
 * 判定は mealprops.js（meal type resolver・固定 meal slot）だけ。ここは「決まった slot に決まった料理を出す」だけ。
 *
 *   MealPropLayer（室内 1 つに 1 個。列車・船とも）
 *     ・meal slot ごとに Group を 1 つ、その slot の区画（zone）の section Group の子として作る
 *       → 既存の culling（_updateVisibility の section.visible）にそのまま従う（見えない区画の料理は描かない）
 *     ・住人の手には持たせない。住人が使っている slot の料理だけ visible
 *     ・料理は meal type ごとに 1 つの結合 geometry（頂点カラー）× 室内の既存 material（'paint'）＝ 1 皿 1 draw call
 *     ・赤／緑の煙は料理（mystery_red / mystery_green）の slot の子。【Phase 4F-7.1】煙塊 40 個を 1 Mesh（1 draw call）にまとめた煙柱
 *     ・料理も煙も collider を作らない・interaction target に入れない・raycast を無効（decorative）
 *     ・判定のやり直しは「分」・resident mode が変わったときだけ（毎フレームは鍵の比較と、見えている煙の更新だけ）
 *
 * three.js は import しない（THREE を受け取る。node の unit test から本物の three.js で使えるように）。
 */
import { MEAL_TYPES, MEAL_SMOKE, listMealSlots, assignMeals } from '../mealprops.js';
import { getJourneyResidentMode, journeyResidentModeVersion } from '../journeyresidents.js';
import { LOCATION_ZONES } from './residentplacement.js';
import { BANANA_BUNCH } from './personalitems.js'; // 【GLBProps】私物と同じバナナ 3 本の房
import { LunchDishLayer } from './lunchdishes.js'; // 【Lunch】12:15 のサソリの串揚げ・12:45 のタランチュラの唐揚げ

/**
 * 煙の見た目（【Phase 4F-7.1】Smoke Polish：遠くからでも分かる太い「もくもくした煙柱」）
 *   1 皿 = 煙塊（puff）puffs 個を 1 つの Mesh（ShaderMaterial・camera 向きの四角形）にまとめて 1 draw call。
 *   puff ごとに 横ずれ・サイズ差・上昇速度差・不透明度差・位相差・回転 → 器から湧く → 昇る → 横へ漂う → 膨らむ → 薄れて消える → 再生成。
 *   加算合成なし（NormalBlending）・depthWrite なし・発光しない（照明に依存しない色だが彩度・明度は控えめな上限）。
 */
export const SMOKE_STYLE = Object.freeze({
  puffs: 40, // 煙塊の数（1 皿あたり。1 draw call）
  period: 3.4, // 標準の puff が昇りきるまでの秒数（puff ごとに speed で 0.75〜1.3 倍）
  base: 0.05, // 器の縁の高さ（料理の面から）
  rise: 0.78, // 上昇する高さ [m]（丸テーブル 0.60 → 約 1.43 m：座ったリンさんの胸〜肩）
  size0: 0.13, // 器の上の puff の大きさ [m]（器の幅 ≒ 0.15）
  size1: 0.52, // 上端の puff の大きさ [m]（器より広く膨らむ）
  spread: 0.3, // 上端での横への漂い [m]（puff ごとに 0.45〜1 倍・向きもばらばら）
  sway: 0.05, // puff ごとの揺れの振幅 [m]
  bend: 0.07, // 煙柱全体のゆっくりした蛇行 [m]（高さと時間で揺れる：直線の柱にしない）
  opacity: 0.6, // 1 つの puff の最大不透明度（重なると中心は濃く、外側・上は薄い。完全不透明にはしない）
  colors: Object.freeze({
    red: Object.freeze(['#f03a22', '#ff6a3d']), // [芯, 縁]：赤〜赤橙
    green: Object.freeze(['#62dc2a', '#a6f04a']), // [芯, 縁]：緑〜黄緑（緑の内装に埋もれない明度・彩度）
    purple: Object.freeze(['#9b3cf0', '#c47cff']), // 【FullVoiceV5】[芯, 縁]：紫（色相 約 275°。赤 約 8°・緑 約 100° と色相で分かれる）
    blue: Object.freeze(['#1f7cf2', '#4fb4ff']), // 【UATFix】[芯, 縁]：青（sRGB の色相 約 213°〜205°。紫 約 272°・緑 約 101° と色相で分かれる）。20:30 のスムージー
    steam: Object.freeze(['#e8ebe8', '#ffffff']), // 【YearEnd】普通の湯気（白。STEAM_STYLE で細く・低く・薄く）
  }),
});
/** 【YearEnd】普通の湯気（年越しそば）：怪しい煙より細く・低く・薄い。色は白 */
export const STEAM_STYLE = Object.freeze({ ...SMOKE_STYLE, puffs: 18, period: 2.8, rise: 0.36, size0: 0.06, size1: 0.2, spread: 0.1, sway: 0.03, bend: 0.03, opacity: 0.3 });

/* ---------------------------------------------------------------------- */
/* 料理の形（meal type → 部品の一覧）。y = 0 が置く面、原点が皿の中心          */
/* ---------------------------------------------------------------------- */
const WHITE = '#f6f1e6';
const plate = (r) => ['cyl', [r, r * 0.8, 0.014, 20], WHITE, [0, 0.007, 0]];
const bowl = (color) => [
  ['cyl', [0.095, 0.08, 0.01, 20], WHITE, [0, 0.005, 0]], // 受け皿
  ['cyl', [0.072, 0.048, 0.05, 18], '#4f4456', [0, 0.035, 0]], // 怪しい器（くすんだ紫）
  ['cyl', [0.066, 0.066, 0.004, 18], color, [0, 0.061, 0]], // 中身
];
const dome = (r, color, pos, scale = [1, 1, 1]) => ['dome', [r], color, pos, scale];
const ball = (r, color, pos, scale = [1, 1, 1]) => ['ball', [r], color, pos, scale];
const SOBA = Object.freeze([
  ['cyl', [0.042, 0.04, 0.012, 20], '#2a1512', [0, 0.006, 0]], // 高台
  ['cyl', [0.085, 0.045, 0.06, 24], '#2a1512', [0, 0.04, 0]], // どんぶり（黒い漆）
  ['cyl', [0.0805, 0.0805, 0.004, 24], '#a3241c', [0, 0.066, 0]], // 内側の朱（縁の帯）
  ['cyl', [0.078, 0.078, 0.004, 24], '#6b4021', [0, 0.0665, 0]], // つゆ
  dome(0.058, '#8f7d5f', [0.004, 0.066, 0], [1, 0.22, 1]), // そば
  ['box', [0.085, 0.02, 0.026], '#d8973a', [-0.012, 0.079, -0.012], [1, 1, 1], 0.6], // えび天
  ball(0.009, '#d4452b', [0.026, 0.08, -0.044], [1, 0.8, 1.4]), // えびのしっぽ
  ['cyl', [0.016, 0.016, 0.007, 14], '#f6f0ea', [0.03, 0.075, 0.022]], // かまぼこ
  ['cyl', [0.0165, 0.0165, 0.003, 14], '#ee8fa4', [0.03, 0.0795, 0.022]],
  ball(0.006, '#79c24a', [-0.022, 0.076, 0.03]), // ねぎ
  ball(0.006, '#8fd25a', [-0.008, 0.076, 0.04]),
  ball(0.005, '#79c24a', [-0.034, 0.075, 0.018]),
  ['box', [0.21, 0.006, 0.007], '#c98a4a', [0, 0.003, 0.108], [1, 1, 1], 0.05], // 箸（器の手前）
  ['box', [0.21, 0.006, 0.007], '#c98a4a', [0, 0.003, 0.118], [1, 1, 1], 0.08],
]);
export const MEAL_SHAPES = Object.freeze({
  // 小皿＋飲み物
  breakfast: [
    plate(0.085),
    ['box', [0.075, 0.016, 0.06], '#d9a55a', [-0.012, 0.022, 0]], // トースト
    ['cyl', [0.022, 0.022, 0.005, 14], '#fbfaf4', [0.012, 0.033, 0.004]], // 目玉焼き
    ball(0.01, '#f2b632', [0.012, 0.036, 0.004], [1, 0.6, 1]),
    ['cyl', [0.028, 0.023, 0.05, 14], WHITE, [0.115, 0.025, -0.02]], // カップ
    ['cyl', [0.024, 0.024, 0.004, 14], '#5a3820', [0.115, 0.049, -0.02]],
  ],
  // プレート
  lunch: [
    plate(0.11),
    dome(0.045, '#f3ecd8', [-0.035, 0.014, 0], [1, 0.85, 1]), // ごはん
    ball(0.018, '#c0702e', [0.035, 0.03, 0.025]), // からあげ
    ball(0.018, '#b8662a', [0.052, 0.03, -0.004]),
    ball(0.018, '#c0702e', [0.03, 0.03, -0.03]),
    ball(0.026, '#7fb04a', [0.005, 0.022, -0.055], [1, 0.4, 1]), // レタス
    ball(0.012, '#d2402f', [0.065, 0.024, 0.04]), // トマト
  ],
  // 皿＋副菜
  dinner: [
    plate(0.11),
    ['cyl', [0.04, 0.042, 0.02, 16], '#7a4524', [-0.02, 0.024, 0.005], [1.35, 1, 1]], // メイン
    ['cyl', [0.03, 0.03, 0.003, 12], '#a8572c', [-0.02, 0.0355, 0.005]], // ソース
    ['cyl', [0.012, 0.012, 0.006, 10], '#e07b2a', [0.045, 0.017, 0.045]], // にんじん
    ['cyl', [0.012, 0.012, 0.006, 10], '#e07b2a', [0.06, 0.017, 0.025]],
    ['cyl', [0.035, 0.027, 0.03, 14], WHITE, [0.105, 0.015, -0.06]], // 副菜の小鉢
    dome(0.03, '#6a9a3a', [0.105, 0.028, -0.06], [1, 0.6, 1]),
  ],
  // バナナ（小皿に 2 本）
  banana: [
    plate(0.075),
    ['arc', [0.05, 0.012, 2.1], '#f2cf3a', [-0.03, 0.022, 0.03], [1, 1, 1], -0.5],
    ['arc', [0.05, 0.012, 2.1], '#eec433', [-0.025, 0.036, 0.015], [1, 1, 1], -0.2],
    ball(0.007, '#5a4020', [0.022, 0.024, 0.045]), // 先端
  ],
  mystery_red: [
    ...bowl('#8e1f1a'),
    ball(0.012, '#c0392b', [0.02, 0.064, 0.015]),
    ball(0.009, '#d4553f', [-0.022, 0.064, -0.01]),
    ball(0.007, '#c0392b', [0.005, 0.064, -0.03]),
  ],
  mystery_green: [
    ...bowl('#2f6e1f'),
    ball(0.012, '#5fae3c', [0.018, 0.064, -0.015]),
    ball(0.009, '#78c24f', [-0.02, 0.064, 0.012]),
    ball(0.007, '#5fae3c', [0.0, 0.064, 0.03]),
  ],
  // 【FullVoiceV5】紫の煙のカレーライス：白い楕円の皿・ごはん（半分）・紫がかったルウ・具（じゃがいも・にんじん・肉）・スプーン
  mystery_purple_curry: [
    ['cyl', [0.112, 0.092, 0.016, 24], WHITE, [0, 0.008, 0], [1.22, 1, 0.92]], // カレー皿（楕円・幅 27 cm）
    ['cyl', [0.1, 0.1, 0.004, 24], '#e9e2d2', [0, 0.017, 0], [1.2, 1, 0.9]], // 皿の内側
    dome(0.06, '#f5f0e2', [-0.048, 0.017, 0], [1, 0.62, 1.05]), // ごはん
    dome(0.072, '#5e3a6e', [0.04, 0.017, 0.004], [1.05, 0.3, 1.0]), // ルウ（紫がかった茶色）
    ['box', [0.024, 0.018, 0.022], '#e8c46a', [0.026, 0.032, -0.026], [1, 1, 1], 0.4], // じゃがいも
    ['box', [0.02, 0.015, 0.018], '#e07b2a', [0.066, 0.03, 0.018], [1, 1, 1], -0.3], // にんじん
    ['box', [0.022, 0.016, 0.02], '#7a4a32', [0.035, 0.031, 0.034], [1, 1, 1], 0.9], // 肉
    ball(0.009, '#8d52b8', [0.074, 0.03, -0.022]), // 紫いも（怪しい具）
    ['box', [0.11, 0.004, 0.012], '#c9ccd0', [0.0, 0.028, 0.072], [1, 1, 1], 0.15], // スプーンの柄
    ['dome', [0.016], '#c9ccd0', [-0.06, 0.022, 0.064], [1.3, 0.35, 1]], // スプーンの先
  ],
  // 【YearEnd】赤い煙のクリスマスケーキ（ホール・直径 14 cm）：皿・生クリーム・スポンジとジャムの層・クリームの縁飾り・いちご・チョコのプレート
  xmas_cake: [
    plate(0.11),
    ['cyl', [0.07, 0.07, 0.07, 22], '#fbf4e8', [0, 0.049, 0]], // 生クリームで覆ったスポンジ
    ['cyl', [0.0705, 0.0705, 0.01, 22], '#e9c983', [0, 0.04, 0]], // 断面のスポンジの色（側面の帯）
    ['cyl', [0.0707, 0.0707, 0.005, 22], '#c22b36', [0, 0.056, 0]], // ジャムの層
    ...Array.from({ length: 8 }, (_, i) => dome(0.012, '#ffffff', [Math.cos(i * 0.785) * 0.058, 0.084, Math.sin(i * 0.785) * 0.058], [1, 0.9, 1])), // クリームの縁飾り（半球）
    ...Array.from({ length: 4 }, (_, i) => ball(0.011, '#d6232f', [Math.cos(i * 1.5708 + 0.4) * 0.033, 0.092, Math.sin(i * 1.5708 + 0.4) * 0.033], [1, 1.25, 1])), // いちご
    ball(0.012, '#d6232f', [0, 0.093, 0], [1, 1.25, 1]),
    ['box', [0.034, 0.004, 0.02], '#5a3220', [0.0, 0.0865, 0.044], [1, 1, 1], 0.2], // チョコのプレート
  ],
  // 【YearEnd】年越しそば：漆のどんぶり（外 黒・内 朱）・つゆ・そば・えび天・かまぼこ・ねぎ・箸
  toshikoshi_soba: SOBA,
  toshikoshi_soba_green: SOBA, // リンさんの前（緑の煙）。器と中身は同じ
  // 【FullVoiceV5】緑の煙のスムージー：コースター・背の高いグラス・緑の中身・ストロー・ミントの葉
  mystery_green_smoothie: [
    ['cyl', [0.05, 0.05, 0.006, 20], '#8a5a34', [0, 0.003, 0]], // コースター（木）
    ['cyl', [0.036, 0.029, 0.15, 18], '#d8ece6', [0, 0.081, 0]], // グラス
    ['cyl', [0.0335, 0.028, 0.125, 18], '#4fb33a', [0, 0.07, 0]], // 中身（緑）
    ['cyl', [0.0335, 0.0335, 0.004, 18], '#7dd34e', [0, 0.134, 0]], // 中身の上面（泡）
    ['cyl', [0.0045, 0.0045, 0.2, 8], '#f2f0ea', [0.012, 0.16, 0.004], [1, 1, 1]], // ストロー
    ['box', [0.026, 0.003, 0.014], '#3f8f3a', [-0.014, 0.138, -0.008], [1, 1, 1], 0.6], // ミントの葉
    ['box', [0.022, 0.003, 0.012], '#4fa246', [-0.006, 0.139, 0.012], [1, 1, 1], -0.5],
  ],
});

/**
 * 【GLBProps】GLB の料理（2026-12-19）：View Room の C のバナナ（列車・船）。小皿（base）の上に GLB のバナナ 3 本の房。
 *   GLB を読めるまでは MEAL_SHAPES の手作りの形のまま。読めたら皿だけのジオメトリに替えて房を載せる（二重に出さない）。
 *   読めなければ手作りの形のまま。出る・消える時刻と条件（mealprops.js）は変えない。
 */
export const MEAL_GLB = Object.freeze({
  banana: Object.freeze({ base: Object.freeze([plate(0.075)]), model: 'banana', scale: 0.85, yaw: 0, y: 0.014, pieces: BANANA_BUNCH }),
});

/** 【FullVoiceV5】煙の湧き出す高さ（料理の面から）。既定は SMOKE_STYLE.base（器の縁）。背の高いグラスは中身の上面から */
export const MEAL_SMOKE_BASE = Object.freeze({ mystery_purple_curry: 0.035, mystery_green_smoothie: 0.14, xmas_cake: 0.095, toshikoshi_soba_green: 0.07, toshikoshi_soba: 0.07 }); // 【YearEnd】ケーキの上面・どんぶりのつゆの面

/**
 * meal type → 1 つの BufferGeometry（position・normal・color。非 index）。部品を 1 つに結合する（1 皿 1 draw call）
 * @param {typeof import('three')} THREE
 */
export function buildMealGeometry(THREE, type) {
  const parts = MEAL_SHAPES[type];
  if (!parts) throw new Error(`unknown meal type ${type}`);
  return buildPartsGeometry(THREE, parts, `meal:${type}`);
}

/** 【GLBProps】部品の一覧 → 1 つの BufferGeometry（buildMealGeometry の中身。GLB の料理の皿にも使う） */
export function buildPartsGeometry(THREE, parts, name) {
  const pos = [];
  const nor = [];
  const col = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  for (const [kind, a, color, p, s = [1, 1, 1], yaw = 0] of parts) {
    let g;
    if (kind === 'cyl') g = new THREE.CylinderGeometry(a[0], a[1], a[2], a[3] ?? 16);
    else if (kind === 'box') g = new THREE.BoxGeometry(a[0], a[1], a[2]);
    else if (kind === 'ball') g = new THREE.SphereGeometry(a[0], 10, 8);
    else if (kind === 'dome') g = new THREE.SphereGeometry(a[0], 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    else if (kind === 'arc') {
      g = new THREE.TorusGeometry(a[0], a[1], 6, 12, a[2]); // バナナ：弧（XY 面）→ 寝かせる
      g.rotateX(-Math.PI / 2);
    }
    else if (kind === 'rod') g = new THREE.CylinderGeometry(a[0], a[0], a[1], a[2]).rotateZ(-Math.PI / 2); // 【Lunch】X 方向の棒（串）
    else if (kind === 'tip') g = new THREE.CylinderGeometry(0.0004, a[0], a[1], a[2]).rotateZ(-Math.PI / 2); // 【Lunch】串の先
    e.set(0, yaw, 0);
    m.compose(new THREE.Vector3(...p), q.setFromEuler(e), new THREE.Vector3(...s));
    const ng = (g.index ? g.toNonIndexed() : g).applyMatrix4(m);
    const c = new THREE.Color(color);
    const P = ng.attributes.position.array;
    const N = ng.attributes.normal.array;
    for (let i = 0; i < P.length; i += 3) {
      pos.push(P[i], P[i + 1], P[i + 2]);
      nor.push(N[i], N[i + 1], N[i + 2]);
      col.push(c.r, c.g, c.b);
    }
    g.dispose();
    if (ng !== g) ng.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.computeBoundingSphere();
  out.name = name;
  return out;
}

/* ---------------------------------------------------------------------- */
/* 煙（puff を 1 Mesh にまとめた煙柱）                                        */
/* ---------------------------------------------------------------------- */
const puffTextures = new WeakMap();
/**
 * もくもくした雲の形（いくつかのふくらみの和 × 外へ透明）。DataTexture なので canvas 不要（node の test でも作れる）。
 * THREE ごとに 1 枚を全部の煙で共有。
 */
export function puffTexture(THREE) {
  let t = puffTextures.get(THREE);
  if (t) return t;
  const n = 64;
  // 小さなふくらみの重なり（もくもく）。ふくらみの間は少し暗く・薄く → 立体感
  const lobes = [[0, 0.02, 0.34, 1], [-0.3, 0.12, 0.26, 0.9], [0.3, 0.14, 0.25, 0.9], [0.05, -0.3, 0.26, 0.85], [-0.12, 0.36, 0.22, 0.8],
    [0.22, -0.24, 0.2, 0.75], [-0.33, -0.2, 0.2, 0.7], [0.36, -0.06, 0.18, 0.65], [0.16, 0.38, 0.18, 0.65], [-0.2, -0.4, 0.16, 0.55]];
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n * 2 - 1;
      const v = (y + 0.5) / n * 2 - 1;
      let a = 0;
      for (const [cx, cy, r, w] of lobes) a += w * Math.exp(-((u - cx) ** 2 + (v - cy) ** 2) / (r * r));
      const edge = Math.max(0, 1 - Math.hypot(u, v)) ** 0.6; // 四角い縁が見えないように外は必ず 0
      const shade = 0.6 + 0.4 * Math.min(1, a) ** 0.7; // ふくらみの芯は明るく、間は暗く（立体感）
      const i = (y * n + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = Math.round(shade * 255);
      data[i + 3] = Math.round(Math.min(1, a * 0.95) ** 1.3 * edge * 255);
    }
  }
  t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  puffTextures.set(THREE, t);
  return t;
}

// 室内も MAP と同じ renderer（logarithmicDepthBuffer: true）なので logdepthbuf の chunk を必ず入れる（wake.js と同じ）。
// 入れないと深度が合わず、煙が手前の家具・壁より奥に描かれて見えなくなる。
const SMOKE_VERT = /* glsl */ `
attribute vec3 center;
attribute float size;
attribute float alpha;
attribute float spin;
attribute float tint;
varying vec2 vUv;
varying float vAlpha;
varying float vTint;
#include <common>
#include <logdepthbuf_pars_vertex>
void main() {
  vec4 mv = modelViewMatrix * vec4(center, 1.0);
  float c = cos(spin), s = sin(spin);
  mv.xy += mat2(c, s, -s, c) * position.xy * size; // camera 向きの四角形。position.xy = 角（±0.5）
  vUv = position.xy + 0.5;
  vAlpha = alpha;
  vTint = tint;
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}`;
const SMOKE_FRAG = /* glsl */ `
uniform sampler2D map;
uniform vec3 colorCore;
uniform vec3 colorEdge;
varying vec2 vUv;
varying float vAlpha;
varying float vTint;
#include <common>
#include <logdepthbuf_pars_fragment>
void main() {
  #include <logdepthbuf_fragment>
  vec4 t = texture2D(map, vUv);
  float a = t.a * vAlpha;
  if (a < 0.003) discard;
  gl_FragColor = vec4(mix(colorCore, colorEdge, vTint) * t.r, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** 決まった乱数（毎回同じ煙。test で再現できる） */
function seeded(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/**
 * 1 皿分の煙柱（Group。料理の slot の子）。puff の状態は CPU で更新し、1 つの Mesh の頂点属性に書く。
 *   particles[i] = { y, x, z, size, alpha }（料理の面からの局所座標。QA・test 用に公開）
 */
export class SmokePlume {
  constructor(THREE, color, style = SMOKE_STYLE) {
    this.style = style;
    this.t = 0;
    this.group = new THREE.Group();
    this.group.name = `meal-smoke:${color}`;
    this.group.userData.decorative = true;
    const n = style.puffs;
    const rnd = seeded({ red: 7, green: 11, purple: 13, blue: 11, steam: 17 }[color] ?? 11); // 【YearEnd】湯気は 17 // 【FullVoiceV5】紫は 13（旧：color === 'red' ? 7 : 11）。【UATFix】青は緑と同じ 11（スムージーの煙の動きは変えない）
    // puff ごとの個性（位相・速度・大きさ・濃さ・漂う向き・揺れ・回転）
    this.seeds = Array.from({ length: n }, (_, i) => ({
      phase: (i + rnd() * 0.8) / n,
      speed: 0.75 + rnd() * 0.55,
      scale: 0.65 + rnd() * 0.75,
      opacity: 0.65 + rnd() * 0.35,
      dir: rnd() * Math.PI * 2,
      drift: 0.45 + rnd() * 0.55,
      wob: 1.5 + rnd() * 2.5,
      wobPh: rnd() * Math.PI * 2,
      spin0: rnd() * Math.PI * 2,
      spinV: (rnd() - 0.5) * 0.9,
      tint: rnd(),
    }));
    this.particles = Array.from({ length: n }, () => ({ x: 0, y: 0, z: 0, size: 0, alpha: 0 }));
    // 4 頂点 × n 個の四角形（index で 2 三角形ずつ）
    const g = new THREE.BufferGeometry();
    // position = 四角形の角（±0.5, ±0.5, 0）。中心・大きさ・回転は別の属性（attribute 0 を必ず使う：使わないと一部の GL 実装で描かれない）
    const corner = new Float32Array(n * 12);
    const idx = [];
    for (let i = 0; i < n; i++) {
      corner.set([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], i * 12);
      const b = i * 4;
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    g.setIndex(idx);
    g.setAttribute('position', new THREE.BufferAttribute(corner, 3));
    this.attr = {
      center: new THREE.BufferAttribute(new Float32Array(n * 12), 3).setUsage(THREE.DynamicDrawUsage),
      size: new THREE.BufferAttribute(new Float32Array(n * 4), 1).setUsage(THREE.DynamicDrawUsage),
      alpha: new THREE.BufferAttribute(new Float32Array(n * 4), 1).setUsage(THREE.DynamicDrawUsage),
      spin: new THREE.BufferAttribute(new Float32Array(n * 4), 1).setUsage(THREE.DynamicDrawUsage),
      tint: new THREE.BufferAttribute(new Float32Array(n * 4), 1),
    };
    for (const [k, a] of Object.entries(this.attr)) g.setAttribute(k, a);
    for (let i = 0; i < n; i++) for (let v = 0; v < 4; v++) this.attr.tint.array[i * 4 + v] = this.seeds[i].tint;
    const top = style.base + style.rise;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, top / 2, 0), top / 2 + style.size1 + style.spread); // frustum culling 用（固定）
    const [core, edge] = style.colors[color];
    this.material = new THREE.ShaderMaterial({
      uniforms: { map: { value: puffTexture(THREE) }, colorCore: { value: new THREE.Color(core) }, colorEdge: { value: new THREE.Color(edge) } },
      vertexShader: SMOKE_VERT,
      fragmentShader: SMOKE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.name = `meal-smoke-plume:${color}`;
    this.mesh.raycast = () => {}; // decorative：raycast・click の対象にしない
    this.mesh.userData.decorative = true;
    this.mesh.renderOrder = 5;
    this.group.add(this.mesh);
    this.update(0);
  }

  update(dt) {
    const st = this.style;
    this.t = (this.t + (Number.isFinite(dt) ? dt : 0)) % (st.period * 1000);
    const { center, size, alpha, spin } = this.attr;
    for (let i = 0; i < this.seeds.length; i++) {
      const k = this.seeds[i];
      const p = this.particles[i];
      const ph = (this.t * k.speed / st.period + k.phase) % 1; // 0（器）→ 1（上端）でループ
      const out = st.spread * k.drift * ph ** 1.4; // 上ほど横へ漂う
      const w = Math.sin(this.t * k.wob + k.wobPh) * st.sway * (0.3 + ph);
      const h = ph ** 0.9; // 高さ（0〜1）
      const bx = Math.sin(this.t * 0.55 + h * 4.2) * st.bend * h; // 煙柱全体の蛇行（高さで位相がずれる → S 字にくねる）
      const bz = Math.cos(this.t * 0.43 + h * 3.1) * st.bend * 0.6 * h;
      p.x = Math.cos(k.dir) * out + w + bx;
      p.z = Math.sin(k.dir) * out * 0.8 + Math.cos(this.t * k.wob * 0.7 + k.wobPh) * st.sway * 0.5 * ph + bz;
      p.y = st.base + st.rise * h;
      p.size = (st.size0 + (st.size1 - st.size0) * ph ** 0.65) * k.scale; // 途中で膨らむ
      p.alpha = st.opacity * k.opacity * Math.min(1, ph / 0.07) * (1 - ph) ** 0.75; // 湧いて → 膨らんだ上部も残り → 上端で薄れて消える
      const sp = k.spin0 + this.t * k.spinV;
      for (let v = 0; v < 4; v++) {
        const j = i * 4 + v;
        center.array[j * 3] = p.x;
        center.array[j * 3 + 1] = p.y;
        center.array[j * 3 + 2] = p.z;
        size.array[j] = p.size;
        alpha.array[j] = p.alpha;
        spin.array[j] = sp;
      }
    }
    center.needsUpdate = size.needsUpdate = alpha.needsUpdate = spin.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
/* ---------------------------------------------------------------------- */
/* 室内 1 つ分の meal prop layer                                             */
/* ---------------------------------------------------------------------- */
const geometryCache = new WeakMap(); // THREE → { type → geometry }（列車・船で共有）
function mealGeometry(THREE, type) {
  let c = geometryCache.get(THREE);
  if (!c) geometryCache.set(THREE, (c = {}));
  return (c[type] ??= buildMealGeometry(THREE, type));
}
/** 【GLBProps】GLB の料理の皿だけのジオメトリ（列車・船で共有） */
function mealBaseGeometry(THREE, type) {
  let c = geometryCache.get(THREE);
  if (!c) geometryCache.set(THREE, (c = {}));
  return (c[`${type}:base`] ??= buildPartsGeometry(THREE, MEAL_GLB[type].base, `meal:${type}:base`));
}

export class MealPropLayer {
  /**
   * @param {object} interior kind（'train'|'ship'）・characters・sections（zone → Group）・scene・placer
   * @param {{ THREE: typeof import('three'), material: import('three').Material }} deps material = 頂点カラーの既存 material
   */
  constructor(interior, { THREE, material }) {
    this.I = interior;
    this.THREE = THREE;
    this.material = material;
    this.vehicle = interior.kind;
    this.slots = new Map();
    this._key = null;
    this.syncs = 0;
    this.lunch = new LunchDishLayer(interior, { THREE, material }); // 【Lunch】
    for (const def of listMealSlots(this.vehicle)) {
      const zone = LOCATION_ZONES[this.vehicle][def.location];
      const parent = interior.sections?.[zone] ?? interior.scene;
      const group = new THREE.Group();
      group.name = `meal-slot:${def.location}:${def.slot}`;
      group.position.set(def.x, def.y, def.z);
      group.rotation.y = def.yaw;
      group.visible = false;
      group.userData.decorative = true;
      parent?.add(group);
      this.slots.set(def.key, { def, zone, group, meshes: {}, smoke: {}, type: null, residentId: null });
    }
  }

  /** 次の update で判定をやり直す（住人を置き直したとき） */
  invalidate() {
    this._key = null;
  }

  /** いまの住人（journey override 込みの c.schedule）から、slot ごとの料理を決めて表示を切り替える */
  sync() {
    this.syncs++;
    const mode = getJourneyResidentMode(this.vehicle);
    const states = Object.values(this.I.characters ?? {}).filter((c) => !c.unplaced && c.schedule).map((c) => c.schedule);
    const { meals, missingSlot } = assignMeals(this.vehicle, states, mode, this.I.placer?.minute ?? null); // 【Talk400】席と同じ「分」
    this.missingSlot = missingSlot;
    this.lunch.sync(states, mode, this.I.placer?.minute ?? null); // 【Lunch】
    for (const [key, s] of this.slots) {
      const m = meals.get(key);
      this._apply(s, m?.type ?? null, m?.residentId ?? null);
    }
  }

  _apply(s, type, residentId) {
    s.residentId = residentId;
    if (s.type === type) return;
    s.type = type;
    for (const mesh of Object.values(s.meshes)) mesh.visible = false;
    for (const p of Object.values(s.smoke)) p.group.visible = false;
    s.group.visible = !!type;
    if (!type) return;
    const THREE = this.THREE;
    let mesh = s.meshes[type];
    if (!mesh) {
      mesh = new THREE.Mesh(mealGeometry(THREE, type), this.material);
      mesh.name = `meal:${type}`;
      mesh.raycast = () => {}; // decorative
      mesh.userData.decorative = true;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      s.group.add(mesh);
      s.meshes[type] = mesh;
      if (MEAL_GLB[type]) this._upgradeGlb(mesh, type); // 【GLBProps】
    }
    mesh.visible = true;
    const color = MEAL_SMOKE[type];
    if (color) {
      // 【FullVoiceV5】煙は料理ごと（スムージーはグラスの上から湧く）。旧：s.smoke[color]（同じ色の料理が 1 種類だったので色で共有）
      const base = MEAL_SMOKE_BASE[type];
      const style = color === 'steam' ? STEAM_STYLE : SMOKE_STYLE; // 【YearEnd】湯気は細く・低く・薄く
      const p = (s.smoke[type] ??= new SmokePlume(THREE, color, base === undefined ? style : { ...style, base }));
      if (!p.group.parent) s.group.add(p.group);
      p.group.visible = true;
    }
  }

  /** 【GLBProps】GLB を読めたら皿だけ + GLB の房に替える（読めなければ手作りの形のまま） */
  async _upgradeGlb(mesh, type) {
    const g = MEAL_GLB[type];
    mesh.userData.model = 'loading';
    try {
      const { loadPropModel, arrangeProp } = await import('./propmodels.js');
      const model = await loadPropModel(g.model);
      if (!model) throw new Error('no model');
      mesh.geometry = mealBaseGeometry(this.THREE, type);
      const bunch = arrangeProp(model, g);
      bunch.position.y = g.y;
      mesh.add(bunch);
      mesh.userData.model = 'glb';
    } catch (e) {
      mesh.userData.model = 'fallback';
    }
    if (this.I) this.I._needsRender = true;
  }

  /** 毎フレーム：分・mode が変わったときだけ判定。見えている（区画が描かれている）煙だけ動かす */
  update(dt) {
    const key = `${this.I.placer?.minute}|${this.I.placer?.mode}|${journeyResidentModeVersion()}`;
    if (key !== this._key) {
      this._key = key;
      this.sync();
    }
    for (const s of this.slots.values()) {
      if (!s.type || !MEAL_SMOKE[s.type]) continue;
      if (s.group.parent && !s.group.parent.visible) continue; // culling：見えない区画は止める
      s.smoke[s.type]?.update(dt); // 【FullVoiceV5】料理ごとの煙（旧：s.smoke[MEAL_SMOKE[s.type]]）
    }
  }

  /** 【QA】slot ごとの状態 */
  snapshot() {
    return [...this.slots.values()].filter((s) => s.type).map((s) => ({
      slot: s.def.slot,
      location: s.def.location,
      zone: s.zone,
      type: s.type,
      residentId: s.residentId,
      smoke: MEAL_SMOKE[s.type] ?? null,
      sectionVisible: s.group.parent ? !!s.group.parent.visible : null,
      position: { x: s.def.x, y: s.def.y, z: s.def.z },
      model: s.meshes[s.type]?.userData.model ?? 'procedural', // 【GLBProps】'glb' | 'loading' | 'fallback' | 'procedural'
    }));
  }

  dispose() {
    this.lunch.dispose(); // 【Lunch】
    for (const s of this.slots.values()) {
      for (const p of Object.values(s.smoke)) p.dispose();
      s.group.parent?.remove(s.group);
    }
    this.slots.clear();
  }
}

export { MEAL_TYPES };
