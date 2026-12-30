// 【Phase 4F-7】Meal Props（node --test tests/mealprops_phase4f7.test.mjs）
//   meal type resolver（データの規則表）・固定 meal slot・Journey State / 元日 / prelaunch での非表示・
//   セリフとの整合・3D layer（本物の three.js：1 皿 1 mesh・煙のループ・decorative・culling）を確かめる。
import { revertPonyGlb } from './fixtures/ponywalk/revert.mjs'; // 【PonyWalk】
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { revertUX, readRevertedUX, UX_NEW_FILES } from './fixtures/ux/revert.mjs'; // 【UX】UX 5 点の行（【UX】印・begin〜end・UX_REPLACEMENTS）を先に戻してから従来どおり md5 を確かめる（期待値は変更なし）
import * as THREE from '../js/vendor/three.module.js';
import {
  MEAL_TYPES, MEAL_SMOKE, MEAL_LOCATIONS, MEAL_RULES, MEAL_SLOTS, mealTimeBand,
  resolveMealType, resolveMealSlot, assignMeals, listMealSlots,
} from '../js/mealprops.js';
import { MealPropLayer, SmokePlume, buildMealGeometry, MEAL_SHAPES, SMOKE_STYLE } from '../js/interior/mealvisual.js';
import { deriveJourney, JOURNEY_STATES as S } from '../js/journeystate.js';
import { resolveResidentModes } from '../js/calendarmode.js';
import { setJourneyResidentMode, getJourneyResidentMode, getJourneyAllResidentStates } from '../js/journeyresidents.js';
import { getAllResidentStates, getResidentState, RESIDENT_IDS, VEHICLE_TYPES } from '../js/residentschedule.js';
import { RESIDENT_SCHEDULES } from '../js/interior/data/residentschedule.js';
import { LOCATION_ZONES, RESIDENT_PLACEMENTS, facingPlacement } from '../js/interior/residentplacement.js';
import { JourneyResidentPlacer } from '../js/interior/journeyinterior.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const md5 = (p) => createHash('md5').update(readRevertedUX(root + p)).digest('hex'); // 【UX】
const useDate = (date, km) => {
  const j = deriveJourney({ date, distance: km });
  const cal = resolveResidentModes(j);
  setJourneyResidentMode((v) => cal.residentMode[v]);
  return j;
};
const reset = () => setJourneyResidentMode(null);
const typesAt = (v, m, states = getAllResidentStates(m, v), mode = 'schedule') =>
  Object.fromEntries([...assignMeals(v, states, mode).meals.values()].map((x) => [x.residentId, x.type]));
const ENTRIES = (v) => RESIDENT_SCHEDULES[v].entries;

/* ---------------------------------------------------------------------- */
/* 1. meal type resolver                                                    */
/* ---------------------------------------------------------------------- */
// 【FullVoiceV5】紫の煙のカレーライス・緑の煙のスムージーを追加して 8 種類（煙は mystery の 4 つ）。旧：6 種類・煙 2 つ
test('meal type：8 種類（breakfast / lunch / dinner / banana / mystery_red / mystery_green / mystery_purple_curry / mystery_green_smoothie）。煙は mystery の 4 つだけ', () => {
  assert.deepEqual([...MEAL_TYPES], ['breakfast', 'lunch', 'dinner', 'banana', 'mystery_red', 'mystery_green', 'mystery_purple_curry', 'mystery_green_smoothie', 'xmas_cake', 'toshikoshi_soba_green', 'toshikoshi_soba']); // 【YearEnd】+ クリスマスケーキ・年越しそば 2 種（旧：8 種類）
  assert.deepEqual({ ...MEAL_SMOKE }, { mystery_red: 'red', mystery_green: 'green', mystery_purple_curry: 'purple', mystery_green_smoothie: 'blue', xmas_cake: 'red', toshikoshi_soba_green: 'green', toshikoshi_soba: 'steam' }); // 【UATFix】スムージーの煙は青（旧：'green'）。【YearEnd】+ ケーキ 赤・リンさんのそば 緑・ほかの人のそば 湯気
  assert.deepEqual([...MEAL_LOCATIONS], ['Dining & Lounge', 'View Room', 'Aft Observation Deck']);
  for (const t of MEAL_TYPES) assert.ok(MEAL_SHAPES[t], t);
  // 規則は 1 つの表（type は MEAL_TYPES か timeBand）
  for (const r of MEAL_RULES) assert.ok(MEAL_TYPES.includes(r.type) || r.type === 'timeBand', r.type);
  assert.equal(mealTimeBand(390), 'breakfast');
  assert.equal(mealTimeBand(750), 'lunch');
  assert.equal(mealTimeBand(1110), 'dinner');
  assert.equal(mealTimeBand(NaN), null);
});

