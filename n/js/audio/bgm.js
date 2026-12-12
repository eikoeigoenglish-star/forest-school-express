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
 * 【BGM】音源の接続（BGM_SOURCES）：MAP = audio/bgm/map.mp3（日本各地の旅）、Train / Ship = audio/bgm/interior.mp3（ラウンジの午後）。
 *   同じ音源の scene へ移るとき（Train ⇄ Ship）は曲を頭から再生し直さず、今の再生位置のまま続ける。
 *   ブラウザの autoplay 制限で再生できなかったとき（backend が NotAllowedError）は phase 'blocked' で待ち、
 *   最初のユーザー操作（audiosystem.js の gesture → retry()）で今の画面の BGM を始める。エラー表示・警告ダイアログは出さない。
 *   読み込めない BGM（404 など）は console.warn だけで phase 'silent'（アプリ本体・ボイスは通常どおり）。同じ URL は読み直さない。
 * 【Portal】hold(true / false)：Promotion Video・旅人ラジオの再生中は BGM を一時停止し、プレイヤーを閉じたら同じ再生位置から再開する
 *   （<audio> を pause するだけで currentTime は戻さない。頭から再生し直さない）。止めている間は autoplay の retry・ON への切り替えでも鳴らさない。
 * three.js にも DOM にも依存しない（Node の単体テストから読める）。
 */
export const BGM_SCENES = Object.freeze(['map', 'train', 'ship']);
export const BGM_DUCK_RATIO = 0.3;
export const BGM_DUCK_SEC = 0.4; // 0.3〜0.5 秒
export const BGM_FADE_OUT_SEC = 0.8;
export const BGM_FADE_IN_SEC = 0.8;

/** BgmController の既定（tracks を渡さないとき）：無音。読み込みもしない（単体テスト・音源なしの構成） */
export const BGM_TRACKS = Object.freeze({ map: null, train: null, ship: null });
/** 【BGM】production の音源（main.js が bgmTracks として渡す。index.html からの相対パス・MP3 は添付のバイト列そのまま） */
export const BGM_SOURCES = Object.freeze({ map: './audio/bgm/map.mp3', train: './audio/bgm/interior.mp3', ship: './audio/bgm/interior.mp3' });

