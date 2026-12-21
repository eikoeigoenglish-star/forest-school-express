/**
 * interior/personalitems.js — 【Final:items】9 人の居室の私物（列車 9 か所・船 9 か所 = 18 か所）
 * ---------------------------------------------------------------------------
 * 表示：2027-01-02 以降（JST の暦日）常設。2026-12-31 以前は出さない。2027-01-01 は既存の元日イベント（specialevents.js の
 *   書き初めの額。列車 Room 2 のベンチに立てかけ）のまま。日付は main.js の applyJourney が Journey State の date
 *   （?date= ＞ GSS の today。どちらも JST の暦日）を setPersonalItemsDate で渡す。TIME SETTINGS（車内の時刻）では変わらない。
 *
 * 置き場所（人物の隣のもの）は「その人の席（homeSeat）の向き」を基準にした { right, forward }（m）で持つ。
 *   right > 0 = 本人から見て右、right < 0 = 本人から見て左（カメラから見た左右ではない）。
 *   向き facing：前 = (-sin f, -cos f)、右 = (cos f, -sin f)（characters.js の facing と同じ。0 = -Z = 車窓）
 *   席の位置・向きは characters.js / shipcharacters.js と同じ式（OWNER_SEATS。ブラウザ QA で c.homeSeat と一致を確認）
 * 家具（テーブル・ベッド・床・壁）の上のものは部屋の座標で持つ。y = 置く面の高さ（座面 0.5・ベッド 0.52・テーブル 0.76・床 0）
 *
 * 私物は住人に付いて動かない（部屋の section の子。住人が別の部屋へ行っても残る）。当たり判定・raycast なし
 * （移動・カメラ・話しかけを妨げない）。形は BoxGeometry などの軽い形と小さな CanvasTexture（文字）だけ（GLB・大きな画像は使わない）。
 * MeshStandardMaterial なので昼夜の照明の変化に合わせて明るさが変わる。
 * 判定と置き場所の計算は three.js なしで Node のテストから呼べる（PersonalItemsLayer だけが THREE を受け取る）。
 */
import { normalizeJourneyDate } from '../journeystate.js';
import { COMPARTMENTS, BENCH, TABLE, COMP } from './layout.js';
import { CABINS, CAB, cabinXZ, CABIN } from './shiplayout.js';
import { KAKIZOME } from './specialevents.js';

/** 常設を始める日（JST の暦日）。この日より前は出さない */
export const PERSONAL_ITEMS_FROM = '2027-01-02';

let currentDate = null;
let version = 0;

/** main.js から：Journey State の date（'YYYY-MM-DD'）。変わったら true */
export function setPersonalItemsDate(date) {
  const d = normalizeJourneyDate(date);
  if (d === currentDate) return false;
  currentDate = d;
  version++;
  return true;
}
export const personalItemsDate = () => currentDate;
export const personalItemsVersion = () => version;

/** その日に私物を出すか（日付が不明なら出さない） */
export function personalItemsVisible(date = currentDate) {
  const d = normalizeJourneyDate(date);
  return !!d && d >= PERSONAL_ITEMS_FROM;
}

/* ---------------------------------------------------------------------- */
/* 席（characters.js / shipcharacters.js と同じ式）                         */
/* ---------------------------------------------------------------------- */
const SEAT_Y = BENCH.seatTop;
const BED_TOP = 0.52;
const cx = (id) => COMPARTMENTS.find((c) => c.id === id).cx;
const cab = (id) => CABINS.find((c) => c.id === id);
const face = (x, y, z, tx, tz) => ({ x, y, z, facing: Math.atan2(-(tx - x), -(tz - z)) });
const trainSeat = (room, side, z) => ({ x: cx(room) + (side === 'L' ? -1.74 : 1.74), y: SEAT_Y, z, facing: side === 'L' ? -Math.PI / 2 : Math.PI / 2 });
const room3Seat = (side, z, lookZ) => face(cx('room3') + (side === 'L' ? -1.67 : 1.67), SEAT_Y, z, cx('room3'), lookZ);
const mid = (B, k = 0.5) => [(B.u0 + B.u1) / 2 + (k - 0.5) * (B.u1 - B.u0), (B.w0 + B.w1) / 2];
function onBed(room, [u, w], lu, lw) {
  const c = cab(room);
  const p = cabinXZ(c, u, w);
  const t = cabinXZ(c, lu, lw);
  return face(p.x, BED_TOP, p.z, t.x, t.z);
}

