// 【TimeLook】TIME SETTINGS の時刻を空・照明・夜景（timeofday.js）にも使う変更の production の差分を戻す（= Collection の版の文字列へ）。
//   変更した既存ファイルの差分は replacements.json（tools/build_timelook_revert.py が git の前の版との差分から作る）。
//   各組の「今の文字列」はその前後を含み、production のテキスト全体で 1 回しか現れない → ファイル名を見ずに全ファイルへ当ててよい。
//   revertCollection の最初に呼ぶ（既存テストの md5 の期待値は変えない）。新規ファイルは無し。
import { readFileSync } from 'node:fs';
import { revertOmiya } from '../omiya/revert.mjs'; // 【Omiya】先に大宮始発の差分を戻す
const here = new URL('.', import.meta.url);
export const TIMELOOK_FILES = JSON.parse(readFileSync(new URL('files.json', here), 'utf8'));
export const TIMELOOK_CHANGED_FILES = TIMELOOK_FILES.changed;
export const TIMELOOK_NEW_FILES = TIMELOOK_FILES.new;
export const TIMELOOK_REPLACEMENTS = JSON.parse(readFileSync(new URL('replacements.json', here), 'utf8'));
export function revertTimeLook(s) {
  if (typeof s !== 'string') return s;
  s = revertOmiya(s); // 【Omiya】
  for (const r of TIMELOOK_REPLACEMENTS) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
