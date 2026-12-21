// 【Phase 4F-1】Journey State Control の単体テスト（repo のルートから：node --test tests/journeystate.test.mjs）
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { revertUX, readRevertedUX, UX_NEW_FILES } from './fixtures/ux/revert.mjs'; // 【UX】UX 5 点の行（【UX】印・begin〜end・UX_REPLACEMENTS）を先に戻してから従来どおり md5 を確かめる（期待値は変更なし）
import {
  JOURNEY_STATES as S, JOURNEY_BOUNDARIES, PRELAUNCH_ROOMS, PRELAUNCH_DIALOGUE,
  getJourneyState, deriveJourney, vehicleScenery, vehicleProgressFor,
  normalizeJourneyDate, parseGssToday, parseDateOverride, prelaunchResidentState,
} from '../js/journeystate.js';
import {
  setJourneyResidentMode, getJourneyResidentMode, getJourneyResidentState, getJourneyAllResidentStates,
  getJourneyRoomState, getJourneyAllRoomStates,
} from '../js/journeyresidents.js';
import { getAllResidentStates, getResidentState, getRoomState, RESIDENT_IDS, RESIDENT_INFO, VEHICLE_TYPES } from '../js/residentschedule.js';
import { HOME_ROOMS, LOCATION_ZONES } from '../js/interior/residentplacement.js';
import { MOVEMENT_LOCATIONS } from '../js/interior/residentmovement.js';
import { JourneyResidentPlacer, JourneyRoomAccess } from '../js/interior/journeyinterior.js';
import { setScheduleTimeOverride } from '../js/scheduleclock.js';
import { RESIDENT_SCHEDULES } from '../js/interior/data/residentschedule.js';

const fromRoot = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const md5 = (p) => createHash('md5').update(readRevertedUX(fromRoot(p))).digest('hex'); // 【UX】
const J = (date, km) => deriveJourney({ date, distance: km });
const useMode = (j) => setJourneyResidentMode((v) => j.residentMode[v]);
const reset = () => setJourneyResidentMode(null);

/* ---------------------------------------------------------------------- */
/* 1. 状態判定（日付 → 距離の優先順位・境界）                                 */
/* ---------------------------------------------------------------------- */
test('journey state：仕様の境界（日付・距離）', () => {
  const cases = [
    ['2026-12-23', 0, S.PRELAUNCH_EMPTY], // 【YearEnd】乗車開始を 12/24 に前倒ししたので、出発前・空（PRELAUNCH_EMPTY）の例は 12/23（旧：2026-12-25）
    ['2026-12-24', 0, S.PRELAUNCH_READY], // 【YearEnd】乗車開始（キャラクター登場）の初日
    ['2026-12-26', 0, S.PRELAUNCH_READY],
    ['2026-12-31', 0, S.PRELAUNCH_READY],
    ['2027-01-01', 0, S.TRAIN_JOURNEY],
    ['2027-01-01', 1357, S.TRAIN_JOURNEY], // 【Omiya】大宮起点で +31.3 km（旧：['2027-01-01', 1325, S.TRAIN_JOURNEY],）
    ['2027-01-01', 1358, S.SHIP_JOURNEY], // 【Omiya】大宮起点で +31.3 km（旧：['2027-01-01', 1326, S.SHIP_JOURNEY],）
    ['2027-01-01', 2092, S.SHIP_JOURNEY], // 【Omiya】大宮起点で +31.3 km（旧：['2027-01-01', 2061, S.SHIP_JOURNEY],）
    ['2027-01-01', 2093, S.JOURNEY_COMPLETE], // 【Omiya】大宮起点で +31.3 km（旧：['2027-01-01', 2062, S.JOURNEY_COMPLETE],）
    ['2027-01-01', 2094, S.JOURNEY_COMPLETE], // 【Omiya】大宮起点で +31.3 km（旧：['2027-01-01', 2063, S.JOURNEY_COMPLETE],）
    ['2027-01-01', 5000, S.JOURNEY_COMPLETE],
  ];
  for (const [date, km, want] of cases) assert.equal(getJourneyState({ date, distance: km }), want, `${date} ${km}`);
});

