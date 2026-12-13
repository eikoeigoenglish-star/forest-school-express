// 【MapV11.1】MAP の星空の視認性の調整・竹生島（小島のモデルの p.hallScale / p.toriiZ）の production の差分を戻す（= MapV11 の版の文字列へ）。
//   変更した既存ファイルの差分は replacements.json（tools/build_mapv111_revert.py が git の前の版との差分から作る）。
//   各組の「今の文字列」はその前後を含み、production のテキスト全体で 1 回しか現れない → ファイル名を見ずに全ファイルへ当ててよい。
//   既存テストの md5 の確認は revertMapV11（その中で最初に revertMapV111）を通してから従来どおり行う（期待値は変えていない）。
//   data/map-points-v11.json への竹生島の追加は MapV11 の新規ファイルの中なので、ここでは戻さない（テストで内容を確かめる）。
import { readFileSync } from 'node:fs';
const here = new URL('.', import.meta.url);
export const MAPV111_FILES = JSON.parse(readFileSync(new URL('files.json', here), 'utf8'));
export const MAPV111_CHANGED_FILES = MAPV111_FILES.changed;
export const MAPV111_REPLACEMENTS = JSON.parse(readFileSync(new URL('replacements.json', here), 'utf8'));
export function revertMapV111(s) {
  if (!s.includes('【MapV11.1')) return s; // 戻した後にもう一度当てても何もしない
  for (const r of MAPV111_REPLACEMENTS) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
