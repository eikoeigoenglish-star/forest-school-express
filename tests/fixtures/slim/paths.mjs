// 【Slim】リファクタ・減量（2026-12-20）で置き場所を変えたファイルの「前のパス → 今のパス」。
//   それより前のフェーズの fixture（files.json）は当時のパスで書かれているので、読むときにここで今のパスへ読み替える（fixture の記録は書き換えない）。
//   ・音声：最初の 99 本 audio/voice/<voiceId>.mp3 と v5 以降の audio/voice/v5/<人物>/<名前>.mp3 を、人物ごとのフォルダ audio/voice/<人物>/ へ（ファイルの中身は同じ）
//   ・音声の台帳：data/voice_v5/ → data/voice/
import { readFileSync } from 'node:fs';
const root = new URL('../../../', import.meta.url);

/** character_id → 人物フォルダ（v5 で使っていた名前と同じ） */
export const VOICE_PERSON_DIR = Object.freeze({ rin: 'Rin', monkey: 'C', squirrel: 'S', duck: 'H', dog: 'Y', cat: 'A', pony: 'D', tiger: 'Sy', rabbit: 'M' });
const LEGACY_PREFIX = Object.freeze({ '01': 'rin', '02': 'monkey', '03': 'squirrel', '04': 'duck', '05': 'dog', '06': 'cat', '07': 'pony', '08': 'tiger', '09': 'rabbit' });

/** 前のパス → 今のパス（リポジトリのルートからの相対）。変えていないものはそのまま */
export function slimPath(p) {
  let m = /^audio\/voice\/v5\/([A-Za-z]+)\/([^/]+\.mp3)$/.exec(p);
  if (m) return `audio/voice/${m[1]}/${m[2]}`;
  m = /^audio\/voice\/((\d\d)_[a-z]+_[a-z]+(?:_\d\d)?\.mp3)$/.exec(p);
  if (m && LEGACY_PREFIX[m[2]]) return `audio/voice/${VOICE_PERSON_DIR[LEGACY_PREFIX[m[2]]]}/${m[1]}`;
  if (p === 'audio/voice/v5') return 'audio/voice';
  if (p === 'data/voice_v5' || p.startsWith('data/voice_v5/')) return 'data/voice' + p.slice('data/voice_v5'.length);
  return p;
}
export const slimPaths = (list) => list.map(slimPath);

/** 今の voice manifest（音声の置き場所の正） */
export const CURRENT_VOICE_MANIFEST = JSON.parse(readFileSync(new URL('audio/voice_manifest.json', root), 'utf8'));
/** FullVoiceV5 以降に足した音声（最初の 99 本以外）の今のパス。旧 newDirs「audio/voice/v5」の中身にあたる */
export const V5_VOICE_FILES = Object.entries(CURRENT_VOICE_MANIFEST).filter(([id]) => !/^\d\d_/.test(id)).map(([, e]) => 'audio/' + e.file).sort();
/** 最初の 99 本の今のパス */
export const LEGACY_VOICE_FILES = Object.entries(CURRENT_VOICE_MANIFEST).filter(([id]) => /^\d\d_/.test(id)).map(([, e]) => 'audio/' + e.file).sort();
