#!/usr/bin/env node
/**
 * tools/build_ux_validation.mjs — 【UX】UX 5 点の validation JSON（production は変えない）
 *   node tools/build_ux_validation.mjs [--qa <ux_qa_results.json>] [--tests <node --test の出力>] > docs/validation_ux.json
 */
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AUDIO_DEFAULTS, AUDIO_SETTINGS_KEY } from '../js/audio/audiosettings.js';
import { HINT_DELAY_SEC, HINT_TEXT } from '../js/boardinghint.js';
import { RESIDENT_PLACEMENTS } from '../js/interior/residentplacement.js';
import { MEAL_SLOTS } from '../js/mealprops.js';
import { UX_NEW_FILES, UX_CHANGED_FILES, UX_REPLACEMENTS } from '../tests/fixtures/ux/revert.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const readJson = (p) => (p && existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null);
const qa = readJson(arg('--qa'));
const testsOut = arg('--tests') && existsSync(arg('--tests')) ? readFileSync(arg('--tests'), 'utf8') : null;
const num = (k) => (testsOut ? Number((testsOut.match(new RegExp(`^# ${k} (\\d+)`, 'm')) ?? [])[1]) : null);
const T = RESIDENT_PLACEMENTS.train['Dining & Lounge'];
const lounge = readFileSync(root + 'js/interior/lounge.js', 'utf8');
const pick = (p) => (p ? { x: +p.x.toFixed(3), y: p.y, z: p.z, facing: +p.facing.toFixed(4), slot: p.slot } : null);

const out = {
  phase: 'UX 5 points',
  generatedAt: new Date().toISOString(),
  bgmDefault: { localStorageKey: AUDIO_SETTINGS_KEY, defaults: AUDIO_DEFAULTS, rule: '保存なしのときだけ既定値（BGM 20%）。保存済みの値は書き換えない（migration なし）' },
  snapshot: { playButton: '#dht-snapshot [data-act=snap-replay] → #dht-progress [data-act=replay] を click（同じ処理）', boarding: 'boarding.o.canBoard = _canBoardBase（Snapshot の除外を外す）・ダイアログの間は Snapshot を閉じない・ダイアログの Esc で Snapshot を閉じない' },
  boardingHint: { delaySec: HINT_DELAY_SEC, text: HINT_TEXT, trigger: 'MAP 上で「今日の乗り物があり乗れる・止まっている（vehicles.playing false）・Snapshot Mode ではない・ダイアログ / 車内ではない・canBoard」が実時間で 2 秒続いたら（Journey の再生や移動の有無は見ない。当日 0 km でも出す）', dismiss: ['動き始めた', '乗車 / 乗船ダイアログを開いた', '乗車 / 乗船した・MAP を離れた'], hiddenIn: ['Snapshot Mode（終了後、条件がそろってから 2 秒で表示）'], noReshow: '確認ダイアログを一度開いた乗り物には、そのページにいる間は再表示しない（保存しない・再読み込みでリセット）' },
  trainLounge: {
    removedChairs: ['dining-p1', 'dining-p2', 'dining-p3'],
    removalLine: lounge.split('\n').find((l) => l.includes('【UX】'))?.trim() ?? null,
    rabbit: { before: { x: 17.0, y: 0.52, z: 2.95, facing: 0, slot: 'dining-p2', note: '13.4 + LOUNGE_BAY（3.6）= 17.0・左舷の食卓の椅子' }, after: pick(T.rabbit), mealSlot: MEAL_SLOTS.train['Dining & Lounge']['lounge-1'] },
    dog: pick(T.dog),
    shipRabbit: pick(RESIDENT_PLACEMENTS.ship['Dining & Lounge'].rabbit),
  },
  scope: { newFiles: UX_NEW_FILES, changedFiles: UX_CHANGED_FILES, replacedLines: UX_REPLACEMENTS.length },
  tests: testsOut ? { total: num('tests'), pass: num('pass'), fail: num('fail') } : null,
  browserQA: qa ? { summary: qa.summary, failures: qa.failures, runtime: qa.runtime, aisleTrack: qa.aisleTrack } : null,
};
process.stdout.write(JSON.stringify(out, null, 1) + '\n');
