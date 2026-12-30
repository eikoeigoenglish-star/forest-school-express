// 【Talk400】通常会話 400 件・Y との対面の席（2026-12-30）を戻す（= b4e63f9 の文字列へ）。
//   replacements.json は python3 tools/build_phase_revert.py talk400 【Talk400 b4e63f9 が作る。revertBanter の最初に呼ぶ
import { readFileSync } from 'node:fs';
import { revertLunch } from '../lunch/revert.mjs'; // 【Lunch】先に戻す
export const TALK400_NEW_FILES = JSON.parse(readFileSync(new URL('files.json', import.meta.url), 'utf8')).new;
const R = JSON.parse(readFileSync(new URL('replacements.json', import.meta.url), 'utf8'));
export function revertTalk400(s) {
  if (typeof s !== 'string') return s;
  s = revertLunch(s); // 【Lunch】
  for (const r of R) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
