// 【BGM】MAP = audio/bgm/map.mp3（日本各地の旅）・Train / Ship = audio/bgm/interior.mp3（ラウンジの午後）を、
//   既存の Audio Settings / BgmController / ダッキングへ接続したことの確認。backend は fake（ops を記録）。実音源の再生は Browser QA。
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync, statSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { AudioSystem } from '../js/audio/audiosystem.js';
import { AudioSettings, AUDIO_SETTINGS_KEY } from '../js/audio/audiosettings.js';
import { VoiceCatalog } from '../js/audio/voicecatalog.js';
import { BgmController, BGM_SOURCES, BGM_TRACKS, BGM_DUCK_RATIO, BGM_DUCK_SEC, BGM_FADE_IN_SEC, BGM_FADE_OUT_SEC } from '../js/audio/bgm.js';
import { getResidentState } from '../js/residentschedule.js';
import { FakeBackend, FakeStorage, FakeDoc, FakeChar, FakeInterior, flush } from './fixtures/voice/fakes.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const manifest = JSON.parse(readFileSync(root + 'audio/voice_manifest.json', 'utf8'));
const MAP = './audio/bgm/map.mp3';
const INT = './audio/bgm/interior.mp3';

/** BGM 用の fake（<audio> の代わり）。blockedUntilUnlock：ユーザー操作の前は NotAllowedError（autoplay 制限） */
class FakeMedia extends FakeBackend {
  constructor() {
    super();
    this.unlocked = true;
    this.rejectPlay = false;
  }
  unlock() { this.unlocked = true; }
  loop(handle, gain) {
    if (!this.unlocked) throw Object.assign(new Error('blocked'), { name: 'NotAllowedError' });
    const l = super.loop(handle, gain);
    l.ready = this.rejectPlay ? Promise.reject(Object.assign(new Error('play() rejected'), { name: 'NotAllowedError' })) : Promise.resolve();
    l.ready.catch(() => {});
    return l;
  }
}
class FakeWin {
  constructor() { this.h = []; }
  addEventListener(t, f) { this.h.push([t, f]); }
  gesture(type = 'pointerdown') { for (const [t, f] of this.h) if (t === type) f(); }
}

/** 本番と同じ組み立て（bgmBackend + BGM_SOURCES）。wait は手動で進められる */
// 【UX】BGM の初期音量は 20% になった。ここの例（50% → 15% など）は「BGM 50% を保存済みのユーザー」として確かめる（新規ユーザーの 20% は tests/ux_phase.test.mjs）
const saved50 = () => new FakeStorage({ [AUDIO_SETTINGS_KEY]: JSON.stringify({ bgmEnabled: true, bgmVolume: 50, voiceEnabled: true, voiceVolume: 100 }) });
function setup({ storage = saved50(), media = new FakeMedia(), manualWait = false } = {}) {
  const waits = [];
  const wait = manualWait ? (ms) => new Promise((r) => waits.push({ ms, r })) : async () => {};
  const voiceBackend = new FakeBackend();
  const settings = new AudioSettings({ storage });
  const win = new FakeWin();
  const sys = new AudioSystem({ settings, backend: voiceBackend, bgmBackend: media, bgmTracks: BGM_SOURCES, catalog: new VoiceCatalog(manifest, { baseUrl: 'http://x/audio/voice_manifest.json' }), doc: new FakeDoc(), win, wait });
  // 待っているフェードを全部終わらせる（読み込み → フェード → 次のフェード、と連鎖するので数回まわす）
  const release = async () => { for (let i = 0; i < 8; i++) { await flush(); while (waits.length) waits.shift().r(); } await flush(); };
  return { sys, settings, media, voiceBackend, storage, win, waits, release, L: () => media.loops?.at(-1) };
}
const talkSetup = (sys) => {
  const I = new FakeInterior('train', () => sys);
  const rin = I.add(new FakeChar('rin', { roomId: 'lounge', state: getResidentState('rin', 720, 'train') }));
  return { I, rin };
};

