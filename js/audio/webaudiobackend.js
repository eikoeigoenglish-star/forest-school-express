/**
 * audio/webaudiobackend.js — 【Voice】ブラウザの Web Audio API による再生の実体（VoicePlayer / BgmController の backend）
 * ---------------------------------------------------------------------------
 * HTMLAudioElement ではなく Web Audio（GainNode）を使う：iOS Safari でも音量を再生中に即時変更できる。
 *   load(url)  … fetch → decodeAudioData（AudioBuffer をキャッシュする側は VoicePlayer）。404・decode 失敗は reject
 *   play(...)  … 1 回きりの再生（AudioBufferSourceNode → GainNode → destination）
 *   loop(...)  … 【将来の BGM 用】ループ再生と音量の ramp（今回は BGM 音源が無いので呼ばれない）
 * AudioContext は最初に必要になったとき 1 つだけ作る（乗車ボタンなどユーザー操作の後）。
 * 再生の直前に resume()（E キー・タップのユーザー操作の中で呼ばれる）。
 */
export class WebAudioBackend {
  constructor() {
    this.ctx = null;
    this.master = null;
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
