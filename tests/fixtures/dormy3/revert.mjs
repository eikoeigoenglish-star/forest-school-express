// 【Dormy3】A の新しい会話 3 本（2027-01-01）を戻す（= 4fd3b21 の文字列へ）。
//   replacements.json は python3 tools/build_phase_revert.py dormy3 【Dormy3 4fd3b21 が作る。revertRank2026 の最初に呼ぶ
import { readFileSync } from 'node:fs';
const R = JSON.parse(readFileSync(new URL('replacements.json', import.meta.url), 'utf8'));
export function revertDormy3(s) {
  if (typeof s !== 'string') return s;
  for (const r of R) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