test('resolver：場面ごとの meal type（列車・船とも同じ）', () => {
  // 【FullVoiceV5】v5 の場面（12:00–13:00 赤・15:00–15:30 紫のカレー・18:00–19:00 緑・20:30–21:00 緑のスムージー）。Y は 12:00–13:00 ラウンジで昼食。
  //   18:30 は Sy もラウンジで夕食・Y は 13:00 から私室（13:30 の昼食は A・Sy）・19:30 の Sy は片付け（食事なし）。旧の値は Phase 4F-7 の schedule のもの
  for (const v of VEHICLE_TYPES) {
    // A. 12:00 / 12:30 リンさん・C・S：リンさんは赤い煙、C・S は昼食
    assert.deepEqual(typesAt(v, 720), { rin: 'mystery_red', monkey: 'lunch', squirrel: 'lunch', dog: 'lunch' }, `${v} 12:00`);
    assert.deepEqual(typesAt(v, 750), { rin: 'mystery_red', monkey: 'lunch', squirrel: 'lunch', dog: 'lunch' }, `${v} 12:30`);
    // B. 18:30 リンさん・H：リンさんは緑の煙、H は夕食。C. 同じ時刻の C は View Room でバナナ
    assert.deepEqual(typesAt(v, 1110), { rin: 'mystery_green', duck: 'dinner', monkey: 'banana', tiger: 'dinner' }, `${v} 18:30`);
    assert.deepEqual(typesAt(v, 1080), { rin: 'mystery_green', duck: 'dinner', monkey: 'banana' }, `${v} 18:00`);
    // 【FullVoiceV5】D. 15:00 / 15:15 紫の煙のカレーライス（リンさんの前だけ）・E. 20:30 緑の煙のスムージー（リンさんの前だけ）
    assert.deepEqual(typesAt(v, 900), { rin: 'mystery_purple_curry' }, `${v} 15:00`);
    assert.deepEqual(typesAt(v, 915), { rin: 'mystery_purple_curry' }, `${v} 15:15`);
    assert.deepEqual(typesAt(v, 1230), { rin: 'mystery_green_smoothie' }, `${v} 20:30`);
    // F. 汎用
    assert.deepEqual(typesAt(v, 390), { rin: 'breakfast', squirrel: 'breakfast', duck: 'breakfast', dog: 'breakfast' }, `${v} 06:30`);
    assert.deepEqual(typesAt(v, 450), { cat: 'breakfast', pony: 'breakfast', tiger: 'breakfast', rabbit: 'breakfast' }, `${v} 07:30`);
    assert.deepEqual(typesAt(v, 690), { duck: 'lunch', pony: 'lunch', rabbit: 'lunch' }, `${v} 11:30`);
    assert.deepEqual(typesAt(v, 810), { cat: 'lunch', tiger: 'lunch' }, `${v} 13:30`);
    assert.deepEqual(typesAt(v, 1050), { squirrel: 'dinner', pony: 'dinner', rabbit: 'dinner' }, `${v} 17:30`);
    assert.deepEqual(typesAt(v, 1170), { dog: 'dinner', cat: 'dinner' }, `${v} 19:30`);
    // G. 食事時間外
    for (const m of [0, 60, 300, 600, 960, 1260, 1380, 1439]) assert.deepEqual(typesAt(v, m), {}, `${v} ${m}`);
  }
});

