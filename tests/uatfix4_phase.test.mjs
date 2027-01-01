// 【UATFix4】キャラクター配置・生活スケジュールの UAT 修正（2026-12-17）の回帰テスト
//   1. M 05:30–06:00 の音声を再収録（「現存（げんぞん）」の読み）に差し替え。字幕・時刻・場所・会話 ID は前のまま
//   2. A の起床 06:15（会話を消さないよう 30 分の場面を 15 分に。2026-12-17 19:47 のご指示）・二度寝 09:45–10:15・12:15–12:30 は 787 のセリフ・昼寝 12:30–13:00（列車・船）
//   3. View Room の席替え（M 08:00–10:00 / 19:00–22:00・リンさん 19:00–20:00・D 16:00–17:00）。時間外は元の席へ戻る
//   4. DIALOGUE COLLECTION：時刻だけ変えた会話は ID を維持・総数 365 のまま（retired は fse.c.016 だけ）
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { VoiceCatalog } from '../js/audio/voicecatalog.js';
import { getResidentState, getAllResidentStates, getRoomState } from '../js/residentschedule.js';
import { resolvePlacement, SEAT_PLACEMENTS, RESIDENT_PLACEMENTS, BODY_RADIUS, validateResidentPlacements } from '../js/interior/residentplacement.js';
import { DialogueRegistry } from '../js/collection/dialoguecollection.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (f) => readFileSync(root + f, 'utf8');
const sha = (p) => createHash('sha256').update(readFileSync(root + p)).digest('hex');
const manifest = JSON.parse(read('audio/voice_manifest.json'));
const cat = new VoiceCatalog(manifest);
const REG = new DialogueRegistry(JSON.parse(read('data/dialogue/dialogue_registry.json')));
const VEH = ['train', 'ship'];
const H = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
const st = (id, t, v) => getResidentState(id, H(t), v);
const seat = (id, t, v) => {
  const s = st(id, t, v);
  const r = resolvePlacement(v, id, s.location, s);
  assert.ok(r.ok, `${v} ${id} ${t}`);
  return r;
};

/* ---------------------------------------------------------------------- */
/* 1. M 05:30 の再収録                                                      */
/* ---------------------------------------------------------------------- */
test('M 05:30–06:00：受領した再収録をバイト列のまま使う（sha256 一致・再エンコードなし）。字幕・時刻・場所・会話 ID は前のまま・旧音声は残す', () => {
  const e = manifest.M_0530_u341;
  assert.equal(e.file, 'voice/M/M_0530_u341.mp3'); // 【Slim】音声は人物ごとのフォルダ audio/voice/<人物>/、台帳は data/voice/ へ（2026-12-20）（旧：'voice/v5/M/M_0530_u341.mp3'）
  assert.equal(sha('audio/' + e.file), '137008c81badebd6f828aaf17eb038b00638c789f8026c098d607f9391fede41');
  assert.equal(e.sha256, '137008c81badebd6f828aaf17eb038b00638c789f8026c098d607f9391fede41');
  assert.equal(e.audio_source, 'rerecord_uatfix4');
  assert.equal(e.character_id, 'rabbit');
  for (const v of VEH) {
    const s = st('rabbit', '05:30', v);
    assert.deepEqual([s.startMinutes, s.endMinutes, s.location, s.dialogue], [330, 360, 'Room3', '現存十二天守って、全部巡ると次は現存櫓が気になってくるんですよね。終わりがありません。'], v);
    assert.equal(cat.resolve(s, v), 'M_0530_u341');
  }
  assert.equal(manifest.M_0530_r341.superseded_by, 'M_0530_u341');
  assert.deepEqual(manifest.M_0530_r341.usages, []);
  assert.ok(existsSync(root + 'audio/' + manifest.M_0530_r341.file), '旧音声のファイルは消さない');
  const d = REG.byId.get('fse.m.003');
  assert.equal(d.status, 'active');
  assert.equal(d.voiceId, 'M_0530_u341');
  assert.deepEqual(d.voices, ['M_0530_r341', 'M_0530_u341']);
});

