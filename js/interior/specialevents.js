/**
 * interior/specialevents.js — 【FullVoiceV5】v5 スケジュールの特殊イベントの演出（列車・船の室内 1 つに 1 個）
 * ---------------------------------------------------------------------------
 * 判定は schedule の state（ResidentPlacer が毎分 c.schedule に入れる）と resident mode（journeyresidents.js）だけ。
 * 煙の出る料理（赤・紫・緑・緑のスムージー）は Meal Props（mealprops.js / mealvisual.js）の規則で出す。ここは次の 2 つ：
 *
 *   1. Cさんがリンさんのベッドで跳ねる（Room 1・v5 の 20:15–20:30 の行。リンさん「ちょっと、私のベッドの上で跳ねないでください！」と同じ時間）
 *      ・C は ResidentPlacer が訪問の置き場所（residentplacement.js VISITOR_PLACEMENTS：ベッドの掛け布団の上 y 0.52）へ置く
 *      ・跳ねるのは置き場所の高さから上だけ（|sin| の弧・最高 0.24 m・1 回 0.62 秒）。ベッドより下へは行かない（y ≥ 置き場所）
 *        天井（2.6 m）・壁・家具には届かない（横には動かない）。着地の瞬間だけ少しつぶれる（scale y 0.9）
 *      ・行が終われば（20:30 で Room 2 へ戻る）置き場所の高さ・scale に戻す。見えない区画では動かさない
 *   2. Yさんの書道作品「弩変態」の額（v5 の Y 10:00–10:30「一筆描きました。「弩変態」です。」の行）
 *      ・Y の横：列車 Room 2 は後方側のベンチの座面（Y の席の窓側隣）、船 Room 3 はソファーが無いので Y のベッドの上（Y の足元側の隣）
 *      ・背もたれ（列車）・寝具（船）に立てかけ、部屋の中央の方へ向ける。紙面は media/calligraphy/dohentai.png（毛筆書体のグリフ）
 *      ・額縁 1 つ + 紙 1 枚の 2 Mesh。collider・interaction・raycast なし。時間外は visible = false（行が変わると隠す）
 * three.js は import しない（THREE を受け取る）。判定（eventState）は three.js なしで Node のテストから呼べる。
 */
import { getJourneyResidentMode, journeyResidentModeVersion } from '../journeyresidents.js';
import { HOME_ROOMS, LOCATION_ZONES } from './residentplacement.js';

/** 跳ねる（Cさん・Room 1）。startMinutes = v5 の C の行の開始（20:15） */
export const BOUNCE = Object.freeze({ resident: 'monkey', location: 'Room1', start: 1215, end: 1230, height: 0.24, period: 0.62, squash: 0.9 });

/** 書道の額（Yさん）。行の開始 10:00–10:30・その住人の部屋にいるとき */
export const CALLIGRAPHY = Object.freeze({ resident: 'dog', start: 600, end: 630, texture: 'media/calligraphy/dohentai.png', paperW: 0.2, paperH: 0.4, frame: 0.022 });

/**
 * 額の置き場所（その乗り物の Y の部屋の家具の上）。{ x, y, z, yaw, lean }：y = 立てかける面（座面・寝具）の高さ、yaw = 紙の正面の向き、lean = 後ろへ倒す角度
 *   列車 Room 2（cx 0）：後方側のベンチ（BENCH x 1.42〜2.1・座面 0.5）。Y は z 1.42。額は窓側のクッション（z 0.92）の前に立てかける（10:00 の H は View Room）
 *   船 Room 3（x0 -5.25・左舷 z = BEAM - w）：ベッド A（u 0.08〜1.9・w 0.2〜1.15・上面 0.52）。Y は u 1.21。額は足元寄り u 1.72
 */
