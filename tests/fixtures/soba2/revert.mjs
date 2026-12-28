// 【Soba2】年越しそばの追加と Sy の席の変更（2026-12-29）を戻す（= 5ac2a7d の文字列へ）。
//   replacements.json は python3 tools/build_phase_revert.py soba2 【Soba2 5ac2a7d が作る。revertSoba の最初に呼ぶ
import { readFileSync } from 'node:fs';
const R = JSON.parse(readFileSync(new URL('replacements.json', import.meta.url), 'utf8'));
export function revertSoba2(s) {
  if (typeof s !== 'string') return s;
  for (const r of R) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