/** 左右の基準にする住人の席（本人の席だけ。私物はここからの相対位置） */
export const OWNER_SEATS = Object.freeze({
  train: Object.freeze({
    monkey: trainSeat('room2', 'L', 1.42),
    squirrel: trainSeat('room2', 'L', 0.42),
    cat: room3Seat('L', 0.45, 1.35),
    rabbit: room3Seat('R', 1.42, 1.25),
  }),
  ship: Object.freeze({
    cat: onBed('room3', mid(CAB.bedB, 0.62), 3.0, 1.4),
    rabbit: onBed('room3', mid(CAB.bedC), 2.0, 0.6),
  }),
});

/** 本人から見た { right, forward } → 部屋の座標 */
export function fromSeat(seat, right, forward = 0) {
  const f = seat.facing;
  return { x: seat.x + Math.cos(f) * right - Math.sin(f) * forward, z: seat.z - Math.sin(f) * right - Math.cos(f) * forward };
}

/** 本人から見た相対位置（right > 0 = 右）。QA・テスト用 */
export function relativeToSeat(seat, x, z) {
  const f = seat.facing;
  const dx = x - seat.x;
  const dz = z - seat.z;
  return { right: dx * Math.cos(f) - dz * Math.sin(f), forward: -dx * Math.sin(f) - dz * Math.cos(f) };
}

/* ---------------------------------------------------------------------- */
/* 私物の置き場所（18 か所）                                                */
/* ---------------------------------------------------------------------- */
const TW = COMP.hw - 0.045; // 列車：個室の端の壁（x = cx ± 2.1）の内側 0.045 m（額の裏板）
const SHIP_WALL_W = CABIN.depth - 0.03; // 船：廊下側の壁（w = 3.2）の内側
const ship = (room, u, w, y, yawLocal = 0) => {
  const c = cab(room);
  const p = cabinXZ(c, u, w);
  return { x: p.x, y, z: p.z, yaw: yawLocal };
};
/** 船の部屋の中を向く yaw（廊下側の壁に掛けるもの：正面 = 窓の方） */
const shipFacingWindow = (room) => (cab(room).side < 0 ? Math.PI : 0);

function nextTo(vehicle, owner, side, dist, forward = 0) {
  const seat = OWNER_SEATS[vehicle][owner];
  const p = fromSeat(seat, side === 'right' ? dist : -dist, forward);
  return { x: p.x, y: seat.y, z: p.z, yaw: seat.facing, side, owner, seat: { right: side === 'right' ? dist : -dist, forward } };
}

/**
 * 【Final:items】Hさんの本の題名は「詳説日本史」（2026-12-19 00:44 のご訂正。受領の配置表の「詳細日本史」から）
 * kind：books（積み上げた本）/ banana / acorns / textbook（表紙に文字の本。title）/ kakizome（書き初めの額・壁）/
 *       saunaHat / lei（花の輪と Hawaii のプレート・壁）/ carrot
 * place：家具の種類（説明・テスト用）。side：本人から見た左右（隣に置くものだけ）
 */
