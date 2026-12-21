/**
 * audio/se.js — 【Portal】SE（効果音）の再生。今はホログラムの起動音 1 つだけ
 * ---------------------------------------------------------------------------
 *   SE_SOURCES       … SE の id → URL（index.html からの相対パス。音源は添付のバイト列そのまま。加工しない）
 *   SeController     … preload(id) / play(id) / stop(id?) / applyGain()
 *     ・音量は設定の SE 音量（seVolume）。OFF なら鳴らさない（再生中なら止める）
 *     ・同じ SE が鳴っている間は play() しても重ねない（E の連打・メニューを開き直したとき）
 *     ・BGM のダッキングはしない（ボイスだけがダッキングする。BGM には触らない）
 *     ・読み込めない SE（404・decode 失敗）は console.warn を 1 回だけ。以後は鳴らさない（メニューなど本体は通常どおり）
 *     ・まだ読み込み中に play() されたら、読み終えた時点で鳴らす（その間にもう一度 play() されても 1 回だけ）
 * backend は webaudiobackend.js の WebAudioBackend（load → AudioBuffer、play(buffer, gain, onEnded) → { stop, setGain }）。
 * three.js にも DOM にも依存しない（Node の単体テストから読める）。
 */
export const SE_SOURCES = Object.freeze({ hologramOpen: './audio/se/hologram-open.wav' });

export class SeController {
  /**
   * @param {{ settings: import('./audiosettings.js').AudioSettings, backend?: object | null, sources?: Record<string, string> }} opts
   */
  constructor(opts) {
    this.settings = opts.settings;
    this.backend = opts.backend ?? null;
    this.sources = { ...SE_SOURCES, ...(opts.sources ?? {}) };
    this.buffers = new Map(); // id → AudioBuffer
    this.loading = new Map(); // id → Promise
    this.failed = new Set(); // 読み込めなかった id（読み直さない・鳴らさない）
    this.playing = new Map(); // id → handle（鳴っている SE）
    this.waiting = new Set(); // 読み込み中に play() された id
    this.plays = 0; // 実際に鳴らした回数（QA・テスト）
    this.log = [];
  }

  _note(type, id, extra = {}) {
    this.log.push({ type, id, ...extra });
    if (this.log.length > 100) this.log.shift();
  }

  /** 先に読み込んでおく（車内に入ったとき）。失敗しても例外は外へ出さない */
  preload(id) {
    if (this.buffers.has(id) || this.failed.has(id)) return Promise.resolve(this.buffers.get(id) ?? null);
    if (this.loading.has(id)) return this.loading.get(id);
    const url = this.sources[id];
    if (!url || !this.backend) return Promise.resolve(null);
    const p = Promise.resolve()
      .then(() => this.backend.load(url))
      .then((buf) => {
        this.buffers.set(id, buf);
        return buf;
      })
      .catch((e) => {
        this.failed.add(id);
        this.waiting.delete(id);
        console.warn(`[se] SE を読み込めませんでした（SE なしで続けます）: ${url}`, e);
        this._note('missing', id);
        return null;
      })
      .finally(() => this.loading.delete(id));
    this.loading.set(id, p);
    return p;
  }

  /**
   * SE を鳴らす。戻り値：'played' | 'busy'（同じ SE が鳴っている）| 'off'（SE OFF）| 'missing'（音源なし・読めない）| 'pending'（読み込み後に鳴らす）
   */
  play(id) {
    if (!this.settings.seEnabled) return this._note('off', id), 'off';
    if (this.failed.has(id) || !this.sources[id] || !this.backend) return this._note('missing', id), 'missing';
    if (this.playing.has(id) || this.waiting.has(id)) return this._note('busy', id), 'busy'; // 重ねない
    const buf = this.buffers.get(id);
    if (!buf) {
      this.waiting.add(id);
      this.preload(id).then((b) => {
        if (!this.waiting.delete(id) || !b) return;
        this._start(id, b);
      });
      return 'pending';
    }
    this._start(id, buf);
    return 'played';
  }

  _start(id, buf) {
    if (!this.settings.seEnabled) return;
    let h = null;
    try {
      h = this.backend.play(buf, this.settings.seGain, () => {
        if (this.playing.get(id) === h) this.playing.delete(id);
        this._note('ended', id);
      });
    } catch (e) {
      console.warn(`[se] SE を再生できませんでした: ${id}`, e);
      return;
    }
    if (h) this.playing.set(id, h);
    this.plays++;
    this._note('play', id, { gain: this.settings.seGain });
  }

  /** 鳴っている SE を止める（id 省略ですべて）。読み込み待ちの SE も鳴らさない */
  stop(id) {
    const ids = id ? [id] : [...new Set([...this.playing.keys(), ...this.waiting])];
    for (const k of ids) {
      this.waiting.delete(k);
      const h = this.playing.get(k);
      if (!h) continue;
      this.playing.delete(k);
      try {
        h.stop();
      } catch {}
      this._note('stop', k);
    }
  }

  /** 設定の変更：OFF → 即停止、音量 → 鳴っている SE へ即時反映 */
  onSettings(changed) {
    if (changed.includes('seEnabled') && !this.settings.seEnabled) this.stop();
    if (changed.includes('seVolume')) for (const h of this.playing.values()) h.setGain?.(this.settings.seGain);
  }

  isPlaying(id) {
    return id ? this.playing.has(id) : this.playing.size > 0;
  }

  snapshot() {
    return { playing: [...this.playing.keys()], waiting: [...this.waiting], loaded: [...this.buffers.keys()], failed: [...this.failed], plays: this.plays, gain: this.settings.seGain, enabled: this.settings.seEnabled };
  }
}
