/**
 * interior/residentplacement.js — 【Phase 4A】住人の schedule location → 実際の区画（zone）・置き場所（placement）
 * ---------------------------------------------------------------------------
 * 居場所の判定元は Phase 2.5 の resolver（getAllResidentStates / getResidentState）だけ。ここでは時刻表を持たない。
 *
 *   schedule location ──LOCATION_ZONES──▶ zone（室内の区画 ID）──▶ RoomCharacter.roomId（Phase 3 の culling・mixer 停止の判定元）
 *                     ──RESIDENT_PLACEMENTS──▶ 置き場所 { x, y, z, facing }（RoomCharacter.placeAt）
 *
 * 置き場所の種類
 *   Room（個室・船室）… 'home'：その住人の既存の席（characters.js / shipcharacters.js の seat。v12〜v17 で家具に合わせて決めた位置）。
 *                       住人が schedule で訪れる Room は必ず自分の部屋（TSV で確認。validateResidentPlacements が全分で検証）
 *   公共エリア         … 住人ごとに固定の slot（乱数なし。毎回同じ場所）。座標は既存の家具の定義から取った：
 *                         列車 Dining & Lounge … lounge.js の LOUNGE_SEATS（食卓の椅子 6・窓辺のアームチェア 4）と床
 *                         列車 View Room       … viewroom.js の sofa(-10.6, 1.95, len 1.9)・armchair(-12.35, 0.78 / 3.5)
 *                         船 Dining & Lounge   … shipbuild.js の table4(8.3 / 12.6, 2.05) の椅子・armchair(10.65, 5.65 / 7.05)・sofa(13.25, 6.35, len 1.9)
 *                         船 View Room         … shipbuild.js の sofa(-8.2, 2.2, len 2.1)・armchair(-9.55, 0.95 / BEAM-0.95)
 *                         船 Aft Observation Deck … shipbuild.js の deckBench(15.75, 1.7 / BEAM-1.7, len 1.8) と甲板の床
 *                         列車 Corridor        … layout.js の CORRIDOR（z 3.1〜4.3）の左舷の壁ぎわ。扉（DOOR.rx0〜rx1）の前は避ける
 *                       座面の高さ：食卓の椅子 0.52（革の上面）、アームチェア・ソファー 0.49、甲板のベンチ 0.47、床 0。
 *                       リンさんは座った姿勢（ひざ掛け）のモデルなので、いつも高さ 0.5 前後の椅子に置く（床には置かない）。
 *                       仔馬（Dさん）は伏せた姿勢（体長約 1.16 m）なので、家具の当たり判定に掛からない床に置く。
 *   同じ slot を 2 人が共有するのは「同じ時刻にその場所へ一緒にいることが無い」組み合わせだけ（validateResidentPlacements で全分検証）。
 *
 * three.js・DOM に依存しない（Node の単体テストから読める）。3D への反映は ResidentPlacer（室内 1 つに 1 個）。
 */
import { getScheduleTime, formatMinutes, MINUTES_PER_DAY } from '../scheduleclock.js';
import { getAllResidentStates, getResidentState, getVehicleLocations, RESIDENT_IDS, RESIDENT_INFO } from '../residentschedule.js';
import { LOUNGE_BAY } from './layout.js'; // 【Phase A】列車 Dining & Lounge の延長（three.js に依存しない定数だけ）

const BEAM = 8.14; // shiplayout.js の BEAM（船の右舷の外壁の内面〜左舷の外壁の内面）

/** schedule location → 室内の区画 ID（train.js / ship.js の zones の id） */
export const LOCATION_ZONES = Object.freeze({
  train: Object.freeze({
    Room1: 'room1',
    Room2: 'room2',
    Room3: 'room3',
    Corridor: 'corridor',
    'View Room': 'viewroom',
    'Dining & Lounge': 'lounge',
  }),
  ship: Object.freeze({
    Room1: 'room1',
    Room2: 'room2',
    Room3: 'room3',
    Room4: 'room4',
    'Aft Observation Deck': 'aft',
    'View Room': 'viewroom',
    'Dining & Lounge': 'lounge',
  }),
});

