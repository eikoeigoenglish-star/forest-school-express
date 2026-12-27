// 【FullVoiceV5】全 9 人のフルボイス（v5：40 コマのスケジュール・新規音声 279 本）と特殊イベント（煙の出る料理 4 つ・Room 1 の訪問・ベッドの跳躍・書道の額）
//   音声監査（378 行 × 実ファイル）・スケジュール（master CSV → TSV）・イベントの判定と 3D の部品（three.js は js/vendor をそのまま使う）
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as THREE from '../js/vendor/three.module.js';
import { VoiceCatalog } from '../js/audio/voicecatalog.js';
import { VOICE_PERSON_DIR } from './fixtures/slim/paths.mjs'; // 【Slim】character_id → 人物フォルダ
import { getResidentState, getAllResidentStates, RESIDENT_IDS, getRoomState } from '../js/residentschedule.js';
import { resolveMealType, MEAL_SMOKE } from '../js/mealprops.js';
import { buildMealGeometry, SMOKE_STYLE, MEAL_SMOKE_BASE, MealPropLayer } from '../js/interior/mealvisual.js';
import { resolvePlacement, VISITOR_PLACEMENTS, EVENT_PLACEMENTS, HOME_ROOMS, BODY_RADIUS, validateResidentPlacements, ResidentPlacer } from '../js/interior/residentplacement.js';
import { eventState, bounceOffset, BOUNCE, CALLIGRAPHY, CALLIGRAPHY_SPOTS, SpecialEventLayer } from '../js/interior/specialevents.js';
import { ROOM1_DESK, H as CEILING, BENCH } from '../js/interior/layout.js';
import { CAB, BEAM } from '../js/interior/shiplayout.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (f) => readFileSync(root + f, 'utf8');
const sha = (p) => createHash('sha256').update(readFileSync(root + p)).digest('hex');
const csv = (f) => {
  const [head, ...lines] = parseCsv(read(f).replace(/^﻿/, ''));
  return lines.filter((l) => l.length > 1).map((l) => Object.fromEntries(head.map((h, i) => [h, l[i] ?? ''])));
};
function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
const MASTER = csv('data/voice/fse_fish_audio_master.csv').map((r, i) => ({ ...r, row: i + 1 })); // 【Slim】台帳は data/voice/（旧：data/voice_v5/）
const AUDIT = Object.fromEntries(csv('data/voice/recording_audit.csv').map((r) => [+r.row_id, r])); // 【Slim】台帳は data/voice/（旧：data/voice_v5/）
const MANUAL = Object.fromEntries(csv('data/voice/manual_recording_manifest.csv').map((r) => [+r.row_id, r])); // 【Slim】台帳は data/voice/（旧：data/voice_v5/）
const ROWS = JSON.parse(read('data/voice/schedule_rows.json')); // 【Slim】台帳は data/voice/（旧：data/voice_v5/）
const manifest = JSON.parse(read('audio/voice_manifest.json'));
const cat = new VoiceCatalog(manifest);
const mins = (t) => { const [h, m] = t.split(':'); return +h * 60 + +m; };
const CODE_ID = { Rin: 'rin', C: 'monkey', S: 'squirrel', H: 'duck', Y: 'dog', A: 'cat', D: 'pony', Sy: 'tiger', M: 'rabbit' };
const RERECORD = {
  C_1400_r065: { attached: 'ec10baf2bbf6206855ecac72c89796697f9634324535815ab250413ca8d1b425', rejected: '25a8ee4b6dd9cb1b617aea488752e9620c2b9d4384305e112d0ef4377340083d' },
  M_1430_r359: { attached: 'cae8df2fe80b526de913879190943c4c065f1cb56968258dc89ece9368e95043', rejected: '9e03ef03b2f81ada5e70da495b999f109b3da344ee19f3503a968845815f472e' },
  M_2130_r374: { attached: 'eeaaac92963c68f31aa8cffcb60ebc2ee0fad85a7ab672c31e4edf7b97780ab2', rejected: '1fd00eaca2d121e709c82ee811ac5e06f1482d7e9fd446702c9dc40ca2800d9b' },
};
/** 判断が要った行（tools/build_v5_schedule.py ADJUSTMENTS と同じ。REPORT §判断） */
// 【UATFix】本番 UAT 後の修正（data/voice_v5/uat_patch.json = tools/v5_uat_patch.py）。修正した行・削除した行の確認は tests/uatfix_phase.test.mjs
const UAT = JSON.parse(read('data/voice/uat_patch.json')); // 【Slim】台帳は data/voice/（旧：data/voice_v5/）
const UAT_ROWS = new Set([...Object.keys(UAT.modify), ...Object.keys(UAT.remove)].map(Number));
const ADJ = { '56/train': { end: 630 }, '56/ship': { end: 630 }, '57/ship': { start: 660, end: 690 }, '318/train': { end: 945 }, '318/ship': { end: 945 }, '110/ship': { end: 990 }, '215/ship': { end: 390 }, '349/ship': { end: 630 } };

