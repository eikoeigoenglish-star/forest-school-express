// 【UATFix】Full Voice v5 本番 UAT 後の修正：時間割（M の運動・C の居場所・リンさんの睡眠と夜中のラウンジ）・再収録 29 本・
//   13:15 の C がリンさんの PC を触るイベント・20:30 のスムージーの青い煙・列車 Corridor 先頭側の外壁の継ぎ目
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync, mkdtempSync, mkdirSync, writeFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as THREE from '../js/vendor/three.module.js';
import { VoiceCatalog } from '../js/audio/voicecatalog.js';
import { slimPath } from './fixtures/slim/paths.mjs'; // 【Slim】当時のパス → 今のパス
import { getResidentState, getAllResidentStates, RESIDENT_IDS, getRoomState, validateResidentSchedule } from '../js/residentschedule.js';
import { resolveMealType, MEAL_SMOKE } from '../js/mealprops.js';
import { SMOKE_STYLE, SmokePlume } from '../js/interior/mealvisual.js';
import { resolvePlacement, ROOM_EVENT_PLACEMENTS, VISITOR_PLACEMENTS, EVENT_PLACEMENTS, RESIDENT_PLACEMENTS, BODY_RADIUS, validateResidentPlacements } from '../js/interior/residentplacement.js';
import { eventState } from '../js/interior/specialevents.js';
import { ROOM1_DESK, COMPARTMENTS, VIEW, WALL } from '../js/interior/layout.js';
import { CABINS, CAB, SHIP_ROOM1_DESK, cabinXZ } from '../js/interior/shiplayout.js';
import { UATFIX_CHANGED_FILES, revertUATFix } from './fixtures/uatfix/revert.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (f) => readFileSync(root + f, 'utf8');
const sha = (p) => createHash('sha256').update(readFileSync(root + p)).digest('hex');
const manifest = JSON.parse(read('audio/voice_manifest.json'));
const cat = new VoiceCatalog(manifest);
const UAT = JSON.parse(read('data/voice/uat_patch.json')); // 【Slim】台帳は data/voice/（旧：data/voice_v5/）
const H = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
const VEH = ['train', 'ship'];
const STAR = '⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️';
const md5 = (x) => createHash('md5').update(x).digest('hex');
/** FullVoiceV5（81b91b7）の版：UATFix の差分を戻した文字列（リポジトリの履歴が無い展開先でも確認できる。md5 は 81b91b7 の版） */
const BASE_MD5 = {
  'audio/voice_manifest.json': '3b0b91333ac512ceadc56b2e824f04e9',
  'js/interior/data/residentschedule.js': 'f17e442c2556c0a9c51ff3a505b6aa89',
  'js/interior/mealvisual.js': 'bd1f0f44ea3ede3a331f27b0041b37a4',
  'js/interior/residentplacement.js': 'c02ec4ec2e10badab1f5258ff15b4e8d',
  'js/interior/viewroom.js': 'b19a3d66198b76fc7b07be928d8f590a',
  'js/mealprops.js': 'adbd5b3622cb64a97c30cbc35266a142',
};
const baseText = (f) => { const t = revertUATFix(read(f)); assert.equal(md5(t), BASE_MD5[f], f); return t; };
/** FullVoiceV5 の schedule の resolver（戻した data module を一時フォルダに置いて読む） */
async function baseResolver() {
  const d = mkdtempSync(join(tmpdir(), 'uatfix-'));
  mkdirSync(join(d, 'js/interior/data'), { recursive: true });
  copyFileSync(root + 'js/residentschedule.js', join(d, 'js/residentschedule.js'));
  copyFileSync(root + 'js/scheduleclock.js', join(d, 'js/scheduleclock.js'));
  writeFileSync(join(d, 'js/interior/data/residentschedule.js'), baseText('js/interior/data/residentschedule.js'));
  return import('file://' + join(d, 'js/residentschedule.js'));
}

