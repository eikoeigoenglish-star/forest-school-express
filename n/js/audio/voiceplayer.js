/**
 * audio/voiceplayer.js — 【Voice】会話ボイスの再生（アプリ全体で同時に 1 本だけ）・読み込み・キャッシュ
 * ---------------------------------------------------------------------------
 * 1 つの VoicePlayer がページ全体の会話用チャンネル（列車・船で共有）。
 *   play(voiceId, meta)  … 今の音声（再生中・読み込み待ち）を止めてから新しい音声を開始。
 *                          読み込み済みなら即再生、読み込み中なら完了を待って再生（待っている間に stop() されたら
 *                          その要求は破棄。後から「幽霊のように」鳴らない：session の token で判定）
 *   stop(reason)         … 再生中なら即停止、読み込み待ちなら要求を取り消す
 *   preload(ids)         … 並列で読み込み（済みのもの・読み込み中のものは再利用）。読み込んだ音声はページ滞在中キャッシュ
 * 読み込みの失敗（404・decode 失敗など）は console.warn だけ。会話（テキスト）は止めない・ユーザー向けの表示もしない。
 * 再生の実体は backend（webaudiobackend.js / テストの fake）。three.js にも DOM にも依存しない。
 *
 * session.status：'pending'（読み込み待ち）→ 'playing' → 'ended'（最後まで再生）
 *                 'stopped'（再生中に停止）/ 'cancelled'（読み込み待ちで取り消し）/ 'failed'（読み込み失敗）
 */
export const ACTIVE_STATUSES = Object.freeze(['pending', 'playing']);

export class VoicePlayer {
  /**
   * @param {{
   *   backend: { load(url: string): Promise<any>, play(handle: any, gain: number, onEnded: () => void): { stop(): void, setGain(g: number): void } },
   *   resolveUrl: (voiceId: string) => string | null,
   *   getGain?: () => number, isEnabled?: () => boolean,
   *   onActivity?: (playing: boolean, session: object|null) => void,
   * }} opts
   */
  constructor(opts) {
    this.backend = opts.backend;
    this.resolveUrl = opts.resolveUrl;
    this.getGain = opts.getGain ?? (() => 1);
    this.isEnabled = opts.isEnabled ?? (() => true);
    this.onActivity = opts.onActivity ?? null;
    this.cache = new Map(); // voiceId → { status: 'loading' | 'ready' | 'failed', promise, handle, error }
    this.session = null;
    this.playback = null;
    this.token = 0;
    this.playing = false; // 実際に音が出ている（ダッキングの対象）
    this.stats = { loads: 0, loaded: 0, failed: 0, plays: 0, stops: 0, cancels: 0, ended: 0, maxConcurrent: 0, concurrent: 0 };
    this.log = []; // QA：直近のイベント（最大 200）
  }

  _note(type, data = {}) {
    this.log.push({ t: Date.now(), type, ...data });
    if (this.log.length > 200) this.log.shift();
  }

  /* ------------------------------------------------------------------ */
  /* 読み込み・キャッシュ                                                   */
  /* ------------------------------------------------------------------ */
  /** 1 本読み込む（キャッシュがあればそれ）。失敗しても reject しない（null） */
  load(voiceId) {
    const hit = this.cache.get(voiceId);
    if (hit) return hit.promise;
    const url = this.resolveUrl(voiceId);
    const rec = { status: 'loading', promise: null, handle: null, error: null, url };
    this.cache.set(voiceId, rec);
    this.stats.loads++;
    if (!url) {
      rec.status = 'failed';
      rec.error = 'unknown voiceId';
      this.stats.failed++;
      console.warn(`[voice] 未知の voiceId です（テキスト会話は通常どおり）: ${voiceId}`);
      rec.promise = Promise.resolve(null);
      return rec.promise;
    }
    let p;
    try {
      p = Promise.resolve(this.backend.load(url));
    } catch (e) {
      p = Promise.reject(e);
    }
    rec.promise = p.then(
      (handle) => {
        rec.status = 'ready';
        rec.handle = handle;
        this.stats.loaded++;
        this._note('loaded', { voiceId });
        return handle;
      },
      (e) => {
        rec.status = 'failed';
        rec.error = String(e?.message ?? e);
        this.stats.failed++;
        this._note('load-failed', { voiceId, error: rec.error });
        console.warn(`[voice] 音声を読み込めませんでした（テキスト会話は通常どおり）: ${voiceId} ${url}`, e);
        return null;
      },
    );
    return rec.promise;
  }

  /** 並列で先読み（重複・読み込み済みは除く）。戻り値は全件の完了（失敗も null で完了） */
  preload(voiceIds) {
    const ids = [...new Set((voiceIds ?? []).filter(Boolean))];
    const fresh = ids.filter((id) => !this.cache.has(id));
    if (fresh.length) this._note('preload', { ids: fresh });
    return Promise.all(ids.map((id) => this.load(id)));
  }

  cacheStatus(voiceId) {
    return this.cache.get(voiceId)?.status ?? null;
  }