test('セリフとの整合：赤い煙の料理はリンさん・C・S が赤い煙の話をしている行、緑はリンさん・H、バナナは C のバナナの行だけ', () => {
  for (const v of VEHICLE_TYPES) {
    for (let m = 0; m < 1440; m++) {
      const states = getAllResidentStates(m, v);
      const t = typesAt(v, m, states);
      const by = Object.fromEntries(states.map((s) => [s.residentId, s]));
      for (const [id, type] of Object.entries(t)) {
        const d = by[id].dialogue ?? '';
        if (type === 'mystery_red') {
          assert.equal(id, 'rin');
          // 【FullVoiceV5】12:00–12:30 は赤い煙のセリフ、12:30–13:00 は「何であの子たちは私に妙なものを…」（同じ料理の続き）
          assert.match(d, /赤い煙|妙なものを食べさせ|サソリ|タランチュラ/); // 【Lunch】12:15・12:45 の新しいセリフ（赤い煙の料理も出たまま）（旧：/赤い煙|妙なものを食べさせ/）
          for (const x of ['monkey', 'squirrel']) {
            if (/赤い煙/.test(d)) assert.match(by[x].dialogue, /赤い煙/, `${v} ${m} ${x}`);
            assert.equal(by[x].location, 'Dining & Lounge');
            assert.equal(t[x], 'lunch', 'すすめる側にも食事がある');
          }
        }
        if (type === 'mystery_green') {
          assert.equal(id, 'rin');
          assert.match(d, /緑/);
          // 【FullVoiceV5】18:00 の H「緑なだけです」・18:15「たぶん味は普通です」（前半）。18:30 の既存の行は従来どおり「緑の煙」（旧：常に /緑の煙/）
          if (/緑色/.test(d)) assert.match(by.duck.dialogue, /緑の煙/);
          assert.equal(by.duck.location, 'Dining & Lounge');
          assert.equal(t.duck, 'dinner');
        }
        // 【FullVoiceV5】紫のカレー：Y・A・M がラウンジで紫の煙の話・スムージー：H・D・Sy がラウンジでスムージーの話（料理はリンさんの前だけ）
        if (type === 'mystery_purple_curry') {
          assert.equal(id, 'rin');
          assert.match(d, /紫色の煙|大丈夫/);
          for (const x of ['dog', 'cat', 'rabbit']) assert.equal(by[x].location, 'Dining & Lounge', `${v} ${m} ${x}`);
          if (/紫色の煙/.test(d)) for (const x of ['dog', 'cat', 'rabbit']) assert.match(by[x].dialogue, /紫/, `${v} ${m} ${x}`);
        }
        if (type === 'mystery_green_smoothie') {
          assert.equal(id, 'rin');
          assert.match(d, /スムージー/);
          for (const x of ['duck', 'pony', 'tiger']) {
            assert.equal(by[x].location, 'Dining & Lounge', `${v} ${m} ${x}`);
            assert.match(by[x].dialogue, /スムージー/, `${v} ${m} ${x}`);
          }
        }
        if (type === 'banana') {
          assert.equal(id, 'monkey');
          assert.equal(by[id].location, 'View Room');
          assert.match(d, /バナナ/);
        }
      }
      // 逆向き：赤い煙・緑の煙・バナナのセリフの行には、必ず対応する料理が出ている
      if (/赤い煙/.test(by.rin.dialogue ?? '')) assert.equal(t.rin, 'mystery_red');
      if (/緑色/.test(by.rin.dialogue ?? '')) assert.equal(t.rin, 'mystery_green');
      if (/紫色の煙/.test(by.rin.dialogue ?? '')) assert.equal(t.rin, 'mystery_purple_curry'); // 【FullVoiceV5】
      if (/スムージー/.test(by.rin.dialogue ?? '')) assert.equal(t.rin, 'mystery_green_smoothie'); // 【FullVoiceV5】
      // （私室 Room2 の朝食のセリフ「朝のバナナは大事なんだよ」は私室なので対象外）
      if (/バナナ/.test(by.monkey.dialogue ?? '') && MEAL_LOCATIONS.includes(by.monkey.location)) assert.equal(t.monkey, 'banana');
    }
  }
});

test('食事は Dining & Lounge / View Room / Aft Observation Deck だけ。私室（Room1〜4）・Corridor・sleeping は出さない', () => {
  const base = getResidentState('rin', 750, 'train');
  assert.equal(resolveMealType(base), 'mystery_red');
  for (const loc of ['Room1', 'Room2', 'Room3', 'Room4', 'Corridor']) assert.equal(resolveMealType({ ...base, location: loc }), null, loc);
  assert.equal(resolveMealType({ ...base, sleeping: true }), null);
  assert.equal(resolveMealType({ ...base, location: 'Aft Observation Deck', residentId: 'dog', note: '夕食' }), 'dinner', 'Aft は対象（いまの schedule に食事の場面は無い）');
  assert.equal(resolveMealType({ ...base, note: '景色を眺めながら過ごす' }), null);
  assert.equal(resolveMealType({ ...base, residentId: 'dog', note: '食後の散歩' }), null, '「食後」は食事ではない');
  assert.equal(resolveMealType({ ...base, residentId: 'dog', note: '食事', startMinutes: 1100 }), 'dinner', '種類の無い「食事」は時間帯');
  assert.equal(resolveMealType(null), null);
  // schedule の全行：食事になる行は必ず 3 つの場所のどれか
  for (const v of VEHICLE_TYPES) for (const e of ENTRIES(v)) {
    const s = getResidentState(e.id, e.start, v);
    const t = resolveMealType(s);
    if (t) assert.ok(MEAL_LOCATIONS.includes(s.location), `${v} ${e.id} ${s.location}`);
    if (/朝食|昼食|夕食|バナナ/.test(e.note ?? '') && MEAL_LOCATIONS.includes(e.location)) assert.ok(t, `${v} row ${e.row} ${e.note}`);
  }
});