/** 受領した 29 本の sha256（再収録.zip の 28 本 + 個別添付 1 本。バイト列のままコピーしたことの確認） */
const RECEIVED = {
  Rin_1230_u019: 'd0275aee6edcf50852ec99347168049b0bc9fbe9b3b7b60bb213ece0c687bb20',
  Rin_1300_u020: 'e70f861a49196daecfc806e9460f5e50ce14cae7f98fa9fbe612956ea5a2716e',
  Rin_1900_u033: 'e564959ed3ff096687883554b4fef6006aa59a9043d424e2217c61706a39112f',
  Rin_2030_u037: 'e09b728c9a8bfc8a506711ea63afab08c9ad0b0d2f43f3f685a4164d6d005e0c',
  C_0800_u052: 'b0e4dbff877e15be965756c626cf4032cde234784eda96655e641c06cd1c6f3a',
  C_0900_u054: '49955abb7ecf422173b257b51a74c63b321768a1ecdf2d0e4a2190db2512a9d6',
  C_1030_u058: '51251d32e3d0156407627eaf37ea036a4ad954fb26b2d9b03bdec1dc1c6e9c2d',
  S_1230_u104: '0b1ef6482c1dd97dcea23d36c996999012fd9cf19fbb4b74b5f03126840946f7',
  S_1430_u108: 'c5c5c3fc5263ac68f4fd9096bd706fda15426ba5dd241bcefbb6ec2475c8ea60',
  S_2100_u121: 'edb67443d05126de3cd4fd855bd6ca7ff6d09a11a3fda24086117e1d526fbce3',
  H_0630_u133: '8a3e561509d0b37af34c92637bbe1f11a4a16d8763ebcbb212f4a192bf1fe9bf',
  H_1030_u141: '7b31335f76983352be18a9ace003504f5b247138eb43b1a2fe50a04ed9fd4f3b',
  H_2030_u162: '2596debc8b1a508bf945b7317c71dd7d400d68917f20f432423bb5962dc73a44',
  Y_1200_u184: 'f342b96f613df483894f62e6ed0d4af8cc41f507f513845d818758792f60bc4f',
  Y_1300_u186: '72013ad2893dba18c7066210d2d4239167ccc857b75f44c8d33999ad1bb859ea',
  Y_1900_u199: '9fa7f224f04f4478ed57dfdd642173ab99b50891ef57ae6f0e8926a84df77c76',
  Y_2345_u210: '2d9d8f81ed0e1e4cca434fa9da33b6d5ea7f438501979332618b133b179ab9a7',
  A_2200_u249: 'beae67b725675b81b3dcc7d3543c9453ccce8d588673982d69901aa529d54eb3',
  Sy_1630_u321: 'e5aa1425e5c6a3f5a5401f6a2f1549d397744dd97d7a9654f7dddc059f449ef9',
  Sy_2030_u330: '2d27d46ae6e9a64d620f0f1e0a9d7f0d5b057c5191eff7b003927961657c5d03',
  M_0800_u346: '8d86e805c49efa0644abeb524a933ffc21415f1fb0be605f83eb55765a738e35',
  M_2000_u370: '2c8070ef64661753463a4c75e4a3e9585bc58e8a97916a2907133ec06ec30f89',
  M_2200_u375: 'c26322f4df3bd680d275a6f3359cd633c933963f7cbabe53ea0c1a05d2c05e62',
  Rin_0000_u401: 'fd41a749e2188cbc8bacea2048e9def7fe8ab4a5dab3ad88706fce47da8763b6',
  Rin_1315_u402: '9c960d8b5b46e91d7c9888d4f30d4a947ab98a1ab4a4a2745971d5a02ade961c',
  Rin_1915_u403: '231b55fa74cfb98943bb07f496aac1f7c64568d65ce539102e03ea8481b715fb',
  Y_1315_u405: '2b8ead882e9868f374af345fe1009b020272a4b861e3faa23e5c7cb0e0ff900a',
  M_1900_u406: '6222dea75cb9e7a8ad8d3180b333e3e03555a8c3bc777ecd1f966ba24f39603e',
  M_1915_u407: '686f32643a4e9ed7aa66acfad2e851f470b998978ea06029371120389df9c980'
};