/** 住人の部屋（Phase 2.5 の確定値。既存の characters.js / shipcharacters.js の部屋と同じ） */
export const HOME_ROOMS = Object.freeze({
  train: Object.freeze({ rin: 'Room1', monkey: 'Room2', squirrel: 'Room2', duck: 'Room2', dog: 'Room2', cat: 'Room3', pony: 'Room3', tiger: 'Room3', rabbit: 'Room3' }),
  ship: Object.freeze({ rin: 'Room1', monkey: 'Room2', squirrel: 'Room2', dog: 'Room3', cat: 'Room3', rabbit: 'Room3', duck: 'Room4', pony: 'Room4', tiger: 'Room4' }),
});

/** QA 用の体の大きさ（床の上の半径 [m]）。仔馬は伏せた体長 1.16 m・幅 0.56 m の楕円を包む */
export const BODY_RADIUS = Object.freeze({ rin: 0.32, pony: 0.58, monkey: 0.2, squirrel: 0.18, duck: 0.2, dog: 0.22, cat: 0.18, tiger: 0.2, rabbit: 0.18 });

const P = (x, y, z, facing, slot, extra = {}) => Object.freeze({ x, y, z, facing, slot, ...extra });
const CHAIR = 0.52; // 食卓の椅子の座面（lounge.js diningChair：革の上面）
const ARM = 0.49; // アームチェア・ソファーの座面（lounge.js armchair / furniture.js sofa）
const DECK_BENCH = 0.47; // 甲板のベンチ（furniture.js deckBench）
const RIN_Y = 0.5; // リンさん：座面の高さは常に 0.5（ひざ掛け・脚の形を Room 1 のベンチで合わせてあるため）
const PI = Math.PI;
const HALF = Math.PI / 2;

/**
 * 公共エリアの置き場所（住人 ID → placement）。Room は 'home'（既存の席）なのでここには無い。
 * facing：正面の方位角（0 = -Z、+π/2 = -X、-π/2 = +X、π = +Z。characters.js と同じ）
 * slot：Debug 表示用の名前（同じ slot 名 = 同じ点。共有は同時にいない組み合わせだけ）
 */