/* ---------------------------------------------------------------------- */
/* 音声監査                                                                */
/* ---------------------------------------------------------------------- */
test('音声監査：378 行 = 既存 99 + 自動収録 245 + 手動 31 + 再収録 3。台帳・master の人物・時刻・指定ファイル名が一致', () => {
  assert.equal(MASTER.length, 378);
  const kinds = { existing: 0, manual: 0, rerecord: 0, integrated: 0 };
  for (const r of MASTER) {
    const A = AUDIT[r.row];
    assert.equal(A['人物'], r.character_code, `row ${r.row}`);
    assert.equal(A['時刻'], r.time_start, `row ${r.row}`);
    if (A['区分'] === '既存収録済み') { kinds.existing++; continue; }
    assert.equal(A['指定ファイル名'], r.tts_filename, `row ${r.row}`);
    const id = A['指定ファイル名'].replace(/\.mp3$/, '');
    if (RERECORD[id]) kinds.rerecord++;
    else if (MANUAL[r.row]) kinds.manual++;
    else kinds.integrated++;
  }
  assert.deepEqual(kinds, { existing: 99, manual: 31, rerecord: 3, integrated: 245 });
});

test('音声監査：新規 279 本はすべて manifest にあり、ファイルが存在・重複なし・人物が一致・sha256 一致。既存 99 本は無変更', () => {
  const ids = new Set();
  for (const r of MASTER) {
    const A = AUDIT[r.row];
    if (A['区分'] === '既存収録済み') continue;
    const id = A['指定ファイル名'].replace(/\.mp3$/, '');
    assert.ok(!ids.has(id), `duplicate ${id}`);
    ids.add(id);
    const e = manifest[id];
    assert.ok(e, id);
    assert.equal(e.character_id, r.character_id, id);
    assert.equal(e.master_row, r.row, id);
    assert.ok(existsSync(root + 'audio/' + e.file), id);
    assert.equal(sha('audio/' + e.file), e.sha256, id);
    assert.ok(statSync(root + 'audio/' + e.file).size > 5000, id);
  }
  assert.equal(ids.size, 279);
  // ファイル名の重複なし（v5 の 279 本）。【Slim】audio/voice/<人物>/ に最初の 99 本と同居するので、最初の 99 本（<番号>_…）を除く（旧：readdirSync(root + 'audio/voice/v5', …)）
  const files = readdirSync(root + 'audio/voice', { recursive: true }).map(String).filter((f) => f.endsWith('.mp3')).map((f) => f.split(/[\\/]/).pop()).filter((f) => !/^\d\d_/.test(f)).filter((f) => !/_u\d+\.mp3$/.test(f)).filter((f) => !/_(xmas|omisoka|joya|osoji)2026\.mp3$/.test(f)); /* 【Osoji】大掃除 9 本も除く（旧：xmas|omisoka|joya） */ // 【UATFix】UAT の再収録 29 本（<人物>_<HHMM>_u<行>）は除く。【YearEnd】年末の限定会話 27 本（<人物>_<場面>2026）も除く
  assert.equal(files.length, 279);
  assert.equal(new Set(files).size, 279);
  // 既存 99 本：ファイル名・sha256 は Full Voice の時のまま（上書きしていない）
  const legacy = Object.entries(manifest).filter(([k]) => /^\d\d_/.test(k));
  assert.equal(legacy.length, 99);
  for (const [k, e] of legacy) {
    assert.equal(e.file, `voice/${VOICE_PERSON_DIR[e.character_id]}/${k}.mp3`); // 【Slim】人物ごとのフォルダへ移動（ファイル名は同じ）（旧：`voice/${k}.mp3`）
    assert.equal(sha('audio/' + e.file), e.sha256, k);
  }
});