export const PERSONAL_ITEMS = Object.freeze({
  train: Object.freeze([
    // リンさん（Room 1）：先頭側のソファー（ベンチ）の窓側。廊下側（z 1.42）はSさんが訪ねて座る席なので空ける
    { id: 'train:rin', owner: 'rin', room: 'Room1', kind: 'books', place: 'sofa', x: cx('room1') - 1.8, y: SEAT_Y, z: 0.5, yaw: 0.25 },
    // Cさん（Room 2・先頭側のベンチの廊下側）：本人から見て左隣（窓側）
    { id: 'train:monkey', room: 'Room2', kind: 'banana', place: 'sofa', ...nextTo('train', 'monkey', 'left', 0.32) },
    // Sさん（Room 2・先頭側のベンチの窓側）：本人から見て右隣（廊下側）
    // 【GLBProps】ドングリの GLB（セット）を大きくしたので、座面の前寄りへ 0.12 m・右へ 0.31 m（旧：右 0.3 m）
    { id: 'train:squirrel', room: 'Room2', kind: 'acorns', place: 'sofa', ...nextTo('train', 'squirrel', 'right', 0.31, 0.12) },
    // Hさん（Room 2・後方側の窓側）：窓際のテーブルの H 側（ランタン z 0.28 の手前）
    { id: 'train:duck', owner: 'duck', room: 'Room2', kind: 'textbook', title: '詳説日本史', place: 'table', x: cx('room2') + 0.3, y: TABLE.top, z: 0.62, yaw: Math.PI / 2 },
    // Yさん（Room 2・後方側の廊下側）：Y の側（後方側 +X）の壁。額の絵（z 0.85〜1.6）と壁のランプ（z 2.48）の間
    { id: 'train:dog', owner: 'dog', room: 'Room2', kind: 'kakizome', place: 'wall', x: cx('room2') + TW, y: 1.55, z: 2.0, yaw: -Math.PI / 2 },
    // Aさん（Room 3・先頭側のソファーの窓側）：本人から見て左隣（窓側）
    { id: 'train:cat', room: 'Room3', kind: 'saunaHat', place: 'sofa', ...nextTo('train', 'cat', 'left', 0.3, 0.02) },
    // Dさん（Room 3）：本来座るはずだったソファー席（先頭側のソファーの廊下側。D は床の本棚の前に伏せる）
    { id: 'train:pony', owner: 'pony', room: 'Room3', kind: 'textbook', title: '宅建', place: 'sofa', x: cx('room3') - 1.74, y: SEAT_Y, z: 1.38, yaw: -Math.PI / 2 },
    // Syさん（Room 3・後方側の窓側）：Sy の側（後方側 +X）の壁
    { id: 'train:tiger', owner: 'tiger', room: 'Room3', kind: 'lei', place: 'wall', x: cx('room3') + TW, y: 1.62, z: 2.0, yaw: -Math.PI / 2 },
    // Mさん（Room 3・後方側の廊下側）：本人から見て右隣（窓側）。中央のクッション（z 0.92）の手前・座面の前寄り（クッションに埋めない）
    { id: 'train:rabbit', room: 'Room3', kind: 'carrot', place: 'sofa', ...nextTo('train', 'rabbit', 'right', 0.3, 0.1) },
  ]),
  ship: Object.freeze([
    // リンさん（Room 1）：床。廊下側の壁ぎわ（もとのベンチの場所・丸テーブルの奥）。扉 → 窓・バルコニーの通路（u 3.06〜3.9）から外れ、部屋から見える
    //   （旧案：船首側の角 u 0.28・w 2.98 はオフィスチェアの陰で見えなかった）
    { id: 'ship:rin', owner: 'rin', room: 'Room1', kind: 'books', place: 'floor', ...ship('room1', 1.75, 2.98, 0, 0.4) },
    // Cさん・Sさん（Room 2）：2 人掛けのソファー（ベンチ。背は廊下側の壁）。C のバナナは船首側、S のドングリは船尾側
    { id: 'ship:monkey', owner: 'monkey', room: 'Room2', kind: 'banana', place: 'sofa2', ...ship('room2', 2.28, CABIN.depth - 0.4, 0.5, Math.PI / 2) },
    { id: 'ship:squirrel', owner: 'squirrel', room: 'Room2', kind: 'acorns', place: 'sofa2', ...ship('room2', 2.76, CABIN.depth - 0.4, 0.5, 0) },
    // Hさん（Room 4・ベッド A）：自分のベッドの足元
    { id: 'ship:duck', owner: 'duck', room: 'Room4', kind: 'textbook', title: '詳説日本史', place: 'bed', ...ship('room4', 1.7, 0.68, BED_TOP, Math.PI / 2) },
    // Yさん（Room 3）：廊下側の壁（ベッド B の上の空いた壁。船首側の壁は額の絵 2 枚とランプ・窓側はガラス）
    { id: 'ship:dog', owner: 'dog', room: 'Room3', kind: 'kakizome', place: 'wall', ...ship('room3', 1.0, SHIP_WALL_W, 1.5, shipFacingWindow('room3')) },
    // Aさん（Room 3・ベッド B）：船室にソファーが無いので、自分のベッドの上の本人から見て左隣（2026-12-19 のご判断）
    { id: 'ship:cat', room: 'Room3', kind: 'saunaHat', place: 'bed', ...nextTo('ship', 'cat', 'left', 0.3) },
    // Dさん（Room 4・ベッド C に伏せる）：自分のベッドの上、顔の前（窓側の端）
    { id: 'ship:pony', owner: 'pony', room: 'Room4', kind: 'textbook', title: '宅建', place: 'bed', ...ship('room4', 2.76, 1.56, BED_TOP, 0) },
    // Syさん（Room 4・ベッド B）：廊下側の壁（自分のベッド B の上）
    { id: 'ship:tiger', owner: 'tiger', room: 'Room4', kind: 'lei', place: 'wall', ...ship('room4', 1.0, SHIP_WALL_W, 1.62, shipFacingWindow('room4')) },
    // Mさん（Room 3・ベッド C）：船室にソファーが無いので、自分のベッドの上の本人から見て右隣（2026-12-19 のご判断）
    { id: 'ship:rabbit', room: 'Room3', kind: 'carrot', place: 'bed', ...nextTo('ship', 'rabbit', 'right', 0.31) },
  ]),
});