/** ご指示の確定原稿（人物・時刻・表示セリフ）→ voiceId。列車・船の両方 */
const SCRIPT = [
  ['rin', '00:00', '01:00', 'Room1', 'このAnkiデッキが終わるまでは寝れません。。。でも、眠くなってきました。', 'Rin_0000_u401'],
  ['rin', '12:30', '12:45', 'Dining & Lounge', '何でこの子たちは私に妙なものを食べさせようとするのかしら。。。', 'Rin_1230_u019'], // 【Lunch】前半 15 分（旧：'13:00' まで）
  ['rin', '13:00', '13:15', 'Room1', 'さっきの料理は何だったのかしら。工業用品の味がしました。。。', 'Rin_1300_u020'],
  ['rin', '13:15', '13:30', 'Room1', '勝手にパソコンをいじらないで、Cさん！', 'Rin_1315_u402'],
  ['rin', '19:00', '19:15', 'View Room', 'さっき食べた料理、命の危険を感じました。', 'Rin_1900_u033'],
  ['rin', '19:15', '19:45', 'View Room', 'Demureをdemur？ 私はお淑やかでいたいのに。', 'Rin_1915_u403'],
  ['rin', '20:30', '21:00', 'Dining & Lounge', '待ってください。今度は青色の煙が出るスムージーなんですか！？', 'Rin_2030_u037'],
  ['monkey', '08:00', '08:30', 'View Room', 'Mさん、牛窓オリーブ園に行こうよ！', 'C_0800_u052'],
  ['monkey', '09:00', '09:15', 'Room2', `Sさんは${STAR}先生を${STAR}って700回呼ぶのが今年の目標だって。自分は800回を目指そうかな。`, 'C_0900_u054'], // 【Scouter】終了 09:15（旧：09:30。後半は新しい会話）
  ['monkey', '10:30', '11:00', 'View Room', 'Hさん、閑谷学校に行ったことある？', 'C_1030_u058'],
  ['squirrel', '12:30', '12:45', 'Dining & Lounge', 'お残しはダメでちゅよ〜', 'S_1230_u104'], // 【Lunch】前半 15 分（旧：'13:00' まで）
  ['squirrel', '14:45', '15:00', 'Room2', `リン師匠の🥹✨付きのポスト、初めて見た方はお淑やかな人だと思うかもしれませんね。でも中身は${STAR}なんです。`, 'S_1430_u108'], // 【Nap】開始 14:45（旧：14:30。15 分に短縮）
  ['squirrel', '21:00', '22:00', 'Room2', 'Cさん、北木石は何キロあるんですか？ リン師匠のお家まで運んだら、いい運動になりそうですね。', 'S_2100_u121'],
  ['duck', '06:30', '07:00', 'Dining & Lounge', '「一品」を「ひとしな」と呼ぶか「いっぽん」と呼ぶかで、歴史好きの本気度が分かりますね。', 'H_0630_u133'],
  ['duck', '10:30', '11:00', 'View Room', '閑谷学校はまだなので行きたいですね〜', 'H_1030_u141'],
  ['duck', '20:30', '21:00', 'Dining & Lounge', 'リン先生、こちらはSyさん特製のスムージーです。', 'H_2030_u162'],
  ['dog', '12:00', '12:30', 'Dining & Lounge', 'CさんとSさんに愛されているリンさん😂', 'Y_1200_u184'],
  ['dog', '13:00', '13:15', { train: 'Room2', ship: 'Room3' }, 'CさんとSさんの愛情料理を食らってリンさん疲れてそう', 'Y_1300_u186'],
  ['dog', '13:15', '13:30', { train: 'Room2', ship: 'Room3' }, 'あ、小腹がすく時間に「わんにゃんうさカレー」のカレー、リンさんに食べさせようかな。', 'Y_1315_u405'],
  ['dog', '19:00', '19:15', 'Dining & Lounge', 'リンさん。Hさんに愛情料理を食らった後かな。', 'Y_1900_u451'], // 【Swap4】2026-12-31 の差し替え（旧：'Hさんに愛情料理を食らった後かな。', 'Y_1900_u199'） // 【Talk400】前半 15 分（旧：'19:30' まで）
  ['dog', '23:45', '24:00', { train: 'Room2', ship: 'Room3' }, 'おやすみなさい。明日も楽しい一日になりますように。', 'Y_2345_u210'],
  ['cat', '22:00', '22:15', 'Room3', 'この時間になると夜鳴きそばが恋しくなるわ。この乗り物にも一杯くらい出てこないかしら。', 'A_2200_u249'], // 【Dormy3】前半 15 分（旧：'22:30' まで）
  ['tiger', '16:30', '17:00', 'Dining & Lounge', '牡蠣が入ったお好み焼きですか。作ってみたいですね。', 'Sy_1630_u321'],
  ['tiger', '20:30', '21:00', 'Dining & Lounge', 'リンさん、HさんとDさんにも協力してもらいました。青の煙が出る特製スムージーです。飲んだ感想も聞かせてくださいね。', 'Sy_2030_u330'],
  ['rabbit', '08:00', '08:30', 'View Room', 'Cさんの岡山ツアー、楽しみです〜', 'M_0800_u346'],
  ['rabbit', '19:00', '19:15', 'View Room', '愛されているリンさん😂', 'M_1900_u406'],
  ['rabbit', '19:15', '19:45', 'View Room', 'CさんとSさんが「リンさんのdemureにdemurする」って言ってましたよ。', 'M_1915_u407'],
  ['rabbit', '20:00', '21:00', 'View Room', 'またリンさんが大変な目に遭っている気がします。', 'M_2000_u370'],
  ['rabbit', '22:00', '22:30', 'Room3', 'Cさんから、お淑やかさはannihilateしろって教えてもらったわ。どういう意味かしら。', 'M_2200_u375'],
];
const WHO = { rin: 'Rin', monkey: 'C', squirrel: 'S', duck: 'H', dog: 'Y', cat: 'A', tiger: 'Sy', rabbit: 'M', pony: 'D' };

