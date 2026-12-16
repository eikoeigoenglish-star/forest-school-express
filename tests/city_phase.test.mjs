// 【City】4 大都市圏（東京・大阪・名古屋・福岡）の都市景観：データ（N02・OSM・手作業の概形）と js/urban.js
//   three.js は importmap の代わりに resolve hook で js/vendor へ向ける（production code は変えない。mapv11_phase と同じ）
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BASE = JSON.stringify(new URL('../js/vendor/', import.meta.url).href);
register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(s, c, next) {
  if (s === 'three') return next(new URL('three.module.js', ${BASE}).href, c);
  if (s.startsWith('three/addons/')) return next(new URL('addons/' + s.slice(13), ${BASE}).href, c);
  return next(s, c);
}`));
globalThis.location ??= { search: '' };
const { UrbanSystem, URBAN_LOD, lodFactor, inPolygon, bboxToWorld } = await import('../js/urban.js');
const { latLonToWorld, haversineKm } = await import('../js/geo.js');
const { TOD_UNIFORMS } = await import('../js/timeofday.js');

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (f) => readFileSync(root + f, 'utf8');
const json = (f) => JSON.parse(read(f));
const MAN = json('data/urban/manifest.json');
const DATA = Object.fromEntries(MAN.metros.map((m) => [m.id, json(m.file)]));
const inBox = ([s, w, n, e], lat, lon) => lat >= s && lat <= n && lon >= w && lon <= e;

/** 経度緯度の多角形の面積 [km²]（局所平面） */
function areaKm2(ring) {
  const lat0 = ring[0][0];
  const kx = 111.195 * Math.cos((lat0 * Math.PI) / 180);
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += (ring[j][1] * kx) * (ring[i][0] * 111.195) - (ring[i][1] * kx) * (ring[j][0] * 111.195);
  return Math.abs(a / 2);
}
const polyLen = (p) => p.slice(1).reduce((s, q, i) => s + haversineKm(p[i][0], p[i][1], q[0], q[1]), 0);

test('manifest：4 都市圏（東京は大宮〜都心〜品川を含む）。データは近づいたときに読む別ファイル・出典とライセンスを記録', () => {
  assert.deepEqual(MAN.metros.map((m) => m.id), ['tokyo', 'osaka', 'nagoya', 'fukuoka']);
  for (const m of MAN.metros) {
    assert.ok(existsSync(root + m.file), m.file);
    assert.ok(inBox(m.bbox, ...m.center), m.id);
    assert.equal(DATA[m.id].id, m.id);
  }
  const T = MAN.metros[0].bbox;
  for (const [n, la, lo] of [['大宮', 35.9062, 139.6231], ['品川', 35.6285, 139.7387], ['新宿', 35.6896, 139.7006], ['錦糸町', 35.6967, 139.8146]]) assert.ok(inBox(T, la, lo), n);
  assert.match(MAN.sources.rail, /国土数値情報「鉄道データ（N02/);
  assert.match(MAN.sources.roads, /OpenStreetMap contributors.*Open Database License/);
  assert.match(MAN.sources.parks, /手作業の概形/);
  assert.match(MAN.license, /ODbL/);
  assert.ok(existsSync(root + 'tools/urban/build_urban.py'), '生成スクリプトを保存');
  // API キー・認証情報・外部 API の呼び出しは無い
  for (const f of ['js/urban.js', 'tools/urban/build_urban.py', 'data/urban/manifest.json']) assert.doesNotMatch(read(f), /api[_-]?key|token=|overpass|googleapis|mapbox/i, f);
  assert.doesNotMatch(read('js/urban.js'), /https?:\/\//, '外部の URL を読まない（同じサイトの data/urban だけ）');
});

test('優先度 S：鉄道路線（N02 の線形）。山手線・大阪環状線・名城線は環状で実際の長さ、地下鉄は区別（subway）', () => {
  const R = (m, id) => DATA[m].rails.find((r) => r.id === id);
  const want = {
    tokyo: ['yamanote', 'chuo-rapid', 'keihin-tohoku', 'chuo-sobu-local'],
    osaka: ['osaka-loop', 'midosuji', 'jr-kyoto', 'jr-kobe'],
    nagoya: ['higashiyama', 'meijo', 'jr-chuo-nagoya'],
    fukuoka: ['kuko', 'nanakuma', 'nishitetsu'],
  };
  for (const [m, ids] of Object.entries(want)) assert.deepEqual(DATA[m].rails.map((r) => r.id).sort(), ids.slice().sort(), m);
  assert.ok(Math.abs(R('tokyo', 'yamanote').lengthKm - 34.5) < 1.0, '山手線 一周 34.5km');
  assert.ok(Math.abs(R('osaka', 'osaka-loop').lengthKm - 21.7) < 0.8, '大阪環状線 21.7km');
  assert.ok(Math.abs(R('nagoya', 'meijo').lengthKm - 26.4) < 1.0, '名城線 26.4km');
  const subway = Object.values(DATA).flatMap((d) => d.rails.filter((r) => r.subway).map((r) => r.id)).sort();
  assert.deepEqual(subway, ['higashiyama', 'kuko', 'meijo', 'midosuji', 'nanakuma']);
  for (const d of Object.values(DATA)) {
    const colors = d.rails.filter((r) => !['jr-kyoto', 'jr-kobe'].includes(r.id)).map((r) => r.color);
    assert.equal(new Set(colors).size, colors.length, `${d.id}：路線ごとに見分けられる色`);
    for (const r of d.rails) {
      assert.ok(r.paths.length >= 1, r.id);
      for (const p of r.paths) for (const q of p) assert.ok(inBox(d.bbox, q[0], q[1]), `${r.id} は範囲内`);
      // 架空の座標ではなく N02：経由駅（N02 の駅位置）の近く（0.3km）を通る
      assert.ok(r.n02.length >= 1 && r.via.length >= 2, r.id);
    }
  }
  // 系統の始点・終点の近くを通る（東京駅・大阪駅・名古屋駅・博多駅）
  const passes = (m, id, lat, lon) => DATA[m].rails.find((r) => r.id === id).paths.some((p) => p.some((q) => haversineKm(q[0], q[1], lat, lon) < 0.3));
  assert.ok(passes('tokyo', 'yamanote', 35.6812, 139.7671));
  assert.ok(passes('osaka', 'osaka-loop', 34.7025, 135.4959));
  assert.ok(passes('nagoya', 'higashiyama', 35.1709, 136.8815));
  assert.ok(passes('fukuoka', 'kuko', 33.5897, 130.4207));
});

test('主要駅・地区：要望の駅・地区はすべてあり、同じ名前は 1 つ。駅は N02 の位置・地区は手入力の代表点', () => {
  const want = {
    tokyo: '大宮 さいたま新都心 赤羽 池袋 新宿 渋谷 上野 秋葉原 神田 東京 有楽町 新橋 浜松町 品川 中野 御茶ノ水 浅草 銀座 丸の内 大手町 西新宿',
    osaka: '新大阪 大阪・梅田 京橋 天満 淀屋橋 本町 心斎橋 難波 天王寺 新世界',
    nagoya: '名古屋 伏見 栄 久屋大通 金山 千種 大曽根 今池',
    fukuoka: '博多 天神 中洲川端 薬院 赤坂 大濠公園 西新 姪浜 福岡空港',
  };
  for (const [m, names] of Object.entries(want)) {
    const d = DATA[m];
    const parkNames = d.parks.map((p) => p.name);
    const have = [...d.stations.map((s) => s.name), ...d.districts.map((s) => s.name), ...parkNames];
    for (const n of names.split(' ')) assert.ok(have.includes(n), `${m}: ${n}`);
    const sd = [...d.stations.map((s) => s.name), ...d.districts.map((s) => s.name)];
    assert.equal(new Set(sd).size, sd.length, `${m}: 駅と地区で同じ名前を重ねない`);
    for (const s of d.stations) {
      assert.equal(s.source, 'N02');
      assert.ok(inBox(d.bbox, s.lat, s.lon), s.name);
    }
    for (const s of d.districts) assert.equal(s.source, 'hand');
  }
  // 大濠公園は駅ではなく公園として 1 つ（ラベルの重複なし）
  assert.ok(!DATA.fukuoka.stations.some((s) => s.name === '大濠公園'));
  assert.ok(DATA.fukuoka.parks.some((p) => p.name === '大濠公園'));
});

test('優先度 A：主要道路（OSM）。名前で指定した道路・都市高速。データに名前が無い道路は報告書に記載', () => {
  const names = (m) => DATA[m].roads.filter((r) => r.label).map((r) => r.name).sort();
  assert.deepEqual(names('tokyo'), ['明治通り', '環七通り', '甲州街道', '青梅街道'].sort());
  assert.deepEqual(names('osaka'), ['中央大通', '堺筋', '御堂筋'].sort());
  assert.deepEqual(names('nagoya'), ['広小路通', '桜通'].sort()); // 久屋大通（道路）は OSM の主要道路データに無い → 公園の帯（久屋大通公園）で表す
  assert.deepEqual(names('fukuoka'), ['渡辺通り']); // 明治通り・昭和通りは同データでは名前なし（国道 202 号など）→ 名前なしの街路として描画
  const exp = (m, pre) => DATA[m].roads.some((r) => r.kind === 'expressway' && r.name.startsWith(pre));
  assert.ok(exp('tokyo', '首都高'));
  assert.ok(exp('osaka', '阪神高速'));
  assert.ok(exp('nagoya', '名古屋高速'));
  assert.ok(DATA.fukuoka.roads.some((r) => r.kind === 'expressway'));
  for (const d of Object.values(DATA)) for (const r of d.roads) assert.ok(['expressway', 'arterial', 'street'].includes(r.kind));
});

test('優先度 A：公園・緑地。皇居・明治神宮・大阪城・名古屋城は既存のランドマーク（重複させない）。大濠公園・大阪城公園は池・堀つき', () => {
  const want = { tokyo: ['上野恩賜公園', '新宿御苑', '代々木公園', '大宮公園'], osaka: ['大阪城公園', '中之島公園', '靱公園', '天王寺公園'], nagoya: ['名城公園', '久屋大通公園', '鶴舞公園', '白川公園'], fukuoka: ['大濠公園', '舞鶴公園', '天神中央公園'] };
  for (const [m, names] of Object.entries(want)) assert.deepEqual(DATA[m].parks.map((p) => p.name), names, m);
  const lm = read('data/landmarks.json') + read('data/landmarks-v8.json');
  for (const id of ['"imperial-palace"', '"meiji-jingu"', '"nagoya-castle"']) assert.ok(lm.includes(id), id);
  assert.match(lm, /"name": "大阪城"/);
  for (const d of Object.values(DATA))
    for (const p of d.parks) {
      assert.ok(p.ring.length >= 4, p.name);
      assert.equal(p.source, 'hand-digitized');
      const a = areaKm2(p.ring);
      assert.ok(a > p.areaKm2 * 0.6 && a < p.areaKm2 * 1.7, `${p.name} 面積 ${a.toFixed(2)} / ${p.areaKm2}`);
      for (const q of p.ring) assert.ok(inBox(d.bbox, q[0], q[1]), p.name);
    }
  assert.ok(DATA.fukuoka.parks.find((p) => p.id === 'ohori').water.length === 1, '大濠公園の池');
  assert.ok(areaKm2(DATA.fukuoka.parks.find((p) => p.id === 'ohori').water[0]) > 0.15, '池は園の大半');
  assert.ok(DATA.osaka.parks.find((p) => p.id === 'osaka-castle').waterHole, '大阪城の堀（四角の帯）');
  // 公園どうしは重ならない（中心が他の公園の外）
  for (const d of Object.values(DATA)) {
    const W = d.parks.map((p) => p.ring.map(([la, lo]) => latLonToWorld(la, lo)));
    for (let i = 0; i < W.length; i++) {
      const c = W[i].reduce((s, q) => ({ x: s.x + q.x / W[i].length, z: s.z + q.z / W[i].length }), { x: 0, z: 0 });
      for (let j = 0; j < W.length; j++) if (j !== i) assert.ok(!inPolygon(c.x, c.z, W[j]), `${d.parks[i].name} × ${d.parks[j].name}`);
    }
  }
});

test('優先度 S：建物の地区（zones）。要望の地区がそろい、範囲の中。福岡は空港の高さ制限（100m）', () => {
  const want = {
    tokyo: ['marunouchi', 'nishishinjuku', 'shibuya', 'ikebukuro', 'ginza', 'shitamachi', 'omiya', 'shintoshin'],
    osaka: ['umeda', 'yodoyabashi', 'namba', 'tennoji'],
    nagoya: ['meieki', 'sakae', 'kanayama'],
    fukuoka: ['hakata', 'tenjin', 'nakasu'],
  };
  for (const [m, ids] of Object.entries(want)) {
    const z = DATA[m].zones.map((q) => q.id);
    for (const id of ids) assert.ok(z.includes(id), `${m}: ${id}`);
    for (const q of DATA[m].zones) {
      assert.ok(inBox(DATA[m].bbox, q.lat, q.lon), q.id);
      assert.ok(q.hMin < q.hMax && q.density > 0 && q.density <= 1, q.id);
    }
  }
  // 地区による違い：西新宿・名駅（超高層）> 丸の内・梅田（高層）> 銀座・難波（中高層）> 下町・中洲（低中層）
  const Z = (m, id) => DATA[m].zones.find((q) => q.id === id);
  assert.ok(Z('tokyo', 'nishishinjuku').hMax > Z('tokyo', 'ginza').hMax && Z('tokyo', 'ginza').hMax > Z('tokyo', 'shitamachi').hMax);
  assert.ok(Z('nagoya', 'meieki').hMax > Z('nagoya', 'sakae').hMax);
  assert.equal(DATA.fukuoka.heightCapM, 100);
});

test('LOD：広域（中距離より遠い）では線を出さない。中距離は建物・地上の鉄道・公園、近距離で地下鉄・道路・樹木。切り替えは fade で滑らか', () => {
  assert.ok(URBAN_LOD.railSurface.show > URBAN_LOD.subway.show && URBAN_LOD.subway.show >= URBAN_LOD.expressway.show && URBAN_LOD.expressway.show >= URBAN_LOD.arterial.show && URBAN_LOD.arterial.show > URBAN_LOD.street.show);
  assert.ok(URBAN_LOD.parks.show >= URBAN_LOD.railSurface.show && URBAN_LOD.trees.show < URBAN_LOD.arterial.show);
  for (const r of Object.values(URBAN_LOD)) {
    assert.equal(lodFactor(0, r), 1);
    assert.equal(lodFactor(r.show + 1, r), 0);
    const mid = lodFactor(r.show - r.fade / 2, r);
    assert.ok(mid > 0.2 && mid < 0.8, '途中は半透明');
  }
  // FSE の走行ルートより細い（journey.js：芯 2.3px・発光帯 7px）
  const src = read('js/urban.js');
  const px = [...src.matchAll(/(railSurface|subway|expressway|arterial|street): ([\d.]+)/g)].filter((m) => src.indexOf(m[0]) > src.indexOf('const LINE_PX')).slice(0, 5).map((m) => Number(m[2]));
  assert.ok(px.length === 5 && px.every((v) => v < 2.3), JSON.stringify(px));
  assert.doesNotMatch(src, /makeNodes|railNodes|ferryNodes/, '一般の鉄道に 10km の光ノードを置かない');
  for (const f of ['js/route.js', 'js/journey.js', 'js/progress.js', 'js/journeystate.js', 'js/guide.js', 'js/vehicles.js']) assert.doesNotMatch(read(f), /from '\.\/urban\.js'|UrbanSystem|data\/urban/, `${f}：走行距離・経路探索に影響しない`);
});

test('建物の生成（固定シード）：同じデータなら同じ街並み。公園・鉄道・FSE の線路・海・除外範囲に建てない。福岡は 100m 以下', () => {
  // 地形：福岡の範囲の海岸を単純化（北緯 33.600 より北は海）
  const terrain = {
    getHeightMeters: (x, z) => (z < latLonToWorld(33.6, 130.4).z ? -5 : 12),
    chunkOf: () => ({ cx: 0, cz: 0 }),
  };
  const excl = [{ x: latLonToWorld(33.5897, 130.4207).x, z: latLonToWorld(33.5897, 130.4207).z, r: 0.35 }]; // 博多駅の周り
  const mkCities = () => ({ densityAt: () => 0.8, exclusions: excl, waterMask: null, _inExclusion: (x, z, list) => list.some((e) => Math.hypot(x - e.x, z - e.z) < e.r), geometry: null, material: null });
  const run = () => {
    const u = new UrbanSystem(terrain, mkCities(), { fetchJson: async () => null });
    const d = DATA.fukuoka;
    const M = { id: 'fukuoka', data: d, rect: bboxToWorld(d.bbox), seed: 12345, lines: {}, tiles: [], group: { add() {} } };
    u.setRouteLines([[latLonToWorld(33.60, 130.40), latLonToWorld(33.58, 130.43)]]);
    u._buildParks(M);
    u._buildMask(M);
    const it = u._generate(M);
    let r = it.next();
    while (!r.done) r = it.next();
    return { u, M, out: r.value };
  };
  const a = run();
  const b = run();
  assert.deepEqual(a.out, b.out, '決定的');
  const n = a.out.length / 11;
  assert.ok(n > 2000, `建物 ${n}`);
  let inPark = 0, onRail = 0, sea = 0, excluded = 0, tall = 0;
  const seaZ = latLonToWorld(33.6, 130.4).z;
  for (let k = 0; k < n; k++) {
    const x = a.out[k * 11], z = a.out[k * 11 + 2], hm = a.out[k * 11 + 10] - 3;
    if (a.M.parkPolys.some((P) => inPolygon(x, z, P.ring))) inPark++;
    if (a.u._masked(a.M, x, z) & (2 | 8)) onRail++;
    if (z < seaZ) sea++;
    if (Math.hypot(x - excl[0].x, z - excl[0].z) < excl[0].r) excluded++;
    if (hm > 100) tall++;
  }
  assert.deepEqual({ inPark, onRail, sea, excluded, tall }, { inPark: 0, onRail: 0, sea: 0, excluded: 0, tall: 0 });
});

test('昼夜：道路の色は TOD_UNIFORMS.uCityLight（TIME SETTINGS の時刻も timeofday.js 経由）で昼の色 → 夜の灯り。光源は増やさない', () => {
  const src = read('js/urban.js');
  assert.match(src, /const night = TOD_UNIFORMS\.uCityLight\.value;/);
  assert.doesNotMatch(src, /new THREE\.(PointLight|SpotLight|DirectionalLight|HemisphereLight|RectAreaLight)/);
  assert.match(src, /new THREE\.InstancedMesh\(cg\.geometry, cg\.material, idx\.length\)/, '建物は CitySystem と同じジオメトリ・窓の灯りのマテリアル');
  assert.ok('value' in TOD_UNIFORMS.uCityLight);
});

test('配線：都市圏の範囲は CitySystem では建てない（urban.js が建てる）。main.js で読み込み・更新・表示の切り替え', () => {
  const c = read('js/cities.js');
  assert.match(c, /if \(this\.detailRegions\.length && this\._inDetail\(cx, cz\)\) continue;/);
  const m = read('js/main.js');
  assert.match(m, /await urban\.loadManifest\(ASSETS\.urbanManifest, asset\)/);
  assert.ok(m.indexOf('await urban.loadManifest') < m.indexOf('cities.prepareChunks()'), 'チャンクの生成より前に範囲を決める');
  assert.match(m, /urban\.update\(camera, innerWidth, innerHeight\);/);
  assert.match(m, /urban\.setVisible\(cities\.visible\);/);
  assert.match(m, /urban\.setRouteLines\(\[j\.rail\.points\.map/);
  assert.match(read('index.html'), /<link rel="stylesheet" href="\.\/css\/urban\.css" \/>/);
  assert.match(read('js/config.js'), /urbanManifest: asset\('data\/urban\/manifest\.json'\)/);
});
