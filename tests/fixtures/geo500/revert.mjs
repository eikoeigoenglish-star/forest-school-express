// 【Geo500】2026-12-29：日本地理 400 問 → 500 問を戻す（= b42fa0a の版へ）。
//   replacements.json は python3 tools/build_phase_revert.py geo500 【Geo500 b42fa0a が作る。revertGeo400 の最初に呼ぶ
import { readFileSync } from 'node:fs';
const R = JSON.parse(readFileSync(new URL('replacements.json', import.meta.url), 'utf8'));
export function revertGeo500(s) {
  if (typeof s !== 'string') return s;
  for (const r of R) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
