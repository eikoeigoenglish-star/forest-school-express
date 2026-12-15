/**
 * timecontrol.js — 【Collection】TIME SETTINGS（車内・船内の生活時間の設定）
 * ---------------------------------------------------------------------------
 * 既存の schedule clock（scheduleclock.js：住人の居場所・ポーズ・セリフ・睡眠・Dynamic Lock・特殊イベントの時刻）の
 * setScheduleTimeOverride を再利用し、生活時間だけを指定の時刻に固定する。実時間に戻すと現在の JST へ。
 *   【TimeLook】空・照明・夜景の時間帯（timeofday.js）も同じ設定時刻：visualNow() を main.js が TimeOfDay に渡す。
 *   変えないもの：現実の日付・旅の進み具合（journey state・km）・カレンダー判定（出発前・元日）・DOHENTAI カウンター・
 *                外部データの取得時刻・会話の取得日時。どれも schedule clock・visualNow を見ていない。
 *                （旧：空や照明の時間帯も実時間のまま）
 *   URL・localStorage には保存しない → 初回アクセス・再読み込みは実時間（?time=HHMM の確認用の固定はこれまでどおり）。
 * three.js にも DOM にも依存しない（Node の単体テストから読める）。
 */
import { getScheduleTime, setScheduleTimeOverride, jstMinutesOfDay, formatMinutes, MINUTES_PER_DAY } from './scheduleclock.js';

export class TimeControl {
  /**
   * @param {{ now?: () => number, onChange?: (t: object) => void, clock?: { getScheduleTime: Function, setScheduleTimeOverride: Function } }} [opts]
   *   onChange … 適用・実時間へ戻したあと（車内の住人・Lock・料理・イベントを同じ分で引き直す）
   */
  constructor(opts = {}) {
    this.now = opts.now ?? (() => Date.now());
    this.onChange = opts.onChange ?? null;
    this.clock = opts.clock ?? { getScheduleTime, setScheduleTimeOverride };
    this.userSet = null; // TIME SETTINGS で設定した分（実時間なら null）
    this.applies = 0;
  }

  /** 現在の実時間（JST）の分 */
  realMinutes() {
    return jstMinutesOfDay(this.now());
  }

  /**
   * 【TimeLook】空・照明の時間帯の判定に使う時刻（UTC ミリ秒）。TIME SETTINGS で設定中は「今日（実際の JST の日付）の設定時刻」、
   *   それ以外は実時間。?time=HHMM（確認用の固定）は見ない（これまでどおり見た目とは独立）。
   */
  visualNow() {
    const t = this.now();
    if (this.userSet == null) return t;
    const jstMidnight = Math.floor((t + 9 * 3600 * 1000) / 86400000) * 86400000 - 9 * 3600 * 1000;
    return jstMidnight + this.userSet * 60000;
  }

  /** 状態：{ real: 'HH:MM', current: 'HH:MM', minutes, set: boolean（TIME SETTINGS で設定中）, fixed: boolean（?time を含む固定） } */
  status() {
    const t = this.clock.getScheduleTime();
    return { real: formatMinutes(this.realMinutes()), current: t.label, minutes: t.minutesOfDay, set: this.userSet != null, fixed: !!t.overridden };
  }

  /** 00:00〜23:59 の任意の時刻（分・"HHMM"・{ hour, minute }）を設定して固定。不正なら false */
  set(value) {
    let m = value;
    if (value && typeof value === 'object') m = Number(value.hour) * 60 + Number(value.minute);
    if (typeof m === 'string') m = /^\d{4}$/.test(m) ? Number(m.slice(0, 2)) * 60 + Number(m.slice(2)) : NaN;
    if (!Number.isInteger(m) || m < 0 || m >= MINUTES_PER_DAY) return false;
    if (value && typeof value === 'object' && (Number(value.minute) > 59 || Number(value.minute) < 0 || Number(value.hour) > 23 || Number(value.hour) < 0)) return false;
    if (!this.clock.setScheduleTimeOverride(m)) return false;
    this.userSet = m;
    this.applies++;
    this._changed();
    return true;
  }

  /** 実時間に戻す（URL の ?time が有効ならその固定へ。確認用） */
  reset() {
    this.clock.setScheduleTimeOverride(null);
    this.userSet = null;
    this.applies++;
    this._changed();
    return true;
  }

  _changed() {
    try {
      this.onChange?.(this.status());
    } catch (e) {
      console.warn('[time] 時刻の反映でエラー', e);
    }
  }
}
