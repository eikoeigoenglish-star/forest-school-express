// 【Perf2】車内だけ通常の深度で描く（2026-12-22：js/interior/lineardepth.js）の production の差分を戻す（= 描画負荷の軽減 1 回目の版 a6073e7 の文字列へ）。
//   replacements.json は python3 tools/build_phase_revert.py perf2 【Perf2 a6073e7 が作る。
//   revertPerf の最初に呼ぶ（既存テストの md5 の期待値は変えない）。js/interior/lineardepth.js は新規ファイルなので md5 の対象外
import { readFileSync } from 'node:fs';
const here = new URL('.', import.meta.url);
export const PERF2_FILES = JSON.parse(readFileSync(new URL('files.json', here), 'utf8'));
export const PERF2_CHANGED_FILES = PERF2_FILES.changed;
export const PERF2_NEW_FILES = PERF2_FILES.new;
export const PERF2_REPLACEMENTS = JSON.parse(readFileSync(new URL('replacements.json', here), 'utf8'));
export function revertPerf2(s) {
  if (typeof s !== 'string') return s;
  for (const r of PERF2_REPLACEMENTS) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
