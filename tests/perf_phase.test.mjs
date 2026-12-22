// 【Perf】2026-12-22：描画の回数（最大 60 回 / 秒・操作がなければ 30 回 / 秒）と描画解像度の上限（1.75 → 1.5）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FramePacer, ACTIVE_FPS, IDLE_FPS, IDLE_MS } from '../js/framepacer.js';

/** 画面の更新（rAF）を hz 回 / 秒で secs 秒ぶん流し、描いた回数を返す */
function run(p, hz, from, secs) {
  let n = 0;
  const step = 1000 / hz;
  for (let t = from; t < from + secs * 1000 - 1e-6; t += step) if (p.shouldRender(t)) n++;
  return n;
}

test('【Perf】操作しているあいだは最大 60 回 / 秒（60Hz の画面では 1 回も飛ばさない・120Hz / 144Hz でも 60〜72 回）', () => {
  assert.equal(ACTIVE_FPS, 60);
  for (const [hz, lo, hi] of [[60, 59, 60], [120, 59, 61], [144, 59, 73]]) {
    const p = new FramePacer({ now: () => 0 });
    p.poke(0);
    const n = run(p, hz, 0, 1);
    assert.ok(n >= lo && n <= hi, `${hz}Hz → ${n} 回`);
    assert.equal(p.target, ACTIVE_FPS);
  }
});

test('【Perf】操作がないまま 10 秒たつと 30 回 / 秒・操作ですぐ 60 回 / 秒に戻る', () => {
  assert.equal(IDLE_FPS, 30);
  assert.equal(IDLE_MS, 10000);
  const p = new FramePacer({ now: () => 0 });
  p.poke(0);
  run(p, 60, 0, 10); // 0〜10 秒は操作あり扱い
  const idle = run(p, 60, 10000, 2);
  assert.ok(idle >= 29 * 2 && idle <= 31 * 2, `idle ${idle}`);
  assert.equal(p.target, IDLE_FPS);
  assert.equal(p.changedAt, 10000);
  p.poke(12000);
  const back = run(p, 60, 12000, 1);
  assert.ok(back >= 59, `back ${back}`);
  assert.equal(p.target, ACTIVE_FPS);
  // 120Hz の画面でも idle は 30 回前後
  const q = new FramePacer({ now: () => 0 });
  q.poke(-IDLE_MS);
  const n = run(q, 120, 0, 2);
  assert.ok(n >= 58 && n <= 62, `120Hz idle ${n}`);
});