test('journey state：日付の transition（2026-12-25 → 26、2026-12-31 → 2027-01-01）と、日付判定が距離より優先', () => {
  assert.equal(getJourneyState({ date: '2026-12-23', distance: 0 }), S.PRELAUNCH_EMPTY); // 【YearEnd】乗車開始を 12/24 に前倒ししたので、出発前・空（PRELAUNCH_EMPTY）の例は 12/23（旧：2026-12-25）
  assert.equal(getJourneyState({ date: '2026-12-24', distance: 0 }), S.PRELAUNCH_READY); // 【YearEnd】12/23 23:59 → 12/24 00:00 で乗車開始
  assert.equal(getJourneyState({ date: '2026-12-26', distance: 0 }), S.PRELAUNCH_READY);
  assert.equal(getJourneyState({ date: '2026-12-31', distance: 0 }), S.PRELAUNCH_READY);
  assert.equal(getJourneyState({ date: '2027-01-01', distance: 0 }), S.TRAIN_JOURNEY);
  // 2026 年中に GSS へ正の距離が入っていても列車を進めない
  for (const km of [1, 100, 1357, 1358, 2093, 9999]) { // 【Omiya】大宮起点で +31.3 km（旧：for (const km of [1, 100, 1325, 1326, 2062, 9999]) {）
    assert.equal(getJourneyState({ date: '2026-12-23', distance: km }), S.PRELAUNCH_EMPTY, `23 ${km}`); // 【YearEnd】乗車開始を 12/24 に前倒ししたので、出発前・空（PRELAUNCH_EMPTY）の例は 12/23（旧：2026-12-25）
    assert.equal(getJourneyState({ date: '2026-12-31', distance: km }), S.PRELAUNCH_READY, `31 ${km}`);
    const j = J('2026-12-31', km);
    assert.equal(j.effectiveDistance, 0);
    assert.equal(j.effectiveTrainDistance, 0);
    assert.equal(j.rawDistance, km); // raw は保持（debug 表示用）
  }
  // 年をまたぐ前後の日付
  assert.equal(getJourneyState({ date: '2025-06-01', distance: 0 }), S.PRELAUNCH_EMPTY);
  assert.equal(getJourneyState({ date: '2027-12-31', distance: 10 }), S.TRAIN_JOURNEY);
});

test('journey state：距離の transition（1356→1357→1358→1359、2091→2092→2093→2094）', () => { // 【Omiya】大宮起点で +31.3 km（旧：test('journey state：距離の transition（1324→1325→1326→1327、2060→2061→2062→2063）', () => {）
  const at = (km) => getJourneyState({ date: '2027-01-01', distance: km });
  assert.deepEqual([1356, 1357, 1358, 1359].map(at), [S.TRAIN_JOURNEY, S.TRAIN_JOURNEY, S.SHIP_JOURNEY, S.SHIP_JOURNEY]); // 【Omiya】大宮起点で +31.3 km（旧：assert.deepEqual([1324, 1325, 1326, 1327].map(at), [S.TRAIN_JOURNEY, S.TRAIN_JOURNEY, S.SHIP_JOURNEY, S.SHIP_JOURNEY]);）
  assert.deepEqual([2091, 2092, 2093, 2094].map(at), [S.SHIP_JOURNEY, S.SHIP_JOURNEY, S.JOURNEY_COMPLETE, S.JOURNEY_COMPLETE]); // 【Omiya】大宮起点で +31.3 km（旧：assert.deepEqual([2060, 2061, 2062, 2063].map(at), [S.SHIP_JOURNEY, S.SHIP_JOURNEY, S.JOURNEY_COMPLETE, S.JOURNEY_COMPLETE]);）
  // 小数は概念上の式どおり（d <= 1357 → TRAIN、d <= 2092 → SHIP） 【Omiya】大宮起点で +31.3 km（旧の数値は 1325 / 1326 / 2061 / 2062 など）
  assert.equal(at(1357.4), S.SHIP_JOURNEY); // 【Omiya】大宮起点で +31.3 km（旧：assert.equal(at(1325.4), S.SHIP_JOURNEY);）
  assert.equal(at(2092.5), S.JOURNEY_COMPLETE); // 【Omiya】大宮起点で +31.3 km（旧：assert.equal(at(2061.5), S.JOURNEY_COMPLETE);）
  // 文字列の距離（GSS）も数値として
  assert.equal(at('1358'), S.SHIP_JOURNEY); // 【Omiya】大宮起点で +31.3 km（旧：assert.equal(at('1326'), S.SHIP_JOURNEY);）
  assert.deepEqual(JOURNEY_BOUNDARIES, { boardingDate: '2026-12-24', departureDate: '2027-01-01', trainEndKm: 1357, shipStartKm: 1358, shipLastKm: 2092, shipEndKm: 2093 }); // 【YearEnd】乗車開始 12/24（旧：boardingDate: '2026-12-26'） // 【Omiya】大宮起点で +31.3 km（旧：assert.deepEqual(JOURNEY_BOUNDARIES, { boardingDate: '2026-12-26', departureDate: '2027-01-01', trainEndKm: 1325, shipStartKm: 1326, shipLastKm: 2061, shipEndKm）
});

test('安全側の fallback：日付が不明・不正なら PRELAUNCH_EMPTY、距離が不明・負なら 0 km（旅を進めない）', () => {
  for (const date of [null, undefined, '', 'tomorrow', '2026-13-01', '2027-02-30']) {
    assert.equal(getJourneyState({ date, distance: 1500 }), S.PRELAUNCH_EMPTY, String(date));
  }
  for (const km of [null, undefined, NaN, 'abc', -5]) {
    const j = J('2027-01-01', km);
    assert.equal(j.state, S.TRAIN_JOURNEY, String(km));
    assert.equal(j.effectiveTrainDistance, 0);
  }
});

