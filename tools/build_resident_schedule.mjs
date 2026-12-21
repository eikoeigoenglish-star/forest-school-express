#!/usr/bin/env node
/**
 * tools/build_resident_schedule.mjs — 住人スケジュール TSV → runtime data module の変換（【Phase 2.5】列車・船の 2 系統）
 * ---------------------------------------------------------------------------
 * 正解データ（single source of truth。受領したファイルを無改変で保存）
 *   列車：data/residents/dht_express_resident_schedule_train_with_dynamic_lock.tsv
 *   船  ：data/residents/dht_express_resident_schedule_ship_with_dynamic_lock.tsv
 * 生成物：js/interior/data/residentschedule.js（手で編集しない。TSV を直したらこのスクリプトを再実行）
 *
 *   node tools/build_resident_schedule.mjs          … 生成物を書き出す（必ず列車・船の両方。片方だけは生成しない）
 *   node tools/build_resident_schedule.mjs --check  … 生成物が 2 つの TSV と一致しているかだけ確認（不一致なら exit 1）
 *
 * 変換ルール（文言・時刻・場所・備考・Lock は一切書き換えない）
 *   キャラ  : 表示名 → 既存の内部 ID（列車・船で共通。リンさん = rin、動物 8 匹 = interior/data/residents.js から逆引き）
 *   時間帯  : "HH:MM<=t<HH:MM" → start / end（分。半開区間 start <= t < end。24:00 = 1440）
 *   場所    : "Room2(Lock)" → location: 'Room2'。場所の語彙は乗り物ごと（船だけ Room4・Aft Observation Deck、列車だけ Corridor）
 *   Lock    : Lock 列 TRUE / FALSE → locked。これは住人個人ではなく「その時間帯にその住人がいる部屋」の Lock 状態
 *   セリフ  : "-" → dialogue: null, sleeping: true（睡眠・昼寝などでセリフなし）。それ以外は原文のまま, sleeping: false
 *   備考    : 原文のまま（空欄は null）
 * 検証（どれかに違反したら生成しない＝例外）
 *   ・見出し行（6 列）・列数・時刻書式・場所の語彙（乗り物ごと）・キャラ名（9 人）・Lock 値（TRUE / FALSE）
 *   ・場所の「(Lock)」表記と Lock 列が一致すること。Lock = TRUE は部屋（Room n）だけ
 *   ・セリフ "-" の行は備考に「睡眠」「就寝」「昼寝」のどれかを含むこと
 *   ・各キャラの行が 00:00 から 24:00 まで隙間・重なりなく並ぶこと
 *   ・Room Lock の正式ルール：各分・各部屋で「1 人以上いて全員 sleeping」⇔ その部屋にいる全員の Lock 列が TRUE
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';
import { RESIDENTS } from '../js/interior/data/residents.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const OUT_PATH = join(ROOT, 'js/interior/data/residentschedule.js');

/** 乗り物ごとの TSV・場所の語彙・部屋（Room Lock の対象） */
export const VEHICLE_CONFIG = {
  train: {
    tsv: join(ROOT, 'data/residents/dht_express_resident_schedule_train_v5.tsv'), // 【FullVoiceV5】v5（40 コマ）。tools/build_v5_schedule.py が master CSV から作る（旧：*_train_with_dynamic_lock.tsv）
    rooms: ['Room1', 'Room2', 'Room3'],
    locations: ['Room1', 'Room2', 'Room3', 'Corridor', 'View Room', 'Dining & Lounge'],
  },
  ship: {
    tsv: join(ROOT, 'data/residents/dht_express_resident_schedule_ship_v5.tsv'), // 【FullVoiceV5】v5（40 コマ）。tools/build_v5_schedule.py が master CSV から作る（旧：*_ship_with_dynamic_lock.tsv）
    rooms: ['Room1', 'Room2', 'Room3', 'Room4'],
    locations: ['Room1', 'Room2', 'Room3', 'Room4', 'Aft Observation Deck', 'View Room', 'Dining & Lounge'],
  },
};
export const VEHICLE_TYPES = Object.keys(VEHICLE_CONFIG);

export const HEADER = ['キャラ', '時間帯', '場所', 'セリフ', '備考', 'Lock'];
const SLEEP_NOTE_RE = /睡眠|就寝|昼寝/;

