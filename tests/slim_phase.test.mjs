/**
 * 【Slim】リファクタ・減量（2026-12-20）：ファイル構成の整理だけ（JS のロジック・セリフ・スケジュール・音声の中身は変えない）
 *   1. 音声：人物ごとのフォルダ audio/voice/<人物>/ に統一（最初の 99 本と v5 以降を同じフォルダへ）。台帳 data/voice_v5 → data/voice
 *   2. 使っていないファイルを削除（旧版のキャラ GLB 3 つ・DEMURE BREAKER の元画像 5 つ。原本は退避 ZIP）
 *   3. ルートの書類を docs/ へ（reports・changed_files・validation）。ブラウザ QA は tests/qa/
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { VoiceCatalog, VOICE_MANIFEST_URL } from '../js/audio/voicecatalog.js';
import { slimPath, VOICE_PERSON_DIR, V5_VOICE_FILES, LEGACY_VOICE_FILES } from './fixtures/slim/paths.mjs';
import { SLIM_REMOVED_FILES, SLIM_CHANGED_FILES, revertSlim } from './fixtures/slim/revert.mjs';

const root = new URL('../', import.meta.url);
const read = (f) => readFileSync(new URL(f, root), 'utf8');
const sha = (f) => createHash('sha256').update(readFileSync(new URL(f, root))).digest('hex');
// OS が作るファイル（macOS の .DS_Store・Windows の Thumbs.db など。.gitignore 済みでリポジトリには入らない）は見ない
const OS_JUNK = /^(\.DS_Store|Thumbs\.db|desktop\.ini|\._.*)$/;
const ls = (d, o) => readdirSync(new URL(d, root), o).filter((e) => !OS_JUNK.test(typeof e === 'string' ? e : e.name));
const walk = (d) => ls(d + '/', { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`]));
const manifest = JSON.parse(read('audio/voice_manifest.json'));

test('音声：419 本すべて audio/voice/<人物>/<名前>.mp3（人物 = character_id のフォルダ）・中身は manifest の sha256 のまま・フォルダの外に MP3 なし', () => {
  assert.equal(Object.keys(manifest).length, 419 + 27 + 1 /* 【SyBlue】+ Sy 17:00 の再収録 1 本 */ + 2 /* 【PonyWalk】+ D の散歩 2 本 */ + 3 /* 【AromaNight】+ M 1 本・22:15 の差し替え 2 本 */ + 9 /* 【Osoji】+ 大掃除 9 本（旧：この項なし） */ + 3 /* 【Dormy3】A の会話 3 本（旧：この項なし） */ + 4 /* 【Swap4】差し替えの新しい音声 4 本（旧音声も残す）（旧：この項なし） */ + 6 /* 【Lunch】昼食イベントの会話 6 本（旧：この項なし） */ + 7 /* 【Talk400】新しい会話 7 本（旧：この項なし） */ + 16 /* 【Banter】掛け合い 16 本（旧：この項なし） */ + 4 /* 【Nap】昼寝の前の 4 本（旧：この項なし） */ + 5 /* 【Scouter】+ 09:15・09:45 の新しい音声 5 本（旧：この項なし） */); // 【YearEnd】+ 年末の限定会話 27 本（同じ人物フォルダ。旧：419）
  const onDisk = walk('audio/voice').sort();
  assert.ok(onDisk.every((f) => /^audio\/voice\/(Rin|C|S|H|Y|A|D|Sy|M)\/[^/]+\.mp3$/.test(f)), 'audio/voice の中は人物フォルダの MP3 だけ');
  assert.deepEqual(ls('audio/voice/').sort(), Object.values(VOICE_PERSON_DIR).sort());
  const files = [];
  for (const [id, e] of Object.entries(manifest)) {
    assert.equal(e.file, `voice/${VOICE_PERSON_DIR[e.character_id]}/${e.file.split('/').pop()}`, id);
    assert.equal(e.file.split('/').pop().replace(/\.mp3$/, ''), id, `${id}：ファイル名 = voiceId（名前は変えていない）`);
    assert.equal(sha('audio/' + e.file), e.sha256, id);
    files.push('audio/' + e.file);
  }
  assert.deepEqual(files.sort(), onDisk);
  assert.equal(LEGACY_VOICE_FILES.length, 99);
  assert.equal(V5_VOICE_FILES.length, 419 + 27 + 1 + 2 + 3 + 9 + 3 /* 【Dormy3】A の会話 3 本（旧：この項なし） */ + 4 /* 【Swap4】差し替えの新しい音声 4 本（旧音声も残す）（旧：この項なし） */ + 6 /* 【Lunch】昼食イベントの会話 6 本（旧：この項なし） */ + 7 /* 【Talk400】新しい会話 7 本（旧：この項なし） */ + 16 /* 【Banter】掛け合い 16 本（旧：この項なし） */ + 4 /* 【Nap】昼寝の前の 4 本（旧：この項なし） */ + 5 /* 【Scouter】+ 09:15・09:45 の新しい音声 5 本（旧：この項なし） */ - 99); // 【Osoji】+ 9 本（旧：419 + 27 + 1 + 2 + 3 - 99） 【AromaNight】+ 3 本（旧：419 + 27 + 1 + 2 - 99） // 【PonyWalk】+ D の散歩 2 本（旧：419 + 27 + 1 - 99）。 【SyBlue】+ Sy 17:00 の再収録 1 本（旧：419 + 27 - 99）。【YearEnd】（旧：419 - 99）
  // 旧フォルダは残っていない
  for (const d of ['audio/voice/v5', 'data/voice_v5']) assert.ok(!existsSync(new URL(d, root)), d);
});