test('音声監査：再収録 3 本は個別添付の版（統合 ZIP の review/ の不採用版ではない）。手動収録 31 本は台帳の sha256 と一致・加工なし', () => {
  for (const [id, h] of Object.entries(RERECORD)) {
    assert.equal(manifest[id].sha256, h.attached, id);
    assert.notEqual(manifest[id].sha256, h.rejected, id);
    assert.equal(manifest[id].audio_source, 'rerecord');
  }
  assert.equal(Object.keys(MANUAL).length, 31);
  for (const [row, m] of Object.entries(MANUAL)) {
    const id = m['指定ファイル名'].replace(/\.mp3$/, '');
    assert.equal(manifest[id].sha256, m.sha256, id);
    assert.equal(manifest[id].audio_source, 'manual', id);
    assert.equal(manifest[id].display_dialogue, m['表示用セリフ'], `${id}：手動収録の更新済みセリフ`);
    assert.equal(+row, manifest[id].master_row);
  }
  // S 22:15（r123）は手動収録時の変更後のセリフ。【AromaNight】再収録 S_2215_u123 へ差し替え（旧音声は manifest に残る。旧：schedule のセリフ = r123 のセリフ）
  assert.equal(manifest.S_2215_r123.display_dialogue, '師匠、今日も⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️に過ごせましたか？ そうでしたか。ではXで皆さんにも聞いてみますね。');
  assert.equal(manifest.S_2215_r123.superseded_by, 'S_2215_u123'); // 【AromaNight】
  assert.equal(getResidentState('S', mins('22:15'), 'train').dialogue, manifest.S_2215_u123.display_dialogue); // 【AromaNight】旧：r123 のセリフ
  assert.equal(getResidentState('S', mins('22:15'), 'ship').dialogue, manifest.S_2215_u123.display_dialogue); // 【AromaNight】旧：r123 のセリフ
});

test('音声監査：master の全 360 行（通常）は、車両・時間帯・場所の一致する state から 1 つの voiceId に解決する（列車 359・船 356）', () => {
  const rowVoice = {};
  for (const [k, e] of Object.entries(manifest)) if (e.scene_type === 'normal') rowVoice[e.master_row] = k;
  let n = 0;
  for (const r of MASTER.filter((x) => x.scene_type.startsWith('通常') && !UAT_ROWS.has(x.row))) { // 【UATFix】UAT で直した行は uatfix_phase で確認
    const vid = rowVoice[r.row];
    assert.ok(vid, `row ${r.row}`);
    for (const v of ['train', 'ship']) {
      if (!r.vehicle.split('/').includes(v)) continue;
      const adj = ADJ[`${r.row}/${v}`] ?? {};
      const start = adj.start ?? mins(r.time_start);
      const s = getResidentState(r.character_id, start, v);
      assert.equal(s.startMinutes, start, `${v} row ${r.row}`);
      const e0 = mins(r.time_end) || 1440;
      assert.equal(s.endMinutes, adj.end ?? (e0 === 0 ? 1440 : e0), `${v} row ${r.row} end`);
      assert.equal(cat.resolve(s, v), vid, `${v} row ${r.row}`);
      assert.equal(s.dialogue, manifest[vid].display_dialogue, `${v} row ${r.row} text`);
      // 場所：「A (train) / B (ship)」は車両ごと
      const loc = r.location.includes('/') ? (r.location.split('/').map((x) => x.trim()).find((x) => x.endsWith(`(${v})`)) ?? r.location.split('/')[0].trim()).replace(/ \((train|ship)\)$/, '') : r.location;
      assert.equal(s.location, loc, `${v} row ${r.row} location`);
      n++;
    }
  }
  // 【UATFix】UAT で直した行（列車・船の両方）を除く（旧：359 + 356）
  // 【Collection】列車専用・船専用の行も UAT の表で直したので、行ごとに master の車両の数だけ除く（旧：- 2 * UAT_ROWS.size）
  const uatPairs = MASTER.filter((x) => x.scene_type.startsWith('通常') && UAT_ROWS.has(x.row)).reduce((k, x) => k + x.vehicle.split('/').length, 0);
  assert.equal(n, 359 + 356 - uatPairs);
  // 時刻が重複する行（C 10:00 の 2 行）は削除していない：列車・船とも row 56、船だけ row 57（11:00 へ）
  assert.equal(cat.resolve(getResidentState('C', 600, 'ship'), 'ship'), 'C_1000_r056');
  assert.equal(cat.resolve(getResidentState('C', 660, 'ship'), 'ship'), '02_monkey_normal_04'); // 【Collection】船も列車の版（会話の共通化。旧：'02_monkey_normal_09' の「甲板」版）
});

