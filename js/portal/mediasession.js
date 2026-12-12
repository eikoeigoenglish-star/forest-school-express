/**
 * portal/mediasession.js — 【Portal】Promotion Video・旅人ラジオの共通の再生ライフサイクル（小さく保つ）
 * ---------------------------------------------------------------------------
 *   new MediaSession({ el, kind, src, audio })  … プレイヤーを開いた：src を入れる（preload = metadata。自動再生はしない）・
 *                                                 audio.mediaOpen(kind)（キャラクターボイスを新しく鳴らさない）
 *   'play' イベント                             … audio.mediaPlay(kind)：ボイス即停止・SE 停止・BGM 一時停止（再生位置はそのまま）
 *   close()                                     … 再生を止め、src を外して読み込みを止め（幽霊再生を残さない）、
 *                                                 listener を外し、audio.mediaClose()（BGM を止めた位置から再開）
 * 同時に開けるのは 1 つだけ（MediaSession.current）。新しく開くと前のものは close() する（動画とラジオを同時に鳴らさない）。
 * el は <video> / <audio>（HTMLMediaElement）。Node のテストでは同じ形の fake を渡す。
 */
export class MediaSession {
  /** 今開いているセッション（ページに 1 つ） */
  static current = null;

  /**
   * @param {{ el: HTMLMediaElement, kind: 'promotion' | 'radio', src: string, audio?: object | null, onChange?: (s: MediaSession, type: string) => void }} opts
   */
  constructor(opts) {
    if (MediaSession.current) MediaSession.current.close();
    MediaSession.current = this;
    this.el = opts.el;
    this.kind = opts.kind;
    this.src = opts.src;
    this.audio = opts.audio ?? null;
    this.onChange = opts.onChange ?? null;
    this.closed = false;
    this.started = false; // 一度でも再生した（BGM を止めた）
    this.ended = false;
    this._handlers = {};
    for (const type of ['play', 'playing', 'pause', 'ended', 'timeupdate', 'durationchange', 'loadedmetadata', 'volumechange', 'seeked', 'error']) {
      const h = (this._handlers[type] = (e) => this._on(type, e));
      this.el.addEventListener(type, h);
    }
    this.audio?.mediaOpen?.(this.kind);
    this.el.autoplay = false;
    this.el.preload = 'metadata';
    this.el.src = this.src;
    try {
      this.el.load?.();
    } catch {}
  }

  _on(type) {
    if (this.closed) return;
    if (type === 'play') {
      // 動画・ラジオを同時に鳴らさない（念のため：別のセッションが残っていたら止める）
      if (MediaSession.current !== this) MediaSession.current?.close();
      MediaSession.current = this;
      this.started = true;
      this.ended = false;
      this.audio?.mediaPlay?.(this.kind);
    }
    if (type === 'ended') this.ended = true;
    if (type === 'error') console.warn(`[portal] メディアを再生できませんでした: ${this.src}`, this.el.error);
    this.onChange?.(this, type);
  }

  get playing() {
    return !this.closed && !this.el.paused && !this.el.ended;
  }

  play() {
    if (this.closed) return Promise.resolve();
    if (this.el.ended) this.el.currentTime = 0;
    try {
      return Promise.resolve(this.el.play()).catch((e) => console.warn('[portal] 再生を始められませんでした', e));
    } catch (e) {
      return Promise.resolve();
    }
  }

  pause() {
    if (!this.closed) this.el.pause();
  }

  toggle() {
    return this.el.paused || this.el.ended ? this.play() : this.pause();
  }

  /** 先頭からもう一度 */
  replay() {
    if (this.closed) return Promise.resolve();
    this.el.currentTime = 0;
    return this.play();
  }

  /** 秒数を指定して移動（0〜長さに収める） */
  seek(sec) {
    if (this.closed) return;
    const d = this.duration;
    const t = Math.max(0, Number.isFinite(d) ? Math.min(d, sec) : sec);
    this.el.currentTime = t;
    if (this.ended && t < d) this.ended = false;
  }

  skip(delta) {
    this.seek((this.el.currentTime || 0) + delta);
  }

  get duration() {
    const d = this.el.duration;
    return typeof d === 'number' && Number.isFinite(d) ? d : NaN;
  }

  /** 止める・src を外す・listener を外す・BGM を再開（何度呼んでもよい） */
  close() {
    if (this.closed) return;
    this.closed = true;
    try {
      this.el.pause();
    } catch {}
    for (const [type, h] of Object.entries(this._handlers)) this.el.removeEventListener(type, h);
    this._handlers = {};
    try {
      this.el.removeAttribute('src');
      this.el.load?.(); // 読み込み・再生を完全に止める
    } catch {}
    if (MediaSession.current === this) MediaSession.current = null;
    this.audio?.mediaClose?.();
    this.onChange = null;
  }

  snapshot() {
    return { kind: this.kind, src: this.src, closed: this.closed, started: this.started, ended: this.ended, paused: this.el.paused, currentTime: this.el.currentTime, duration: this.duration, volume: this.el.volume, muted: this.el.muted };
  }
}
