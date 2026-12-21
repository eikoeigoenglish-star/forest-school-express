// 【Voice】フルボイス：再生の規則（E・同一住人・別住人・停止条件・継続条件・preload・読み込み待ち・失敗）・設定・BGM ダッキング
//   会話の流れは tests/fixtures/voice/fakes.mjs の FakeInterior（train.js の【Voice】フックと同じ順序）で再現する。
//   住人の state は本物の resolver（residentschedule.js / journeystate.js / calendarmode.js）から入れる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { AudioSystem } from '../js/audio/audiosystem.js';
import { AudioSettings, AUDIO_DEFAULTS, AUDIO_SETTINGS_KEY, normalizeAudioSettings } from '../js/audio/audiosettings.js';
import { VoiceCatalog } from '../js/audio/voicecatalog.js';
import { BgmController, BGM_DUCK_RATIO, BGM_DUCK_SEC } from '../js/audio/bgm.js';
import { roomOfZone } from '../js/audio/talkvoice.js';
import { getResidentState, RESIDENT_INFO } from '../js/residentschedule.js';
import { prelaunchResidentState } from '../js/journeystate.js';
import { newYearResidentState } from '../js/calendarmode.js';
import { FakeBackend, FakeStorage, FakeDoc, FakeChar, FakeInterior, flush } from './fixtures/voice/fakes.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const manifest = JSON.parse(readFileSync(root + 'audio/voice_manifest.json', 'utf8'));

/** 列車 Dining & Lounge 12:00（リンさん・C・S が昼食）・Room2 などの場面を作る */
// 【UX】BGM の初期音量は 20% になった。ここの BGM の例（50% → 15% など）は「BGM 50% を保存済みのユーザー」として確かめる（新規ユーザーの 20% は tests/ux_phase.test.mjs）
const saved50 = () => new FakeStorage({ [AUDIO_SETTINGS_KEY]: JSON.stringify({ bgmEnabled: true, bgmVolume: 50, voiceEnabled: true, voiceVolume: 100 }) });
function setup({ storage = saved50(), mode = 'immediate', kind = 'train', minute = 720, zone = 'lounge' } = {}) {
  const backend = new FakeBackend();
  backend.mode = mode;
  const doc = new FakeDoc();
  const settings = new AudioSettings({ storage });
  const sys = new AudioSystem({ settings, backend, catalog: new VoiceCatalog(manifest, { baseUrl: 'http://x/audio/voice_manifest.json' }), doc, wait: async () => {} });
  const I = new FakeInterior(kind, () => sys, { zone });
  I.access.minute = minute;
  const st = (id, m = minute) => getResidentState(id, m, kind);
  const rin = I.add(new FakeChar('rin', { roomId: 'lounge', x: 0, z: 0, state: st('rin') }));
  const monkey = I.add(new FakeChar('monkey', { roomId: 'lounge', x: 3, z: 0, state: st('monkey') }));
  const squirrel = I.add(new FakeChar('squirrel', { roomId: 'lounge', x: 6, z: 0, state: st('squirrel') }));
  const dog = I.add(new FakeChar('dog', { roomId: 'room2', x: 40, z: 0, state: st('dog') }));
  return { backend, doc, settings, sys, I, rin, monkey, squirrel, dog, st };
}
const P = (sys) => sys.player;
/** E で話しかける（読み込みの Promise を流す。preload 済みと同じ状態にする） */
const talk = async (I, ch) => { I.talkTo(ch); await flush(); };

/* ---------------------------------------------------------------------- */
/* E で話しかける                                                              */
/* ---------------------------------------------------------------------- */
test('E：テキストを即全文表示し、同時にその住人の今の voiceId を再生（自動発話はしない）', async () => {
  const { sys, I, rin, backend } = setup();
  I.update();
  await flush();
  assert.equal(backend.played.length, 0, 'E を押すまで鳴らない（preload だけ）');
  I.player.pos = { x: 0.3, z: 0 };
  await talk(I, rin);
  assert.equal(I.bubble.on, true);
  assert.equal(I.bubble.text, rin.schedule.dialogue);
  assert.equal(P(sys).current.voiceId, '01_rin_normal_04');
  assert.equal(P(sys).current.status, 'playing');
  assert.equal(backend.last.url, 'http://x/audio/voice/Rin/01_rin_normal_04.mp3'); // 【Slim】音声は人物ごとのフォルダ audio/voice/<人物>/、台帳は data/voice/ へ（2026-12-20）（旧：'http://x/audio/voice/01_rin_normal_04.mp3'）
  // 時間が進む・住人が動く・部屋に入る、だけでは鳴らない
  for (let i = 0; i < 5; i++) I.update();
  assert.equal(backend.played.length, 1);
});

