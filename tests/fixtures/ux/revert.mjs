// 【UX】UX 5 点（BGM 初期音量 20%・Snapshot Mode の再生ボタン・Snapshot Mode からの乗車・止まって 2 秒後の乗車案内・
//   列車 Dining & Lounge の左舷の椅子 3 脚の撤去と M の食事位置）の production の差分を戻す。
//   足した行には【UX】の印、まとまった追加は【UX:begin】〜【UX:end】で囲んである。既存の行を書き換えた箇所は UX_REPLACEMENTS で
//   baseline の文字列へ戻す（[今の文字列, baseline の文字列]）。新規ファイル js/boardinghint.js は丸ごと UX の追加。
//   既存テストの md5 の確認は、この revertUX を先に通してから従来どおり行う（期待値は変えていない）。
import { revertPonyGlb } from '../ponywalk/revert.mjs'; // 【PonyWalk】
import { revertGA } from '../ga/revert.mjs'; // 【Analytics】
import { revertPortal, PORTAL_NEW_FILES } from '../portal/revert.mjs'; // 【Portal】
import { MAPV11_NEW_FILES } from '../mapv11/revert.mjs'; // 【MapV11】
import { FULLVOICEV5_NEW_FILES } from '../fullvoicev5/revert.mjs'; // 【FullVoiceV5】
import { COLLECTION_NEW_FILES } from '../collection/revert.mjs'; // 【Collection】
import { CITY_NEW_FILES } from '../city/revert.mjs'; // 【City】
import { DEMURE_NEW_FILES } from '../demure/revert.mjs'; // 【DemureBreaker】
import { FINAL_NEW_FILES } from '../final/revert.mjs'; // 【Final】
import { GLB_NEW_FILES } from '../glbprops/revert.mjs'; // 【GLBProps】
export const UX_NEW_FILES = ['js/boardinghint.js', ...PORTAL_NEW_FILES, ...MAPV11_NEW_FILES, ...FULLVOICEV5_NEW_FILES, ...COLLECTION_NEW_FILES, ...CITY_NEW_FILES, ...DEMURE_NEW_FILES, ...FINAL_NEW_FILES, ...GLB_NEW_FILES]; // 【City】js/urban.js・css/urban.css・data/urban/* // 【Collection】js/collection/*・js/timecontrol.js・data/dialogue/* // 【FullVoiceV5】specialevents.js・v5 TSV・新規音声 279 本など // 【MapV11】data/map-points-v11.json も新規として除く // 【Portal】後の Phase の新規ファイル（js/portal/*・js/audio/se.js・css/portal.css・SE / 動画 / ラジオの音源）も新規として除く
export const UX_CHANGED_FILES = ['index.html', 'css/style.css', 'js/main.js', 'js/interior/lounge.js', 'js/interior/residentplacement.js', 'js/mealprops.js', 'js/audio/audiosettings.js'];
export const UX_REPLACEMENTS = [
  // (1) BGM の初期音量 50% → 20%（設定 UI の markup の初期表示も）
  [' *   初回（保存なし・壊れた値）：BGM ON / 20%・ボイス ON / 100%（【UX】BGM の初期音量 50% → 20%。保存済みの値はそのまま使う）', ' *   初回（保存なし・壊れた値）：BGM ON / 50%・ボイス ON / 100%'],
  ['  bgmVolume: 20, // 【UX】初回だけの既定値（50 → 20）。localStorage に保存済みの音量は書き換えない', '  bgmVolume: 50,'],
  ['value="20" data-aset="bgmVolume"', 'value="50" data-aset="bgmVolume"'],
  ['<output class="aset__pct" data-aset-out="bgmVolume">20%</output>', '<output class="aset__pct" data-aset-out="bgmVolume">50%</output>'],
  // (3) Snapshot Mode からの乗車：ダイアログの間は Snapshot を閉じない・ダイアログの Esc（キャンセル）で Snapshot を閉じない
  ["  if (boarding.state !== 'map' && boarding.state !== 'dialog' && (hud.snapshot || snapFraming.weight > 0)) {", "  if (boarding.state !== 'map' && (hud.snapshot || snapFraming.weight > 0)) {"],
  ["  if (e.code === 'Escape' && hud.snapshot && !boarding.inRoom && !e.defaultPrevented && boarding.state === 'map') {", "  if (e.code === 'Escape' && hud.snapshot && !boarding.inRoom) {"],
  // (5) M の列車 Dining & Lounge の食事位置：左舷の椅子 dining-p2 → 窓辺のアームチェアの先頭側 lounge-1
  // (5) M の食事の料理（meal slot）も同じく dining-p2（食卓の左舷の皿の上）→ lounge-1（窓辺の小卓の先頭側）
  ["      'lounge-2': S(18.08 + LOUNGE_BAY, 0.55, 0.99, Math.PI / 2), // Y（窓辺の小卓）\n      'lounge-1': S(17.82 + LOUNGE_BAY, 0.55, 0.99, -Math.PI / 2), // 【UX】M（窓辺の小卓の先頭側。食卓の左舷の椅子を撤去したため）\n      'dining-s1'",
   "      'lounge-2': S(18.08 + LOUNGE_BAY, 0.55, 0.99, Math.PI / 2), // Y（窓辺の小卓）\n      'dining-s1'"],
  ["      'dining-s2': S(13.4 + LOUNGE_BAY, PLATE, 1.62, Math.PI), // Sy\n      'floor-mid'",
   "      'dining-s2': S(13.4 + LOUNGE_BAY, PLATE, 1.62, Math.PI), // Sy\n      'dining-p2': S(13.4 + LOUNGE_BAY, PLATE, 2.28, 0), // M\n      'floor-mid'"],
  ["    rabbit: P(17.15 + LOUNGE_BAY, ARM, 0.85, -HALF, 'lounge-1'), // 窓辺のアームチェアの先頭側（Y の lounge-2 と小卓を挟んで向かい合う）", "    rabbit: P(13.4 + LOUNGE_BAY, CHAIR, 2.95, 0, 'dining-p2'), // 左舷側の椅子"],
];
export function revertUX(s) {
  s = revertGA(s); // 【Analytics】先にアクセス解析タグを外す
  s = revertPortal(s); // 【Portal】次の Phase の差分を先に戻す（UX の差分はその上で戻す）
  for (const [now, base] of UX_REPLACEMENTS) s = s.split(now).join(base);
  const out = [];
  let skip = false;
  for (const l of s.split('\n')) {
    if (l.includes('【UX:begin】')) skip = true;
    if (!skip && !l.includes('【UX】')) out.push(l);
    if (l.includes('【UX:end】')) skip = false;
  }
  return out.join('\n');
}
import { readFileSync } from 'node:fs';
/** ファイルを読み、テキストなら revertUX を通した内容（Buffer）、バイナリ（GLB など）はそのまま。md5 の確認用 */
export function readRevertedUX(absPath) {
  if (/\.(m?js|css|html|json|tsv|csv|md|txt)$/.test(absPath)) return Buffer.from(revertUX(readFileSync(absPath, 'utf8')));
  if (/kouma\.glb$/.test(absPath)) return revertPonyGlb(readFileSync(absPath)); // 【PonyWalk】足した Walk clip を外した元の GLB
  return readFileSync(absPath);
}
