// 【Talk400】2026-12-30：Sy・A・Y の新しい会話 7 本（通常会話 400 件）と、Y と向かい合う席（19:15 A・19:45 Sy）
import { SWAP4 } from './fixtures/swap4/revert.mjs'; // 【Swap4】2026-12-31 に差し替えた 4 件
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { getResidentState } from '../js/residentschedule.js';
import { RESIDENT_SCHEDULES } from '../js/interior/data/residentschedule.js';
import { DialogueRegistry, DialogueCollection, CollectionStore, COLLECTION_STORAGE_KEY } from '../js/collection/dialoguecollection.js';
import { VoiceCatalog } from '../js/audio/voicecatalog.js';
import { resolvePlacement, validateResidentPlacements } from '../js/interior/residentplacement.js';
import { assignMeals } from '../js/mealprops.js';
import { getAllResidentStates } from '../js/residentschedule.js';
import { revertTalk400 } from './fixtures/talk400/revert.mjs';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url));
const REG = 'data/dialogue/dialogue_registry.json';
const reg = new DialogueRegistry(JSON.parse(read(REG)));
const manifest = JSON.parse(read('audio/voice_manifest.json'));
const cat = new VoiceCatalog(manifest);
const VEH = ['train', 'ship'];

// [住人, 開始, 場所, 音声, 会話 ID, 字幕（確定稿）, 受領した音声の md5]
const NEW = [
  ['tiger', 825, 'Dining & Lounge', 'Sy_1345_u438', 'fse.sy.041', 'ハワイでアサイーボウルを食べると、自分でも作ってみたくなるんですよね。今度リンさんにも特製のアサイーボウルを作ってあげましょう。何色の煙にしようかな。', '1e54a60578b39cfac63f02453d395faf'],
  ['dog', 1155, 'Dining & Lounge', 'Y_1915_u439', 'fse.y.043', 'Aさん、今度ドーミーインに泊まるとき、私も連れていってください。湯上がりに筆を持つのも風情がありそうです。', '4ae75633e2934f9b041b9e6776c3e0b1'],
  ['cat', 1155, 'Dining & Lounge', 'A_1915_u440', 'fse.a.042', 'いいわよ。でも夜鳴きそばの提供時間になったら、書道は中断してもらうわね。', '1db0eb3be0eea0365ef1587d27c11f03'],
  ['dog', 1185, 'Dining & Lounge', 'Y_1945_u441', 'fse.y.044', 'Syさん、リン師匠にお出しする料理のお品書きを毛筆で書きましょうか？ 立派なお品書きがあれば、高級料亭みたいになりますよ。', '25b98d9b9700a5c1fd5450ab1392737d'],
  ['tiger', 1185, 'Dining & Lounge', 'Sy_1945_u442', 'fse.sy.042', 'いいですね。料理の名前だけ書いてください。煙の色と原材料は、リンさんのお楽しみということで。', 'd3dc5325ffe4a1227397488995361cc6'],
  ['cat', 1275, 'View Room', 'A_2115_u443', 'fse.a.043', 'Syさん、ハワイに行くときは何の機材に乗るかも確認しているの？ 私は787だと、それだけで旅行が楽しみになるわ。', '4cff7e85c7d8dc216bb47386c084973b'],
  ['tiger', 1275, 'View Room', 'Sy_2115_u444', 'fse.sy.043', '僕は機材より機内食のメニューを確認しちゃいますね。ハワイに着いてから何を食べるかも、出発前から考えていますよ。', '610d7974fb2cb07c47cf919bc08424b3'],
];
const KEEP = [['tiger', 810, 'fse.sy.018'], ['dog', 1140, 'fse.y.030'], ['cat', 1140, 'fse.a.031'], ['dog', 1170, 'fse.y.031'], ['tiger', 1170, 'fse.sy.032'], ['cat', 1260, 'fse.a.035'], ['tiger', 1260, 'fse.sy.035']];

test('新規 7 本：時刻・場所・字幕・音声・会話 ID（列車・船で同じ）。音声は受領したバイト列のまま', () => {
  assert.equal(NEW.length, 7);
  for (const [id, t, loc, voice, conv, text, md5] of NEW) {
    for (const v of VEH) for (const m of [t, t + 14]) {
      const s = getResidentState(id, m, v);
      assert.deepEqual([s.location, s.startMinutes, s.endMinutes, s.sleeping, s.dialogue, cat.resolve(s, v), reg.resolve(s, v)], [loc, t, t + 15, false, text, voice, conv], `${v} ${voice}`);
    }
    assert.equal(manifest[voice].display_dialogue, text);
    assert.equal(createHash('md5').update(read(`audio/${manifest[voice].file}`)).digest('hex'), md5, voice);
  }
});

test('既存 7 本：前半 15 分に残る。境界の 1 分前まで既存、ちょうどから新規、30 分後に次の会話', () => {
  for (const [id, t, conv] of KEEP) for (const v of VEH) {
    const at = (m) => reg.resolve(getResidentState(id, m, v), v);
    assert.deepEqual([at(t), at(t + 14)], [conv, conv], `${v} ${conv}`);
    const next = NEW.find((n) => n[0] === id && n[1] === t + 15)[4];
    assert.deepEqual([at(t + 15), at(t + 29)], [next, next]);
    assert.notEqual(at(t + 30), next);
  }
});

