// 【Phase D】年間の季節テーマ（17 テーマ・365 / 366 日すべて）と装飾。
//   1. resolver：年間の境界日・年に依存しない・うるう日・365 / 366 日の網羅・優先（ひな祭り ＞ 梅・早春、こどもの日 ＞ 新緑）・不正な値
//   2. 装飾：新規 11 テーマ（+ Phase C の 6 テーマ）の生成・座標・上限の箱・床・Train / Ship への配置・材質と geometry
//   3. 生成は今のテーマだけ・切り替えで積み重ならない・古い geometry を dispose する
//   4. SAKURA の色・TANABATA の葉の調整
//   5. 差分：production の変更は seasonaltheme.js・interior/seasonaldecor.js だけ
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { revertUX, readRevertedUX, UX_NEW_FILES } from './fixtures/ux/revert.mjs'; // 【UX】UX 5 点の行（【UX】印・begin〜end・UX_REPLACEMENTS）を先に戻してから従来どおり md5 を確かめる（期待値は変更なし）
import { revertSnapshot, SNAPSHOT_NEW_FILES } from './fixtures/snapshot/revert.mjs'; // 【Snapshot Mode】Snapshot の行（【Snapshot】印・begin〜end）を戻してから確かめる
import { revertVoice, VOICE_NEW_FILES } from './fixtures/voice/revert.mjs'; // 【Voice】フルボイスの行（【Voice】印・begin〜end）を先に戻してから従来どおり確かめる（期待値は変更なし）

const root = fileURLToPath(new URL('../', import.meta.url));
const vendor = pathToFileURL(root + 'js/vendor/').href;
register(
  'data:text/javascript,' +
    encodeURIComponent(`export async function resolve(s, c, n) {
  if (s === 'three') return { url: ${JSON.stringify(vendor)} + 'three.module.js', shortCircuit: true };
  if (s.startsWith('three/addons/')) return { url: ${JSON.stringify(vendor)} + 'addons/' + s.slice(13), shortCircuit: true };
  return n(s, c);
}`),
);
const THREE = await import(vendor + 'three.module.js');
const { SEASONAL_THEMES: T, SEASONAL_THEME_RANGES, getSeasonalTheme, setSeasonalThemeOverride } = await import('../js/seasonaltheme.js');
const { createSeasonalDecoration, SeasonalDecorLayer, DECOR_LIMIT, DECORATED_THEMES } = await import('../js/interior/seasonaldecor.js');
const { getSeasonalDecorationSlot, seasonalSlotBox, fitsSeasonalSlot } = await import('../js/interior/seasonalslots.js');

const read = (f) => readFileSync(root + f, 'utf8');
const md5f = (f) => createHash('md5').update(readRevertedUX(root + f)).digest('hex'); // 【UX】
const NEW11 = ['WINTER', 'SETSUBUN', 'UME_EARLY_SPRING', 'HINAMATSURI', 'NEW_GREEN', 'CHILDRENS_DAY', 'RAINY_SEASON', 'MIDSUMMER', 'SUMMER_FESTIVAL', 'TSUKIMI', 'AUTUMN_LEAVES'];
const OLD6 = ['NEW_YEAR', 'SAKURA', 'TANABATA', 'HALLOWEEN', 'CHRISTMAS', 'YEAR_END'];
const days = (y) => {
  const out = [];
  for (let d = new Date(Date.UTC(y, 0, 1)); d.getUTCFullYear() === y; d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10));
  return out;
};

