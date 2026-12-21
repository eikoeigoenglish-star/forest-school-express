// 【Phase 4F-3.1】Final Polish の静的 regression（node --test tests/branding_phase4f3_1.test.mjs）
//   ブラウザ title・東京 0 km ラベルの左寄せ（吹き出しの点を避ける）・文字サイズ維持・CAMERA の「DHT ROUTE 全体」は維持
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(fileURLToPath(new URL(`../${p}`, import.meta.url)), 'utf8');

test('ブラウザ title：FOREST SCHOOL EXPRESS — Stage（DHT EXPRESS は title に戻らない）', () => {
  const html = read('index.html');
  const titles = [...html.matchAll(/<title>([^<]*)<\/title>/g)].map((m) => m[1]);
  assert.deepEqual(titles, ['FOREST SCHOOL EXPRESS — Stage']);
  assert.doesNotMatch(html.slice(0, html.indexOf('</head>')).replace(/<meta[^>]*>/g, ''), /<title>[^<]*DHT EXPRESS/i);
});

test('東京 0 km ラベル：文字列は FOREST SCHOOL EXPRESS 0 km のまま・地点の左へ寄せる（CSS translate）・重なり除去の幅を広げる・文字サイズは 12px / 10px のまま', () => {
  const js = read('js/journey.js');
  assert.match(js, /id: 'dht-start', name: 'FOREST SCHOOL EXPRESS 0 km', sub: `\$\{s\.name\} START`, type: 'routeend', cls: 'label--route-start',/); // 【Omiya】2 行目は始発駅の名前（大宮 START）。旧：sub: '東京 START'
  const item = js.slice(js.indexOf("id: 'dht-start'"), js.indexOf("id: 'dht-rail-end'"));
  assert.match(item, /wExtra: 176,/);
  const css = read('css/style.css');
  assert.match(css, /\.label--route-start \{ translate: calc\(-50% - 14px\) 0; \}/);
  assert.match(css, /\.label--route-start::after \{ left: auto; right: 0; \}/);
  // route-start に font の指定を足していない（Phase 4F-3 の 12px / 10px のまま）
  const rules = [...css.matchAll(/\.label--route-start[^{]*\{([^}]*)\}/g)].map((m) => m[1]).join(' ');
  assert.doesNotMatch(rules, /font|letter-spacing|scale/);
  assert.match(css, /\.label--routeend \{[^}]*font-size: 12px;/);
  assert.match(css, /\.label--routeend small, \.label--port small \{ display: block; font: 500 10px\/1\.3/);
  // 吹き出し（Journey Progress のノッチと点）は変えていない
  assert.match(css, /\.jp__notch::after \{ content: ""; position: absolute; left: 50%; bottom: -3px; width: 6px; height: 6px; margin-left: -3px; border-radius: 50%; background: var\(--hud-accent\); \}/);
  assert.match(read('js/progress.js'), /const TIP = vw < 520 \? 30 : 26;/);
});

test('CAMERA の「DHT ROUTE 全体」は変更しない（DHT = 距離の単位）', () => {
  assert.match(read('js/config.js'), /\{ id: 'dht-route', label: 'DHT ROUTE 全体', lat: 30\.75, lon: 133\.6, dist: 1900, polar: 24, azimuth: 0 \}/);
});
