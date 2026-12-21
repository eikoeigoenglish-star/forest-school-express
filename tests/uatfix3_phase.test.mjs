// 【UATFix3】10:15–10:30 Room 1：リンさん・C・S の 3 人でしりとり（セリフ・音声 3 本・リンさんはベッド・C は窓側に立つ・S は従来の位置）
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdtempSync, mkdirSync, writeFileSync, copyFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VoiceCatalog } from '../js/audio/voicecatalog.js';
import { getResidentState, RESIDENT_IDS } from '../js/residentschedule.js';
import { resolvePlacement, VISITOR_PLACEMENTS, PLAY_PLACEMENTS, BODY_RADIUS } from '../js/interior/residentplacement.js';
import { ROOM1_DESK, COMPARTMENTS } from '../js/interior/layout.js';
import { CAB } from '../js/interior/shiplayout.js';
import { UATFIX3_CHANGED_FILES, revertUATFix3 } from './fixtures/uatfix3/revert.mjs';
import { revertCollection } from './fixtures/collection/revert.mjs'; // 【Collection】

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (f) => readFileSync(root + f, 'utf8');
const sha = (p) => createHash('sha256').update(readFileSync(root + p)).digest('hex');
const md5 = (x) => createHash('md5').update(x).digest('hex');
const manifest = JSON.parse(read('audio/voice_manifest.json'));
const cat = new VoiceCatalog(manifest);
const VEH = ['train', 'ship'];
/** 確定文言・受領した 3 本の sha256（バイト列のままコピー） */
const LINES = {
  rin: ['じゃあ、しりとりでもしましょうか。「りんご」からですよ。', 'Rin_1015_u408', 'a84aaeae06c649b1aefc7df022b402fdc8ebbb2ac3eaaa2c8e1af82ab108124a'],
  monkey: ['ゴリラ！ ラッコ！ こ、こ、後楽園！ あっ、しまった！', 'C_1015_u409', '8be94fd875d8fd064adc39531a93e48534799f11692dd4249ecae0a1bc7da18a'],
  squirrel: ['Cパイセン、岡山愛が強すぎて負けちゃいましたね。もう一回やりましょうか。', 'S_1015_u099', '11e099a9c15ee72f511463693648b18fd08c406072259ef3a2fec048861f11ed'],
};
/** UATFix2 の版（e7aeb19）の md5：UATFix3 の差分を戻すと一致する */
const BASE_MD5 = {
  'audio/voice_manifest.json': '1df3ffb423433c05b5ae95f149377eda',
  'js/interior/data/residentschedule.js': 'dccc21f7e3a7ca5c4527634940169c6d',
  'js/interior/residentplacement.js': '1d708669d1a8e234d4f0a7033cec327a',
};
const baseText = (f) => { const t = revertUATFix3(read(f)); assert.equal(md5(t), BASE_MD5[f], f); return t; };

test('10:15–10:30 Room1：3 人の字幕は確定文言・音声は受領した 3 本（正しい人物・時間帯・列車と船の両方・バイト列のまま）', () => {
  for (const [id, [text, vid, h]] of Object.entries(LINES)) {
    const e = manifest[vid];
    assert.equal(e.character_id, id);
    assert.equal(e.file, `voice/${vid.split('_')[0]}/${vid}.mp3`); // 【Slim】音声は人物ごとのフォルダ audio/voice/<人物>/、台帳は data/voice/ へ（2026-12-20）（旧：`voice/v5/${vid.split('_')[0]}/${vid}.mp3`）
    assert.ok(existsSync(root + 'audio/' + e.file));
    assert.equal(sha('audio/' + e.file), h, vid);
    assert.equal(e.sha256, h);
    assert.equal(e.audio_source, 'rerecord_uat3');
    assert.equal(e.display_dialogue, text);
    for (const v of VEH) {
      for (const m of [615, 629]) {
        const s = getResidentState(id, m, v);
        assert.deepEqual([s.location, s.startMinutes, s.endMinutes, s.sleeping], ['Room1', 615, 630, false], `${v} ${id} ${m}`);
        assert.equal(s.dialogue, text);
        assert.equal(cat.resolve(s, v), vid);
      }
    }
    assert.deepEqual(e.usages.map((u) => [u.vehicle, u.start, u.end, u.location]).sort(), [['ship', 615, 630, 'Room1'], ['train', 615, 630, 'Room1']]);
  }
  // S の旧音声（お仕事が終わるまで待ちましょう）は残して使わない
  assert.equal(manifest.S_1015_r099.superseded_by, 'S_1015_u099');
  assert.deepEqual(manifest.S_1015_r099.usages, []);
});