/* ---------------------------------------------------------------------- */
/* 2. 固定 meal slot                                                        */
/* ---------------------------------------------------------------------- */
test('固定 meal slot：食事中の住人は全 1440 分で必ず slot がある・同じ時刻に 2 人で 1 slot を取り合わない・slot は placement に追従', () => {
  for (const v of VEHICLE_TYPES) {
    let shown = 0;
    for (let m = 0; m < 1440; m++) {
      const states = getAllResidentStates(m, v);
      const { meals, missingSlot } = assignMeals(v, states, 'schedule', m); // 【Talk400】いまの分を渡す（旧：assignMeals(v, states)）
      assert.deepEqual(missingSlot, [], `${v} ${m}`);
      const diners = states.filter((s) => resolveMealType(s)).length;
      assert.equal(meals.size, diners, `${v} ${m}：slot の取り合い`);
      for (const x of meals.values()) {
        const s = states.find((q) => q.residentId === x.residentId);
        const p = facingPlacement(v, x.residentId, s.location, s, m) ?? RESIDENT_PLACEMENTS[v][s.location][x.residentId]; // 【Talk400】19:15・19:45 は Y の向かいの席（旧：?? の右だけ）
        assert.equal(x.slot.slot, p.slot, '住人の座る placement slot と同じ名前');
        assert.ok(Math.hypot(x.slot.x - p.x, x.slot.z - p.z) < 1.4, `${v} ${x.residentId}：料理は住人の前（1.4 m 以内：アームチェアからコーヒーテーブルまで）`);
      }
      shown += meals.size;
    }
    assert.ok(shown > 0);
  }
  // slot は宣言どおり（列車 9・船 10）。使われない slot は無い
  const used = new Set();
  for (const v of VEHICLE_TYPES) for (let m = 0; m < 1440; m++) for (const k of assignMeals(v, getAllResidentStates(m, v)).meals.keys()) used.add(k);
  const all = VEHICLE_TYPES.flatMap((v) => listMealSlots(v).map((s) => s.key));
  assert.deepEqual(all.filter((k) => !used.has(k)), all.filter((k) => k.includes('sofa-2-share') || k.includes('/soba-'))); // 【Soba2】大晦日専用の soba-* も同じ（旧：sofa-2-share だけ） 【Osoji】12/29 の calendar 専用 slot は通常 schedule では使わない（旧：[]）
  assert.equal(listMealSlots('train').length, 15); // 【Soba2】+ soba-* 5 つ（旧：10）
  assert.equal(listMealSlots('ship').length, 10);
  // 私室は slot を持たない
  assert.equal(resolveMealSlot('train', 'rin', 'Room1'), null);
  for (const v of VEHICLE_TYPES) assert.equal(MEAL_SLOTS[v].Room1, undefined);
});

test('meal slot の座標：有限・置く面の高さ（床 0 / 座面 0.49 / 小卓 0.46〜0.6 / 食卓の皿 0.777）・小さな丸テーブルの天板からはみ出さない', () => {
  const tables = { train: [[20.3, 2.15, 0.34], [17.95, 0.85, 0.3]], ship: [[11.95, 6.35, 0.36]] };
  for (const v of VEHICLE_TYPES) {
    for (const s of listMealSlots(v)) {
      for (const k of ['x', 'y', 'z', 'yaw']) assert.ok(Number.isFinite(s[k]), `${s.key} ${k}`);
      assert.ok([0, 0.46, 0.49, 0.55, 0.6, 0.777].includes(s.y), `${s.key} y ${s.y}`);
      for (const [tx, tz, r] of tables[v]) {
        const d = Math.hypot(s.x - tx, s.z - tz);
        if (d < r + 0.05 && s.y > 0.3) assert.ok(d + 0.09 <= r + 0.035, `${s.key}：天板からはみ出す（${(d + 0.09).toFixed(3)} > ${r}）`);
      }
    }
  }
});

