// 【Phase C】季節テーマ（日付 → theme）と季節装飾（共通の factory → Phase B の季節装飾スロット）。
//   1. resolver：境界日・年に依存しない・1 年の全日・不正な値
//   2. effective date：main.js の Journey State の date を使う（ブラウザの時計を読まない）・debug override
//   3. 装飾：6 テーマとも生成できる・上限の箱（DECOR_LIMIT ⊂ スロット）に収まる・床に接する・NaN / Infinity なし・軽い・光源なし
//   4. 配置：Train / Ship の両スロットへ同じ factory の装飾を置ける（座標はスロットの定義だけから）・NONE は何も置かない
//   5. 船の窓：装飾は debug の箱より実質的に細い（左舷の窓の遮り方をレイで測る）
//   6. 差分：train.js・main.js・scheduledebug.js は【Phase C】の行を戻すと Phase B と同一。ほかは無変更
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { revertUX, readRevertedUX, UX_NEW_FILES } from './fixtures/ux/revert.mjs'; // 【UX】UX 5 点の行（【UX】印・begin〜end・UX_REPLACEMENTS）を先に戻してから従来どおり md5 を確かめる（期待値は変更なし）
import { revertPhaseC } from './fixtures/phaseC/revert.mjs';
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
const ST = await import('../js/seasonaltheme.js');
const { SEASONAL_THEMES: T, SEASONAL_THEME_RANGES, getSeasonalTheme, setSeasonalDate, setSeasonalThemeOverride, getEffectiveSeasonalTheme, seasonalThemeVersion, seasonalThemeStatus } = ST;
const { createSeasonalDecoration, SeasonalDecorLayer, DECOR_LIMIT, DECORATED_THEMES } = await import('../js/interior/seasonaldecor.js');
const { getSeasonalDecorationSlot, seasonalSlotBox, SEASONAL_SLOT_ENVELOPE, fitsSeasonalSlot } = await import('../js/interior/seasonalslots.js');
const { getCalendarMode, CALENDAR_MODES } = await import('../js/calendarmode.js');
const { JOURNEY_STATES } = await import('../js/journeystate.js');
const { BEAM } = await import('../js/interior/shiplayout.js');

const read = (f) => readFileSync(root + f, 'utf8');
const md5 = (s) => createHash('md5').update(s).digest('hex');
const md5f = (f) => md5(readRevertedUX(root + f)); // 【UX】
const ALL = Object.values(T);

/* ---------------------------------------------------------------------- */
/* 1. resolver                                                               */
/* ---------------------------------------------------------------------- */
// 【Phase D】Phase C で NONE だった日は年間テーマの完成で各季節のテーマになった（Phase C の 6 テーマの境界日はそのまま）
const BOUNDARY = [
  ['01-01', 'NEW_YEAR'], ['01-07', 'NEW_YEAR'], ['01-08', 'WINTER'],
  ['03-19', 'UME_EARLY_SPRING'], ['03-20', 'SAKURA'], ['04-15', 'SAKURA'], ['04-16', 'NEW_GREEN'],
  ['06-30', 'RAINY_SEASON'], ['07-01', 'TANABATA'], ['07-07', 'TANABATA'], ['07-08', 'MIDSUMMER'],
  ['09-30', 'TSUKIMI'], ['10-01', 'HALLOWEEN'], ['10-31', 'HALLOWEEN'], ['11-01', 'AUTUMN_LEAVES'],
  ['11-30', 'AUTUMN_LEAVES'], ['12-01', 'CHRISTMAS'], ['12-25', 'CHRISTMAS'], ['12-26', 'YEAR_END'], ['12-31', 'YEAR_END'],
];
const PHASE_C_THEMES = ['NEW_YEAR', 'SAKURA', 'TANABATA', 'HALLOWEEN', 'CHRISTMAS', 'YEAR_END'];

test('resolver：境界日（2027 年）', () => {
  for (const [md, want] of BOUNDARY) assert.equal(getSeasonalTheme(`2027-${md}`), want, md);
  assert.equal(getSeasonalTheme('2027-08-15'), 'SUMMER_FESTIVAL'); // 【Phase D】Phase C では NONE
  // 【Phase D】Phase C の 6 テーマの期間は変わらない（ほかに 11 テーマが加わった）
  assert.deepEqual(SEASONAL_THEME_RANGES.filter((r) => PHASE_C_THEMES.includes(r.theme)).map((r) => [r.theme, r.from, r.to]), [
    ['NEW_YEAR', '01-01', '01-07'], ['SAKURA', '03-20', '04-15'], ['TANABATA', '07-01', '07-07'],
    ['HALLOWEEN', '10-01', '10-31'], ['CHRISTMAS', '12-01', '12-25'], ['YEAR_END', '12-26', '12-31'],
  ]);
});

