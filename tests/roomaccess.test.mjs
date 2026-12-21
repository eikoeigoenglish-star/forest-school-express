// Phase 3: Room Lock → Door / Warp / Zone の論理検証（RoomAccess は three.js に依存しないので Node で全分を回せる）
// 実行：node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { RoomAccess, deriveRoomAccess, roomZoneId, zoneRoomId, lockReason } from '../js/interior/roomaccess.js';
import { getRoomState, getVehicleRooms } from '../js/residentschedule.js';
import { setScheduleTimeOverride, getScheduleTime, parseHHMM } from '../js/scheduleclock.js';

const VEH = ['train', 'ship'];
const PUBLIC = ['viewroom', 'vrbalc', 'corridor', 'lounge', 'aft'];
const stub = (kind, zoneId = 'lounge') => ({ kind, zone: { id: zoneId } });
const at = (hhmm) => { assert.ok(setScheduleTimeOverride(hhmm)); };

/** 室内（train.js）と同じ判定：扉 = 外から開けられるか / Warp = メニュー項目が押せるか */
const doorBlocked = (acc, zoneId) => !!acc.doorRoomZone(`${zoneId}-door`) && acc.isLockedOut(zoneId);
const warpDisabled = (acc, zoneId) => acc.isLocked(zoneId);

test('rooms per vehicle: train room1-3 (no room4), ship room1-4; balconies belong to their room', () => {
  assert.deepEqual(new RoomAccess(stub('train')).zoneIds, ['room1', 'room2', 'room3']);
  assert.deepEqual(new RoomAccess(stub('ship')).zoneIds, ['room1', 'room2', 'room3', 'room4']);
  assert.equal(roomZoneId('Room4'), 'room4');
  assert.equal(zoneRoomId('room3b'), 'Room3');
  assert.equal(zoneRoomId('vrbalc'), null);
  assert.equal(zoneRoomId('lounge'), null);
  const a = new RoomAccess(stub('ship'));
  assert.equal(a.doorRoomZone('room3-door'), 'room3');
  assert.equal(a.doorRoomZone('room3-bdoor'), null, 'balcony glass door is inside the room');
  assert.equal(a.doorRoomZone('lounge-door'), null);
  assert.equal(new RoomAccess(stub('train')).doorRoomZone('room4-door'), null);
});

test('all 1440 minutes × rooms: getRoomState.locked == Door blocked == Warp disabled == zone not eligible (train 3 rooms, ship 4 rooms)', () => {
  const mismatch = { door: 0, warp: 0, lock: 0, zone: 0 };
  let checked = 0;
  for (const v of VEH) {
    const acc = new RoomAccess(stub(v, 'corridor')); // 葉っぱは廊下（どの部屋の外）
    for (let m = 0; m < 1440; m++) {
      assert.ok(setScheduleTimeOverride(m));
      acc.refresh();
      for (const roomId of getVehicleRooms(v)) {
        const z = roomZoneId(roomId);
        const truth = getRoomState(roomId, m, v).locked;
        const d = deriveRoomAccess(getRoomState(roomId, m, v), false);
        const snap = acc.snapshot(new Set(['corridor'])).find((s) => s.zoneId === z);
        checked++;
        if (acc.isLocked(z) !== truth) mismatch.lock++;
        if (doorBlocked(acc, z) !== truth || (d.door === 'blocked') !== truth || (snap.door === 'blocked') !== truth) mismatch.door++;
        if (warpDisabled(acc, z) !== truth || (d.warp === 'disabled') !== truth || (snap.warp === 'disabled') !== truth) mismatch.warp++;
        if (d.zoneEligibleFromOutside === truth || (snap.zone === 'culled') !== truth) mismatch.zone++;
      }
    }
  }
  setScheduleTimeOverride(null);
  assert.equal(checked, 1440 * 3 + 1440 * 4);
  assert.deepEqual(mismatch, { door: 0, warp: 0, lock: 0, zone: 0 });
});

