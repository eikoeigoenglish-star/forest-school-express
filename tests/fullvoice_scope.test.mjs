// 【Voice】フルボイス：Scope Freeze の確認。既存の production は【Voice】の行を戻すと baseline（Snapshot Mode）と完全に同一
import { LUNCH_NEW_FILES } from './fixtures/lunch/revert.mjs'; // 【Lunch】
import { OSOJI_NEW_FILES } from './fixtures/osoji/revert.mjs'; // 【Osoji】
import { SLEEPPOSE_NEW_FILES } from './fixtures/sleeppose/revert.mjs'; // 【SleepPose】
import { SCOUTER_NEW_FILES } from './fixtures/scouter/revert.mjs'; // 【Scouter】
import { PONYWALK_FILES } from './fixtures/ponywalk/revert.mjs'; // 【PonyWalk】
import { AROMA_FILES, AROMA_NEW_FILES } from './fixtures/aroma/revert.mjs'; // 【AromaNight】
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { revertVoice, VOICE_NEW_FILES, VOICE_CHANGED_FILES } from './fixtures/voice/revert.mjs';
import { revertUX, readRevertedUX, UX_NEW_FILES, UX_CHANGED_FILES } from './fixtures/ux/revert.mjs'; // 【UX】UX 5 点の差分を先に戻す（期待値は変更なし）
import { MAPV11_CHANGED_FILES } from './fixtures/mapv11/revert.mjs'; // 【MapV11】
import { ROOM1_CHANGED_FILES } from './fixtures/room1/revert.mjs'; // 【Room1Desk】
import { FULLVOICEV5_CHANGED_FILES } from './fixtures/fullvoicev5/revert.mjs'; // 【FullVoiceV5】
import { UATFIX_CHANGED_FILES } from './fixtures/uatfix/revert.mjs'; // 【UATFix】
import { COLLECTION_CHANGED_FILES } from './fixtures/collection/revert.mjs'; // 【Collection】
import { OMIYA_CHANGED_FILES } from './fixtures/omiya/revert.mjs'; // 【Omiya】
import { DEMURE_CHANGED_FILES } from './fixtures/demure/revert.mjs'; // 【DemureBreaker】
import { FINAL_CHANGED_FILES } from './fixtures/final/revert.mjs'; // 【Final】
import { GLB_CHANGED_FILES } from './fixtures/glbprops/revert.mjs'; // 【GLBProps】
import { YEAREND_CHANGED_FILES } from './fixtures/yearend/revert.mjs'; // 【YearEnd】
import { PERF2_CHANGED_FILES } from './fixtures/perf2/revert.mjs'; // 【Perf2】room1.js（それまで一度も変えていないファイル）も戻してから

const root = fileURLToPath(new URL('../', import.meta.url));
const md5 = (x) => createHash('md5').update(x).digest('hex');
const walk = (d) => readdirSync(root + d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(d + '/' + e.name) : [d + '/' + e.name]));

test('変更した既存ファイルは 3 つだけ：【Voice】の行を戻すと baseline と同一（md5）', () => {
  assert.deepEqual(VOICE_CHANGED_FILES, ['index.html', 'js/main.js', 'js/interior/train.js']);
  for (const [f, h] of [
    ['index.html', 'c768f9c7f08f74227c6229503f9928b8'],
    ['js/main.js', '5cc11104accfe3f05d435b1bef71e8cd'],
    ['js/interior/train.js', 'c890a244b6e6d2b60ac7c0bafa49dd49'],
  ]) assert.equal(md5(revertVoice(revertUX(readFileSync(root + f, 'utf8')))), h, f); // 【UX】
});