/* ---------------------------------------------------------------------- */
/* 1. resolver                                                               */
/* ---------------------------------------------------------------------- */
const YEAR_BOUNDARY = [
  ['01-01', 'NEW_YEAR'], ['01-07', 'NEW_YEAR'], ['01-08', 'WINTER'], ['01-31', 'WINTER'],
  ['02-01', 'SETSUBUN'], ['02-03', 'SETSUBUN'], ['02-04', 'UME_EARLY_SPRING'], ['02-28', 'UME_EARLY_SPRING'],
  ['03-01', 'HINAMATSURI'], ['03-03', 'HINAMATSURI'], ['03-04', 'UME_EARLY_SPRING'], ['03-19', 'UME_EARLY_SPRING'], ['03-20', 'SAKURA'],
  ['04-15', 'SAKURA'], ['04-16', 'NEW_GREEN'], ['04-30', 'NEW_GREEN'],
  ['05-01', 'CHILDRENS_DAY'], ['05-05', 'CHILDRENS_DAY'], ['05-06', 'NEW_GREEN'], ['05-31', 'NEW_GREEN'],
  ['06-01', 'RAINY_SEASON'], ['06-30', 'RAINY_SEASON'],
  ['07-01', 'TANABATA'], ['07-07', 'TANABATA'], ['07-08', 'MIDSUMMER'], ['07-31', 'MIDSUMMER'],
  ['08-01', 'SUMMER_FESTIVAL'], ['08-31', 'SUMMER_FESTIVAL'],
  ['09-01', 'TSUKIMI'], ['09-30', 'TSUKIMI'],
  ['10-01', 'HALLOWEEN'], ['10-31', 'HALLOWEEN'],
  ['11-01', 'AUTUMN_LEAVES'], ['11-30', 'AUTUMN_LEAVES'],
  ['12-01', 'CHRISTMAS'], ['12-25', 'CHRISTMAS'], ['12-26', 'YEAR_END'], ['12-31', 'YEAR_END'],
];

test('resolver：年間の境界日（2027 年）と 2028-02-29（うるう日）は UME_EARLY_SPRING', () => {
  for (const [md, want] of YEAR_BOUNDARY) assert.equal(getSeasonalTheme(`2027-${md}`), want, md);
  assert.equal(getSeasonalTheme('2028-02-29'), 'UME_EARLY_SPRING');
  assert.equal(getSeasonalTheme('2032-02-29'), 'UME_EARLY_SPRING');
  assert.equal(getSeasonalTheme('2027-02-29'), 'NONE', '平年の 02-29 は実在しない日付 → NONE');
});

test('resolver：年に依存しない（2027 / 2028 / 2032 の 02-03 は SETSUBUN・2020〜2040 年の全境界日）', () => {
  for (const y of [2027, 2028, 2032]) assert.equal(getSeasonalTheme(`${y}-02-03`), 'SETSUBUN', `${y}`);
  for (let y = 2020; y <= 2040; y++) for (const [md, want] of YEAR_BOUNDARY) assert.equal(getSeasonalTheme(`${y}-${md}`), want, `${y}-${md}`);
});

test('網羅：平年 365 / 365 日・うるう年 366 / 366 日すべて NONE 以外の既知のテーマ（undefined・NaN なし）。テーマごとの日数', () => {
  const valid = new Set(Object.values(T));
  for (const [y, total] of [[2027, 365], [2028, 366], [2029, 365], [2032, 366], [2100, 365]]) {
    const ds = days(y);
    assert.equal(ds.length, total);
    const n = {};
    for (const d of ds) {
      const t = getSeasonalTheme(d);
      assert.equal(typeof t, 'string', d);
      assert.ok(valid.has(t), `${d} ${t}`);
      assert.notEqual(t, 'NONE', d);
      n[t] = (n[t] ?? 0) + 1;
    }
    assert.equal(Object.values(n).reduce((a, b) => a + b, 0), total);
    assert.deepEqual(n, {
      NEW_YEAR: 7, WINTER: 24, SETSUBUN: 3, UME_EARLY_SPRING: total === 366 ? 42 : 41, HINAMATSURI: 3, SAKURA: 27, NEW_GREEN: 41, CHILDRENS_DAY: 5,
      RAINY_SEASON: 30, TANABATA: 7, MIDSUMMER: 24, SUMMER_FESTIVAL: 31, TSUKIMI: 30, HALLOWEEN: 31, AUTUMN_LEAVES: 30, CHRISTMAS: 25, YEAR_END: 6,
    }, `${y}`);
  }
});

