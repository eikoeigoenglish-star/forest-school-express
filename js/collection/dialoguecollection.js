/**
 * collection/dialoguecollection.js — 【Collection】DIALOGUE COLLECTION（通常会話の収集・進捗）
 * ---------------------------------------------------------------------------
 *   DialogueRegistry … 会話 ID 台帳（data/dialogue/dialogue_registry.json。tools/build_dialogue_registry.py が作る）。
 *                       status 'active' の会話だけが対象。件数はハードコードせず、いつも台帳から数える
 *                       住人の state（乗り物・住人・開始・終了・場所）→ 会話 ID は台帳の usages で引く（字幕・音声の文字列は見ない）
 *   CollectionStore  … 取得履歴（localStorage：forestSchoolExpress.dialogueCollection.v1 = { version, heard: { 会話 ID: 初回取得日時 ISO } }）。
 *                       読めない・壊れている・保存できない環境でも例外を外へ出さない（メモリ上で動く）。
 *                       台帳に無い ID（廃止・将来の ID）も消さずに持っておく（集計は active な ID だけ）
 *   DialogueCollection … 上の 2 つをまとめる。recordState(state, vehicle)：会話を開いた（字幕を表示した）ときに 1 回呼ぶ。
 *                       出発前・元日などの限定の state（journeyOverride / calendarOverride）・睡眠・台帳に無い区間は記録しない。
 *                       同じ会話は何回聞いても 1 件。取得日時は実時間（時刻設定とは無関係）
 * three.js にも DOM にも依存しない（Node の単体テストから読める）。
 */
import { loadSpecialDialogues } from './specialdialogues.js'; // 【Final:special】限定会話の台帳（通常会話とは別。summary には入れない）
export const COLLECTION_STORAGE_KEY = 'forestSchoolExpress.dialogueCollection.v1';
export const DIALOGUE_REGISTRY_URL = './data/dialogue/dialogue_registry.json';
export const COLLECTION_CHARACTERS = Object.freeze(['rin', 'monkey', 'squirrel', 'duck', 'dog', 'cat', 'pony', 'tiger', 'rabbit']);

const usageKey = (vehicle, charId, start, end, location) => `${vehicle}|${charId}|${start}|${end}|${location}`;

export class DialogueRegistry {
  /** @param {{ characters?: string[], dialogues: object[] }} json */
  constructor(json) {
    const list = Array.isArray(json?.dialogues) ? json.dialogues : [];
    this.characters = Array.isArray(json?.characters) && json.characters.length ? [...json.characters] : [...COLLECTION_CHARACTERS];
    this.all = list.filter((d) => d && typeof d.id === 'string' && typeof d.character === 'string');
    this.active = this.all.filter((d) => d.status === 'active');
    this.byId = new Map(this.all.map((d) => [d.id, d]));
    this.byUsage = new Map();
    for (const d of this.active) for (const u of d.usages ?? []) this.byUsage.set(usageKey(u.vehicle, d.character, u.start, u.end, u.location), d.id);
  }

  /** 住人の state → 会話 ID（通常会話の区間でなければ null） */
  resolve(state, vehicle = undefined) {
    if (!state || state.sleeping || typeof state.dialogue !== 'string' || !state.dialogue) return null;
    if (state.journeyOverride || state.calendarOverride) return null; // 出発前・元日などの限定セリフ
    const v = state.vehicle ?? vehicle;
    return this.byUsage.get(usageKey(v, state.residentId, state.startMinutes, state.endMinutes, state.location)) ?? null;
  }

  /** そのキャラクターの active な会話（最初に聞ける時刻の順） */
  forCharacter(charId) {
    const first = (d) => Math.min(...(d.usages ?? []).map((u) => u.start), 1440);
    return this.active.filter((d) => d.character === charId).sort((a, b) => first(a) - first(b) || a.id.localeCompare(b.id));
  }
}

/** ブラウザの localStorage（無ければ null）。アクセスだけで例外になる環境もある */
function defaultStorage() {
  try {
    return typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null;
  } catch {
    return null;
  }
}

export class CollectionStore {
  /** @param {{ storage?: Storage | null, key?: string }} [opts] */
  constructor(opts = {}) {
    this.storage = 'storage' in opts ? opts.storage : defaultStorage();
    this.key = opts.key ?? COLLECTION_STORAGE_KEY;
    this.heard = {};
    this.loadError = null;
    this.saveError = null;
    this._load();
  }

  _load() {
    if (!this.storage) return;
    let raw = null;
    try {
      raw = this.storage.getItem(this.key);
      if (raw == null) return;
      const v = JSON.parse(raw);
      const h = v && typeof v === 'object' && v.heard && typeof v.heard === 'object' && !Array.isArray(v.heard) ? v.heard : null;
      if (!h) throw new Error('invalid collection data');
      for (const [id, at] of Object.entries(h)) if (typeof id === 'string' && id) this.heard[id] = typeof at === 'string' ? at : String(at ?? '');
    } catch (e) {
      // 壊れたデータは消さずに別のキーへ退避してから、空の履歴で続ける（アプリは止めない）
      this.loadError = String(e?.message ?? e);
      try {
        if (raw != null) this.storage.setItem(`${this.key}.corrupt`, raw);
      } catch {}
      console.warn('[collection] 取得履歴を読めませんでした（空の履歴で続けます）', e);
    }
  }