/* ---------------------------------------------------------------------- */
/* 2. 日付の source（GSS today）と ?date=                                     */
/* ---------------------------------------------------------------------- */
test('GSS today：today を優先、無ければ同じレスポンスの date。時刻つき UTC は JST の日付へ', () => {
  assert.deepEqual(parseGssToday({ today: '2026-12-26', date: '2027-01-02' }), { date: '2026-12-26', field: 'today', raw: '2026-12-26' });
  assert.equal(parseGssToday({ progress: { today: '2027/01/01' } }).date, '2027-01-01');
  assert.equal(parseGssToday({ date: '2027-01-02' }).field, 'date'); // 既存の記録済み schema（REPORT.md v21）
  assert.equal(parseGssToday({ today: '2026-12-25T15:00:00.000Z' }).date, '2026-12-26'); // GAS の Date → JSON = UTC。JST では 12/26
  assert.equal(parseGssToday({ today: '2026-12-31T23:30:00+09:00' }).date, '2026-12-31');
  assert.equal(parseGssToday({ today: '2026-12-31T23:30:00' }).date, '2026-12-31'); // タイムゾーン表記なし：書かれた日付
  assert.deepEqual(parseGssToday({}), { date: null, field: null, raw: null });
  assert.equal(parseGssToday(null).date, null);
  // today が壊れている：date で補わず「不明」（→ PRELAUNCH_EMPTY）
  const bad = parseGssToday({ today: 'not a date', date: '2027-01-05' });
  assert.equal(bad.date, null);
  assert.equal(bad.field, 'today');
  assert.equal(normalizeJourneyDate('2027-1-1'), '2027-01-01');
  assert.equal(normalizeJourneyDate('2024-02-29'), '2024-02-29');
  assert.equal(normalizeJourneyDate('2026-02-29'), null);
});

test('?date= override：YYYY-MM-DD の実在する日付だけ有効。不正・空は無効（GSS today へ fallback）', () => {
  assert.deepEqual(parseDateOverride(''), { present: false, valid: false, date: null, raw: null });
  assert.deepEqual(parseDateOverride('?km=10'), { present: false, valid: false, date: null, raw: null });
  for (const d of ['2026-12-25', '2026-12-26', '2026-12-31', '2027-01-01']) assert.deepEqual(parseDateOverride(`?date=${d}&km=0`), { present: true, valid: true, date: d, raw: d });
  for (const raw of ['', '2026-12-32', '2027-02-29', '2026/12/26', '20261226', 'abc', '2026-1-1']) {
    const r = parseDateOverride(`?date=${encodeURIComponent(raw)}`);
    assert.equal(r.present, true, raw);
    assert.equal(r.valid, false, raw);
    assert.equal(r.date, null, raw);
  }
});

/* ---------------------------------------------------------------------- */
/* 3. 状態から導く値（effective distance・availability・scenery）              */
/* ---------------------------------------------------------------------- */
test('PRELAUNCH_EMPTY：effective 0 km・Train 表示・Ship 不可・住人 0（train / ship とも absent）・景色静止', () => {
  const j = J('2026-12-23', 300); // 【YearEnd】乗車開始を 12/24 に前倒ししたので、出発前・空（PRELAUNCH_EMPTY）の例は 12/23（旧：2026-12-25）
  assert.equal(j.state, S.PRELAUNCH_EMPTY);
  assert.equal(j.effectiveDistance, 0);
  assert.equal(j.effectiveTrainDistance, 0);
  assert.equal(j.effectiveShipDistance, null);
  assert.equal(j.trainAvailable, true);
  assert.equal(j.shipAvailable, false);
  assert.deepEqual({ ...j.residentMode }, { train: 'absent', ship: 'absent' });
  assert.deepEqual(vehicleScenery(j, 'train', 123), { km: 0, moving: false });
  assert.equal(vehicleScenery(j, 'ship'), null);
  assert.deepEqual(vehicleProgressFor(j, { previousKm: 290, currentKm: 300, x: 1 }), { previousKm: 0, currentKm: 0, x: 1 });
});

test('PRELAUNCH_READY：effective 0 km・Ship 不可・住人は train の prelaunch（固定部屋）・景色静止', () => {
  for (const date of ['2026-12-26', '2026-12-31']) {
    const j = J(date, 42);
    assert.equal(j.state, S.PRELAUNCH_READY);
    assert.equal(j.effectiveDistance, 0);
    assert.equal(j.effectiveTrainDistance, 0);
    assert.equal(j.shipAvailable, false);
    assert.deepEqual({ ...j.residentMode }, { train: 'prelaunch', ship: 'absent' });
    assert.deepEqual(vehicleScenery(j, 'train'), { km: 0, moving: false });
    assert.equal(vehicleScenery(j, 'ship'), null);
    assert.equal(vehicleProgressFor(j, { previousKm: 40, currentKm: 42 }).currentKm, 0);
  }
});