test('同一住人へ E（再生中）：無視 = 二重再生しない・頭から再生し直さない・停止もしない（吹き出しも閉じない）', async () => {
  const { sys, I, rin, backend } = setup();
  await talk(I, rin);
  const s = P(sys).current;
  I.pressE();
  I.pressE();
  assert.equal(P(sys).current, s);
  assert.equal(s.status, 'playing');
  assert.equal(backend.played.length, 1);
  assert.equal(backend.maxActive, 1);
  assert.equal(I.bubble.on, true, '吹き出しは開いたまま');
  // 吹き出しを閉じた後に同じ住人へ E（まだ再生中のはずは無いが、閉じれば止まる）
});

test('同一住人へ E（再生終了後）：最初から再生（吹き出しが表示されたままでも可）', async () => {
  const { sys, I, rin, backend } = setup();
  await talk(I, rin);
  backend.last.end();
  assert.equal(P(sys).current.status, 'ended');
  assert.equal(I.bubble.on, true, 'ボイス終了後も吹き出しは自動で閉じない');
  I.pressE();
  assert.equal(I.bubble.on, true);
  assert.equal(backend.played.length, 2);
  assert.equal(P(sys).current.status, 'playing');
  assert.equal(P(sys).current.voiceId, '01_rin_normal_04');
  assert.equal(backend.maxActive, 1);
});

test('別の住人へ話しかける：今の音声を即停止して新しい住人の音声（同時に鳴るのは 1 本だけ）', async () => {
  const { sys, I, rin, monkey, backend } = setup();
  await talk(I, rin);
  const first = backend.last;
  I.escape(); // 既存仕様：会話中は移動できないので、閉じてから別の住人へ（閉じた時点で止まる）
  I.player.pos = { x: 3.2, z: 0 };
  await talk(I, monkey);
  assert.equal(first.stopped, true);
  assert.equal(P(sys).current.voiceId, '02_monkey_normal_05');
  // 吹き出しを閉じずに別の住人の会話が始まる経路（置き直しで閉じた後など）でも 1 本だけ
  const { sys: sys2, I: I2, rin: r2, monkey: m2, backend: b2 } = setup();
  await talk(I2, r2);
  I2._openTalk(m2);
  await flush();
  assert.equal(b2.played[0].stopped, true);
  assert.equal(P(sys2).current.charId, 'monkey');
  assert.equal(b2.maxActive, 1);
  assert.equal(b2.active.size, 1);
});

test('同時再生は常に 1 本：Web Audio のように onended が遅れて届いても、切替の瞬間に 2 本と数えない', async () => {
  const { sys, I, rin, monkey, backend } = setup();
  backend.asyncStop = true;
  await talk(I, rin);
  I._openTalk(monkey);
  await flush();
  I._openTalk(rin);
  await flush();
  assert.equal(P(sys).stats.maxConcurrent, 1);
  assert.equal(P(sys).stats.concurrent, 1);
  P(sys).stop('x');
  assert.equal(P(sys).stats.concurrent, 0);
  await flush();
  assert.equal(P(sys).stats.concurrent, 0);
  assert.equal(backend.active.size, 0);
});

/* ---------------------------------------------------------------------- */
/* 停止する条件                                                               */
/* ---------------------------------------------------------------------- */
test('停止：会話を閉じる（Esc・吹き出しのクリック / タップ）', async () => {
  for (const close of ['escape', 'clickBubble']) {
    const { sys, I, rin, backend } = setup();
    await talk(I, rin);
    I[close]();
    assert.equal(backend.last.stopped, true, close);
    assert.equal(P(sys).current.reason, 'talk-closed');
  }
});

test('停止：MAP へ戻る（onSceneChange）・Train / Ship の切替（MAP 経由）・室内を出る', async () => {
  const { sys, I, rin, backend } = setup();
  await talk(I, rin);
  sys.onSceneChange('map');
  assert.equal(backend.last.stopped, true);
  assert.equal(P(sys).current.reason, 'scene:map');
  const b = setup();
  await talk(b.I, b.rin);
  b.I.exit();
  assert.equal(b.backend.last.stopped, true);
  const c = setup();
  await talk(c.I, c.rin);
  c.sys.onSceneChange('ship');
  assert.equal(c.backend.last.stopped, true);
});

test('停止：別の部屋へ移動（Warp）・置き直し後にプレイヤーが部屋を出る', async () => {
  const { sys, I, rin, backend } = setup();
  await talk(I, rin);
  I.jumpTo('room2');
  assert.equal(backend.last.stopped, true);
  // 置き直しで吹き出しが閉じ（ボイスは継続）、その後プレイヤーが部屋を出た
  const b = setup();
  await talk(b.I, b.rin);
  b.I._placeResident(b.rin, { x: 0.2, z: 0 }, 'lounge');
  assert.equal(b.I.bubble.on, false);
  assert.equal(P(b.sys).current.status, 'playing');
  b.I.zone = { id: 'corridor' };
  b.I.update();
  assert.equal(P(b.sys).current.reason, 'player-room');
  assert.equal(b.backend.last.stopped, true);
});

