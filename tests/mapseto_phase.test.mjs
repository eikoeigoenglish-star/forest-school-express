// MapSeto — 来島海峡大橋・瀬戸大橋の四国側の接続、岡山南部〜香川北部の詳細地形、ランドマーク 6 件、瀬戸内 4 河川（node --test）
//   data だけを検査する（js の変更なし）。地形は tests/regional_map_phase4f8.test.mjs と同じサンプラ（terrain.js の getHeightMeters と同じ双線形）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { revertOmiya } from './fixtures/omiya/revert.mjs';

const root = new URL('../', import.meta.url).pathname;
const read = (p) => readFileSync(root + p, 'utf8');
const json = (p) => JSON.parse(read(p));
const md5 = (b) => createHash('md5').update(b).digest('hex');
const LON0 = 132.5, LAT0 = 31.0, KM = (6371.0088 * Math.PI) / 180;
const toW = (lat, lon) => ({ x: (lon - LON0) * KM * Math.cos((lat * Math.PI) / 180), z: -(lat - LAT0) * KM });

const MAN = json('data/terrain/detail/manifest.json');
const TM = json('data/terrain/manifest.json');
const W10 = json('data/landmarks-v10.json');
const WATER = json('data/water.json');

function patchOf(p) {
  const d = new Int16Array(readFileSync(root + 'data/terrain/detail/' + p.file).buffer.slice(0));
  const maxX = p.x0 + (p.nx - 1) * p.step, maxZ = p.z0 + (p.nz - 1) * p.step, W = p.nx + 2;
  return {
    p, d, maxX, maxZ, W,
    has: (x, z) => x >= p.x0 && x <= maxX && z >= p.z0 && z <= maxZ,
    at(x, z) {
      const fx = (x - p.x0) / p.step + 1, fz = (z - p.z0) / p.step + 1;
      const i = Math.min(W - 2, Math.floor(fx)), j = Math.min(p.nz, Math.floor(fz)), tx = fx - i, tz = fz - j;
      const a = d[j * W + i], b = d[j * W + i + 1], c = d[(j + 1) * W + i], e = d[(j + 1) * W + i + 1];
      return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + e * tx) * tz;
    },
  };
}
const PATCHES = MAN.patches.map(patchOf);
const hiCache = new Map();
function oneKm(x, z, tri = false) {
  const g = TM.grid, S = TM.hi.samples, lx = x - g.x0, lz = z - g.z0, cx = Math.floor(lx / g.chunkKm), cz = Math.floor(lz / g.chunkKm), key = `${cx}_${cz}`;
  if (!hiCache.has(key)) hiCache.set(key, new Int16Array(readFileSync(root + `data/terrain/hi/h_${key}.bin`).buffer.slice(0)));
  const hd = hiCache.get(key);
  const fx = lx - cx * g.chunkKm + 1, fz = lz - cz * g.chunkKm + 1, i = Math.min(S - 2, Math.floor(fx)), j = Math.min(S - 2, Math.floor(fz)), tx = fx - i, tz = fz - j;
  const a = hd[j * S + i], b = hd[j * S + i + 1], c = hd[(j + 1) * S + i], d = hd[(j + 1) * S + i + 1];
  // tri = 1 km タイルのメッシュ面（buildTileGeometry の三角形）
  if (tri) return tx + tz <= 1 ? a + (b - a) * tx + (c - a) * tz : d + (c - d) * (1 - tx) + (b - d) * (1 - tz);
  return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
}
/** 画面に出る地表（manifest の順で最初に含むパッチ、無ければ 1 km 地形）と、その出どころ */
function ground(lat, lon) {
  const { x, z } = toW(lat, lon);
  const q = PATCHES.find((t) => t.has(x, z));
  return q ? { h: q.at(x, z), src: q.p.id } : { h: oneKm(x, z), src: '1km' };
}
const distKm = (a, b) => { const p = toW(a[0], a[1]), q = toW(b[0], b[1]); return Math.hypot(p.x - q.x, p.z - q.z); };

/* ---------------------------------------------------------------------- */
/* 1. 詳細地形                                                             */
/* ---------------------------------------------------------------------- */
const SETO = MAN.patches.find((p) => p.id === 'setouchi-okayama-kagawa');