test('音源：MAP = map.mp3（日本各地の旅）・Train / Ship = interior.mp3（ラウンジの午後・共通）。添付の MP3 とバイト列が同一。WAV は残っていない', () => {
  assert.deepEqual({ ...BGM_SOURCES }, { map: MAP, train: INT, ship: INT });
  assert.deepEqual({ ...BGM_TRACKS }, { map: null, train: null, ship: null }, 'BgmController の既定（音源を渡さない構成）は無音のまま');
  const sha = (f) => createHash('sha256').update(readFileSync(root + f)).digest('hex');
  assert.equal(sha('audio/bgm/map.mp3'), 'ad7777ef6ae4bdf6bcb8ede71bcfab29fe955a265df110578681389869406597');
  assert.equal(sha('audio/bgm/interior.mp3'), '24f0e5feb3321e24497f86ff0263060e5cb7c4f4064c50c1b6e3be4e45e71e33');
  assert.equal(statSync(root + 'audio/bgm/map.mp3').size, 3295238);
  assert.equal(statSync(root + 'audio/bgm/interior.mp3').size, 4530461);
  assert.deepEqual(readdirSync(root + 'audio/bgm').sort(), ['interior.mp3', 'map.mp3'], 'MP3 と WAV を両方残さない');
  // main.js は BGM_SOURCES と mediaBgm() を渡す（【Voice】block の中）
  const main = readFileSync(root + 'js/main.js', 'utf8');
  assert.match(main, /initAudioSystem\(\{ backend: audioBackend, bgmBackend: audioBackend\.mediaBgm\(\), bgmTracks: BGM_SOURCES \}\)/);
});

test('MAP で MAP BGM・Train で Interior BGM・Ship で Interior BGM が選ばれる', async () => {
  const { sys, L } = setup();
  await sys.onSceneChange('map');
  assert.equal(sys.bgm.track.url, MAP);
  assert.equal(L().url, MAP);
  await sys.onSceneChange('train');
  assert.equal(sys.bgm.track.url, INT);
  await sys.onSceneChange('map');
  await sys.onSceneChange('ship');
  assert.equal(sys.bgm.track.url, INT);
  assert.equal(sys.bgm.snapshot().track.scene, 'ship');
});

test('ループ：<audio> の loop = true（曲の最後 → 自動で先頭から）。音源は AudioBuffer に展開せずストリーミング', () => {
  const src = readFileSync(root + 'js/audio/webaudiobackend.js', 'utf8');
  const media = src.slice(src.indexOf('  mediaBgm() {'), src.indexOf('/** 【将来の BGM 用】ループ再生。'));
  assert.match(media, /el\.loop = true;/);
  assert.match(media, /createMediaElementSource\(el\)\.connect\(el\.__fseGain\)\.connect\(ctx\.destination\)/);
  assert.doesNotMatch(media, /decodeAudioData/);
  assert.match(media, /if \(!self\.activated\) throw blocked\(\);/);
});

test('BGM ON / OFF：OFF は即停止（ボイスは止めない）・ON で現在の画面の BGM を開始。OFF は localStorage に保存', async () => {
  const { sys, settings, storage, L } = setup();
  await sys.onSceneChange('train');
  const t = L();
  settings.set({ bgmEnabled: false });
  assert.equal(t.stopped, true);
  assert.equal(sys.bgm.phase, 'off');
  assert.equal(JSON.parse(storage.getItem(AUDIO_SETTINGS_KEY)).bgmEnabled, false);
  settings.set({ bgmEnabled: true });
  await flush();
  assert.equal(sys.bgm.track.url, INT, 'ON にした時点の画面（Train）の BGM');
  assert.deepEqual(L().ops.slice(0, 2), [['start', 0], ['ramp', 0.5, BGM_FADE_IN_SEC]]);
});

