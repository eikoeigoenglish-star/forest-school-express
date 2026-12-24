/**
 * interior/residentmovement.js — 【Phase 4B】movement zone（列車 Corridor / 船 Aft Observation Deck）での waypoint 移動
 * ---------------------------------------------------------------------------
 *   schedule（resolver）→ location → Phase 4A placement → movement zone なら → 既存の walk clip があれば → 固定 waypoint を往復
 *
 * - 「歩くべきか・どこにいるべきか」は Phase 4A の ResidentPlacer が分の変化で決める（ここでは schedule を引かない）。
 *   ResidentPlacer が住人を置いたとき（_placeResident）に onPlaced(c, location) が呼ばれ、patrol を始める / やめる。
 * - 歩かせるのは、GLB に実在する walk clip（data/residentanimations.js：GLB の棚卸しから生成）がある住人だけ。
 *   無い住人は Phase 4A の置き場所で静止（stationary fallback）。滑る置物にはしない・新しいアニメーションは作らない。
 * - 経路は固定の折れ線（NavMesh・A* は使わない）。端で向きを変えて逆向きに戻る（ping-pong。teleport しない）。
 *   住人ごとに別の lane（route variant）と、決定論的な開始位置（Phase 4A の置き場所を経路へ投影した点）。乱数なし。
 *   【Phase 4C】経路は名前付きの route（列車 CORRIDOR 1 本・船 PORT / STARBOARD 2 本）。住人は ROUTE_ASSIGNMENT で route に割り当てる。
 *   7 人（C・S・H・Y・A・Sy・M）が歩く。1 本の route を同時に歩くのは 1 人（schedule で保証。万一重なれば後から来た方は静止）
 * - 進み方は描画の dt（schedule の時刻が ?time= で固定でも歩き続ける）。
 * - 毎フレーム動かすのは「見えている（zone が描かれている）・歩いている」住人だけ。見えない間は進み具合を保存して止める。
 * - 位置は住人の Group（placement root）へ。骨（root bone）は書き換えない。AnimationMixer の update は RoomCharacter.update の 1 か所だけ。
 * three.js に依存しない（Node の単体テストから読める）。
 */
import { RESIDENT_ANIMATIONS } from './data/residentanimations.js';

/** vehicle → movement zone の schedule location（この location の住人だけ歩く候補） */
export const MOVEMENT_LOCATIONS = Object.freeze({ train: 'Corridor', ship: 'Aft Observation Deck' });

/** 経路の床の高さ（列車の廊下・船の甲板とも y = 0）。Phase 4A の置き場所がベンチ（y 0.47）でも、歩くのは床の上 */
export const ROUTE_FLOOR_Y = Object.freeze({ train: 0, ship: 0 });

/**
 * 歩きの速さ（実ブラウザで測った値。tests/qa_phase4b_browser.py の part 0「stride」、【Phase 4C】tests/qa_phase4c_browser.py の part 0）
 *   stance … walk clip を timeScale 1 で 1 周再生し、接地している足（いちばん低い 1.5 cm 以内）が体に対して後ろへ動く速さ [m/s]（その住人の scale で）
 *   timeScale … 再生速度（1.2：既存の clip を少し速めに。極端な値は使わない）
 *   speed … 移動の速さ = stance × timeScale（足が床の上で滑らない速さ）
 * 【Phase 4C】walking resident は C・S・H・Y・A・Sy・M の 7 人。【PonyWalk】D（pony）を追加して 8 人
 *   C・H … 実 GLB の Walk を runtime scale で 128 コマ測り直した値（Phase 4B の仮の値からの更新）
 *   A・Sy・M … 各 Walk asset の REPORT（REPORT_{A,SY,M}_WALK_RETARGET.md）の推奨値。Phase 4C の runtime 計測でも同じ値
 */
