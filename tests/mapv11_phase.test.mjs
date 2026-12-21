// 【MapV11】MAP の夜空（星空）と地点の追加（猿島・館山・鴨川・茂原・銚子・三浦・近江八幡）
//   three.js は importmap の代わりに resolve hook で js/vendor へ向ける（production code は変えない。local_fixes_phase4f9 と同じ）
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync, statSync } from 'node:fs';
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
const { Environment, makeStarField, STAR_COUNT, STAR_MAX } = await import('../js/environment.js');
const { LOOKS } = await import('../js/timeofday.js');
const { ROOM_LOOKS } = await import('../js/interior/looks.js');
const { CitySystem } = await import('../js/cities.js');
const { LandmarkSystem } = await import('../js/landmarks.js');
const { latLonToWorld } = await import('../js/geo.js');
const { MAPV11_NEW_FILES, MAPV11_CHANGED_FILES, revertMapV11 } = await import('./fixtures/mapv11/revert.mjs');

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (f) => readFileSync(root + f, 'utf8');
const json = (f) => JSON.parse(read(f));
const md5 = (b) => createHash('md5').update(b).digest('hex');
const V11 = json('data/map-points-v11.json');
const CITIES = json('data/cities.json').cities;
const km = (a, b) => { const p = latLonToWorld(a.lat, a.lon), q = latLonToWorld(b.lat, b.lon); return Math.hypot(p.x - q.x, p.z - q.z); };

/** fetch の代わり（ローカルの data/*.json を返す） */
function stubFetch() {
  const urls = [];
  globalThis.fetch = async (u) => {
    urls.push(String(u));
    const f = String(u).replace(/^.*?(data\/)/, '$1');
    return { json: async () => json(f) };
  };
  return urls;
}

/* ---------------------------------------------------------------------- */
/* 1. 夜の星空                                                              */
/* ---------------------------------------------------------------------- */
test('星空：時間帯（LOOKS）の stars は 夜 1・朝 / 昼 / 夕方 0。既存の時間帯の値はそのまま（キーを 1 つ足しただけ）', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(LOOKS).map(([k, L]) => [k, L.stars])), { morning: 0, day: 0, evening: 0, night: 1 });
  assert.equal(LOOKS.night.zenith.getHexString(), '070d20');
  assert.equal(LOOKS.night.horizon.getHexString(), '1d2d4c');
  assert.equal(LOOKS.day.zenith.getHexString(), '3f7fc0');
  // 補間は既存の lerpLook（全キー）→ 夜へ / 夜からの 4 秒の切り替えで星も一緒に現れる・消える
  assert.match(read('js/timeofday.js'), /for \(const k of Object\.keys\(a\)\) \{/);
});

test('星空：夜だけ表示（applyLook）。昼・朝・夕方は visible = false（描画しない）。補間の途中は明るさも途中', () => {
  const env = new Environment(new THREE.Scene(), { pixelRatio: 1.75 });
  const u = env.stars.material.uniforms;
  assert.equal(env.stars.visible, false, '最初は描かない');
  env.applyLook(LOOKS.night);
  assert.equal(env.stars.visible, true);
  assert.equal(u.uStars.value, 1);
  for (const m of ['morning', 'day', 'evening']) {
    env.applyLook(LOOKS[m]);
    assert.equal(env.stars.visible, false, m);
    assert.equal(u.uStars.value, 0, m);
  }
  env.applyLook({ ...LOOKS.night, stars: 0.4 });
  assert.equal(u.uStars.value, 0.4);
  env.applyLook({ ...LOOKS.night, stars: 0.005 });
  assert.equal(env.stars.visible, false, 'ごく薄いときは描かない');
  // stars を持たない look（念のため）でも安全
  const { stars, ...noStars } = LOOKS.night;
  env.applyLook(noStars);
  assert.equal(env.stars.visible, false);
});

test('星空：1 draw call の点群。空のドームと同じく常に最遠（xyww）・深度テストで地形 / 建物 / 列車・船の後ろ・霧なし・上半球だけ', () => {
  const pts = makeStarField(2);
  assert.ok(pts instanceof THREE.Points);
  assert.equal(pts.geometry.attributes.position.count, STAR_COUNT);
  assert.equal(STAR_COUNT, 1800); // 【MapV11.1】2200 → 1800（一つ一つを明るくした分、数は少し減らす）
  const m = pts.material;
  assert.equal(m.uniforms.uPx.value, 2);
  assert.equal(m.depthTest, true);
  assert.equal(m.depthWrite, false);
  assert.equal(m.fog, false);
  assert.equal(m.transparent, true);
  assert.equal(pts.renderOrder, -9, '空のドーム（-10）の次');
  assert.equal(pts.frustumCulled, false);
  assert.match(m.vertexShader, /gl_Position = p\.xyww;/);
  const p = pts.geometry.attributes.position.array;
  let minY = Infinity;
  for (let i = 0; i < STAR_COUNT; i++) minY = Math.min(minY, p[i * 3 + 1] / 1000);
  assert.ok(minY >= 0.02, `地平線より上だけ（最小の高さ ${minY}）`);
  // 決まった配置（毎回同じ星空）
  assert.deepEqual(Array.from(makeStarField(1).geometry.attributes.position.array.slice(0, 30)), Array.from(p.slice(0, 30)));
  const env = new Environment(new THREE.Scene());
  assert.equal(env.group.children.filter((c) => c.isPoints).length, 1);
  assert.equal(env.stars.name, 'map-stars');
});

