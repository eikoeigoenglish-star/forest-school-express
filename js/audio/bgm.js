/**
 * audio/bgm.js — 【Voice】BGM の状態管理（今回は音源なし。次の Phase で tracks に URL を入れるだけで鳴るようにしておく）
 * ---------------------------------------------------------------------------
 * 将来の仕様（この file の動きとして実装・単体テストで確認済み。音源が無い間は state だけが動き、音は出ない）
 *   scene      … 'map' | 'train' | 'ship'（1 scene = 1 曲。tracks[scene] が null なら無音）
 *   画面遷移   … 今の BGM をフェードアウト → 終わってから遷移先の BGM をフェードイン（即時切替・クロスフェードはしない）
 *   ダッキング … ボイス再生中は「ユーザー設定の BGM 音量 × 30%」へ約 0.4 秒で下げ、ボイス終了後も約 0.4 秒で戻す
 *   BGM OFF    … 即停止（ダッキング中でも。ボイスは続く。ボイス終了後も BGM は戻らない）
 *   音量変更   … 再生中の BGM へ即時反映（ダッキング中は × 30% のまま）
 * ボイス停止 → ダッキング解除 → フェードアウト → フェードイン の順序は audiosystem.js の onSceneChange が保証する。
 * three.js にも DOM にも依存しない（Node の単体テストから読める）。
 */
export const BGM_SCENES = Object.freeze(['map', 'train', 'ship']);
export const BGM_DUCK_RATIO = 0.3;
export const BGM_DUCK_SEC = 0.4; // 0.3〜0.5 秒
export const BGM_FADE_OUT_SEC = 0.8;
export const BGM_FADE_IN_SEC = 0.8;

/** 次の Phase で音源の URL を入れる（null の間は無音。読み込みもしない） */
export const BGM_TRACKS = Object.freeze({ map: null, train: null, ship: null });

const defaultWait = (ms) => new Promise((r) => setTimeout(r, ms));

export class BgmController {
  /**
   * @param {{
   *   settings: import('./audiosettings.js').AudioSettings,
   *   tracks?: Record<string, string|null>,
   *   backend?: { load(url: string): Promise<any>, loop(handle: any, gain: number): { rampTo(v: number, sec: number): void, set(v: number): void, stop(): void } } | null,
   *   wait?: (ms: number) => Promise<void>,
   * }} opts
   */
  constructor(opts) {
    this.settings = opts.settings;
    this.tracks = { ...BGM_TRACKS, ...(opts.tracks ?? {}) };
    this.backend = opts.backend ?? null;
    this.wait = opts.wait ?? defaultWait;
    this.scene = null;
    this.ducked = false;
    this.track = null; // { scene, loop }
    this.phase = 'idle'; // 'idle' | 'silent'（音源なし）| 'off'（BGM OFF）| 'fading-out' | 'fading-in' | 'playing'
    this.token = 0;
    this.buffers = new Map();
    this.log = [];
  }

  _note(type, data = {}) {
    this.log.push({ type, scene: this.scene, ...data });
    if (this.log.length > 200) this.log.shift();
  }

  /** 今の目標音量（0〜1）：OFF = 0、ON = 設定音量（ダッキング中は × 30%） */
  targetGain() {
    if (!this.settings.bgmEnabled) return 0;
    return this.settings.bgmGain * (this.ducked ? BGM_DUCK_RATIO : 1);
  }

  /** 画面（MAP / Train / Ship）の BGM へ。今の曲をフェードアウトし終えてから次の曲をフェードイン */
  async setScene(scene) {
    if (!BGM_SCENES.includes(scene) || scene === this.scene) return false;
    const token = ++this.token;
    const from = this.scene;
    this.scene = scene;
    this._note('scene', { from, to: scene });
    const prev = this.track;
    if (prev) {
      this.phase = 'fading-out';
      prev.loop.rampTo(0, BGM_FADE_OUT_SEC);
      this._note('fade-out', { track: prev.scene, sec: BGM_FADE_OUT_SEC });
      await this.wait(BGM_FADE_OUT_SEC * 1000);
      prev.loop.stop();
      if (this.track === prev) this.track = null;
    }
    if (token !== this.token) return false; // 途中で別の遷移・OFF
    await this._startScene(scene, token);
    return true;
  }

  async _startScene(scene, token) {
    if (!this.settings.bgmEnabled) {
      this.phase = 'off';
      return;
    }
    const url = this.tracks[scene];
    if (!url || !this.backend) {
      this.phase = 'silent'; // 音源なし（今回の Phase）
      return;
    }
    let buf = this.buffers.get(url);
    if (!buf) {
      try {
        buf = await this.backend.load(url);
        this.buffers.set(url, buf);
      } catch (e) {
        console.warn(`[bgm] BGM を読み込めませんでした: ${url}`, e);
        this.phase = 'silent';
        return;
      }
    }
    if (token !== this.token || this.scene !== scene || !this.settings.bgmEnabled) return;
    const loop = this.backend.loop(buf, 0);
    this.track = { scene, loop };
    this.phase = 'fading-in';
    loop.rampTo(this.targetGain(), BGM_FADE_IN_SEC);
    this._note('fade-in', { track: scene, to: this.targetGain(), sec: BGM_FADE_IN_SEC });
    await this.wait(BGM_FADE_IN_SEC * 1000);
    if (token === this.token && this.track?.loop === loop) this.phase = 'playing';
  }

  /** ボイスの再生開始・終了（audiosystem.js から）。約 0.4 秒で × 30% へ / 設定音量へ */
  setDucked(on) {
    on = !!on;
    if (on === this.ducked) return;
    this.ducked = on;
    this._note(on ? 'duck' : 'unduck', { to: this.targetGain(), sec: BGM_DUCK_SEC });
    this.track?.loop.rampTo(this.targetGain(), BGM_DUCK_SEC);
  }

  /** 設定の変更（audiosettings.js の購読から） */
  onSettings(changed) {
    if (changed.includes('bgmEnabled')) {
      if (!this.settings.bgmEnabled) {
        this.token++; // 途中のフェードを取り消す
        const t = this.track;
        this.track = null;
        if (t) {
          t.loop.set(0);
          t.loop.stop();
        }
        this.phase = 'off';
        this._note('off');
        return;
      }
      this._note('on');
      if (this.scene && !this.track) this._startScene(this.scene, ++this.token);
      return;
    }
    if (changed.includes('bgmVolume')) {
      this._note('volume', { to: this.targetGain() });
      this.track?.loop.set(this.targetGain()); // 即時反映
    }
  }

  snapshot() {
    return { scene: this.scene, phase: this.phase, ducked: this.ducked, targetGain: this.targetGain(), hasTrack: !!this.track, tracks: { ...this.tracks } };
  }
}
