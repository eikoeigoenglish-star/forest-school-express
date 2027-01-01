// 【Collection】列車・船の会話の共通化・再収録 4 本・会話 ID 台帳・DIALOGUE COLLECTION（取得履歴）・TIME SETTINGS（生活時間の固定）
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { VoiceCatalog } from '../js/audio/voicecatalog.js';
import { getResidentState, getAllResidentStates, getRoomState, RESIDENT_IDS, RESIDENT_INFO } from '../js/residentschedule.js';
import { resolvePlacement } from '../js/interior/residentplacement.js';
import { MOVEMENT_LOCATIONS } from '../js/interior/residentmovement.js';
import { DialogueRegistry, CollectionStore, DialogueCollection, rate, COLLECTION_STORAGE_KEY, DIALOGUE_REGISTRY_URL, initDialogueCollection } from '../js/collection/dialoguecollection.js';
import { TimeControl } from '../js/timecontrol.js';
import { getScheduleTime, setScheduleTimeOverride, createScheduleClock } from '../js/scheduleclock.js';
import { deriveJourney, prelaunchResidentState } from '../js/journeystate.js';
import { newYearResidentState, getCalendarMode } from '../js/calendarmode.js';
import { PORTAL_MENU } from '../js/portal/portalconfig.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (f) => readFileSync(root + f, 'utf8');
const sha = (p) => createHash('sha256').update(readFileSync(root + p)).digest('hex');
const manifest = JSON.parse(read('audio/voice_manifest.json'));
const cat = new VoiceCatalog(manifest);
const REG_JSON = JSON.parse(read('data/dialogue/dialogue_registry.json'));
const REG = new DialogueRegistry(REG_JSON);
const VEH = ['train', 'ship'];

/** 9 人 × 1440 分で、その乗り物で取得できる会話 ID の集合 */
function reachable(v) {
  const ids = new Set();
  const missing = [];
  for (let m = 0; m < 1440; m++) {
    for (const s of getAllResidentStates(m, v)) {
      if (s.sleeping) continue;
      const id = REG.resolve(s, v);
      if (id) ids.add(id);
      else missing.push(`${v} ${s.residentId} ${s.span}`);
    }
  }
  return { ids, missing };
}

/** fake localStorage */
class MemStorage {
  constructor(init = {}) {
    this.m = new Map(Object.entries(init));
    this.failSet = false;
  }
  getItem(k) {
    return this.m.has(k) ? this.m.get(k) : null;
  }
  setItem(k, v) {
    if (this.failSet) throw new Error('QuotaExceededError');
    this.m.set(k, String(v));
  }
}

