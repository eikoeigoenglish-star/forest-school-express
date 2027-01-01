// Phase 2 / 2.5: 住人スケジュール（列車・船の TSV → data → resolver）のテスト。実行：node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildScheduleFromTsv, renderModule, readTsvs, OUT_PATH, VEHICLE_CONFIG } from '../tools/build_resident_schedule.mjs';
import * as R from '../js/residentschedule.js';
import { RESIDENT_SCHEDULES } from '../js/interior/data/residentschedule.js';
import { parseHHMM, createScheduleClock } from '../js/scheduleclock.js';

const TSV = readTsvs();
const RAW = Object.fromEntries(Object.entries(TSV).map(([v, text]) => [v, text.split('\n').slice(1).filter((l) => l.trim()).map((l, i) => {
  const [name, span, place, dialogue, note, lock] = l.split('\t');
  return { row: i + 2, name, span, place, dialogue, note, lock };
})]));
const m = (hhmm) => parseHHMM(hhmm);
const at = (code, hhmm, v) => R.getResidentState(code, m(hhmm), v);
const VEH = ['train', 'ship'];
const VALID = Object.fromEntries(VEH.map((v) => [v, R.validateResidentSchedule({ vehicle: v })]));

test('generated data module is in sync with BOTH TSVs (single source of truth, drift check)', () => {
  assert.equal(readFileSync(OUT_PATH, 'utf8'), renderModule(TSV));
  assert.deepEqual(Object.keys(RESIDENT_SCHEDULES), ['train', 'ship']);
  // 【schedule 改定】列車 103 → 109 行（C・S・H・A・M の分割、D の移動）、船 102 → 106 行（C・H の分割、S・D の移動）
  // 【FullVoiceV5】v5（40 コマ）：列車 377 行・船 374 行（旧 109 / 106）。セリフのある行 360 / 358 + 睡眠の行
  // 【UATFix】UAT 後の修正（行の追加・分割・削除・M の休憩）：列車 382 行・船 379 行（旧 377 / 374）
  // 【UATFix3】10:15–10:30 のしりとり（リンさん・C の行を分割）：列車 384 行・船 381 行（旧 382 / 379）
  // 【UATFix4】A の睡眠（05:00–06:15・09:45–10:15・12:30–13:00）・30 分の場面の 15 分化・列車 Sy の睡眠が Lock の変わり目で分かれる：列車 389 行・船 388 行（旧 384 / 385）
  // 【DemureBreaker】列車の D 09:30–11:00 は Room 3 → 二度寝の間も Lock しないので Sy の睡眠の行は分かれない：列車 387 行（旧 389）
  assert.equal(R.SCHEDULE_SOURCES.train.rows, 435); // 【Dormy3】会話 3 本の分割で + 3 行（旧：432） // 【Lunch】会話 6 本の分割で + 6 行（旧：426） // 【Talk400】会話 7 本の分割で + 7 行（旧：419） // 【Banter】会話 16 本の分割で + 16 行（旧：403） // 【Nap】昼寝の行と会話の分割で + 8 行（旧：395） // 【Scouter】09:00・09:30 の行の分割で + 5 行（旧：390） // 【AromaNight】M 16:00–17:00 が 2 → 3 行（旧 389） // 【PonyWalk】D の散歩 2 行（旧 387） 【DemureBreaker】旧 389【UATFix4】旧 384
  // 【Collection】船に列車専用だった S 16:00・A 6:00・M 10:00 の行を追加し、Y の睡眠の行が Lock の変わり目で分かれる：船 385 行（旧 381）
  assert.equal(R.SCHEDULE_SOURCES.ship.rows, 436); // 【Dormy3】会話 3 本の分割で + 3 行（旧：433） // 【Lunch】会話 6 本の分割で + 6 行（旧：427） // 【Talk400】会話 7 本の分割で + 7 行（旧：420） // 【Banter】会話 16 本の分割で + 16 行（旧：404） // 【Nap】昼寝の行と会話の分割で + 8 行（旧：396） // 【Scouter】09:00・09:30 の行の分割で + 5 行（旧：391） // 【AromaNight】旧 390 // 【PonyWalk】旧 388 【UATFix4】旧 385
  assert.equal(RAW.train.length, 435); // 【Dormy3】会話 3 本の分割で + 3 行（旧：432） // 【Lunch】会話 6 本の分割で + 6 行（旧：426） // 【Talk400】会話 7 本の分割で + 7 行（旧：419） // 【Banter】会話 16 本の分割で + 16 行（旧：403） // 【Nap】昼寝の行と会話の分割で + 8 行（旧：395） // 【Scouter】09:00・09:30 の行の分割で + 5 行（旧：390） // 【AromaNight】旧 389 // 【PonyWalk】旧 387 【DemureBreaker】旧 389【UATFix4】旧 384
  assert.equal(RAW.ship.length, 436); // 【Dormy3】会話 3 本の分割で + 3 行（旧：433） // 【Lunch】会話 6 本の分割で + 6 行（旧：427） // 【Talk400】会話 7 本の分割で + 7 行（旧：420） // 【Banter】会話 16 本の分割で + 16 行（旧：404） // 【Nap】昼寝の行と会話の分割で + 8 行（旧：396） // 【Scouter】09:00・09:30 の行の分割で + 5 行（旧：391） // 【AromaNight】旧 390 // 【PonyWalk】旧 388 【Collection】旧 381【UATFix4】旧 385
  assert.throws(() => renderModule({ train: TSV.train }), /missing TSV for ship/, 'never generate only one vehicle');
});

