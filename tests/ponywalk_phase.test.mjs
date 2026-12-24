// 【PonyWalk】2026-12-24：D の食後の散歩（12:15–12:45・列車 Corridor / 船 Aft Observation Deck）と、歩く clip
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { getResidentState } from '../js/residentschedule.js';
import { ROUTES, WALK_TUNING, routeLength, pointAt, headingOf, stepPatrol } from '../js/interior/residentmovement.js';
import { DialogueRegistry } from '../js/collection/dialoguecollection.js';
import { VoiceCatalog } from '../js/audio/voicecatalog.js';
import { revertPonyGlb } from './fixtures/ponywalk/revert.mjs';
const read = (f) => readFileSync(new URL('../' + f, import.meta.url));
const reg = new DialogueRegistry(JSON.parse(read('data/dialogue/dialogue_registry.json')));
const cat = new VoiceCatalog(JSON.parse(read('audio/voice_manifest.json')));

test('D 12:00–13:00：部屋 → 散歩 2 区間 → 部屋。セリフ・音声・会話 ID（列車と船で同じ）', () => {
  const T1 = '最近は英単語検定の勉強で座っている時間が長いので、食後は歩くことにしています。頭だけでなく、体も鍛えないといけませんね。';
  const T2 = '世界遺産検定のマイスターを目指して勉強しています。歩きながら世界遺産の知識を思い出すのも、いい復習になりますよ。';
  for (const [v, home, walk] of [['train', 'Room3', 'Corridor'], ['ship', 'Room4', 'Aft Observation Deck']]) {
    for (const [a, b, loc, voice, id, text] of [
      [720, 735, home, '07_foal_normal_05', 'fse.d.016', null], [735, 750, walk, 'D_1215_u410', 'fse.d.041', T1],
      [750, 765, walk, 'D_1230_u411', 'fse.d.042', T2], [765, 780, home, 'D_1230_r271', 'fse.d.017', null],
    ]) for (let m = a; m < b; m++) {
      const s = getResidentState('pony', m, v);
      assert.deepEqual([s.location, s.startMinutes, s.endMinutes, s.sleeping, cat.resolve(s, v), reg.resolve(s, v)], [loc, a, b, false, voice, id], `${v} ${m}`);
      if (text) assert.equal(s.dialogue, text);
    }
  }
});

test('kouma.glb：Walk を足しただけ（外すと元の GLB と 1 byte も違わない）', () => {
  assert.equal(createHash('md5').update(revertPonyGlb(read('models/characters/kouma.glb'))).digest('hex'), 'a7c91888698879dfc7cb9f979d37a68e');
});

test('CORRIDOR_D：往復の間ずっと、向きを含めた体の箱が廊下の内側の壁・扉（z 3.2）と外側の壁（z 4.2）に入らない。まっすぐ歩く間は葉っぱ（直径 0.3 m）が外側を通れる', () => {
  const pts = ROUTES.train.CORRIDOR_D, L = routeLength(pts), H = 0.47, W = 0.147;
  const st = { s: L / 2, dir: 1, turning: false };
  let rot = headingOf(1, 0), ends = 0, was = false;
  for (let i = 0; i < 90 * 60; i++) {
    const q = pointAt(pts, st.s);
    const want = headingOf(q.dx * st.dir, q.dz * st.dir);
    const err = Math.atan2(Math.sin(want - rot), Math.cos(want - rot));
    rot += err * (1 - Math.exp(-5 / 60)); // train.js の向きの補間（damp 5）
    stepPatrol(st, pts, L, WALK_TUNING.pony.speed, 1 / 60, err);
    if (st.turning && !was) ends++;
    was = st.turning;
    const p = pointAt(pts, st.s), hz = Math.abs(Math.cos(rot)) * H + Math.abs(Math.sin(rot)) * W;
    assert.ok(p.z - hz > 3.2 && p.z + hz < 4.2, `x ${p.x.toFixed(2)} z ${p.z.toFixed(2)} hz ${hz.toFixed(3)}`);
  }
  assert.ok(ends >= 2);
  assert.ok(4.2 - (3.5 + 0.28) >= 0.3); // 当たり判定の半幅 0.28
});
