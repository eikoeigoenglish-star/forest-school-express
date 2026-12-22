// 【Perf】描画負荷の軽減（2026-12-22：描画は最大 60 回 / 秒・操作がなければ 30 回 / 秒・解像度の上限 1.75 → 1.5）の production の差分を戻す
//   （= 旅人ラジオ第 3 回までの版 ccad196 の文字列へ）。replacements.json は python3 tools/build_phase_revert.py perf 【Perf ccad196 が作る。
//   revertYearEnd の最初に呼ぶ（既存テストの md5 の期待値は変えない）。js/framepacer.js は新規ファイルなので md5 の対象外
import { readFileSync } from 'node:fs';
const here = new URL('.', import.meta.url);
export const PERF_FILES = JSON.parse(readFileSync(new URL('files.json', here), 'utf8'));
export const PERF_CHANGED_FILES = PERF_FILES.changed;
export const PERF_NEW_FILES = PERF_FILES.new;
export const PERF_REPLACEMENTS = JSON.parse(readFileSync(new URL('replacements.json', here), 'utf8'));
export function revertPerf(s) {
  if (typeof s !== 'string') return s;
  for (const r of PERF_REPLACEMENTS) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