test('優先：基本の季節（priority 0）は 01-01〜12-31 を隙間も重なりもなく 1 回ずつ覆う。行事（priority 1）は重ならず、基本の季節の中に割り込む', () => {
  const md = (s) => +s.slice(0, 2) * 100 + +s.slice(3, 5);
  const base = SEASONAL_THEME_RANGES.filter((r) => r.priority === 0);
  const events = SEASONAL_THEME_RANGES.filter((r) => r.priority === 1);
  assert.equal(base.length + events.length, SEASONAL_THEME_RANGES.length, 'priority は 0 か 1');
  for (const d of days(2028)) {
    const k = md(d.slice(5));
    assert.equal(base.filter((r) => k >= md(r.from) && k <= md(r.to)).length, 1, `基本の季節 ${d}`);
    assert.ok(events.filter((r) => k >= md(r.from) && k <= md(r.to)).length <= 1, `行事 ${d}`);
  }
  assert.deepEqual(events.map((r) => [r.theme, r.from, r.to]), [['HINAMATSURI', '03-01', '03-03'], ['CHILDRENS_DAY', '05-01', '05-05']]);
  const under = (e) => base.find((r) => md(e.from) >= md(r.from) && md(e.to) <= md(r.to))?.theme;
  assert.equal(under(events[0]), 'UME_EARLY_SPRING');
  assert.equal(under(events[1]), 'NEW_GREEN');
  for (const r of SEASONAL_THEME_RANGES) assert.ok(md(r.from) <= md(r.to) && /^\d\d-\d\d$/.test(r.from) && /^\d\d-\d\d$/.test(r.to), r.theme);
  // すべてのテーマ（NONE 以外）に期間と装飾がある
  const themed = Object.values(T).filter((t) => t !== 'NONE');
  assert.equal(themed.length, 17);
  assert.deepEqual([...new Set(SEASONAL_THEME_RANGES.map((r) => r.theme))].sort(), [...themed].sort());
  assert.deepEqual([...DECORATED_THEMES].sort(), [...themed].sort());
});

test('不正な値：例外・NaN を出さず NONE。debug override は 17 テーマと NONE を受け付ける', () => {
  for (const v of [null, undefined, '', 'abc', '2027-13-01', '2027-02-30', '2027-04-31', 12345, NaN, {}, [], new Date(NaN)]) {
    let r;
    assert.doesNotThrow(() => (r = getSeasonalTheme(v)));
    assert.equal(r, 'NONE');
  }
  for (const t of [...Object.values(T)]) assert.equal(setSeasonalThemeOverride(t), true, t);
  assert.equal(setSeasonalThemeOverride('SNOW'), false);
  setSeasonalThemeOverride(null);
});

/* ---------------------------------------------------------------------- */
/* 2. 装飾                                                                    */
/* ---------------------------------------------------------------------- */
const fakeInterior = (kind) => ({ kind, colliders: [], sections: { lounge: new THREE.Group() }, scene: new THREE.Scene() });

test('装飾：新規 11 テーマと Phase C の 6 テーマ。生成でき・有限の座標・材質と geometry が揃い・上限の箱（1.2 × 1.1 × 1.95）とスロットに収まり・床に接する', () => {
  for (const t of [...NEW11, ...OLD6]) {
    const g = createSeasonalDecoration(t);
    assert.ok(g?.isGroup, t);
    let meshes = 0;
    g.traverse((o) => {
      if (!o.isMesh) return;
      meshes++;
      assert.ok(o.material && /^seasonal-(matte|gloss|sheet|glow)$/.test(o.material.name), `${t} material`);
      const p = o.geometry?.attributes?.position;
      assert.ok(p && p.count > 0 && p.count % 3 === 0, `${t} geometry`);
      for (const v of p.array) assert.ok(Number.isFinite(v), `${t} position`);
      for (const v of o.geometry.attributes.normal.array) assert.ok(Number.isFinite(v), `${t} normal`);
    });
    assert.ok(meshes >= 2 && meshes <= 4, `${t} meshes ${meshes}`);
    const b = g.userData.localBox;
    assert.ok(b.x0 >= -DECOR_LIMIT.width / 2 && b.x1 <= DECOR_LIMIT.width / 2 && b.z0 >= -DECOR_LIMIT.depth / 2 && b.z1 <= DECOR_LIMIT.depth / 2 && b.y1 <= DECOR_LIMIT.height, `${t} ${JSON.stringify(b)}`);
    assert.ok(b.y0 >= -1e-6 && b.y0 <= 0.005, `${t} floor ${b.y0}`);
    for (const v of ['train', 'ship']) {
      const s = getSeasonalDecorationSlot(v);
      assert.ok(fitsSeasonalSlot(s, g.userData.size), `${t} fits ${v}`);
      const L = new SeasonalDecorLayer(fakeInterior(v));
      L.apply(t);
      const w = L.snapshot().box;
      const B = seasonalSlotBox(s);
      assert.ok(w.x0 >= B.x0 && w.x1 <= B.x1 && w.z0 >= B.z0 && w.z1 <= B.z1 && w.y0 >= B.y0 - 1e-6 && w.y1 <= B.y1, `${t} ${v} スロットの外に出ない`);
      assert.ok(Math.abs(L.group.rotation.y - s.rotationY) < 1e-12);
    }
  }
});

