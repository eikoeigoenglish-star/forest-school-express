// 【Room1Desk】リンさんの個室 Room 1（列車・船）の仕事スペース・簡易ベッドの production の差分を戻す（= MapV11.1 の版の文字列へ）。
//   変更した既存ファイルの差分は replacements.json（tools/build_room1_revert.py が git の前の版との差分から作る）。
//   各組の「今の文字列」はその前後を含み、production のテキスト全体で 1 回しか現れない → ファイル名を見ずに全ファイルへ当ててよい。
//   既存テストの md5 の確認は revertMapV111（その中で最初に revertRoom1）を通してから従来どおり行う（期待値は変えていない）。
import { readFileSync } from 'node:fs';
import { revertFullVoiceV5 } from '../fullvoicev5/revert.mjs'; // 【FullVoiceV5】より新しい差分を先に戻す
const here = new URL('.', import.meta.url);
export const ROOM1_FILES = JSON.parse(readFileSync(new URL('files.json', here), 'utf8'));
export const ROOM1_CHANGED_FILES = ROOM1_FILES.changed;
export const ROOM1_REPLACEMENTS = JSON.parse(readFileSync(new URL('replacements.json', here), 'utf8'));
export function revertRoom1(s) {
  s = revertFullVoiceV5(s); // 【FullVoiceV5】
  if (!s.includes('【Room1Desk')) return s; // 戻した後にもう一度当てても何もしない
  for (const r of ROOM1_REPLACEMENTS) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
