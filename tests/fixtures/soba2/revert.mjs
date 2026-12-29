// 【Soba2】年越しそばの追加と Sy の席の変更（2026-12-29）を戻す（= 5ac2a7d の文字列へ）。
//   replacements.json は python3 tools/build_phase_revert.py soba2 【Soba2 5ac2a7d が作る。revertSoba の最初に呼ぶ
import { readFileSync } from 'node:fs';
import { revertJoya } from '../joya/revert.mjs'; // 【Joya】先に戻す
const R = JSON.parse(readFileSync(new URL('replacements.json', import.meta.url), 'utf8'));
export function revertSoba2(s) {
  if (typeof s !== 'string') return s;
  s = revertJoya(s); // 【Joya】
  for (const r of R) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
