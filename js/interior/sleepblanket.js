/**
 * interior/sleepblanket.js — 【SleepPose】ローポリの毛布：寝姿の体の高さを測り、下半身へふわりとかける（住人の Group の子。GLB・画像は使わない）
 *   座標は住人の Group のローカル（正面 = -Z、原点 = 座面）。collider・raycast の対象にしない
 *   front … 毛布の前の縁（体の中心から前へ [m]。負なら後ろ寄り）
 */
export function buildBlanket(THREE, points, { front = 0.02, margin = 0.03, thick = 0.012, rows = 10, segs = 14, color = '#e9d3b4', hem = '#c98f6b' } = {}) {
  const zF = -front; // 前の縁
  let z1 = -Infinity;
  for (const p of points) z1 = Math.max(z1, p.z);
  const dz = (z1 - zF) / (rows - 1), win = Math.max(0.03, dz * 0.8), PHI = 24;
  const hash = (i, j) => { const v = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453; return v - Math.floor(v) - 0.5; };
  // 断面（z ごと）：床の中心 (cx, 0) から見た体の凸包の半径 r(θ)。θ = 0 が +X の床、π が -X の床
  const R = [], CX = [];
  for (let j = 0; j < rows; j++) {
    const z = zF + dz * j, near = points.filter((p) => Math.abs(p.z - z) < (j === 0 ? 0.012 : win));
    let a = Infinity, b = -Infinity;
    for (const p of near) { a = Math.min(a, p.x); b = Math.max(b, p.x); }
    const cx = (a + b) / 2;
    CX.push(cx);
    const sup = Array.from({ length: PHI + 1 }, (_, k) => { const f = (Math.PI * k) / PHI, c = Math.cos(f), s = Math.sin(f); let m = 0; for (const p of near) m = Math.max(m, (p.x - cx) * c + p.y * s); return [f, m + thick]; });
    R.push(Array.from({ length: segs + 1 }, (_, i) => { const t = (Math.PI * i) / segs; let r = Infinity; for (const [f, m] of sup) { const c = Math.cos(t - f); if (c > 0.05) r = Math.min(r, m / c); } return r; }));
  }
  const pos = [], col = [], idx = [];
  const A = new THREE.Color(color), C = new THREE.Color(hem);
  const cols = segs + 3; // 両側に、床へ少し広がる裾を 1 列ずつ
  for (let j = 0; j <= rows; j++) {
    const jj = Math.min(j, rows - 1), end = j === rows; // 最後の列は床へ下ろして閉じる
    for (let k = 0; k < cols; k++) {
      const i = Math.min(segs, Math.max(0, k - 1)), t = (Math.PI * i) / segs, skirt = k === 0 || k === cols - 1;
      const m = [jj - 1, jj, jj + 1].filter((v) => v >= 0 && v < rows).map((v) => R[v][i]);
      const r = (j === 0 ? R[0][i] : Math.max(R[jj][i], m.reduce((x, y) => x + y) / m.length)) + (j > 0 && i > 0 && i < segs ? hash(i, j) * 0.009 + 0.003 : 0);
      let x = CX[jj] + Math.cos(t) * r, y = Math.sin(t) * r * (jj === rows - 1 ? 0.9 : 1) + 0.006;
      if (skirt) { x += (k === 0 ? 1 : -1) * (margin + hash(k, j) * 0.016); y = 0.004; }
      let z = zF + dz * jj;
      if (end) { x = CX[jj] + (x - CX[jj]) * 0.92; y = 0.004; z = z1 + margin + hash(k, 5) * 0.014; }
      else if (j === 0) z += Math.sin(t) * -0.012;
      pos.push(x, y, z);
      const q = j === 0 || end || skirt ? C : A;
      col.push(q.r, q.g, q.b);
    }
  }
  const at = (k, j) => j * cols + k;
  for (let j = 0; j < rows; j++) for (let k = 0; k < cols - 1; k++) {
    const a = at(k, j), b = at(k + 1, j), d = at(k, j + 1), e = at(k + 1, j + 1);
    if ((k + j) % 2) idx.push(a, b, d, b, e, d); else idx.push(a, b, e, a, e, d);
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const cloth = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, metalness: 0, side: THREE.DoubleSide }));
  // 前の縁の折り返し（ローポリの筒）
  const pts = []; for (let k = 1; k < cols - 1; k++) { const o = at(k, 0) * 3; pts.push(new THREE.Vector3(pos[o], pos[o + 1] + 0.004, pos[o + 2])); }
  const roll = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), segs * 2, 0.014, 6, false), new THREE.MeshStandardMaterial({ color: hem, flatShading: true, roughness: 0.95 }));
  const grp = new THREE.Group();
  grp.name = 'sleep-blanket';
  grp.add(cloth, roll);
  grp.traverse((o) => { if (o.isMesh) { o.raycast = () => {}; o.userData.decorative = true; } });
  return grp;
}