export const WALK_TUNING = Object.freeze({
  squirrel: { timeScale: 1.2, stance: 0.112, speed: 0.134 }, // 後ろ足の Toes_L/R（二本足の小走り。前足は浮いている）
  dog: { timeScale: 1.2, stance: 0.178, speed: 0.213 }, // 後ろ足 0.207・前足 0.148 の平均（前後の歩幅が少し違う clip）
  monkey: { timeScale: 1.2, stance: 0.1686, speed: 0.202 }, // 【Phase 4C】二足歩行。Toes_L/R の接地 75 %・歩幅 0.101 m・1 周 1.0 s（手は床に着かない）
  duck: { timeScale: 1.2, stance: 0.1008, speed: 0.121 }, // 【Phase 4C】二足歩行。Toes_L/R の接地 84 %・歩幅 0.040 m・1 周 0.7 s
  cat: { timeScale: 1.2, stance: 0.131, speed: 0.157 }, // 【Phase 4C】hachiware_cat.glb（Y の Walk から retarget）。REPORT_A_WALK_RETARGET.md §22–23
  tiger: { timeScale: 1.2, stance: 0.156, speed: 0.187 }, // 【Phase 4C】baby_tiger.glb（同上）。REPORT_SY_WALK_RETARGET.md §19–20
  pony: { timeScale: 1.2, stance: 0.2998, speed: 0.36 }, // 【PonyWalk】kouma.glb（tools/build_pony_walk.py）。clip の接地の速さ 0.2712 × 表示倍率 0.9 / 0.8144
  rabbit: { timeScale: 1.2, stance: 0.0863, speed: 0.104 }, // 【Phase 4C】rabbit.glb（後脚は M 専用）。REPORT_M_WALK_RETARGET.md §27–28
});

/**
 * 【Phase 4C】固定 waypoint（[x, z]）の経路。経路は「名前付きの route」で、住人は ROUTE_ASSIGNMENT で route に割り当てる。
 *   列車 Corridor（x -8〜9・z 3.1〜4.3。同時に最大 1 人）… CORRIDOR の 1 本を時間で共有する
 *     Phase 4B の Y の lane（z 3.47）。各個室の扉（z 2.94〜3.2）と外側の壁（z 4.2〜）の間。
 *     西端 x -5.8（-6.54 から先は View Room へ抜ける通路・階段）、東端 x 8.0（ラウンジの扉 x 8.94）。
 *     7 人の体（runtime の walk の Box）で、扉・壁・家具に当たらないことを実ブラウザで確認（tests/qa_phase4c_browser.py）
 *   船 Aft Observation Deck（甲板 x 14.85〜19.93・z -1.48〜9.62。同時に最大 2 人）… PORT / STARBOARD の 2 本
 *     船首は -X なので、左舷（PORT）= +Z 側、右舷（STARBOARD）= -Z 側（ベンチ bench-p / bench-s と同じ）。
 *     どちらも U 字の ping-pong（P1 ⇄ P2 ⇄ P3 ⇄ P4 / S1 ⇄ S2 ⇄ S3 ⇄ S4）。甲板の中心線 z 4.07 をはさんで鏡像。
 *     経路・曲がり角・端点・折り返しの場所を共有しない。2 本の最短距離 2.74 m
 *     （同時に歩く A+M・S+M の walk の体の半径の和 + 余裕より大きい。値は REPORT_PHASE4C_SEVEN_WALKERS.md §12）。
 *     ベンチ（x 15.45〜16.05）から 0.85 m、手すり（z -1.48 / 9.62）から 0.88 m、船尾の手すり（x 19.93）から 1.03 m、係船柱・旗竿から 0.9 m 以上
 */
export const ROUTES = Object.freeze({
  train: Object.freeze({
    CORRIDOR: Object.freeze([[-5.8, 3.47], [-3.72, 3.47], [0.6, 3.47], [4.92, 3.47], [8.0, 3.47]]),
    // 【PonyWalk】D 専用。体が長い（約 0.95 m）ので、折り返す両端だけ廊下の中央（z 3.7）へ寄る。途中は z 3.5（外側に葉っぱが通れる幅を残す）
    CORRIDOR_D: Object.freeze([[-5.6, 3.7], [-4.8, 3.5], [0.6, 3.5], [7.0, 3.5], [7.8, 3.7]]),
  }),
  ship: Object.freeze({
    PORT: Object.freeze([[18.9, 8.74], [16.9, 8.74], [16.9, 5.44], [18.6, 5.44]]),
    STARBOARD: Object.freeze([[18.9, -0.6], [16.9, -0.6], [16.9, 2.7], [18.6, 2.7]]),
  }),
});

