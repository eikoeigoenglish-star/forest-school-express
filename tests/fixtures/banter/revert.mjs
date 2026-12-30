// 【Banter】掛け合い 16 本（2026-12-30）を戻す（= 259872d の文字列へ）。
//   replacements.json は python3 tools/build_phase_revert.py banter 【Banter 259872d が作る。revertNap の最初に呼ぶ
import { readFileSync } from 'node:fs';
export const BANTER_NEW_FILES = JSON.parse(readFileSync(new URL('files.json', import.meta.url), 'utf8')).new;
const R = JSON.parse(readFileSync(new URL('replacements.json', import.meta.url), 'utf8'));
export function revertBanter(s) {
  if (typeof s !== 'string') return s;
  for (const r of R) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
