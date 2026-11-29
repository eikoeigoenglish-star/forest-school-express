// Phase 1: schedule clock の単体テスト（依存なし）。実行：node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHHMM, formatMinutes, inTimeRange, jstMinutesOfDay, createScheduleClock, getScheduleTime, getScheduleOverride } from '../js/scheduleclock.js';

test('valid HHMM → minutesOfDay', () => {
  const cases = { '0000': 0, '0001': 1, '0459': 299, '0500': 300, '0530': 330, '0645': 405, '0930': 570, '1200': 720, '1645': 1005, '1830': 1110, '2359': 1439 };
  for (const [s, m] of Object.entries(cases)) assert.equal(parseHHMM(s), m, s);
});

test('invalid HHMM → null (no throw, no NaN)', () => {
  for (const s of ['2400', '2360', '2500', '1260', '9999', 'abcd', '930', '01645', '', ' 1645', '1645 ', '16:45', '-100', '+100', '1e03', '１６４５', '0x10', null, undefined, 1645, NaN, {}]) {
    assert.equal(parseHHMM(s), null, JSON.stringify(s));
  }
});

test('createScheduleClock: ?time=1645 overrides (hour / minute / minutesOfDay / overridden)', () => {
  const c = createScheduleClock({ search: '?time=1645', now: () => 0 });
  const t = c.getScheduleTime();
  assert.deepEqual({ ...t }, { hour: 16, minute: 45, minutesOfDay: 1005, overridden: true, label: '16:45', source: 'url' });
  assert.ok(Object.isFrozen(t));
  assert.equal(c.getScheduleTime(), t, 'fixed value is the same object');
  assert.deepEqual({ ...c.override }, { present: true, raw: '1645', valid: true, invalid: false });
});

test('time coexists with km / timeMode / debug (independent params)', () => {
  for (const search of ['?time=1645&km=750', '?km=750&time=1645', '?debug=1&time=0230&timeMode=day', '?debug=1&time=1830&timeMode=night', '?debug=1&time=0230&km=1500']) {
    const t = createScheduleClock({ search }).getScheduleTime();
    assert.equal(t.overridden, true, search);
    assert.equal(t.label, new URLSearchParams(search).get('time').replace(/(\d\d)(\d\d)/, '$1:$2'), search);
  }
  // timeMode / km だけでは override にならない
  const t2 = createScheduleClock({ search: '?timeMode=night&km=750', now: () => Date.UTC(2026, 0, 1, 3, 0) }).getScheduleTime();
  assert.equal(t2.overridden, false);
  assert.equal(t2.label, '12:00');
});

test('invalid / missing ?time → fallback to JST clock', () => {
  const now = () => Date.UTC(2026, 10, 27, 17, 2, 30); // = 2026-11-28 02:02:30 JST
  for (const search of ['', '?debug=1', '?time=2400', '?time=2360', '?time=2500', '?time=9999', '?time=abcd', '?time=930', '?time=', '?time']) {
    const c = createScheduleClock({ search, now });
    const t = c.getScheduleTime();
    assert.equal(t.overridden, false, search);
    assert.equal(t.minutesOfDay, 122, search);
    assert.equal(t.label, '02:02');
    assert.ok(Number.isInteger(t.hour) && Number.isInteger(t.minute));
    assert.equal(c.override.invalid, search.includes('time'), search);
  }
});

test('JST clock is independent of the host timezone and wraps at midnight', () => {
  assert.equal(jstMinutesOfDay(Date.UTC(2026, 0, 1, 14, 59)), 1439); // 23:59 JST
  assert.equal(jstMinutesOfDay(Date.UTC(2026, 0, 1, 15, 0)), 0); // 00:00 JST
  assert.equal(jstMinutesOfDay(Date.UTC(2026, 0, 1, 7, 45)), 1005); // 16:45 JST
});

test('non-override clock caches per minute and advances', () => {
  let t = Date.UTC(2026, 0, 1, 7, 45, 0);
  const c = createScheduleClock({ now: () => t });
  const a = c.getScheduleTime();
  t += 59_000;
  assert.equal(c.getScheduleTime(), a, 'same minute → same object');
  t += 1_000;
  const b = c.getScheduleTime();
  assert.equal(b.minutesOfDay, 1006);
  assert.notEqual(b, a);
});

test('boundaries: half-open ranges are unambiguous with minutesOfDay', () => {
  const pairs = [['0459', '0500'], ['0559', '0600'], ['1159', '1200'], ['1259', '1300'], ['1759', '1800'], ['2059', '2100'], ['2259', '2300'], ['2359', '0000']];
  for (const [before, at] of pairs) {
    const mb = parseHHMM(before);
    const ma = parseHHMM(at);
    assert.equal((mb + 1) % 1440, ma, `${before}+1min = ${at}`);
    // [at, at+60) は at を含み before を含まない
    const end = (ma + 60) % 1440;
    assert.equal(inTimeRange(ma, ma, end || 1440), true, `${at} in [${at}, +60)`);
    assert.equal(inTimeRange(mb, ma, end || 1440), false, `${before} not in [${at}, +60)`);
    // [before-59, at) は before を含み at を含まない
    const st = (mb + 1440 - 59) % 1440;
    assert.equal(inTimeRange(mb, st, ma === 0 ? 1440 : ma), true, `${before} in [.., ${at})`);
    assert.equal(inTimeRange(ma, st, ma === 0 ? 1440 : ma), false, `${at} not in [.., ${at})`);
  }
  assert.equal(inTimeRange(300, '0500', '0600'), true);
  assert.equal(inTimeRange(299, '0500', '0600'), false);
  assert.equal(inTimeRange(360, '0500', '0600'), false);
  // 日付またぎ 23:00〜05:00
  assert.equal(inTimeRange(1380, '2300', '0500'), true);
  assert.equal(inTimeRange(1439, '2300', '0500'), true);
  assert.equal(inTimeRange(0, '2300', '0500'), true);
  assert.equal(inTimeRange(299, '2300', '0500'), true);
  assert.equal(inTimeRange(300, '2300', '0500'), false);
  assert.equal(inTimeRange(1379, '2300', '0500'), false);
  // 終日・空区間・不正
  assert.equal(inTimeRange(1439, '0000', '2400'), true);
  assert.equal(inTimeRange(0, 0, 1440), true);
  assert.equal(inTimeRange(600, '1000', '1000'), false);
  assert.equal(inTimeRange(600, 'abcd', '1200'), false);
  assert.equal(inTimeRange(NaN, '0000', '2400'), false);
});

test('formatMinutes', () => {
  assert.equal(formatMinutes(0), '00:00');
  assert.equal(formatMinutes(1005), '16:45');
  assert.equal(formatMinutes(1439), '23:59');
});

test('shared instance works without location (Node) and never throws', () => {
  const t = getScheduleTime();
  assert.equal(t.overridden, false);
  assert.ok(t.minutesOfDay >= 0 && t.minutesOfDay < 1440);
  assert.equal(getScheduleOverride().present, false);
});