/**
 * 【Phase 4C】住人 → route（承認済み。schedule とは独立に固定）
 *   船：PORT = A・S・C・Sy / STARBOARD = M・Y・H。同時に歩くのは A+M（05:00–07:00）と S+M（16:00–17:00）だけで、どちらも別の route
 *   【PonyWalk】D（pony）：12:15–12:45 の散歩。列車 CORRIDOR_D・船 PORT（どちらもその時間は D だけ）。リンさんは割り当てなし（車内では歩かない）
 */
export const WALKING_RESIDENTS = Object.freeze(['monkey', 'squirrel', 'duck', 'dog', 'cat', 'tiger', 'rabbit', 'pony']); // 【PonyWalk】+ pony
export const ROUTE_ASSIGNMENT = Object.freeze({
  train: Object.freeze(Object.fromEntries(WALKING_RESIDENTS.map((id) => [id, id === 'pony' ? 'CORRIDOR_D' : 'CORRIDOR']))),
  ship: Object.freeze({ cat: 'PORT', squirrel: 'PORT', monkey: 'PORT', tiger: 'PORT', pony: 'PORT', rabbit: 'STARBOARD', dog: 'STARBOARD', duck: 'STARBOARD' }),
});

/** 住人ごとの経路（Phase 4B と同じ形：vehicle → residentId → waypoint）。ROUTES・ROUTE_ASSIGNMENT から作る（同じ配列を共有） */
export const MOVEMENT_ROUTES = Object.freeze(
  Object.fromEntries(Object.entries(ROUTE_ASSIGNMENT).map(([v, as]) => [v, Object.freeze(Object.fromEntries(Object.entries(as).map(([id, r]) => [id, ROUTES[v][r]])))])),
);

/** 住人の walk 可否（静的に決まる。Node の QA でも同じ関数） */
export function movementEligibility(vehicle, residentId) {
  const a = RESIDENT_ANIMATIONS[residentId];
  if (!a) return { eligible: false, reason: 'unknown resident', known: false };
  if (!a.walk) return { eligible: false, reason: 'no usable walk clip', known: true, clip: null };
  const routeId = ROUTE_ASSIGNMENT[vehicle]?.[residentId] ?? null;
  const route = routeId ? ROUTES[vehicle][routeId] : null;
  const tune = WALK_TUNING[residentId];
  if (!route) return { eligible: false, reason: 'walk clip but no route (not in this movement zone)', known: true, clip: a.walk };
  if (!tune) return { eligible: false, reason: 'walk clip but no speed tuning', known: true, clip: a.walk };
  return { eligible: true, reason: null, known: true, clip: a.walk, route, routeId, tune };
}

/* ---------------------------------------------------------------------- */
/* 折れ線の上の位置（ping-pong）                                            */
/* ---------------------------------------------------------------------- */
export function routeLength(pts) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return L;
}

/** 弧長 s（0〜L）の点・その区間の向き（+方向）・区間番号 */
export function pointAt(pts, s) {
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const [x0, z0] = pts[i - 1];
    const [x1, z1] = pts[i];
    const l = Math.hypot(x1 - x0, z1 - z0);
    if (s <= acc + l || i === pts.length - 1) {
      const t = l > 0 ? Math.min(1, Math.max(0, (s - acc) / l)) : 0;
      return { x: x0 + (x1 - x0) * t, z: z0 + (z1 - z0) * t, dx: (x1 - x0) / (l || 1), dz: (z1 - z0) / (l || 1), seg: i - 1 };
    }
    acc += l;
  }
  return { x: pts[0][0], z: pts[0][1], dx: 1, dz: 0, seg: 0 };
}

/** 点 (x, z) にいちばん近い経路上の弧長（Phase 4A の置き場所 → 経路の開始点） */
export function projectOnRoute(pts, x, z) {
  let best = { s: 0, d: Infinity };
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const [x0, z0] = pts[i - 1];
    const [x1, z1] = pts[i];
    const l = Math.hypot(x1 - x0, z1 - z0);
    const t = l > 0 ? Math.min(1, Math.max(0, ((x - x0) * (x1 - x0) + (z - z0) * (z1 - z0)) / (l * l))) : 0;
    const d = Math.hypot(x0 + (x1 - x0) * t - x, z0 + (z1 - z0) * t - z);
    if (d < best.d) best = { s: acc + t * l, d };
    acc += l;
  }
  return best.s;
}

