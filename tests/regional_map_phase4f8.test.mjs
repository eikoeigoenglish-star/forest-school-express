// Phase 4F-8 Regional Map Fidelity Patch — 4 地域の詳細地形パッチ（node --test）
//   scope（対象 4 地域だけ・5 地域目なし）・production data の整合・陸／海（N03 の海岸線どおり）・patch 境界（1 km 地形 / tokyo-bay との連続）・
//   既存 MAP の回帰（既存 11 パッチ・1 km / 4 km 地形・河川・ランドマーク・ルート・都市）・terrain.js の変更は切り抜き枠の数だけ
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { revertOmiya } from './fixtures/omiya/revert.mjs'; // 【Omiya】

const root = new URL('../', import.meta.url).pathname;
const read = (p) => readFileSync(root + p, 'utf8');
const md5 = (b) => createHash('md5').update(b).digest('hex');
const json = (p) => JSON.parse(read(p));

const LON0 = 132.5, LAT0 = 31.0, KM = (6371.0088 * Math.PI) / 180;
const toW = (lat, lon) => ({ x: (lon - LON0) * KM * Math.cos((lat * Math.PI) / 180), z: -(lat - LAT0) * KM });

const MAN = json('data/terrain/detail/manifest.json');
// 【MapSeto】seto（瀬戸大橋周辺）を岡山南部〜香川北部の setouchi-okayama-kagawa に置き換え（同じ 4 番目の位置）。旧値 'seto'。
//   shimanami・hiroshima-bay も MapSeto で作り直した（それらの検査は tests/mapseto_phase.test.mjs）
const MAPSETO_IDS = ['setouchi-okayama-kagawa', 'shimanami', 'hiroshima-bay'];
const BASE_IDS = ['tokyo-bay', 'yonago', 'naruto', 'setouchi-okayama-kagawa', 'shimanami', 'kanmon', 'ogasawara-chichi', 'ogasawara-haha', 'osaka-bay', 'hakata-bay', 'hiroshima-bay'];
const TARGETS = {
  'kawasaki-yokohama-miura': 'Kawasaki-Yokohama-Miura',
  shizuoka: 'Shizuoka',
  nagoya: 'Nagoya',
  'southern-okinawa': 'Southern Okinawa Main Island',
};
const NEW = MAN.patches.filter((p) => !BASE_IDS.includes(p.id));

/* ---- サンプラ（terrain.js の getHeightMeters と同じ双線形） ---- */
function patchOf(p) {
  const d = new Int16Array(readFileSync(root + 'data/terrain/detail/' + p.file).buffer.slice(0));
  const maxX = p.x0 + (p.nx - 1) * p.step, maxZ = p.z0 + (p.nz - 1) * p.step, W = p.nx + 2;
  return {
    p, d, maxX, maxZ,
    has: (x, z) => x >= p.x0 && x <= maxX && z >= p.z0 && z <= maxZ,
    at(x, z, tri = false) {
      const fx = (x - p.x0) / p.step + 1, fz = (z - p.z0) / p.step + 1;
      const i = Math.min(W - 2, Math.floor(fx)), j = Math.min(p.nz, Math.floor(fz)), tx = fx - i, tz = fz - j;
      const a = d[j * W + i], b = d[j * W + i + 1], c = d[(j + 1) * W + i], e = d[(j + 1) * W + i + 1];
      if (tri) return tx + tz <= 1 ? a + (b - a) * tx + (c - a) * tz : e + (c - e) * (1 - tx) + (b - e) * (1 - tz);
      return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + e * tx) * tz;
    },
  };
}
const TM = json('data/terrain/manifest.json');
const hiCache = new Map();
function oneKm(x, z, tri = false) {
  const g = TM.grid, S = TM.hi.samples, lx = x - g.x0, lz = z - g.z0, cx = Math.floor(lx / g.chunkKm), cz = Math.floor(lz / g.chunkKm), key = `${cx}_${cz}`;
  if (!hiCache.has(key)) hiCache.set(key, new Int16Array(readFileSync(root + `data/terrain/hi/h_${key}.bin`).buffer.slice(0)));
  const hd = hiCache.get(key);
  const fx = lx - cx * g.chunkKm + 1, fz = lz - cz * g.chunkKm + 1, i = Math.min(S - 2, Math.floor(fx)), j = Math.min(S - 2, Math.floor(fz)), tx = fx - i, tz = fz - j;
  const a = hd[j * S + i], b = hd[j * S + i + 1], c = hd[(j + 1) * S + i], d = hd[(j + 1) * S + i + 1];
  // tri = 1 km タイルのメッシュ面（buildTileGeometry の三角形：対角線 (i+1, j)–(i, j+1)）
  if (tri) return tx + tz <= 1 ? a + (b - a) * tx + (c - a) * tz : d + (c - d) * (1 - tx) + (b - d) * (1 - tz);
  return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
}
const P = Object.fromEntries(MAN.patches.map((p) => [p.id, patchOf(p)]));
const H = (id, lat, lon) => { const w = toW(lat, lon); assert.ok(P[id].has(w.x, w.z), `${lat},${lon} は ${id} の範囲外`); return P[id].at(w.x, w.z); };