/* ---------------------------------------------------------------------- */
/* 会話の共通化                                                             */
/* ---------------------------------------------------------------------- */
test('共通化：9 人 × 1440 分の全件検査で、列車と船の取得できる会話 ID の集合が完全に一致（365 件 = 台帳の active）。セリフのある区間はすべて台帳にある', () => {
  const t = reachable('train');
  const s = reachable('ship');
  assert.deepEqual(t.missing, []);
  assert.deepEqual(s.missing, []);
  assert.deepEqual([...t.ids].sort(), [...s.ids].sort());
  assert.deepEqual([...t.ids].sort(), REG.active.map((d) => d.id).sort());
  // 【UATFix4】A の起床 06:15：A の旧 05:00 / 05:30 の会話（fse.a.002・fse.a.003）は 06:15–06:30・08:15–08:30 へ移した → 365 件のまま
  assert.equal(REG.active.length, 409); // 【Dormy3】+ A の 3 件（旧：406） // 【Lunch】+ リンさん・C・S の 6 件（旧：400） // 【Talk400】+ Sy・A・Y の 7 件（旧：393） // 【Banter】+ 掛け合い 16 件（旧：377） // 【Nap】+ 昼寝の前の 4 件（C・S・H・D）（旧：373） // 【Scouter】+ 09:15 の C・S、09:45 のリンさん・C・S の 5 件（旧：368） // 【AromaNight】+ M 16:00 の新しい会話 1 件（旧：367） // 【PonyWalk】+ D の散歩の新しいセリフ 2 件（旧：365）
  const per = Object.fromEntries(RESIDENT_IDS.map((c) => [c, REG.active.filter((d) => d.character === c).length]));
  assert.deepEqual(per, { rin: 47, monkey: 47, squirrel: 46, duck: 44, dog: 44, cat: 46, pony: 48, tiger: 43, rabbit: 44 }); // 【Dormy3】A + 3（旧：43） // 【Lunch】リンさん・C・S + 2 ずつ（旧：45・45・44） // 【Talk400】Y + 2・A + 2・Sy + 3（旧：42・41・40） // 【Banter】C + 1・S + 1・H + 3・Y + 1・A + 1・D + 5・M + 4（旧：44・43・41・41・40・43・40） // 【Nap】C・S・H・D + 1（旧：monkey 43・squirrel 42・duck 40・pony 42） // 【AromaNight】M + 1（旧：39） // 【PonyWalk】D + 2（旧：pony 40） // 【Scouter】リンさん +1・C +2・S +2（旧：rin 44・monkey 41・squirrel 40）
  // 同じ会話は列車・船で同じ時間帯・同じ音声
  for (const d of REG.active) {
    const tr = d.usages.filter((u) => u.vehicle === 'train');
    const sh = d.usages.filter((u) => u.vehicle === 'ship');
    assert.deepEqual(tr.map((u) => [u.start, u.end]), sh.map((u) => [u.start, u.end]), d.id);
    assert.equal(cat.resolve(getResidentState(d.character, tr[0].start, 'train'), 'train'), d.voiceId);
    assert.equal(cat.resolve(getResidentState(d.character, sh[0].start, 'ship'), 'ship'), d.voiceId);
  }
});

test('共通化：指定の 7 件（C 11:00・S 16:00・A 6:00・M 10:00・S 5:00 台・A 5:00 台・M 5:00–7:00）。直前の行の延長は戻した', () => {
  const at = (id, t, v) => getResidentState(id, t, v);
  for (const v of VEH) {
    const walk = v === 'train' ? 'Corridor' : 'Aft Observation Deck';
    assert.deepEqual([at('monkey', 660, v).location, cat.resolve(at('monkey', 660, v), v)], [walk, '02_monkey_normal_04']);
    assert.deepEqual([at('squirrel', 960, v).location, at('squirrel', 960, v).startMinutes, cat.resolve(at('squirrel', 960, v), v)], ['Room2', 960, '03_squirrel_normal_08']);
    assert.equal(at('squirrel', 930, v).endMinutes, 960, 'S 15:30 の散歩は 16:00 まで');
    // 【UATFix4】A の起床は 06:15：「朝は静かでいいわね」は 06:30–06:45 の散歩（旧：at('cat', 360) が散歩・06_cat_normal_02）。
    //   05:00–06:15 は自分の部屋で睡眠・06:15–06:30 は Room3 の「朝って…」（旧：330 は Room3 の会話で 360 まで）
    assert.deepEqual([at('cat', 390, v).location, cat.resolve(at('cat', 390, v), v)], [walk, '06_cat_normal_02']);
    assert.deepEqual([at('cat', 330, v).location, at('cat', 330, v).sleeping, at('cat', 330, v).endMinutes], ['Room3', true, 375]);
    assert.deepEqual([at('cat', 375, v).location, at('cat', 375, v).endMinutes, cat.resolve(at('cat', 375, v), v)], ['Room3', 390, '06_cat_normal_01']);
    assert.equal(at('cat', 300, v).location, 'Room3');
    assert.deepEqual([at('rabbit', 600, v).location, cat.resolve(at('rabbit', 600, v), v)], [walk, '09_rabbit_normal_04']);
    assert.deepEqual([at('rabbit', 570, v).location, at('rabbit', 570, v).endMinutes], ['View Room', 585]); // 【Banter】M 09:30 は 09:45 まで（旧：600）
    for (const m of [300, 330, 360, 390]) assert.equal(at('rabbit', m, v).location, 'Room3');
    for (const m of [300, 330]) assert.equal(at('squirrel', m, v).location, walk);
  }
  // C の船の「甲板」版は通常会話から外す（ファイルは残す）
  assert.deepEqual(manifest['02_monkey_normal_09'].usages, []);
  assert.ok(existsSync(root + 'audio/' + manifest['02_monkey_normal_09'].file));
});

