/**
 * 【SnapShare】2026-12-25：?snapshot=1（今日の km に停まった Snapshot で起動）と日本地理 200 問
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { revertSnapShare, SNAPSHARE_FILES } from './fixtures/snapshare/revert.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const main = read('js/main.js');

test('?snapshot=1：再生せず今日の km に置く・飛行せず Snapshot を開く・最小化の保存値は変えない', () => {
  assert.match(main, /const snapShare = new URLSearchParams\(location\.search\)\.get\('snapshot'\) === '1';\n\s*if \(snapShare\) parkAtToday\(\);\n\s*hud\.setLive/);
  assert.ok(main.indexOf('if (snapShare) return openSnapshotNow();') < main.indexOf('vehicles.play(1.2 + fly);'), '再生の前に戻る');
  assert.match(main, /vehicles\.train\.userData\.km = train\.to;\n\s*vehicles\.ship\.userData\.km = ship\.to;\n\s*vehicles\.liveKm = cur;/);
  assert.match(main, /hud\.setMinimized\(false, false, false\)/);
  assert.match(read('js/progress.js'), /if \(persist\) localStorage\.setItem\(MIN_KEY/);
});

test('日本地理 200 問：先頭 50 問は前の版のまま・正答の記号は A〜D・選択肢の重複なし', () => {
  const p = 'data/games/demure-breaker/questions/japan-geography.json';
  const now = JSON.parse(read(p));
  const old = JSON.parse(revertSnapShare(read(p)));
  assert.equal(old.questions.length, 50);
  assert.equal(now.questions.length, 500); // 【Geo500】旧：400 【Geo400】旧：200
  assert.deepEqual(now.questions.slice(0, 50), old.questions);
  assert.ok(now.questions.every((q) => 'ABCD'.includes(q.answer) && new Set(Object.values(q.options)).size === 4));
});

test('差分を戻すと AromaNight の版（3ab8aac）と同一', () => {
  const md5 = (x) => createHash('md5').update(x).digest('hex');
  const expected = {
    'js/main.js': 'd4dc83ca449b61d85af8a54c3be5fad7',
    'js/progress.js': '17c3452ecc51902259229c27b5497b88',
    'README.md': '647a908102290e17e63ce50f625c11a4',
    'data/games/demure-breaker/questions/japan-geography.json': '2e8eb0d5e3ebb55e1465536ae9d6febc',
  };
  assert.deepEqual(Object.keys(expected), SNAPSHARE_FILES.changed);
  for (const [f, h] of Object.entries(expected)) assert.equal(md5(revertSnapShare(read(f))), h, f);
});