test('地形：seto を setouchi-okayama-kagawa に置き換え（同じ 4 番目・パッチ数 15・枠 16 以内）。seto.bin は消した', () => {
  assert.ok(SETO);
  assert.equal(MAN.patches.length, 15);
  assert.equal(MAN.patches[3].id, 'setouchi-okayama-kagawa');
  assert.ok(!MAN.patches.some((p) => p.id === 'seto'));
  assert.ok(!existsSync(root + 'data/terrain/detail/seto.bin'));
  assert.match(read('js/terrain.js'), /export const DETAIL_RECT_SLOTS = 16;/);
  assert.equal(SETO.phase, 'MapSeto');
  assert.equal(SETO.colorJitter, '1km-lattice'); // Phase 4F-8 と同じ色ムラ補間
  assert.equal(SETO.clipInsetKm, 0.05);
  assert.equal(SETO.step, 0.2); // スマホ負荷のため 0.16 → 0.2 km（頂点 182,665 → 117,096）
  assert.equal(SETO.maxDistKm, 200); // スマホ負荷：既存（260）より近くまでしか描かない
  assert.match(SETO.source, /N03/);
  assert.match(SETO.source, /Copernicus/);
  const sh = MAN.patches.find((p) => p.id === 'shimanami');
  assert.equal(sh.phase, 'MapSeto');
  assert.equal(sh.step, 0.15);
});

test('地形：対象の場所（岡山南部・香川北部・島しょ）をすべて含む', () => {
  const q = patchOf(SETO);
  const PLACES = [
    [34.486, 133.362, '福山'], [34.507, 133.507, '笠岡'], [34.585, 133.772, '倉敷'], [34.52, 133.80, '水島'], [34.487, 133.946, '玉野'],
    [34.62, 133.93, '岡山南部'], [34.62, 134.13, '牛窓'], [34.289, 133.798, '丸亀'], [34.31, 133.82, '宇多津'], [34.316, 133.86, '坂出'],
    [34.34, 134.047, '高松'], [34.325, 134.17, 'さぬき'], [34.46, 133.99, '直島'], [34.49, 134.09, '豊島'], [34.48, 134.23, '小豆島'], [34.40, 133.81, '瀬戸大橋'],
  ];
  for (const [lat, lon, n] of PLACES) { const w = toW(lat, lon); assert.ok(q.has(w.x, w.z), n); }
});

test('地形：(nz+2)×(nx+2) の Int16・標高は実地形の範囲・他のパッチと重ならない', () => {
  const q = patchOf(SETO);
  assert.equal(q.d.length, (SETO.nx + 2) * (SETO.nz + 2));
  let mx = -1e9, mn = 1e9;
  for (const v of q.d) { mx = Math.max(mx, v); mn = Math.min(mn, v); }
  assert.ok(mx < 900 && mx > 700, `max ${mx}`); // 星ヶ城山 817 m（小豆島）
  assert.ok(mn > -200, `min ${mn}`);
  for (const t of PATCHES) {
    if (t.p.id === SETO.id) continue;
    const ox = Math.min(q.maxX, t.maxX) - Math.max(SETO.x0, t.p.x0), oz = Math.min(q.maxZ, t.maxZ) - Math.max(SETO.z0, t.p.z0);
    assert.ok(ox <= 0 || oz <= 0, `overlap ${t.p.id}`);
  }
});

