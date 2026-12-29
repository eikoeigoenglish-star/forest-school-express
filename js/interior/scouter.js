/**
 * interior/scouter.js — 【Scouter】09:45–10:00 Room 1 の片眼式「能力測定器」（Cさん・Sさん。列車と船）
 * ---------------------------------------------------------------------------
 *   ・Cさんと Sさんが schedule の 09:45 の行で Room 1 にいる間だけ作り、head の骨の子にする（モデルは変えない・頭の動きに追従）。
 *     終われば取り外して破棄する（残さない・増やさない）
 *   ・resident mode が 'schedule'（通常の時間割）のときだけ。限定イベントの mode では出さない
 *   ・collider・interaction・raycast なし。three.js は import しない（THREE を受け取る）
 */
import { getJourneyResidentMode, journeyResidentModeVersion } from '../journeyresidents.js';
import { attachToHead } from './aromanight.js'; // 頭への取り付けはガスマスクと同じ方法

export const SCOUTER = Object.freeze({ start: 585, end: 600, location: 'Room1', residents: Object.freeze(['monkey', 'squirrel']) });

/** 頭の骨の座標（原点 = Head の骨・+x 本人の左・+y 上・+z 顔の前 [m]）。片眼（本人の左目）を覆う */
export const SCOUTER_FIT = Object.freeze({
  monkey: Object.freeze({
    eye: Object.freeze([0.031, 0.068, 0.096]), yaw: 0.3, lens: Object.freeze([0.052, 0.04]),
    ear: Object.freeze([0.089, 0.058, 0.0]),
    band: Object.freeze([[0.087, 0.07, -0.005], [0.066, 0.115, -0.015], [0, 0.135, -0.02], [-0.07, 0.115, -0.015], [-0.094, 0.06, -0.005]].map(Object.freeze)),
  }),
  squirrel: Object.freeze({
    eye: Object.freeze([0.035, 0.05, 0.086]), yaw: 0.55, lens: Object.freeze([0.044, 0.036]),
    ear: Object.freeze([0.068, 0.05, 0.005]), unit: 0.82,
    band: Object.freeze([[0.066, 0.07, 0.0], [0.048, 0.095, -0.006], [0, 0.104, -0.01], [-0.048, 0.095, -0.006], [-0.062, 0.062, 0.0]].map(Object.freeze)),
  }),
});

/** その分に測定器を着けるか（純粋関数） */
export function scouterActive(states, mode = 'schedule') {
  if (mode !== 'schedule') return false;
  return SCOUTER.residents.every((id) =>
    (states ?? []).some((s) => s && s.residentId === id && !s.sleeping && s.location === SCOUTER.location && s.startMinutes >= SCOUTER.start && s.startMinutes < SCOUTER.end));
}

const quiet = (mesh) => {
  mesh.raycast = () => {};
  mesh.userData.decorative = true;
  return mesh;
};

export function buildScouter(THREE, fit) {
  const g = new THREE.Group();
  g.name = 'scouter';
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.25, ...o });
  const body = std('#d9dde0');
  const dark = std('#2b3033');
  const add = (parent, geo, mat) => {
    const o = quiet(new THREE.Mesh(geo, mat));
    parent.add(o);
    return o;
  };
  const tube = (pts, radius, mat) => add(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 14, radius, 6), mat);

  // レンズ：角を落とした六角形の緑の半透明の板 + 細い枠
  const [w, h] = fit.lens;
  const corners = [[-0.5, 0.28], [-0.28, 0.5], [0.5, 0.5], [0.5, -0.1], [0.2, -0.5], [-0.5, -0.32]].map(([x, y]) => [x * w, y * h]);
  const lens = new THREE.Group();
  lens.position.set(...fit.eye);
  lens.rotation.y = fit.yaw;
  g.add(lens);
  const shape = new THREE.Shape(corners.map((c) => new THREE.Vector2(...c)));
  add(lens, new THREE.ShapeGeometry(shape), new THREE.MeshStandardMaterial({
    color: '#35e06a', emissive: '#0f7a34', roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false,
  }));
  const rim = new THREE.CatmullRomCurve3(corners.map(([x, y]) => new THREE.Vector3(x, y, 0)), true, 'catmullrom', 0.02);
  add(lens, new THREE.TubeGeometry(rim, 48, 0.0022, 6, true), dark);

  // 耳の位置の小型測定ユニット
  const unit = new THREE.Group();
  unit.position.set(...fit.ear);
  unit.scale.setScalar(fit.unit ?? 1);
  g.add(unit);
  add(unit, new THREE.CylinderGeometry(0.022, 0.022, 0.018, 16), body).rotation.z = Math.PI / 2;
  const cap = add(unit, new THREE.CylinderGeometry(0.012, 0.012, 0.008, 14), dark);
  cap.rotation.z = Math.PI / 2;
  cap.position.x = 0.012;
  const lamp = add(unit, new THREE.SphereGeometry(0.0045, 8, 6), new THREE.MeshStandardMaterial({ color: '#ff5a3c', emissive: '#b8220c' }));
  lamp.position.x = 0.018;
  const antenna = add(unit, new THREE.CylinderGeometry(0.0022, 0.0022, 0.03, 6), dark);
  antenna.position.set(0, 0.03, -0.006);

  // 支持部品：ユニットからレンズの外側の端へ沿わせる腕と、頭の上を通る細いバンド
  const q = new THREE.Vector3(w * 0.5, h * 0.22, 0).applyEuler(lens.rotation).add(lens.position);
  const mid = [fit.ear[0] * 0.96, fit.eye[1] + 0.012, (fit.ear[2] + q.z) * 0.55];
  tube([fit.ear, mid, [q.x, q.y, q.z]], 0.0048, body);
  tube(fit.band, 0.0036, dark);
  return g;
}

const dispose = (root) => {
  root?.parent?.remove(root);
  root?.traverse((o) => {
    o.geometry?.dispose();
    o.material?.dispose();
  });
};

export class ScouterLayer {
  constructor(interior, { THREE }) {
    this.I = interior;
    this.THREE = THREE;
    this.vehicle = interior.kind;
    this.items = {};
    this.active = false;
    this._key = null;
  }

  invalidate() {
    this._key = null;
  }

  _stop() {
    for (const id of Object.keys(this.items)) dispose(this.items[id]);
    this.items = {};
  }

  sync() {
    const states = Object.values(this.I.characters ?? {}).filter((c) => !c.unplaced && c.schedule).map((c) => c.schedule);
    const on = scouterActive(states, getJourneyResidentMode(this.vehicle));
    if (on !== this.active) {
      this.active = on;
      if (!on) this._stop();
      this.I._needsRender = true;
    }
  }

  update() {
    const key = `${this.I.placer?.minute}|${this.I.placer?.mode}|${journeyResidentModeVersion()}`;
    if (key !== this._key) {
      this._key = key;
      this.sync();
    }
    if (!this.active) return;
    for (const id of SCOUTER.residents) { // モデルを読み終えた住人から着ける
      const c = this.I.characters?.[id];
      if (!c || this.items[id]) continue;
      const item = buildScouter(this.THREE, SCOUTER_FIT[id]);
      if (attachToHead(this.THREE, c, item)) {
        this.items[id] = item;
        this.I._needsRender = true;
      } else dispose(item);
    }
  }

  /** 【QA】 */
  snapshot() {
    return { active: this.active, worn: SCOUTER.residents.filter((id) => !!this.items[id]?.parent) };
  }

  dispose() {
    this._stop();
    this.active = false;
    this.I = null;
  }
}
