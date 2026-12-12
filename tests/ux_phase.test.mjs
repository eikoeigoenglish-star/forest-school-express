// 【UX】UX 5 点：(1) BGM の初期音量 20%（保存済みの値は維持）(2) Snapshot Mode の再生ボタン (3) Snapshot Mode からの乗車
//   (4) 止まって乗れる状態が 2 秒続いたら乗車案内のバルーン（Snapshot Mode では出さない） (5) 列車 Dining & Lounge の左舷の椅子 3 脚の撤去と M（Rabbit）の食事位置
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import { AudioSettings, AUDIO_DEFAULTS, AUDIO_SETTINGS_KEY } from '../js/audio/audiosettings.js';
import { BoardingHint, HINT_DELAY_SEC, HINT_TEXT, hintText, placeHint } from '../js/boardinghint.js';
import { FakeStorage } from './fixtures/voice/fakes.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (f) => readFileSync(root + f, 'utf8');
const vendor = pathToFileURL(root + 'js/vendor/').href;
register(
  'data:text/javascript,' +
    encodeURIComponent(`export async function resolve(s, c, n) {
  if (s === 'three') return { url: ${JSON.stringify(vendor)} + 'three.module.js', shortCircuit: true };
  if (s.startsWith('three/addons/')) return { url: ${JSON.stringify(vendor)} + 'addons/' + s.slice(13), shortCircuit: true };
  return n(s, c);
}`),
);
const THREE = await import(vendor + 'three.module.js');
const { LOUNGE, LOUNGE_BAY, WALL, CORRIDOR } = await import('../js/interior/layout.js');
const { buildLounge, LOUNGE_SEATS, DINING_TABLE, HOLOGRAM_POS } = await import('../js/interior/lounge.js');
const { RESIDENT_PLACEMENTS, BODY_RADIUS, validateResidentPlacements } = await import('../js/interior/residentplacement.js');
const { MEAL_SLOTS, resolveMealSlot } = await import('../js/mealprops.js');

/* ---------------------------------------------------------------------- */
/* (1) BGM の初期音量                                                          */
/* ---------------------------------------------------------------------- */
test('BGM default：保存なし（fresh localStorage）→ BGM 20%・ON。ボイスは 100%・ON のまま', () => {
  assert.equal(AUDIO_DEFAULTS.bgmVolume, 20);
  assert.equal(AUDIO_DEFAULTS.voiceVolume, 100);
  assert.equal(AUDIO_DEFAULTS.bgmEnabled, true);
  assert.equal(AUDIO_DEFAULTS.voiceEnabled, true);
  const s = new AudioSettings({ storage: new FakeStorage() });
  assert.deepEqual(s.snapshot(), { bgmEnabled: true, bgmVolume: 20, voiceEnabled: true, voiceVolume: 100, seEnabled: true, seVolume: 20 }); // 【Portal】SE ON / 20% を追加
  assert.equal(s.bgmGain, 0.2);
  assert.equal(s.restored, false);
  // 読んだだけでは保存しない（初期値を書き込まない）
  const st = new FakeStorage();
  new AudioSettings({ storage: st });
  assert.equal(st.writes, 0);
});