/* ---------------------------------------------------------------------- */
/* 1. scope                                                                */
/* ---------------------------------------------------------------------- */
test('scope：追加パッチは 4 地域だけ（target regions = 4・Additional regional patches = NONE）', () => {
  assert.equal(MAN.patches.length, 15);
  assert.deepEqual(MAN.patches.slice(0, 11).map((p) => p.id), BASE_IDS, '既存 11 パッチはそのまま・同じ順');
  assert.deepEqual(NEW.map((p) => p.id), Object.keys(TARGETS));
  assert.deepEqual(NEW.map((p) => p.regionTag), Object.values(TARGETS));
  assert.equal(NEW.length, 4, 'target regions = 4');
  const additional = NEW.filter((p) => !TARGETS[p.id]);
  assert.deepEqual(additional, [], 'Additional regional patches: NONE');
  assert.ok(NEW.every((p) => p.phase === '4F-8'));
  assert.equal(MAN.patches.filter((p) => p.phase === '4F-8').length, 4);
  // data/terrain/detail に manifest に無いファイルが無い（5 地域目のデータが紛れていない）
  const files = readdirSync(root + 'data/terrain/detail').filter((f) => f.endsWith('.bin')).sort();
  assert.deepEqual(files, MAN.patches.map((p) => p.file).sort());
});

test('scope：各パッチは対象の場所を含み、対象外（全国・木曽三川・伊勢湾 / 三河湾全域・沖縄の離島・東京湾岸の既存パッチ）は含まない', () => {
  const inside = {
    'kawasaki-yokohama-miura': [[35.49, 139.75, '川崎（東扇島）'], [35.455, 139.66, '横浜港'], [35.28, 139.67, '横須賀'], [35.135, 139.615, '城ヶ島（三浦半島先端）'], [35.26, 139.57, '相模湾側（葉山）']],
    shizuoka: [[35.005, 138.525, '三保半島'], [35.02, 138.5, '清水港'], [34.93, 138.38, '安倍川河口付近'], [34.96, 138.45, '駿河区の海岸']],
    nagoya: [[35.04, 136.845, '金城ふ頭'], [35.08, 136.88, '名古屋港'], [35.078, 136.83, '藤前干潟（庄内川・新川河口）']],
    'southern-okinawa': [[26.21, 127.68, '那覇'], [26.125, 127.67, '糸満'], [26.165, 127.815, '知念'], [26.09, 127.67, '本島南端'], [26.195, 127.646, '那覇空港']],
  };
  for (const [id, pts] of Object.entries(inside)) for (const [la, lo, n] of pts) { const w = toW(la, lo); assert.ok(P[id].has(w.x, w.z), `${id} に ${n} が入っていない`); }
  const outside = [
    [35.0255, 136.7347, '木曽川河口'], [34.90, 136.80, '伊勢湾中部'], [34.80, 137.10, '三河湾'], [34.75, 136.95, '知多半島南部'],
    [26.25, 127.53, 'ナガンヌ島'], [26.23, 127.44, '前島'], [26.18, 127.35, '慶良間'], [26.16, 127.90, '久高島'],
    [35.63, 139.78, '台場（tokyo-bay の範囲）'], [35.55, 139.78, '羽田（tokyo-bay の範囲）'], [35.10, 138.86, '沼津'], [35.17, 136.90, '名古屋城（内陸・対象外）'],
  ];
  for (const [la, lo, n] of outside) { const w = toW(la, lo); for (const p of NEW) assert.ok(!P[p.id].has(w.x, w.z), `${p.id} が対象外の ${n} を含む`); }
  // 「局所」パッチであること（全国高精細化ではない）：各 26 km × 46 km 以内、合計 2,400 km² 以内
  let area = 0;
  for (const p of NEW) { const w = (p.nx - 1) * p.step, h = (p.nz - 1) * p.step; assert.ok(w <= 26 && h <= 46, `${p.id} ${w}×${h}`); area += w * h; }
  assert.ok(area < 2400, `area ${area}`); // 4 パッチ合計 約 2,250 km²（既存の osaka-bay 1 つで約 1,700 km²）
});

