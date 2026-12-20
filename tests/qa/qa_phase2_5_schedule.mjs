// Phase 2.5: 列車・船の住人スケジュール全数 QA レポート（node tests/qa/qa_phase2_5_schedule.mjs [outDir]）
import { writeFileSync, mkdirSync } from 'node:fs';
import * as R from '../../js/residentschedule.js';
import { parseHHMM } from '../../js/scheduleclock.js';

const out = process.argv[2] || 'qa/phase2_5';
mkdirSync(out, { recursive: true });
const VEH = ['train', 'ship'];
const t0 = performance.now();
const V = Object.fromEntries(VEH.map((v) => [v, R.validateResidentSchedule({ vehicle: v })]));
const ms = performance.now() - t0;
const N = 200000;
const t1 = performance.now();
for (let i = 0; i < N; i++) R.getResidentState(R.RESIDENT_IDS[i % 9], i % 1440, i & 1 ? 'ship' : 'train');
const perLookupUs = ((performance.now() - t1) / N) * 1000;

const KEY = ['0230', '0530', '0830', '0930', '1130', '1230', '1530', '1630', '1830', '2130', '2330'];
const snap = (hhmm, v) => {
  const m = parseHHMM(hhmm);
  return {
    residents: R.getAllResidentStates(m, v).map((s) => ({ id: s.residentId, code: s.code, location: s.location, locked: s.locked, sleeping: s.sleeping, dialogue: s.dialogue, note: s.note, row: s.row })),
    rooms: R.getAllRoomStates(m, v).map((r) => ({ roomId: r.roomId, locked: r.locked, occupants: r.occupants, sleepingOccupants: r.sleepingOccupants })),
  };
};
const key = Object.fromEntries(KEY.map((h) => [h, Object.fromEntries(VEH.map((v) => [v, snap(h, v)]))]));
const total = VEH.reduce((a, v) => a + V[v].checked, 0);
const result = {
  sources: R.SCHEDULE_SOURCES,
  totalResolutions: total,
  perVehicle: Object.fromEntries(VEH.map((v) => [v, {
    ok: V[v].ok, checked: V[v].checked, gaps: V[v].gaps.length, overlaps: V[v].overlaps.length, tableMismatches: V[v].mismatches.length,
    maxOccupancy: V[v].maxOccupancy, overCapacity: V[v].overCapacity, lockMismatches: V[v].lockMismatches, lockOutsideRoom: V[v].lockOutsideRoom, lockTimes: V[v].lockTimes,
  }])),
  validateMs: Math.round(ms), perLookupMicroseconds: Math.round(perLookupUs * 1000) / 1000, keyTimes: key,
};
writeFileSync(`${out}/schedule_qa.json`, JSON.stringify(result, null, 1));
const sh = (l) => ({ 'Dining & Lounge': 'Dining', 'View Room': 'View', 'Aft Observation Deck': 'Aft Deck' }[l] ?? l);
const md = [
  '# Phase 2.5 schedule QA（自動生成：node tests/qa/qa_phase2_5_schedule.mjs）', '',
  ...VEH.map((v) => `- ${v}: \`${R.SCHEDULE_SOURCES[v].file}\` (${R.SCHEDULE_SOURCES[v].rows} rows, sha256 ${R.SCHEDULE_SOURCES[v].sha256.slice(0, 12)}…)`), '',
  '| check | train | ship |', '|---|---|---|',
  `| resolutions (9 × 1440) | ${V.train.checked} | ${V.ship.checked} |`,
  `| gaps | ${V.train.gaps.length} | ${V.ship.gaps.length} |`,
  `| overlaps | ${V.train.overlaps.length} | ${V.ship.overlaps.length} |`,
  `| table ↔ inTimeRange mismatches | ${V.train.mismatches.length} | ${V.ship.mismatches.length} |`,
  `| max occupancy (limit 4) | ${V.train.maxOccupancy} | ${V.ship.maxOccupancy} |`,
  `| over capacity minutes | ${V.train.overCapacity.length} | ${V.ship.overCapacity.length} |`,
  `| Lock rule mismatches | ${V.train.lockMismatches.length} | ${V.ship.lockMismatches.length} |`,
  `| Lock outside rooms | ${V.train.lockOutsideRoom.length} | ${V.ship.lockOutsideRoom.length} |`,
  `| **total resolutions** | **${total}** | |`, '',
  `full validation ${Math.round(ms)} ms (QA only) / lookup ${result.perLookupMicroseconds} µs`, '',
  '## Room Lock times (derived from occupants; equal to TSV Lock column)', '',
  '| room | train | ship |', '|---|---|---|',
  ...['Room1', 'Room2', 'Room3', 'Room4'].map((r) => `| ${r} | ${V.train.lockTimes[r]?.join(', ') ?? '(no room)'} | ${V.ship.lockTimes[r]?.join(', ') ?? '(no room)'} |`), '',
  '## key times (train vs ship)', '',
  ...KEY.flatMap((h) => [`### ${h.slice(0, 2)}:${h.slice(2)}`, '',
    ...VEH.map((v) => `- **${v.toUpperCase()}** rooms: ${key[h][v].rooms.map((r) => `${r.roomId} ${r.locked ? '**LOCK**' : 'open'} [${r.occupants.map((id) => R.RESIDENT_INFO[id].code).join(',')}]`).join(' · ')}`), '',
    '| who | train | ship |', '|---|---|---|',
    ...R.RESIDENT_IDS.map((id, i) => {
      const a = key[h].train.residents[i]; const b = key[h].ship.residents[i];
      const f = (s) => `${sh(s.location)}${s.locked ? ' LOCK' : ''}${s.sleeping ? ' SLEEP' : ''} — ${s.dialogue ?? '-'} (row ${s.row})`;
      return `| ${a.code} | ${f(a)} | ${f(b)} |`;
    }), '']),
].join('\n');
writeFileSync(`${out}/schedule_qa.md`, md);
console.log(md.split('\n').slice(0, 30).join('\n'));
process.exit(VEH.every((v) => V[v].ok) && total === 25920 ? 0 : 1);
