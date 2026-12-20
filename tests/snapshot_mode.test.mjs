// 【Snapshot Mode】Journey Progress の 3 つ目の表示状態（repo のルートから：node --test tests/snapshot_mode.test.mjs）
// 実ブラウザでの半画面レイアウト・車両の画面位置・Train / Ship・mobile は tests/qa/qa_snapshot_browser.py。
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { revertSnapshot, SNAPSHOT_NEW_FILES } from './fixtures/snapshot/revert.mjs';
import { revertUX, readRevertedUX, UX_NEW_FILES } from './fixtures/ux/revert.mjs'; // 【UX】UX 5 点の行（【UX】印・begin〜end・UX_REPLACEMENTS）を先に戻してから従来どおり md5 を確かめる（期待値は変更なし）
import { revertVoice, VOICE_NEW_FILES } from './fixtures/voice/revert.mjs'; // 【Voice】フルボイスの行（【Voice】印・begin〜end）を先に戻してから従来どおり確かめる（期待値は変更なし）
import { ProgressHud, JP_VIEW_MODES, nextJourneyViewMode } from '../js/progress.js';
import { SNAPSHOT_LAYOUTS, snapshotLayoutFor, sceneryPaneRect, snapshotPaneRect, snapshotTargetPoint, snapshotViewOffset, SnapshotFraming } from '../js/snapshotframing.js';