test('every TSV row is preserved verbatim on both vehicles (name / time / place+(Lock) / dialogue / note / Lock)', () => {
  for (const v of VEH) {
    const byRow = new Map();
    for (const id of R.RESIDENT_IDS) for (let t = 0; t < 1440; t++) { const s = R.getResidentState(id, t, v); byRow.set(s.row, s); }
    assert.equal(byRow.size, RAW[v].length, `${v}: every row reachable`);
    for (const r of RAW[v]) {
      const s = byRow.get(r.row);
      const tag = `${v} row ${r.row}`;
      assert.equal(s.vehicle, v, tag);
      assert.equal(s.displayName, r.name, `${tag} name`);
      assert.equal(s.span.replace('–', '<=t<'), r.span, `${tag} span`);
      assert.equal(s.location + (s.locked ? '(Lock)' : ''), r.place, `${tag} place`);
      assert.equal(s.locked ? 'TRUE' : 'FALSE', r.lock, `${tag} Lock`);
      assert.equal(s.dialogue ?? '-', r.dialogue.replace(/\\n/g, '\n'), `${tag} dialogue`);
      assert.equal(s.note ?? '', r.note, `${tag} note`);
      assert.equal(s.sleeping, r.dialogue === '-', `${tag} sleeping`);
    }
  }
});

test('coverage: train 12,960 + ship 12,960 = 25,920 resolutions, exactly one match, gap 0, overlap 0', () => {
  let total = 0;
  for (const v of VEH) {
    const x = VALID[v];
    total += x.checked;
    assert.equal(x.checked, 12960, v);
    assert.deepEqual(x.gaps, [], `${v} gaps`);
    assert.deepEqual(x.overlaps, [], `${v} overlaps`);
    assert.deepEqual(x.mismatches, [], `${v} table vs inTimeRange`);
    assert.ok(x.ok, v);
  }
  assert.equal(total, 25920);
});

test('max occupancy per location <= 4 on both vehicles', () => {
  for (const v of VEH) {
    assert.deepEqual(VALID[v].overCapacity, [], v);
    assert.ok(VALID[v].maxOccupancy <= 4, `${v} max ${VALID[v].maxOccupancy}`);
    assert.equal(Object.values(R.getLocationOccupancy(750, v)).reduce((a, b) => a + b), 9);
  }
});

