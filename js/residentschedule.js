/**
 * residentschedule.js — 住人スケジュールの状態判定（resolver）【Phase 2】→【Phase 2.5】列車・船の 2 系統
 * ---------------------------------------------------------------------------
 * 「今この時間、この乗り物では、誰がどこにいて、何を話し、その部屋は Lock か」を時刻と乗り物から解決する。3D には触れない。
 *   データ：interior/data/residentschedule.js（data/residents/*_train_* / *_ship_* の TSV から tools/build_resident_schedule.mjs で生成）
 *   時刻  ：Phase 1 の getScheduleTime()（scheduleclock.js）だけを使う。ここでは Date も URL も読まない
 *   乗り物：'train' | 'ship'（それ以外は null を返す。暗黙に列車扱いはしない）。
 *           省略したときだけ setVehicleProvider() で登録された「いまの乗り物」（main.js：室内なら boarding.kind、
 *           MAP なら既存の vehicles.plan.ship.active）を使う。決まらないときは null
 *   km    ：判定に使わない（将来「時間 × 累積 km」で分岐するときはここへ引数を足す）
 *
 *   const t = getScheduleTime();
 *   getResidentState('S', t.minutesOfDay, 'ship');         // 内部 ID 'squirrel'・コード 'S'・表示名 'Sさん' のどれでも可（'Sy' は別人）
 *   getAllResidentStates(t.minutesOfDay, 'train');         // 9 人（リンさん → C → S → H → Y → A → D → Sy → M）
 *   getResidentsInLocation('Room4', 510, 'ship');          // 船の Room4（列車に Room4 は無い → []）
 *   getRoomState('Room3', 510, 'train');                   // { roomId, vehicle, locked, occupants, sleepingOccupants, … }（Phase 3 の door / warp / culling 用）
 *
 * Room Lock（正式ルール。部屋単位）：その部屋に 1 人以上いて、全員 sleeping なら Lock。空室は Lock しない。
 *   state.locked は TSV の Lock 列（= その住人がいる部屋の Lock）。生成時と validateResidentSchedule() の両方で
 *   「部屋の住人から導いた Lock == TSV の Lock」を全 1440 分で検証している。
 *
 * state（凍結オブジェクト。同じ行なら毎回同じオブジェクト）:
 *   { vehicle, residentId, code, displayName, location, locked, sleeping, dialogue, note, startMinutes, endMinutes, span, row }
 *
 * 性能：乗り物ごとに初回利用時に 1 回だけ「住人 × 1440 分 → 行」の表を作る。以後の判定は表引きだけ。
 *   getAllResidentStates は乗り物ごとに直前の分の結果を使い回す（列車・船を毎フレーム評価しない）。
 */
import { getScheduleTime, inTimeRange, formatMinutes, MINUTES_PER_DAY } from './scheduleclock.js';
import { SCHEDULE_RESIDENTS, RESIDENT_SCHEDULES } from './interior/data/residentschedule.js';

/** 乗り物の種類 */
export const VEHICLE_TYPES = Object.freeze(Object.keys(RESIDENT_SCHEDULES));
/** 表示順の内部 ID（列車・船で共通） */
export const RESIDENT_IDS = Object.freeze(SCHEDULE_RESIDENTS.map((r) => r.id));
/** 内部 ID → { id, code, name } */
export const RESIDENT_INFO = Object.freeze(Object.fromEntries(SCHEDULE_RESIDENTS.map((r) => [r.id, Object.freeze({ ...r })])));
/** 乗り物ごとの生成元 TSV { file, sha256, rows } */
export const SCHEDULE_SOURCES = Object.freeze(Object.fromEntries(VEHICLE_TYPES.map((v) => [v, Object.freeze({ ...RESIDENT_SCHEDULES[v].source })])));

// 内部 ID・コード・表示名 → 内部 ID（完全一致のみ。'S' と 'Sy' を取り違えない）
const ALIAS = new Map();
for (const r of SCHEDULE_RESIDENTS) for (const k of [r.id, r.code, r.name]) ALIAS.set(k, r.id);

/** 'S' / 'squirrel' / 'Sさん' → 'squirrel'。未知なら null */
export function resolveResidentId(idOrCode) {
  return ALIAS.get(idOrCode) ?? null;
}

/* ---------------------------------------------------------------------- */
/* 乗り物の決定                                                            */
/* ---------------------------------------------------------------------- */
let vehicleProvider = null;
const warned = new Set();

/**
 * 「いまの乗り物」を返す関数を登録する（main.js）。戻り値 { vehicle: 'train'|'ship'|null, source: string }
 * resolver の関数で乗り物を省略したときだけ使う。
 */
export function setVehicleProvider(fn) {
  vehicleProvider = typeof fn === 'function' ? fn : null;
}