test('BGM 音量：設定値をそのまま使い、再生中の BGM へ即時反映', async () => {
  const { sys, settings, L } = setup();
  await sys.onSceneChange('map');
  assert.deepEqual(L().ops.at(-1), ['ramp', 0.5, BGM_FADE_IN_SEC], '初期 50%');
  settings.set({ bgmVolume: 80 });
  assert.deepEqual(L().ops.at(-1), ['set', 0.8]);
  settings.set({ bgmVolume: 0 });
  assert.deepEqual(L().ops.at(-1), ['set', 0]);
});

test('localStorage 復元：保存した BGM OFF・音量で起動（OFF なら BGM を読み込まない）', async () => {
  const storage = new FakeStorage({ [AUDIO_SETTINGS_KEY]: JSON.stringify({ bgmEnabled: false, bgmVolume: 30, voiceEnabled: true, voiceVolume: 100 }) });
  const a = setup({ storage });
  await a.sys.onSceneChange('map');
  assert.equal(a.sys.bgm.phase, 'off');
  assert.equal(a.media.loads.length, 0);
  const storage2 = new FakeStorage({ [AUDIO_SETTINGS_KEY]: JSON.stringify({ bgmEnabled: true, bgmVolume: 30, voiceEnabled: true, voiceVolume: 100 }) });
  const b = setup({ storage: storage2 });
  await b.sys.onSceneChange('map');
  assert.deepEqual(b.L().ops.at(-1), ['ramp', 0.3, BGM_FADE_IN_SEC]);
});

for (const [from, to, a, b] of [['map', 'train', MAP, INT], ['train', 'map', INT, MAP], ['map', 'ship', MAP, INT], ['ship', 'map', INT, MAP]]) {
  test(`切替 ${from} → ${to}：今の BGM をフェードアウトし終えてから遷移先の BGM をフェードイン（クロスフェードではない）`, async () => {
    const { sys, media, waits, release, L } = setup({ manualWait: true });
    sys.onSceneChange(from);
    await release();
    const first = L();
    assert.equal(first.url, a);
    sys.onSceneChange(to);
    await flush();
    assert.deepEqual(first.ops.at(-1), ['ramp', 0, BGM_FADE_OUT_SEC], 'フェードアウト中');
    assert.equal(media.loops.length, 1, 'フェードアウトが終わるまで次の曲は始めない');
    assert.equal(waits[0].ms, BGM_FADE_OUT_SEC * 1000);
    await release();
    const second = L();
    assert.equal(first.stopped, true);
    assert.equal(second.url, b);
    assert.deepEqual(second.ops.slice(0, 2), [['start', 0], ['ramp', 0.5, BGM_FADE_IN_SEC]]);
    assert.ok(BGM_FADE_OUT_SEC >= 0.5 && BGM_FADE_OUT_SEC <= 1 && BGM_FADE_IN_SEC >= 0.5 && BGM_FADE_IN_SEC <= 1);
  });
}

test('同じ BGM（Train ⇄ Ship）は頭から再生し直さない。フェードアウトの途中で同じ BGM の画面へ戻ったときも同じ位置から戻す', async () => {
  const { sys, media, release } = setup({ manualWait: true });
  sys.onSceneChange('train');
  await release();
  const t = media.loops.at(-1);
  await sys.onSceneChange('ship'); // Train → Ship（直接）
  assert.equal(media.loops.length, 1, '新しいループを作らない');
  assert.equal(sys.bgm.track.loop, t);
  assert.equal(t.stopped, false);
  assert.ok(!t.ops.some(([op, v]) => op === 'ramp' && v === 0), 'フェードアウトもしない');
  assert.equal(sys.bgm.log.at(-1).type, 'keep');
  // Train → MAP（フェードアウトの途中）→ Ship：同じ音源なので続ける
  sys.onSceneChange('map');
  await flush();
  assert.deepEqual(t.ops.at(-1), ['ramp', 0, BGM_FADE_OUT_SEC]);
  await sys.onSceneChange('ship');
  assert.deepEqual(t.ops.at(-1), ['ramp', 0.5, BGM_FADE_IN_SEC]);
  await release();
  assert.equal(t.stopped, false, '古い遷移の完了で止めない');
  assert.equal(sys.bgm.track.loop, t);
  assert.equal(media.loops.length, 1);
});

