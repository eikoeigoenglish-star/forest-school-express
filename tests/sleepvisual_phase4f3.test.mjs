// 【Phase 4F-3】Sleep Polish の補助 regression test（node --test tests/sleepvisual_phase4f3.test.mjs）
//   Phase 4E の original 16 件（tests/sleepvisual.test.mjs）はそのまま残し、そこに無い 3 点だけを足す：
//     1. 9 人それぞれが実際に sleeping になり、目・Zzz が付いて・戻る（全分一致の test は「誰も寝ない」でも通るため）
//     2. Phase 4F-1 Journey State × Sleep Polish（PRELAUNCH_READY は誰も寝ない・PRELAUNCH_EMPTY は Zzz が残らない・通常 journey は schedule どおり）
//     3. Zzz は interaction / collider / raycast の対象ではない（decorative）
//   three.js は使わない（Phase 4E の test と同じ偽物の Mesh / Sprite）。production code は変更しない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { SleepVisual, findEyeMorphs, isScheduleSleeping, createZzzSprite } from '../js/interior/sleepvisual.js';
import { getResidentState, RESIDENT_IDS, VEHICLE_TYPES } from '../js/residentschedule.js';
import { ResidentPlacer } from '../js/interior/residentplacement.js';
import { JourneyResidentPlacer } from '../js/interior/journeyinterior.js';
import { deriveJourney, JOURNEY_STATES as S } from '../js/journeystate.js';
import { setJourneyResidentMode } from '../js/journeyresidents.js';

const fromRoot = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));

/* ---- 偽物（Phase 4E の test と同じ形） ---- */
const vec = () => ({ x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } });
const fakeSprite = () => ({ visible: false, position: vec(), scale: vec(), material: { opacity: 1 } });
const fakeMesh = (names) => ({ morphTargetDictionary: Object.fromEntries(names.map((n, i) => [n, i])), morphTargetInfluences: names.map(() => 0), children: [] });

/** RoomCharacter の schedule setter と同じ結線 + JourneyResidentPlacer が触る項目 */
function fakeCharacter(id) {
  const mesh = fakeMesh(['blink', 'blink_L', 'blink_R']);
  const sv = new SleepVisual(fakeSprite(), 0.5);
  sv.bindModel(findEyeMorphs({ children: [mesh] }));
  return {
    id, mesh, sv,
    roomId: `home-${id}`,
    group: { position: { x: 0, y: 0, z: 0 }, visible: true },
    homeSeat: { x: 1, y: 0, z: 1, facing: 0 },
    facing: 0, unplaced: false, moving: false,
    _s: null,
    get schedule() { return this._s; },
    set schedule(s) { this._s = s; this.sv.setSleeping(isScheduleSleeping(s)); },
    get zzzShown() { return this.sv.indicator.visible && this.group.visible; },
  };
}
function fakeInterior(kind) {
  return {
    kind,
    characters: Object.fromEntries(RESIDENT_IDS.map((id) => [id, fakeCharacter(id)])),
    zone: { id: 'lounge' },
    zoneAt: () => ({ id: 'x' }),
    _placeResident(c, seat) { c.unplaced = !seat; c.group.visible = !!seat; },
    _onResidentsPlaced() {},
  };
}
const useJourney = (date, km) => { const j = deriveJourney({ date, distance: km }); setJourneyResidentMode((v) => j.residentMode[v]); return j; };

/* ---------------------------------------------------------------------- */
test('9 人それぞれ（列車・船）：schedule で sleeping になる分がある → 目を閉じる・Zzz。awake の分へ移ると目・Zzz が戻る', () => {
  const minutes = {};
  for (const v of VEHICLE_TYPES) {
    for (const id of RESIDENT_IDS) {
      let sleep = -1, awake = -1;
      for (let m = 0; m < 1440 && (sleep < 0 || awake < 0); m++) {
        const s = getResidentState(id, m, v);
        if (s?.sleeping === true && sleep < 0) sleep = m;
        if (s && s.sleeping !== true && awake < 0) awake = m;
      }
      assert.ok(sleep >= 0, `${v} ${id}: sleeping の分が無い（Sleep Polish を確かめられない）`);
      assert.ok(awake >= 0, `${v} ${id}: awake の分が無い`);
      minutes[`${v}:${id}`] = [sleep, awake];
      const I = fakeInterior(v);
      const P = new ResidentPlacer(I);
      const c = I.characters[id];
      P.sync(true, awake);
      assert.equal(c.sv.eyesClosed, false, `${v} ${id} awake eyes`);
      assert.equal(c.sv.indicator.visible, false, `${v} ${id} awake Zzz`);
      P.sync(true, sleep);
      assert.equal(c.sv.on, true, `${v} ${id} sleeping`);
      assert.equal(c.sv.eyesClosed, true, `${v} ${id} sleeping eyes`);
      assert.deepEqual(c.mesh.morphTargetInfluences, [1, 0, 0], `${v} ${id} blink morph`);
      assert.equal(c.sv.indicator.visible, true, `${v} ${id} sleeping Zzz`);
      P.sync(true, awake);
      assert.equal(c.sv.eyesClosed, false, `${v} ${id} back awake eyes`);
      assert.deepEqual(c.mesh.morphTargetInfluences, [0, 0, 0], `${v} ${id} rest morph`);
      assert.equal(c.sv.indicator.visible, false, `${v} ${id} back awake Zzz`);
    }
  }
  assert.equal(Object.keys(minutes).length, RESIDENT_IDS.length * VEHICLE_TYPES.length);
});

