/**
 * interior/osoji.js — 【Osoji】大掃除スペシャル（2026-12-29・列車）の小物
 * ---------------------------------------------------------------------------
 *   resident mode が 'osoji' の間だけ作る。終われば取り除いて破棄する（残さない・増やさない）
 *     ・Sさん：白い不織布マスク（head の骨の子）とハタキ（右手の骨の子）
 *     ・Hさん：指定席の隣の大量の本（私物の「積んだ本」の形を流用）と、読んでいる開いた本
 *     ・Dさん：ハーネス（胴の 2 本の帯 + 背の帯 + 留め具）と、そこにつないで後ろへ引きずるモップ（2026-12-27 のご指示：口にくわえる形にしない）
 *   席・字幕・音声はここでは扱わない（calendarmode.js・residentplacement.js・voice manifest）。
 *   collider・interaction・raycast なし。three.js は import しない（THREE を受け取る）。
 */
import { getJourneyResidentMode, journeyResidentModeVersion } from '../journeyresidents.js';
import { buildItem } from './personalitems.js';

export const OSOJI_MODE = 'osoji';

/** Hさんの本の山 [x, y, z, yaw, 倍率, 段数]（列車 Room 2。後方側のベンチの座面 y 0.5 と、その手前の床） */
export const BOOK_PILES = Object.freeze([
  [1.62, 0.5, 0.74, 0.25, 0.95, 2], [1.86, 0.5, 0.95, -0.5, 0.85, 1], [1.58, 0.5, 1.04, -0.2, 1.0, 1], [1.84, 0.5, 1.23, 0.7, 1.0, 2],
  [1.6, 0.5, 1.36, 0.1, 0.95, 1], [1.82, 0.5, 1.56, -0.35, 0.9, 1], [1.58, 0.5, 1.67, 0.5, 1.0, 2], [1.83, 0.5, 1.84, 0.15, 0.85, 1],
  [1.31, 0, 0.82, -0.15, 1.0, 2], [1.3, 0, 1.08, 0.45, 0.9, 1], [1.32, 0, 1.33, -0.4, 1.0, 3], [1.29, 0, 1.6, 0.2, 0.95, 1], [1.33, 0, 1.84, -0.6, 0.9, 2],
].map(Object.freeze));
/** 本の表紙の色（山ごとにずらす） */
const COVERS = [0x2f4f7a, 0x7a2d2d, 0x3e6b46, 0x6a5132, 0x5b3f78, 0xb06a2c, 0x2e6f73, 0x8c3b5e, 0x444a52, 0xa08a3a];

/** モップ：体の中心から後ろの先端までの距離・廊下の内のり */
export const MOP = Object.freeze({ back: 0.95, zMin: 3.2, zMax: 4.19, xMin: -6.4, xMax: 8.8 });
/** ハーネスの帯を回す位置（胸の骨 0 〜 腰の骨 1 の間の割合） */
export const HARNESS_AT = Object.freeze([0.22, 0.82]);

const quiet = (o) => {
  o.raycast = () => {};
  o.userData.decorative = true;
  return o;
};
const dispose = (root) => {
  root?.parent?.remove(root);
  root?.traverse((o) => {
    o.geometry?.dispose();
    for (const m of [o.material].flat()) m?.dispose();
  });
};
const mesh = (THREE, geo, color, o = {}) => quiet(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o })));

