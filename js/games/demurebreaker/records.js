/**
 * games/demurebreaker/records.js — 【DemureBreaker】ステージごとのプレイ記録（localStorage・列車 / 船で共通）
 * ---------------------------------------------------------------------------
 * キー：forestSchoolExpress.demureBreaker.records.v2 = { version: 2, ruleVersion: 2, stages: { [stageId]: { highScore, maxCombo, playCount, perfectRuns, updatedAt } } }
 *   【Final:balance】ルール v2（2026-12-19 のスコア体系）から新しいキーに分けた。旧ルールの記録（records.v1）とはスコアの意味が違うので混ぜない。
 *   旧キー（LEGACY_RECORDS_STORAGE_KEY）は読みも書きも消しもしない（記録リセットでも残す）
 *   stageId をキーにするので、ステージを足しても既存の記録は消えない（知らない stageId の記録もそのまま残す）。
 *   HIGH SCORE … 最高スコア / MAX COMBO … 最大連続正解数 / PLAY COUNT … 最後まで遊んだ回数（TIME UP・GAME OVER。途中退出は数えない）
 *   PERFECT RUN … ライフを一度も失わずに時間切れまで到達した回数
 * 保存できない環境（プライベートモード・容量超過）・壊れたデータでも例外を外へ出さない（このページの間はメモリ上で続ける）。
 *   壊れたデータは消さずに `${key}.corrupt` へ退避してから空の記録で始める。
 * リセットはこのキーの中だけ（DIALOGUE COLLECTION・音声設定・DOHENTAI カウンターなどほかの保存データには触れない）。
 */
// 【Final:balance】旧：'forestSchoolExpress.demureBreaker.records.v1'（ルール v1 の記録。そのまま残す）
export const RECORDS_STORAGE_KEY = 'forestSchoolExpress.demureBreaker.records.v2';
export const LEGACY_RECORDS_STORAGE_KEY = 'forestSchoolExpress.demureBreaker.records.v1';
export const RECORDS_RULE_VERSION = 2; // config.js の RULE_VERSION と同じ（テストで確認）

const EMPTY = Object.freeze({ highScore: 0, maxCombo: 0, playCount: 0, perfectRuns: 0, updatedAt: null });
const nonNeg = (v) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Math.floor(Number(v)) : 0);

function defaultStorage() {
  try {
    return typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null;
  } catch {
    return null;
  }
}

export class RecordStore {
  /** @param {{ storage?: Storage | null, key?: string, now?: () => Date }} [o] */
  constructor(o = {}) {
    this.storage = 'storage' in o ? o.storage : defaultStorage();
    this.key = o.key ?? RECORDS_STORAGE_KEY;
    this.now = o.now ?? (() => new Date());
    this.stages = {};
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
      if (!v || typeof v !== 'object' || !v.stages || typeof v.stages !== 'object' || Array.isArray(v.stages)) throw new Error('invalid records');
      if (v.ruleVersion != null && v.ruleVersion !== RECORDS_RULE_VERSION) throw new Error(`rule version ${v.ruleVersion}`); // 別ルールの記録は混ぜない（退避して空で始める）
      for (const [id, r] of Object.entries(v.stages)) {
        if (!id || !r || typeof r !== 'object') continue;
        this.stages[id] = { highScore: nonNeg(r.highScore), maxCombo: nonNeg(r.maxCombo), playCount: nonNeg(r.playCount), perfectRuns: nonNeg(r.perfectRuns), updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : null };
      }
    } catch (e) {
      this.loadError = String(e?.message ?? e);
      try {
        if (raw != null) this.storage.setItem(`${this.key}.corrupt`, raw);
      } catch {}
      this.stages = {};
      console.warn('[demure-breaker] 記録を読めませんでした（空の記録で続けます）', e);
    }
  }

  _save() {
    if (!this.storage) return false;
    try {
      if (Object.keys(this.stages).length) this.storage.setItem(this.key, JSON.stringify({ version: 2, ruleVersion: RECORDS_RULE_VERSION, stages: this.stages }));
      else this.storage.removeItem(this.key);
      this.saveError = null;
      return true;
    } catch (e) {
      this.saveError = String(e?.message ?? e);
      console.warn('[demure-breaker] 記録を保存できませんでした（このページの間だけ記録します）', e);
      return false;
    }
  }

  get(stageId) {
    return { ...EMPTY, ...(this.stages[stageId] ?? {}) };
  }

  /**
   * 1 プレイの結果を記録（reason が 'timeup' / 'gameover' のときだけ）。
   * 戻り値：{ record, newRecord（ハイスコア更新）, prevHighScore }
   */
  commit(result) {
    const prev = this.get(result.stageId);
    if (result.reason !== 'timeup' && result.reason !== 'gameover') return { record: prev, newRecord: false, prevHighScore: prev.highScore };
    const score = nonNeg(result.score);
    const rec = {
      highScore: Math.max(prev.highScore, score),
      maxCombo: Math.max(prev.maxCombo, nonNeg(result.maxCombo)),
      playCount: prev.playCount + 1,
      perfectRuns: prev.perfectRuns + (result.perfect ? 1 : 0),
      updatedAt: this.now().toISOString(),
    };
    this.stages[result.stageId] = rec;
    this._save();
    return { record: { ...rec }, newRecord: score > prev.highScore, prevHighScore: prev.highScore };
  }

  /** 選択中のステージの記録だけ消す */
  resetStage(stageId) {
    const had = !!this.stages[stageId];
    delete this.stages[stageId];
    this._save();
    return had;
  }

  /** 全ステージの記録を消す（このキーだけ） */
  resetAll() {
    const n = Object.keys(this.stages).length;
    this.stages = {};
    this._save();
    return n;
  }
}
