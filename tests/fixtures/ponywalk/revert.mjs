// 【PonyWalk】D の散歩（2026-12-24：12:15–12:45 の新しいセリフ 2 本・歩く clip・経路）の production の差分を戻す（= GA タグの版 443359e へ）。
//   replacements.json は python3 tools/build_phase_revert.py ponywalk 【PonyWalk 443359e が作る。revertSyBlue の最初に呼ぶ（既存テストの md5 の期待値は変えない）
import { readFileSync } from 'node:fs';
import { revertAroma } from '../aroma/revert.mjs'; // 【AromaNight】先に唐辛子アロマ・M の時間割の差分を戻す
const here = new URL('.', import.meta.url);
export const PONYWALK_FILES = JSON.parse(readFileSync(new URL('files.json', here), 'utf8'));
export const PONYWALK_NEW_FILES = PONYWALK_FILES.new;
export const PONYWALK_REPLACEMENTS = JSON.parse(readFileSync(new URL('replacements.json', here), 'utf8'));
export function revertPonyWalk(s) {
  if (typeof s !== 'string') return s;
  s = revertAroma(s); // 【AromaNight】
  for (const r of PONYWALK_REPLACEMENTS) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
/** kouma.glb：Walk を足す前の GLB へ（元のヘッダー + JSON は kouma_head.bin、BIN は今の GLB の先頭部分。mesh・骨・テクスチャ・既存 clip は 1 byte も変えていないので元と一致する） */
export function revertPonyGlb(buf) {
  const head = readFileSync(new URL('kouma_head.bin', here));
  const binLen = head.readUInt32LE(head.length - 8);
  const start = 28 + buf.readUInt32LE(12);
  return Buffer.concat([head, buf.subarray(start, start + binLen)]);
}