test('スケジュール：master に無い時間は自分の部屋で睡眠（深夜 15 分だけのラウンジの前後も）。Lock は正式ルールのまま', () => {
  for (const v of ['train', 'ship']) {
    for (const id of RESIDENT_IDS) {
      for (let m = 0; m < 1440; m++) {
        const s = getResidentState(id, m, v);
        if (s.sleeping) {
          assert.equal(s.location, HOME_ROOMS[v][id], `${v} ${id} ${m}`);
          assert.equal(s.dialogue, null);
        }
      }
    }
  }
  // リンさん：0:30–0:45 だけラウンジ（その間 Room1 は空室で開く）
  //   【UATFix】0:00–1:00 は Room1 で起きている（Anki）→ 1:00 から睡眠。夜中の 15 分のラウンジは 4:30–4:45（旧：29 / 30 / 45 / 35 / 50）
  for (const v of ['train', 'ship']) {
    assert.equal(getResidentState('rin', 269, v).sleeping, true); // 【UATFix】旧：29
    assert.equal(getResidentState('rin', 270, v).location, 'Dining & Lounge'); // 【UATFix】旧：30
    assert.equal(getResidentState('rin', 285, v).sleeping, true); // 【UATFix】旧：45
    assert.equal(getRoomState('Room1', 275, v).locked, false); // 【UATFix】旧：35
    assert.equal(getRoomState('Room1', 290, v).locked, true); // 【UATFix】旧：50
    assert.equal(getResidentState('tiger', 600, v).sleeping, true, 'Sy は 8:00–13:00 睡眠（夜行性）');
  }
});

/* ---------------------------------------------------------------------- */
/* 煙の出る料理（4 イベント）                                              */
/* ---------------------------------------------------------------------- */
const rinType = (m, v) => resolveMealType(getResidentState('rin', m, v));
test('煙の料理：12:00–13:00 赤・15:00–15:30 紫のカレー・18:00–19:00 緑・20:30–21:00 緑のスムージー（列車・船）。時間外・二重発火なし', () => {
  for (const v of ['train', 'ship']) {
    const want = (m) => (m >= 720 && m < 780 ? 'mystery_red' : m >= 900 && m < 930 ? 'mystery_purple_curry' : m >= 1080 && m < 1140 ? 'mystery_green' : m >= 1230 && m < 1260 ? 'mystery_green_smoothie' : null);
    for (let m = 0; m < 1440; m++) {
      const t = rinType(m, v);
      const w = want(m);
      if (w) assert.equal(t, w, `${v} ${m}`);
      else assert.ok(!t || !t.startsWith('mystery'), `${v} ${m} ${t}`);
      // すすめる側には煙の料理を出さない（煙はリンさんの前の 1 皿だけ）
      for (const s of getAllResidentStates(m, v)) if (s.residentId !== 'rin') assert.ok(!String(resolveMealType(s)).startsWith('mystery'), `${v} ${m} ${s.residentId}`);
    }
    // 18 時台の緑の料理と 20:30 の緑のスムージーは別のイベント（別の形）
    assert.notEqual(rinType(1110, v), rinType(1230, v));
  }
});

test('煙の色：赤・紫・緑は色相で分かれる（明度・彩度だけの違いではない）。スムージーはグラスの上から湧く', () => {
  const hue = (hex) => { const c = new THREE.Color(hex); const h = {}; c.getHSL(h); return h.h * 360; };
  const H = Object.fromEntries(Object.entries(SMOKE_STYLE.colors).map(([k, [core]]) => [k, hue(core)]));
  const dist = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
  assert.ok(dist(H.red, H.purple) > 60 && dist(H.red, H.green) > 60 && dist(H.green, H.purple) > 60, JSON.stringify(H));
  assert.equal(MEAL_SMOKE.mystery_purple_curry, 'purple');
  assert.equal(MEAL_SMOKE.mystery_green_smoothie, 'blue'); // 【UATFix】20:30 のスムージーの煙は青（旧：'green'）
  // カレーライス：皿 + ごはん + ルウ（料理は低い皿）。スムージー：背の高い容器（グラス）+ ストロー
  const curry = buildMealGeometry(THREE, 'mystery_purple_curry');
  const sm = buildMealGeometry(THREE, 'mystery_green_smoothie');
  curry.computeBoundingBox();
  sm.computeBoundingBox();
  assert.ok(curry.boundingBox.max.y < 0.06 && curry.boundingBox.max.x - curry.boundingBox.min.x > 0.2, 'カレー皿');
  assert.ok(sm.boundingBox.max.y > 0.15 && sm.boundingBox.max.x - sm.boundingBox.min.x < 0.12, 'グラス');
  assert.ok(MEAL_SMOKE_BASE.mystery_green_smoothie > 0.12 && MEAL_SMOKE_BASE.mystery_green_smoothie < sm.boundingBox.max.y);
});

