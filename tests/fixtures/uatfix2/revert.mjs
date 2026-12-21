// 【UATFix2】本番 UAT 後の追加修正（列車 Room1 のベッドに座るリンさんの位置・C 13:15 の専用セリフと音声・S 14:00 の再収録）の差分を戻す（= UATFix の版の文字列へ）。
//   変更した既存ファイルの差分は replacements.json（tools/build_uatfix2_revert.py が git の前の版との差分から作る）。
//   各組の「今の文字列」はその前後を含み、production のテキスト全体で 1 回しか現れない → ファイル名を見ずに全ファイルへ当ててよい。
//   revertUATFix の最初に呼ぶ（既存テストの md5 の期待値は変えない）。新規の MP3 2 本は audio/voice/v5 の中（FullVoiceV5 の newDirs）。
import { readFileSync } from 'node:fs';
import { revertUATFix3 } from '../uatfix3/revert.mjs'; // 【UATFix3】先に 10:15 のしりとりを戻す
const here = new URL('.', import.meta.url);
export const UATFIX2_FILES = JSON.parse(readFileSync(new URL('files.json', here), 'utf8'));
export const UATFIX2_CHANGED_FILES = UATFIX2_FILES.changed;
export const UATFIX2_REPLACEMENTS = JSON.parse(readFileSync(new URL('replacements.json', here), 'utf8'));
export function revertUATFix2(s) {
  if (typeof s !== 'string') return s;
  s = revertUATFix3(s); // 【UATFix3】
  for (const r of UATFIX2_REPLACEMENTS) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
