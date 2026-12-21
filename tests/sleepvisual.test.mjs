// 【Phase 4E】sleeping の見た目（目を閉じる・Zzz）の単体テスト（node --test tests/sleepvisual.test.mjs）
//   three.js を使わない：SleepVisual は morph の配列と Zzz（position / scale / visible を持つ物）だけを扱う
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { SleepVisual, findEyeMorphs, isScheduleSleeping, sleepIndicatorHeight, eyesClosed, writeClosedEyes, ZZZ_STYLE } from '../js/interior/sleepvisual.js';
import { getResidentState, getRoomState, RESIDENT_IDS, VEHICLE_TYPES } from '../js/residentschedule.js';
import { ResidentPlacer } from '../js/interior/residentplacement.js';
import { setScheduleTimeOverride, getScheduleTime, createScheduleClock } from '../js/scheduleclock.js';
import { parseGlb } from '../tools/glb_anim_inventory.mjs';
import { RESIDENT_ANIMATIONS } from '../js/interior/data/residentanimations.js';

const fromRoot = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));

/* ---- 小さな偽物（three.js の Mesh / Sprite の必要な部分だけ） ---- */
const vec = () => ({ x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } });
const fakeSprite = () => ({ visible: false, position: vec(), scale: vec(), material: { opacity: 1 } });
/** GLB の 1 mesh 相当：morph の名前と初期 weight */
const fakeMesh = (names, weights = names.map(() => 0)) => ({
  morphTargetDictionary: Object.fromEntries(names.map((n, i) => [n, i])),
  morphTargetInfluences: [...weights],
  children: [],
});
/** blink の action（three の AnimationAction の isRunning / stop だけ） */
const fakeAction = () => ({ running: true, isRunning() { return this.running; }, stop() { this.running = false; } });

/** RoomCharacter の schedule setter と同じ結線（ResidentPlacer.sync が c.schedule = state を入れる） */
function fakeCharacter(id) {
  const mesh = fakeMesh(['Blink', 'Blink_L', 'Blink_R', 'MouthOpen']);
  const sv = new SleepVisual(fakeSprite(), 0.48);
  sv.bindModel(findEyeMorphs({ children: [mesh] }));
  return {
    id,
    mesh,
    sv,
    group: { visible: true },
    homeSeat: { x: 0, y: 0, z: 0, facing: 0 },
    _s: null,
    get schedule() { return this._s; },
    set schedule(s) { this._s = s; this.sv.setSleeping(isScheduleSleeping(s)); },
    get zzzShown() { return this.sv.indicator.visible && this.group.visible; },
  };
}
function fakeInterior(vehicle) {
  const characters = Object.fromEntries(RESIDENT_IDS.map((id) => [id, fakeCharacter(id)]));
  return {
    kind: vehicle,
    characters,
    _placeResident(c, seat) { c.group.visible = !!seat; },
    _onResidentsPlaced() {},
  };
}
const minuteOf = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(2));

/* ---------------------------------------------------------------------- */
test('asset：9 人全員の GLB に両目の blink morph がある（新しい GLB を作らずに閉眼できる）', () => {
  const found = {};
  for (const id of RESIDENT_IDS) {
    const { json } = parseGlb(fromRoot(RESIDENT_ANIMATIONS[id].model));
    const names = json.meshes.flatMap((m) => m.extras?.targetNames ?? []);
    found[id] = names.filter((n) => /^blink$/i.test(n)).length;
  }
  for (const id of RESIDENT_IDS) assert.ok(found[id] >= 1, `${id} has no blink morph`);
});

test('sleeping → 目を閉じる（blink = 1・片目の morph = 0）/ awake → 通常の目（rest に戻す）', () => {
  // A（hachiware_cat）の GLB は blink_L / blink_R の既定 weight が 1（idle clip が 0 にする）。片目は閉じるときに 0 にする
  const mesh = fakeMesh(['blink', 'blink_L', 'blink_R'], [0, 0, 0]);
  const sv = new SleepVisual(fakeSprite(), 0.46);
  sv.bindModel(findEyeMorphs({ children: [mesh] }));
  assert.equal(sv.morphs.length, 1);
  assert.deepEqual(sv.morphs[0].sides.sort(), [1, 2]);
  sv.setSleeping(true);
  assert.deepEqual(mesh.morphTargetInfluences, [1, 0, 0]);
  assert.equal(sv.eyesClosed, true);
  sv.setSleeping(false);
  assert.deepEqual(mesh.morphTargetInfluences, [0, 0, 0]);
  assert.equal(sv.eyesClosed, false);
});

