// 【Voice】フルボイス：voice manifest（99/99）と、会話の state → voiceId の紐付け（manifest の voiceId / usages だけ。テキスト比較なし）
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { VoiceCatalog, VOICE_MANIFEST_URL } from '../js/audio/voicecatalog.js';
import { getResidentState, RESIDENT_IDS, RESIDENT_INFO, VEHICLE_TYPES } from '../js/residentschedule.js';
import { prelaunchResidentState, PRELAUNCH_ROOMS } from '../js/journeystate.js';
import { newYearResidentState } from '../js/calendarmode.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const MANIFEST_PATH = root + 'audio/voice_manifest.json';
const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
const cat = new VoiceCatalog(manifest, { baseUrl: 'http://x/audio/voice_manifest.json' });
const CHAR_NUM = { rin: '01', monkey: '02', squirrel: '03', duck: '04', dog: '05', cat: '06', pony: '07', tiger: '08', rabbit: '09' };
const FILE_NAME = { rin: 'rin', monkey: 'monkey', squirrel: 'squirrel', duck: 'duck', dog: 'dog', cat: 'cat', pony: 'foal', tiger: 'tiger', rabbit: 'rabbit' };

test('99/99：voiceId は 99 個・重複なし・欠けなし・全ファイル参照可能（sha256 も manifest と一致）', () => {
  const ids = Object.keys(manifest);
  assert.equal(ids.length, 99);
  assert.equal(new Set(ids).size, 99);
  assert.equal(cat.size, 99);
  assert.deepEqual(cat.errors, []);
  const files = new Set();
  for (const [id, e] of Object.entries(manifest)) {
    assert.equal(e.file, `voice/${id}.mp3`, id);
    const p = root + 'audio/' + e.file;
    assert.ok(existsSync(p), `missing ${p}`);
    assert.ok(statSync(p).size > 1000, id);
    assert.equal(createHash('sha256').update(readFileSync(p)).digest('hex'), e.sha256, id);
    files.add(e.file);
  }
  // audio/voice にある MP3 は manifest のものだけ（余分も欠けもない）
  const onDisk = readdirSync(root + 'audio/voice').filter((f) => f.endsWith('.mp3')).map((f) => `voice/${f}`).sort();
  assert.deepEqual(onDisk, [...files].sort());
  // URL は manifest の場所から解決（index.html からの相対）
  assert.equal(VOICE_MANIFEST_URL, './audio/voice_manifest.json');
  assert.equal(cat.urlFor('01_rin_normal_01'), 'http://x/audio/voice/01_rin_normal_01.mp3');
});

test('場面の内訳：通常 81・出発前（prelaunch）9・元日（newyear）9。9 人それぞれに prelaunch と newyear が 1 本ずつ', () => {
  const by = (t) => Object.values(manifest).filter((e) => e.scene_type === t);
  assert.equal(by('normal').length, 81);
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
  const normals = Object.keys(manifest).filter((k) => manifest[k].scene_type === 'normal');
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
  assert.equal(n, 176 - 18); // usages 176 件のうち prelaunch / newyear の 18 件を除いた分
});

test('Train / Ship 共用音声：同じ voiceId を列車と船の両方の区間で使う（例：リンさん 05:00 Dining & Lounge）', () => {
  const t = getResidentState('rin', 300, 'train');
  const s = getResidentState('rin', 300, 'ship');
  assert.equal(cat.resolve(t, 'train'), '01_rin_normal_01');
  assert.equal(cat.resolve(s, 'ship'), '01_rin_normal_01');
  const shared = [...SW.used].filter(([, a]) => new Set(a.map((x) => x.v)).size === 2).map(([k]) => k);
  assert.ok(shared.length >= 60, `${shared.length}`);
});

test('Train / Ship 別音声：同じ住人・同じ時刻でも乗り物ごとに別の voiceId（C 11:00 列車 Corridor / 10:00 船 Aft Observation Deck など）', () => {
  assert.equal(cat.resolve(getResidentState('monkey', 660, 'train'), 'train'), '02_monkey_normal_04');
  assert.equal(cat.resolve(getResidentState('monkey', 600, 'ship'), 'ship'), '02_monkey_normal_09');
  assert.equal(cat.resolve(getResidentState('monkey', 600, 'train'), 'train'), '02_monkey_normal_03'); // 列車の 10:00 は Room2
  const trainOnly = [...SW.used].filter(([, a]) => a.every((x) => x.v === 'train')).map(([k]) => k);
  const shipOnly = [...SW.used].filter(([, a]) => a.every((x) => x.v === 'ship')).map(([k]) => k);
  assert.ok(trainOnly.includes('02_monkey_normal_04') && trainOnly.includes('06_cat_normal_02') && trainOnly.includes('09_rabbit_normal_04'));
  assert.ok(shipOnly.includes('02_monkey_normal_09'));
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
  assert.deepEqual(diffs, ['ship duck 21:00–22:00']);
  const h = getResidentState('duck', 1260, 'ship');
  assert.match(h.dialogue, /^散散歩から戻りました/); // セリフ本文は変更していない（Scope 外）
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