test('public areas are never locked (Dining & Lounge / View Room / View Room Balcony / Corridor / Aft Observation Deck)', () => {
  for (const v of VEH) {
    const acc = new RoomAccess(stub(v));
    for (let m = 0; m < 1440; m++) {
      setScheduleTimeOverride(m);
      acc.refresh();
      for (const z of PUBLIC) {
        assert.equal(acc.isLocked(z), false, `${v} ${z} ${m}`);
        assert.equal(acc.isLockedOut(z), false);
      }
    }
  }
  setScheduleTimeOverride(null);
});

test('player inside a locked room: exit allowed, zone kept, warp still disabled; after exit → locked out', () => {
  // 【FullVoiceV5】v5 の 08:30 に Lock しているのは船 Room4（Sy だけが睡眠）。旧：船 Room3（A の昼寝）
  at('0830');
  const inside = stub('ship', 'room4');
  const acc = new RoomAccess(inside);
  acc.refresh(true);
  assert.equal(acc.isLocked('room4'), true);
  assert.equal(acc.isPlayerInside('room4'), true);
  assert.equal(acc.isLockedOut('room4'), false, 'not locked out while inside (lockedButOccupiedByPlayer)');
  assert.equal(doorBlocked(acc, 'room4'), false, 'the door can be opened from inside');
  assert.equal(warpDisabled(acc, 'room4'), true);
  const s = acc.snapshot(new Set(['room4', 'room4b'])).find((x) => x.zoneId === 'room4');
  assert.deepEqual([s.zone, s.zoneActive, s.playerInside], ['kept (player inside)', true, true]);
  inside.zone = { id: 'room4b' }; // バルコニーも部屋の中
  assert.equal(acc.isPlayerInside('room4'), true);
  assert.equal(acc.isLockedOut('room4b'), false);
  inside.zone = { id: 'corridor' }; // 退出
  assert.equal(acc.isLockedOut('room4'), true);
  assert.equal(doorBlocked(acc, 'room4'), true, 're-entry blocked after leaving');
  assert.equal(acc.snapshot(new Set(['corridor'])).find((x) => x.zoneId === 'room4').zone, 'culled');
  setScheduleTimeOverride(null);
});

test('key times (§24-28): 02:30 / 08:30 / 15:30 / 21:30 / 23:30', () => {
  const locked = (v, hhmm) => {
    at(hhmm);
    const acc = new RoomAccess(stub(v, 'corridor'));
    acc.refresh(true);
    return acc.zoneIds.filter((z) => acc.isLocked(z));
  };
  // 【FullVoiceV5】v5：昼寝の Lock は無い。08:30 は船 Room4（Sy）だけ。21:30・23:30 は全員起きている（就寝は 0:00）
  //   旧：08:30 列車 room3 / 船 room3・room4、15:30 列車 room3 / 船 room3・room4、21:30 船 room2、23:30 room2
  assert.deepEqual(locked('train', '0230'), ['room1', 'room2', 'room3']);
  assert.deepEqual(locked('ship', '0230'), ['room1', 'room2', 'room3', 'room4']);
  assert.deepEqual(locked('train', '0830'), []);
  assert.deepEqual(locked('ship', '0830'), ['room4']);
  assert.deepEqual(locked('train', '1530'), []);
  assert.ok(!locked('ship', '1530').includes('room4'));
  assert.deepEqual(locked('ship', '1530'), [], 'ship 15:30: everyone awake in v5');
  assert.deepEqual(locked('train', '2130'), [], 'train 21:30 Room2 OPEN (C, S, H, Y awake)');
  assert.deepEqual(locked('ship', '2130'), [], 'ship 21:30 Room2 OPEN (C, S awake)');
  assert.deepEqual(locked('train', '2330'), []);
  assert.deepEqual(locked('ship', '2330'), []);
  setScheduleTimeOverride(null);
});