test('再収録 29 本：受領ファイルのバイト列のまま（sha256）・v5 の命名（voice/v5/<人物>/<人物>_<HHMM>_u<行>.mp3）・重複なし', () => {
  assert.equal(SCRIPT.length, 29);
  assert.equal(Object.keys(RECEIVED).length, 29);
  assert.equal(new Set(Object.values(RECEIVED)).size, 29, '29 本とも別の音声（13:00 と 13:15 の取り違えなし）');
  const uat = Object.entries(manifest).filter(([, e]) => e.audio_source === 'rerecord_uat');
  assert.equal(uat.length, 29);
  for (const [id, e] of uat) {
    const [, who, hhmm] = id.match(/^(Rin|C|S|H|Y|A|D|Sy|M)_(\d{4})_u\d{3}$/);
    assert.equal(e.file, `voice/${who}/${id}.mp3`, id); // 【Slim】音声は人物ごとのフォルダ audio/voice/<人物>/、台帳は data/voice/ へ（2026-12-20）（旧：`voice/v5/${who}/${id}.mp3`）
    assert.equal(WHO[e.character_id], who, id);
    assert.ok(existsSync(root + 'audio/' + e.file) && statSync(root + 'audio/' + e.file).size > 20000, id);
    assert.equal(sha('audio/' + e.file), e.sha256, id);
    assert.equal(e.sha256, RECEIVED[id], `${id}：受領ファイルと同じバイト列`);
    // 日本語・感情タグの元のファイル名はアプリのパスに使わない（ASCII のみ）
    assert.match(e.file, /^[\x21-\x7e]+$/, id);
    if (id === 'Y_1900_u199') { assert.deepEqual([e.usages, e.superseded_by], [[], 'Y_1900_u451']); continue; } // 【Swap4】2026-12-31 に差し替え（ファイルは残す）（旧：この行なし）
    assert.equal(e.usages.length, 2, `${id}：列車・船の両方`);
    assert.equal(e.usages[0].start, id === 'S_1430_u108' ? 885 : +hhmm.slice(0, 2) * 60 + +hhmm.slice(2), id); // 【Nap】S のポストは 14:45 へ移した（ファイル名は収録時のまま）（旧：例外なし）
  }
  // 受領ファイル名（感情タグ付き）は対応表にだけ残す
  assert.equal(Object.keys(UAT.rerecordFiles).length, 29);
});

test('再収録 29 本：人物・時刻・場所・表示セリフ（確定原稿）と音声が一致（列車・船）。感情タグは表示しない・絵文字や特殊文字はそのまま', () => {
  for (const [id, t0, t1, loc, text, vid] of SCRIPT) {
    for (const v of VEH) {
      const s = getResidentState(id, H(t0), v);
      const tag = `${v} ${id} ${t0}`;
      assert.equal(s.startMinutes, H(t0), tag);
      assert.equal(s.endMinutes, H(t1), tag);
      assert.equal(s.location, typeof loc === 'string' ? loc : loc[v], tag);
      assert.equal(s.dialogue, text, tag);
      assert.equal(s.sleeping, false, tag);
      assert.equal(cat.resolve(s, v), vid, tag);
      assert.equal(manifest[vid].display_dialogue, text, tag);
      assert.doesNotMatch(s.dialogue, /\[(laughing|chuckling|yawning|worried|bored|excited)\]/, tag);
    }
  }
  assert.ok(getResidentState('dog', H('12:00'), 'train').dialogue.endsWith('😂'), 'Y の笑い（😂）は残す');
  assert.ok(getResidentState('rabbit', H('19:00'), 'ship').dialogue.endsWith('😂'));
});

test('差し替えた旧音声：manifest とファイルは残し、どの区間からも引かれない（superseded_by）。ほかの音声は無変更', () => {
  const sup = Object.entries(manifest).filter(([, e]) => 'superseded_by' in e);
  assert.equal(sup.length, 26 + 1 + 1 + 5 + 1 + 1 + 1 + 1 + 2 + 4); // 【Swap4】+ 差し替えた旧音声 4 本（旧：+ 4 なし） // 【AromaNight】+ 22:15 の旧音声 2 本（旧：26 + 1 + 1 + 5 + 1 + 1 + 1 + 1） // 【SyBlue】+ Sy 17:00 の旧音声 Sy_1700_r322（旧：26 + 1 + 1 + 5 + 1 + 1 + 1）
  // // 【Final:voice】+ C 20:30 の旧音声 C_2030_r079（旧：26 + 1 + 1 + 5 + 1 + 1）。 【DemureBreaker】+ リンさん 21:00 の旧音声 Rin_2100_r038（旧：26 + 1 + 1 + 5 + 1）。 【UATFix4】+ M 05:30 の旧音声 M_0530_r341（旧：26 + 1 + 1 + 5）。 【Collection】+ C の船の「甲板」版・Rin 07:00・D 14:30・M 13:30・S 20:00 の旧音声（旧：26 + 1 + 1）。 【UATFix3】+ S 10:15 の旧音声 S_1015_r099（旧：26 + 1）。 再収録で差し替え 22（Rin 13:00 の既存音声を含む）+ 削除した行 4（M 七尾城・松本城・Dさん・旧 M 19:30 は差し替え）。【UATFix2】+ S 14:00 の旧音声 S_1400_r107（旧：26）
  const used = new Set();
  for (const v of VEH) for (let m = 0; m < 1440; m++) for (const s of getAllResidentStates(m, v)) { const k = cat.resolve(s, v); if (k) used.add(k); }
  for (const [k, e] of sup) {
    assert.deepEqual(e.usages, [], k);
    assert.ok(!used.has(k), k);
    assert.ok(existsSync(root + 'audio/' + e.file), `${k}：ファイルは消さない`);
    assert.equal(sha('audio/' + e.file), e.sha256, k);
    if (e.superseded_by) assert.ok(manifest[e.superseded_by], k);
  }
  // FullVoiceV5 の manifest の他の音声：ファイル・sha256・人物は同じ（usages は時刻を動かした行だけ変わる）
  const base = JSON.parse(baseText('audio/voice_manifest.json'));
  assert.equal(Object.keys(base).length, 378);
  for (const [k, e] of Object.entries(base)) {
    assert.ok(manifest[k], k);
    assert.equal('audio/' + manifest[k].file, slimPath('audio/' + e.file), k); // 【Slim】人物ごとのフォルダへ移動（中身は同じ）（旧：assert.equal(manifest[k].file, e.file, k)）
    if (k !== '01_rin_normal_04') assert.equal(manifest[k].sha256, e.sha256, k); // 【Slim】01_rin_normal_04 は 2026-12-20 にユーザーが差し替えた版（旧：条件なし）
    assert.equal(manifest[k].character_id, e.character_id, k);
  }
  // 使う音声はすべて実在・既存の 99 本と v5 の 279 本は 1 本も上書きしていない
  for (const k of used) assert.ok(existsSync(root + 'audio/' + manifest[k].file), k);
});

