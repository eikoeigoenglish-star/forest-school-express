// 【Banter】2026-12-30：同じ場所の 2 人の掛け合い 16 本。既存の 30 分の会話は前半 15 分へ短縮するだけ
import { SWAP4 } from './fixtures/swap4/revert.mjs'; // 【Swap4】2026-12-31 に差し替えた 4 件
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { getResidentState } from '../js/residentschedule.js';
import { RESIDENT_SCHEDULES } from '../js/interior/data/residentschedule.js';
import { DialogueRegistry } from '../js/collection/dialoguecollection.js';
import { VoiceCatalog } from '../js/audio/voicecatalog.js';
import { revertBanter } from './fixtures/banter/revert.mjs';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url));
const REG = 'data/dialogue/dialogue_registry.json';
const reg = new DialogueRegistry(JSON.parse(read(REG)));
const manifest = JSON.parse(read('audio/voice_manifest.json'));
const cat = new VoiceCatalog(manifest);
const VEH = ['train', 'ship'];

// [住人, 開始, 場所, 音声, 会話 ID, 字幕（確定稿）, 受領した音声の md5]
const NEW = [
  ['pony', 465, 'Dining & Lounge', 'D_0745_u422', 'fse.d.044', 'Aさん、試験の前日はドーミーインに泊まるのもいいですね。大浴場でリラックスして、翌朝は万全の状態で受験できそうです。', '4ccfa06ac5d435c32842496311d67d10'],
  ['cat', 465, 'Dining & Lounge', 'A_0745_u423', 'fse.a.041', 'いいわね。でも朝食ブッフェをゆっくり楽しめないなら、私だったら試験の日程を変えるわ。', 'f5788a8e8c0522dabb4a49e61f74d65a'],
  ['duck', 525, 'View Room', 'H_0845_u424', 'fse.h.042', 'Mさん、熊本城の武者返しって、石垣を登ろうとする敵を防ぐための工夫なんですよ。ウサギの跳躍力なら攻略できそうですか？', '9e4bc4a7a577da58de1169aee3727ea4'],
  ['rabbit', 525, 'View Room', 'M_0845_u425', 'fse.m.041', 'いくら私でもあれは無理ですよ。加藤清正公もまさかウサギに攻略されることまでは想定していなかったでしょうけど。', '8265762e1a381ce98a912baa6162007c'],
  ['rabbit', 555, 'View Room', 'M_0915_u426', 'fse.m.042', 'Hさん、もし安土城の天主を完全に復元できるとしたら、見に行きたいですか？', '7c97bc2deb8f50bf5c122e700b53b567'],
  ['duck', 555, 'View Room', 'H_0915_u427', 'fse.h.043', '見たいですねえ。ただ、どの史料に基づいて復元したのかが気になって、天主に入る前に一日が終わりそうです。', '071c788277522d64f339bb9ae5805cc5'],
  ['duck', 585, 'View Room', 'H_0945_u428', 'fse.h.044', 'Mさん、今度一緒に山城巡りをしませんか？ 朝から夕方まで、じっくり調査したいんですよ。', 'c24c0554184f0cd06c4f5124d9718937'],
  ['rabbit', 585, 'View Room', 'M_0945_u429', 'fse.m.043', 'いいですね！ でもHさん、前に一緒にお城へ行ったとき、最初の説明板だけで20分も立ち止まっていましたよね。あのペースで山頂まで着くかしら。', '7873f91c047c49fdecd108bde2c1613c'],
  ['rabbit', 705, 'Dining & Lounge', 'M_1145_u430', 'fse.m.044', 'Dさん、incorrigibleってどういう意味かしら。Cさんがリンさんにぴったりの英単語だって教えてくれたの。', '96142ebc882ac707de87c6b1ae9a4342'],
  ['pony', 705, 'Dining & Lounge', 'D_1145_u431', 'fse.d.045', '「矯正できない」とか「根っからの」という意味ですね。なるほど、リンさんのお淑やかさを取り戻すのは、もう難しいということでしょうか。', '4591058b62c80718ea5b86b0c6d567d8'],
  ['pony', 945, 'View Room', 'D_1545_u432', 'fse.d.046', 'Yさん、合格証書の名前を毛筆で書いてもらえませんか？ 自分の名前が立派に書かれていると、勉強の励みになりますから。', '50bfab6da79722a653af42352d7ef52a'],
  ['dog', 945, 'View Room', 'Y_1545_u433', 'fse.y.042', 'もちろんです。リンさんの合格証書にも「弩変態」と書き添えておきましょうか。', '92f634c6d21ac2845800ab25e050f294'],
  ['monkey', 975, 'View Room', 'C_1615_u434', 'fse.c.046', 'Dさん、岡山の後楽園みたいな広いお庭があるお家を⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️先生に買ってあげたいな。Dさん、宅建持ってるから探せるよね？', '886c957e4aac1769b9f0c09ec3dfb850'],
  ['pony', 975, 'View Room', 'D_1615_u435', 'fse.d.047', 'Cさん、宅建を持っていても購入資金までは用意できませんよ。まずはリンさんの予算を確認しましょう。', '6a48ed3ae2a32ba1d219e62d8ec61c86'],
  ['pony', 1065, 'Dining & Lounge', 'D_1745_u436', 'fse.d.048', 'Sさん、フランス語検定の勉強は順調ですか？ 私も英単語検定の勉強をしているので、お互いに語彙力を鍛えたいですね。', '57f90345580a0c46c00028737af53418'],
  ['squirrel', 1065, 'Dining & Lounge', 'S_1745_u437', 'fse.s.044', '順調ですよ。最近はリン師匠のお淑やかさを否定する表現をフランス語でも覚えています。英語だけではもったいないですからね。', 'f0ad17caa5080d493961bb90c00afc6f'],
];
const KEEP = [['pony', 450, 'fse.d.007'], ['cat', 450, 'fse.a.007'], ['duck', 510, 'fse.h.009'], ['rabbit', 510, 'fse.m.009'], ['duck', 540, 'fse.h.010'], ['rabbit', 540, 'fse.m.010'], ['duck', 570, 'fse.h.011'], ['rabbit', 570, 'fse.m.011'], ['pony', 690, 'fse.d.015'], ['rabbit', 690, 'fse.m.015'], ['pony', 930, 'fse.d.023'], ['dog', 930, 'fse.y.023'], ['pony', 960, 'fse.d.024'], ['monkey', 960, 'fse.c.027'], ['pony', 1050, 'fse.d.027'], ['squirrel', 1050, 'fse.s.028']];

