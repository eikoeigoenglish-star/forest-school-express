/**
 * calendarmode.js — 【Phase 4F-6】calendar special resident mode（暦の特別日。今回は 2027-01-01 New Year's Day だけ）
 * ---------------------------------------------------------------------------
 * Journey State（journeystate.js）とは分離した「resident behavior だけ」の calendar override。
 * 日付の特別判定はこのファイル 1 か所に集める（他の file に '2027-01-01' を書かない）。
 *
 *   normal resident state（schedule resolver）
 *     ↓ journey override（Phase 4F-1：deriveJourney().residentMode）
 *     ↓ calendar special override（ここ：resolveResidentModes）
 *   final resident state（journeyresidents.js の mode 'newyear'）
 *
 * New Year's Day mode が有効なのは「date === NEW_YEAR_DAY かつ Journey State === TRAIN_JOURNEY」のときだけ。
 *   ・2026-12-31 / 2027-01-02 は無効（1 月 2 日になった瞬間から通常 schedule）
 *   ・debug で 2027-01-01 に d >= 1358（SHIP_JOURNEY / JOURNEY_COMPLETE。【Omiya】旧 1326）を作っても上書きしない（既存挙動のまま）
 *   ・Journey State・距離・effective distance・景色・Ship button には一切触れない（resident mode だけを差し替える）
 *
 * mode 'newyear'：9 人が列車の自分の部屋（PRELAUNCH_ROOMS = 列車の HOME_ROOMS）に固定・awake（sleeping = false）・
 *   元日専用の固定セリフ。部屋は全員 awake → 正式ルールで Lock しない（Room Lock のロジックは変更しない）。
 *   Corridor へ出ないので walk しない（walk の route / animation は変更しない）。
 *
 * three.js にも DOM にも依存しない（Node の単体テストから読める）。
 */
import { JOURNEY_STATES, PRELAUNCH_ROOMS, normalizeJourneyDate } from './journeystate.js';

/** 元日 special mode の日付（唯一の定義） */
export const NEW_YEAR_DAY = '2027-01-01';

/** calendar mode の名前（journeyStatus の calendarMode） */
export const CALENDAR_MODES = Object.freeze({
  NONE: 'NONE',
  NEW_YEAR_DAY: 'NEW_YEAR_DAY',
});

/** 元日 special mode の resident mode（journeyresidents.js の RESIDENT_MODES の 1 つ） */
export const NEW_YEAR_RESIDENT_MODE = 'newyear';

/** 元日の部屋割り（PRELAUNCH_READY・列車の HOME_ROOMS と同じ） */
export const NEW_YEAR_ROOMS = PRELAUNCH_ROOMS;

/**
 * 元日専用セリフ（1 人 1 つ。時間帯で変えない）。テーマ：新年・旅の出発日・FOREST SCHOOL EXPRESS の旅への期待。
 * 通常 schedule の TSV セリフ・PRELAUNCH_DIALOGUE は変更しない。
 */
export const NEW_YEAR_DIALOGUE = Object.freeze({
  rin: 'あけましておめでとうございます。今年もお淑やかな人であり続けたいですね。',
  monkey: 'あけましておめでとう！ 今年も⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️先生にいっぱいくっついて、いっぱい困らせるからね！',
  squirrel: 'あけましておめでとうございます。リン師匠は今年も⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️であり続けると思います。',
  duck: 'あけましておめでとうございます。今年もリン先生の⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️史料が増えそうですね。',
  dog: '書き初めしました。「脱淑入変」です。リン師匠みたいに⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️にならねばですね。',
  cat: 'あけましておめでとう。元日から旅立ちなんて悪くないわね。今年もいい景色と、いいサウナに出会いたいわ。',
  pony: 'あけましておめでとうございます。今年も何か一つ、新しい資格に挑戦したいですね。',
  tiger: 'あけましておめでとうございます。今年は旅先の料理をたくさん覚えて、みんなに作ってみたいです。',
  rabbit: 'あけましておめでとうございます！ 今年もたくさん走って、たくさんお城を見たいです。',
});

/** 'YYYY-MM-DD'（または journeystate の normalizeJourneyDate が読める値）が元日か */
export function isNewYearDay(date) {
  return normalizeJourneyDate(date) === NEW_YEAR_DAY;
}

/**
 * calendar mode（ここが唯一の判定）。
 * @param {{ date: string|null, state: string }} input date = 'YYYY-MM-DD'、state = Journey State
 * @returns {'NONE'|'NEW_YEAR_DAY'}
 */
export function getCalendarMode({ date, state } = {}) {
  if (state === JOURNEY_STATES.TRAIN_JOURNEY && isNewYearDay(date)) return CALENDAR_MODES.NEW_YEAR_DAY;
  return CALENDAR_MODES.NONE;
}

/**
 * Journey（deriveJourney の結果）→ calendar override 込みの最終 resident mode。
 *   j.residentMode（Journey State の値）は変更しない。新しい凍結オブジェクトを返す。
 * @param {ReturnType<import('./journeystate.js').deriveJourney>|null} j
 * @returns {{ calendarMode: string, newYearDaySpecial: boolean, residentMode: { train: string, ship: string } }}
 */
export function resolveResidentModes(j) {
  const base = j?.residentMode ?? { train: 'absent', ship: 'absent' };
  const calendarMode = j ? getCalendarMode({ date: j.date, state: j.state }) : CALENDAR_MODES.NONE;
  const special = calendarMode === CALENDAR_MODES.NEW_YEAR_DAY;
  return Object.freeze({
    calendarMode,
    newYearDaySpecial: special,
    // 元日は住人のいる列車（TRAIN_JOURNEY の 'schedule'）だけを差し替える。船（absent）はそのまま
    residentMode: Object.freeze({
      train: special && base.train === 'schedule' ? NEW_YEAR_RESIDENT_MODE : base.train,
      ship: base.ship,
    }),
  });
}

/** 元日の住人 state（schedule の state と同じ形。schedule data は書き換えない） */
export function newYearResidentState(vehicle, info) {
  const id = info.id;
  return Object.freeze({
    vehicle,
    residentId: id,
    code: info.code,
    displayName: info.name,
    location: NEW_YEAR_ROOMS[id],
    locked: false,
    sleeping: false,
    dialogue: NEW_YEAR_DIALOGUE[id],
    note: '元日（New Year\'s Day・calendar special override）',
    startMinutes: 0,
    endMinutes: 1440,
    span: '00:00–24:00',
    row: null,
    calendarOverride: CALENDAR_MODES.NEW_YEAR_DAY,
  });
}