test('地形：外周は 1 km 地形の面より下にならない（割れ目 0）。なじませ帯の勾配は実地形の範囲', () => {
  // tests/regional_map_phase4f8.test.mjs と同じ判定：外周の辺に沿って、隣に描かれる 1 km タイルの三角形の面より低い所が無い
  const q = patchOf(SETO), p = SETO;
  let cracks = 0, lipMax = 0, lipSum = 0, n = 0;
  const seg = (i0, j0, i1, j1) => {
    const h0 = q.d[(j0 + 1) * q.W + i0 + 1], h1 = q.d[(j1 + 1) * q.W + i1 + 1];
    for (let k = 0; k <= 16; k++) {
      const t = k / 16, x = p.x0 + (i0 + (i1 - i0) * t) * p.step, z = p.z0 + (j0 + (j1 - j0) * t) * p.step;
      const lip = h0 + (h1 - h0) * t - oneKm(x, z, true);
      if (lip < -1e-6) cracks++;
      lipMax = Math.max(lipMax, lip); lipSum += lip; n++;
    }
  };
  for (let i = 0; i < p.nx - 1; i++) { seg(i, 0, i + 1, 0); seg(i, p.nz - 1, i + 1, p.nz - 1); }
  for (let j = 0; j < p.nz - 1; j++) { seg(0, j, 0, j + 1); seg(p.nx - 1, j, p.nx - 1, j + 1); }
  assert.equal(cracks, 0, 'crack');
  assert.ok(lipMax <= 13, `lip max ${lipMax}`); // Phase 4F-8（0.08〜0.12 km 間隔）は 12 m。0.2 km 間隔の分だけ縁の補間差が大きい
  assert.ok(lipSum / n <= 3, `lip mean ${lipSum / n}`);
  // Phase 4F-8 は 80〜120 m 間隔で 60 m 以内（勾配 0.5〜0.75）。200 m 間隔なので勾配 0.75 ＝ 150 m を上限にする
  const band = Math.round(1.2 / p.step) + 1, W = p.nx + 2;
  let worst = 0;
  for (let j = 1; j <= p.nz; j++) for (let i = 1; i < p.nx; i++) {
    if (Math.min(i - 1, p.nx - i, j - 1, p.nz - j) > band) continue;
    worst = Math.max(worst, Math.abs(q.d[j * W + i] - q.d[j * W + i + 1]), Math.abs(q.d[j * W + i] - q.d[(j + 1) * W + i]));
  }
  assert.ok(worst <= 150, `band step ${worst}`);
});

test('地形：陸／海が N03 の海岸線どおり（旧 DEM マスクで欠けていた埋立地・低地が陸、海峡は海）', () => {
  const LAND = [[34.338, 133.83, '番の州（坂出）'], [34.29, 133.79, '丸亀港の埋立地'], [34.50, 133.73, '水島コンビナート'], [34.615, 133.90, '児島湾干拓地（藤田）'], [34.46, 133.99, '直島'], [34.48, 134.25, '小豆島']];
  const SEA = [[34.40, 133.70, '備讃瀬戸（西）'], [34.42, 134.10, '直島と小豆島の間'], [34.375, 134.05, '高松港沖'], [34.55, 134.20, '小豆島北側（播磨灘）']];
  for (const [lat, lon, n] of LAND) { const g = ground(lat, lon); assert.equal(g.src, SETO.id, n); assert.ok(g.h > 0, `${n} ${g.h}`); }
  for (const [lat, lon, n] of SEA) { const g = ground(lat, lon); assert.ok(g.h <= 0, `${n} ${g.h}`); }
});

/* ---------------------------------------------------------------------- */
/* 2. 橋                                                                   */
/* ---------------------------------------------------------------------- */
function bridgeCheck(id, minKm, maxKm) {
  const b = W10.augment[id];
  assert.ok(b && Array.isArray(b.path), id);
  const path = b.path, spans = b.spans;
  // 両端は本土・四国の陸
  for (const k of [0, path.length - 1]) { assert.equal(path[k][2], 'land'); const g = ground(path[k][0], path[k][1]); assert.ok(g.h > 0, `${id} end ${k} ${g.h} ${g.src}`); }
  // 径間の端（桁の高さ = deckM）以外の点は、js/landmarks.js の buildBridge で「地表 + 0.02」になる。
  //   それらがすべて陸の上（海に入ると桁が海面まで沈む）
  for (let i = 0; i < path.length; i++) {
    if (spans.some((s) => i === s.from || i === s.to)) continue;
    const g = ground(path[i][0], path[i][1]);
    assert.ok(g.h > 0, `${id} point ${i} (${path[i][2]}) h ${g.h.toFixed(1)} ${g.src}`);
  }
  let L = 0;
  for (let i = 1; i < path.length; i++) L += distKm(path[i - 1], path[i]);
  assert.ok(L >= minKm && L <= maxKm, `${id} length ${L.toFixed(2)}`);
  return { b, L };
}