/* ---------------------------------------------------------------------- */
/* 3. Journey State / 元日 / prelaunch                                       */
/* ---------------------------------------------------------------------- */
test('PRELAUNCH_EMPTY / PRELAUNCH_READY / 2027-01-01（元日）は全 1440 分で meal props 0。TRAIN_JOURNEY（01-02）・SHIP_JOURNEY は出る', () => {
  try {
    const count = (v) => {
      let n = 0;
      const mode = getJourneyResidentMode(v);
      for (let m = 0; m < 1440; m++) n += assignMeals(v, getJourneyAllResidentStates(m, v), mode).meals.size;
      return n;
    };
    const cases = [
      ['2026-12-20', 0, S.PRELAUNCH_EMPTY, 0, 0],
      ['2026-12-28', 0, S.PRELAUNCH_READY, 0, 0],
      ['2027-01-01', 50, S.TRAIN_JOURNEY, 0, 0], // 元日 special mode
      ['2027-01-02', 50, S.TRAIN_JOURNEY, 'train', 0],
      ['2027-01-01', 1500, S.SHIP_JOURNEY, 0, 'ship'], // 元日でも SHIP_JOURNEY は通常 schedule（4F-6 の仕様どおり）
      ['2027-02-01', 1500, S.SHIP_JOURNEY, 0, 'ship'],
      ['2027-03-01', 2100, S.JOURNEY_COMPLETE, 0, 'ship'],
    ];
    for (const [date, km, state, train, ship] of cases) {
      assert.equal(useDate(date, km).state, state, date);
      const t = count('train');
      const s = count('ship');
      assert.equal(t > 0, train === 'train', `${date} ${km} train ${t}`);
      assert.equal(s > 0, ship === 'ship', `${date} ${km} ship ${s}`);
    }
  } finally {
    reset();
  }
  // mode が schedule 以外なら、食事の行でも出さない
  const s = getResidentState('rin', 750, 'train');
  for (const mode of ['absent', 'prelaunch', 'newyear']) assert.equal(resolveMealType(s, { mode }), null, mode);
});

/* ---------------------------------------------------------------------- */
/* 4. 3D layer（本物の three.js・3D 無しの室内モック）                          */
/* ---------------------------------------------------------------------- */
function mockInterior(kind) {
  const sections = Object.fromEntries(Object.values(LOCATION_ZONES[kind]).map((z) => [z, Object.assign(new THREE.Group(), { name: z })]));
  const characters = Object.fromEntries(RESIDENT_IDS.map((id) => [id, { id, unplaced: false, schedule: null, group: { visible: true }, homeSeat: { x: 0, y: 0, z: 0, facing: 0 }, roomId: 'x', facing: 0, moving: false }]));
  const I = {
    kind, sections, characters, scene: new THREE.Scene(), colliders: [], targets: [],
    zone: { id: 'lounge' }, zoneAt: () => ({ id: 'x' }),
    _placeResident(c, seat, zone) { c.unplaced = !seat; if (zone) c.roomId = zone; },
    _onResidentsPlaced() {},
  };
  for (const g of Object.values(sections)) I.scene.add(g);
  I.placer = new JourneyResidentPlacer(I);
  return I;
}
const material = new THREE.MeshStandardMaterial({ vertexColors: true });

test('3D：料理は 1 皿 1 Mesh（結合 geometry・頂点カラー・既存 material を共有）。NaN なし・小さい', () => {
  for (const t of MEAL_TYPES) {
    const g = buildMealGeometry(THREE, t);
    const p = g.attributes.position.array;
    assert.ok(p.length > 0 && p.every(Number.isFinite), t);
    assert.equal(g.attributes.color.count, g.attributes.position.count);
    assert.equal(g.attributes.normal.count, g.attributes.position.count);
    g.computeBoundingBox();
    const b = g.boundingBox;
    // 【FullVoiceV5】スムージーは飲み物の容器（グラス 15 cm・ストロー）なので高さの上限だけ 0.28（料理は従来どおり 0.09）
    assert.ok(b.min.y >= -0.005 && b.max.y < (t === 'mystery_green_smoothie' ? 0.28 : t === 'xmas_cake' ? 0.12 : 0.09), `${t} 高さ ${b.max.y}`); // 【YearEnd】ホールケーキ（高さ 7 cm + いちご）は 0.12
    assert.ok(b.max.x - b.min.x < 0.3 && b.max.z - b.min.z < 0.3, `${t} 大きさ`);
    assert.ok(g.attributes.position.count / 3 < 2500, `${t} 三角形 ${g.attributes.position.count / 3}`);
  }
});

