/**
 * audio/webaudiobackend.js — 【Voice】ブラウザの Web Audio API による再生の実体（VoicePlayer / BgmController の backend）
 * ---------------------------------------------------------------------------
 * HTMLAudioElement ではなく Web Audio（GainNode）を使う：iOS Safari でも音量を再生中に即時変更できる。
 *   load(url)  … fetch → decodeAudioData（AudioBuffer をキャッシュする側は VoicePlayer）。404・decode 失敗は reject
 *   play(...)  … 1 回きりの再生（AudioBufferSourceNode → GainNode → destination）
 *   loop(...)  … 【将来の BGM 用】ループ再生と音量の ramp（今回は BGM 音源が無いので呼ばれない）
 * AudioContext は最初に必要になったとき 1 つだけ作る（乗車ボタンなどユーザー操作の後）。
 * 再生の直前に resume()（E キー・タップのユーザー操作の中で呼ばれる）。
 *
 * 【BGM】mediaBgm()：BGM 用の backend（BgmController の load / loop と同じ形）。
 *   BGM（MP3 2 曲・約 7.8 MB。デコードすると約 120 MB）を AudioBuffer に展開せず、<audio>（loop = true）でストリーミング再生し、
 *   MediaElementAudioSourceNode → GainNode で音量・フェード・ダッキングを掛ける（iOS でも音量を変えられる）。
 *   同じ URL の <audio> は 1 つだけ作って再利用する（Train と Ship は同じ要素）。
 *   ユーザー操作の前（autoplay 制限）は AudioContext を作らず NotAllowedError を返す → BgmController が 'blocked' で待つ。
 */
export class WebAudioBackend {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.unlocked = false; // 【BGM】ユーザー操作を受けた（audiosystem.js の gesture）
  }

  /** 【BGM】ユーザー操作の中で呼ぶ：以後は AudioContext を作って再生してよい */
  unlock() {
    this.unlocked = true;
    this.resume();
  }

  /** 【BGM】ページがユーザー操作を受けたことがあるか（autoplay 制限の判定） */
  get activated() {
    if (this.unlocked) return true;
    const ua = globalThis.navigator?.userActivation;
    return !!(ua && ua.hasBeenActive);
  }

  get supported() {
    return typeof globalThis.AudioContext === 'function' || typeof globalThis.webkitAudioContext === 'function';
  }

  context() {
    if (this.ctx) return this.ctx;
    const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!AC) throw new Error('Web Audio API is not supported');
    this.ctx = new AC();
    return this.ctx;
  }

  /** ユーザー操作の中で呼ぶ（suspended → running）。失敗しても例外は出さない */
  resume() {
    const c = this.ctx;
    if (c && c.state === 'suspended') c.resume().catch(() => {});
  }

  async load(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
    const data = await res.arrayBuffer();
    const ctx = this.context();
    // 古い Safari の callback 形式にも対応
    return await new Promise((resolve, reject) => {
      const p = ctx.decodeAudioData(data, resolve, reject);
      if (p && typeof p.then === 'function') p.then(resolve, reject);
    });
  }

  play(buffer, gain, onEnded) {
    const ctx = this.context();
    this.resume();
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(g).connect(ctx.destination);
    let done = false;
    src.onended = () => {
      if (done) return;
      done = true;
      try {
        src.disconnect();
        g.disconnect();
      } catch {}
      onEnded?.();
    };
    src.start();
    return {
      stop: () => {
        try {
          src.stop();
        } catch {}
      },
      setGain: (v) => {
        const t = ctx.currentTime;
        g.gain.cancelScheduledValues(t);
        g.gain.setValueAtTime(v, t);
      },
    };
  }

  /** 【BGM】BGM 用の backend（<audio> のストリーミング + GainNode）。BgmController の backend として渡す */
  mediaBgm() {
    if (this._media) return this._media;
    const self = this;
    const blocked = () => Object.assign(new Error('autoplay is not allowed before a user gesture'), { name: 'NotAllowedError' });
    this._media = {
      /** <audio> を作って読み込み開始。メタデータが読めたら resolve、404・decode 失敗は reject */
      load(url) {
        return new Promise((resolve, reject) => {
          const el = new Audio();
          el.preload = 'auto';
          el.loop = true; // 曲の終わり → 自動で先頭から
          let done = false;
          const ok = () => { if (!done) { done = true; resolve(el); } };
          el.addEventListener('loadedmetadata', ok, { once: true });
          el.addEventListener('canplay', ok, { once: true });
          el.addEventListener('error', () => {
            if (done) return;
            done = true;
            reject(new Error(`BGM load error ${el.error?.code ?? ''} ${url}`));
          }, { once: true });
          el.src = url;
          el.load();
        });
      },
      /** ループ再生を始める（gain 0 から。rampTo / set / stop は loop() と同じ）。ready は play() の結果 */
      loop(el, gain) {
        if (!self.activated) throw blocked();
        const ctx = self.context();
        self.resume();
        if (!el.__fseGain) {
          el.__fseGain = ctx.createGain();
          ctx.createMediaElementSource(el).connect(el.__fseGain).connect(ctx.destination);
        }
        const g = el.__fseGain;
        const gen = (el.__fseGen = (el.__fseGen ?? 0) + 1); // 古い handle の stop() で新しい再生を止めない
        const hold = () => {
          const t = ctx.currentTime;
          g.gain.cancelScheduledValues(t);
          g.gain.setValueAtTime(g.gain.value, t);
          return t;
        };
        hold();
        g.gain.setValueAtTime(gain, ctx.currentTime);
        try {
          el.currentTime = 0;
        } catch {}
        let ready;
        try {
          ready = Promise.resolve(el.play());
        } catch (e) {
          ready = Promise.reject(e);
        }
        return {
          el,
          node: g, // QA：音が出ているか（AnalyserNode をつなぐ）
          ready,
          rampTo: (v, sec) => {
            if (el.__fseGen !== gen) return;
            const t = hold();
            g.gain.linearRampToValueAtTime(v, t + Math.max(0.01, sec));
          },
          set: (v) => {
            if (el.__fseGen !== gen) return;
            const t = hold();
            g.gain.setValueAtTime(v, t);
          },
          stop: () => {
            if (el.__fseGen !== gen) return;
            hold();
            g.gain.setValueAtTime(0, ctx.currentTime);
            el.pause();
          },
          // 【Portal】動画・ラジオの再生中の一時停止と、同じ位置からの再開（currentTime は戻さない）
          pause: () => {
            if (el.__fseGen !== gen) return;
            hold();
            g.gain.setValueAtTime(0, ctx.currentTime);
            el.pause();
          },
          resume: () => {
            if (el.__fseGen !== gen) return;
            self.resume();
            Promise.resolve(el.play()).catch(() => {});
          },
        };
      },
    };
    return this._media;
  }

  /** 【将来の BGM 用】ループ再生。rampTo(v, sec) は直線で、set(v) は即時 */
  loop(buffer, gain) {
    const ctx = this.context();
    this.resume();
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(g).connect(ctx.destination);
    src.start();
    const hold = () => {
      const t = ctx.currentTime;
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(g.gain.value, t);
      return t;
    };
    return {
      rampTo: (v, sec) => {
        const t = hold();
        g.gain.linearRampToValueAtTime(v, t + Math.max(0.01, sec));
      },
      set: (v) => {
        const t = hold();
        g.gain.setValueAtTime(v, t);
      },
      stop: () => {
        try {
          src.stop();
          src.disconnect();
          g.disconnect();
        } catch {}
      },
    };
  }
}
