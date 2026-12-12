// 【Phase 4A】住人の schedule location → zone → placement の単体テスト（node --test tests/residentplacement.test.mjs）
import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import { LOCATION_ZONES, HOME_ROOMS, RESIDENT_PLACEMENTS, resolvePlacement, validateResidentPlacements, ResidentPlacer } from '../js/interior/residentplacement.js';
import { getVehicleLocations, getResidentState, getAllResidentStates, RESIDENT_IDS, VEHICLE_TYPES } from '../js/residentschedule.js';
import { setScheduleTimeOverride } from '../js/scheduleclock.js';

const OUT = process.env.QA_OUT; // 指定があれば結果を JSON で書き出す

test('全 location に zone と placement の定義がある（train / ship）', () => {
  for (const v of VEHICLE_TYPES) {
    for (const loc of getVehicleLocations(v)) {
      assert.ok(LOCATION_ZONES[v][loc], `${v} ${loc} zone`);
      assert.ok(RESIDENT_PLACEMENTS[v][loc], `${v} ${loc} placement`);
    }
  }
  assert.deepEqual(Object.keys(LOCATION_ZONES.train).sort(), getVehicleLocations('train').slice().sort());
  assert.deepEqual(Object.keys(LOCATION_ZONES.ship).sort(), getVehicleLocations('ship').slice().sort());
  assert.equal(LOCATION_ZONES.train.Room4, undefined); // 列車に Room4 は無い
  assert.equal(LOCATION_ZONES.ship.Corridor, undefined); // 船の schedule は Corridor ではなく Aft Observation Deck
});

test('25,920 件（2 乗り物 × 1440 分 × 9 人）：location / zone / placement / resident id が揃い、同時にいる住人が重ならない', () => {
  const results = {};
  let total = 0;
  for (const v of VEHICLE_TYPES) {
    const r = validateResidentPlacements(v);
    results[v] = { checked: r.checked, unknownLocation: r.unknownLocation.length, missingZone: r.missingZone.length, missingPlacement: r.missingPlacement.length, missingResident: r.missingResident.length, notHomeRoom: r.notHomeRoom.length, overlaps: r.overlaps.length, pairsChecked: r.combos, minPairDistance: +r.minDistance.toFixed(3), locations: r.locations };
    total += r.checked;
    assert.equal(r.checked, 12960);
    assert.deepEqual(r.unknownLocation, []);
    assert.deepEqual(r.missingZone, []);
    assert.deepEqual(r.missingPlacement, []);
    assert.deepEqual(r.missingResident, []);
    assert.deepEqual(r.notHomeRoom, []);
    assert.deepEqual(r.overlaps, []);
    assert.deepEqual(r.missingLocationDefs, []);
    assert.ok(r.ok);
  }
  assert.equal(total, 25920);
  if (OUT) {
    mkdirSync(OUT, { recursive: true });
    writeFileSync(`${OUT}/static_qa.json`, JSON.stringify({ total, results }, null, 1));
  }
});

test('vehicle × resident × 実際に訪れる location の組み合わせすべてに placement がある', () => {
  let combos = 0;
  for (const v of VEHICLE_TYPES) {
    const seen = new Set();
    for (let m = 0; m < 1440; m++) for (const s of getAllResidentStates(m, v)) seen.add(`${s.residentId}|${s.location}`);
    for (const k of seen) {
      const [id, loc] = k.split('|');
      const r = resolvePlacement(v, id, loc);
      assert.ok(r.ok, `${v} ${k}: ${r.error}`);
      combos++;
    }
  }
  assert.ok(combos > 50);
});

test('Room は自分の部屋（既存の席）だけ。公共エリアは乱数なしの固定 slot', () => {
  for (const v of VEHICLE_TYPES) {
    for (const id of RESIDENT_IDS) {
      const home = HOME_ROOMS[v][id];
      assert.ok(resolvePlacement(v, id, home).home);
      const a = resolvePlacement(v, id, 'Dining & Lounge');
      const b = resolvePlacement(v, id, 'Dining & Lounge');
      assert.equal(a.key, b.key);
      assert.equal(a.placement, b.placement);
    }
  }
  assert.equal(resolvePlacement('train', 'rin', 'Room4').ok, false);
  assert.equal(resolvePlacement('ship', 'pony', 'Room3').error, 'not-home-room');
  assert.equal(resolvePlacement('ship', 'tiger', 'Nowhere').error, 'unknown-location');
});

test('リンさんは座った姿勢なので常に座面 0.5 前後、仔馬は床（footprint あり）', () => {
  for (const v of VEHICLE_TYPES) {
    for (const [loc, t] of Object.entries(RESIDENT_PLACEMENTS[v])) {
      if (t === 'home') continue;
      if (t.rin) assert.ok(Math.abs(t.rin.y - 0.5) < 0.03, `${v} ${loc} rin y`);
      if (t.pony) assert.ok(t.pony.y === 0 && t.pony.footprint, `${v} ${loc} pony`);
    }
  }
});

