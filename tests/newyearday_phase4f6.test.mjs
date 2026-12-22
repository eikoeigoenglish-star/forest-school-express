// 【Phase 4F-6】New Year's Day Special Mode（node --test tests/newyearday_phase4f6.test.mjs）
//   2027-01-01 の TRAIN_JOURNEY だけ：9 人が列車の自分の部屋・awake・walk なし・Lock なし・元日専用セリフ。
//   2026-12-31（PRELAUNCH_READY）・2027-01-02（通常 schedule）とは混ざらない。Journey State / 距離 / 景色 / Ship は無変更。
//   three.js の室内は使わない（Phase 4F-1 の test と同じ 3D 無しのモック）。瞬きは Phase 4F-5 の test と同じく GLB を直接読む。
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { revertUX, readRevertedUX, UX_NEW_FILES } from './fixtures/ux/revert.mjs'; // 【UX】UX 5 点の行（【UX】印・begin〜end・UX_REPLACEMENTS）を先に戻してから従来どおり md5 を確かめる（期待値は変更なし）
import * as THREE from '../js/vendor/three.module.js';
import {
  NEW_YEAR_DAY, CALENDAR_MODES, NEW_YEAR_RESIDENT_MODE, NEW_YEAR_ROOMS, NEW_YEAR_DIALOGUE,
  isNewYearDay, getCalendarMode, resolveResidentModes, newYearResidentState,
} from '../js/calendarmode.js';
import {
  JOURNEY_STATES as S, PRELAUNCH_ROOMS, PRELAUNCH_DIALOGUE, deriveJourney, vehicleScenery, vehicleProgressFor, parseDateOverride,
} from '../js/journeystate.js';
import {
  RESIDENT_MODES, setJourneyResidentMode, getJourneyResidentMode, getJourneyResidentState, getJourneyAllResidentStates,
  getJourneyRoomState, getJourneyAllRoomStates,
} from '../js/journeyresidents.js';
import { getResidentState, getAllResidentStates, getRoomState, getVehicleRooms, RESIDENT_IDS, RESIDENT_INFO } from '../js/residentschedule.js';
import { HOME_ROOMS, LOCATION_ZONES } from '../js/interior/residentplacement.js';
import { MOVEMENT_LOCATIONS } from '../js/interior/residentmovement.js';
import { JourneyResidentPlacer, JourneyRoomAccess } from '../js/interior/journeyinterior.js';
import { setScheduleTimeOverride } from '../js/scheduleclock.js';
import { RESIDENT_SCHEDULES } from '../js/interior/data/residentschedule.js';
import { SleepVisual, findEyeMorphs, isScheduleSleeping } from '../js/interior/sleepvisual.js';
import { ProceduralBlink, EyeRestGuard, openEyesAtLoad } from '../js/interior/blinkcontroller.js';
import { roomZoneId } from '../js/interior/roomaccess.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const md5 = (p) => createHash('md5').update(readRevertedUX(root + p)).digest('hex'); // 【UX】

/** main.js の applyJourney と同じ結線：Journey State → calendar override → resident mode */
const useDate = (date, km = 0) => {
  const j = deriveJourney({ date, distance: km });
  const cal = resolveResidentModes(j);
  setJourneyResidentMode((v) => cal.residentMode[v]);
  return { j, cal };
};
const reset = () => setJourneyResidentMode(null);
const TIMES = [['00:00', 0], ['06:00', 360], ['12:00', 720], ['18:00', 1080], ['23:59', 1439]];
const CODE = Object.fromEntries(RESIDENT_IDS.map((id) => [RESIDENT_INFO[id].code, id]));
const WALKERS = ['C', 'S', 'H', 'Y', 'A', 'Sy', 'M'].map((c) => CODE[c]);

/* ---------------------------------------------------------------------- */
/* 1. 判定（日付・Journey State）                                            */
/* ---------------------------------------------------------------------- */
test('date boundary：2026-12-31 → false・2027-01-01 → true・2027-01-02 → false（定数 NEW_YEAR_DAY）', () => {
  assert.equal(NEW_YEAR_DAY, '2027-01-01');
  assert.equal(isNewYearDay('2026-12-31'), false);
  assert.equal(isNewYearDay('2027-01-01'), true);
  assert.equal(isNewYearDay('2027-01-02'), false);
  assert.equal(isNewYearDay('2027/1/1'), true);
  assert.equal(isNewYearDay('2028-01-01'), false, '翌年の元日は対象外（2027-01-01 だけ）');
  assert.equal(isNewYearDay(null), false);
  assert.equal(isNewYearDay('abc'), false);
  const cal = (date, km = 0) => resolveResidentModes(deriveJourney({ date, distance: km }));
  assert.equal(cal('2026-12-31').newYearDaySpecial, false);
  assert.equal(cal('2027-01-01').newYearDaySpecial, true);
  assert.equal(cal('2027-01-01').calendarMode, CALENDAR_MODES.NEW_YEAR_DAY);
  assert.equal(cal('2027-01-02').newYearDaySpecial, false);
  assert.equal(cal('2027-01-02').calendarMode, CALENDAR_MODES.NONE);
  // 実在しない／不明な日付は PRELAUNCH_EMPTY のまま（calendar は NONE）
  assert.equal(cal(null).calendarMode, CALENDAR_MODES.NONE);
  assert.equal(resolveResidentModes(null).calendarMode, CALENDAR_MODES.NONE);
  // ?date=2027-01-01 は既存の parser で読める（新しい query parameter は無い）
  const q = parseDateOverride('?date=2027-01-01');
  assert.ok(q.valid);
  assert.equal(cal(q.date, 0).newYearDaySpecial, true);
});

