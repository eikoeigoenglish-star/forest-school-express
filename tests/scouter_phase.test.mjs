// 【Scouter】2026-12-29：午前の通常会話の改修（新しい 5 件）と 09:45–10:00 Room 1 の測定器
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as THREE from '../js/vendor/three.module.js';
import { getResidentState, getAllResidentStates } from '../js/residentschedule.js';
import { DialogueRegistry } from '../js/collection/dialoguecollection.js';
import { VoiceCatalog } from '../js/audio/voicecatalog.js';
import { SCOUTER, SCOUTER_FIT, scouterActive, buildScouter } from '../js/interior/scouter.js';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url));
const reg = new DialogueRegistry(JSON.parse(read('data/dialogue/dialogue_registry.json')));
const manifest = JSON.parse(read('audio/voice_manifest.json'));
const cat = new VoiceCatalog(manifest);
const VEH = ['train', 'ship'];
const got = (id, m, v) => { const s = getResidentState(id, m, v); return [s.location, s.startMinutes, s.endMinutes, cat.resolve(s, v), reg.resolve(s, v)]; };

// 人物・開始・部屋・音声・会話 ID・md5（受領ファイルと同じバイト列）
const NEW = [
  ['monkey', 555, 'Room2', 'C_0915_u413', 'fse.c.043', 'C'],
  ['squirrel', 555, 'Room2', 'S_0915_u414', 'fse.s.041', 'S'],
  ['monkey', 585, 'Room1', 'C_0945_u415', 'fse.c.044', 'C'],
  ['squirrel', 585, 'Room1', 'S_0945_u416', 'fse.s.042', 'S'],
  ['rin', 585, 'Room1', 'Rin_0945_u417', 'fse.rin.045', 'Rin'],
];

test('新しい 5 件：時刻・部屋・音声・会話 ID（列車・船で同じ）。字幕は manifest と一致し、数値の表示はセリフだけ', () => {
  for (const [who, t, room, voice, conv, dir] of NEW) {
    for (const v of VEH) {
      assert.deepEqual(got(who, t, v), [room, t, t + 15, voice, conv], `${v} ${voice}`);
      assert.equal(manifest[voice].display_dialogue, getResidentState(who, t, v).dialogue);
    }
    assert.equal(createHash('sha256').update(read(`audio/voice/${dir}/${voice}.mp3`)).digest('hex'), manifest[voice].sha256, voice);
  }
  assert.equal(reg.active.length, 409); // 【Dormy3】+ A の 3 件（旧：406） // 【Lunch】+ リンさん・C・S の 6 件（旧：400） // 【Talk400】+ Sy・A・Y の 7 件（旧：393） // 【Banter】+ 掛け合い 16 件（旧：377） // 【Nap】+ 昼寝の前の 4 件（C・S・H・D）（旧：373）
});

test('残す会話は時間の短縮だけ（ID・音声はそのまま）。10:00 以降は変更なし', () => {
  const keep = [['monkey', 540, 'fse.c.010'], ['squirrel', 540, 'fse.s.010'], ['rin', 570, 'fse.rin.012'], ['monkey', 570, 'fse.c.011'], ['squirrel', 570, 'fse.s.011']];
  const later = [['rin', 600, 'fse.rin.013'], ['monkey', 600, 'fse.c.012'], ['squirrel', 600, 'fse.s.012'], ['rin', 615, 'fse.rin.014'], ['monkey', 615, 'fse.c.013'], ['squirrel', 615, 'fse.s.013']];
  for (const v of VEH) {
    for (const [who, t, conv] of keep) assert.deepEqual(got(who, t, v).filter((_, i) => i === 1 || i === 2 || i === 4), [t, t + 15, conv], `${v} ${conv}`);
    for (const [who, t, conv] of later) assert.deepEqual(got(who, t, v).filter((_, i) => i === 1 || i === 2 || i === 4), [t, t + 15, conv], `${v} ${conv}`);
  }
});

test('測定器は 09:45–10:00 の通常の時間割だけ（全分・列車と船）', () => {
  for (const v of VEH) for (let m = 0; m < 1440; m++) assert.equal(scouterActive(getAllResidentStates(m, v), 'schedule'), m >= SCOUTER.start && m < SCOUTER.end, `${v} ${m}`);
  for (const mode of ['prelaunch', 'newyear', 'osoji', 'omisoka', 'joya']) assert.equal(scouterActive(getAllResidentStates(585, 'train'), mode), false, mode);
});

test('測定器の部品：C と S で寸法を分ける。当たり判定・操作の対象にしない', () => {
  assert.notDeepEqual(SCOUTER_FIT.monkey.eye, SCOUTER_FIT.squirrel.eye);
  for (const id of SCOUTER.residents) {
    const g = buildScouter(THREE, SCOUTER_FIT[id]);
    assert.equal(g.name, 'scouter');
    let meshes = 0;
    g.traverse((o) => { if (o.isMesh) { meshes++; assert.equal(o.userData.decorative, true); } });
    assert.ok(meshes >= 4);
  }
});
