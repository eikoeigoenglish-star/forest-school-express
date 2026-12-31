// 【Swap4】A 3 本・Y 1 本の差し替え（2026-12-31）を戻す（= 202da27 の文字列へ）。
//   replacements.json は python3 tools/build_phase_revert.py swap4 【Swap4 202da27 が作る。revertLunch の最初に呼ぶ
import { readFileSync } from 'node:fs';
import { revertRank2026 } from '../rank2026/revert.mjs'; // 【Rank2026】先に戻す
export const SWAP4_NEW_FILES = JSON.parse(readFileSync(new URL('files.json', import.meta.url), 'utf8')).new;
const R = JSON.parse(readFileSync(new URL('replacements.json', import.meta.url), 'utf8'));
export function revertSwap4(s) {
  if (typeof s !== 'string') return s;
  s = revertRank2026(s); // 【Rank2026】
  for (const r of R) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
/** 差し替えた 4 件：会話 ID → [確定稿の字幕, 新しい音声]（会話 ID はそのまま） */
export const SWAP4 = Object.freeze({
  'fse.a.020': ['網走いんこは秀逸ね。まさか刑務所に収監されているなんて。あのセンス、大好きだわ。', 'A_1400_u232'],
  'fse.a.029': ['私がドーミーインにいたらサウナの時間ね。あの謎柱が恋しいわ。', 'A_1800_u241'],
  'fse.a.030': ['ドーミーいんこはちょっと抜けているところが愛嬌なのよね。ドミドミちゃんはキャピキャピしているところが可愛いの。どっちも捨てがたいわ。', 'A_1830_u242'],
  'fse.y.030': ['リンさん。Hさんに愛情料理を食らった後かな。', 'Y_1900_u451'],
});