test('時間割：M の運動は 14:00–14:30（既存の運動のセリフ・音声）・七尾城は削除・15:30–16:00 はセリフなしの休憩（自分の部屋）', () => {
  for (const v of VEH) {
    const ex = getResidentState('rabbit', H('14:00'), v);
    assert.deepEqual([ex.startMinutes, ex.endMinutes, ex.location], [840, 870, v === 'train' ? 'Corridor' : 'Aft Observation Deck'], v);
    assert.equal(cat.resolve(ex, v), 'M_1530_r362', '運動のセリフ・音声は既存のまま');
    for (let m = 0; m < 1440; m++) assert.ok(!String(getResidentState('rabbit', m, v).dialogue ?? '').includes('七尾城'), `${v} ${m}`);
    const rest = getResidentState('rabbit', H('15:30'), v);
    assert.deepEqual([rest.startMinutes, rest.endMinutes, rest.location, rest.sleeping, rest.locked], [930, 960, 'Room3', true, false], v);
    assert.match(rest.note, /昼寝/);
    assert.equal(getRoomState('Room3', H('15:30'), v).locked, false, 'A（・Sy）が起きているので Lock しない');
    // M の夜：19:00 / 19:15 / 19:45（お城・既存音声）/ 20:00–21:00
    const castle = getResidentState('rabbit', H('19:45'), v);
    assert.deepEqual([castle.startMinutes, castle.endMinutes, cat.resolve(castle, v)], [1185, 1200, '09_rabbit_normal_09'], v);
    assert.equal(castle.dialogue, '旅先にお城があると気になっちゃいます。天守だけじゃなくて、石垣や堀も見たいんです。');
  }
});

test('時間割：列車 Corridor で同時に運動する住人は常に 1 人以下（S と M の重なりを解消）・船の Aft も同じ route を 2 人で使わない', () => {
  for (let m = 0; m < 1440; m++) {
    const c = getAllResidentStates(m, 'train').filter((s) => s.location === 'Corridor');
    assert.ok(c.length <= 1, `train ${m} ${c.map((s) => s.code)}`);
  }
  assert.deepEqual(getAllResidentStates(H('15:30'), 'train').filter((s) => s.location === 'Corridor').map((s) => s.code), ['S']);
  assert.deepEqual(getAllResidentStates(H('14:00'), 'train').filter((s) => s.location === 'Corridor').map((s) => s.code), ['M']);
  for (const v of VEH) {
    const r = validateResidentSchedule({ vehicle: v });
    assert.ok(r.ok, v);
    assert.equal(r.gaps.length + r.overlaps.length + r.overCapacity.length + r.lockMismatches.length, 0, v);
  }
});

test('C の居場所：08:00 View Room（M と）・10:30 View Room（H と）・16:30 Dining & Lounge（Sy と）。話し相手と同じ場所・同じ時刻', () => {
  for (const v of VEH) {
    for (const [t, partner, loc] of [['08:00', 'rabbit', 'View Room'], ['10:30', 'duck', 'View Room'], ['16:30', 'tiger', 'Dining & Lounge']]) {
      for (let m = H(t); m < H(t) + 30; m++) {
        assert.equal(getResidentState('monkey', m, v).location, loc, `${v} C ${m}`);
        assert.equal(getResidentState(partner, m, v).location, loc, `${v} ${partner} ${m}`);
      }
    }
    assert.equal(cat.resolve(getResidentState('monkey', H('16:30'), v), v), 'C_1630_r070', '日生のかきおこは既存音声のまま（場所だけ変更）');
  }
});

