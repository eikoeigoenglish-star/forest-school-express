// 【Voice】フルボイス：voice manifest（99/99）と、会話の state → voiceId の紐付け（manifest の voiceId / usages だけ。テキスト比較なし）
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { VoiceCatalog, VOICE_MANIFEST_URL } from '../js/audio/voicecatalog.js';
import { VOICE_PERSON_DIR } from './fixtures/slim/paths.mjs'; // 【Slim】character_id → 人物フォルダ
import { getResidentState, RESIDENT_IDS, RESIDENT_INFO, VEHICLE_TYPES } from '../js/residentschedule.js';
import { prelaunchResidentState, PRELAUNCH_ROOMS } from '../js/journeystate.js';
import { newYearResidentState } from '../js/calendarmode.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const MANIFEST_PATH = root + 'audio/voice_manifest.json';
const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
const cat = new VoiceCatalog(manifest, { baseUrl: 'http://x/audio/voice_manifest.json' });
const CHAR_NUM = { rin: '01', monkey: '02', squirrel: '03', duck: '04', dog: '05', cat: '06', pony: '07', tiger: '08', rabbit: '09' };
const FILE_NAME = { rin: 'rin', monkey: 'monkey', squirrel: 'squirrel', duck: 'duck', dog: 'dog', cat: 'cat', pony: 'foal', tiger: 'tiger', rabbit: 'rabbit' };

