/**
 * interior/lunchdishes.js — 【Lunch】昼食イベント「世界の食文化体験」の追加の料理（2026-12-30）
 * ---------------------------------------------------------------------------
 * サソリの串揚げ（白い長皿・木の串 1 本 30 cm・5 匹）とタランチュラの唐揚げ（白い丸皿 25 cm・3 匹）。
 *   ・いつ・どこに出すかは mealprops.js（LUNCH_DISHES・lunchDishes）。ここは形と表示だけ
 *   ・料理は 1 種類につき 1 つだけ作り、以後は visible を切り替えるだけ（時刻を往復しても増えない）
 *   ・GLB は propmodels.js で 1 回だけ読み、匹数ぶんの Mesh がジオメトリとマテリアルを共有する
 *   ・動き・煙・当たり判定・raycast なし。GLB を読めないときは手作りの簡単な形
 *   ・船：コーヒーテーブルに立ててある本（背の高さ 24〜36 cm）は、皿と重なるので 12:15–13:00 だけ隣のカウンターに置く
 */
import { LUNCH_DISHES, lunchDishes, inLunchEvent } from '../mealprops.js';
import { LOCATION_ZONES } from './residentplacement.js';
import { buildPartsGeometry } from './mealvisual.js';

const WHITE = '#f6f1e6';
const RIM = '#fffaf0';
const WOOD = '#c39a62';
const FRIED = '#6b3a18';

/** 串の高さ（皿の置く面から）と、サソリの倍率・間隔 */
export const SKEWER = Object.freeze({ length: 0.3, y: 0.0362, scale: 0.0375, pitch: 0.0495, bodyY: -0.27 });
/** 5 匹：頭は串の先（+X）へ。少しずつ傾きを変える */
const SCORPIONS = [-2, -1, 0, 1, 2].map((i) => ({
  p: [i * SKEWER.pitch - 0.006, SKEWER.y - SKEWER.bodyY * SKEWER.scale, 0],
  r: [0, Math.PI / 2 + [0.05, -0.06, 0.03, -0.04, 0.06][i + 2], [0.05, -0.06, 0.04, -0.03, 0.05][i + 2]],
  s: SKEWER.scale,
}));
/** 3 匹：皿の中心からおよそ 120° ずつ。向きはそろえず、脚どうしが 2 cm 以上離れる並び（2026-12-30 に頂点の距離で確認） */
export const TARANTULA_SCALE = 0.054;
const TARANTULAS = [[2.61, 4.7], [4.87, 5.89], [6.95, 0.38]].map(([a, yaw]) => ({
  p: [Math.cos(a) * 0.0655, 0.0125 + 0.6085 * TARANTULA_SCALE * 0.85, Math.sin(a) * 0.0655],
  r: [0, yaw, 0],
  s: [TARANTULA_SCALE, TARANTULA_SCALE * 0.85, TARANTULA_SCALE],
}));

/** type → 皿と串（頂点カラー）・GLB・並べ方・GLB が無いときの形 */
export const LUNCH_SHAPES = Object.freeze({
  fried_scorpions: Object.freeze({
    model: 'friedScorpion',
    pieces: Object.freeze(SCORPIONS),
    base: Object.freeze([
      ['cyl', [0.16, 0.135, 0.01, 36], WHITE, [0, 0.005, 0], [1, 1, 0.45]], // 楕円の長皿（32 × 14.4 cm）
      ['cyl', [0.16, 0.16, 0.003, 36], RIM, [0, 0.0105, 0], [1, 1, 0.45]],
      ['rod', [0.0024, SKEWER.length - 0.012, 8], WOOD, [-0.006, SKEWER.y, 0]], // 串（全長 30 cm）
      ['tip', [0.0024, 0.012, 8], WOOD, [SKEWER.length / 2 - 0.006, SKEWER.y, 0]], // とがった先
    ]),
    fallback: Object.freeze(SCORPIONS.map((q) => ['ball', [0.02], FRIED, [q.p[0], SKEWER.y, 0], [1, 0.6, 0.7]])),
  }),
  fried_tarantulas: Object.freeze({
    model: 'friedTarantula',
    pieces: Object.freeze(TARANTULAS),
    base: Object.freeze([
      ['cyl', [0.125, 0.09, 0.01, 36], WHITE, [0, 0.005, 0]], // 丸皿（直径 25 cm）
      ['cyl', [0.125, 0.125, 0.003, 36], RIM, [0, 0.0105, 0]],
    ]),
    fallback: Object.freeze(TARANTULAS.map((q) => ['ball', [0.028], FRIED, [q.p[0], 0.03, q.p[2]], [1, 0.6, 1]])),
  }),
});

