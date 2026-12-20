// 【Slim】リファクタ・減量（2026-12-20）の production の差分を戻す（= 2026-12-20 アップロード版 347662e の文字列へ）。
//   replacements.json は python3 tools/build_phase_revert.py slim 【Slim 347662e が作る（voice manifest・限定会話台帳はファイル全体の組）。
//   revertGlb の最初に呼ぶ（既存テストの md5 の期待値は変えない）。置き場所の読み替えは paths.mjs
import { readFileSync } from 'node:fs';
import { revertYearEnd } from '../yearend/revert.mjs'; // 【YearEnd】先に年末イベントの差分を戻す
const here = new URL('.', import.meta.url);
export const SLIM_FILES = JSON.parse(readFileSync(new URL('files.json', here), 'utf8'));
export const SLIM_CHANGED_FILES = SLIM_FILES.changed;
export const SLIM_NEW_FILES = SLIM_FILES.new;
/** 減量で消したファイル（当時のパス）。退避用の ZIP に原本を入れて納品 */
export const SLIM_REMOVED_FILES = SLIM_FILES.removed;
export const SLIM_REPLACEMENTS = JSON.parse(readFileSync(new URL('replacements.json', here), 'utf8'));
export function revertSlim(s) {
  if (typeof s !== 'string') return s;
  s = revertYearEnd(s); // 【YearEnd】
  for (const r of SLIM_REPLACEMENTS) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
