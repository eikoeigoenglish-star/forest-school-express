/**
 * interior/aromanight.js — 【AromaNight】唐辛子アロマ事件（開発管理上の名称）の演出。22:15–22:30・リンさんの Room 1・列車と船
 * ---------------------------------------------------------------------------
 *   ・リンさんと Sさんが schedule の 22:15 の行で Room 1 にいる間だけ、次のものを作る。終われば取り除いて破棄する（残さない・増やさない）
 *       1. ローポリのアロマディフューザー（リンさんのテーブルの上。白い本体 + 木の帯 + 上の噴出口）
 *       2. 赤い煙（料理の煙 SmokePlume を流用。横幅は料理の約 3 倍。1 draw call）
 *       3. 半径 2 m の薄い赤いもや（1 draw call）
 *       4. Sさん用のガスマスクとゴーグル（head の骨の子。キャラクターのモデルは変えない）
 *   ・resident mode が 'schedule'（2027-01-02 以降の通常スケジュール）のときだけ。限定イベントの mode では出さない
 *   ・collider・interaction・raycast なし。three.js は import しない（THREE を受け取る）
 */
import { getJourneyResidentMode, journeyResidentModeVersion } from '../journeyresidents.js';
import { SmokePlume, SMOKE_STYLE } from './mealvisual.js';

export const AROMA = Object.freeze({ start: 1335, end: 1350, location: 'Room1', residents: Object.freeze(['rin', 'squirrel']) });

/** テーブルの上の置き場所（y = 天板）。列車：窓側の先頭寄り（花瓶と本の間）。船：丸テーブルのランタンと花瓶の間 */
export const AROMA_SPOTS = Object.freeze({
  train: Object.freeze({ x: -3.84, y: 0.762, z: 0.37 }),
  ship: Object.freeze({ x: -3.73, y: 0.621, z: 2.21 }),
});

/** 噴出口の高さ（ディフューザーの底から） */
export const DIFFUSER_TOP = 0.15;

/** 赤い煙：料理の煙より横に約 3 倍広い。顔が隠れないように薄くし、広がる部分は高い所へ */
export const AROMA_SMOKE_STYLE = Object.freeze({
  ...SMOKE_STYLE,
  puffs: 56,
  period: 4.2,
  base: DIFFUSER_TOP,
  rise: 1.2,
  size0: 0.1,
  size1: 1.24,
  spread: 1.24,
  sway: 0.09,
  bend: 0.14,
  opacity: 0.36,
});

/** 部屋に残る薄い赤いもや：ディフューザー（噴出口）を中心にした半径 2 m の球。部屋の外へは出さない */
export const HAZE = Object.freeze({ radius: 2, color: '#e8432a', density: 0.075, max: 0.24 });
/** もやを切り取る部屋の箱（Room 1） */
export const HAZE_BOX = Object.freeze({
  train: Object.freeze({ min: Object.freeze([-6.42, 0, 0]), max: Object.freeze([-2.22, 2.6, 3.0]) }), // layout.js：cx -4.32 ± COMP.hw・depth・H
  ship: Object.freeze({ min: Object.freeze([-5.25, 0, 0]), max: Object.freeze([0, 2.7, 3.2]) }), // shiplayout.js：Room 1 の x0・CABIN・SH
});

