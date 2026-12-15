// 【UATFix3】10:15–10:30 Room 1 のしりとり（リンさんはベッド・C は窓側に立つ・セリフと音声 3 本）の差分を戻す（= UATFix2 の版の文字列へ）。
//   変更した既存ファイルの差分は replacements.json（tools/build_uatfix3_revert.py が git の前の版との差分から作る）。
//   各組の「今の文字列」はその前後を含み、production のテキスト全体で 1 回しか現れない → ファイル名を見ずに全ファイルへ当ててよい。
//   revertUATFix2 の最初に呼ぶ（既存テストの md5 の期待値は変えない）。新規の MP3 3 本は audio/voice/v5 の中（FullVoiceV5 の newDirs）。
import { readFileSync } from 'node:fs';
import { revertCollection } from '../collection/revert.mjs'; // 【Collection】先に会話コレクションの差分を戻す
const here = new URL('.', import.meta.url);
export const UATFIX3_FILES = JSON.parse(readFileSync(new URL('files.json', here), 'utf8'));
export const UATFIX3_CHANGED_FILES = UATFIX3_FILES.changed;
export const UATFIX3_REPLACEMENTS = JSON.parse(readFileSync(new URL('replacements.json', here), 'utf8'));
export function revertUATFix3(s) {
  if (typeof s !== 'string') return s;
  s = revertCollection(s); // 【Collection】
  for (const r of UATFIX3_REPLACEMENTS) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