// 【FullVoiceV5】manifest は既存 99 本 + v5 の新規 279 本 = 378 本。既存 99 本（voice/<id>.mp3）は従来どおりの名前・場所・sha256 で残す。
//   新規は voice/v5/<人物>/<指定ファイル名>（voiceId = 指定ファイル名の拡張子なし）
const LEGACY = Object.keys(manifest).filter((k) => /^\d\d_/.test(k));
test('99/99：voiceId は 99 個・重複なし・欠けなし・全ファイル参照可能（sha256 も manifest と一致）', () => {
  const ids = Object.keys(manifest);
  assert.equal(LEGACY.length, 99);
  assert.equal(ids.length, 378 + 29 + 2 + 3 + 4 + 1 + 1 + 1 + 27 + 1 /* 【SyBlue】+ Sy 17:00 の再収録 1 本 */ + 2 /* 【PonyWalk】+ D の散歩 2 本 */ + 3 /* 【AromaNight】+ M 1 本・22:15 の差し替え 2 本 */ + 9 /* 【Osoji】+ 大掃除 9 本（旧：この項なし） */ + 3 /* 【Dormy3】A の会話 3 本（旧：この項なし） */ + 4 /* 【Swap4】差し替えの新しい音声 4 本（旧音声も残す）（旧：この項なし） */ + 6 /* 【Lunch】昼食イベントの会話 6 本（旧：この項なし） */ + 7 /* 【Talk400】新しい会話 7 本（旧：この項なし） */ + 16 /* 【Banter】掛け合い 16 本（旧：この項なし） */ + 4 /* 【Nap】昼寝の前の 4 本（旧：この項なし） */ + 5 /* 【Scouter】+ 09:15・09:45 の新しい音声 5 本（旧：この項なし） */); // 【YearEnd】+ 年末の限定会話 27 本（旧：378 + 29 + 2 + 3 + 4 + 1 + 1 + 1） // 【Final:voice】+ C 20:30 の差し替え 1 本（旧：378 + 29 + 2 + 3 + 4 + 1 + 1）。 【DemureBreaker】+ リンさん 21:00 の再収録 1 本（旧：378 + 29 + 2 + 3 + 4 + 1）。 【UATFix4】+ M 05:30 の再収録 1 本（旧：378 + 29 + 2 + 3 + 4）。 【Collection】+ 4 本（旧：378 + 29 + 2 + 3）。 【FullVoiceV5】旧：99。【UATFix】再収録 29 本を追加（旧：378）。【UATFix2】+ 2 本（旧：378 + 29）。【UATFix3】+ 3 本（旧：378 + 29 + 2）
  assert.equal(new Set(ids).size, 378 + 29 + 2 + 3 + 4 + 1 + 1 + 1 + 27 + 1 /* 【SyBlue】+ Sy 17:00 の再収録 1 本 */ + 2 /* 【PonyWalk】+ D の散歩 2 本 */ + 3 /* 【AromaNight】+ M 1 本・22:15 の差し替え 2 本 */ + 9 /* 【Osoji】+ 大掃除 9 本（旧：この項なし） */ + 3 /* 【Dormy3】A の会話 3 本（旧：この項なし） */ + 4 /* 【Swap4】差し替えの新しい音声 4 本（旧音声も残す）（旧：この項なし） */ + 6 /* 【Lunch】昼食イベントの会話 6 本（旧：この項なし） */ + 7 /* 【Talk400】新しい会話 7 本（旧：この項なし） */ + 16 /* 【Banter】掛け合い 16 本（旧：この項なし） */ + 4 /* 【Nap】昼寝の前の 4 本（旧：この項なし） */ + 5 /* 【Scouter】+ 09:15・09:45 の新しい音声 5 本（旧：この項なし） */); // 【YearEnd】+ 年末の限定会話 27 本（旧：378 + 29 + 2 + 3 + 4 + 1 + 1 + 1） // 【Final:voice】+ C 20:30 の差し替え 1 本（旧：378 + 29 + 2 + 3 + 4 + 1 + 1）。 【DemureBreaker】旧：378 + 29 + 2 + 3 + 4 + 1。 【UATFix4】旧：378 + 29 + 2 + 3 + 4。 【Collection】旧：378 + 29 + 2 + 3。 【UATFix】旧：378。【UATFix2】旧：378 + 29。【UATFix3】旧：378 + 29 + 2
  assert.equal(cat.size, 378 + 29 + 2 + 3 + 4 + 1 + 1 + 1 + 27 + 1 /* 【SyBlue】+ Sy 17:00 の再収録 1 本 */ + 2 /* 【PonyWalk】+ D の散歩 2 本 */ + 3 /* 【AromaNight】+ M 1 本・22:15 の差し替え 2 本 */ + 9 /* 【Osoji】+ 大掃除 9 本（旧：この項なし） */ + 3 /* 【Dormy3】A の会話 3 本（旧：この項なし） */ + 4 /* 【Swap4】差し替えの新しい音声 4 本（旧音声も残す）（旧：この項なし） */ + 6 /* 【Lunch】昼食イベントの会話 6 本（旧：この項なし） */ + 7 /* 【Talk400】新しい会話 7 本（旧：この項なし） */ + 16 /* 【Banter】掛け合い 16 本（旧：この項なし） */ + 4 /* 【Nap】昼寝の前の 4 本（旧：この項なし） */ + 5 /* 【Scouter】+ 09:15・09:45 の新しい音声 5 本（旧：この項なし） */); // 【YearEnd】+ 年末の限定会話 27 本（旧：378 + 29 + 2 + 3 + 4 + 1 + 1 + 1） // 【Final:voice】+ C 20:30 の差し替え 1 本（旧：378 + 29 + 2 + 3 + 4 + 1 + 1）。 【DemureBreaker】旧：378 + 29 + 2 + 3 + 4 + 1。 【UATFix4】旧：378 + 29 + 2 + 3 + 4。 【Collection】旧：378 + 29 + 2 + 3。 【UATFix】旧：378。【UATFix2】旧：378 + 29。【UATFix3】旧：378 + 29 + 2
  assert.deepEqual(cat.errors, []);
  const files = new Set();
  const v5files = new Set();
  for (const [id, e] of Object.entries(manifest)) {
    if (!LEGACY.includes(id)) {
      // 【FullVoiceV5】新規 279 本
      assert.match(e.file, new RegExp(`^voice/(Rin|C|S|H|Y|A|D|Sy|M)/${id}\\.mp3$`), id); // 【Slim】人物ごとのフォルダ（旧：^voice/v5/(…)/）
      assert.equal(e.file.split('/')[1], VOICE_PERSON_DIR[e.character_id], id); // 【Slim】人物とフォルダが一致
      const p = root + 'audio/' + e.file;
      assert.ok(existsSync(p) && statSync(p).size > 1000, id);
      assert.equal(createHash('sha256').update(readFileSync(p)).digest('hex'), e.sha256, id);
      v5files.add(e.file);
      continue;
    }
    assert.equal(e.file, `voice/${VOICE_PERSON_DIR[e.character_id]}/${id}.mp3`, id); // 【Slim】人物ごとのフォルダへ移動（ファイル名は同じ）（旧：`voice/${id}.mp3`）
    const p = root + 'audio/' + e.file;
    assert.ok(existsSync(p), `missing ${p}`);
    assert.ok(statSync(p).size > 1000, id);
    assert.equal(createHash('sha256').update(readFileSync(p)).digest('hex'), e.sha256, id);
    files.add(e.file);
  }
  // audio/voice にある MP3 は manifest のものだけ（余分も欠けもない）
  // 【Slim】audio/voice/<人物>/ に最初の 99 本と v5 以降が同居（旧：audio/voice 直下 = 99 本・audio/voice/v5 = v5 以降）。ディスクの MP3 = manifest の全ファイル（余分も欠けもない）・フォルダの外に MP3 なし
  const allDisk = readdirSync(root + 'audio/voice', { recursive: true }).map((f) => String(f).replace(/\\/g, '/')).filter((f) => f.endsWith('.mp3')).map((f) => `voice/${f}`).sort();
  assert.ok(allDisk.every((f) => /^voice\/(Rin|C|S|H|Y|A|D|Sy|M)\/[^/]+\.mp3$/.test(f)));
  assert.deepEqual(allDisk, [...files, ...v5files].sort());
  const onDisk = allDisk.filter((f) => /^\d\d_/.test(f.split('/').pop()));
  assert.deepEqual(onDisk, [...files].sort());
  assert.equal(files.size, 99); // 【FullVoiceV5】既存 99 本はそのまま
  const v5Disk = allDisk.filter((f) => !/^\d\d_/.test(f.split('/').pop())); // 【Slim】（旧：readdirSync(root + 'audio/voice/v5', …)）
  assert.deepEqual(v5Disk, [...v5files].sort());
  assert.equal(v5files.size, 279 + 29 + 2 + 3 + 4 + 1 + 1 + 1 + 27 + 1 /* 【SyBlue】+ Sy 17:00 の再収録 1 本 */ + 2 /* 【PonyWalk】+ D の散歩 2 本 */ + 3 /* 【AromaNight】+ M 1 本・22:15 の差し替え 2 本 */ + 9 /* 【Osoji】+ 大掃除 9 本（旧：この項なし） */ + 3 /* 【Dormy3】A の会話 3 本（旧：この項なし） */ + 4 /* 【Swap4】差し替えの新しい音声 4 本（旧音声も残す）（旧：この項なし） */ + 6 /* 【Lunch】昼食イベントの会話 6 本（旧：この項なし） */ + 7 /* 【Talk400】新しい会話 7 本（旧：この項なし） */ + 16 /* 【Banter】掛け合い 16 本（旧：この項なし） */ + 4 /* 【Nap】昼寝の前の 4 本（旧：この項なし） */ + 5 /* 【Scouter】+ 新しい音声 5 本（旧：この項なし） */); // 【YearEnd】+ 27（旧：279 + 29 + 2 + 3 + 4 + 1 + 1 + 1） // 【Final:voice】+ C_2030_u079（旧：279 + 29 + 2 + 3 + 4 + 1 + 1）。【DemureBreaker】+ Rin_2100_u038（旧：279 + 29 + 2 + 3 + 4 + 1）。【UATFix4】+ M_0530_u341（旧：279 + 29 + 2 + 3 + 4）。 【Collection】+ 4 本（旧：279 + 29 + 2 + 3）。 【UATFix】再収録 29 本（voice/v5/<人物>/<人物>_<HHMM>_u<行>.mp3）を追加（旧：279）。【UATFix2】+ 2 本（旧：279 + 29）。【UATFix3】+ 3 本（旧：279 + 29 + 2）
  // URL は manifest の場所から解決（index.html からの相対）
  assert.equal(VOICE_MANIFEST_URL, './audio/voice_manifest.json');
  assert.equal(cat.urlFor('01_rin_normal_01'), 'http://x/audio/voice/Rin/01_rin_normal_01.mp3'); // 【Slim】（旧：'http://x/audio/voice/01_rin_normal_01.mp3'）
});

