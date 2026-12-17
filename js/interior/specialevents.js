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
 *   3. 【DemureBreaker】元日（2027-01-01・resident mode 'newyear'）のYさんの書き初め「脱淑入変」の額
 *      ・Yさん「書き初めしました。「脱淑入変」です。…」（calendarmode.js の元日専用セリフ。終日）と同じ間だけ表示
 *      ・列車 Room 2 の後方側のベンチ：Y（z 1.42・通路側）と H（z 0.42・窓側）の間（z 0.92）の座面に立てかける。
 *        2 人とも -X（部屋の中央）を向いて座るので、Y から見て右横・H から見て左横。窓側のクッション（z 0.92）の前
 *      ・紙面は media/calligraphy/datsushuku-nyuhen.jpg（2 列の縦書き：右列 脱・淑／左列 入・変。変の左に犬の肉球の朱印）
 *      ・元日の mode は列車だけ（船は absent）。日付の判定は calendarmode.js のまま（TIME SETTINGS の時刻では変わらない）
 *      ・collider・interaction・raycast なし（移動・カメラ・話しかけを妨げない）。元日以外は visible = false
 * three.js は import しない（THREE を受け取る）。判定（eventState）は three.js なしで Node のテストから呼べる。
 */
import { getJourneyResidentMode, journeyResidentModeVersion } from '../journeyresidents.js';
import { HOME_ROOMS, LOCATION_ZONES } from './residentplacement.js';

/** 跳ねる（Cさん・Room 1）。startMinutes = v5 の C の行の開始（20:15） */
export const BOUNCE = Object.freeze({ resident: 'monkey', location: 'Room1', start: 1215, end: 1230, height: 0.24, period: 0.62, squash: 0.9 });

/** 書道の額（Yさん）。行の開始 10:00–10:30・その住人の部屋にいるとき */
export const CALLIGRAPHY = Object.freeze({ resident: 'dog', start: 600, end: 630, texture: 'media/calligraphy/dohentai.png', paperW: 0.2, paperH: 0.4, frame: 0.022 });

/** 【DemureBreaker】元日の書き初めの額（Yさん・列車 Room 2）。紙 0.30 × 0.41 m（テクスチャ 768 × 1056 と同じ縦横比） */
export const KAKIZOME = Object.freeze({ resident: 'dog', partner: 'duck', mode: 'newyear', room: 'Room2', texture: 'media/calligraphy/datsushuku-nyuhen.jpg', paperW: 0.3, paperH: 0.4125, frame: 0.026 });
/** 【DemureBreaker】書き初めの額の置き場所（列車だけ）。Y（z 1.42）と H（z 0.42）の間の座面。額の幅 0.352 m → z 0.744〜1.096 */
export const KAKIZOME_SPOTS = Object.freeze({
  train: Object.freeze({ room: 'Room2', x: 1.6, y: 0.5, z: 0.92, yaw: -Math.PI / 2, lean: 0.3 }), // 正面 = -X（部屋の中央・扉の方から読める）
});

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
  const out = { bounce: false, calligraphy: false, kakizome: false };
  // 【DemureBreaker】元日：Y と H が自分の部屋（Room 2）で起きているとき（元日の mode は終日・列車だけ）
  if (mode === KAKIZOME.mode && KAKIZOME_SPOTS[vehicle]) {
    const at = (id) => (states ?? []).find((s) => s && s.residentId === id && !s.sleeping && s.location === KAKIZOME_SPOTS[vehicle].room);
    out.kakizome = !!(at(KAKIZOME.resident) && at(KAKIZOME.partner));
  }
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
    this.state = { bounce: false, calligraphy: false, kakizome: false };
    this.kakizome = null; // 【DemureBreaker】元日の書き初めの額（初めて要るときに作る）
    this._key = null;
    this._bouncing = null; // { c, baseY, baseScaleY }
    this.maxBounceY = 0; // QA：跳ねた最高の高さ（置き場所から）
    this.minBounceY = Infinity;
    this.frame = null;
  }

  _buildFrame(C = CALLIGRAPHY, spot = CALLIGRAPHY_SPOTS[this.vehicle], tag = 'calligraphy') { // 【DemureBreaker】書き初めの額も同じ作り（C・spot・名前だけ違う）
    const THREE = this.THREE;
    if (!spot) return null;
    const zone = LOCATION_ZONES[this.vehicle][spot.room];
    const parent = this.I.sections?.[zone] ?? this.I.scene;
    const root = new THREE.Group();
    root.name = `event:${tag}`;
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
    frame.name = `event:${tag}-frame`;
    // 紙（テクスチャ）
    const tex = new THREE.TextureLoader().load(C.texture, () => this.I.renderer && (this.I._needsRender = true), undefined, () => console.warn('[events] calligraphy texture failed to load'));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const paperMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92 });
    const paper = new THREE.Mesh(new THREE.PlaneGeometry(C.paperW, C.paperH).translate(0, C.frame + C.paperH / 2, 0.0035), paperMat);
    paper.name = `event:${tag}-paper`;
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
    if (this.state.kakizome && !this.kakizome) this.kakizome = this._buildFrame(KAKIZOME, KAKIZOME_SPOTS[this.vehicle], 'kakizome'); // 【DemureBreaker】
    if (this.kakizome) this.kakizome.root.visible = this.state.kakizome;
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
      kakizomeVisible: !!this.kakizome?.root.visible, // 【DemureBreaker】
      kakizomeBuilt: !!this.kakizome,
      kakizomeWorld: this.kakizome ? (() => { const v = new this.THREE.Vector3(); this.kakizome.paper.getWorldPosition(v); return [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)]; })() : null,
    };
  }

  dispose() {
    this._stopBounce();
    if (this.kakizome) { // 【DemureBreaker】
      this.kakizome.root.parent?.remove(this.kakizome.root);
      this.kakizome.frame.geometry.dispose();
      this.kakizome.paper.geometry.dispose();
      this.kakizome.mats.forEach((m) => m.dispose());
      this.kakizome.tex.dispose();
      this.kakizome = null;
    }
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
