#!/usr/bin/env node
// 【FullVoiceV5】v5 スケジュールの「承認済みの表」（Lock 区間・movement zone の分ごとの在席）を tests/fixtures/fullvoicev5/ に書き出す。
//   旧スケジュールの表（tests/fixtures/schedule_revision/）は残し、v5 の表を別に持つ。TSV を変えたら再実行して差分を確認する
import { writeFileSync } from 'node:fs';
import { validateResidentSchedule, getAllResidentStates, RESIDENT_INFO } from '../js/residentschedule.js';
// 【UATFix】引数 uatfix：UAT 後の表を tests/fixtures/uatfix/*_uatfix.csv に書き出す（v5 の表は残す）
// 【UATFix3】引数 uatfix3：Sy の夜の Dining & Lounge を反映した表を tests/fixtures/uatfix3/*_uatfix3.csv に書き出す
const tag = ['uatfix', 'uatfix3', 'collection', 'uatfix4', 'demure'].includes(process.argv[2]) ? process.argv[2] : 'v5'; // 【Collection】collection も【UATFix4】uatfix4 も【DemureBreaker】demure も
const out = new URL(tag === 'v5' ? '../tests/fixtures/fullvoicev5/' : `../tests/fixtures/${tag}/`, import.meta.url);
const L = ['vehicle,room,v5'];
for (const v of ['train', 'ship']) for (const [room, t] of Object.entries(validateResidentSchedule({ vehicle: v }).lockTimes)) L.push(`${v},${room},"${t.join(' / ')}"`);
writeFileSync(new URL(`lock_intervals_${tag}.csv`, out), L.join('\n') + '\n');
const f = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const M = ['minute,time,train_corridor_count,train_corridor_residents,ship_aft_count,ship_aft_residents'];
for (let m = 0; m < 1440; m++) {
  const t = getAllResidentStates(m, 'train').filter((s) => s.location === 'Corridor').map((s) => RESIDENT_INFO[s.residentId].code);
  const s = getAllResidentStates(m, 'ship').filter((x) => x.location === 'Aft Observation Deck').map((x) => RESIDENT_INFO[x.residentId].code);
  M.push(`${m},${f(m)},${t.length},${t.join('+')},${s.length},${s.join('+')}`);
}
writeFileSync(new URL(`movement_occupancy_${tag}.csv`, out), M.join('\n') + '\n');
console.log(`wrote lock_intervals_${tag}.csv, movement_occupancy_${tag}.csv`);
