// 【Final】FINAL IMPLEMENTATION（バランス調整・築地市場・SPECIAL DIALOGUES・居室の私物・Cさんの音声・DOHENTAI 2027 の TOTAL）
//   の production の差分を戻す（= DemureBreaker:art の版 3acd0b6 の文字列へ）。
//   replacements.json は python3 tools/build_phase_revert.py final 【Final 3acd0b6 が git の前の版との差分から作る。
//   revertDemure の最初に呼ぶ（既存テストの md5 の期待値は変えない）。新規ファイルは FINAL_NEW_FILES（ux の新規一覧にも足す）。
//   DEMURE BREAKER のファイル（js/games・data/games・css/demurebreaker.css）は DemureBreaker の新規ファイルなので md5 の対象外（ここでは戻さない）
import { readFileSync } from 'node:fs';
import { slimPaths } from '../slim/paths.mjs'; // 【Slim】当時のパス → 今のパス
import { revertGlb } from '../glbprops/revert.mjs'; // 【GLBProps】先に GLB アセット置換の差分を戻す
const here = new URL('.', import.meta.url);
export const FINAL_FILES = JSON.parse(readFileSync(new URL('files.json', here), 'utf8'));
export const FINAL_CHANGED_FILES = slimPaths(FINAL_FILES.changed); // 【Slim】（旧：FINAL_FILES.changed）
export const FINAL_NEW_FILES = slimPaths(FINAL_FILES.new); // 【Slim】（旧：FINAL_FILES.new）
export const FINAL_REPLACEMENTS = JSON.parse(readFileSync(new URL('replacements.json', here), 'utf8'));
export function revertFinal(s) {
  if (typeof s !== 'string') return s;
  s = revertGlb(s); // 【GLBProps】
  for (const r of FINAL_REPLACEMENTS) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