test('10:00–10:15 は前のまま（セリフ・音声・区間）。10:30 からも前のまま', () => {
  const want = { rin: 'Rin_1000_r014', monkey: 'C_1000_r056', squirrel: 'S_1000_r098' };
  for (const v of VEH) {
    for (const [id, vid] of Object.entries(want)) {
      const s = getResidentState(id, 600, v);
      assert.deepEqual([s.location, s.startMinutes, s.endMinutes], ['Room1', 600, 615], `${v} ${id}`);
      assert.equal(cat.resolve(s, v), vid);
      assert.equal(s.dialogue, manifest[vid].display_dialogue);
      assert.equal(resolvePlacement(v, id, 'Room1', s).home, id === 'rin', `${v} ${id}：10:00 の置き場所は従来どおり`);
    }
    assert.equal(getResidentState('monkey', 570, v).location, 'Room1', '9:30 から訪問');
    assert.notEqual(getResidentState('monkey', 630, v).location, 'Room1', '10:30 で訪問は終わる');
    assert.notEqual(getResidentState('squirrel', 630, v).location, 'Room1');
  }
});

test('10:15–10:30 の置き場所：リンさんはベッドに座る・C は窓側の床に立ってリンさんを向く・S は従来の位置。3 人は重ならず、話しかける位置も取り違えない', () => {
  for (const v of VEH) {
    const pl = Object.fromEntries(['rin', 'monkey', 'squirrel'].map((id) => [id, resolvePlacement(v, id, 'Room1', getResidentState(id, 620, v))]));
    const r = pl.rin.placement, c = pl.monkey.placement, s = pl.squirrel.placement;
    assert.equal(r.slot, 'room1-bed');
    assert.equal(r.y, 0.52);
    const bed = v === 'train'
      ? { x0: COMPARTMENTS[0].cx + ROOM1_DESK.bed.rx0, x1: COMPARTMENTS[0].cx + ROOM1_DESK.bed.rx1, z0: ROOM1_DESK.bed.z0, z1: ROOM1_DESK.bed.z1 }
      : { x0: -5.25 + CAB.bedA.u0, x1: -5.25 + CAB.bedA.u1, z0: CAB.bedA.w0, z1: CAB.bedA.w1 };
    assert.ok(r.x > bed.x0 && r.x < bed.x1 && r.z > bed.z0 && r.z < bed.z1, `${v} rin on bed`);
    // 浅く腰掛ける：腰は部屋側の長辺（列車 z0・船 z1）から 0.15〜0.25 m・ひざ（正面 0.45 m）は長辺の外 → マットレスの縁がひざ掛けを貫通しない
    const edge = v === 'train' ? bed.z0 : bed.z1;
    assert.ok(Math.abs(r.z - edge) >= 0.15 && Math.abs(r.z - edge) <= 0.25, `${v} shallow ${r.z}`);
    const knee = { x: r.x - Math.sin(r.facing) * 0.45, z: r.z - Math.cos(r.facing) * 0.45 };
    assert.ok(v === 'train' ? knee.z < bed.z0 : knee.z > bed.z1, `${v} knee outside ${JSON.stringify(knee)}`);
    assert.ok(knee.x > bed.x0 + 0.3 && knee.x < bed.x1 - 0.3, `${v} 角から離れる`);
    assert.equal(c.slot, 'room1-window');
    assert.equal(c.y, 0, 'C は床に立つ');
    assert.ok(c.z < 0.6, 'C は窓側（外壁 z = 0 の近く）');
    assert.ok(Math.abs(c.facing - Math.atan2(-(r.x - c.x), -(r.z - c.z))) < 1e-9, 'C はリンさんの方を向く');
    if (v === 'ship') assert.ok(c.x > bed.x1 + 0.2, 'C はベッドの足元の先（ベッドに掛からない）');
    assert.deepEqual(s, VISITOR_PLACEMENTS[v].Room1.squirrel, 'S は従来の位置');
    // 重ならない・話しかける位置は 1 m 以上離れる
    const pts = { rin: r, monkey: c, squirrel: s };
    const ids = Object.keys(pts);
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
      const a = pts[ids[i]], b = pts[ids[j]];
      assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > BODY_RADIUS[ids[i]] + BODY_RADIUS[ids[j]] + 0.3, `${v} ${ids[i]}+${ids[j]}`);
    }
    const anchor = (p) => (p.talkOffset ? { x: p.x + p.talkOffset.dx, z: p.z + p.talkOffset.dz } : null);
    const ar = anchor(r), ac = anchor(c);
    assert.ok(ar && ac);
    assert.ok(Math.hypot(ar.x - ac.x, ar.z - ac.z) > 1.0, `${v} rin / C anchors`);
    // S の話しかける位置（talkOffset・talkAhead なし → S の位置そのもの）とも 0.9 m 以上
    const sa = { x: s.x, z: s.z };
    for (const a of [ar, ac]) assert.ok(Math.hypot(a.x - sa.x, a.z - sa.z) > 0.9, `${v} S anchor`);
  }
  assert.ok(PLAY_PLACEMENTS.train.Room1.rin && PLAY_PLACEMENTS.ship.Room1.monkey);
});