test('橋：来島海峡大橋は大島—武志島—馬島—今治（糸山）の順。両端と島の上の点は陸、中央径間は海の上', () => {
  const { b } = bridgeCheck('kurushima-bridge', 3.6, 5.0); // 実長 4.1 km（第一〜第三大橋）＋両端の取付部
  const p = b.path;
  // 大島側（北西）から今治側（東）へ
  assert.ok(p[0][1] < p[p.length - 1][1]);
  const imabari = p[p.length - 1];
  assert.ok(Math.abs(imabari[0] - 34.1165) < 0.003 && Math.abs(imabari[1] - 133.019) < 0.003, '今治・糸山');
  // 3 つの吊橋の主径間（N03 の水域）：第一 600・第二 1020・第三 1030 m（並びは大島側から 第一・第二・第三）
  const MAIN = [[1, 2, 0.6], [3, 4, 1.02], [5, 6, 1.03]];
  for (const [a, c] of MAIN) {
    const mid = [(p[a][0] + p[c][0]) / 2, (p[a][1] + p[c][1]) / 2];
    assert.ok(ground(mid[0], mid[1]).h <= 0, `span ${a}-${c} mid in sea`);
  }
  assert.equal(b.spans.length, 3);
  assert.ok(b.spans.every((s) => s.type === 'suspension'));
});

test('橋：瀬戸大橋は本州（下津井）〜四国（坂出・番の州）。四国側の端が四国の陸につながる', () => {
  const { b } = bridgeCheck('seto-ohashi', 8.5, 11); // 海峡部 9.4 km
  const end = b.path[b.path.length - 1];
  const g = ground(end[0], end[1]);
  assert.equal(g.src, SETO.id);
  // 端から四国本土（坂出市街・宇多津）まで、パッチの陸の格子点だけをたどって行ける（旧 v10 のパッチでは番の州が島になっていた）
  const q = patchOf(SETO), p = SETO, W = p.nx + 2;
  const cell = (lat, lon) => { const w = toW(lat, lon); return [Math.round((w.x - p.x0) / p.step), Math.round((w.z - p.z0) / p.step)]; };
  const land = (i, j) => i >= 0 && j >= 0 && i < p.nx && j < p.nz && q.d[(j + 1) * W + i + 1] > 0;
  const [si, sj] = cell(end[0], end[1]);
  assert.ok(land(si, sj), 'end on land');
  const seen = new Uint8Array(p.nx * p.nz), st = [[si, sj]]; seen[sj * p.nx + si] = 1;
  while (st.length) { const [i, j] = st.pop(); for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, c = j + dj; if (land(a, c) && !seen[c * p.nx + a]) { seen[c * p.nx + a] = 1; st.push([a, c]); } } }
  for (const [lat, lon, n] of [[34.316, 133.86, '坂出市街'], [34.31, 133.82, '宇多津'], [34.30, 133.95, '坂出・府中（内陸）']]) { const [i, j] = cell(lat, lon); assert.ok(seen[j * p.nx + i], `land link ${n}`); }
  assert.equal(b.spans.length, 6);
});

/* ---------------------------------------------------------------------- */
/* 3. ランドマーク                                                         */
/* ---------------------------------------------------------------------- */
const LM = {
  'gold-tower': ['ゴールドタワー', 'tower', 34.31140, 133.80838],
  'ushimado-olive-garden': ['牛窓オリーブ園', 'garden', 34.62569, 134.15625],
  'chichu-art-museum': ['地中美術館', 'building', 34.44983, 133.98582],
  kankakei: ['寒霞渓', 'gorge', 34.51556, 134.30083],
  'shizutani-school': ['閑谷学校', 'temple', 34.7964, 134.2195],
  'bizen-osafune-sword-museum': ['備前長船刀剣博物館', 'building', 34.72167, 134.10694],
};