/** いまの乗り物 { vehicle, source }（未登録・未確定なら vehicle: null） */
export function getVehicleContext() {
  const c = vehicleProvider?.() ?? null;
  const vehicle = c && VEHICLE_TYPES.includes(c.vehicle) ? c.vehicle : null;
  return { vehicle, source: c?.source ?? 'none' };
}

/** 'train' / 'ship' ならそのまま、undefined なら「いまの乗り物」、それ以外は null（不正な値は 1 回だけ警告） */
export function resolveVehicle(vehicleType) {
  if (vehicleType === undefined) return getVehicleContext().vehicle;
  if (VEHICLE_TYPES.includes(vehicleType)) return vehicleType;
  const key = String(vehicleType);
  if (!warned.has(key)) {
    warned.add(key);
    console.warn(`[residents] unknown vehicleType ${JSON.stringify(vehicleType)} (expected ${VEHICLE_TYPES.join(' / ')})`);
  }
  return null;
}

/** 乗り物の部屋（Room Lock の対象）。不正なら [] */
export function getVehicleRooms(vehicleType) {
  const v = resolveVehicle(vehicleType);
  return v ? RESIDENT_SCHEDULES[v].rooms : [];
}

/** 乗り物の場所の語彙。不正なら [] */
export function getVehicleLocations(vehicleType) {
  const v = resolveVehicle(vehicleType);
  return v ? RESIDENT_SCHEDULES[v].locations : [];
}

/* ---------------------------------------------------------------------- */
/* 表の構築（乗り物ごとに初回 1 回）                                        */
/* ---------------------------------------------------------------------- */
const span = (a, b) => `${formatMinutes(a)}–${b === MINUTES_PER_DAY ? '24:00' : formatMinutes(b)}`;
const built = {};

function build(v) {
  if (built[v]) return built[v];
  const S = RESIDENT_SCHEDULES[v];
  const states = S.entries.map((e) => {
    const info = RESIDENT_INFO[e.id];
    return Object.freeze({
      vehicle: v,
      residentId: e.id,
      code: info.code,
      displayName: info.name,
      location: e.location,
      locked: e.locked,
      sleeping: e.sleeping,
      dialogue: e.dialogue,
      note: e.note,
      startMinutes: e.start,
      endMinutes: e.end,
      span: span(e.start, e.end),
      row: e.row,
    });
  });
  // 住人ごとの 1440 分の表（行の番号 + 1。0 = 該当なし）と、重なりの数
  const table = new Map();
  const errors = [];
  for (const id of RESIDENT_IDS) table.set(id, { idx: new Uint16Array(MINUTES_PER_DAY), hits: new Uint8Array(MINUTES_PER_DAY) }); // 【FullVoiceV5】v5 は 1 乗り物 377 行（> 255）なので行番号は Uint16（旧：Uint8Array）
  states.forEach((s, k) => {
    const t = table.get(s.residentId);
    for (let m = s.startMinutes; m < s.endMinutes; m++) {
      t.idx[m] = k + 1;
      t.hits[m]++;
    }
  });
  for (const id of RESIDENT_IDS) {
    const { hits } = table.get(id);
    for (let m = 0; m < MINUTES_PER_DAY; m++) {
      if (hits[m] !== 1) errors.push(`[${v}] ${RESIDENT_INFO[id].name} ${formatMinutes(m)}: ${hits[m]} entries`);
    }
  }
  if (errors.length) console.error('[residents] schedule coverage errors', errors.slice(0, 20));
  built[v] = { states, table, errors, cacheMinute: -1, cacheAll: null };
  return built[v];
}

const validMinute = (m) => Number.isInteger(m) && m >= 0 && m < MINUTES_PER_DAY;

/* ---------------------------------------------------------------------- */
/* 住人                                                                   */
/* ---------------------------------------------------------------------- */
/**
 * 住人 1 人の state。minutesOfDay を省略すると schedule clock のいまの分、vehicleType を省略すると「いまの乗り物」。
 * 未知の住人・不正な分・不正な乗り物は null（例外は出さない）。
 */
export function getResidentState(idOrCode, minutesOfDay = getScheduleTime().minutesOfDay, vehicleType = undefined) {
  const v = resolveVehicle(vehicleType);
  const id = resolveResidentId(idOrCode);
  if (!v || !id || !validMinute(minutesOfDay)) return null;
  const { states, table } = build(v);
  const k = table.get(id).idx[minutesOfDay];
  return k ? states[k - 1] : null;
}

/** 9 人全員の state（表示順の凍結配列）。乗り物ごとに、同じ分なら同じ配列を返す。不正なら空配列 */
export function getAllResidentStates(minutesOfDay = getScheduleTime().minutesOfDay, vehicleType = undefined) {
  const v = resolveVehicle(vehicleType);
  if (!v || !validMinute(minutesOfDay)) return Object.freeze([]);
  const b = build(v);
  if (minutesOfDay === b.cacheMinute && b.cacheAll) return b.cacheAll;
  b.cacheAll = Object.freeze(RESIDENT_IDS.map((id) => getResidentState(id, minutesOfDay, v)).filter(Boolean));
  b.cacheMinute = minutesOfDay;
  return b.cacheAll;
}