test('ボイス開始で duck 30%（50% → 15%・0.4 秒）、ボイス終了で設定音量へ戻す（既存のダッキングをそのまま使う）', async () => {
  const { sys, L } = setup();
  await sys.onSceneChange('train');
  const { I, rin } = talkSetup(sys);
  I.talkTo(rin);
  await flush();
  assert.equal(sys.player.current.status, 'playing');
  assert.equal(BGM_DUCK_RATIO, 0.3);
  assert.ok(BGM_DUCK_SEC >= 0.3 && BGM_DUCK_SEC <= 0.5);
  const [op, v, sec] = L().ops.at(-1);
  assert.equal(op, 'ramp');
  assert.ok(Math.abs(v - 0.15) < 1e-12);
  assert.equal(sec, BGM_DUCK_SEC);
  sys.backend.last.end();
  assert.deepEqual(L().ops.at(-1), ['ramp', 0.5, BGM_DUCK_SEC]);
  // ダッキングの実装は 1 つだけ（audiosystem の onActivity → bgm.setDucked）
  const src = readFileSync(root + 'js/audio/audiosystem.js', 'utf8');
  assert.equal((src.match(/setDucked\(/g) ?? []).length, 3);
});

test('ボイス中の BGM OFF：BGM は即停止・ボイスは継続・ボイス終了後も BGM は戻らない', async () => {
  const { sys, settings, L, media } = setup();
  await sys.onSceneChange('train');
  const { I, rin } = talkSetup(sys);
  I.talkTo(rin);
  await flush();
  const t = L();
  settings.set({ bgmEnabled: false });
  assert.equal(t.stopped, true);
  assert.equal(sys.player.current.status, 'playing');
  sys.backend.last.end();
  await flush();
  assert.equal(sys.bgm.track, null);
  assert.equal(media.loops.length, 1);
  assert.equal(sys.bgm.phase, 'off');
});

test('ボイス中の画面遷移：ボイス即停止 → ダッキング解除 → BGM フェードアウト → 遷移先 BGM フェードイン', async () => {
  const { sys, L, release } = setup({ manualWait: true });
  sys.onSceneChange('train');
  await release();
  const { I, rin } = talkSetup(sys);
  I.talkTo(rin);
  await flush();
  const t = L();
  const before = t.ops.length;
  sys.onSceneChange('map');
  await flush();
  assert.equal(sys.backend.last.stopped, true, '1. ボイス即停止');
  const ops = t.ops.slice(before);
  assert.deepEqual(ops[0], ['ramp', 0.5, BGM_DUCK_SEC], '2. ダッキング解除');
  assert.deepEqual(ops.at(-1), ['ramp', 0, BGM_FADE_OUT_SEC], '3. フェードアウト');
  await release();
  assert.equal(L().url, MAP, '4. 遷移先をフェードイン');
  assert.deepEqual(L().ops.slice(0, 2), [['start', 0], ['ramp', 0.5, BGM_FADE_IN_SEC]]);
});

test('Autoplay 拒否：エラーにせず BGM 設定は ON のまま待ち、最初のユーザー操作で現在画面の BGM を開始（警告なし）', async () => {
  const warns = [];
  const errs = [];
  const [w, e] = [console.warn, console.error];
  console.warn = (...a) => warns.push(a.join(' '));
  console.error = (...a) => errs.push(a.join(' '));
  try {
    const media = new FakeMedia();
    media.unlocked = false; // ロード直後：ユーザー操作の前
    const { sys, settings, win, storage } = setup({ media });
    await sys.onSceneChange('map');
    assert.equal(sys.bgm.phase, 'blocked');
    assert.equal(settings.bgmEnabled, true);
    assert.equal(storage.getItem(AUDIO_SETTINGS_KEY), JSON.stringify({ bgmEnabled: true, bgmVolume: 50, voiceEnabled: true, voiceVolume: 100 }), '設定は書き換えない'); // 【UX】保存済み 50% のまま
    assert.equal(media.loads.length, 1, '読み込みは済ませておく');
    assert.equal(media.loops?.length ?? 0, 0);
    // 画面が変わってから操作しても「今の画面」の BGM
    await sys.onSceneChange('train');
    assert.equal(sys.bgm.phase, 'blocked');
    media.unlock = () => { media.unlocked = true; };
    sys.backend.unlock = () => media.unlock(); // 本番は WebAudioBackend.unlock()（BGM の <audio> も同じ backend）
    win.gesture('keydown');
    await flush();
    assert.equal(sys.bgm.track.url, INT);
    assert.equal(sys.bgm.phase, 'playing');
    // play() の Promise が NotAllowedError で reject された場合も同じ（iOS など）
    const m2 = new FakeMedia();
    m2.rejectPlay = true;
    const b = setup({ media: m2 });
    await b.sys.onSceneChange('map');
    await flush();
    assert.equal(b.sys.bgm.phase, 'blocked');
    assert.equal(b.sys.bgm.track, null);
    m2.rejectPlay = false;
    b.win.gesture('touchend');
    await flush();
    assert.equal(b.sys.bgm.track.url, MAP);
    assert.deepEqual(errs, []);
    assert.deepEqual(warns, []);
  } finally {
    console.warn = w;
    console.error = e;
  }
});

test('Snapshot Mode で BGM は継続：Snapshot Mode と音声は互いに参照しない（表示モードだけ）', () => {
  const prog = readFileSync(root + 'js/progress.js', 'utf8');
  assert.doesNotMatch(prog, /audio|bgm|DHT\.audio/i);
  for (const f of ['audiosystem', 'bgm', 'webaudiobackend', 'talkvoice', 'voiceplayer']) {
    assert.doesNotMatch(readFileSync(root + `js/audio/${f}.js`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''), /is-snapshot|setSnapshot|snapshotMode|hud\.snapshot|dht-snapshot/, f); // QA 用の snapshot() メソッド名は対象外
  }
  const snap = readFileSync(root + 'js/main.js', 'utf8').split('\n').filter((l) => /【Snapshot/.test(l)).join('\n');
  assert.doesNotMatch(snap, /audio|bgm/i);
  // 歯車は Snapshot Mode 中だけ隠す（前の修正のまま）
  assert.match(readFileSync(root + 'css/audio.css', 'utf8'), /body\.is-snapshot \.audio-gear \{ visibility: hidden; pointer-events: none; \}/);
});

test('BGM が無い（404・読み込み失敗）：warn だけでアプリ本体・ボイスは通常どおり。同じ URL は読み直さない', async () => {
  const warns = [];
  const w = console.warn;
  console.warn = (...a) => warns.push(a.join(' '));
  try {
    const media = new FakeMedia();
    media.fail.add('interior.mp3');
    const { sys } = setup({ media });
    await sys.onSceneChange('train');
    assert.equal(sys.bgm.phase, 'silent');
    assert.equal(sys.bgm.track, null);
    assert.ok(warns.some((x) => x.includes('interior.mp3')));
    const { I, rin } = talkSetup(sys);
    I.talkTo(rin);
    await flush();
    assert.equal(I.bubble.on, true);
    assert.equal(sys.player.current.status, 'playing', 'ボイスは鳴る');
    await sys.onSceneChange('map');
    assert.equal(sys.bgm.track.url, MAP, 'MAP の BGM は鳴る');
    await sys.onSceneChange('ship');
    assert.equal(media.loads.filter((u) => u.includes('interior')).length, 1, '失敗した URL は読み直さない');
    assert.equal(sys.bgm.phase, 'silent');
  } finally {
    console.warn = w;
  }
});
