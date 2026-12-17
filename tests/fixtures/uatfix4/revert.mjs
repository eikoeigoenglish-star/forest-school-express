// 【UATFix4】キャラクター配置・生活スケジュールの UAT 修正（M 05:30 の再収録・A の起床 06:30 と睡眠・View Room の席替え）の production の差分を戻す（= City の版の文字列へ）。
//   replacements.json は tools/build_phase_revert.py uatfix4 【UATFix4 <基準コミット> が git の前の版との差分から作る。
//   revertCity の最初に呼ぶ（既存テストの md5 の期待値は変えない）。新しい音声 M_0530_u341.mp3 は fullvoicev5 の新規フォルダ audio/voice/v5 の中。
import { readFileSync } from 'node:fs';
import { revertDemure } from '../demure/revert.mjs'; // 【DemureBreaker】先に総合機能拡張の差分を戻す
const here = new URL('.', import.meta.url);
export const UATFIX4_FILES = JSON.parse(readFileSync(new URL('files.json', here), 'utf8'));
export const UATFIX4_CHANGED_FILES = UATFIX4_FILES.changed;
export const UATFIX4_NEW_FILES = UATFIX4_FILES.new;
export const UATFIX4_REPLACEMENTS = JSON.parse(readFileSync(new URL('replacements.json', here), 'utf8'));
export function revertUATFix4(s) {
  if (typeof s !== 'string') return s;
  s = revertDemure(s); // 【DemureBreaker】
  for (const r of UATFIX4_REPLACEMENTS) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