/** 正面の方位角（characters.js と同じ：0 = -Z、+π/2 = -X） */
export const headingOf = (dx, dz) => Math.atan2(-dx, -dz);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * 【QA】経路を dt ずつ進めた軌跡（Node・ブラウザ共通の 1 ステップ）。state = { s, dir, turning }
 *   端に着いたら dir を反転し、向きが新しい進行方向へ十分そろうまでその場で向きを変える（turning）
 */
export function stepPatrol(state, pts, L, speed, dt, rotErr = 0) {
  if (state.turning) {
    if (Math.abs(rotErr) < 0.35) state.turning = false;
    return 0;
  }
  // 向きが進行方向とずれている間（曲がり角）は遅く進む（横滑りしない）
  const k = Math.max(0, Math.cos(Math.min(Math.PI / 2, Math.abs(rotErr))));
  let s = state.s + state.dir * speed * k * dt;
  if (s >= L) {
    s = L;
    state.dir = -1;
    state.turning = true;
  } else if (s <= 0) {
    s = 0;
    state.dir = 1;
    state.turning = true;
  }
  state.s = s;
  return k;
}

/* ---------------------------------------------------------------------- */
/* 室内 1 つに 1 個                                                         */
/* ---------------------------------------------------------------------- */
export class ResidentMover {
  /** interior：kind・characters・_layoutCharacter(c)（話しかける位置・当たり判定を席に合わせる） */
  constructor(interior) {
    this.interior = interior;
    this.vehicle = interior.kind;
    this.movementLocation = MOVEMENT_LOCATIONS[this.vehicle];
    this.patrols = new Map(); // id → patrol state（歩いている住人だけ）
    this.status = {}; // id → { movement: 'patrol' | 'stationary' | 'static', reason, clip }
    this.updateMs = 0; // QA：直近の update の時間（ms）
    this.updatedCount = 0; // QA：直近の update で動かした人数
    this._blocked = new Map(); // 【Phase 4C】id → location（route の交代待ち）
  }

  /** ResidentPlacer が住人を置いた（分の変化・乗車・setTime）。location は schedule location（未知なら null） */
  onPlaced(c, location, retry = false) {
    const id = c.id;
    this._blocked.delete(id);
    const inZone = location != null && location === this.movementLocation;
    if (!inZone) {
      this._stop(c);
      this.status[id] = { movement: 'static', reason: null, clip: c.currentClip };
      return;
    }
    const el = movementEligibility(this.vehicle, id);
    if (!el.eligible) {
      this._stop(c);
      this.status[id] = { movement: 'stationary', reason: el.reason, clip: c.currentClip };
      return;
    }
    if (c.isPlaceholder || !c.anim) {
      // GLB の読み込み前：Phase 4A の置き場所で待つ（読み込み後に onModelLoaded で patrol を始める）
      this._stop(c);
      this.status[id] = { movement: 'pending', reason: 'model loading', clip: null };
      this._pending = true;
      return;
    }
    if (!c.prepareWalk(el.clip, el.tune.timeScale)) {
      this._stop(c);
      this.status[id] = { movement: 'stationary', reason: `walk clip "${el.clip}" not found at runtime`, clip: c.currentClip };
      console.warn(`[residents] Phase 4B: ${this.vehicle} ${id} walk clip ${el.clip} missing → stationary`);
      return;
    }
    // 【Phase 4C】1 本の route を同時に歩くのは 1 人だけ（承認済みの schedule では起きない）。
    //   ResidentPlacer は住人を 1 人ずつ置き直すので、交代の分（例 10:59 → 11:00 の M → C）は前の住人がまだ route に残っていることがある。
    //   そのときは静止で待たせ、全員を置き終えた後（afterPlaced）にもう一度判定する。それでも重なれば後から来た方は静止のまま・警告
    const other = [...this.patrols.values()].find((q) => q.id !== id && q.routeId === el.routeId);
    if (other) {
      this._stop(c);
      this.status[id] = { movement: 'stationary', reason: `route ${el.routeId} occupied by ${other.id}`, clip: c.currentClip, route: el.routeId };
      this._blocked.set(id, location);
      if (retry) console.warn(`[residents] Phase 4C: ${this.vehicle} route ${el.routeId} already used by ${other.id} → ${id} stationary`);
      return;
    }
    // 同じ location に置き直されただけ（乗車し直し・patrol 中）なら、保存した進み具合の位置へ戻して続ける
    if (this.patrols.has(id)) {
      this._apply(c, this.patrols.get(id), true);
      c.setWalking(true, 0);
      c.moving = true;
      return;
    }
    const pts = el.route;
    const L = routeLength(pts);
    // 開始：Phase 4A の置き場所（c.seat）を経路へ投影した点。向き：経路の中央の方へ（決定論的）
    const s = projectOnRoute(pts, c.seat.x, c.seat.z);
    const p = { id, routeId: el.routeId, pts, L, speed: el.tune.speed, state: { s, dir: s < L / 2 ? 1 : -1, turning: false }, clip: el.clip, seg: 0, y: ROUTE_FLOOR_Y[this.vehicle] };
    this.patrols.set(id, p);
    this._apply(c, p, true);
    c.setWalking(true, 0); // schedule の境目は瞬間配置と同時なので、action も瞬間に切り替える
    c.moving = true;
    this.status[id] = { movement: 'patrol', reason: null, clip: el.clip, route: el.routeId };
  }