test('scope：新しいパッチは既存パッチとも互いにも重ならない（川崎は tokyo-bay の南辺にちょうど接する）', () => {
  const r = (q) => [q.p.x0, q.p.z0, q.maxX, q.maxZ];
  const all = Object.values(P);
  for (const a of NEW.map((p) => P[p.id])) for (const b of all) {
    if (a === b) continue;
    const [ax0, az0, ax1, az1] = r(a), [bx0, bz0, bx1, bz1] = r(b);
    assert.ok(!(ax0 < bx1 && bx0 < ax1 && az0 < bz1 && bz0 < az1), `${a.p.id} と ${b.p.id} が重なる`);
  }
  assert.equal(P['kawasaki-yokohama-miura'].p.z0, P['tokyo-bay'].maxZ, '川崎の北辺 = tokyo-bay の南辺（隙間なし）');
});

/* ---------------------------------------------------------------------- */
/* 2. production data integrity                                            */
/* ---------------------------------------------------------------------- */
test('data：各パッチは (nz+2)×(nx+2) の Int16・範囲内の標高・既存と同じ manifest 項目・出典', () => {
  for (const p of NEW) {
    const size = statSync(root + 'data/terrain/detail/' + p.file).size;
    assert.equal(size, (p.nx + 2) * (p.nz + 2) * 2, p.id);
    for (const k of ['x0', 'z0', 'step', 'nx', 'nz', 'maxDistKm']) assert.ok(Number.isFinite(p[k]), `${p.id}.${k}`);
    assert.ok(p.step >= 0.08 && p.step <= 0.12, `${p.id} step ${p.step}`);
    assert.equal(p.maxDistKm, 260, '描画距離は既存パッチと同じ');
    assert.deepEqual(p.suppressLakes, []);
    assert.match(p.source, /国土数値情報 行政区域 N03/);
    assert.match(p.source, /Copernicus DEM GLO-90/);
    const d = P[p.id].d;
    let mn = Infinity, mx = -Infinity;
    for (const v of d) { mn = Math.min(mn, v); mx = Math.max(mx, v); }
    assert.ok(mn >= -250 && mx <= 4000, `${p.id} ${mn}..${mx}`);
    assert.equal(mx, p.stats.maxM);
    assert.ok(p.stats.landRatio > 0.3 && p.stats.landRatio < 0.9);
  }
  // 配信データの増分（4 パッチ合計 < 600 KB）
  const bytes = NEW.reduce((s, p) => s + statSync(root + 'data/terrain/detail/' + p.file).size, 0);
  assert.ok(bytes < 600 * 1024, `${bytes}`);
});