/** 私物の持ち主（ID 1 つにつき 1 人。9 人 × 2 乗り物） */
export const ITEM_OWNERS = Object.freeze(['rin', 'monkey', 'squirrel', 'duck', 'dog', 'cat', 'pony', 'tiger', 'rabbit']);
export const ownerOf = (item) => item.owner ?? item.id.split(':')[1];

/** 私物の床の上の半径（QA の重なりの判定用。壁のものは床から離れているので null） */
// 【GLBProps】GLB の大きさに合わせた（旧：banana 0.11・acorns 0.08。バナナの房は持ち主の前後方向に寝かせるので横幅は小さい）
export const ITEM_RADIUS = Object.freeze({ books: 0.13, banana: 0.1, acorns: 0.14, textbook: 0.12, saunaHat: 0.1, carrot: 0.11, kakizome: null, lei: null });
/** 形の倍率（住人の大きさ 0.46〜0.58 m に対して見分けられる大きさ。バナナ約 20 cm・ドングリ約 5 cm・ニンジン約 17 cm） */
export const ITEM_SCALE = Object.freeze({ banana: 1.3, acorns: 1.6, carrot: 1.15 }); // 手作りの形（GLB を読めなかったとき）の倍率

/* ---------------------------------------------------------------------- */
/* 【GLBProps】GLB の小物（2026-12-19 受領）：バナナ・ドングリ・サウナハット・ニンジン                        */
/* ---------------------------------------------------------------------- */
// バナナの軸（GLB の座標。+X の端・少し上・奥）。3 本はここを中心に扇形に開く（房）
export const BANANA_STEM = Object.freeze([0.083, 0.03, -0.027]);
/** pivot を中心に Y 回りに ry 回したモデルの位置（Mesh の position）。dy・dz は追加のずれ */
function about(pivot, ry, dy = 0, dz = 0) {
  const [x, , z] = pivot;
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  return [x - (x * c + z * s), dy, z - (-x * s + z * c) + dz];
}
/** バナナ 3 本の房（軸をそろえて少しずつ開き、真ん中の 1 本を少し上に重ねる）。View Room の食事も同じ並べ方 */
export const BANANA_BUNCH = Object.freeze([
  Object.freeze({ p: about(BANANA_STEM, -0.3, 0, -0.012), r: [0, -0.3, 0.02] }),
  Object.freeze({ p: about(BANANA_STEM, 0, 0.02, 0), r: [-0.18, 0, 0] }),
  Object.freeze({ p: about(BANANA_STEM, 0.3, 0, 0.012), r: [0, 0.3, -0.02] }),
]);
/** ニンジン 3 本（2 本を少し開いて並べ、1 本をその上に重ねる。根は前・葉は後ろ） */
export const CARROT_BUNDLE = Object.freeze([
  Object.freeze({ p: [0, 0, -0.04], r: [0, 0.1, 0] }),
  Object.freeze({ p: [0.012, 0, 0.038], r: [0, -0.14, 0] }),
  Object.freeze({ p: [-0.01, 0.026, 0], r: [0.1, 0.03, 0] }),
]);
/**
 * kind → { model（propmodels.js の PROP_MODELS の key）, scale, yaw（GLB → 私物の向き）, pieces }
 *   GLB は +X が長さの向き（バナナの軸・ニンジンの葉が +X）。yaw π/2 で持ち主の前後方向（座面の奥行き）に寝かせる
 *   scale：通常のカメラ距離で見分けられる大きさ（住人 0.46〜0.58 m）。バナナ 1 本 17.6 cm・ニンジン 18 cm・ドングリのセット約 18 cm・ハットのつば 20 cm
 */