test('共通化：取得不能な会話なし（全区間で置き場所が決まり、話す住人の部屋は Lock されない）。Corridor / Aft で同時に歩くのは 1 人まで（列車・船）', () => {
  for (const v of VEH) {
    for (let m = 0; m < 1440; m++) {
      for (const s of getAllResidentStates(m, v)) {
        if (s.sleeping) continue;
        assert.ok(resolvePlacement(v, s.residentId, s.location, s).ok, `${v} ${s.residentId} ${m}`);
        const room = getRoomState(s.location, m, v);
        if (room) assert.equal(room.locked, false, `${v} ${s.location} ${m}`);
      }
      const inZone = getAllResidentStates(m, v).filter((s) => s.location === MOVEMENT_LOCATIONS[v]);
      assert.ok(inZone.length <= 1, `${v} ${m} ${inZone.map((s) => s.code)}`);
    }
  }
});

/* ---------------------------------------------------------------------- */
/* 再収録 4 本                                                              */
/* ---------------------------------------------------------------------- */
const RERECORD = {
  Rin_0700_u008: ['rin', 420, 450, 'さて、AIエージェントに今日は何をさせようかしら。', '0261bd116d1402ebe333935b524d68004caeb2f53c39560feecd1a048f55d7f5', '01_rin_normal_03'],
  D_1430_u275: ['pony', 885, 900, '淑女検定があったら、リンさんにも受けてもらいたいですね。どんな問題が出るんでしょうか。', 'c8a83412d004b63c459ca436772010970b5be3521a8285abc37636f8c532ed95', 'D_1430_r275'], // 【Nap】開始 14:45（旧：870）
  M_1330_u357: ['rabbit', 810, 840, 'Aさんは夜更かしが好きみたいですね。私は朝から体を動かす方が好きです。', 'ce49cdd40d0ba3fd06a51397420a5b80d8a7727cbf8d4859571b898d1e0b9437', 'M_1330_r357'],
  S_2000_u119: ['squirrel', 1200, 1230, 'リン師匠に使う英単語なら、demureよりincorrigibleの方がよさそうですね。Mさんにも教えてあげましょう。', 'f58c65c557e36b086ab39c198dc883d8ac5418e801f740b832dcbba6c236be3d', 'S_2000_r119'],
};
test('再収録 4 本（Rin 07:00・D 14:30・M 13:30・S 20:00）：受領ファイルのバイト列のまま・字幕・人物・時間帯・場所は前のまま（列車・船）・会話 ID は変わらない・旧音声は残す', () => {
  for (const [vid, [id, s0, e0, text, h, old]] of Object.entries(RERECORD)) {
    const e = manifest[vid];
    assert.equal(e.file, `voice/${vid.split('_')[0]}/${vid}.mp3`); // 【Slim】音声は人物ごとのフォルダ audio/voice/<人物>/、台帳は data/voice/ へ（2026-12-20）（旧：`voice/v5/${vid.split('_')[0]}/${vid}.mp3`）
    assert.equal(sha('audio/' + e.file), h, vid);
    assert.equal(e.sha256, h);
    assert.equal(e.audio_source, 'rerecord_collection');
    assert.equal(e.character_id, id);
    for (const v of VEH) {
      const s = getResidentState(id, s0, v);
      assert.deepEqual([s.startMinutes, s.endMinutes, s.dialogue], [s0, e0, text], `${v} ${vid}`);
      assert.equal(cat.resolve(s, v), vid);
      assert.doesNotMatch(s.dialogue, /\[(excited|chuckling|laughing)\]/);
    }
    assert.equal(manifest[old].superseded_by, vid);
    assert.ok(existsSync(root + 'audio/' + manifest[old].file), `${old} は残す`);
    const d = REG.active.find((x) => x.voiceId === vid);
    assert.ok(d.voices.includes(old), `${d.id}：旧音声から同じ会話 ID を引き継ぐ`);
  }
  assert.equal(REG.byId.get('fse.rin.007').voiceId, 'Rin_0700_u008');
  assert.equal(REG.byId.get('fse.s.033').voiceId, 'S_2000_u119');
  // リンさん 08:30「駅」は変えない
  assert.match(getResidentState('rin', 510, 'ship').dialogue, /降りる予定のない駅/);
});

