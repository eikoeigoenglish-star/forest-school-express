/**
 * interior/seasonalslots.js — 【Phase B】季節装飾スロット（Seasonal Decoration Slot）
 * ---------------------------------------------------------------------------
 * 列車・船の Dining & Lounge に 1 か所ずつ、将来の季節装飾（門松・鏡餅・雛飾り・桜・こいのぼり・七夕の笹・
 * ハロウィン・クリスマスツリーなど）を置く「固定の場所と大きさの上限」を定義する。
 * ここには日付・季節・装飾の種類の知識は無い（Phase C 以降の date → theme → 装飾 が、このスロットを使うだけ）。
 * Phase B では装飾も台座も置かない（通常時は空き床のまま。?debug=1 の確認用の箱だけ train.js にある）。
 *
 * 座標は layout.js / shiplayout.js と同じ約束（メートル。-X = 先頭・船首、z = 0 が右舷の内壁、+Z = 左舷、y = 0 が床）。
 *
 * 装飾側の約束（どの乗り物でも同じ。乗り物ごとに座標を書かない）
 *   - 装飾のローカル原点 = 足元の中心（床の上）。正面 = ローカル +Z（glTF の前向き）。
 *   - 置くときは object.position = slot.position、object.rotation.y = slot.rotationY（placeInSeasonalSlot）。
 *     これで装飾の正面は slot.facing（部屋の中・通路の方）を向く。
 *   - ローカルの外接箱が |x| ≤ width / 2・|z| ≤ depth / 2・0 ≤ y ≤ height に収まれば、家具・住人の席・料理・
 *     主な歩行ルート・窓枠・天井に当たらない（tests/seasonal_slots_phaseB.test.mjs・tests/qa_phaseB_slots_browser.py で確認）。
 *     width = ローカル X（左右）、depth = ローカル Z（前後）、height = 上。
 *   - 当たり判定（Collider）は装飾側が足す（Phase B ではスロットは何も塞がない）。
 *
 * 2 つのスロットは同じ外形（SEASONAL_SLOT_ENVELOPE = 幅 1.3 × 奥行 1.2 × 高さ 2.1 m）。1 つの装飾が列車・船の両方にそのまま入る。
 * three.js・DOM に依存しない（Node の単体テスト・将来の日付ロジックから読める）。
 */
import { LOUNGE, WALL } from './layout.js';
import { SLOUNGE, BEAM, SH } from './shiplayout.js';

/** 2 つのスロットに共通の外形（m）。高さ 2 m 前後の縦長のもの（ツリー・笹・門松）を想定 */
export const SEASONAL_SLOT_ENVELOPE = Object.freeze({ width: 1.3, depth: 1.2, height: 2.1 });

const E = SEASONAL_SLOT_ENVELOPE;
const slot = (o) =>
  Object.freeze({
    ...o,
    position: Object.freeze(o.position),
    facing: Object.freeze(o.facing),
    width: E.width,
    depth: E.depth,
    height: E.height,
    floorY: o.position.y,
  });

/**
 * vehicle → zone → slot
 *   列車：Dining & Lounge の右舷（Phase A で空けた床。ホログラムと大テーブルの間）。
 *         x = 右舷の 1 枚目（10.4〜12.8）と 2 枚目（13.8〜16.2）の窓の間（紋章バナーの柱）の中心 13.3。
 *         左右 12.65〜13.95 なので窓に掛かるのは両端の 0.15 m ずつだけ。z = 0.35〜1.55（右舷の窓枠・カーテン z ≤ 0.2 から 0.15 m 離す）。
 *         正面は +Z（部屋の中・入口から食卓への通路の方）→ rotationY = 0
 *   船  ：Dining & Lounge の船首側・左舷（サービスカウンターとアームチェアの間の空き床。左舷の窓 7.9〜9.9 の前）。
 *         x = 8.1〜9.4（カウンターの前面 7.38 から 0.72 m・アームチェアの背 10.25 から 0.85 m）、z = 6.6〜7.8
 *         （左舷の窓台 z ≥ 7.98・カーテン z ≥ 8.0 から 0.18 m 以上離す）。正面は -Z（部屋の中・入口からの通路の方）→ rotationY = π
 */
export const SEASONAL_DECORATION_SLOTS = Object.freeze({
  train: Object.freeze({
    lounge: slot({
      id: 'train-lounge',
      vehicle: 'train',
      zone: 'lounge',
      location: 'Dining & Lounge',
      side: 'starboard',
      position: { x: 13.3, y: 0, z: 0.95 },
      rotationY: 0,
      facing: { x: 0, z: 1 },
      ceilingY: 2.35, // 右舷の側壁の上端（LOUNGE.wallTop）。丸い天井はこれより高い
    }),
  }),
  ship: Object.freeze({
    lounge: slot({
      id: 'ship-lounge',
      vehicle: 'ship',
      zone: 'lounge',
      location: 'Dining & Lounge',
      side: 'port',
      position: { x: 8.75, y: 0, z: 7.2 },
      rotationY: Math.PI,
      facing: { x: 0, z: -1 },
      ceilingY: SH - 0.06, // 天井の梁の下面（2.64）
    }),
  }),
});

/** 区画の内側（スロットがはみ出さないことの検査用。three.js 不要） */
export const SEASONAL_SLOT_ROOMS = Object.freeze({
  train: Object.freeze({ lounge: Object.freeze({ x0: LOUNGE.x0, x1: LOUNGE.x1, z0: LOUNGE.z0, z1: LOUNGE.z1, wall: WALL }) }),
  ship: Object.freeze({ lounge: Object.freeze({ x0: SLOUNGE.x0, x1: SLOUNGE.x1, z0: 0, z1: BEAM, wall: 0.12 }) }),
});

/** スロット（無ければ null） */
export function getSeasonalDecorationSlot(vehicle, zone = 'lounge') {
  return SEASONAL_DECORATION_SLOTS[vehicle]?.[zone] ?? null;
}

/** すべてのスロット */
export function listSeasonalDecorationSlots() {
  return Object.values(SEASONAL_DECORATION_SLOTS).flatMap((v) => Object.values(v));
}

/** スロットの占有範囲（ワールド座標の軸平行な箱）。回転を考えた外接箱 */
export function seasonalSlotBox(s) {
  const c = Math.abs(Math.cos(s.rotationY));
  const n = Math.abs(Math.sin(s.rotationY));
  const hx = (s.width / 2) * c + (s.depth / 2) * n;
  const hz = (s.width / 2) * n + (s.depth / 2) * c;
  return { x0: s.position.x - hx, x1: s.position.x + hx, y0: s.floorY, y1: s.floorY + s.height, z0: s.position.z - hz, z1: s.position.z + hz };
}

/** 大きさ { width, depth, height }（装飾のローカルの外接箱）がスロットに収まるか */
export function fitsSeasonalSlot(s, size) {
  return !!s && !!size && size.width > 0 && size.depth > 0 && size.height > 0 && size.width <= s.width + 1e-9 && size.depth <= s.depth + 1e-9 && size.height <= s.height + 1e-9;
}

/** 装飾（three.js の Object3D など position.set / rotation.set を持つもの）をスロットに置く */
export function placeInSeasonalSlot(s, object) {
  object.position.set(s.position.x, s.floorY, s.position.z);
  object.rotation.set(0, s.rotationY, 0);
  return object;
}