test('音声の URL：アプリは manifest の file から URL を作るだけ（コードは変えていない）。前のパス → 今のパスの読み替え（slimPath）は全 419 本で manifest と一致', () => {
  assert.equal(VOICE_MANIFEST_URL, './audio/voice_manifest.json');
  const cat = new VoiceCatalog(manifest, { baseUrl: 'http://x/audio/voice_manifest.json' });
  assert.equal(cat.urlFor('01_rin_normal_04'), 'http://x/audio/voice/Rin/01_rin_normal_04.mp3');
  assert.equal(cat.urlFor('C_2030_u079'), 'http://x/audio/voice/C/C_2030_u079.mp3');
  // 前の版の manifest（revertSlim で戻した文字列）の file を slimPath で読み替えると今の file
  const before = JSON.parse(revertSlim(read('audio/voice_manifest.json')));
  assert.deepEqual(Object.keys(before).sort(), Object.keys(manifest).filter((k) => !/_(xmas|omisoka|joya|osoji)2026$/.test(k) /* 【Osoji】osoji を追加（旧：xmas|omisoka|joya） */ && ![/* 【Dormy3】新しい 3 本（旧：なし） */ 'A_1345_u452', 'A_2045_u453', 'A_2215_u454', /* 【Swap4】新しい 4 本（旧：なし） */ 'A_1400_u232', 'A_1800_u241', 'A_1830_u242', 'Y_1900_u451', /* 【Lunch】新しい 6 本（旧：なし） */ 'Rin_1215_u445', 'C_1215_u446', 'S_1215_u447', 'Rin_1245_u448', 'C_1245_u449', 'S_1245_u450', /* 【Talk400】新しい 7 本（旧：なし） */ 'Sy_1345_u438', 'Y_1915_u439', 'A_1915_u440', 'Y_1945_u441', 'Sy_1945_u442', 'A_2115_u443', 'Sy_2115_u444', 'Sy_1700_u322', 'D_1215_u410', 'D_1230_u411', 'M_1600_u412', 'Rin_2215_u040', 'S_2215_u123', 'C_0915_u413', 'S_0915_u414', 'C_0945_u415', 'S_0945_u416', 'Rin_0945_u417', 'C_1415_u418', 'S_1330_u419', 'H_1415_u420', 'D_1345_u421', 'D_0745_u422', 'A_0745_u423', 'H_0845_u424', 'M_0845_u425', 'M_0915_u426', 'H_0915_u427', 'H_0945_u428', 'M_0945_u429', 'M_1145_u430', 'D_1145_u431', 'D_1545_u432', 'Y_1545_u433', 'C_1615_u434', 'D_1615_u435', 'D_1745_u436', 'S_1745_u437' /* 【Banter】後から足した 16 本 */ /* 【Nap】後から足した 4 本 */ /* 【Scouter】後から足した 5 本 */].includes(k) /* 【SyBlue】【PonyWalk】【AromaNight】後から足した 6 本（旧：3 本） */).sort()); // 【YearEnd】年末の 27 本は後から足した（旧：Object.keys(manifest).sort()）
  for (const [id, e] of Object.entries(before)) {
    assert.equal(slimPath('audio/' + e.file), 'audio/' + manifest[id].file, id);
    // 中身は同じ（01_rin_normal_04 だけは 2026-12-20 のアップロード版でユーザーが差し替え済み：前の manifest の sha256 は差し替え前のまま）
    if (id !== '01_rin_normal_04') assert.equal(e.sha256, manifest[id].sha256, id);
  }
  assert.equal(before['01_rin_normal_04'].sha256, '82a6414e88626da027be9961cc1fc8686bf8ddf9e8cb7aaa3d6374be488bd792');
  assert.equal(manifest['01_rin_normal_04'].sha256, '7f6dd1e0d236b534941fa4b92948ec1210f950137bb7a66e42dee1b7272ca378');
  // production のコード・データに旧パスの参照なし
  for (const f of [...walk('js'), ...walk('css'), ...walk('data').filter((x) => /\.(json|tsv)$/.test(x)), 'index.html']) {
    const s = read(f);
    assert.doesNotMatch(s, /voice\/v5\/|data\/voice_v5/, f);
  }
  // 限定会話台帳の audio（情報用）も今のパス・ファイルあり・manifest と同じ
  const sp = JSON.parse(read('data/dialogue/special_dialogues.json'));
  const audios = sp.events.flatMap((ev) => ev.dialogues).map((d) => [d.voiceId, d.audio]);
  assert.equal(audios.length, 18 + 27 + 9); // 【Osoji】+ 9 件（旧：18 + 27） 【YearEnd】+ 年末の 27 件（旧：18）
  for (const [vid, a] of audios) {
    assert.equal(a, 'audio/' + manifest[vid].file, vid);
    assert.ok(existsSync(new URL(a, root)), a);
  }
  assert.deepEqual(SLIM_CHANGED_FILES, ['audio/voice_manifest.json', 'data/dialogue/special_dialogues.json']);
});