/* ---------------------------------------------------------------------- */
/* 2. A の生活スケジュール                                                   */
/* ---------------------------------------------------------------------- */
test('A：05:00–06:15 自室で睡眠 → 06:15–06:30 Room3「朝って…」→ 06:30–06:45 / 06:45–07:00 は旧 06:00 / 06:30 のセリフ・音声・場所 → 07:00 から既存どおり（列車・船）', () => {
  for (const v of VEH) {
    const walk = v === 'train' ? 'Corridor' : 'Aft Observation Deck';
    for (const t of ['05:00', '05:45', '06:14']) {
      const s = st('cat', t, v);
      assert.deepEqual([s.location, s.sleeping, s.dialogue], ['Room3', true, null], `${v} ${t}`);
    }
    assert.deepEqual([st('cat', '05:00', v).startMinutes, st('cat', '05:00', v).endMinutes], [300, 375]);
    const w = st('cat', '06:15', v);
    assert.deepEqual([w.startMinutes, w.endMinutes, w.location, w.sleeping, cat.resolve(w, v)], [375, 390, 'Room3', false, '06_cat_normal_01']);
    assert.match(w.dialogue, /^朝って、どうしてこんなに早く来るのかしら/);
    const a = st('cat', '06:30', v);
    assert.deepEqual([a.startMinutes, a.endMinutes, a.location, cat.resolve(a, v)], [390, 405, walk, '06_cat_normal_02']);
    const b = st('cat', '06:45', v);
    assert.deepEqual([b.startMinutes, b.endMinutes, b.location, cat.resolve(b, v)], [405, 420, walk, 'A_0630_r217']);
    assert.equal(st('cat', '07:00', v).location, 'Dining & Lounge');
    // 08:00–08:15 大浴場 → 08:15–08:30「ドーミーインの朝風呂」（旧 05:30–06:00）→ 08:30–09:00 ポーラ（そのまま）
    assert.deepEqual([st('cat', '08:00', v).endMinutes, cat.resolve(st('cat', '08:00', v), v)], [495, 'A_0800_r220']);
    const d = st('cat', '08:15', v);
    assert.deepEqual([d.startMinutes, d.endMinutes, d.location, cat.resolve(d, v)], [495, 510, 'Room3', 'A_0530_r215']);
    assert.deepEqual([st('cat', '08:30', v).startMinutes, st('cat', '08:30', v).endMinutes, cat.resolve(st('cat', '08:30', v), v)], [510, 540, 'A_0830_r221']);
    // Room 3 の同室（M）は 05:00 から起きている → A が寝ていても Lock しない（既存のルール）
    assert.equal(getRoomState('Room3', H('05:45'), v).locked, false);
  }
});

test('A：09:30–09:45「今から寝る」→ 09:45–10:15 自室で睡眠 → 10:15–10:30「毛布」。Lock は既存のルールで再計算（列車は同室の Sy も寝ている → Lock）', () => {
  for (const v of VEH) {
    assert.deepEqual([st('cat', '09:44', v).endMinutes, cat.resolve(st('cat', '09:44', v), v)], [585, 'A_0930_r223']);
    for (const t of ['09:45', '10:00', '10:14']) assert.deepEqual([st('cat', t, v).location, st('cat', t, v).sleeping], ['Room3', true], `${v} ${t}`);
    const s = st('cat', '10:15', v);
    assert.deepEqual([s.startMinutes, s.endMinutes, cat.resolve(s, v)], [615, 630, 'A_1000_r224']);
    // 隙間・重なりなし
    for (let m = H('09:30'); m < H('10:30'); m++) assert.equal(getAllResidentStates(m, v).filter((x) => x.residentId === 'cat').length, 1);
  }
  // 【DemureBreaker】列車の D が 09:30–11:00 に Room 3 で起きている → 二度寝の A・Sy にプレイヤーが気づけるよう Lock しない（旧：true。A・Sy が寝ていて D・M は外）
  assert.equal(getRoomState('Room3', H('10:00'), 'train').locked, false, '列車 Room3：A・Sy は寝ているが D が起きている');
  assert.equal(getRoomState('Room3', H('10:15'), 'train').locked, false);
  assert.equal(getRoomState('Room3', H('09:44'), 'train').locked, false);
  assert.equal(getRoomState('Room3', H('10:00'), 'ship').locked, false, '船 Room3：同室の Y が起きている');
});