test('台帳：既存の会話は 1 件も減らず、ID・字幕・音声・状態は同じ。新規の ID は欠番・廃止番号を使わない', () => {
  const old = JSON.parse(revertTalk400(read(REG).toString('utf8'))).dialogues;
  assert.equal(reg.all.length, old.length + 7 + 6 + 3); // 【Dormy3】+ 3 件（旧：+ 3 なし） // 【Lunch】+ 6 件（旧：+ 6 なし）
  for (const d of old) assert.deepEqual([reg.byId.get(d.id).text, reg.byId.get(d.id).voiceId, reg.byId.get(d.id).status], [...(SWAP4[d.id] ?? [d.text, d.voiceId]), d.status], d.id); // 【Swap4】差し替えた 4 件だけ新しい字幕・音声（旧：[d.text, d.voiceId, d.status]）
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
    assert.deepEqual(a, map(revertTalk400(now)));
    assert.ok(RESIDENT_SCHEDULES[v].entries.length > 0);
  }
});

test('席：19:15 は Y と A、19:45 は Y と Sy が同じテーブルの真向かい。前後の時刻は元の席。料理は席と一緒に動く', () => {
  const seat = (v, id, m) => { const s = getResidentState(id, m, v); return resolvePlacement(v, id, s.location, s, m).placement ?? null; };
  const slots = (v, m) => ['dog', 'cat', 'tiger'].map((id) => seat(v, id, m).slot);
  const BASE = { train: ['lounge-2', 'dining-s1', 'dining-s2'], ship: ['table1-s1', 'table1-s2', 'table1-p1'] };
  const YA = { train: ['lounge-2', 'lounge-1', 'dining-s2'], ship: ['table1-s1', 'table1-p1', 'table1-p2'] };
  const YSY = { train: ['lounge-2', 'dining-s1', 'lounge-1'], ship: BASE.ship };
  for (const v of VEH) {
    for (let m = 1140; m < 1200; m++) {
      const want = m >= 1155 && m < 1170 ? YA[v] : m >= 1185 ? YSY[v] : BASE[v];
      assert.deepEqual(slots(v, m), want, `${v} ${m}`);
      const { meals, missingSlot } = assignMeals(v, getAllResidentStates(m, v), 'schedule', m);
      assert.deepEqual(missingSlot, []);
      const eat = m < 1170 ? ['dog', 'cat', 'tiger'] : ['dog', 'cat'];
      assert.deepEqual(Object.fromEntries([...meals.values()].map((x) => [x.residentId, `${x.type}@${x.slot.slot}`])), Object.fromEntries(eat.map((id) => [id, `dinner@${seat(v, id, m).slot}`])), `${v} ${m}`);
    }
    for (const [m, who] of [[1155, 'cat'], [1169, 'cat'], [1185, 'tiger'], [1199, 'tiger']]) {
      const a = seat(v, 'dog', m);
      const b = seat(v, who, m);
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      const dot = (p, q) => (-Math.sin(p.facing) * (q.x - p.x) - Math.cos(p.facing) * (q.z - p.z)) / d;
      assert.ok(dot(a, b) > 0.999 && dot(b, a) > 0.999, `${v} ${m}：互いの正面`);
      assert.ok(d > 1.4 && d < 1.7);
    }
    const r = validateResidentPlacements(v);
    assert.ok(r.ok, JSON.stringify(r.overlaps));
  }
});

test('取得履歴：既存 393 件を取得済みのまま引き継ぐ。新しい 7 件は未取得から始まり、聞けば 400/400。限定会話は 54 件', () => {
  const old = JSON.parse(revertTalk400(read(REG).toString('utf8'))).dialogues.filter((d) => d.status === 'active').map((d) => d.id);
  assert.equal(old.length, 393);
  const heard = Object.fromEntries(old.map((id) => [id, '2026-12-30T00:00:00.000Z']));
  const mem = new Map([[COLLECTION_STORAGE_KEY, JSON.stringify({ version: 1, heard })]]);
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, x) => mem.set(k, x) };
  const C = new DialogueCollection({ registry: reg, store: new CollectionStore({ storage }) });
  assert.deepEqual([C.summary().got, C.summary().total], [393, 409]); // 【Dormy3】+ 3 件（旧：406） // 【Lunch】+ 6 件（旧：400）
  for (const [id, t, , , conv] of NEW) {
    assert.ok(!C.store.has(conv), conv);
    assert.deepEqual(C.recordState(getResidentState(id, t, 'train'), 'train').isNew, true);
    assert.ok(!C.recordState(getResidentState(id, t, 'ship'), 'ship').isNew, '列車と船で同じ会話');
  }
  assert.deepEqual([C.summary().got, C.summary().total], [400, 409]); // 【Dormy3】+ 3 件（旧：406） // 【Lunch】+ 6 件（旧：400）
  const saved = JSON.parse(mem.get(COLLECTION_STORAGE_KEY)).heard;
  for (const id of old) assert.equal(saved[id], heard[id]);
  assert.equal(JSON.parse(read('data/dialogue/special_dialogues.json')).events.flatMap((e) => e.dialogues).length, 54);
});
