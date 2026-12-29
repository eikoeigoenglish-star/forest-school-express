import { revertGeo500 } from '../geo500/revert.mjs'; // 【Geo500】先に 500 問を戻す
// 【Geo400】2026-12-25：日本地理 400 問の production の差分を戻す（= SnapShare の版 b653957 の 200 問へ）。
//   replacements.json は python3 tools/build_phase_revert.py geo400 【Geo400 b653957 が作る。revertSnapShare の最初に呼ぶ（既存テストの md5 の期待値は変えない）
import { readFileSync } from 'node:fs';
import { revertOsoji } from '../osoji/revert.mjs'; // 【Osoji】先に大掃除スペシャルの差分を戻す
export const GEO400_REPLACEMENTS = JSON.parse(readFileSync(new URL('replacements.json', new URL('.', import.meta.url)), 'utf8'));
export function revertGeo400(s) {
  if (typeof s !== 'string') return s;
  s = revertGeo500(s); // 【Geo500】
  s = revertOsoji(s); // 【Osoji】
  for (const r of GEO400_REPLACEMENTS) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