test('Journey State と分離：TRAIN_JOURNEY（d <= 1357）だけ有効。2027-01-01 でも SHIP_JOURNEY / JOURNEY_COMPLETE は既存どおり', () => { // 【Omiya】大宮起点で +31.3 km（旧：test('Journey State と分離：TRAIN_JOURNEY（d <= 1325）だけ有効。2027-01-01 でも SHIP_JOURNEY / JOURNEY_COMPLETE は既存どおり', () => {）
  for (const km of [0, 1, 500, 1356, 1357, 1357.5 - 0.5]) { // 【Omiya】大宮起点で +31.3 km（旧：for (const km of [0, 1, 500, 1324, 1325, 1325.5 - 0.5]) {）
    const { j, cal } = useDate('2027-01-01', km);
    assert.equal(j.state, S.TRAIN_JOURNEY);
    assert.equal(cal.newYearDaySpecial, true, `km ${km}`);
    assert.deepEqual({ ...cal.residentMode }, { train: NEW_YEAR_RESIDENT_MODE, ship: 'absent' });
    assert.deepEqual({ ...j.residentMode }, { train: 'schedule', ship: 'absent' }, 'Journey State の residentMode は変えない');
  }
  try {
    for (const [km, st] of [[1357.5, S.SHIP_JOURNEY], [1358, S.SHIP_JOURNEY], [2092, S.SHIP_JOURNEY], [2093, S.JOURNEY_COMPLETE], [5000, S.JOURNEY_COMPLETE]]) { // 【Omiya】大宮起点で +31.3 km（旧：for (const [km, st] of [[1325.5, S.SHIP_JOURNEY], [1326, S.SHIP_JOURNEY], [2061, S.SHIP_JOURNEY], [2062, S.JOURNEY_COMPLETE], [5000, S.JOURNEY_COMPLETE]]) {）
      const { j, cal } = useDate('2027-01-01', km);
      assert.equal(j.state, st);
      assert.equal(cal.newYearDaySpecial, false, `km ${km}`);
      assert.deepEqual({ ...cal.residentMode }, { ...j.residentMode }, `km ${km}：resident mode は Journey State のまま`);
      assert.equal(getJourneyAllResidentStates(60, 'train').length, 0, 'Train は無人のまま');
      for (const id of RESIDENT_IDS) assert.equal(getJourneyResidentState(id, 60, 'ship'), getResidentState(id, 60, 'ship'), 'Ship は通常 schedule');
    }
    // PRELAUNCH は calendar の影響を受けない（【YearEnd】年末イベントの日 12/25・12/31 を除く。旧：['2026-12-25', '2026-12-26', '2026-12-31']。12/25・12/31 は yearend_phase で確認）
    for (const d of ['2026-12-23', '2026-12-24', '2026-12-26', '2026-12-30']) {
      const { j, cal } = useDate(d, 0);
      assert.equal(cal.newYearDaySpecial, false);
      assert.deepEqual({ ...cal.residentMode }, { ...j.residentMode });
    }
  } finally {
    reset();
  }
  assert.ok(RESIDENT_MODES.includes('newyear'));
  assert.deepEqual(Object.values(S).sort(), ['JOURNEY_COMPLETE', 'PRELAUNCH_EMPTY', 'PRELAUNCH_READY', 'SHIP_JOURNEY', 'TRAIN_JOURNEY'], 'Journey State は 5 つのまま');
});

