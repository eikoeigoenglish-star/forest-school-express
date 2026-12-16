// 【MapV11.1】MAP の星空の視認性の強化（列車・船内の窓の星が基準）と、竹生島の追加
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { revertOmiya } from './fixtures/omiya/revert.mjs'; // 【Omiya】

const BASE = JSON.stringify(new URL('../js/vendor/', import.meta.url).href);
register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(s, c, next) {
  if (s === 'three') return next(new URL('three.module.js', ${BASE}).href, c);
  if (s.startsWith('three/addons/')) return next(new URL('addons/' + s.slice(13), ${BASE}).href, c);
  return next(s, c);
}`));

const THREE = await import('three');
const { Environment, makeStarField, STAR_COUNT, STAR_MAX, STAR_BRIGHT, STAR_SIZE } = await import('../js/environment.js');
const { LOOKS } = await import('../js/timeofday.js');
const { ROOM_LOOKS } = await import('../js/interior/looks.js');
const { LandmarkSystem } = await import('../js/landmarks.js');
const { latLonToWorld } = await import('../js/geo.js');
const { MAPV111_CHANGED_FILES, revertMapV111 } = await import('./fixtures/mapv111/revert.mjs');

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (f) => readFileSync(root + f, 'utf8');
const json = (f) => JSON.parse(read(f));
const md5 = (b) => createHash('md5').update(b).digest('hex');
const km = (a, b) => { const p = latLonToWorld(a.lat, a.lon), q = latLonToWorld(b.lat, b.lon); return Math.hypot(p.x - q.x, p.z - q.z); };
const V11 = json('data/map-points-v11.json');

/* ---------------------------------------------------------------------- */
/* 星の「見え方」の目安（1 つの星が画面に出す光の量 = 点の面積 px² × 点の中の平均の不透明度）  */
/* ---------------------------------------------------------------------- */
const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
/** 点（一辺 1）の中の平均の不透明度：smoothstep(0.5, inner, r)（r = 中心からの距離） */
function coverage(inner) {
  let s = 0, n = 0;
  for (let i = 0; i < 64; i++) for (let j = 0; j < 64; j++) { const r = Math.hypot((i + 0.5) / 64 - 0.5, (j + 0.5) / 64 - 0.5); s += smooth(0.5, inner, r); n++; }
  return s / n;
}
/** MapV11（前の版）の星：同じ乱数の作り方で再現（2200 個・明るさ 0.85・大半は 0.32・1.5〜2.8px・縁から薄くなる丸） */
function previousStars() {
  let seed = 20261213;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const out = [];
  for (let i = 0; i < 2200; i++) {
    rnd(); rnd();
    const mag = 0.32 + 0.68 * rnd() ** 6;
    rnd();
    const size = 1.5 + (2.8 - 1.5) * mag * mag;
    out.push(0.85 * mag * size * size * coverage(0.18));
  }
  return out;
}
function currentStars() {
  const g = makeStarField(1).geometry;
  const mag = g.attributes.aMag.array;
  const out = [];
  for (let i = 0; i < mag.length; i++) {
    const size = STAR_SIZE.min + (STAR_SIZE.max - STAR_SIZE.min) * Math.min(1, Math.max(0, (mag[i] - 0.62) / 0.38));
    out.push(STAR_MAX * mag[i] * size * size * coverage(0.38));
  }
  return out;
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
// 車内・船内の窓の星：PointsMaterial size 1.6（画面の px・四角い点）・不透明度 0.9（夜）・700 個 / 上半球
const ROOM_STAR = 1.6 * 1.6 * ROOM_LOOKS.night.stars;

test('星空：夜は表示・朝 / 昼 / 夕方は表示しない（前の版のまま）', () => {
  const env = new Environment(new THREE.Scene(), { pixelRatio: 1 });
  env.applyLook(LOOKS.night);
  assert.equal(env.stars.visible, true);
  assert.equal(env.stars.material.uniforms.uStars.value, 1);
  for (const m of ['morning', 'day', 'evening']) {
    env.applyLook(LOOKS[m]);
    assert.equal(env.stars.visible, false, m);
  }
});

test('星空：1 つの星の明るさ（面積 × 不透明度）は前の版の 3 倍以上・夜空全体でも 2 倍以上。列車・船内の窓の星と同程度', () => {
  const prev = previousStars();
  const cur = currentStars();
  const perPrev = mean(prev), perCur = mean(cur);
  assert.ok(perCur >= perPrev * 3, `1 つの星：前 ${perPrev.toFixed(2)} → 今 ${perCur.toFixed(2)}`);
  const totPrev = perPrev * prev.length, totCur = perCur * cur.length;
  assert.ok(totCur >= totPrev * 2, `夜空全体：前 ${totPrev.toFixed(0)} → 今 ${totCur.toFixed(0)}`);
  // 車内の窓の星（1.6px × 0.9 = 2.30）と比べて 0.7〜1.6 倍（大きく離れない）
  assert.ok(perCur >= ROOM_STAR * 0.7 && perCur <= ROOM_STAR * 1.6, `MAP ${perCur.toFixed(2)} / 車内 ${ROOM_STAR.toFixed(2)}`);
  // 前の版は車内の 4 割未満（「ゴミか星か分からない」）
  assert.ok(perPrev < ROOM_STAR * 0.4, `前の版 ${perPrev.toFixed(2)}`);
  // 半球あたりの数：車内 700 に対して 1800（MAP は視野が広く、見下ろす角度では空の面積が小さいため少し多め）
  assert.equal(STAR_COUNT, 1800);
});

test('星空：強くしすぎない。最大 2.8px（大きな丸にしない）・不透明度の上限 0.95・明るい星は 6%・地平線のすぐ近くは薄い・一部だけ瞬く', () => {
  assert.deepEqual({ ...STAR_SIZE }, { min: 2.0, max: 2.8 });
  assert.equal(STAR_MAX, 0.95);
  assert.equal(STAR_BRIGHT, 0.06);
  const g = makeStarField(1).geometry;
  const mag = Array.from(g.attributes.aMag.array);
  const bright = mag.filter((m) => m >= 0.95).length / mag.length;
  assert.ok(bright > 0.03 && bright < 0.09, `明るい星 ${(bright * 100).toFixed(1)}%`);
  assert.ok(Math.min(...mag) >= 0.62 && Math.max(...mag) <= 1);
  const size = (m) => STAR_SIZE.min + (STAR_SIZE.max - STAR_SIZE.min) * Math.min(1, Math.max(0, (m - 0.62) / 0.38));
  const sorted = mag.map(size).sort((a, b) => a - b);
  assert.ok(sorted[Math.floor(sorted.length / 2)] <= 2.15, `大きさの中央値 ${sorted[Math.floor(sorted.length / 2)].toFixed(2)}px`);
  assert.ok(sorted.filter((v) => v > 2.5).length / sorted.length < 0.18, '2.5px を超える星は 2 割未満（明るい星 6〜7% ＋ 少し明るい星。今は 15%）');
  const m = makeStarField(1).material;
  assert.match(m.vertexShader, /smoothstep\(0\.015, 0\.14, el\)/);
  assert.match(m.vertexShader, /step\(0\.8, aTone\)/);
  assert.match(m.vertexShader, /gl_Position = p\.xyww;/);
  assert.match(m.fragmentShader, /smoothstep\(0\.5, 0\.38, r\)/);
  assert.equal(m.depthTest, true);
  assert.equal(m.depthWrite, false);
  // 天の川のような帯は作らない（上半球に一様）：方位 8 区分の数の偏りが小さい
  const p = g.attributes.position.array;
  const bins = new Array(8).fill(0);
  for (let i = 0; i < STAR_COUNT; i++) bins[Math.floor(((Math.atan2(p[i * 3 + 2], p[i * 3]) + Math.PI) / (2 * Math.PI)) * 8) % 8]++;
  assert.ok(Math.max(...bins) / Math.min(...bins) < 1.5, JSON.stringify(bins)); // 乱数のばらつき（1 区分 約 225 個）程度
});

test('星空：MAP の UI の可読性はそのまま（ラベル・Journey Progress・HUD は HTML の重ね表示・描画は点群 1 つ）。車内・船内の星は変えていない', () => {
  const env = new Environment(new THREE.Scene(), { pixelRatio: 1 });
  assert.equal(env.group.children.filter((c) => c.isPoints).length, 1);
  assert.equal(env.stars.renderOrder, -9);
  assert.match(read('js/labels.js'), /HTML オーバーレイ/);
  const sc = read('js/interior/scenery.js');
  assert.match(sc, /stars: new THREE\.PointsMaterial\(\{ size: 1\.6, sizeAttenuation: false, color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, fog: false \}\),/);
  assert.match(sc, /const n = 700;/);
  assert.equal(ROOM_LOOKS.night.stars, 0.9);
  assert.doesNotMatch(sc + read('js/interior/looks.js'), /【MapV11/);
});

/* ---------------------------------------------------------------------- */
/* 竹生島                                                                  */
/* ---------------------------------------------------------------------- */
test('竹生島：data/map-points-v11.json のランドマーク（琵琶湖北部・小島のモデル。社殿・鳥居あり＝猿島の「社殿なし」は使わない）', () => {
  const c = V11.landmarks.find((l) => l.id === 'chikubushima');
  assert.ok(c);
  assert.deepEqual([c.name, c.kind, c.region, c.pref, c.group], ['竹生島', 'coastRock', '長浜', '滋賀', 'kinki-v11']);
  assert.deepEqual(c.p, { type: 'island', rx: 0.18, rz: 0.24, rise: 0.045, color: '#3e6a36', cliff: '#6f6a5c', trees: 64, hallScale: 0.005, toriiZ: 0.255, seed: 23 });
  assert.equal(c.p.shrine, undefined, '社殿・鳥居あり（既定）');
  // 実在位置（北緯 35.421°・東経 136.144°付近）。長浜の市街から西へ 10 km 前後・彦根城から 17 km 前後
  assert.ok(Math.abs(c.lat - 35.4214) < 0.003 && Math.abs(c.lon - 136.1444) < 0.003);
  const nagahama = json('data/cities.json').cities.find((x) => x.name === '長浜');
  assert.ok(km(c, nagahama) > 8 && km(c, nagahama) < 14, `長浜 ${km(c, nagahama).toFixed(1)} km`);
  // 表示の段は猿島と同じ（ランドマークの小島）
  const s = V11.landmarks.find((l) => l.id === 'sarushima');
  for (const k of ['kind', 'tier', 'showKm', 'fullKm', 'labelKm', 'nearKm', 'imp', 'size']) assert.equal(c[k], s[k], k);
  // 小島のビルダー：社殿は島の上面（top）・鳥居は p.toriiZ（湖岸の水際）・地面 / 側面の色 p.color / p.cliff（既定は青島のまま）
  const b = read('js/landmarks-japan.js');
  assert.match(b, /hall\(b, 0, top, -0\.02, 12, 8, 5, C\.shrineRed, C\.roofCopper, p\.hallScale \?\? 0\.004\);/);
  assert.match(b, /const tz = p\.toriiZ \?\? 0\.12;/);
  assert.match(b, /const ground = p\.color \?\? C\.sand;/);
  assert.match(b, /skirt\(b, ctx, ellipse\(0, 0, rx, rz, 14\), p\.cliff \?\? ground, \(\) => top, sea - 0\.05, 0\.03\);/);
});

test('竹生島：ランドマークとして読み込まれ、ラベル「竹生島」が出る（表示距離 55 km）', async () => {
  globalThis.fetch = async (u) => ({ json: async () => json(String(u).replace(/^.*?(data\/)/, '$1')) });
  const l = new LandmarkSystem({});
  await l.load('http://x/data/landmarks.json', 'http://x/data/landmarks-v8.json', 'http://x/data/landmarks-v10.json', 'http://x/data/map-points-v11.json');
  const lab = l.labelItems().find((x) => x.id === 'chikubushima');
  assert.equal(lab.name, '竹生島');
  assert.equal(lab.type, 'landmark');
  assert.equal(lab.maxDist, 55);
  assert.ok(l.getById('sarushima'), '猿島もそのまま');
  // 近江八幡・近江八幡の水郷・安土城跡とは 25 km 以上離れている（広域でも同じ場所に重ならない）
  const c = V11.landmarks.find((x) => x.id === 'chikubushima');
  const near = [V11.cities.find((x) => x.id === 'omihachiman'), ...json('data/landmarks-v8.json').landmarks.filter((x) => ['omihachiman-suigo', 'azuchi-castle'].includes(x.id))];
  for (const n of near) assert.ok(km(c, n) > 25, `${n.name} ${km(c, n).toFixed(1)} km`);
});

test('竹生島：Journey のルート・停車駅・次の駅・Journey Progress・距離の計算には入れない', () => {
  const H = {
    'data/stations.json': '1cbe2b7c90a45849735af8655f76a2f7',
    'data/routes/journey.json': '91e22bbc18d6822d80058eb8b62beaea',
    'data/routes/locations-1km.json': '5f7a93c6f22f0ff0eaf79175bdba8da1',
  };
  for (const [f, h] of Object.entries(H)) assert.equal(md5(Buffer.from(revertOmiya(readFileSync(root + f, 'utf8')))), h, f); // 【Omiya】大宮始発で変えたルート・駅データは差分を戻して比べる（旧：md5(readFileSync(root + f))）
  for (const f of ['js/journey.js', 'js/journeystate.js', 'js/progress.js', 'js/stations.js', 'js/guide.js', 'js/boarding.js', 'js/route.js', 'data/stations.json', 'data/routes/journey.json']) {
    assert.doesNotMatch(read(f), /竹生島|chikubushima/, f);
  }
});

test('回帰なし：既存の 7 地点（6 都市・猿島）は前の版と同じ', () => {
  assert.deepEqual(V11.cities.map((c) => [c.id, c.name, c.lat, c.lon, c.pop, c.rKm]), [
    ['tateyama', '館山', 34.996, 139.87, 44000, 1.5], ['kamogawa', '鴨川', 35.112, 140.099, 32000, 1.3], ['mobara', '茂原', 35.428, 140.288, 88000, 2.0],
    ['choshi', '銚子', 35.733, 140.827, 58000, 1.7], ['miura', '三浦', 35.144, 139.621, 42000, 1.3], ['omihachiman', '近江八幡', 35.128, 136.098, 81000, 1.9],
  ]);
  assert.deepEqual(V11.landmarks.find((l) => l.id === 'sarushima'), { id: 'sarushima', name: '猿島', kind: 'coastRock', lat: 35.2966, lon: 139.7105, region: '横須賀', pref: '神奈川', tier: 2, group: 'kanto-v11', showKm: 85, fullKm: 22, labelKm: 55, nearKm: 50, imp: 0.6, size: 'M', p: { type: 'island', shrine: false, rx: 0.1, rz: 0.22, rise: 0.03, trees: 26, seed: 11 } });
  assert.deepEqual(V11.landmarks.map((l) => l.id), ['sarushima', 'chikubushima']);
});

test('Scope：変更した既存ファイルは js/environment.js・js/landmarks-japan.js の 2 つ（＋ data/map-points-v11.json に竹生島 1 件）', () => {
  assert.deepEqual(MAPV111_CHANGED_FILES, ['js/environment.js', 'js/landmarks-japan.js']);
  for (const f of MAPV111_CHANGED_FILES) {
    assert.match(read(f), /【MapV11\.1/, f);
    assert.doesNotMatch(revertMapV111(read(f)), /【MapV11\.1/, f);
  }
  for (const f of ['js/main.js', 'js/config.js', 'js/cities.js', 'js/timeofday.js', 'js/labels.js', 'js/boarding.js', 'js/progress.js', 'js/portal/portal.js', 'js/audio/bgm.js', 'js/interior/train.js', 'js/interior/scenery.js', 'index.html', 'css/style.css']) {
    assert.doesNotMatch(read(f), /【MapV11\.1/, f);
  }
});
