// 【Perf3】負荷を URL で試すパラメータ（2026-12-22：?aa=0・?pr=・?idle=・?fps=。js/perfparams.js）の production の差分を戻す（= 車内の深度の版 c1721cf の文字列へ）。
//   replacements.json は python3 tools/build_phase_revert.py perf3 【Perf3 c1721cf が作る。
//   revertPerf2 の最初に呼ぶ（既存テストの md5 の期待値は変えない）。js/perfparams.js は新規ファイルなので md5 の対象外
import { readFileSync } from 'node:fs';
import { revertPerf4 } from '../perf4/revert.mjs'; // 【Perf4】先に既定値の差分を戻す
const here = new URL('.', import.meta.url);
export const PERF3_FILES = JSON.parse(readFileSync(new URL('files.json', here), 'utf8'));
export const PERF3_CHANGED_FILES = PERF3_FILES.changed;
export const PERF3_NEW_FILES = PERF3_FILES.new;
export const PERF3_REPLACEMENTS = JSON.parse(readFileSync(new URL('replacements.json', here), 'utf8'));
export function revertPerf3(s) {
  if (typeof s !== 'string') return s;
  s = revertPerf4(s); // 【Perf4】
  for (const r of PERF3_REPLACEMENTS) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
