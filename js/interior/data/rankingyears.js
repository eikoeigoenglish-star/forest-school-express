/**
 * interior/data/rankingyears.js — 【DemureBreaker】DOHENTAI RANKING の年度（2025 / 2026 / 2027）
 * ---------------------------------------------------------------------------
 * 年度ごとの表示の種類：
 *   'live'        … API（data/dohentai.js の共通 state）の現行ランキング。集計・取得・旅の進捗は従来どおり（2027）
 *   'summary'     … 確定値の総数と内訳だけ。items に { label, emoji, count } を並べる（2025・2026）。rank があれば順位も出す（2026 の 1〜3 位）
 *   'coming-soon' … 確定値がまだ無い年。暫定値・ダミーは出さない（いまは無し）
 * 【Rank2026】2026 は 2027-01-01 に確定。4 位以下は「その他」の合計だけを公開する（名前・回数・順位の内訳はここにも書かない）。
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
  Object.freeze({
    year: 2026, // 【Rank2026】
    kind: 'summary',
    total: 1531,
    items: Object.freeze([
      Object.freeze({ rank: 1, label: 'Sさん', emoji: '🐿️', count: 551 }),
      Object.freeze({ rank: 2, label: 'Hさん', emoji: '🦆', count: 538 }),
      Object.freeze({ rank: 3, label: 'Cさん', emoji: '🐵', count: 296 }),
      Object.freeze({ label: 'その他', emoji: '', count: 146 }),
    ]),
    note: '確定値（上位 3 名とその他の合計）',
  }),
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
