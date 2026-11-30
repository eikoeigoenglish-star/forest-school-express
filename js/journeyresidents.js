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

export const RESIDENT_MODES = Object.freeze(['schedule', 'absent', 'prelaunch']);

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

/** 乗り物の resident mode（'schedule' | 'absent' | 'prelaunch'） */
export function getJourneyResidentMode(vehicleType = undefined) {
  const v = resolveVehicle(vehicleType);
  if (!v || !provider) return 'schedule';
  const m = provider(v);
  return RESIDENT_MODES.includes(m) ? m : 'schedule';
}

const prelaunchCache = {};
function prelaunchState(v, id) {
  const c = (prelaunchCache[v] ??= {});
  return (c[id] ??= prelaunchResidentState(v, RESIDENT_INFO[id])); // 同じ住人は毎回同じ凍結オブジェクト
}

/** 住人 1 人の state（journey override 込み）。引数は resolver の getResidentState と同じ */
export function getJourneyResidentState(id, minutesOfDay = getScheduleTime().minutesOfDay, vehicleType = undefined) {
  const v = resolveVehicle(vehicleType);
  const base = getResidentState(id, minutesOfDay, v); // 不正な住人・分・乗り物の扱いは resolver と同じ（null）
  if (!base) return null;
  const mode = getJourneyResidentMode(v);
  if (mode === 'absent') return null;
  if (mode === 'prelaunch') return prelaunchState(v, base.residentId);
  return base;
}

/** 9 人の state（journey override 込み・表示順）。'schedule' は resolver の配列そのもの */
export function getJourneyAllResidentStates(minutesOfDay = getScheduleTime().minutesOfDay, vehicleType = undefined) {
  const v = resolveVehicle(vehicleType);
  const mode = getJourneyResidentMode(v);
  if (mode === 'schedule' || !v) return getAllResidentStates(minutesOfDay, v);
  if (mode === 'absent') return Object.freeze([]);
  if (!Number.isInteger(minutesOfDay) || minutesOfDay < 0 || minutesOfDay >= 1440) return Object.freeze([]);
  return Object.freeze(RESIDENT_IDS.map((id) => prelaunchState(v, id)));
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
