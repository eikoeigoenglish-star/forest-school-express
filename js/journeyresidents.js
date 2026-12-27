/**
 * journeyresidents.js — 【Phase 4F-1】journey state による住人 state の override（resolver の外側の薄い層）
 * ---------------------------------------------------------------------------
 * schedule の正解データ（TSV・interior/data/residentschedule.js）と resolver（residentschedule.js）は変更しない
 * （Phase 4C から md5 で凍結）。journey state が決めた「乗り物ごとの resident mode」で、resolver の結果を差し替えるだけ。
 *
 *   'schedule'  … resolver の結果そのもの（TRAIN_JOURNEY の列車、SHIP_JOURNEY / JOURNEY_COMPLETE の船）
 *   'absent'    … その乗り物に住人はいない：state は null、部屋は空室（Lock しない）
 *   'prelaunch' … PRELAUNCH_READY：9 人が列車の自分の部屋に固定・awake（sleeping = false）・固定セリフ。
 *                 部屋は「住人あり・全員 awake」→ 正式ルール（1 人以上いて全員 sleeping なら Lock）により Lock しない
 *   'newyear'   … 【Phase 4F-6】2027-01-01 の TRAIN_JOURNEY（calendarmode.js の calendar special override）：
 *                 'prelaunch' と同じく 9 人が列車の自分の部屋に固定・awake・元日専用の固定セリフ（walk・sleep・Lock なし）
 *   'christmas' … 【YearEnd】2026-12-25 の PRELAUNCH_READY：9 人がクリスマスの部屋割り（calendarmode.js YEAR_END_ROOMS）・awake・限定セリフ
 *   'yearend'   … 【YearEnd】2026-12-31 の PRELAUNCH_READY：分で場面が変わる（〜12:00 出発前の固定 state・12:00〜21:00 大晦日・21:00〜 除夜の鐘）
 *
 * mode は main.js が journeystate.js の deriveJourney().residentMode から setJourneyResidentMode で登録する。
 * 未登録（Node の既存 unit test など）は常に 'schedule'（Phase 4E と同じ）。
 * three.js にも DOM にも依存しない。
 */
import { getScheduleTime } from './scheduleclock.js';
import {
  resolveVehicle,
  getResidentState,
  getAllResidentStates,
  getRoomState,
  getVehicleRooms,
  RESIDENT_IDS,
  RESIDENT_INFO,
} from './residentschedule.js';
import { prelaunchResidentState } from './journeystate.js';
import { newYearResidentState, yearEndResidentState, yearEndSceneFor, osojiResidentState } from './calendarmode.js'; // 【Osoji】+ osojiResidentState

export const RESIDENT_MODES = Object.freeze(['schedule', 'absent', 'prelaunch', 'newyear', 'christmas', 'yearend', 'osoji']); // 【Osoji】+ osoji  【YearEnd】+ christmas・yearend
/** 固定 state の mode → その分の場面（【YearEnd】12/31 は分で場面が変わる。旧：mode = 場面） */
const FIXED_MODES = Object.freeze({ prelaunch: () => 'prelaunch', newyear: () => 'newyear', christmas: (m) => yearEndSceneFor('christmas', m), yearend: (m) => yearEndSceneFor('yearend', m), osoji: () => 'osoji' }); // 【Osoji】
/** 場面 → state を作る関数（9 人・awake・固定セリフ） */
const SCENE_STATES = Object.freeze({
  prelaunch: prelaunchResidentState,
  newyear: newYearResidentState,
  christmas: (v, info) => yearEndResidentState('christmas', v, info),
  omisoka: (v, info) => yearEndResidentState('omisoka', v, info),
  joya: (v, info) => yearEndResidentState('joya', v, info),
  osoji: osojiResidentState, // 【Osoji】
});

let provider = null;
let version = 0;

/** 乗り物 → mode を返す関数を登録する（null で解除 = 常に 'schedule'） */
export function setJourneyResidentMode(fn) {
  provider = typeof fn === 'function' ? fn : null;
  version++;
}

