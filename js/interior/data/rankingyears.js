/**
 * interior/data/rankingyears.js — 【DemureBreaker】DOHENTAI RANKING の年度（2025 / 2026 / 2027）
 * ---------------------------------------------------------------------------
 * 年度ごとの表示の種類：
 *   'live'        … API（data/dohentai.js の共通 state）の現行ランキング。集計・取得・旅の進捗は従来どおり（2027）
 *   'summary'     … 確定値の総数と内訳だけ（人物別の順位は作らない）。items に { label, emoji, count } を並べる（2025）
 *   'coming-soon' … 確定値がまだ無い年。暫定値・ダミーは出さない（2026）
 * 2026 年の確定値が決まったら、その行の kind を 'summary'（または 'archive' などの新しい種類）にして total・items を足すだけ。
 * 2025・2026 を表示しても、API の取得・2027 年の集計・旅の進捗には一切触れない（純データ。DOM にも three.js にも依存しない）。
 */
export const RANKING_YEARS = Object.freeze([
  Object.freeze({
    year: 2025,
    kind: 'summary',
    total: 1205,
    items: Object.freeze([
      Object.freeze({ label: 'Cさん', emoji: '🐵', count: 601 }),
      Object.freeze({ label: 'その他の人', emoji: '', count: 604 }),
    ]),
    note: '確定値（総数と内訳）',
  }),
  Object.freeze({ year: 2026, kind: 'coming-soon' }),
  Object.freeze({ year: 2027, kind: 'live' }),
]);

/** 画面を開いたときの年度 */
export const DEFAULT_RANKING_YEAR = 2027;

/** 年度 → 定義（無ければ既定の年度） */
export function rankingYear(year) {
  return RANKING_YEARS.find((y) => y.year === Number(year)) ?? RANKING_YEARS.find((y) => y.year === DEFAULT_RANKING_YEAR);
}

/** 'summary' の検算：内訳の合計 = 総数 */
export function summaryConsistent(y) {
  return y.kind !== 'summary' || y.items.reduce((s, i) => s + i.count, 0) === y.total;
}