/** 船の本を置く場所（コーヒーテーブルからの移動量）。サービスカウンター（天板 1.005 m）のケーキと置物の間 */
export const BOOKS_AWAY = Object.freeze([-5.03, 0.545, 0.3]);

export class LunchDishLayer {
  /** @param {object} interior @param {{ THREE: typeof import('three'), material: import('three').Material }} deps */
  constructor(interior, { THREE, material }) {
    this.I = interior;
    this.THREE = THREE;
    this.material = material;
    this.vehicle = interior.kind;
    this.dishes = new Map(); // type → { group, model }
    this.types = [];
    this.disposed = false;
  }

  sync(states, mode, minute) {
    this.types = lunchDishes(states, mode, minute);
    if (inLunchEvent(minute)) for (const d of LUNCH_DISHES) this._ensure(d); // 12:00 に先に用意しておく（12:15・12:45 にすぐ出る）
    for (const type of this.types) this._ensure(LUNCH_DISHES.find((d) => d.type === type));
    for (const [type, d] of this.dishes) d.group.visible = this.types.includes(type);
    const books = this.I.tableBooks;
    if (books) books.position.set(...(this.types.length ? BOOKS_AWAY : [0, 0, 0]));
  }

  _ensure(def) {
    if (this.dishes.has(def.type)) return;
    const THREE = this.THREE;
    const at = def.at[this.vehicle];
    const shape = LUNCH_SHAPES[def.type];
    const zone = LOCATION_ZONES[this.vehicle]['Dining & Lounge'];
    const group = new THREE.Group();
    group.name = `lunch:${def.type}`;
    group.position.set(at.x, at.y, at.z);
    group.rotation.y = at.yaw;
    group.visible = false;
    group.userData.decorative = true;
    const base = new THREE.Mesh(buildPartsGeometry(THREE, shape.base, `lunch:${def.type}:base`), this.material);
    base.raycast = () => {};
    base.userData.decorative = true;
    group.add(base);
    (this.I.sections?.[zone] ?? this.I.scene)?.add(group);
    const d = { group, base, model: 'loading' };
    this.dishes.set(def.type, d);
    this._load(d, shape);
  }

  async _load(d, shape) {
    try {
      const { loadPropModel, propMesh } = await import('./propmodels.js');
      const model = await loadPropModel(shape.model);
      if (this.disposed) return;
      if (!model) throw new Error('no model');
      for (const q of shape.pieces) {
        const m = propMesh(model); // ジオメトリ・マテリアルは共有
        m.position.set(...q.p);
        m.rotation.set(...q.r);
        if (Array.isArray(q.s)) m.scale.set(...q.s);
        else m.scale.setScalar(q.s);
        d.group.add(m);
      }
      d.model = 'glb';
    } catch {
      if (this.disposed) return;
      const m = new this.THREE.Mesh(buildPartsGeometry(this.THREE, shape.fallback, 'lunch:fallback'), this.material);
      m.raycast = () => {};
      d.group.add(m);
      d.model = 'fallback';
    }
    if (this.I) this.I._needsRender = true;
  }

  /** 【QA】 */
  snapshot() {
    return [...this.dishes].map(([type, d]) => ({ type, visible: d.group.visible, model: d.model, pieces: d.group.children.length - 1 }));
  }

  dispose() {
    this.disposed = true;
    for (const d of this.dishes.values()) {
      d.group.parent?.remove(d.group);
      d.base.geometry.dispose();
    }
    this.dishes.clear();
  }
}
