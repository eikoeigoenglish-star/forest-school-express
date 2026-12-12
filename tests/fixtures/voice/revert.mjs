// 【Voice】production のフルボイス（音声設定 UI）の差分を戻す。
//   フルボイスで既存ファイルに足した行には【Voice】の印、まとまった追加は【Voice:begin】〜【Voice:end】の行で囲んである
//   （足したのは js/interior/train.js 8 行・js/main.js 3 行 + 1 block・index.html 1 行 + 1 block。既存の行の書き換えは
//   index.html の会話吹き出しの案内文 1 行だけで、VOICE_REPLACEMENTS で baseline の文言へ戻す）。
//   新規ファイル（js/audio/*・css/audio.css・audio/ の manifest と MP3）は丸ごとフルボイスの追加。
//   既存テストの md5 の確認は、この revertVoice を先に通してから従来どおり行う（期待値は 1 つも変えていない）。
//   戻した結果がフルボイス前（Snapshot Mode baseline）と同一であることは tests/voice_phase_fullvoice.test.mjs でも md5 で確かめる。
import { revertPortal } from '../portal/revert.mjs'; // 【Portal】
export const VOICE_NEW_FILES = [
  'js/audio/audiosettings.js',
  'js/audio/audiosystem.js',
  'js/audio/bgm.js',
  'js/audio/settingsui.js',
  'js/audio/talkvoice.js',
  'js/audio/voicecatalog.js',
  'js/audio/voiceplayer.js',
  'js/audio/webaudiobackend.js',
  'css/audio.css',
];
export const VOICE_CHANGED_FILES = ['index.html', 'js/main.js', 'js/interior/train.js'];
/**
 * 【Voice・追加修正】既存の行の文言を書き換えた箇所（行の追加では表せないもの）。[今の文字列, baseline の文字列]。
 *   会話吹き出しの案内文：ボイス ON の会話では E / Enter が「次へ（閉じる）」ではなくなったため、実際の閉じ方（Esc・クリック / タップ）に合わせた
 */
export const VOICE_REPLACEMENTS = [
  [
    '<small><span class="only-pc">Esc / クリックで閉じる</span><span class="only-touch">タップで閉じる</span></small>',
    '<small><span class="only-pc">E / Enter で次へ　Esc で閉じる</span><span class="only-touch">タップで次へ</span></small>',
  ],
];
export function revertVoice(s) {
  s = revertPortal(s); // 【Portal】後の Phase の差分を先に戻す（何度当てても同じ）
  for (const [now, base] of VOICE_REPLACEMENTS) s = s.split(now).join(base);
  const out = [];
  let skip = false;
  for (const l of s.split('\n')) {
    if (l.includes('【Voice:begin】')) skip = true;
    if (!skip && !l.includes('【Voice】')) out.push(l);
    if (l.includes('【Voice:end】')) skip = false;
  }
  return out.join('\n');
}