test('sleeping 中は閉じた目を保持：clip（mixer）が weight を書いても afterMixer で閉じ直す。瞬きは鳴らさず、途中の瞬きは止める', () => {
  const mesh = fakeMesh(['Blink', 'Blink_L', 'Blink_R', 'MouthOpen', 'Smile']);
  const blink = fakeAction();
  const sv = new SleepVisual(fakeSprite(), 0.48);
  sv.bindModel(findEyeMorphs({ children: [mesh] }), { blink });
  sv.setSleeping(true);
  assert.equal(blink.running, false, '途中の瞬きを止める');
  assert.equal(sv.blinkAllowed, false);
  for (let f = 0; f < 120; f++) {
    mesh.morphTargetInfluences[0] = Math.abs(Math.sin(f)); // idle clip が blink を動かす（A・D の idle）
    mesh.morphTargetInfluences[3] = 0.3; // ほかの表情は触らない
    sv.afterMixer();
    sv.update(1 / 60);
    assert.equal(mesh.morphTargetInfluences[0], 1);
    assert.equal(mesh.morphTargetInfluences[3], 0.3);
  }
  sv.setSleeping(false);
  assert.equal(sv.blinkAllowed, true, '起きたら通常の瞬きへ');
});

test('sleeping → Zzz visible / awake → Zzz hidden。Zzz は頭の上（gap）で、上下・大きさのゆれは小さい', () => {
  const z = fakeSprite();
  const sv = new SleepVisual(z, 0.5);
  assert.equal(z.visible, false);
  sv.setSleeping(true);
  assert.equal(z.visible, true);
  let minY = Infinity, maxY = -Infinity, minS = Infinity, maxS = -Infinity;
  for (let f = 0; f < 600; f++) {
    sv.update(1 / 60);
    minY = Math.min(minY, z.position.y); maxY = Math.max(maxY, z.position.y);
    minS = Math.min(minS, z.scale.x); maxS = Math.max(maxS, z.scale.x);
    assert.ok(Number.isFinite(z.position.y) && Number.isFinite(z.scale.x) && Number.isFinite(z.material.opacity));
    assert.ok(z.material.opacity > 0.5 && z.material.opacity < 1);
  }
  assert.ok(minY >= 0.5 + ZZZ_STYLE.gap - ZZZ_STYLE.bob - 1e-9 && maxY <= 0.5 + ZZZ_STYLE.gap + ZZZ_STYLE.bob + 1e-9);
  assert.ok(maxS / minS < 1.1, 'scale breathing は小さい');
  assert.equal(z.position.x, 0); // Group のローカル（住人の位置に追従）。頭の水平位置を渡さなければ中心の真上
  assert.equal(z.position.z, 0);
  sv.setSleeping(false);
  assert.equal(z.visible, false);
});

test('Zzz の水平位置：頭の骨の真上（Group のローカル = 住人の位置・向きに追従）。体の中心から 0.45 m 以内に制限', () => {
  const z = fakeSprite();
  const sv = new SleepVisual(z, 0.5);
  sv.setHeight(0.54, 0.05, -0.32); // 伏せた D：頭は体の前（-Z）
  sv.setSleeping(true);
  for (let f = 0; f < 60; f++) sv.update(1 / 60);
  assert.equal(z.position.x, 0.05);
  assert.equal(z.position.z, -0.32);
  sv.setHeight(0.5, 0, -2); // 異常値は制限
  assert.ok(Math.abs(Math.hypot(z.position.x, z.position.z) - ZZZ_STYLE.maxHeadOffset) < 1e-9);
  sv.setHeight(0.5, NaN, NaN);
  assert.equal(z.position.x, 0);
  assert.equal(z.position.z, 0);
});

test('判定は schedule の sleeping だけ（Room Lock・TSV の Lock 列は使わない）', () => {
  assert.equal(isScheduleSleeping({ sleeping: true, locked: false }), true);
  assert.equal(isScheduleSleeping({ sleeping: false, locked: true }), false);
  assert.equal(isScheduleSleeping(null), false);
  assert.equal(isScheduleSleeping(undefined), false);
});