// 視線が「球」と「部屋の箱」の両方の中を通る長さから濃さを決める（1 draw call。球の内側からでも見える）
const HAZE_VERT = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const HAZE_FRAG = /* glsl */ `
uniform vec3 color;
uniform vec3 center;
uniform vec3 boxMin;
uniform vec3 boxMax;
uniform float radius;
uniform float density;
uniform float maxAlpha;
uniform float time;
varying vec3 vWorld;
void main() {
  vec3 d = normalize(vWorld - cameraPosition);
  vec3 oc = cameraPosition - center;
  float b = dot(oc, d);
  float h = b * b - dot(oc, oc) + radius * radius;
  if (h <= 0.0) discard;
  h = sqrt(h);
  vec3 inv = 1.0 / d;
  vec3 t0 = (boxMin - cameraPosition) * inv, t1 = (boxMax - cameraPosition) * inv;
  vec3 lo = min(t0, t1), hi = max(t0, t1);
  float a = max(max(max(lo.x, lo.y), lo.z), max(-b - h, 0.0));
  float z = min(min(min(hi.x, hi.y), hi.z), -b + h);
  if (z <= a) discard;
  vec3 m = cameraPosition + d * ((a + z) * 0.5);
  float wave = 0.88 + 0.12 * sin(m.x * 3.1 + time * 0.5) * sin(m.y * 4.3 - time * 0.7) * sin(m.z * 2.7 + time * 0.4);
  float alpha = min(maxAlpha, (z - a) * density) * wave;
  gl_FragColor = vec4(color, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function buildHaze(THREE, center, box) {
  const min = new THREE.Vector3(...box.min);
  const max = new THREE.Vector3(...box.max);
  const size = max.clone().sub(min);
  const geo = new THREE.BoxGeometry(size.x, size.y, size.z);
  const mid = min.clone().add(max).multiplyScalar(0.5);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      color: { value: new THREE.Color(HAZE.color) }, center: { value: center.clone() }, boxMin: { value: min }, boxMax: { value: max },
      radius: { value: HAZE.radius }, density: { value: HAZE.density }, maxAlpha: { value: HAZE.max }, time: { value: 0 },
    },
    vertexShader: HAZE_VERT,
    fragmentShader: HAZE_FRAG,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    depthTest: false,
  });
  const mesh = quiet(new THREE.Mesh(geo, material));
  mesh.name = 'aroma-haze';
  mesh.position.copy(mid);
  mesh.renderOrder = 6;
  return mesh;
}

/** 船は扉の側から見ると柱がリンさんの顔の手前に重なるので、柱だけ薄くする（幅・もやは列車と同じ） */
export const AROMA_SMOKE_SHIP = Object.freeze({ ...AROMA_SMOKE_STYLE, opacity: 0.22 });

/** その分に演出を出すか（純粋関数） */
export function aromaActive(states, mode = 'schedule') {
  if (mode !== 'schedule') return false;
  return AROMA.residents.every((id) =>
    (states ?? []).some((s) => s && s.residentId === id && !s.sleeping && s.location === AROMA.location && s.startMinutes >= AROMA.start && s.startMinutes < AROMA.end));
}

const quiet = (mesh) => {
  mesh.raycast = () => {};
  mesh.userData.decorative = true;
  return mesh;
};

export function buildDiffuser(THREE) {
  const g = new THREE.Group();
  g.name = 'aroma-diffuser';
  const mat = (color, roughness = 0.55) => new THREE.MeshStandardMaterial({ color, roughness });
  const lathe = (pts, color) => quiet(new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 20), mat(color)));
  g.add(lathe([[0, 0], [0.052, 0], [0.062, 0.012], [0.064, 0.032]], '#9a6436')); // 木目調の台
  g.add(lathe([[0.064, 0.032], [0.062, 0.062], [0.052, 0.098], [0.036, 0.126], [0.02, 0.14], [0.012, 0.143]], '#f7f2e8')); // 丸い白い本体
  g.add(lathe([[0.012, 0.143], [0.016, 0.15], [0.01, 0.15], [0.008, 0.14]], '#cfc6b6')); // 噴出口
  const hole = quiet(new THREE.Mesh(new THREE.CircleGeometry(0.0095, 12), mat('#4a1c14', 0.9)));
  hole.rotation.x = -Math.PI / 2;
  hole.position.y = 0.1445;
  g.add(hole);
  return g;
}

/** ゴーグルのレンズの中心（頭の骨の座標）・向き（正面から外側へ yaw）・半径 */
const EYE = Object.freeze({ x: 0.037, y: 0.047, z: 0.079, yaw: 0.6, r: 0.022 });

/** ガスマスク。座標は頭の骨の位置が原点・+y 上・+z 顔の前（[m]）。目は透明なレンズで覆う（透けて見える） */
export function buildGasMask(THREE) {
  const g = new THREE.Group();
  g.name = 'aroma-gasmask';
  const mat = (color, roughness = 0.5, metalness = 0.1) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const body = mat('#2c4a36');
  const black = mat('#1b1f1d', 0.4);
  const metal = mat('#8b938e', 0.35, 0.5);
  const add = (geo, m, p, r = [0, 0, 0], s = [1, 1, 1]) => {
    const o = quiet(new THREE.Mesh(geo, m));
    o.position.set(...p);
    o.rotation.set(...r);
    o.scale.set(...s);
    g.add(o);
    return o;
  };
  add(new THREE.SphereGeometry(1, 16, 12), body, [0, 0.0, 0.092], [0.18, 0, 0], [0.047, 0.031, 0.04]); // 鼻と口を覆う本体
  add(new THREE.TorusGeometry(1, 0.11, 6, 20), black, [0, 0.0, 0.089], [0.18, 0, 0], [0.047, 0.031, 0.047]); // 顔に当たる縁
  // 円筒のフィルター（少し下向き）
  const can = new THREE.Group();
  can.position.set(0, -0.003, 0.125);
  can.scale.setScalar(0.84);
  can.rotation.x = Math.PI / 2 + 0.3;
  g.add(can);
  const part = (geo, m, y) => {
    const o = quiet(new THREE.Mesh(geo, m));
    o.position.y = y;
    can.add(o);
  };
  part(new THREE.CylinderGeometry(0.017, 0.019, 0.012, 16), black, -0.001);
  part(new THREE.CylinderGeometry(0.029, 0.029, 0.026, 18), black, 0.017);
  part(new THREE.CylinderGeometry(0.0305, 0.0305, 0.005, 18), metal, 0.009);
  part(new THREE.CylinderGeometry(0.0305, 0.0305, 0.005, 18), metal, 0.029);
  part(new THREE.CylinderGeometry(0.02, 0.02, 0.003, 18), body, 0.0325);
  for (const x of [-0.009, 0, 0.009]) {
    const o = quiet(new THREE.Mesh(new THREE.BoxGeometry(0.0035, 0.002, 0.028), black));
    o.position.set(x, 0.0345, 0);
    can.add(o);
  }
  // ゴーグル（目を覆う防毒ゴーグル。ゴムの縁 + 深緑のカップ + 金属の枠 + 透明なレンズ。鼻すじの部品で口のマスクとつながる）
  const lens = new THREE.MeshStandardMaterial({ color: '#bfe8dc', roughness: 0.05, metalness: 0.15, transparent: true, opacity: 0.3, depthWrite: false });
  const shine = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.75, depthWrite: false });
  const cup = mat('#2c4a36');
  cup.side = THREE.DoubleSide;
  for (const side of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(EYE.x * side, EYE.y, EYE.z);
    eye.rotation.set(-0.12, EYE.yaw * side, 0, 'YXZ');
    g.add(eye);
    const part = (geo, m, z, rx = 0) => {
      const o = quiet(new THREE.Mesh(geo, m));
      o.position.z = z;
      o.rotation.x = rx;
      eye.add(o);
      return o;
    };
    const R = EYE.r;
    part(new THREE.TorusGeometry(R * 1.1, 0.0058, 10, 28), black, -0.011); // 顔に当たるゴムの縁
    part(new THREE.CylinderGeometry(R * 1.02, R * 1.14, 0.014, 28, 1, true), cup, -0.004, Math.PI / 2); // カップ
    part(new THREE.TorusGeometry(R * 1.02, 0.0042, 10, 28), black, 0.003);
    part(new THREE.TorusGeometry(R * 0.9, 0.0022, 8, 28), metal, 0.0058); // 金属の枠
    const k = 1.6;
    const glass = part(new THREE.SphereGeometry(R * 0.9 * k, 24, 10, 0, Math.PI * 2, 0, Math.asin(1 / k)), lens, 0, Math.PI / 2);
    glass.scale.y = 0.6;
    glass.position.z = 0.0045 - R * 0.9 * k * Math.cos(Math.asin(1 / k)) * 0.6;
    part(new THREE.RingGeometry(R * 0.55, R * 0.7, 12, 1, 1.9, 0.9), shine, 0.0105); // レンズの照り返し
    for (const a of [0.45, Math.PI - 0.45, -Math.PI / 2]) { // 留め金
      const stud = part(new THREE.SphereGeometry(0.0026, 8, 6), metal, 0.0045);
      stud.position.x = Math.cos(a) * R * 1.05;
      stud.position.y = Math.sin(a) * R * 1.05;
    }
  }
  const tube = (pts, radius, m = black) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q))), 16, radius, 8), m, [0, 0, 0]);
  tube([[-0.02, 0.052, 0.092], [0, 0.056, 0.102], [0.02, 0.052, 0.092]], 0.0058, body); // 左右のカップをつなぐ部品
  tube([[0, 0.055, 0.101], [0, 0.04, 0.107], [0, 0.022, 0.117]], 0.0075, body); // 鼻すじ：ゴーグルと口のマスクを一体に
  for (const side of [-1, 1]) tube([[0.058, 0.05, 0.064], [0.061, 0.062, 0.028], [0.047, 0.076, -0.012], [0, 0.083, -0.028]].map(([x, y, z]) => [x * side, y, z]), 0.0046); // ゴーグルのベルト
  // 頭の後ろへ回すベルト
  for (const side of [-1, 1]) {
    const pts = [[0.043, 0.004, 0.09], [0.055, 0.022, 0.055], [0.053, 0.04, 0.012], [0.038, 0.054, -0.022], [0, 0.064, -0.033]].map(([x, y, z]) => new THREE.Vector3(x * side, y, z));
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.0038, 6), black, [0, 0, 0]);
  }
  return g;
}

/** head の骨の子にする（いまの姿勢で、耳の骨の位置から頭の向きを出す）。骨がまだ無ければ false */
export function attachToHead(THREE, character, mask) {
  let head = null;
  let earL = null;
  let earR = null;
  character.group.traverse((o) => {
    if (!o.isBone) return;
    if (o.name === 'Head') head = o;
    else if (o.name === 'Ear_L') earL = o;
    else if (o.name === 'Ear_R') earR = o;
  });
  if (!head || !earL || !earR) return false;
  character.group.updateWorldMatrix(true, true);
  const at = (o) => o.getWorldPosition(new THREE.Vector3());
  const h = at(head);
  const x = at(earL).sub(at(earR)).normalize();
  const up = at(earL).add(at(earR)).multiplyScalar(0.5).sub(h).normalize();
  const z = new THREE.Vector3().crossVectors(x, up).normalize();
  const front = new THREE.Vector3(0, 0, -1).applyQuaternion(character.group.getWorldQuaternion(new THREE.Quaternion()));
  if (z.dot(front) < 0) {
    x.negate();
    z.negate();
  }
  const y = new THREE.Vector3().crossVectors(z, x).normalize();
  new THREE.Matrix4().makeBasis(x, y, z).setPosition(h).decompose(mask.position, mask.quaternion, mask.scale);
  head.attach(mask);
  return true;
}

const dispose = (root) => {
  root?.parent?.remove(root);
  root?.traverse((o) => {
    o.geometry?.dispose();
    o.material?.dispose();
  });
};

export class AromaNightLayer {
  constructor(interior, { THREE }) {
    this.I = interior;
    this.THREE = THREE;
    this.vehicle = interior.kind;
    this.diffuser = null;
    this.smoke = null;
    this.haze = null;
    this.mask = null;
    this.active = false;
    this._key = null;
  }

  invalidate() {
    this._key = null;
  }

  _start() {
    const spot = AROMA_SPOTS[this.vehicle];
    this.diffuser = buildDiffuser(this.THREE);
    this.diffuser.position.set(spot.x, spot.y, spot.z);
    (this.I.sections?.room1 ?? this.I.scene).add(this.diffuser);
    this.smoke = new SmokePlume(this.THREE, 'red', this.vehicle === 'ship' ? AROMA_SMOKE_SHIP : AROMA_SMOKE_STYLE);
    this.smoke.group.name = 'aroma-smoke';
    this.diffuser.add(this.smoke.group);
    this.haze = buildHaze(this.THREE, new this.THREE.Vector3(spot.x, spot.y + DIFFUSER_TOP, spot.z), HAZE_BOX[this.vehicle]);
    (this.I.sections?.room1 ?? this.I.scene).add(this.haze);
    for (let i = 0; i < 40; i++) this.smoke.update(0.11); // 部屋に入った時点で立ちのぼっている
  }

  _stop() {
    this.smoke?.group.parent?.remove(this.smoke.group);
    this.smoke?.dispose();
    this.smoke = null;
    dispose(this.haze);
    this.haze = null;
    dispose(this.diffuser);
    this.diffuser = null;
    dispose(this.mask);
    this.mask = null;
  }

  sync() {
    const states = Object.values(this.I.characters ?? {}).filter((c) => !c.unplaced && c.schedule).map((c) => c.schedule);
    const on = aromaActive(states, getJourneyResidentMode(this.vehicle));
    if (on !== this.active) {
      this.active = on;
      if (on) this._start();
      else this._stop();
      this.I._needsRender = true;
    }
  }

  update(dt) {
    const key = `${this.I.placer?.minute}|${this.I.placer?.mode}|${journeyResidentModeVersion()}`;
    if (key !== this._key) {
      this._key = key;
      this.sync();
    }
    if (!this.active) return;
    if (!this.mask) { // Sさんのモデルを読み終えてから着ける
      const c = this.I.characters?.squirrel;
      if (c) {
        const mask = buildGasMask(this.THREE);
        if (attachToHead(this.THREE, c, mask)) this.mask = mask;
        else dispose(mask);
      }
    }
    // もやは壁を無視して描くので、プレイヤーが Room 1 にいる間だけ（廊下やほかの部屋から透けて見えない）
    const p = this.I.player?.pos;
    this.haze.visible = !p || !this.I.zoneAt || this.I.zoneAt(p.x, p.z)?.id === 'room1';
    if (this.diffuser.parent?.visible !== false) {
      this.smoke.update(dt);
      this.haze.material.uniforms.time.value += Number.isFinite(dt) ? dt : 0;
    }
  }

  /** 【QA】 */
  snapshot() {
    return { active: this.active, diffuser: !!this.diffuser?.parent, smoke: !!this.smoke?.group.parent, haze: !!this.haze?.parent, mask: !!this.mask?.parent };
  }

  dispose() {
    this._stop();
    this.active = false;
    this.I = null;
  }
}
