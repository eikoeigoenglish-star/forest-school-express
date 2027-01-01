// 【Lunch】2026-12-30：12:00–13:00 の昼食イベント「世界の食文化体験」（会話 6 本・サソリの串揚げ・タランチュラの唐揚げ。通常会話 406 件）
import { SWAP4 } from './fixtures/swap4/revert.mjs'; // 【Swap4】2026-12-31 に差し替えた 4 件
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { getResidentState } from '../js/residentschedule.js';
import { RESIDENT_SCHEDULES } from '../js/interior/data/residentschedule.js';
import { DialogueRegistry, DialogueCollection, CollectionStore, COLLECTION_STORAGE_KEY } from '../js/collection/dialoguecollection.js';
import { VoiceCatalog } from '../js/audio/voicecatalog.js';
import * as THREE from '../js/vendor/three.module.js';
import { assignMeals, lunchDishes, LUNCH_DISHES, MEAL_SLOTS } from '../js/mealprops.js';
import { LunchDishLayer, LUNCH_SHAPES, BOOKS_AWAY, SKEWER } from '../js/interior/lunchdishes.js';
import { getAllResidentStates } from '../js/residentschedule.js';
import { revertLunch } from './fixtures/lunch/revert.mjs';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url));
const REG = 'data/dialogue/dialogue_registry.json';
const reg = new DialogueRegistry(JSON.parse(read(REG)));
const manifest = JSON.parse(read('audio/voice_manifest.json'));
const cat = new VoiceCatalog(manifest);
const VEH = ['train', 'ship'];

// [住人, 開始, 場所, 音声, 会話 ID, 字幕（確定稿）, 受領した音声の md5]
const NEW = [
  ['rin', 735, 'Dining & Lounge', 'Rin_1215_u445', 'fse.rin.046', 'ちょっと！ これ、サソリじゃないですか！ どこから調達したんですか！？', 'ca3f151f21f25d507be6dd1c0402acba'],
  ['monkey', 735, 'Dining & Lounge', 'C_1215_u446', 'fse.c.047', '⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️先生！サソリの串揚げだよ。中国の食材屋さんから取り寄せたんだよ！ 先生のために5匹も用意したよ！', '773deb84a202294c85f7bfc291ca264f'],
  ['squirrel', 735, 'Dining & Lounge', 'S_1215_u447', 'fse.s.045', 'リン師匠、中国ではサソリは生薬としても使われているそうですよ。今日は中国の食文化についてもお勉強しましょう。', '30bc24e34dc43cc30d7f0ec8c73884b6'],
  ['rin', 765, 'Dining & Lounge', 'Rin_1245_u448', 'fse.rin.047', '今度はタランチュラですか！？ いったいどこの国から取り寄せているんですか！', 'fa310ae5fd46fd4d2f2cd46f4382ca8d'],
  ['monkey', 765, 'Dining & Lounge', 'C_1245_u449', 'fse.c.048', '⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️先生！カンボジア産のタランチュラの唐揚げだよ！先生は旅行好きだから、世界のお料理を楽しんでほしいんだ！', 'd41bd03b7277a96e0a7454755c0915b7'],
  ['squirrel', 765, 'Dining & Lounge', 'S_1245_u450', 'fse.s.046', 'リン師匠、カンボジアのスクンという町で有名なタランチュラの唐揚げです。感謝して召し上がってくださいね。', 'e439906e19dc68a7871c784ef0e8c74d'],
];
const KEEP = [['rin', 720, 'fse.rin.018'], ['monkey', 720, 'fse.c.018'], ['squirrel', 720, 'fse.s.017'], ['rin', 750, 'fse.rin.019'], ['monkey', 750, 'fse.c.019'], ['squirrel', 750, 'fse.s.018']];

test('新規 6 本：時刻・場所・字幕・音声・会話 ID（列車・船で同じ）。音声は受領したバイト列のまま', () => {
  assert.equal(NEW.length, 6);
  for (const [id, t, loc, voice, conv, text, md5] of NEW) {
    for (const v of VEH) for (const m of [t, t + 14]) {
      const s = getResidentState(id, m, v);
      assert.deepEqual([s.location, s.startMinutes, s.endMinutes, s.sleeping, s.dialogue, cat.resolve(s, v), reg.resolve(s, v)], [loc, t, t + 15, false, text, voice, conv], `${v} ${voice}`);
    }
    assert.equal(manifest[voice].display_dialogue, text);
    assert.equal(createHash('md5').update(read(`audio/${manifest[voice].file}`)).digest('hex'), md5, voice);
  }
});