test('リンさんの夜：0:00–1:00 Room1 で起きている（Anki）→ 1:00 から睡眠・Lock。夜中の 15 分のラウンジは 4:30–4:45。ほかの住人の睡眠は変えない', async () => {
  const B = await baseResolver();
  for (const v of VEH) {
    for (let m = 0; m < 60; m++) {
      const s = getResidentState('rin', m, v);
      assert.deepEqual([s.location, s.sleeping], ['Room1', false], `${v} ${m}`);
      assert.equal(getRoomState('Room1', m, v).locked, false);
    }
    for (let m = 60; m < 300; m++) {
      const s = getResidentState('rin', m, v);
      const lounge = m >= 270 && m < 285;
      assert.equal(s.location, lounge ? 'Dining & Lounge' : 'Room1', `${v} ${m}`);
      assert.equal(s.sleeping, !lounge, `${v} ${m}`);
      assert.equal(getRoomState('Room1', m, v).locked, !lounge, `${v} ${m} Lock`);
    }
    assert.equal(cat.resolve(getResidentState('rin', 270, v), v), 'Rin_0030_r003', '夜中のセリフ・音声は既存のまま');
    // ほかの 8 人の 0:00–5:00（睡眠・夜中のラウンジ・Sy の夜の行動）は FullVoiceV5 と同じ
    for (const id of RESIDENT_IDS.filter((x) => x !== 'rin')) for (let m = 0; m < 300; m++) {
      if (id === 'tiger' && m >= 210 && m < 240) continue; // 【UATFix3】Sy 3:30–4:00 は後の修正で Dining & Lounge（tests/uatfix3_phase で確認）
      const a = getResidentState(id, m, v);
      const b = B.getResidentState(id, m, v);
      // 【Collection】船の Room3 は 5:00 に開くので、Y の睡眠の区間の区切り（start / end）は変わる → 睡眠中は場所・睡眠だけ比べる
      if (a.sleeping && b.sleeping) assert.deepEqual([a.location, a.dialogue], [b.location, b.dialogue], `${v} ${id} ${m}`);
      else assert.deepEqual([a.location, a.sleeping, a.dialogue, a.startMinutes, a.endMinutes], [b.location, b.sleeping, b.dialogue, b.startMinutes, b.endMinutes], `${v} ${id} ${m}`);
    }
    assert.equal(B.getResidentState('rin', 30, v).location, 'Dining & Lounge', '戻した版は 0:30 のラウンジ（FullVoiceV5）');
  }
});

