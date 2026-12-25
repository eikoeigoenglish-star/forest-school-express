// 【SnapShare】2026-12-25：?snapshot=1（今日の km に停まった Snapshot で起動）と日本地理 200 問の production の差分を戻す（= AromaNight の版 3ab8aac の文字列へ）。
//   replacements.json は python3 tools/build_phase_revert.py snapshare 【SnapShare 3ab8aac が作る。revertAroma の最初に呼ぶ（既存テストの md5 の期待値は変えない）
import { readFileSync } from 'node:fs';
import { revertGeo400 } from '../geo400/revert.mjs'; // 【Geo400】先に日本地理 400 問の差分を戻す
const here = new URL('.', import.meta.url);
export const SNAPSHARE_FILES = JSON.parse(readFileSync(new URL('files.json', here), 'utf8'));
export const SNAPSHARE_REPLACEMENTS = JSON.parse(readFileSync(new URL('replacements.json', here), 'utf8'));
export function revertSnapShare(s) {
  if (typeof s !== 'string') return s;
  s = revertGeo400(s); // 【Geo400】
  for (const r of SNAPSHARE_REPLACEMENTS) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