/** 不織布マスク。座標は頭の骨が原点・+y 上・+z 顔の前 */
export function buildSurgicalMask(THREE) {
  const g = new THREE.Group();
  g.name = 'osoji-mask';
  const W = 0.092;
  const H = 0.056;
  const sheet = new THREE.PlaneGeometry(W, H, 16, 12);
  const p = sheet.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const pleat = Math.abs(((y / H) * 4 + 8) % 1 - 0.5) * 0.006; // 横ひだ
    p.setZ(i, 0.112 - (x / (W / 2)) ** 2 * 0.032 - (y / (H / 2)) ** 2 * 0.01 + pleat);
    p.setY(i, y - 0.004);
  }
  sheet.computeVertexNormals();
  g.add(mesh(THREE, sheet, '#f8f9f7', { side: THREE.DoubleSide, emissive: '#3a3c3c' }));
  for (const side of [-1, 1]) {
    for (const y of [0.022, -0.03]) {
      const pts = [[0.045 * side, y, 0.078], [0.062 * side, y * 0.6 + 0.012, 0.04], [0.052 * side, 0.046, 0.0]].map((q) => new THREE.Vector3(...q));
      g.add(mesh(THREE, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.0022, 5), '#eef0ee'));
    }
  }
  return g;
}

/** ハタキ。原点 = 握る所・+y が先端（竹の柄と、先に束ねた布） */
export function buildDuster(THREE) {
  const g = new THREE.Group();
  g.name = 'osoji-duster';
  const stick = mesh(THREE, new THREE.CylinderGeometry(0.006, 0.007, 0.3, 8), '#b98a4a');
  stick.position.y = 0.09;
  g.add(stick);
  const knot = mesh(THREE, new THREE.CylinderGeometry(0.012, 0.012, 0.022, 10), '#7a3a2a');
  knot.position.y = 0.235;
  g.add(knot);
  const colors = ['#e2574c', '#f6f1e4', '#e9b14b', '#f6f1e4'];
  for (let i = 0; i < 28; i++) {
    const len = 0.085 + (i % 3) * 0.014;
    const strip = mesh(THREE, new THREE.PlaneGeometry(0.02, len).translate(0, len / 2, 0), colors[i % colors.length], { side: THREE.DoubleSide });
    const holder = new THREE.Group();
    holder.position.y = 0.238;
    holder.rotation.y = i * 2.399;
    strip.rotation.x = 0.35 + (i % 7) * 0.22; // 上へ開いて垂れる
    holder.add(strip);
    g.add(holder);
  }
  return g;
}

/** 大量の本（1 Mesh）。私物の「積んだ本」（personalitems.js の books）を山ごとに色・大きさ・向きを変えて並べる */
export function buildBookPiles(THREE, piles = BOOK_PILES) {
  const pos = [];
  const nor = [];
  const col = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const page = new THREE.Color(0xf1ead8);
  let books = 0;
  piles.forEach(([x, y, z, yaw, scale, n], k) => {
    let top = y;
    for (let j = 0; j < n; j++) {
      const { root } = buildItem(THREE, { id: 'osoji', kind: 'books' });
      const src = root.children[0];
      const geo = src.geometry;
      const c = geo.attributes.color;
      const colors = [];
      for (let i = 0; i < c.count; i++) {
        const isPage = Math.abs(c.getX(i) - page.r) < 0.02 && Math.abs(c.getY(i) - page.g) < 0.02;
        const cover = new THREE.Color(COVERS[(k * 3 + j * 5 + Math.floor(i / 72)) % COVERS.length]);
        colors.push(...(isPage ? [page.r, page.g, page.b] : [cover.r, cover.g, cover.b]));
      }
      geo.computeBoundingBox();
      const h = geo.boundingBox.max.y * scale;
      q.setFromAxisAngle(up, yaw + j * 0.9);
      m.compose(new THREE.Vector3(x, top, z), q, new THREE.Vector3(scale, scale, scale));
      geo.applyMatrix4(m);
      pos.push(...geo.attributes.position.array);
      nor.push(...geo.attributes.normal.array);
      col.push(...colors);
      top += h;
      books += 5;
      geo.dispose();
      src.material.dispose();
    }
  });
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.computeBoundingSphere();
  const pile = quiet(new THREE.Mesh(out, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })));
  pile.name = 'osoji-books';
  pile.userData.books = books;
  return pile;
}

