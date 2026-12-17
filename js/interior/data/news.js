/**
 * interior/data/news.js — 【DemureBreaker】ホログラムの「News」スライドの文言（外部 JSON：GAS の公開 endpoint）
 * ---------------------------------------------------------------------------
 * 取得元：Google スプレッドシート summary2027 の J2〜J4 を GAS が JSON で公開（NEWS_API_URL）。
 *   実際のレスポンス（2026-12-17 23:52 JST に受領した本文で確認）：
 *     { ok: true, schemaVersion: 1, generatedAt, year, date, totals, progress, validation, ranking: [...],
 *       news3: ["…", "…", "…"] }   ← J2・J3・J4 の順の文字列の配列。ニュースはこの news3 だけを読む
 *   ・空欄（空文字・空白だけ・null）は飛ばす。並びは配列の順（= 登録順）のまま
 *   ・文字列以外（数値など）は文字列にする。オブジェクト・配列は捨てる。長すぎる文言は 120 文字で切る
 *   ・文言は Canvas の fillText で描く（HTML として解釈しない）
 * 既存の DOHENTAI カウンター・走行距離は別のデプロイ（progress.js の PROGRESS_API_URL）から従来どおり 1 回だけ取得する。
 *   この endpoint とは URL が違うため応答は共有できない（ニュース用に 1 回・以後 NEWS_REFRESH_MS ごとに 1 回だけ追加で通信）。
 * 通信：ページで 1 つの NewsSource を列車・船で共有。最初の 1 回 + ページが表示中のときだけ 10 分ごとに取り直す
 *   （毎フレームの通信はしない）。失敗・タイムアウト・不正な JSON・news3 が無い ときは例外を出さず、
 *   直近の正常なニュース（このページで取得したもの → 無ければ localStorage の前回分）を表示し続ける。
 *   スプレッドシートの文言を変えれば、次の取得（再読み込み、または 10 分以内）で反映される（アプリの再デプロイ不要）。
 * 確認用：?newsApi=<url> で取得先を差し替え（QA のモック）。?newsApi=off で通信しない。
 */
import { fetchPublicJson } from '../../progress.js';

export const NEWS_API_URL = 'https://script.google.com/macros/s/AKfycbwadfxKNnJYN2WCGkoz1ExqdZx4LKr06M5Gbtw-q6IR1mwhn3n3T72v8tkkaJwV5BGe/exec';
export const NEWS_FIELD = 'news3';
export const NEWS_REFRESH_MS = 10 * 60 * 1000;
export const NEWS_TIMEOUT_MS = 12000;
export const NEWS_MAX_ITEMS = 3;
export const NEWS_MAX_CHARS = 120;
const CACHE_KEY = 'dht.news.lastGood.v1';

/**
 * API の JSON → ニュースの文字列の配列（空欄は飛ばす・順はそのまま）。news3 が配列でなければ null（＝取得失敗扱い）
 * ok:false も null。すべて空欄なら []（＝お知らせなし）
 */
export function normalizeNews(json) {
  if (!json || typeof json !== 'object' || json.ok === false) return null;
  const list = json[NEWS_FIELD] ?? json.data?.[NEWS_FIELD];
  if (!Array.isArray(list)) return null;
  const out = [];
  for (const v of list.slice(0, NEWS_MAX_ITEMS)) {
    if (v == null || typeof v === 'object') continue;
    const t = String(v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!t) continue;
    out.push(t.length > NEWS_MAX_CHARS ? `${t.slice(0, NEWS_MAX_CHARS - 1)}…` : t);
  }
  return out;
}

function readCache(storage) {
  try {
    const c = JSON.parse(storage?.getItem(CACHE_KEY) || 'null');
    return c && Array.isArray(c.items) && c.items.every((t) => typeof t === 'string') ? c : null;
  } catch {
    return null;
  }
}
function writeCache(storage, d) {
  try {
    storage?.setItem(CACHE_KEY, JSON.stringify({ items: d.items, updatedAt: d.updatedAt }));
  } catch {
    /* 保存できなくても表示は同じ */
  }
}
function defaultStorage() {
  try {
    return typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null;
  } catch {
    return null;
  }
}