test('停止：ユーザーが会話可能距離の外へ移動 / 相手が距離の外へ移動', async () => {
  const a = setup();
  await talk(a.I, a.rin);
  a.I._placeResident(a.rin, { x: 0, z: 0 }, 'lounge'); // 吹き出しは閉じる（既存）→ プレイヤーが動ける
  a.I.player.pos = { x: 0, z: 0.94 };
  a.I.update();
  assert.equal(P(a.sys).current.status, 'playing', '距離内（0.94 < 0.95）は継続');
  a.I.player.pos = { x: 0, z: 0.96 };
  a.I.update();
  assert.equal(P(a.sys).current.reason, 'player-out-of-range');
  const b = setup();
  b.I.player.pos = { x: 3, z: 0 };
  await talk(b.I, b.monkey); // 歩いている住人（会話中も歩く）
  b.monkey.moving = true;
  b.monkey.moveTo(3, 0.5);
  b.I.update();
  assert.equal(P(b.sys).current.status, 'playing');
  assert.equal(b.I.bubble.on, true);
  b.monkey.moveTo(4.2, 0);
  b.I.update();
  assert.equal(P(b.sys).current.reason, 'partner-out-of-range');
  assert.equal(b.I.bubble.on, true, '吹き出しは既存仕様どおり（ユーザーが閉じるまで）');
});

test('停止：相手が別の部屋へ移動（schedule の location が変わる）・相手が居なくなる', async () => {
  const { sys, I, monkey } = setup();
  await talk(I, monkey);
  I._placeResident(monkey, { x: 40, z: 0 }, 'room2');
  I.update();
  assert.equal(P(sys).current.reason, 'partner-room');
  const b = setup();
  await talk(b.I, b.rin);
  b.I._placeResident(b.rin, null, null);
  b.I.update();
  assert.equal(P(b.sys).current.reason, 'partner-gone');
});

test('停止：ブラウザタブが非表示。再表示しても自動再開しない', async () => {
  const { sys, I, rin, doc, backend } = setup();
  await talk(I, rin);
  doc.setHidden(true);
  assert.equal(backend.last.stopped, true);
  assert.equal(P(sys).current.reason, 'tab-hidden');
  doc.setHidden(false);
  I.update();
  assert.equal(backend.played.length, 1);
  assert.equal(backend.active.size, 0);
});

test('停止：ボイス OFF で即停止・ダッキング解除。会話中に ON へ戻しても途中から再生しない（次の E から）', async () => {
  const { sys, I, rin, settings, backend } = setup();
  await talk(I, rin);
  assert.equal(sys.bgm.ducked, true);
  settings.set({ voiceEnabled: false });
  assert.equal(backend.last.stopped, true);
  assert.equal(P(sys).current.reason, 'voice-off');
  assert.equal(sys.bgm.ducked, false);
  assert.equal(sys.bgm.targetGain(), 0.5);
  settings.set({ voiceEnabled: true });
  I.update();
  assert.equal(backend.played.length, 1, 'ON に戻しただけでは鳴らない');
  I.pressE(); // 次の E（吹き出しは開いたまま）→ 最初から
  assert.equal(backend.played.length, 2);
  assert.equal(P(sys).current.status, 'playing');
});

/* ---------------------------------------------------------------------- */
/* 停止しない条件                                                             */
/* ---------------------------------------------------------------------- */
test('継続：時間帯の境界（schedule のセリフが変わる・同じ場所）では再生開始済みの音声を最後まで', async () => {
  const { sys, I, rin, st } = setup({ minute: 779 });
  await talk(I, rin);
  const s = P(sys).current;
  // 13:00：リンさんは Room1 へ（location が変わる）ので、ここでは同じ場所のまま区間が変わる C（Room2 → Room2）で確かめる
  const r2 = setup({ minute: 419, zone: 'room2' });
  const m = r2.I.add(new FakeChar('m2', { roomId: 'room2', x: 0, z: 0, state: getResidentState('monkey', 419, 'train') }));
  m.id = 'monkey';
  r2.I.characters.monkey = m;
  await talk(r2.I, m);
  const v0 = P(r2.sys).current.voiceId;
  m.schedule = getResidentState('monkey', 420, 'train'); // 07:00 の境界：同じ Room2・別のセリフ
  r2.I.access.minute = 420;
  r2.I.update();
  assert.notEqual(r2.st('monkey', 420).dialogue, r2.st('monkey', 419).dialogue);
  assert.equal(P(r2.sys).current.status, 'playing');
  assert.equal(P(r2.sys).current.voiceId, v0);
  assert.equal(s.status, 'playing');
  void st;
});

