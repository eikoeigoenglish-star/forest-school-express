/**
 * interior/skinsmooth.js — 【SleepPose】スキニングのウェイトが急に変わる境目だけをならす（GLB のファイル・元の属性は変えない）
 * ---------------------------------------------------------------------------
 *   C の GLB は胴と上腕の境目でウェイトが急に切り替わり、横寝で腕を大きく曲げると脇の面が裂けて見える。
 *   1. 同じ位置の頂点をまとめ、三角形の辺でつなぐ
 *   2. 辺の両端の差が jump を超える頂点と、その rings 周の近所だけ、隣との平均を iterations 回くり返す
 *   3. 本体から離れた小片（毛の房）は、いちばん近い本体の頂点に合わせる
 *   戻り値は新しい配列。three.js・DOM に依存しない（Node の単体テストから読める）
 */
export function smoothSkin({ position, skinIndex, skinWeight, index, bones: B }, { jump = 0.22, rings = 7, iterations = 24 } = {}) {
  const n = position.length / 3;
  // 1. 溶接（1e-5 の格子）
  const key = new Map();
  const id = new Int32Array(n);
  const rep = [];
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(position[i * 3] * 1e5)},${Math.round(position[i * 3 + 1] * 1e5)},${Math.round(position[i * 3 + 2] * 1e5)}`;
    let u = key.get(k);
    if (u === undefined) {
      u = rep.length;
      key.set(k, u);
      rep.push(i);
    }
    id[i] = u;
  }
  const m = rep.length;
  let W = new Float32Array(m * B);
  rep.forEach((i, u) => {
    for (let k = 0; k < 4; k++) W[u * B + skinIndex[i * 4 + k]] += skinWeight[i * 4 + k];
  });
  // 隣接と連結成分
  const adj = Array.from({ length: m }, () => []);
  const par = Int32Array.from({ length: m }, (_, i) => i);
  const find = (a) => {
    while (par[a] !== a) a = par[a] = par[par[a]];
    return a;
  };
  for (let t = 0; t < index.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = id[index[t + k]];
      const b = id[index[t + ((k + 1) % 3)]];
      if (a === b) continue;
      if (!adj[a].includes(b)) adj[a].push(b);
      if (!adj[b].includes(a)) adj[b].push(a);
      par[find(a)] = find(b);
    }
  }
  const size = new Int32Array(m);
  for (let u = 0; u < m; u++) size[find(u)]++;
  let main = 0;
  for (let u = 1; u < m; u++) if (size[u] > size[main]) main = u;
  // 2. 境目の近所
  const mark = new Uint8Array(m);
  let front = [];
  for (let u = 0; u < m; u++) {
    for (const v of adj[u]) {
      let d = 0;
      for (let k = 0; k < B; k++) d += Math.abs(W[u * B + k] - W[v * B + k]);
      if (d / 2 > jump) {
        mark[u] = 1;
        front.push(u);
        break;
      }
    }
  }
  for (let r = 0; r < rings; r++) {
    const next = [];
    for (const u of front) for (const v of adj[u]) if (!mark[v]) {
      mark[v] = 1;
      next.push(v);
    }
    front = next;
  }
  const list = [];
  for (let u = 0; u < m; u++) if (mark[u]) list.push(u);
  let N = W.slice();
  for (let it = 0; it < iterations; it++) {
    for (const u of list) {
      const a = adj[u];
      const o = u * B;
      for (let k = 0; k < B; k++) {
        let s = 0;
        for (let q = 0; q < a.length; q++) s += W[a[q] * B + k];
        N[o + k] = 0.4 * W[o + k] + (0.6 * s) / a.length;
      }
    }
    [W, N] = [N, W];
  }
  // 3. 小片（毛の房）
  const cell = 0.03;
  const grid = new Map();
  const at = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
  const P = (u) => [position[rep[u] * 3], position[rep[u] * 3 + 1], position[rep[u] * 3 + 2]];
  const isl = new Map();
  for (let u = 0; u < m; u++) {
    const r = find(u);
    if (r === main) {
      const k = at(...P(u));
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(u);
    } else if (size[r] < 400) {
      if (!isl.has(r)) isl.set(r, []);
      isl.get(r).push(u);
    }
  }
  for (const us of isl.values()) {
    let best = Infinity;
    let to = -1;
    for (const u of us) {
      const [x, y, z] = P(u);
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) {
        for (const v of grid.get(at(x + a * cell, y + b * cell, z + c * cell)) ?? []) {
          const [X, Y, Z] = P(v);
          const d = (X - x) ** 2 + (Y - y) ** 2 + (Z - z) ** 2;
          if (d < best) {
            best = d;
            to = v;
          }
        }
      }
    }
    if (to >= 0) for (const u of us) for (let k = 0; k < B; k++) W[u * B + k] = W[to * B + k];
  }
  // 上位 4 本へ
  const si = new Uint16Array(n * 4);
  const sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const o = id[i] * B;
    const top = [];
    for (let k = 0; k < B; k++) if (W[o + k] > 1e-4) top.push([W[o + k], k]);
    top.sort((a, b) => b[0] - a[0]);
    top.length = Math.min(4, top.length);
    const s = top.reduce((a, t) => a + t[0], 0);
    top.forEach(([w, k], j) => {
      si[i * 4 + j] = k;
      sw[i * 4 + j] = w / s;
    });
  }
  return { skinIndex: si, skinWeight: sw, smoothed: list.length };
}
