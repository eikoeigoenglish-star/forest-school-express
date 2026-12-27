/** 【Osoji】2026-12-29 限定「大掃除スペシャル」：日付の境界・配置・字幕と音声・SPECIAL DIALOGUES・皿のバナナ・後片付け */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { CALENDAR_MODES as CM, getCalendarMode, resolveResidentModes, OSOJI_DIALOGUE, OSOJI_ROOMS, osojiResidentState } from '../js/calendarmode.js';
import { JOURNEY_STATES } from '../js/journeystate.js';
import { RESIDENT_IDS } from '../js/residentschedule.js';
import { SpecialDialogueLedger } from '../js/collection/specialdialogues.js';
import { CALENDAR_MEALS } from '../js/mealprops.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const json = (f) => JSON.parse(readFileSync(root + f, 'utf8'));
const manifest = json('audio/voice_manifest.json');
const DIR = { rin: 'Rin', monkey: 'C', squirrel: 'S', duck: 'H', dog: 'Y', cat: 'A', pony: 'D', tiger: 'Sy', rabbit: 'M' };

const mode = (date) => getCalendarMode({ date, state: JOURNEY_STATES.PRELAUNCH_READY });
test('大掃除は 2026-12-29 の 1 日だけ。前後の日は従来のまま', () => {
  assert.equal(mode('2026-12-29'), CM.OSOJI);
  for (const d of ['2026-12-25', '2026-12-26', '2026-12-28', '2026-12-30', '2026-12-31', '2027-12-29']) assert.notEqual(mode(d), CM.OSOJI, d);
  assert.equal(mode('2026-12-28'), mode('2026-12-30'));
});

test('配置：列車の 9 人（Room1 は Rin・M・S・Y の 4 人だけ、C と A は View Room、D は廊下）', () => {
  assert.deepEqual(Object.keys(OSOJI_ROOMS.train).sort(), [...RESIDENT_IDS].sort());
  const at = (loc) => RESIDENT_IDS.filter((id) => OSOJI_ROOMS.train[id] === loc).sort();
  assert.deepEqual(at('Room1'), ['dog', 'rabbit', 'rin', 'squirrel']);
  assert.deepEqual(at('View Room'), ['cat', 'monkey']);
  assert.deepEqual([at('Room2'), at('Room3'), at('Corridor')], [['duck'], ['tiger'], ['pony']]);
});

test('音声：9 本が話者どおりにあり、字幕と一致・中身は受領した MP3 のまま（sha256）・voiceId は新規', () => {
  for (const id of RESIDENT_IDS) {
    const vid = `${DIR[id]}_osoji2026`;
    const e = manifest[vid];
    assert.ok(e, vid);
    assert.equal(e.character_id, id);
    assert.equal(e.scene_type, 'osoji');
    assert.equal(e.display_dialogue, OSOJI_DIALOGUE[id]);
    assert.equal(e.file, `voice/${DIR[id]}/${vid}.mp3`);
    assert.equal(createHash('sha256').update(readFileSync(root + 'audio/' + e.file)).digest('hex'), e.sha256, vid);
  }
  assert.equal(Object.values(manifest).filter((e) => e.scene_type === 'osoji').length, 9);
});

test('SPECIAL DIALOGUES：大掃除 9 件。12/30 00:00 JST に公開・それより前は字幕と音声を出さない', () => {
  const L = new SpecialDialogueLedger(json('data/dialogue/special_dialogues.json'));
  const e = L.event('osoji-2026');
  assert.equal(e.name, '大掃除');
  assert.equal(e.publishAt, '2026-12-30T00:00:00+09:00');
  assert.equal(e.dialogues.length, 9);
  const view = (date) => L.publicView({ date }).find((x) => x.eventId === 'osoji-2026');
  assert.equal(view('2026-12-29').published, false);
  assert.equal(view('2026-12-30').published, true);
  const hidden = JSON.stringify(view('2026-12-29'));
  for (const d of e.dialogues) assert.ok(!hidden.includes(d.text) && !hidden.includes(d.voiceId));
});

test('バナナは皿に置くだけ（C の slot に 1 つ）。住人の手や体には付けない', () => {
  assert.deepEqual(CALENDAR_MEALS[CM.OSOJI], { monkey: 'banana' });
  assert.doesNotMatch(readFileSync(root + 'js/interior/osoji.js', 'utf8'), /banana/i);
});
