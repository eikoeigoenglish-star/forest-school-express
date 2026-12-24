// 【Analytics】アクセス解析タグが <head> に 1 回だけ入っていること
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GA_BLOCK } from './fixtures/ga/revert.mjs';

test('index.html の <head> に Google アナリティクスのタグがそのまま 1 回だけ入っている', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.equal(html.split(GA_BLOCK).length - 1, 1);
  assert.ok(html.indexOf(GA_BLOCK) < html.indexOf('</head>'));
});