  isFailed(voiceId) {
    return this.cacheStatus(voiceId) === 'failed';
  }

  /* ------------------------------------------------------------------ */
  /* 再生                                                                  */
  /* ------------------------------------------------------------------ */
  get current() {
    return this.session;
  }

  /** いま再生中・読み込み待ち（＝この会話の音声が生きている） */
  isActive(session = this.session) {
    return !!session && session === this.session && ACTIVE_STATUSES.includes(session.status);
  }

  /** その住人の音声が再生中・読み込み待ちか */
  isActiveFor(charId, owner = undefined) {
    const s = this.session;
    return this.isActive(s) && s.charId === charId && (owner === undefined || s.owner === owner);
  }

  /**
   * 再生を始める（今の音声は止める）。ボイス OFF なら何もしない（null）。
   * @param {string} voiceId
   * @param {{ charId?: string, owner?: any, ctx?: object }} [meta]
   */
  play(voiceId, meta = {}) {
    this.stop('replaced');
    if (!this.isEnabled() || !voiceId) return null;
    const session = { token: ++this.token, voiceId, charId: meta.charId ?? null, owner: meta.owner ?? null, ctx: meta.ctx ?? null, status: 'pending', reason: null, requestedAt: Date.now(), startedAt: null };
    this.session = session;
    this._note('request', { voiceId, charId: session.charId, cached: this.cacheStatus(voiceId) });
    const rec = this.cache.get(voiceId);
    if (rec?.status === 'ready') this._start(session, rec.handle);
    else {
      this.load(voiceId).then((handle) => {
        if (session !== this.session || session.status !== 'pending') return; // 取り消された・別の音声に替わった：鳴らさない
        if (!handle) {
          session.status = 'failed';
          session.reason = 'load-failed';
          return;
        }
        if (!this.isEnabled()) {
          session.status = 'cancelled';
          session.reason = 'voice-off';
          return;
        }
        this._start(session, handle);
      });
    }
    return session;
  }

  _start(session, handle) {
    let pb = null;
    const live = { on: true }; // 同時再生数（stats.concurrent）の数え方：stop() した瞬間に 0（Web Audio の onended は非同期に遅れて届く）
    const onEnded = () => {
      if (live.on) {
        live.on = false;
        this.stats.concurrent = Math.max(0, this.stats.concurrent - 1);
      }
      if (session !== this.session || session.status !== 'playing') return; // stop() 済み
      session.status = 'ended';
      this.playback = null;
      this.stats.ended++;
      this._note('ended', { voiceId: session.voiceId, charId: session.charId });
      this._setPlaying(false);
    };
    try {
      pb = this.backend.play(handle, this.getGain(), onEnded);
    } catch (e) {
      session.status = 'failed';
      session.reason = 'play-failed';
      console.warn(`[voice] 再生できませんでした: ${session.voiceId}`, e);
      return;
    }
    session.status = 'playing';
    session.startedAt = Date.now();
    session.live = live;
    this.playback = pb;
    this.stats.plays++;
    this.stats.concurrent++;
    this.stats.maxConcurrent = Math.max(this.stats.maxConcurrent, this.stats.concurrent);
    this._note('start', { voiceId: session.voiceId, charId: session.charId });
    this._setPlaying(true);
  }

  /** 即停止（再生中）・取り消し（読み込み待ち）。何も無ければ false */
  stop(reason = 'stop') {
    const s = this.session;
    if (!s || !ACTIVE_STATUSES.includes(s.status)) return false;
    if (s.status === 'pending') {
      s.status = 'cancelled';
      s.reason = reason;
      this.stats.cancels++;
      this._note('cancel', { voiceId: s.voiceId, charId: s.charId, reason });
      return true;
    }
    s.status = 'stopped';
    s.reason = reason;
    const pb = this.playback;
    this.playback = null;
    this.stats.stops++;
    if (s.live?.on) {
      s.live.on = false;
      this.stats.concurrent = Math.max(0, this.stats.concurrent - 1);
    }
    try {
      pb?.stop();
    } catch (e) {
      console.warn('[voice] 停止でエラー', e);
    }
    this._note('stop', { voiceId: s.voiceId, charId: s.charId, reason });
    this._setPlaying(false);
    return true;
  }

  /** 音量を再生中の音声へ即時反映 */
  applyGain() {
    try {
      this.playback?.setGain(this.getGain());
    } catch (e) {
      console.warn('[voice] 音量を変えられませんでした', e);
    }
  }

  _setPlaying(on) {
    if (this.playing === on) return;
    this.playing = on;
    try {
      this.onActivity?.(on, this.session);
    } catch (e) {
      console.warn('[voice] onActivity でエラー', e);
    }
  }

  snapshot() {
    const s = this.session;
    return {
      session: s ? { voiceId: s.voiceId, charId: s.charId, status: s.status, reason: s.reason, token: s.token } : null,
      playing: this.playing,
      cache: Object.fromEntries([...this.cache].map(([k, v]) => [k, v.status])),
      stats: { ...this.stats },
    };
  }
}
