// 【Soba】大晦日 12:00-21:00 の Sy の台詞と音声の差し替え（2026-12-29）を戻す（= 4131064 の文字列へ）。
//   replacements.json は python3 tools/build_phase_revert.py soba 【Soba 4131064 が作る。revertOsoji の最初に呼ぶ
import { readFileSync } from 'node:fs';
const R = JSON.parse(readFileSync(new URL('replacements.json', import.meta.url), 'utf8'));
export function revertSoba(s) {
  if (typeof s !== 'string') return s;
  for (const r of R) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
