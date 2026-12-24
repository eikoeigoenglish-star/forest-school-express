// 【SyBlue】Sy 17:00 の「緑」→「青」（2026-12-23）の production の差分を戻す（= MapSeto の版 55b8afd の文字列へ）。
//   replacements.json は python3 tools/build_phase_revert.py syblue 【SyBlue 55b8afd が作る。revertPerf4 の最初に呼ぶ（既存テストの md5 の期待値は変えない）
import { readFileSync } from 'node:fs';
import { revertPonyWalk } from '../ponywalk/revert.mjs'; // 【PonyWalk】先に D の散歩の差分を戻す
const here = new URL('.', import.meta.url);
export const SYBLUE_FILES = JSON.parse(readFileSync(new URL('files.json', here), 'utf8'));
export const SYBLUE_NEW_FILES = SYBLUE_FILES.new;
export const SYBLUE_REPLACEMENTS = JSON.parse(readFileSync(new URL('replacements.json', here), 'utf8'));
export function revertSyBlue(s) {
  if (typeof s !== 'string') return s;
  s = revertPonyWalk(s); // 【PonyWalk】
  for (const r of SYBLUE_REPLACEMENTS) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
