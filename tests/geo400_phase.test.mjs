/** 【Geo400】2026-12-25：日本地理 200 問 → 400 問 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { revertGeo400 } from './fixtures/geo400/revert.mjs';
import { revertGeo500 } from './fixtures/geo500/revert.mjs'; // 【Geo500】

const P = 'data/games/demure-breaker/questions/japan-geography.json';
const src = readFileSync(new URL(`../${P}`, import.meta.url), 'utf8');

test('日本地理 400 問：先頭 200 問は前の版のまま・戻すと前の版と同一・正答の記号は A〜D・選択肢と問題文の重複なし', () => {
  assert.equal(createHash('md5').update(revertGeo400(src)).digest('hex'), 'a00add97443c2d081742e41f182b78e8');
  const now = JSON.parse(revertGeo500(src)).questions; // 【Geo500】500 問を戻した 400 問の版を検査（旧：JSON.parse(src)）
  const old = JSON.parse(revertGeo400(src)).questions;
  assert.equal(old.length, 200);
  assert.equal(now.length, 400);
  assert.deepEqual(now.slice(0, 200), old);
  assert.ok(now.every((q) => 'ABCD'.includes(q.answer) && new Set(Object.values(q.options)).size === 4));
  assert.equal(new Set(now.map((q) => q.question)).size, 400);
});