const TRAIN_PUBLIC = {
  // Dining & Lounge（x 9.12〜24.72・z 0〜4.3）。
  //   【Phase A】ラウンジを最後部側へ 1 区画（LOUNGE_BAY = 3.6 m）延長し、大テーブルから後ろの家具をそのまま +LOUNGE_BAY 平行移動した。
  //   【Phase A】席は家具と一緒に x だけ +LOUNGE_BAY（y・z・向き・slot は v12〜Phase 4F と同じ）。
  //   最後部の丸テーブル（20.3 + BAY, 2.15）を挟む向かい合わせのアームチェア lounge-3 / lounge-4 が「会話の席」
  //   （12:30 リンさん・Cさん・Sさん、18:30 リンさん・Hさん）。食卓の 6 席・窓辺のアームチェアも使う。
  'Dining & Lounge': {
    rin: P(20.3 + LOUNGE_BAY, RIN_Y, 3.1, 0, 'lounge-4'), // 丸テーブル越しに lounge-3 を向く（膝の前 0.6 m にテーブルの縁）
    monkey: P(20.3 + LOUNGE_BAY, ARM, 1.2, PI, 'lounge-3'), // リンさんと向かい合う
    duck: P(20.3 + LOUNGE_BAY, ARM, 1.2, PI, 'lounge-3'), // Cさんと Hさんは同時に Dining にいない（18:30 はリンさんと向かい合う）
    squirrel: P(19.45 + LOUNGE_BAY, 0, 2.15, -HALF, 'floor-roundtable'), // 丸テーブルの横の床。2 人の間（テーブルの方）を向く
    dog: P(18.75 + LOUNGE_BAY, ARM, 0.85, HALF, 'lounge-2'), // 窓辺のアームチェア（ラウンジの方を向く）
    cat: P(12.35 + LOUNGE_BAY, CHAIR, 0.95, PI, 'dining-s1'), // 大テーブルの右舷側の椅子（テーブルを向く）
    tiger: P(13.4 + LOUNGE_BAY, CHAIR, 0.95, PI, 'dining-s2'),
    rabbit: P(17.15 + LOUNGE_BAY, ARM, 0.85, -HALF, 'lounge-1'), // 窓辺のアームチェアの先頭側（Y の lounge-2 と小卓を挟んで向かい合う）
    pony: P(15.9 + LOUNGE_BAY, 0, 2.4, HALF, 'floor-mid', { footprint: true }), // 大テーブルと窓辺の席の間の床（体は前後方向・頭は食卓の方）
  },
  // View Room（x -13.3〜-8.12・z 0〜4.3）。前面展望窓（-X）の方を向く
  'View Room': {
    rin: P(-12.35, RIN_Y, 0.78, HALF - 0.3, 'armchair-s'),
    rabbit: P(-12.35, ARM, 3.5, HALF + 0.3, 'armchair-p'),
    duck: P(-10.64, ARM, 1.3, HALF, 'sofa-1'),
    squirrel: P(-10.64, ARM, 1.95, HALF, 'sofa-2'),
    tiger: P(-10.64, ARM, 1.95, HALF, 'sofa-2'),
    monkey: P(-10.64, ARM, 1.95, HALF, 'sofa-2'),
    dog: P(-10.64, ARM, 2.6, HALF, 'sofa-3'),
    cat: P(-10.64, ARM, 2.6, HALF, 'sofa-3'),
    pony: P(-11.45, 0, 2.18, 0.25, 'floor-front', { footprint: true }), // アームチェアとソファーの間の床（体は窓と平行に近く）
  },
  // Corridor（x -8〜9・z 3.1〜4.3）。左舷の壁ぎわ（z 3.95）に、廊下の方向を向いて立ち止まっている。
  //   扉（Room1 x -4.17〜-3.27 / Room2 0.15〜1.05 / Room3 4.47〜5.37）・ラウンジの入口（x 9）の前は避ける
  Corridor: {
    tiger: P(-5.6, 0, 3.95, -HALF, 'corr-a'),
    squirrel: P(-2.4, 0, 3.95, HALF, 'corr-b'),
    cat: P(-1.2, 0, 3.95, -HALF, 'corr-c'),
    pony: P(2.75, 0, 3.98, HALF, 'corr-d', { footprint: true }), // Room2 と Room3 の扉の間。廊下の幅 1.2 m のうち 0.6 m を残す
    rabbit: P(6.6, 0, 3.95, HALF, 'corr-e'),
    dog: P(7.7, 0, 3.95, HALF, 'corr-f'),
    // 【schedule 改定】C（11:00–12:00）・H（20:00–21:00）の散歩。Corridor は同時に最大 1 人なので、既存の slot を共有（新しい座標は作らない）
    monkey: P(-2.4, 0, 3.95, HALF, 'corr-b'),
    duck: P(-1.2, 0, 3.95, -HALF, 'corr-c'),
  },
};

