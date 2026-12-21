// 【FullVoiceV5】フルボイス v5（40 コマのスケジュール・新規音声 279 本・特殊イベント）の production の差分を戻す（= Room1Desk の版の文字列へ）。
//   変更した既存ファイルの差分は replacements.json（tools/build_fullvoicev5_revert.py が git の前の版との差分から作る）。
//   各組の「今の文字列」はその前後を含み、production のテキスト全体で 1 回しか現れない → ファイル名を見ずに全ファイルへ当ててよい。
//   生成物（schedule の data module・voice manifest）は印を入れられないので、印による早期 return はしない（一致しなければ何もしない）。
//   既存テストの md5 の確認は revertRoom1（その中で最初に revertFullVoiceV5）を通してから従来どおり行う（期待値は変えていない）。
import { readFileSync, readdirSync } from 'node:fs';
import { revertUATFix } from '../uatfix/revert.mjs'; // 【UATFix】先に UAT 後の修正を戻す
import { slimPath, V5_VOICE_FILES } from '../slim/paths.mjs'; // 【Slim】置き場所の読み替え
const here = new URL('.', import.meta.url);
const root = new URL('../../../', import.meta.url);
export const FULLVOICEV5_FILES = JSON.parse(readFileSync(new URL('files.json', here), 'utf8'));
export const FULLVOICEV5_CHANGED_FILES = FULLVOICEV5_FILES.changed.map(slimPath); // 【Slim】今のパスへ
/** 新規ファイル：files.json の new + newDirs（新規音声 279 本・受領した台帳など）の中のすべてのファイル */
export const FULLVOICEV5_NEW_FILES = [
  ...FULLVOICEV5_FILES.new.map(slimPath), // 【Slim】
  // 【Slim】audio/voice/v5 は人物ごとのフォルダ audio/voice/<人物>/ へまとめた（最初の 99 本と同じフォルダ）ので、manifest の最初の 99 本以外 = V5_VOICE_FILES。
  //   data/voice_v5 は data/voice へ（slimPath で読み替え）
  ...FULLVOICEV5_FILES.newDirs.flatMap((d) => (d === 'audio/voice/v5' ? V5_VOICE_FILES : readdirSync(new URL(slimPath(d) + '/', root), { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => `${(e.parentPath ?? e.path).slice(new URL(root).pathname.length)}/${e.name}`.replace(/\/+/g, '/')))),
];
export const FULLVOICEV5_REPLACEMENTS = JSON.parse(readFileSync(new URL('replacements.json', here), 'utf8'));
export function revertFullVoiceV5(s) {
  if (typeof s !== 'string') return s;
  s = revertUATFix(s); // 【UATFix】
  for (const r of FULLVOICEV5_REPLACEMENTS) if (s.includes(r.now)) s = s.split(r.now).join(r.base);
  return s;
}