test('Room Lock rule (occupied AND all sleeping) == TSV Lock for every minute and room; empty rooms never lock', () => {
  for (const v of VEH) {
    assert.deepEqual(VALID[v].lockMismatches, [], `${v} lock mismatches`);
    assert.deepEqual(VALID[v].lockOutsideRoom, [], `${v} Lock outside rooms`);
    for (let t = 0; t < 1440; t++) for (const r of R.getAllRoomStates(t, v)) {
      assert.equal(r.locked, r.occupants.length > 0 && r.sleepingOccupants.length === r.occupants.length);
      assert.equal(r.locked, r.tsvLocked, `${v} ${r.roomId} ${t}`);
      if (!r.occupants.length) assert.equal(r.locked, false);
    }
  }
  // 独立した実装：生 TSV の行だけから導いた Lock とも一致
  for (const v of VEH) {
    const rows = RAW[v].map((r) => { const s = r.span.match(/(\d\d):(\d\d)<=t<(\d\d):(\d\d)/); return { ...r, a: +s[1] * 60 + +s[2], b: +s[3] * 60 + +s[4], loc: r.place.replace('(Lock)', '') }; });
    for (let t = 0; t < 1440; t++) for (const room of VEHICLE_CONFIG[v].rooms) {
      const occ = rows.filter((r) => r.loc === room && r.a <= t && t < r.b);
      const derived = occ.length > 0 && occ.every((r) => r.dialogue === '-');
      for (const r of occ) assert.equal(r.lock === 'TRUE', derived, `${v} ${room} ${t} row ${r.row}`);
    }
  }
});

test('Lock times match the spec (train §10 / ship §11), including nap locks', () => {
  // 【FullVoiceV5】v5：昼寝の Lock は無くなった（日中は全員にセリフがある）。深夜 0:30–0:45 はリンさんがラウンジへ → Room1 は空室で開く。
  //   船 Room4 08:00–12:00 は Sy だけが寝ている（H・D は外）→ Lock。旧：列車 Room2 23:00–24:00・Room3 08:00–12:00 / 15:00–16:00 など
  //   【UATFix】リンさんは 0:00–1:00 Room1 で起きている（Anki）→ 1:00 から睡眠。夜中の 15 分のラウンジは 4:30–4:45（旧：Room1 '00:00–00:30', '00:45–05:00'）
  assert.deepEqual(VALID.train.lockTimes, {
    Room1: ['01:00–04:30', '04:45–05:00'],
    Room2: ['00:00–05:00'],
    Room3: ['00:00–05:00'], // 【DemureBreaker】列車の D が 09:30–11:00 に Room 3 で起きている → A・Sy の二度寝でも Lock しない（旧：【UATFix4】['00:00–05:00', '09:45–10:15']）
  });
  assert.deepEqual(VALID.ship.lockTimes, {
    Room1: ['01:00–04:30', '04:45–05:00'], // 【UATFix】
    Room2: ['00:00–05:00'],
    Room3: ['00:00–05:00'], // 【Collection】A・M が 5:00 から自分の部屋で起きている（列車と同じ）→ 5:00 に開く（旧：'00:00–06:00'）
    Room4: ['00:00–05:00', '08:00–12:00'],
  });
});

test('room assignment: train Room1-3 (no Room4 / no Aft deck), ship Room1-4 + Aft Observation Deck (no Corridor)', () => {
  assert.deepEqual(R.getVehicleRooms('train'), ['Room1', 'Room2', 'Room3']);
  assert.deepEqual(R.getVehicleRooms('ship'), ['Room1', 'Room2', 'Room3', 'Room4']);
  const homes = (v) => {
    const h = {};
    for (const s of R.getAllResidentStates(m('0230'), v)) if (s.location.startsWith('Room')) (h[s.location] ??= []).push(s.code);
    return h;
  };
  // 【FullVoiceV5】02:30–02:45 は Y が深夜にラウンジへ（v5）→ 部屋にいない。旧：Room2 C・S・H・Y / 船 Room3 Y・A・M
  assert.deepEqual(homes('train'), { Room1: ['Rin'], Room2: ['C', 'S', 'H'], Room3: ['A', 'D', 'M'] }); // Sy は 02:30 Corridor
  assert.deepEqual(homes('ship'), { Room1: ['Rin'], Room2: ['C', 'S'], Room3: ['A', 'M'], Room4: ['H', 'D'] }); // Sy は 02:30 Aft deck
  assert.equal(at('Sy', '0900', 'train').location, 'Room3');
  assert.equal(at('Sy', '0900', 'ship').location, 'Room4');
  for (let t = 0; t < 1440; t++) {
    for (const s of R.getAllResidentStates(t, 'train')) assert.ok(!['Room4', 'Aft Observation Deck'].includes(s.location));
    for (const s of R.getAllResidentStates(t, 'ship')) assert.notEqual(s.location, 'Corridor');
  }
  assert.equal(at('Sy', '0230', 'ship').location, 'Aft Observation Deck');
  assert.equal(at('Sy', '0230', 'train').location, 'Corridor');
  assert.equal(R.getRoomState('Room4', 510, 'train'), null);
  assert.deepEqual(R.getResidentsInLocation('Room4', 510, 'train'), []);
  assert.deepEqual(R.getResidentsInLocation('Room4', 510, 'ship').map((s) => s.residentId), ['tiger']);
  assert.equal(R.getLocationState('Aft Observation Deck', 510, 'train'), null);
  // 【schedule 改定】Dさんは車内で歩かない（08:00–11:00 は Dining & Lounge で資格勉強）→ 08:30 の甲板は Yさんだけ
  assert.deepEqual(R.getResidentsInLocation('Aft Observation Deck', 510, 'ship').map((s) => s.code), ['Y']);
  assert.equal(R.getResidentState('D', 510, 'ship').location, 'Dining & Lounge');
  assert.equal(R.getResidentState('D', 510, 'train').location, 'Dining & Lounge');
});