const SHIP_PUBLIC = {
  // Dining & Lounge（x 6.72〜14.6・z 0〜8.14）。左舷側のラウンジ（アームチェア 2・コーヒーテーブル・ソファー）が会話の席
  'Dining & Lounge': {
    rin: P(10.65, RIN_Y, 5.65, -HALF, 'armchair-1'), // コーヒーテーブル越しにソファーを向く
    duck: P(10.65, ARM, 7.05, -HALF, 'armchair-2'), // 18:30 はリンさんの隣
    monkey: P(13.21, ARM, 5.9, HALF, 'sofa-1'), // 12:30 はリンさんと向かい合う
    squirrel: P(13.21, ARM, 6.8, HALF, 'sofa-2'),
    dog: P(7.98, CHAIR, 1.3, PI, 'table1-s1'), // 船首側の食卓の椅子
    cat: P(8.62, CHAIR, 1.3, PI, 'table1-s2'),
    tiger: P(7.98, CHAIR, 2.8, 0, 'table1-p1'),
    rabbit: P(8.62, CHAIR, 2.8, 0, 'table1-p2'),
    pony: P(14.15, 0, 2.0, PI, 'floor-aft', { footprint: true }), // 船尾側の食卓と後ろの壁の間の床（体は左右方向）
  },
  // View Room（x -10.6〜-5.37・z 0〜8.14）。船首の展望窓（-X）の方を向く
  'View Room': {
    rin: P(-9.55, RIN_Y, 0.95, HALF - 0.35, 'armchair-s'),
    rabbit: P(-9.55, ARM, BEAM - 0.95, HALF + 0.35, 'armchair-p'),
    duck: P(-8.24, ARM, 1.6, HALF, 'sofa-s1'),
    squirrel: P(-8.24, ARM, 2.2, HALF, 'sofa-s2'),
    tiger: P(-8.24, ARM, 2.2, HALF, 'sofa-s2'),
    monkey: P(-8.24, ARM, 2.2, HALF, 'sofa-s2'),
    dog: P(-8.24, ARM, 2.8, HALF, 'sofa-s3'),
    cat: P(-8.24, ARM, 2.8, HALF, 'sofa-s3'),
    pony: P(-9.95, 0, 4.07, 0.25, 'floor-front', { footprint: true }), // 2 つのソファーの間・展望窓の手前の床
  },
  // Aft Observation Deck（屋外。x 14.72〜20.0）。ベンチは船尾（+X・航跡）の方を向く。手すり（z -1.4 / 9.6・x 19.95）から離す
  'Aft Observation Deck': {
    squirrel: P(15.77, DECK_BENCH, 1.2, -HALF, 'bench-s1'),
    cat: P(15.77, DECK_BENCH, 2.2, -HALF, 'bench-s2'),
    rabbit: P(15.77, DECK_BENCH, BEAM - 2.14, -HALF, 'bench-p1'),
    tiger: P(15.77, DECK_BENCH, BEAM - 1.14, -HALF, 'bench-p2'),
    dog: P(18.2, 0, 2.6, -HALF, 'deck-s'), // 甲板の床。船尾の航跡の方を向く
    pony: P(18.2, 0, 5.6, -HALF, 'deck-p', { footprint: true }),
    // 【schedule 改定】C（10:00–11:00）・H（20:00–21:00）の散歩。どちらもその時刻は Aft に 1 人なので、既存の slot を共有（新しい座標は作らない）
    monkey: P(15.77, DECK_BENCH, 1.2, -HALF, 'bench-s1'),
    duck: P(15.77, DECK_BENCH, BEAM - 2.14, -HALF, 'bench-p1'),
  },
};

/** vehicle → location → residentId → placement（Room は 'home'） */
export const RESIDENT_PLACEMENTS = Object.freeze({
  train: Object.freeze({
    ...Object.fromEntries(['Room1', 'Room2', 'Room3'].map((r) => [r, 'home'])),
    ...Object.fromEntries(Object.entries(TRAIN_PUBLIC).map(([k, v]) => [k, Object.freeze(v)])),
  }),
  ship: Object.freeze({
    ...Object.fromEntries(['Room1', 'Room2', 'Room3', 'Room4'].map((r) => [r, 'home'])),
    ...Object.fromEntries(Object.entries(SHIP_PUBLIC).map(([k, v]) => [k, Object.freeze(v)])),
  }),
});

const placementKey = (vehicle, location, residentId, slot) => `${vehicle}/${LOCATION_ZONES[vehicle]?.[location] ?? '?'}/${slot}/${RESIDENT_INFO[residentId]?.code ?? residentId}`;

/**
 * 住人の置き場所を引く。戻り値：
 *   { ok: true, zone, home: true, key }                         … 自分の部屋（既存の席）
 *   { ok: true, zone, home: false, placement: {x,y,z,facing,slot}, key }
 *   { ok: false, error: 'unknown-location' | 'missing-zone' | 'missing-placement' | 'not-home-room' }
 */
