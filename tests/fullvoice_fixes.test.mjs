// 【Voice・追加修正】(1) 会話吹き出しの案内文を実際の操作（Esc・クリック / タップで閉じる）に合わせる
//                    (2) Snapshot Mode の間だけ歯車アイコンを隠す
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { revertUX, readRevertedUX, UX_NEW_FILES } from './fixtures/ux/revert.mjs'; // 【UX】UX 5 点の行（【UX】印・begin〜end・UX_REPLACEMENTS）を先に戻してから従来どおり md5 を確かめる（期待値は変更なし）
import { revertVoice, VOICE_REPLACEMENTS } from './fixtures/voice/revert.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const html = readFileSync(root + 'index.html', 'utf8');
const css = readFileSync(root + 'css/audio.css', 'utf8');
const train = readFileSync(root + 'js/interior/train.js', 'utf8');
const talk = html.match(/<div class="room-hud__talk" data-room1="talk"[\s\S]*?<\/div>/)[0];
const hint = talk.match(/<small>([\s\S]*?)<\/small>/)[1];
const pc = hint.match(/<span class="only-pc">([^<]*)<\/span>/)[1];
const touch = hint.match(/<span class="only-touch">([^<]*)<\/span>/)[1];

test('案内文：PC は「Esc / クリックで閉じる」、タッチは「タップで閉じる」', () => {
  assert.equal(pc, 'Esc / クリックで閉じる');
  assert.equal(touch, 'タップで閉じる');
});

test('案内文：E / Enter を「閉じる」「次へ」の操作として案内しない', () => {
  assert.doesNotMatch(hint, /\bE\b|Enter|次へ/);
  assert.doesNotMatch(talk, /\b(E|Enter)\b[^<]{0,12}(閉じる|次へ)/); // 「Esc」は対象外（\b で E 単独・Enter だけ）
});

test('案内文は実際の操作と一致：Esc → _closeTalk、吹き出しのクリック / タップ → _advanceTalk（1 行なので閉じる）。E は voice の onRepeatKey が先', () => {
  assert.match(train, /\} else if \(e\.code === 'Escape'\) \{\n {8}if \(this\.talk\) this\._closeTalk\(\);/);
  assert.match(train, /this\.\$talk\.addEventListener\('click', \(\) => this\.active && this\._advanceTalk\(\)\);/);
  assert.match(train, /_advanceTalk\(\) \{\n {4}if \(!this\.talk\) return;\n {4}this\.talk\.i\+\+;\n {4}if \(this\.talk\.i >= this\.talk\.ch\.lines\.length\) this\._closeTalk\(\);/);
  assert.match(train, /get lines\(\)|lines/); // セリフは 1 行（characters.js の lines は [dialogue]）
  assert.match(readFileSync(root + 'js/interior/characters.js', 'utf8'), /return typeof d === 'string' && d\.length \? \[d\] : \[\];/);
  assert.match(train, /_primaryAction\(\) \{\n {4}if \(this\.talk && this\.voice\?\.onRepeatKey\(this\.talk\.ch\)\) return;/);
});

test('案内文の書き換えは 1 行だけ：VOICE_REPLACEMENTS で baseline の文言へ戻り、index.html は baseline と同一（md5）', () => {
  assert.equal(VOICE_REPLACEMENTS.length, 1);
  assert.ok(html.includes(VOICE_REPLACEMENTS[0][0]));
  assert.ok(!html.includes(VOICE_REPLACEMENTS[0][1]));
  assert.equal(createHash('md5').update(revertVoice(revertUX(html))).digest('hex'), 'c768f9c7f08f74227c6229503f9928b8'); // 【UX】Snapshot の再生ボタンの 1 行・BGM 初期値の表示を戻してから
  // 他の文言（hint の外）は変えていない
  assert.match(talk, /<b data-room1="talk-name"><\/b>\n\s*<p data-room1="talk-text"><\/p>/);
});

test('Snapshot Mode の間だけ歯車を隠す：既存の body.is-snapshot（progress.js）に合わせて visibility: hidden・押せない。通常時を隠す規則は無い', () => {
  assert.match(css, /body\.is-snapshot \.audio-gear \{ visibility: hidden; pointer-events: none; \}/);
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, '').split('}').filter((r) => r.includes('.audio-gear') && /display:\s*none|visibility:\s*hidden|opacity:\s*0[;\s]/.test(r));
  assert.equal(rules.length, 1);
  assert.match(rules[0], /^\s*body\.is-snapshot \.audio-gear/);
  // Snapshot Mode 本体は body.is-snapshot を付け外しするだけ（progress.js は無変更）
  const prog = readFileSync(root + 'js/progress.js', 'utf8');
  assert.match(prog, /document\.body\?\.classList\.toggle\('is-snapshot', want\);/);
  assert.doesNotMatch(prog, /audio-gear|【Voice/);
  // 歯車の位置・大きさの規則は変えていない（MAP / Train / Ship で同じ）
  assert.match(css, /\.audio-gear \{\n {2}position: absolute; z-index: 25;\n {2}bottom: calc\(max\(16px, env\(safe-area-inset-bottom\)\) \+ 152px\);\n {2}left: max\(16px, env\(safe-area-inset-left\)\);/);
});
