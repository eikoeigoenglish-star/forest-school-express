// 【DemureBreaker】総合機能拡張（会話履歴のリセット・ランキングの年度・ホログラムニュースの外部 JSON・リンさんの音声・元日の書き初め・DEMURE BREAKER）
//   の production の差分を戻す（= UATFix4 の版の文字列へ）。
//   replacements.json は tools/build_phase_revert.py demure 【DemureBreaker <基準コミット> が git の前の版との差分から作る。
//   revertUATFix4 の最初に呼ぶ（既存テストの md5 の期待値は変えない）。新規ファイルは DEMURE_NEW_FILES（ux の新規一覧にも足す）。
import { readFileSync } from 'node:fs';
import { slimPaths } from '../slim/paths.mjs'; // 【Slim】当時のパス → 今のパス
import { revertFinal } from '../final/revert.mjs'; // 【Final】先に FINAL の差分を戻す
const here = new URL('.', import.meta.url);
export const DEMURE_FILES = JSON.parse(readFileSync(new URL('files.json', here), 'utf8'));
export const DEMURE_CHANGED_FILES = slimPaths(DEMURE_FILES.changed); // 【Slim】（旧：DEMURE_FILES.changed）
export const DEMURE_NEW_FILES = slimPaths(DEMURE_FILES.new); // 【Slim】（旧：DEMURE_FILES.new）
export const DEMURE_REPLACEMENTS = JSON.parse(readFileSync(new URL('replacements.json', here), 'utf8'));
export function revertDemure(s) {
  if (typeof s !== 'string') return s;
  s = revertFinal(s); // 【Final】
  for (const r of DEMURE_REPLACEMENTS) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
