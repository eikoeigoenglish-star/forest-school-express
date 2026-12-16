// 【Phase 4F-3】Branding regression（node --test tests/branding_phase4f3.test.mjs）
//   画面に出る旧ブランド「DHT EXPRESS」が戻らないこと。コメント・内部 id（'dht-start'・DHT.debug・TSV のファイル名）・<title> は対象外。
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (p) => readFileSync(join(root, p), 'utf8');
/** JS のコメントを除いた文字列リテラル（'…' "…" `…`）だけ */
const literals = (src) => {
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
  return [...code.matchAll(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g)].map((m) => m[0]);
};
const jsFiles = (dir) => readdirSync(join(root, dir), { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? (e.name === 'vendor' ? [] : jsFiles(join(dir, e.name))) : e.name.endsWith('.js') ? [join(dir, e.name)] : []);

test('東京 0 km の経路ラベル：FOREST SCHOOL EXPRESS 0 km（内部 id dht-start・2 行目の 東京 START はそのまま）', () => {
  const src = read('js/journey.js');
  // 【Omiya】2 行目は始発駅の名前（大宮 START）。旧：sub: '東京 START'
  assert.match(src, /id: 'dht-start', name: 'FOREST SCHOOL EXPRESS 0 km', sub: `\$\{s\.name\} START`, type: 'routeend'/);
  assert.match(src, /const s = J\.rail\.startStation;/);
  assert.doesNotMatch(src, /name: 'DHT EXPRESS 0 km'/);
});

test('画面に出る文字（js の文字列リテラル・index.html の <body>）に DHT EXPRESS が無い。<title> は Phase 4F-3 では触らない', () => {
  const hits = [];
  for (const f of jsFiles('js')) for (const s of literals(read(f))) if (/dht[ _-]?express/i.test(s) && !/dht_express_resident_schedule_/.test(s)) hits.push(`${f}: ${s}`);
  assert.deepEqual(hits, []);
  const html = read('index.html');
  const body = html.slice(html.indexOf('<body'));
  assert.doesNotMatch(body.replace(/<!--[\s\S]*?-->/g, ''), /DHT EXPRESS/i);
  assert.match(html, /<title>[^<]+<\/title>/); // title は存在する（値は検査しない：ユーザー管理）
});
