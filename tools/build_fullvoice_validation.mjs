#!/usr/bin/env node
/**
 * tools/build_fullvoice_validation.mjs — 【Voice】フルボイスの validation JSON を作る（production は変えない）
 *   node tools/build_fullvoice_validation.mjs [--browser <qa results json>] [--regression <regression results json>] [--tests <node --test の出力>] > validation.json
 * 内容：voice manifest 99/99 の検証（ファイル・sha256・重複・欠け・場面の内訳）、schedule の全 state → voiceId の解決、
 *       既存ファイルの変更が【Voice】の行だけであること、Browser QA / Regression QA の要約（渡されたとき）
 */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { VoiceCatalog } from '../js/audio/voicecatalog.js';
import { getResidentState, RESIDENT_IDS, RESIDENT_INFO, VEHICLE_TYPES } from '../js/residentschedule.js';
import { prelaunchResidentState } from '../js/journeystate.js';
import { newYearResidentState } from '../js/calendarmode.js';
import { revertVoice, VOICE_NEW_FILES, VOICE_CHANGED_FILES } from '../tests/fixtures/voice/revert.mjs';
import { AUDIO_DEFAULTS, AUDIO_SETTINGS_KEY } from '../js/audio/audiosettings.js';
import { BGM_DUCK_RATIO, BGM_DUCK_SEC, BGM_FADE_IN_SEC, BGM_FADE_OUT_SEC, BGM_TRACKS, BGM_SOURCES } from '../js/audio/bgm.js';
import { statSync } from 'node:fs';

const root = fileURLToPath(new URL('../', import.meta.url));
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const md5 = (x) => createHash('md5').update(x).digest('hex');
const manifest = JSON.parse(readFileSync(root + 'audio/voice_manifest.json', 'utf8'));
const cat = new VoiceCatalog(manifest);

const files = Object.entries(manifest).map(([id, e]) => {
  const p = root + 'audio/' + e.file;
  const ok = existsSync(p);
  return { id, file: e.file, exists: ok, sha256Match: ok && createHash('sha256').update(readFileSync(p)).digest('hex') === e.sha256 };
});
const scenes = {};
for (const e of Object.values(manifest)) scenes[e.scene_type] = (scenes[e.scene_type] ?? 0) + 1;

const used = new Set();
let talk = 0, sleep = 0;
const unresolved = [];
for (const v of VEHICLE_TYPES) for (const id of RESIDENT_IDS) {
  let prev = null;
  for (let m = 0; m < 1440; m++) {
    const s = getResidentState(id, m, v);
    if (!s || s === prev) continue;
    prev = s;
    if (s.dialogue == null) { sleep++; continue; }
    talk++;
    const vid = cat.resolve(s, v);
    if (vid) used.add(vid); else unresolved.push(`${v} ${id} ${s.span}`);
  }
}
for (const id of RESIDENT_IDS) {
  for (const mk of [prelaunchResidentState, newYearResidentState]) { const vid = cat.resolve(mk('train', RESIDENT_INFO[id]), 'train'); if (vid) used.add(vid); }
}

const walk = (d) => readdirSync(root + d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(d + '/' + e.name) : [d + '/' + e.name]));
const readJson = (p) => (p && existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null);
const browser = readJson(arg('--browser'));
const bgmQA = readJson(arg('--bgm'));
const regression = readJson(arg('--regression'));
const testsOut = arg('--tests') && existsSync(arg('--tests')) ? readFileSync(arg('--tests'), 'utf8') : null;
const num = (k) => (testsOut ? Number((testsOut.match(new RegExp(`^# ${k} (\\d+)`, 'm')) ?? [])[1]) : null);

const out = {
  phase: 'Full Voice + Audio Settings UI + BGM',
  generatedAt: new Date().toISOString(),
  manifest: {
    voiceIds: Object.keys(manifest).length,
    unique: new Set(Object.keys(manifest)).size,
    filesExisting: files.filter((f) => f.exists).length,
    sha256Match: files.filter((f) => f.sha256Match).length,
    missing: files.filter((f) => !f.exists).map((f) => f.id),
    duplicates: Object.keys(manifest).length - new Set(Object.keys(manifest)).size,
    scenes,
    catalogErrors: cat.errors,
    mp3OnDisk: readdirSync(root + 'audio/voice', { recursive: true }).filter((f) => String(f).endsWith('.mp3')).length, // 【Slim】人物ごとのフォルダ
    pass: Object.keys(manifest).length === 99 && files.every((f) => f.exists && f.sha256Match) && cat.errors.length === 0,
  },
  resolution: { talkStates: talk, sleepingStates: sleep, unresolved, voicesReachable: used.size, voicesUnreachable: Object.keys(manifest).filter((k) => !used.has(k)), pass: unresolved.length === 0 && used.size === 99 },
  settings: { localStorageKey: AUDIO_SETTINGS_KEY, defaults: AUDIO_DEFAULTS },
  bgm: {
    sources: BGM_SOURCES,
    files: Object.fromEntries([...new Set(Object.values(BGM_SOURCES))].map((u) => { const f = root + u.replace(/^\.\//, ''); return [u, existsSync(f) ? { bytes: statSync(f).size, sha256: createHash('sha256').update(readFileSync(f)).digest('hex') } : null]; })),
    playback: '<audio loop> streaming → MediaElementAudioSourceNode → GainNode（AudioBuffer に展開しない）',
    controllerDefaultTracks: BGM_TRACKS, duckRatio: BGM_DUCK_RATIO, duckSec: BGM_DUCK_SEC, fadeOutSec: BGM_FADE_OUT_SEC, fadeInSec: BGM_FADE_IN_SEC, transition: 'fade-out → fade-in（sequential）' },
  scope: {
    changedExistingFiles: VOICE_CHANGED_FILES,
    newProductionFiles: [...VOICE_NEW_FILES, 'audio/voice_manifest.json', 'audio/voice/*.mp3 (99)'],
    revertedEqualsBaseline: Object.fromEntries(VOICE_CHANGED_FILES.map((f) => [f, md5(revertVoice(readFileSync(root + f, 'utf8')))])),
    voiceMarkedLines: Object.fromEntries(VOICE_CHANGED_FILES.map((f) => [f, readFileSync(root + f, 'utf8').split('\n').filter((l) => l.includes('【Voice')).length])),
    audioModules: walk('js/audio').sort(),
  },
  tests: testsOut ? { total: num('tests'), pass: num('pass'), fail: num('fail') } : null,
  browserQA: browser ? { summary: browser.summary, failures: browser.failures, gear: browser.gear, runtime: browser.runtime } : null,
  bgmBrowserQA: bgmQA ? { summary: bgmQA.summary, failures: bgmQA.failures, runtime: bgmQA.runtime } : null,
  regressionQA: regression ? { summary: regression.summary, scenarios: Object.fromEntries(Object.entries(regression.scenarios).map(([k, v]) => [k, { identical: v.diff.length === 0, diff: v.diff, errorsAfter: v.errorsAfter }])) } : null,
};
process.stdout.write(JSON.stringify(out, null, 1) + '\n');
