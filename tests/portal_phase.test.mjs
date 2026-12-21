// 【Portal】Snapshot の再生ボタンの位置・SE 設定・ホログラムの起動音・車内エンタメポータル（総合メニュー・Promotion Video・
//   DOHENTAI RANKING の入口・旅人ラジオ・ゲーム）・media と BGM / ボイスの排他。backend・<video> / <audio> は fake。実再生は Browser QA。
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { AudioSystem } from '../js/audio/audiosystem.js';
import { AudioSettings, AUDIO_DEFAULTS, AUDIO_SETTINGS_KEY, normalizeAudioSettings } from '../js/audio/audiosettings.js';
import { SeController, SE_SOURCES } from '../js/audio/se.js';
import { BgmController, BGM_SOURCES, BGM_DUCK_RATIO } from '../js/audio/bgm.js';
import { VoiceCatalog } from '../js/audio/voicecatalog.js';
import { getResidentState } from '../js/residentschedule.js';
import { PORTAL_MENU, PROMOTION_VIDEO, RADIO_EPISODES, GAMES, radioList, episodeState, gameList, gameState, isUnlocked, formatTime } from '../js/portal/portalconfig.js';
import { MediaSession } from '../js/portal/mediasession.js';
import { FakeBackend, FakeStorage, FakeDoc, FakeChar, FakeInterior, flush } from './fixtures/voice/fakes.mjs';
import { PORTAL_NEW_FILES, PORTAL_CHANGED_FILES, PORTAL_REPLACEMENTS, revertPortal } from './fixtures/portal/revert.mjs';
import { revertDemure } from './fixtures/demure/revert.mjs'; // 【DemureBreaker】ランキングの年度・確認ダイアログ・ゲームの追加を戻して前の版と比べる

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (f) => readFileSync(root + f, 'utf8');
const sha256 = (f) => createHash('sha256').update(readFileSync(root + f)).digest('hex');
const md5 = (s) => createHash('md5').update(s).digest('hex');
const manifest = JSON.parse(read('audio/voice_manifest.json'));
const html = read('index.html');
const train = read('js/interior/train.js');
const portalJs = read('js/portal/portal.js');
const css = read('css/portal.css');

/* ---------------------------------------------------------------------- */
/* fake                                                                    */
/* ---------------------------------------------------------------------- */
/** <video> / <audio> の代わり（HTMLMediaElement の使う部分だけ） */
class FakeEl {
  constructor(duration = 39) {
    this.l = new Map();
    this.paused = true;
    this.ended = false;
    this.currentTime = 0;
    this._duration = duration;
    this.volume = 1;
    this.muted = false;
    this.autoplay = true; // MediaSession が false にすること
    this.preload = 'auto';
    this.src = '';
    this.loads = 0;
    this.plays = 0;
  }
  get duration() { return this.src ? this._duration : NaN; }
  addEventListener(t, f) { (this.l.get(t) ?? this.l.set(t, new Set()).get(t)).add(f); }
  removeEventListener(t, f) { this.l.get(t)?.delete(f); }
  listeners() { let n = 0; for (const s of this.l.values()) n += s.size; return n; }
  emit(t) { for (const f of [...(this.l.get(t) ?? [])]) f({ type: t }); }
  load() { this.loads++; }
  play() { if (!this.src) return Promise.reject(new Error('no src')); this.paused = false; this.ended = false; this.plays++; this.emit('play'); return Promise.resolve(); }
  pause() { if (this.paused) return; this.paused = true; this.emit('pause'); }
  removeAttribute(k) { if (k === 'src') this.src = ''; }
  tick(sec) { if (this.paused) return; this.currentTime = Math.min(this._duration, this.currentTime + sec); if (this.currentTime >= this._duration) { this.paused = true; this.ended = true; this.emit('ended'); } }
}

/** BGM の <audio> + GainNode の代わり（mediaBgm の handle と同じ形：pause / resume を持つ） */
class FakeMediaBgm extends FakeBackend {
  loop(handle, gain) {
    const el = { currentTime: 0, paused: false };
    const l = { url: handle.url, el, ops: [['start', gain]], ready: Promise.resolve() };
    l.rampTo = (v, s) => l.ops.push(['ramp', v, s]);
    l.set = (v) => l.ops.push(['set', v]);
    l.stop = () => { el.paused = true; l.ops.push(['stop']); };
    l.pause = () => { el.paused = true; l.ops.push(['pause']); };
    l.resume = () => { el.paused = false; l.ops.push(['resume']); };
    (this.loops ??= []).push(l);
    return l;
  }
}
class FakeWin { constructor() { this.h = []; } addEventListener(t, f) { this.h.push([t, f]); } }

function setup({ storage = new FakeStorage(), seFail = false } = {}) {
  const voice = new FakeBackend();
  if (seFail) voice.fail.add('hologram-open');
  const media = new FakeMediaBgm();
  const settings = new AudioSettings({ storage });
  const sys = new AudioSystem({ settings, backend: voice, bgmBackend: media, bgmTracks: BGM_SOURCES, catalog: new VoiceCatalog(manifest, { baseUrl: 'http://x/audio/voice_manifest.json' }), doc: new FakeDoc(), win: new FakeWin(), wait: async () => {} });
  return { sys, settings, voice, media, L: () => media.loops?.at(-1) };
}
const se = (fake) => fake.played.filter((p) => p.url === SE_SOURCES.hologramOpen);