test('3D：MealPropLayer は slot ごとの Group を区画（section）の子に作り、食事中の slot だけ表示。手に持たせない', () => {
  const I = mockInterior('train');
  const L = new MealPropLayer(I, { THREE, material });
  assert.equal(L.slots.size, 15); // 【Soba2】+ soba-* 5 つ（旧：10）
  for (const s of L.slots.values()) assert.equal(s.group.parent, I.sections[LOCATION_ZONES.train[s.def.location]], s.def.key);
  try {
    useDate('2027-01-03', 100);
    I.placer.sync(true, 750);
    I.placer.minute = 750;
    L.update(0);
    const snap = Object.fromEntries(L.snapshot().map((x) => [x.residentId, x]));
    // 【FullVoiceV5】v5 の 12:30 は Y もラウンジで昼食（窓辺の小卓 lounge-2）。旧：rin・C・S の 3 人
    assert.deepEqual(Object.fromEntries(Object.entries(snap).map(([k, v]) => [k, v.type])), { rin: 'mystery_red', monkey: 'lunch', squirrel: 'lunch', dog: 'lunch' });
    assert.equal(snap.rin.smoke, 'red');
    assert.equal(snap.rin.slot, 'lounge-4');
    // 料理は住人の Group（体）の子ではない
    const mealObjs = [];
    for (const s of L.slots.values()) s.group.traverse((o) => mealObjs.push(o));
    for (const c of Object.values(I.characters)) assert.ok(!mealObjs.includes(c.group));
    const visible = [...L.slots.values()].filter((s) => s.group.visible).map((s) => s.def.slot).sort();
    assert.deepEqual(visible, ['floor-roundtable', 'lounge-2', 'lounge-3', 'lounge-4']); // 【FullVoiceV5】lounge-2（Y）
    // 1 皿 = Mesh 1 つ（+ 煙）。material は既存のものを共有
    const rin = L.slots.get('train/Dining & Lounge/lounge-4');
    const meshes = rin.group.children.filter((o) => o.isMesh && o.visible);
    assert.equal(meshes.length, 1);
    assert.equal(meshes[0].material, material);
    // 18:30：赤 → 緑（同じ slot・同じ住人）。C は View Room のバナナ、lounge-3 は H の夕食
    I.placer.sync(false, 1110);
    I.placer.minute = 1110;
    L.update(0);
    const s2 = Object.fromEntries(L.snapshot().map((x) => [x.residentId, x]));
    assert.deepEqual(Object.fromEntries(Object.entries(s2).map(([k, v]) => [k, v.type])), { rin: 'mystery_green', duck: 'dinner', monkey: 'banana', tiger: 'dinner' }); // 【FullVoiceV5】v5 の 18:30 は Sy も夕食
    assert.equal(s2.monkey.zone, 'viewroom');
    assert.equal(s2.duck.slot, 'lounge-3', 'C と H は同じ placement slot（時間帯で共有）→ 同じ meal slot');
    assert.equal(rin.group.children.filter((o) => o.isMesh && o.visible).length, 1, '前の料理は隠れる');
    assert.equal(Object.values(rin.smoke).filter((p) => p.group.visible).map((p) => p.group.name).join(), 'meal-smoke:green');
    // 15:00：食事なし → 全部隠れる
    // 【FullVoiceV5】v5 の 15:00 は紫の煙のカレーライス（リンさんだけ）。食事のない時刻 16:00 で「全部隠れる」を確かめる
    I.placer.sync(false, 900);
    I.placer.minute = 900;
    L.update(0);
    assert.deepEqual(L.snapshot().map((x) => [x.residentId, x.type, x.smoke]), [['rin', 'mystery_purple_curry', 'purple']]);
    assert.equal(Object.values(rin.smoke).filter((p) => p.group.visible).map((p) => p.group.name).join(), 'meal-smoke:purple');
    I.placer.sync(false, 960);
    I.placer.minute = 960;
    L.update(0);
    assert.equal([...L.slots.values()].filter((s) => s.group.visible).length, 0);
    // 元日へ（同じ分のまま mode だけ変わる）：12:30 でも出ない
    I.placer.sync(false, 750);
    I.placer.minute = 750;
    L.update(0);
    assert.ok(L.snapshot().length > 0);
    useDate('2027-01-01', 100);
    I.placer.sync(false, 750);
    L.update(0);
    assert.equal(L.snapshot().length, 0, '元日');
    useDate('2026-12-30', 0); // 【YearEnd】12/31 の 12:30 は大晦日の年越しそば（yearend_phase で確認）なので、イベントの無い 12/30 で（旧：'2026-12-31'）
    I.placer.sync(false, 750);
    L.update(0);
    assert.equal(L.snapshot().length, 0, 'PRELAUNCH_READY');
    useDate('2027-01-02', 100);
    I.placer.sync(false, 750);
    L.update(0);
    assert.equal(L.snapshot().length, 4, '1 月 2 日は通常'); // 【FullVoiceV5】v5 の 12:30 は 4 皿（Y の昼食）
  } finally {
    reset();
  }
  L.dispose();
  for (const g of Object.values(I.sections)) assert.equal(g.children.length, 0);
});

