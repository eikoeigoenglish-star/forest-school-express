/**
 * 【Perf】描画の回数を抑える（PC のファンがうならないように。電池の持ちも良くなる）
 *
 * - 操作しているあいだは 1 秒に最大 60 回まで描く（120Hz・144Hz の画面で 2 倍以上描かない）
 * - 何も操作しないまま IDLE_MS たつと 1 秒に 30 回まで落とす。動きは経過時間で進めるので、速さは変わらない
 * - マウス・タッチ・キー・ホイールのどれかで、すぐに 60 回へ戻る
 *
 * main.js の setAnimationLoop の先頭で shouldRender(now) を呼び、false ならそのフレームは何もしない。
 */
export const ACTIVE_FPS = 60;
export const IDLE_FPS = 30;
export const IDLE_MS = 10000;
const SLACK_MS = 3; // 画面の更新間隔のゆらぎ（60Hz の画面で 60 回のときに 1 回おきにならないように）

export class FramePacer {
  constructor({ now = () => performance.now() } = {}) {
    this._now = now;
    this.lastInput = now();
    this.lastRender = -Infinity;
    this.target = ACTIVE_FPS;
    this.changedAt = -Infinity; // target が変わった時刻（車内の自動解像度が、切り替え直後の FPS を数えないように）
  }

  /** 操作があった */
  poke(t = this._now()) {
    this.lastInput = t;
  }

  /** 今のフレームを描くか */
  shouldRender(t = this._now()) {
    const target = t - this.lastInput >= IDLE_MS ? IDLE_FPS : ACTIVE_FPS;
    if (target !== this.target) {
      this.target = target;
      this.changedAt = t;
    }
    if (t - this.lastRender < 1000 / target - SLACK_MS) return false;
    this.lastRender = t;
    return true;
  }

  /** 操作の検知をつなぐ */
  connect(target = globalThis) {
    const on = () => this.poke();
    for (const ev of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'touchstart', 'touchmove']) target.addEventListener?.(ev, on, { passive: true, capture: true });
    return this;
  }
}

export const framePacer = new FramePacer();