test('08:30 — train Room3 OPEN (A awake, Sy asleep) / ship Room3 OPEN (A) + Room4 LOCK (Sy)', () => {
  // 【FullVoiceV5】v5 の A は 08:30 にセリフ（アメニティ）がある＝起きている → 列車 Room3・船 Room3 は開く。Sy は 08:00–13:00 睡眠
  //   旧：列車 Room3 LOCK（A・Sy 睡眠）/ 船 Room3 LOCK（A）
  const tr = R.getRoomState('Room3', m('0830'), 'train');
  assert.deepEqual({ locked: tr.locked, occupants: tr.occupants, sleepingOccupants: tr.sleepingOccupants }, { locked: false, occupants: ['cat', 'tiger'], sleepingOccupants: ['tiger'] });
  const s3 = R.getRoomState('Room3', m('0830'), 'ship');
  const s4 = R.getRoomState('Room4', m('0830'), 'ship');
  assert.deepEqual([s3.locked, s3.occupants], [false, ['cat']]);
  assert.deepEqual([s4.locked, s4.occupants], [true, ['tiger']]);
  for (const v of VEH) assert.deepEqual(R.getAllRoomStates(m('0830'), v).filter((r) => r.locked).map((r) => r.roomId), v === 'train' ? [] : ['Room4']);
});

test('15:30 — train Room3 OPEN (A, Sy awake) / ship Room3 OPEN (A) + Room4 OPEN (H, Sy awake)', () => {
  // 【FullVoiceV5】v5 は 15:30 も全員にセリフ（昼寝なし）。M は 15:30 Corridor / Aft（夕方の運動）。旧：列車 Room3・船 Room3 / Room4 は昼寝で LOCK
  // 【UATFix】M の運動を 14:00 へ移した → 15:30–16:00 の M は自分の部屋で休憩（セリフなし・sleeping）。A・Sy が起きているので Lock しない（旧：['cat', 'tiger']・船 ['cat']）
  assert.deepEqual(R.getRoomState('Room3', m('1530'), 'train').occupants, ['cat', 'tiger', 'rabbit']);
  assert.equal(R.getRoomState('Room3', m('1530'), 'train').locked, false);
  assert.equal(R.getRoomState('Room2', m('1530'), 'train').locked, false, 'train Room2: C・H awake');
  assert.deepEqual(R.getRoomState('Room3', m('1530'), 'ship').occupants, ['cat', 'rabbit']); // 【UATFix】旧：['cat']
  assert.deepEqual(R.getRoomState('Room4', m('1530'), 'ship').occupants, ['duck', 'tiger']);
  assert.equal(R.getRoomState('Room3', m('1530'), 'ship').locked, false);
  assert.equal(R.getRoomState('Room4', m('1530'), 'ship').locked, false);
});