test('場面の内訳：通常 81・出発前（prelaunch）9・元日（newyear）9。9 人それぞれに prelaunch と newyear が 1 本ずつ', () => {
  const by = (t) => Object.values(manifest).filter((e) => e.scene_type === t);
  assert.equal(by('normal').length, 81 + 279 + 29 + 2 + 3 + 4 + 1 + 1 + 1 + 1 /* 【SyBlue】+ Sy 17:00 の再収録 1 本 */ + 2 /* 【PonyWalk】+ D の散歩 2 本 */ + 3 /* 【AromaNight】+ M 1 本・22:15 の差し替え 2 本 */ + 3 /* 【Dormy3】A の会話 3 本（旧：この項なし） */ + 4 /* 【Swap4】差し替えの新しい音声 4 本（旧音声も残す）（旧：この項なし） */ + 6 /* 【Lunch】昼食イベントの会話 6 本（旧：この項なし） */ + 7 /* 【Talk400】新しい会話 7 本（旧：この項なし） */ + 16 /* 【Banter】掛け合い 16 本（旧：この項なし） */ + 4 /* 【Nap】昼寝の前の 4 本（旧：この項なし） */ + 5 /* 【Scouter】+ 09:15・09:45 の新しい音声 5 本（旧：この項なし） */); // 【Final:voice】+ 1（旧：81 + 279 + 29 + 2 + 3 + 4 + 1 + 1）。 【DemureBreaker】+ 1（旧：81 + 279 + 29 + 2 + 3 + 4 + 1）。 【UATFix4】+ 1（旧：81 + 279 + 29 + 2 + 3 + 4）。 【Collection】+ 4（旧：81 + 279 + 29 + 2 + 3）。 【FullVoiceV5】既存 81 + 新規 279（旧：81）。【UATFix】+ 再収録 29（旧：81 + 279）。【UATFix2】+ 2（旧：81 + 279 + 29）。【UATFix3】+ 3（旧：81 + 279 + 29 + 2）
  assert.equal(LEGACY.filter((k) => manifest[k].scene_type === 'normal').length, 81);
  assert.equal(by('prelaunch').length, 9);
  assert.equal(by('newyear').length, 9);
  for (const id of RESIDENT_IDS) {
    assert.equal(by('prelaunch').filter((e) => e.character_id === id).length, 1, id);
    assert.equal(by('newyear').filter((e) => e.character_id === id).length, 1, id);
    assert.ok(manifest[`${CHAR_NUM[id]}_${FILE_NAME[id]}_prelaunch`], id);
    assert.ok(manifest[`${CHAR_NUM[id]}_${FILE_NAME[id]}_newyear`], id);
  }
  assert.deepEqual([...new Set(Object.values(manifest).map((e) => e.character_id))].sort(), [...RESIDENT_IDS].sort());
});