test('production 全体（js・css・data・models・index.html・package.json の 354 ファイル）は、新規ファイルを除き【Voice】の行を戻すと baseline と同一', () => {
  // 【SyBlue】MapSeto（地図の改修）で変えた地形・河川・ランドマークのデータは比較から外し、残りが改修前と同じことを確かめる（中身は tests/mapseto_phase.test.mjs が確かめる）
  const MAPSETO_DATA = [
    'data/landmarks-v10.json',
    'data/terrain/detail/hiroshima-bay.bin',
    'data/terrain/detail/manifest.json',
    'data/terrain/detail/shimanami.bin',
    'data/terrain/hi/h_15_6.bin',
    'data/terrain/hi/h_15_7.bin',
    'data/terrain/hi/h_16_6.bin',
    'data/terrain/hi/h_16_7.bin',
    'data/terrain/hi/h_17_5.bin',
    'data/terrain/hi/h_17_6.bin',
    'data/terrain/hi/h_18_5.bin',
    'data/terrain/hi/h_18_6.bin',
    'data/water.json',
    'data/terrain/detail/seto.bin',
    'data/terrain/detail/setouchi-okayama-kagawa.bin',
  ];
  const files = ['js', 'css', 'data', 'models'].flatMap(walk).concat(['index.html', 'package.json']).filter((f) => !VOICE_NEW_FILES.includes(f) && !UX_NEW_FILES.includes(f) && !MAPSETO_DATA.includes(f) && !AROMA_NEW_FILES.includes(f) /* 【AromaNight】新規の js/interior/aromanight.js */ && !OSOJI_NEW_FILES.includes(f) && !LUNCH_NEW_FILES.includes(f) /* 【Lunch】新規（旧：この条件なし） */ && !SCOUTER_NEW_FILES.includes(f) && !SLEEPPOSE_NEW_FILES.includes(f) /* 【SleepPose】新規 4 ファイル（旧：この条件なし） */ /* 【Scouter】新規 scouter.js（旧：この条件なし） */ /* 【Osoji】新規の js/interior/osoji.js（旧：この条件なし） */).sort(); // 【UX】新規の js/boardinghint.js を除く
  assert.equal(files.length, 354 - 3 - 14); // 【SyBlue】MapSeto のデータ 14 本を除く（旧：354 - 3）
  // // 【Slim】旧版の GLB 3 つ（models/characters/*_before.glb・monkey_bofore.glb）を削除（旧：354）
  const h = createHash('md5');
  for (const f of files) {
    h.update(f);
    if (PONYWALK_FILES.changedBinary.includes(f)) { h.update(readRevertedUX(root + f)); continue; } // 【PonyWalk】D の GLB は足した Walk clip を外して比べる
    h.update(AROMA_FILES.changed.includes(f) || PONYWALK_FILES.changed.includes(f) || VOICE_CHANGED_FILES.includes(f) || UX_CHANGED_FILES.includes(f) || MAPV11_CHANGED_FILES.includes(f) || ROOM1_CHANGED_FILES.includes(f) || FULLVOICEV5_CHANGED_FILES.includes(f) || UATFIX_CHANGED_FILES.includes(f) || COLLECTION_CHANGED_FILES.includes(f) || OMIYA_CHANGED_FILES.includes(f) || DEMURE_CHANGED_FILES.includes(f) || FINAL_CHANGED_FILES.includes(f) || GLB_CHANGED_FILES.includes(f) || YEAREND_CHANGED_FILES.includes(f) || PERF2_CHANGED_FILES.includes(f) /* 【Perf2】 */ ? Buffer.from(revertVoice(revertUX(readFileSync(root + f, 'utf8')))) : readFileSync(root + f)); // 【UX】UX で変えたファイルも戻してから【MapV11】MAP の夜空・地点の追加で変えたファイルも【Room1Desk】Room 1 の家具で変えたファイルも【FullVoiceV5】v5 で変えたファイルも【UATFix】UAT 後の修正で変えたファイル（viewroom.js など）も【Omiya】大宮始発で変えたファイル（data/routes など）も【DemureBreaker】総合機能拡張で変えたファイル（portal.js・hologram.js・progress.js など）も
  }
  assert.equal(h.digest('hex'), 'a7e0f2e38177a1fde9e73094b8846d34'); // 【SyBlue】MapSeto のデータ 14 本を除き、改修前 84d4b76 で計算した値（旧：863fa9bc1dbcff9a1abf9a8e87bb452d）
  // // 【Slim】旧版の GLB 3 つを削除。値は 2026-12-20 アップロード版（347662e）から同じ 3 つを除いて計算したものと一致（旧：a871d294e65a3e2da802a06afe58a610）
});

test('新規ファイルは js/audio/*・css/audio.css（と audio/ の manifest・MP3 99 本）。【Voice】の印のある既存 JS は main.js・train.js だけ', () => {
  const audioJs = walk('js/audio').filter((f) => !UX_NEW_FILES.includes(f)).sort(); // 【Portal】後の Phase の新規 js/audio/se.js を除く
  assert.deepEqual(audioJs, VOICE_NEW_FILES.filter((f) => f.startsWith('js/audio/')).sort());
  const marked = walk('js').filter((f) => f.endsWith('.js') && !VOICE_NEW_FILES.includes(f) && !f.includes('/vendor/') && /【Voice(:begin|:end)?】/.test(readFileSync(root + f, 'utf8'))).sort();
  assert.deepEqual(marked, ['js/interior/train.js', 'js/main.js']);
  assert.equal(walk('audio/voice').filter((f) => f.endsWith('.mp3') && !UX_NEW_FILES.includes(f)).length, 99); // 【FullVoiceV5】v5 の新規 279 本（audio/voice/v5/）を除く
  // css/style.css は変更なし（歯車・モーダルは css/audio.css だけ）
  assert.doesNotMatch(readFileSync(root + 'css/style.css', 'utf8'), /【Voice/);
});

test('セリフ本文・schedule は無変更（既知の誤字「散散歩」もそのまま：今回の Scope 外）', () => {
  const tsv = readFileSync(root + 'data/residents/dht_express_resident_schedule_ship_with_dynamic_lock.tsv', 'utf8');
  assert.match(tsv, /散散歩から戻りました/);
  assert.equal(md5(revertUX(readFileSync(root + 'js/interior/data/residentschedule.js', 'utf8'))), 'b098a12b8006878910f38351dcd238ca'); // 【FullVoiceV5】v5 の生成物を戻してから（v5 は新しい TSV から。旧 TSV は無変更）
});