const fromRoot = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const html = readFileSync(fromRoot('index.html'), 'utf8');
const css = readFileSync(fromRoot('css/style.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const progressSrc = readFileSync(fromRoot('js/progress.js'), 'utf8');
const mainSrc = revertUX(readFileSync(fromRoot('js/main.js'), 'utf8')); // 【UX】Snapshot Mode の Phase の main.js として確かめる（UX で Snapshot からの乗車を許した 3 行は tests/ux_phase.test.mjs で確認）

/* ------------------------------------------------------------------ */
/* 最小の fake DOM（ProgressHud が使う分だけ）                           */
/* ------------------------------------------------------------------ */
class FakeNode {
  constructor(sel) {
    this.sel = sel;
    this.textContent = '';
    this.hidden = false;
    this.dataset = {};
    this.attrs = {};
    this.style = { setProperty() {} };
    this._cls = new Set();
    this.classList = {
      toggle: (c, on) => (on ?? !this._cls.has(c) ? this._cls.add(c) : this._cls.delete(c)),
      add: (c) => this._cls.add(c),
      remove: (c) => this._cls.delete(c),
      contains: (c) => this._cls.has(c),
    };
    this._listeners = {};
    this.focused = false;
  }
  setAttribute(k, v) { this.attrs[k] = v; }
  addEventListener(t, fn) { (this._listeners[t] ??= []).push(fn); }
  click() { for (const fn of this._listeners.click ?? []) fn({ currentTarget: this }); }
  blur() {}
  focus() { this.focused = true; }
}
class FakeRoot extends FakeNode {
  constructor() { super('root'); this.nodes = new Map(); }
  querySelector(sel) {
    if (!this.nodes.has(sel)) this.nodes.set(sel, new FakeNode(sel));
    return this.nodes.get(sel);
  }
}
const fakeGuide = (boards) => ({ ready: true, board: (km) => boards(km) });
function makeHud(boards = () => ({ mode: 'rail', announce: 'ただ今', target: '三島', place: '三島付近', sceneId: null })) {
  const el = new FakeRoot();
  const snap = new FakeRoot();
  snap.hidden = true;
  const changes = [];
  const hud = new ProgressHud(el, { onReplay() {}, guide: fakeGuide(boards), snapshotEl: snap, onSnapshotChange: (on) => changes.push(on) });
  return { hud, el, snap, changes };
}

/* ------------------------------------------------------------------ */
/* Mode state                                                          */
/* ------------------------------------------------------------------ */
test('view mode：MINIMIZED / BUBBLE / SNAPSHOT の 3 状態と遷移表', () => {
  const M = JP_VIEW_MODES;
  assert.deepEqual(Object.values(M), ['MINIMIZED', 'BUBBLE', 'SNAPSHOT']);
  assert.equal(nextJourneyViewMode(M.BUBBLE, 'snapshot'), M.SNAPSHOT);
  assert.equal(nextJourneyViewMode(M.SNAPSHOT, 'bubble'), M.BUBBLE);
  assert.equal(nextJourneyViewMode(M.BUBBLE, 'minimize'), M.MINIMIZED);
  assert.equal(nextJourneyViewMode(M.MINIMIZED, 'expand'), M.BUBBLE);
  // 直接遷移は作らない
  assert.equal(nextJourneyViewMode(M.MINIMIZED, 'snapshot'), M.MINIMIZED);
  assert.equal(nextJourneyViewMode(M.SNAPSHOT, 'minimize'), M.SNAPSHOT);
  assert.equal(nextJourneyViewMode(M.SNAPSHOT, 'expand'), M.SNAPSHOT);
  assert.equal(nextJourneyViewMode(M.BUBBLE, 'bubble'), M.BUBBLE);
});

test('BUBBLE → SNAPSHOT：記号ボタンのクリックで Snapshot、ペインが表示される', () => {
  const { hud, el, snap, changes } = makeHud();
  hud.setMinimized(false, false);
  assert.equal(hud.viewMode, 'BUBBLE');
  el.querySelector('[data-act=snapshot]').click();
  assert.equal(hud.viewMode, 'SNAPSHOT');
  assert.equal(snap.hidden, false);
  assert.ok(el.classList.contains('is-snapshot'));
  assert.equal(el.querySelector('[data-act=snapshot]').attrs['aria-pressed'], 'true');
  assert.deepEqual(changes, [true]);
  assert.ok(snap.querySelector('[data-act=bubble]').focused, 'focus moves to Back');
});

test('SNAPSHOT → BUBBLE：戻るボタンのクリックで吹き出しへ（最小化の状態は変えない）', () => {
  const { hud, el, snap, changes } = makeHud();
  hud.setMinimized(false, false);
  hud.setSnapshot(true, false);
  snap.querySelector('[data-act=bubble]').click();
  assert.equal(hud.viewMode, 'BUBBLE');
  assert.equal(hud.minimized, false);
  assert.equal(snap.hidden, true);
  assert.ok(!el.classList.contains('is-snapshot'));
  assert.deepEqual(changes, [true, false]);
});

test('MINIMIZED からは Snapshot に入らない・既存の最小化 / 再展開は従来どおり', () => {
  const { hud, el, snap, changes } = makeHud();
  el.querySelector('[data-act=minimize]').click();
  assert.equal(hud.viewMode, 'MINIMIZED');
  assert.equal(hud.setSnapshot(true, false), false);
  assert.equal(hud.viewMode, 'MINIMIZED');
  assert.equal(snap.hidden, true);
  assert.deepEqual(changes, []);
  el.querySelector('.jp__mini').click();
  assert.equal(hud.viewMode, 'BUBBLE');
  assert.equal(el.querySelector('.jp__body').hidden, false);
  assert.equal(el.querySelector('.jp__mini').hidden, true);
});

/* ------------------------------------------------------------------ */
/* Text button 禁止                                                     */
/* ------------------------------------------------------------------ */
const buttonHtml = (attr) => {
  const i = html.indexOf(attr);
  assert.ok(i > 0, attr);
  const s = html.lastIndexOf('<button', i);
  return html.slice(s, html.indexOf('</button>', i) + 9);
};
const visibleText = (btn) => btn.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, '').trim();

test('Snapshot ボタン・戻るボタン：画面上の label は記号（SVG）だけ。aria-label / title はある', () => {
  for (const attr of ['data-act="snapshot"', 'data-act="bubble"']) {
    const b = buttonHtml(attr);
    assert.equal(visibleText(b), '', `${attr} visible text`);
    assert.ok(/<svg[^>]*aria-hidden="true"/.test(b), `${attr} symbol`);
    assert.ok(!/[A-Za-z぀-ヿ一-鿿]/.test(visibleText(b)));
    assert.match(b, /aria-label="[^"]+"/);
    assert.match(b, /title="[^"]+"/);
  }
  assert.match(buttonHtml('data-act="snapshot"'), /aria-label="スナップショットモード"/);
  assert.match(buttonHtml('data-act="bubble"'), /aria-label="吹き出しモードへ戻る"/);
  // CSS で文字を足していない（::before / ::after の content）
  assert.ok(!/\.jp__snap[^{]*::(before|after)/.test(css));
  assert.ok(!/\.snap__back[^{]*::(before|after)/.test(css));
});

test('Snapshot ボタンは吹き出し（#dht-progress のヘッダー）、戻るボタンは Snapshot Pane の上部', () => {
  const jp = html.slice(html.indexOf('id="dht-progress"'), html.indexOf('</section>', html.indexOf('id="dht-progress"')));
  assert.ok(jp.includes('data-act="snapshot"'));
  const head = jp.slice(jp.indexOf('<header class="jp__head">'), jp.indexOf('</header>'));
  assert.ok(head.includes('data-act="snapshot"') && head.includes('data-act="minimize"'));
  const sp = html.slice(html.indexOf('id="dht-snapshot"'), html.indexOf('</section>', html.indexOf('id="dht-snapshot"')));
  const spHead = sp.slice(sp.indexOf('<header class="snap__head">'), sp.indexOf('</header>'));
  assert.ok(spHead.includes('data-act="bubble"'));
  assert.ok(!sp.includes('data-act="minimize"'), 'Snapshot 中に最小化ボタンは無い');
  assert.ok(!sp.includes('data-act="replay"'), 'Snapshot 中に再生ボタンは無い');
  assert.match(html, /<section class="snap hud-dark" id="dht-snapshot" data-hud-theme="dark"[^>]* hidden>/);
});

/* ------------------------------------------------------------------ */
/* Data reuse                                                          */
/* ------------------------------------------------------------------ */
test('data reuse：累積距離は Today と同じ文字列（setProgress・カウントアップ中・着地）', () => {
  const { hud, el, snap } = makeHud();
  hud.setLoading();
  assert.equal(snap.querySelector('[data-snap=km]').textContent, '…');
  hud.setProgress({ previousKm: 100, currentKm: 110 }, { ship: { active: false }, train: { moving: true } }, 'url');
  const today = () => el.querySelector('.dht-hud__today b').textContent;
  const snapKm = () => snap.querySelector('[data-snap=km]').textContent;
  assert.equal(today(), '110');
  assert.equal(snapKm(), today());
  for (const live of [100, 101.2, 104.6, 107.5, 109.9]) {
    hud.setTodayLive(live, true); // 再生中（アニメーションの途中で Snapshot に入っても同じ値）
    assert.equal(snapKm(), today(), `live ${live}`);
  }
  hud.setSnapshot(true, false);
  hud.setTodayLive(105, true);
  assert.equal(snapKm(), today());
  hud.setTodayLive(110, false);
  assert.equal(today(), '110');
  assert.equal(snapKm(), '110');
  const v = hud.snapshotValues();
  assert.equal(v.km, v.bubble.km);
});

test('data reuse：駅・現在地は電光掲示板と同じ guide.board(km) の結果（独自の判定なし）', () => {
  let calls = 0;
  const boards = (km) => {
    calls++;
    return km < 1326
      ? { mode: 'rail', announce: km < 112 ? 'ただ今' : '次は', target: km < 112 ? '三島' : '新富士', place: km < 112 ? '三島付近' : '富士川の東岸（静岡県富士市・とても長い地名の例）', sceneId: null }
      : { mode: 'ship', announce: 'まもなく', target: '名瀬港', place: '奄美大島の北', sceneId: null };
  };
  const { hud, el, snap } = makeHud(boards);
  for (const km of [110, 130, 1500]) {
    hud.setLive(km);
    assert.equal(snap.querySelector('[data-snap=ann]').textContent, el.querySelector('[data-led=ann]').textContent);
    assert.equal(snap.querySelector('[data-snap=target]').textContent, el.querySelector('[data-led=target]').textContent);
    assert.equal(snap.querySelector('[data-snap=place]').textContent, el.querySelector('[data-led=place]').textContent);
    assert.equal(snap.querySelector('.snap__station').dataset.mode, el.querySelector('.jp__led').dataset.mode);
    assert.equal(snap.querySelector('.snap__station').dataset.announce, el.querySelector('.jp__led').dataset.announce);
  }
  assert.equal(calls, 3, 'board() は 1 回の setLive で 1 回だけ（Snapshot 用に別に呼ばない）');
  const v = hud.snapshotValues();
  assert.deepEqual([v.announce, v.target, v.place], [v.bubble.announce, v.bubble.target, v.bubble.place]);
  assert.equal(v.target, '名瀬港');
});

test('data reuse（静的）：Snapshot の値は progress.js の既存の更新処理の中だけで書く・新しい距離 / 駅の計算なし', () => {
  const snapWrites = progressSrc.match(/_snapSet\(this\.\$snap\w+, '\w+', [^)]+\)/g) ?? [];
  assert.deepEqual(snapWrites.map((w) => w.replace(/_snapSet\(this\.\$snap(\w+), '\w+', /, '$1 ← ').replace(/\)$/, '')).sort(), [
    "Ann ← b.announce",
    "Km ← '…'",
    'Km ← this._last.today',
    'Km ← this._last.today',
    'Place ← b.place',
    'Tgt ← b.target',
  ]);
  assert.ok(!/snapshot[\s\S]{0,40}(announce|at)\(/i.test(mainSrc.replace(/\/\/.*$/gm, '')), 'main.js は guide を Snapshot 用に呼ばない');
  assert.ok(!/getJourneyPosition|getPositionAtDistance|\.km\s*=/.test(readFileSync(fromRoot('js/snapshotframing.js'), 'utf8')));
});

/* ------------------------------------------------------------------ */
/* Responsive layout                                                   */
/* ------------------------------------------------------------------ */
test('layout：横長 = 右半分 Pane・左半分景観、縦長 = 上半分 Pane・下半分景観（CSS と同じ orientation 判定）', () => {
  assert.equal(snapshotLayoutFor(1440, 900), SNAPSHOT_LAYOUTS.SIDE);
  assert.equal(snapshotLayoutFor(1024, 768), SNAPSHOT_LAYOUTS.SIDE); // 横向きタブレット
  assert.equal(snapshotLayoutFor(844, 390), SNAPSHOT_LAYOUTS.SIDE); // 横向きスマホ
  assert.equal(snapshotLayoutFor(390, 844), SNAPSHOT_LAYOUTS.STACK);
  assert.equal(snapshotLayoutFor(768, 1024), SNAPSHOT_LAYOUTS.STACK); // 縦向きタブレット
  assert.equal(snapshotLayoutFor(800, 800), SNAPSHOT_LAYOUTS.STACK); // CSS の portrait は height >= width
  assert.deepEqual(snapshotPaneRect('side', 1440, 900), { x: 720, y: 0, w: 720, h: 900 });
  assert.deepEqual(sceneryPaneRect('side', 1440, 900), { x: 0, y: 0, w: 720, h: 900 });
  assert.deepEqual(snapshotPaneRect('stack', 390, 844), { x: 0, y: 0, w: 390, h: 422 });
  assert.deepEqual(sceneryPaneRect('stack', 390, 844), { x: 0, y: 422, w: 390, h: 422 });
  // CSS：横長は left: 50% から右端まで、portrait は上端から bottom: 50% まで（独自の px breakpoint なし）
  const base = /\.snap\s*\{([^}]*)\}/.exec(css)[1];
  assert.match(base, /top:\s*0/);
  assert.match(base, /right:\s*0/);
  assert.match(base, /bottom:\s*0/);
  assert.match(base, /left:\s*50%/);
  assert.match(base, /background:\s*var\(--hud-dark-bg-strong\)/);
  const portrait = /@media \(orientation: portrait\) \{\s*\.snap \{([^}]*)\}/.exec(css);
  assert.ok(portrait, 'portrait block');
  assert.match(portrait[1], /left:\s*0/);
  assert.match(portrait[1], /right:\s*0/);
  assert.match(portrait[1], /bottom:\s*50%/);
  assert.ok(mainSrc.includes("matchMedia('(orientation: portrait)')"));
});

test('visual hierarchy：累積距離 > 駅 > 現在地（同じ container 単位で比べる）', () => {
  const size = (sel) => {
    const m = new RegExp(`${sel.replace(/\./g, '\\.')}\\s*\\{[^}]*font:[^;]*?min\\(([\\d.]+)cqw`).exec(css);
    return m ? Number(m[1]) : NaN;
  };
  const km = size('.snap__km b');
  const st = size('.snap__station');
  const pl = size('.snap__place');
  assert.ok(km > st && st > pl, `${km} > ${st} > ${pl}`);
  assert.ok(km >= 20, 'km はペイン幅の 20% 以上');
});

/* ------------------------------------------------------------------ */
/* Framing（screen-space centering）                                     */
/* ------------------------------------------------------------------ */
test('framing：車両のずらす前の画面位置から、景観ペイン中央へ来るだけ投影をずらす', () => {
  // PC：中央付近の車両 → x = W/4 へ
  const pc = snapshotTargetPoint('side', 1440, 900);
  assert.equal(pc.x, 360);
  const o = snapshotViewOffset('side', 1440, 900, { x: 700, y: 520 });
  assert.equal(700 - o.ox, 360);
  assert.equal(520 - o.oy, pc.y);
  // Mobile：x = W/2、y は下ペインの中
  const mb = snapshotTargetPoint('stack', 390, 844);
  assert.equal(mb.x, 195);
  assert.ok(mb.y > 422 && mb.y < 844);
  const o2 = snapshotViewOffset('stack', 390, 844, { x: 210, y: 470 });
  assert.equal(210 - o2.ox, 195);
  assert.equal(470 - o2.oy, mb.y);
  // 車両が見えない（後ろ・null）→ 画面中央を target へ
  const o3 = snapshotViewOffset('side', 1440, 900, null);
  assert.deepEqual(o3, { ox: 360, oy: 450 - pc.y });
  const o4 = snapshotViewOffset('stack', 390, 844, { x: 1, y: 1, behind: true });
  assert.equal(o4.ox, 0);
  // 画面の ±50% まで
  const o5 = snapshotViewOffset('side', 1000, 600, { x: 99999, y: -99999 });
  assert.equal(o5.ox, 500);
  assert.equal(o5.oy, -300);
  for (const v of [o, o2, o3, o4, o5]) assert.ok(Number.isFinite(v.ox) && Number.isFinite(v.oy));
});

test('SnapshotFraming：camera の setViewOffset だけを使い、出たら clearViewOffset（位置・向きは触らない）', () => {
  const log = [];
  const cam = {
    position: Object.freeze({ x: 1, y: 2, z: 3 }),
    setViewOffset: (...a) => log.push(['set', ...a]),
    clearViewOffset: () => log.push(['clear']),
  };
  const f = new SnapshotFraming(cam);
  f.update(() => ({ x: 700, y: 500 }), 'side', 1440, 900, 0.016);
  assert.equal(log.length, 0, 'Snapshot でないときは何もしない');
  f.setActive(true);
  for (let i = 0; i < 200; i++) f.update(() => ({ x: 700, y: 500 }), 'side', 1440, 900, 0.05);
  assert.equal(f.weight, 1);
  const last = log.filter((l) => l[0] === 'set').at(-1);
  assert.deepEqual(last.slice(1, 3), [1440, 900]);
  assert.ok(Math.abs(700 - last[3] - 360) < 0.5, `x lands at W/4 (${700 - last[3]})`);
  assert.deepEqual(last.slice(5), [1440, 900], 'full-size window（scale は変えない）');
  f.setActive(false);
  for (let i = 0; i < 400 && f.weight > 0; i++) f.update(() => null, 'side', 1440, 900, 0.05);
  assert.equal(f.weight, 0);
  log.length = 0;
  f.update(() => null, 'side', 1440, 900, 0.05);
  assert.deepEqual(log, [], '戻りきったら何もしない');
  f.setActive(true);
  f.update(() => ({ x: 700, y: 500 }), 'side', 1440, 900, 0.05);
  f.reset();
  assert.deepEqual(log.at(-1), ['clear']);
  assert.equal(f.weight, 0);
});

test('main.js：Snapshot は同じ camera / renderer（新しい canvas・renderer を作らない）・乗車中は通常の投影', () => {
  assert.equal((mainSrc.match(/new THREE\.WebGLRenderer/g) ?? []).length, 1);
  assert.ok(mainSrc.includes('new SnapshotFraming(camera)'));
  assert.match(mainSrc, /boarding\.o\.canBoard = \(\) => !hud\.snapshot && _canBoardBase\(\);/);
  assert.match(mainSrc, /boarding\.state !== 'map' && \(hud\.snapshot \|\| snapFraming\.weight > 0\)/);
  // 距離・ルート・車両位置を書き換えない
  const block = mainSrc.slice(mainSrc.indexOf('【Snapshot Mode】Journey Progress の 3 つ目'), mainSrc.indexOf('/** v15: 追跡中の乗り物'));
  assert.ok(block.length > 200);
  assert.ok(!/setProgress|liveKm\s*=|position\.(set|copy)|\.km\s*=/.test(block));
});

test('差分は Snapshot Mode の分だけ：【Snapshot】の行を戻すと main.js・progress.js・style.css・index.html は baseline（Phase D）と同一。ほかの production は無変更', () => {
  const md5 = (x) => createHash('md5').update(x).digest('hex');
  for (const [f, h] of [
    ['js/main.js', 'c9b0a3e024efa96eb03c77165701a209'],
    ['js/progress.js', '245fe3e212d8eb8376252e5090c005b3'],
    ['css/style.css', 'aa8ca4fc2d4ced3a6e9bc447195e5cdb'],
    ['index.html', '006a004fe8c261890d6033cf1df3e808'],
  ]) assert.equal(md5(revertSnapshot(revertVoice(revertUX(readFileSync(fromRoot(f), 'utf8'))))), h, f); // 【UX】 // 【Voice】main.js・index.html はフルボイスの行も戻す
  assert.deepEqual(SNAPSHOT_NEW_FILES, ['js/snapshotframing.js']);
  // Snapshot の印がある production ファイルは上の 4 つだけ（他の JS は無変更）
  const walk = (d) => readdirSync(fromRoot(d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'vendor' ? [] : walk(`${d}/${e.name}`)) : [`${d}/${e.name}`]));
  const marked = walk('js').filter((f) => f.endsWith('.js') && !SNAPSHOT_NEW_FILES.includes(f) && /【Snapshot(:begin|:end)?】/.test(readFileSync(fromRoot(f), 'utf8'))).sort();
  assert.deepEqual(marked, ['js/main.js', 'js/progress.js']);
});