/** 開いた本（Hさんが読んでいる）。原点 = 綴じ目の下・+z が手前（読む人の側） */
export function buildOpenBook(THREE) {
  const g = new THREE.Group();
  g.name = 'osoji-openbook';
  for (const side of [-1, 1]) {
    const half = new THREE.Group();
    half.rotation.z = side * 0.28;
    const cover = mesh(THREE, new THREE.BoxGeometry(0.11, 0.008, 0.15).translate(side * 0.055, 0, 0), '#7a2430');
    const paper = mesh(THREE, new THREE.BoxGeometry(0.102, 0.01, 0.14).translate(side * 0.052, 0.008, 0), '#f6f0de');
    half.add(cover, paper);
    for (let i = 0; i < 6; i++) half.add(mesh(THREE, new THREE.BoxGeometry(0.076, 0.001, 0.006).translate(side * 0.052, 0.0135, -0.05 + i * 0.02), '#6b6258'));
    g.add(half);
  }
  return g;
}

/** モップの先（床に置く・+z が引かれる側の反対＝後ろ） */
export function buildMopHead(THREE) {
  const g = new THREE.Group();
  g.name = 'osoji-mophead';
  const bar = mesh(THREE, new THREE.BoxGeometry(0.26, 0.03, 0.05), '#3f77b5');
  bar.position.y = 0.035;
  g.add(bar);
  for (let i = 0; i < 44; i++) {
    const x = -0.13 + (i % 22) * 0.0124;
    const back = i < 22 ? 1 : -1;
    const strand = mesh(THREE, new THREE.BoxGeometry(0.009, 0.009, 0.09), i % 2 ? '#e9e6dc' : '#cfcabc');
    strand.position.set(x, 0.008 + (i % 3) * 0.004, back * (0.045 + (i % 4) * 0.006));
    strand.rotation.set(back * 0.16, ((i * 37) % 11 - 5) * 0.05, 0);
    g.add(strand);
  }
  return g;
}

/** head・耳の骨（名前の大文字小文字・区切りは GLB ごとに違う）から頭の座標系を作り、prop を head の骨の子にする */
export function attachToFace(THREE, character, prop) {
  let head = null;
  let earL = null;
  let earR = null;
  let neck = null;
  character.group.traverse((o) => {
    if (!o.isBone) return;
    const n = o.name.toLowerCase().replace(/[._]/g, '');
    if (n === 'head') head = o;
    else if (n === 'neck') neck = o;
    else if (n === 'earl' || n === 'earl1') earL ??= o;
    else if (n === 'earr' || n === 'earr1') earR ??= o;
  });
  if (!head || !earL || !earR || !neck) return false;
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
  const frame = new THREE.Group();
  frame.name = `${prop.name}-frame`;
  new THREE.Matrix4().makeBasis(x, y, z).setPosition(h).decompose(frame.position, frame.quaternion, frame.scale);
  frame.add(prop);
  head.attach(frame);
  return frame;
}

/** 手の骨の子にする（姿勢を付けた時点の向き：体の正面の少し外側へ、斜め上に持つ） */
function attachToHand(THREE, character, prop, tilt) {
  let hand = null;
  character.group.traverse((o) => {
    if (o.isBone && o.name.toLowerCase().replace(/[._]/g, '') === 'handr') hand = o;
  });
  if (!hand) return false;
  character.group.updateWorldMatrix(true, true);
  const q = character.group.getWorldQuaternion(new THREE.Quaternion());
  const holder = new THREE.Group();
  holder.name = `${prop.name}-frame`;
  hand.getWorldPosition(holder.position);
  holder.quaternion.copy(q).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...tilt)));
  holder.add(prop);
  hand.attach(holder);
  return holder;
}

/** (x, y) の点の凸包（反時計回り） */
export function convexHull(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const h = [];
    for (const q of list) {
      while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop();
      h.push(q);
    }
    h.pop();
    return h;
  };
  return [...half(p), ...half(p.slice().reverse())];
}