test('TRAIN_JOURNEY：Ship button なし・Train active（景色は進む）・effective = d', () => {
  for (const km of [0, 1, 700, 1356, 1357]) { // 【Omiya】大宮起点で +31.3 km（旧：for (const km of [0, 1, 700, 1324, 1325]) {）
    const j = J('2027-01-01', km);
    assert.equal(j.state, S.TRAIN_JOURNEY);
    assert.equal(j.shipAvailable, false);
    assert.equal(j.trainAvailable, true);
    assert.equal(j.trainSceneryMoving, true);
    assert.equal(j.effectiveTrainDistance, km);
    assert.equal(j.effectiveShipDistance, null);
    assert.deepEqual({ ...j.residentMode }, { train: 'schedule', ship: 'absent' });
    assert.equal(j.defaultVehicle, 'train');
    assert.deepEqual(vehicleScenery(j, 'train'), { km, moving: true });
    assert.deepEqual(vehicleProgressFor(j, { previousKm: 0, currentKm: km }), { previousKm: 0, currentKm: km }); // 従来どおり
  }
  // MAP の「昨日 → 今日」再生中は再生中の km（ただし d を越えない）
  assert.deepEqual(vehicleScenery(J('2027-01-01', 500), 'train', 480), { km: 480, moving: true });
  assert.deepEqual(vehicleScenery(J('2027-01-01', 500), 'train', 9999), { km: 500, moving: true });
});

test('SHIP_JOURNEY：Ship button あり・Train / Ship とも選択可・Train 住人 0・Train 景色 1357 固定・Ship 景色は進む', () => { // 【Omiya】大宮起点で +31.3 km（旧：test('SHIP_JOURNEY：Ship button あり・Train / Ship とも選択可・Train 住人 0・Train 景色 1325 固定・Ship 景色は進む', () => {）
  for (const km of [1358, 1359, 1700, 2091, 2092]) { // 【Omiya】大宮起点で +31.3 km（旧：for (const km of [1326, 1327, 1700, 2060, 2061]) {）
    const j = J('2027-01-01', km);
    assert.equal(j.state, S.SHIP_JOURNEY);
    assert.equal(j.trainAvailable, true);
    assert.equal(j.shipAvailable, true);
    assert.equal(j.effectiveTrainDistance, 1357); // 【Omiya】大宮起点で +31.3 km（旧：assert.equal(j.effectiveTrainDistance, 1325);）
    assert.equal(j.effectiveShipDistance, km);
    assert.equal(j.trainSceneryMoving, false);
    assert.equal(j.shipSceneryMoving, true);
    assert.deepEqual({ ...j.residentMode }, { train: 'absent', ship: 'schedule' });
    assert.equal(j.defaultVehicle, 'ship');
    assert.deepEqual(vehicleScenery(j, 'train', km), { km: 1357, moving: false }); // 【Omiya】大宮起点で +31.3 km（旧：assert.deepEqual(vehicleScenery(j, 'train', km), { km: 1325, moving: false });）
    assert.deepEqual(vehicleScenery(j, 'ship'), { km, moving: true });
  }
  // 1357 → 1358 の日（昨日 1332 → 今日 1372）：列車の再生中の km は船の車窓に使わない 【Omiya】大宮起点で +31.3 km（旧の数値は 1325 / 1326 / 2061 / 2062 など）
  assert.deepEqual(vehicleScenery(J('2027-01-01', 1372), 'ship', 1342), { km: 1372, moving: true }); // 【Omiya】大宮起点で +31.3 km（旧：assert.deepEqual(vehicleScenery(J('2027-01-01', 1340), 'ship', 1310), { km: 1340, moving: true });）
  assert.deepEqual(vehicleScenery(J('2027-01-01', 1372), 'ship', 1362), { km: 1362, moving: true }); // 【Omiya】大宮起点で +31.3 km（旧：assert.deepEqual(vehicleScenery(J('2027-01-01', 1340), 'ship', 1330), { km: 1330, moving: true });）
});

