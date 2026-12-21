// 【Portal】Snapshot の再生ボタンの位置・SE 設定・ホログラムの起動音・車内エンタメポータル（Promotion Video・旅人ラジオ・ゲーム）の
//   production の差分を戻す（= UX の表示条件修正まで済んだ前の版の文字列へ）。
//   変更した既存ファイルの差分は replacements.json（tools/build_portal_revert.py が git の前の版との差分から作る）。
//   各組の「今の文字列」はその前後を含み、production のテキスト全体で 1 回しか現れない → ファイル名を見ずに全ファイルへ当ててよい。
//   既存テストの md5 の確認は revertUX（その中で最初に revertPortal）を通してから従来どおり行う（期待値は変えていない）。
import { readFileSync } from 'node:fs';
import { revertMapV11 } from '../mapv11/revert.mjs'; // 【MapV11】
const here = new URL('.', import.meta.url);
export const PORTAL_FILES = JSON.parse(readFileSync(new URL('files.json', here), 'utf8'));
export const PORTAL_NEW_FILES = PORTAL_FILES.new;
export const PORTAL_CHANGED_FILES = PORTAL_FILES.changed;
export const PORTAL_REPLACEMENTS = JSON.parse(readFileSync(new URL('replacements.json', here), 'utf8'));
export function revertPortal(s) {
  s = revertMapV11(s); // 【MapV11】後の Phase の差分を先に戻す（何度当てても同じ）
  // 変更したファイルにはすべて【Portal】の印がある。戻した後（印が無い）にもう一度当てても何もしない（削除だけの組を二重に当てない）
  if (!s.includes('【Portal')) return s;
  for (const r of PORTAL_REPLACEMENTS) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