test('継続：会話中に住人が睡眠状態へ入る・歩行 ↔ 停止・blink / 表情 / 座る / 立つ / 食事ポーズ（同じ住人・同じ部屋・距離内）', async () => {
  const { sys, I, monkey } = setup({ minute: 720 });
  I.player.pos = { x: 3, z: 0.2 };
  await talk(I, monkey);
  monkey.schedule = { ...monkey.schedule, dialogue: null, sleeping: true }; // sleeping へ（同じ場所）
  monkey.moving = true;
  I.update();
  monkey.moving = false;
  I.update();
  assert.equal(monkey.sleeping, true);
  assert.equal(P(sys).current.status, 'playing');
});

test('継続：debug の日付 / 時刻変更・会話状態（通常 / 出発前 / 元日）の切替で、同じ席へ置き直されても止めない', async () => {
  const { sys, I, backend } = setup({ zone: 'room1' });
  const rin = I.add(new FakeChar('rin', { roomId: 'room1', x: 0, z: 0, state: prelaunchResidentState('train', RESIDENT_INFO.rin) }));
  await talk(I, rin);
  assert.equal(P(sys).current.voiceId, '01_rin_prelaunch');
  // DHT.debug.setJourney({ date: '2027-01-01' })：mode が変わる → 全員を強制的に置き直す（同じ自分の部屋の同じ席）
  rin.schedule = newYearResidentState('train', RESIDENT_INFO.rin);
  I.placer.mode = 'newyear';
  I._placeResident(rin, { x: 0, z: 0 }, 'room1');
  I.update();
  assert.equal(P(sys).current.status, 'playing');
  assert.equal(P(sys).current.voiceId, '01_rin_prelaunch', '再生開始時点の会話を最後まで');
  // DHT.debug.setTime：分だけ変わる
  I.access.minute = 100;
  I.update();
  assert.equal(P(sys).current.status, 'playing');
  backend.last.end();
  assert.equal(P(sys).current.status, 'ended');
  // 次の E は今の state（元日）の音声
  await talk(I, rin);
  assert.equal(P(sys).current.voiceId, '01_rin_newyear');
});

test('継続：設定モーダルの操作（BGM の ON/OFF・BGM 音量）ではボイスは止まらない', async () => {
  const { sys, I, rin, settings, backend } = setup();
  await talk(I, rin);
  settings.set({ bgmVolume: 20 });
  settings.set({ bgmEnabled: false });
  settings.set({ bgmEnabled: true });
  assert.equal(P(sys).current.status, 'playing');
  assert.equal(backend.last.stopped, false);
});

/* ---------------------------------------------------------------------- */
/* 出発前・元日・ボイス OFF・音量                                               */
/* ---------------------------------------------------------------------- */
test('PRELAUNCH_READY / New Year：会話で prelaunch / newyear の音声を再生', async () => {
  for (const [mk, id] of [[prelaunchResidentState, '05_dog_prelaunch'], [newYearResidentState, '05_dog_newyear']]) {
    const { sys, I } = setup({ zone: 'room2' });
    const dog = I.add(new FakeChar('dog', { roomId: 'room2', x: 0, z: 0, state: mk('train', RESIDENT_INFO.dog) }));
    await talk(I, dog);
    assert.equal(P(sys).current.voiceId, id);
    assert.equal(P(sys).current.status, 'playing');
  }
});

test('ボイス OFF：E 会話（テキスト）は通常どおり、音声だけ再生しない・ダッキングしない・E は既存の動き（閉じる）', async () => {
  const { sys, I, rin, settings, backend } = setup();
  settings.set({ voiceEnabled: false });
  I.update();
  await talk(I, rin);
  assert.equal(I.bubble.on, true);
  assert.equal(I.bubble.text, rin.schedule.dialogue);
  assert.equal(backend.played.length, 0);
  assert.equal(backend.loads.length, 0, 'OFF の間は preload もしない');
  assert.equal(sys.bgm.ducked, false);
  I.pressE();
  assert.equal(I.bubble.on, false, '既存どおり E で次へ（1 行なので閉じる）');
});

test('ボイス音量：再生中の音声へ即時反映（0〜100% → gain 0〜1）', async () => {
  const { I, rin, settings, backend } = setup();
  settings.set({ voiceVolume: 70 });
  await talk(I, rin);
  assert.equal(backend.last.gain, 0.7);
  settings.set({ voiceVolume: 25 });
  assert.equal(backend.last.gain, 0.25);
  settings.set({ voiceVolume: 0 });
  assert.equal(backend.last.gain, 0);
  assert.deepEqual(backend.last.gains, [0.7, 0.25, 0]);
});