test('JOURNEY_COMPLETE：Train 住人 0・Train 景色 1357 固定・Ship 住人 schedule・Ship 景色 2093 固定（raw が 2094 / 2500 / 5000 でも）', () => { // 【Omiya】大宮起点で +31.3 km（旧：test('JOURNEY_COMPLETE：Train 住人 0・Train 景色 1325 固定・Ship 住人 schedule・Ship 景色 2062 固定（raw が 2063 / 2500 / 5000 でも）', () => {）
  for (const km of [2093, 2094, 2500, 5000]) { // 【Omiya】大宮起点で +31.3 km（旧：for (const km of [2062, 2063, 2500, 5000]) {）
    const j = J('2027-01-01', km);
    assert.equal(j.state, S.JOURNEY_COMPLETE);
    assert.equal(j.rawDistance, km);
    assert.equal(j.trainAvailable, true);
    assert.equal(j.shipAvailable, true);
    assert.equal(j.effectiveTrainDistance, 1357); // 【Omiya】大宮起点で +31.3 km（旧：assert.equal(j.effectiveTrainDistance, 1325);）
    assert.equal(j.effectiveShipDistance, 2093); // 【Omiya】大宮起点で +31.3 km（旧：assert.equal(j.effectiveShipDistance, 2062);）
    assert.equal(j.trainSceneryMoving, false);
    assert.equal(j.shipSceneryMoving, false);
    assert.deepEqual({ ...j.residentMode }, { train: 'absent', ship: 'schedule' });
    assert.deepEqual(vehicleScenery(j, 'train'), { km: 1357, moving: false }); // 【Omiya】大宮起点で +31.3 km（旧：assert.deepEqual(vehicleScenery(j, 'train'), { km: 1325, moving: false });）
    assert.deepEqual(vehicleScenery(j, 'ship', km), { km: 2093, moving: false }); // 【Omiya】大宮起点で +31.3 km（旧：assert.deepEqual(vehicleScenery(j, 'ship', km), { km: 2062, moving: false });）
  }
  // 2092 → 2093：Ship scenery moving → fixed 【Omiya】大宮起点で +31.3 km（旧の数値は 1325 / 1326 / 2061 / 2062 など）
  assert.equal(J('2027-01-01', 2092).shipSceneryMoving, true); // 【Omiya】大宮起点で +31.3 km（旧：assert.equal(J('2027-01-01', 2061).shipSceneryMoving, true);）
  assert.equal(J('2027-01-01', 2093).shipSceneryMoving, false); // 【Omiya】大宮起点で +31.3 km（旧：assert.equal(J('2027-01-01', 2062).shipSceneryMoving, false);）
});

/* ---------------------------------------------------------------------- */
/* 4. PRELAUNCH_READY の部屋割り・セリフ                                     */
/* ---------------------------------------------------------------------- */
test('PRELAUNCH_READY の部屋割り：Room1 Rin / Room2 C・S・H・Y / Room3 A・D・Sy・M（= 列車の HOME_ROOMS）', () => {
  const by = (room) => RESIDENT_IDS.filter((id) => PRELAUNCH_ROOMS[id] === room).map((id) => RESIDENT_INFO[id].code);
  assert.deepEqual(by('Room1'), ['Rin']);
  assert.deepEqual(by('Room2'), ['C', 'S', 'H', 'Y']);
  assert.deepEqual(by('Room3'), ['A', 'D', 'Sy', 'M']);
  assert.deepEqual({ ...PRELAUNCH_ROOMS }, { ...HOME_ROOMS.train }); // 既存の席（homeSeat）へ置ける
});

test('PRELAUNCH_READY の固定セリフ：CSV で確定した 9 人分をそのまま使い、通常 TSV とは別', () => {
  const expected = {
  "rin": "いよいよ出発ですね。旅先の観光情報も、本も、Ankiも、準備はできています。　",
  "monkey": "もうすぐ出発だね！ 岡山も楽しみだけど、⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️先生とずっと一緒に旅できるのが一番楽しみ！",
  "squirrel": "出発が待ち遠しいです。旅先の博物館、⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️師匠とまわりたいです。",
  "duck": "出発が待ち遠しいです。リン先生が⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️なことをしていても、史跡だけは見逃さないようにします。",
  "dog": "もうすぐ旅が始まるんですね。書道セットも万全です。",
  "cat": "もうすぐ出発ね。旅先にドーミーインがあったら、大浴場の階と夜景は先に調べておきたいわ。",
  "pony": "もうすぐ出発ですね。旅の途中でも勉強できるように、参考書はちゃんと持ってきました。",
  "tiger": "旅が始まるのが待ち遠しいです。途中で見つけた郷土料理、できるだけ覚えて帰りたいですね。",
  "rabbit": "もうすぐ出発ですね！ 旅の途中で、いくつお城を見つけられるか楽しみです。"
};
  const tsv = new Set(Object.values(RESIDENT_SCHEDULES).flatMap((s) => s.entries.map((e) => e.dialogue)).filter(Boolean));
  assert.deepEqual({ ...PRELAUNCH_DIALOGUE }, expected);
  for (const id of RESIDENT_IDS) {
    const d = PRELAUNCH_DIALOGUE[id];
    assert.ok(typeof d === 'string' && d.length > 5 && d.length < 100, id);
    assert.ok(!tsv.has(d), id);
    const st = prelaunchResidentState('train', RESIDENT_INFO[id]);
    assert.equal(st.dialogue, d);
    assert.equal(st.sleeping, false);
    assert.equal(st.locked, false);
    assert.equal(st.location, PRELAUNCH_ROOMS[id]);
  }
  assert.equal(new Set(Object.values(PRELAUNCH_DIALOGUE)).size, 9);
});