/* ---------------------------------------------------------------------- */
/* 会話 ID 台帳                                                             */
/* ---------------------------------------------------------------------- */
test('会話 ID 台帳：ID は一意・形式 fse.<キャラ>.<3桁>・調査の Excel 案（seed）の ID をすべて含む・廃止 ID は再利用しない', () => {
  const ids = REG.all.map((d) => d.id);
  assert.equal(new Set(ids).size, ids.length);
  const CODE = { rin: 'rin', monkey: 'c', squirrel: 's', duck: 'h', dog: 'y', cat: 'a', pony: 'd', tiger: 'sy', rabbit: 'm' };
  for (const d of REG.all) assert.match(d.id, new RegExp(`^fse\\.${CODE[d.character]}\\.\\d{3}$`), d.id);
  const seed = read('data/dialogue/dialogue_id_seed.csv').trim().split('\n').slice(1).map((l) => l.split(',')[0]);
  assert.equal(seed.length, 366);
  for (const id of seed) assert.ok(REG.byId.has(id), id);
  const retired = REG.all.filter((d) => d.status === 'retired');
  assert.deepEqual(retired.map((d) => d.id), ['fse.c.016']);
  assert.deepEqual(retired[0].voices, ['02_monkey_normal_09']);
  // active の音声は 1 会話 1 本・manifest の通常音声で区間（usages）が一致
  const voices = new Set();
  for (const d of REG.active) {
    assert.ok(!voices.has(d.voiceId), d.voiceId);
    voices.add(d.voiceId);
    const e = manifest[d.voiceId];
    assert.equal(e.scene_type, 'normal');
    assert.equal(e.character_id, d.character);
    assert.equal(d.text, e.display_dialogue);
    assert.deepEqual(d.usages.map((u) => `${u.vehicle}|${u.start}|${u.end}|${u.location}`).sort(), e.usages.map((u) => `${u.vehicle}|${u.start}|${u.end}|${u.location}`).sort());
  }
  // 参照される通常音声はすべてどれかの会話
  const used = Object.entries(manifest).filter(([, e]) => e.scene_type === 'normal' && e.usages.length).map(([k]) => k);
  assert.deepEqual(used.filter((k) => !voices.has(k)), []);
  assert.equal(DIALOGUE_REGISTRY_URL, './data/dialogue/dialogue_registry.json');
});

/* ---------------------------------------------------------------------- */
/* DIALOGUE COLLECTION                                                     */
/* ---------------------------------------------------------------------- */
test('取得：初期 0 件・通常会話を開くと取得済み・何回聞いても 1 件・列車で聞いた会話は船でも取得済み（同じ ID）', () => {
  const store = new CollectionStore({ storage: new MemStorage() });
  const C = new DialogueCollection({ registry: REG, store, now: () => new Date('2027-01-05T03:00:00Z') });
  assert.deepEqual([C.summary().got, C.summary().total, C.summary().rate], [0, 409, 0]); // 【Dormy3】+ 3 件（旧：406） // 【Lunch】+ 6 件（旧：400） // 【Talk400】+ 7 件（旧：393） // 【Banter】+ 掛け合い 16 件（旧：377） // 【Nap】+ 昼寝の前の 4 件（C・S・H・D）（旧：373） // 【Scouter】+ 09:15 の C・S、09:45 のリンさん・C・S の 5 件（旧：368） // 【AromaNight】+ M 16:00 の新しい会話 1 件（旧：367） // 【PonyWalk】+ D の散歩の新しいセリフ 2 件（旧：365）
  const s = getResidentState('rin', 615, 'train');
  const r1 = C.recordState(s, 'train');
  assert.ok(r1.isNew);
  assert.equal(r1.id, REG.byId.get(r1.id).id);
  assert.equal(C.recordState(s, 'train').isNew, false);
  assert.equal(C.recordState(getResidentState('rin', 620, 'train'), 'train').isNew, false);
  const shipState = getResidentState('rin', 615, 'ship');
  assert.equal(C.recordState(shipState, 'ship').id, r1.id);
  assert.equal(C.recordState(shipState, 'ship').isNew, false);
  assert.equal(C.summary().got, 1);
  assert.equal(C.summary().characters.find((p) => p.character === 'rin').got, 1);
  assert.equal(C.heardAt(r1.id), '2027-01-05T03:00:00.000Z', '取得日時は実時間');
});