test('boundaries (§37): Door / Warp / Zone switch on the same minute', () => {
  // 【FullVoiceV5】v5 の Lock の境目（旧：列車 room3 の昼寝 08:00 / 15:00、船 room2 21:00、列車 room2 23:00 など）
  const cases = [
    ['train', 'room3', [['0459', true], ['0500', false], ['2359', false]]],
    ['ship', 'room2', [['0459', true], ['0500', false], ['2359', false]]],
    ['ship', 'room3', [['0459', true], ['0500', false], ['0759', false], ['0800', false]]], // 【Collection】5:00 に開く（旧：['0559', true], ['0600', false]）
    ['ship', 'room4', [['0759', false], ['0800', true], ['1159', true], ['1200', false], ['1459', false], ['1500', false]]],
    // 【UATFix】リンさんは 0:00–1:00 起きている・夜中の 15 分は 4:30–4:45（旧：['0029', true], ['0030', false], ['0044', false], ['0045', true]）
    ['train', 'room1', [['0059', false], ['0100', true], ['0429', true], ['0430', false], ['0444', false], ['0445', true], ['0459', true], ['0500', false]]],
    ['train', 'room2', [['0459', true], ['0500', false], ['2259', false], ['2300', false]]],
  ];
  for (const [v, z, pts] of cases) {
    const acc = new RoomAccess(stub(v, 'corridor'));
    for (const [hhmm, want] of pts) {
      at(hhmm);
      acc.refresh();
      const snap = acc.snapshot(new Set(['corridor'])).find((x) => x.zoneId === z);
      assert.deepEqual([acc.isLocked(z), doorBlocked(acc, z), warpDisabled(acc, z), snap.zone === 'culled'], [want, want, want, want], `${v} ${z} ${hhmm}`);
    }
  }
  setScheduleTimeOverride(null);
});

test('lock reason: daytime nap vs night (display text only)', () => {
  assert.equal(lockReason(parseHHMM('0830')), 'nap');
  assert.equal(lockReason(parseHHMM('1530')), 'nap');
  assert.equal(lockReason(parseHHMM('0230')), 'night');
  assert.equal(lockReason(parseHHMM('2130')), 'night');
  assert.equal(lockReason(parseHHMM('0559')), 'night');
  assert.equal(lockReason(parseHHMM('0600')), 'nap');
  assert.equal(lockReason(parseHHMM('1959')), 'nap');
  assert.equal(lockReason(parseHHMM('2000')), 'night');
});

test('re-evaluation only on minute change (tick every 0.5 s, onChange only when a lock flips)', () => {
  at('0759');
  let changes = 0;
  // 【FullVoiceV5】v5 で 08:00 に Lock が変わるのは船 Room4（Sy が眠る）。旧：列車 Room3
  const acc = new RoomAccess(stub('ship', 'corridor'), { onChange: () => changes++ });
  acc.refresh(true);
  assert.equal(changes, 1);
  for (let i = 0; i < 600; i++) acc.tick(1 / 60); // 10 秒、同じ分
  assert.equal(changes, 1, 'no change within the same minute');
  at('0800'); // Room4 OPEN → LOCK
  for (let i = 0; i < 40; i++) acc.tick(1 / 60);
  assert.equal(changes, 2);
  assert.equal(acc.isLocked('room4'), true);
  at('0801'); // 分は変わったが Lock は同じ → onChange なし
  for (let i = 0; i < 40; i++) acc.tick(1 / 60);
  assert.equal(changes, 2);
  setScheduleTimeOverride(null);
});

test('schedule clock debug override: valid / invalid / reset', () => {
  assert.equal(setScheduleTimeOverride('2500'), false);
  assert.equal(setScheduleTimeOverride('abcd'), false);
  assert.equal(setScheduleTimeOverride(1440), false);
  assert.equal(setScheduleTimeOverride('0830'), true);
  assert.deepEqual([getScheduleTime().label, getScheduleTime().overridden], ['08:30', true]);
  assert.equal(setScheduleTimeOverride(null), true);
  assert.equal(getScheduleTime().overridden, false, 'back to the URL value (none in Node → JST clock)');
});
