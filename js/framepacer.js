/**
 * 【Perf】描画の回数を抑える（PC のファンがうならないように。電池の持ちも良くなる）
 *
 * - 操作しているあいだは 1 秒に最大 60 回まで描く（120Hz・144Hz の画面で 2 倍以上描かない）
 * - 何も操作しないまま IDLE_MS たつと 1 秒に 30 回まで落とす。動きは経過時間で進めるので、速さは変わらない
 * - マウス・タッチ・キー・ホイールのどれかで、すぐに 60 回へ戻る
 *
 * main.js の setAnimationLoop の先頭で shouldRender(now) を呼び、false ならそのフレームは何もしない。
 * 【Perf3】?idle=（30 回に落とすまでの秒数）・?fps=（車内の上限）で試せる（js/perfparams.js）。付けなければ今までと同じ。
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
    this.nextAt = -Infinity; // 【Perf3】次に描く予定の時刻
    this.target = ACTIVE_FPS;
    this.changedAt = -Infinity; // target が変わった時刻（車内の自動解像度が、切り替え直後の FPS を数えないように）
    this.idleMs = IDLE_MS; // 【Perf3】?idle= で変えられる（js/perfparams.js）
    this.roomFps = ACTIVE_FPS; // 【Perf3】車内での上限（?fps=）。MAP は ACTIVE_FPS のまま
    this.inRoom = false; // 【Perf3】main.js が毎フレーム入れる（車内か）
    this.idle = false; // 【Perf3】操作がなく IDLE_FPS に落としているか
  }

  /** 【Perf3】URL のパラメータ（parsePerfParams の結果）を反映 */
  configure({ idleMs, roomFps } = {}) {
    if (Number.isFinite(idleMs)) this.idleMs = idleMs;
    if (Number.isFinite(roomFps)) this.roomFps = Math.min(ACTIVE_FPS, roomFps);
    return this;
  }

  /** 操作があった */
  poke(t = this._now()) {
    this.lastInput = t;
  }

  /** 今のフレームを描くか */
  shouldRender(t = this._now()) {
    this.idle = t - this.lastInput >= this.idleMs; // 【Perf3】旧：IDLE_MS 固定
    const active = this.inRoom ? this.roomFps : ACTIVE_FPS; // 【Perf3】車内は ?fps= の上限
    const target = this.idle ? Math.min(IDLE_FPS, active) : active;
    const iv = 1000 / target;
    if (target !== this.target) {
      this.target = target;
      this.changedAt = t;
      this.nextAt = t; // 【Perf3】切り替えたらすぐ描く
    }
    // 【Perf3】次に描く予定の時刻を積み上げる（旧：前回から 1000 / target - SLACK_MS たったら描く。60Hz の画面で 45 回が 30 回に丸められていた）
    if (!(t >= (this.nextAt ?? -Infinity) - SLACK_MS)) return false;
    const base = Number.isFinite(this.nextAt) && this.nextAt >= t - iv ? this.nextAt : t; // 遅れたら（初回・タブを戻したときなど）追いかけずに今から数え直す
    this.nextAt = base + iv;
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
