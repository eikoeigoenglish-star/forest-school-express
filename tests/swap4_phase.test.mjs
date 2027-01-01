// 【Swap4】2026-12-31：A の 3 本・Y の 1 本の字幕と音声の差し替え（会話 ID・時間割・件数は変えない）
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { getResidentState, SCHEDULE_SOURCES } from '../js/residentschedule.js';
import { VoiceCatalog } from '../js/audio/voicecatalog.js';
import { DialogueRegistry, DialogueCollection, CollectionStore, COLLECTION_STORAGE_KEY } from '../js/collection/dialoguecollection.js';
import { revertSwap4 } from './fixtures/swap4/revert.mjs';
import { revertDormy3 } from './fixtures/dormy3/revert.mjs'; // 【Dormy3】

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url));
const json = (f) => JSON.parse(read(f).toString('utf8'));
const REG = 'data/dialogue/dialogue_registry.json';
const cat = new VoiceCatalog(json('audio/voice_manifest.json'));
const reg = new DialogueRegistry(json(REG));
// [会話 ID, 住人, 開始, 終了, 音声, 字幕（確定稿）, 受領した音声の md5]
const SWAP = [
  ['fse.a.020', 'cat', 840, 870, 'A_1400_u232', '網走いんこは秀逸ね。まさか刑務所に収監されているなんて。あのセンス、大好きだわ。', '12fa08f3a5a1e2661b44bfd68be4022d'],
  ['fse.a.029', 'cat', 1080, 1110, 'A_1800_u241', '私がドーミーインにいたらサウナの時間ね。あの謎柱が恋しいわ。', '5f4e0a3bcb429cc6052d575795a2e689'],
  ['fse.a.030', 'cat', 1110, 1140, 'A_1830_u242', 'ドーミーいんこはちょっと抜けているところが愛嬌なのよね。ドミドミちゃんはキャピキャピしているところが可愛いの。どっちも捨てがたいわ。', 'c2807391345e3124dbd028747c4e548b'],
  ['fse.y.030', 'dog', 1140, 1155, 'Y_1900_u451', 'リンさん。Hさんに愛情料理を食らった後かな。', '649a53fc4a72f44e1bd5bc69b47d8b5e'],
];

test('4 件：字幕・音声・会話 ID が一致（列車・船の全分）。音声は受領ファイルのまま', () => {
  for (const [conv, id, from, to, voice, text, md5] of SWAP) {
    for (const v of ['train', 'ship']) for (let m = from; m < to; m++) {
      const s = getResidentState(id, m, v);
      assert.deepEqual([s.startMinutes, s.endMinutes, s.dialogue, cat.resolve(s, v)], [from, to, text, voice], `${v} ${m}`);
    }
    const d = reg.byId.get(conv);
    assert.deepEqual([d.character, d.status, d.voiceId, d.text], [id, 'active', voice, text]); // DIALOGUE COLLECTION の字幕と再生する音声
    assert.equal(createHash('md5').update(read(`audio/${json('audio/voice_manifest.json')[voice].file}`)).digest('hex'), md5);
  }
  assert.equal(getResidentState('dog', 1155, 'train').dialogue.startsWith('Aさん、今度ドーミーイン'), true, '19:15 の会話はそのまま');
});

test('ほかは変えない：会話 ID・件数・時間割・限定イベント・ほかの字幕と音声', () => {
  const reg = new DialogueRegistry(JSON.parse(revertDormy3(read(REG).toString('utf8')))); // 【Dormy3】2027-01-01 の会話の追加を戻した 2026-12-31 の版どうしで比べる（旧：いまの台帳）
  const old = JSON.parse(revertSwap4(read(REG).toString('utf8'))).dialogues;
  assert.deepEqual(reg.all.map((d) => [d.id, d.status, d.usages]), old.map((d) => [d.id, d.status, d.usages]));
  const ids = SWAP.map((r) => r[0]).sort();
  assert.deepEqual(old.filter((d) => d.text !== reg.byId.get(d.id).text).map((d) => d.id).sort(), ids);
  assert.deepEqual(old.filter((d) => d.voiceId !== reg.byId.get(d.id).voiceId).map((d) => d.id).sort(), ids);
  for (const v of ['train', 'ship']) {
    const f = SCHEDULE_SOURCES[v].file;
    const now = revertDormy3(read(f).toString('utf8')).split('\n').map((l) => l.split('\t')); // 【Dormy3】（旧：read(f).toString('utf8')）
    const was = revertSwap4(read(f).toString('utf8')).split('\n').map((l) => l.split('\t'));
    assert.equal(now.length, was.length);
    assert.equal(now.filter((r, i) => r.join() !== was[i].join()).length, 4);
    now.forEach((r, i) => assert.deepEqual(r.filter((_, k) => k !== 3), was[i].filter((_, k) => k !== 3))); // 字幕の列だけ
  }
});

test('取得履歴：差し替えた 4 件も、取得済みのまま・達成率は同じ', () => {
  const heard = Object.fromEntries(reg.active.map((d) => [d.id, '2026-12-30T00:00:00.000Z']));
  const mem = new Map([[COLLECTION_STORAGE_KEY, JSON.stringify({ version: 1, heard })]]);
  const C = new DialogueCollection({ registry: reg, store: new CollectionStore({ storage: { getItem: (k) => mem.get(k) ?? null, setItem: (k, x) => mem.set(k, x) } }) });
  assert.deepEqual([C.summary().got, C.summary().total], [409, 409]); // 【Dormy3】+ 3 件（旧：406）
  for (const [, id, from] of SWAP) assert.ok(!C.recordState(getResidentState(id, from, 'train'), 'train').isNew);
});