test('新規 16 本：時刻・場所・字幕・音声・会話 ID（列車・船で同じ）。音声は受領したバイト列のまま', () => {
  assert.equal(NEW.length, 16);
  for (const [id, t, loc, voice, conv, text, md5] of NEW) {
    for (const v of VEH) for (const m of [t, t + 14]) {
      const s = getResidentState(id, m, v);
      assert.deepEqual([s.location, s.startMinutes, s.endMinutes, s.sleeping, s.dialogue, cat.resolve(s, v), reg.resolve(s, v)], [loc, t, t + 15, false, text, voice, conv], `${v} ${voice}`);
    }
    assert.equal(manifest[voice].display_dialogue, text);
    assert.equal(createHash('md5').update(read(`audio/${manifest[voice].file}`)).digest('hex'), md5, voice);
  }
});

test('既存 16 本：前半 15 分に残る。境界の 1 分前まで既存、ちょうどから新規、30 分後に次の会話', () => {
  for (const [id, t, conv] of KEEP) for (const v of VEH) {
    const at = (m) => reg.resolve(getResidentState(id, m, v), v);
    assert.deepEqual([at(t), at(t + 14)], [conv, conv], `${v} ${conv}`);
    const next = NEW.find((n) => n[0] === id && n[1] === t + 15)[4];
    assert.deepEqual([at(t + 15), at(t + 29)], [next, next]);
    assert.notEqual(at(t + 30), next);
  }
});

test('台帳：既存の会話は 1 件も減らず、ID・字幕・音声・状態は同じ。新規の ID は欠番・廃止番号を使わない', () => {
  const old = JSON.parse(revertBanter(read(REG).toString('utf8'))).dialogues;
  assert.equal(reg.all.length, old.length + 16 + 7 + 6 + 3); // 【Dormy3】+ 3 件（旧：+ 3 なし） // 【Lunch】+ 6 件（旧：+ 6 なし） // 【Talk400】+ 7 件（旧：+ 7 なし）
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
    assert.deepEqual(a, map(revertBanter(now)));
    assert.ok(RESIDENT_SCHEDULES[v].entries.length > 0);
  }
});
