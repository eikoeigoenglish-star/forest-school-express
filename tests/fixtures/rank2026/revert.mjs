// 【Rank2026】DOHENTAI RANKING 2026 の確定値（2027-01-01）を戻す（= 48ade43 の文字列へ）。
//   replacements.json は python3 tools/build_phase_revert.py rank2026 【Rank2026 48ade43 が作る。revertSwap4 の最初に呼ぶ
import { readFileSync } from 'node:fs';
import { revertDormy3 } from '../dormy3/revert.mjs'; // 【Dormy3】先に戻す
const R = JSON.parse(readFileSync(new URL('replacements.json', import.meta.url), 'utf8'));
export function revertRank2026(s) {
  if (typeof s !== 'string') return s;
  s = revertDormy3(s); // 【Dormy3】
  for (const r of R) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