test('21:30 — train Room2 OPEN (C, S, H, Y awake) / ship Room2 OPEN (C, S awake)', () => {
  // 【FullVoiceV5】v5 の C・S は 23:30 まで起きている（21:00 Sさんと雑談 / Cさんと雑談）。旧：C・S は 21:00 から睡眠・船 Room2 LOCK
  const tr = R.getRoomState('Room2', m('2130'), 'train');
  assert.equal(tr.locked, false);
  assert.deepEqual(tr.occupants, ['monkey', 'squirrel', 'duck', 'dog']);
  assert.deepEqual(tr.sleepingOccupants, []);
  const sh = R.getRoomState('Room2', m('2130'), 'ship');
  assert.equal(sh.locked, false);
  assert.deepEqual(sh.occupants, ['monkey', 'squirrel']);
  assert.equal(at('C', '2130', 'train').locked, false);
  assert.equal(at('C', '2130', 'ship').locked, false);
});

test('23:30 — every room OPEN on both (all awake until 24:00 in v5); Sy on the corridor / Aft deck; 00:00 LOCK', () => {
  // 【FullVoiceV5】v5 は全員 23:30–24:00 に「就寝」前のセリフがある（起きている）→ 23:30 はどの部屋も開く。00:00 から睡眠・Lock
  //   旧：Room2 LOCK（列車 23:00〜・船 21:00〜）・船 Room3 は Y だけ睡眠
  assert.deepEqual(R.getRoomState('Room2', m('2330'), 'train').occupants, ['monkey', 'squirrel', 'duck', 'dog']);
  assert.equal(R.getRoomState('Room2', m('2330'), 'train').locked, false);
  assert.deepEqual(R.getRoomState('Room2', m('2330'), 'ship').occupants, ['monkey', 'squirrel']);
  assert.equal(R.getRoomState('Room2', m('2330'), 'ship').locked, false);
  const s3 = R.getRoomState('Room3', m('2330'), 'ship');
  assert.deepEqual([s3.locked, s3.occupants, s3.sleepingOccupants], [false, ['dog', 'cat', 'rabbit'], []]);
  const s4 = R.getRoomState('Room4', m('2330'), 'ship');
  assert.deepEqual([s4.locked, s4.occupants, s4.sleepingOccupants], [false, ['duck', 'pony'], []]);
  // 【UATFix3】Sy は 22:30–24:00 Dining & Lounge（散歩と関係のないセリフ。旧：船 'Aft Observation Deck'・列車 'Corridor'）
  assert.equal(at('Sy', '2330', 'ship').location, 'Dining & Lounge');
  assert.equal(at('Sy', '2330', 'train').location, 'Dining & Lounge');
  assert.equal(R.getRoomState('Room3', m('2330'), 'train').locked, false);
  // 【UATFix】0:00–1:00 はリンさんが Room1 で起きている（Anki）→ 00:00 は Room1 だけ開く・01:00 は全室 Lock（旧：00:00 で全室 Lock）
  for (const v of VEH) assert.deepEqual(R.getAllRoomStates(0, v).filter((r) => !r.locked).map((r) => r.roomId), ['Room1'], `${v} 00:00 Room1 open`);
  for (const v of VEH) assert.deepEqual(R.getAllRoomStates(60, v).filter((r) => !r.locked).map((r) => r.roomId), [], `${v} 01:00 all rooms LOCK`);
});