test('A：12:00–12:15 櫛 → 12:15–12:30 は「787」のセリフ（既存の収録 A_1230_r229 と同じ文・同じ会話 ID）→ 12:30–13:00 自室で睡眠 → 13:00 Dining', () => {
  for (const v of VEH) {
    assert.deepEqual([st('cat', '12:00', v).endMinutes, cat.resolve(st('cat', '12:00', v), v)], [735, 'A_1200_r228']);
    const s = st('cat', '12:15', v);
    assert.deepEqual([s.startMinutes, s.endMinutes, s.location, s.dialogue, cat.resolve(s, v)], [735, 750, 'Room3', '飛行機は斜め前から見る787が好きね。あの翼の反り方が綺麗なのよ。', 'A_1230_r229'], v);
    for (const t of ['12:30', '12:45', '12:59']) assert.deepEqual([st('cat', t, v).location, st('cat', t, v).sleeping], ['Room3', true], `${v} ${t}`);
    assert.deepEqual([st('cat', '13:00', v).location, st('cat', '13:00', v).sleeping], ['Dining & Lounge', false]);
  }
  assert.equal(REG.byId.get('fse.a.017').voiceId, 'A_1230_r229');
  assert.equal(manifest.A_1230_r229.display_dialogue, '飛行機は斜め前から見る787が好きね。あの翼の反り方が綺麗なのよ。');
});

/* ---------------------------------------------------------------------- */
/* 3. DIALOGUE COLLECTION                                                   */
/* ---------------------------------------------------------------------- */
test('台帳：時刻だけ変えた A の会話は ID を維持（旧 05:00 / 05:30 の fse.a.002・fse.a.003 も同じ ID のまま 06:15・08:15 へ）。総数 365（列車・船で同じ集合）', () => {
  const keep = { 'fse.a.002': [375, 390], 'fse.a.003': [495, 510], 'fse.a.008': [480, 495], 'fse.a.004': [390, 405], 'fse.a.005': [405, 420], 'fse.a.011': [570, 585], 'fse.a.012': [615, 630], 'fse.a.016': [720, 735], 'fse.a.017': [735, 750] };
  for (const [id, [s, e]] of Object.entries(keep)) {
    const d = REG.byId.get(id);
    assert.equal(d.status, 'active', id);
    for (const v of VEH) assert.deepEqual(d.usages.filter((u) => u.vehicle === v).map((u) => [u.start, u.end]), [[s, e]], `${id} ${v}`);
  }
  for (const [id, voice] of [['fse.a.002', '06_cat_normal_01'], ['fse.a.003', 'A_0530_r215']]) {
    const d = REG.byId.get(id);
    assert.deepEqual([d.status, d.voiceId, d.voices], ['active', voice, [voice]], id);
    assert.ok(!('superseded_by' in manifest[voice]), voice);
  }
  assert.deepEqual(REG.all.filter((d) => d.status === 'retired').map((d) => d.id), ['fse.c.016']);
  assert.equal(REG.active.length, 409); // 【Dormy3】+ A の 3 件（旧：406） // 【Lunch】+ リンさん・C・S の 6 件（旧：400） // 【Talk400】+ Sy・A・Y の 7 件（旧：393） // 【Banter】+ 掛け合い 16 件（旧：377） // 【Nap】+ 昼寝の前の 4 件（C・S・H・D）（旧：373） // 【Scouter】+ 09:15 の C・S、09:45 のリンさん・C・S の 5 件（旧：368） // 【AromaNight】+ M 16:00 の新しい会話 1 件（旧：367） // 【PonyWalk】+ D の散歩の新しいセリフ 2 件（旧：365）
  assert.equal(REG.all.length, 410, '廃止した ID も台帳に残す'); // 【Dormy3】+ 3 件（旧：407） // 【Lunch】+ 6 件（旧：401） // 【Talk400】+ 7 件（旧：394） // 【Banter】+ 掛け合い 16 件（旧：378） // 【Nap】+ 昼寝の前の 4 件（C・S・H・D）（旧：374） // 【Scouter】+ 09:15 の C・S、09:45 のリンさん・C・S の 5 件（旧：369） // 【AromaNight】+ 1（旧：368） // 【PonyWalk】+ 2（旧：366）
  const ids = (v) => {
    const out = new Set();
    for (let m = 0; m < 1440; m++) for (const s of getAllResidentStates(m, v)) { const k = cat.resolve(s, v); if (k && s.scene !== 'special') { const d = REG.active.find((x) => x.voiceId === k); if (d) out.add(d.id); } }
    return [...out].sort();
  };
  assert.deepEqual(ids('train'), ids('ship'));
  assert.equal(ids('train').length, 409); // 【Dormy3】+ A の 3 件（旧：406） // 【Lunch】+ リンさん・C・S の 6 件（旧：400） // 【Talk400】+ Sy・A・Y の 7 件（旧：393） // 【Banter】+ 掛け合い 16 件（旧：377） // 【Nap】+ 昼寝の前の 4 件（C・S・H・D）（旧：373） // 【Scouter】+ 09:15 の C・S、09:45 のリンさん・C・S の 5 件（旧：368） // 【AromaNight】+ M の新しい会話 1 件（旧：367） // 【PonyWalk】+ D の散歩の新しいセリフ 2 件（旧：365）
});