test('resolver：年に依存しない（2020〜2040 年の境界日・2027 / 2028 / 2029 の元日・うるう日）', () => {
  for (const y of ['2027', '2028', '2029']) assert.equal(getSeasonalTheme(`${y}-01-01`), 'NEW_YEAR', y);
  for (let y = 2020; y <= 2040; y++) for (const [md, want] of BOUNDARY) assert.equal(getSeasonalTheme(`${y}-${md}`), want, `${y}-${md}`);
  assert.equal(getSeasonalTheme('2028-02-29'), 'UME_EARLY_SPRING'); // 【Phase D】Phase C では NONE
  assert.equal(getSeasonalTheme('2027-02-29'), 'NONE', '実在しない日付は NONE');
});

test('resolver：1 年のすべての日（2027・2028）でテーマの日数が期間どおり（正月 7・桜 27・七夕 7・ハロウィン 31・クリスマス 25・年末 6）', () => {
  for (const y of [2027, 2028]) {
    const n = Object.fromEntries(ALL.map((t) => [t, 0]));
    for (let d = new Date(Date.UTC(y, 0, 1)); d.getUTCFullYear() === y; d.setUTCDate(d.getUTCDate() + 1)) n[getSeasonalTheme(d.toISOString().slice(0, 10))]++;
    // 【Phase D】Phase C の 6 テーマの日数は同じ。Phase C の NONE（262 / 263 日）は 11 テーマに置き換わって 0
    assert.deepEqual(Object.fromEntries(['NONE', ...PHASE_C_THEMES].map((t) => [t, n[t]])), { NONE: 0, NEW_YEAR: 7, SAKURA: 27, TANABATA: 7, HALLOWEEN: 31, CHRISTMAS: 25, YEAR_END: 6 }, `${y}`);
  }
});

test('resolver：不正な値でも例外・NaN を出さず NONE（Date は JST の日付・既存の normalizeJourneyDate と同じ読み方）', () => {
  for (const v of [null, undefined, '', ' ', 'abc', '2027-13-01', '2027-00-10', '2027-02-30', '27-01-01', '2027/1/32', 12345, NaN, Infinity, {}, [], true, new Date(NaN), Symbol.iterator]) {
    let r;
    assert.doesNotThrow(() => (r = getSeasonalTheme(v)), String(v?.toString?.() ?? v));
    assert.equal(r, 'NONE', String(v?.toString?.() ?? v));
  }
  assert.equal(getSeasonalTheme('2027/1/3'), 'NEW_YEAR');
  assert.equal(getSeasonalTheme(' 2027-12-20 '), 'CHRISTMAS');
  assert.equal(getSeasonalTheme(new Date('2027-12-25T15:30:00Z')), 'YEAR_END', 'UTC 15:30 は JST 12/26 00:30');
  assert.equal(getSeasonalTheme('2027-10-31T23:59:00+09:00'), 'HALLOWEEN');
});