export const GLB_ITEMS = Object.freeze({
  banana: Object.freeze({ model: 'banana', scale: 1.0, yaw: Math.PI / 2, pieces: BANANA_BUNCH }),
  // ドングリ：通常のカメラ距離で殻斗（帽子）まで見えるよう 1.9 倍（実 1 個 約 5 cm・セット全体 約 25 cm。住人 S は 0.46 m）
  acorns: Object.freeze({ model: 'acorn', scale: 1.9, yaw: 0, pieces: [Object.freeze({})] }),
  saunaHat: Object.freeze({ model: 'saunaHat', scale: 0.66, yaw: 0, pieces: [Object.freeze({})] }),
  carrot: Object.freeze({ model: 'carrot', scale: 1.0, yaw: -Math.PI / 2, pieces: CARROT_BUNDLE }), // 根（オレンジ）を手前・葉を背もたれ側へ（葉が根を隠さない）
});

/* ---------------------------------------------------------------------- */
/* 3D（THREE を受け取る）                                                   */
/* ---------------------------------------------------------------------- */
const ZONE = { Room1: 'room1', Room2: 'room2', Room3: 'room3', Room4: 'room4' };

function textTexture(THREE, lines, { w = 256, h = 352, bg = '#7a2430', fg = '#f4e6c8', band = null, font = 'serif' } = {}) {
  const cv = globalThis.document?.createElement?.('canvas');
  if (!cv) return null;
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  if (band) {
    g.fillStyle = band;
    g.fillRect(0, h * 0.08, w, h * 0.05);
    g.fillRect(0, h * 0.87, w, h * 0.05);
  }
  g.fillStyle = fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const l of lines) {
    g.font = `${l.weight ?? 800} ${l.size}px ${l.font ?? font}`;
    g.fillText(l.text, w / 2, l.y * h, w * 0.9);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** 非 index の geometry を 1 つに（position・normal・color） */
function merge(THREE, geos) {
  const pos = [];
  const nor = [];
  const col = [];
  for (const { g, color } of geos) {
    const n = g.index ? g.toNonIndexed() : g;
    pos.push(...n.attributes.position.array);
    nor.push(...n.attributes.normal.array);
    const c = new THREE.Color(color);
    for (let i = 0; i < n.attributes.position.count; i++) col.push(c.r, c.g, c.b);
    g.dispose();
    if (n !== g) n.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}

/** 私物 1 つ分の Group（原点 = 置く面の上・正面 = +Z） */
export function buildItem(THREE, item, cache = {}) {
  const root = new THREE.Group();
  root.name = `personal:${item.id}`;
  const vmat = (o = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, ...o });
  const add = (mesh) => {
    mesh.raycast = () => {};
    mesh.userData.decorative = true;
    root.add(mesh);
    return mesh;
  };
  const tex = [];
  const k = item.kind;
  if (k === 'books') {
    // 積み上げた本 5 冊（下から大きい順。少しずつずらして回す）。知識欲
    const cols = [0x2f4f7a, 0x7a2d2d, 0x3e6b46, 0x6a5132, 0x5b3f78];
    const parts = [];
    let y = 0;
    cols.forEach((c, i) => {
      const w = 0.2 - i * 0.012;
      const d = 0.15 - i * 0.008;
      const t = 0.032 + (i % 2) * 0.008;
      const g = new THREE.BoxGeometry(w, t, d);
      g.rotateY((i % 2 ? 1 : -1) * 0.12 * i);
      g.translate((i % 3) * 0.006 - 0.006, y + t / 2, (i % 2) * 0.008);
      parts.push({ g, color: c });
      const p = new THREE.BoxGeometry(w - 0.012, t - 0.008, d + 0.002); // ページ（白）
      p.rotateY((i % 2 ? 1 : -1) * 0.12 * i);
      p.translate((i % 3) * 0.006 - 0.006 + 0.006, y + t / 2, (i % 2) * 0.008);
      parts.push({ g: p, color: 0xf1ead8 });
      y += t;
    });
    add(new THREE.Mesh(merge(THREE, parts), vmat({ roughness: 0.85 })));
  } else if (k === 'banana' || k === 'carrot') {
    if (k === 'banana') {
      // バナナ 3 本の房（弧を描く黄色い管・先の茶色・軸）
      const parts = [];
      for (let i = 0; i < 3; i++) {
        const a = (i - 1) * 0.32;
        const pts = [];
        for (let s = 0; s <= 10; s++) {
          const t = s / 10;
          pts.push(new THREE.Vector3(Math.sin(a) * t * 0.05, 0.018 + Math.sin(t * Math.PI) * 0.035, -0.07 + t * 0.15).applyAxisAngle(new THREE.Vector3(0, 1, 0), a * 0.6));
        }
        const curve = new THREE.CatmullRomCurve3(pts);
        const g = new THREE.TubeGeometry(curve, 12, 0.016, 7, false);
        g.translate(0, i === 1 ? 0.012 : 0, 0);
        parts.push({ g, color: 0xf2cf3a });
        const tip = new THREE.SphereGeometry(0.009, 6, 4);
        const e = pts[10];
        tip.translate(e.x, e.y + (i === 1 ? 0.012 : 0), e.z);
        parts.push({ g: tip, color: 0x3b2a14 });
      }
      const stem = new THREE.CylinderGeometry(0.012, 0.016, 0.04, 6);
      stem.rotateX(Math.PI / 2);
      stem.translate(0, 0.024, -0.085);
      parts.push({ g: stem, color: 0x8a7a2a });
      add(new THREE.Mesh(merge(THREE, parts), vmat({ roughness: 0.6 })));
    } else {
      // ニンジン（オレンジ色の根を横に寝かせる・緑の葉 3 枚）
      const parts = [];
      const root2 = new THREE.ConeGeometry(0.026, 0.15, 10);
      root2.rotateX(Math.PI / 2);
      root2.translate(0, 0.026, 0.02);
      parts.push({ g: root2, color: 0xe8741e });
      for (let i = 0; i < 3; i++) {
        const leaf = new THREE.ConeGeometry(0.012, 0.11, 5);
        leaf.rotateX(-Math.PI / 2 - 0.25);
        leaf.rotateY((i - 1) * 0.45);
        leaf.translate((i - 1) * 0.012, 0.035, -0.11);
        parts.push({ g: leaf, color: 0x3f9a3a });
      }
      add(new THREE.Mesh(merge(THREE, parts), vmat({ roughness: 0.7 })));
    }
  } else if (k === 'acorns') {
    // ドングリ 3 個（実：楕円の茶色・帽子：濃い茶色の半球と小さな柄）
    const parts = [];
    [[-0.035, 0.005, 0.2], [0.03, -0.012, -0.5], [0.002, 0.034, 1.1]].forEach(([x, z, r]) => {
      const body = new THREE.SphereGeometry(0.016, 10, 8);
      body.scale(1, 1.35, 1);
      body.translate(0, 0.02, 0);
      const cap = new THREE.SphereGeometry(0.0175, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
      cap.translate(0, 0.031, 0);
      const stem = new THREE.CylinderGeometry(0.002, 0.003, 0.012, 5);
      stem.translate(0, 0.053, 0);
      for (const [g, color] of [[body, 0xa0662c], [cap, 0x5a3d22], [stem, 0x4a3220]]) {
        g.rotateZ(Math.PI / 2); // 横に寝かせる
        g.translate(0.02, 0.0, 0);
        g.rotateY(r);
        g.translate(x, 0.016, z);
        parts.push({ g, color });
      }
    });
    add(new THREE.Mesh(merge(THREE, parts), vmat({ roughness: 0.55 })));
  } else if (k === 'textbook') {
    // 表紙に題名の本（上面 = 表紙。題名は本の正面（+Z 側）から読める向き）
    const W = 0.15;
    const D = 0.21;
    const T = 0.03;
    const bg = item.title === '宅建' ? '#1f4f8a' : '#7a2430';
    const t = textTexture(THREE, item.title === '宅建'
      ? [{ text: '宅建', size: 120, y: 0.42 }, { text: '合格テキスト', size: 30, y: 0.68, weight: 700 }]
      : [{ text: '詳説', size: 72, y: 0.3 }, { text: '日本史', size: 80, y: 0.55 }], { bg, band: '#d9b65c' });
    if (t) tex.push(t);
    const cover = new THREE.MeshStandardMaterial({ map: t ?? null, color: t ? 0xffffff : bg, roughness: 0.7 });
    const side = new THREE.MeshStandardMaterial({ color: 0xf1ead8, roughness: 0.9 });
    const back = new THREE.MeshStandardMaterial({ color: bg, roughness: 0.7 });
    // BoxGeometry の面の順：+X, -X, +Y（上）, -Y, +Z, -Z
    const g = new THREE.BoxGeometry(W, T, D);
    g.translate(0, T / 2, 0);
    const uv = g.attributes.uv; // 上面（+Y）：題名が +Z 側を下にして読める向き
    add(new THREE.Mesh(g, [side, back, cover, back, side, back]));
    void uv;
  } else if (k === 'saunaHat') {
    // サウナハット（フェルトの帽子：つば・丸い頭・てっぺんのつまみ）
    const profile = [[0, 0.0], [0.1, 0.0], [0.1, 0.008], [0.064, 0.014], [0.064, 0.05], [0.055, 0.082], [0.03, 0.1], [0.008, 0.106], [0.006, 0.12], [0, 0.122]].map(([x, y]) => new THREE.Vector2(x, y));
    const g = new THREE.LatheGeometry(profile, 18);
    g.computeVertexNormals();
    const felt = new THREE.MeshStandardMaterial({ color: 0xb9a58a, roughness: 0.95, side: THREE.DoubleSide });
    add(new THREE.Mesh(g, felt));
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0655, 0.0655, 0.012, 18, 1, true), new THREE.MeshStandardMaterial({ color: 0x5b7b4a, roughness: 0.8, side: THREE.DoubleSide }));
    band.position.y = 0.022;
    add(band);
  } else if (k === 'kakizome') {
    // Yさんの書き初め「脱淑入変」（元日の額と同じ素材・同じ寸法。壁に掛ける）
    const C = KAKIZOME;
    const fw = C.paperW + C.frame * 2;
    const fh = C.paperH + C.frame * 2;
    const parts = [
      [fw, C.frame, 0.018, 0, C.frame / 2, 0], [fw, C.frame, 0.018, 0, fh - C.frame / 2, 0],
      [C.frame, fh, 0.018, -fw / 2 + C.frame / 2, fh / 2, 0], [C.frame, fh, 0.018, fw / 2 - C.frame / 2, fh / 2, 0],
      [fw, fh, 0.006, 0, fh / 2, -0.008],
    ].map(([w, h, d, x, y, z]) => ({ g: new THREE.BoxGeometry(w, h, d).translate(x, y - fh / 2, z + 0.012), color: 0x3b2616 }));
    add(new THREE.Mesh(merge(THREE, parts), vmat({ roughness: 0.6 })));
    const t = cache.kakizomeTex ?? new THREE.TextureLoader().load(C.texture);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    tex.push(t);
    add(new THREE.Mesh(new THREE.PlaneGeometry(C.paperW, C.paperH).translate(0, C.frame + C.paperH / 2 - fh / 2, 0.0155), new THREE.MeshStandardMaterial({ map: t, roughness: 0.92 })));
  } else if (k === 'lei') {
    // ハワイのレイ（花の輪：ピンク・黄・白の小花を楕円に並べる）＋「Hawaii」のプレート＋壁のフック
    const parts = [];
    const n = 30;
    const palette = [0xff6fa8, 0xffd84a, 0xfff6f0, 0xff8a5c];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const f = new THREE.IcosahedronGeometry(0.019, 0);
      f.translate(Math.sin(a) * 0.12, -0.17 + Math.cos(a) * 0.16, 0.022);
      parts.push({ g: f, color: palette[i % palette.length] });
    }
    const hook = new THREE.CylinderGeometry(0.006, 0.006, 0.04, 6);
    hook.rotateX(Math.PI / 2);
    hook.translate(0, 0.0, 0.012);
    parts.push({ g: hook, color: 0xb08a3c });
    const plate = new THREE.BoxGeometry(0.15, 0.055, 0.01);
    plate.translate(0, -0.37, 0.014);
    parts.push({ g: plate, color: 0x6b4426 });
    add(new THREE.Mesh(merge(THREE, parts), vmat({ roughness: 0.65 })));
    const t = textTexture(THREE, [{ text: 'Hawaii', size: 50, y: 0.55, font: 'Georgia, serif', weight: 700 }], { w: 256, h: 96, bg: '#6b4426', fg: '#fbe7b8' });
    if (t) tex.push(t);
    if (t) add(new THREE.Mesh(new THREE.PlaneGeometry(0.135, 0.046).translate(0, -0.37, 0.0201), new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 })));
  }
  root.position.set(item.x, item.y, item.z);
  root.rotation.y = item.yaw ?? 0;
  const sc = ITEM_SCALE[k] ?? 1;
  root.scale.setScalar(sc);
  root.userData.decorative = true;
  root.userData.item = item.id;
  return { root, tex };
}