test('boundaries: half-open intervals on both vehicles', () => {
  const pairs = [['0459', '0500'], ['0559', '0600'], ['0659', '0700'], ['1159', '1200'], ['1259', '1300'], ['1759', '1800'], ['1859', '1900'], ['2059', '2100'], ['2259', '2300'], ['2359', '0000']];
  for (const v of VEH) for (const [b, a] of pairs) for (const id of R.RESIDENT_IDS) for (const hhmm of [b, a]) {
    const found = R.findMatchingStates(id, m(hhmm), v);
    assert.equal(found.length, 1, `${v} ${id} ${hhmm}`);
    assert.ok(found[0].startMinutes <= m(hhmm) && m(hhmm) < found[0].endMinutes);
  }
  // 【FullVoiceV5】Lock 境界（v5）：Room2 は 05:00 に開く・Room1 は 0:30 に開いて 0:45 に閉じる（リンさんの深夜のラウンジ）・船 Room4 は 12:00 に開く
  //   旧：船 Room2 21:00〜・列車 Room2 23:00〜・列車 Room3 〜12:00
  assert.equal(R.getRoomState('Room2', m('0459'), 'ship').locked, true);
  assert.equal(R.getRoomState('Room2', m('0500'), 'ship').locked, false);
  // 【UATFix】Room1：0:00–1:00 はリンさんが起きている → 1:00 に閉じ、4:30 に開いて 4:45 に閉じる（旧：0029 true / 0030 false / 0044 false / 0045 true）
  assert.equal(R.getRoomState('Room1', m('0059'), 'train').locked, false);
  assert.equal(R.getRoomState('Room1', m('0100'), 'train').locked, true);
  assert.equal(R.getRoomState('Room1', m('0429'), 'train').locked, true);
  assert.equal(R.getRoomState('Room1', m('0430'), 'train').locked, false);
  assert.equal(R.getRoomState('Room1', m('0444'), 'train').locked, false);
  assert.equal(R.getRoomState('Room1', m('0445'), 'train').locked, true);
  // 【Collection】船の Room3 は 5:00 に開く（A・M が起きて自分の部屋にいる。旧：0559 true / 0600 false）
  assert.equal(R.getRoomState('Room3', m('0459'), 'ship').locked, true);
  assert.equal(R.getRoomState('Room3', m('0500'), 'ship').locked, false);
  assert.equal(R.getRoomState('Room4', m('1159'), 'ship').locked, true);
  assert.equal(R.getRoomState('Room4', m('1200'), 'ship').locked, false);
});

test('special events (12:00 red smoke / 18:30 green smoke) on both vehicles, exact lines', () => {
  // 【FullVoiceV5】v5：赤い煙の既存セリフは 12:00–12:30、12:30–13:00 は「その後」の新しい行。ラウンジには Y（昼食）も。18:30 は Sy（夕食）も
  //   各住人の確認する時刻・セリフは v5 の行に合わせた（旧：12:30 の 3 人・C 08:00 岡山・S 06:30 ドングリ・H 08:00 日本史好き など）
  const star = '⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️';
  assert.deepEqual([...star].map((c) => c.codePointAt(0).toString(16)), ['2b50', 'fe0f', '15ea', '15dd', '157c', '15f4', '144e', '4e05', '15e9', '49', '2b50', 'fe0f']);
  for (const v of VEH) {
    assert.deepEqual(R.getResidentsInLocation('Dining & Lounge', 720, v).map((s) => s.code), ['Rin', 'C', 'S', 'Y'], v);
    assert.deepEqual(R.getResidentsInLocation('Dining & Lounge', m('1830'), v).map((s) => s.code), ['Rin', 'H', 'Sy'], v);
    assert.equal(at('Rin', '1200', v).dialogue, 'ちょ、ちょっと待ってください。赤い煙が出ていますけど……！？');
    // 新しい TSV では「！ 」の後ろが半角スペース（Phase 2 の TSV は全角スペース U+3000）。TSV どおり保持
    assert.equal(at('C', '1200', v).dialogue, `${star}先生、これ食べてみて！ 赤い煙はサービスだよ！`);
    assert.equal(at('S', '1200', v).dialogue, 'リン師匠、遠慮はいりません。赤い煙が出ているだけですから。');
    assert.equal(at('Rin', '1230', v).dialogue, '何でこの子たちは私に妙なものを食べさせようとするのかしら。。。'); // 【UATFix】再収録の確定原稿（旧：'何であの子たちは…'）
    assert.equal(at('Rin', '1830', v).dialogue, '今度は緑色ですか！？ これ、本当に食べ物なんですよね……？');
    assert.equal(at('H', '1830', v).dialogue, 'リン先生、今夜はこちらをどうぞ。緑の煙が出ていますが、味は保証します。');
    assert.ok(at('C', '0700', v).dialogue.includes(`${star}先生`));
    assert.ok(at('C', '0700', v).dialogue.includes('岡山'));
    assert.ok(at('S', '0630', v).dialogue.includes('ドングリ'));
    assert.ok(at('S', '1030', v).dialogue.includes('博物館'));
    assert.equal(at('H', '0700', v).note, '【既存収録済み・本文変更禁止】日本史好き');
    assert.equal(at('Y', '1000', v).note, '【既存収録済み・本文変更禁止】書道');
    assert.ok(at('A', '2000', v).dialogue.includes('飛行機'));
    assert.ok(at('D', '1830', v).dialogue.includes('資格'));
    assert.ok(/献立|作ろう/.test(at('Sy', '1600', v).dialogue));
    assert.ok(at('M', '0700', v).dialogue.includes('ニンジン'));
    assert.ok(at('M', '1945', v).dialogue.includes('お城')); // 【UATFix】お城のセリフ（既存音声）は 19:45–20:00 へ（旧：'1900'）
  }
  assert.equal(at('Sy', '0200', 'ship').dialogue, 'この時間なら誰もいませんね。少し歩いて、お腹を空かせてきます。');
  assert.equal(at('Sy', '0200', 'train').dialogue, 'この時間なら誰もいませんね。少し歩いて、お腹を空かせてきます。');
});