test('装飾：主役 1 つ＋補助の小物（Mesh 2〜4・三角形 500〜6000）。テーマごとに色が違う（平均色の組み合わせが 17 通り）', () => {
  const sig = new Set();
  for (const t of DECORATED_THEMES) {
    const g = createSeasonalDecoration(t);
    let tris = 0;
    const c = [0, 0, 0];
    let n = 0;
    g.traverse((o) => {
      if (!o.isMesh) return;
      const p = o.geometry.attributes.position;
      tris += p.count / 3;
      const col = o.geometry.attributes.color;
      if (col) for (let i = 0; i < col.count; i++) {
        c[0] += col.getX(i);
        c[1] += col.getY(i);
        c[2] += col.getZ(i);
        n++;
      }
    });
    assert.ok(tris >= 500 && tris <= 6000, `${t} triangles ${tris}`);
    assert.ok(n > 0, `${t} vertex colors`);
    sig.add(c.map((v) => Math.round((v / n) * 100)).join(','));
  }
  assert.equal(sig.size, 17);
});

/* ---------------------------------------------------------------------- */
/* 3. 今のテーマだけ・切り替え・dispose                                         */
/* ---------------------------------------------------------------------- */
test('生成は今のテーマだけ：作った直後は何も作らない。17 テーマを 3 周切り替えても lounge に装飾は常に 1 つ以下・当たり判定は 1 つ・古い geometry は dispose', () => {
  const I = fakeInterior('ship');
  const L = new SeasonalDecorLayer(I);
  assert.equal(L.builds, 0);
  assert.equal(I.sections.lounge.children.length, 0);
  const disposed = new Set();
  const orig = THREE.BufferGeometry.prototype.dispose;
  THREE.BufferGeometry.prototype.dispose = function () {
    disposed.add(this);
    return orig.call(this);
  };
  try {
    let prev = [];
    for (let r = 0; r < 3; r++) for (const t of [...DECORATED_THEMES, 'NONE']) {
      L.apply(t);
      assert.ok(I.sections.lounge.children.length <= 1, `${t} 1 つ以下`);
      assert.equal(I.colliders.length, 1);
      assert.equal(I.colliders[0].enabled, t !== 'NONE');
      for (const g of prev) assert.ok(disposed.has(g), `${t} 前の装飾の geometry を dispose`);
      const cur = [];
      L.group?.traverse((o) => o.isMesh && cur.push(o.geometry));
      for (const g of cur) assert.ok(!disposed.has(g), `${t} 表示中の geometry は dispose しない`);
      prev = cur;
    }
    assert.equal(L.builds, 3 * 17);
    assert.equal(I.sections.lounge.children.length, 0);
  } finally {
    THREE.BufferGeometry.prototype.dispose = orig;
  }
  // 材質は全テーマ共通の 4 つだけ（テーマごとに作らない）
  const mats = new Set();
  for (const t of DECORATED_THEMES) createSeasonalDecoration(t).traverse((o) => o.isMesh && mats.add(o.material));
  assert.equal(mats.size, 4);
});

/* ---------------------------------------------------------------------- */
/* 4. SAKURA・TANABATA                                                        */
/* ---------------------------------------------------------------------- */
test('SAKURA：形はそのまま（三角形 4148）、花の色をほんの少し青みのある淡い桜色へ（Phase C より B / R が大きく、彩度は控えめ）', () => {
  const src = read('js/interior/seasonaldecor.js');
  const m = src.match(/const pinks = \[(0x[0-9a-f]{6}), (0x[0-9a-f]{6}), (0x[0-9a-f]{6}), (0x[0-9a-f]{6})\];/);
  assert.ok(m);
  const now = m.slice(1).map(Number);
  const before = [0xf7c9d8, 0xfadce6, 0xf2b6ca, 0xfff0f4];
  const rgb = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
  for (let i = 0; i < 4; i++) {
    const [r, g, b] = rgb(now[i]);
    const [r0, , b0] = rgb(before[i]);
    assert.ok(b / r > b0 / r0, `${i} ピンク寄り`);
    assert.ok(r >= 0xe0 && g >= 0xa8 && b >= 0xc0, `${i} 淡い（派手なマゼンタではない）`);
    assert.ok(Math.max(r, g, b) - Math.min(r, g, b) <= 0x45, `${i} 彩度は控えめ`);
  }
  let tris = 0;
  createSeasonalDecoration('SAKURA').traverse((o) => o.isMesh && (tris += o.geometry.attributes.position.count / 3));
  assert.equal(tris, 4148);
});