/** schedule clock のいまの時刻・いまの乗り物（または指定の乗り物）での 9 人の state */
export function getCurrentResidentStates(vehicleType = undefined) {
  return getAllResidentStates(getScheduleTime().minutesOfDay, vehicleType);
}

/** その場所にいる住人の state の配列（表示順）。例：getResidentsInLocation('Room4', 510, 'ship') */
export function getResidentsInLocation(location, minutesOfDay = getScheduleTime().minutesOfDay, vehicleType = undefined) {
  return getAllResidentStates(minutesOfDay, vehicleType).filter((s) => s.location === location);
}

/* ---------------------------------------------------------------------- */
/* 部屋・場所                                                              */
/* ---------------------------------------------------------------------- */
/**
 * 部屋の状態（Phase 3 の door lock・warp 無効化・culling 用）。その乗り物に無い部屋（列車の Room4 など）・不正な乗り物は null。
 *   locked            … 正式ルールで導いた Lock（1 人以上いて全員 sleeping）。空室は false
 *   tsvLocked         … その部屋にいる住人の TSV Lock 列（全員一致を検証済み。空室は false）
 *   occupants         … 内部 ID の配列（表示順）。sleepingOccupants … そのうち sleeping の ID
 */
export function getRoomState(roomId, minutesOfDay = getScheduleTime().minutesOfDay, vehicleType = undefined) {
  const v = resolveVehicle(vehicleType);
  if (!v || !RESIDENT_SCHEDULES[v].rooms.includes(roomId) || !validMinute(minutesOfDay)) return null;
  const residents = getResidentsInLocation(roomId, minutesOfDay, v);
  const occupants = residents.map((s) => s.residentId);
  const sleepingOccupants = residents.filter((s) => s.sleeping).map((s) => s.residentId);
  return Object.freeze({
    roomId,
    vehicle: v,
    minutesOfDay,
    locked: occupants.length > 0 && sleepingOccupants.length === occupants.length,
    tsvLocked: residents.length > 0 && residents.every((s) => s.locked),
    occupants: Object.freeze(occupants),
    sleepingOccupants: Object.freeze(sleepingOccupants),
    residents,
  });
}

/** 乗り物の全部屋の状態（Room1 → …）。不正な乗り物は [] */
export function getAllRoomStates(minutesOfDay = getScheduleTime().minutesOfDay, vehicleType = undefined) {
  const v = resolveVehicle(vehicleType);
  if (!v) return [];
  return RESIDENT_SCHEDULES[v].rooms.map((r) => getRoomState(r, minutesOfDay, v)).filter(Boolean);
}

/**
 * 場所の状態（部屋以外も可）。部屋なら locked は Room Lock、部屋以外は常に false。その乗り物に無い場所・不正な乗り物は null
 */
export function getLocationState(location, minutesOfDay = getScheduleTime().minutesOfDay, vehicleType = undefined) {
  const v = resolveVehicle(vehicleType);
  if (!v || !RESIDENT_SCHEDULES[v].locations.includes(location)) return null;
  const residents = getResidentsInLocation(location, minutesOfDay, v);
  const room = getRoomState(location, minutesOfDay, v);
  return Object.freeze({
    location,
    vehicle: v,
    isRoom: !!room,
    residents,
    count: residents.length,
    locked: room ? room.locked : false,
    sleeping: residents.filter((s) => s.sleeping).length,
  });
}

/** { 'Room1': 1, …, 'Dining & Lounge': 3 }（その乗り物の全場所。0 人の場所も含む）。不正な乗り物は {} */
export function getLocationOccupancy(minutesOfDay = getScheduleTime().minutesOfDay, vehicleType = undefined) {
  const v = resolveVehicle(vehicleType);
  if (!v) return {};
  const out = Object.fromEntries(RESIDENT_SCHEDULES[v].locations.map((l) => [l, 0]));
  for (const s of getAllResidentStates(minutesOfDay, v)) out[s.location]++;
  return out;
}

/* ---------------------------------------------------------------------- */
/* QA                                                                     */
/* ---------------------------------------------------------------------- */
/**
 * 【QA 用】表を使わず、全行を Phase 1 の inTimeRange（半開区間）で走査して一致する state をすべて返す。
 * 正常なら常に 1 件。表引き（getResidentState）と突き合わせて二重 match・no match を検出する。
 */
