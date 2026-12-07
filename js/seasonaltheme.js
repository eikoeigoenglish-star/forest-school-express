/**
 * seasonaltheme.js — 【Phase C】季節テーマ（日付 → seasonal theme）
 * ---------------------------------------------------------------------------
 *   date（アプリ全体の effective date = Journey State の date：?date= ＞ GSS の today）
 *     ↓ getSeasonalTheme(date)（純粋関数。月日だけで決まり、年に依存しない）
 *   seasonal theme（【Phase D】年間 17 テーマ。正常な日付は毎日どれか 1 つ。NONE は日付が分からない・不正なときだけ）
 *     ↓ interior/seasonaldecor.js（共通の decoration factory → Train / Ship の季節装飾スロット）
 *
 * ・日付の取得はしない（ブラウザの時計を読まない）。main.js の applyJourney が Journey State の date を setSeasonalDate で渡す。
 *   Train / Ship で日付ロジックを持たない（ここ 1 か所）。
 * ・debug（?debug=1）のときだけ main.js が setSeasonalThemeOverride を DHT.debug.setSeasonalTheme として出す。通常時は使わない。
 * ・three.js にも DOM にも依存しない（Node の単体テストから読める）。
 */
import { normalizeJourneyDate } from './journeystate.js';

export const SEASONAL_THEMES = Object.freeze({
  NONE: 'NONE', // 日付が分からない・不正な値のときだけ（正常な日付は 365 / 366 日すべてテーマがある）
  NEW_YEAR: 'NEW_YEAR',
  WINTER: 'WINTER', // 【Phase D】
  SETSUBUN: 'SETSUBUN', // 【Phase D】
  UME_EARLY_SPRING: 'UME_EARLY_SPRING', // 【Phase D】
  HINAMATSURI: 'HINAMATSURI', // 【Phase D】
  SAKURA: 'SAKURA',
  NEW_GREEN: 'NEW_GREEN', // 【Phase D】
  CHILDRENS_DAY: 'CHILDRENS_DAY', // 【Phase D】
  RAINY_SEASON: 'RAINY_SEASON', // 【Phase D】
  TANABATA: 'TANABATA',
  MIDSUMMER: 'MIDSUMMER', // 【Phase D】
  SUMMER_FESTIVAL: 'SUMMER_FESTIVAL', // 【Phase D】
  TSUKIMI: 'TSUKIMI', // 【Phase D】
  HALLOWEEN: 'HALLOWEEN',
  AUTUMN_LEAVES: 'AUTUMN_LEAVES', // 【Phase D】
  CHRISTMAS: 'CHRISTMAS',
  YEAR_END: 'YEAR_END',
});

const S = SEASONAL_THEMES;
const R = (theme, from, to, label, priority = 0) => Object.freeze({ theme, from, to, label, priority });

/**
 * テーマの期間（月日。両端を含む。年をまたぐ期間は無い）。ここが唯一の定義。
 *   priority 0 = 基本の季節：01-01〜12-31 を隙間も重なりもなく覆う（02-29 は UME_EARLY_SPRING の中）
 *   priority 1 = 割り込む行事：基本の季節より優先（ひな祭り ＞ 梅・早春、こどもの日 ＞ 新緑）。行事同士は重ならない
 */
export const SEASONAL_THEME_RANGES = Object.freeze([
  R(S.NEW_YEAR, '01-01', '01-07', '正月'),
  R(S.WINTER, '01-08', '01-31', '冬'),
  R(S.SETSUBUN, '02-01', '02-03', '節分'),
  R(S.UME_EARLY_SPRING, '02-04', '03-19', '梅・早春'),
  R(S.SAKURA, '03-20', '04-15', '桜'),
  R(S.NEW_GREEN, '04-16', '05-31', '新緑'),
  R(S.RAINY_SEASON, '06-01', '06-30', '梅雨'),
  R(S.TANABATA, '07-01', '07-07', '七夕'),
  R(S.MIDSUMMER, '07-08', '07-31', '盛夏'),
  R(S.SUMMER_FESTIVAL, '08-01', '08-31', '夏祭り'),
  R(S.TSUKIMI, '09-01', '09-30', '月見・初秋'),
  R(S.HALLOWEEN, '10-01', '10-31', 'ハロウィン'),
  R(S.AUTUMN_LEAVES, '11-01', '11-30', '紅葉'),
  R(S.CHRISTMAS, '12-01', '12-25', 'クリスマス'),
  R(S.YEAR_END, '12-26', '12-31', '年末'),
  R(S.HINAMATSURI, '03-01', '03-03', 'ひな祭り', 1),
  R(S.CHILDRENS_DAY, '05-01', '05-05', 'こどもの日', 1),
]);

const md = (s) => +s.slice(0, 2) * 100 + +s.slice(3, 5);

/**
 * 日付 → テーマ（純粋関数）。'YYYY-MM-DD'・Date（JST の日付）など journeystate.js の normalizeJourneyDate が読める値。
 * 月日だけで決まる（年に依存しない）。当てはまる期間のうち priority のいちばん高いもの。
 * 読めない値（null・不正な文字列・実在しない日付・数値・Invalid Date など）は NONE（例外を投げない）。
 */
export function getSeasonalTheme(date) {
  const d = normalizeJourneyDate(date);
  if (!d) return SEASONAL_THEMES.NONE;
  const k = md(d.slice(5));
  let best = null;
  for (const r of SEASONAL_THEME_RANGES) if (k >= md(r.from) && k <= md(r.to) && (!best || r.priority > best.priority)) best = r;
  return best ? best.theme : SEASONAL_THEMES.NONE;
}

/* ---------------------------------------------------------------------- */
/* アプリの effective date（main.js から）と debug override                    */
/* ---------------------------------------------------------------------- */
let currentDate = null;
let override = null;
let version = 0;

/** main.js（applyJourney）：Journey State の date を渡す。変わったときだけ version を進める */
export function setSeasonalDate(date) {
  const d = normalizeJourneyDate(date);
  if (d === currentDate) return false;
  currentDate = d;
  version++;
  return true;
}

/** debug 専用：テーマを固定する（null で解除）。不明な名前は false（何も変えない） */
export function setSeasonalThemeOverride(theme) {
  if (theme != null && !Object.values(SEASONAL_THEMES).includes(theme)) return false;
  const t = theme ?? null;
  if (t !== override) {
    override = t;
    version++;
  }
  return true;
}

/** いま表示するテーマ（override ＞ effective date） */
export function getEffectiveSeasonalTheme() {
  return override ?? getSeasonalTheme(currentDate);
}

/** 変わったかどうかの目印（室内はこれが変わったときだけ装飾を作り直す） */
export function seasonalThemeVersion() {
  return version;
}

/** QA / debug */
export function seasonalThemeStatus() {
  return { theme: getEffectiveSeasonalTheme(), date: currentDate, fromDate: getSeasonalTheme(currentDate), override, version };
}
