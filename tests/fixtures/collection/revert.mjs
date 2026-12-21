// 【Collection】会話の列車・船の共通化・再収録 4 本・DIALOGUE COLLECTION・TIME SETTINGS の production の差分を戻す（= UATFix3 の版の文字列へ）。
//   変更した既存ファイルの差分は replacements.json（tools/build_collection_revert.py が git の前の版との差分から作る）。
//   各組の「今の文字列」はその前後を含み、production のテキスト全体で 1 回しか現れない → ファイル名を見ずに全ファイルへ当ててよい。
//   revertUATFix3 の最初に呼ぶ（既存テストの md5 の期待値は変えない）。新規ファイルは COLLECTION_NEW_FILES（UX_NEW_FILES に含める）。
import { readFileSync, readdirSync } from 'node:fs';
import { revertTimeLook } from '../timelook/revert.mjs'; // 【TimeLook】先に TimeLook の差分を戻す
const here = new URL('.', import.meta.url);
const root = new URL('../../../', import.meta.url);
export const COLLECTION_FILES = JSON.parse(readFileSync(new URL('files.json', here), 'utf8'));
export const COLLECTION_CHANGED_FILES = COLLECTION_FILES.changed;
export const COLLECTION_NEW_FILES = [
  ...COLLECTION_FILES.new,
  ...COLLECTION_FILES.newDirs.flatMap((d) => readdirSync(new URL(d + '/', root), { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => `${(e.parentPath ?? e.path).slice(new URL(root).pathname.length)}/${e.name}`.replace(/\/+/g, '/'))),
];
export const COLLECTION_REPLACEMENTS = JSON.parse(readFileSync(new URL('replacements.json', here), 'utf8'));
export function revertCollection(s) {
  if (typeof s !== 'string') return s;
  s = revertTimeLook(s); // 【TimeLook】
  for (const r of COLLECTION_REPLACEMENTS) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