export function findMatchingStates(idOrCode, minutesOfDay, vehicleType) {
  const v = resolveVehicle(vehicleType);
  const id = resolveResidentId(idOrCode);
  if (!v) return [];
  return build(v).states.filter((s) => s.residentId === id && inTimeRange(minutesOfDay, s.startMinutes, s.endMinutes));
}

/**
 * 【QA 用】1 つの乗り物の 9 人 × 1440 分の全数検証 ＋ Room Lock ルールの検証。
 *   lockMismatches … 部屋の住人から導いた Lock と、その部屋にいる住人の TSV Lock 列が食い違う分
 *   lockOutsideRoom … 部屋以外の場所で TSV Lock = TRUE の分
 * @param {{ vehicle: 'train'|'ship', maxPerLocation?: number }} opts
 */
export function validateResidentSchedule({ vehicle, maxPerLocation = 4 } = {}) {
  const v = resolveVehicle(vehicle);
  if (!v) throw new Error(`validateResidentSchedule: vehicle must be one of ${VEHICLE_TYPES.join(' / ')}`);
  const S = RESIDENT_SCHEDULES[v];
  const gaps = [];
  const overlaps = [];
  const mismatches = [];
  const overCapacity = [];
  const lockMismatches = [];
  const lockOutsideRoom = [];
  const lockSpans = Object.fromEntries(S.rooms.map((r) => [r, []]));
  let checked = 0;
  let maxOcc = 0;
  let maxAt = [];
  for (let m = 0; m < MINUTES_PER_DAY; m++) {
    for (const id of RESIDENT_IDS) {
      checked++;
      const found = findMatchingStates(id, m, v);
      if (found.length === 0) gaps.push(`${RESIDENT_INFO[id].name} ${formatMinutes(m)}`);
      else if (found.length > 1) overlaps.push(`${RESIDENT_INFO[id].name} ${formatMinutes(m)} (rows ${found.map((s) => s.row).join(',')})`);
      else if (getResidentState(id, m, v) !== found[0]) mismatches.push(`${RESIDENT_INFO[id].name} ${formatMinutes(m)}`);
    }
    for (const loc of S.locations) {
      const ls = getLocationState(loc, m, v);
      if (ls.count > maxOcc) { maxOcc = ls.count; maxAt = []; }
      if (ls.count === maxOcc && ls.count > 0) maxAt.push(`${formatMinutes(m)} ${loc}`);
      if (ls.count > maxPerLocation) overCapacity.push(`${formatMinutes(m)} ${loc}: ${ls.count} (${ls.residents.map((s) => s.code).join(',')})`);
      if (!ls.isRoom && ls.residents.some((s) => s.locked)) lockOutsideRoom.push(`${formatMinutes(m)} ${loc}`);
    }
    for (const room of S.rooms) {
      const rs = getRoomState(room, m, v);
      const bad = rs.residents.filter((s) => s.locked !== rs.locked);
      if (bad.length) lockMismatches.push(`${formatMinutes(m)} ${room}: derived ${rs.locked ? 'LOCK' : 'OPEN'}, TSV ${bad.map((s) => `${s.code}=${s.locked} (row ${s.row})`).join(', ')}`);
      // Lock 区間（連続区間にまとめる）
      const spans = lockSpans[room];
      if (rs.locked) {
        const last = spans.at(-1);
        if (last && last[1] === m) last[1] = m + 1;
        else spans.push([m, m + 1]);
      }
    }
  }
  const lockTimes = Object.fromEntries(Object.entries(lockSpans).map(([r, s]) => [r, s.map(([a, b]) => span(a, b))]));
  const ok = !gaps.length && !overlaps.length && !mismatches.length && !overCapacity.length && !lockMismatches.length && !lockOutsideRoom.length && !build(v).errors.length;
  return { vehicle: v, ok, checked, gaps, overlaps, mismatches, maxOccupancy: maxOcc, maxOccupancyAt: maxAt, overCapacity, lockMismatches, lockOutsideRoom, lockTimes };
}

/** 【Debug】9 人を console.table で出す（DHT.residents.printResidentStates()） */
export function printResidentStates(minutesOfDay = getScheduleTime().minutesOfDay, vehicleType = undefined) {
  const v = resolveVehicle(vehicleType);
  if (!v) {
    console.info('[residents] vehicle is not determined yet');
    return;
  }
  console.info(`[residents] ${v.toUpperCase()} ${formatMinutes(minutesOfDay)}  rooms: ${getAllRoomStates(minutesOfDay, v).map((r) => `${r.roomId}=${r.locked ? 'LOCK' : 'open'}`).join(' ')}`);
  console.table(getAllResidentStates(minutesOfDay, v).map((s) => ({
    code: s.code, name: s.displayName, location: s.location, locked: s.locked, sleeping: s.sleeping,
    span: s.span, dialogue: s.dialogue ?? '-', note: s.note ?? '', row: s.row,
  })));
}
