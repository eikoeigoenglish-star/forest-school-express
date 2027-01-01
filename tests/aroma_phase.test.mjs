// 【AromaNight】2026-12-24：M 16:00–17:00 の時間割・会話 1 件の追加、22:15 の S とリンさんの差し替え、唐辛子アロマの演出
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as THREE from '../js/vendor/three.module.js';
import { getResidentState, getAllResidentStates } from '../js/residentschedule.js';
import { DialogueRegistry } from '../js/collection/dialoguecollection.js';
import { VoiceCatalog } from '../js/audio/voicecatalog.js';
import { AromaNightLayer, aromaActive, AROMA_SMOKE_STYLE, AROMA_SPOTS, HAZE, HAZE_BOX } from '../js/interior/aromanight.js';
import { SmokePlume, SMOKE_STYLE } from '../js/interior/mealvisual.js';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url));
const reg = new DialogueRegistry(JSON.parse(read('data/dialogue/dialogue_registry.json')));
const cat = new VoiceCatalog(JSON.parse(read('audio/voice_manifest.json')));
const got = (id, m, v) => { const s = getResidentState(id, m, v); return [s.location, s.startMinutes, s.endMinutes, cat.resolve(s, v), reg.resolve(s, v)]; };

test('M 16:00–17:00：Room3 → 運動 2 区間（列車・船）。既存の 2 件は音声と会話 ID のまま', () => {
  for (const [v, run] of [['train', 'Corridor'], ['ship', 'Aft Observation Deck']]) {
    assert.deepEqual(got('rabbit', 960, v), ['Room3', 960, 990, 'M_1600_u412', 'fse.m.040']);
    assert.deepEqual(got('rabbit', 990, v), [run, 990, 1005, '09_rabbit_normal_06', 'fse.m.024']);
    assert.deepEqual(got('rabbit', 1005, v), [run, 1005, 1020, 'M_1630_r364', 'fse.m.025']);
    assert.equal(getResidentState('rabbit', 960, v).dialogue, 'Sさんいわく、リンさんは⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️さがzenithでお淑やかさがnadirですって。どういう意味かしら。');
  }
});

test('22:15：セリフと音声は受領した 2 本（バイト列のまま）。会話 ID は維持。通常会話は 368 件', () => {
  for (const v of ['train', 'ship']) {
    assert.deepEqual(got('squirrel', 1335, v), ['Room1', 1335, 1350, 'S_2215_u123', 'fse.s.037']);
    assert.deepEqual(got('rin', 1335, v), ['Room1', 1335, 1350, 'Rin_2215_u040', 'fse.rin.042']);
  }
  const sha = { 'M/M_1600_u412': '10efe42c1d4b', 'Rin/Rin_2215_u040': '4dcd7520dcf8', 'S/S_2215_u123': '461c62610891' };
  for (const [f, md5] of Object.entries(sha)) assert.equal(createHash('md5').update(read(`audio/voice/${f}.mp3`)).digest('hex').slice(0, 12), md5);
  assert.equal(reg.active.length, 409); // 【Dormy3】+ A の 3 件（旧：406） // 【Lunch】+ リンさん・C・S の 6 件（旧：400） // 【Talk400】+ Sy・A・Y の 7 件（旧：393） // 【Banter】+ 掛け合い 16 件（旧：377） // 【Nap】+ 昼寝の前の 4 件（C・S・H・D）（旧：373） // 【Scouter】+ 09:15 の C・S、09:45 のリンさん・C・S の 5 件（旧：368）
  assert.equal(reg.active.filter((d) => d.character === 'rabbit').length, 44); // 【Banter】M + 4（旧：40）
});

test('演出は 22:15–22:30 の通常スケジュールだけ（列車・船の全分）。限定イベントの mode では出ない', () => {
  for (const v of ['train', 'ship']) for (let m = 0; m < 1440; m++) assert.equal(aromaActive(getAllResidentStates(m, v), 'schedule'), m >= 1335 && m < 1350, `${v} ${m}`);
  const s = getAllResidentStates(1335, 'train');
  for (const mode of ['prelaunch', 'newyear', 'christmas', 'yearend', 'absent']) assert.equal(aromaActive(s, mode), false);
});

test('開始・終了を繰り返しても増えず、残らない。マスクは head の子', () => {
  for (const kind of ['train', 'ship']) {
    const scene = new THREE.Scene(), group = new THREE.Group();
    const head = new THREE.Bone(), l = new THREE.Bone(), r = new THREE.Bone();
    head.name = 'Head'; l.name = 'Ear_L'; r.name = 'Ear_R'; l.position.set(0.05, 0.08, 0); r.position.set(-0.05, 0.08, 0);
    head.add(l, r); group.add(head); scene.add(group);
    const characters = { rin: { group: new THREE.Group() }, squirrel: { group } };
    const I = { kind, scene, characters, placer: { minute: 0, mode: 'schedule' } };
    const layer = new AromaNightLayer(I, { THREE });
    const count = () => { const n = {}; scene.traverse((o) => { if (/^aroma-/.test(o.name)) n[o.name] = (n[o.name] ?? 0) + 1; }); return n; };
    const at = (m) => { I.placer.minute = m; for (const [id, c] of Object.entries(characters)) c.schedule = getResidentState(id, m, kind); layer.update(1 / 30); layer.update(1 / 30); };
    for (const m of [1334, 1335, 1349, 1350, 1335, 1350, 600, 1340]) {
      at(m);
      assert.deepEqual(count(), m >= 1335 && m < 1350 ? { 'aroma-diffuser': 1, 'aroma-smoke': 1, 'aroma-haze': 1, 'aroma-gasmask': 1 } : {}, `${kind} ${m}`);
      if (layer.mask) assert.equal(layer.mask.parent, head);
    }
    layer.dispose();
    assert.deepEqual(count(), {});
  }
});

test('赤い煙の横幅は料理の煙の約 3 倍（1 draw call のまま）', () => {
  const width = (style) => {
    const p = new SmokePlume(THREE, 'red', style);
    let sum = 0;
    for (let i = 0; i < 400; i++) {
      p.update(0.1);
      const v = p.particles.filter((q) => q.alpha >= 0.04);
      sum += Math.max(...v.map((q) => q.x + q.size * 0.35)) - Math.min(...v.map((q) => q.x - q.size * 0.35));
    }
    p.dispose();
    return sum / 400;
  };
  const k = width(AROMA_SMOKE_STYLE) / width(SMOKE_STYLE);
  assert.ok(k > 2.7 && k < 3.3, k.toFixed(2));
});

test('赤いもや：半径 2 m の球・中心はディフューザー・部屋の箱の中', () => {
  assert.equal(HAZE.radius, 2);
  assert.ok(HAZE.max <= 0.25);
  for (const v of ['train', 'ship']) {
    const c = AROMA_SPOTS[v], b = HAZE_BOX[v];
    assert.ok(c.x > b.min[0] && c.x < b.max[0] && c.z > b.min[2] && c.z < b.max[2], v);
  }
});