test('取得しない：睡眠中・出発前（PRELAUNCH）・元日・セリフの無い state・台帳に無い区間', () => {
  const C = new DialogueCollection({ registry: REG, store: new CollectionStore({ storage: new MemStorage() }) });
  assert.equal(C.recordState(getResidentState('rin', 120, 'train'), 'train'), null, '睡眠中');
  for (const id of RESIDENT_IDS) {
    assert.equal(C.recordState(prelaunchResidentState('train', RESIDENT_INFO[id]), 'train'), null, `prelaunch ${id}`);
    assert.equal(C.recordState(newYearResidentState('train', RESIDENT_INFO[id]), 'train'), null, `newyear ${id}`);
  }
  assert.equal(C.recordState(null), null);
  assert.equal(C.recordState({ ...getResidentState('rin', 615, 'train'), startMinutes: 601 }, 'train'), null, '台帳に無い区間');
  assert.equal(C.summary().got, 0);
});

test('保存：localStorage（forestSchoolExpress.dialogueCollection.v1）に会話 ID と初回取得日時。再読み込み後も維持。壊れたデータ・保存の失敗・localStorage なしでも動く', () => {
  assert.equal(COLLECTION_STORAGE_KEY, 'forestSchoolExpress.dialogueCollection.v1');
  const st = new MemStorage();
  const a = new CollectionStore({ storage: st });
  assert.equal(a.record('fse.rin.001', new Date('2027-01-02T00:00:00Z')), true);
  assert.deepEqual(JSON.parse(st.getItem(COLLECTION_STORAGE_KEY)), { version: 1, heard: { 'fse.rin.001': '2027-01-02T00:00:00.000Z' } });
  const b = new CollectionStore({ storage: st }); // 再読み込み
  assert.ok(b.has('fse.rin.001'));
  // 壊れたデータ：例外を出さず空の履歴で続ける（元のデータは .corrupt へ退避）
  for (const bad of ['{broken', '[]', '{"heard":5}', 'null']) {
    const s = new MemStorage({ [COLLECTION_STORAGE_KEY]: bad });
    const c = new CollectionStore({ storage: s });
    assert.deepEqual(c.heard, {}, bad);
    if (bad !== 'null') assert.equal(s.getItem(`${COLLECTION_STORAGE_KEY}.corrupt`), bad);
  }
  // 保存の失敗・localStorage なし
  const f = new MemStorage();
  f.failSet = true;
  const d = new CollectionStore({ storage: f });
  assert.equal(d.record('fse.c.001'), true);
  assert.ok(d.has('fse.c.001') && d.saveError);
  const n = new CollectionStore({ storage: null });
  assert.equal(n.record('fse.c.001'), true);
  // 読み込み自体で例外を出す storage
  const throwing = { getItem() { throw new Error('SecurityError'); }, setItem() { throw new Error('SecurityError'); } };
  assert.doesNotThrow(() => new CollectionStore({ storage: throwing }).record('fse.s.001'));
});

