/**
 * interior/data/dohentai.js — 「各動物がリンさんへ『ド変態』と言った回数」のデータ（DOHENTAI Ranking）
 * ---------------------------------------------------------------------------
 * 【v21】DHT API（GAS。進捗と同じ endpoint・同じ 1 回の通信）の `ranking` を表示用の共通 state にする。
 *   v12〜v20 の仮データ（DOHENTAI_MOCK）は廃止。ランキングの数値はこのリポジトリに持たない。
 *
 *   API（schemaVersion 1）の該当部分：
 *     { ok, schemaVersion, generatedAt, year, date, totals:{…}, validation:{ rankingTotal, … },
 *       ranking: [ { position, rank, name:'Aさん', emoji:'🐱', count, km, sharePct, gapFromLeader, isPodium }, … ] }
 *     name の「さん」を除いたものが人物コード（C / S / H / Y / A / D / Sy / M）。code / id が来ればそれを優先。
 *     ranking に出てこない動物は回数 0（validation.rankingTotal = ranking の count の合計）。
 *
 *   表示側（hologram.js の自動スライド・E のパネル／ホログラムの stats）は sharedDohentai().last だけを見る：
 *     { status: 'loading'|'live'|'cached'|'empty'|'error', year, updatedAt, target, total,
 *       entries: [{ id, code, name, emoji, count, rank, position, absent }] }
 *   status が 'error' / 'loading' のとき entries は空（0 件を本物のランキングとして描かない）。
 *
 *   API → loadDhtApi()（js/progress.js。ページ内で 1 回だけ取得して共有）→ normalizeDohentai() → DohentaiSource.last
 *     ├─ ホログラムの「DOHENTAI Ranking」スライド（上位 3）
 *     └─ E で開く全員ランキング（DOM パネル + ホログラムの stats 表示）
 *   取得に失敗したら、前回成功した値（localStorage）を「前回取得分」として表示。それも無ければ「取得できませんでした」。
 */
import { loadDhtApi } from '../../progress.js';
import { RESIDENTS } from './residents.js';

const CACHE_KEY = 'dht.dohentai.lastGood.v1';
const TARGET = 'リンさん';

/** 人物コード（'C'）→ 内部 ID（'monkey'） */
const ID_BY_CODE = Object.fromEntries(Object.entries(RESIDENTS).map(([id, r]) => [r.code, id]));

/** 1 行の人物 → { id, code, name, emoji }（8 匹は RESIDENTS の名前・アイコンを使う。C = 猿 を固定） */
function whoOf(r) {
  const raw = String(r.code ?? r.id ?? r.name ?? '').trim();
  let id = RESIDENTS[raw] ? raw : ID_BY_CODE[raw] ?? ID_BY_CODE[raw.replace(/さん$/, '')] ?? null;
  if (id) return { id, code: RESIDENTS[id].code, name: RESIDENTS[id].name, emoji: RESIDENTS[id].emoji };
  // 8 匹以外（ゲストなど）：API の名前・アイコンのまま
  const name = String(r.name ?? raw);
  return { id: `guest:${name}`, code: raw.replace(/さん$/, ''), name, emoji: r.emoji ? String(r.emoji) : '' };
}

const num = (v) => (v == null || v === '' ? NaN : Number(v));

/**
 * API の JSON → 表示用の state。ranking が無い・ok:false なら null（＝取得失敗扱い）
 * 順位は API の rank、並びは API の position（無ければ受け取った順）。rank が無い場合だけ count の降順で順位を付ける。
 */
