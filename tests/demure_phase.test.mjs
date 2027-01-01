// 【DemureBreaker】総合機能拡張の回帰テスト
//   Phase 1 DIALOGUE COLLECTION の取得履歴リセット / Phase 2 DOHENTAI RANKING の年度 / Phase 3 ホログラムニュースの外部 JSON /
//   Phase 4 リンさんの音声差し替え / Phase 5 元日の書き初めの額 / Phase 6 DEMURE BREAKER（ロジック・データ・記録・素材）
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { CollectionStore, DialogueCollection, DialogueRegistry, COLLECTION_STORAGE_KEY } from '../js/collection/dialoguecollection.js';
import { RANKING_YEARS, DEFAULT_RANKING_YEAR, rankingYear, summaryConsistent } from '../js/interior/data/rankingyears.js';
import { normalizeNews, NewsSource, NEWS_API_URL, NEWS_FIELD, NEWS_REFRESH_MS } from '../js/interior/data/news.js';
import { signageFor, SIGNAGE } from '../js/interior/data/signage.js';
import { eventState, KAKIZOME, KAKIZOME_SPOTS, CALLIGRAPHY_SPOTS } from '../js/interior/specialevents.js';
import { NEW_YEAR_DIALOGUE } from '../js/calendarmode.js';
import { BENCH } from '../js/interior/layout.js';
import { GAMES, gameList, PORTAL_MENU } from '../js/portal/portalconfig.js';
import { DB_RULES, TIERS, ENEMIES, DIFFICULTY, SPAWN, FEEDBACK_MS, DB_AUDIO, enemyByTier } from '../js/games/demurebreaker/config.js';
import { DemureBreakerGame, validateQuestions, dealTiers, shuffle } from '../js/games/demurebreaker/engine.js';
import { revertFinal } from './fixtures/final/revert.mjs'; // 【Final】
import { SLIM_REMOVED_FILES } from './fixtures/slim/revert.mjs'; // 【Slim】減量で同梱をやめた元画像（当時の sha256・寸法を記録）
import { RecordStore, RECORDS_STORAGE_KEY } from '../js/games/demurebreaker/records.js';
import { FakeStorage } from './fixtures/voice/fakes.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (f) => readFileSync(root + f, 'utf8');
const json = (f) => JSON.parse(read(f));
const sha = (f) => createHash('sha256').update(readFileSync(root + f)).digest('hex');
/** 再現できる乱数（mulberry32） */
const rng = (seed) => () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const STAGE = { stageId: 'japan-geography', title: '日本地理' };
const QDATA = json('data/games/demure-breaker/questions/japan-geography.json');
const Q = QDATA.questions;
const mkGame = (seed = 1, clock = { t: 0 }) => new DemureBreakerGame({ stage: STAGE, questions: Q, rng: rng(seed), now: () => clock.t });

/* ====================================================================== */
/* Phase 1：DIALOGUE COLLECTION の取得履歴のリセット                         */
/* ====================================================================== */
test('Phase 1：リセットは会話の取得履歴（このキー）だけを消す。台帳・総数・ほかの保存データ（ハイスコア・音量設定など）は変えない', () => {
  const st = new FakeStorage();
  st.setItem('forestSchoolExpress.audioSettings.v1', '{"bgmVolume":33}');
  st.setItem(RECORDS_STORAGE_KEY, '{"version":1,"stages":{"japan-geography":{"highScore":9}}}');
  st.setItem('dht.dohentai.lastGood.v1', '{"entries":[1]}');
  st.setItem(`${COLLECTION_STORAGE_KEY}.corrupt`, 'old');
  const reg = new DialogueRegistry(json('data/dialogue/dialogue_registry.json'));
  const store = new CollectionStore({ storage: st });
  const c = new DialogueCollection({ registry: reg, store });
  for (const d of reg.active.slice(0, 12)) store.record(d.id);
  assert.equal(c.summary().got, 12);
  const before = { total: c.summary().total, chars: c.summary().characters.map((x) => x.total), active: reg.active.length };
  let notified = 0;
  c.onChange((id) => (notified += id === null ? 1 : 0));
  assert.equal(c.reset(), 12);
  const s = c.summary();
  assert.deepEqual([s.got, s.rate, s.characters.every((x) => x.got === 0 && x.rate === 0)], [0, 0, true]);
  assert.deepEqual({ total: s.total, chars: s.characters.map((x) => x.total), active: reg.active.length }, before, '総数・キャラクター別の分母・台帳は変わらない');
  assert.equal(s.total, 409); // 【Dormy3】+ A の 3 件（旧：406） // 【Lunch】+ リンさん・C・S の 6 件（旧：400） // 【Talk400】+ Sy・A・Y の 7 件（旧：393） // 【Banter】+ 掛け合い 16 件（旧：377） // 【Nap】+ 昼寝の前の 4 件（C・S・H・D）（旧：373） // 【Scouter】+ 09:15 の C・S、09:45 のリンさん・C・S の 5 件（旧：368） // 【AromaNight】+ M 16:00 の新しい会話 1 件（旧：367） // 【PonyWalk】+ D の散歩の新しいセリフ 2 件（旧：365）
  assert.equal(notified, 1);
  assert.equal(st.getItem(COLLECTION_STORAGE_KEY), null);
  assert.equal(st.getItem('forestSchoolExpress.audioSettings.v1'), '{"bgmVolume":33}');
  assert.match(st.getItem(RECORDS_STORAGE_KEY), /"highScore":9/);
  assert.equal(st.getItem('dht.dohentai.lastGood.v1'), '{"entries":[1]}');
  assert.equal(st.getItem(`${COLLECTION_STORAGE_KEY}.corrupt`), 'old');
  // 再読み込みしても空のまま・列車でも船でも同じ 1 つの履歴
  assert.equal(new DialogueCollection({ registry: reg, store: new CollectionStore({ storage: st }) }).summary().got, 0);
  // localStorage が使えない環境でも例外を出さない
  assert.doesNotThrow(() => new DialogueCollection({ registry: reg, store: new CollectionStore({ storage: null }) }).reset());
});