/* ---------------------------------------------------------------------- */
/* 4. View Room の席替え                                                    */
/* ---------------------------------------------------------------------- */
// ソファー（列車 view:sofa・船 sv:sofa-s）：座った人は展望窓（-X）を向く。左 = +Z（sofa-3 / sofa-s3）・右 = -Z（sofa-1 / sofa-s1）
const SOFA = { train: { x: -10.6, z0: 1.0, z1: 2.9 }, ship: { x: -8.2, z0: 1.15, z1: 3.25 } };
const S = { train: ['sofa-1', 'sofa-2', 'sofa-3'], ship: ['sofa-s1', 'sofa-s2', 'sofa-s3'] };

test('席：08:00–08:30 M は C の左隣・08:30–10:00 M は H と同じ 3 人掛けの左端（列車・船）。10:00 から元の動き（散歩）へ', () => {
  for (const v of VEH) {
    const [r1, r2, r3] = S[v];
    for (const t of ['08:00', '08:15', '08:29']) {
      assert.equal(seat('monkey', t, v).placement.slot, r2, `${v} ${t} C`);
      assert.equal(seat('duck', t, v).placement.slot, r1, `${v} ${t} H`);
      assert.equal(seat('rabbit', t, v).placement.slot, r3, `${v} ${t} M`);
      assert.ok(seat('rabbit', t, v).placement.z > seat('monkey', t, v).placement.z, 'M は C の左（+Z）');
    }
    for (const t of ['08:30', '08:45', '09:44', '09:59']) {
      assert.equal(seat('duck', t, v).placement.slot, r1, `${v} ${t} H`);
      assert.equal(seat('rabbit', t, v).placement.slot, r3, `${v} ${t} M`);
    }
    assert.equal(st('rabbit', '10:00', v).location, v === 'train' ? 'Corridor' : 'Aft Observation Deck');
    assert.equal(seat('rabbit', '10:00', v).placement.slot, RESIDENT_PLACEMENTS[v][st('rabbit', '10:00', v).location].rabbit.slot, '時間外は通常の置き場所');
    // 同じソファーの上（座面の高さ・x は他の住人と同じ）
    const p = seat('rabbit', '08:45', v).placement;
    assert.deepEqual([p.x, p.y, p.facing], [seat('duck', '08:45', v).placement.x, 0.49, Math.PI / 2]);
    assert.ok(p.z > SOFA[v].z0 && p.z < SOFA[v].z1);
  }
});

test('席：19:00–20:00 リンさんは 3 人掛けの左端・M は右端／20:00–22:00 M は右端（A は sofa-3・Sy は sofa-2 のまま）／22:00 M は自室。時間外は元の席', () => {
  for (const v of VEH) {
    const [r1, , r3] = S[v];
    for (const t of ['19:00', '19:30', '19:59']) {
      const rin = seat('rin', t, v).placement;
      assert.equal(rin.slot, `${r3}-rin`, `${v} ${t}`);
      assert.equal(rin.y, 0.5, 'リンさんの座面の高さはいつも 0.5（ひざ掛けの形）');
      assert.equal(seat('rabbit', t, v).placement.slot, r1, `${v} ${t} M`);
      assert.ok(rin.z > seat('rabbit', t, v).placement.z);
      // ひざ掛けが肘掛けを貫通しない：肘掛けの内側の面（端から 0.12 m）から 0.28 m 以上（アームチェアと同じ余白）
      assert.ok(SOFA[v].z1 - 0.12 - rin.z >= 0.28 - 1e-9, `${v} armrest clearance ${SOFA[v].z1 - 0.12 - rin.z}`);
      assert.ok(Math.abs(rin.x - SOFA[v].x) < 0.05, '座面の中央（前後）');
    }
    for (const t of ['20:00', '20:30', '21:30', '21:59']) {
      assert.equal(seat('rabbit', t, v).placement.slot, r1, `${v} ${t} M`);
      assert.equal(seat('cat', t, v).placement.slot, r3, `${v} ${t} A`);
    }
    assert.equal(st('rabbit', '22:00', v).location, 'Room3');
    assert.equal(st('rin', '20:00', v).location, 'Room1');
    // 通常の席は変えない（他の時刻の View Room の M・リンさん）
    assert.equal(RESIDENT_PLACEMENTS[v]['View Room'].rabbit.slot, 'armchair-p');
    assert.equal(RESIDENT_PLACEMENTS[v]['View Room'].rin.slot, 'armchair-s');
  }
});