/** 全分 × 9 人 × 列車・船：セリフのある state は必ず 1 つの voiceId に解決し、sleeping は null */
function sweep() {
  const used = new Map();
  let talkStates = 0;
  let sleepStates = 0;
  const unresolved = [];
  for (const v of VEHICLE_TYPES) {
    for (const id of RESIDENT_IDS) {
      let prev = null;
      for (let m = 0; m < 1440; m++) {
        const s = getResidentState(id, m, v);
        if (!s || s === prev) continue;
        prev = s;
        const vid = cat.resolve(s, v);
        if (s.dialogue == null) {
          sleepStates++;
          assert.equal(vid, null, `${v} ${id} ${s.span} sleeping`);
          continue;
        }
        talkStates++;
        if (!vid) unresolved.push(`${v} ${id} ${s.span} ${s.location}`);
        else {
          assert.equal(manifest[vid].character_id, id, `${v} ${id} ${s.span}`);
          if (!used.has(vid)) used.set(vid, []);
          used.get(vid).push({ v, s });
        }
      }
    }
  }
  return { used, talkStates, sleepStates, unresolved };
}
const SW = sweep();

test('通常音声：列車・船の schedule でセリフのある state はすべて voiceId に解決（未解決 0）。sleeping は音声なし', () => {
  assert.deepEqual(SW.unresolved, []);
  assert.ok(SW.talkStates > 100, `${SW.talkStates}`);
  assert.ok(SW.sleepStates > 10);
  // 通常音声 81 本はすべて schedule のどこかで使われる
  const normals = Object.keys(manifest).filter((k) => manifest[k].scene_type === 'normal' && !('superseded_by' in manifest[k])); // 【UATFix】UAT で差し替え・削除した旧音声 26 本（superseded_by・usages 空）は除く
  assert.deepEqual(normals.filter((k) => !SW.used.has(k)), []);
});