test('3D：判定は分・mode が変わったときだけ（毎フレームはやり直さない）。見えない区画の煙は止まる', () => {
  const I = mockInterior('ship');
  const L = new MealPropLayer(I, { THREE, material });
  try {
    useDate('2027-02-01', 1500);
    I.placer.sync(true, 750);
    I.placer.minute = 750;
    L.update(0);
    const n = L.syncs;
    for (let i = 0; i < 600; i++) L.update(1 / 60);
    assert.equal(L.syncs, n, '同じ分のあいだは sync しない');
    const plume = Object.values(L.slots.get('ship/Dining & Lounge/armchair-1').smoke)[0];
    const y0 = plume.particles.map((s) => s.y); // 【Phase 4F-7.1】煙は puff を 1 Mesh にまとめた形（particles = puff の状態）
    L.update(0.3);
    assert.notDeepEqual(plume.particles.map((s) => s.y), y0, '見えている区画の煙は動く');
    I.sections.lounge.visible = false; // culling
    const y1 = plume.particles.map((s) => s.y);
    for (let i = 0; i < 30; i++) L.update(1 / 30);
    assert.deepEqual(plume.particles.map((s) => s.y), y1, '見えない区画の煙は止まる');
    I.placer.minute = 751;
    L.update(0);
    assert.equal(L.syncs, n + 1);
  } finally {
    reset();
  }
});

test('煙：ループで上昇・ふくらむ・フェード。半透明・加算合成なし・depthWrite なし。NaN なし（【Phase 4F-7.1】形の詳細は smokepolish_phase4f7_1.test.mjs）', () => {
  for (const color of ['red', 'green']) {
    const p = new SmokePlume(THREE, color);
    assert.equal(p.particles.length, SMOKE_STYLE.puffs);
    let maxO = 0, maxY = 0, minY = Infinity;
    const seenTop = new Set();
    for (let i = 0; i < 60 * 12; i++) {
      p.update(1 / 60);
      for (const [k, s] of p.particles.entries()) {
        for (const v of [s.x, s.y, s.z, s.size, s.alpha]) assert.ok(Number.isFinite(v));
        maxO = Math.max(maxO, s.alpha);
        maxY = Math.max(maxY, s.y);
        minY = Math.min(minY, s.y);
        if (s.y > SMOKE_STYLE.base + SMOKE_STYLE.rise * 0.9) seenTop.add(k);
      }
    }
    assert.equal(p.material.blending, THREE.NormalBlending);
    assert.equal(p.material.depthWrite, false);
    assert.ok(p.material.transparent);
    assert.ok(maxO > 0.3 && maxO <= SMOKE_STYLE.opacity + 1e-9, `${color} opacity ${maxO}`);
    assert.ok(minY >= SMOKE_STYLE.base - 1e-9 && maxY > SMOKE_STYLE.base + SMOKE_STYLE.rise * 0.9, `${color} 上昇 ${minY}..${maxY}`);
    assert.equal(seenTop.size, SMOKE_STYLE.puffs, 'すべての puff がループして昇る');
    p.dispose();
  }
  const [r] = SMOKE_STYLE.colors.red.map((c) => new THREE.Color(c));
  const [g] = SMOKE_STYLE.colors.green.map((c) => new THREE.Color(c));
  assert.ok(r.r > r.g && r.r > r.b);
  assert.ok(g.g > g.r && g.g > g.b);
});

