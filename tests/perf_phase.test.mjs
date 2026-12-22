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
  assert.match(src, /renderer\.setPixelRatio\(Math\.min\(devicePixelRatio, 1\.5\)\)/);
  assert.doesNotMatch(src, /Math\.min\(devicePixelRatio, 1\.75\)/);
  assert.match(src, /framePacer\.connect\(window\);\n\s*renderer\.setAnimationLoop\(\(\) => \{\n\s*if \(!framePacer\.shouldRender\(\)\) return;[^\n]*\n\s*timer\.update\(\);/);
  const fp = readFileSync(new URL('../js/framepacer.js', import.meta.url), 'utf8');
  for (const ev of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'touchstart']) assert.ok(fp.includes(`'${ev}'`), ev);
});

test('【Perf】車内の自動解像度：30 回 / 秒に抑えているあいだ・切り替え直後は解像度を下げない', () => {
  const src = readFileSync(new URL('../js/interior/train.js', import.meta.url), 'utf8');
  assert.match(src, /import \{ framePacer, ACTIVE_FPS \} from '\.\.\/framepacer\.js';/);
  assert.match(src, /if \(framePacer\.target < ACTIVE_FPS \|\| now - framePacer\.changedAt < 1500\) \{\n\s*r\.low = r\.high = 0;\n\s*return;/);
  // 45 / 58 fps のしきい値そのものは変えていない
  assert.match(src, /r\.low = fps < 45 \? r\.low \+ 1 : 0;/);
  assert.match(src, /r\.high = fps >= 58 \? r\.high \+ 1 : 0;/);
});

test('【Perf】住人のテクスチャ：maxTex のない住人（リンさんなど）も PC 2048 px・タッチ端末 1024 px に縮めて読み込む（GLB はそのまま）', () => {
  const src = readFileSync(new URL('../js/interior/characters.js', import.meta.url), 'utf8');
  assert.match(src, /export const CHAR_TEXTURE_MAX = 2048;/);
  assert.match(src, /const maxTex = this\.def\.maxTex \?\? CHAR_TEXTURE_MAX;[^\n]*\n\s*await capTextures\(root, isTouchUI\(\) \? Math\.min\(1024, maxTex\) : maxTex\);/);
  assert.doesNotMatch(src, /if \(this\.def\.maxTex\) await capTextures/);
});
