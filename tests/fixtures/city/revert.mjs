// 【City】4 大都市圏の都市景観（js/urban.js・data/urban/*）の production の差分を戻す（= 大宮始発の版の文字列へ）。
//   replacements.json は tools/build_phase_revert.py city 【City <基準コミット> が git の前の版との差分から作る。
//   revertOmiya の最初に呼ぶ（既存テストの md5 の期待値は変えない）。新規ファイルは CITY_NEW_FILES（ux の新規一覧にも足す）。
import { readFileSync } from 'node:fs';
import { revertUATFix4 } from '../uatfix4/revert.mjs'; // 【UATFix4】先に UAT 修正（配置・生活スケジュール）の差分を戻す
const here = new URL('.', import.meta.url);
export const CITY_FILES = JSON.parse(readFileSync(new URL('files.json', here), 'utf8'));
export const CITY_CHANGED_FILES = CITY_FILES.changed;
export const CITY_NEW_FILES = CITY_FILES.new;
export const CITY_REPLACEMENTS = JSON.parse(readFileSync(new URL('replacements.json', here), 'utf8'));
export function revertCity(s) {
  if (typeof s !== 'string') return s;
  s = revertUATFix4(s); // 【UATFix4】
  for (const r of CITY_REPLACEMENTS) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