test('decorative：料理・煙は raycast に当たらない・collider / interaction target を作らない（train.js / ship.js の当たり判定に meal は無い）', () => {
  const I = mockInterior('train');
  const L = new MealPropLayer(I, { THREE, material });
  try {
    useDate('2027-01-03', 100);
    for (const m of [750, 1110, 450]) {
      I.placer.sync(true, m);
      I.placer.minute = m;
      L.update(0);
    }
  } finally {
    reset();
  }
  const objs = [];
  for (const s of L.slots.values()) s.group.traverse((o) => objs.push(o));
  assert.ok(objs.some((o) => o.isMesh && /^meal:/.test(o.name)) && objs.some((o) => o.isMesh && /^meal-smoke-plume:/.test(o.name)));
  // 実際に Raycaster を全 meal object（料理・煙）に向けても当たらない
  const rc = new THREE.Raycaster();
  for (const o of objs.filter((q) => q.isMesh)) {
    o.updateWorldMatrix(true, false);
    const p = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
    rc.set(p.clone().add(new THREE.Vector3(0, 2, 0)), new THREE.Vector3(0, -1, 0));
    rc.camera = new THREE.PerspectiveCamera();
    assert.equal(rc.intersectObject(o, true).length, 0, o.name);
    assert.equal(o.userData.decorative, true, o.name);
  }
  assert.equal(I.colliders.length, 0);
  assert.equal(I.targets.length, 0);
  const train = readFileSync(root + 'js/interior/train.js', 'utf8');
  const lines = train.split('\n').filter((l) => /meal/i.test(l));
  assert.ok(lines.length > 0);
  for (const l of lines) assert.doesNotMatch(l, /colliders\.push|targets\.push|coll\(/, l);
  assert.doesNotMatch(readFileSync(root + 'js/interior/mealvisual.js', 'utf8'), /colliders|targets\.push|\.coll\(/);
});

/* ---------------------------------------------------------------------- */
/* 5. scope 外は無変更                                                       */
/* ---------------------------------------------------------------------- */
test('無変更：schedule data・resolver・placement・Room Lock・movement・sleep・blink・Journey State・calendar・water（md5）・GLB は増えない', () => {
  assert.equal(md5('data/residents/dht_express_resident_schedule_train_with_dynamic_lock.tsv'), '8e72946a089cd55bc56ea4ea9d7e55bd');
  assert.equal(md5('data/residents/dht_express_resident_schedule_ship_with_dynamic_lock.tsv'), '01f31f765af8c9ee7bc1df5af0924c8f');
  assert.equal(md5('js/interior/data/residentschedule.js'), 'b098a12b8006878910f38351dcd238ca');
  assert.equal(md5('js/residentschedule.js'), 'a6276544174ec62cc13fff8b5974aa1e');
  assert.equal(md5('js/interior/residentplacement.js'), '1cff931fc7c16920845b8c773d1d7ea8'); // 【Phase A】列車 Lounge の延長で席の x を +LOUNGE_BAY（差分を戻すと baseline 33572bcb… に一致することは tests/lounge_extension_phaseA.test.mjs で確認）
  assert.equal(md5('js/interior/roomaccess.js'), '07b7dbf4e47786f566aa2f85cd98c3ca');
  assert.equal(md5('js/interior/residentmovement.js'), '6fd4bf937c397b5f44402fd11b16b605');
  assert.equal(md5('js/interior/sleepvisual.js'), '1ae84229f6c060ae421685fd7a7bd964');
  assert.equal(md5('js/interior/blinkcontroller.js'), '4a50b2a619bc083645dfa1adb9221f4d');
  assert.equal(md5('js/journeystate.js'), 'f66b68af9d092b004cb4a395ae2de2e8');
  assert.equal(md5('data/water.json'), '65bbe2d43524266698922cb624e71690'); // 【MapSeto】瀬戸内 4 河川（高梁川・旭川・吉井川・太田川＋旧太田川）を追加。旧値 237de1290dce5cb3dc78e9f6f157911e
  const glb = (d) => readdirSync(root + d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? glb(`${d}/${e.name}`) : e.name.endsWith('.glb') ? [`${d}/${e.name}`] : []));
  const h = createHash('md5');
  for (const f of glb('models').sort()) { h.update(f); h.update(/kouma\.glb$/.test(f) ? revertPonyGlb(readFileSync(root + f)) : readFileSync(root + f)); } // 【PonyWalk】D の GLB は足した Walk clip を外して比べる
  assert.equal(h.digest('hex'), GLB_MD5);
});
// 【Phase B】polished 版の monkey.glb・squirrel.glb（正式採用）を含む現行の models/ 全 GLB（14 ファイル。数は増えていない）の値。旧 c3fb08b6…
const GLB_MD5 = '626facbcdad725462c5e48322f422a7f'; // 【Slim】旧版の GLB 3 つ（*_before.glb・monkey_bofore.glb）を削除した 11 ファイルの値。347662e から同じ 3 つを除いて計算した値と一致（旧：daa6d5ba26e639b17597c81e9509be8a）