test('TANABATA：笹の葉は中央に折り目のある V 字（2 枚の三角形の面の向きが 20° 以上違う）。三角形の数は Phase C と同じ 906', () => {
  const g = createSeasonalDecoration('TANABATA');
  const sheet = [];
  g.traverse((o) => o.isMesh && o.material.name === 'seasonal-sheet' && sheet.push(o));
  assert.equal(sheet.length, 1);
  const p = sheet[0].geometry.attributes.position;
  const v = (i) => new THREE.Vector3().fromBufferAttribute(p, i);
  const nrm = (i) => new THREE.Triangle(v(i), v(i + 1), v(i + 2)).getNormal(new THREE.Vector3());
  let folded = 0;
  for (let i = 0; i + 5 < p.count; i += 6) if (Math.abs(nrm(i).dot(nrm(i + 3))) < Math.cos((20 * Math.PI) / 180)) folded++;
  assert.ok(folded >= 75, `折り目のある葉 ${folded}`);
  let tris = 0;
  g.traverse((o) => o.isMesh && (tris += o.geometry.attributes.position.count / 3));
  assert.equal(tris, 906);
  // 4 つの水平方向（前・後ろ・左・右）から見て、真横向き（|n·v| < 0.05）の葉の三角形は 1 割未満
  for (const dir of [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0]]) {
    const d = new THREE.Vector3(...dir);
    let edge = 0;
    let n = 0;
    for (let i = 0; i < p.count; i += 3) {
      n++;
      if (Math.abs(nrm(i).dot(d)) < 0.05) edge++;
    }
    assert.ok(edge / n < 0.1, `${dir} ${edge}/${n}`);
  }
});

/* ---------------------------------------------------------------------- */
/* 5. 差分                                                                    */
/* ---------------------------------------------------------------------- */
test('差分：production の変更は seasonaltheme.js・interior/seasonaldecor.js だけ（train.js・main.js・debug 枠・スロット・lounge・ship・New Year mode は Phase C と同一）', () => {
  for (const [f, h] of [
    ['js/interior/train.js', 'c890a244b6e6d2b60ac7c0bafa49dd49'],
    ['js/scheduledebug.js', 'b308af3637dc076ad741eba79d31e114'],
    ['js/interior/seasonalslots.js', '941c288fef9030fb2e05e0ce2c9a8cda'],
    ['js/interior/lounge.js', '825bd1a872ff2b8362ae61e0aeae1ac4'],
    ['js/interior/ship.js', '64a33e936729400b54c37692c39ba181'],
    ['js/calendarmode.js', '12d6c3d8633209e6b8257ee5e1be4a19'],
    ['js/journeystate.js', 'f66b68af9d092b004cb4a395ae2de2e8'],
  ]) assert.equal(createHash('md5').update(revertVoice(revertUX(read(f)))).digest('hex'), h, f); // 【Voice】train.js はフルボイスの 8 行を戻してから（他のファイルは印が無いので md5f と同じ値）
  // 【Snapshot Mode】main.js は Snapshot の行（【Snapshot】印・begin〜end）を戻すと Phase C と同一
  assert.equal(createHash('md5').update(revertSnapshot(revertVoice(revertUX(read('js/main.js'))))).digest('hex'), 'c9b0a3e024efa96eb03c77165701a209', 'js/main.js');
  // 装飾にアニメーション・光源・クリック・住人との interaction は無い
  const code = read('js/interior/seasonaldecor.js').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(code, /PointLight|SpotLight|AnimationMixer|requestAnimationFrame|addEventListener|onClick|Raycaster|Date\.now|performance\.now/);
});