/**
 * D のハーネス。いまの姿勢の胴の断面（スキニング後の頂点）を測って帯を沿わせ、spine の骨の子にする。
 *   戻り値：{ frame, hitch }（hitch = モップの柄をつなぐ点。腰の帯の上）。骨・形が無ければ null
 */
export function buildHarness(THREE, character) {
  const bones = {};
  const skins = [];
  character.group.traverse((o) => {
    if (o.isBone) bones[o.name] ??= o;
    if (o.isSkinnedMesh && o.visible) skins.push(o);
  });
  const { chest, hips, spine } = bones;
  if (!chest || !hips || !spine || !skins.length) return null;
  character.group.updateWorldMatrix(true, true);
  const inv = character.group.matrixWorld.clone().invert();
  const local = (o) => o.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
  const c = local(chest);
  const h = local(hips);
  const slices = HARNESS_AT.map((k) => ({ z: c.z + (h.z - c.z) * k, pts: [] }));
  const v = new THREE.Vector3();
  for (const m of skins) {
    const n = m.geometry.attributes.position.count;
    for (let i = 0; i < n; i++) {
      m.getVertexPosition(i, v);
      v.applyMatrix4(m.matrixWorld).applyMatrix4(inv);
      for (const sl of slices) if (Math.abs(v.z - sl.z) < 0.02 && Math.abs(v.x) < 0.3) sl.pts.push([v.x, v.y]);
    }
  }
  const root = new THREE.Group();
  root.name = 'osoji-harness';
  const leather = () => new THREE.MeshStandardMaterial({ color: '#a8352e', roughness: 0.6 });
  const strap = (points, closed, radius) => quiet(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, closed, 'centripetal'), 48, radius, 6, closed), leather()));
  const tops = [];
  for (const sl of slices) {
    const hull = convexHull(sl.pts);
    if (hull.length < 3) return null;
    const cx = hull.reduce((a, q) => a + q[0], 0) / hull.length;
    const cy = hull.reduce((a, q) => a + q[1], 0) / hull.length;
    const loop = hull.map(([x, y]) => {
      const d = Math.hypot(x - cx, y - cy) || 1;
      return new THREE.Vector3(x + ((x - cx) / d) * 0.008, y + ((y - cy) / d) * 0.008, sl.z);
    });
    root.add(strap(loop, true, 0.011));
    tops.push(new THREE.Vector3(cx, Math.max(...hull.map((q) => q[1])) + 0.012, sl.z));
  }
  const mid = tops[0].clone().lerp(tops[1], 0.5);
  mid.y += 0.004;
  root.add(strap([tops[0], mid, tops[1]], false, 0.01));
  const hitch = tops[1].clone().add(new THREE.Vector3(0, 0.012, 0));
  const ring = mesh(THREE, new THREE.TorusGeometry(0.022, 0.006, 8, 18), '#d8b45a', { metalness: 0.6, roughness: 0.35 });
  ring.position.copy(hitch);
  ring.rotation.y = Math.PI / 2;
  root.add(ring);
  const point = new THREE.Object3D();
  point.name = 'osoji-hitch';
  point.position.copy(hitch);
  root.add(point);
  const frame = new THREE.Group();
  frame.name = 'osoji-harness-frame';
  character.group.matrixWorld.decompose(frame.position, frame.quaternion, frame.scale);
  frame.add(root);
  spine.attach(frame);
  return { frame, hitch: point };
}

export class OsojiLayer {
  constructor(interior, { THREE }) {
    this.I = interior;
    this.THREE = THREE;
    this.vehicle = interior.kind;
    this.active = false;
    this.parts = {};
    this.builds = 0;
    this._key = null;
  }

