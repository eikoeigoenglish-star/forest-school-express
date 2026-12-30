// 【UATFix2】本番 UAT 後の追加修正：列車 Room1 のベッドに座るリンさんの位置・C 13:15 の専用セリフと音声・リンさん 07:00 の字幕・S 14:00 の再収録
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdtempSync, mkdirSync, writeFileSync, copyFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VoiceCatalog } from '../js/audio/voicecatalog.js';
import { getResidentState, RESIDENT_IDS } from '../js/residentschedule.js';
import { resolvePlacement, ROOM_EVENT_PLACEMENTS } from '../js/interior/residentplacement.js';
import { ROOM1_DESK, COMPARTMENTS } from '../js/interior/layout.js';
import { UATFIX2_CHANGED_FILES, revertUATFix2 } from './fixtures/uatfix2/revert.mjs';
import { revertUATFix3 } from './fixtures/uatfix3/revert.mjs'; // 【UATFix3】

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (f) => readFileSync(root + f, 'utf8');
const sha = (p) => createHash('sha256').update(readFileSync(root + p)).digest('hex');
const md5 = (x) => createHash('md5').update(x).digest('hex');
const manifest = JSON.parse(read('audio/voice_manifest.json'));
const cat = new VoiceCatalog(manifest);
const STAR = '⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️';
const VEH = ['train', 'ship'];
/** 受領した 2 本の sha256（バイト列のままコピーしたことの確認） */
const RECEIVED = {
  C_1315_u404: 'dd88fd0cf10bd143dea3fb370de0d2f4b1c6dc446024c0f3eac5e007eeb792b3',
  S_1400_u107: 'b7a315a19b1e88d79274af4e947f285b30c75b8be2360d4a23c2ff4ac68e742f',
};
/** UATFix の版（f82c6af）の md5：UATFix2 の差分を戻すと一致する */
const BASE_MD5 = {
  'audio/voice_manifest.json': '9bcfe9076f25e0fbf13b8e2ad2b40df3',
  'js/interior/data/residentschedule.js': 'bddbfa9cb0db24be5c1dc96407f409c4',
  'js/interior/residentplacement.js': '9e5e80127b18838e7657679f76b3bfb9',
};
const baseText = (f) => { const t = revertUATFix2(read(f)); assert.equal(md5(t), BASE_MD5[f], f); return t; };
// 【UATFix3】UATFix2 の版（後の UATFix3 の差分を戻したもの）。差分の範囲の確認は「UATFix2 の版 ↔ UATFix の版」で行う
const v2Text = (f) => revertUATFix3(read(f));
async function v2Resolver() {
  const d = mkdtempSync(join(tmpdir(), 'uatfix2v2-'));
  mkdirSync(join(d, 'js/interior/data'), { recursive: true });
  copyFileSync(root + 'js/residentschedule.js', join(d, 'js/residentschedule.js'));
  copyFileSync(root + 'js/scheduleclock.js', join(d, 'js/scheduleclock.js'));
  writeFileSync(join(d, 'js/interior/data/residentschedule.js'), v2Text('js/interior/data/residentschedule.js'));
  return import('file://' + join(d, 'js/residentschedule.js'));
}
async function baseResolver() {
  const d = mkdtempSync(join(tmpdir(), 'uatfix2-'));
  mkdirSync(join(d, 'js/interior/data'), { recursive: true });
  copyFileSync(root + 'js/residentschedule.js', join(d, 'js/residentschedule.js'));
  copyFileSync(root + 'js/scheduleclock.js', join(d, 'js/scheduleclock.js'));
  writeFileSync(join(d, 'js/interior/data/residentschedule.js'), baseText('js/interior/data/residentschedule.js'));
  return import('file://' + join(d, 'js/residentschedule.js'));
}

test('音声 2 本：受領ファイルのバイト列のまま・命名は前回までと同じ規則・列車と船の両方の区間', () => {
  for (const [id, h] of Object.entries(RECEIVED)) {
    const e = manifest[id];
    const who = id.split('_')[0];
    assert.equal(e.file, `voice/${who}/${id}.mp3`); // 【Slim】音声は人物ごとのフォルダ audio/voice/<人物>/、台帳は data/voice/ へ（2026-12-20）（旧：`voice/v5/${who}/${id}.mp3`）
    assert.ok(existsSync(root + 'audio/' + e.file));
    assert.equal(sha('audio/' + e.file), h, id);
    assert.equal(e.sha256, h, id);
    assert.equal(e.audio_source, 'rerecord_uat2');
    assert.deepEqual(e.usages.map((u) => u.vehicle).sort(), ['ship', 'train']);
  }
  assert.equal(Object.values(manifest).filter((e) => e.audio_source === 'rerecord_uat2').length, 2);
});

