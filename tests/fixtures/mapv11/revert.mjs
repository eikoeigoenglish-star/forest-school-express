// 【MapV11】MAP の夜空（星空）・地点の追加（猿島・館山・鴨川・茂原・銚子・三浦・近江八幡）の production の差分を戻す
//   （= Portal の版の文字列へ）。変更した既存ファイルの差分は replacements.json（tools/build_mapv11_revert.py が git の前の版との差分から作る）。
//   各組の「今の文字列」はその前後を含み、production のテキスト全体で 1 回しか現れない → ファイル名を見ずに全ファイルへ当ててよい。
//   既存テストの md5 の確認は revertPortal（その中で最初に revertMapV11）を通してから従来どおり行う（期待値は変えていない）。
import { readFileSync } from 'node:fs';
import { revertMapV111 } from '../mapv111/revert.mjs'; // 【MapV11.1】
const here = new URL('.', import.meta.url);
export const MAPV11_FILES = JSON.parse(readFileSync(new URL('files.json', here), 'utf8'));
export const MAPV11_NEW_FILES = MAPV11_FILES.new;
export const MAPV11_CHANGED_FILES = MAPV11_FILES.changed;
export const MAPV11_REPLACEMENTS = JSON.parse(readFileSync(new URL('replacements.json', here), 'utf8'));
export function revertMapV11(s) {
  s = revertMapV111(s); // 【MapV11.1】後の調整の差分を先に戻す
  // 変更したファイルにはすべて【MapV11】の印がある。戻した後（印が無い）にもう一度当てても何もしない（削除だけの組を二重に当てない）
  if (!s.includes('【MapV11')) return s;
  for (const r of MAPV11_REPLACEMENTS) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