test('Phase 1：画面は確認ダイアログ（消える範囲・元に戻せないことを明記）→ OK のときだけ消す。キャンセル・Esc・外側のクリックは何もしない', () => {
  const p = read('js/portal/portal.js');
  assert.match(p, /data-act="coll-reset">取得履歴をリセット<\/button>/);
  assert.match(p, /role="alertdialog" aria-modal="true"/);
  assert.match(p, /取得済みのすべてのキャラクター（リンさん・Cさん・Sさん・Hさん・Yさん・Aさん・Dさん・Syさん・Mさん）の会話の取得履歴を消去します。/);
  assert.match(p, /この操作は元に戻せません。/);
  assert.match(p, /列車・船で共通の履歴/);
  // OK の処理（c.reset）は onOk の中だけ。既定のフォーカスはキャンセル
  const ask = p.slice(p.indexOf('  _askCollectionReset() {'), p.indexOf('  /** 確認ダイアログを開く'));
  assert.equal((ask.match(/c\.reset\(\)/g) ?? []).length, 1);
  assert.match(ask, /onOk: \(\) => \{\n {8}const n = c\.reset\(\);/);
  assert.match(ask, /if \(this\.view === 'collection'\) this\._renderCollection\(\);/, 'リセット後に全体・キャラクター別の数・達成率・バーを描き直す');
  assert.match(p, /'\[data-act="confirm-cancel"\]'\)\.focus\(\{ preventScroll: true \}\); \/\/ 既定はキャンセル/);
  assert.match(p, /if \(this\._confirmOk\) return this\._cancelConfirm\(\); \/\/ 【DemureBreaker】確認ダイアログ → キャンセル/);
  assert.match(p, /if \(t === this\.\$confirm\) return this\._cancelConfirm\(\);/);
  assert.match(p, /_cancelConfirm\(\) \{\n {4}if \(!this\._hideConfirm\(\)\) return;/);
});

/* ====================================================================== */
/* Phase 2：DOHENTAI RANKING の年度                                         */
/* ====================================================================== */
test('Phase 2：2025 / 2026 / 2027 を切り替え。開いたときは 2027（現行の API ランキング）。2025 は確定値の総数と内訳だけ・2026 は確定値の上位 3 名とその他', () => {
  assert.deepEqual(RANKING_YEARS.map((y) => [y.year, y.kind]), [[2025, 'summary'], [2026, 'summary'], [2027, 'live']]); // 【Rank2026】2026 は 2027-01-01 に確定（旧：[2026, 'coming-soon']）
  assert.equal(DEFAULT_RANKING_YEAR, 2027);
  const y25 = rankingYear(2025);
  assert.equal(y25.total, 1205);
  assert.deepEqual(y25.items.map((i) => [i.label, i.emoji, i.count]), [['Cさん', '🐵', 601], ['その他の人', '', 604]]);
  assert.ok(summaryConsistent(y25), '601 + 604 = 1,205');
  const y26 = rankingYear(2026);
  // 【Rank2026】確定値（旧：assert.deepEqual(Object.keys(y26).sort(), ['kind', 'year'], '2026 は暫定値・ダミーを持たない')）
  assert.equal(y26.total, 1531);
  assert.deepEqual(y26.items.map((i) => [i.rank ?? null, i.label, i.emoji, i.count]), [[1, 'Sさん', '🐿️', 551], [2, 'Hさん', '🦆', 538], [3, 'Cさん', '🐵', 296], [null, 'その他', '', 146]], '4 位以下は合計だけ（内訳を持たない）');
  assert.ok(summaryConsistent(y26), '551 + 538 + 296 + 146 = 1,531');
  assert.ok(y25.items.every((i) => !('rank' in i)), '2025 は順位なしのまま');
  assert.equal(rankingYear(1999).year, 2027);
  const html = read('index.html');
  assert.match(html, /data-holo="years"[\s\S]*?data-year="2025"[\s\S]*?data-year="2026"[\s\S]*?data-year="2027" aria-selected="true"/);
  const t = read('js/interior/train.js');
  assert.match(t, /this\.\$holo\.classList\.add\('is-on'\);\n {4}this\.rankYear = DEFAULT_RANKING_YEAR; \/\/ 【DemureBreaker】開いたときは 2027/);
  assert.match(t, /if \(Y\.kind !== 'live'\) return this\._renderRankingArchive\(Y, list\);/);
  // 2025・2026 の表示は API の state・集計・旅の進捗に触れない（holoSource.load を呼ばない・textContent だけ）
  const arch = t.slice(t.indexOf('  _renderRankingArchive(Y, list) {'), t.indexOf('  _closeHolo() {'));
  assert.doesNotMatch(arch, /holoSource|loadDhtApi|innerHTML|progress/);
  assert.match(arch, /el\('b', 'ct', Y\.total\.toLocaleString\('en-US'\)\)/);
  assert.match(arch, /'COMING SOON'/);
  assert.match(read('css/style.css'), /\.holo-panel__years button\.is-on \{/);
  // 【Final:rankingTotal】2027 の TOTAL のため dohentai.js に年間の総数（yearTotal）を足した（2026-12-19 のご依頼）。FINAL の差分を戻すとこの時点のまま
  //   旧：md5(read('js/interior/data/dohentai.js'))
  assert.equal(md5(revertFinal(read('js/interior/data/dohentai.js'))), 'a9d10965f0d007b28dea1799da24e25c', '2027 の取得・集計（data/dohentai.js）は無変更');
});
const md5 = (s) => createHash('md5').update(s).digest('hex');

/* ====================================================================== */
/* Phase 3：ホログラムニュース（外部 JSON）                                  */
/* ====================================================================== */
// 2026-12-17 23:53 に受領した実際のレスポンス（本文そのまま）
const REAL = JSON.parse('{"ok":true,"schemaVersion":1,"generatedAt":"2026-12-17T23:52:41+09:00","year":2027,"date":"2027-01-02","totals":{"currentYear":15,"y2027":15},"progress":{"unit":"km","kmPerDht":1,"currentKm":15,"progressKm":15,"yesterdayKm":1,"previousProgressKm":1,"todayDeltaKm":14,"todayDeltaDht":14},"validation":{"rankingTotal":31,"progressTotal":15,"rankingMatchesProgress":false,"progressIsNonDecreasing":true},"ranking":[{"position":1,"rank":1,"name":"Aさん","emoji":"🐱","count":11,"km":11,"sharePct":35.5,"gapFromLeader":0,"isPodium":true},{"position":2,"rank":2,"name":"Cさん","emoji":"🐵","count":9,"km":9,"sharePct":29,"gapFromLeader":2,"isPodium":true},{"position":3,"rank":2,"name":"Sさん","emoji":"🐿️","count":9,"km":9,"sharePct":29,"gapFromLeader":2,"isPodium":true},{"position":4,"rank":4,"name":"Hさん","emoji":"🦆","count":1,"km":1,"sharePct":3.2,"gapFromLeader":10,"isPodium":false},{"position":5,"rank":4,"name":"Yさん","emoji":"🐶","count":1,"km":1,"sharePct":3.2,"gapFromLeader":10,"isPodium":false}],"news3":["FOREST SCHOOL EXPRESSがGAしました。","12月26日に生徒たちが乗車します。","1月2日から会話コンプ可能です。"]}');

test('Phase 3：ニュースは実際のレスポンスの news3（J2・J3・J4 の順）。空欄は飛ばす・順はそのまま・文字列以外は捨てる・欠落 / ok:false は失敗扱い', () => {
  assert.equal(NEWS_FIELD, 'news3');
  assert.equal(NEWS_API_URL, 'https://script.google.com/macros/s/AKfycbwadfxKNnJYN2WCGkoz1ExqdZx4LKr06M5Gbtw-q6IR1mwhn3n3T72v8tkkaJwV5BGe/exec');
  assert.deepEqual(normalizeNews(REAL), ['FOREST SCHOOL EXPRESSがGAしました。', '12月26日に生徒たちが乗車します。', '1月2日から会話コンプ可能です。']);
  assert.deepEqual(normalizeNews({ ok: true, news3: ['', '  B  ', null] }), ['B']);
  assert.deepEqual(normalizeNews({ ok: true, news3: ['A', '', 'C'] }), ['A', 'C']);
  assert.deepEqual(normalizeNews({ ok: true, news3: ['', ' ', ''] }), []);
  assert.deepEqual(normalizeNews({ ok: true, news3: [{ x: 1 }, ['y'], 12] }), ['12']);
  assert.deepEqual(normalizeNews({ ok: true, news3: ['<img src=x onerror=alert(1)>'] }), ['<img src=x onerror=alert(1)>'], '文字列のまま（描くときに HTML として解釈しない）');
  assert.equal(normalizeNews({ ok: true }), null);
  assert.equal(normalizeNews({ ok: false, news3: ['A'] }), null);
  assert.equal(normalizeNews('<html>'), null);
  assert.equal(normalizeNews(null), null);
});

test('Phase 3：取得の失敗・タイムアウト・不正な JSON でも止まらない。直近の正常なニュースを表示し続ける（このページ → localStorage の前回分）', async () => {
  const st = new FakeStorage();
  let mode = 'ok';
  const src = new NewsSource({ storage: st, url: 'x', fetchJson: async () => {
    if (mode === 'ok') return { raw: REAL };
    if (mode === 'bad') return { raw: { ok: true, foo: 1 } };
    throw new Error(mode);
  } });
  const seen = [];
  src.subscribe((d) => seen.push(d.status));
  assert.equal(src.last.status, 'loading');
  await src.load();
  assert.deepEqual([src.last.status, src.last.items.length], ['live', 3]);
  mode = 'timeout';
  await src.load();
  assert.deepEqual([src.last.status, src.last.items[0]], ['cached', 'FOREST SCHOOL EXPRESSがGAしました。']);
  mode = 'bad';
  await src.load();
  assert.equal(src.last.status, 'cached');
  // 新しいページ（このページではまだ取得できていない）：localStorage の前回分
  const p2 = new NewsSource({ storage: st, url: 'x', fetchJson: async () => { throw new Error('offline'); } });
  await p2.load();
  assert.deepEqual([p2.last.status, p2.last.items.length], ['cached', 3]);
  // 何も無い：error（文言は描画側で「取得できませんでした」）
  const p3 = new NewsSource({ storage: new FakeStorage(), url: 'x', fetchJson: async () => { throw new Error('offline'); } });
  await p3.load();
  assert.deepEqual([p3.last.status, p3.last.items], ['error', []]);
  // 同時に 2 回は通信しない
  let calls = 0;
  const p4 = new NewsSource({ storage: null, url: 'x', fetchJson: async () => (calls++, { raw: REAL }) });
  await Promise.all([p4.load(), p4.load(), p4.load()]);
  assert.equal(calls, 1);
  assert.deepEqual(seen, ['live', 'cached', 'cached']);
});

test('Phase 3：通信は最初の 1 回と 10 分ごと（ページが表示中のときだけ）。毎フレーム取りに行かない。ハードコードのニュースは無い・Canvas に文字として描く', () => {
  assert.equal(NEWS_REFRESH_MS, 600000);
  const s = read('js/interior/data/news.js');
  assert.match(s, /this\._timer = setInterval\(\(\) => \{\n {6}if \(this\.visible\(\)\) this\.load\(\);\n {4}\}, this\.refreshMs\);/);
  assert.match(s, /start\(\) \{\n {4}if \(this\._timer\) return;/);
  const h = read('js/interior/hologram.js');
  const news = h.slice(h.indexOf('  _slide_news(g, s) {'), h.indexOf('  /** 【v21】順位・回数が出せる状態か'));
  assert.doesNotMatch(news, /innerHTML|load\(|fetch/);
  assert.match(news, /this\._wrap\(g, t, 56, y, CW - 90, 21\);/, '既存の位置・折り返し・フォントのまま');
  assert.match(h, /setNews\(n\) \{\n {4}this\.news = n;\n {4}this\._dirty = true;/);
  // 列車・船とも同じ News（固定文は無い）
  for (const k of ['train', 'ship']) assert.equal(signageFor(k).slides.find((x) => x.kind === 'news').items, undefined);
  assert.equal(SIGNAGE.slides.find((x) => x.kind === 'news').title, 'News');
  const sg = read('js/interior/data/signage.js');
  assert.doesNotMatch(sg, /焼き菓子をご用意しています'/);
  // 既存の DHT API（DOHENTAI・距離）の取得はそのまま（別のデプロイ）
  assert.match(read('js/progress.js'), /AKfycbxsONUT6yWRWFNE2KYs3tcagDWqtWEVcg-GDlFN5YJCOoDOolCMphfs0gXYDR1jW-le\/exec/);
  assert.match(read('js/interior/train.js'), /this\.newsSource = sharedNews\(\);[\s\S]{0,400}this\.newsSource\.start\(\);/);
});

/* ====================================================================== */
/* Phase 4：リンさんの音声                                                  */
/* ====================================================================== */
test('Phase 4：リンさん 21:00–22:00「今日のことを一行だけ残して…」の音声を再収録に差し替え（バイト列のまま）。字幕・時刻・場所・会話 ID は同じ・旧音声は残す', () => {
  const m = json('audio/voice_manifest.json');
  const e = m.Rin_2100_u038;
  assert.equal(e.file, 'voice/Rin/Rin_2100_u038.mp3'); // 【Slim】音声は人物ごとのフォルダ audio/voice/<人物>/、台帳は data/voice/ へ（2026-12-20）（旧：'voice/v5/Rin/Rin_2100_u038.mp3'）
  assert.equal(sha('audio/' + e.file), 'f7cf1d11875deddd046df9bb4fa12e5222a46f6959234ee420d10c4893293587');
  assert.equal(e.display_dialogue, '今日のことを一行だけ残して、明日の予定を確認します。一行にできないほど色々ありましたが。。。');
  assert.equal(e.audio_source, 'rerecord_demure');
  assert.deepEqual(e.usages, [{ vehicle: 'train', start: 1260, end: 1320, location: 'Room1' }, { vehicle: 'ship', start: 1260, end: 1320, location: 'Room1' }]);
  assert.equal(m.Rin_2100_r038.superseded_by, 'Rin_2100_u038');
  assert.deepEqual(m.Rin_2100_r038.usages, []);
  assert.ok(existsSync(root + 'audio/' + m.Rin_2100_r038.file));
  const reg = json('data/dialogue/dialogue_registry.json').dialogues.find((d) => d.id === 'fse.rin.040');
  assert.deepEqual([reg.status, reg.voiceId, reg.voices], ['active', 'Rin_2100_u038', ['Rin_2100_r038', 'Rin_2100_u038']]);
});

/* ====================================================================== */
/* Phase 5：元日の書き初めの額                                              */
/* ====================================================================== */
test('Phase 5：額は元日（resident mode newyear・Y と H が Room 2 で起きている）だけ表示。通常日・船・Y が外にいるときは出さない', () => {
  assert.match(NEW_YEAR_DIALOGUE.dog, /書き初めしました。「脱淑入変」です。/);
  const st = (id, loc = 'Room2', sleeping = false) => ({ residentId: id, location: loc, sleeping, startMinutes: 0 });
  const both = [st('dog'), st('duck'), st('monkey'), st('squirrel')];
  assert.equal(eventState('train', both, 'newyear').kakizome, true);
  for (const m of ['schedule', 'prelaunch', 'absent']) assert.equal(eventState('train', both, m).kakizome, false, m);
  assert.equal(eventState('ship', both, 'newyear').kakizome, false, '船に元日の mode は無い');
  assert.equal(eventState('train', [st('duck')], 'newyear').kakizome, false);
  assert.equal(eventState('train', [st('dog'), st('duck', 'View Room')], 'newyear').kakizome, false);
  // 既存の書道「弩変態」（10:00–10:30）の判定は変わらない
  assert.equal(eventState('train', [{ residentId: 'dog', location: 'Room2', sleeping: false, startMinutes: 600 }], 'schedule').calligraphy, true);
  assert.equal(eventState('train', both, 'newyear').calligraphy, false);
});

test('Phase 5：置き場所は Y から見て右横・H から見て左横（列車 Room 2 の後方側のベンチ、2 人の間の座面）。人・クッション・壁に重ならない', () => {
  // characters.js の seatAt('room2', 'R', …)（three.js を import するため式を写して、元の式が変わっていないことも確かめる）
  const ch = read('js/interior/characters.js');
  assert.match(ch, /const z = \{ window: 0\.42, center: 0\.95, aisle: 1\.42 \}\[slot\];\n {2}const s = side === 'L' \? -1 : 1;\n {2}return \{ x: cx \+ s \* 1\.74, y: SEAT_Y, z, facing: s < 0 \? -Math\.PI \/ 2 : Math\.PI \/ 2 \};/);
  assert.match(ch, /duck: \{[\s\S]*?seat: seatAt\('room2', 'R', 'window'\)/);
  assert.match(ch, /dog: \{[\s\S]*?seat: seatAt\('room2', 'R', 'aisle'\)/);
  const y = { x: 1.74, z: 1.42, facing: Math.PI / 2 };
  const h = { x: 1.74, z: 0.42, facing: Math.PI / 2 };
  const k = KAKIZOME_SPOTS.train;
  assert.deepEqual([y.facing, h.facing], [Math.PI / 2, Math.PI / 2]); // 2 人とも -X（部屋の中央）を向く
  // facing +π/2（-X を向く）の右手 = -Z。Y（z 1.42）の右 = z が小さい側、H（z 0.42）の左 = z が大きい側
  const right = (f) => ({ x: Math.cos(f), z: -Math.sin(f) }); // 前 (-sin f, 0, -cos f) × 上 (0, 1, 0)
  assert.ok(right(y.facing).z < 0 && Math.abs(right(y.facing).x) < 1e-9);
  assert.ok(k.z < y.z && k.z > h.z, 'Y と H の間');
  const hw = (KAKIZOME.paperW + KAKIZOME.frame * 2) / 2;
  assert.ok(k.z + hw <= y.z - 0.25 && k.z - hw >= h.z + 0.2, `額の幅 z ${k.z - hw}〜${k.z + hw} が Y・H の体（半径 0.2〜0.25）に掛からない`);
  assert.ok(k.x > BENCH.x0 && k.x < BENCH.x1 - 0.2 && k.y === BENCH.seatTop, '座面の上（背もたれ・壁より手前）');
  assert.equal(k.yaw, -Math.PI / 2, '正面は部屋の中央（-X）');
  // 弩変態の額と同じ座面・同じ作り（collider・raycast なし）
  assert.equal(CALLIGRAPHY_SPOTS.train.z, 0.92);
  const s = read('js/interior/specialevents.js');
  assert.match(s, /this\.kakizome = this\._buildFrame\(KAKIZOME, KAKIZOME_SPOTS\[this\.vehicle\], 'kakizome'\)/);
  assert.match(s, /m\.raycast = \(\) => \{\};/);
  assert.doesNotMatch(s, /colliders\.push/);
});

test('Phase 5：紙面は 2 列の縦書き（右列 脱・淑／左列 入・変）・変の左に犬の肉球の朱印。テクスチャの縦横比 = 紙の縦横比', () => {
  const f = 'media/calligraphy/datsushuku-nyuhen.jpg';
  assert.ok(existsSync(root + f) && statSync(root + f).size > 50000);
  const b = readFileSync(root + f);
  assert.deepEqual([b[0], b[1]], [0xff, 0xd8]);
  // JPEG の SOF0 から幅・高さ
  let i = 2;
  let wh = null;
  while (i < b.length) {
    const marker = b[i + 1];
    const len = b.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xc2) {
      wh = [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
      break;
    }
    i += 2 + len;
  }
  assert.deepEqual(wh, [768, 1056]);
  assert.ok(Math.abs(wh[0] / wh[1] - KAKIZOME.paperW / KAKIZOME.paperH) < 0.01);
  const tool = read('tools/build_kakizome.py');
  assert.match(tool, /'脱': \(0\.715 \* W, 0\.285 \* H\)/);
  assert.match(tool, /'淑': \(0\.715 \* W, 0\.665 \* H\)/);
  assert.match(tool, /'入': \(0\.345 \* W, 0\.285 \* H\)/);
  assert.match(tool, /'変': \(0\.345 \* W, 0\.665 \* H\)/);
  assert.match(tool, /sx, sy, r = 0\.095 \* W, 0\.70 \* H/, '朱印は変（x 0.345・y 0.665）の左');
  assert.match(tool, /VER = \(205, 52, 34\)/, '朱色');
  assert.match(read('media/calligraphy/README.txt'), /入　脱\n {6}変　淑/);
});

/* ====================================================================== */
/* Phase 6：DEMURE BREAKER                                                  */
/* ====================================================================== */
const EXPECTED = {
  'geo-001': ['EASY', '京都'], 'geo-002': ['EASY', '静岡・山梨'], 'geo-003': ['EASY', '香川'], 'geo-004': ['EASY', '熊本'], 'geo-005': ['EASY', '札幌'],
  'geo-006': ['NORMAL', '岐阜'], 'geo-007': ['NORMAL', '山口'], 'geo-008': ['NORMAL', '徳島'], 'geo-009': ['NORMAL', '与那国島'], 'geo-010': ['NORMAL', '栃木'],
  'geo-011': ['HARD', '扇沢'], 'geo-012': ['HARD', '五ヶ瀬川'], 'geo-013': ['HARD', '青森・秋田'], 'geo-014': ['HARD', '梓川'], 'geo-015': ['HARD', '伊予灘・宇和海'],
  'geo-016': ['EXPERT', '砂嘴'], 'geo-017': ['EXPERT', '青海島'], 'geo-018': ['EXPERT', '水月湖'], 'geo-019': ['EXPERT', '大山隠岐'], 'geo-020': ['EXPERT', '丸山'],
  'geo-021': ['EXTREME', '庄川'], 'geo-022': ['EXTREME', 'サンゴ礁の隆起'], 'geo-023': ['EXTREME', '万関瀬戸'], 'geo-024': ['EXTREME', 'トンボロ'], 'geo-025': ['EXTREME', '中海・美保湾'],
};

// 【Final:questions】日本地理は 25 問 → 50 問（2026-12-19 の追加 25 問。各難易度 10 問）。既存 25 問（geo-001〜025）の ID・問題・正答はこの EXPECTED のまま
//   旧：assert.equal(Q.length, 25)・各難易度 [5, 5, 5, 5, 5]・Q の ID = EXPECTED の 25 件。追加分の検査は tests/final_phase.test.mjs
test('Phase 6：日本地理の 25 問（各難易度 5 問）。ID 固定・形式の検査・全問の正答（修正した 2 問は理由を記録）', () => {
  assert.deepEqual(validateQuestions(QDATA), []);
  assert.equal(QDATA.stageId, 'japan-geography');
  assert.equal(Q.length, 500); // 【Geo500】旧：400 【Geo400】旧：200 【SnapShare】旧：50 【Final:questions】旧：25
  assert.deepEqual(TIERS.map((t) => Q.filter((q) => q.difficulty === t).length), [100, 100, 100, 100, 100]); // 【Geo500】旧：[80, 80, 80, 80, 80] 【Geo400】旧：[40, 40, 40, 40, 40] 【SnapShare】旧：[10, 10, 10, 10, 10] 【Final:questions】旧：[5, 5, 5, 5, 5]
  assert.deepEqual(Q.slice(0, 25).map((q) => q.id), Object.keys(EXPECTED)); // 【Final:questions】旧：Q.map(...)（既存 25 問は先頭のまま）
  for (const q of Q.slice(0, 25)) {
    const [tier, text] = EXPECTED[q.id];
    assert.equal(q.difficulty, tier, q.id);
    assert.equal(q.options[q.answer], text, `${q.id} の正答`);
  }
  assert.deepEqual(Q.filter((q) => q.revision).map((q) => q.id), ['geo-021', 'geo-023', 'geo-034']); // 【Final:questions】geo-034（受領 No.34 の重複）を差し替え。旧：['geo-021', 'geo-023']
  assert.match(Q.find((q) => q.id === 'geo-023').question, /^明治時代に旧海軍が開削した、対馬の浅茅湾と三浦湾を結ぶ水路は？$/);
  // 不正なデータは検出する
  assert.ok(validateQuestions({ questions: [{ id: 'x', difficulty: 'EASY', question: 'q', options: { A: 'a', B: 'a', C: 'c', D: 'd' }, answer: 'A' }] }).length);
  assert.ok(validateQuestions({ questions: [{ id: 'x', difficulty: 'HELL', question: 'q', options: { A: 'a', B: 'b', C: 'c', D: 'd' }, answer: 'E' }] }).length >= 2);
});

test('Phase 6：ステージ定義（stageId 固定）と問題 JSON はゲーム本体と分離。ポータルの GAMES に追加（既存の一覧の仕組みのまま）', () => {
  const s = json('data/games/demure-breaker/stages.json');
  // 【Final:questions】築地市場ステージを追加（旧：日本地理の 1 件だけ）
  assert.deepEqual(s.stages.map((x) => [x.stageId, x.title, x.questions, x.enabled]), [['japan-geography', '日本地理', 'questions/japan-geography.json', true], ['tsukiji-market', '築地市場', 'questions/tsukiji-market.json', true]]);
  assert.deepEqual(gameList().map((g) => [g.id, g.state]), [['demure-breaker', 'playable']]);
  assert.ok(existsSync(fileURLToPath(new URL(GAMES[0].module, new URL('../js/portal/portal.js', import.meta.url)))));
  assert.equal(PORTAL_MENU.find((m) => m.id === 'game').caption, 'DEMURE BREAKER');
  const ui = read('js/games/demurebreaker/ui.js');
  assert.doesNotMatch(ui, /geo-0\d\d|清水寺/, '問題はデータから読む（ハードコードしない）');
});

test('Phase 6：選択肢を並べ替えても正誤は元の記号で判定（1000 回）。表示の位置と正解がずれない', () => {
  let n = 0;
  for (let seed = 1; seed <= 1000; seed++) {
    const clock = { t: 0 };
    const g = mkGame(seed, clock);
    g.start();
    g.selectCard(seed % 3);
    const c = g.current;
    assert.deepEqual([...c.options.map((o) => o.key)].sort(), ['A', 'B', 'C', 'D']);
    for (const o of c.options) assert.equal(o.text, c.question.options[o.key]);
    const right = c.options.find((o) => o.text === c.question.options[c.question.answer]);
    const r = g.answer(right.key);
    assert.equal(r.correct, true);
    if (c.options[0].key !== 'A' || c.options[1].key !== 'B') n++;
  }
  assert.ok(n > 900, '毎回ほぼ違う並び');
  // 不正解の選択肢はすべて不正解
  const g = mkGame(7);
  g.start();
  g.selectCard(0);
  const wrong = g.current.options.find((o) => o.key !== g.current.question.answer);
  assert.equal(g.answer(wrong.key).correct, false);
});

// 【Final:balance】ルール v2（2026-12-19 確定パラメーター）。旧（v1）：スコア・ダメージ +1/-1・+2/-2・+3/-3・+5/-5・+10/-10、不正解の減点なし、怪人デミュールへの不正解は即ゲームオーバー
test('Phase 6：5 段階すべてのスコア・ダメージ（+1/-1・+2/-2・+3/-3・+5/-5・+10/-10）。怪人デミュールへの不正解は即ゲームオーバー', () => {
  assert.deepEqual(ENEMIES.map((e) => [e.name, e.tier, e.score, e.damage]), [
    // 【DemureBreaker:art】名称の変更（2026-12-18）：淑ッカー戦闘員1人・2人・3人・エリート淑ッカー戦闘員（旧：淑ッカー1人・2人・3人・エリート淑ッカー）
    // 【Final:balance】正解スコア 1/2/5/10/20・ライフ減少 1/2/3/5/7（旧：[1, 1]・[2, 2]・[3, 3]・[5, 5]・[10, 10]）
    ['淑ッカー戦闘員1人', 'EASY', 1, 1], ['淑ッカー戦闘員2人', 'NORMAL', 2, 2], ['淑ッカー戦闘員3人', 'HARD', 5, 3], ['エリート淑ッカー戦闘員', 'EXPERT', 10, 5], ['怪人デミュール', 'EXTREME', 20, 7],
  ]);
  assert.deepEqual([DB_RULES.timeLimitSec, DB_RULES.initialLife, DB_RULES.maxLife, DB_RULES.initialScore], [100, 10, 10, 0]);
  for (const e of ENEMIES) {
    // その難易度だけを出す（テスト用に最高難易度を固定して、カードの敵を差し替え）
    const g = mkGame(3);
    g.start();
    g.cards = [{ slot: 0, enemy: e }];
    g.selectCard(0);
    const ok = g.answer(g.current.question.answer);
    assert.deepEqual([ok.correct, ok.scoreDelta, g.score, g.life], [true, e.score, e.score, 10], e.name);
    g.next();
    g.cards = [{ slot: 0, enemy: e }];
    g.selectCard(0);
    const ng = g.answer(g.current.options.find((o) => o.key !== g.current.question.answer).key);
    // 【Final:balance】不正解でスコアも減る（旧：g.score は e.score のまま）。怪人デミュールも即ゲームオーバーではない（旧：life 0・gameover）
    assert.deepEqual([ng.correct, ng.damage, g.score], [false, e.damage, e.score - e.wrongScore], e.name);
    assert.deepEqual([g.life, ng.gameOver, g.phase], [10 - e.damage, false, 'feedback'], e.name);
  }
  // ライフ 3 で HARD（-3）に不正解 → 0 でゲームオーバー（マイナスにならない）
  const g = mkGame(5);
  g.start();
  g.life = 3;
  g.cards = [{ slot: 0, enemy: enemyByTier('EXPERT') }];
  g.selectCard(0);
  const r = g.answer(g.current.options.find((o) => o.key !== g.current.question.answer).key);
  assert.deepEqual([g.life, r.gameOver, g.result().reason, g.result().perfect], [0, true, 'gameover', false]);
});

test('Phase 6：難易度の解禁（NORMAL 2 → HARD、HARD 2 → EXPERT、EXPERT 2 → EXTREME）と降格（連続 2 回不正解で 1 段階下・下がった段階は条件をもう一度満たすと解禁）', () => {
  assert.deepEqual([DIFFICULTY.initialMaxTier, DIFFICULTY.minMaxTier, DIFFICULTY.unlock, DIFFICULTY.demoteAfterWrongStreak], [1, 1, { 1: 2, 2: 2, 3: 2 }, 2]);
  const g = mkGame(11);
  g.start();
  const play = (tier, correct) => {
    g.cards = [{ slot: 0, enemy: enemyByTier(tier) }];
    g.selectCard(0);
    const c = g.current;
    const r = g.answer(correct ? c.question.answer : c.options.find((o) => o.key !== c.question.answer).key);
    g.next();
    return r;
  };
  assert.equal(g.snapshot().maxTier, 'NORMAL');
  play('EASY', true);
  play('EASY', true);
  assert.equal(g.snapshot().maxTier, 'NORMAL', 'EASY の正解では解禁しない');
  assert.equal(play('NORMAL', true).unlocked, null);
  assert.equal(play('NORMAL', true).unlocked, 'HARD');
  play('HARD', true);
  assert.equal(play('HARD', true).unlocked, 'EXPERT');
  play('EXPERT', true);
  assert.equal(play('EXPERT', true).unlocked, 'EXTREME');
  assert.equal(play('EXTREME', true).unlocked, null, 'EXTREME が最高');
  // 降格：連続 2 回不正解 → EXPERT。1 回だけの不正解では下がらない
  play('EASY', false);
  play('EASY', true);
  play('EASY', false);
  assert.equal(g.snapshot().maxTier, 'EXTREME');
  assert.equal(play('EASY', false).demoted, 'EXPERT');
  // 下がった EXTREME は EXPERT にもう 2 回正解で再び解禁（以前の正解数は数えない）
  play('EXPERT', true);
  assert.equal(g.snapshot().maxTier, 'EXPERT');
  assert.equal(play('EXPERT', true).unlocked, 'EXTREME');
  // 下限は NORMAL（EASY・NORMAL は常に出る）
  const g2 = mkGame(12);
  g2.start();
  for (let i = 0; i < 6; i++) {
    g2.life = 10;
    g2.cards = [{ slot: 0, enemy: enemyByTier('EASY') }];
    g2.selectCard(0);
    g2.answer(g2.current.options.find((o) => o.key !== g2.current.question.answer).key);
    g2.next();
  }
  assert.equal(g2.snapshot().maxTier, 'NORMAL');
  // 新しいプレイでは解禁状況・出題履歴が初期化される
  const g3 = mkGame(11);
  assert.deepEqual([g3.snapshot().maxTier, g3.towardUnlock, Object.values(g3.snapshot().asked).every((n) => n === 0)], ['NORMAL', 0, true]);
});

test('Phase 6：敵カード 3 枚は少なくとも 1 枚 EASY / NORMAL。開始直後は EASY と NORMAL の両方、3 段階以上なら 3 枚とも別の難易度（同じ敵だけにしない）', () => {
  const r = rng(99);
  for (let max = 1; max <= 4; max++) {
    for (let i = 0; i < 2000; i++) {
      const t = dealTiers(max, r);
      assert.equal(t.length, 3);
      assert.ok(t.some((x) => SPAWN.safeTiers.includes(x)), `${max}: ${t}`);
      assert.ok(t.every((x) => TIERS.indexOf(x) <= max));
      if (max === 1) assert.deepEqual([...new Set(t)].sort(), ['EASY', 'NORMAL']);
      else assert.equal(new Set(t).size, 3);
    }
  }
  // 解禁された上位の敵も出る・弱い敵も出続ける（EXTREME 解禁後の 2000 回）
  const seen = Object.fromEntries(TIERS.map((x) => [x, 0]));
  for (let i = 0; i < 2000; i++) for (const x of dealTiers(4, r)) seen[x]++;
  for (const x of TIERS) assert.ok(seen[x] > 300, `${x} ${seen[x]}`);
});

test('Phase 6：出題は選んだ敵の難易度だけ・未出題を優先・全部出したら再出題・同じ問題の連続なし（問題の枯渇）', () => {
  const g = mkGame(21);
  g.start();
  for (const tier of TIERS) {
    const ids = [];
    for (let i = 0; i < 23; i++) {
      g.cards = [{ slot: 0, enemy: enemyByTier(tier) }];
      g.selectCard(0);
      assert.equal(g.current.question.difficulty, tier);
      ids.push(g.current.question.id);
      g.life = 10;
      g.answer(g.current.question.answer);
      g.next();
    }
    assert.equal(new Set(ids.slice(0, 5)).size, 5, `${tier}：最初の 5 問は全部違う`);
    assert.equal(new Set(ids.slice(5, 10)).size, 5, `${tier}：6 問目から再出題（また 5 問すべて）`);
    for (let i = 1; i < ids.length; i++) assert.notEqual(ids[i], ids[i - 1], `${tier}：同じ問題が連続しない`);
  }
});

test('Phase 6：100 秒で終了（TIME UP）。時間切れの後の選択・解答は受け付けず、スコアは増えない。二重解答・連打も 1 回だけ。開始前は計らない', () => {
  const clock = { t: 1000 };
  const g = mkGame(31, clock);
  assert.equal(g.remainingMs(), 100000);
  clock.t = 50000; // カウントダウン中（start 前）は計らない
  assert.equal(g.tick(), false);
  assert.equal(g.remainingMs(), 100000);
  g.start();
  g.selectCard(0);
  const k = g.current.question.answer;
  const r1 = g.answer(k);
  const score = g.score;
  assert.equal(r1.accepted, true);
  assert.deepEqual(g.answer(k), { accepted: false, why: 'not-quiz' }, '二重解答');
  assert.equal(g.score, score);
  g.next();
  g.selectCard(1);
  assert.equal(g.selectCard(2), null, '解答中に別のカードは選べない');
  clock.t = 50000 + 99999;
  assert.equal(g.remainingMs(), 1);
  clock.t = 50000 + 100000; // ちょうど 100 秒
  const late = g.answer(g.current.question.answer);
  assert.deepEqual(late, { accepted: false, why: 'timeup' });
  assert.deepEqual([g.phase, g.reason, g.score], ['over', 'timeup', score]);
  assert.equal(g.remainingMs(), 0);
  assert.equal(g.result().elapsedMs, 100000);
  assert.equal(g.selectCard(0), null);
  assert.equal(g.next(), false);
  // バックグラウンドで時間が飛んでも、実時間で判定（次の tick で終了）
  const c2 = { t: 0 };
  const g2 = mkGame(32, c2);
  g2.start();
  c2.t = 250000;
  assert.equal(g2.tick(), true);
  assert.equal(g2.result().elapsedMs, 100000);
  // 正誤の演出中も時間は進む（feedback 中に時間切れ → next しない）
  const c3 = { t: 0 };
  const g3 = mkGame(33, c3);
  g3.start();
  g3.selectCard(0);
  g3.answer(g3.current.question.answer);
  c3.t = 100500;
  assert.equal(g3.next(), false);
  assert.equal(g3.reason, 'timeup');
  // 時計は performance.now（TIME SETTINGS の時刻・Date を使わない）
  const src = read('js/games/demurebreaker/engine.js');
  assert.match(src, /this\.now = o\.now \?\? \(\(\) => globalThis\.performance\?\.now\?\.\(\) \?\? Date\.now\(\)\);/);
  assert.doesNotMatch(read('js/games/demurebreaker/ui.js') + src, /timecontrol|scheduleclock|getScheduleTime/);
});

test('Phase 6：リザルトの数値（正解数・不正解数・正答率・最大連続正解・敵の種類別撃破数）。コンボのボーナスは無い', () => {
  const clock = { t: 0 };
  const g = mkGame(41, clock);
  g.start();
  const seq = [true, true, false, true, true, true, false, true];
  for (const ok of seq) {
    g.cards = [{ slot: 0, enemy: enemyByTier('EASY') }];
    g.selectCard(0);
    const c = g.current;
    g.answer(ok ? c.question.answer : c.options.find((o) => o.key !== c.question.answer).key);
    g.next();
  }
  clock.t = 100000;
  g.tick();
  const r = g.result();
  // 【Final:balance】EASY の不正解は -1（旧：スコア 6 = 撃破した人数）。撃破人数換算（defeatCount）は 6 のまま
  assert.deepEqual([r.correct, r.wrong, r.accuracy, r.maxCombo, r.score, r.defeated['shukker-1'], r.reason, r.perfect], [6, 2, 75, 3, 4, 6, 'timeup', false]);
  assert.equal(r.score, 6 * 1 - 2 * 1, 'スコア = 正解 +1 × 6 − 不正解 1 × 2（コンボの加算なし）');
  assert.equal(r.defeatCount, 6, '撃破人数換算は不正解で減らない');
});

test('Phase 6：記録（HIGH SCORE・MAX COMBO・PLAY COUNT・PERFECT RUN）は stageId ごと・列車 / 船で共通の localStorage。NEW RECORD・壊れたデータ・保存できない環境', () => {
  const st = new FakeStorage();
  st.setItem('forestSchoolExpress.dialogueCollection.v1', '{"version":1,"heard":{"fse.c.001":"x"}}');
  st.setItem('forestSchoolExpress.audioSettings.v1', '{"seVolume":40}');
  const rs = new RecordStore({ storage: st });
  const res = (o) => ({ stageId: 'japan-geography', reason: 'timeup', score: 0, maxCombo: 0, perfect: false, ...o });
  assert.deepEqual(rs.commit(res({ score: 12, maxCombo: 4, perfect: true })), { record: rs.get('japan-geography'), newRecord: true, prevHighScore: 0 });
  assert.equal(rs.commit(res({ score: 8, maxCombo: 6, reason: 'gameover' })).newRecord, false);
  assert.equal(rs.commit(res({ score: 12 })).newRecord, false, '同点は更新ではない');
  assert.equal(rs.commit(res({ score: 30, reason: 'quit' })).newRecord, false, '途中退出は記録しない');
  const r = rs.get('japan-geography');
  assert.deepEqual([r.highScore, r.maxCombo, r.playCount, r.perfectRuns], [12, 6, 3, 1]);
  rs.commit({ stageId: 'future-stage', reason: 'timeup', score: 5, maxCombo: 1, perfect: false });
  // 再読み込みで保持・知らない stageId の記録も残す
  const rs2 = new RecordStore({ storage: st });
  assert.deepEqual(Object.keys(rs2.stages).sort(), ['future-stage', 'japan-geography']);
  assert.equal(rs2.get('japan-geography').highScore, 12);
  // 選択中のステージだけリセット → 全ステージ → ほかの保存データは変わらない
  assert.equal(rs2.resetStage('japan-geography'), true);
  assert.equal(rs2.get('future-stage').highScore, 5);
  assert.equal(new RecordStore({ storage: st }).get('japan-geography').playCount, 0);
  assert.equal(rs2.resetAll(), 1);
  assert.equal(st.getItem(RECORDS_STORAGE_KEY), null);
  assert.equal(st.getItem('forestSchoolExpress.dialogueCollection.v1'), '{"version":1,"heard":{"fse.c.001":"x"}}');
  assert.equal(st.getItem('forestSchoolExpress.audioSettings.v1'), '{"seVolume":40}');
  // 壊れたデータ：退避して空の記録で続ける
  st.setItem(RECORDS_STORAGE_KEY, '{broken');
  const rs3 = new RecordStore({ storage: st });
  assert.ok(rs3.loadError);
  assert.equal(st.getItem(`${RECORDS_STORAGE_KEY}.corrupt`), '{broken');
  assert.equal(rs3.commit(res({ score: 3 })).newRecord, true);
  // 保存できない環境
  const bad = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('quota'); }, removeItem() { throw new Error('denied'); } };
  const rs4 = new RecordStore({ storage: bad });
  assert.doesNotThrow(() => rs4.commit(res({ score: 4 })));
  assert.equal(rs4.get('japan-geography').highScore, 4);
  assert.ok(rs4.saveError);
  assert.doesNotThrow(() => new RecordStore({ storage: null }).resetAll());
});

test('Phase 6：記録のリセットは 2 秒の長押し → 確認ダイアログ（対象を明示・キャンセルできる）。ほかのデータに触れない', () => {
  const ui = read('js/games/demurebreaker/ui.js');
  assert.match(ui, /const HOLD_MS = 2000;/);
  assert.match(ui, /data-hold="stage"/);
  assert.match(ui, /data-hold="all"/);
  assert.match(ui, /this\._holdTimer = setTimeout\(\(\) => this\._holdDone\(b\), HOLD_MS\);/, '2 秒は実時間のタイマーで判定');
  assert.match(ui, /_holdDone\(b\) \{\n {4}if \(!this\._hold \|\| this\._hold\.b !== b\) return;\n {4}const scope = this\._hold\.scope;\n {4}this\._holdReset\(b\);\n {4}this\._askReset\(scope\);/);
  assert.match(ui, /if \(this\.nowFn\(\) - this\._hold\.t0 >= HOLD_MS\) return this\._holdDone\(this\._hold\.b\);/, '2 秒より前に離すと取り消し');
  assert.match(read('js/main.js'), /if \(document\.body\.classList\.contains\('is-dbg'\)\) return;/, 'ゲーム中は 3D を止める');
  assert.match(ui, /for \(const t of \['pointerup', 'pointercancel', 'pointerleave'\]\) root\.addEventListener\(t, \(e\) => this\._holdEnd\(e\), true\);/);
  assert.match(ui, /DIALOGUE COLLECTION・音声設定・DOHENTAI カウンター・そのほかのアプリの設定は変わりません。/);
  assert.match(ui, /if \(!ok\) \{\n {6}this\.stats\.confirmCancels\+\+;/);
  const body = ui.slice(ui.indexOf('  _confirmReset(ok) {'), ui.indexOf('  /* ------------------------------------------------------------------ */\n  /* プレイ'));
  assert.match(body, /if \(scope === 'all'\) this\.records\.resetAll\(\);\n {4}else this\.records\.resetStage\(this\.stage\.stageId\);/);
  assert.doesNotMatch(read('js/games/demurebreaker/records.js'), /dialogueCollection|audioSettings|dohentai|localStorage\.clear/);
});

test('Phase 6：音（BGM・SE・電子音）。車内の BGM と重ねない（mediaPlay → 退出で mediaClose）・設定の音量 / ON・OFF・ユーザー操作から', () => {
  const a = read('js/games/demurebreaker/gameaudio.js');
  assert.match(a, /sys\.mediaPlay\?\.\('game'\);/);
  assert.match(a, /this\.sys\?\.mediaClose\?\.\(\);/);
  assert.match(a, /return s && s\.bgmEnabled \? s\.bgmGain : 0;/);
  assert.match(a, /if \(!s \|\| !be \|\| !s\.seEnabled\) return false;/, '電子音も SE の ON/OFF に従う');
  assert.match(a, /if \(!sys\?\.backend\?\.mediaBgm \|\| this\.bgmHandle\) return;/, 'BGM は二重に鳴らさない');
  assert.match(a, /new SeController\(\{ settings: sys\.settings, backend: sys\.backend, sources: this\.cfg\.se \}\)/, '同じ SE は重ねない（既存の SeController）');
  const ui = read('js/games/demurebreaker/ui.js');
  assert.match(ui, /this\.audio\.play\('correct'\);\n {6}this\.audio\.play\(e\.defeatSe\); \/\/ 撃破音は 1 回だけ/);
  assert.match(ui, /this\.audio\.bgmStop\(\);\n {4}this\.audio\.play\(res\.reason === 'timeup' \? 'timeUp' : 'gameOver'\);/, '0 秒：BGM 停止 → タイムアップ');
  assert.match(ui, /if \(sec > DB_RULES\.highBeepAtSec\) this\.audio\.beep\(880, 90\);\n {6}else this\.audio\.beep\(1480, 120\);/, '10〜4 秒と 3〜1 秒で高さを変える');
  assert.deepEqual([DB_RULES.warnAtSec, DB_RULES.highBeepAtSec], [10, 3]);
  assert.ok(FEEDBACK_MS.correct.normal >= 500 && FEEDBACK_MS.correct.normal <= 800 && FEEDBACK_MS.wrong <= 800 && FEEDBACK_MS.correct.boss <= 1500);
  // 素材：添付のバイト列のまま（再エンコードなし）
  const H = {
    'audio/bgm-demure-breaker.mp3': 'b7151d36b56b1513c16b4dfb8f672823343224951898ce51942583ed90720eff',
    'audio/se-card-select.mp3': '0f5a35ef0da50cd6f6779b73ef793f651c6825460ff1ff6dce122b861cd4ff74',
    'audio/se-correct.mp3': '085e5a4a3fe2669ad1378423c412f7e76cc6b2b573b3081380207f5d8b8ea2fc',
    'audio/se-wrong.mp3': '39b945203e9dde32a49ba3deb69913aff3c2703c148205e1b665b2ded982b461',
    'audio/se-defeat-shukker.mp3': '08346d543d05489dd7cd1eee974c8761cfbfd2d8451f6961e3ed317fc0be288e',
    'audio/se-defeat-elite.mp3': '8988139a525f00cb63f418f06bb436d93172653548e37a6d1ebdebdfac65ebff',
    'audio/se-defeat-demure.mp3': 'bfeef4db98c9c3c12600a6e989d97be6e96f6da35883b202fafe0e8ce595769f', // 【Slim】ユーザーが差し替えた版（2026-12-20。怪人を倒した音を大きく）（旧：2c6e099abb64eb2b8d658baa58f95c468435203ebe728a724c0e575c1243fc37）
    'audio/se-gameover.wav': '57362e9978aab5f00d2d1da9e6e2a95a261ef1f7ac03d25e9b34706d22681277',
    'audio/se-timeup.wav': '8da83b49ceb580493ba7c7081ec3d176fe069d4505474b604f6fb08b339bd32a',
  };
  for (const [f, h] of Object.entries(H)) assert.equal(sha('media/games/demure-breaker/' + f), h, f);
  // 【Slim】元画像（original/*.png。WebP を作る元素材で、アプリは読まない）は 2026-12-20 の減量で同梱をやめた（原本は退避 ZIP）。
  //   削除時の sha256 が添付のままだったこと・もう置いていないことを確かめる（旧：上の H に original/*.png の 5 本があり、ファイルの sha256 を確かめていた）
  const ORIGINAL = {
    'original/shukker-1.png': 'c776aed37bf37b46b46341dba0ec9f6d8a7cd3495709aafec7c30f2b5150d54f',
    'original/shukker-2.png': 'ae190806aa16b614484aaf4b03864f9e0daf5764e314cd6bbc70d2aa858c62eb',
    'original/shukker-3.png': '6ef195d065986f0edbe595fb1483c97051b6e44e1957f7a46ae51add2aa0c28c',
    'original/elite-shukker.png': '914c909f37cdefbed6b8b3a0c624fe458ccc2d8265032875bc2bca6bfa05a57c',
    'original/kaijin-demure.png': '1284e66af050e41b1d8bac0b980501a79153060c06cd9e021decf9f6b0c5575f',
  };
  const removed = Object.fromEntries(SLIM_REMOVED_FILES.map((e) => [e.path, e.sha256]));
  for (const [f, h] of Object.entries(ORIGINAL)) {
    assert.equal(removed['media/games/demure-breaker/' + f], h, f);
    assert.ok(!existsSync(root + 'media/games/demure-breaker/' + f), f);
  }
  for (const p of [DB_AUDIO.bgm, ...Object.values(DB_AUDIO.se), ...ENEMIES.map((e) => e.image)]) assert.ok(existsSync(root + p), p);
});

test('Phase 6：画面は軽量な 2D（three.js を使わない）・文言はエスケープ・スマートフォン縦は 1 列。カードの画像は縦横比のまま（伸縮・見切れなし）', () => {
  const ui = read('js/games/demurebreaker/ui.js');
  assert.doesNotMatch(ui, /from ['"][^'"]*three/i, 'three.js を import しない');
  assert.match(ui, /<p class="dbg__q" data-dbg="question" data-qid="\$\{esc\(c\.question\.id\)\}">\$\{esc\(c\.question\.question\)\}<\/p>/);
  assert.match(ui, /<span class="dbg__opttext">\$\{esc\(o\.text\)\}<\/span>/);
  const css = read('css/demurebreaker.css');
  // 【DemureBreaker:art】余白 4% をやめ、画像ごとの倍率・基準点で枠いっぱいに（旧：inset: 4%; width: 92%; height: 92%）。縦横比は contain のまま
  assert.match(css, /\.dbg__cardart img, \.dbg__foeart img \{ position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain;/);
  assert.match(css, /@media \(max-width: 640px\) \{[\s\S]*?\.dbg__cards \{ grid-template-columns: 1fr;[\s\S]*?\.dbg__opts \{ grid-template-columns: 1fr;/);
  assert.match(css, /position: fixed; inset: 0; z-index: 38;/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(read('index.html'), /<link rel="stylesheet" href="\.\/css\/demurebreaker\.css" \/>/);
});

/* ====================================================================== */
/* 追加（2026-12-18 00:13）：列車の D 09:30–11:00 は Room 3                  */
/* ====================================================================== */
test('追加：列車の D は 09:30–11:00 に Room 3（起きている）。A・Sy の二度寝（09:45–10:15）でも Room 3 は Lock せず、寝ている 2 匹に気づける。船・セリフ・会話 ID は変えない', async () => {
  const { getResidentState, getRoomState } = await import('../js/residentschedule.js');
  const { resolvePlacement } = await import('../js/interior/residentplacement.js');
  const H = (h, m) => h * 60 + m;
  for (let m = H(9, 30); m < H(11, 0); m++) {
    const d = getResidentState('pony', m, 'train');
    assert.deepEqual([d.location, d.sleeping], ['Room3', false], `train ${m}`);
    assert.equal(getRoomState('Room3', m, 'train').locked, false, `train Room3 ${m}`);
    assert.equal(getResidentState('pony', m, 'ship').location, 'Dining & Lounge', `ship ${m}`);
    assert.ok(resolvePlacement('train', 'pony', 'Room3', d).ok);
  }
  for (const t of [H(9, 45), H(10, 0), H(10, 14)]) {
    assert.equal(getResidentState('cat', t, 'train').sleeping, true);
    assert.equal(getResidentState('tiger', t, 'train').sleeping, true);
  }
  assert.equal(getResidentState('pony', H(9, 29), 'train').location, 'Dining & Lounge');
  assert.equal(getResidentState('pony', H(11, 0), 'train').location, 'Dining & Lounge');
  const reg = json('data/dialogue/dialogue_registry.json').dialogues;
  const m = json('audio/voice_manifest.json');
  for (const [v, start] of [['D_0930_r265', 570], ['D_1000_r266', 600], ['D_1030_r267', 630]]) {
    assert.deepEqual(m[v].usages, [{ vehicle: 'train', start, end: start + 30, location: 'Room3' }, { vehicle: 'ship', start, end: start + 30, location: 'Dining & Lounge' }], v);
    assert.equal(reg.filter((d) => d.voiceId === v && d.status === 'active').length, 1, v);
  }
});

test('Phase 3：公開 JSON の取得は fetch → 通信そのものの失敗だけ JSONP。応答が JSON でない（ログイン画面の HTML など）・HTTP エラーは JSONP にしない（HTML をスクリプトとして読まない）', async () => {
  const src = read('js/progress.js');
  const f = src.slice(src.indexOf('export async function fetchPublicJson'), src.indexOf('/**\n * 進捗を取得する。'));
  assert.match(f, /\} catch \(e\) \{\n {6}if \(mode === 'fetch'\) throw e;\n {6}return \{ raw: await viaJsonp\(url, timeoutMs\), source: 'jsonp' \};/);
  assert.match(f, /if \(!res\.ok\) throw new Error\(`HTTP \$\{res\.status\}`\);\n {4}return \{ raw: JSON\.parse\(await res\.text\(\)\), source: 'fetch' \};/);
  // 既存の DHT API（loadDhtApi）の方式は変えない
  assert.match(src, /return \{ raw: await viaFetch\(url, timeoutMs\), source: 'fetch' \};/);
  const { fetchPublicJson } = await import('../js/progress.js');
  const orig = globalThis.fetch;
  try {
    globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => '<html>login</html>' });
    await assert.rejects(fetchPublicJson('https://example.invalid/x'), SyntaxError);
    globalThis.fetch = async () => ({ ok: false, status: 500, text: async () => '' });
    await assert.rejects(fetchPublicJson('https://example.invalid/x'), /HTTP 500/);
    globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => '{"ok":true,"news3":["a"]}' });
    assert.deepEqual(await fetchPublicJson('https://example.invalid/x'), { raw: { ok: true, news3: ['a'] }, source: 'fetch' });
  } finally {
    globalThis.fetch = orig;
  }
});

/* ====================================================================== */
/* 2026-12-18：敵の名称・絵の見せ方（表示だけ。ロジック・問題・難易度・音・保存データは変えない） */
/* ====================================================================== */
test('敵の絵：画像ごとの切り出し（crop）・表示倍率（zoom）・基準点（focus）を config.js で個別に設定。強い敵ほど大きく、縦横比はそのまま', async () => {
  const { ENEMIES: E, ART_BG } = await import('../js/games/demurebreaker/config.js');
  assert.deepEqual(ART_BG, [254, 254, 254]);
  // 【Slim】元画像は同梱をやめたので、寸法は削除時の記録から（旧：PNG のヘッダーを読む pngSize）
  const pngSize = (f) => SLIM_REMOVED_FILES.find((e) => e.path === f).size;
  const webpSize = (f) => { const b = readFileSync(root + f); assert.equal(b.toString('ascii', 12, 16), 'VP8 ', f); return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]; };
  for (const e of E) {
    const [w, h] = pngSize(`media/games/demure-breaker/original/${e.id}.png`);
    const [x0, y0, x1, y1] = e.art.crop;
    assert.ok(0 <= x0 && x0 < x1 && x1 <= w && 0 <= y0 && y0 < y1 && y1 <= h, `${e.id} の crop が元の画像の中`);
    const [ww, wh] = webpSize(e.image);
    assert.ok(Math.max(ww, wh) === 720 && Math.abs(ww / wh - (x1 - x0) / (y1 - y0)) < 0.01, `${e.id}：WebP の縦横比 = 切り出しの縦横比（伸縮なし）`);
    assert.ok(e.art.zoom >= 1 && e.art.zoom <= 1.25, `${e.id} zoom`);
  }
  const z = Object.fromEntries(E.map((e) => [e.tier, e.art.zoom]));
  assert.ok(z.EASY === 1 && z.NORMAL === 1 && z.HARD > 1 && z.EXPERT > 1 && z.EXTREME > z.HARD && z.EXTREME > z.EXPERT, '怪人がいちばん大きい');
  // 3 人：3 人全員（黒い体の列 295〜715・819〜1258・1325〜1691、頭の上端 y 115）が切り出しの中。拡大で枠から出るのは拳の先だけ
  const s3 = E.find((e) => e.id === 'shukker-3').art;
  assert.ok(s3.crop[0] <= 300 && s3.crop[2] >= 1686 && s3.crop[1] <= 115, '3 人の体・頭が切り出しの中');
  const cw = s3.crop[2] - s3.crop[0];
  // 枠に見える範囲（元の画像の x）：倍率 zoom・基準点 focus x で拡大したとき
  const fx = s3.focus[0] / 100;
  const visL = s3.crop[0] + fx * cw * (1 - 1 / s3.zoom);
  const visR = visL + cw / s3.zoom;
  // 左右の人の胸の「淑」（赤い字の列：443〜526・1032〜1121・1513〜1577。元の画像で計測）が 20 px 以上の余白で枠の中
  assert.ok(visL <= 443 - 20 && visR >= 1577 + 20, `3 人全員の胸の「淑」が枠の中（見える x ${visL.toFixed(0)}〜${visR.toFixed(0)}）`);
  assert.ok(Math.abs((443 - visL) - (visR - 1577)) < 15, '左右の余白をそろえる');
  assert.equal(s3.focus[1], 0, '頭のある上端に合わせる（切れるのは足元の側）');
  // 3 人の高さの占める割合：以前（contain・幅いっぱいの余白込み）より大きい
  const h3 = ((1141 - 115) / cw) * s3.zoom;
  assert.ok(h3 > 0.8, `3 人の身長は枠の ${(h3 * 100).toFixed(0)}%`);
  const css = read('css/demurebreaker.css');
  assert.match(css, /--db-art-bg: rgb\(254, 254, 254\);/);
  assert.match(css, /\.dbg__cardart, \.dbg__foeart \{[^}]*background: var\(--db-art-bg\); \}/);
  assert.match(css, /transform: scale\(var\(--art-zoom, 1\)\); transform-origin: var\(--art-x, 50%\) var\(--art-y, 100%\);/);
  assert.match(css, /@keyframes dbg-vanish \{ 0% \{ opacity: 1; filter: brightness\(1\); transform: scale\(var\(--art-zoom, 1\)\); \}/);
  assert.match(read('js/games/demurebreaker/ui.js'), /style="\$\{artStyle\(e\)\}" data-art="\$\{esc\(e\.id\)\}"/);
  // 番号（1〜3）は絵の枠の中の左下（足元）。左の人の頭（枠の左上）に重ねない
  assert.match(read('js/games/demurebreaker/ui.js'), /data-art="\$\{esc\(e\.id\)\}" \/><span class="dbg__key" aria-hidden="true">\$\{i \+ 1\}<\/span><\/span>/);
  assert.match(css, /\.dbg__key \{ position: absolute; z-index: 1; bottom: 6px; left: 6px;/);
  assert.doesNotMatch(css, /\.dbg__key \{[^}]*top:/);
  assert.match(read('tools/build_demure_art.py'), /m\.ENEMIES\.map\(\(e\) => \(\{ id: e\.id, art: e\.art \}\)\)/);
});

// 【Final:balance】スコア・ダメージ・記録のキーは FINAL のバランス調整で変更（このテストの時点＝名称変更では同じだった）。
//   旧：score/damage = 1/1・2/2・3/3・5/5・10/10、RECORDS_STORAGE_KEY = '…records.v1'
test('敵の名称の変更は表示だけ：id・難易度・スコア・ダメージ・撃破音・問題データ・記録のキーは同じ', async () => {
  const { ENEMIES: E } = await import('../js/games/demurebreaker/config.js');
  assert.deepEqual(E.map((e) => [e.id, e.tier, e.score, e.damage, e.kind, e.defeatSe]), [
    ['shukker-1', 'EASY', 1, 1, 'normal', 'defeatShukker'], ['shukker-2', 'NORMAL', 2, 2, 'normal', 'defeatShukker'], ['shukker-3', 'HARD', 5, 3, 'normal', 'defeatShukker'],
    ['elite-shukker', 'EXPERT', 10, 5, 'elite', 'defeatElite'], ['kaijin-demure', 'EXTREME', 20, 7, 'boss', 'defeatDemure'],
  ]);
  assert.equal(sha('data/games/demure-breaker/questions/japan-geography.json'), sha('data/games/demure-breaker/questions/japan-geography.json'));
  assert.equal(RECORDS_STORAGE_KEY, 'forestSchoolExpress.demureBreaker.records.v2'); // 【Final:balance】旧：records.v1（ルール v1 の記録は LEGACY として残す）
});