/* ---------------------------------------------------------------------- */
/* 2. effective date・debug override                                         */
/* ---------------------------------------------------------------------- */
test('effective date：main.js の applyJourney が Journey State の date（?date= ＞ GSS today）を渡す。ブラウザの時計は読まない。override は debug だけ', () => {
  const src = read('js/seasonaltheme.js');
  assert.doesNotMatch(src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''), /Date\.now|new Date\(|performance\.now|location\.|document\.|window\./);
  const m = read('js/main.js');
  const apply = m.slice(m.indexOf('function applyJourney(j) {'), m.indexOf('/** 【QA】machine-readable'));
  assert.match(apply, /seasonal\.setSeasonalDate\(j\.date\)/);
  assert.equal((m.match(/setSeasonalDate\(/g) ?? []).length, 1, '日付を渡すのは applyJourney の 1 か所だけ');
  assert.match(m, /if \(ui\.debug\) Object\.assign\(app\.debug, \{ seasonalTheme: \(\) => seasonal\.seasonalThemeStatus\(\), setSeasonalTheme: \(t = null\) => seasonal\.setSeasonalThemeOverride\(t\) \}\);/);
  assert.equal((m.match(/setSeasonalThemeOverride/g) ?? []).length, 1, 'override を呼べるのは debug の 1 か所だけ');
  // 状態：日付が変わったときだけ version が進む・override は既知の名前だけ・null で解除
  setSeasonalThemeOverride(null);
  const v0 = seasonalThemeVersion();
  assert.equal(setSeasonalDate('2027-01-03'), true);
  assert.equal(getEffectiveSeasonalTheme(), 'NEW_YEAR');
  assert.equal(setSeasonalDate('2027-01-03'), false);
  assert.equal(seasonalThemeVersion(), v0 + 1);
  assert.equal(setSeasonalThemeOverride('NOPE'), false);
  assert.equal(setSeasonalThemeOverride('HALLOWEEN'), true);
  assert.deepEqual(seasonalThemeStatus(), { theme: 'HALLOWEEN', date: '2027-01-03', fromDate: 'NEW_YEAR', override: 'HALLOWEEN', version: v0 + 2 });
  setSeasonalThemeOverride(null);
  assert.equal(getEffectiveSeasonalTheme(), 'NEW_YEAR');
  setSeasonalDate(null); // PRELAUNCH_EMPTY などで日付が分からない → NONE
  assert.equal(getEffectiveSeasonalTheme(), 'NONE');
  setSeasonalDate('not a date');
  assert.equal(getEffectiveSeasonalTheme(), 'NONE');
});

test('New Year Day mode と NEW_YEAR 装飾は両立（calendarmode.js は無変更・元日の special mode の判定はそのまま）', () => {
  assert.equal(md5f('js/calendarmode.js'), '12d6c3d8633209e6b8257ee5e1be4a19');
  assert.equal(getCalendarMode({ date: '2027-01-01', state: JOURNEY_STATES.TRAIN_JOURNEY }), CALENDAR_MODES.NEW_YEAR_DAY);
  assert.equal(getCalendarMode({ date: '2027-01-03', state: JOURNEY_STATES.TRAIN_JOURNEY }), CALENDAR_MODES.NONE);
  assert.equal(getSeasonalTheme('2027-01-01'), 'NEW_YEAR');
  assert.equal(getSeasonalTheme('2028-01-01'), 'NEW_YEAR', '装飾は毎年（元日の special mode は 2027-01-01 だけ）');
});

/* ---------------------------------------------------------------------- */
/* 3. 装飾（共通の factory）                                                   */
/* ---------------------------------------------------------------------- */
const stats = (g) => {
  let meshes = 0;
  let tris = 0;
  let bad = 0;
  let lights = 0;
  const mats = new Set();
  g.traverse((o) => {
    if (o.isLight) lights++;
    if (!o.isMesh) return;
    meshes++;
    mats.add(o.material.name);
    const a = o.geometry.attributes.position;
    tris += a.count / 3;
    for (const v of a.array) if (!Number.isFinite(v)) bad++;
    for (const v of o.geometry.attributes.normal.array) if (!Number.isFinite(v)) bad++;
  });
  return { meshes, tris, bad, lights, mats: [...mats].sort() };
};

test('factory：6 テーマとも生成でき、上限の箱（DECOR_LIMIT 1.2 × 1.1 × 1.95 m ⊂ スロット 1.3 × 1.2 × 2.1 m）に収まり、床に接する。NaN / Infinity なし・光源なし・軽い', () => {
  // 【Phase D】Phase C の 6 テーマ + 年間の 11 テーマ（すべて下の検査を通る）
  for (const t of PHASE_C_THEMES) assert.ok(DECORATED_THEMES.includes(t), t);
  assert.equal(DECORATED_THEMES.length, 17);
  assert.ok(DECOR_LIMIT.width < SEASONAL_SLOT_ENVELOPE.width && DECOR_LIMIT.depth < SEASONAL_SLOT_ENVELOPE.depth && DECOR_LIMIT.height < SEASONAL_SLOT_ENVELOPE.height);
  assert.equal(createSeasonalDecoration('NONE'), null);
  assert.equal(createSeasonalDecoration('EASTER'), null);
  assert.equal(createSeasonalDecoration(undefined), null);
  for (const t of DECORATED_THEMES) {
    const g = createSeasonalDecoration(t);
    const s = stats(g);
    const b = g.userData.localBox;
    assert.equal(s.bad, 0, `${t} NaN / Infinity`);
    assert.equal(s.lights, 0, `${t} 光源を足さない`);
    assert.ok(s.meshes >= 2 && s.meshes <= 4, `${t} draw calls ${s.meshes}`);
    assert.ok(s.tris <= 6000, `${t} triangles ${s.tris}`);
    for (const m of s.mats) assert.match(m, /^seasonal-(matte|gloss|sheet|glow)$/);
    assert.ok(b.x0 >= -DECOR_LIMIT.width / 2 && b.x1 <= DECOR_LIMIT.width / 2, `${t} 幅 ${b.x0}〜${b.x1}`);
    assert.ok(b.z0 >= -DECOR_LIMIT.depth / 2 && b.z1 <= DECOR_LIMIT.depth / 2, `${t} 奥行 ${b.z0}〜${b.z1}`);
    assert.ok(b.y1 <= DECOR_LIMIT.height, `${t} 高さ ${b.y1}`);
    assert.ok(b.y0 >= -1e-6 && b.y0 <= 0.005, `${t} 床に接する（浮かない・沈まない）${b.y0}`);
    assert.ok(fitsSeasonalSlot(getSeasonalDecorationSlot('train'), g.userData.size) && fitsSeasonalSlot(getSeasonalDecorationSlot('ship'), g.userData.size));
    // 「色付きの箱」だけではない：材質 2 種以上・三角形 500 以上・背の高いものは上ほど細い（下 1/3 と上 1/3 の幅）
    assert.ok(s.mats.length >= 2 && s.tris >= 500, `${t} 形`);
  }
  // 決定的（毎回同じ形）
  assert.equal(stats(createSeasonalDecoration('CHRISTMAS')).tris, stats(createSeasonalDecoration('CHRISTMAS')).tris);
});

test('factory：背の高い装飾（門松・笹・ツリー・桜）は上ほど細い／左右が抜けている（箱いっぱいの板にしない）', () => {
  const widthAt = (g, y0, y1) => {
    let x0 = Infinity;
    let x1 = -Infinity;
    const v = new THREE.Vector3();
    g.traverse((o) => {
      if (!o.isMesh) return;
      const a = o.geometry.attributes.position;
      for (let i = 0; i < a.count; i++) {
        v.fromBufferAttribute(a, i);
        if (v.y >= y0 && v.y < y1) {
          x0 = Math.min(x0, v.x);
          x1 = Math.max(x1, v.x);
        }
      }
    });
    return x1 > x0 ? x1 - x0 : 0;
  };
  const tree = createSeasonalDecoration('CHRISTMAS');
  assert.ok(widthAt(tree, 1.45, 1.75) < 0.5 * widthAt(tree, 0.42, 0.7), 'ツリーは上ほど細い');
  const nyr = createSeasonalDecoration('NEW_YEAR');
  assert.ok(widthAt(nyr, 0.6, 1.2) > 0.9, '門松は左右 2 つ');
  // 門松の間（中央）は鏡餅（〜0.53 m）より上には何も無い
  let mid = 0;
  nyr.traverse((o) => {
    if (!o.isMesh) return;
    const a = o.geometry.attributes.position;
    for (let i = 0; i < a.count; i++) if (Math.abs(a.getX(i)) < 0.18 && a.getY(i) > 0.6) mid++;
  });
  assert.equal(mid, 0, '門松の間は抜けている');
});

/* ---------------------------------------------------------------------- */
/* 4. 配置（Train / Ship 共通）                                                */
/* ---------------------------------------------------------------------- */
const fakeInterior = (kind) => ({ kind, colliders: [], sections: { lounge: new THREE.Group() }, scene: new THREE.Scene() });

test('配置：Train / Ship の両スロットへ同じ装飾（同じ factory・同じ三角形数）。位置・向きはスロットの定義どおり・外接箱はスロットの中（余白 5 cm 以上）・区画 lounge の子・当たり判定は装飾の床の外形', () => {
  for (const t of DECORATED_THEMES) {
    const tris = {};
    for (const kind of ['train', 'ship']) {
      const I = fakeInterior(kind);
      const L = new SeasonalDecorLayer(I);
      L.apply(t);
      const s = getSeasonalDecorationSlot(kind);
      const snap = L.snapshot();
      assert.equal(snap.theme, t);
      assert.equal(L.group.parent, I.sections.lounge, '区画 lounge の子（区画が見えるときだけ描く）');
      assert.deepEqual(snap.position, [s.position.x, s.floorY, s.position.z]);
      assert.ok(Math.abs(snap.rotationY - s.rotationY) < 1e-12);
      const B = seasonalSlotBox(s);
      const b = snap.box;
      assert.ok(b.x0 >= B.x0 + 0.05 - 1e-9 && b.x1 <= B.x1 - 0.05 + 1e-9 && b.z0 >= B.z0 + 0.05 - 1e-9 && b.z1 <= B.z1 - 0.05 + 1e-9, `${kind} ${t} 水平`);
      assert.ok(b.y0 >= B.y0 - 1e-6 && b.y1 <= B.y1 - 0.15 + 1e-9, `${kind} ${t} 高さ`);
      const c = I.colliders[0];
      assert.ok(c.enabled && c.name === 'seasonal:decoration' && Math.abs(c.min.x - b.x0) < 1e-9 && Math.abs(c.max.z - b.z1) < 1e-9);
      tris[kind] = snap.triangles;
      // 正面（ローカル +Z）は部屋の中（スロットの facing）
      const front = new THREE.Vector3(0, 0, 1).applyQuaternion(L.group.quaternion);
      assert.ok(Math.abs(front.x - s.facing.x) < 1e-9 && Math.abs(front.z - s.facing.z) < 1e-9);
      // NONE に戻すと何も無い・当たり判定も無効
      L.apply('NONE');
      assert.equal(L.group, null);
      assert.equal(I.sections.lounge.children.length, 0);
      assert.equal(c.enabled, false);
    }
    assert.equal(tris.train, tris.ship, `${t} Train と Ship は同じ装飾`);
  }
});

test('配置：テーマ（version）が変わったときだけ作り直す。NONE は何も作らない（描画の負荷 0）', () => {
  setSeasonalThemeOverride(null);
  setSeasonalDate(null); // 【Phase D】Phase C の 2027-08-15（NONE）は SUMMER_FESTIVAL になったので、日付が分からないときの NONE で確かめる
  const I = fakeInterior('train');
  const L = new SeasonalDecorLayer(I);
  assert.equal(L.update(), true);
  assert.equal(L.group, null);
  assert.equal(L.update(), false);
  setSeasonalDate('2027-12-20');
  assert.equal(L.update(), true);
  assert.equal(L.snapshot().theme, 'CHRISTMAS');
  const g = L.group;
  for (let i = 0; i < 5; i++) assert.equal(L.update(), false);
  assert.equal(L.group, g, '毎フレームは作り直さない');
  setSeasonalDate('2027-12-28');
  L.update();
  assert.equal(L.snapshot().theme, 'YEAR_END');
  assert.equal(L.snapshot().builds, 2);
  setSeasonalDate(null); // 【Phase D】
  L.update();
  assert.equal(L.group, null);
  setSeasonalDate(null);
});

test('配置：座標を再ハードコードしない（seasonaldecor.js・seasonaltheme.js に乗り物名・スロットの座標が無い。位置はスロットの定義から）', () => {
  const d = read('js/interior/seasonaldecor.js');
  const code = d.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(code, /'train'|'ship'|"train"|"ship"/);
  for (const n of ['13.3', '8.75', '12.65', '13.95', '8.1,', '7.2,']) assert.ok(!code.includes(n), `座標 ${n}`); // スロットの中心・外接箱の値
  assert.match(code, /this\.slot = getSeasonalDecorationSlot\(interior\.kind\);/);
  assert.match(code, /placeInSeasonalSlot\(this\.slot, g\);/);
  assert.doesNotMatch(read('js/seasonaltheme.js'), /seasonalslots|getSeasonalDecorationSlot/);
  // スロットの定義（Phase B）は無変更
  assert.equal(md5f('js/interior/seasonalslots.js'), '941c288fef9030fb2e05e0ce2c9a8cda');
});

/* ---------------------------------------------------------------------- */
/* 5. 船の窓                                                                  */
/* ---------------------------------------------------------------------- */
test('船の窓：左舷の窓（7.9〜9.9 × 0.85〜2.25）を部屋の中から見たとき、装飾が遮る割合は debug の箱より実質的に小さい（どのテーマも箱の 6 割以下・窓の半分以下）', (tc) => {
  const s = getSeasonalDecorationSlot('ship');
  const B = seasonalSlotBox(s);
  const box = new THREE.Box3(new THREE.Vector3(B.x0, B.y0, B.z0), new THREE.Vector3(B.x1, B.y1, B.z1));
  const eyes = [new THREE.Vector3(8.75, 1.45, 4.07), new THREE.Vector3(11.0, 1.45, 3.6), new THREE.Vector3(7.2, 1.45, 4.07)]; // 通路の正面・ラウンジ・入口
  const pts = [];
  for (let i = 0; i <= 20; i++) for (let j = 0; j <= 14; j++) pts.push(new THREE.Vector3(7.9 + (2.0 * i) / 20, 0.85 + (1.4 * j) / 14, BEAM));
  const ray = new THREE.Raycaster();
  const frac = (hit) => {
    let n = 0;
    let tot = 0;
    for (const e of eyes) for (const p of pts) {
      tot++;
      const d = p.clone().sub(e);
      const len = d.length();
      ray.set(e, d.normalize());
      ray.far = len;
      if (hit(ray, len)) n++;
    }
    return n / tot;
  };
  const boxFrac = frac((r, len) => {
    const h = r.ray.intersectBox(box, new THREE.Vector3());
    return h && h.distanceTo(r.ray.origin) < len;
  });
  assert.ok(boxFrac > 0.45, `箱は窓の ${boxFrac}`);
  const out = {};
  for (const t of DECORATED_THEMES) {
    const I = fakeInterior('ship');
    const L = new SeasonalDecorLayer(I);
    L.apply(t);
    I.scene.add(I.sections.lounge);
    I.scene.updateMatrixWorld(true);
    const meshes = [];
    L.group.traverse((o) => o.isMesh && meshes.push(o));
    const f = frac((r) => r.intersectObjects(meshes, false).length > 0);
    out[t] = +f.toFixed(3);
    assert.ok(f <= boxFrac * 0.6 && f <= 0.5, `${t} 窓の ${f}（箱 ${boxFrac}）`);
  }
  tc.diagnostic(JSON.stringify({ boxFrac: +boxFrac.toFixed(3), ...out }));
});

/* ---------------------------------------------------------------------- */
/* 6. 差分                                                                    */
/* ---------------------------------------------------------------------- */
test('差分は Phase C の分だけ：train.js・main.js・scheduledebug.js は【Phase C】の行を戻すと Phase B と同一（md5）。ほかの production は無変更', () => {
  assert.equal(md5(revertPhaseC(revertVoice(read('js/interior/train.js')))), '326b0ddbede93a1106f175ed0f97eb10'); // 【Voice】
  assert.equal(md5(revertPhaseC(revertSnapshot(revertVoice(revertUX(read('js/main.js')))))), '6beac5c3cf3396d2ed0e8fa91f3a57c2'); // 【Voice】 // 【Snapshot Mode】Snapshot の行も戻す
  assert.equal(md5(revertPhaseC(read('js/scheduledebug.js'))), 'fd7c058b24d4ffc33ddc360f2c7d2816');
  for (const [f, h] of [
    ['js/interior/lounge.js', '825bd1a872ff2b8362ae61e0aeae1ac4'],
    ['js/interior/ship.js', '64a33e936729400b54c37692c39ba181'],
    ['js/interior/shipbuild.js', '4bce5fe62de6e6d6b0239ed1c4c84493'],
    ['js/journeystate.js', 'f66b68af9d092b004cb4a395ae2de2e8'],
    ['js/journeyresidents.js', 'c8a7bcd147be765c08730c986962e153'],
    ['js/interior/residentplacement.js', '1cff931fc7c16920845b8c773d1d7ea8'],
    ['js/mealprops.js', '16c149983cc0b8c2c8ea8f924edb8c4c'],
    ['js/interior/mealvisual.js', '18cc240fbef0e220e4d621b314540e9c'],
    ['js/interior/journeyinterior.js', '0342813c3f7b54abf98c1a2ca7ad6752'],
    ['js/boarding.js', 'fc24b9ca1864b5dbb1d0eccce2288212'],
    ['js/vehicles.js', '40f45532c3891780bec4484ef69a3b11'],
    ['js/terrain.js', '67e9a19b2629868cafa6876d1fdab168'],
  ]) assert.equal(md5f(f), h, f);
  // train.js の Phase C は 5 行だけ（import・build・update・snapshot・dispose）
  assert.equal(read('js/interior/train.js').split('\n').filter((l) => l.includes('【Phase C】')).length, 5);
});
