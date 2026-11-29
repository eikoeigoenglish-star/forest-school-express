/**
 * scheduleclock.js — 【Phase 1】住人の生活スケジュール用の時刻（schedule clock）
 * ---------------------------------------------------------------------------
 * 確認用：?time=HHMM（4 桁固定。例 ?time=1645 → 16:45）で schedule clock だけを固定する。
 *   ・PC／ブラウザの時刻は変更しない（Date の monkey patch はしない）
 *   ・timeMode（morning / day / evening / night。空・照明・夜景。timeofday.js）とは別の state。
 *     ?time=0230&timeMode=day →「schedule clock = 02:30・見た目 = day」で構わない（深夜の住人配置を明るい画面で確認できる）
 *   ・?km=（progress.js）・?debug=1（ui.js）など他のパラメータと併用できる
 *   ・不正な値（2400 / 2360 / 9999 / abcd / 930 / 空）は例外を出さずに無視し、通常の時刻へ戻す
 *   ・URL の解析はページ読み込み後の最初の 1 回だけ（毎フレーム解析しない）。localStorage には保存しない
 *
 * 通常の時刻（?time が無い・不正）は、アプリの他の時刻判定（timeofday.js）と同じ日本標準時（JST, UTC+9）。
 *   端末のタイムゾーン設定に依存しない。分単位でキャッシュする（同じ分のあいだは同じオブジェクトを返す）。
 *
 * Phase 2 からの使い方：
 *   import { getScheduleTime, inTimeRange } from './scheduleclock.js';
 *   const t = getScheduleTime();              // { hour, minute, minutesOfDay, overridden, label, source }
 *   getResidentState('S', t.minutesOfDay);    // ← residentschedule.js（Phase 2）
 *   inTimeRange(t.minutesOfDay, '0500', '0600') // 05:00 <= t < 06:00（半開区間。日付またぎも可）
 * コンソールからは window.DHT.schedule.getScheduleTime()。
 *
 * このファイルは DOM・three.js に依存しない（Node の単体テスト tests/scheduleclock.test.mjs からも読める）。
 */

export const MINUTES_PER_DAY = 1440;
const JST_OFFSET_MS = 9 * 3600 * 1000;
const HHMM_RE = /^[0-9]{4}$/;

/**
 * "HHMM"（4 桁固定）→ 0〜1439 の分。不正なら null（例外は出さない）。
 *   有効：0000〜2359（HH 00〜23・MM 00〜59）
 *   無効：2400 / 2360 / 1260 / 2500 / 9999 などの範囲外、abcd、930（3 桁）、01645（5 桁）、''（空）、' 1645'、全角数字、null / undefined
 * @param {unknown} s
 * @returns {number|null}
 */
export function parseHHMM(s) {
  if (typeof s !== 'string' || !HHMM_RE.test(s)) return null;
  const hour = (s.charCodeAt(0) - 48) * 10 + (s.charCodeAt(1) - 48);
  const minute = (s.charCodeAt(2) - 48) * 10 + (s.charCodeAt(3) - 48);
  if (hour > 23 || minute > 59) return null;
  return hour * 60 + minute;
}