test('distance / scenery / Ship button は calendar override で変わらない（deriveJourney の結果は 2027-01-02 の同じ km と同じ）', () => {
  for (const km of [0, 12.5, 700, 1357]) { // 【Omiya】大宮起点で +31.3 km（旧：for (const km of [0, 12.5, 700, 1325]) {）
    const a = deriveJourney({ date: '2027-01-01', distance: km });
    const b = deriveJourney({ date: '2027-01-02', distance: km });
    const before = JSON.stringify(a);
    resolveResidentModes(a); // j を書き換えない
    assert.equal(JSON.stringify(a), before);
    const strip = (j) => ({ ...j, date: null });
    assert.deepEqual(strip(a), strip(b), `km ${km}`);
    assert.equal(a.effectiveDistance, km, 'PRELAUNCH のように 0 にしない');
    assert.equal(a.trainSceneryMoving, true, '景色は流れる（scenery freeze しない）');
    assert.equal(a.shipAvailable, false, 'd <= 1357：Ship button hidden'); // 【Omiya】大宮起点で +31.3 km（旧：assert.equal(a.shipAvailable, false, 'd <= 1325：Ship button hidden');）
    assert.deepEqual(vehicleScenery(a, 'train', km / 2), vehicleScenery(b, 'train', km / 2));
    const p = { previousKm: km / 2, currentKm: km };
    assert.equal(vehicleProgressFor(a, p), p, '列車の位置（昨日 → 今日）はそのまま');
  }
  assert.equal(deriveJourney({ date: '2027-01-01', distance: 1358 }).shipAvailable, true, 'd >= 1358：Ship button visible'); // 【Omiya】大宮起点で +31.3 km（旧：assert.equal(deriveJourney({ date: '2027-01-01', distance: 1326 }).shipAvailable, true, 'd >= 1326：Ship button visible');）
});

