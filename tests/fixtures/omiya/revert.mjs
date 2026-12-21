// 【Omiya】大宮始発（東北新幹線 大宮〜東京の追加・全 km の +31.3 km）の production の差分を戻す（= TimeLook の版の文字列へ）。
//   replacements.json は tools/build_phase_revert.py omiya 【Omiya <基準コミット> が git の前の版との差分から作る。
//   手書きのソースは差分の塊ごと、生成データ（data/routes・data/stations.json・data/scenery）はファイル全体を 1 組。
//   revertTimeLook の最初に呼ぶ（既存テストの md5 の期待値は変えない）。
import { readFileSync } from 'node:fs';
import { revertCity } from '../city/revert.mjs'; // 【City】先に都市景観の差分を戻す
const here = new URL('.', import.meta.url);
export const OMIYA_FILES = JSON.parse(readFileSync(new URL('files.json', here), 'utf8'));
export const OMIYA_CHANGED_FILES = OMIYA_FILES.changed;
export const OMIYA_NEW_FILES = OMIYA_FILES.new;
export const OMIYA_REPLACEMENTS = JSON.parse(readFileSync(new URL('replacements.json', here), 'utf8'));
export function revertOmiya(s) {
  if (typeof s !== 'string') return s;
  s = revertCity(s); // 【City】
  for (const r of OMIYA_REPLACEMENTS) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
