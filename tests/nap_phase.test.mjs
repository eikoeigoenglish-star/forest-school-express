// 【Nap】2026-12-30：13:30–15:00 の C・S・H・D の昼寝。会話は減らさず 15 分に短縮し、昼寝の前の 4 本を追加
import { SWAP4 } from './fixtures/swap4/revert.mjs'; // 【Swap4】2026-12-31 に差し替えた 4 件
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { getResidentState, getAllResidentStates, getRoomState } from '../js/residentschedule.js';
import { DialogueRegistry } from '../js/collection/dialoguecollection.js';
import { VoiceCatalog } from '../js/audio/voicecatalog.js';
import { revertNap } from './fixtures/nap/revert.mjs';
import { revertBanter } from './fixtures/banter/revert.mjs'; // 【Banter】この版の後の変更を戻して比べる

const read = (f) => readFileSync(new URL('../' + f, import.meta.url));
const reg = new DialogueRegistry(JSON.parse(read('data/dialogue/dialogue_registry.json')));
const manifest = JSON.parse(read('audio/voice_manifest.json'));
const cat = new VoiceCatalog(manifest);
const Z = null; // 昼寝
const PLAN = {
  monkey: [[810, 825, 'C_1330_r064'], [825, 840, 'C_1400_r065'], [840, 855, 'C_1430_r066'], [855, 870, 'C_1415_u418'], [870, 900, Z]],
  squirrel: [[810, 825, 'S_1330_u419'], [825, 855, Z], [855, 870, 'S_1330_r106'], [870, 885, 'S_1400_u107'], [885, 900, 'S_1430_u108']],
  duck: [[810, 825, 'H_1330_r147'], [825, 840, 'H_1400_r148'], [840, 855, 'H_1430_r149'], [855, 870, 'H_1415_u420'], [870, 900, Z]],
  pony: [[810, 825, 'D_1400_r274'], [825, 840, 'D_1345_u421'], [840, 870, Z], [870, 885, 'D_1330_r273'], [885, 900, 'D_1430_u275']],
};
const HOME = { train: { monkey: 'Room2', squirrel: 'Room2', duck: 'Room2', pony: 'Room3' }, ship: { monkey: 'Room2', squirrel: 'Room2', duck: 'Room4', pony: 'Room4' } };

test('13:30–15:00 の並び（列車・船で同じ。場所は自分の部屋）', () => {
  for (const v of ['train', 'ship']) for (const [id, rows] of Object.entries(PLAN)) for (const [a, b, voice] of rows) {
    const s = getResidentState(id, a, v);
    assert.deepEqual([s.startMinutes, s.endMinutes, s.location, s.sleeping], [a, b, HOME[v][id], voice === Z], `${v} ${id} ${a}`);
    if (voice) {
      assert.equal(cat.resolve(s, v), voice);
      assert.equal(manifest[voice].display_dialogue, s.dialogue);
    }
  }
});

test('昼寝の間は部屋が開いている（外から寝姿を見られる）。C と S は同時に眠らない', () => {
  for (const v of ['train', 'ship']) for (let m = 810; m < 900; m++) {
    for (const room of ['Room1', 'Room2', 'Room3', ...(v === 'ship' ? ['Room4'] : [])]) assert.equal(getRoomState(room, m, v).locked, false, `${v} ${room} ${m}`);
    const zz = getAllResidentStates(m, v).filter((s) => s.sleeping).map((s) => s.residentId);
    assert.ok(!(zz.includes('monkey') && zz.includes('squirrel')));
  }
});

test('新しい 4 本：会話 ID・音声の中身。既存の 12 本は会話 ID のまま。通常会話 377 件', () => {
  const NEW = { 'fse.c.045': 'C/C_1415_u418', 'fse.s.043': 'S/S_1330_u419', 'fse.h.041': 'H/H_1415_u420', 'fse.d.043': 'D/D_1345_u421' };
  for (const [id, f] of Object.entries(NEW)) {
    const voice = f.split('/')[1];
    assert.equal(reg.byId.get(id).voiceId, voice);
    assert.equal(createHash('sha256').update(read(`audio/voice/${f}.mp3`)).digest('hex'), manifest[voice].sha256);
  }
  const old = JSON.parse(revertNap(read('data/dialogue/dialogue_registry.json').toString('utf8'))).dialogues;
  assert.equal(old.length + 4 + 16 + 7 + 6 + 3, reg.all.length); // 【Dormy3】+ 3 件（旧：+ 3 なし） // 【Lunch】+ 6 件（旧：+ 6 なし） // 【Talk400】+ 7 件（旧：+ 7 なし） // 【Banter】+ 掛け合い 16 件（旧：+ 16 なし）
  for (const d of old) assert.deepEqual([reg.byId.get(d.id).text, reg.byId.get(d.id).voiceId, reg.byId.get(d.id).status], [...(SWAP4[d.id] ?? [d.text, d.voiceId]), d.status], d.id); // 【Swap4】差し替えた 4 件だけ新しい字幕・音声（旧：[d.text, d.voiceId, d.status]）
  assert.equal(reg.active.length, 409); // 【Dormy3】+ A の 3 件（旧：406） // 【Lunch】+ リンさん・C・S の 6 件（旧：400） // 【Talk400】+ Sy・A・Y の 7 件（旧：393） // 【Banter】+ 掛け合い 16 件（旧：377）
});

test('ほかの住人・13:30–15:00 以外の時間割は変わらない', () => {
  for (const v of ['train', 'ship']) {
    const f = `data/residents/dht_express_resident_schedule_${v}_v5.tsv`;
    const now = revertBanter(read(f).toString('utf8')); // 【Banter】（旧：戻さない）
    const rest = (t) => t.split('\n').filter((l) => !(/^(C|S|H|D)さん\t(13:30|13:45|14:\d\d)<=t/.test(l)));
    assert.deepEqual(rest(now), rest(revertNap(now)));
  }
});
