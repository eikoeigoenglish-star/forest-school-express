// 【SleepPose】寝姿の改善（2026-12-30）を戻す（= b61d85b の文字列へ）。
//   replacements.json は python3 tools/build_phase_revert.py sleeppose 【SleepPose b61d85b が作る。revertScouter の最初に呼ぶ
import { readFileSync } from 'node:fs';
import { revertNap } from '../nap/revert.mjs'; // 【Nap】先に戻す
export const SLEEPPOSE_NEW_FILES = JSON.parse(readFileSync(new URL('files.json', import.meta.url), 'utf8')).new;
const R = JSON.parse(readFileSync(new URL('replacements.json', import.meta.url), 'utf8'));
export function revertSleepPose(s) {
  if (typeof s !== 'string') return s;
  s = revertNap(s); // 【Nap】
  for (const r of R) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