test('data：陸／海が国土数値情報 N03 の海岸線どおり（海岸から 150 m 以上の点）。旧 1 km 地形で逆だった所が直っている', () => {
  const LAND = {
    'kawasaki-yokohama-miura': [[35.462, 139.682, '大黒ふ頭'], [35.438, 139.673, '本牧ふ頭'], [35.49, 139.75, '東扇島'], [35.28, 139.67, '横須賀市街'], [35.145, 139.625, '三浦市街'], [35.1345, 139.615, '城ヶ島']],
    shizuoka: [[35.005, 138.525, '三保半島'], [34.96, 138.4, '駿河区市街']],
    nagoya: [[35.025, 136.88, '東海市の埋立地'], [35.04, 136.815, '飛島ふ頭'], [35.1, 136.86, '港区市街']],
    'southern-okinawa': [[26.195, 127.646, '那覇空港'], [26.217, 127.72, '首里'], [26.165, 127.815, '知念半島'], [26.085, 127.665, '喜屋武岬付近']],
  };
  const SEA = {
    'kawasaki-yokohama-miura': [[35.48, 139.78, '川崎沖の東京湾'], [35.452, 139.66, '横浜港'], [35.18, 139.7, '金田湾'], [35.26, 139.56, '相模湾（葉山沖）']],
    shizuoka: [[35.01, 138.5, '折戸湾（清水港の奥）'], [34.94, 138.47, '駿河湾（久能沖）']],
    nagoya: [[35.08, 136.88, '名古屋港（ガーデンふ頭前）'], [35.078, 136.83, '藤前干潟（庄内川・新川河口）']],
    'southern-okinawa': [[26.225, 127.665, '那覇港'], [26.2, 127.78, '中城湾'], [26.12, 127.64, '糸満沖']],
  };
  for (const [id, pts] of Object.entries(LAND)) for (const [la, lo, n] of pts) assert.ok(H(id, la, lo) > 0, `${n} が陸になっていない`);
  for (const [id, pts] of Object.entries(SEA)) for (const [la, lo, n] of pts) assert.ok(H(id, la, lo) < 0, `${n} が海になっていない`);
  // 旧 1 km 地形（Natural Earth の海岸）では逆だった点
  const fixed = [[35.462, 139.682, 1, '大黒ふ頭'], [35.1345, 139.615, 1, '城ヶ島'], [35.01, 138.5, -1, '折戸湾'], [35.08, 136.88, -1, '名古屋港'], [35.078, 136.83, -1, '藤前干潟'], [26.1715, 127.824, 1, '斎場御嶽']];
  for (const [la, lo, s, n] of fixed) { const w = toW(la, lo); assert.ok(Math.sign(oneKm(w.x, w.z)) === -s, `${n}: 旧地形は逆のはず`); }
});

test('data：海岸線の点数・形が「階段状の 1 km 格子」より細かい（陸／海の境の辺の数）', () => {
  for (const p of NEW) {
    const W = p.nx + 2, d = P[p.id].d;
    let edges = 0;
    for (let j = 1; j <= p.nz; j++) for (let i = 1; i < p.nx; i++) if ((d[j * W + i] > 0) !== (d[j * W + i + 1] > 0)) edges++;
    // 1 km 格子の海岸線（同じ範囲）よりずっと多い
    let old = 0;
    for (let z = p.z0; z <= P[p.id].maxZ; z += 1) for (let x = p.x0; x < P[p.id].maxX - 1; x += 1) if ((oneKm(x, z) > 0) !== (oneKm(x + 1, z) > 0)) old++;
    assert.ok(edges > old * 8, `${p.id} ${edges} vs 1km ${old}`);
  }
});