test('vehicle selection: explicit train/ship, invalid → null (never silently train), omitted → provider context', () => {
  assert.equal(R.getResidentState('S', 510, 'bus'), null);
  assert.equal(R.getResidentState('S', 510, 'TRAIN'), null);
  assert.equal(R.getResidentState('S', 510, null), null);
  assert.deepEqual(R.getAllResidentStates(510, 'plane'), []);
  assert.equal(R.getRoomState('Room1', 510, ''), null);
  // provider 未登録 → 乗り物は未確定 → null
  R.setVehicleProvider(null);
  assert.equal(R.getVehicleContext().vehicle, null);
  assert.equal(R.getResidentState('S', 510), null);
  // provider 登録 → 省略時はその乗り物
  let cur = { vehicle: 'ship', source: 'test' };
  R.setVehicleProvider(() => cur);
  assert.equal(R.getResidentState('Sy', 510).location, 'Room4');
  cur = { vehicle: 'train', source: 'test' };
  assert.equal(R.getResidentState('Sy', 510).location, 'Room3');
  cur = { vehicle: 'boat', source: 'test' };
  assert.equal(R.getVehicleContext().vehicle, null, 'provider returning an unknown vehicle → undetermined');
  R.setVehicleProvider(null);
});

test('API: shared resident IDs, aliases, invalid minutes, caching per vehicle, no km', () => {
  assert.deepEqual(R.RESIDENT_IDS, ['rin', 'monkey', 'squirrel', 'duck', 'dog', 'cat', 'pony', 'tiger', 'rabbit']);
  assert.equal(R.resolveResidentId('S'), 'squirrel');
  assert.equal(R.resolveResidentId('Sy'), 'tiger');
  assert.equal(R.resolveResidentId('s'), null);
  for (const v of VEH) {
    assert.equal(R.getResidentState('S', 1440, v), null);
    assert.equal(R.getResidentState('S', -1, v), null);
    assert.equal(R.getResidentState('S', 12.5, v), null);
    assert.equal(R.getAllResidentStates(1005, v), R.getAllResidentStates(1005, v), 'cached');
    assert.deepEqual(R.getAllResidentStates(1005, v).map((x) => x.code), ['Rin', 'C', 'S', 'H', 'Y', 'A', 'D', 'Sy', 'M']);
    assert.ok(Object.isFrozen(R.getResidentState('S', 1005, v)));
  }
  assert.notEqual(R.getAllResidentStates(1005, 'train'), R.getAllResidentStates(1005, 'ship'));
  const s = R.getResidentState('S', 1005, 'train');
  // 【schedule 改定】列車の S は 15:00–16:00 Corridor、16:00–17:00 は Room2 で運動後の休憩（16:45 は Room2）
  // 【FullVoiceV5】v5：列車・船とも 16:30–17:00 は Room2（水分補給）。15:30–16:00 は Corridor / Aft（運動）。船の 16:00–16:30 は Aft の続き
  assert.deepEqual([s.location, s.startMinutes, s.endMinutes, s.dialogue], ['Room2', 990, 1020, 'Mさんは山城で足腰を鍛えているんですね。今度一緒に登ってみたいです。']);
  assert.deepEqual([R.getResidentState('S', 930, 'train').location, R.getResidentState('S', 930, 'train').dialogue], ['Corridor', '歩数計を持たずに散歩すると、ちょっと損した気分になるんですよね。運動量は変わらないんですけど。']);
  assert.equal(R.getResidentState('S', 1005, 'ship').location, 'Room2');
  assert.equal(R.getResidentState('S', 975, 'ship').location, 'Room2'); // 【Collection】船も列車と同じ 16:00–16:30 Room2（旧：'Aft Observation Deck'）
  assert.equal(R.getResidentState('S', 975, 'train').location, 'Room2');
  const c = createScheduleClock({ search: '?time=1645&km=750' }).getScheduleTime();
  assert.equal(R.getAllResidentStates(c.minutesOfDay, 'ship'), R.getAllResidentStates(1005, 'ship'));
});