test('【Perf】main.js：描かないフレームは何もしない（時計も進めない）・解像度の上限 1.5・操作の検知', () => {
  const src = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
  assert.match(src, /renderer\.setPixelRatio\(Math\.min\(devicePixelRatio, perf\.pr\)\)/); // 【Perf3】既定 1.5 は perfparams.js（旧：Math.min(devicePixelRatio, 1.5) を直接）
  assert.doesNotMatch(src, /Math\.min\(devicePixelRatio, 1\.75\)/);
  assert.match(src, /framePacer\.configure\(perf\)\.connect\(window\);[^\n]*\n\s*renderer\.setAnimationLoop\(\(\) => \{\n\s*framePacer\.inRoom = boarding\.inRoom;[^\n]*\n\s*if \(!framePacer\.shouldRender\(\)\) return;[^\n]*\n\s*timer\.update\(\);/); // 【Perf3】?idle=・?fps= と車内の印（旧：framePacer.connect(window); の直後に setAnimationLoop）
  const fp = readFileSync(new URL('../js/framepacer.js', import.meta.url), 'utf8');
  for (const ev of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'touchstart']) assert.ok(fp.includes(`'${ev}'`), ev);
});

test('【Perf】車内の自動解像度：30 回 / 秒に抑えているあいだ・切り替え直後は解像度を下げない', () => {
  const src = readFileSync(new URL('../js/interior/train.js', import.meta.url), 'utf8');
  assert.match(src, /import \{ framePacer, ACTIVE_FPS \} from '\.\.\/framepacer\.js';/);
  // 【Perf3】旧：framePacer.target < ACTIVE_FPS（?fps= で上限を下げても、操作しているあいだは自動解像度が働くように idle で判定）
  assert.match(src, /if \(framePacer\.idle \|\| now - framePacer\.changedAt < 1500\) \{[^\n]*\n\s*r\.low = r\.high = 0;\n\s*return;/);
  // 【Perf3】しきい値は上限に合わせる（上限 60 のときは従来の 45 / 58 と同じ。旧：fps < 45・fps >= 58 を直接）
  assert.match(src, /const tgt = Math\.min\(ACTIVE_FPS, framePacer\.target\);/);
  assert.match(src, /r\.low = fps < tgt \* 0\.75 \? r\.low \+ 1 : 0;/);
  assert.match(src, /r\.high = fps >= tgt - 2 \? r\.high \+ 1 : 0;/);
  assert.equal(60 * 0.75, 45);
  assert.equal(60 - 2, 58);
});

test('【Perf】住人のテクスチャ：maxTex のない住人（リンさんなど）も PC 2048 px・タッチ端末 1024 px に縮めて読み込む（GLB はそのまま）', () => {
  const src = readFileSync(new URL('../js/interior/characters.js', import.meta.url), 'utf8');
  assert.match(src, /export const CHAR_TEXTURE_MAX = 2048;/);
  assert.match(src, /const maxTex = this\.def\.maxTex \?\? CHAR_TEXTURE_MAX;[^\n]*\n\s*await capTextures\(root, isTouchUI\(\) \? Math\.min\(1024, maxTex\) : maxTex\);/);
  assert.doesNotMatch(src, /if \(this\.def\.maxTex\) await capTextures/);
});

test('【Perf2】車内だけ通常の深度：素材のシェーダーの先頭で USE_LOGARITHMIC_DEPTH_BUFFER を取り消す・program は別のキー・1 回だけ', async () => {
  const { useLinearDepth, linearDepthScene, LINEAR_DEPTH_KEY } = await import('../js/interior/lineardepth.js');
  const mk = (extra = {}) => ({ onBeforeCompile() {}, customProgramCacheKey() { return 'base'; }, userData: {}, needsUpdate: false, ...extra });
  const m = mk();
  assert.equal(useLinearDepth(m), true);
  assert.equal(useLinearDepth(m), false, '2 回目は何もしない');
  assert.equal(m.needsUpdate, true);
  const sh = { vertexShader: 'void main(){}', fragmentShader: 'void main(){}' };
  m.onBeforeCompile(sh, null);
  assert.ok(sh.vertexShader.startsWith('#undef USE_LOGARITHMIC_DEPTH_BUFFER\n'));
  assert.ok(sh.fragmentShader.startsWith('#undef USE_LOGARITHMIC_DEPTH_BUFFER\n'));
  assert.equal(m.customProgramCacheKey(), 'base' + LINEAR_DEPTH_KEY);
  // 既存の onBeforeCompile（地形・夜景など）は先に呼ぶ
  const calls = [];
  const m2 = mk({ onBeforeCompile(s) { calls.push('prev'); s.fragmentShader += '//prev'; } });
  useLinearDepth(m2);
  const sh2 = { vertexShader: '', fragmentShader: 'x' };
  m2.onBeforeCompile(sh2, null);
  assert.deepEqual(calls, ['prev']);
  assert.ok(sh2.fragmentShader.endsWith('x//prev'));
  // RawShaderMaterial は触らない
  const raw = mk({ isRawShaderMaterial: true });
  assert.equal(useLinearDepth(raw), false);
  assert.equal(raw.needsUpdate, false);
  // シーンの走査（配列の素材も）
  const a = mk(), b = mk(), c = mk();
  const scene = { traverse(fn) { [{ material: a }, { material: [b, c] }, {}].forEach(fn); } };
  assert.equal(linearDepthScene(scene), 3);
  assert.equal(linearDepthScene(scene), 0);
});

test('【Perf2】列車・船（train.js）と Room 1（room1.js）は描く直前に linearDepthScene。?off=lineardepth で従来の対数の深度（比較用）。MAP（main.js）は対数の深度のまま', () => {
  const tr = readFileSync(new URL('../js/interior/train.js', import.meta.url), 'utf8');
  assert.match(tr, /render\(\) \{\n\s*if \(!this\.off\.has\('lineardepth'\)\) linearDepthScene\(this\.scene\);[^\n]*\n\s*this\.renderer\.render\(this\.scene, this\.camera\);/);
  const r1 = readFileSync(new URL('../js/interior/room1.js', import.meta.url), 'utf8');
  assert.match(r1, /render\(\) \{\n\s*linearDepthScene\(this\.scene\);[^\n]*\n\s*this\.renderer\.render\(this\.scene, this\.camera\);/);
  const main = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
  assert.match(main, /logarithmicDepthBuffer: true/);
  assert.doesNotMatch(main, /linearDepth/);
});

test('【Perf3】URL で負荷を試す：aa=0・pr=・idle=・fps=（付けない・範囲外は既定値＝今までと同じ）', async () => {
  const { parsePerfParams, PERF_DEFAULTS } = await import('../js/perfparams.js');
  // 【Perf4】既定を⑤に（旧：{ aa: true, pr: 1.5, idleMs: 10000, roomFps: 60 }）
  assert.deepEqual(PERF_DEFAULTS, { aa: false, pr: 1.25, idleMs: 3000, roomFps: 45 });
  assert.deepEqual(parsePerfParams(''), { aa: false, pr: 1.25, idleMs: 3000, roomFps: 45 });
  assert.deepEqual(parsePerfParams('?date=2026-12-25&aa=0&pr=1.25&idle=3&fps=45'), { aa: false, pr: 1.25, idleMs: 3000, roomFps: 45 });
  assert.deepEqual(parsePerfParams('?aa=1&pr=9&idle=x&fps=5'), { aa: true, pr: 1.25, idleMs: 3000, roomFps: 45 }); // 【Perf4】範囲外は新しい既定（旧：pr 1.5・idle 10000・fps 60）
  assert.deepEqual(parsePerfParams('?pr=0.75&idle=60&fps=20'), { aa: false, pr: 0.75, idleMs: 60000, roomFps: 20 }); // 【Perf4】aa は既定の false（旧：true）
  // 【Perf4】旧の既定に戻す URL
  assert.deepEqual(parsePerfParams('?aa=1&pr=1.5&idle=10&fps=60'), { aa: true, pr: 1.5, idleMs: 10000, roomFps: 60 });
  assert.equal(parsePerfParams('?aa=yes').aa, false, 'aa は 1 / 0 だけ');
  const main = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
  assert.match(main, /antialias: perf\.aa,/);
  assert.match(main, /const perf = parsePerfParams\(location\.search\);/);
});

test('【Perf3】framePacer：idle= の秒数で 30 回に落とす・fps= は車内だけ（MAP は 60 回のまま）', () => {
  const p = new FramePacer({ now: () => 0 }).configure({ idleMs: 3000, roomFps: 45 });
  p.poke(0);
  assert.ok(run(p, 60, 0, 1) >= 59, 'MAP は 60 回');
  p.inRoom = true;
  for (const [k, hz] of [60, 120, 144].entries()) {
    p.poke(1000 + k * 1000);
    const room = run(p, hz, 1000 + k * 1000, 1);
    assert.ok(room >= 43 && room <= 47, `車内 ${hz}Hz → ${room}`);
  }
  assert.equal(p.target, 45);
  assert.equal(p.idle, false);
  const idle = run(p, 60, 3000 + 3000 + 3000, 2); // 最後の操作（3000 ms）から 3 秒たってから
  assert.ok(idle >= 58 && idle <= 62, `idle ${idle}`);
  assert.equal(p.target, 30);
  assert.equal(p.idle, true);
  // 既定（configure しない）は今までと同じ
  const q = new FramePacer({ now: () => 0 });
  q.inRoom = true;
  q.poke(0);
  assert.ok(run(q, 60, 0, 1) >= 59);
  assert.equal(q.idleMs, 10000);
});
