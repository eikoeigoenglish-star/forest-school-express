/**
 * 【Perf3】描画の負荷を URL で試すためのパラメータ（実機でファンの音・発熱を比べて、既定値を決めるため）
 *
 *   aa=1 / aa=0 … 縁を滑らかにする処理（antialias）を入れる / 切る（既定：切る）
 *   pr=1.5    … 描画解像度の上限（devicePixelRatio に対する上限。既定：1.25。0.75〜2 の範囲）
 *   idle=10   … 操作がないまま何秒で 30 回 / 秒に落とすか（既定：3 秒。1〜60 の範囲）
 *   fps=60    … 車内（列車・船・Room 1）で 1 秒に描く回数の上限（既定：45。20〜60 の範囲）。MAP は変えない
 *
 * 付けないとき・範囲外・数字でないときは既定値。
 * 【Perf4】2026-12-22：iMac で比べて、⑤（aa=0・pr=1.25・idle=3・fps=45）でファンのうなりが 0 になったので、これを既定にした
 *   （旧の既定：aa あり・pr 1.5・idle 10 秒・fps 60。URL で aa=1&pr=1.5&idle=10&fps=60 とすると旧と同じ）
 */
export const PERF_DEFAULTS = Object.freeze({ aa: false, pr: 1.25, idleMs: 3000, roomFps: 45 }); // 【Perf4】旧：{ aa: true, pr: 1.5, idleMs: 10000, roomFps: 60 }

const num = (v, lo, hi) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= lo && n <= hi ? n : null;
};

/** @param {string} search location.search */
export function parsePerfParams(search = '') {
  const q = new URLSearchParams(search);
  const pr = num(q.get('pr'), 0.75, 2);
  const idle = num(q.get('idle'), 1, 60);
  const fps = num(q.get('fps'), 20, 60);
  return {
    aa: q.get('aa') === '1' ? true : q.get('aa') === '0' ? false : PERF_DEFAULTS.aa, // 【Perf4】旧：q.get('aa') !== '0'
    pr: pr ?? PERF_DEFAULTS.pr,
    idleMs: idle !== null ? Math.round(idle * 1000) : PERF_DEFAULTS.idleMs,
    roomFps: fps !== null ? Math.round(fps) : PERF_DEFAULTS.roomFps,
  };
}
