// 【Perf4】負荷の既定値を⑤に（2026-12-22：aa なし・pr 1.25・idle 3 秒・車内 fps 45）の production の差分を戻す（= URL で試せる版 5a86017 の文字列へ）。
//   replacements.json は python3 tools/build_phase_revert.py perf4 【Perf4 5a86017 が作る。revertPerf3 の最初に呼ぶ（既存テストの md5 の期待値は変えない）
import { readFileSync } from 'node:fs';
import { revertSyBlue } from '../syblue/revert.mjs'; // 【SyBlue】先に Sy 17:00 の差し替えの差分を戻す
const here = new URL('.', import.meta.url);
export const PERF4_FILES = JSON.parse(readFileSync(new URL('files.json', here), 'utf8'));
export const PERF4_CHANGED_FILES = PERF4_FILES.changed;
export const PERF4_REPLACEMENTS = JSON.parse(readFileSync(new URL('replacements.json', here), 'utf8'));
export function revertPerf4(s) {
  if (typeof s !== 'string') return s;
  s = revertSyBlue(s); // 【SyBlue】
  for (const r of PERF4_REPLACEMENTS) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