test('ランドマーク：6 件・名前・種類・座標（確認した資料の値）・既存の tier 2 と同じ表示距離', () => {
  const items = W10.landmarks.filter((x) => x.group === 'japan-mapseto');
  assert.deepEqual(items.map((x) => x.id).sort(), Object.keys(LM).sort());
  const ids = new Set();
  for (const f of ['data/landmarks.json', 'data/landmarks-v8.json']) for (const x of json(f).landmarks) ids.add(x.id);
  for (const x of W10.landmarks) { assert.ok(!ids.has(x.id), `dup ${x.id}`); ids.add(x.id); }
  for (const x of items) {
    const [name, kind, lat, lon] = LM[x.id];
    assert.equal(x.name, name); assert.equal(x.kind, kind);
    assert.ok(Math.abs(x.lat - lat) < 1e-4 && Math.abs(x.lon - lon) < 1e-4, x.id);
    assert.equal(x.tier, 2);
    const S = { showKm: 50, fullKm: 14, labelKm: 32, nearKm: 30, imp: 0.45 }, M = { showKm: 85, fullKm: 22, labelKm: 55, nearKm: 50, imp: 0.6 };
    for (const [k, v] of Object.entries(x.size === 'S' ? S : M)) assert.equal(x[k], v, `${x.id}.${k}`);
    assert.ok(x._src && x._src.length > 10, `${x.id} 出典`);
  }
});

test('ランドマーク：陸の上（海に置いていない）。地下の美術館・自然の渓谷を高い建物にしない', () => {
  for (const x of W10.landmarks.filter((y) => y.group === 'japan-mapseto')) {
    const g = ground(x.lat, x.lon);
    assert.ok(g.h > 1, `${x.id} ${g.h} ${g.src}`);
  }
  const by = Object.fromEntries(W10.landmarks.map((x) => [x.id, x]));
  assert.ok(by['chichu-art-museum'].p.h <= 3, '地中美術館は低い平屋根だけ');
  assert.equal(by.kankakei.kind, 'gorge');
  assert.equal(by['gold-tower'].p.hM, 158);
  assert.ok(ground(by.kankakei.lat, by.kankakei.lon).h > 400, '寒霞渓は山の上');
});

/* ---------------------------------------------------------------------- */
/* 4. 河川                                                                 */
/* ---------------------------------------------------------------------- */
const RIV = { 'river-takahashi': '高梁川', 'river-asahi': '旭川', 'river-yoshii': '吉井川', 'river-ota': '太田川', 'river-kyu-ota': '旧太田川' };
const MOUTH = { 'river-takahashi': [34.52, 133.70], 'river-asahi': [34.60, 133.97], 'river-yoshii': [34.61, 134.04], 'river-ota': [34.36, 132.41], 'river-kyu-ota': [34.35, 132.44] };

test('河川：5 本（高梁川・旭川・吉井川・太田川・旧太田川）・既存と同じ形式・出典は国土数値情報 W05', () => {
  const rs = WATER.rivers.filter((r) => RIV[r.id]);
  assert.deepEqual(Object.fromEntries(rs.map((r) => [r.id, r.name])), RIV);
  assert.equal(WATER.rivers.length, 36);
  assert.match(WATER.license, /高梁川・旭川・吉井川・太田川・旧太田川の流路（MapSeto）: 出典：国土数値情報（河川データ）（国土交通省）/);
  for (const r of rs) {
    assert.equal(r.type, 'river'); assert.match(r.source, /W05-08/);
    assert.ok(r.widthKm >= 0.3 && r.widthKm <= 0.45, r.id); // 既存の大河川（0.3〜0.5 km）と同じ幅
    for (const pt of r.points) { assert.equal(pt.length, 4); assert.ok(pt.every(Number.isFinite)); }
    // 水面は上流ほど高い（下流へ単調に下がる）
    for (let i = 1; i < r.points.length; i++) assert.ok(r.points[i][2] <= r.points[i - 1][2] + 1e-6, `${r.id} ${i}`);
  }
});