/** 住人の並び（Debug 表示・getAllResidentStates の順）と短い表示コード。列車・船で共通 */
export function residentTable() {
  return [
    { id: 'rin', code: 'Rin', name: 'リンさん' },
    ...Object.entries(RESIDENTS).map(([id, r]) => ({ id, code: r.code, name: r.name })),
  ];
}

const hm = (h, m) => Number(h) * 60 + Number(m);
const fmt = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/**
 * TSV テキスト → { residents, entries }（純粋関数。テストからも呼ぶ）
 * @param {string} text
 * @param {'train'|'ship'} vehicle
 */
export function buildScheduleFromTsv(text, vehicle) {
  const cfg = VEHICLE_CONFIG[vehicle];
  if (!cfg) throw new Error(`unknown vehicle ${JSON.stringify(vehicle)}`);
  const residents = residentTable();
  const byName = new Map(residents.map((r) => [r.name, r]));
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  const header = lines[0].split('\t');
  if (header.join('\t') !== HEADER.join('\t')) throw new Error(`[${vehicle}] TSV header mismatch: ${JSON.stringify(header)}`);
  const entries = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === '') continue;
    const row = i + 1; // TSV の行番号（1 始まり。見出し = 1 行目）
    const at = `[${vehicle}] row ${row}`;
    const cols = line.split('\t');
    if (cols.length !== HEADER.length) throw new Error(`${at}: expected ${HEADER.length} columns, got ${cols.length}`);
    const [name, span, place, dialogue, note, lock] = cols;
    const r = byName.get(name);
    if (!r) throw new Error(`${at}: unknown character ${JSON.stringify(name)}`);
    const t = /^(\d{2}):(\d{2})<=t<(\d{2}):(\d{2})$/.exec(span);
    if (!t) throw new Error(`${at}: bad time span ${JSON.stringify(span)}`);
    const start = hm(t[1], t[2]);
    const end = hm(t[3], t[4]);
    if (+t[2] > 59 || +t[4] > 59 || start < 0 || end > 1440 || start >= end) throw new Error(`${at}: invalid time span ${span}`);
    const p = /^(.+?)(\(Lock\))?$/.exec(place);
    const location = p[1];
    if (!cfg.locations.includes(location)) throw new Error(`${at}: location ${JSON.stringify(place)} is not valid for ${vehicle}`);
    if (lock !== 'TRUE' && lock !== 'FALSE') throw new Error(`${at}: Lock must be TRUE or FALSE, got ${JSON.stringify(lock)}`);
    const locked = lock === 'TRUE';
    if (locked !== !!p[2]) throw new Error(`${at}: place ${JSON.stringify(place)} disagrees with Lock column ${lock}`);
    if (locked && !cfg.rooms.includes(location)) throw new Error(`${at}: Lock TRUE outside a room (${location})`);
    if (dialogue === '') throw new Error(`${at}: empty dialogue (use "-" for none)`);
    const sleeping = dialogue === '-';
    if (sleeping && !SLEEP_NOTE_RE.test(note)) throw new Error(`${at}: dialogue "-" but note has no sleep keyword: ${JSON.stringify(note)}`);
    const resolvedDialogue = sleeping ? null : dialogue.replace(/\\n/g, '\n');
    entries.push({ id: r.id, start, end, location, locked, sleeping, dialogue: resolvedDialogue, note: note === '' ? null : note, row });
  }
  // 各キャラ：00:00〜24:00 を隙間・重なりなく覆うこと
  const minuteTable = new Map();
  for (const r of residents) {
    const list = entries.filter((e) => e.id === r.id).sort((a, b) => a.start - b.start);
    if (!list.length) throw new Error(`[${vehicle}] ${r.name}: no rows`);
    let at = 0;
    for (const e of list) {
      if (e.start !== at) throw new Error(`[${vehicle}] ${r.name}: ${e.start > at ? 'gap' : 'overlap'} at minute ${Math.min(at, e.start)} (row ${e.row})`);
      at = e.end;
    }
    if (at !== 1440) throw new Error(`[${vehicle}] ${r.name}: schedule ends at minute ${at}, not 24:00`);
    const tbl = new Array(1440);
    for (const e of list) for (let m = e.start; m < e.end; m++) tbl[m] = e;
    minuteTable.set(r.id, tbl);
  }
  // Room Lock の正式ルール：1 人以上いて全員 sleeping ⇔ Lock。TSV の Lock 列（その部屋にいる全員分）と一致すること
  for (let m = 0; m < 1440; m++) {
    for (const room of cfg.rooms) {
      const occ = residents.map((r) => minuteTable.get(r.id)[m]).filter((e) => e.location === room);
      const derived = occ.length > 0 && occ.every((e) => e.sleeping);
      const bad = occ.filter((e) => e.locked !== derived);
      if (bad.length) {
        throw new Error(`[${vehicle}] Room Lock rule mismatch at ${fmt(m)} ${room}: derived ${derived ? 'LOCK' : 'OPEN'} but TSV Lock = ${bad.map((e) => `${e.locked} (row ${e.row})`).join(', ')}`);
      }
    }
  }
  return { residents, entries };
}