test('2027-01-01 の判定は calendarmode.js 1 か所だけ（他の js に日付リテラルを書かない。journeystate の departureDate は既存）', () => {
  const files = [];
  const walk = (dir) => {
    for (const e of readdirSync(root + dir, { withFileTypes: true })) {
      if (e.isDirectory()) { if (e.name !== 'vendor') walk(`${dir}/${e.name}`); } else if (e.name.endsWith('.js')) files.push(`${dir}/${e.name}`);
    }
  };
  walk('js');
  const hits = [];
  for (const f of files) {
    const code = readFileSync(root + f, 'utf8').split('\n').filter((l) => !/^\s*(\*|\/\/|\/\*)/.test(l)).map((l) => l.replace(/\/\/.*$/, ''));
    for (const l of code) if (/['"`]2027-01-01['"`]/.test(l)) hits.push(`${f}: ${l.trim()}`);
  }
  assert.deepEqual(hits.map((h) => h.split(':')[0]).sort(), ['js/calendarmode.js', 'js/journeystate.js']);
  assert.ok(hits.some((h) => h.includes('NEW_YEAR_DAY =')));
  assert.ok(hits.some((h) => h.includes('departureDate')));
});

/* ---------------------------------------------------------------------- */
/* 2. 住人 state（配置・awake・walk・Lock・セリフ）                            */
/* ---------------------------------------------------------------------- */
test('placement：Rin → Room1 / C・S・H・Y → Room2 / A・D・Sy・M → Room3（= 列車の HOME_ROOMS・PRELAUNCH と同じ）', () => {
  const want = { Rin: 'Room1', C: 'Room2', S: 'Room2', H: 'Room2', Y: 'Room2', A: 'Room3', D: 'Room3', Sy: 'Room3', M: 'Room3' };
  assert.equal(RESIDENT_INFO.rin.code, 'Rin');
  for (const [code, room] of Object.entries(want)) assert.equal(NEW_YEAR_ROOMS[CODE[code]], room, code);
  assert.deepEqual({ ...NEW_YEAR_ROOMS }, { ...PRELAUNCH_ROOMS });
  for (const id of RESIDENT_IDS) assert.equal(NEW_YEAR_ROOMS[id], HOME_ROOMS.train[id], id);
  useDate('2027-01-01', 100);
  try {
    for (const [code, room] of Object.entries(want)) assert.equal(getJourneyResidentState(CODE[code], 720, 'train').location, room, code);
  } finally {
    reset();
  }
});

test('all-day（00:00 / 06:00 / 12:00 / 18:00 / 23:59 と 1440 分すべて）：部屋は変わらない・awake・walk しない・Lock しない・同じセリフ', () => {
  useDate('2027-01-01', 300);
  try {
    assert.equal(getJourneyResidentMode('train'), 'newyear');
    assert.equal(getJourneyResidentMode('ship'), 'absent');
    const ref = Object.fromEntries(RESIDENT_IDS.map((id) => [id, getJourneyResidentState(id, 0, 'train')]));
    for (const [label, m] of TIMES) {
      for (const id of RESIDENT_IDS) {
        const s = getJourneyResidentState(id, m, 'train');
        assert.equal(s, ref[id], `${label} ${id}：同じ凍結 state（毎分作り直さない）`);
        assert.equal(s.location, NEW_YEAR_ROOMS[id]);
      }
    }
    let walking = 0, sleeping = 0, locked = 0;
    for (let m = 0; m < 1440; m++) {
      const all = getJourneyAllResidentStates(m, 'train');
      assert.equal(all.length, 9);
      for (const s of all) {
        if (s.location === MOVEMENT_LOCATIONS.train) walking++;
        if (s.sleeping) sleeping++;
        if (s.locked) locked++;
        assert.equal(s.location, NEW_YEAR_ROOMS[s.residentId]);
        assert.equal(s.dialogue, NEW_YEAR_DIALOGUE[s.residentId]);
      }
      for (const r of getJourneyAllRoomStates(m, 'train')) {
        assert.equal(r.locked, false, `${m} ${r.roomId}`);
        assert.ok(r.occupants.length > 0);
      }
      assert.equal(getJourneyAllResidentStates(m, 'ship').length, 0);
    }
    assert.deepEqual({ walking, sleeping, locked }, { walking: 0, sleeping: 0, locked: 0 });
  } finally {
    reset();
  }
});

test('awake：9 人全員 sleeping = false（通常なら全員寝ている 01:00 でも）', () => {
  // 【FullVoiceV5】v5 の 01:00 は C が深夜のラウンジ・Sy は夜行性で起きている → 前提は「ほぼ全員」= 7 人以上（旧：8 人以上）。04:30 は 8 人
  assert.ok(RESIDENT_IDS.filter((id) => getResidentState(id, 60, 'train').sleeping).length >= 7, '前提：通常 schedule の 01:00 はほぼ全員 sleeping');
  assert.ok(RESIDENT_IDS.filter((id) => getResidentState(id, 290, 'train').sleeping).length >= 8); // 【UATFix】04:30–04:45 はリンさんが夜中のラウンジ → 04:50 で確認（旧：270）
  useDate('2027-01-01', 0);
  try {
    for (const id of RESIDENT_IDS) {
      const s = getJourneyResidentState(id, 60, 'train');
      assert.equal(s.sleeping, false, id);
      assert.equal(isScheduleSleeping(s), false, id);
    }
  } finally {
    reset();
  }
});

test('dialogue：CSV で確定した元日専用セリフ 9 人分。通常 TSV・PRELAUNCH とは別、12-31 / 01-02 では返らない', () => {
  const expected = {
  "rin": "あけましておめでとうございます。今年もお淑やかな人であり続けたいですね。",
  "monkey": "あけましておめでとう！ 今年も⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️先生にいっぱいくっついて、いっぱい困らせるからね！",
  "squirrel": "あけましておめでとうございます。リン師匠は今年も⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️であり続けると思います。",
  "duck": "あけましておめでとうございます。今年もリン先生の⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️史料が増えそうですね。",
  "dog": "書き初めしました。「脱淑入変」です。リン師匠みたいに⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️にならねばですね。",
  "cat": "あけましておめでとう。元日から旅立ちなんて悪くないわね。今年もいい景色と、いいサウナに出会いたいわ。",
  "pony": "あけましておめでとうございます。今年も何か一つ、新しい資格に挑戦したいですね。",
  "tiger": "あけましておめでとうございます。今年は旅先の料理をたくさん覚えて、みんなに作ってみたいです。",
  "rabbit": "あけましておめでとうございます！ 今年もたくさん走って、たくさんお城を見たいです。"
};
  assert.deepEqual({ ...NEW_YEAR_DIALOGUE }, expected);
  assert.deepEqual(Object.keys(NEW_YEAR_DIALOGUE).sort(), [...RESIDENT_IDS].sort());
  const lines = Object.values(NEW_YEAR_DIALOGUE);
  assert.equal(lines.length, 9);
  assert.equal(new Set(lines).size, 9, '全員違う文');
  for (const [id, d] of Object.entries(NEW_YEAR_DIALOGUE)) {
    assert.equal(typeof d, 'string', id);
    assert.ok(d.length > 0 && d.length <= 100, `${id}：短い台詞 (${d.length})`);
    assert.notEqual(d, PRELAUNCH_DIALOGUE[id]);
  }
  const tsv = new Set(Object.values(RESIDENT_SCHEDULES).flatMap((v) => v.entries.map((e) => e.dialogue)));
  for (const d of lines) assert.ok(!tsv.has(d), 'TSV の通常セリフと重ならない');
  // 1 人 1 種類：時刻・呼び出し回数で変わらない（random なし）
  useDate('2027-01-01', 0);
  try {
    for (const id of RESIDENT_IDS) {
      const seen = new Set();
      for (let m = 0; m < 1440; m += 7) seen.add(getJourneyResidentState(id, m, 'train').dialogue);
      assert.deepEqual([...seen], [NEW_YEAR_DIALOGUE[id]], id);
    }
    useDate('2026-12-31', 0);
    for (const id of RESIDENT_IDS) assert.equal(getJourneyResidentState(id, 719, 'train').dialogue, PRELAUNCH_DIALOGUE[id], `12-31 ${id}`); // 【YearEnd】12/31 は 12:00 から大晦日の限定セリフなので、その直前の 11:59 で（旧：720 分）
    for (const id of RESIDENT_IDS) for (const m of [720, 1260, 1439]) assert.ok(!lines.includes(getJourneyResidentState(id, m, 'train').dialogue), `12-31 ${id} ${m}：元日のセリフは返らない`); // 【YearEnd】
    useDate('2027-01-02', 0);
    for (let m = 0; m < 1440; m += 11) {
      for (const id of RESIDENT_IDS) assert.ok(!lines.includes(getJourneyResidentState(id, m, 'train').dialogue), `01-02 ${id} ${m}`);
    }
  } finally {
    reset();
  }
  // state の形は schedule の state と同じ（RoomCharacter / debug が読む field）
  const s = newYearResidentState('train', RESIDENT_INFO.rin);
  for (const k of ['vehicle', 'residentId', 'code', 'displayName', 'location', 'locked', 'sleeping', 'dialogue', 'note', 'startMinutes', 'endMinutes', 'span', 'row']) assert.ok(k in s, k);
  assert.ok(Object.isFrozen(s));
});

test('PRELAUNCH_READY（12-26〜12-31）は無変更：同じ部屋・awake だが PRELAUNCH のセリフ・mode prelaunch', () => {
  try {
    for (const d of ['2026-12-24', '2026-12-26', '2026-12-30', '2026-12-31']) { // 【YearEnd】+ 12/24（乗車開始）・12/30（旧：['2026-12-26', '2026-12-31']）
      useDate(d, 0);
      assert.equal(getJourneyResidentMode('train'), d === '2026-12-31' ? 'yearend' : 'prelaunch'); // 【YearEnd】12/31 は mode 'yearend'（12:00 までは出発前の state のまま：下の 300 分で確認）（旧：'prelaunch'）
      for (const id of RESIDENT_IDS) {
        const s = getJourneyResidentState(id, 300, 'train');
        assert.equal(s.dialogue, PRELAUNCH_DIALOGUE[id]);
        assert.equal(s.journeyOverride, S.PRELAUNCH_READY);
        assert.equal(s.calendarOverride, undefined);
      }
    }
  } finally {
    reset();
  }
});

test('2027-01-02 regression：1440 分すべて resident placement / walking / sleeping / Lock / dialogue が通常 resolver と一致', () => {
  useDate('2027-01-02', 400);
  try {
    assert.equal(getJourneyResidentMode('train'), 'schedule');
    let walking = 0, sleeping = 0, locked = 0;
    for (let m = 0; m < 1440; m++) {
      assert.equal(getJourneyAllResidentStates(m, 'train'), getAllResidentStates(m, 'train'));
      for (const id of RESIDENT_IDS) assert.equal(getJourneyResidentState(id, m, 'train'), getResidentState(id, m, 'train'));
      for (const r of getVehicleRooms('train')) {
        assert.deepEqual(getJourneyRoomState(r, m, 'train'), getRoomState(r, m, 'train'));
        if (getRoomState(r, m, 'train').locked) locked++;
      }
      for (const s of getAllResidentStates(m, 'train')) {
        if (s.location === MOVEMENT_LOCATIONS.train) walking++;
        if (s.sleeping) sleeping++;
      }
    }
    assert.ok(walking > 0 && sleeping > 0 && locked > 0, '通常 schedule の walk / sleep / Lock が戻る');
  } finally {
    reset();
  }
});

/* ---------------------------------------------------------------------- */
/* 3. 室内（3D 無しのモック）：配置・walk・Room Lock / Door / Warp・日付切替      */
/* ---------------------------------------------------------------------- */
function mockInterior(kind) {
  const placed = [];
  const characters = Object.fromEntries(RESIDENT_IDS.map((id) => {
    const sv = new SleepVisual({ visible: false, position: { set() {} }, scale: { set() {} }, material: { opacity: 1 } }, 0.5);
    const mesh = { morphTargetDictionary: { blink: 0, blink_L: 1, blink_R: 2 }, morphTargetInfluences: [0, 0, 0], children: [] };
    sv.bindModel(findEyeMorphs({ children: [mesh] })); // Phase 4E / 4F-3 の test と同じ偽物の顔（目を閉じられる）
    return [id, {
      id, sv, roomId: `home-${id}`, homeSeat: { x: 1, y: 0, z: 1, facing: 0 }, group: { position: { x: 0, y: 0, z: 0 }, visible: true }, facing: 0, unplaced: false, moving: false,
      _s: null,
      get schedule() { return this._s; },
      set schedule(s) { this._s = s; this.sv.setSleeping(isScheduleSleeping(s)); }, // RoomCharacter の setter と同じ
      get lines() { const d = this._s?.dialogue; return typeof d === 'string' && d.length ? [d] : []; },
      get sleeping() { return !!this._s && !this.lines.length; },
      get zzzShown() { return this.sv.indicator.visible && this.group.visible; },
    }];
  }));
  return {
    kind, characters, placed,
    zone: { id: 'lounge' },
    zoneAt: () => ({ id: 'x' }),
    _placeResident(c, seat, zone, location) {
      placed.push([c.id, zone, location]);
      c.unplaced = !seat;
      c.group.visible = !!seat;
      c.moving = !!seat && location === MOVEMENT_LOCATIONS[kind]; // walk の patrol は movement zone の location でだけ（residentmovement.onPlaced）
      if (zone) c.roomId = zone;
    },
    _onResidentsPlaced() {},
  };
}
const doorBlocked = (acc, z) => !!acc.doorRoomZone(`${z}-door`) && acc.isLockedOut(z);

test('室内：元日は全 walker（C・S・H・Y・A・Sy・M）と D が歩かない・自分の部屋・目は開いて Zzz なし（どの時刻でも）', () => {
  // 前提：通常 schedule では 1 日のどこかで walker 7 人それぞれが Corridor を歩く
  for (const id of WALKERS) assert.ok(RESIDENT_SCHEDULES.train.entries.some((e) => e.id === id && e.location === MOVEMENT_LOCATIONS.train), id);
  const I = mockInterior('train');
  const P = new JourneyResidentPlacer(I);
  useDate('2027-01-01', 10);
  try {
    for (const [label, m] of [...TIMES, ['01:00', 60], ['11:30', 690]]) {
      P.sync(true, m);
      for (const id of RESIDENT_IDS) {
        const c = I.characters[id];
        assert.equal(c.unplaced, false, `${label} ${id}`);
        assert.equal(c.roomId, LOCATION_ZONES.train[HOME_ROOMS.train[id]], `${label} ${id} room`);
        assert.equal(c.moving, false, `${label} ${id} walking`);
        assert.equal(c.sleeping, false, `${label} ${id} sleeping`);
        assert.equal(c.sv.eyesClosed, false, `${label} ${id} eyes`);
        assert.equal(c.zzzShown, false, `${label} ${id} Zzz`);
        assert.equal(c.sv.blinkAllowed, true, `${label} ${id} blink`);
        assert.deepEqual(c.lines, [NEW_YEAR_DIALOGUE[id]], `${label} ${id} dialogue`);
      }
    }
    // 分が変わっても置き直さない（固定。毎分の rebuild なし）
    I.placed.length = 0;
    for (let m = 0; m < 1440; m += 13) P.sync(false, m);
    assert.equal(I.placed.length, 0);
    assert.ok(P.snapshot().every((p) => p.journeyMode === 'newyear'));
  } finally {
    reset();
  }
});

test('Room Lock / Door / Warp：元日は Room1・Room2・Room3 とも OPEN（01:00 でも）。Room Lock のロジックは resolver の式のまま', () => {
  setScheduleTimeOverride('0100');
  try {
    const I = mockInterior('train');
    const A = new JourneyRoomAccess(I);
    useDate('2027-01-02', 0);
    A.refresh(true);
    const normalLocked = A.zoneIds.filter((z) => A.isLocked(z));
    assert.ok(normalLocked.length > 0, '前提：通常の 01:00 は Lock がある');
    useDate('2027-01-01', 0);
    assert.equal(A.refresh(), true, '同じ分でも mode が変わったら引き直す');
    assert.deepEqual(A.zoneIds, ['room1', 'room2', 'room3']);
    for (const z of A.zoneIds) {
      assert.equal(A.isLocked(z), false, z);
      assert.equal(A.isLockedOut(z), false, z);
      assert.equal(doorBlocked(A, z), false, `${z} door`);
      assert.equal(A.rooms[z].state.journeyMode, 'newyear');
    }
    for (const s of A.snapshot(new Set(['corridor']))) {
      assert.notEqual(s.door, 'blocked', s.zoneId);
      assert.notEqual(s.warp, 'disabled', s.zoneId);
    }
    for (let m = 0; m < 1440; m += 5) for (const r of getVehicleRooms('train')) assert.equal(getJourneyRoomState(r, m, 'train').locked, false);
    useDate('2027-01-02', 0);
    A.refresh();
    assert.deepEqual(A.zoneIds.filter((z) => A.isLocked(z)), normalLocked, '01-02 は通常の Lock に戻る');
    for (const z of A.zoneIds) assert.equal(A.isLocked(z), getRoomState(`Room${z.slice(4)}`, 60, 'train').locked);
    assert.equal(roomZoneId('Room3'), 'room3');
  } finally {
    reset();
    setScheduleTimeOverride(null);
  }
});

test('日付切替（reload なし）：2026-12-31 → 2027-01-01 → 2027-01-02 → 2027-01-01 → 1358 km。同じ分でも置き直し・stale state なし', () => { // 【Omiya】大宮起点で +31.3 km（旧：test('日付切替（reload なし）：2026-12-31 → 2027-01-01 → 2027-01-02 → 2027-01-01 → 1326 km。同じ分でも置き直し・stale state なし', () => {）
  const I = mockInterior('train');
  const P = new JourneyResidentPlacer(I);
  const m = 11 * 60 + 30; // 11:30（通常 schedule では C が Corridor を歩いている）
  try {
    useDate('2026-12-31', 0);
    P.sync(true, m);
    for (const id of RESIDENT_IDS) assert.equal(I.characters[id].schedule.dialogue, PRELAUNCH_DIALOGUE[id]);
    // → 元日（同じ分）
    useDate('2027-01-01', 0);
    I.placed.length = 0;
    P.sync(false, m);
    assert.equal(I.placed.length, 9);
    for (const id of RESIDENT_IDS) {
      const c = I.characters[id];
      assert.equal(c.schedule.dialogue, NEW_YEAR_DIALOGUE[id]);
      assert.equal(c.roomId, LOCATION_ZONES.train[HOME_ROOMS.train[id]]);
      assert.equal(c.moving, false);
    }
    // → 1 月 2 日（同じ分）：通常 schedule（C は歩く）
    useDate('2027-01-02', 0);
    I.placed.length = 0;
    P.sync(false, m);
    assert.equal(I.placed.length, 9);
    for (const id of RESIDENT_IDS) {
      const c = I.characters[id];
      const s = getResidentState(id, m, 'train');
      assert.equal(c.schedule, s, id);
      assert.equal(c.roomId, LOCATION_ZONES.train[s.location], id);
      assert.equal(c.moving, s.location === MOVEMENT_LOCATIONS.train, id);
      assert.ok(!Object.values(NEW_YEAR_DIALOGUE).includes(c.schedule.dialogue), '元日のセリフが残らない');
    }
    assert.ok(I.characters.monkey.moving, 'C は通常どおり歩く');
    // → 1 月 2 日の深夜：sleeping・Zzz が通常どおり出る（Sleep Polish 通常日 regression）
    P.sync(false, 60);
    for (const id of RESIDENT_IDS) {
      const want = getResidentState(id, 60, 'train').sleeping;
      assert.equal(I.characters[id].sv.eyesClosed, want, `01-02 01:00 ${id}`);
      assert.equal(I.characters[id].zzzShown, want, `01-02 01:00 ${id} Zzz`);
    }
    // → 元日へ戻す（寝ている状態から）：目が開き・Zzz が消える
    useDate('2027-01-01', 0);
    P.sync(false, 60);
    for (const c of Object.values(I.characters)) {
      assert.equal(c.sv.eyesClosed, false);
      assert.equal(c.zzzShown, false);
    }
    // → 元日のまま 1358 km（debug の異常距離）：SHIP_JOURNEY の既存挙動 = Train は無人 【Omiya】大宮起点で +31.3 km（旧の数値は 1325 / 1326 / 2061 / 2062 など）
    useDate('2027-01-01', 1358); // 【Omiya】大宮起点で +31.3 km（旧：useDate('2027-01-01', 1326);）
    P.sync(false, 60);
    assert.equal(Object.values(I.characters).filter((c) => !c.unplaced || c.schedule || c.moving).length, 0);
  } finally {
    reset();
  }
});

/* ---------------------------------------------------------------------- */
/* 4. 瞬き（Phase 4F-5 の A・Y・リンさん）：元日は awake → 通常の瞬き              */
/* ---------------------------------------------------------------------- */
function readGlb(rel) {
  const b = readFileSync(root + rel);
  let off = 12, json = null, bin = null;
  while (off < b.length) {
    const len = b.readUInt32LE(off), type = b.readUInt32LE(off + 4);
    off += 8;
    if (type === 0x4e4f534a) json = JSON.parse(b.subarray(off, off + len).toString('utf8'));
    else if (type === 0x004e4942) bin = b.subarray(off, off + len);
    off += len;
  }
  const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
  const acc = (i) => {
    const a = json.accessors[i], bv = json.bufferViews[a.bufferView];
    const n = a.count * comps[a.type];
    const start = (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const out = new Float32Array(n);
    for (let k = 0; k < n; k++) out[k] = bin.readFloatLE(start + k * 4);
    return out;
  };
  return { json, acc };
}
function meshFromGlb(g, i, name) {
  const m = g.json.meshes[i];
  const names = m.extras.targetNames;
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
  mesh.name = name;
  mesh.morphTargetDictionary = Object.fromEntries(names.map((n, k) => [n, k]));
  mesh.morphTargetInfluences = names.map((_, k) => m.weights?.[k] ?? 0);
  return mesh;
}
function weightClip(g, clipName, nodeName) {
  const a = g.json.animations.find((x) => x.name === clipName);
  const tracks = a.channels.filter((c) => c.target.path === 'weights').map((c) => {
    const s = a.samplers[c.sampler];
    return new THREE.NumberKeyframeTrack(`${nodeName}.morphTargetInfluences`, Array.from(g.acc(s.input)), Array.from(g.acc(s.output)));
  });
  return new THREE.AnimationClip(clipName, -1, tracks);
}
const fixedRng = () => 0.5;
/** A（characters.js と同じ：openEyesAtLoad → mixer → idle・blink clip・EyeRestGuard） */
function catRig() {
  const g = readGlb('models/characters/hachiware_cat.glb');
  const mesh = meshFromGlb(g, 0, 'CatBody');
  const scene = new THREE.Group();
  scene.add(mesh);
  openEyesAtLoad(scene);
  const mixer = new THREE.AnimationMixer(scene);
  const idle = mixer.clipAction(weightClip(g, 'idle', 'CatBody'));
  const blink = mixer.clipAction(weightClip(g, 'blink', 'CatBody'));
  blink.setLoop(THREE.LoopOnce, 1);
  idle.play();
  mixer.update(0.05);
  const sv = new SleepVisual(null, 0.5);
  sv.bindModel(findEyeMorphs(scene), { blink });
  const guard = new EyeRestGuard(sv, { idle }, blink);
  const inf = mesh.morphTargetInfluences;
  return { sv, mixer, guard, blink, eye: () => Math.max(inf[0], Math.min(inf[1], inf[2])) };
}
function procRig(rel, pick) {
  const g = readGlb(rel);
  const scene = new THREE.Group();
  const meshes = g.json.meshes.map((m, i) => [i, m]).filter(([, m]) => pick(m)).map(([i, m]) => { const x = meshFromGlb(g, i, m.name); scene.add(x); return x; });
  const sv = new SleepVisual(null, 0.5);
  sv.bindModel(findEyeMorphs(scene));
  const proc = new ProceduralBlink(sv.morphs, { rng: fixedRng });
  const key = (m) => m.morphTargetDictionary.blink ?? m.morphTargetDictionary.Blink;
  return { sv, proc, eye: () => Math.min(...meshes.map((m) => m.morphTargetInfluences[key(m)])) };
}

test('blink regression（A・Y・リンさん）：元日 01:00（通常なら sleeping）でも awake → 開眼が通常・数秒おきに瞬き', () => {
  const rigs = {
    cat: catRig(),
    dog: procRig('models/characters/dog.glb', (m) => m.extras?.targetNames?.includes('Blink')),
    rin: procRig('models/characters/rin.glb', (m) => m.extras?.targetNames?.includes('blink')),
  };
  assert.equal(RESIDENT_INFO.cat.code, 'A');
  assert.equal(RESIDENT_INFO.dog.code, 'Y');
  useDate('2027-01-01', 0);
  try {
    for (const [id, r] of Object.entries(rigs)) {
      // 置き場所の state を RoomCharacter の setter と同じ経路で入れる（通常 schedule の 01:00 は sleeping）
      assert.equal(getResidentState(id, 60, 'train').sleeping, true, `前提 ${id}`);
      r.sv.setSleeping(isScheduleSleeping(getJourneyResidentState(id, 60, 'train')));
      assert.equal(r.sv.on, false, id);
      assert.equal(r.sv.blinkAllowed, true, id);
      let openF = 0, closedF = 0, blinks = 0, wasClosed = false;
      const dt = 1 / 60;
      for (let i = 0; i < 60 * 20; i++) {
        if (id === 'cat' && i % 270 === 90) r.blink.reset().play(); // characters.js の blink clip（数秒おき）
        r.mixer?.update(dt);
        r.proc?.update(dt, r.sv.blinkAllowed);
        r.guard?.update();
        r.sv.afterMixer();
        const e = r.eye();
        assert.ok(Number.isFinite(e), `${id} NaN / Infinity`);
        if (e <= 0.05) openF++;
        if (e >= 0.9) { closedF++; if (!wasClosed) blinks++; wasClosed = true; } else wasClosed = false;
      }
      assert.ok(openF / 1200 > 0.85, `${id}：大半は開眼 ${openF}/1200`);
      assert.ok(blinks >= 3, `${id}：瞬きが起こる (${blinks})`);
      assert.ok(r.eye() <= 0.05 || blinks > 0, `${id}：閉眼固定ではない`);
    }
  } finally {
    reset();
  }
});

/* ---------------------------------------------------------------------- */
/* 5. scope 外は無変更                                                       */
/* ---------------------------------------------------------------------- */
test('無変更：Journey State・schedule・resolver・placement・Room Lock・movement・sleep visual・blink・water（md5）', () => {
  assert.equal(md5('js/journeystate.js'), 'f66b68af9d092b004cb4a395ae2de2e8');
  assert.equal(md5('js/residentschedule.js'), 'a6276544174ec62cc13fff8b5974aa1e');
  assert.equal(md5('js/interior/data/residentschedule.js'), 'b098a12b8006878910f38351dcd238ca');
  assert.equal(md5('js/interior/residentplacement.js'), '1cff931fc7c16920845b8c773d1d7ea8'); // 【Phase A】列車 Lounge の延長で席の x を +LOUNGE_BAY（差分を戻すと baseline 33572bcb… に一致することは tests/lounge_extension_phaseA.test.mjs で確認）
  assert.equal(md5('js/interior/roomaccess.js'), '07b7dbf4e47786f566aa2f85cd98c3ca');
  assert.equal(md5('js/interior/residentmovement.js'), '6fd4bf937c397b5f44402fd11b16b605');
  assert.equal(md5('js/interior/sleepvisual.js'), '1ae84229f6c060ae421685fd7a7bd964');
  assert.equal(md5('js/interior/blinkcontroller.js'), '4a50b2a619bc083645dfa1adb9221f4d');
  assert.equal(md5('data/water.json'), '65bbe2d43524266698922cb624e71690'); // 【MapSeto】瀬戸内 4 河川（高梁川・旭川・吉井川・太田川＋旧太田川）を追加。旧値 237de1290dce5cb3dc78e9f6f157911e
});