test('既存 6 本：前半 15 分に残る。境界の 1 分前まで既存、ちょうどから新規、30 分後に次の会話', () => {
  for (const [id, t, conv] of KEEP) for (const v of VEH) {
    const at = (m) => reg.resolve(getResidentState(id, m, v), v);
    assert.deepEqual([at(t), at(t + 14)], [conv, conv], `${v} ${conv}`);
    const next = NEW.find((n) => n[0] === id && n[1] === t + 15)[4];
    assert.deepEqual([at(t + 15), at(t + 29)], [next, next]);
    assert.notEqual(at(t + 30), next);
  }
});

test('台帳：既存の会話は 1 件も減らず、ID・字幕・音声・状態は同じ。新規の ID は欠番・廃止番号を使わない', () => {
  const old = JSON.parse(revertLunch(read(REG).toString('utf8'))).dialogues;
  assert.equal(reg.all.length, old.length + 6 + 3); // 【Dormy3】+ 3 件（旧：+ 3 なし）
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
    assert.deepEqual(a, map(revertLunch(now)));
    assert.ok(RESIDENT_SCHEDULES[v].entries.length > 0);
  }
});

test('取得履歴：既存 400 件を取得済みのまま引き継ぐ。新しい 6 件は未取得から始まり、聞けば 406/406。限定会話は 54 件', () => {
  const old = JSON.parse(revertLunch(read(REG).toString('utf8'))).dialogues.filter((d) => d.status === 'active').map((d) => d.id);
  assert.equal(old.length, 400);
  const heard = Object.fromEntries(old.map((id) => [id, '2026-12-30T00:00:00.000Z']));
  const mem = new Map([[COLLECTION_STORAGE_KEY, JSON.stringify({ version: 1, heard })]]);
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, x) => mem.set(k, x) };
  const C = new DialogueCollection({ registry: reg, store: new CollectionStore({ storage }) });
  assert.deepEqual([C.summary().got, C.summary().total], [400, 409]); // 【Dormy3】+ 3 件（旧：406）
  for (const [id, t, , , conv] of NEW) {
    assert.ok(!C.store.has(conv), conv);
    assert.deepEqual(C.recordState(getResidentState(id, t, 'train'), 'train').isNew, true);
    assert.ok(!C.recordState(getResidentState(id, t, 'ship'), 'ship').isNew, '列車と船で同じ会話');
  }
  assert.deepEqual([C.summary().got, C.summary().total], [406, 409]); // 【Dormy3】+ 3 件（旧：406）
  const saved = JSON.parse(mem.get(COLLECTION_STORAGE_KEY)).heard;
  for (const id of old) assert.equal(saved[id], heard[id]);
  assert.equal(JSON.parse(read('data/dialogue/special_dialogues.json')).events.flatMap((e) => e.dialogues).length, 54);
});

test('料理：12:15 にサソリ・12:45 にタランチュラが加わり、13:00 にすべて消える。赤い煙の料理と C・S の昼食は 12:00–13:00 ずっと同じ', () => {
  for (const v of VEH) for (let m = 0; m < 1440; m++) {
    const st = getAllResidentStates(m, v);
    const want = m >= 765 && m < 780 ? ['fried_scorpions', 'fried_tarantulas'] : m >= 735 && m < 780 ? ['fried_scorpions'] : [];
    assert.deepEqual(lunchDishes(st, 'schedule', m), want, `${v} ${m}`);
    const types = Object.fromEntries([...assignMeals(v, st, 'schedule', m).meals.values()].map((x) => [x.residentId, x.type]));
    if (m >= 720 && m < 780) assert.deepEqual([types.rin, types.monkey, types.squirrel], ['mystery_red', 'lunch', 'lunch'], `${v} ${m}`);
    else assert.notEqual(types.rin, 'mystery_red');
  }
  const noon = getAllResidentStates(770, 'train');
  assert.deepEqual(lunchDishes(noon, 'newyear', 770), [], '元日・無人・出発前は出さない');
  assert.deepEqual(lunchDishes(noon.map((s) => ({ ...s, calendarOverride: 'x' })), 'schedule', 770), [], '年末の限定イベントは出さない');
});

