// 【UATFix】Full Voice v5 本番 UAT 後の修正（時間割・再収録 29 本・PC のイベント・青い煙・Corridor の外壁の継ぎ目）の production の差分を戻す（= FullVoiceV5 の版の文字列へ）。
//   変更した既存ファイルの差分は replacements.json（tools/build_uatfix_revert.py が git の前の版との差分から作る）。
//   各組の「今の文字列」はその前後を含み、production のテキスト全体で 1 回しか現れない → ファイル名を見ずに全ファイルへ当ててよい。
//   revertFullVoiceV5 の最初に呼ぶ（既存テストの md5 の期待値は変えない）。
//   新規ファイル（再収録 MP3 29 本）は audio/voice/v5 の中なので、FullVoiceV5 の新規ファイルの一覧（newDirs）に含まれる。
import { readFileSync } from 'node:fs';
import { revertUATFix2 } from '../uatfix2/revert.mjs'; // 【UATFix2】先に追加修正を戻す
const here = new URL('.', import.meta.url);
export const UATFIX_FILES = JSON.parse(readFileSync(new URL('files.json', here), 'utf8'));
export const UATFIX_CHANGED_FILES = UATFIX_FILES.changed;
export const UATFIX_REPLACEMENTS = JSON.parse(readFileSync(new URL('replacements.json', here), 'utf8'));
export function revertUATFix(s) {
  if (typeof s !== 'string') return s;
  s = revertUATFix2(s); // 【UATFix2】
  for (const r of UATFIX_REPLACEMENTS) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