test('BGM default：保存済みの BGM 音量（30% / 80% / 50%）・ボイスの値は上書きしない（migration しない）', () => {
  for (const v of [30, 80, 50, 0, 100]) {
    const raw = JSON.stringify({ bgmEnabled: true, bgmVolume: v, voiceEnabled: false, voiceVolume: 64 });
    const st = new FakeStorage({ [AUDIO_SETTINGS_KEY]: raw });
    const s = new AudioSettings({ storage: st });
    assert.equal(s.bgmVolume, v);
    assert.equal(s.voiceVolume, 64);
    assert.equal(s.voiceEnabled, false);
    assert.equal(st.getItem(AUDIO_SETTINGS_KEY), raw, '保存値はそのまま');
    assert.equal(st.writes, 0);
  }
  // BGM 音量だけ欠けた古い保存値：欠けた項目だけ初期値（20%）。保存済みの他の値は維持
  const s = new AudioSettings({ storage: new FakeStorage({ [AUDIO_SETTINGS_KEY]: JSON.stringify({ bgmEnabled: false, voiceVolume: 70 }) }) });
  assert.deepEqual(s.snapshot(), { bgmEnabled: false, bgmVolume: 20, voiceEnabled: true, voiceVolume: 70, seEnabled: true, seVolume: 20 }); // 【Portal】SE も欠けた項目として初期値
  // key は変えていない
  assert.equal(AUDIO_SETTINGS_KEY, 'forestSchoolExpress.audioSettings.v1');
  // 設定 UI の初期表示も 20%（JS の render で現在値に上書きされる）
  const html = read('index.html');
  assert.match(html, /value="20" data-aset="bgmVolume"/);
  assert.match(html, /data-aset-out="bgmVolume">20%</);
  assert.match(html, /value="100" data-aset="voiceVolume"/);
});

/* ---------------------------------------------------------------------- */
/* (2) Snapshot Mode の再生ボタン・(3) Snapshot Mode からの乗車                  */
/* ---------------------------------------------------------------------- */
const html = read('index.html');
const main = read('js/main.js');
const css = read('css/style.css');
const snapPane = html.slice(html.indexOf('<section class="snap hud-dark" id="dht-snapshot"'), html.indexOf('</section>', html.indexOf('id="dht-snapshot"')));