test('sleep / dialogue normalization is explicit (dialogue null ⇔ sleeping)', () => {
  for (const v of VEH) for (const id of R.RESIDENT_IDS) for (let t = 0; t < 1440; t++) {
    const s = R.getResidentState(id, t, v);
    assert.equal(s.dialogue === null, s.sleeping);
  }
});

test('generator rejects malformed TSV (incl. Lock rule violations) without fixing data', () => {
  const tr = TSV.train;
  const sh = TSV.ship;
  // 【FullVoiceV5】v5 の行（リンさん 05:00–05:30 など）で同じ検査をする（旧：05:00<=t<06:00）
  assert.throws(() => buildScheduleFromTsv(tr.replace('リンさん\t05:00<=t<05:30', 'リンさん\t05:01<=t<05:30'), 'train'), /gap/);
  assert.throws(() => buildScheduleFromTsv(tr.replace('リンさん\t05:00<=t<05:30', 'リンさん\t04:59<=t<05:30'), 'train'), /overlap/);
  assert.throws(() => buildScheduleFromTsv(tr, 'bus'), /unknown vehicle/);
  assert.throws(() => buildScheduleFromTsv(tr.replace('\tCorridor\t', '\tRoom4\t'), 'train'), /not valid for train/);
  assert.throws(() => buildScheduleFromTsv(sh.replace('\tAft Observation Deck\t', '\tCorridor\t'), 'ship'), /not valid for ship/);
  // 【FullVoiceV5】v5 ではセリフの中にも「Mさん」が出る → 行頭のキャラ名を置き換える（旧：最初の 'Mさん'）
  assert.throws(() => buildScheduleFromTsv(tr.replace('\nMさん\t', '\nXさん\t'), 'train'), /unknown character/);
  // Lock 列と (Lock) 表記の食い違い
  // 【FullVoiceV5】v5 の睡眠の備考は「睡眠・入室不可」（旧：就寝・入室不可）
  assert.throws(() => buildScheduleFromTsv(tr.replace('Room1(Lock)\t-\t睡眠・入室不可\tTRUE', 'Room1(Lock)\t-\t睡眠・入室不可\tFALSE'), 'train'), /disagrees with Lock/);
  // 【FullVoiceV5】v5 の睡眠の行で同じ 2 種類の違反を作る（旧：C 21:00–23:00 の行）
  // Lock ルール違反：列車 08:00-13:00 の Sy を Lock にする（同室の A が起きている）
  // 【DemureBreaker】二度寝の間も D が Room 3 にいるので Sy の睡眠の行は 08:00–13:00 の 1 行に戻った（【UATFix4】では 08:00<=t<09:45）
  assert.throws(() => buildScheduleFromTsv(tr.replace('Syさん\t08:00<=t<13:00\tRoom3\t-\t睡眠状態\tFALSE', 'Syさん\t08:00<=t<13:00\tRoom3(Lock)\t-\t睡眠状態\tTRUE'), 'train'), /Room Lock rule mismatch/);
  // Lock ルール違反：全員寝ているのに Lock していない（船 Room4 08:00-12:00 の Sy）
  assert.throws(() => buildScheduleFromTsv(sh.replace('Syさん\t08:00<=t<12:00\tRoom4(Lock)\t-\t睡眠・入室不可\tTRUE', 'Syさん\t08:00<=t<12:00\tRoom4\t-\t睡眠・入室不可\tFALSE'), 'ship'), /Room Lock rule mismatch/);
  assert.throws(() => buildScheduleFromTsv(tr.replace('Lock\n', 'Lck\n'), 'train'), /header/);
});
