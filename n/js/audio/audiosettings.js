/**
 * audio/audiosettings.js — 【Voice】音声設定（BGM / キャラクターボイス）の状態・保存・復元
 * ---------------------------------------------------------------------------
 * 設定は 4 つだけ：BGM ON/OFF・BGM 音量・ボイス ON/OFF・ボイス音量（音量は 0〜100 の整数 %）。
 *   初回（保存なし・壊れた値）：BGM ON / 20%・ボイス ON / 100%（【UX】BGM の初期音量 50% → 20%。保存済みの値はそのまま使う）
 *   変更は set() の時点で即時反映（購読者へ通知）・即時保存（localStorage）。「保存」「適用」は無い
 *   localStorage が使えない環境（プライベートモード・容量超過・Node）でも例外を外へ出さない（メモリ上の値で動く）
 * 【Portal】SE（効果音）の ON/OFF・音量を追加（初回 ON / 20%）。保存済みの設定に SE の項目が無い既存ユーザーは、BGM・ボイスの値はそのままで SE だけ初期値を補う。
 * 会話・吹き出しなどの状態は保存しない（リロード後に復元するのは音声設定だけ）。
 * three.js にも DOM にも依存しない（Node の単体テストから読める）。
 */
export const AUDIO_SETTINGS_KEY = 'forestSchoolExpress.audioSettings.v1';

export const AUDIO_DEFAULTS = Object.freeze({
  bgmEnabled: true,
  bgmVolume: 20, // 【UX】初回だけの既定値（50 → 20）。localStorage に保存済みの音量は書き換えない
  voiceEnabled: true,
  voiceVolume: 100,
  seEnabled: true, // 【Portal】SE（ホログラム起動音など）。初回 ON
  seVolume: 20, // 【Portal】SE の初回音量 20%
});

const clampPct = (v, fallback) => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isFinite(n)) return fallback;
  return Math.min(100, Math.max(0, Math.round(n)));
};
const bool = (v, fallback) => (typeof v === 'boolean' ? v : fallback);

/** 任意の値 → 正しい形の設定（足りない・壊れた項目は初期値） */
export function normalizeAudioSettings(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    bgmEnabled: bool(r.bgmEnabled, AUDIO_DEFAULTS.bgmEnabled),
    bgmVolume: clampPct(r.bgmVolume, AUDIO_DEFAULTS.bgmVolume),
    voiceEnabled: bool(r.voiceEnabled, AUDIO_DEFAULTS.voiceEnabled),
    voiceVolume: clampPct(r.voiceVolume, AUDIO_DEFAULTS.voiceVolume),
    seEnabled: bool(r.seEnabled, AUDIO_DEFAULTS.seEnabled), // 【Portal】保存に無ければ ON
    seVolume: clampPct(r.seVolume, AUDIO_DEFAULTS.seVolume), // 【Portal】保存に無ければ 20%
  };
}

/** ブラウザの localStorage（無ければ null）。アクセスだけで例外になる環境もある */
function defaultStorage() {
  try {
    return typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null;
  } catch {
    return null;
  }
}

export class AudioSettings {
  /** @param {{ storage?: Storage | null, key?: string }} [opts] storage を渡すとそれを使う（テスト用） */
  constructor(opts = {}) {
    this.storage = 'storage' in opts ? opts.storage : defaultStorage();
    this.key = opts.key ?? AUDIO_SETTINGS_KEY;
    this.listeners = new Set();
    this.restored = false;
    this.values = this._load();
  }

  _load() {
    if (!this.storage) return { ...AUDIO_DEFAULTS };
    try {
      const s = this.storage.getItem(this.key);
      if (s == null) return { ...AUDIO_DEFAULTS };
      const v = normalizeAudioSettings(JSON.parse(s));
      this.restored = true;
      return v;
    } catch (e) {
      console.warn('[audio] 音声設定を読めませんでした。初期値を使います', e);
      return { ...AUDIO_DEFAULTS };
    }
  }

  _save() {
    if (!this.storage) return false;
    try {
      this.storage.setItem(this.key, JSON.stringify(this.values));
      return true;
    } catch (e) {
      console.warn('[audio] 音声設定を保存できませんでした', e);
      return false;
    }
  }

  get bgmEnabled() { return this.values.bgmEnabled; }
  get bgmVolume() { return this.values.bgmVolume; }
  get voiceEnabled() { return this.values.voiceEnabled; }
  get voiceVolume() { return this.values.voiceVolume; }
  get seEnabled() { return this.values.seEnabled; } // 【Portal】
  get seVolume() { return this.values.seVolume; } // 【Portal】
  /** 0〜1 のゲイン（BGM はユーザー設定の音量そのもの。ダッキングは bgm.js が掛ける） */
  get bgmGain() { return this.values.bgmVolume / 100; }
  get voiceGain() { return this.values.voiceVolume / 100; }
  get seGain() { return this.values.seVolume / 100; } // 【Portal】

  snapshot() {
    return { ...this.values };
  }

  /**
   * 一部を変える（即時反映・即時保存）。値は正規化してから（範囲外・NaN は丸める / 無視する）。
   * @returns {string[]} 実際に変わった項目
   */
  set(patch) {
    const next = normalizeAudioSettings({ ...this.values, ...patch });
    const changed = Object.keys(next).filter((k) => next[k] !== this.values[k]);
    if (!changed.length) return changed;
    const prev = this.values;
    this.values = next;
    this._save();
    for (const fn of [...this.listeners]) {
      try {
        fn(this.snapshot(), prev, changed);
      } catch (e) {
        console.warn('[audio] 設定の購読者でエラー', e);
      }
    }
    return changed;
  }

  /** 変更の購読（fn(values, prev, changedKeys)）。戻り値で解除 */
  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}