  _start() {
    const THREE = this.THREE;
    const room2 = this.I.sections?.room2 ?? this.I.scene;
    const pile = buildBookPiles(THREE);
    room2.add(pile);
    const book = buildOpenBook(THREE);
    book.position.set(1.52, 0.66, 0.42);
    book.rotation.set(0.75, -Math.PI / 2, 0, 'YXZ'); // 読む人（-X 向きの H）の側へ立てる
    room2.add(book);
    this.parts = { books: pile, openBook: book };
    this.builds++;
  }

  _stop() {
    for (const o of Object.values(this.parts)) dispose(o);
    this.parts = {};
    this._hitch = null;
  }

  sync() {
    const on = this.vehicle === 'train' && getJourneyResidentMode(this.vehicle) === OSOJI_MODE;
    if (on === this.active) return;
    this.active = on;
    if (on) this._start();
    else this._stop();
    this.I._needsRender = true;
  }

  /** 住人のモデルを読み終えてから着ける・持たせる（1 回だけ） */
  _equip() {
    const THREE = this.THREE;
    const P = this.parts;
    const C = this.I.characters ?? {};
    const ready = (c) => c && !c.isPlaceholder && !c.unplaced;
    const s = C.squirrel;
    if (ready(s)) {
      P.mask ||= attachToFace(THREE, s, buildSurgicalMask(THREE));
      P.duster ||= attachToHand(THREE, s, buildDuster(THREE), [-0.55, 0, -0.5]);
    }
    if (ready(C.pony) && !P.harness) {
      const h = buildHarness(THREE, C.pony);
      if (h) {
        P.harness = h.frame;
        this._hitch = h.hitch;
      }
    }
    if (ready(C.pony) && P.harness && !P.mopHead) {
      const scene = this.I.sections?.corridor ?? this.I.scene;
      P.mopHead = buildMopHead(THREE);
      P.mopPole = mesh(THREE, new THREE.CylinderGeometry(0.011, 0.011, 1, 8), '#c9a066');
      P.mopPole.name = 'osoji-moppole';
      scene.add(P.mopHead, P.mopPole);
    }
  }

  /** モップ：先は D の後ろの床（廊下の内のりの中）。柄はハーネスの留め具から先まで */
  _placeMop() {
    const THREE = this.THREE;
    const { mopHead, mopPole } = this.parts;
    const d = this.I.characters?.pony;
    if (!mopHead || !d || !this._hitch) return;
    const visible = d.group.visible && !d.unplaced;
    mopHead.visible = mopPole.visible = visible;
    if (!visible) return;
    d.group.updateWorldMatrix(true, true);
    const ry = d.group.rotation.y;
    const fx = -Math.sin(ry);
    const fz = -Math.cos(ry);
    const clamp = THREE.MathUtils.clamp;
    const end = new THREE.Vector3(clamp(d.group.position.x - fx * MOP.back, MOP.xMin, MOP.xMax), 0, clamp(d.group.position.z - fz * MOP.back, MOP.zMin + 0.1, MOP.zMax - 0.1));
    mopHead.position.copy(end);
    mopHead.rotation.y = ry;
    const grip = this._hitch.getWorldPosition(new THREE.Vector3());
    const foot = end.clone().setY(0.05);
    const dir = grip.clone().sub(foot);
    const len = dir.length();
    mopPole.position.copy(foot).addScaledVector(dir, 0.5);
    mopPole.scale.y = len;
    mopPole.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  }

  update() {
    const key = `${this.I.placer?.minute}|${this.I.placer?.mode}|${journeyResidentModeVersion()}`;
    if (key !== this._key) {
      this._key = key;
      this.sync();
    }
    if (!this.active) return;
    this._equip();
    this._placeMop();
  }

  /** 【QA】 */
  snapshot() {
    const has = (k) => !!this.parts[k]?.parent;
    return { active: this.active, builds: this.builds, ...Object.fromEntries(['books', 'openBook', 'mask', 'duster', 'harness', 'mopHead', 'mopPole'].map((k) => [k, has(k)])) };
  }

  dispose() {
    this._stop();
    this.active = false;
    this.I = null;
  }
}