test('削除：アプリが読まないファイルだけ（旧版のキャラ GLB 3 つ・DEMURE の元画像 5 つ）。どこからも参照されていない・削除時の記録（sha256・md5・寸法）あり', () => {
  assert.deepEqual(SLIM_REMOVED_FILES.map((e) => e.path), [
    'models/characters/monkey_before.glb', 'models/characters/monkey_bofore.glb', 'models/characters/squirrel_before.glb',
    'media/games/demure-breaker/original/shukker-1.png', 'media/games/demure-breaker/original/shukker-2.png', 'media/games/demure-breaker/original/shukker-3.png',
    'media/games/demure-breaker/original/elite-shukker.png', 'media/games/demure-breaker/original/kaijin-demure.png',
  ]);
  const byPath = Object.fromEntries(SLIM_REMOVED_FILES.map((e) => [e.path, e]));
  // monkey_bofore.glb は monkey_before.glb の綴り違いの重複（同じバイト列）
  assert.equal(byPath['models/characters/monkey_bofore.glb'].sha256, byPath['models/characters/monkey_before.glb'].sha256);
  const code = [...walk('js'), ...walk('css'), 'index.html'].map(read).join('\n');
  for (const e of SLIM_REMOVED_FILES) {
    assert.ok(!existsSync(new URL(e.path, root)), e.path);
    assert.match(e.sha256, /^[0-9a-f]{64}$/);
    assert.ok(e.bytes > 0);
    assert.ok(!code.includes(e.path.split('/').pop()), `${e.path}：アプリのコードから参照なし`);
    if (e.path.endsWith('.png')) assert.equal(e.size.length, 2);
  }
  // 敵の絵（WebP）とキャラ GLB の本体は残っている
  for (const f of ['monkey.glb', 'squirrel.glb']) assert.ok(statSync(new URL(`models/characters/${f}`, root)).size > 1e6, f);
  assert.equal(ls('media/games/demure-breaker/img/').filter((f) => f.endsWith('.webp')).length, 5);
});

test('ルート：アプリの入口・設定・README だけ。書類は docs/（reports・changed_files・validation）、ブラウザ QA は tests/qa/', () => {
  const top = ls('./', { withFileTypes: true }).filter((e) => e.name !== '.git' && e.name !== 'node_modules');
  assert.deepEqual(top.filter((e) => e.isFile()).map((e) => e.name).sort(), ['.gitignore', 'README.md', 'index.html', 'package.json'].filter((n) => existsSync(new URL(n, root))).sort());
  assert.deepEqual(top.filter((e) => e.isDirectory()).map((e) => e.name).sort(), ['audio', 'css', 'data', 'docs', 'js', 'media', 'models', 'tests', 'tools']);
  const reports = ls('docs/reports/');
  assert.ok(reports.includes('REPORT_PHASE_FULLVOICE_V5.md') && reports.includes('REPORT_GLBPROPS.md') && reports.includes('REPORT.md'));
  assert.ok(ls('docs/changed_files/').length >= 33);
  for (const f of ['validation_fullvoice.json', 'validation_portal.json', 'validation_ux.json']) assert.ok(existsSync(new URL('docs/' + f, root)), f);
  // tests/ の直下は node --test のテストと fixtures・qa だけ
  const t = ls('tests/');
  assert.deepEqual(t.filter((f) => !f.endsWith('.test.mjs')).sort(), ['fixtures', 'qa']);
  assert.ok(ls('tests/qa/').filter((f) => f.startsWith('qa_')).length >= 45);
  // README のリンク先（docs/reports/…）が存在する（減量前から無かった 2 つを除く）
  const links = [...read('README.md').matchAll(/\]\((docs\/reports\/[^)#]+)\)/g)].map((m) => m[1]);
  assert.ok(links.length >= 20);
  const missing = links.filter((l) => !existsSync(new URL(l, root)));
  assert.deepEqual([...new Set(missing)].sort(), ['docs/reports/REPORT_INTERIOR_EXPANSION.md', 'docs/reports/REPORT_v15.md']);
  // Python のキャッシュは入れない
  assert.match(read('.gitignore'), /__pycache__\//);
});