test('煙の料理：MealPropLayer でイベントの間だけ表示し、終わったら隠す（料理の Mesh・煙とも。列車・船）。煙は料理ごとに 1 つ', () => {
  for (const v of ['train', 'ship']) {
    const sections = { lounge: new THREE.Group(), viewroom: new THREE.Group(), aft: new THREE.Group() };
    const chars = {};
    const I = { kind: v, sections, scene: new THREE.Scene(), characters: chars, placer: { minute: 0, mode: 'schedule', moves: 0 } };
    const L = new MealPropLayer(I, { THREE, material: new THREE.MeshStandardMaterial({ vertexColors: true }) });
    const at = (m) => {
      for (const id of RESIDENT_IDS) chars[id] = { unplaced: false, schedule: getResidentState(id, m, v) };
      I.placer.minute = m;
      L.update(0.016);
      return L.snapshot().find((x) => x.residentId === 'rin') ?? null;
    };
    assert.equal(at(905).type, 'mystery_purple_curry');
    assert.equal(at(905).smoke, 'purple');
    assert.equal(at(1235).type, 'mystery_green_smoothie');
    assert.equal(at(1100).type, 'mystery_green');
    assert.equal(at(935), null, '15:30 でカレーは消える');
    assert.equal(at(1265), null, '21:00 でスムージーは消える');
    const rinSlot = [...L.slots.values()].find((s) => s.meshes.mystery_purple_curry);
    assert.equal(rinSlot.group.visible, false);
    assert.ok(Object.values(rinSlot.smoke).every((p) => !p.group.visible), '煙も隠れる');
    assert.ok(rinSlot.smoke.mystery_green && rinSlot.smoke.mystery_green_smoothie && rinSlot.smoke.mystery_green !== rinSlot.smoke.mystery_green_smoothie, '緑の料理とスムージーは別の煙');
    L.dispose();
  }
});

/* ---------------------------------------------------------------------- */
/* Room 1 の訪問・ベッドの跳躍                                              */
/* ---------------------------------------------------------------------- */
test('訪問：C・S 9:30–10:30・C 20:00–20:30・S 22:00–22:30 はリンさんの Room1（列車・船）。セリフ・音声も訪問の行', () => {
  for (const v of ['train', 'ship']) {
    const loc = (id, m) => getResidentState(id, m, v).location;
    for (let m = 570; m < 630; m++) { assert.equal(loc('monkey', m), 'Room1', `${v} C ${m}`); assert.equal(loc('squirrel', m), 'Room1', `${v} S ${m}`); }
    for (let m = 1200; m < 1230; m++) assert.equal(loc('monkey', m), 'Room1');
    for (let m = 1320; m < 1350; m++) assert.equal(loc('squirrel', m), 'Room1');
    assert.notEqual(loc('monkey', 630), 'Room1');
    assert.notEqual(loc('monkey', 1230), 'Room1');
    assert.notEqual(loc('squirrel', 1350), 'Room1');
    // 訪問中も Room1 は開いている（リンさん・訪問者とも起きている）
    assert.equal(getRoomState('Room1', 1220, v).locked, false);
    assert.deepEqual(getRoomState('Room1', 600, v).occupants, ['rin', 'monkey', 'squirrel']);
    assert.equal(cat.resolve(getResidentState('rin', 1215, v), v), 'Rin_2015_r036');
    assert.equal(cat.resolve(getResidentState('monkey', 1215, v), v), 'C_2015_r078');
    assert.match(getResidentState('rin', 1215, v).dialogue, /ベッドの上で跳ねないで/);
  }
});