test('manifest の usages は schedule の区間と 1 対 1（vehicle・start・end・location が一致する state が必ずある）', () => {
  let n = 0;
  for (const [id, e] of Object.entries(manifest)) {
    if (e.scene_type !== 'normal') continue;
    for (const u of e.usages) {
      const s = getResidentState(e.character_id, u.start, u.vehicle);
      assert.ok(s, `${id} ${JSON.stringify(u)}`);
      assert.deepEqual([s.startMinutes, s.endMinutes, s.location], [u.start, u.end, u.location], id);
      assert.equal(cat.resolve(s, u.vehicle), id);
      n++;
    }
  }
  // 【FullVoiceV5】v5 のセリフのある区間：列車 359 + 船 356 = 715（旧：176 - 18 = 158）
  // 【UATFix】列車・船それぞれ +4（追加 7 区間 − 削除 3 区間）= 723（旧：359 + 356）
  // 【UATFix3】列車・船それぞれ +2（10:15–10:30 のリンさん・C の区間）= 727（旧：363 + 360）
  // 【Collection】船に列車専用だった S 16:00・A 6:00・M 10:00 の 3 区間を追加（C 11:00 は船も列車の版）= 730（旧：365 + 362）
  // 【UATFix4】A の区間は時刻を移しただけ（起床 06:15・30 分の場面を 15 分に）= 730 のまま
  assert.equal(n, 365 + 365 + 4 + 2 + 6 /* 【Dormy3】新しい 3 区間 × 列車・船（旧：この項なし） */ + 12 /* 【Lunch】新しい 6 区間 × 列車・船（旧：この項なし） */ + 14 /* 【Talk400】新しい 7 区間 × 列車・船（旧：この項なし） */ + 32 /* 【Banter】新しい 16 区間 × 列車・船（旧：この項なし） */ + 8 /* 【Nap】新しい 4 区間 × 列車・船（旧：この項なし） */ + 10 /* 【Scouter】+ 新しい 5 区間 × 列車・船（旧：この項なし） */); // 【AromaNight】+ M の 1 区間 × 列車・船（旧：365 + 365 + 4） // 【PonyWalk】+ D の散歩 2 区間 × 列車・船（旧：365 + 365）
});

test('Train / Ship 共用音声：同じ voiceId を列車と船の両方の区間で使う（例：リンさん 05:00 Dining & Lounge）', () => {
  const t = getResidentState('rin', 300, 'train');
  const s = getResidentState('rin', 300, 'ship');
  assert.equal(cat.resolve(t, 'train'), '01_rin_normal_01');
  assert.equal(cat.resolve(s, 'ship'), '01_rin_normal_01');
  const shared = [...SW.used].filter(([, a]) => new Set(a.map((x) => x.v)).size === 2).map(([k]) => k);
  assert.ok(shared.length >= 60, `${shared.length}`);
});

test('Train / Ship 共通音声：同じ住人・同じ時刻は列車・船で同じ voiceId（【Collection】旧：C 11:00 列車 Corridor / 船 Aft で別の voiceId）', () => {
  // 【FullVoiceV5】v5：C 11:00–11:30 は列車 Corridor「ちょっと歩いてこよっと」/ 船 Aft「ちょっと甲板を歩こうっと」（master の船 10:00 は Room1 訪問と重なるため 11:00 に置いた。REPORT §判断）
  //   10:00 は列車・船とも Room1 の訪問（新規 C_1000_r056）。旧：船 10:00 Aft / 列車 10:00 Room2
  assert.equal(cat.resolve(getResidentState('monkey', 660, 'train'), 'train'), '02_monkey_normal_04');
  assert.equal(cat.resolve(getResidentState('monkey', 660, 'ship'), 'ship'), '02_monkey_normal_04'); // 【Collection】船も列車の版（旧：'02_monkey_normal_09' の「甲板」版）
  assert.equal(cat.resolve(getResidentState('monkey', 600, 'train'), 'train'), 'C_1000_r056');
  assert.equal(cat.resolve(getResidentState('monkey', 600, 'ship'), 'ship'), 'C_1000_r056');
  const trainOnly = [...SW.used].filter(([, a]) => a.every((x) => x.v === 'train')).map(([k]) => k);
  const shipOnly = [...SW.used].filter(([, a]) => a.every((x) => x.v === 'ship')).map(([k]) => k);
  // 【Collection】列車だけ・船だけの通常音声は 0 本（旧：列車だけ 02_monkey_normal_04・06_cat_normal_02・09_rabbit_normal_04 など／船だけ 02_monkey_normal_09）
  assert.deepEqual(trainOnly, []);
  assert.deepEqual(shipOnly, []);
  assert.equal(getResidentState('monkey', 660, 'ship').location, 'Aft Observation Deck');
});