test('13:15–13:30 C がリンさんの PC を触る：C はオフィスチェア・リンさんはベッドの上（列車・船）。前後は通常・朝の訪問と夜の跳躍は従来どおり', () => {
  for (const v of VEH) {
    const c = getResidentState('monkey', 795, v);
    const r = getResidentState('rin', 795, v);
    assert.deepEqual([c.location, c.startMinutes, c.endMinutes, r.location], ['Room1', 795, 810, 'Room1'], v);
    // 【UATFix2】13:15–13:30 は専用のセリフ・再収録の音声（旧：13:00–13:15 の既存のセリフ・音声 '02_monkey_normal_06' を流用）
    assert.equal(c.dialogue, `${STAR}先生、このパソコンで岡山ツアーの予約サイト作っていい？`);
    assert.equal(cat.resolve(c, v), 'C_1315_u404');
    assert.equal(cat.resolve(getResidentState('monkey', 780, v), v), '02_monkey_normal_06', '13:00–13:15 は既存のまま');
    assert.equal(getResidentState('monkey', 780, v).location, v === 'train' ? 'Room2' : 'Room2');
    const pc = resolvePlacement(v, 'monkey', 'Room1', c);
    const pr = resolvePlacement(v, 'rin', 'Room1', r);
    assert.ok(pc.ok && pc.event && pc.placement.slot === 'room1-chair', v);
    assert.ok(pr.ok && pr.event && pr.placement.slot === 'room1-bed' && pr.placement.onBed, v);
    // C はリンさんのいつもの席（オフィスチェア）と同じ点・同じ向き
    const chair = v === 'train' ? { x: COMPARTMENTS[0].cx + ROOM1_DESK.chair.dx, z: ROOM1_DESK.chair.z, f: Math.PI / 2 } : { ...cabinXZ(CABINS[0], SHIP_ROOM1_DESK.chair.u, SHIP_ROOM1_DESK.chair.w), f: -Math.PI / 2 };
    assert.ok(Math.hypot(pc.placement.x - chair.x, pc.placement.z - chair.z) < 1e-9, v);
    assert.ok(Math.abs(pc.placement.facing - chair.f) < 1e-9, v);
    if (v === 'ship') {
      const t = cabinXZ(CABINS[0], SHIP_ROOM1_DESK.chair.u + SHIP_ROOM1_DESK.talk.du, SHIP_ROOM1_DESK.chair.w + SHIP_ROOM1_DESK.talk.dw);
      assert.ok(Math.hypot(pc.placement.x + pc.placement.talkOffset.dx - t.x, pc.placement.z + pc.placement.talkOffset.dz - t.z) < 1e-9, 'C に話しかける位置 = リンさんの席の話しかける位置');
    }
    // リンさんはベッドの上（体の半径ぶん内側・上面 0.52）。C と 1 m 以上離れ、話しかける位置どうしも 1 m 以上
    const p = pr.placement;
    const bed = v === 'train'
      ? { x0: COMPARTMENTS[0].cx + ROOM1_DESK.bed.rx0, x1: COMPARTMENTS[0].cx + ROOM1_DESK.bed.rx1, z0: ROOM1_DESK.bed.z0, z1: ROOM1_DESK.bed.z1 }
      : { x0: -5.25 + CAB.bedA.u0, x1: -5.25 + CAB.bedA.u1, z0: CAB.bedA.w0, z1: CAB.bedA.w1 };
    assert.ok(p.x - 0.3 > bed.x0 && p.x + 0.3 < bed.x1 && p.z > bed.z0 + 0.1 && p.z < bed.z1 - 0.1, `${v} bed ${JSON.stringify(p)}`);
    assert.equal(p.y, 0.52);
    assert.ok(Math.hypot(p.x - pc.placement.x, p.z - pc.placement.z) > 1.5, v);
    const a1 = { x: p.x + p.talkOffset.dx, z: p.z + p.talkOffset.dz };
    const a2 = { x: pc.placement.x + pc.placement.talkOffset.dx, z: pc.placement.z + pc.placement.talkOffset.dz };
    assert.ok(Math.hypot(a1.x - a2.x, a1.z - a2.z) > 1.0, `${v} talk anchors`);
    // リンさんはオフィスチェア（C）の方を向く
    const want = Math.atan2(-(pc.placement.x - p.x), -(pc.placement.z - p.z));
    // 【UATFix2】列車はベッドの長辺に浅く腰掛け、部屋の中央の方（少しだけオフィスチェアの方）を向く（旧：列車もオフィスチェアの方を向く）
    if (v === 'ship') assert.ok(Math.abs(p.facing - want) < 1e-9);
    else assert.ok(p.facing < 0 && p.facing > want, `${p.facing} ${want}`);
    // 前後（13:00–13:15・13:30–）は通常の置き場所
    for (const m of [794, 810]) {
      const s = getResidentState('rin', m, v);
      assert.equal(resolvePlacement(v, 'rin', s.location, s).home, true, `${v} rin ${m}`);
    }
    assert.equal(getResidentState('monkey', 810, v).location, 'Room2', v);
    // 朝の訪問（9:30–10:30）・夜（20:00–20:30・跳躍 20:15–）の C はベッドの上のまま
    for (const m of [600, 1215]) {
      const s = getResidentState('monkey', m, v);
      const pl = resolvePlacement(v, 'monkey', 'Room1', s);
      assert.equal(pl.placement.slot, 'room1-bed', `${v} C ${m}`);
      assert.equal(resolvePlacement(v, 'rin', 'Room1', getResidentState('rin', m, v)).home, true);
    }
    assert.equal(eventState(v, getAllResidentStates(795, v)).bounce, false, '13:15 は跳ねない');
  }
  assert.ok(ROOM_EVENT_PLACEMENTS.train.Room1.monkey && ROOM_EVENT_PLACEMENTS.ship.Room1.rin);
});

test('置き場所：25,920 件で同時にいる住人が重ならない（C の View Room 10:30 は sofa-3・Lounge 16:30 は Sy の隣の席）', () => {
  for (const v of VEH) {
    const r = validateResidentPlacements(v);
    assert.ok(r.ok, `${v} ${JSON.stringify(r.overlaps.slice(0, 5))}`);
  }
  const t = resolvePlacement('train', 'monkey', 'View Room', getResidentState('monkey', H('10:30'), 'train'));
  assert.equal(t.placement.slot, 'sofa-3');
  assert.equal(resolvePlacement('train', 'monkey', 'View Room', getResidentState('monkey', H('08:00'), 'train')).placement.slot, 'sofa-2');
  const l = resolvePlacement('train', 'monkey', 'Dining & Lounge', getResidentState('monkey', H('16:30'), 'train')).placement;
  const sy = RESIDENT_PLACEMENTS.train['Dining & Lounge'].tiger;
  assert.ok(Math.hypot(l.x - sy.x, l.z - sy.z) < 1.2 && Math.hypot(l.x - sy.x, l.z - sy.z) > BODY_RADIUS.monkey + BODY_RADIUS.tiger);
  const ls = resolvePlacement('ship', 'monkey', 'Dining & Lounge', getResidentState('monkey', H('16:30'), 'ship')).placement;
  const sys = RESIDENT_PLACEMENTS.ship['Dining & Lounge'].tiger;
  assert.ok(Math.hypot(ls.x - sys.x, ls.z - sys.z) < 1.6);
  // 12:00 の C（lounge-3）は従来どおり
  assert.equal(resolvePlacement('train', 'monkey', 'Dining & Lounge', getResidentState('monkey', 720, 'train')).placement.slot, 'lounge-3');
});

