// 【Lunch】昼食イベントの拡充・通常会話 406 件（2026-12-30）を戻す（= a268a3d の文字列へ）。
//   replacements.json は python3 tools/build_phase_revert.py lunch 【Lunch a268a3d が作る。revertTalk400 の最初に呼ぶ
import { readFileSync } from 'node:fs';
import { revertSwap4 } from '../swap4/revert.mjs'; // 【Swap4】先に戻す
export const LUNCH_NEW_FILES = JSON.parse(readFileSync(new URL('files.json', import.meta.url), 'utf8')).new;
const R = JSON.parse(readFileSync(new URL('replacements.json', import.meta.url), 'utf8'));
export function revertLunch(s) {
  if (typeof s !== 'string') return s;
  s = revertSwap4(s); // 【Swap4】
  for (const r of R) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