/* ---------------------------------------------------------------------- */
/* 5. resident override（resolver の外側）                                   */
/* ---------------------------------------------------------------------- */
test('resident override：未登録は resolver そのもの（Phase 4E と同じ）', () => {
  reset();
  for (const v of VEHICLE_TYPES) {
    assert.equal(getJourneyResidentMode(v), 'schedule');
    for (const m of [0, 300, 510, 750, 1110, 1439]) {
      assert.equal(getJourneyAllResidentStates(m, v), getAllResidentStates(m, v));
      for (const id of RESIDENT_IDS) assert.equal(getJourneyResidentState(id, m, v), getResidentState(id, m, v));
      for (const r of RESIDENT_SCHEDULES[v].rooms) assert.deepEqual(getJourneyRoomState(r, m, v), getRoomState(r, m, v));
    }
  }
});

test('PRELAUNCH_READY（1440 分すべて）：Train に 9 人・自分の部屋・walking 0・sleeping 0・Lock 0・固定セリフ・Ship 0 人', () => {
  useMode(J('2026-12-26', 0));
  try {
    for (let m = 0; m < 1440; m++) {
      const T = getJourneyAllResidentStates(m, 'train');
      assert.equal(T.length, 9);
      for (const s of T) {
        assert.equal(s.location, PRELAUNCH_ROOMS[s.residentId]);
        assert.equal(s.sleeping, false);
        assert.equal(s.dialogue, PRELAUNCH_DIALOGUE[s.residentId]);
        assert.notEqual(s.location, MOVEMENT_LOCATIONS.train); // Corridor（walk の movement zone）へ出ない
      }
      assert.equal(T.filter((s) => s.sleeping).length, 0);
      for (const r of getJourneyAllRoomStates(m, 'train')) assert.equal(r.locked, false, `${m} ${r.roomId}`);
      assert.equal(getJourneyAllResidentStates(m, 'ship').length, 0);
      for (const r of getJourneyAllRoomStates(m, 'ship')) assert.equal(r.locked, false);
    }
    // 通常 schedule なら 01:00 に Lock している部屋がある（= override が効いている証拠）
    reset();
    assert.ok(getRoomState('Room1', 60, 'train').locked);
    useMode(J('2026-12-26', 0));
    assert.equal(getJourneyRoomState('Room1', 60, 'train').locked, false);
    // 時間帯でセリフが変わらない（同じオブジェクト）
    assert.equal(getJourneyResidentState('rin', 60, 'train'), getJourneyResidentState('rin', 1200, 'train'));
  } finally {
    reset();
  }
});

test('PRELAUNCH_EMPTY / SHIP_JOURNEY / JOURNEY_COMPLETE の Train は 0 人・部屋は空室（Lock しない）', () => {
  for (const j of [J('2026-12-23', 0), J('2027-01-01', 1358), J('2027-01-01', 2093)]) { // 【Omiya】大宮起点で +31.3 km（旧：for (const j of [J('2026-12-25', 0), J('2027-01-01', 1326), J('2027-01-01', 2062)]) {） // 【YearEnd】乗車開始を 12/24 に前倒ししたので、出発前・空（PRELAUNCH_EMPTY）の例は 12/23（旧：2026-12-25）
    useMode(j);
    try {
      for (const m of [0, 60, 300, 750, 1320, 1439]) {
        assert.equal(getJourneyAllResidentStates(m, 'train').length, 0, j.state);
        for (const r of getJourneyAllRoomStates(m, 'train')) {
          assert.equal(r.locked, false);
          assert.equal(r.occupants.length, 0);
        }
        for (const id of RESIDENT_IDS) assert.equal(getJourneyResidentState(id, m, 'train'), null);
      }
    } finally {
      reset();
    }
  }
});

test('SHIP_JOURNEY / JOURNEY_COMPLETE の Ship は通常 schedule（resolver と同一：Walk・sleeping・Lock・dialogue）、TRAIN_JOURNEY の Train も同様', () => {
  for (const [j, v] of [[J('2027-01-01', 1500), 'ship'], [J('2027-01-01', 2500), 'ship'], [J('2027-01-01', 100), 'train']]) {
    useMode(j);
    try {
      for (let m = 0; m < 1440; m += 7) {
        assert.equal(getJourneyAllResidentStates(m, v), getAllResidentStates(m, v));
        for (const r of RESIDENT_SCHEDULES[v].rooms) assert.deepEqual(getJourneyRoomState(r, m, v), getRoomState(r, m, v));
      }
      const other = v === 'ship' ? 'train' : 'ship';
      assert.equal(getJourneyAllResidentStates(600, other).length, 0); // 二重存在なし
    } finally {
      reset();
    }
  }
});