test('Sy：3:30–4:00・22:30–24:00 は Dining & Lounge（列車・船）。セリフ・音声・時刻は同じ。22:00–22:30 の散歩と 3:00–3:30 の運動は従来どおり', () => {
  for (const v of VEH) {
    for (const [t0, t1, vid] of [[210, 240, 'Sy_0330_r304'], [1350, 1380, 'Sy_2230_r334'], [1380, 1410, 'Sy_2300_r335'], [1410, 1440, 'Sy_2330_r336']]) {
      for (const m of [t0, t0 + 15, t1 - 1]) {
        const s = getResidentState('tiger', m, v);
        assert.deepEqual([s.location, s.startMinutes, s.endMinutes, s.sleeping], ['Dining & Lounge', t0, t1, false], `${v} ${m}`);
        assert.equal(cat.resolve(s, v), vid);
        assert.equal(resolvePlacement(v, 'tiger', s.location, s).ok, true);
      }
    }
    const walk = v === 'train' ? 'Corridor' : 'Aft Observation Deck';
    assert.equal(getResidentState('tiger', 180, v).location, walk);
    assert.equal(getResidentState('tiger', 1320, v).location, walk);
  }
});

test('差分の範囲：変えたのは schedule の生成物・voice manifest・置き場所の 3 ファイル。schedule の差は 10:15–10:30 の Room1 の 3 人と Sy の夜の場所だけ', async () => {
  assert.deepEqual([...UATFIX3_CHANGED_FILES].sort(), ['audio/voice_manifest.json', 'js/interior/data/residentschedule.js', 'js/interior/residentplacement.js']);
  for (const f of UATFIX3_CHANGED_FILES) baseText(f);
  const d = mkdtempSync(join(tmpdir(), 'uatfix3-'));
  mkdirSync(join(d, 'js/interior/data'), { recursive: true });
  copyFileSync(root + 'js/residentschedule.js', join(d, 'js/residentschedule.js'));
  copyFileSync(root + 'js/scheduleclock.js', join(d, 'js/scheduleclock.js'));
  writeFileSync(join(d, 'js/interior/data/residentschedule.js'), baseText('js/interior/data/residentschedule.js'));
  const B = await import('file://' + join(d, 'js/residentschedule.js'));
  // 【Collection】UATFix3 の版（後の会話コレクションの差分を戻したもの）と UATFix2 の版を比べる（旧：今の resolver・manifest）
  const d3 = mkdtempSync(join(tmpdir(), 'uatfix3v3-'));
  mkdirSync(join(d3, 'js/interior/data'), { recursive: true });
  copyFileSync(root + 'js/residentschedule.js', join(d3, 'js/residentschedule.js'));
  copyFileSync(root + 'js/scheduleclock.js', join(d3, 'js/scheduleclock.js'));
  writeFileSync(join(d3, 'js/interior/data/residentschedule.js'), revertCollection(read('js/interior/data/residentschedule.js')));
  const N = await import('file://' + join(d3, 'js/residentschedule.js'));
  const manifest = JSON.parse(revertCollection(read('audio/voice_manifest.json')));
  const sy = (id, m) => id === 'tiger' && ((m >= 210 && m < 240) || m >= 1350); // Sy の夜の Dining & Lounge（3:30–4:00・22:30–24:00）
  const diff = [];
  for (const v of VEH) for (const id of RESIDENT_IDS) for (let m = 0; m < 1440; m++) {
    const a = N.getResidentState(id, m, v);
    const b = B.getResidentState(id, m, v);
    if (JSON.stringify([a.location, a.sleeping, a.locked, a.dialogue, a.startMinutes, a.endMinutes]) !== JSON.stringify([b.location, b.sleeping, b.locked, b.dialogue, b.startMinutes, b.endMinutes])) diff.push([v, id, m]);
  }
  // 10:00–10:15 は区間の終わり（endMinutes）が 10:30 → 10:15 に変わるだけ（セリフ・場所は同じ）
  assert.ok(diff.every(([, id, m]) => (['rin', 'monkey', 'squirrel'].includes(id) && m >= 600 && m < 630) || sy(id, m)), JSON.stringify(diff.slice(0, 3)));
  for (const [v, id, m] of diff.filter(([, id, m]) => sy(id, m))) {
    const a = N.getResidentState(id, m, v), b = B.getResidentState(id, m, v);
    assert.deepEqual([a.dialogue, a.startMinutes, a.endMinutes], [b.dialogue, b.startMinutes, b.endMinutes], 'Sy はセリフ・時刻は同じで場所だけ');
    assert.equal(b.location, v === 'train' ? 'Corridor' : 'Aft Observation Deck');
    assert.equal(a.location, 'Dining & Lounge');
  }
  for (const [v, id, m] of diff.filter(([, id, m]) => m < 615 && !sy(id, m))) {
    const a = N.getResidentState(id, m, v), b = B.getResidentState(id, m, v);
    assert.deepEqual([a.location, a.dialogue, a.startMinutes], [b.location, b.dialogue, b.startMinutes]);
  }
  const base = JSON.parse(baseText('audio/voice_manifest.json'));
  const changed = Object.keys(manifest).filter((k) => JSON.stringify(manifest[k]) !== JSON.stringify(base[k])).sort();
  assert.deepEqual(changed, ['C_1000_r056', 'C_1015_u409', 'Rin_1000_r014', 'Rin_1015_u408', 'S_1015_r099', 'S_1015_u099', 'Sy_0330_r304', 'Sy_2230_r334', 'Sy_2300_r335', 'Sy_2330_r336']);
  // Sy の 4 本は usages の場所だけが Dining & Lounge に変わる（ファイル・sha256・セリフは同じ）
  for (const k of ['Sy_0330_r304', 'Sy_2230_r334', 'Sy_2300_r335', 'Sy_2330_r336']) {
    const { usages: u1, ...a } = manifest[k];
    const { usages: u0, ...b } = base[k];
    assert.deepEqual(a, b, k);
    assert.deepEqual(u1.map((u) => [u.vehicle, u.start, u.end, u.location]), u0.map((u) => [u.vehicle, u.start, u.end, 'Dining & Lounge']), k);
  }
});