/* ---------------------------------------------------------------------- */
/* preload・読み込み待ち・失敗                                                 */
/* ---------------------------------------------------------------------- */
test('preload：今いる部屋の住人全員の「今の時間帯の音声」だけを並列で。他の部屋・sleeping は読まない。キャッシュを再利用', async () => {
  const { sys, I, backend, dog } = setup({ mode: 'deferred' });
  I.update();
  assert.deepEqual(backend.loads.map((u) => u.split('/').pop()).sort(), ['01_rin_normal_04.mp3', '02_monkey_normal_05.mp3', '03_squirrel_normal_05.mp3']);
  assert.equal(backend.pending.size, 3, '3 本とも同時に読み込み中（並列）');
  assert.ok(!backend.loads.some((u) => u.includes('05_dog')), `${dog.id} は別の部屋`);
  I.update();
  I.update();
  assert.equal(backend.loads.length, 3, '同じ部屋・同じ分では読み直さない');
  await backend.resolveLoads();
  assert.equal(P(sys).cacheStatus('01_rin_normal_04'), 'ready');
  // 部屋を移ると、その部屋の分だけ追加（前の部屋のキャッシュは残す）
  I.zone = { id: 'room2' };
  I.update();
  assert.ok(backend.loads.at(-1).includes('Y_1200_u184')); // 【FullVoiceV5】v5 の Y の 12:00 は新規音声（昼食）。旧：'05_dog'。【UATFix】再収録（旧：'Y_1200_r184'）
  await backend.resolveLoads();
  I.zone = { id: 'lounge' };
  I.update();
  assert.equal(backend.loads.length, 4, '戻ってもキャッシュを再利用');
  // 99 本すべてを読んではいない
  assert.ok(backend.loads.length < 99);
});

test('preload が間に合わない：テキストは即表示、読み込み完了後に自動再生', async () => {
  const { sys, I, rin, backend } = setup({ mode: 'deferred' });
  await talk(I, rin);
  assert.equal(I.bubble.on, true);
  assert.equal(P(sys).current.status, 'pending');
  assert.equal(backend.played.length, 0);
  I.pressE(); // 読み込み待ちの間の E も無視
  assert.equal(I.bubble.on, true);
  await backend.resolveLoads('01_rin');
  assert.equal(P(sys).current.status, 'playing');
  assert.equal(backend.played.length, 1);
});

test('読み込み待ちのキャンセル：閉じる・距離外・相手が距離外・別部屋・MAP・Train/Ship 切替・タブ非表示・別キャラ → 後から鳴らない', async () => {
  const cases = {
    close: (c) => c.I.escape(),
    playerOut: (c) => { c.I._placeResident(c.rin, { x: 0, z: 0 }, 'lounge'); c.I.player.pos = { x: 0, z: 2 }; c.I.update(); },
    partnerOut: (c) => { c.rin.moveTo(0, 2); c.I.update(); },
    room: (c) => c.I.jumpTo('room2'),
    map: (c) => c.sys.onSceneChange('map'),
    vehicle: (c) => c.sys.onSceneChange('ship'),
    hidden: (c) => c.doc.setHidden(true),
    other: (c) => c.I._openTalk(c.monkey),
    voiceOff: (c) => c.settings.set({ voiceEnabled: false }),
  };
  for (const [name, act] of Object.entries(cases)) {
    const c = setup({ mode: 'deferred' });
    await talk(c.I, c.rin);
    const s = P(c.sys).current;
    assert.equal(s.status, 'pending', name);
    act(c);
    assert.notEqual(s.status, 'pending', name);
    await c.backend.resolveLoads();
    assert.ok(!c.backend.played.some((p) => p.url.includes('01_rin')), `${name}: 幽霊再生なし`);
    if (name === 'other') assert.equal(P(c.sys).current.charId, 'monkey');
  }
});

test('音声ファイルの読み込み失敗（404・decode 失敗）：テキスト会話は通常どおり・例外なし・console.warn だけ。E は既存の動きに戻る', async () => {
  const warns = [];
  const orig = console.warn;
  console.warn = (...a) => warns.push(a.join(' '));
  try {
    const { sys, I, rin, backend } = setup();
    backend.fail.add('01_rin_normal_04');
    await talk(I, rin);
    assert.equal(I.bubble.on, true);
    assert.equal(I.bubble.text, rin.schedule.dialogue);
    await flush();
    assert.equal(P(sys).current.status, 'failed');
    assert.equal(backend.played.length, 0);
    assert.ok(warns.some((w) => w.includes('01_rin_normal_04')));
    assert.equal(sys.bgm.ducked, false);
    I.pressE();
    assert.equal(I.bubble.on, false, '失敗した音声は再試行せず、E は既存どおり（閉じる）');
    // manifest に無い会話（未知の区間）も同じ
    const c = setup();
    const x = c.I.add(new FakeChar('rin', { roomId: 'lounge', x: 0, z: 0, state: { ...c.rin.schedule, startMinutes: 1, endMinutes: 2 } }));
    await talk(c.I, x);
    assert.equal(c.I.bubble.on, true);
    assert.equal(c.backend.played.length, 0);
  } finally {
    console.warn = orig;
  }
});