// 【FullVoiceV5】v5 で日中に眠るのは Sy（08:00–13:00）だけ（H の昼寝は無くなった）→ 同じ確認を Sy の時刻で行う（旧：列車 13:00 Room 2 の H）
test('Room OPEN + sleeping → Zzz visible（列車 08:30 Room 3：Sy だけ sleeping、A は awake）', () => {
  const m = minuteOf('0830');
  const room = getRoomState('Room3', m, 'train');
  assert.equal(room.locked, false);
  assert.deepEqual(room.sleepingOccupants, ['tiger']);
  const I = fakeInterior('train');
  new ResidentPlacer(I).sync(true, m);
  const { tiger, cat } = I.characters;
  assert.equal(tiger.sv.on, true);
  assert.equal(tiger.sv.eyesClosed, true);
  assert.equal(tiger.zzzShown, true);
  for (const c of [cat]) {
    assert.equal(c.sv.on, false);
    assert.equal(c.sv.eyesClosed, false);
    assert.equal(c.zzzShown, false);
  }
});

// 【FullVoiceV5】v5 は 01:00–01:15 に C が深夜のラウンジへ → 4 人とも寝ている 04:30 で確認（旧：01:00）
test('Room LOCKED + sleeping → Zzz visible（列車 04:30 Room 2：全員 sleeping・Lock）', () => {
  const m = minuteOf('0430');
  assert.equal(getRoomState('Room2', m, 'train').locked, true);
  const I = fakeInterior('train');
  new ResidentPlacer(I).sync(true, m);
  for (const id of ['monkey', 'squirrel', 'duck', 'dog']) {
    assert.equal(I.characters[id].sv.on, true, id);
    assert.equal(I.characters[id].sv.eyesClosed, true, id);
    assert.equal(I.characters[id].sv.indicator.visible, true, id);
  }
});

test('全分（列車・船 × 1440 分 × 9 人）：見た目の sleeping = schedule の sleeping。Room の Lock とは独立（OPEN の sleeping も LOCKED の sleeping も表示）', () => {
  let open = 0, locked = 0, mismatch = 0;
  for (const v of VEHICLE_TYPES) {
    const I = fakeInterior(v);
    const P = new ResidentPlacer(I);
    for (let m = 0; m < 1440; m++) {
      P.sync(false, m);
      for (const id of RESIDENT_IDS) {
        const s = getResidentState(id, m, v);
        const c = I.characters[id];
        const want = s?.sleeping === true;
        if (c.sv.on !== want || c.sv.eyesClosed !== want || c.sv.indicator.visible !== want) mismatch++;
        if (want && /^Room\d/.test(s.location)) (getRoomState(s.location.replace(/\(Lock\)/, ''), m, v).locked ? locked++ : open++);
      }
    }
  }
  assert.equal(mismatch, 0);
  assert.ok(open > 0, 'Room OPEN の sleeping がある（Lock と独立に表示される場面）');
  assert.ok(locked > 0);
});

test('hidden resident → Zzz hidden（Zzz は Group の子なので、Group が描かれないときは描かれない）', () => {
  const c = fakeCharacter('tiger'); // 【FullVoiceV5】旧：duck 13:00（v5 の H は日中に寝ない）
  c.schedule = getResidentState('tiger', minuteOf('0830'), 'train');
  assert.equal(c.zzzShown, true);
  c.group.visible = false; // culling（見えない区画）・unplaced
  assert.equal(c.zzzShown, false);
  // 本体：RoomCharacter の Zzz は this.group の子（characters.js）
  const src = readFileSync(fromRoot('js/interior/characters.js'), 'utf8');
  assert.match(src, /const z = createZzzSprite\(THREE\);\s*\n\s*this\.group\.add\(z\);/);
});