test('分母は台帳から：新しい会話を足すと取得済みはそのまま分母が増える。100% の後に会話が増えると達成率は下がる（称号・最高記録は持たない）', () => {
  const mk = (extra = []) => new DialogueRegistry({ characters: ['rin', 'monkey'], dialogues: [
    { id: 'fse.rin.001', character: 'rin', status: 'active', usages: [{ vehicle: 'train', start: 0, end: 60, location: 'Room1' }] },
    { id: 'fse.c.001', character: 'monkey', status: 'active', usages: [{ vehicle: 'train', start: 0, end: 60, location: 'Room2' }] },
    { id: 'fse.c.002', character: 'monkey', status: 'retired', usages: [] },
    ...extra,
  ] });
  const st = new MemStorage();
  const C1 = new DialogueCollection({ registry: mk(), store: new CollectionStore({ storage: st }) });
  C1.store.record('fse.rin.001');
  C1.store.record('fse.c.001');
  C1.store.record('fse.c.002'); // 廃止された ID（集計に入れない・消さない）
  assert.deepEqual([C1.summary().got, C1.summary().total, C1.summary().rate], [2, 2, 100]);
  const C2 = new DialogueCollection({ registry: mk([{ id: 'fse.c.003', character: 'monkey', status: 'active', usages: [{ vehicle: 'train', start: 60, end: 75, location: 'Room2' }] }]), store: new CollectionStore({ storage: st }) });
  const s = C2.summary();
  assert.deepEqual([s.got, s.total, s.rate], [2, 3, 66.6]);
  assert.deepEqual(s.characters.map((p) => [p.character, p.got, p.total, p.rate]), [['rin', 1, 1, 100], ['monkey', 1, 2, 50]]);
  assert.ok(C2.store.has('fse.c.002'), '廃止 ID の履歴も残す');
  assert.equal(rate(1, 3), 33.3);
  assert.equal(rate(364, 365), 99.7, '小数第 1 位（切り捨て：取りきるまで 100.0% にならない）');
  assert.equal(rate(0, 0), 0);
  assert.doesNotMatch(read('js/collection/dialoguecollection.js') + read('js/portal/portal.js'), /\b365\b|\b44\b \/|trophy|トロフィー|称号/i, '件数・称号をハードコードしない');
});

test('台帳の読み込みに失敗してもアプリは止まらない（コレクションが使えないだけ）', async () => {
  const warn = console.warn;
  console.warn = () => {};
  try {
    const c = await initDialogueCollection({ fetchFn: async () => ({ ok: false, status: 404 }) });
    assert.equal(c, null);
  } finally {
    console.warn = warn;
  }
});

/* ---------------------------------------------------------------------- */
/* TIME SETTINGS                                                           */
/* ---------------------------------------------------------------------- */
test('TIME SETTINGS：00:00・23:59 を含む任意の時刻（1 分単位）を設定して固定、実時間に戻せる。不正な値は受け付けない', () => {
  let now = Date.UTC(2027, 0, 5, 15, 7); // JST 00:07
  const clock = createScheduleClock({ search: '', now: () => now });
  const calls = [];
  const tc = new TimeControl({ now: () => now, clock: { getScheduleTime: clock.getScheduleTime, setScheduleTimeOverride: clock.setOverride }, onChange: (t) => calls.push(t) });
  assert.deepEqual([tc.status().real, tc.status().current, tc.status().set], ['00:07', '00:07', false]);
  for (const [v, label] of [[0, '00:00'], [1439, '23:59'], ['1015', '10:15'], [{ hour: 3, minute: 45 }, '03:45']]) {
    assert.equal(tc.set(v), true, String(v));
    assert.equal(tc.status().current, label);
    assert.equal(tc.status().set, true);
  }
  for (const bad of [1440, -1, 1.5, '2400', '2360', 'abc', { hour: 24, minute: 0 }, { hour: 1, minute: 60 }, null]) assert.equal(tc.set(bad), false, JSON.stringify(bad));
  assert.equal(tc.status().current, '03:45', '不正な値では変えない');
  now += 3 * 3600 * 1000; // 実時間が進んでも固定
  assert.equal(tc.status().current, '03:45');
  assert.equal(tc.status().real, '03:07');
  tc.reset();
  assert.deepEqual([tc.status().current, tc.status().set], ['03:07', false]);
  assert.ok(calls.length >= 5, 'onChange（車内の引き直し）');
});