test('Snapshot Mode の再生ボタン：「現在地」の直下にあり（【Portal】ペイン上部の右端から移動）、押すと Journey Progress の再生ボタンと同じ処理（同じボタンを押す）', () => {
  const head = snapPane.slice(snapPane.indexOf('<header class="snap__head">'), snapPane.indexOf('</header>'));
  assert.doesNotMatch(head, /snap-replay/); // 【Portal】右上には置かない
  assert.match(snapPane, /<span data-snap="place"><\/span><\/span>\n {10}<\/p>\n {10}<button type="button" class="dht-play snap__play" data-act="snap-replay" title="昨日 → 今日 を再生" aria-label="昨日から今日を再生">/); // 【Portal】現在地の直下
  assert.match(main, /document\.querySelector\('#dht-snapshot \[data-act="snap-replay"\]'\)\?\.addEventListener\('click', \(e\) => \{\n {2}e\.currentTarget\.blur\(\);\n {2}document\.querySelector\('#dht-progress \[data-act="replay"\]'\)\.click\(\);/);
  // Snapshot Mode で隠す規則にかからない（ペインの中・visibility の上書きなし）。通常の吹き出し・左上の HUD・歯車は従来どおり隠す
  assert.doesNotMatch(css, /snap__play[^{]*\{[^}]*(visibility:\s*hidden|display:\s*none)/);
  assert.match(css, /body\.is-snapshot #dht-progress,\nbody\.is-snapshot \.panel--top,\nbody\.is-snapshot #presets,\nbody\.is-snapshot #help \{ visibility: hidden; pointer-events: none; \}/);
  assert.match(read('css/audio.css'), /body\.is-snapshot \.audio-gear \{ visibility: hidden; pointer-events: none; \}/);
  // Snapshot のペインの他の要素（Today・駅・現在地・ブランド）はそのまま
  for (const k of ['data-snap="km"', 'data-snap="ann"', 'data-snap="target"', 'data-snap="place"', 'snap__brand']) assert.ok(snapPane.includes(k), k);
  // 再生ボタンの元の処理（vehicles.play）は 1 か所だけ（Snapshot 用に複製していない）
  assert.equal((main.match(/vehicles\.play\(0\.2\)/g) ?? []).length, 1);
});

test('Snapshot Mode からの乗車：canBoard から Snapshot の除外を外す・ダイアログの間は Snapshot を閉じない・ダイアログの Esc（キャンセル）で Snapshot を閉じない', () => {
  assert.match(main, /boarding\.o\.canBoard = \(\) => !hud\.snapshot && _canBoardBase\(\);\nboarding\.o\.canBoard = _canBoardBase;/);
  assert.match(main, /if \(boarding\.state !== 'map' && boarding\.state !== 'dialog' && \(hud\.snapshot \|\| snapFraming\.weight > 0\)\) \{/);
  assert.match(main, /if \(e\.code === 'Escape' && hud\.snapshot && !boarding\.inRoom && !e\.defaultPrevented && boarding\.state === 'map'\) \{/);
  // 乗車の処理は既存の boarding.js（openDialog / board）だけ。Snapshot 用の乗車ロジックは無い・boarding.js は変更なし
  assert.doesNotMatch(main.replace(/\/\*[\s\S]*?\*\//g, ''), /snapshot[^\n]*openDialog|openDialog[^\n]*snapshot/i);
  const b = read('js/boarding.js');
  assert.match(b, /if \(e\.code === 'Escape'\) \{\n {8}e\.preventDefault\(\);\n {8}this\.closeDialog\(\);/); // ダイアログの Esc は preventDefault する（main.js はそれを見て Snapshot を閉じない）
  assert.doesNotMatch(b, /【UX】/);
});

/* ---------------------------------------------------------------------- */
/* (4) 乗車案内のバルーン                                                       */
/* ---------------------------------------------------------------------- */
const frame = (h, dt, o = {}) =>
  h.step(dt, { playing: false, kind: 'train', snapshot: false, onMap: true, canBoard: true, available: () => true, screen: () => ({ x: 600, y: 400, behind: false }), avoid: () => [], vw: 1440, vh: 900, ...o });
/** n 秒ぶんのフレーム（0.1 秒刻み）。最後のフレームの結果 */
const frames = (h, sec, o = {}) => {
  let v = false;
  for (let n = Math.round(sec / 0.1); n > 0; n--) v = frame(h, 0.1, o);
  return v;
};

test('バルーン：当日 0 km・Journey 未再生・最初から止まっている → MAP 表示から 2 秒後に表示（再生したか・動いたかは見ない）', () => {
  assert.equal(HINT_DELAY_SEC, 2);
  const h = new BoardingHint();
  assert.equal(frame(h, 0.1), false, '条件がそろったフレーム（ここから数え始める）');
  assert.equal(frames(h, 1.9), false, '1.9 秒');
  assert.equal(frame(h, 0.1), true, '2 秒');
  assert.equal(h.snapshot().text, '列車をクリックして乗車できます');
  // MAP を開いた時点で今日の再生が終わって止まっている（再生のフラグや移動の記録は入力に無い）も同じ
  const g = new BoardingHint();
  assert.equal(frames(g, 2.2), true);
  // main.js は「動いたか」を渡さない（今日の乗り物・止まっているか・Snapshot か・乗れるか だけ）
  const main = read('js/main.js');
  assert.doesNotMatch(main, /movedKind|vehicles\.anim/);
  assert.match(main, /kind: vehicles\.plan \? \(vehicles\.plan\.ship\.active \? 'ship' : 'train'\) : null,/);
  assert.match(main, /snapshot: hud\.snapshot,/);
});

test('バルーン：移動中は非表示・停止したら停止から 2 秒後に表示', () => {
  const h = new BoardingHint();
  for (let i = 0; i < 60; i++) assert.equal(frame(h, 0.1, { playing: true }), false, '移動中');
  assert.equal(frame(h, 0.1), false, '停止したフレーム');
  assert.equal(frames(h, 1.9), false, '停止 1.9 秒');
  assert.equal(frame(h, 0.1), true, '停止 2 秒');
  // 表示中に動き始める → 消える → 止まって 2 秒後にまた 1 個
  assert.equal(frame(h, 0.1, { playing: true }), false);
  assert.equal(h.visible, false);
  assert.equal(frames(h, 2.0), false);
  assert.equal(frame(h, 0.1), true);
  assert.equal(h.snapshot().shows, 2);
});

test('バルーン：Snapshot Mode では出さない。終了して通常の MAP に戻った時点で止まって乗れるなら、そこから 2 秒後に表示', () => {
  const h = new BoardingHint();
  assert.equal(frames(h, 5, { snapshot: true }), false, 'Snapshot Mode の間');
  assert.equal(frame(h, 0.1), false, 'Snapshot Mode を終えたフレーム');
  assert.equal(frames(h, 1.9), false);
  assert.equal(frame(h, 0.1), true, '終了から 2 秒');
  // 表示中に Snapshot Mode へ入る → 消える（dismiss ではない）→ 戻ると 2 秒後にまた出る
  assert.equal(frame(h, 0.1, { snapshot: true }), false);
  assert.equal(frames(h, 2.1), true);
});

test('バルーン：文言（Train / Ship × PC「クリック」/ touch「タップ」）', () => {
  assert.deepEqual(HINT_TEXT, {
    train: { pc: '列車をクリックして乗車できます', touch: '列車をタップして乗車できます' },
    ship: { pc: '船をクリックして乗船できます', touch: '船をタップして乗船できます' },
  });
  for (const [kind, touch, text] of [['train', false, '列車をクリックして乗車できます'], ['train', true, '列車をタップして乗車できます'], ['ship', false, '船をクリックして乗船できます'], ['ship', true, '船をタップして乗船できます']]) {
    assert.equal(hintText(kind, touch), text);
    const h = new BoardingHint({ isTouch: () => touch });
    assert.equal(frames(h, 2.1, { kind }), true);
    assert.equal(h.snapshot().text, text);
    assert.equal(h.snapshot().kind, kind);
  }
});

test('バルーン：同じ止まっている状態では 1 個だけ（毎フレーム作らない）', () => {
  const h = new BoardingHint();
  frames(h, 2.1);
  for (let i = 0; i < 300; i++) frame(h, 0.016);
  assert.equal(h.snapshot().shows, 1);
  assert.equal(h.visible, true);
});

test('バルーン：確認ダイアログを開いたら消え、その乗り物はこのページでは再表示しない（いいえ / Esc・車内から戻る・動いて止まっても）', () => {
  const h = new BoardingHint();
  frames(h, 2.1);
  assert.equal(h.visible, true);
  assert.equal(frame(h, 0.1, { onMap: false, dialogKind: 'train' }), false, '列車をクリック → 確認ダイアログ');
  assert.equal(h.visible, false);
  assert.deepEqual(h.snapshot().acknowledged, ['train']);
  assert.equal(frames(h, 10), false, 'いいえ / Esc で MAP に戻っても出さない');
  frames(h, 1, { playing: true });
  assert.equal(frames(h, 10), false, '動いて止まっても出さない');
  frames(h, 1, { onMap: false });
  assert.equal(frames(h, 10), false, '車内から MAP へ戻っても出さない');
  assert.equal(h.snapshot().shows, 1);
  // 保存しない：新しいページ（= 新しいインスタンス）では元どおり出す
  assert.equal(frames(new BoardingHint(), 2.1), true);
  // 2 秒になる前にダイアログを開いた場合も、以後は出さない
  const g = new BoardingHint();
  frames(g, 1.0);
  frame(g, 0.1, { onMap: false, dialogKind: 'train' });
  assert.equal(frames(g, 5), false);
  assert.equal(g.snapshot().shows, 0);
  // 乗り物ごと：列車のダイアログを開いても、船の日はまだ案内する
  assert.equal(frames(g, 2.2, { kind: 'ship' }), true);
  // main.js：確認ダイアログを開いている乗り物を渡す・localStorage には保存しない
  assert.match(read('js/main.js'), /dialogKind: boarding\.state === 'dialog' \? boarding\.kind : null,/);
  assert.doesNotMatch(read('js/boardinghint.js'), /localStorage|sessionStorage/);
});

test('バルーン：ダイアログを開いていなければ、動き始めると消え、また止まって 2 秒で表示（既存の消去条件）', () => {
  const h = new BoardingHint();
  frames(h, 2.1);
  assert.equal(frame(h, 0.1, { playing: true }), false, '動き始めた');
  assert.equal(h.visible, false);
  assert.equal(frame(h, 0.1), false, '再停止したフレーム');
  assert.equal(frames(h, 1.9), false);
  assert.equal(frame(h, 0.1), true);
  assert.equal(h.snapshot().shows, 2);
  // MAP を離れた（ダイアログ以外）・dismiss()：消して数え直す
  assert.equal(frame(h, 0.1, { onMap: false }), false);
  const d = new BoardingHint();
  frames(d, 2.1);
  d.dismiss();
  assert.equal(d.visible, false);
  assert.equal(frames(d, 1.9), false);
});

test('バルーン：乗れない・カメラ移動中（canBoard false）・乗り物がまだ無いときは出さず、2 秒を数え直す。画面の外は隠すだけ', () => {
  const h = new BoardingHint();
  frames(h, 1.5);
  frame(h, 0.1, { canBoard: false });
  assert.equal(frames(h, 1.5), false, '途切れたので数え直し');
  assert.equal(frames(h, 0.6), true);
  assert.equal(frame(h, 0.1, { screen: () => ({ x: 0, y: 0, behind: true }) }), false, '画面の外');
  assert.equal(frame(h, 0.1), true, '戻ればすぐ（数え直さない）');
  assert.equal(h.snapshot().shows, 1);
  const n = new BoardingHint();
  assert.equal(frames(n, 5, { kind: null }), false, '乗り物がまだ無い');
  const u = new BoardingHint();
  assert.equal(frames(u, 5, { available: () => false }), false, 'その乗り物に乗れない（journey state）');
});

test('バルーンの位置：車両の近く（下 → 上 → 右 → 左）・車両を隠さない・避ける矩形（Journey Progress など）に掛からない・画面外にはみ出さない', () => {
  const w = 240, h = 34;
  const p = placeHint({ x: 600, y: 400 }, w, h, [], 1440, 900);
  assert.equal(p.side, 'below');
  assert.ok(p.y >= 400 + 18 && p.x === 600 - w / 2);
  // 下に Journey Progress → 上
  const jp = { left: 400, right: 800, top: 410, bottom: 700 };
  const q = placeHint({ x: 600, y: 400 }, w, h, [jp], 1440, 900);
  assert.equal(q.side, 'above');
  assert.ok(q.y + h <= 400 - 18);
  // 画面の端（スマートフォン 390 幅）でもはみ出さない
  for (const v of [{ x: 5, y: 5 }, { x: 385, y: 839 }, { x: 195, y: 420 }, { x: 380, y: 30 }]) {
    const r = placeHint(v, 230, 32, [], 390, 844);
    assert.ok(r.x >= 8 && r.x + 230 <= 390 - 8 + 1e-9 && r.y >= 8 && r.y + 32 <= 844 - 8 + 1e-9, JSON.stringify([v, r]));
  }
  // 要素（DOM）は main.js で 1 回だけ作る・バルーンは操作を受けない（下の車両をそのまま押せる）
  assert.equal((main.match(/createBoardingHintElement\(/g) ?? []).length, 1);
  assert.match(css, /\.board-hint \{\n {2}position: absolute; left: 0; top: 0; z-index: 7; pointer-events: none;/);
  assert.match(main, /boardHintFrame\(rawDt\);/); // 実時間（描画が重くてもフレームの dt 上限で遅れない）
  // 避ける矩形：Journey Progress・Snapshot のペイン・左上の HUD・歯車
  assert.match(main, /\['#dht-progress', '#dht-snapshot', '\.panel--top', '#presets', '#help', '#audio-gear'\]/);
});

/* ---------------------------------------------------------------------- */
/* (5) 列車 Dining & Lounge：左舷の椅子 3 脚の撤去・M の食事位置                 */
/* ---------------------------------------------------------------------- */
function probe() {
  const meshes = [];
  const colls = [];
  const bb = (geo, m) => {
    geo.computeBoundingBox();
    const b = geo.boundingBox.clone();
    if (m) b.applyMatrix4(m);
    return { x0: b.min.x, x1: b.max.x, y0: b.min.y, y1: b.max.y, z0: b.min.z, z1: b.max.z };
  };
  const b = {
    sec: 'lounge',
    section(n) { const p = this.sec; this.sec = n; return p; },
    B(key, x0, x1, y0, y1, z0, z1) { meshes.push({ key, x0, x1, y0, y1, z0, z1 }); },
    RB(key, w, h, d, r, x, y, z) { meshes.push({ key, x0: x - w / 2, x1: x + w / 2, y0: y - h / 2, y1: y + h / 2, z0: z - d / 2, z1: z + d / 2 }); },
    add(key, geo, m) { meshes.push({ key, ...bb(geo, m) }); },
    finish() {},
    foliage(R, x, y, z, r) { meshes.push({ key: 'foliage', x0: x - r, x1: x + r, y0: y, y1: y + r, z0: z - r, z1: z + r }); },
    ivy() {},
    coll(x0, x1, z0, z1, o = {}) { colls.push({ x0, x1, z0, z1, ...o }); },
    ring: (ow, oh, d) => new THREE.BoxGeometry(d, oh, ow).rotateY(Math.PI / 2),
    curtain: (w, h) => new THREE.BoxGeometry(w, h, 0.05).translate(0, h / 2, 0),
    rbGeo: (w, h, d) => new THREE.BoxGeometry(w, h, d),
  };
  buildLounge(b);
  return { meshes, colls };
}
const P = probe();
const PORT = LOUNGE_SEATS.filter((s) => s.kind === 'dining' && s.z > (DINING_TABLE.z0 + DINING_TABLE.z1) / 2);
const STAR = LOUNGE_SEATS.filter((s) => s.kind === 'dining' && s.z < (DINING_TABLE.z0 + DINING_TABLE.z1) / 2);

test('左舷側の食卓の椅子 3 脚（dining-p1〜p3）はすべて無い：形（革の座面・脚）も当たり判定も残っていない。右舷の 3 脚・アームチェア 4 脚はそのまま', () => {
  assert.deepEqual(PORT.map((s) => s.id), ['dining-p1', 'dining-p2', 'dining-p3']);
  const chairs = P.colls.filter((c) => c.name === 'lounge:chair');
  assert.equal(chairs.length, 3);
  for (const s of STAR) assert.ok(chairs.some((c) => Math.abs((c.x0 + c.x1) / 2 - s.x) < 1e-9 && Math.abs((c.z0 + c.z1) / 2 - s.z) < 1e-9), `右舷 ${s.id}`);
  for (const s of PORT) {
    // その席の 0.3 m 以内に当たり判定（見えない障害物）も、椅子の形（革の座面 leatherGreen・木の脚 woodDark の細い棒）も無い
    for (const c of P.colls.filter((q) => !q.wall)) {
      const dx = Math.max(c.x0 - s.x, 0, s.x - c.x1);
      const dz = Math.max(c.z0 - s.z, 0, s.z - c.z1);
      assert.ok(Math.hypot(dx, dz) > 0.3, `${s.id} に ${c.name} が残っている`);
    }
    const m = P.meshes.filter((q) => ['leatherGreen'].includes(q.key) && q.x0 < s.x + 0.3 && q.x1 > s.x - 0.3 && q.z0 < s.z + 0.3 && q.z1 > s.z - 0.3);
    assert.deepEqual(m, [], `${s.id} の座面`);
  }
  assert.equal(P.colls.filter((c) => c.name === 'lounge:armchair').length, 4);
  // 食卓・カウンター・丸テーブルなど他の家具の当たり判定は数も同じ（椅子 3 つ分だけ減った）
  assert.equal(P.colls.filter((c) => c.name === 'lounge:table').length, 1);
});

/** 0.05 m の格子で、葉っぱ（半径 0.15）が歩ける床を探す */
function walk() {
  const hgrid = 0.05, r = 0.15, x0 = 7.5, x1 = LOUNGE.x1, z1 = LOUNGE.z1;
  const nx = Math.round((x1 - x0) / hgrid), nz = Math.round(z1 / hgrid);
  const blocks = [...P.colls, { x0: HOLOGRAM_POS.x - 0.42, x1: HOLOGRAM_POS.x + 0.42, z0: HOLOGRAM_POS.z - 0.42, z1: HOLOGRAM_POS.z + 0.42 }, { x0: x0 - 1, x1: LOUNGE.x0 - WALL, z0: -1, z1: CORRIDOR.z0 }];
  const free = (x, z) => {
    if (z < r || z > z1 - r || x > x1 - r) return false;
    for (const b of blocks) {
      const dx = Math.max(b.x0 - x, 0, x - b.x1);
      const dz = Math.max(b.z0 - z, 0, z - b.z1);
      if (dx * dx + dz * dz < r * r - 1e-9) return false;
    }
    return true;
  };
  const seen = new Uint8Array((nx + 1) * (nz + 1));
  const q = [];
  const start = [Math.round((9.6 - x0) / hgrid), Math.round(3.7 / hgrid)]; // ラウンジの入口（tests/lounge_extension_phaseA.test.mjs の 'enter'）
  seen[start[0] * (nz + 1) + start[1]] = 1;
  q.push(start);
  while (q.length) {
    const [i, k] = q.pop();
    for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di, c = k + dk;
      if (a < 0 || a > nx || c < 0 || c > nz || seen[a * (nz + 1) + c]) continue;
      if (!free(x0 + a * hgrid, c * hgrid)) continue;
      seen[a * (nz + 1) + c] = 1;
      q.push([a, c]);
    }
  }
  return { reach: (x, z) => !!seen[Math.round((x - x0) / hgrid) * (nz + 1) + Math.round(z / hgrid)], free };
}

test('通路：入口から最後部まで歩ける。左舷側は食卓の横を椅子の位置ごとまっすぐ通れる（見えない障害物なし）', () => {
  const W = walk();
  // 目的地は tests/lounge_extension_phaseA.test.mjs の歩行の確認と同じ点
  for (const [k, [x, z]] of Object.entries({ 'dining-port': [19.2, 3.35], 'lounge-area': [21.4, 2.3], 'rear-round-table': [23.15, 2.15] })) assert.ok(W.reach(x, z), k);
  // 左舷の通路：食卓の前から後ろまで z = 2.95（もと椅子の中心の列）・z = 3.2 を一直線に通れる
  for (const z of [2.95, 3.2]) {
    for (let x = DINING_TABLE.x0 - 0.6; x <= DINING_TABLE.x1 + 0.6; x += 0.05) assert.ok(W.free(x, z), `x ${x.toFixed(2)} z ${z}`);
  }
  // 左舷側の通路の幅（食卓の左舷の縁 → 次の障害物）：葉っぱの直径 0.3 m より十分広い
  for (const s of PORT) {
    let z = DINING_TABLE.z1 + 0.02 + 0.16; // 食卓の当たり判定（縁 + 0.02）から葉っぱの半径 0.15 の外
    while (W.free(s.x, z) && z < LOUNGE.z1) z += 0.01;
    assert.ok(z - DINING_TABLE.z1 > 1.0, `${s.id} の横の通路の幅 ${(z - DINING_TABLE.z1).toFixed(2)} m`);
  }
});

test('M（Rabbit）の列車の食事位置：窓辺のアームチェアの先頭側（lounge-1）。Y（Dog）は後尾側（lounge-2）のまま・重ならない', () => {
  const T = RESIDENT_PLACEMENTS.train['Dining & Lounge'];
  const m = T.rabbit;
  const y = T.dog;
  const s1 = LOUNGE_SEATS.find((s) => s.id === 'lounge-1');
  const s2 = LOUNGE_SEATS.find((s) => s.id === 'lounge-2');
  assert.deepEqual({ ...m }, { x: 17.15 + LOUNGE_BAY, y: 0.49, z: 0.85, facing: -Math.PI / 2, slot: 'lounge-1' });
  assert.deepEqual({ ...y }, { x: 18.75 + LOUNGE_BAY, y: 0.49, z: 0.85, facing: Math.PI / 2, slot: 'lounge-2' }, 'Y は変更なし');
  assert.ok(Math.abs(m.x - s1.x) < 1e-9 && Math.abs(m.z - s1.z) < 1e-9 && m.facing === s1.yaw, 'lounge-1 の上・座面の向き');
  assert.ok(m.x < y.x, 'M は先頭側（x が小さい）・Y は後尾側');
  assert.ok(Math.hypot(m.x - y.x, m.z - y.z) > BODY_RADIUS.rabbit + BODY_RADIUS.dog + 0.8, '重ならない（別のアームチェア）');
  // lounge-1 は他の住人と共有していない・全分の検証も通る
  assert.deepEqual(Object.entries(T).filter(([, p]) => p.slot === 'lounge-1').map(([id]) => id), ['rabbit']);
  for (const v of ['train', 'ship']) assert.ok(validateResidentPlacements(v).ok, v);
  // 料理も M の席の前（窓辺の小卓の先頭側）。Y の料理（lounge-2）は同じ
  assert.equal(resolveMealSlot('train', 'rabbit', 'Dining & Lounge').slot, 'lounge-1');
  assert.deepEqual({ ...MEAL_SLOTS.train['Dining & Lounge']['lounge-1'] }, { x: 17.82 + LOUNGE_BAY, y: 0.55, z: 0.99, yaw: -Math.PI / 2 });
  assert.deepEqual({ ...MEAL_SLOTS.train['Dining & Lounge']['lounge-2'] }, { x: 18.08 + LOUNGE_BAY, y: 0.55, z: 0.99, yaw: Math.PI / 2 });
  assert.equal(MEAL_SLOTS.train['Dining & Lounge']['dining-p2'], undefined);
});

test('Ship の M・Y・家具は変更なし。列車の M 以外の placement も変更なし', () => {
  assert.deepEqual({ ...RESIDENT_PLACEMENTS.ship['Dining & Lounge'].rabbit }, { x: 8.62, y: 0.52, z: 2.8, facing: 0, slot: 'table1-p2' });
  assert.deepEqual({ ...RESIDENT_PLACEMENTS.ship['Dining & Lounge'].dog }, { x: 7.98, y: 0.52, z: 1.3, facing: Math.PI, slot: 'table1-s1' });
  assert.equal(resolveMealSlot('ship', 'rabbit', 'Dining & Lounge').slot, 'table1-p2');
  for (const f of ['js/interior/ship.js', 'js/interior/shipbuild.js', 'js/interior/shiplayout.js', 'js/interior/shipcharacters.js']) assert.doesNotMatch(read(f), /【UX/, f);
  // residentplacement.js の差分は M の 1 行だけ・lounge.js の差分は椅子を飛ばす 1 行だけ
  const rp = read('js/interior/residentplacement.js');
  assert.match(rp, /rabbit: P\(17\.15 \+ LOUNGE_BAY, ARM, 0\.85, -HALF, 'lounge-1'\)/);
  assert.equal(read('js/interior/lounge.js').split('\n').filter((l) => l.includes('【UX')).length, 1);
});