test('星空：落ち着いた見え方（文字・ルートを邪魔しない）。明るさの上限は車内の窓の星（夜 0.9）と同程度・画面上 2.0〜2.8px・地平線のすぐ近くは薄い', () => {
  assert.equal(STAR_MAX, 0.95); // 【MapV11.1】0.85 → 0.95（車内の窓の星を基準に強化。細かい確認は mapv111_phase）
  assert.ok(Math.abs(STAR_MAX - ROOM_LOOKS.night.stars) <= 0.05, `車内の夜の星 ${ROOM_LOOKS.night.stars}`); // 【MapV11.1】
  const vs = makeStarField(1).material.vertexShader;
  assert.match(vs, /gl_PointSize = uPx \* mix\(2\.00, 2\.80, clamp\(\(aMag - 0\.62\) \/ 0\.38, 0\.0, 1\.0\)\);/); // 【MapV11.1】
  assert.match(vs, /smoothstep\(0\.015, 0\.14, el\)/);
  assert.match(vs, /step\(0\.8, aTone\)/, '瞬くのは 2 割の星だけ（振幅 16%）');
  // 車内の窓の星（interior/scenery.js）も画面上で大きさ一定の点（1.6px）
  assert.match(read('js/interior/scenery.js'), /stars: new THREE\.PointsMaterial\(\{ size: 1\.6, sizeAttenuation: false/);
  // ラベル・Journey Progress・HUD は HTML の重ね表示（WebGL の星より常に手前）
  assert.match(read('js/labels.js'), /HTML オーバーレイ/);
});

test('星空：カメラに追従（無限遠）。pixelRatio は renderer の値（main.js）', () => {
  const env = new Environment(new THREE.Scene(), { pixelRatio: 1.5 });
  const cam = new THREE.PerspectiveCamera();
  cam.position.set(12, 3, -40);
  env.update(cam, 0.5, 3);
  assert.deepEqual(env.stars.position.toArray(), [12, 3, -40]);
  assert.equal(env.stars.material.uniforms.uTime.value, 0.5);
  assert.equal(env.stars.material.uniforms.uPx.value, 1.5);
  assert.match(read('js/main.js'), /const env = new Environment\(scene, \{ pixelRatio: renderer\.getPixelRatio\(\) \}\);/);
});

/* ---------------------------------------------------------------------- */
/* 2〜3. 地点の追加                                                         */
/* ---------------------------------------------------------------------- */
test('地点：館山・鴨川・茂原・銚子・三浦・近江八幡は都市（rank town・v5 / v10 と同じ形）。県・位置・規模', () => {
  const want = { tateyama: ['館山', '千葉県'], kamogawa: ['鴨川', '千葉県'], mobara: ['茂原', '千葉県'], choshi: ['銚子', '千葉県'], miura: ['三浦', '神奈川県'], omihachiman: ['近江八幡', '滋賀県'] };
  assert.deepEqual(V11.cities.map((c) => c.id), Object.keys(want));
  const keys = Object.keys(CITIES.find((c) => c.added === 'v10' && !c.group));
  for (const c of V11.cities) {
    assert.deepEqual([c.name, c.pref], want[c.id], c.id);
    assert.equal(c.type, 'city');
    assert.equal(c.rank, 'town');
    assert.equal(c.added, 'v11');
    assert.deepEqual(Object.keys(c), keys, `${c.id}：v10 の town と同じ項目`);
    assert.ok(c.rKm >= 1.0 && c.rKm <= 2.0, c.id);
    assert.ok(!CITIES.some((x) => x.id === c.id || x.name === c.name), `${c.id} は既存に無い`);
  }
  // 概略位置（市役所・中心駅の近く）
  const near = { tateyama: [34.996, 139.87], kamogawa: [35.112, 140.099], mobara: [35.428, 140.288], choshi: [35.733, 140.827], miura: [35.144, 139.621], omihachiman: [35.128, 136.098] };
  for (const c of V11.cities) assert.ok(km(c, { lat: near[c.id][0], lon: near[c.id][1] }) < 1.5, c.id);
});

test('地点：猿島はランドマーク（既存の小島のモデル coastRock / island を社殿なしで。1 km 格子の地形に無い小島）', () => {
  assert.equal(V11.landmarks.length, 2); // 【MapV11.1】竹生島を追加（猿島はそのまま）
  const s = V11.landmarks.find((l) => l.id === 'sarushima'); // 【MapV11.1】
  assert.deepEqual([s.id, s.name, s.kind, s.region, s.pref], ['sarushima', '猿島', 'coastRock', '横須賀', '神奈川']);
  assert.deepEqual(s.p, { type: 'island', shrine: false, rx: 0.1, rz: 0.22, rise: 0.03, trees: 26, seed: 11 });
  // 横須賀（三笠公園の沖）：横須賀の都市の中心から 3〜5 km・横須賀軍港から 2〜5 km
  const yokosuka = CITIES.find((c) => c.id === 'yokosuka');
  const port = json('data/landmarks.json').landmarks.find((l) => l.id === 'yokosuka-naval-port');
  assert.ok(km(s, yokosuka) > 3 && km(s, yokosuka) < 5, `横須賀から ${km(s, yokosuka).toFixed(2)} km`);
  assert.ok(km(s, port) > 2 && km(s, port) < 5, `横須賀軍港から ${km(s, port).toFixed(2)} km`);
  // ほかの v8 ランドマークと同じ表示距離の段（size M：showKm 85・labelKm 55）
  const m = json('data/landmarks-v8.json').landmarks.find((l) => l.id === 'aoshima-jinja');
  for (const k of ['kind', 'tier', 'showKm', 'fullKm', 'labelKm', 'nearKm', 'imp', 'size']) assert.equal(s[k], m[k], k);
  // 島のビルダー：p.rx / p.rz / p.shrine / p.rise / p.trees（既定値は青島のまま）
  const b = read('js/landmarks-japan.js');
  assert.match(b, /const rx = p\.rx \?\? 0\.08, rz = p\.rz \?\? 0\.07, top = sea \+ \(p\.rise \?\? 0\.008\);/);
  assert.match(b, /ellipse\(0, 0, p\.rx \? rx \* 0\.81 : 0\.065, p\.rz \? rz \* 0\.79 : 0\.055, 10\), p\.trees \?\? 16, 3,/);
  assert.match(b, /if \(p\.shrine !== false\) \{ \/\/ 【MapV11】\n {6}hall\(b, 0, top, -0\.02, 12, 8, 5, C\.shrineRed, C\.roofCopper, p\.hallScale \?\? 0\.004\);/); // 【MapV11.1】高さは top（既定は sea + 0.008 のまま）
});

test('地点：都市は data/cities.json に追加の data/map-points-v11.json を重ねて読む（278 + 6 件・id の重複なし・番号は通し）', async () => {
  const urls = stubFetch();
  const c = new CitySystem({});
  await c.load('http://x/data/cities.json', 'http://x/data/map-points-v11.json');
  assert.equal(c.cities.length, CITIES.length + 6);
  assert.deepEqual(c.cities.slice(-6).map((x) => x.name), ['館山', '鴨川', '茂原', '銚子', '三浦', '近江八幡']);
  assert.deepEqual(c.cities.map((x) => x.index), c.cities.map((_, i) => i));
  assert.equal(new Set(c.cities.map((x) => x.id)).size, c.cities.length);
  assert.deepEqual(urls, ['http://x/data/cities.json', 'http://x/data/map-points-v11.json']);
  // 都市ラベル（v10 の town と同じ規則：表示距離 140 km・優先度 2.0）
  const L = Object.fromEntries(c.labelItems().map((l) => [l.name, l]));
  for (const n of ['館山', '鴨川', '茂原', '銚子', '三浦', '近江八幡']) {
    assert.equal(L[n].type, 'city');
    assert.equal(L[n].maxDist, L['伊東'].maxDist);
    assert.equal(L[n].prio, L['伊東'].prio);
    assert.equal(L[n].prioNear, L['伊東'].prioNear);
  }
  // 追加の URL が無ければ従来どおり
  const c0 = new CitySystem({});
  await c0.load('http://x/data/cities.json');
  assert.equal(c0.cities.length, CITIES.length);
  // 同じ id は重複させない
  const c2 = new CitySystem({});
  await c2.load('http://x/data/cities.json', 'http://x/data/map-points-v11.json', 'http://x/data/map-points-v11.json');
  assert.equal(c2.cities.length, CITIES.length + 6);
});

test('地点：猿島は landmarks.json・v8・v10 に重ねて読む（ランドマークのラベル・建物を建てない範囲）', async () => {
  stubFetch();
  const l = new LandmarkSystem({});
  await l.load('http://x/data/landmarks.json', 'http://x/data/landmarks-v8.json', 'http://x/data/landmarks-v10.json', 'http://x/data/map-points-v11.json');
  const s = l.getById('sarushima');
  assert.ok(s);
  assert.equal(s.type, 'landmark');
  const lab = l.labelItems().find((x) => x.id === 'sarushima');
  assert.equal(lab.name, '猿島');
  assert.equal(lab.maxDist, 55);
  assert.equal(lab.nearDist, 50);
  assert.ok(s.exclusions.length >= 1);
  assert.match(read('js/main.js'), /landmarks\.load\(ASSETS\.landmarks, ASSETS\.landmarksV8, ASSETS\.landmarksV10, ASSETS\.mapPointsV11\)/);
  assert.match(read('js/main.js'), /\.load\(ASSETS\.cities, ASSETS\.mapPointsV11\)/);
  assert.match(read('js/config.js'), /mapPointsV11: asset\('data\/map-points-v11\.json'\),/);
});

test('地点：ラベルの重なり。追加の都市は既存の都市から 9 km 以上離れている（places.json の地名ラベルとも重複しない）', () => {
  const places = json('data/places.json').places;
  for (const c of V11.cities) {
    const d = Math.min(...CITIES.map((x) => km(c, x)));
    assert.ok(d >= 9, `${c.name}：最も近い既存の都市まで ${d.toFixed(1)} km`);
    assert.ok(!places.some((p) => km(c, p) < 9 || p.name === c.name), c.name);
  }
  // 重なったときは既存の優先度の仕組み（labels.js）で低いものから隠す（新しい規則は足さない）
  assert.match(read('js/labels.js'), /画面上で重なるラベルは優先度の低いものから隠す。/);
});

test('地点：停車駅・ルート・Journey Progress には入れない（表示のみ）', () => {
  const H = {
    'data/stations.json': '1cbe2b7c90a45849735af8655f76a2f7',
    'data/routes/journey.json': '91e22bbc18d6822d80058eb8b62beaea',
    'data/routes/locations-1km.json': '5f7a93c6f22f0ff0eaf79175bdba8da1',
    'data/cities.json': 'dbd1519af9f6a16465bf3c2a2c70d779',
    'data/landmarks.json': '0b2dc1f8199faea4df1677a803c7361a',
    'data/landmarks-v8.json': 'facb570df421d7c3ef489996c08b3141',
    'data/places.json': '7364d023685d7b9f2aa3659e45d873a8',
  };
  for (const [f, h] of Object.entries(H)) assert.equal(md5(Buffer.from(revertOmiya(readFileSync(root + f, 'utf8')))), h, f); // 【Omiya】大宮始発で変えたルート・駅データは差分を戻して比べる（旧：md5(readFileSync(root + f))）
  for (const f of ['js/journey.js', 'js/journeystate.js', 'js/progress.js', 'js/stations.js', 'js/guide.js', 'js/boarding.js', 'js/route.js']) assert.doesNotMatch(read(f), /mapPointsV11|map-points-v11|MapV11/, f);
});

/* ---------------------------------------------------------------------- */
/* Scope                                                                   */
/* ---------------------------------------------------------------------- */
test('Scope：変更した既存ファイルは 6 つ（【MapV11】の差分を戻すと Portal の版と同一）。新規は data/map-points-v11.json だけ', () => {
  assert.deepEqual(MAPV11_CHANGED_FILES, ['js/main.js', 'js/config.js', 'js/cities.js', 'js/environment.js', 'js/timeofday.js', 'js/landmarks-japan.js']);
  assert.deepEqual(MAPV11_NEW_FILES, ['data/map-points-v11.json']);
  assert.ok(statSync(root + 'data/map-points-v11.json').size > 0);
  for (const f of MAPV11_CHANGED_FILES) {
    const s = read(f);
    assert.match(s, /【MapV11/, f);
    assert.doesNotMatch(revertMapV11(s), /【MapV11/, f);
  }
  // 触っていない：音声・BGM・Portal・乗車・Snapshot・案内バルーン・車内
  for (const f of ['js/boardinghint.js', 'js/boarding.js', 'js/progress.js', 'js/labels.js', 'js/portal/portal.js', 'js/audio/bgm.js', 'js/interior/train.js', 'js/interior/scenery.js', 'css/style.css', 'index.html']) {
    assert.doesNotMatch(read(f), /【MapV11/, f);
  }
});