/* ---------------------------------------------------------------------- */
/* 3. patch boundary                                                       */
/* ---------------------------------------------------------------------- */
test('boundary：外周は隣に描かれるメッシュの面（1 km タイルの三角形・川崎の北辺は tokyo-bay）より下にならない（terrain crack = 0）。段差は小さい', () => {
  // 隣の面は切り抜き線で途切れるだけなので、縁が少しでも低いと下が透ける。縁は面 + 1 m 以上（外から見た段差はスカートが覆う）
  const tb = P['tokyo-bay'];
  for (const p of NEW) {
    const q = P[p.id], W = p.nx + 2;
    const ref = (x, z) => (tb.has(x, z) && x > p.x0 + 1e-6 && x < q.maxX - 1e-6 && Math.abs(z - tb.maxZ) < 1e-6 ? tb.at(x, z, true) : oneKm(x, z, true));
    let cracks = 0, lipMax = 0, lipSum = 0, n = 0;
    const seg = (i0, j0, i1, j1) => {
      const h0 = q.d[(j0 + 1) * W + i0 + 1], h1 = q.d[(j1 + 1) * W + i1 + 1];
      for (let k = 0; k <= 16; k++) {
        const t = k / 16, x = p.x0 + (i0 + (i1 - i0) * t) * p.step, z = p.z0 + (j0 + (j1 - j0) * t) * p.step;
        const lip = h0 + (h1 - h0) * t - ref(x, z);
        if (lip < -1e-6) cracks++;
        lipMax = Math.max(lipMax, lip); lipSum += lip; n++;
      }
    };
    for (let i = 0; i < p.nx - 1; i++) { seg(i, 0, i + 1, 0); seg(i, p.nz - 1, i + 1, p.nz - 1); }
    for (let j = 0; j < p.nz - 1; j++) { seg(0, j, 0, j + 1); seg(p.nx - 1, j, p.nx - 1, j + 1); }
    assert.equal(cracks, 0, `${p.id} crack`);
    assert.ok(lipMax <= 12, `${p.id} lip max ${lipMax}`);
    assert.ok(lipSum / n <= 3, `${p.id} lip mean ${lipSum / n}`);
  }
});

test('boundary：外周 1.2 km のなじませ帯に急な段差が無い（隣の頂点との差 ≤ 実地形の範囲）', () => {
  for (const p of NEW) {
    const q = P[p.id], W = p.nx + 2;
    let worst = 0;
    const band = Math.round(1.2 / p.step) + 1;
    for (let j = 1; j <= p.nz; j++) for (let i = 1; i < p.nx; i++) {
      const inBand = Math.min(i - 1, p.nx - i, j - 1, p.nz - j) <= band;
      if (!inBand) continue;
      worst = Math.max(worst, Math.abs(q.d[j * W + i] - q.d[j * W + i + 1]), Math.abs(q.d[j * W + i] - q.d[(j + 1) * W + i]));
    }
    // 80〜120 m 間隔で 60 m 以内（1 km 地形の最大勾配の範囲。崖を作っていない）
    assert.ok(worst <= 60, `${p.id} band step ${worst}`);
  }
});