test('特殊イベント：12:30 Dining にリンさん・Cさん・Sさん、18:30 にリンさん・Hさん（重ならず近い）', () => {
  for (const v of VEHICLE_TYPES) {
    const at = (m, ids) => {
      const ps = ids.map((id) => {
        const s = getResidentState(id, m, v);
        assert.equal(s.location, 'Dining & Lounge', `${v} ${id}`);
        return resolvePlacement(v, id, s.location).placement;
      });
      for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
        const d = Math.hypot(ps[i].x - ps[j].x, ps[i].z - ps[j].z);
        assert.ok(d > 0.5 && d < 3.0, `${v} ${m} ${ids[i]}-${ids[j]} ${d}`);
      }
    };
    at(750, ['rin', 'monkey', 'squirrel']);
    at(1110, ['rin', 'duck']);
  }
});

/* ResidentPlacer（3D 無しのモック）：location が変わったときだけ置き直す・zone ownership・未知 location は非表示 */
function mockInterior(kind) {
  const placed = [];
  const characters = Object.fromEntries(
    RESIDENT_IDS.map((id) => [id, { id, roomId: `home-${id}`, homeSeat: { x: 0, y: 0, z: 0, facing: 0 }, group: { position: { x: 0, y: 0, z: 0 }, visible: true }, facing: 0, unplaced: false, schedule: null }]),
  );
  return {
    kind,
    characters,
    placed,
    zoneAt: () => ({ id: 'x' }),
    _placeResident(c, seat, zone) {
      placed.push([c.id, zone]);
      c.unplaced = !seat;
      if (zone) c.roomId = zone;
    },
    _onResidentsPlaced() {},
  };
}

test('ResidentPlacer：乗車時に 9 人、同じ location の分は置き直さない、location が変わった住人だけ', () => {
  const I = mockInterior('ship');
  const P = new ResidentPlacer(I);
  P.sync(true, 510); // 08:30
  assert.equal(I.placed.length, 9);
  // 【schedule 改定】Dさんの 08:00–11:00 は Dining & Lounge（資格勉強）。zone は schedule の location に従う
  assert.equal(I.characters.pony.roomId, 'lounge');
  assert.equal(I.characters.pony.roomId, LOCATION_ZONES.ship[getResidentState('pony', 510, 'ship').location]);
  assert.equal(I.characters.tiger.roomId, LOCATION_ZONES.ship[getResidentState('tiger', 510, 'ship').location]);
  I.placed.length = 0;
  P.sync(false, 511);
  const changed = RESIDENT_IDS.filter((id) => getResidentState(id, 511, 'ship').location !== getResidentState(id, 510, 'ship').location);
  assert.deepEqual(I.placed.map(([id]) => id).sort(), changed.sort());
  // 毎分の dialogue は更新される
  assert.equal(I.characters.rin.schedule, getResidentState('rin', 511, 'ship'));
  // 同じ分では何もしない
  I.placed.length = 0;
  assert.equal(P.sync(false, 511), false);
  assert.equal(I.placed.length, 0);
});

test('ResidentPlacer：全 1440 分で zone ownership == schedule location の zone（train / ship）', () => {
  for (const v of VEHICLE_TYPES) {
    const I = mockInterior(v);
    const P = new ResidentPlacer(I);
    let mismatch = 0;
    for (let m = 0; m < 1440; m++) {
      P.sync(m === 0, m);
      for (const id of RESIDENT_IDS) if (I.characters[id].roomId !== LOCATION_ZONES[v][getResidentState(id, m, v).location]) mismatch++;
    }
    assert.equal(mismatch, 0, v);
  }
});

test('ResidentPlacer：Train 02:30 は Syさんが Corridor、Ship 02:30 は Aft Observation Deck（Room Lock の部屋ではない）', () => {
  const t = mockInterior('train');
  new ResidentPlacer(t).sync(true, 150);
  assert.equal(t.characters.tiger.roomId, 'corridor');
  const s = mockInterior('ship');
  new ResidentPlacer(s).sync(true, 150);
  assert.equal(s.characters.tiger.roomId, 'aft');
  assert.equal(s.characters.pony.roomId, 'room4');
  assert.equal(s.characters.duck.roomId, 'room4');
});

test('ResidentPlacer.tick：schedule clock の分が変わったときだけ（setScheduleTimeOverride で切り替え）', () => {
  const I = mockInterior('train');
  const P = new ResidentPlacer(I);
  setScheduleTimeOverride('0759');
  assert.equal(P.tick(), true);
  assert.equal(P.tick(), false);
  setScheduleTimeOverride('1230');
  P.tick();
  assert.equal(I.characters.rin.roomId, 'lounge');
  setScheduleTimeOverride(null);
});
