/** 【Geo500】2026-12-29：日本地理 400 問 → 500 問 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { revertGeo500 } from './fixtures/geo500/revert.mjs';

const src = readFileSync(new URL('../data/games/demure-breaker/questions/japan-geography.json', import.meta.url), 'utf8');

test('日本地理 500 問：受領ファイルと同じ・先頭 400 問は前の版のまま・追加は各難易度 20 問・重複なし', () => {
  assert.equal(createHash('md5').update(src).digest('hex'), '4ddf6bacbf7f8683e3dde43ce2541419');
  const now = JSON.parse(src).questions;
  const old = JSON.parse(revertGeo500(src)).questions;
  assert.equal(old.length, 400);
  assert.equal(now.length, 500);
  assert.deepEqual(now.slice(0, 400), old);
  for (const t of ['EASY', 'NORMAL', 'HARD', 'EXPERT', 'EXTREME']) assert.equal(now.slice(400).filter((q) => q.difficulty === t).length, 20, t);
  assert.ok(now.every((q) => 'ABCD'.includes(q.answer) && new Set(Object.values(q.options)).size === 4));
  assert.equal(new Set(now.map((q) => q.id)).size, 500);
  assert.equal(new Set(now.map((q) => q.question)).size, 500);
});