/* ---------------------------------------------------------------------- */
/* 1. Snapshot Mode の再生ボタン                                            */
/* ---------------------------------------------------------------------- */
test('Snapshot：再生ボタンは「現在地」の直下（右上・ヘッダーには無い）。処理は既存の Journey の再生ボタンを押すだけ', () => {
  const pane = html.slice(html.indexOf('id="dht-snapshot"'), html.indexOf('</section>', html.indexOf('id="dht-snapshot"')));
  const head = pane.slice(pane.indexOf('<header class="snap__head">'), pane.indexOf('</header>'));
  assert.doesNotMatch(head, /snap-replay|snap__play/);
  // 縦の並び：TODAY 距離 → 駅 → 現在地 → 再生ボタン（同じ .snap__main の中）
  const main = pane.slice(pane.indexOf('<div class="snap__main">'));
  const order = ['data-snap="km"', 'class="snap__station"', 'class="snap__place"', 'data-act="snap-replay"'].map((k) => main.indexOf(k));
  assert.ok(order.every((v, i) => v > 0 && (i === 0 || v > order[i - 1])), JSON.stringify(order));
  assert.match(pane, /<\/p>\n {10}<button type="button" class="dht-play snap__play" data-act="snap-replay"/);
  assert.equal((html.match(/data-act="snap-replay"/g) ?? []).length, 1);
  assert.match(read('css/style.css'), /\.snap__main \.snap__play\.dht-play \{ margin: 0 auto; \}/);
  // 処理（main.js）は変えていない：Journey Progress の再生ボタンを押す・Snapshot 中の歯車 / 乗車案内 / 乗車は従来どおり
  const mainJs = read('js/main.js');
  assert.match(mainJs, /document\.querySelector\('#dht-snapshot \[data-act="snap-replay"\]'\)\?\.addEventListener\('click', \(e\) => \{\n {2}e\.currentTarget\.blur\(\);\n {2}document\.querySelector\('#dht-progress \[data-act="replay"\]'\)\.click\(\);/);
  assert.match(read('css/audio.css'), /body\.is-snapshot \.audio-gear \{ visibility: hidden; pointer-events: none; \}/);
  assert.match(mainJs, /snapshot: hud\.snapshot, \/\/ Snapshot Mode の間は出さない/);
  assert.match(mainJs, /boarding\.o\.canBoard = _canBoardBase;/);
});

/* ---------------------------------------------------------------------- */
/* 2〜3. SE 設定・保存                                                     */
/* ---------------------------------------------------------------------- */
test('SE 設定：保存なし → SE ON / 20%（BGM 20%・ボイス 100% はそのまま）。読んだだけでは保存しない', () => {
  assert.equal(AUDIO_DEFAULTS.seEnabled, true);
  assert.equal(AUDIO_DEFAULTS.seVolume, 20);
  const st = new FakeStorage();
  const s = new AudioSettings({ storage: st });
  assert.deepEqual(s.snapshot(), { bgmEnabled: true, bgmVolume: 20, voiceEnabled: true, voiceVolume: 100, seEnabled: true, seVolume: 20 });
  assert.equal(s.seGain, 0.2);
  assert.equal(st.writes, 0);
});

test('SE 設定：既存ユーザー（SE の項目が無い保存値）は BGM・ボイスの値を変えず、SE だけ ON / 20% で補う（初期化しない）', () => {
  for (const saved of [{ bgmEnabled: false, bgmVolume: 35, voiceEnabled: false, voiceVolume: 64 }, { bgmEnabled: true, bgmVolume: 80, voiceEnabled: true, voiceVolume: 10 }]) {
    const raw = JSON.stringify(saved);
    const st = new FakeStorage({ [AUDIO_SETTINGS_KEY]: raw });
    const s = new AudioSettings({ storage: st });
    assert.deepEqual(s.snapshot(), { ...saved, seEnabled: true, seVolume: 20 });
    assert.equal(s.restored, true);
    assert.equal(st.getItem(AUDIO_SETTINGS_KEY), raw, '読んだだけでは書き換えない');
    // 次に変えたとき、BGM・ボイスの値はそのまま SE と一緒に保存
    s.set({ seVolume: 45 });
    assert.deepEqual(JSON.parse(st.getItem(AUDIO_SETTINGS_KEY)), { ...saved, seEnabled: true, seVolume: 45 });
  }
  // SE だけ保存済み・壊れた値
  assert.deepEqual(normalizeAudioSettings({ seEnabled: false, seVolume: 77 }), { ...AUDIO_DEFAULTS, seEnabled: false, seVolume: 77 });
  assert.deepEqual(normalizeAudioSettings({ seEnabled: 'off', seVolume: 300 }), { ...AUDIO_DEFAULTS, seEnabled: true, seVolume: 100 });
  assert.equal(AUDIO_SETTINGS_KEY, 'forestSchoolExpress.audioSettings.v1');
});

test('SE 設定：ON / OFF・音量は即時保存し、リロードで復元', () => {
  const st = new FakeStorage();
  const a = new AudioSettings({ storage: st });
  assert.deepEqual(a.set({ seEnabled: false }), ['seEnabled']);
  assert.deepEqual(a.set({ seVolume: 64 }), ['seVolume']);
  assert.equal(st.writes, 2);
  const b = new AudioSettings({ storage: st });
  assert.equal(b.seEnabled, false);
  assert.equal(b.seVolume, 64);
  assert.equal(b.bgmVolume, 20);
});

test('SE 設定 UI：BGM・キャラクターボイスと同じ形の行（ON/OFF・0〜100% のスライダー・% 表示）。OFF の側はグレーアウト・操作不可（既存の render）', () => {
  const m = html.slice(html.indexOf('id="audio-settings"'), html.indexOf('<!-- 【Voice:end】 -->'));
  const labels = [...m.matchAll(/class="aset__label" id="[^"]+">([^<]+)</g)].map((x) => x[1]);
  assert.deepEqual(labels, ['BGM', 'キャラクターボイス', 'SE']);
  assert.match(m, /role="switch" aria-checked="true" data-aset="seEnabled"/);
  assert.match(m, /<input type="range" class="aset__range" min="0" max="100" step="1" value="20" data-aset="seVolume" aria-label="SE 音量" \/>/);
  assert.match(m, /<output class="aset__pct" data-aset-out="seVolume">20%<\/output>/);
  const ui = read('js/audio/settingsui.js');
  assert.match(ui, /\[\['bgmEnabled', 'bgmVolume'\], \['voiceEnabled', 'voiceVolume'\], \['seEnabled', 'seVolume'\]\]/);
  assert.match(ui, /r\.disabled = !v\[on\];/);
  assert.match(ui, /row\.classList\.toggle\('is-off', !v\[on\]\);/);
});

/* ---------------------------------------------------------------------- */
/* 4〜6. ホログラムの起動音                                                */
/* ---------------------------------------------------------------------- */
test('起動音の音源：audio/se/hologram-open.wav は添付の mixkit-futuristic-glitch-robot-1039.wav とバイト単位で同じ（加工なし）', () => {
  assert.equal(SE_SOURCES.hologramOpen, './audio/se/hologram-open.wav');
  assert.equal(statSync(root + 'audio/se/hologram-open.wav').size, 794530);
  assert.equal(sha256('audio/se/hologram-open.wav'), 'e017809a373a8a93d1087ef84ff94ab5eb053b0c989b164eec1ccaecae9f8d76');
  const b = readFileSync(root + 'audio/se/hologram-open.wav');
  assert.equal(b.toString('ascii', 0, 4), 'RIFF');
  assert.equal(b.toString('ascii', 8, 12), 'WAVE');
});

test('起動音：車内に入ると先に読み込み、play で SE 音量（20%）で鳴る。BGM はダッキングしない', async () => {
  const { sys, voice, L } = setup();
  await sys.onSceneChange('train');
  await flush();
  assert.ok(voice.loads.includes(SE_SOURCES.hologramOpen), '車内に入ったら preload');
  const ops0 = L().ops.length;
  assert.equal(sys.se.play('hologramOpen'), 'played');
  assert.equal(se(voice).length, 1);
  assert.equal(voice.last.gain, 0.2);
  assert.equal(sys.bgm.ducked, false);
  assert.equal(L().ops.length, ops0, 'BGM の音量は触らない（ramp / set なし）');
  assert.equal(sys.bgm.targetGain(), 0.2);
  // ボイスのダッキングは従来どおり（× 0.3）
  assert.equal(BGM_DUCK_RATIO, 0.3);
});

test('起動音：鳴っている間の play（E の連打・開き直し）は重ねない。鳴り終われば次は鳴る', async () => {
  const { sys, voice } = setup();
  await sys.se.preload('hologramOpen');
  assert.equal(sys.se.play('hologramOpen'), 'played');
  for (let i = 0; i < 5; i++) assert.equal(sys.se.play('hologramOpen'), 'busy');
  assert.equal(se(voice).length, 1);
  assert.equal(voice.maxActive, 1);
  voice.last.end();
  assert.equal(sys.se.isPlaying('hologramOpen'), false);
  assert.equal(sys.se.play('hologramOpen'), 'played');
  assert.equal(se(voice).length, 2);
  assert.equal(sys.se.plays, 2);
});

test('起動音：読み込み中に何度 play しても、読み終えたとき 1 回だけ鳴る', async () => {
  const { sys, voice } = setup();
  voice.mode = 'deferred';
  assert.equal(sys.se.play('hologramOpen'), 'pending');
  assert.equal(sys.se.play('hologramOpen'), 'busy');
  await flush();
  assert.equal(se(voice).length, 0, '読み込み中は鳴らない');
  await voice.resolveLoads('hologram-open');
  await flush();
  assert.equal(se(voice).length, 1);
});

test('起動音：SE OFF なら鳴らさない・鳴っている途中で OFF → 即停止・音量の変更は鳴っている SE へ即時反映', async () => {
  const { sys, settings, voice } = setup();
  await sys.se.preload('hologramOpen');
  settings.set({ seEnabled: false });
  assert.equal(sys.se.play('hologramOpen'), 'off');
  assert.equal(se(voice).length, 0);
  settings.set({ seEnabled: true });
  sys.se.play('hologramOpen');
  const pb = voice.last;
  settings.set({ seVolume: 55 });
  assert.equal(pb.gain, 0.55);
  settings.set({ seEnabled: false });
  assert.equal(pb.stopped, true);
  assert.equal(sys.se.isPlaying(), false);
});

test('起動音：音源が無い（404・decode 失敗）ときは console.warn 1 回だけで、以後も例外を出さず鳴らさない', async () => {
  const { sys, voice } = setup({ seFail: true });
  const warns = [];
  const w = console.warn;
  console.warn = (...a) => warns.push(a.join(' '));
  try {
    assert.equal(sys.se.play('hologramOpen'), 'pending');
    await flush();
    assert.equal(sys.se.play('hologramOpen'), 'missing');
    assert.equal(sys.se.play('hologramOpen'), 'missing');
  } finally {
    console.warn = w;
  }
  assert.equal(warns.filter((s) => s.includes('[se]')).length, 1);
  assert.equal(se(voice).length, 0);
  assert.deepEqual(sys.se.snapshot().failed, ['hologramOpen']);
  // backend なし（Node・テスト）でも安全
  assert.equal(new SeController({ settings: new AudioSettings({ storage: null }) }).play('hologramOpen'), 'missing');
});

test('ホログラム（train.js）：E / 調べる → 起動音と同時に総合メニュー（SE の終わりを待たない）。開いている間は E で開き直さない', () => {
  const open = train.slice(train.indexOf('  _openHolo() {'), train.indexOf('/* 【Portal:end】 */', train.indexOf('  _openHolo() {')));
  assert.match(open, /if \(this\.holoOpen\) return;/);
  const iSe = open.indexOf("getAudioSystem()?.se.play('hologramOpen');");
  const iOpen = open.indexOf('portal.open(');
  assert.ok(iSe > 0 && iOpen > iSe, 'SE を鳴らしてすぐ（同じ処理の中で）メニューを開く');
  assert.doesNotMatch(open, /await|setTimeout|ended|then\(/, 'SE の終わりを待たない');
  assert.doesNotMatch(open, /setDucked|bgm\./, 'BGM には触らない（ダッキングしない）');
  // 「調べる」の入口は従来どおり（_interact の holo → _openHolo）
  assert.match(train, /else if \(t\.kind === 'holo'\) this\._openHolo\(\);/);
  // ポータルが開いている間の keydown はポータルが capture で受ける（E・移動キー・V は train.js へ届かない）
  assert.match(portalJs, /addEventListener\('keydown', this\._onKeyDown, true\);/);
  assert.match(portalJs, /e\.stopImmediatePropagation\(\); \/\/ ゲーム操作へ流さない/);
  assert.match(portalJs, /dispatchEvent\(new Event\('blur'\)\); \/\/ 押しっぱなしのキー/);
});

/* ---------------------------------------------------------------------- */
/* 7〜9. 総合メニュー                                                      */
/* ---------------------------------------------------------------------- */
test('総合メニュー：順番は プロモーションビデオ → DOHENTAI RANKING → 旅人ラジオ → DIALOGUE COLLECTION → ゲーム → TIME SETTINGS（config。HTML に書かない）', () => {
  // 【Collection】旅人ラジオとゲームの間に DIALOGUE COLLECTION、最後に TIME SETTINGS（旧：['promotion', 'ranking', 'radio', 'game']）
  assert.deepEqual(PORTAL_MENU.map((m) => m.id), ['promotion', 'ranking', 'radio', 'collection', 'game', 'time']);
  assert.deepEqual(PORTAL_MENU.map((m) => m.title), ['プロモーションビデオ', 'DOHENTAI RANKING', '旅人ラジオ', 'DIALOGUE COLLECTION', 'ゲーム', 'TIME SETTINGS']);
  assert.ok(Object.isFrozen(PORTAL_MENU));
  assert.doesNotMatch(html, /プロモーションビデオ|旅人ラジオ|portal__tile/, 'index.html に項目を書かない（portal.js が config から作る）');
  assert.match(portalJs, /this\.config\.menu;\n {4}this\.\$body\.innerHTML = `<ul class="portal__menu"/);
});

test('総合メニュー：閉じ方は × / Esc / 背景。下の画面からは「メニュー」で戻る。プレイヤーは背景では閉じない', () => {
  assert.match(portalJs, /if \(act === 'close'\) return this\.close\(\);/);
  assert.match(portalJs, /if \(act === 'back'\) return this\.back\(\);/);
  assert.match(portalJs, /if \(k === 'Escape' \|\| e\.code === 'Escape'\) \{[\s\S]{0,200}this\.back\(\);/);
  assert.match(portalJs, /if \(this\._downOnBackdrop && !this\.modal\) this\.back\(\);/);
  // back：プレイヤー → 一覧、一覧 → 総合メニュー、総合メニュー → 閉じる
  // 【Collection】キャラクター別の会話一覧 → DIALOGUE COLLECTION（VIEW_PARENT）、それ以外の一覧 → 総合メニュー（旧：this._show('menu')）
  // 【DemureBreaker】確認ダイアログが開いていれば先にキャンセル（1 行足した）→ その行を戻した版で従来の順を確かめる（旧：portalJs をそのまま）
  assert.match(portalJs, /back\(\) \{\n {4}if \(!this\.isOpen\) return;\n {4}if \(this\._confirmOk\) return this\._cancelConfirm\(\);/);
  assert.match(revertDemure(portalJs), /back\(\) \{\n {4}if \(!this\.isOpen\) return;\n {4}if \(this\.modal\) return this\._closeMedia\(true\);\n {4}if \(this\.view !== 'menu'\) return this\._show\(VIEW_PARENT\[this\.view\] \?\? 'menu'\);[^\n]*\n {4}this\.close\(\);/);
  // z-index：歯車（25）・車内 HUD（10）より上、音声設定（40）より下
  assert.match(css, /position: fixed; inset: 0; z-index: 35;/);
  // スマートフォン：縦 1 列
  assert.match(css, /@media \(max-width: 640px\), \(orientation: portrait\) and \(max-width: 820px\) \{[\s\S]*?\.portal__menu \{ grid-template-columns: 1fr;/);
});

test('総合メニュー：画面遷移（降車・MAP へ戻る・Warp・乗車し直し）ではポータルも閉じる（train.js の _closeHolo から）', () => {
  assert.match(train, /this\.\$holo\?\.classList\.remove\('is-on'\);\n {4}getPortal\(\)\?\.close\(\);/);
  for (const at of ['exit() {', '  jumpTo(', '    this._closeTalk();\n    this._closeHolo();\n    this.keys.clear();\n    this._camInit = true;']) assert.ok(train.includes(at), at);
  assert.match(read('js/audio/audiosystem.js'), /if \(this\.mediaActive\) this\.mediaClose\(\); \/\/ 【Portal】念のため/);
});

/* ---------------------------------------------------------------------- */
/* 15. DOHENTAI RANKING（本体は変えない）                                  */
/* ---------------------------------------------------------------------- */
test('DOHENTAI RANKING：本体（データ・描画・HTML・CSS）は前の版と同一。入口だけ総合メニューから（既存のパネルをそのまま移して表示）', () => {
  // 【DemureBreaker】年度の切り替え（2025 / 2026 / 2027）を足した。年度の行を戻すと前の版と同一（旧：train・html・style.css をそのまま md5）
  const body = (s) => s.slice(s.indexOf('  _renderHoloPanel(d, loading) {'), s.indexOf('\n  }\n', s.indexOf('  _renderHoloPanel(d, loading) {')) + 4);
  assert.equal(md5(body(revertDemure(train))), '6c5b48112df028ee490a96d6a431a0fe', '_renderHoloPanel');
  const h0 = revertDemure(html);
  const i = h0.indexOf('<div class="holo-panel"');
  assert.equal(md5(h0.slice(i, h0.indexOf('</div>', i) + 6)), '0b497fea0bcf2f26410f3ca28c381162', '.holo-panel の HTML');
  assert.equal(md5(revertDemure(read('css/style.css')).split('\n').filter((l) => l.includes('holo-panel') || l.includes('holo-in')).join('\n')), '3de482de38e70f6a4b73b2e1696f6645', '.holo-panel の CSS');
  // 【Final:rankingTotal】2027 の TOTAL（年間の総数 yearTotal）を足したので FINAL の差分を戻して比べる（旧：md5(read('js/interior/data/dohentai.js'))）
  assert.equal(md5(revertDemure(read('js/interior/data/dohentai.js'))), 'a9d10965f0d007b28dea1799da24e25c', 'data/dohentai.js');
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /holo-panel|holo-in/, 'portal.css はランキングの見た目に触らない（規則なし）');
  // 中身は従来の _openHolo のまま（名前だけ _openRanking）。閉じる → 総合メニューへ
  const t0 = revertDemure(train); // 【DemureBreaker】開いたときは 2027 年（1 行足した）→ 戻した版で従来の中身を確かめる（旧：train をそのまま）
  const r = t0.slice(t0.indexOf('  async _openRanking() {'), t0.indexOf('  /** 【v21】E で開く全員ランキング'));
  assert.match(train, /this\.\$holo\.classList\.add\('is-on'\);\n {4}this\.rankYear = DEFAULT_RANKING_YEAR;/);
  assert.match(r, /this\.\$holo\.classList\.add\('is-on'\);\n {4}\/\/ 【v21】共通 state をそのまま表示/);
  assert.match(r, /this\._renderHoloPanel\(cur, cur\.status === 'loading' \|\| cur\.status === 'error'\);/);
  assert.match(train, /show: \(\) => this\._openRanking\(\), hide: \(\) => this\.\$holo\.classList\.remove\('is-on'\)/);
  assert.match(train, /addEventListener\('click', \(\) => this\.active && \(getPortal\(\)\?\.isOpen \? getPortal\(\)\.back\(\) : this\._closeHolo\(\)\)\);/);
  // ポータルの中へ移したパネルは、戻るときに元の場所へ
  assert.match(portalJs, /this\.\$rankSlot\.appendChild\(r\.el\);/);
  assert.match(portalJs, /h\.parent\.insertBefore\(r\.el, /);
});

/* ---------------------------------------------------------------------- */
/* 10〜14. Promotion Video                                                 */
/* ---------------------------------------------------------------------- */
test('Promotion Video：MP4 は添付の「FOREST SCHOOL EXPRESS CM 39s.mp4」とバイト単位で同じ（加工なし）', () => {
  assert.equal(PROMOTION_VIDEO.src, './media/promotion/forest-school-express-cm.mp4');
  assert.equal(PROMOTION_VIDEO.durationLabel, '0:39');
  assert.deepEqual([PROMOTION_VIDEO.brand, PROMOTION_VIDEO.title], ['FOREST SCHOOL EXPRESS', 'PROMOTION MOVIE']);
  const f = 'media/promotion/forest-school-express-cm.mp4';
  assert.equal(statSync(root + f).size, 15931299);
  assert.equal(sha256(f), '8e3ef702ec6db9ce90f97d14d694d94f78b90618e552a5c15a0979a6b172166b');
  assert.equal(readFileSync(root + f).toString('ascii', 4, 8), 'ftyp');
});

test('Promotion Video：<video controls>（再生 / 一時停止・seek・時間・音量・ミュート・全画面）・自動再生なし・PiP なし・16:9', () => {
  assert.match(portalJs, /<video class="pmodal__video" data-video="el" controls playsinline preload="metadata" controlslist="nodownload noremoteplayback" disablepictureinpicture disableremoteplayback><\/video>/);
  assert.doesNotMatch(portalJs, /<video[^>]*autoplay/);
  assert.match(portalJs, /if \(act === 'video-full'\) return this\.enterFullscreen\(\);/);
  assert.match(portalJs, /box\.requestFullscreen\(\)\.catch\(\(\) => v\.webkitEnterFullscreen\?\.\(\)\)/);
  assert.match(css, /\.pmodal__screen \{ position: relative; width: 100%; aspect-ratio: 16 \/ 9;/);
});

test('MediaSession：開いただけでは再生しない（autoplay false・preload metadata）。開いた時点でボイスを新しく鳴らさない', () => {
  const { sys } = setup();
  const el = new FakeEl(39);
  const s = new MediaSession({ el, kind: 'promotion', src: PROMOTION_VIDEO.src, audio: sys });
  assert.equal(el.autoplay, false);
  assert.equal(el.preload, 'metadata');
  assert.equal(el.src, PROMOTION_VIDEO.src);
  assert.equal(el.plays, 0);
  assert.equal(el.paused, true);
  assert.equal(sys.mediaActive, true);
  assert.equal(sys.bgm.held, false, '再生するまで BGM は止めない');
  s.close();
});

test('Promotion Video：再生 → BGM 一時停止（位置はそのまま）・ボイス停止。一時停止中も BGM は止めたまま。閉じる → 同じ位置から再開', async () => {
  const { sys, voice, L } = setup();
  await sys.onSceneChange('train');
  await flush();
  const bgm = L();
  bgm.el.currentTime = 73.4;
  // 会話のボイスが鳴っている
  const I = new FakeInterior('train', () => sys);
  const rin = I.add(new FakeChar('rin', { roomId: 'lounge', state: getResidentState('rin', 720, 'train') }));
  I.talkTo(rin);
  await flush();
  const vpb = voice.played.find((p) => p.url.includes('/voice/'));
  assert.ok(vpb && !vpb.stopped, 'ボイスが鳴っている');
  assert.equal(sys.bgm.ducked, true);
  const el = new FakeEl(39);
  const s = new MediaSession({ el, kind: 'promotion', src: PROMOTION_VIDEO.src, audio: sys });
  await s.play();
  assert.equal(vpb.stopped, true, '動画の再生でボイス即停止');
  assert.equal(sys.bgm.ducked, false);
  assert.equal(sys.bgm.held, true);
  assert.equal(bgm.el.paused, true);
  assert.equal(bgm.el.currentTime, 73.4, 'BGM の位置は戻さない');
  el.tick(5);
  s.pause();
  assert.equal(sys.bgm.held, true, '一時停止中も BGM は止めたまま');
  assert.equal(bgm.el.paused, true);
  s.close();
  assert.equal(sys.bgm.held, false);
  assert.equal(bgm.el.paused, false);
  assert.equal(bgm.el.currentTime, 73.4, '先頭から再生し直さない');
  assert.deepEqual(bgm.ops.slice(-2).map((o) => o[0]), ['resume', 'ramp']);
  assert.equal(bgm.ops.at(-1)[1], sys.bgm.targetGain());
  assert.equal(sys.mediaActive, false);
});

test('Promotion Video：最後まで再生してもプレイヤーは閉じない（ended のまま・もう一度は先頭から）。seek は 0〜長さに収める', async () => {
  const { sys } = setup();
  const el = new FakeEl(39);
  const s = new MediaSession({ el, kind: 'promotion', src: PROMOTION_VIDEO.src, audio: sys });
  await s.play();
  el.tick(40);
  assert.equal(s.ended, true);
  assert.equal(s.closed, false);
  assert.equal(sys.bgm.held, true, '終わっても閉じるまで BGM は止めたまま');
  await s.replay();
  assert.equal(el.currentTime, 0);
  assert.equal(el.paused, false);
  s.seek(100);
  assert.equal(el.currentTime, 39);
  s.seek(-5);
  assert.equal(el.currentTime, 0);
  s.close();
  // portal.js：ended では自動で戻らない（_closeMedia を呼ぶのは ×・戻る・Esc・画面の切り替えだけ）
  assert.doesNotMatch(portalJs, /'ended'[^\n]*_closeMedia|ended\) this\._closeMedia/);
});

/* ---------------------------------------------------------------------- */
/* 16〜24. 旅人ラジオ                                                      */
/* ---------------------------------------------------------------------- */
test('旅人ラジオ：config（RADIO_EPISODES）の第1回「築地」が一覧に出る（再生できる）。M4A は添付の「旅人ラジオ第1回.m4a」とバイト単位で同じ', () => {
  assert.equal(RADIO_EPISODES.length, 3); // 【Radio3】+ 第2回・第3回（旧：1）
  const ep = RADIO_EPISODES[0];
  assert.deepEqual(Object.keys(ep).sort(), ['audioSrc', 'description', 'enabled', 'episodeNumber', 'id', 'publishedAt', 'subtitle', 'thumbnail', 'title', 'unlockCondition'].sort());
  assert.deepEqual([ep.id, ep.episodeNumber, ep.title, ep.subtitle, ep.audioSrc, ep.enabled], ['episode-001', 1, '旅人ラジオ 第1回', '築地', './media/radio/episode-001-tsukiji.m4a', true]);
  const list = radioList();
  // 【Radio3】2026-12-22：第2回「皇居」・第3回「浅草・スカイツリー」を追加（旧：[['第1回', '旅人ラジオ 第1回', '築地', 'playable']] の 1 件）
  assert.deepEqual(list.map((e) => [e.label, e.title, e.subtitle, e.state]), [['第1回', '旅人ラジオ 第1回', '築地', 'playable'], ['第2回', '旅人ラジオ 第2回', '皇居', 'playable'], ['第3回', '旅人ラジオ 第3回', '浅草・スカイツリー', 'playable']]);
  const f = 'media/radio/episode-001-tsukiji.m4a';
  assert.equal(statSync(root + f).size, 4847126); // 【Radio3】第1回を再収録版に差し替え（旧：11079560）
  assert.equal(sha256(f), '7d08a5d1889e5f0bd3ef8af7739b8305d917ec8a8eec6e1f2320285b9c75ae06'); // 【Radio3】（旧：5e8f9ca71686a8cacd27c2b151b03ec672a7f198ac79613a4a900b8dbc2be1be）
  assert.equal(readFileSync(root + f).toString('ascii', 4, 8), 'ftyp');
  assert.doesNotMatch(html, /築地|episode-001/, '番組を HTML に書かない');
});

test('旅人ラジオ：config に 1 件足すだけで番組が増える（第○回の順）。enabled false・音源なし・公開日前・unlockCondition 未達は COMING SOON', () => {
  const now = new Date(2027, 0, 5);
  const add = [
    ...RADIO_EPISODES.slice(0, 1), // 【Radio3】本物の第2回・第3回を足したので、架空の回と重ならないよう第1回だけを土台にする（旧：...RADIO_EPISODES）
    { id: 'episode-003', episodeNumber: 3, title: '旅人ラジオ 第3回', subtitle: '京都', description: '', audioSrc: './media/radio/x3.m4a', thumbnail: null, enabled: true, unlockCondition: { type: 'date', from: '2027-02-01' }, publishedAt: null },
    { id: 'episode-002', episodeNumber: 2, title: '旅人ラジオ 第2回', subtitle: '横浜', description: '説明', audioSrc: './media/radio/x2.m4a', thumbnail: './media/radio/x2.jpg', enabled: true, unlockCondition: null, publishedAt: '2027-01-01' },
    { id: 'episode-004', episodeNumber: 4, title: '旅人ラジオ 第4回', subtitle: '未定', description: '', audioSrc: null, thumbnail: null, enabled: true, unlockCondition: null, publishedAt: null },
    { id: 'episode-005', episodeNumber: 5, title: '旅人ラジオ 第5回', subtitle: '未定', description: '', audioSrc: './x5.m4a', thumbnail: null, enabled: false, unlockCondition: null, publishedAt: null },
    { id: 'episode-006', episodeNumber: 6, title: '旅人ラジオ 第6回', subtitle: '未定', description: '', audioSrc: './x6.m4a', thumbnail: null, enabled: true, unlockCondition: null, publishedAt: '2027-03-01' },
  ];
  const l = radioList(add, now);
  assert.deepEqual(l.map((e) => e.label), ['第1回', '第2回', '第3回', '第4回', '第5回', '第6回']);
  assert.deepEqual(l.map((e) => e.state), ['playable', 'playable', 'coming-soon', 'coming-soon', 'coming-soon', 'coming-soon']);
  assert.equal(episodeState(add[1], new Date(2027, 1, 1)), 'playable', 'unlockCondition の日付になれば再生できる');
  assert.equal(isUnlocked({ type: 'unknown' }), false);
  assert.equal(isUnlocked(null), true);
  // 一覧の描画は config をそのまま使う（再生できる / COMING SOON の表示）
  assert.match(portalJs, /const list = radioList\(this\.config\.radio, this\.now\(\)\);/);
  assert.match(portalJs, /\$\{ok \? `\$\{ICONS\.play\}再生できます` : 'COMING SOON'\}/);
});

test('旅人ラジオのプレイヤー：再生 / 一時停止・seek バー・現在 / 全体の時間・音量・ミュート・10 秒戻る / 進む・もう一度・番組一覧・閉じる', () => {
  for (const k of ['data-act="radio-toggle"', 'data-act="radio-back10"', 'data-act="radio-fwd10"', 'data-act="radio-mute"', 'data-radio="seek"', 'data-radio="volume"', 'data-radio="cur"', 'data-radio="total"', 'data-act="radio-replay"', 'data-act="media-back"', 'data-act="media-close"']) assert.ok(portalJs.includes(k), k);
  assert.match(portalJs, /if \(act === 'radio-back10'\) return this\.session\?\.skip\(-10\)/);
  assert.match(portalJs, /if \(act === 'radio-fwd10'\) return this\.session\?\.skip\(10\)/);
  // seek バー：ドラッグ / タップの input でその位置へ（指でも動かせる：touch-action none）
  assert.match(portalJs, /this\.\$seek\.addEventListener\('input', \(\) => \{[\s\S]{0,200}this\.session\.seek\(\(Number\(this\.\$seek\.value\) \/ 1000\) \* d\);/);
  assert.match(css, /\.radio__seek, \.radio__volume \{\n {2}-webkit-appearance: none; appearance: none; width: 100%; height: 28px; margin: 0; background: transparent; cursor: pointer; touch-action: none;/);
  assert.equal(formatTime(0), '0:00');
  assert.equal(formatTime(908.178866), '15:08');
  assert.equal(formatTime(3725), '1:02:05');
  assert.equal(formatTime(NaN), '--:--');
});

test('旅人ラジオ：±10 秒は 0〜長さに収める・一時停止 → 再開は同じ位置から・最後まで再生してもプレイヤーのまま', async () => {
  const { sys } = setup();
  const el = new FakeEl(908.18);
  const s = new MediaSession({ el, kind: 'radio', src: RADIO_EPISODES[0].audioSrc, audio: sys });
  await s.play();
  el.tick(4);
  s.skip(-10);
  assert.equal(el.currentTime, 0);
  s.skip(10);
  assert.equal(el.currentTime, 10);
  el.tick(2.5);
  s.pause();
  const at = el.currentTime;
  await s.play();
  assert.equal(el.currentTime, at, '同じ位置から');
  s.seek(905);
  s.skip(10);
  assert.equal(el.currentTime, 908.18);
  el.tick(1);
  assert.equal(s.ended, true);
  assert.equal(s.closed, false);
  s.close();
});

test('旅人ラジオ：再生 → BGM 一時停止・ボイス停止。プレイヤーを開いている間はボイスを新しく鳴らさない。閉じたら元どおり', async () => {
  const { sys, voice, L } = setup();
  await sys.onSceneChange('train');
  await flush();
  L().el.currentTime = 12.5;
  const el = new FakeEl(908.18);
  const s = new MediaSession({ el, kind: 'radio', src: RADIO_EPISODES[0].audioSrc, audio: sys });
  await s.play();
  assert.equal(sys.bgm.held, true);
  assert.deepEqual(sys.snapshot().media, { active: true, kind: 'radio' });
  const I = new FakeInterior('train', () => sys);
  const rin = I.add(new FakeChar('rin', { roomId: 'lounge', state: getResidentState('rin', 720, 'train') }));
  const before = voice.played.length;
  I.talkTo(rin);
  await flush();
  assert.equal(voice.played.length, before, 'ラジオ中はボイスを鳴らさない（テキストの会話だけ）');
  I.escape();
  s.close();
  assert.equal(sys.bgm.held, false);
  assert.equal(L().el.currentTime, 12.5);
  assert.equal(L().el.paused, false);
  I.talkTo(rin);
  await flush();
  assert.ok(voice.played.length > before, '閉じたら通常のボイスへ戻る');
});

/* ---------------------------------------------------------------------- */
/* 25〜26. ゲーム                                                          */
/* ---------------------------------------------------------------------- */
test('ゲーム：config（GAMES）は空 → 一覧は COMING SOON。config に足せば一覧に出る（module が無い・enabled false は COMING SOON）', () => {
  // 【DemureBreaker】1 本目のゲーム DEMURE BREAKER を config に足した → 一覧に出て遊べる（旧：GAMES・gameList() は []）。空のときの COMING SOON の表示は残す
  assert.deepEqual(GAMES.map((g) => [g.id, g.module]), [['demure-breaker', '../games/demurebreaker/ui.js']]);
  assert.deepEqual(gameList().map((g) => [g.id, g.state]), [['demure-breaker', 'playable']]);
  assert.match(portalJs, /<b>COMING SOON<\/b><p>車内で遊べるミニゲームを準備中です。<\/p>/);
  const g = [
    { id: 'game-a', title: 'ゲーム A', description: '説明', thumbnail: null, enabled: true, module: null, unlockCondition: null },
    { id: 'game-b', title: 'ゲーム B', description: '', thumbnail: null, enabled: true, module: './js/games/b.js', unlockCondition: null },
    { id: 'game-c', title: 'ゲーム C', description: '', thumbnail: null, enabled: false, module: './js/games/c.js', unlockCondition: null },
  ];
  assert.deepEqual(gameList(g).map((x) => [x.id, x.state]), [['game-a', 'coming-soon'], ['game-b', 'playable'], ['game-c', 'coming-soon']]);
  assert.equal(gameState({ id: 'x', enabled: true, module: './m.js', unlockCondition: { type: 'date', from: '2099-01-01' } }), 'coming-soon');
  assert.match(portalJs, /const list = gameList\(this\.config\.games, this\.now\(\)\);/);
});

/* ---------------------------------------------------------------------- */
/* 27〜29. media の排他・後片付け                                           */
/* ---------------------------------------------------------------------- */
test('media：動画とラジオは同時に再生しない（新しいプレイヤーを開くと前のものは閉じる）', async () => {
  const { sys } = setup();
  const v = new FakeEl(39);
  const a = new FakeEl(908);
  const sv = new MediaSession({ el: v, kind: 'promotion', src: 'v.mp4', audio: sys });
  await sv.play();
  const sa = new MediaSession({ el: a, kind: 'radio', src: 'a.m4a', audio: sys });
  assert.equal(sv.closed, true);
  assert.equal(v.paused, true);
  assert.equal(v.src, '');
  assert.equal(MediaSession.current, sa);
  await sa.play();
  assert.equal(sys.bgm.held, true);
  assert.equal(sys.mediaKind, 'radio');
  sa.close();
  assert.equal(MediaSession.current, null);
  assert.equal(sys.bgm.held, false);
});

test('media：閉じたら停止・src を外す・listener をすべて外す・BGM 再開。閉じた後のイベントでは何もしない（幽霊再生なし）', async () => {
  const { sys } = setup();
  const el = new FakeEl(39);
  const s = new MediaSession({ el, kind: 'promotion', src: 'v.mp4', audio: sys });
  assert.ok(el.listeners() > 0);
  await s.play();
  s.close();
  assert.equal(el.paused, true);
  assert.equal(el.src, '');
  assert.equal(el.listeners(), 0);
  assert.ok(el.loads >= 2, 'load() で読み込みも止める');
  assert.equal(sys.mediaActive, false);
  assert.equal(sys.bgm.held, false);
  s.close(); // 2 回目は何もしない
  await s.play();
  assert.equal(el.paused, true, '閉じた後は play しない');
  assert.equal(sys.bgm.held, false);
  // ポータルを閉じる・画面遷移ではプレイヤーも閉じる
  // 【Collection】閉じる前に DIALOGUE COLLECTION の音声・時計の更新も止める（旧：isOpen の判定の直後に _closeMedia）
  // 【DemureBreaker】閉じるときはゲーム・確認ダイアログも閉じる（2 行足した）→ その行を戻した版で従来の順を確かめる（旧：portalJs をそのまま）
  assert.match(portalJs, /close\(\) \{\n {4}if \(!this\.isOpen\) return false;\n {4}if \(this\.gameOpen\) this\.game\?\.close\?\.\(\);/);
  assert.match(revertDemure(portalJs), /close\(\) \{\n {4}if \(!this\.isOpen\) return false;\n {4}this\._stopVoice\('portal-close'\);[^\n]*\n {4}this\._stopTick\(\);\n {4}this\._closeMedia\(\);/);
  assert.match(portalJs, /this\.session\?\.close\(\);\n {4}this\.session = null;/);
});

test('media：BGM の hold は BGM OFF・autoplay 待ち・音源なしでも安全（閉じたら元の状態へ）。止めている間は retry / ON で鳴らさない', async () => {
  const settings = new AudioSettings({ storage: new FakeStorage() });
  const media = new FakeMediaBgm();
  const bgm = new BgmController({ settings, backend: media, tracks: BGM_SOURCES, wait: async () => {} });
  await bgm.setScene('train');
  assert.equal(bgm.hold(true), true);
  assert.equal(bgm.hold(true), false);
  settings.set({ bgmEnabled: false });
  bgm.onSettings(['bgmEnabled']);
  settings.set({ bgmEnabled: true });
  bgm.onSettings(['bgmEnabled']);
  assert.equal(bgm.track, null, '止めている間は ON にしても始めない');
  assert.equal(bgm.retry(), false);
  bgm.hold(false);
  await flush();
  assert.ok(bgm.track, '閉じたら今の画面の BGM を始める');
  // 音源なし
  const b2 = new BgmController({ settings, backend: null, wait: async () => {} });
  await b2.setScene('map');
  b2.hold(true);
  b2.hold(false);
  assert.equal(b2.phase, 'silent');
});

/* ---------------------------------------------------------------------- */
/* Scope                                                                   */
/* ---------------------------------------------------------------------- */
test('Scope：変更した既存ファイルは 9 つ（Portal の差分を戻すと前の版と同一）。新規は js/portal/*・js/audio/se.js・css/portal.css・音源 3 つ', () => {
  assert.deepEqual(PORTAL_CHANGED_FILES, ['index.html', 'css/style.css', 'js/main.js', 'js/interior/train.js', 'js/audio/audiosettings.js', 'js/audio/audiosystem.js', 'js/audio/bgm.js', 'js/audio/settingsui.js', 'js/audio/webaudiobackend.js']);
  assert.deepEqual(PORTAL_NEW_FILES, ['js/portal/portal.js', 'js/portal/portalconfig.js', 'js/portal/mediasession.js', 'js/audio/se.js', 'css/portal.css', 'audio/se/hologram-open.wav', 'media/promotion/forest-school-express-cm.mp4', 'media/radio/episode-001-tsukiji.m4a']);
  for (const f of PORTAL_NEW_FILES) assert.ok(statSync(root + f).size > 0, f);
  for (const f of PORTAL_CHANGED_FILES) {
    const s = read(f);
    assert.match(s, /【Portal/, `${f}：【Portal】の印`);
    assert.doesNotMatch(revertPortal(s), /【Portal/, `${f}：戻すと印が残らない`);
  }
  assert.ok(PORTAL_REPLACEMENTS.length > 0);
  // 変えていないもの：BGM の MP3・ボイス 99 本・voice manifest・Ranking のデータ・boarding hint・車内のレイアウト
  for (const f of ['js/boardinghint.js', 'js/interior/lounge.js', 'js/interior/ship.js', 'js/interior/residentplacement.js', 'js/mealprops.js', 'js/journeystate.js', 'js/boarding.js', 'js/progress.js', 'js/audio/voiceplayer.js', 'js/audio/talkvoice.js', 'js/audio/voicecatalog.js']) {
    assert.doesNotMatch(read(f), /【Portal/, f);
  }
  assert.equal(sha256('audio/bgm/map.mp3').slice(0, 8), 'ad7777ef');
  assert.equal(sha256('audio/bgm/interior.mp3').slice(0, 8), '24f0e5fe');
});

test('【Radio3】旅人ラジオ：第1回〜第3回（2026-12-22）。添付のファイルのまま（sha256・サイズ）・M4A（AAC）・表示名は指定のまま（第2回は「皇居」）・id は重複しない', () => {
  const W = [
    ['episode-001', 1, '築地', 'media/radio/episode-001-tsukiji.m4a', 4847126, '7d08a5d1889e5f0bd3ef8af7739b8305d917ec8a8eec6e1f2320285b9c75ae06'],
    ['episode-002', 2, '皇居', 'media/radio/episode-002-imperial-house.m4a', 5747925, 'ad7d429d24eff44002c9400cfb255e8c62a15d346c002d3575ad9010f46ca695'],
    ['episode-003', 3, '浅草・スカイツリー', 'media/radio/episode-003-asakusa.m4a', 5458878, 'ce225aa117a1298f3920f16e9fb496037daab32758aa0fac499dfddd8094b989'],
  ];
  assert.deepEqual(RADIO_EPISODES.map((e) => [e.id, e.episodeNumber, e.subtitle, e.audioSrc.replace(/^\.\//, '')]), W.map(([id, n, sub, f]) => [id, n, sub, f]));
  assert.equal(new Set(RADIO_EPISODES.map((e) => e.id)).size, 3);
  for (const [, n, , f, size, h] of W) {
    assert.equal(statSync(root + f).size, size, f);
    assert.equal(sha256(f), h, f);
    const b = readFileSync(root + f);
    assert.equal(b.toString('ascii', 4, 12), 'ftypM4A ', f);
    const ep = RADIO_EPISODES.find((e) => e.episodeNumber === n);
    assert.equal(ep.title, `旅人ラジオ 第${n}回`);
    assert.equal(ep.description, '', '説明文は音声を聴いて確かめていないので空のまま');
    assert.equal(ep.enabled, true);
    assert.equal(ep.unlockCondition, null);
  }
  assert.ok(!RADIO_EPISODES.some((e) => /皇室/.test(JSON.stringify(e))), '「皇室」にしない');
  // 一覧の順は第1回 → 第3回。メニューの案内は最新の回
  assert.deepEqual(radioList(RADIO_EPISODES, new Date(2026, 11, 22)).map((e) => e.id), ['episode-001', 'episode-002', 'episode-003']);
  // 旅人ラジオは再生位置・再生済みを保存しない（開くたびに 0 秒・音量 100% から）。差し替えで古い再生位置が残ることはない
  assert.match(portalJs, /this\.\$audio\.volume = 1;\n {4}this\.\$audio\.muted = false;\n {4}this\.\$vol\.value = '100';\n {4}this\.\$seek\.value = '0';/);
  assert.doesNotMatch(read('js/portal/mediasession.js') + portalJs, /localStorage[^\n]*(radio|episode|currentTime)/i);
});