  /** 【Phase 4C】ResidentPlacer が全員を置き終えた（_onResidentsPlaced）：route の交代待ちの住人をもう一度判定する */
  afterPlaced() {
    if (!this._blocked.size) return;
    const list = [...this._blocked];
    this._blocked.clear();
    for (const [id, location] of list) {
      const c = this.interior.characters[id];
      if (c) this.onPlaced(c, location, true);
    }
  }

  /** GLB の読み込みが終わった住人（movement zone で待っていた住人の patrol を始める） */
  onModelLoaded(c) {
    if (this.status[c.id]?.movement === 'pending') this.onPlaced(c, this.movementLocation);
  }

  _stop(c) {
    if (!this.patrols.has(c.id) && !c.moving) return;
    this.patrols.delete(c.id);
    c.moving = false;
    c.setWalking?.(false, 0); // Phase 4A の置き場所へ瞬間に戻るのと同時に idle へ
  }

  /** 位置・向きを Group（placement root）へ。話しかける位置も一緒に */
  _apply(c, p, snap = false) {
    const q = pointAt(p.pts, p.state.s);
    const dir = p.state.dir;
    p.seg = q.seg;
    c.seat.x = q.x;
    c.seat.y = p.y;
    c.seat.z = q.z;
    c.group.position.set(q.x, p.y, q.z);
    c.facing = headingOf(q.dx * dir, q.dz * dir); // 向きの目標（実際の回転は train.js の既存の補間：damp 5）
    if (snap) c.group.rotation.y = c.facing;
    this.interior._layoutCharacter(c);
  }

  /** 毎フレーム：見えていて歩いている住人だけ（schedule は引かない） */
  update(dt) {
    if (!this.patrols.size) {
      this.updatedCount = 0;
      return;
    }
    const t0 = performance.now();
    let n = 0;
    for (const p of this.patrols.values()) {
      const c = this.interior.characters[p.id];
      if (!c.group.visible) continue; // culling 中は止める（進み具合 p.state は保存したまま）
      const err = wrap(c.facing - c.group.rotation.y);
      const k = stepPatrol(p.state, p.pts, p.L, p.speed, dt, err);
      // 歩きの再生速度：まっすぐ = 1、曲がり角・折り返しは少し遅く（0.55〜1。足の空回りを抑える）
      c.setWalkRate(0.55 + 0.45 * k);
      this._apply(c, p);
      n++;
    }
    this.updatedCount = n;
    this.updateMs = performance.now() - t0;
  }

  /** Debug / QA */
  snapshot() {
    const out = {};
    for (const [id, st] of Object.entries(this.status)) {
      const p = this.patrols.get(id);
      out[id] = {
        ...st,
        route: p ? p.routeId : st.route ?? null,
        waypoint: p ? (p.state.dir > 0 ? `${p.seg} → ${p.seg + 1}` : `${p.seg + 1} → ${p.seg}`) : null,
        s: p ? +p.state.s.toFixed(3) : null,
        dir: p?.state.dir ?? null,
        turning: p?.state.turning ?? null,
        speed: p ? p.speed : null,
        timeScale: p ? +(this.interior.characters[id].anim?.walk?.timeScale ?? 0).toFixed(3) : null,
      };
    }
    return out;
  }

  dispose() {
    for (const id of this.patrols.keys()) {
      const c = this.interior.characters[id];
      if (c) c.moving = false;
    }
    this.patrols.clear();
    this._blocked.clear();
    this.status = {};
  }
}
