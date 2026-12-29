// 【Scouter】午前の会話改修と測定器（2026-12-29）を戻す（= 9647c07 の文字列へ）。
//   replacements.json は python3 tools/build_phase_revert.py scouter 【Scouter 9647c07 が作る。revertJoya の最初に呼ぶ
import { readFileSync } from 'node:fs';
import { revertSleepPose } from '../sleeppose/revert.mjs'; // 【SleepPose】先に戻す
export const SCOUTER_NEW_FILES = JSON.parse(readFileSync(new URL('files.json', import.meta.url), 'utf8')).added;
const R = JSON.parse(readFileSync(new URL('replacements.json', import.meta.url), 'utf8'));
export function revertScouter(s) {
  if (typeof s !== 'string') return s;
  s = revertSleepPose(s); // 【SleepPose】
  for (const r of R) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