test('resident duplicate 0：全状態 × 1440 分で、住人がいる乗り物は高々 1 つ', () => {
  const dates = [['2026-12-23', 0], ['2026-12-26', 0], ['2026-12-31', 0], ['2027-01-01', 0], ['2027-01-01', 1357], ['2027-01-01', 1358], ['2027-01-01', 2092], ['2027-01-01', 2093], ['2027-01-01', 2094]]; // 【Omiya】大宮起点で +31.3 km（旧：const dates = [['2026-12-25', 0], ['2026-12-26', 0], ['2026-12-31', 0], ['2027-01-01', 0], ['2027-01-01', 1325], ['2027-01-01', 1326], ['2027-01-01', 2061], ['2） // 【YearEnd】乗車開始を 12/24 に前倒ししたので、出発前・空（PRELAUNCH_EMPTY）の例は 12/23（旧：2026-12-25）
  for (const [d, k] of dates) {
    const j = J(d, k);
    useMode(j);
    try {
      for (let m = 0; m < 1440; m += 13) {
        const t = getJourneyAllResidentStates(m, 'train').length;
        const s = getJourneyAllResidentStates(m, 'ship').length;
        assert.ok(t === 0 || s === 0, `${d} ${k} ${m}`);
        assert.equal(t + s, j.state === S.PRELAUNCH_EMPTY ? 0 : 9, `${d} ${k}`);
        if (j.residentVehicle) assert.equal(j.residentVehicle === 'train' ? t : s, 9);
      }
    } finally {
      reset();
    }
  }
});

/* ---------------------------------------------------------------------- */
/* 6. 室内（3D 無しのモック）：JourneyResidentPlacer / JourneyRoomAccess        */
/* ---------------------------------------------------------------------- */
function mockInterior(kind) {
  const placed = [];
  const characters = Object.fromEntries(
    RESIDENT_IDS.map((id) => [id, { id, roomId: `home-${id}`, homeSeat: { x: 1, y: 0, z: 1, facing: 0 }, group: { position: { x: 0, y: 0, z: 0 }, visible: true }, facing: 0, unplaced: false, schedule: null, moving: false }]),
  );
  return {
    kind,
    characters,
    placed,
    zone: { id: 'lounge' },
    zoneAt: () => ({ id: 'x' }),
    _placeResident(c, seat, zone, location) {
      placed.push([c.id, zone, location]);
      c.unplaced = !seat;
      c.group.visible = !!seat;
      c.moving = !!seat && location === MOVEMENT_LOCATIONS[kind]; // walk の patrol は movement zone の location でだけ
      if (zone) c.roomId = zone;
    },
    _onResidentsPlaced() {},
  };
}
const sleepingOf = (c) => !!c.schedule && !c.schedule.dialogue; // RoomCharacter.sleeping と同じ式

test('JourneyResidentPlacer：mode schedule は Phase 4A の ResidentPlacer と同じ置き方', () => {
  reset();
  const I = mockInterior('train');
  const P = new JourneyResidentPlacer(I);
  P.sync(true, 510);
  for (const id of RESIDENT_IDS) {
    const s = getResidentState(id, 510, 'train');
    assert.equal(I.characters[id].schedule, s);
    assert.equal(I.characters[id].roomId, LOCATION_ZONES.train[s.location]);
  }
});

test('JourneyResidentPlacer：PRELAUNCH_READY → 9 人が自分の部屋・awake・walk なし。2027-01-01 で通常 schedule へ戻る（同じ分でも置き直す）', () => {
  const I = mockInterior('train');
  const P = new JourneyResidentPlacer(I);
  useMode(J('2026-12-31', 0));
  try {
    P.sync(true, 60); // 01:00（通常なら全員 sleeping・Lock の時刻）
    for (const id of RESIDENT_IDS) {
      const c = I.characters[id];
      assert.equal(c.unplaced, false, id);
      assert.equal(c.roomId, LOCATION_ZONES.train[PRELAUNCH_ROOMS[id]], id);
      assert.equal(sleepingOf(c), false, id);
      assert.equal(c.moving, false, id);
      assert.equal(c.schedule.dialogue, PRELAUNCH_DIALOGUE[id]);
    }
    // 分が変わっても置き直さない（固定）
    I.placed.length = 0;
    for (let m = 61; m < 1440; m += 37) P.sync(false, m);
    assert.equal(I.placed.length, 0);
    // 2026-12-31 → 2027-01-01（同じ分 = 01:00）：通常 schedule（sleeping・Lock）へ
    useMode(J('2027-01-01', 0));
    I.placed.length = 0;
    P.sync(false, 1426); // 分は変わる
    assert.equal(I.placed.length, 9);
    for (const id of RESIDENT_IDS) assert.equal(I.characters[id].schedule, getResidentState(id, 1426, 'train'));
    // 同じ分のまま mode だけ変わっても置き直す
    useMode(J('2026-12-31', 0));
    I.placed.length = 0;
    P.sync(false, 1426);
    assert.equal(I.placed.length, 9);
    assert.equal(I.characters.rin.schedule.journeyOverride, S.PRELAUNCH_READY);
  } finally {
    reset();
  }
});