test('訪問の置き場所：C はベッドのマットレスの上（列車の簡易ベッド・船のベッド A）・S は C と重ならない自然な位置（家具の配置は変えない）', () => {
  // 列車：簡易ベッド x cx-2.02〜cx-0.34・z 2.2〜2.92・上面 0.52（cx -4.32）
  const tb = { x0: -4.32 + ROOM1_DESK.bed.rx0, x1: -4.32 + ROOM1_DESK.bed.rx1, z0: ROOM1_DESK.bed.z0, z1: ROOM1_DESK.bed.z1 };
  const tc = VISITOR_PLACEMENTS.train.Room1.monkey;
  assert.ok(tc.x - BODY_RADIUS.monkey > tb.x0 + 0.2 && tc.x + BODY_RADIUS.monkey < tb.x1 && tc.z - BODY_RADIUS.monkey > tb.z0 && tc.z + BODY_RADIUS.monkey < tb.z1, 'C は列車のベッドの上（枕から離す）');
  assert.equal(tc.y, 0.52);
  const ts = VISITOR_PLACEMENTS.train.Room1.squirrel;
  assert.ok(ts.x > -4.32 - BENCH.x1 && ts.x < -4.32 - BENCH.x0 && ts.z < BENCH.z1 && ts.y === BENCH.seatTop, 'S は先頭側のベンチの座面');
  // 船：ベッド A（u 0.08〜1.9・w 0.2〜1.15。右舷 Room1：x = -5.25 + u、z = w）
  const sc = VISITOR_PLACEMENTS.ship.Room1.monkey;
  assert.ok(sc.x - BODY_RADIUS.monkey > -5.25 + CAB.bedA.u0 && sc.x + BODY_RADIUS.monkey < -5.25 + CAB.bedA.u1 && sc.z - BODY_RADIUS.monkey > CAB.bedA.w0 && sc.z + BODY_RADIUS.monkey < CAB.bedA.w1, 'C は船のベッド A の上');
  assert.equal(sc.y, 0.52);
  const ss = VISITOR_PLACEMENTS.ship.Room1.squirrel;
  assert.equal(ss.y, 0);
  assert.ok(ss.x > -5.25 + CAB.bedA.u1 + BODY_RADIUS.squirrel, 'S はベッドの外の床');
  for (const v of ['train', 'ship']) {
    const c = VISITOR_PLACEMENTS[v].Room1.monkey;
    const s = VISITOR_PLACEMENTS[v].Room1.squirrel;
    assert.ok(Math.hypot(c.x - s.x, c.z - s.z) > 0.9, `${v} C と S は離れる`);
    const r = resolvePlacement(v, 'monkey', 'Room1', getResidentState('monkey', 1210, v));
    assert.deepEqual([r.ok, r.visitor, r.zone, r.placement.slot], [true, true, 'room1', 'room1-bed']);
    assert.equal(resolvePlacement(v, 'monkey', 'Room3').ok, false, '訪問先として定義していない部屋には置かない');
    const val = validateResidentPlacements(v);
    assert.ok(val.ok, `${v} ${JSON.stringify(val.overlaps.slice(0, 3))}`);
  }
});

test('跳躍：20:15–20:30 の C だけ（9:30・20:00 は座ったまま）。高さ 0〜0.24 m（ベッドより下へ行かない・天井に届かない）', () => {
  const st = (m, v = 'train') => RESIDENT_IDS.map((id) => getResidentState(id, m, v));
  for (const v of ['train', 'ship']) {
    assert.equal(eventState(v, st(1215, v)).bounce, true);
    assert.equal(eventState(v, st(1229, v)).bounce, true);
    for (const m of [1200, 1214, 1230, 600]) assert.equal(eventState(v, st(m, v)).bounce, false, `${v} ${m}`);
    assert.equal(eventState(v, st(1220, v), 'newyear').bounce, false, '元日・出発前は無し');
  }
  let lo = Infinity, hi = -Infinity;
  for (let t = 0; t < 5; t += 0.01) { const o = bounceOffset(t); lo = Math.min(lo, o.y); hi = Math.max(hi, o.y); assert.ok(o.scaleY >= BOUNCE.squash - 1e-9 && o.scaleY <= 1); }
  assert.ok(lo >= 0 && lo < 0.01, `最低 ${lo}`);
  assert.ok(Math.abs(hi - BOUNCE.height) < 0.005, `最高 ${hi}`);
  // 天井：掛け布団 0.52 + 最高 0.24 + C の背の高さ 0.5 < 天井 2.6（船の天井も同じ高さ以上）
  assert.ok(0.52 + BOUNCE.height + 0.5 < CEILING);
});