/** 2 つの TSV テキスト → 生成物（文字列）。片方だけでは作らない */
export function renderModule(texts) {
  const residents = residentTable();
  const blocks = VEHICLE_TYPES.map((v) => {
    const text = texts[v];
    if (typeof text !== 'string') throw new Error(`missing TSV for ${v}`);
    const { entries } = buildScheduleFromTsv(text, v);
    const cfg = VEHICLE_CONFIG[v];
    const sha = createHash('sha256').update(text).digest('hex');
    return `  ${v}: {
    source: { file: ${JSON.stringify(relative(ROOT, cfg.tsv))}, sha256: ${JSON.stringify(sha)}, rows: ${entries.length} },
    rooms: ${JSON.stringify(cfg.rooms)},
    locations: ${JSON.stringify(cfg.locations)},
    entries: [
${entries.map((e) => `      ${JSON.stringify(e)},`).join('\n')}
    ],
  },`;
  });
  return `/**
 * interior/data/residentschedule.js — 住人スケジュール（自動生成。手で編集しないこと）【Phase 2.5】列車・船の 2 系統
 * ---------------------------------------------------------------------------
 * 生成元（正解データ）:
${VEHICLE_TYPES.map((v) => ` *   ${v.padEnd(5)}: ${relative(ROOT, VEHICLE_CONFIG[v].tsv)}`).join('\n')}
 * 生成コマンド: node tools/build_resident_schedule.mjs（変換ルールはスクリプト冒頭）
 * 参照は js/residentschedule.js（resolver）から。
 *
 * RESIDENT_SCHEDULES[vehicle] = { source, rooms, locations, entries }
 *   rooms     … Room Lock の対象（列車 Room1〜3 / 船 Room1〜4）
 *   locations … 場所の語彙（列車は Corridor、船は Room4・Aft Observation Deck）
 *   entry     … { id, start, end, location, locked, sleeping, dialogue, note, row }
 *     id        既存の内部 ID（列車・船で共通：rin / monkey / squirrel / duck / dog / cat / pony / tiger / rabbit）
 *     start/end 分（半開区間 start <= t < end。end 1440 = 24:00）
 *     locked    TSV の Lock 列（その住人がいる部屋の Lock 状態。部屋単位）
 *     sleeping  TSV のセリフが "-"（dialogue は null）
 *     row       TSV の行番号（見出し = 1）
 */

/** 住人の並び（Debug 表示順。列車・船で共通）。code は Debug 用の短い名前（Sy と S は別人） */
export const SCHEDULE_RESIDENTS = [
${residents.map((r) => `  ${JSON.stringify(r)},`).join('\n')}
];

export const RESIDENT_SCHEDULES = {
${blocks.join('\n')}
};
`;
}

export function readTsvs() {
  return Object.fromEntries(VEHICLE_TYPES.map((v) => [v, readFileSync(VEHICLE_CONFIG[v].tsv, 'utf8')]));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const out = renderModule(readTsvs());
  const rel = relative(ROOT, OUT_PATH);
  if (process.argv.includes('--check')) {
    if (readFileSync(OUT_PATH, 'utf8') !== out) {
      console.error(`✗ ${rel} is out of date with the TSVs. Run: node tools/build_resident_schedule.mjs`);
      process.exit(1);
    }
    console.log(`✓ ${rel} matches ${VEHICLE_TYPES.map((v) => relative(ROOT, VEHICLE_CONFIG[v].tsv)).join(' + ')}`);
  } else {
    writeFileSync(OUT_PATH, out);
    console.log(`wrote ${rel} (${VEHICLE_TYPES.map((v) => `${v} ${buildScheduleFromTsv(readTsvs()[v], v).entries.length} rows`).join(', ')})`);
  }
}