test('河川：河口は正しい海（児島湾・水島灘・広島湾）に届き、水面より地表が上の点が無い（浮き・切れ無し）', () => {
  for (const r of WATER.rivers.filter((x) => RIV[x.id])) {
    const m = r.points[r.points.length - 1];
    assert.ok(distKm(m, MOUTH[r.id]) < 2.5, `${r.id} mouth ${m}`);
    // 河口から 1.5 km 以内に海がある
    let sea = false;
    for (let a = 0; a < 16 && !sea; a++) for (const d of [0.3, 0.6, 1.0, 1.5]) {
      const lat = m[0] + (d / KM) * Math.cos((a * Math.PI) / 8), lon = m[1] + (d / (KM * Math.cos((m[0] * Math.PI) / 180))) * Math.sin((a * Math.PI) / 8);
      if (ground(lat, lon).h <= 0) { sea = true; break; }
    }
    assert.ok(sea, `${r.id} reaches sea`);
    // 流路に沿って 0.2 km ごとに、地表が水面より上に出ない（河道を刻んである＝途中で切れて見えない・浮かない）
    let over = 0, n = 0;
    for (let i = 1; i < r.points.length; i++) {
      const a = r.points[i - 1], c = r.points[i], k = Math.max(1, Math.ceil(distKm(a, c) / 0.2));
      for (let t = 0; t < k; t++) {
        const u = t / k, lat = a[0] + (c[0] - a[0]) * u, lon = a[1] + (c[1] - a[1]) * u, surf = a[2] + (c[2] - a[2]) * u;
        if (ground(lat, lon).h > surf + 0.5) over++;
        n++;
      }
    }
    assert.ok(n > 30, r.id);
    assert.equal(over, 0, `${r.id} terrain above water (${over}/${n})`);
  }
  // 旧太田川は太田川の本流から分かれる
  const ota = WATER.rivers.find((r) => r.id === 'river-ota'), kyu = WATER.rivers.find((r) => r.id === 'river-kyu-ota');
  const d0 = Math.min(...ota.points.map((p) => distKm(p, kyu.points[0])));
  assert.ok(d0 < 0.6, `kyu-ota branches from ota ${d0}`);
});

/* ---------------------------------------------------------------------- */
/* 5. 変えないもの                                                         */
/* ---------------------------------------------------------------------- */
test('無変更：ルート・駅・距離・都市・ランドマーク（v8 まで）・js（terrain / landmarks / labels）', () => {
  const H = {
    'data/landmarks.json': '0b2dc1f8199faea4df1677a803c7361a',
    'data/landmarks-v8.json': 'facb570df421d7c3ef489996c08b3141',
    'data/cities.json': 'dbd1519af9f6a16465bf3c2a2c70d779',
    'data/stations.json': '1cbe2b7c90a45849735af8655f76a2f7',
    'data/places.json': '7364d023685d7b9f2aa3659e45d873a8',
    'data/routes/shinkansen.json': 'c1525e90176995b495a97c537d7be3cd',
    'data/routes/ferry-kagoshima-naha.json': 'fb93e9fe239e8bfa97138db263656899',
    'data/routes/connector-kagoshima.json': 'f5cb1dec4c7ffe60681d00d0d891f844',
    'data/routes/journey.json': '91e22bbc18d6822d80058eb8b62beaea',
    'data/routes/locations-1km.json': '5f7a93c6f22f0ff0eaf79175bdba8da1',
  };
  for (const [f, h] of Object.entries(H)) assert.equal(md5(Buffer.from(revertOmiya(read(f)))), h, f);
  // js は変えていない（data だけ）
  const JS = { 'js/terrain.js': '67e9a19b2629868cafa6876d1fdab168', 'js/landmarks.js': 'ca81d1cda5329bb0179635586d40801d', 'js/landmarks-japan.js': '52e67d57f00c5da765fdf9a7092d892c', 'js/labels.js': 'eae135e7596a25a9a54cf80b4b78fc90', 'js/water.js': '9984772b8726cb6a885fd09ad9fff318' };
  for (const [f, h] of Object.entries(JS)) assert.equal(md5(readFileSync(root + f)), h, f);
  // 地形の粗い 4 km・地形 manifest はそのまま
  assert.equal(md5(readFileSync(root + 'data/terrain/coarse.bin')), 'aa9880bf3fad335cdd46e840335f1838');
  assert.equal(md5(readFileSync(root + 'data/terrain/manifest.json')), '2c3e0d476bf9130722eeb4e13211acf0');
  // 既存の橋のうち MapSeto で変えたのは 2 本だけ（他の augment は v10 のまま）
  const changed = Object.keys(W10.augment).filter((k) => /MapSeto/.test(W10.augment[k].fit ?? ''));
  assert.deepEqual(changed.sort(), ['kurushima-bridge', 'seto-ohashi']);
});