test('manifest が読めない（system.catalog = null）：会話はテキストだけで動く', async () => {
  const settings = new AudioSettings({ storage: null });
  const sys = new AudioSystem({ settings, backend: new FakeBackend(), doc: new FakeDoc() });
  const I = new FakeInterior('train', () => sys);
  const rin = I.add(new FakeChar('rin', { roomId: 'lounge', state: getResidentState('rin', 720, 'train') }));
  I.update();
  await talk(I, rin);
  assert.equal(I.bubble.on, true);
  assert.equal(sys.player.current, null);
  I.pressE();
  assert.equal(I.bubble.on, false);
});

/* ---------------------------------------------------------------------- */
/* 設定の保存・復元                                                           */
/* ---------------------------------------------------------------------- */
test('初期設定：BGM ON / 20%・ボイス ON / 100%（保存なし・壊れた値）', async () => {
  assert.deepEqual(AUDIO_DEFAULTS, { bgmEnabled: true, bgmVolume: 20, voiceEnabled: true, voiceVolume: 100, seEnabled: true, seVolume: 20 }); // 【UX】BGM の初期音量 50% → 20%（仕様変更）【Portal】SE ON / 20% を追加（仕様変更）
  assert.deepEqual(new AudioSettings({ storage: new FakeStorage() }).snapshot(), AUDIO_DEFAULTS);
  assert.deepEqual(new AudioSettings({ storage: new FakeStorage({ [AUDIO_SETTINGS_KEY]: '{broken' }) }).snapshot(), AUDIO_DEFAULTS);
  assert.deepEqual(new AudioSettings({ storage: null }).snapshot(), AUDIO_DEFAULTS);
  assert.deepEqual(normalizeAudioSettings({ bgmVolume: 140, voiceVolume: -3, bgmEnabled: 'no', voiceEnabled: false }), { bgmEnabled: true, bgmVolume: 100, voiceEnabled: false, voiceVolume: 0, seEnabled: true, seVolume: 20 }); // 【Portal】SE は初期値で補う
  assert.deepEqual(normalizeAudioSettings({ bgmVolume: NaN, voiceVolume: Infinity }), AUDIO_DEFAULTS);
});

test('localStorage：変更は即時保存（保存ボタンなし）、再訪時に 4 項目を復元。会話の状態は保存しない', async () => {
  const storage = new FakeStorage();
  const a = new AudioSettings({ storage });
  a.set({ bgmEnabled: false });
  a.set({ bgmVolume: 35 });
  a.set({ voiceEnabled: false });
  a.set({ voiceVolume: 64 });
  assert.equal(storage.writes, 4);
  assert.equal(AUDIO_SETTINGS_KEY, 'forestSchoolExpress.audioSettings.v1');
  assert.deepEqual(JSON.parse(storage.getItem(AUDIO_SETTINGS_KEY)), { bgmEnabled: false, bgmVolume: 35, voiceEnabled: false, voiceVolume: 64, seEnabled: true, seVolume: 20 }); // 【Portal】SE の 2 項目も一緒に保存
  const b = new AudioSettings({ storage }); // リロード
  assert.equal(b.restored, true);
  assert.deepEqual(b.snapshot(), { bgmEnabled: false, bgmVolume: 35, voiceEnabled: false, voiceVolume: 64, seEnabled: true, seVolume: 20 }); // 【Portal】
  assert.deepEqual(Object.keys(JSON.parse(storage.getItem(AUDIO_SETTINGS_KEY))).sort(), ['bgmEnabled', 'bgmVolume', 'seEnabled', 'seVolume', 'voiceEnabled', 'voiceVolume']); // 【Portal】SE の 2 項目を追加
  // 同じ値は保存しない・通知しない
  let n = 0;
  b.subscribe(() => n++);
  b.set({ voiceVolume: 64 });
  assert.equal(n, 0);
  // 保存できない環境（容量超過など）でも例外を出さない
  const bad = { getItem: () => null, setItem: () => { throw new Error('QuotaExceeded'); } };
  const w = console.warn;
  console.warn = () => {};
  try {
    const c = new AudioSettings({ storage: bad });
    assert.deepEqual(c.set({ bgmVolume: 10 }), ['bgmVolume']);
    assert.equal(c.bgmVolume, 10);
  } finally {
    console.warn = w;
  }
  // リロード後：会話・ボイスは復元しない（AudioSystem は何も再生していない）
  const sys = new AudioSystem({ settings: b, backend: new FakeBackend(), doc: new FakeDoc(), catalog: new VoiceCatalog(manifest) });
  assert.equal(sys.player.current, null);
});