test('debug.setTime の経路（override → ResidentPlacer.sync）：reload なしで目・Zzz が即座に切り替わる', () => {
  const I = fakeInterior('train');
  const P = new ResidentPlacer(I);
  const H = I.characters.tiger; // 【FullVoiceV5】v5：Sy は 08:00–13:00 睡眠（旧：H 12:00–16:00）
  const seq = [['0759', false], ['0800', true], ['1259', true], ['1300', false], ['0830', true], ['0700', false]];
  try {
    for (const [t, want] of seq) {
      assert.equal(setScheduleTimeOverride(t), true);
      P.sync(); // main.js：DHT.debug.setTime → room.refreshSchedule → placer.sync()
      assert.equal(getScheduleTime().minutesOfDay, minuteOf(t));
      assert.equal(H.sv.on, want, t);
      assert.equal(H.sv.eyesClosed, want, t);
      assert.equal(H.sv.indicator.visible, want, t);
    }
  } finally {
    setScheduleTimeOverride(null);
  }
});

test('schedule transition（分の変化 = placer.tick）：awake → sleeping で閉眼・Zzz、sleeping → awake で戻る', () => {
  const I = fakeInterior('ship');
  const P = new ResidentPlacer(I);
  const H = I.characters.tiger; // 【FullVoiceV5】v5：船の Sy は 08:00–13:00 Room4 で sleeping（12:00 からは H が同室で起きている → Lock なし）
  P.tick(minuteOf('0759'));
  assert.equal(H.sv.on, false);
  P.tick(minuteOf('0800'));
  assert.equal(H.sv.on, true);
  P.tick(minuteOf('1200'));
  assert.equal(H.sv.on, true);
  assert.equal(getRoomState('Room4', minuteOf('1200'), 'ship').locked, false);
  assert.equal(H.mesh.morphTargetInfluences[0], 1);
  assert.equal(H.sv.indicator.visible, true);
  P.tick(minuteOf('1300'));
  assert.equal(H.sv.on, false);
  assert.equal(H.mesh.morphTargetInfluences[0], 0);
  assert.equal(H.sv.indicator.visible, false);
});

test('?time=HHMM で sleeping を再現・visual timeMode（?timeMode=day / night）とは独立', () => {
  const sets = {};
  // 【FullVoiceV5】v5 の日中の睡眠（Sy 08:30）で確認（旧：13:00 の H）
  for (const q of ['?time=0830', '?time=0830&timeMode=day', '?time=0830&timeMode=night', '?timeMode=evening&time=0830']) {
    const clock = createScheduleClock({ search: q, now: () => 0 }); // now は使われない（?time が固定）
    const m = clock.getScheduleTime().minutesOfDay;
    assert.equal(m, 510, q);
    const I = fakeInterior('train');
    new ResidentPlacer(I).sync(true, m);
    sets[q] = RESIDENT_IDS.filter((id) => I.characters[id].sv.on).join(',');
  }
  assert.equal(new Set(Object.values(sets)).size, 1);
  assert.match(sets['?time=0830'], /tiger/);
});

test('Zzz の高さ：def.sleepIndicatorHeight > 伏せた高さ > def.height', () => {
  assert.equal(sleepIndicatorHeight({ height: 0.46 }), 0.46);
  assert.equal(sleepIndicatorHeight({ height: 0.56 }, 0.54), 0.54);
  assert.equal(sleepIndicatorHeight({ height: 0.5, sleepIndicatorHeight: 0.8 }, 0.54), 0.8);
  assert.equal(sleepIndicatorHeight({}), 0.5);
});

test('morph が無い（仮置き）住人でも Zzz は出る（目は扱わない）', () => {
  const z = fakeSprite();
  const sv = new SleepVisual(z, 0.5);
  sv.bindModel(findEyeMorphs({ children: [{ children: [] }] }));
  sv.setSleeping(true);
  assert.equal(z.visible, true);
  assert.equal(sv.eyesClosed, false);
  assert.equal(eyesClosed([]), false);
  writeClosedEyes([]); // 何もしない
});

test('production の変更範囲：schedule・Lock・movement・placement のファイルは sleeping の見た目を参照しない', () => {
  for (const f of ['js/residentschedule.js', 'js/interior/roomaccess.js', 'js/interior/residentmovement.js', 'js/interior/residentplacement.js']) {
    const src = readFileSync(fromRoot(f), 'utf8');
    assert.doesNotMatch(src, /sleepvisual|SleepVisual|Zzz/, f);
  }
  // SleepVisual は Room Lock・timeMode を見ない
  const sv = readFileSync(fromRoot('js/interior/sleepvisual.js'), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  assert.doesNotMatch(sv, /locked|timeMode|getRoomState/);
});
