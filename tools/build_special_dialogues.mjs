#!/usr/bin/env node
/**
 * 【Final:special】限定会話台帳（data/dialogue/special_dialogues.json）を作る。
 *   既存の限定イベントの会話（新規に創作しない）を、表示しているセリフ（コード）と音声（voice manifest）から集める：
 *     ・出発前（PRELAUNCH_READY・2026-12-24〜12-31。【YearEnd】旧 12-26〜）… journeystate.js の PRELAUNCH_DIALOGUE ＋ manifest の scene_type 'prelaunch'
 *     ・【YearEnd】クリスマス（12-25）・大晦日（12-31 12:00〜21:00）・除夜の鐘（12-31 21:00〜）… calendarmode.js の YEAR_END_DIALOGUE ＋ scene_type 'christmas' / 'omisoka' / 'joya'
 *     ・元日（2027-01-01）                         … calendarmode.js の NEW_YEAR_DIALOGUE ＋ manifest の scene_type 'newyear'
 *   公開日時 = イベント最終日の翌日 00:00 JST（+09:00）。会話 ID は fse.special.<イベント>.<キャラクター>（変えない・再利用しない）
 *   使い方：node tools/build_special_dialogues.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { PRELAUNCH_DIALOGUE, JOURNEY_BOUNDARIES } from '../js/journeystate.js';
import { NEW_YEAR_DIALOGUE, NEW_YEAR_DAY, YEAR_END_DIALOGUE, CHRISTMAS_DAY, NEW_YEARS_EVE, OSOJI_DIALOGUE, OSOJI_DAY } from '../js/calendarmode.js';

const root = new URL('../', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('audio/voice_manifest.json', root), 'utf8'));
const CHARS = ['rin', 'monkey', 'squirrel', 'duck', 'dog', 'cat', 'pony', 'tiger', 'rabbit'];
const nextDay = (ymd) => {
  const [y, m, d] = ymd.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + 1));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
};
const prevDay = (ymd) => {
  const [y, m, d] = ymd.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d - 1));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
};
function voiceFor(scene, ch) {
  const hit = Object.entries(manifest).filter(([, e]) => e.scene_type === scene && e.character_id === ch);
  if (hit.length !== 1) throw new Error(`${scene}/${ch}: voice ${hit.length}`);
  const [id, e] = hit[0];
  return { voiceId: id, audio: `audio/${e.file}`, sha256: e.sha256 };
}
function event(o) {
  return {
    eventId: o.eventId,
    name: o.name,
    nameEn: o.nameEn,
    startDate: o.startDate,
    endDate: o.endDate,
    publishAt: `${nextDay(o.endDate)}T00:00:00+09:00`,
    scene: o.scene,
    vehicles: ['train'],
    dialogues: CHARS.map((ch) => ({ id: `fse.special.${o.key}.${ch}`, character: ch, text: o.lines[ch], ...voiceFor(o.scene, ch) })),
  };
}
const out = {
  version: 1,
  note: '限定会話台帳（tools/build_special_dialogues.mjs）。公開日時（publishAt・JST）以降、DIALOGUE COLLECTION の SPECIAL DIALOGUES で字幕・音声を再生できる。通常会話の台帳（dialogue_registry.json）・達成率には含めない。イベントを足すときはここに 1 件足す（画面側の個別実装は不要）',
  timezone: 'Asia/Tokyo',
  events: [
    event({ eventId: 'prelaunch-2026', key: 'prelaunch2026', name: '出発前（乗車開始〜大晦日）', nameEn: 'BEFORE DEPARTURE', startDate: JOURNEY_BOUNDARIES.boardingDate, endDate: prevDay(JOURNEY_BOUNDARIES.departureDate), scene: 'prelaunch', lines: PRELAUNCH_DIALOGUE }),
    event({ eventId: 'newyear-2027', key: 'newyear2027', name: '元日', nameEn: "NEW YEAR'S DAY", startDate: NEW_YEAR_DAY, endDate: NEW_YEAR_DAY, scene: 'newyear', lines: NEW_YEAR_DIALOGUE }),
    // 【YearEnd】公開：クリスマス 2026-12-26 00:00・大晦日 / 除夜の鐘 2027-01-01 00:00（イベント最終日の翌日 00:00 JST）
    event({ eventId: 'christmas-2026', key: 'christmas2026', name: 'クリスマス', nameEn: 'CHRISTMAS', startDate: CHRISTMAS_DAY, endDate: CHRISTMAS_DAY, scene: 'christmas', lines: YEAR_END_DIALOGUE.christmas }),
    // 【Osoji】公開：2026-12-30 00:00 JST
    event({ eventId: 'osoji-2026', key: 'osoji2026', name: '大掃除', nameEn: 'YEAR-END CLEANING', startDate: OSOJI_DAY, endDate: OSOJI_DAY, scene: 'osoji', lines: OSOJI_DIALOGUE }),
    event({ eventId: 'omisoka-2026', key: 'omisoka2026', name: '大晦日', nameEn: "NEW YEAR'S EVE", startDate: NEW_YEARS_EVE, endDate: NEW_YEARS_EVE, scene: 'omisoka', lines: YEAR_END_DIALOGUE.omisoka }),
    event({ eventId: 'joya-2026', key: 'joya2026', name: '除夜の鐘', nameEn: 'JOYA NO KANE', startDate: NEW_YEARS_EVE, endDate: NEW_YEARS_EVE, scene: 'joya', lines: YEAR_END_DIALOGUE.joya }),
  ],
};
writeFileSync(new URL('data/dialogue/special_dialogues.json', root), JSON.stringify(out, null, 1) + '\n');
console.log(out.events.map((e) => `${e.eventId} ${e.startDate}..${e.endDate} → ${e.publishAt} (${e.dialogues.length})`).join('\n'));