test('PRELAUNCH_READY：出発前の固定 state → 住人ごとの prelaunch 音声（列車の自分の部屋）', () => {
  for (const id of RESIDENT_IDS) {
    const s = prelaunchResidentState('train', RESIDENT_INFO[id]);
    assert.equal(s.location, PRELAUNCH_ROOMS[id]);
    assert.equal(VoiceCatalog.sceneOf(s), 'prelaunch');
    assert.equal(cat.resolve(s, 'train'), `${CHAR_NUM[id]}_${FILE_NAME[id]}_prelaunch`, id);
  }
});

test('New Year（2027-01-01）：元日の固定 state → 住人ごとの newyear 音声', () => {
  for (const id of RESIDENT_IDS) {
    const s = newYearResidentState('train', RESIDENT_INFO[id]);
    assert.equal(VoiceCatalog.sceneOf(s), 'newyear');
    assert.equal(cat.resolve(s, 'train'), `${CHAR_NUM[id]}_${FILE_NAME[id]}_newyear`, id);
  }
});

test('紐付けはテキストを見ない：表示用の ⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️ と音声の「ド変態」が違っても、state の区間だけで解決する', () => {
  const s = getResidentState('monkey', 300, 'train');
  assert.match(s.dialogue, /⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️/);
  assert.match(manifest['02_monkey_normal_01'].audio_source_text_from_filename, /ド変態/);
  assert.equal(cat.resolve(s, 'train'), '02_monkey_normal_01');
  // セリフを書き換えても区間が同じなら同じ voiceId（テキストの比較をしていない）
  assert.equal(cat.resolve({ ...s, dialogue: 'まったく別の文字列' }, 'train'), '02_monkey_normal_01');
  // runtime のコードに文字列比較の手がかり（display_dialogue / audio_source_text）を使う箇所が無い
  const src = ['voicecatalog', 'talkvoice', 'voiceplayer', 'audiosystem'].map((f) => readFileSync(root + `js/audio/${f}.js`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')).join('\n');
  assert.doesNotMatch(src, /display_dialogue|audio_source_text|\.dialogue\s*===|lines\[0\]\s*===/);
});

test('監査（実行時には使わない）：manifest の display_dialogue は schedule のセリフと一致。例外は既知の誤字 1 件（船 H 21:00「散散歩」・今回は修正しない）', () => {
  const diffs = [];
  for (const [vid, arr] of SW.used) for (const { v, s } of arr) if (s.dialogue !== manifest[vid].display_dialogue) diffs.push(`${v} ${s.residentId} ${s.span}`);
  // 【FullVoiceV5】v5 の正データ（fse_fish_audio_master.csv）の船 H 21:00 は「散歩から戻りました」（master 側で誤字なし）→ 例外 0（旧：['ship duck 21:00–22:00']）
  assert.deepEqual(diffs, []);
  const h = getResidentState('duck', 1260, 'ship');
  assert.match(h.dialogue, /^散歩から戻りました/);
  assert.equal(cat.resolve(h, 'ship'), cat.resolve(getResidentState('duck', 1260, 'train'), 'train')); // 列車と同じ 1 本の音声
});

test('未知・不正な state は null（例外を出さない）', () => {
  assert.equal(cat.resolve(null), null);
  assert.equal(cat.resolve({ residentId: 'rin', dialogue: 'x', startMinutes: 1, endMinutes: 2, location: 'Nowhere', vehicle: 'train' }), null);
  assert.equal(cat.resolve({ residentId: 'nobody', dialogue: 'x', journeyOverride: 'PRELAUNCH_READY' }), null);
  assert.equal(cat.urlFor('nope'), null);
  assert.throws(() => new VoiceCatalog(null));
  const bad = new VoiceCatalog({ a: { file: 1 } });
  assert.equal(bad.size, 0);
  assert.equal(bad.errors.length, 1);
});
