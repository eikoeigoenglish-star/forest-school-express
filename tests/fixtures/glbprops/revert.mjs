// 【GLBProps】GLB アセット置換（バナナ・ドングリ・サウナハット・ニンジン・View Room のバナナ）の production の差分を戻す
//   （= FINAL 修正 1 の版 7db8d74 の文字列へ）。replacements.json は python3 tools/build_phase_revert.py glbprops 【GLBProps 7db8d74 が作る。
//   revertFinal の最初に呼ぶ（既存テストの md5 の期待値は変えない）。js/interior/personalitems.js は FINAL の新規ファイルなので md5 の対象外
import { readFileSync } from 'node:fs';
import { PERF_NEW_FILES } from '../perf/revert.mjs'; // 【Perf】js/framepacer.js も新規として除く
import { revertSlim } from '../slim/revert.mjs'; // 【Slim】先にリファクタ・減量の差分を戻す
const here = new URL('.', import.meta.url);
export const GLB_FILES = JSON.parse(readFileSync(new URL('files.json', here), 'utf8'));
export const GLB_CHANGED_FILES = GLB_FILES.changed;
export const GLB_NEW_FILES = [...GLB_FILES.new, ...PERF_NEW_FILES]; // 【Perf】後の Phase の新規 js/framepacer.js も（旧：GLB_FILES.new）
export const GLB_REPLACEMENTS = JSON.parse(readFileSync(new URL('replacements.json', here), 'utf8'));
export function revertGlb(s) {
  if (typeof s !== 'string') return s;
  s = revertSlim(s); // 【Slim】
  for (const r of GLB_REPLACEMENTS) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