test('C 13:15–13:30：専用のセリフ・音声（列車・船）。13:00–13:15 の既存のセリフ・音声とリンさんの「勝手にパソコンを…」はそのまま', () => {
  for (const v of VEH) {
    const c = getResidentState('monkey', 795, v);
    assert.deepEqual([c.location, c.startMinutes, c.endMinutes], ['Room1', 795, 810]);
    assert.equal(c.dialogue, `${STAR}先生、このパソコンで岡山ツアーの予約サイト作っていい？`);
    assert.equal(cat.resolve(c, v), 'C_1315_u404');
    const c0 = getResidentState('monkey', 780, v);
    assert.equal(c0.dialogue, `${STAR}先生、何してるのかな。ちょっと遊びに行ってこよっと。`);
    assert.equal(cat.resolve(c0, v), '02_monkey_normal_06');
    assert.deepEqual(manifest['02_monkey_normal_06'].usages.map((u) => [u.vehicle, u.start, u.end, u.location]).sort(), [['ship', 780, 795, 'Room2'], ['train', 780, 795, 'Room2']]);
    const r = getResidentState('rin', 795, v);
    assert.equal(r.dialogue, '勝手にパソコンをいじらないで、Cさん！');
    assert.equal(cat.resolve(r, v), 'Rin_1315_u402');
    // 配置・演出はそのまま（C はオフィスチェア・リンさんはベッド）
    assert.equal(resolvePlacement(v, 'monkey', 'Room1', c).placement.slot, 'room1-chair');
    assert.equal(resolvePlacement(v, 'rin', 'Room1', r).placement.slot, 'room1-bed');
  }
});

test('リンさん 07:00：字幕は「さて、AIエージェントに今日は何をさせようかしら。」（列車・船）。音声・時間帯・場所は変えない', () => {
  for (const v of VEH) {
    const s = getResidentState('rin', 420, v);
    assert.equal(s.dialogue, 'さて、AIエージェントに今日は何をさせようかしら。');
    assert.deepEqual([s.location, s.startMinutes, s.endMinutes], ['Room1', 420, 450]);
    assert.equal(cat.resolve(s, v), 'Rin_0700_u008'); // 【Collection】字幕どおりの読みで再収録（旧：既存音声 '01_rin_normal_03'。ファイルは残す）
  }
  assert.equal(sha('audio/voice/Rin/01_rin_normal_03.mp3'), manifest['01_rin_normal_03'].sha256); // 【Slim】音声は人物ごとのフォルダ audio/voice/<人物>/、台帳は data/voice/ へ（2026-12-20）（旧：'audio/voice/01_rin_normal_03.mp3'）
});

test('S 14:00：再収録の音声（列車・船）。字幕はフランス語表記（marche / marché）のまま。旧音声は残して使わない', () => {
  const text = 'フランス語でmarcheは歩くことにも使いますけど、marchéは市場なんですよね。アクセント記号一つで寄り道してしまいます。';
  for (const v of VEH) {
    const s = getResidentState('squirrel', 870, v); // 【Nap】14:30 へ移した（旧：840）
    assert.equal(s.dialogue, text);
    assert.deepEqual([s.location, s.startMinutes, s.endMinutes], ['Room2', 870, 885]); // 【Nap】（旧：840, 870）
    assert.equal(cat.resolve(s, v), 'S_1400_u107');
    assert.doesNotMatch(s.dialogue, /マルシュ|マルシェ/);
  }
  assert.ok(text.includes('marché') && text.normalize('NFC') === text);
  assert.equal(manifest.S_1400_u107.display_dialogue, text);
  assert.equal(manifest.S_1400_r107.superseded_by, 'S_1400_u107');
  assert.deepEqual(manifest.S_1400_r107.usages, []);
  assert.ok(existsSync(root + 'audio/' + manifest.S_1400_r107.file), '旧音声のファイルは消さない');
});

