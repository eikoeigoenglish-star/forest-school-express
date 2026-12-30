// 【Nap】13:30–15:00 の昼寝（2026-12-30）を戻す（= e643641 の文字列へ）。
//   replacements.json は python3 tools/build_phase_revert.py nap 【Nap e643641 が作る。revertSleepPose の最初に呼ぶ
import { readFileSync } from 'node:fs';
import { revertBanter } from '../banter/revert.mjs'; // 【Banter】先に戻す
export const NAP_NEW_FILES = JSON.parse(readFileSync(new URL('files.json', import.meta.url), 'utf8')).new;
const R = JSON.parse(readFileSync(new URL('replacements.json', import.meta.url), 'utf8'));
export function revertNap(s) {
  if (typeof s !== 'string') return s;
  s = revertBanter(s); // 【Banter】
  for (const r of R) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