test('Journey State × Sleep Polish：PRELAUNCH_READY は誰も目を閉じない・Zzz 0。TRAIN / SHIP_JOURNEY は schedule どおり。PRELAUNCH_EMPTY は Zzz が残らない', () => {
  const m = 60; // 01:00（通常 schedule ではほぼ全員 sleeping）
  try {
    // PRELAUNCH_READY（2026-12-26）：列車の 9 人は自分の部屋で awake
    assert.equal(useJourney('2026-12-26', 0).state, S.PRELAUNCH_READY);
    let I = fakeInterior('train');
    new JourneyResidentPlacer(I).sync(true, m);
    for (const id of RESIDENT_IDS) {
      const c = I.characters[id];
      assert.equal(c.group.visible, true, id);
      assert.equal(c.sv.eyesClosed, false, `READY ${id} eyes`);
      assert.equal(c.zzzShown, false, `READY ${id} Zzz`);
    }
    // TRAIN_JOURNEY（d = 1357）：列車は通常 schedule → 見た目 = schedule の sleeping 【Omiya】大宮起点で +31.3 km（旧の数値は 1325 / 1326 / 2061 / 2062 など）
    assert.equal(useJourney('2027-01-01', 1357).state, S.TRAIN_JOURNEY); // 【Omiya】大宮起点で +31.3 km（旧：assert.equal(useJourney('2027-01-01', 1325).state, S.TRAIN_JOURNEY);）
    I = fakeInterior('train');
    new JourneyResidentPlacer(I).sync(true, m);
    let sleeping = 0;
    for (const id of RESIDENT_IDS) {
      const want = getResidentState(id, m, 'train')?.sleeping === true;
      sleeping += want ? 1 : 0;
      assert.equal(I.characters[id].sv.eyesClosed, want, `TRAIN ${id}`);
      assert.equal(I.characters[id].zzzShown, want, `TRAIN ${id} Zzz`);
    }
    assert.ok(sleeping > 0);
    // SHIP_JOURNEY（d = 1358）：船は通常 schedule 【Omiya】大宮起点で +31.3 km（旧の数値は 1325 / 1326 / 2061 / 2062 など）
    assert.equal(useJourney('2027-01-01', 1358).state, S.SHIP_JOURNEY); // 【Omiya】大宮起点で +31.3 km（旧：assert.equal(useJourney('2027-01-01', 1326).state, S.SHIP_JOURNEY);）
    I = fakeInterior('ship');
    new JourneyResidentPlacer(I).sync(true, m);
    for (const id of RESIDENT_IDS) assert.equal(I.characters[id].zzzShown, getResidentState(id, m, 'ship')?.sleeping === true, `SHIP ${id}`);
    // 通常（sleeping 中）→ PRELAUNCH_EMPTY（2026-12-25）：住人は置かれない → Zzz が空中に残らない
    assert.equal(useJourney('2026-12-23', 0).state, S.PRELAUNCH_EMPTY); // 【YearEnd】乗車開始を 12/24 に前倒ししたので、出発前・空（PRELAUNCH_EMPTY）の例は 12/23（旧：2026-12-25）
    I = fakeInterior('train');
    useJourney('2027-01-01', 15);
    const P = new JourneyResidentPlacer(I);
    P.sync(true, m);
    assert.ok(Object.values(I.characters).some((c) => c.zzzShown));
    useJourney('2026-12-23', 0); // 【YearEnd】乗車開始を 12/24 に前倒ししたので、出発前・空（PRELAUNCH_EMPTY）の例は 12/23（旧：2026-12-25）
    P.sync(true, m);
    for (const id of RESIDENT_IDS) assert.equal(I.characters[id].zzzShown, false, `EMPTY ${id} Zzz`);
  } finally {
    setJourneyResidentMode(null);
  }
});

test('Zzz は decorative：raycast / click の対象にならない・collider / interaction target を作らない・material は全員で 1 つ', () => {
  // three.js の Sprite の必要な部分だけ（createZzzSprite が使う API）
  class Sprite {
    constructor(material) { this.material = material; this.center = vec(); this.scale = vec(); this.userData = {}; this.visible = true; }
    raycast(_r, hits) { hits.push({ object: this }); } // 既定の Sprite は当たる → createZzzSprite が差し替える
  }
  const THREE = { Sprite, SpriteMaterial: class { constructor(o) { Object.assign(this, o); } }, CanvasTexture: class {}, SRGBColorSpace: 'srgb', LinearMipmapLinearFilter: 1 };
  const zs = RESIDENT_IDS.map(() => createZzzSprite(THREE));
  for (const z of zs) {
    const hits = [];
    z.raycast({}, hits);
    assert.equal(hits.length, 0, 'Zzz に raycast が当たる');
    assert.equal(z.userData.decorative, true);
    assert.equal(z.visible, false, '作った直後は非表示（sleeping になってから出す）');
    assert.equal(z.material, zs[0].material, 'material を共有していない');
  }
  // interaction target・collider を作る側（列車・船・Room 1）は SleepVisual / Zzz を参照しない
  for (const f of ['js/interior/train.js', 'js/interior/ship.js', 'js/interior/shipbuild.js', 'js/interior/room1.js', 'js/interior/builder.js']) {
    const src = readFileSync(fromRoot(f), 'utf8');
    assert.doesNotMatch(src, /sleepVis|SleepVisual|createZzzSprite|Zzz/, f);
  }
  // 住人の話しかける target は c.anchor（体の位置）で、Zzz ではない
  const train = readFileSync(fromRoot('js/interior/train.js'), 'utf8');
  assert.match(train, /c\.target = \{ kind: 'char', id, char: c, anchor: c\.anchor,/);
});