export function normalizeDohentai(json) {
  const list = json && json.ok !== false ? json.ranking ?? json.data?.ranking : null;
  if (!Array.isArray(list)) return null;
  let rows = list
    .map((r, i) => ({ ...whoOf(r), count: num(r.count ?? r.km), rank: num(r.rank), position: num(r.position), _i: i, absent: false }))
    .filter((r) => Number.isFinite(r.count));
  const hasPos = rows.length > 0 && rows.every((r) => Number.isFinite(r.position));
  const hasRank = rows.length > 0 && rows.every((r) => Number.isFinite(r.rank));
  if (hasPos) rows.sort((a, b) => a.position - b.position);
  else if (!hasRank) rows.sort((a, b) => b.count - a.count || a._i - b._i); // 同数は API の順
  if (!hasRank) rows.forEach((r) => (r.rank = 1 + rows.filter((o) => o.count > r.count).length));
  // 同じ人が 2 行あれば先の行だけ
  const seen = new Set();
  rows = rows.filter((r) => (seen.has(r.id) ? false : seen.add(r.id)));
  const total = rows.reduce((s, r) => s + r.count, 0);
  if (rows.length === 0 && !(num(json.validation?.rankingTotal) === 0)) return null;
  // ranking に出てこない動物は 0 回（rankingTotal と ranking の合計が一致するので、出てこない = 0）
  const missing = Object.keys(RESIDENTS).filter((id) => !seen.has(id));
  const zeroRank = 1 + rows.filter((r) => r.count > 0).length;
  for (const id of missing) {
    const R = RESIDENTS[id];
    rows.push({ id, code: R.code, name: R.name, emoji: R.emoji, count: 0, rank: zeroRank, position: NaN, absent: true });
  }
  rows.forEach((r, i) => {
    delete r._i;
    if (!Number.isFinite(r.position)) r.position = i + 1;
  });
  return {
    status: total > 0 ? 'live' : 'empty',
    year: json.year ?? null,
    updatedAt: json.generatedAt ?? json.updatedAt ?? null,
    target: TARGET,
    total,
    yearTotal: yearTotalOf(json), // 【Final:rankingTotal】API の年間の総数（totals.currentYear）。ランキングの TOTAL 行に出す（無ければ null）
    entries: rows,
  };
}

/** 【Final:rankingTotal】API の年間の総数：totals.currentYear → totals.y<年>。数でなければ null */
export function yearTotalOf(json) {
  const t = json?.totals ?? json?.data?.totals;
  const v = num(t?.currentYear ?? (json?.year != null ? t?.[`y${json.year}`] : undefined));
  return Number.isFinite(v) && v >= 0 ? v : null;
}

function readCache() {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    return c && Array.isArray(c.entries) && c.entries.length ? c : null;
  } catch {
    return null;
  }
}
function writeCache(d) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(d));
  } catch {
    /* 保存できなくても表示は同じ */
  }
}

export class DohentaiSource {
  constructor() {
    this.last = { status: 'loading', year: null, updatedAt: null, target: TARGET, total: 0, entries: [] };
    this._listeners = new Set();
    this._p = null;
  }

  /** データが変わったら呼ばれる（ホログラム・パネルの描き直し）。戻り値で解除 */
  subscribe(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  _set(d) {
    this.last = d;
    for (const fn of this._listeners) {
      try {
        fn(d);
      } catch (e) {
        console.warn('[dohentai] listener', e);
      }
    }
    return d;
  }

  /**
   * 最新の state。ページ内で 1 回だけ API を読む（ホログラムの 10 秒ごとの切り替えでは通信しない）。
   * 失敗しても例外は投げない（render loop・ラウンジを止めない）。失敗したら次の呼び出しで取り直す。
   */
  load() {
    if (this._p) return this._p;
    this._p = loadDhtApi()
      .then(({ raw }) => {
        const d = normalizeDohentai(raw);
        if (!d) throw new Error('ranking がありません');
        writeCache(d);
        return this._set(d);
      })
      .catch((e) => {
        this._p = null;
        const c = readCache();
        console.warn(`[dohentai] ランキングを取得できませんでした（${c ? '前回取得分を表示' : '表示なし'}）`, e);
        return this._set(c ? { ...c, status: 'cached' } : { ...this.last, status: 'error', entries: [] });
      });
    return this._p;
  }
}

/** 列車・船のラウンジで共通の 1 つの state */
let shared = null;
export function sharedDohentai() {
  return (shared ??= new DohentaiSource());
}
