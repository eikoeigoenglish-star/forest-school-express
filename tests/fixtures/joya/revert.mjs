// 【Joya】除夜の鐘の C の席の変更（2026-12-29）を戻す（= 174ee53 の文字列へ）。
//   replacements.json は python3 tools/build_phase_revert.py joya 【Joya 174ee53 が作る。revertSoba2 の最初に呼ぶ
import { readFileSync } from 'node:fs';
import { revertScouter } from '../scouter/revert.mjs'; // 【Scouter】先に戻す
const R = JSON.parse(readFileSync(new URL('replacements.json', import.meta.url), 'utf8'));
export function revertJoya(s) {
  if (typeof s !== 'string') return s;
  s = revertScouter(s); // 【Scouter】
  for (const r of R) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