export const CALLIGRAPHY_SPOTS = Object.freeze({
  // yaw：紙の正面（Plane の +Z）が向く方位（rotation.y。法線 = (sin yaw, 0, cos yaw)）
  train: Object.freeze({ room: 'Room2', x: 1.62, y: 0.5, z: 0.92, yaw: -Math.PI / 2 - 0.12, lean: 0.32 }), // 座面の前寄りに立て、窓側のクッション（z 0.92）に立てかける。部屋の中央（-X）の方・少し扉の側へ
  ship: Object.freeze({ room: 'Room3', x: -5.25 + 1.72, y: 0.52, z: 8.14 - 0.42, yaw: Math.atan2(3.0 - 1.72, -(1.4 - 0.42)), lean: 0.24 }), // 部屋の中央（u 3.0・w 1.4）の方
});

/** その分の演出の状態（純粋関数。states = その乗り物の住人 state、mode = resident mode） */
export function eventState(vehicle, states, mode = 'schedule') {
  const out = { bounce: false, calligraphy: false };
  if (mode !== 'schedule') return out;
  for (const s of states ?? []) {
    if (!s || s.sleeping) continue;
    if (s.residentId === BOUNCE.resident && s.location === BOUNCE.location && s.startMinutes >= BOUNCE.start && s.startMinutes < BOUNCE.end) out.bounce = true;
    if (s.residentId === CALLIGRAPHY.resident && s.location === HOME_ROOMS[vehicle]?.[s.residentId] && s.startMinutes >= CALLIGRAPHY.start && s.startMinutes < CALLIGRAPHY.end) out.calligraphy = true;
  }
  return out;
}

/** 跳ねる高さ（t 秒）。0 以上・最高 height。着地付近だけ squash */
export function bounceOffset(t, b = BOUNCE) {
  const ph = (t / b.period) % 1;
  const h = Math.sin(Math.PI * ph) * b.height;
  const near = Math.min(ph, 1 - ph);
  const sq = near < 0.08 ? b.squash + (1 - b.squash) * (near / 0.08) : 1;
  return { y: Math.max(0, h), scaleY: sq };
}

export class SpecialEventLayer {
  constructor(interior, { THREE }) {
    this.I = interior;
    this.THREE = THREE;
    this.vehicle = interior.kind;
    this.t = 0;
    this.state = { bounce: false, calligraphy: false };
    this._key = null;
    this._bouncing = null; // { c, baseY, baseScaleY }
    this.maxBounceY = 0; // QA：跳ねた最高の高さ（置き場所から）
    this.minBounceY = Infinity;
    this.frame = null;
  }