/* ---------------------------------------------------------------------- */
/* 4. renderer                                                             */
/* ---------------------------------------------------------------------- */
test('terrain.js：変更は切り抜き枠 12 → 16 と、新規パッチ用の色ムラ補間（manifest の colorJitter で opt-in）だけ（その他は Phase 4F-7.1 と同一）', () => {
  const src0 = read('js/terrain.js');
  // 色の補間（Phase 4F-8 で追加した begin〜end のブロックと、その呼び出し）を取り除く
  const src = src0
    .replace(/\/\/ ---- 【Phase 4F-8】begin[\s\S]*?\/\/ ---- 【Phase 4F-8】end ----\n\n/, '')
    .replace(/\n      \/\/ 【Phase 4F-8】colorJitter[^\n]*/, '')
    .replace(", p.nz - 1, p.colorJitter === '1km-lattice' ? (x, z) => patchHeight(p, x, z) : null);", ', p.nz - 1);')
    .replace('function buildTileGeometry(n, step, ox, oz, hAt, nz = n, latticeHeightAt = null) {\n  const latticeJitter = !!latticeHeightAt;', 'function buildTileGeometry(n, step, ox, oz, hAt, nz = n) {')
    .replace('terrainColor(hm, ny, _ll.lat, x, z, tmp, latticeJitter ? latticeJitterAt(x, z) : undefined);', 'terrainColor(hm, ny, _ll.lat, x, z, tmp);')
    .replace('  if (latticeHeightAt) blendLatticeColors(col, pos, V, VZ, step, ox, oz, latticeHeightAt); // 【Phase 4F-8】\n\n', '')
    .replace('function terrainColor(h, ny, lat, x, z, out, jitterOverride) {', 'function terrainColor(h, ny, lat, x, z, out) {')
    .replace('jitterOverride ?? (hash2(', '(hash2(')
    .replace('list.slice(0, rects.length).forEach((p, i) => setDetailRect(rects[i], p)); // 【Phase 4F-8】clipInsetKm', 'list.slice(0, rects.length).forEach((p, i) => rects[i].set(p.x0, p.z0, p.maxX, p.maxZ));')
    .replace('setDetailRect(rects[i], pt); // 【Phase 4F-8】clipInsetKm', 'rects[i].set(pt.x0, pt.z0, pt.maxX, pt.maxZ);');
  // 既存パッチ（manifest に colorJitter なし）は従来どおり
  // 【MapSeto】setouchi-okayama-kagawa / shimanami は Phase 4F-8 と同じ作り方（N03 海岸線・色ムラ補間・切り抜きの内側寄せ）に作り直したので除く（旧：既存 11 パッチすべて undefined）
  for (const p of MAN.patches.slice(0, 11).filter((q) => !MAPSETO_IDS.includes(q.id))) assert.equal(p.colorJitter, undefined, p.id);
  for (const p of NEW) assert.equal(p.colorJitter, '1km-lattice', p.id);
  for (const p of MAN.patches.slice(0, 11).filter((q) => !MAPSETO_IDS.includes(q.id))) assert.equal(p.clipInsetKm, undefined, p.id); // 【MapSeto】同上
  for (const p of NEW) assert.equal(p.clipInsetKm, 0.05, p.id);
  assert.match(src, /export const DETAIL_RECT_SLOTS = 16;/);
  assert.ok(MAN.patches.length <= 16, '枠の数 ≥ パッチの数');
  const reverted = src
    .replace("// 【Phase 4F-8】切り抜きの枠 12 → 16（既存 11 パッチ + 川崎・横浜・三浦 / 静岡 / 名古屋 / 沖縄本島南部 = 15）\nexport const DETAIL_RECT_SLOTS = 16;\n", '')
    .replace('Array.from({ length: DETAIL_RECT_SLOTS }', 'Array.from({ length: 12 }')
    .replace("`uniform vec4 uDetailRects[ ${DETAIL_RECT_SLOTS} ]; uniform int uDetailCount;`", "'uniform vec4 uDetailRects[ 12 ]; uniform int uDetailCount;'")
    .replace('for ( int i = 0; i < ${DETAIL_RECT_SLOTS}; i ++ )', 'for ( int i = 0; i < 12; i ++ )');
  assert.equal(md5(reverted), 'c7149d9d06328029cf89763b8d1f6911');
  // 同じマテリアル・同じ読み込み（パッチごとに draw call 1、シェーダの種類は増えない）
  assert.match(src, /new THREE\.Mesh\(geo, this\.detailMaterial\)/);
  assert.match(src, /dht-terrain-v10-detail/);
});