export class PersonalItemsLayer {
  constructor(interior, { THREE }) {
    this.I = interior;
    this.THREE = THREE;
    this.vehicle = interior.kind;
    this.items = PERSONAL_ITEMS[this.vehicle] ?? [];
    this.built = null; // [{ item, root, tex }]
    this.visible = false;
    this._ver = -1;
    this.builds = 0;
  }

  _build() {
    const THREE = this.THREE;
    this.built = this.items.map((item) => {
      const parent = this.I.sections?.[ZONE[item.room]] ?? this.I.scene;
      const glb = GLB_ITEMS[item.kind];
      if (!glb) {
        const { root, tex } = buildItem(THREE, item);
        parent?.add(root);
        return { item, root, tex, parent, model: 'procedural' };
      }
      // 【GLBProps】GLB の小物：読み込みが終わるまでは何も出さず、読めたら GLB・読めなかったら手作りの形（二重に出さない）
      const root = new THREE.Group();
      root.name = `personal:${item.id}`;
      root.position.set(item.x, item.y, item.z);
      root.rotation.y = item.yaw ?? 0;
      root.userData.decorative = true;
      root.userData.item = item.id;
      parent?.add(root);
      const b = { item, root, tex: [], parent, model: 'loading' };
      this._loadGlb(b, glb);
      return b;
    });
    this.builds++;
  }

