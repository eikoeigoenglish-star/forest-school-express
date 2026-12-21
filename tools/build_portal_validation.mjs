#!/usr/bin/env node
/**
 * tools/build_portal_validation.mjs — 【Portal】Snapshot の再生ボタン・SE・ホログラムの車内エンタメポータルの validation JSON（production は変えない）
 *   node tools/build_portal_validation.mjs [--qa <portal_qa_results.json>] [--tests <node --test の出力>] > docs/validation_portal.json
 */
import { readFileSync, existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { AUDIO_DEFAULTS, AUDIO_SETTINGS_KEY } from '../js/audio/audiosettings.js';
import { SE_SOURCES } from '../js/audio/se.js';
import { PORTAL_MENU, PROMOTION_VIDEO, RADIO_EPISODES, GAMES, radioList, gameList } from '../js/portal/portalconfig.js';
import { PORTAL_NEW_FILES, PORTAL_CHANGED_FILES, PORTAL_REPLACEMENTS } from '../tests/fixtures/portal/revert.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const readJson = (p) => (p && existsSync(p) ? JSON.parse(readFileSync(p, 'utf8').replace(/\bNaN\b/g, 'null')) : null); // QA の記録の NaN（閉じたプレイヤーの duration）は null に
const qa = readJson(arg('--qa'));
const testsOut = arg('--tests') && existsSync(arg('--tests')) ? readFileSync(arg('--tests'), 'utf8') : null;
const num = (k) => (testsOut ? Number((testsOut.match(new RegExp(`^# ${k} (\\d+)`, 'm')) ?? [])[1]) : null);
const file = (rel) => ({ path: rel, bytes: statSync(root + rel).size, sha256: createHash('sha256').update(readFileSync(root + rel)).digest('hex') });
const media = (src) => file(src.replace(/^\.\//, ''));

const out = {
  phase: 'Portal（Snapshot 再生ボタン・SE・ホログラムの車内エンタメポータル）',
  generatedAt: new Date().toISOString(),
  snapshot: { playButton: '#dht-snapshot .snap__main の「現在地」（.snap__place）の直下。処理は従来どおり #dht-progress [data-act=replay] を click' },
  se: {
    localStorageKey: AUDIO_SETTINGS_KEY,
    defaults: { seEnabled: AUDIO_DEFAULTS.seEnabled, seVolume: AUDIO_DEFAULTS.seVolume },
    migration: '保存値に SE の項目が無いときだけ ON / 20% で補う（BGM・ボイスの保存値はそのまま。読んだだけでは書き換えない）',
    sources: Object.fromEntries(Object.entries(SE_SOURCES).map(([k, v]) => [k, media(v)])),
    hologramOpen: { trigger: 'ホログラムの E / 調べる（train.js の _openHolo）', timing: 'SE を鳴らした同じ処理の中で総合メニューを開く（SE の終わりを待たない）', dedupe: '同じ SE が鳴っている間（読み込み中を含む）は play しても重ねない', bgm: 'ダッキングしない', off: 'SE OFF なら鳴らさない・鳴っている途中で OFF なら即停止', missing: 'console.warn 1 回・以後鳴らさない（メニューは開く）' },
  },
  portal: {
    menu: PORTAL_MENU.map((m) => ({ id: m.id, title: m.title })),
    close: ['右上の ×', 'Esc', '背景のクリック / タップ'],
    back: 'プレイヤー → 一覧（ラジオ）/ 総合メニュー（動画）、一覧・ランキング → 総合メニュー（「メニュー」ボタン・Esc・背景）',
    lock: 'keydown を window の capture 段階で受けて下へ流さない（移動・カメラ・E・V）。開いた瞬間に blur。全画面の背景がポインターを受ける。3D の描画・BGM は継続',
  },
  promotion: { ...PROMOTION_VIDEO, file: media(PROMOTION_VIDEO.src), player: '<video controls playsinline preload=metadata disablepictureinpicture>（再生 / 一時停止・seek・時間・音量・ミュート・全画面）+ 最初の再生用の大きな ▶・全画面ボタン・終了後の「もう一度再生」', autoplay: false },
  ranking: { reuse: '既存の .holo-panel（train.js の _renderHoloPanel・data/dohentai.js・HTML・CSS は前の版と同一）を、表示中だけポータルの中へ移す。閉じる → 総合メニュー' },
  radio: {
    config: 'js/portal/portalconfig.js の RADIO_EPISODES（1 件足すと一覧に出る）',
    episodes: radioList().map((e) => ({ id: e.id, label: e.label, title: e.title, subtitle: e.subtitle, state: e.state, file: e.audioSrc ? media(e.audioSrc) : null })),
    player: ['再生 / 一時停止', 'seek バー（クリック・ドラッグ・タップ）', '現在 / 全体の時間', '音量', 'ミュート', '10 秒戻る', '10 秒進む', '終了後：もう一度・番組一覧・閉じる'],
    position: 'プレイヤーを閉じたら破棄（保存しない）。一時停止 → 再開は同じ位置から',
  },
  games: { config: 'js/portal/portalconfig.js の GAMES（今は空 → COMING SOON）', list: gameList(GAMES) },
  mediaExclusion: {
    open: 'audio.mediaOpen：プレイヤーを開いている間はキャラクターボイスを新しく鳴らさない',
    play: 'audio.mediaPlay：ボイス即停止・SE 停止・BGM を一時停止（<audio> を pause。位置はそのまま）',
    close: 'audio.mediaClose：BGM を止めた位置から再開（約 0.8 秒でフェードイン）。動画 / ラジオは pause・src を外す・listener を外す',
    single: 'MediaSession.current は 1 つだけ（新しく開くと前のものを閉じる）',
  },
  scope: { newFiles: PORTAL_NEW_FILES, changedFiles: PORTAL_CHANGED_FILES, revertHunks: PORTAL_REPLACEMENTS.length },
  tests: testsOut ? { total: num('tests'), pass: num('pass'), fail: num('fail') } : null,
  browserQA: qa ? { summary: qa.summary, failures: qa.failures, runtime: qa.runtime } : null,
};
process.stdout.write(JSON.stringify(out, null, 1) + '\n');