/* ---------------------------------------------------------------------- */
/* 5. existing map regression                                              */
/* ---------------------------------------------------------------------- */
test('regression：既存 11 パッチ・1 km / 4 km 地形・地形 manifest は baseline と同一', () => {
  const d = createHash('md5');
  // 【MapSeto】MapSeto で作り直した 3 パッチ（MAPSETO_IDS）を除いた 8 パッチで比べる
  //   （旧値：11 パッチで fa8d6e4515e4a5a607b25290a6a982c5、manifest 先頭 11 項目 476d999c1704f39ceba65fc0971b33f4。除外後の値は baseline 84d4b76 で計算）
  const UNCHANGED = BASE_IDS.filter((id) => !MAPSETO_IDS.includes(id));
  for (const f of readdirSync(root + 'data/terrain/detail').sort()) if (f.endsWith('.bin') && UNCHANGED.some((id) => f === id + '.bin')) { d.update(f); d.update(readFileSync(root + 'data/terrain/detail/' + f)); }
  assert.equal(d.digest('hex'), '5ae46906d18800bd2d593b8c51023a4c');
  assert.equal(md5(JSON.stringify(MAN.patches.filter((p) => UNCHANGED.includes(p.id)))), '7ffc9cd53d9d6f65714138953e53986f');
  const { patches, _comment_phase4f8, _comment_mapseto, ...top } = MAN; // 【MapSeto】_comment_mapseto を足したので除く
  assert.equal(md5(JSON.stringify(top)), '3472d135697c122c058f3aa200523894');
  const h = createHash('md5');
  // 【MapSeto】瀬戸内 4 河川の河道を刻んだ 1km チャンク 8 つを除く（旧値：全チャンクで 4d6bcb9fca53cbff617125bc0c1a48d6。除外後の値は baseline 84d4b76 で計算）
  const MAPSETO_CH = ['h_15_6.bin', 'h_15_7.bin', 'h_16_6.bin', 'h_16_7.bin', 'h_17_5.bin', 'h_17_6.bin', 'h_18_5.bin', 'h_18_6.bin'];
  for (const f of readdirSync(root + 'data/terrain/hi').sort()) if (!MAPSETO_CH.includes(f)) { h.update(f); h.update(readFileSync(root + 'data/terrain/hi/' + f)); }
  assert.equal(h.digest('hex'), '34a0ed6c416792613adf13f015d6cf3d');
  assert.equal(md5(readFileSync(root + 'data/terrain/coarse.bin')), 'aa9880bf3fad335cdd46e840335f1838');
  assert.equal(md5(readFileSync(root + 'data/terrain/manifest.json')), '2c3e0d476bf9130722eeb4e13211acf0');
});

test('regression：河川（京都 5 河川・安倍川を含む）・湖・ランドマーク・都市ラベル・駅・ルート（新幹線・フェリー）は変更なし', () => {
  const H5 = {
    'data/water.json': '65bbe2d43524266698922cb624e71690', // 【MapSeto】瀬戸内 4 河川を追加。旧値 237de1290dce5cb3dc78e9f6f157911e
    'data/landmarks.json': '0b2dc1f8199faea4df1677a803c7361a',
    'data/landmarks-v8.json': 'facb570df421d7c3ef489996c08b3141',
    'data/landmarks-v10.json': 'efe05332091029ae6bd5d291aa08cfb2', // 【MapSeto】来島海峡大橋・瀬戸大橋の経路とランドマーク 6 件。旧値 d50b80bdbc9750596f66ecea8111ef49
    'data/cities.json': 'dbd1519af9f6a16465bf3c2a2c70d779',
    'data/stations.json': '1cbe2b7c90a45849735af8655f76a2f7',
    'data/places.json': '7364d023685d7b9f2aa3659e45d873a8',
    'data/routes/shinkansen.json': 'c1525e90176995b495a97c537d7be3cd',
    'data/routes/ferry-kagoshima-naha.json': 'fb93e9fe239e8bfa97138db263656899',
    'data/routes/connector-kagoshima.json': 'f5cb1dec4c7ffe60681d00d0d891f844',
    'data/routes/journey.json': '91e22bbc18d6822d80058eb8b62beaea',
    'data/routes/locations-1km.json': '5f7a93c6f22f0ff0eaf79175bdba8da1',
  };
  for (const [f, h] of Object.entries(H5)) assert.equal(md5(Buffer.from(revertOmiya(readFileSync(root + f, 'utf8')))), h, f); // 【Omiya】大宮始発で変えたルート・駅データは差分を戻して比べる（旧：md5(readFileSync(root + f))）
});

