// 【AromaNight】2026-12-24：M 16:00–17:00 の時間割と会話 1 件の追加・22:15 の S とリンさんのセリフ差し替え・唐辛子アロマの演出の production の差分を戻す（= PonyWalk の版 3c33665 の文字列へ）。
//   replacements.json は python3 tools/build_phase_revert.py aroma 【AromaNight 3c33665 が作る。revertPonyWalk の最初に呼ぶ（既存テストの md5 の期待値は変えない）
import { readFileSync } from 'node:fs';
import { revertSnapShare } from '../snapshare/revert.mjs'; // 【SnapShare】先に ?snapshot=1・日本地理 200 問の差分を戻す
const here = new URL('.', import.meta.url);
export const AROMA_FILES = JSON.parse(readFileSync(new URL('files.json', here), 'utf8'));
export const AROMA_NEW_FILES = AROMA_FILES.new;
export const AROMA_REPLACEMENTS = JSON.parse(readFileSync(new URL('replacements.json', here), 'utf8'));
export function revertAroma(s) {
  if (typeof s !== 'string') return s;
  s = revertSnapShare(s); // 【SnapShare】
  for (const r of AROMA_REPLACEMENTS) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