export function resolvePlacement(vehicle, residentId, location) {
  const zones = LOCATION_ZONES[vehicle];
  const table = RESIDENT_PLACEMENTS[vehicle];
  if (!zones || !table) return { ok: false, error: 'unknown-vehicle' };
  if (!getVehicleLocations(vehicle).includes(location)) return { ok: false, error: 'unknown-location' };
  const zone = zones[location];
  if (!zone) return { ok: false, error: 'missing-zone' };
  const entry = table[location];
  if (!entry) return { ok: false, error: 'missing-placement' };
  if (entry === 'home') {
    if (HOME_ROOMS[vehicle][residentId] !== location) return { ok: false, error: 'not-home-room' };
    return { ok: true, zone, home: true, key: placementKey(vehicle, location, residentId, 'home') };
  }
  const placement = entry[residentId];
  if (!placement) return { ok: false, error: 'missing-placement' };
  return { ok: true, zone, home: false, placement, key: placementKey(vehicle, location, residentId, placement.slot) };
}

/**
 * 【QA】1 つの乗り物について 1440 分 × 9 人の全数検証（Node でも実行できる）。
 *   unknownLocation / missingZone / missingPlacement / missingResident / notHomeRoom … 件数 0 が合格
 *   overlaps … 同じ時刻に同じ場所にいる 2 人の置き場所が近すぎる（中心間距離 < 体の半径の和。Room は既存の席なので対象外）
 */
export function validateResidentPlacements(vehicle) {
  const out = { vehicle, checked: 0, unknownLocation: [], missingZone: [], missingPlacement: [], missingResident: [], notHomeRoom: [], overlaps: [], locations: new Set(), combos: 0, minDistance: Infinity };
  const seenPair = new Set();
  for (let m = 0; m < MINUTES_PER_DAY; m++) {
    const states = getAllResidentStates(m, vehicle);
    for (const id of RESIDENT_IDS) {
      out.checked++;
      const s = states.find((x) => x.residentId === id);
      if (!s) {
        out.missingResident.push(`${id} ${formatMinutes(m)}`);
        continue;
      }
      out.locations.add(s.location);
      const r = resolvePlacement(vehicle, id, s.location);
      if (!r.ok) {
        const bucket = { 'unknown-location': 'unknownLocation', 'missing-zone': 'missingZone', 'missing-placement': 'missingPlacement', 'not-home-room': 'notHomeRoom' }[r.error] ?? 'missingPlacement';
        out[bucket].push(`${RESIDENT_INFO[id].name} ${formatMinutes(m)} ${s.location}`);
      }
    }
    // 同じ公共エリアに同時にいる住人どうしの距離
    const byLoc = {};
    for (const s of states) (byLoc[s.location] ??= []).push(s.residentId);
    for (const [loc, ids] of Object.entries(byLoc)) {
      if (RESIDENT_PLACEMENTS[vehicle][loc] === 'home') continue;
      for (let i = 0; i < ids.length; i++) {
        for (let j = i + 1; j < ids.length; j++) {
          const a = RESIDENT_PLACEMENTS[vehicle][loc]?.[ids[i]];
          const b = RESIDENT_PLACEMENTS[vehicle][loc]?.[ids[j]];
          if (!a || !b) continue;
          const d = Math.hypot(a.x - b.x, a.z - b.z);
          const key = `${loc}:${ids[i]}+${ids[j]}`;
          if (!seenPair.has(key)) {
            seenPair.add(key);
            out.combos++;
            out.minDistance = Math.min(out.minDistance, d);
          }
          if (d < BODY_RADIUS[ids[i]] + BODY_RADIUS[ids[j]]) out.overlaps.push(`${formatMinutes(m)} ${loc} ${ids[i]}+${ids[j]} ${d.toFixed(2)} m`);
        }
      }
    }
  }
  out.locations = [...out.locations];
  out.missingLocationDefs = getVehicleLocations(vehicle).filter((l) => !RESIDENT_PLACEMENTS[vehicle][l] || !LOCATION_ZONES[vehicle][l]);
  out.ok = !out.unknownLocation.length && !out.missingZone.length && !out.missingPlacement.length && !out.missingResident.length && !out.notHomeRoom.length && !out.overlaps.length && !out.missingLocationDefs.length;
  return out;
}

/* ---------------------------------------------------------------------- */
/* 3D への反映（室内 1 つに 1 個）                                          */
/* ---------------------------------------------------------------------- */
const warned = new Set();
const isDev = () => typeof location !== 'undefined' && /[?&]debug=1\b/.test(location.search ?? '');