/** 伏せた仔馬の当たり判定（train.js _layoutCharacter の footprint と同じ式） */
function footprintBox(p, f) {
  const ca = Math.abs(Math.cos(p.facing));
  const sa = Math.abs(Math.sin(p.facing));
  const ex = sa * f.hx + ca * f.hz;
  const ez = ca * f.hx + sa * f.hz;
  return { x0: p.x - ex, x1: p.x + ex, z0: p.z - ez, z1: p.z + ez };
}
const hit = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;
// View Room の家具・壁の当たり判定（viewroom.js / shipbuild.js の b.coll と同じ値）
const FURNITURE = {
  train: {
    sofa: { x0: -11.0, x1: -10.2, z0: 1.0, z1: 2.9 },
    sideTable: { x0: -10.8, x1: -10.4, z0: 3.05, z1: 3.45 },
    armchairS: { x0: -12.75, x1: -11.95, z0: 0.38, z1: 1.18 },
    armchairP: { x0: -12.75, x1: -11.95, z0: 3.1, z1: 3.9 },
    stairRailFront: { x0: -10.12, x1: -9.96, z0: 3.1, z1: 4.3 },
    portWall: { x0: -13.3, x1: -8.12, z0: 4.3, z1: 4.8 },
  },
  ship: {
    sofaS: { x0: -8.6, x1: -7.8, z0: 1.15, z1: 3.25 },
    sofaP: { x0: -8.6, x1: -7.8, z0: 4.89, z1: 6.99 },
    armchairS: { x0: -9.95, x1: -9.15, z0: 0.55, z1: 1.35 },
    armchairP: { x0: -9.95, x1: -9.15, z0: 6.79, z1: 7.59 },
    sideTableS: { x0: -8.4, x1: -8.0, z0: 0.42, z1: 0.82 },
    sideTableP: { x0: -8.4, x1: -8.0, z0: 7.32, z1: 7.72 },
  },
};
const PONY_FOOT = { train: { hx: 0.58, hz: 0.28 }, ship: { hx: 0.6, hz: 0.3 } }; // characters.js / shipcharacters.js

test('席：16:00–17:00 D はソファーの左側（+Z）の空いた床。家具・壁に当たらず、C・H・Y に正面から話しかけられる。17:00 から元の動き', () => {
  for (const v of VEH) {
    for (const t of ['16:00', '16:30', '16:59']) {
      const p = seat('pony', t, v).placement;
      assert.equal(p.slot, 'floor-sofa-left', `${v} ${t}`);
      assert.ok(p.footprint && p.y === 0);
      const box = footprintBox(p, PONY_FOOT[v]);
      for (const [name, f] of Object.entries(FURNITURE[v])) assert.ok(!hit(box, f), `${v} D と ${name} が重なる`);
      assert.ok(box.z0 >= SOFA[v].z1 - 1e-9, `${v}：ソファーの左端（+Z）より先`);
      // ソファーの住人に話しかける位置（座面の前 0.7 m・体の半径 0.25 の円）に D の体が掛からない
      for (const id of ['monkey', 'duck', 'dog']) {
        const s = st(id, t, v);
        if (s.location !== 'View Room') continue;
        const q = seat(id, t, v).placement;
        const talk = { x0: q.x - 0.7 - 0.25, x1: q.x - 0.7 + 0.25, z0: q.z - 0.25, z1: q.z + 0.25 };
        assert.ok(!hit(box, talk), `${v} ${t}：${id} に話しかける位置を D が塞ぐ`);
      }
    }
    assert.equal(st('pony', '17:00', v).location, 'Dining & Lounge');
    assert.equal(RESIDENT_PLACEMENTS[v]['View Room'].pony.slot, 'floor-front', '通常の置き場所は変えない');
  }
});

test('置き場所の全数検証（1440 分 × 9 人）：重なり 0・置き場所の欠け 0（列車・船）。席替えの表は View Room だけ', () => {
  for (const v of VEH) {
    const r = validateResidentPlacements(v);
    assert.deepEqual([r.overlaps.length, r.missingPlacement.length, r.unknownLocation.length, r.notHomeRoom.length], [0, 0, 0, 0], v);
    assert.deepEqual(Object.keys(SEAT_PLACEMENTS[v]), ['View Room']);
    assert.deepEqual(Object.keys(SEAT_PLACEMENTS[v]['View Room']).sort(), ['pony', 'rabbit', 'rin']);
  }
  assert.ok(BODY_RADIUS.pony > 0.5);
});