/* ---------------------------------------------------------------------- */
/* BGM（音源なし・状態管理）とダッキング                                         */
/* ---------------------------------------------------------------------- */
test('BGM ダッキング：ボイス再生中は「設定音量 × 30%」（50% → 15%）へ約 0.4 秒で、終了後も約 0.4 秒で戻す。ボイス OFF ならダッキングしない', async () => {
  const { sys, I, rin, backend } = setup();
  assert.equal(BGM_DUCK_RATIO, 0.3);
  assert.ok(BGM_DUCK_SEC >= 0.3 && BGM_DUCK_SEC <= 0.5);
  assert.equal(sys.bgm.targetGain(), 0.5);
  await talk(I, rin);
  assert.equal(sys.bgm.ducked, true);
  assert.ok(Math.abs(sys.bgm.targetGain() - 0.15) < 1e-12);
  backend.last.end();
  assert.equal(sys.bgm.ducked, false);
  assert.equal(sys.bgm.targetGain(), 0.5);
  const log = sys.bgm.log.filter((e) => e.type === 'duck' || e.type === 'unduck');
  assert.deepEqual(log.map((e) => [e.type, +e.to.toFixed(3), e.sec]), [['duck', 0.15, BGM_DUCK_SEC], ['unduck', 0.5, BGM_DUCK_SEC]]);
});

test('BGM（音源を入れた将来の動き）：ダッキングの ramp・BGM OFF は即停止でボイス後も戻らない・音量は即時反映・画面遷移はフェードアウト → フェードイン', async () => {
  const backend = new FakeBackend();
  const settings = new AudioSettings({ storage: saved50() }); // 【UX】BGM 50% を保存済み
  const waits = [];
  const bgm = new BgmController({ settings, backend, tracks: { map: 'm.mp3', train: 't.mp3', ship: 's.mp3' }, wait: async (ms) => { waits.push(ms); } });
  await bgm.setScene('map');
  const L = () => backend.loops.at(-1);
  assert.deepEqual(L().ops, [['start', 0], ['ramp', 0.5, 0.8]]);
  bgm.setDucked(true);
  assert.deepEqual(L().ops.at(-1), ['ramp', 0.15, 0.4]);
  settings.set({ bgmVolume: 80 });
  bgm.onSettings(['bgmVolume']);
  assert.ok(Math.abs(L().ops.at(-1)[1] - 0.24) < 1e-12 && L().ops.at(-1)[0] === 'set', 'ダッキング中の音量変更は × 30% のまま即時');
  settings.set({ bgmEnabled: false });
  bgm.onSettings(['bgmEnabled']);
  assert.equal(L().stopped, true);
  assert.equal(bgm.phase, 'off');
  bgm.setDucked(false); // ボイス終了
  assert.equal(bgm.track, null, 'OFF のままボイスが終わっても BGM は戻らない');
  settings.set({ bgmEnabled: true });
  bgm.onSettings(['bgmEnabled']);
  await flush();
  assert.equal(bgm.track.scene, 'map');
  // 画面遷移：今の曲をフェードアウトし終えてから次の曲をフェードイン（クロスフェードではない）
  const mapLoop = L();
  await bgm.setScene('train');
  const trainLoop = L();
  assert.notEqual(mapLoop, trainLoop);
  assert.deepEqual(mapLoop.ops.slice(-2), [['ramp', 0, 0.8], ['stop']]);
  assert.deepEqual(trainLoop.ops, [['start', 0], ['ramp', 0.8, 0.8]]);
  const types = bgm.log.map((e) => e.type);
  const i = types.lastIndexOf('fade-out');
  assert.ok(i >= 0 && types.indexOf('fade-in', i) > i);
});