  _buildFrame() {
    const THREE = this.THREE;
    const spot = CALLIGRAPHY_SPOTS[this.vehicle];
    if (!spot) return null;
    const C = CALLIGRAPHY;
    const zone = LOCATION_ZONES[this.vehicle][spot.room];
    const parent = this.I.sections?.[zone] ?? this.I.scene;
    const root = new THREE.Group();
    root.name = 'event:calligraphy';
    root.position.set(spot.x, spot.y, spot.z);
    root.rotation.y = spot.yaw;
    root.userData.decorative = true;
    const tilt = new THREE.Group(); // 下の縁を軸に後ろへ倒す（立てかけ）
    tilt.rotation.x = -spot.lean;
    root.add(tilt);
    const fw = C.paperW + C.frame * 2;
    const fh = C.paperH + C.frame * 2;
    // 額縁（濃い木）：4 本の棒 + 裏板を 1 つの geometry に
    const parts = [
      [fw, C.frame, 0.018, 0, C.frame / 2, 0],
      [fw, C.frame, 0.018, 0, fh - C.frame / 2, 0],
      [C.frame, fh, 0.018, -fw / 2 + C.frame / 2, fh / 2, 0],
      [C.frame, fh, 0.018, fw / 2 - C.frame / 2, fh / 2, 0],
      [fw, fh, 0.006, 0, fh / 2, -0.008],
    ];
    const geos = parts.map(([w, h, d, x, y, z]) => new THREE.BoxGeometry(w, h, d).translate(x, y, z));
    const merged = mergeBoxes(THREE, geos);
    const frameMat = new THREE.MeshStandardMaterial({ color: '#3b2616', roughness: 0.6 });
    const frame = new THREE.Mesh(merged, frameMat);
    frame.name = 'event:calligraphy-frame';
    // 紙（テクスチャ）
    const tex = new THREE.TextureLoader().load(C.texture, () => this.I.renderer && (this.I._needsRender = true), undefined, () => console.warn('[events] calligraphy texture failed to load'));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const paperMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92 });
    const paper = new THREE.Mesh(new THREE.PlaneGeometry(C.paperW, C.paperH).translate(0, C.frame + C.paperH / 2, 0.0035), paperMat);
    paper.name = 'event:calligraphy-paper';
    for (const m of [frame, paper]) {
      m.raycast = () => {};
      m.userData.decorative = true;
      tilt.add(m);
    }
    root.visible = false;
    parent?.add(root);
    return { root, frame, paper, tex, mats: [frameMat, paperMat], parent };
  }

  sync() {
    const mode = getJourneyResidentMode(this.vehicle);
    const states = Object.values(this.I.characters ?? {}).filter((c) => !c.unplaced && c.schedule).map((c) => c.schedule);
    this.state = eventState(this.vehicle, states, mode);
    if (this.state.calligraphy && !this.frame) this.frame = this._buildFrame();
    if (this.frame) this.frame.root.visible = this.state.calligraphy;
    const c = this.I.characters?.[BOUNCE.resident];
    if (this.state.bounce && c && !c.unplaced) {
      if (!this._bouncing || this._bouncing.c !== c) this._bouncing = { c, baseY: c.group.position.y, baseScaleY: c.group.scale.y };
      else this._bouncing.baseY = c.seat?.y ?? this._bouncing.baseY;
    } else this._stopBounce();
  }

  _stopBounce() {
    const b = this._bouncing;
    if (!b) return;
    b.c.group.position.y = b.c.seat?.y ?? b.baseY; // 置き場所の高さへ戻す（Room 2 へ戻ったら placeAt がその席の高さに置き直している）
    b.c.group.scale.y = b.baseScaleY;
    this._bouncing = null;
  }

  update(dt) {
    const key = `${this.I.placer?.minute}|${this.I.placer?.moves}|${journeyResidentModeVersion()}`;
    if (key !== this._key) {
      this._key = key;
      this.sync();
    }
    const b = this._bouncing;
    if (!b) return;
    if (b.c.group.parent && b.c.group.visible === false) return;
    this.t += Number.isFinite(dt) ? dt : 0;
    const o = bounceOffset(this.t);
    b.c.group.position.y = b.baseY + o.y;
    b.c.group.scale.y = b.baseScaleY * o.scaleY;
    this.maxBounceY = Math.max(this.maxBounceY, o.y);
    this.minBounceY = Math.min(this.minBounceY, o.y);
  }

  snapshot() {
    const b = this._bouncing;
    return {
      ...this.state,
      bouncing: !!b,
      monkeyY: b ? +b.c.group.position.y.toFixed(3) : null,
      baseY: b ? b.baseY : null,
      frameVisible: !!this.frame?.root.visible,
      frameBuilt: !!this.frame,
      frameWorld: this.frame ? (() => { const v = new this.THREE.Vector3(); this.frame.paper.getWorldPosition(v); return [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)]; })() : null,
      maxBounceY: this.maxBounceY,
    };
  }

  dispose() {
    this._stopBounce();
    if (this.frame) {
      this.frame.root.parent?.remove(this.frame.root);
      this.frame.frame.geometry.dispose();
      this.frame.paper.geometry.dispose();
      this.frame.mats.forEach((m) => m.dispose());
      this.frame.tex.dispose();
      this.frame = null;
    }
  }
}

/** BoxGeometry（非 index 化）を 1 つに結合（addons を使わない小さな版） */
function mergeBoxes(THREE, geos) {
  const pos = [];
  const nor = [];
  for (const g of geos) {
    const n = g.toNonIndexed();
    pos.push(...n.attributes.position.array);
    nor.push(...n.attributes.normal.array);
    g.dispose();
    n.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.computeBoundingSphere();
  return out;
}