test('跳躍の 3D：SpecialEventLayer は跳ねる間だけ C の y を上げ、行が終わると置き場所の高さ・scale に戻す', () => {
  const group = new THREE.Group();
  group.position.y = 0.52;
  const c = { unplaced: false, group, seat: { y: 0.52 }, schedule: getResidentState('monkey', 1215, 'train') };
  const rin = { unplaced: false, group: new THREE.Group(), schedule: getResidentState('rin', 1215, 'train') };
  const I = { kind: 'train', characters: { monkey: c, rin }, placer: { minute: 1215, moves: 1 }, sections: {}, scene: new THREE.Scene() };
  const L = new SpecialEventLayer(I, { THREE });
  let maxY = 0;
  for (let i = 0; i < 80; i++) { L.update(0.02); maxY = Math.max(maxY, group.position.y); assert.ok(group.position.y >= 0.52 - 1e-9); }
  assert.ok(maxY > 0.7 && maxY <= 0.52 + BOUNCE.height + 1e-6, `${maxY}`);
  c.schedule = getResidentState('monkey', 1230, 'train');
  I.placer.minute = 1230;
  c.seat = { y: 0.5 }; // Room2 の席へ置き直された
  L.update(0.02);
  assert.equal(group.position.y, 0.5);
  assert.equal(group.scale.y, 1);
  assert.equal(L.snapshot().bouncing, false);
  L.dispose();
});

/* ---------------------------------------------------------------------- */
/* 書道の額「弩変態」                                                      */
/* ---------------------------------------------------------------------- */
test('書道の額：Y 10:00–10:30（Y の部屋にいる間）だけ。列車 Room2 のベンチの座面・船 Room3 の Y のベッドの上。時間外は非表示', () => {
  for (const v of ['train', 'ship']) {
    const st = (m) => RESIDENT_IDS.map((id) => getResidentState(id, m, v));
    assert.equal(eventState(v, st(600)).calligraphy, true);
    assert.equal(eventState(v, st(629)).calligraphy, true);
    for (const m of [599, 630, 720, 1200]) assert.equal(eventState(v, st(m)).calligraphy, false, `${v} ${m}`);
    assert.equal(eventState(v, st(610), 'prelaunch').calligraphy, false);
    assert.match(getResidentState('dog', 600, v).dialogue, /「弩変態」/);
    assert.equal(getResidentState('dog', 600, v).location, CALLIGRAPHY_SPOTS[v].room);
  }
  // 置き場所：列車 = ベンチの座面（x 1.42〜2.1・y 0.5）で Y（z 1.42）と重ならない。船 = ベッド A（上面 0.52）の上で Y と重ならない
  const t = CALLIGRAPHY_SPOTS.train;
  assert.ok(t.x > BENCH.x0 && t.x < BENCH.x1 && t.y === BENCH.seatTop);
  assert.ok(Math.abs(t.z - 1.42) - CALLIGRAPHY.paperW / 2 - CALLIGRAPHY.frame > BODY_RADIUS.dog, '列車：Y と重ならない');
  const s = CALLIGRAPHY_SPOTS.ship;
  const u = s.x + 5.25;
  const w = BEAM - s.z;
  assert.ok(u > CAB.bedA.u0 && u < CAB.bedA.u1 && w > CAB.bedA.w0 && w < CAB.bedA.w1 && s.y === 0.52, '船：ベッド A の上');
  assert.ok(Math.hypot(u - 1.21, w - 0.675) > BODY_RADIUS.dog + CALLIGRAPHY.paperW / 2, '船：Y と重ならない');
});

