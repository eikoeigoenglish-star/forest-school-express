// 【YearEnd】12/24 からのキャラクター登場と年末の限定イベント（2026-12-20）の production の差分を戻す（= リファクタ・減量の版 47d4601 の文字列へ）。
//   replacements.json は python3 tools/build_phase_revert.py yearend 【YearEnd 47d4601 が作る（voice manifest・限定会話台帳はファイル全体の組）。
//   revertSlim の最初に呼ぶ（既存テストの md5 の期待値は変えない）
import { readFileSync } from 'node:fs';
import { revertPerf } from '../perf/revert.mjs'; // 【Perf】先に描画負荷の軽減の差分を戻す
const here = new URL('.', import.meta.url);
export const YEAREND_FILES = JSON.parse(readFileSync(new URL('files.json', here), 'utf8'));
export const YEAREND_CHANGED_FILES = YEAREND_FILES.changed;
/** 新しい音声 27 本（audio/voice/<人物>/<人物>_xmas2026 など） */
export const YEAREND_NEW_FILES = YEAREND_FILES.new;
export const YEAREND_REPLACEMENTS = JSON.parse(readFileSync(new URL('replacements.json', here), 'utf8'));
export function revertYearEnd(s) {
  if (typeof s !== 'string') return s;
  s = revertPerf(s); // 【Perf】
  for (const r of YEAREND_REPLACEMENTS) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