  _save() {
    if (!this.storage) return false;
    try {
      this.storage.setItem(this.key, JSON.stringify({ version: 1, heard: this.heard }));
      this.saveError = null;
      return true;
    } catch (e) {
      this.saveError = String(e?.message ?? e);
      console.warn('[collection] 取得履歴を保存できませんでした（このページの間だけ記録します）', e);
      return false;
    }
  }

  /**
   * 【DemureBreaker】取得履歴をすべて消す（localStorage のこのキーだけ。台帳・セリフ・音声・総数・ほかの保存データは触らない）。
   *   壊れたデータの退避（.corrupt）も残す。戻り値：消した件数
   */
  reset() {
    const n = Object.keys(this.heard).length;
    this.heard = {};
    if (this.storage) {
      try {
        this.storage.removeItem(this.key);
        this.saveError = null;
      } catch (e) {
        this.saveError = String(e?.message ?? e);
        console.warn('[collection] 取得履歴を消せませんでした（このページの間は空の履歴で続けます）', e);
      }
    }
    return n;
  }

  has(id) {
    return Object.prototype.hasOwnProperty.call(this.heard, id);
  }

  /** 初めてなら記録して true。何回聞いても 1 件 */
  record(id, at = new Date()) {
    if (!id || this.has(id)) return false;
    this.heard[id] = (at instanceof Date ? at : new Date(at)).toISOString();
    this._save();
    return true;
  }
}

export class DialogueCollection {
  /** @param {{ registry: DialogueRegistry, store?: CollectionStore, now?: () => Date }} opts */
  constructor(opts) {
    this.registry = opts.registry;
    this.store = opts.store ?? new CollectionStore();
    this.now = opts.now ?? (() => new Date());
    this.listeners = new Set();
    this.records = 0;
  }

  /** 会話を開いた（字幕を表示した）：通常会話なら記録。戻り値 { id, isNew } または null */
  recordState(state, vehicle = undefined) {
    const id = this.registry.resolve(state, vehicle);
    if (!id) return null;
    const isNew = this.store.record(id, this.now());
    if (isNew) {
      this.records++;
      for (const fn of this.listeners) {
        try {
          fn(id);
        } catch (e) {
          console.warn('[collection] listener', e);
        }
      }
    }
    return { id, isNew };
  }

  /** 【DemureBreaker】取得履歴のリセット（列車・船で共通の 1 つの履歴）。listener には null を渡す。戻り値：消した件数 */
  reset() {
    const n = this.store.reset();
    this.resets = (this.resets ?? 0) + 1;
    for (const fn of this.listeners) {
      try {
        fn(null);
      } catch (e) {
        console.warn('[collection] listener', e);
      }
    }
    return n;
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  heardAt(id) {
    return this.store.has(id) ? this.store.heard[id] : null;
  }

  /** 進捗（active な会話だけ。分母は台帳から数える） */
  summary() {
    const R = this.registry;
    const per = R.characters.map((c) => {
      const list = R.active.filter((d) => d.character === c);
      const got = list.filter((d) => this.store.has(d.id)).length;
      return { character: c, got, total: list.length, rate: rate(got, list.length) };
    });
    const got = per.reduce((s, p) => s + p.got, 0);
    const total = per.reduce((s, p) => s + p.total, 0);
    return { got, total, rate: rate(got, total), characters: per };
  }
}

/** 達成率（%・小数第 1 位）。分母 0 なら 0 */
export function rate(got, total) {
  return total > 0 ? Math.floor((got / total) * 1000) / 10 : 0;
}

/** "HH:MM" */
export const hhmm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

let shared = null;
let loading = null;

/** main.js から 1 回：台帳を読み込む（失敗しても例外を出さない。コレクションは使えないだけ） */
export function initDialogueCollection({ url = DIALOGUE_REGISTRY_URL, fetchFn = globalThis.fetch?.bind(globalThis), store } = {}) {
  if (shared || loading) return loading ?? Promise.resolve(shared);
  loading = (async () => {
    try {
      const res = await fetchFn(url, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      shared = new DialogueCollection({ registry: new DialogueRegistry(await res.json()), store });
      shared.special = await loadSpecialDialogues({ fetchFn }); // 【Final:special】読めなくても通常会話のコレクションは使える（null）
    } catch (e) {
      console.warn('[collection] 会話 ID 台帳を読み込めませんでした（DIALOGUE COLLECTION は使えません）', e);
      shared = null;
    }
    loading = null;
    return shared;
  })();
  return loading;
}

/** 読み込み済みのコレクション（無ければ null） */
export function getDialogueCollection() {
  return shared;
}