/**
 * state：{ status: 'loading'|'live'|'cached'|'empty'|'error', items: string[], updatedAt, fetchedAt, source }
 *   live   … 取得できた（items は 1 件以上）
 *   empty  … 取得できたが J2〜J4 がすべて空欄
 *   cached … 取得できなかったので直近の正常な値（このページ・または前回の localStorage）を表示中
 *   error  … 取得できず、表示できる値も無い
 */
export class NewsSource {
  /** @param {{ fetchJson?: (url:string, o:object)=>Promise<{raw:any}>, url?: string, storage?: Storage|null, refreshMs?: number, now?: ()=>number, visible?: ()=>boolean }} [o] */
  constructor(o = {}) {
    this.fetchJson = o.fetchJson ?? ((url, opts) => fetchPublicJson(url, opts));
    this.url = o.url ?? NEWS_API_URL;
    this.storage = 'storage' in o ? o.storage : defaultStorage();
    this.refreshMs = o.refreshMs ?? NEWS_REFRESH_MS;
    this.now = o.now ?? (() => Date.now());
    this.visible = o.visible ?? (() => typeof document === 'undefined' || document.visibilityState !== 'hidden');
    this.last = { status: 'loading', items: [], updatedAt: null, fetchedAt: null, source: null };
    this.good = null; // 直近の正常な値（このページで取得したもの）
    this.requests = 0;
    this.failures = 0;
    this._listeners = new Set();
    this._p = null;
    this._timer = null;
  }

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
        console.warn('[news] listener', e);
      }
    }
    return d;
  }

  /** 1 回取得する（同時に 2 回は投げない）。失敗しても例外を出さない */
  load() {
    if (this._p) return this._p;
    if (this.url === 'off') return Promise.resolve(this._fallback(new Error('newsApi=off')));
    this.requests++;
    this._p = Promise.resolve()
      .then(() => this.fetchJson(this.url, { timeoutMs: NEWS_TIMEOUT_MS }))
      .then(({ raw }) => {
        const items = normalizeNews(raw);
        if (!items) throw new Error(`${NEWS_FIELD} がありません`);
        const d = { status: items.length ? 'live' : 'empty', items, updatedAt: raw?.generatedAt ?? null, fetchedAt: this.now(), source: 'api' };
        this.good = d;
        writeCache(this.storage, d);
        return this._set(d);
      })
      .catch((e) => this._fallback(e))
      .finally(() => {
        this._p = null;
      });
    return this._p;
  }

  _fallback(e) {
    this.failures++;
    const g = this.good ?? (() => {
      const c = readCache(this.storage);
      return c ? { items: c.items, updatedAt: c.updatedAt ?? null } : null;
    })();
    console.warn(`[news] ニュースを取得できませんでした（${g ? '直近の正常なニュースを表示' : '表示なし'}）`, e?.message ?? e);
    if (g) return this._set({ status: g.items.length ? 'cached' : 'empty', items: g.items, updatedAt: g.updatedAt, fetchedAt: this.last.fetchedAt, source: 'cache' });
    return this._set({ status: 'error', items: [], updatedAt: null, fetchedAt: null, source: null });
  }

  /** 最初の取得と、表示中だけの定期更新（10 分ごと）。何度呼んでも 1 つのタイマー */
  start() {
    if (this._timer) return;
    this.load();
    this._timer = setInterval(() => {
      if (this.visible()) this.load();
    }, this.refreshMs);
  }

  stop() {
    clearInterval(this._timer);
    this._timer = null;
  }
}

let shared = null;
/** 列車・船のラウンジで共通の 1 つ（?newsApi= で取得先を差し替え） */
export function sharedNews() {
  if (shared) return shared;
  let url = NEWS_API_URL;
  try {
    const q = new URLSearchParams(globalThis.location?.search ?? '');
    if (q.get('newsApi')) url = q.get('newsApi');
  } catch {}
  return (shared = new NewsSource({ url }));
}