/** 0〜1439 の分 → "HH:MM" */
export function formatMinutes(m) {
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/**
 * schedule time のオブジェクト（凍結）。minutesOfDay は整数 0〜1439。
 * @param {number} minutesOfDay
 * @param {boolean} overridden
 * @returns {Readonly<{ hour:number, minute:number, minutesOfDay:number, overridden:boolean, label:string, source:'url'|'clock' }>}
 */
function makeTime(minutesOfDay, overridden) {
  return Object.freeze({
    hour: Math.floor(minutesOfDay / 60),
    minute: minutesOfDay % 60,
    minutesOfDay,
    overridden,
    label: formatMinutes(minutesOfDay),
    source: overridden ? 'url' : 'clock',
  });
}

/** UTC ミリ秒 → JST の 0〜1439 分（端末のタイムゾーンに依存しない） */
export function jstMinutesOfDay(ms) {
  const d = new Date(ms + JST_OFFSET_MS);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

/**
 * 半開区間 start <= m < end の判定（Phase 2 の住人スケジュール用）。
 *   start / end は 0〜1439 の分、または "HHMM"。start > end は日付またぎ（例 2300〜0500）。
 *   start === end は空区間（どの時刻も含まない）。終日を表すときは 0 と 1440 を使う。
 * @param {number} m minutesOfDay
 * @param {number|string} start
 * @param {number|string} end
 */
export function inTimeRange(m, start, end) {
  const a = typeof start === 'string' ? parseHHMM(start) : start;
  const b = typeof end === 'string' ? (end === '2400' ? MINUTES_PER_DAY : parseHHMM(end)) : end;
  if (a == null || b == null || !Number.isFinite(m)) return false;
  if (a <= b) return m >= a && m < b;
  return m >= a || m < b; // 日付またぎ
}

/**
 * schedule clock を作る（テスト用に search / now を差し替えられる）。アプリは下の共有インスタンスを使う。
 * @param {{ search?: string, now?: () => number }} [opts]
 */
export function createScheduleClock({ search = '', now = Date.now } = {}) {
  const q = new URLSearchParams(search);
  const raw = q.has('time') ? q.get('time') : null;
  const fixed = raw == null ? null : parseHHMM(raw);
  /** URL の ?time の解析結果（デバッグ表示用）。invalid = ?time はあるが不正 */
  const override = Object.freeze({
    present: raw != null,
    raw,
    valid: fixed != null,
    invalid: raw != null && fixed == null,
  });
  let fixedTime = fixed != null ? makeTime(fixed, true) : null;
  let bucket = NaN;
  let cached = null;

  /** いまの schedule time。?time が有効なら常に同じ（固定）オブジェクト */
  function getScheduleTime() {
    if (fixedTime) return fixedTime;
    const t = now();
    const b = Math.floor(t / 60000);
    if (b !== bucket || !cached) {
      bucket = b;
      cached = makeTime(jstMinutesOfDay(t), false);
    }
    return cached;
  }

  /**
   * 【Phase 3】確認用：実行中に schedule clock を別の時刻へ固定し直す（"HHMM" / 0〜1439 の分）。null で URL の値（無ければ JST）へ戻す。
   * 不正な値は何もせず false。URL・localStorage には書かない（reload で URL の値へ戻る）。
   */
  function setOverride(value) {
    if (value == null) {
      fixedTime = fixed != null ? makeTime(fixed, true) : null;
      return true;
    }
    const m = typeof value === 'string' ? parseHHMM(value) : Number.isInteger(value) && value >= 0 && value < MINUTES_PER_DAY ? value : null;
    if (m == null) return false;
    fixedTime = makeTime(m, true);
    return true;
  }

  return { getScheduleTime, override, setOverride };
}

/* ---------------------------------------------------------------------- */
/* アプリ共通の共有インスタンス（MAP / Train / Ship で同じ state）               */
/* ---------------------------------------------------------------------- */
let shared = null;
function clock() {
  // 最初に使われたとき 1 回だけ URL を読む（以後の画面遷移・乗車・降車で変わらない）
  shared ??= createScheduleClock({ search: typeof location !== 'undefined' ? location.search : '' });
  return shared;
}

/** @returns {Readonly<{ hour:number, minute:number, minutesOfDay:number, overridden:boolean, label:string, source:'url'|'clock' }>} */
export function getScheduleTime() {
  return clock().getScheduleTime();
}

/** ?time の解析結果 { present, raw, valid, invalid }（デバッグ表示・警告用） */
/**
 * 【Phase 3】確認用（?debug=1 のときだけ main.js が DHT.schedule.setDebugTime として公開）：
 * 実行中に schedule clock を "HHMM" へ固定し直す。null で URL の値へ戻す。不正な値は false
 */
export function setScheduleTimeOverride(value) {
  return clock().setOverride(value);
}

export function getScheduleOverride() {
  return clock().override;
}