test('画面遷移の順序：ボイス即停止 → ダッキング解除 → BGM フェードアウト → フェードイン（今回は音源なしで state だけ）', async () => {
  const { sys, I, rin, backend } = setup();
  await talk(I, rin);
  const order = [];
  const origStop = sys.player.stop.bind(sys.player);
  sys.player.stop = (r) => { order.push(`voice-stop:${r}`); return origStop(r); };
  const origDuck = sys.bgm.setDucked.bind(sys.bgm);
  sys.bgm.setDucked = (on) => { order.push(`duck:${on}`); return origDuck(on); };
  const origScene = sys.bgm.setScene.bind(sys.bgm);
  sys.bgm.setScene = (s) => { order.push(`bgm-scene:${s}`); return origScene(s); };
  await sys.onSceneChange('map');
  const at = (x) => order.indexOf(x);
  assert.ok(at('voice-stop:scene:map') === 0 && at('duck:false') > 0 && at('bgm-scene:map') > at('duck:false'), order.join(' → '));
  assert.equal(backend.last.stopped, true);
  assert.equal(sys.bgm.scene, 'map');
  assert.equal(sys.bgm.phase, 'silent', '音源なし（今回の Phase）');
});

/* ---------------------------------------------------------------------- */
/* train.js のフック（静的）・設定 UI の markup                                  */
/* ---------------------------------------------------------------------- */
test('train.js のフックは【Voice】の 8 行だけ（既存の行は変更なし）・FakeInterior と同じ順序', async () => {
  const t = readFileSync(root + 'js/interior/train.js', 'utf8');
  const lines = t.split('\n').filter((l) => l.includes('【Voice】'));
  assert.equal(lines.length, 8);
  assert.match(t, /_primaryAction\(\) \{\n {4}if \(this\.talk && this\.voice\?\.onRepeatKey\(this\.talk\.ch\)\) return;/);
  // 【Collection】字幕の表示と onTalkOpen の間に会話コレクションの記録（1 行）を挟む（旧：_showLine → is-on → onTalkOpen が連続）
  assert.match(t, /this\._showLine\(\);\n {4}this\.\$talk\.classList\.add\('is-on'\);\n {4}getDialogueCollection\(\)\?\.recordState\(ch\.schedule, this\.kind\);[^\n]*\n {4}this\.voice\?\.onTalkOpen\(ch\);/);
  assert.match(t, /_closeTalk\(\) \{\n {4}this\.talk = null;\n {4}this\.\$talk\?\.classList\.remove\('is-on'\);\n {4}if \(!this\._voiceKeep\) this\.voice\?\.onTalkClose\(\);/);
  assert.match(t, /this\._voiceKeep = true;[^\n]*\n {4}if \(this\.talk\?\.ch === c && !\(c\.moving && zone === c\.roomId\)\) this\._closeTalk\(\);\n {4}this\._voiceKeep = false;/);
  assert.match(t, /this\._updatePrompt\(\);\n {4}this\.voice\?\.tick\(\);/);
  // ship.js は TrainInterior を継承（フックを共有）・変更なし
  assert.match(readFileSync(root + 'js/interior/ship.js', 'utf8'), /class ShipInterior extends TrainInterior/);
});

test('設定 UI の markup：歯車は文字ラベルなし・aria-label="設定"、中央モーダル（×・BGM / ボイスの ON/OFF と 0〜100% のスライダー・% 表示）', async () => {
  const html = readFileSync(root + 'index.html', 'utf8');
  const gear = html.match(/<button[^>]*id="audio-gear"[^>]*>([\s\S]*?)<\/button>/);
  assert.ok(gear);
  assert.match(gear[0], /aria-label="設定"/);
  assert.equal(gear[1].replace(/<svg[\s\S]*?<\/svg>/, '').trim(), '', '記号（SVG）だけ');
  assert.match(html, /id="audio-settings" role="dialog" aria-modal="true"/);
  assert.match(html, /class="aset__close" data-act="close" aria-label="閉じる"/);
  for (const [sw, vol, pct] of [['bgmEnabled', 'bgmVolume', '20%'], ['voiceEnabled', 'voiceVolume', '100%']]) { // 【UX】初期表示 20%
    assert.match(html, new RegExp(`role="switch" aria-checked="true" data-aset="${sw}"`));
    assert.match(html, new RegExp(`type="range" class="aset__range" min="0" max="100" step="1" value="\\d+" data-aset="${vol}"`));
    assert.match(html, new RegExp(`data-aset-out="${vol}">${pct}<`));
  }
  // 歯車の位置は画面（MAP / 車内 / 船内）で変わらない：is-interior・data-vehicle での上書きが無い
  const css = readFileSync(root + 'css/audio.css', 'utf8');
  assert.doesNotMatch(css, /is-interior[^{]*audio-gear|data-vehicle[^{]*audio-gear/);
  assert.match(css, /\.audio-gear \{\n {2}position: absolute; z-index: 25;/);
  assert.match(css, /\.aset \{\n {2}position: absolute; inset: 0; z-index: 40;/);
  assert.equal(roomOfZone('room1b'), 'room1');
  assert.equal(roomOfZone('vrbalc'), 'vrbalc');
});
