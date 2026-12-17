/**
 * games/demurebreaker/gameaudio.js — 【DemureBreaker】ゲームの BGM・SE・電子音（既存の音声設定・Web Audio の backend を使う）
 * ---------------------------------------------------------------------------
 *   enter()  … 車内の BGM を一時停止（AudioSystem.mediaPlay('game')：ボイス停止・SE 停止・BGM hold）。ゲームの BGM・SE を読み込み始める
 *   bgmStart / bgmStop … ゲームの BGM（<audio> loop のストリーミング。既存 BGM と同じ仕組みの別の要素）。二重には鳴らさない
 *   se(id)   … SE（既存の SeController を別インスタンスで。同じ SE は重ねない・SE の ON/OFF と音量に従う）
 *   beep(f)  … 残り時間の警告・3, 2, 1, GO! の電子音（OscillatorNode。SE の ON/OFF・音量 × 0.5）
 *   exit()   … ゲームの BGM・SE を止め、車内の BGM を元の位置から再開（mediaClose）
 * BGM の ON/OFF・音量は既存の設定（bgmEnabled・bgmVolume）にその場で従う。
 * 音を出せない（AudioSystem が無い・autoplay 制限・読み込み失敗）ときも例外を外へ出さない（ゲームは止まらない）。
 * 再生はすべてユーザー操作（START・カードのタップ）の後に始まる。
 */
import { SeController } from '../../audio/se.js';
import { DB_AUDIO } from './config.js';

export class GameAudio {
  /** @param {{ getSystem: () => object | null, audio?: typeof DB_AUDIO }} o */
  constructor(o) {
    this.getSystem = o.getSystem;
    this.cfg = o.audio ?? DB_AUDIO;
    this.sys = null;
    this.se = null;
    this.bgmEl = null;
    this.bgmHandle = null;
    this.bgmWanted = false;
    this.entered = false;
    this.beeps = 0;
    this.log = [];
    this._unsub = null;
  }

  _note(type, extra = {}) {
    this.log.push({ type, t: Math.round(globalThis.performance?.now?.() ?? 0), ...extra });
    if (this.log.length > 200) this.log.shift();
  }

  get settings() {
    return this.sys?.settings ?? null;
  }

  /** ゲーム画面を開いた（ユーザー操作の中） */
  enter() {
    if (this.entered) return;
    this.entered = true;
    this.sys = this.getSystem?.() ?? null;
    const sys = this.sys;
    if (!sys) return this._note('no-audio-system');
    try {
      sys.backend?.unlock?.();
      sys.mediaPlay?.('game'); // 車内の BGM を止める（重ねない）・ボイスを止める・ボイスを新しく鳴らさない
    } catch (e) {
      console.warn('[demure-breaker] 車内の音声を止められませんでした', e);
    }
    if (sys.backend) {
      this.se = new SeController({ settings: sys.settings, backend: sys.backend, sources: this.cfg.se });
      for (const id of Object.keys(this.cfg.se)) this.se.preload(id);
    }
    this._unsub = sys.settings?.subscribe?.((v, prev, changed) => {
      if (changed.includes('bgmEnabled') || changed.includes('bgmVolume')) this._applyBgmGain();
      if (changed.includes('seEnabled') || changed.includes('seVolume')) this.se?.onSettings(changed);
    });
    this._note('enter');
  }

  _bgmGain() {
    const s = this.settings;
    return s && s.bgmEnabled ? s.bgmGain : 0;
  }

  _applyBgmGain() {
    if (!this.bgmHandle) {
      if (this.bgmWanted && this._bgmGain() > 0) this.bgmStart(); // OFF → ON
      return;
    }
    if (!this.settings?.bgmEnabled) {
      this.bgmHandle.stop();
      this.bgmHandle = null;
      this._note('bgm-off');
      return;
    }
    this.bgmHandle.set(this._bgmGain());
  }

  /** ゲームの BGM を頭から（鳴っていれば何もしない） */
  async bgmStart() {
    this.bgmWanted = true;
    const sys = this.sys;
    if (!sys?.backend?.mediaBgm || this.bgmHandle) return;
    if (!this.settings?.bgmEnabled) return this._note('bgm-skip-off');
    try {
      const media = sys.backend.mediaBgm();
      if (!this.bgmEl) this.bgmEl = await media.load(this.cfg.bgm);
      if (!this.bgmWanted || this.bgmHandle || !this.entered) return;
      this.bgmHandle = media.loop(this.bgmEl, this._bgmGain());
      this.bgmHandle.ready?.catch?.((e) => this._note('bgm-play-failed', { e: String(e?.name ?? e) }));
      this._note('bgm-start');
    } catch (e) {
      this._note('bgm-failed', { e: String(e?.message ?? e) });
      console.warn('[demure-breaker] BGM を再生できませんでした（音なしで続けます）', e);
    }
  }

  bgmStop() {
    this.bgmWanted = false;
    if (this.bgmHandle) {
      try {
        this.bgmHandle.stop();
      } catch {}
      this.bgmHandle = null;
      this._note('bgm-stop');
    }
  }

  get bgmPlaying() {
    return !!this.bgmHandle && !!this.bgmEl && !this.bgmEl.paused;
  }

  se_(id) {
    if (!this.se) return 'no-audio';
    const r = this.se.play(id);
    this._note('se', { id, r });
    return r;
  }

  /** SE（同じ SE は重ねない）。戻り値：SeController.play の結果 */
  play(id) {
    try {
      return this.se_(id);
    } catch (e) {
      console.warn('[demure-breaker] SE エラー', e);
      return 'error';
    }
  }

  stopSe(id) {
    this.se?.stop(id);
  }

  /** 短い電子音（f Hz・ms ミリ秒）。SE が OFF なら鳴らさない */
  beep(freq = 880, ms = 110, type = 'square') {
    const s = this.settings;
    const be = this.sys?.backend;
    if (!s || !be || !s.seEnabled) return false;
    try {
      const ctx = be.context();
      be.resume?.();
      const t = ctx.currentTime;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      const peak = Math.max(0.0001, s.seGain * this.cfg.beepGain * 0.35); // 矩形波は大きく聞こえるので控えめに
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + ms / 1000 + 0.02);
      o.onended = () => {
        try {
          o.disconnect();
          g.disconnect();
        } catch {}
      };
      this.beeps++;
      this._note('beep', { freq });
      return true;
    } catch (e) {
      this._note('beep-failed');
      return false;
    }
  }

  /** ゲーム画面を閉じた：ゲームの音をすべて止めて車内の BGM・音声へ戻す */
  exit() {
    if (!this.entered) return;
    this.entered = false;
    this.bgmStop();
    this.se?.stop();
    this._unsub?.();
    this._unsub = null;
    try {
      this.sys?.mediaClose?.();
    } catch (e) {
      console.warn('[demure-breaker] 車内の BGM を戻せませんでした', e);
    }
    this._note('exit');
  }

  snapshot() {
    return {
      entered: this.entered,
      bgmPlaying: this.bgmPlaying,
      bgmHandle: !!this.bgmHandle,
      bgmTime: this.bgmEl ? +this.bgmEl.currentTime.toFixed(2) : null,
      se: this.se?.snapshot() ?? null,
      beeps: this.beeps,
      hostBgm: this.sys?.bgm?.snapshot?.() ?? null,
      media: this.sys ? { active: this.sys.mediaActive, kind: this.sys.mediaKind } : null,
      log: this.log.slice(-40),
    };
  }
}