/** mode の登録・変更の回数（キャッシュの鍵・QA） */
export function journeyResidentModeVersion() {
  return version;
}

/** 乗り物の resident mode（'schedule' | 'absent' | 'prelaunch' | 'newyear'） */
export function getJourneyResidentMode(vehicleType = undefined) {
  const v = resolveVehicle(vehicleType);
  if (!v || !provider) return 'schedule';
  const m = provider(v);
  return RESIDENT_MODES.includes(m) ? m : 'schedule';
}

const fixedCache = {};
function fixedState(mode, v, id, minutes) {
  const scene = FIXED_MODES[mode](minutes); // 【YearEnd】場面ごとにキャッシュ（12/31 の 12:00 までは 'prelaunch' と同じ凍結オブジェクト）
  const c = ((fixedCache[scene] ??= {})[v] ??= {});
  return (c[id] ??= SCENE_STATES[scene](v, RESIDENT_INFO[id])); // 同じ場面・住人は毎回同じ凍結オブジェクト
}

/** 住人 1 人の state（journey override 込み）。引数は resolver の getResidentState と同じ */
export function getJourneyResidentState(id, minutesOfDay = getScheduleTime().minutesOfDay, vehicleType = undefined) {
  const v = resolveVehicle(vehicleType);
  const base = getResidentState(id, minutesOfDay, v); // 不正な住人・分・乗り物の扱いは resolver と同じ（null）
  if (!base) return null;
  const mode = getJourneyResidentMode(v);
  if (mode === 'absent') return null;
  if (FIXED_MODES[mode]) return fixedState(mode, v, base.residentId, minutesOfDay);
  return base;
}

/** 9 人の state（journey override 込み・表示順）。'schedule' は resolver の配列そのもの */
export function getJourneyAllResidentStates(minutesOfDay = getScheduleTime().minutesOfDay, vehicleType = undefined) {
  const v = resolveVehicle(vehicleType);
  const mode = getJourneyResidentMode(v);
  if (mode === 'schedule' || !v) return getAllResidentStates(minutesOfDay, v);
  if (mode === 'absent') return Object.freeze([]);
  if (!Number.isInteger(minutesOfDay) || minutesOfDay < 0 || minutesOfDay >= 1440) return Object.freeze([]);
  return Object.freeze(RESIDENT_IDS.map((id) => fixedState(mode, v, id, minutesOfDay)));
}

/**
 * 部屋の状態（journey override 込み）。形は resolver の getRoomState と同じ。
 *   'schedule' は resolver の getRoomState そのもの。それ以外は override の住人から同じ正式ルールで Lock を導く
 */
export function getJourneyRoomState(roomId, minutesOfDay = getScheduleTime().minutesOfDay, vehicleType = undefined) {
  const v = resolveVehicle(vehicleType);
  const mode = getJourneyResidentMode(v);
  const base = getRoomState(roomId, minutesOfDay, v); // その乗り物に無い部屋・不正な分は null（resolver と同じ）
  if (mode === 'schedule' || !base) return base;
  const residents = getJourneyAllResidentStates(minutesOfDay, v).filter((s) => s.location === roomId);
  const occupants = residents.map((s) => s.residentId);
  const sleepingOccupants = residents.filter((s) => s.sleeping).map((s) => s.residentId);
  return Object.freeze({
    roomId,
    vehicle: v,
    minutesOfDay,
    locked: occupants.length > 0 && sleepingOccupants.length === occupants.length, // 正式ルール（resolver と同じ式）
    tsvLocked: residents.length > 0 && residents.every((s) => s.locked),
    occupants: Object.freeze(occupants),
    sleepingOccupants: Object.freeze(sleepingOccupants),
    residents,
    journeyMode: mode,
  });
}

/** 乗り物の全部屋の状態（journey override 込み） */
export function getJourneyAllRoomStates(minutesOfDay = getScheduleTime().minutesOfDay, vehicleType = undefined) {
  const v = resolveVehicle(vehicleType);
  if (!v) return [];
  return getVehicleRooms(v).map((r) => getJourneyRoomState(r, minutesOfDay, v)).filter(Boolean);
}