test('煙の色：12:00 赤・15:00 紫・18:00 緑・20:30 青（見た目の色相が紫・緑・赤と 50° 以上違う）。スムージーの煙の動き（乱数の種）・グラス・量は変えない', () => {
  const hue = (hex) => { const h = {}; new THREE.Color(hex).getHSL(h, THREE.SRGBColorSpace); return h.h * 360; }; // 見た目の色相（sRGB の 16 進表記どおり）
  const dist = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
  const HU = Object.fromEntries(Object.entries(SMOKE_STYLE.colors).map(([k, [c]]) => [k, hue(c)]));
  assert.deepEqual(Object.keys(SMOKE_STYLE.colors), ['red', 'green', 'purple', 'blue', 'steam']); // 【YearEnd】+ 年越しそばの白い湯気（旧：['red', 'green', 'purple', 'blue']）
  assert.deepEqual([...SMOKE_STYLE.colors.red], ['#f03a22', '#ff6a3d']);
  assert.deepEqual([...SMOKE_STYLE.colors.green], ['#62dc2a', '#a6f04a']);
  assert.deepEqual([...SMOKE_STYLE.colors.purple], ['#9b3cf0', '#c47cff']);
  for (const k of ['red', 'green', 'purple']) assert.ok(dist(HU.blue, HU[k]) > 50, `${k} ${JSON.stringify(HU)}`);
  for (const [k] of Object.entries(SMOKE_STYLE.colors)) assert.ok(dist(hue(SMOKE_STYLE.colors[k][1]), HU.blue) > 50 || k === 'blue' || k === 'steam', k); // 【YearEnd】湯気は白（色相なし）なので対象外（旧：k === 'blue' のみ）
  const rinSmoke = (m, v) => MEAL_SMOKE[resolveMealType(getResidentState('rin', m, v))] ?? null;
  for (const v of VEH) {
    assert.equal(rinSmoke(720, v), 'red');
    assert.equal(rinSmoke(900, v), 'purple');
    assert.equal(rinSmoke(1080, v), 'green');
    assert.equal(rinSmoke(1230, v), 'blue');
    assert.equal(rinSmoke(1259, v), 'blue');
    assert.equal(rinSmoke(1260, v), null);
  }
  // 同じ乱数の種 → 青の煙柱の puff の動きは旧の緑のスムージーと同じ
  const g = new SmokePlume(THREE, 'green');
  const b = new SmokePlume(THREE, 'blue');
  assert.deepEqual(b.seeds, g.seeds);
  g.dispose?.();
  b.dispose?.();
});

test('列車 Corridor 先頭側の外壁の継ぎ目：後ろの壁の厚み（x -8.12〜-8.0）の左舷の外壁を床から降り口のまぐさまで塞ぐ。当たり判定・通路は変えない', () => {
  const src = read('js/interior/viewroom.js');
  assert.match(src, /b\.B\('plaster', w0, w1, 0, D\.h, z1, z1 \+ WALL\);/);
  assert.match(src, /b\.finish\('z', z1, -1, w0, w1\);/);
  // 戻した版との差分は 4 行の追加だけ（b.coll・家具・扉は変えない）
  const base = revertUATFix(src);
  const added = src.split('\n').filter((l) => !base.split('\n').includes(l));
  assert.equal(added.length, 4);
  assert.ok(added.every((l) => !/coll\(|stairWell|plate\(/.test(l)));
  // 塞ぐ範囲は外壁の厚みの中だけ（View Room の内面 z1 = 4.3 より外・降り口 STAIR の通路 z 3.1〜4.3 に入らない）
  assert.equal(VIEW.z1, 4.3);
  assert.equal(VIEW.x1, -8.12);
  assert.equal(VIEW.rearWall, -8.0);
  assert.equal(WALL, 0.12);
});

test('差分の範囲：UATFix で変えた production の既存ファイルは 6 つ（schedule の生成物・voice manifest・料理の煙 2・置き場所・View Room）', () => {
  assert.deepEqual([...UATFIX_CHANGED_FILES].sort(), ['audio/voice_manifest.json', 'js/interior/data/residentschedule.js', 'js/interior/mealvisual.js', 'js/interior/residentplacement.js', 'js/interior/viewroom.js', 'js/mealprops.js']);
  for (const f of UATFIX_CHANGED_FILES) baseText(f); // 差分を戻すと 81b91b7 の版と同一（md5）
  // 受領した master CSV は無改変（81b91b7 と同じ md5）
  assert.equal(md5(readFileSync(root + 'data/voice/fse_fish_audio_master.csv')), '258bae2d9ac3aad58d7bb8cdc28bc1dc'); // 【Slim】台帳は data/voice/（旧：data/voice_v5/）
});