test('regression：新幹線は対象地域内で陸の上のまま（海に入らない）。安倍川のリボンは新しい海岸を横切って海へつながる', () => {
  const sh = json('data/routes/shinkansen.json');
  let n = 0;
  for (const q of sh.points) {
    const [la, lo] = Array.isArray(q) ? q : [q.lat, q.lon];
    const w = toW(la, lo);
    for (const p of NEW) if (P[p.id].has(w.x, w.z)) { n++; assert.ok(P[p.id].at(w.x, w.z) > 0, `新幹線 ${la},${lo} が海 (${p.id})`); }
  }
  assert.ok(n >= 40, `対象地域内の新幹線の点 ${n}`);
  const abe = json('data/water.json').rivers.find((r) => r.id === 'river-abe');
  const last = abe.points.at(-1), prev = abe.points.at(-2);
  assert.ok(H('shizuoka', last[0], last[1]) < 0, '安倍川の河口点は海');
  assert.ok(H('shizuoka', prev[0], prev[1]) > 0, '1 つ手前は陸（リボンは海岸を横切る＝河口が陸で途切れない）');
});

test('regression：ランドマークの位置にある地表が対象地域で破綻していない（主要ランドマークは陸、海の上のもの＝氷川丸は海）', () => {
  const lm = json('data/landmarks.json');
  const L = Object.fromEntries((Array.isArray(lm) ? lm : lm.landmarks).concat(json('data/landmarks-v8.json').landmarks ?? [], json('data/landmarks-v10.json').landmarks ?? []).map((l) => [l.id, l]));
  const land = { 'yokohama-landmark-tower': 'kawasaki-yokohama-miura', 'yokohama-marine-tower': 'kawasaki-yokohama-miura', 'yokosuka-naval-port': 'kawasaki-yokohama-miura', 'miho-matsubara': 'shizuoka', 'kunozan-toshogu': 'shizuoka', 'atsuta-jingu': 'nagoya', 'nagoya-port-aquarium': 'nagoya', shurijo: 'southern-okinawa', 'naha-airport': 'southern-okinawa', 'okinawa-peace-park': 'southern-okinawa', 'sefa-utaki': 'southern-okinawa', 'jogashima-lighthouse': 'kawasaki-yokohama-miura', 'kannonzaki-lighthouse': 'kawasaki-yokohama-miura' };
  for (const [id, pid] of Object.entries(land)) { const l = L[id]; assert.ok(l, id); assert.ok(H(pid, l.lat, l.lon) > 0, `${id} が海`); }
  assert.ok(H('kawasaki-yokohama-miura', L['yamashita-hikawamaru'].lat, L['yamashita-hikawamaru'].lon) < 0, '氷川丸（係留船）は水面');
  // 名古屋城・羽田空港・首里城 などの位置は変えていない（landmarks*.json の md5 は上で確認）
});

/* ---------------------------------------------------------------------- */
/* 6. validation JSON                                                      */
/* ---------------------------------------------------------------------- */
test('docs/phase4f8_validation.json：target regions = 4・additional = NONE・overlap / crack / NaN / Infinity = 0', () => {
  const v = json('docs/phase4f8_validation.json');
  assert.equal(v.baseline_test_count, 197);
  assert.equal(v.target_region_count, 4);
  assert.equal(v.additional_regions, 'NONE');
  for (const k of ['kawasaki_yokohama_miura', 'shizuoka', 'nagoya', 'southern_okinawa']) assert.ok(v[k] && v[k].patch_id, k);
  assert.equal(v.land_water_overlap.invalid_total, 0);
  assert.equal(v.terrain_cracks.total, 0);
  assert.equal(v.nan_count, 0);
  assert.equal(v.infinity_count, 0);
  assert.equal(v.runtime_errors, 0);
  assert.equal(v.test_failures, 0);
  assert.ok(v.test_total > 197);
});