test('書道の額：紙面は「弩変態」の縦書き（上から 弩・変・態）を毛筆書体のグリフで描いた PNG（画像生成ではない）。3D は額縁 + 紙・時間外は非表示・dispose で解放', () => {
  const png = readFileSync(root + CALLIGRAPHY.texture);
  assert.equal(png.readUInt32BE(16), 320);
  assert.equal(png.readUInt32BE(20), 640, '縦長（縦書き）');
  const tool = read('tools/build_calligraphy.py');
  assert.match(tool, /TEXT = '弩変態'/);
  assert.match(tool, /for ch in TEXT:[\s\S]*y \+= chh/); // 1 文字ずつ上から下へ
  assert.doesNotMatch(tool, /怒変態|努変態/);
  assert.match(read('media/calligraphy/README.txt'), /Yuji Syuku.*Open Font License/);
  // 3D：テクスチャの読み込みは Node では行わない（TextureLoader をスタブ）
  const orig = THREE.TextureLoader.prototype.load;
  THREE.TextureLoader.prototype.load = function () { return new THREE.Texture(); };
  try {
    const sections = { room2: new THREE.Group() };
    const dog = { unplaced: false, group: new THREE.Group(), schedule: getResidentState('dog', 605, 'train') };
    const I = { kind: 'train', characters: { dog }, placer: { minute: 605, moves: 1 }, sections, scene: new THREE.Scene() };
    const L = new SpecialEventLayer(I, { THREE });
    L.update(0.016);
    assert.equal(L.snapshot().frameVisible, true);
    const root3 = sections.room2.children.find((o) => o.name === 'event:calligraphy');
    let meshes = 0;
    root3.traverse((o) => { if (o.isMesh) { meshes++; assert.equal(o.raycast.length, 0, 'raycast なし'); } });
    assert.equal(meshes, 2, '額縁 1 + 紙 1');
    dog.schedule = getResidentState('dog', 630, 'train');
    I.placer.minute = 630;
    L.update(0.016);
    assert.equal(root3.visible, false, '10:30 で非表示');
    L.dispose();
    assert.equal(sections.room2.children.length, 0, 'dispose で取り除く');
  } finally {
    THREE.TextureLoader.prototype.load = orig;
  }
});

/* ---------------------------------------------------------------------- */
/* イベントの置き場所（料理をすすめる住人）                                  */
/* ---------------------------------------------------------------------- */
test('イベントの置き場所：紫のカレー（Y・A・M）・スムージー（D・Sy）はリンさんのテーブルのまわり。時間外はいつもの席。重なりなし', () => {
  for (const v of ['train', 'ship']) {
    const rinP = resolvePlacement(v, 'rin', 'Dining & Lounge', getResidentState('rin', 905, v)).placement;
    for (const [id, m] of [['dog', 905], ['cat', 905], ['rabbit', 905], ['tiger', 1235], ['pony', 1235]]) {
      const s = getResidentState(id, m, v);
      assert.equal(s.location, 'Dining & Lounge', `${v} ${id}`);
      const r = resolvePlacement(v, id, 'Dining & Lounge', s);
      assert.equal(r.event, true, `${v} ${id}`);
      const d = Math.hypot(r.placement.x - rinP.x, r.placement.z - rinP.z);
      assert.ok(d < 3.0, `${v} ${id} はリンさんの近く（${d.toFixed(2)} m。船はコーヒーテーブルを挟んだソファーまで約 2.8 m）`);
      // 同じ住人でも時間外（例：A の 13:30 昼食）はいつもの席
      const other = getAllResidentStates(810, v).find((x) => x.residentId === id && x.location === 'Dining & Lounge');
      if (other) assert.ok(!resolvePlacement(v, id, 'Dining & Lounge', other).event);
    }
    for (const [loc, e] of Object.entries(EVENT_PLACEMENTS[v])) for (const [id, x] of Object.entries(e)) assert.ok(x.from < x.to && Number.isFinite(x.placement.x), `${v} ${loc} ${id}`);
  }
});

test('ResidentPlacer：イベントの置き場所は同じ場所のまま時刻で切り替わる（15:30 でいつもの席へ戻る）', () => {
  const chars = {};
  const placed = [];
  for (const id of RESIDENT_IDS) chars[id] = { id, homeSeat: { x: 0, y: 0, z: 0, facing: 0 }, group: { position: { x: 0, y: 0, z: 0 }, visible: true }, facing: 0 };
  const I = { kind: 'train', characters: chars, _placeResident: (c, seat, zone) => placed.push([c.id, seat?.slot ?? 'home', zone]), _onResidentsPlaced() {} };
  const P = new ResidentPlacer(I);
  P.sync(true, 905);
  assert.equal(P.current.cat.key, 'train/lounge/floor-roundtable/A');
  placed.length = 0;
  P.sync(false, 920); // 同じ行の続き → 置き直さない
  assert.deepEqual(placed.filter(([id]) => id === 'cat'), []);
  P.sync(false, 930); // A は 15:30 Room3 へ
  assert.equal(P.current.cat.location, 'Room3');
});