test('列車 Room1：ベッドに浅く腰掛ける（腰はベッドの上・ひざは部屋側の長辺の外・足元の角から離す）。船の位置は前回のまま', () => {
  const p = ROOM_EVENT_PLACEMENTS.train.Room1.rin.placement;
  const cx = COMPARTMENTS[0].cx;
  const bed = { x0: cx + ROOM1_DESK.bed.rx0, x1: cx + ROOM1_DESK.bed.rx1, z0: ROOM1_DESK.bed.z0, z1: ROOM1_DESK.bed.z1 };
  assert.equal(p.y, 0.52, '腰の高さ = マットレスの上面（座る姿勢・足の長さは同じ → 足は床）');
  assert.ok(p.z - bed.z0 >= 0.15 && p.z - bed.z0 <= 0.25, `浅く座る：長辺の縁から ${(p.z - bed.z0).toFixed(2)} m`);
  assert.ok(p.x - 0.32 > bed.x0 && p.x + 0.32 < bed.x1, '体はベッドの上（体の半径 0.32 m）');
  const fwd = { x: -Math.sin(p.facing), z: -Math.cos(p.facing) };
  assert.ok(fwd.z < -0.9, '部屋の中央の方（-Z）を向く');
  const knee = { x: p.x + fwd.x * 0.45, z: p.z + fwd.z * 0.45 };
  assert.ok(knee.z < bed.z0, 'ひざはベッドの長辺の外');
  assert.ok(bed.x1 - knee.x > 0.4 && bed.x1 - p.x > 0.75, '足元の角（x1, z0）から離れる（ひざ掛けを角が貫通しない）');
  // 話しかける位置はベッドの手前の床・C の話しかける位置と 1 m 以上
  const a = { x: p.x + p.talkOffset.dx, z: p.z + p.talkOffset.dz };
  assert.ok(a.z < bed.z0 - 0.4);
  const c = ROOM_EVENT_PLACEMENTS.train.Room1.monkey.placement;
  assert.ok(Math.hypot(a.x - (c.x + c.talkOffset.dx), a.z - (c.z + c.talkOffset.dz)) > 1.0);
  // 船は前回（UATFix）のまま
  const s = ROOM_EVENT_PLACEMENTS.ship.Room1.rin.placement;
  assert.deepEqual([s.x, s.y, s.z, +s.facing.toFixed(6), s.talkOffset.dx, s.talkOffset.dz], [-4.3, 0.52, 0.675, +Math.atan2(-(-4.63 - -4.3), -(2.2 - 0.675)).toFixed(6), 1.1, 0.03]);
  // 通常の席（睡眠・ほかの時刻）は変わらない：13:15–13:30 だけ
  for (const m of [60, 794, 810, 1215]) {
    const st = getResidentState('rin', m, 'train');
    assert.equal(resolvePlacement('train', 'rin', st.location, st).home, true, `${m}`);
  }
});

test('差分の範囲：変えたのは schedule の生成物・voice manifest・置き場所の 3 ファイル。schedule の変更は C 13:15 のセリフだけ', async () => {
  assert.deepEqual([...UATFIX2_CHANGED_FILES].sort(), ['audio/voice_manifest.json', 'js/interior/data/residentschedule.js', 'js/interior/residentplacement.js']);
  for (const f of UATFIX2_CHANGED_FILES) baseText(f);
  const B = await baseResolver();
  const N = await v2Resolver(); // 【UATFix3】旧：今の resolver（getResidentState）
  const diff = [];
  for (const v of VEH) for (const id of RESIDENT_IDS) for (let m = 0; m < 1440; m++) {
    const a = N.getResidentState(id, m, v);
    const b = B.getResidentState(id, m, v);
    if (JSON.stringify([a.location, a.sleeping, a.locked, a.dialogue, a.startMinutes, a.endMinutes]) !== JSON.stringify([b.location, b.sleeping, b.locked, b.dialogue, b.startMinutes, b.endMinutes])) diff.push(`${v} ${id} ${m}`);
  }
  assert.equal(diff.length, 2 * 15);
  assert.ok(diff.every((d) => / monkey (79[5-9]|80\d)$/.test(d)), diff.slice(0, 3).join(','));
  // manifest：追加 2 本・S 14:00 の旧音声・C 13:00 の usages（13:15 の流用をやめた）以外は同じ
  const base = JSON.parse(baseText('audio/voice_manifest.json'));
  const v2 = JSON.parse(v2Text('audio/voice_manifest.json')); // 【UATFix3】旧：manifest（今の版）
  const changed = Object.keys(v2).filter((k) => JSON.stringify(v2[k]) !== JSON.stringify(base[k])).sort();
  assert.deepEqual(changed, ['02_monkey_normal_06', 'C_1315_u404', 'S_1400_r107', 'S_1400_u107']);
});
