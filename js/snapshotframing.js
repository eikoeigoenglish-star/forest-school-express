/**
 * snapshotframing.js — 【Snapshot Mode】景観ペインの中央に列車・船を見せる screen-space framing
 * ---------------------------------------------------------------------------
 * Snapshot Mode では画面の半分を Snapshot Information Pane が覆う（PC = 右半分、portrait = 上半分）。
 * 車両を「画面全体の中央」ではなく「残りの景観ペインの中央」に見せるため、
 * カメラの投影だけを平行移動する（THREE.PerspectiveCamera.setViewOffset = off-axis projection）。
 *
 *   ・車両の world 座標・route 上の位置・journey distance・MAP 上の位置は一切変えない
 *   ・カメラの位置・向き（追跡カメラ）も変えない。描画する窓を横 / 縦にずらすだけ
 *   ・renderer / canvas は同じものを使う（二重生成しない）。projectionMatrix の scale（elements[0], [5]）は不変
 *   ・ラベル・車両の札・乗車の当たり判定は camera.project を使うので、描画とずれない
 *
 * layout
 *   'side'  … 横長（orientation: landscape）。景観ペイン = 左半分 [0, W/2] × [0, H]
 *   'stack' … 縦長（orientation: portrait）。 景観ペイン = 下半分 [0, W] × [H/2, H]
 * 判定は CSS と同じ media query（(orientation: portrait)）。独自の breakpoint は作らない。
 */

export const SNAPSHOT_LAYOUTS = Object.freeze({ SIDE: 'side', STACK: 'stack' });

/** CSS の @media (orientation: portrait) と同じ判定（height >= width で portrait） */
export function snapshotLayoutFor(vw, vh) {
  return vh >= vw ? SNAPSHOT_LAYOUTS.STACK : SNAPSHOT_LAYOUTS.SIDE;
}

/** 景観ペイン（Snapshot Pane を除いた側）の矩形 [px] */
export function sceneryPaneRect(layout, vw, vh) {
  if (layout === SNAPSHOT_LAYOUTS.STACK) return { x: 0, y: vh / 2, w: vw, h: vh / 2 };
  return { x: 0, y: 0, w: vw / 2, h: vh };
}

/** Snapshot Information Pane の矩形 [px] */
export function snapshotPaneRect(layout, vw, vh) {
  if (layout === SNAPSHOT_LAYOUTS.STACK) return { x: 0, y: 0, w: vw, h: vh / 2 };
  return { x: vw / 2, y: 0, w: vw / 2, h: vh };
}

/**
 * 車両を置きたい画面上の点 [px]。横は景観ペインの中央、縦はペインの中央より少し下（地平線と景色が入るように）
 *   side  : (W/4, 0.56H)
 *   stack : (W/2, H/2 + 0.56 × H/2)
 */
export const SNAPSHOT_VERTICAL_BIAS = 0.56;
export function snapshotTargetPoint(layout, vw, vh) {
  const r = sceneryPaneRect(layout, vw, vh);
  return { x: r.x + r.w / 2, y: r.y + r.h * SNAPSHOT_VERTICAL_BIAS };
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/**
 * setViewOffset に渡す窓のずらし量 [px]。
 *   v（車両の、ずらす前の画面座標）が分かれば、車両が target に来るだけずらす（画面の ±50% まで）。
 *   分からない（読み込み前・画面の後ろ）なら「画面中央 → target」の固定のずらし。
 *   窓を +ox ずらすと、画面上の内容は −ox 動く（ずらす前の x の点が x − ox に描かれる）。
 * @param {{ x:number, y:number, behind?:boolean } | null} v
 * @returns {{ ox:number, oy:number }}
 */
export function snapshotViewOffset(layout, vw, vh, v) {
  const t = snapshotTargetPoint(layout, vw, vh);
  const ok = v && !v.behind && Number.isFinite(v.x) && Number.isFinite(v.y);
  const sx = ok ? v.x : vw / 2;
  const sy = ok ? v.y : vh / 2;
  return { ox: clamp(sx - t.x, -vw / 2, vw / 2), oy: clamp(sy - t.y, -vh / 2, vh / 2) };
}

/**
 * 毎フレームのずらし（入る・出るときは滑らかに。完全に出たら clearViewOffset して以後は何もしない）
 */
export class SnapshotFraming {
  /** @param {import('three').PerspectiveCamera} camera */
  constructor(camera) {
    this.camera = camera;
    this.active = false;
    this.ox = 0;
    this.oy = 0;
    this.weight = 0; // 0 = 通常の投影、1 = Snapshot の投影
    this._applied = false;
  }

  setActive(on) {
    this.active = !!on;
  }

  /** 通常の投影へ戻す（boarding など、すぐに戻したいとき） */
  reset() {
    this.active = false;
    this.weight = 0;
    this.ox = 0;
    this.oy = 0;
    if (this._applied) this.camera.clearViewOffset();
    this._applied = false;
  }

  /**
   * @param {(cam)=>({x:number,y:number,behind?:boolean}|null)} projectVehicle ずらす前の投影での車両の画面座標
   * @param {string} layout @param {number} vw @param {number} vh @param {number} dt
   */
  update(projectVehicle, layout, vw, vh, dt) {
    const cam = this.camera;
    const goal = this.active ? 1 : 0;
    if (!this.active && this.weight === 0) {
      if (this._applied) {
        cam.clearViewOffset();
        this._applied = false;
      }
      return;
    }
    // ずらす前の投影で車両の位置を測る
    if (this._applied) cam.clearViewOffset();
    this._applied = false;
    const v = this.active ? projectVehicle(cam) : null;
    const k = 1 - Math.exp(-(dt || 0.016) * 7);
    this.weight += (goal - this.weight) * k;
    if (Math.abs(goal - this.weight) < 0.002) this.weight = goal;
    if (this.active) {
      const o = snapshotViewOffset(layout, vw, vh, v);
      // 追跡カメラの揺れを拾いすぎないよう、ずらし量もなめらかに
      const first = !this._init;
      this.ox = first ? o.ox : this.ox + (o.ox - this.ox) * k;
      this.oy = first ? o.oy : this.oy + (o.oy - this.oy) * k;
      this._init = true;
    }
    if (this.weight === 0) {
      this._init = false;
      return;
    }
    const ox = this.ox * this.weight;
    const oy = this.oy * this.weight;
    if (!Number.isFinite(ox) || !Number.isFinite(oy)) return;
    cam.setViewOffset(vw, vh, ox, oy, vw, vh);
    this._applied = true;
  }
}