/**
 * schedule の居場所を RoomCharacter へ反映する。
 *   sync(force) … 分が変わったとき・乗車・DHT.debug.setTime のときだけ呼ぶ（毎フレームは tick が「分」を比べるだけ）。
 *   住人ごとに前回の location を覚え、変わった住人だけ置き直す（同じ location なら dialogue の state だけ更新）。
 * interior 側に要るもの：kind・characters（id → RoomCharacter）・_placeResident(c, seat|null, zone|null, location|null)・_onResidentsPlaced()
 */
export class ResidentPlacer {
  constructor(interior) {
    this.interior = interior;
    this.vehicle = interior.kind;
    this.minute = -1;
    this.current = {}; // id → { location, zone, key, state }
    this.moves = 0; // QA：置き直した回数
  }

  /** 分が変わったときだけ sync（RoomAccess と同じ「分」を見る） */
  tick(minute = getScheduleTime().minutesOfDay) {
    if (minute === this.minute) return false;
    return this.sync(false, minute);
  }

  sync(force = false, minute = getScheduleTime().minutesOfDay) {
    if (!force && minute === this.minute) return false;
    this.minute = minute;
    const I = this.interior;
    let moved = false;
    for (const [id, c] of Object.entries(I.characters)) {
      const state = getResidentState(id, minute, this.vehicle);
      const prev = this.current[id];
      c.schedule = state; // 会話（state.dialogue）は同じ場所でも毎分更新
      if (!state) {
        this._fail(id, minute, 'no-state');
        if (prev?.zone !== null || force) {
          I._placeResident(c, null, null, null);
          moved = true;
        }
        this.current[id] = { location: null, zone: null, key: null, state: null };
        continue;
      }
      if (!force && prev && prev.location === state.location) {
        prev.state = state;
        continue;
      }
      const r = resolvePlacement(this.vehicle, id, state.location);
      if (!r.ok) {
        this._fail(id, minute, `${r.error}: ${state.location}`);
        I._placeResident(c, null, null, null); // 黙って Room1 などへ置かない。安全に非表示
        this.current[id] = { location: state.location, zone: null, key: null, state, error: r.error };
        moved = true;
        continue;
      }
      I._placeResident(c, r.home ? c.homeSeat : r.placement, r.zone, state.location); // 【Phase 4B】location も渡す（movement zone の判定）
      this.current[id] = { location: state.location, zone: r.zone, key: r.key, state };
      this.moves++;
      moved = true;
    }
    if (moved || force) I._onResidentsPlaced?.();
    return moved;
  }

  _fail(id, minute, why) {
    const k = `${this.vehicle}:${id}:${why}`;
    if (warned.has(k)) return;
    warned.add(k);
    const msg = `[residents] Phase 4A placement: ${this.vehicle} ${id} ${formatMinutes(minute)} ${why} → hidden`;
    if (isDev()) console.error(msg);
    else console.warn(msg);
  }

  /** Debug / QA：住人ごとの schedule location・実際の区画・置き場所 */
  snapshot() {
    const I = this.interior;
    return Object.entries(I.characters).map(([id, c]) => {
      const cur = this.current[id] ?? {};
      const p = c.group.position;
      const actualZone = c.unplaced ? null : I.zoneAt(p.x, p.z).id;
      return {
        id,
        code: RESIDENT_INFO[id]?.code ?? id,
        schedule: cur.location ?? null,
        expectedZone: cur.zone ?? null,
        roomId: c.unplaced ? null : c.roomId, // zone ownership（culling・mixer の判定元）
        actualZone, // モデルの位置から求めた区画
        placement: cur.key ?? null,
        pos: [+p.x.toFixed(3), +p.y.toFixed(3), +p.z.toFixed(3)],
        facing: +c.facing.toFixed(3),
        visible: c.group.visible,
        unplaced: !!c.unplaced,
        dialogue: c.schedule?.dialogue ?? null,
      };
    });
  }

  dispose() {
    this.current = {};
    this.minute = -1;
  }
}
