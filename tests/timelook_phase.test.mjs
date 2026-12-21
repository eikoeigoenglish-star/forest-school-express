// 【TimeLook】TIME SETTINGS の設定時刻を、窓の外の空・照明・夜景（timeofday.js の 4 モード → 車内は interior/looks.js）にも使う
//   three.js は importmap の代わりに resolve hook で js/vendor へ向ける（production code は変えない。mapv11_phase と同じ）
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BASE = JSON.stringify(new URL('../js/vendor/', import.meta.url).href);
register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(s, c, next) {
  if (s === 'three') return next(new URL('three.module.js', ${BASE}).href, c);
  if (s.startsWith('three/addons/')) return next(new URL('addons/' + s.slice(13), ${BASE}).href, c);
  return next(s, c);
}`));

globalThis.location ??= { search: '' }; // TimeOfDay は ?timeMode を読む
const { TimeOfDay, LOOKS, TOD_UNIFORMS, modeAt, jstDate, fmtJst } = await import('../js/timeofday.js');
const { TimeControl } = await import('../js/timecontrol.js');
const { createScheduleClock } = await import('../js/scheduleclock.js');
const { resolveRoomLook } = await import('../js/interior/looks.js');
const { deriveJourney } = await import('../js/journeystate.js');
const { getCalendarMode } = await import('../js/calendarmode.js');

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (f) => readFileSync(root + f, 'utf8');
const JST = 9 * 3600 * 1000;
/** JST の y-m-d hh:mm → UTC ms */
const jst = (y, m, d, hh, mm = 0) => Date.UTC(y, m - 1, d, hh, mm) - JST;

/** 実時間 now を差し替えた TimeControl + TimeOfDay（main.js と同じ配線） */
function rig(realMs) {
  let now = realMs;
  const clock = createScheduleClock({ search: '', now: () => now });
  const env = { looks: [], applyLook(L) { this.looks.push(L); this.last = L; } };
  let tod = null;
  const tc = new TimeControl({ now: () => now, clock: { getScheduleTime: clock.getScheduleTime, setScheduleTimeOverride: clock.setOverride }, onChange: () => tod?.refresh({ instant: true }) });
  tod = new TimeOfDay(env, { now: () => tc.visualNow() });
  return { tc, tod, env, clock, advance: (ms) => (now += ms), get now() { return now; } };
}
/** 見た目が LOOKS[mode] と同じか（数値・色・向き。向きは正規化の丸め誤差を許す） */
const same = (a, b) => Object.keys(b).every((k) => (typeof b[k] === 'number' ? Math.abs(a[k] - b[k]) < 1e-9 : b[k].isVector3 ? b[k].distanceTo(a[k]) < 1e-9 : b[k].isColor ? b[k].equals(a[k]) : true));

test('visualNow：実時間モードは実時間。設定中は「今日（実際の JST の日付）の設定時刻」。00:00・23:59 も同じ日付。実時間に戻すと実時間', () => {
  const real = jst(2027, 1, 5, 12, 0);
  const r = rig(real);
  assert.equal(r.tc.visualNow(), real);
  for (const [m, hh, mm] of [[0, 0, 0], [180, 3, 0], [1439, 23, 59], [1050, 17, 30]]) {
    r.tc.set(m);
    assert.equal(r.tc.visualNow(), jst(2027, 1, 5, hh, mm), `${hh}:${mm}`);
    assert.deepEqual(jstDate(r.tc.visualNow()), { y: 2027, m: 1, d: 5 }, '日付は変えない');
  }
  r.advance(5 * 60000);
  assert.equal(fmtJst(r.tc.visualNow()), '17:30', '設定中は進まない');
  r.tc.reset();
  assert.equal(r.tc.visualNow(), r.now);
  // 実時間が JST の深夜 0 時台でも「その日」の設定時刻（UTC と JST の日付のずれで前日にならない）
  const r2 = rig(jst(2027, 1, 6, 0, 30));
  r2.tc.set(1439);
  assert.deepEqual(jstDate(r2.tc.visualNow()), { y: 2027, m: 1, d: 6 });
  assert.equal(fmtJst(r2.tc.visualNow()), '23:59');
});

test('指定の 9 時刻：空・照明の時間帯は既存の判定（明石市の日出・日没・10:00）のまま、設定時刻で決まる（現実は 12:00）', () => {
  for (const [y, m, d] of [[2027, 1, 5], [2027, 6, 21], [2027, 3, 20]]) {
    const r = rig(jst(y, m, d, 12, 0));
    for (const [hh, mm] of [[0, 0], [3, 0], [6, 0], [9, 0], [12, 0], [15, 0], [17, 30], [19, 0], [23, 59]]) {
      r.tc.set({ hour: hh, minute: mm });
      const want = modeAt(jst(y, m, d, hh, mm)).mode;
      assert.equal(r.tod.mode, want, `${y}-${m}-${d} ${hh}:${mm}`);
      assert.ok(same(r.tod.look, LOOKS[want]), `${hh}:${mm} 見た目 = LOOKS.${want}（補間なしで即時）`);
      assert.equal(TOD_UNIFORMS.uVehicleLit.value, LOOKS[want].vehicle, '列車・船の夜間照明');
      assert.equal(resolveRoomLook(r.tod.mode).requested, want, '車内の look（interior/looks.js）も同じモード');
    }
  }
  // 冬（1 月 5 日）の既存の境界：06:00 は日出前で night、17:30 は日没後で night（境界・色調は既存のまま）
  const w = rig(jst(2027, 1, 5, 12, 0));
  const modes = Object.fromEntries([[0, 0], [3, 0], [6, 0], [9, 0], [12, 0], [15, 0], [17, 30], [19, 0], [23, 59]].map(([h, m]) => (w.tc.set({ hour: h, minute: m }), [`${h}:${m}`, w.tod.mode])));
  assert.deepEqual(modes, { '0:0': 'night', '3:0': 'night', '6:0': 'night', '9:0': 'morning', '12:0': 'day', '15:0': 'day', '17:30': 'night', '19:0': 'night', '23:59': 'night' });
  const s = rig(jst(2027, 6, 21, 12, 0));
  s.tc.set({ hour: 6, minute: 0 });
  assert.equal(s.tod.mode, 'morning', '夏至の 06:00 は日出後で morning');
  s.tc.set({ hour: 19, minute: 0 });
  assert.equal(s.tod.mode, 'evening', '夏至の 19:00 は日没前 1 時間で evening');
});

test('切り替え：12:00 → 03:00 → 12:00、23:59 → 00:00、短時間の連続変更。どれも即時で、前の時刻の見た目が残らない。実時間に戻すと実時間の見た目', () => {
  const r = rig(jst(2027, 1, 5, 12, 0));
  assert.equal(r.tod.mode, 'day');
  r.tc.set(180);
  assert.deepEqual([r.tod.mode, r.tod.t], ['night', 1]);
  assert.ok(same(r.tod.look, LOOKS.night));
  assert.equal(TOD_UNIFORMS.uCityLight.value, LOOKS.night.city);
  r.tc.set(720);
  assert.deepEqual([r.tod.mode, r.tod.t], ['day', 1]);
  assert.ok(same(r.tod.look, LOOKS.day));
  assert.equal(TOD_UNIFORMS.uCityLight.value, 0, '昼に夜景が残らない');
  assert.equal(TOD_UNIFORMS.uVehicleLit.value, 0);
  r.tc.set(1439);
  const n0 = r.env.looks.length;
  r.tc.set(0);
  assert.equal(r.tod.mode, 'night');
  assert.ok(r.env.looks.length > n0);
  // 短時間に何度も（補間の途中で次の変更が来ても、最後の時刻の見た目で止まる）
  for (const m of [540, 180, 1050, 720, 1439, 360, 900, 1000, 600, 960]) r.tc.set(m);
  const last = modeAt(jst(2027, 1, 5, 16, 0)).mode;
  assert.deepEqual([r.tod.mode, r.tod.t], [last, 1]);
  assert.ok(same(r.tod.look, LOOKS[last]));
  for (let i = 0; i < 300; i++) r.tod.update(1 / 60); // 5 秒進めても変わらない（設定中は固定）
  assert.ok(same(r.tod.look, LOOKS[last]));
  // 実時間に戻す（現実は 12:00 → day）
  r.tc.set(180);
  r.tc.reset();
  assert.deepEqual([r.tod.mode, r.tod.t], ['day', 1]);
  assert.ok(same(r.tod.look, LOOKS.day));
  // 設定中は 30 秒ごとの再判定でも設定時刻のまま。戻した後は実時間で再判定
  r.tc.set(180);
  r.advance(6 * 3600 * 1000);
  for (let i = 0; i < 40; i++) r.tod.update(1);
  assert.equal(r.tod.mode, 'night');
  r.tc.reset();
  assert.equal(r.tod.mode, modeAt(r.now).mode);
});

test('?timeMode（確認用の固定）は TIME SETTINGS より優先（既存の仕様）。TimeOfDay の既定は実時間（opts.now なし）', () => {
  const save = globalThis.location;
  globalThis.location = { search: '?timeMode=day' };
  try {
    const env = { applyLook() {} };
    const tod = new TimeOfDay(env, { now: () => jst(2027, 1, 5, 3, 0) });
    assert.equal(tod.mode, 'day');
    assert.equal(tod.refresh(), 'day');
  } finally {
    globalThis.location = save;
  }
  const tod2 = new TimeOfDay({ applyLook() {} });
  assert.equal(tod2.mode, modeAt(Date.now()).mode);
});

test('変えないもの：日付・旅の進み具合・位置・DOHENTAI・限定イベント・取得日時は TIME SETTINGS / visualNow / timeofday を見ない', () => {
  for (const f of ['js/journeystate.js', 'js/calendarmode.js', 'js/progress.js', 'js/interior/data/dohentai.js', 'js/collection/dialoguecollection.js', 'js/vehicles.js']) {
    assert.doesNotMatch(read(f), /visualNow|timecontrol|TimeControl/, f);
  }
  for (const f of ['js/journeystate.js', 'js/calendarmode.js', 'js/progress.js', 'js/collection/dialoguecollection.js']) assert.doesNotMatch(read(f), /timeofday/, f);
  const r = rig(jst(2027, 1, 1, 12, 0));
  const j0 = JSON.stringify(deriveJourney({ date: '2027-01-01', distance: 300 }));
  const c0 = JSON.stringify(getCalendarMode({ date: '2027-01-01' }));
  r.tc.set(180);
  assert.equal(JSON.stringify(deriveJourney({ date: '2027-01-01', distance: 300 })), j0);
  assert.equal(JSON.stringify(getCalendarMode({ date: '2027-01-01' })), c0);
  r.tc.reset();
  assert.doesNotMatch(read('js/timecontrol.js').replace(/\/\*\*[\s\S]*?\*\//g, ''), /localStorage|location\.search/, '保存しない → 再読み込みで実時間');
});

test('配線（main.js）：TimeOfDay の時刻は TIME SETTINGS と共通。適用・実時間に戻すで空・照明を即時に、車内・船内も次のフレームを待たずに切り替える', () => {
  const main = read('js/main.js');
  assert.match(main, /let visualClock = null;[^\n]*\nconst tod = new TimeOfDay\(env, \{ now: \(\) => \(visualClock \? visualClock\(\) : Date\.now\(\)\) \}\);/);
  assert.match(main, /app\.timeControl = timeControl;\nvisualClock = \(\) => timeControl\.visualNow\(\);/);
  assert.match(main, /refreshSchedule\?\.\(\);[^\n]*\n {4}tod\.refresh\(\{ instant: true \}\);[^\n]*\n {4}if \(boarding\.inRoom && boarding\.room && boarding\.room\.timeMode !== tod\.mode\) boarding\.room\.setTimeMode\(tod\.mode\);/);
  // 車内・船内は既存の経路（boarding.frame → room.setTimeMode）。船は wake も同じ look
  assert.match(read('js/boarding.js'), /const tm = this\.o\.timeMode\(\);\n {4}if \(tm !== this\.room\.timeMode\) this\.room\.setTimeMode\(tm\);/);
  assert.match(read('js/interior/ship.js'), /setTimeMode\(mode\) \{\n {4}super\.setTimeMode\(mode\);\n {4}this\.wake\?\.applyLook/);
  // setTimeMode は霧を作り直すだけで、ライト・メッシュを足さない（何度切り替えても重複しない）
  const train = read('js/interior/train.js');
  const body = train.slice(train.indexOf('  setTimeMode(mode) {'), train.indexOf('/* 入力'));
  assert.doesNotMatch(body, /(scene|group|this)\.add\(|new THREE\.(Mesh|PointLight|SpotLight|DirectionalLight|HemisphereLight)/);
});