test('JourneyResidentPlacer：1357 → 1358（Train 9 人 → 0 人、Ship 0 人 → 9 人）・stale walking / collider / interaction なし', () => { // 【Omiya】大宮起点で +31.3 km（旧：test('JourneyResidentPlacer：1325 → 1326（Train 9 人 → 0 人、Ship 0 人 → 9 人）・stale walking / collider / interaction なし', () => {）
  const T = mockInterior('train');
  const Sh = mockInterior('ship');
  const PT = new JourneyResidentPlacer(T);
  const PS = new JourneyResidentPlacer(Sh);
  const minute = 11 * 60 + 30; // 11:30（列車は C が Corridor を歩いている時刻）
  useMode(J('2027-01-01', 1357)); // 【Omiya】大宮起点で +31.3 km（旧：useMode(J('2027-01-01', 1325));）
  try {
    PT.sync(true, minute);
    PS.sync(true, minute);
    assert.equal(Object.values(T.characters).filter((c) => !c.unplaced).length, 9);
    assert.equal(Object.values(Sh.characters).filter((c) => !c.unplaced).length, 0);
    assert.ok(T.characters.monkey.moving, 'C walks in the corridor at 11:30');
    useMode(J('2027-01-01', 1358)); // 【Omiya】大宮起点で +31.3 km（旧：useMode(J('2027-01-01', 1326));）
    PT.sync(false, minute);
    PS.sync(false, minute);
    const tPlaced = Object.values(T.characters).filter((c) => !c.unplaced);
    assert.equal(tPlaced.length, 0);
    assert.equal(Object.values(T.characters).filter((c) => c.group.visible || c.moving || c.schedule).length, 0); // model・walk・schedule（dialogue / Zzz）が残らない
    assert.equal(Object.values(Sh.characters).filter((c) => !c.unplaced).length, 9);
    for (const id of RESIDENT_IDS) assert.equal(Sh.characters[id].schedule, getResidentState(id, minute, 'ship'));
    assert.ok(PT.snapshot().every((p) => p.absent && p.journeyMode === 'absent'));
  } finally {
    reset();
  }
});

test('JourneyRoomAccess：PRELAUNCH_READY は全室 OPEN（01:00 でも）、通常 journey は Phase 3 と同じ Lock、無人は OPEN', () => {
  setScheduleTimeOverride('0100');
  try {
    const I = mockInterior('train');
    let changes = 0;
    const A = new JourneyRoomAccess(I, { onChange: () => changes++ });
    reset();
    A.refresh(true);
    const normal = Object.fromEntries(Object.values(A.rooms).map((r) => [r.roomId, r.locked]));
    assert.ok(Object.values(normal).some(Boolean)); // 01:00 は通常 Lock がある
    for (const r of Object.values(A.rooms)) assert.equal(r.locked, getRoomState(r.roomId, 60, 'train').locked);
    useMode(J('2026-12-26', 0));
    assert.equal(A.refresh(), true); // 同じ分でも mode が変わったら引き直す
    for (const r of Object.values(A.rooms)) {
      assert.equal(r.locked, false, r.roomId);
      assert.ok(r.state.occupants.length > 0);
    }
    for (const z of A.zoneIds) assert.equal(A.isLockedOut(z), false);
    useMode(J('2027-01-01', 1358)); // 列車は無人 【Omiya】大宮起点で +31.3 km（旧の数値は 1325 / 1326 / 2061 / 2062 など）
    A.refresh();
    for (const r of Object.values(A.rooms)) {
      assert.equal(r.locked, false);
      assert.equal(r.state.occupants.length, 0);
    }
    useMode(J('2027-01-01', 0)); // 通常 journey へ戻る
    A.refresh();
    for (const r of Object.values(A.rooms)) assert.equal(r.locked, normal[r.roomId]);
    assert.ok(changes >= 4);
  } finally {
    reset();
    setScheduleTimeOverride(null);
  }
});

/* ---------------------------------------------------------------------- */
/* 7. schedule source・既存 subsystem は無変更                               */
/* ---------------------------------------------------------------------- */
test('schedule source・resolver・placement・Room Lock は Phase 4E baseline のまま（md5）', () => {
  assert.equal(md5('data/residents/dht_express_resident_schedule_train_with_dynamic_lock.tsv'), '8e72946a089cd55bc56ea4ea9d7e55bd');
  assert.equal(md5('data/residents/dht_express_resident_schedule_ship_with_dynamic_lock.tsv'), '01f31f765af8c9ee7bc1df5af0924c8f');
  assert.equal(md5('js/interior/data/residentschedule.js'), 'b098a12b8006878910f38351dcd238ca');
  assert.equal(md5('js/residentschedule.js'), 'a6276544174ec62cc13fff8b5974aa1e');
  assert.equal(md5('js/interior/residentplacement.js'), '1cff931fc7c16920845b8c773d1d7ea8'); // 【Phase A】列車 Lounge の延長で席の x を +LOUNGE_BAY（差分を戻すと baseline 33572bcb… に一致することは tests/lounge_extension_phaseA.test.mjs で確認）
  assert.equal(md5('js/interior/roomaccess.js'), '07b7dbf4e47786f566aa2f85cd98c3ca');
});