  async _loadGlb(b, glb) {
    let model = null;
    try {
      const { loadPropModel, arrangeProp } = await import('./propmodels.js');
      model = await loadPropModel(glb.model);
      if (model && this.built?.includes(b)) b.root.add(arrangeProp(model, glb));
    } catch (e) {
      console.warn('[personal] GLB の小物を出せませんでした', e);
      model = null;
    }
    if (!this.built?.includes(b)) return; // 片付けた後
    if (!model) {
      const fb = buildItem(this.THREE, { ...b.item, x: 0, y: 0, z: 0, yaw: 0 });
      b.root.add(fb.root);
      b.tex.push(...fb.tex);
      b.model = 'fallback';
    } else b.model = 'glb';
    if (this.I) this.I._needsRender = true;
  }

  /** QA・テスト用：GLB の読み込みが終わるまで待つ */
  async ready() {
    for (let i = 0; i < 400 && this.built?.some((b) => b.model === 'loading'); i++) await new Promise((r) => setTimeout(r, 50));
    return (this.built ?? []).map((b) => [b.item.id, b.model]);
  }

  sync() {
    const on = personalItemsVisible();
    if (on && !this.built) this._build();
    if (this.built) for (const b of this.built) b.root.visible = on;
    this.visible = on;
  }

  update() {
    const v = personalItemsVersion();
    if (v === this._ver) return;
    this._ver = v;
    this.sync();
    if (this.I) this.I._needsRender = true;
  }

  snapshot() {
    const v = new this.THREE.Vector3();
    return {
      date: personalItemsDate(),
      visible: this.visible,
      builds: this.builds,
      count: this.built?.length ?? 0,
      meshes: this.built ? this.built.reduce((s, b) => { b.root.traverse((o) => { if (o.isMesh) s++; }); return s; }, 0) : 0,
      items: (this.built ?? []).map((b) => {
        b.root.getWorldPosition(v);
        return { id: b.item.id, kind: b.item.kind, room: b.item.room, owner: ownerOf(b.item), side: b.item.side ?? null, model: b.model, visible: b.root.visible && !!b.root.parent, parentVisible: b.parent?.visible ?? null, world: [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)] };
      }),
    };
  }

  dispose() {
    for (const b of this.built ?? []) {
      b.root.parent?.remove(b.root);
      b.root.traverse((o) => {
        if (!o.isMesh || o.userData.sharedProp) return; // 【GLBProps】共有の GLB は捨てない（列車・船・食事で使う）
        o.geometry.dispose();
        for (const m of [].concat(o.material)) m.dispose();
      });
      for (const t of b.tex) t.dispose();
    }
    this.built = null;
  }
}
