/**
 * audio/audiosystem.js — 【Voice】音声まわりの組み立て（ページに 1 つ）：設定・voice manifest・会話ボイス・BGM・タブ非表示
 * ---------------------------------------------------------------------------
 *   initAudioSystem()        … main.js から 1 回。manifest を fetch（小さい JSON 1 つ。音声は読み込まない）
 *   getAudioSystem()         … 室内（train.js の TalkVoice）・設定 UI から
 *   attachTalkVoice(interior)… train.js の build() から（system が無くても安全に何もしない）
 *   onSceneChange(scene)     … 画面遷移（'map' | 'train' | 'ship'）：ボイス即停止 → ダッキング解除 → BGM フェードアウト → フェードイン
 * 停止の条件のうち、画面に依らないもの（タブ非表示・ボイス OFF）はここで扱う。タブを再表示しても自動再開しない。
 * 【BGM】bgmBackend（webaudiobackend.js の mediaBgm()）と bgmTracks（bgm.js の BGM_SOURCES）を渡すと BGM が鳴る。
 *   autoplay 制限：最初のユーザー操作（pointerdown / keydown / touchend）で backend.unlock() → bgm.retry()。
 *   ダッキングは既存の onActivity → bgm.setDucked をそのまま使う（BGM 用に別の仕組みは作らない）。
 */
import { AudioSettings } from './audiosettings.js';
import { VoiceCatalog, VOICE_MANIFEST_URL } from './voicecatalog.js';
import { VoicePlayer } from './voiceplayer.js';
import { BgmController } from './bgm.js';
import { TalkVoice } from './talkvoice.js';

export class AudioSystem {
  /**
   * @param {{ settings?: AudioSettings, backend: object, catalog?: VoiceCatalog | null, bgmTracks?: object, wait?: (ms: number) => Promise<void>, doc?: Document | null }} opts
   */
  constructor(opts) {
    this.settings = opts.settings ?? new AudioSettings();
    this.backend = opts.backend;
    this.catalog = opts.catalog ?? null;
    this.manifestStatus = this.catalog ? 'ready' : 'idle';
    this.talkVoices = new Set();
    this.scene = null;
    this.bgm = new BgmController({ settings: this.settings, backend: opts.bgmBackend ?? (this.backend?.loop ? this.backend : null), tracks: opts.bgmTracks, wait: opts.wait });
    this.player = new VoicePlayer({
      backend: this.backend,
      resolveUrl: (id) => this.catalog?.urlFor(id) ?? null,
      getGain: () => this.settings.voiceGain,
      isEnabled: () => this.settings.voiceEnabled,
      onActivity: (playing) => this.bgm.setDucked(playing && this.settings.voiceEnabled), // ボイス再生中だけ BGM を下げる
    });
    this._unsub = this.settings.subscribe((v, prev, changed) => this._onSettings(changed));
    const doc = 'doc' in opts ? opts.doc : globalThis.document ?? null;
    // 【BGM】autoplay 制限：ユーザー操作のたびに（止まっているときだけ）今の画面の BGM を始める。警告・ダイアログは出さない
    const win = 'win' in opts ? opts.win : globalThis.window ?? null;
    if (win?.addEventListener) {
      this._onGesture = () => {
        this.backend?.unlock?.();
        this.bgm.retry();
      };
      for (const t of ['pointerdown', 'keydown', 'touchend']) win.addEventListener(t, this._onGesture, { capture: true, passive: true });
    }
    if (doc?.addEventListener) {
      this._onVisibility = () => {
        if (doc.visibilityState === 'hidden') this.player.stop('tab-hidden'); // 再表示しても再開しない
      };
      doc.addEventListener('visibilitychange', this._onVisibility);
    }
  }

  _onSettings(changed) {
    if (changed.includes('voiceEnabled')) {
      if (!this.settings.voiceEnabled) {
        this.player.stop('voice-off'); // 即停止 → onActivity(false) でダッキング解除（BGM は設定音量へ）
        this.bgm.setDucked(false);
      } else for (const t of this.talkVoices) t.invalidate(); // 途中から再生はしない（次の E から）。preload だけやり直す
    }
    if (changed.includes('voiceVolume')) this.player.applyGain(); // 再生中の音声へ即時反映
    if (changed.includes('bgmEnabled') || changed.includes('bgmVolume')) this.bgm.onSettings(changed);
  }

  /** voice manifest を読み込む（失敗してもテキスト会話は動く。console.warn だけ） */
  async loadManifest(url = VOICE_MANIFEST_URL) {
    if (this.catalog) return this.catalog;
    this.manifestStatus = 'loading';
    try {
      const abs = new URL(url, globalThis.location?.href ?? 'http://localhost/').href;
      const res = await fetch(abs);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const cat = new VoiceCatalog(await res.json(), { baseUrl: abs });
      if (cat.errors.length) console.warn('[voice] voice manifest の問題', cat.errors);
      this.catalog = cat;
      this.manifestStatus = 'ready';
      for (const t of this.talkVoices) t.invalidate();
    } catch (e) {
      this.manifestStatus = 'failed';
      console.warn('[voice] voice manifest を読み込めませんでした（ボイスなしで会話します）', e);
    }
    return this.catalog;
  }

  attach(interior) {
    const t = new TalkVoice(interior, () => this);
    this.talkVoices.add(t);
    return t;
  }

  /** 画面遷移：ボイス即停止 → ダッキング解除 → 今の BGM をフェードアウト → 遷移先の BGM をフェードイン */
  onSceneChange(scene) {
    this.player.stop(`scene:${scene}`);
    this.bgm.setDucked(false);
    this.scene = scene;
    return this.bgm.setScene(scene);
  }

  snapshot() {
    return { settings: this.settings.snapshot(), manifest: this.manifestStatus, voices: this.catalog?.size ?? 0, scene: this.scene, voice: this.player.snapshot(), bgm: this.bgm.snapshot() };
  }
}

let system = null;

export function initAudioSystem(opts) {
  if (!system) system = new AudioSystem(opts);
  return system;
}

export function getAudioSystem() {
  return system;
}

/** train.js の build() から：system が無い（Node のテストなど）ときも安全な TalkVoice（getSystem が null を返すと何もしない） */
export function attachTalkVoice(interior) {
  if (system) return system.attach(interior);
  return new TalkVoice(interior, getAudioSystem);
}