test('数：1 串に 5 匹・1 皿に 3 匹。時刻を往復しても作り直さず増えない。船の本はイベントの間だけカウンターへ', () => {
  assert.equal(LUNCH_SHAPES.fried_scorpions.pieces.length, 5);
  assert.equal(LUNCH_SHAPES.fried_scorpions.base.filter((p) => p[0] === 'rod').length, 1);
  assert.equal(SKEWER.length, 0.3);
  assert.equal(LUNCH_SHAPES.fried_tarantulas.pieces.length, 3);
  for (const v of VEH) {
    const lounge = new THREE.Group();
    const I = { kind: v, sections: { lounge }, tableBooks: new THREE.Group() };
    const L = new LunchDishLayer(I, { THREE, material: new THREE.MeshBasicMaterial() });
    for (const m of [700, 720, 735, 750, 765, 779, 780, 770, 740, 725, 770, 800]) {
      const st = getAllResidentStates(m, v);
      L.sync(st, 'schedule', m);
      assert.deepEqual(lounge.children.filter((g) => g.visible).map((g) => g.name), lunchDishes(st, 'schedule', m).map((t) => `lunch:${t}`), `${v} ${m}`);
      assert.ok(lounge.children.length <= 2);
      assert.deepEqual(I.tableBooks.position.toArray(), m >= 735 && m < 780 ? [...BOOKS_AWAY] : [0, 0, 0]);
    }
    L.dispose();
    assert.equal(lounge.children.length, 0);
  }
});

test('置き方：皿はテーブルからはみ出さず、ほかの皿・ランタン・花瓶・カップと重ならない', () => {
  const ring = (d, v) => { // 皿のふちの点（長皿は楕円）
    const at = d.at[v];
    const [a, b] = d.type === 'fried_scorpions' ? [0.16, 0.072] : [0.125, 0.125];
    return Array.from({ length: 72 }, (_, i) => { const t = (i / 72) * Math.PI * 2; const x = Math.cos(t) * a; const z = Math.sin(t) * b; return [at.x + x * Math.cos(at.yaw) + z * Math.sin(at.yaw), at.z - x * Math.sin(at.yaw) + z * Math.cos(at.yaw)]; });
  };
  const S = (v, k) => { const p = MEAL_SLOTS[v]['Dining & Lounge'][k]; return [p.x, p.z]; };
  const T = { train: { c: [23.9, 2.15], r: 0.34, keep: [[...S('train', 'lounge-4'), 0.095], [...S('train', 'lounge-3'), 0.11], [23.78, 2.2, 0.057], [24.02, 2.09, 0.049]] }, ship: { c: [11.95, 6.35], r: 0.36, keep: [[...S('ship', 'armchair-1'), 0.095], [...S('ship', 'sofa-1'), 0.11], [...S('ship', 'sofa-2'), 0.11], [11.85, 6.3, 0.08]] } };
  for (const v of VEH) {
    const rings = LUNCH_DISHES.map((d) => ring(d, v));
    for (const r of rings) for (const [x, z] of r) {
      assert.ok(Math.hypot(x - T[v].c[0], z - T[v].c[1]) <= T[v].r + 1e-6, `${v} はみ出し`);
      for (const [kx, kz, kr] of T[v].keep) assert.ok(Math.hypot(x - kx, z - kz) >= kr, `${v} 重なり ${kx},${kz}`);
    }
    for (const a of rings[0]) assert.ok(Math.hypot(a[0] - LUNCH_DISHES[1].at[v].x, a[1] - LUNCH_DISHES[1].at[v].z) > 0.125, `${v} 皿どうし`);
  }
});

test('配信用の GLB：1 つ 300 KB 以下・4,000 三角形以下・動きなし', () => {
  for (const f of ['fried_scorpion', 'fried_tarantula']) {
    const b = read(`media/models/props/${f}.glb`);
    assert.ok(b.length < 300000);
    const j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8'));
    assert.ok(j.accessors[j.meshes[0].primitives[0].indices].count / 3 <= 4000);
    assert.equal(j.animations, undefined);
  }
});
