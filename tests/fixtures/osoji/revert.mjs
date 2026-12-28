// 【Osoji】2026-12-27：12/29 限定「大掃除スペシャル」の production の差分を戻す（= Geo400 の版 7ddbb96 の文字列へ）。
//   replacements.json は python3 tools/build_phase_revert.py osoji 【Osoji 7ddbb96 が作る。revertGeo400 の最初に呼ぶ（既存テストの md5 の期待値は変えない）
import { readFileSync } from 'node:fs';
import { revertSoba } from '../soba/revert.mjs'; // 【Soba】先に年越しそばの差し替えを戻す
const here = new URL('.', import.meta.url);
export const OSOJI_FILES = JSON.parse(readFileSync(new URL('files.json', here), 'utf8'));
export const OSOJI_NEW_FILES = OSOJI_FILES.new;
export const OSOJI_REPLACEMENTS = JSON.parse(readFileSync(new URL('replacements.json', here), 'utf8'));
export function revertOsoji(s) {
  if (typeof s !== 'string') return s;
  s = revertSoba(s); // 【Soba】
  for (const r of OSOJI_REPLACEMENTS) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