test('TIME SETTINGS：生活時間だけを変える（日付・旅程・カレンダー判定は schedule clock を見ない）。共有の schedule clock は再読み込みで実時間（URL・localStorage に保存しない）', () => {
  for (const f of ['js/journeystate.js', 'js/calendarmode.js', 'js/progress.js', 'js/timeofday.js', 'js/interior/data/dohentai.js', 'js/collection/dialoguecollection.js']) assert.doesNotMatch(read(f), /scheduleclock|getScheduleTime/, f);
  const j0 = JSON.stringify(deriveJourney({ date: '2027-01-01', distance: 100 }));
  const c0 = getCalendarMode({ date: '2027-01-01' });
  const tc = new TimeControl();
  tc.set(1500 % 1440);
  assert.equal(getScheduleTime().label, '01:00');
  assert.equal(JSON.stringify(deriveJourney({ date: '2027-01-01', distance: 100 })), j0);
  assert.deepEqual(getCalendarMode({ date: '2027-01-01' }), c0);
  tc.reset();
  assert.equal(getScheduleTime().overridden, false);
  setScheduleTimeOverride(null);
  const src = read('js/timecontrol.js').replace(/\/\*\*[\s\S]*?\*\//g, ''); // コメントを除いたコード
  assert.doesNotMatch(src, /localStorage|history\.|location\.search/);
  // main.js：適用したら車内を同じ分で引き直す・設定中だけ HUD に小さな表示
  const main = read('js/main.js');
  assert.match(main, /new TimeControl\(\{\n {2}onChange: \(t\) => \{\n {4}if \(boarding\.inRoom\) boarding\.room\?\.refreshSchedule\?\.\(\);/);
  assert.match(read('index.html'), /data-room1="timeset" role="status"[^>]*hidden>⏱ 時刻設定中/);
  assert.match(read('js/interior/hologram.js'), /if \(getScheduleTime\(\)\.overridden\) \{[^\n]*\n {6}g\.font = this\._font\(700, 12\);\n {6}g\.fillStyle = AQUA;\n {6}g\.fillText\('時刻設定中'/);
});

/* ---------------------------------------------------------------------- */
/* メニュー・フック                                                         */
/* ---------------------------------------------------------------------- */
test('メニュー：旅人ラジオ → DIALOGUE COLLECTION → ゲーム（TIME SETTINGS は最後）。会話の記録は _openTalk の 1 行（列車・船で共通）', () => {
  const ids = PORTAL_MENU.map((m) => m.id);
  assert.deepEqual(ids.slice(ids.indexOf('radio'), ids.indexOf('radio') + 3), ['radio', 'collection', 'game']);
  assert.equal(ids.at(-1), 'time');
  assert.equal(PORTAL_MENU.find((m) => m.id === 'collection').title, 'DIALOGUE COLLECTION');
  assert.equal(PORTAL_MENU.find((m) => m.id === 'time').title, 'TIME SETTINGS');
  const train = read('js/interior/train.js');
  assert.match(train, /_openTalk\(ch\) \{\n {4}this\.talk = \{ ch, i: 0 \};\n {4}this\._faceTo\(ch\.seat\.x, ch\.seat\.z\);\n {4}this\.yawOffset = 0;\n {4}this\._showLine\(\);\n {4}this\.\$talk\.classList\.add\('is-on'\);\n {4}getDialogueCollection\(\)\?\.recordState\(ch\.schedule, this\.kind\);/);
  assert.match(read('js/interior/ship.js'), /class ShipInterior extends TrainInterior/);
  // 未取得の会話は字幕を出さない（時間帯だけ）・取得済みは字幕と再生ボタン
  const portal = read('js/portal/portal.js');
  assert.match(portal, /return at\n {12}\? `<li class="dlg is-got"[\s\S]*?\$\{esc\(d\.text\)\}[\s\S]*?: `<li class="dlg is-locked"(?:(?!d\.text)[\s\S])*?<\/li>`;/);
  // 再生は既存の会話ボイスのチャンネル（同時 1 本・音量 / ON・OFF の設定どおり）
  assert.match(portal, /sys\.player\.play\(voiceId, \{ charId, owner: this \}\);/);
  assert.match(portal, /if \(!sys\.settings\?\.voiceEnabled\) return say\(/);
});