const isBlocked = (e) => e?.name === 'NotAllowedError';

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
    this.failed = new Set(); // 【BGM】読み込めなかった URL（読み直さない）
    this.held = false; // 【Portal】Promotion Video・旅人ラジオの再生中は一時停止（hold）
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
    // 【BGM】同じ音源（Train ⇄ Ship）：フェードも頭出しもせず、今の再生位置のまま続ける
    if (prev && this.tracks[scene] && prev.url === this.tracks[scene]) {
      prev.scene = scene;
      if (this.phase === 'fading-out') {
        prev.loop.rampTo(this.targetGain(), BGM_FADE_IN_SEC); // フェードアウトの途中で戻ってきた：同じ位置から戻す
        this.phase = 'playing';
      }
      this._note('keep', { track: scene, url: prev.url });
      return true;
    }
    if (prev) {
      this.phase = 'fading-out';
      prev.loop.rampTo(0, BGM_FADE_OUT_SEC);
      this._note('fade-out', { track: prev.scene, sec: BGM_FADE_OUT_SEC });
      await this.wait(BGM_FADE_OUT_SEC * 1000);
      if (token !== this.token) return false; // 【BGM】途中で別の遷移・OFF：今の曲の扱いは新しい方に任せる（同じ音源なら続ける）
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
    if (this.failed.has(url)) {
      this.phase = 'silent';
      return;
    }
    let buf = this.buffers.get(url);
    if (!buf) {
      try {
        buf = await this.backend.load(url);
        this.buffers.set(url, buf);
      } catch (e) {
        console.warn(`[bgm] BGM を読み込めませんでした（BGM なしで続けます）: ${url}`, e);
        this.failed.add(url);
        if (token === this.token) this.phase = 'silent';
        return;
      }
    }
    if (token !== this.token || this.scene !== scene || !this.settings.bgmEnabled) return;
    await this._begin(scene, url, buf, token);
  }

  /** 【BGM】読み込み済みの音源をループ再生してフェードイン（autoplay 制限なら 'blocked' で次のユーザー操作を待つ） */
  async _begin(scene, url, buf, token) {
    let loop;
    try {
      loop = this.backend.loop(buf, 0);
    } catch (e) {
      this._onStartError(e, url);
      return;
    }
    this.track = { scene, url, loop };
    loop.ready?.catch?.((e) => {
      if (this.track?.loop !== loop) return;
      this.track = null;
      try {
        loop.stop();
      } catch {}
      this._onStartError(e, url);
    });
    this.phase = 'fading-in';
    loop.rampTo(this.targetGain(), BGM_FADE_IN_SEC);
    this._note('fade-in', { track: scene, to: this.targetGain(), sec: BGM_FADE_IN_SEC });
    await this.wait(BGM_FADE_IN_SEC * 1000);
    if (token === this.token && this.track?.loop === loop) this.phase = 'playing';
  }

  _onStartError(e, url) {
    if (isBlocked(e)) {
      this.phase = 'blocked'; // autoplay 制限：設定は ON のまま。最初のユーザー操作で retry()
      this._note('blocked', { url });
      return;
    }
    console.warn(`[bgm] BGM を再生できませんでした（BGM なしで続けます）: ${url}`, e);
    this.phase = 'silent';
  }

  /** 【BGM】ユーザー操作の中で呼ぶ（audiosystem.js）：autoplay 制限で止まっていた今の画面の BGM を始める */
  retry() {
    if (this.held) return false; // 【Portal】動画・ラジオのプレイヤーを閉じるまで鳴らさない
    if (this.phase !== 'blocked' || !this.scene || !this.settings.bgmEnabled || this.track) return false;
    const url = this.tracks[this.scene];
    const buf = url && this.buffers.get(url);
    const token = ++this.token;
    this._note('retry', { url });
    if (buf) this._begin(this.scene, url, buf, token); // 読み込み済み：ユーザー操作の中で同期的に play()
    else this._startScene(this.scene, token);
    return true;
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
      if (this.held) return; // 【Portal】プレイヤーを閉じたとき（hold(false)）に始める
      if (this.scene && !this.track) this._startScene(this.scene, ++this.token);
      return;
    }
    if (changed.includes('bgmVolume')) {
      this._note('volume', { to: this.targetGain() });
      this.track?.loop.set(this.targetGain()); // 即時反映
    }
  }

  /**
   * 【Portal】動画・ラジオの再生中の一時停止（true）と再開（false）。再開は止めた位置から（約 0.8 秒でフェードイン）。
   * backend の loop handle が pause / resume を持たない（buffer のループ・テストの fake）ときは音量 0 ⇄ 設定音量で代える。
   */
  hold(on) {
    on = !!on;
    if (on === this.held) return false;
    this.held = on;
    const t = this.track;
    if (on) {
      this._note('hold', { position: t?.loop.el?.currentTime ?? null });
      if (t) {
        t.loop.set(0);
        t.loop.pause?.();
      }
      return true;
    }
    this._note('release', { position: t?.loop.el?.currentTime ?? null });
    if (t) {
      t.loop.resume?.();
      t.loop.rampTo(this.targetGain(), BGM_FADE_IN_SEC);
    } else if (this.phase === 'blocked') this.retry();
    else if (this.scene && this.settings.bgmEnabled && this.phase !== 'silent' && this.phase !== 'fading-out') this._startScene(this.scene, ++this.token);
    return true;
  }

  snapshot() {
    // 【Portal】held：動画・ラジオの再生中の一時停止
    return { scene: this.scene, phase: this.phase, held: this.held, ducked: this.ducked, targetGain: this.targetGain(), hasTrack: !!this.track, track: this.track ? { scene: this.track.scene, url: this.track.url ?? null } : null, tracks: { ...this.tracks } };
  }
}
