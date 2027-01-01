// 【Dormy3】2027-01-01：A のドーミーインの新しい会話 3 本（通常会話 409 件）。既存の 30 分の会話は前半 15 分へ短縮するだけ
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { getResidentState } from '../js/residentschedule.js';
import { RESIDENT_SCHEDULES } from '../js/interior/data/residentschedule.js';
import { DialogueRegistry, DialogueCollection, CollectionStore, COLLECTION_STORAGE_KEY } from '../js/collection/dialoguecollection.js';
import { VoiceCatalog } from '../js/audio/voicecatalog.js';
import { revertDormy3 } from './fixtures/dormy3/revert.mjs';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url));
const REG = 'data/dialogue/dialogue_registry.json';
const reg = new DialogueRegistry(JSON.parse(read(REG)));
const manifest = JSON.parse(read('audio/voice_manifest.json'));
const cat = new VoiceCatalog(manifest);
const VEH = ['train', 'ship'];

// [住人, 開始, 場所, 音声, 会話 ID, 字幕（確定稿）, 受領した音声の md5]
const NEW = [
  ['cat', 825, 'Dining & Lounge', 'A_1345_u452', 'fse.a.044', '私の中でドーミーのツートップは野乃京都七条と川崎ね。あの2棟はホテルに泊まること自体が旅の目的になるわね。', 'c76477d20c1ae8a12ed883caceaf6ca1'],
  ['cat', 1245, 'View Room', 'A_2045_u453', 'fse.a.045', 'ドーミー高松中央公園前の大浴場は庵治石を使っているのよ。石組みまで鑑賞したくなるわね。', '39ad1f5e2f7aa2d8488c67c8f12b4c33'],
  ['cat', 1335, 'Room3', 'A_2215_u454', 'fse.a.046', '豊橋ドーミーの夜鳴きそばの生麺は山本製粉なのよ。「ご麺なさい」と同じメーカーなの。', '41165075eabd1325c0d9ba29921b72e2'],
];
const KEEP = [['cat', 810, 'fse.a.019'], ['cat', 1230, 'fse.a.034'], ['cat', 1320, 'fse.a.037']];

test('新規 3 本：時刻・場所・字幕・音声・会話 ID（列車・船で同じ）。音声は受領したバイト列のまま', () => {
  assert.equal(NEW.length, 3);
  for (const [id, t, loc, voice, conv, text, md5] of NEW) {
    for (const v of VEH) for (const m of [t, t + 14]) {
      const s = getResidentState(id, m, v);
      assert.deepEqual([s.location, s.startMinutes, s.endMinutes, s.sleeping, s.dialogue, cat.resolve(s, v), reg.resolve(s, v)], [loc, t, t + 15, false, text, voice, conv], `${v} ${voice}`);
    }
    assert.equal(manifest[voice].display_dialogue, text);
    assert.equal(createHash('md5').update(read(`audio/${manifest[voice].file}`)).digest('hex'), md5, voice);
  }
});

test('既存 3 本：前半 15 分に残る。境界の 1 分前まで既存、ちょうどから新規、30 分後に次の会話', () => {
  for (const [id, t, conv] of KEEP) for (const v of VEH) {
    const at = (m) => reg.resolve(getResidentState(id, m, v), v);
    assert.deepEqual([at(t), at(t + 14)], [conv, conv], `${v} ${conv}`);
    const next = NEW.find((n) => n[0] === id && n[1] === t + 15)[4];
    assert.deepEqual([at(t + 15), at(t + 29)], [next, next]);
    assert.notEqual(at(t + 30), next);
  }
});

test('台帳：既存の会話は 1 件も減らず、ID・字幕・音声・状態は同じ。新規の ID は欠番・廃止番号を使わない', () => {
  const old = JSON.parse(revertDormy3(read(REG).toString('utf8'))).dialogues;
  assert.equal(reg.all.length, old.length + 3);
  for (const d of old) assert.deepEqual([reg.byId.get(d.id).text, reg.byId.get(d.id).voiceId, reg.byId.get(d.id).status], [d.text, d.voiceId, d.status], d.id);
  for (const [, , , , conv] of NEW) {
    const [, who, n] = conv.match(/^fse\.(\w+)\.(\d+)$/);
    assert.ok(+n > Math.max(...old.filter((d) => d.id.startsWith(`fse.${who}.`)).map((d) => +d.id.split('.')[2])), conv);
  }
});

test('時間割：全員 24 時間に重複・空白なし。場所・睡眠は変更前と 1 分単位で同じ', () => {
  const rows = (t) => t.trim().split('\n').slice(1).map((l) => l.split('\t')).map(([who, range, loc, text]) => {
    const [a, b] = range.split('<=t<').map((x) => +x.slice(0, 2) * 60 + +x.slice(3));
    return { who, a, b, loc, sleep: text === '-' };
  });
  for (const v of VEH) {
    const now = read(`data/residents/dht_express_resident_schedule_${v}_v5.tsv`).toString('utf8');
    const map = (t) => { const o = {}; for (const r of rows(t)) for (let m = r.a; m < r.b; m++) { const k = `${r.who} ${m}`; assert.ok(!(k in o), k); o[k] = `${r.loc} ${r.sleep}`; } return o; };
    const a = map(now);
    assert.equal(Object.keys(a).length, 9 * 1440);
    assert.deepEqual(a, map(revertDormy3(now)));
    assert.ok(RESIDENT_SCHEDULES[v].entries.length > 0);
  }
});

test('取得履歴：既存 406 件を取得済みのまま引き継ぐ。新しい 3 件は未取得から始まり、聞けば 409/409。限定会話は 54 件', () => {
  const old = JSON.parse(revertDormy3(read(REG).toString('utf8'))).dialogues.filter((d) => d.status === 'active').map((d) => d.id);
  assert.equal(old.length, 406);
  const heard = Object.fromEntries(old.map((id) => [id, '2026-12-30T00:00:00.000Z']));
  const mem = new Map([[COLLECTION_STORAGE_KEY, JSON.stringify({ version: 1, heard })]]);
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, x) => mem.set(k, x) };
  const C = new DialogueCollection({ registry: reg, store: new CollectionStore({ storage }) });
  assert.deepEqual([C.summary().got, C.summary().total], [406, 409]);
  for (const [id, t, , , conv] of NEW) {
    assert.ok(!C.store.has(conv), conv);
    assert.deepEqual(C.recordState(getResidentState(id, t, 'train'), 'train').isNew, true);
    assert.ok(!C.recordState(getResidentState(id, t, 'ship'), 'ship').isNew, '列車と船で同じ会話');
  }
  assert.deepEqual([C.summary().got, C.summary().total], [409, 409]);
  const saved = JSON.parse(mem.get(COLLECTION_STORAGE_KEY)).heard;
  for (const id of old) assert.equal(saved[id], heard[id]);
  assert.equal(JSON.parse(read('data/dialogue/special_dialogues.json')).events.flatMap((e) => e.dialogues).length, 54);
});
