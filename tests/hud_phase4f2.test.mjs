// 【Phase 4F-2】HUD / Branding Unification の静的 DOM / CSS テスト（repo のルートから：node --test tests/hud_phase4f2.test.mjs）
// 実ブラウザの computed style・overflow・Ship の表示は tests/qa/qa_phase4f2_browser.py。
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const fromRoot = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const html = readFileSync(fromRoot('index.html'), 'utf8');
const css = readFileSync(fromRoot('css/style.css'), 'utf8');
const body = html.slice(html.indexOf('<body'));
const cssNoComments = css.replace(/\/\*[\s\S]*?\*\//g, '');

/** CSS の custom property の値（:root の宣言。最初のもの） */
const token = (name) => {
  const m = new RegExp(`${name.replace(/[-]/g, '\\-')}\\s*:\\s*([^;]+);`).exec(cssNoComments);
  return m ? m[1].trim() : null;
};
/** セレクタ（完全一致）の宣言ブロックをすべて連結 */
const rules = (sel) => {
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(cssNoComments))) if (m[1].split(',').map((s) => s.trim()).includes(sel)) out.push(m[2]);
  return out.join(';');
};

test('旧 branding：MAP HUD の「DHT EXPRESS」の文字・title・aria-label が無い（mode ボタンは 4 つ残る）', () => {
  const hud = body.replace(/<script[\s\S]*?<\/script>/g, '');
  assert.ok(!/DHT EXPRESS/i.test(hud), 'DHT EXPRESS in <body>');
  assert.ok(!/brand__mark/.test(html));
  assert.ok(!/\.brand__mark/.test(cssNoComments));
  for (const sel of ['data-vehicle="train"', 'data-vehicle="ship"', 'data-mode="map"', 'data-mode="explore"']) assert.ok(html.includes(sel), sel);
  assert.ok(html.includes('FOREST SCHOOL EXPRESS')); // 車内の branding は維持
});

test('theme hook：中央 Journey Progress / 右上 today は MAP dark、車内 HUD は light', () => {
  assert.match(html, /<section class="panel panel--dht jp hud-dark" id="dht-progress" data-hud-theme="dark"/);
  assert.match(html, /<header class="panel panel--top hud-dark"/);
  assert.match(html, /<div class="room-hud hud-light" id="room1-hud" data-hud-theme="light"/);
  // today の compact HUD（最小化）は同じ #dht-progress の中
  const jp = html.slice(html.indexOf('id="dht-progress"'), html.indexOf('</section>', html.indexOf('id="dht-progress"')));
  assert.ok(jp.includes('class="jp__mini"') && jp.includes('class="jp__mini-km"'));
});

test('design tokens：既存の値を共通 token 化（dark = --hud / --ink / --accent、light = --fs-*）', () => {
  assert.equal(token('--hud-dark-bg'), 'rgba(12, 22, 36, 0.58)');
  assert.equal(token('--hud-dark-border'), 'rgba(255, 255, 255, 0.1)');
  assert.equal(token('--hud-text'), '#eef3f8');
  assert.equal(token('--hud-muted'), '#9fb0c2');
  assert.equal(token('--hud-accent'), '#ffc24a');
  assert.equal(token('--hud-light-bg'), 'rgba(247, 241, 225, 0.94)');
  assert.equal(token('--hud-forest'), '#2f5a37');
  assert.equal(token('--hud-brass'), '#c9a35a');
  for (const t of ['--hud-radius', '--hud-radius-sm', '--hud-radius-lg', '--hud-radius-pill', '--hud-border-width', '--hud-shadow', '--hud-caps', '--hud-num-font']) assert.ok(token(t), t);
  assert.equal(token('--hud'), 'var(--hud-dark-bg)'); // 既存の左上 / 左下 HUD も同じ token
});

test('青白いアクリルの廃止：Journey Progress / compact today に backdrop-filter・シアンのリム・青い glow が無い', () => {
  const jpCss = cssNoComments.slice(cssNoComments.indexOf('.panel--dht.jp {'), cssNoComments.indexOf('.room-hud .room-hud__ship'));
  assert.ok(jpCss.length > 1000);
  assert.ok(!/backdrop-filter\s*:\s*blur/.test(jpCss), 'backdrop blur');
  assert.ok(!/84, 200, 255|78, 190, 255|120, 225, 255|80, 200, 255|60, 160, 255/.test(jpCss), 'cyan rim / glow');
  assert.ok(!/#1e63c4|#0f4fae|--jp-blue/.test(jpCss), 'blue acrylic ink');
  assert.ok(!/text-shadow/.test(jpCss), 'neon text-shadow');
  assert.match(rules('.jp__slab'), /background:\s*var\(--hud-dark-bg-strong\)/);
  assert.match(rules('.jp__mini'), /background:\s*var\(--hud-dark-bg-strong\)/);
  assert.equal(token('--hud-dark-bg-strong').replace(/[\d.]+\)$/, ''), 'rgba(12, 22, 36, '); // 左上 / 左下と同じ色
});

test('today 数字：せのびゴシックの font hook・約 2 倍・横伸ばしなし・km は数字より小さい', () => {
  assert.match(token('--hud-num-font'), /^"Senobi Gothic", "せのびゴシック", /);
  assert.equal(token('--hud-num-size'), '64px'); // v15 34px → 1.88 倍
  assert.equal(token('--hud-mini-num-size'), '42px'); // v15 21px → 2 倍
  const today = rules('.jp .dht-hud__today b');
  assert.match(today, /var\(--hud-num-size\)/);
  assert.match(today, /var\(--hud-num-font\)/);
  assert.match(rules('.jp__mini-km'), /var\(--hud-mini-num-size\)[^;]*var\(--hud-num-font\)/);
  assert.ok(!/scale[XY]?\(/.test(today + rules('.jp__mini-km')), 'transform scale');
  assert.match(rules('.jp .dht-hud__today small'), /font-size:\s*15px/); // km 15px < 64px
  assert.match(rules('.jp .dht-hud__prev b'), /20px/); // Yesterday 20px（従属）
  assert.match(rules('.jp__mini small'), /13px/);
  // フォント未同梱：@font-face は有効化していない（勝手に download しない。FONT ASSET REQUIRED）
  assert.ok(!/@font-face/.test(cssNoComments));
  assert.match(css, /FONT ASSET REQUIRED/);
});

test('Ship ボタン：hidden のとき空白を残さない（display: none）。Phase 4F-1 の規則を維持', () => {
  assert.match(rules('.mode[hidden]'), /display:\s*none/);
});

test('車内 HUD（light variant）：同じ角丸・縁・caps ラベル・dark の操作説明', () => {
  assert.match(rules('.room-hud__plate'), /border-radius:\s*var\(--hud-radius-lg\)/);
  assert.match(rules('.room-hud__plate'), /var\(--hud-light-border\)/);
  assert.match(rules('.room-hud__plate small'), /font:\s*var\(--hud-caps\)/);
  assert.match(rules('.fold__head'), /font:\s*var\(--hud-caps\)/); // MAP の CONTROLS / CAMERA と同じラベル
  assert.match(rules('.room-hud__keys'), /background:\s*var\(--hud-dark-bg-strong\)/);
  assert.match(rules('.room-hud__back'), /var\(--hud-radius-pill\)/);
});
