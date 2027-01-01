/**
 * 【Final】FINAL IMPLEMENTATION / FEATURE FREEZE（2026-12-19）
 *   Phase 1 DEMURE BREAKER のバランス（ルール v2）・Phase 2 日本地理 50 問・Phase 3 築地市場 50 問・
 *   Phase 4 SPECIAL DIALOGUES・Phase 5 居室の私物 18 か所・Phase 6 Cさんのセリフと音声・追加：DOHENTAI RANKING 2027 の TOTAL
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';

import { ENEMIES, DB_RULES, TIERS, RULE_VERSION, DIFFICULTY, enemyByTier } from '../js/games/demurebreaker/config.js';
import { DemureBreakerGame, validateQuestions } from '../js/games/demurebreaker/engine.js';
import { RecordStore, RECORDS_STORAGE_KEY, LEGACY_RECORDS_STORAGE_KEY, RECORDS_RULE_VERSION } from '../js/games/demurebreaker/records.js';
import { SpecialDialogueLedger, isPublished, formatPublishJst, publishDateJst, setSpecialDialoguesDate, specialDialoguesDate } from '../js/collection/specialdialogues.js';
import { DialogueRegistry, DialogueCollection, CollectionStore } from '../js/collection/dialoguecollection.js';
import {
  PERSONAL_ITEMS, OWNER_SEATS, ITEM_OWNERS, ownerOf, relativeToSeat, personalItemsVisible, setPersonalItemsDate, personalItemsDate, personalItemsVersion, PERSONAL_ITEMS_FROM, ITEM_RADIUS,
} from '../js/interior/personalitems.js';
import { KAKIZOME } from '../js/interior/specialevents.js';
import { HOME_ROOMS, BODY_RADIUS } from '../js/interior/residentplacement.js';
import { CAB, CABINS, cabinXZ } from '../js/interior/shiplayout.js';
import { COMPARTMENTS, BENCH, TABLE } from '../js/interior/layout.js';
import { normalizeDohentai, yearTotalOf } from '../js/interior/data/dohentai.js';
import { NEW_YEAR_DIALOGUE, YEAR_END_DIALOGUE, OSOJI_DIALOGUE /* 【Osoji】 */ } from '../js/calendarmode.js'; // 【YearEnd】+ YEAR_END_DIALOGUE
import { PRELAUNCH_DIALOGUE } from '../js/journeystate.js';

const root = new URL('../', import.meta.url);
const read = (f) => readFileSync(new URL(f, root), 'utf8');
const json = (f) => JSON.parse(read(f));
const sha = (f) => createHash('sha256').update(readFileSync(new URL(f, root))).digest('hex');
function memStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m };
}
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
const QG = json('data/games/demure-breaker/questions/japan-geography.json').questions;
const QT = json('data/games/demure-breaker/questions/tsukiji-market.json').questions;
const mkGame = (seed = 1, qs = [...QG], clock = { t: 0 }) => new DemureBreakerGame({ stage: { stageId: 'japan-geography', title: '日本地理' }, questions: qs, rng: rng(seed), now: () => clock.t });
const wrongKey = (g) => g.current.options.find((o) => o.key !== g.current.question.answer).key;
function play(g, tier, ok) {
  g.cards = [{ slot: 0, enemy: enemyByTier(tier) }];
  g.selectCard(0);
  const r = g.answer(ok ? g.current.question.answer : wrongKey(g));
  if (g.phase === 'feedback') g.next();
  return r;
}

/* ====================================================================== */
/* Phase 1：DEMURE BREAKER のバランス調整（ルール v2）                         */
/* ====================================================================== */
test('Phase 1：確定パラメーター（正解スコア・不正解スコア・不正解ライフ・撃破人数換算）。即 GAME OVER の印は無い', () => {
  assert.deepEqual(ENEMIES.map((e) => [e.name, e.tier, e.score, -e.wrongScore, -e.damage, e.defeatCount]), [
    ['淑ッカー戦闘員1人', 'EASY', 1, -1, -1, 1],
    ['淑ッカー戦闘員2人', 'NORMAL', 2, -1, -2, 2],
    ['淑ッカー戦闘員3人', 'HARD', 5, -2, -3, 3],
    ['エリート淑ッカー戦闘員', 'EXPERT', 10, -3, -5, 5],
    ['怪人デミュール', 'EXTREME', 20, -6, -7, 10],
  ]);
  assert.ok(ENEMIES.every((e) => !('instantGameOver' in e)));
  assert.deepEqual([DB_RULES.timeLimitSec, DB_RULES.initialLife, DB_RULES.initialScore], [100, 10, 0]);
  assert.equal(RULE_VERSION, 2);
  assert.equal(RECORDS_RULE_VERSION, RULE_VERSION);
  // 既存の出現・解禁ロジックは維持（値も同じ）
  assert.deepEqual(DIFFICULTY, { initialMaxTier: 1, minMaxTier: 1, unlock: { 1: 2, 2: 2, 3: 2 }, demoteAfterWrongStreak: 2 });
});

test('Phase 1：5 段階の正解加点・不正解の減点とライフ減少・撃破人数（スコアと別）', () => {
  for (const e of ENEMIES) {
    const g = mkGame(7);
    g.start();
    g.score = 30;
    const ok = play(g, e.tier, true);
    assert.deepEqual([ok.scoreDelta, ok.defeatDelta, g.score, g.defeatCount, g.life], [e.score, e.defeatCount, 30 + e.score, e.defeatCount, 10], e.name);
    const ng = play(g, e.tier, false);
    assert.deepEqual([ng.scoreDelta, ng.scorePenalty, ng.damage, g.score, g.defeatCount, g.life, ng.gameOver], [-e.wrongScore, e.wrongScore, e.damage, 30 + e.score - e.wrongScore, e.defeatCount, 10 - e.damage, false], e.name);
  }
});

test('Phase 1：スコアの下限 0・ライフの下限 0。怪人デミュールへの不正解はライフ -7（即 GAME OVER ではない）。2 回目で 0 → GAME OVER', () => {
  const g = mkGame(3);
  g.start();
  const r1 = play(g, 'EXTREME', false); // スコア 0 → 0（-6 でも 0 未満にしない）
  assert.deepEqual([g.score, r1.scoreDelta, g.life, r1.gameOver, g.phase], [0, 0, 3, false, 'select']);
  play(g, 'EASY', true);
  const r2 = play(g, 'EXTREME', false); // スコア 1 → 0、ライフ 3 → 0
  assert.deepEqual([g.score, r2.scoreDelta, g.life, r2.gameOver, g.phase, g.reason], [0, -1, 0, true, 'over', 'gameover']);
  assert.equal(g.result().defeatCount, 1, '不正解で撃破実績は減らない');
  assert.equal(g.result().scoreLost, 1, '実際に減ったスコアだけを数える');
  // ライフ 2 で EXPERT（-5）→ 0（マイナスにしない）
  const h = mkGame(4);
  h.start();
  h.life = 2;
  play(h, 'EXPERT', false);
  assert.deepEqual([h.life, h.reason], [0, 'gameover']);
});

test('Phase 1：TIME UP。撃破人数換算は正解ごとに加算（怪人 1 体 = 10 人・スコア +20）', () => {
  const clock = { t: 0 };
  const g = mkGame(9, [...QG], clock);
  g.start();
  play(g, 'EXTREME', true);
  play(g, 'NORMAL', true);
  play(g, 'NORMAL', false);
  clock.t = 100000;
  assert.equal(g.tick(), true);
  const r = g.result();
  assert.deepEqual([r.reason, r.score, r.defeatCount, r.defeated['kaijin-demure'], r.defeated['shukker-2']], ['timeup', 20 + 2 - 1, 12, 1, 1]);
});

test('Phase 1：記録はルール v2 の新しいキーへ。旧ルールの記録（records.v1）は読まず・消さず・混ぜない。ステージ別・リセットは v2 だけ', () => {
  const st = memStorage();
  st.setItem(LEGACY_RECORDS_STORAGE_KEY, '{"version":1,"stages":{"japan-geography":{"highScore":99}}}');
  st.setItem('forestSchoolExpress.audioSettings.v1', '{"seVolume":40}');
  assert.equal(RECORDS_STORAGE_KEY, 'forestSchoolExpress.demureBreaker.records.v2');
  const rs = new RecordStore({ storage: st });
  assert.equal(rs.get('japan-geography').highScore, 0, '旧ルールのハイスコアを新ルールに混ぜない');
  const res = (o) => ({ stageId: 'japan-geography', reason: 'timeup', score: 0, maxCombo: 0, perfect: false, ...o });
  assert.equal(rs.commit(res({ score: 12 })).newRecord, true);
  assert.equal(rs.commit(res({ stageId: 'tsukiji-market', score: 30 })).newRecord, true);
  const saved = JSON.parse(st.getItem(RECORDS_STORAGE_KEY));
  assert.deepEqual([saved.version, saved.ruleVersion, Object.keys(saved.stages).sort()], [2, 2, ['japan-geography', 'tsukiji-market']]);
  rs.resetStage('japan-geography');
  assert.deepEqual(Object.keys(JSON.parse(st.getItem(RECORDS_STORAGE_KEY)).stages), ['tsukiji-market']);
  rs.resetAll();
  assert.equal(st.getItem(RECORDS_STORAGE_KEY), null);
  assert.equal(st.getItem(LEGACY_RECORDS_STORAGE_KEY), '{"version":1,"stages":{"japan-geography":{"highScore":99}}}', '旧記録はリセットでも消さない');
  assert.equal(st.getItem('forestSchoolExpress.audioSettings.v1'), '{"seVolume":40}', '音量設定は変えない');
  // 別のルールバージョンの記録が新キーにあっても混ぜない（退避して空で始める）
  const st2 = memStorage();
  st2.setItem(RECORDS_STORAGE_KEY, '{"version":3,"ruleVersion":3,"stages":{"japan-geography":{"highScore":7}}}');
  const rs2 = new RecordStore({ storage: st2 });
  assert.equal(rs2.get('japan-geography').highScore, 0);
  assert.match(st2.getItem(`${RECORDS_STORAGE_KEY}.corrupt`), /"ruleVersion":3/);
});

test('Phase 1：UI（敵カード・問題画面・ルール説明・リザルト・減点の演出）が新ルールの値を出す', () => {
  const ui = read('js/games/demurebreaker/ui.js');
  assert.match(ui, /<span class="dbg__minus">不正解 <b>-\$\{e\.wrongScore\}<\/b> ライフ <b>-\$\{e\.damage\}<\/b><\/span>/);
  assert.match(ui, /<small>正解 \+\$\{e\.score\}／不正解 スコア -\$\{e\.wrongScore\}・ライフ -\$\{e\.damage\}<\/small>/);
  assert.match(ui, /スコア -6・ライフ -7。ライフが 0 で GAME OVER、残り時間が 0 で TIME UP/);
  assert.doesNotMatch(ui, /即ゲームオーバー|即 GAME OVER/);
  assert.match(ui, /data-res="defeatCount">\$\{res\.defeatCount\}/);
  assert.match(ui, /this\._fx\('penalty', `SCORE -\$\{-r\.scoreDelta\}`\)/);
  const css = read('css/demurebreaker.css');
  assert.match(css, /\.dbg__fxitem\.penalty \{/);
  assert.match(css, /\.dbg__hudscore\.is-penalty b \{ animation: none; \}/, 'prefers-reduced-motion では減点の揺れを止める');
});

/* ====================================================================== */
/* Phase 2・3：問題データ                                                    */
/* ====================================================================== */
const GEO_NEW = { // 受領の No.26〜50 の正答（No.34 は差し替え後）
  26: '宮城', 27: '愛媛', 28: '金沢', 29: '広島', 30: '那覇', 31: '秋田', 32: '愛知', 33: '富山', 34: '福島', 35: '兵庫',
  36: '天竜川', 37: '八郎潟', 38: '長野', 39: '福井', 40: '八代海', 41: '猪苗代湖', 42: '糸魚川静岡構造線', 43: '海岸段丘', 44: '千代川', 45: '姶良カルデラ',
  46: '西', 47: '大橋川', 48: '日向湖', 49: '砂岩', 50: '来島海峡航路',
};
const TSUKIJI = [ // 受領の No.01〜50 の正答
  '中央区', '豊洲', '場外市場', '波除神社', '大江戸線', '9時', '築地にっぽん漁港市場', '店内や指定の飲食場所', '隅田川', '日曜・水曜',
  '海の埋め立て', '日本橋', '関東大震災', 'インドなどの古代仏教建築', '浄土真宗', '築地魚河岸', '黒銀', 'すしざんまい', '柳刃包丁', 'ターレ',
  'つきじ丸武', '3階', '伊東忠太', '斎藤水産', 'きつねや', 'お茶', 'コノシロ', '酒粕', 'グルタミン酸', '寺町',
  '明暦の大火', '波除通り', 'ル・パン', '味高', '築地有次', '小田原橋棟・海幸橋棟', '吉岡屋', 'カビ付け', '吉澤', 'ミナミマグロ',
  '浅草横山町', '東京市場駅', '京橋', '伊藤海苔店', '弁財天', '11月1日', '小倉あんとあんず', '真昆布', '鳥藤', 'とびうお',
];

test('Phase 2：日本地理 50 問（各難易度 10 問）。既存 25 問はそのまま・追加 25 問の正答・No.34 は重複のため差し替え（理由を記録）', () => {
  const D = json('data/games/demure-breaker/questions/japan-geography.json');
  assert.deepEqual(validateQuestions(D), []);
  assert.equal(QG.length, 500); // 【Geo500】旧：400 【Geo400】旧：200 【SnapShare】受領の 200 問版（2026-12-25）。旧：50
  assert.deepEqual(TIERS.map((t) => QG.filter((q) => q.difficulty === t).length), [100, 100, 100, 100, 100]); // 【Geo500】旧：[80, 80, 80, 80, 80] 【Geo400】旧：[40, 40, 40, 40, 40] 【SnapShare】旧：[10, 10, 10, 10, 10]
  assert.deepEqual(QG.map((q) => q.id), Array.from({ length: 500 }, (_, i) => `geo-${String(i + 1).padStart(3, '0')}`)); // 【Geo500】旧：400 件 【Geo400】旧：200 件 【SnapShare】旧：50 件
  for (const [n, ans] of Object.entries(GEO_NEW)) {
    const q = QG[n - 1];
    assert.equal(q.options[q.answer], ans, q.id);
    assert.equal(q.difficulty, TIERS[Math.floor((n - 26) / 5)], q.id);
  }
  const q34 = QG[33];
  assert.equal(q34.revision.original.question, 'かずら橋で知られる祖谷がある県は？');
  assert.match(q34.revision.reason, /geo-008/);
  assert.equal(q34.answer, q34.revision.original.answer, '正答の記号は受領のまま');
  // 既存 25 問は前の版（DemureBreaker 670e080 の時点の JSON）と同じ
  const old = JSON.parse(read('tests/fixtures/final/japan-geography.base.json')).questions;
  assert.deepEqual(QG.slice(0, 25), old);
});

test('Phase 3：築地市場ステージ 50 問（各難易度 10 問）。データ駆動（stages.json に 1 件足すだけ・ゲームロジックは複製しない）', () => {
  const D = json('data/games/demure-breaker/questions/tsukiji-market.json');
  assert.deepEqual(validateQuestions(D), []);
  assert.equal(D.stageId, 'tsukiji-market');
  assert.deepEqual(TIERS.map((t) => QT.filter((q) => q.difficulty === t).length), [10, 10, 10, 10, 10]);
  assert.deepEqual(QT.map((q) => q.options[q.answer]), TSUKIJI);
  assert.deepEqual(QT.map((q) => q.difficulty), TSUKIJI.map((_, i) => TIERS[Math.floor(i / 10)]));
  assert.ok(QT.every((q) => !q.revision), '築地市場は受領のまま（変更なし）');
  const s = json('data/games/demure-breaker/stages.json').stages.find((x) => x.stageId === 'tsukiji-market');
  assert.deepEqual([s.title, s.titleEn, s.description, s.questions, s.enabled, s.order], ['築地市場', 'TSUKIJI MARKET', '築地の歴史・名物・店舗・観光案内の四択クイズ', 'questions/tsukiji-market.json', true, 2]);
  assert.ok(!existsSync(new URL('js/games/tsukiji', root)), 'ステージごとのロジックは作らない');
  assert.doesNotMatch(read('js/games/demurebreaker/ui.js') + read('js/games/demurebreaker/engine.js'), /tsukiji|築地/);
});

test('Phase 2・3：品質（ID の一意性・重複なし・選択肢の重複なし・正答位置の偏りなし・スマートフォンで読める長さ）', () => {
  const all = [...QG, ...QT];
  assert.equal(new Set(all.map((q) => q.id)).size, 550); // 【Geo500】旧：450 【Geo400】旧：250 【SnapShare】旧：100（日本地理 50 → 200 問）
  assert.equal(new Set(all.map((q) => q.question)).size, 550, '同じ問題文なし'); // 【Geo500】旧：450 【Geo400】旧：250 【SnapShare】旧：100
  assert.ok(all.every((q) => new Set(Object.values(q.options)).size === 4));
  for (const Q of [QG, QT]) {
    const c = Object.fromEntries(['A', 'B', 'C', 'D'].map((k) => [k, Q.filter((q) => q.answer === k).length]));
    const r = Q.length / 50; // 【SnapShare】問題数に比例（200 問なら 40〜60）。旧：n >= 10 && n <= 15
    assert.ok(Object.values(c).every((n) => n >= 10 * r && n <= 15 * r), JSON.stringify(c));
    for (const t of TIERS) assert.ok(new Set(Q.filter((q) => q.difficulty === t).map((q) => q.answer)).size === 4, `${t}：正答が A〜D に散らばる`);
  }
  // 【SnapShare】旧：all（日本地理 50 問を含む）が 40 / 14 文字以内。従来の 100 問はそのまま。geo-051〜200 は受領のまま（最長 49 / 28 文字。375px の画面で収まることを確認）
  const fits = (q, ql, ol) => q.question.length <= ql && Object.values(q.options).every((o) => o.length <= ol);
  assert.ok([...QG.slice(0, 50), ...QT].every((q) => fits(q, 40, 14)), 'スマートフォンの 1 列の選択肢に収まる長さ');
  assert.ok(QG.slice(50).every((q) => fits(q, 54, 28))); // 【Geo500】旧：53 文字（500 問版の最長は geo-488 の 54。375×667 の画面で収まることを確認） 【Geo400】旧：49 文字（400 問版の問題文の最長は 53。375px の画面で収まることを確認）
  // 内容の重複：祖谷のかずら橋は 1 問だけ
  assert.deepEqual(all.filter((q) => /祖谷/.test(q.question)).map((q) => q.id), ['geo-008', 'geo-288']); // 【Geo400】geo-288 はかずら橋に使う植物を問う別の問題（県を問うのは geo-008 だけ）。旧：件数 1
});

test('Phase 2・3：同じプレイでは、その難易度の 10 問を出し切るまで同じ問題を出さない', () => {
  for (const qs of [QG, QT]) {
    const g = mkGame(11, [...qs]);
    g.start();
    g.life = 999;
    for (const t of TIERS) {
      const seen = [];
      for (let i = 0; i < 10; i++) {
        g.cards = [{ slot: 0, enemy: enemyByTier(t) }];
        g.selectCard(0);
        seen.push(g.current.question.id);
        g.answer(g.current.question.answer);
        g.next();
      }
      assert.equal(new Set(seen).size, 10, t);
    }
  }
});

/* ====================================================================== */
/* Phase 4：SPECIAL DIALOGUES                                               */
/* ====================================================================== */
const SPECIAL = json('data/dialogue/special_dialogues.json');
const L = new SpecialDialogueLedger(SPECIAL);
const at = (s) => Date.parse(s);

test('Phase 4：台帳 = 既存の限定会話すべて（出発前 9・元日 9）。字幕はゲーム内の表示と同じ・音声は manifest と一致（ファイル・sha256）', () => {
  assert.deepEqual(L.errors, []);
  assert.deepEqual(L.events.map((e) => [e.eventId, e.startDate, e.endDate, e.publishAt, e.dialogues.length]), [
    // 【YearEnd】12/24 から乗車開始・年末の 3 イベントを追加（旧：prelaunch-2026 '2026-12-26'〜・newyear-2027 の 2 件）。並びは公開日時 → 開始日 → 台帳の順
    ['christmas-2026', '2026-12-25', '2026-12-25', '2026-12-26T00:00:00+09:00', 9],
    ['osoji-2026', '2026-12-29', '2026-12-29', '2026-12-30T00:00:00+09:00', 9], // 【Osoji】大掃除スペシャル（旧：この行なし）
    ['prelaunch-2026', '2026-12-24', '2026-12-31', '2027-01-01T00:00:00+09:00', 9],
    ['omisoka-2026', '2026-12-31', '2026-12-31', '2027-01-01T00:00:00+09:00', 9],
    ['joya-2026', '2026-12-31', '2026-12-31', '2027-01-01T00:00:00+09:00', 9],
    ['newyear-2027', '2027-01-01', '2027-01-01', '2027-01-02T00:00:00+09:00', 9],
  ]);
  const M = json('audio/voice_manifest.json');
  const specials = Object.entries(M).filter(([, e]) => e.scene_type !== 'normal').map(([id]) => id).sort();
  assert.deepEqual(L.events.flatMap((e) => e.dialogues.map((d) => d.voiceId)).sort(), specials, 'manifest の限定会話の音声をすべて載せる（新規創作なし）');
  for (const e of L.events) {
    const src = e.scene === 'newyear' ? NEW_YEAR_DIALOGUE : e.scene === 'prelaunch' ? PRELAUNCH_DIALOGUE : e.scene === 'osoji' ? OSOJI_DIALOGUE : YEAR_END_DIALOGUE[e.scene]; // 【Osoji】大掃除を追加（旧：osoji の分岐なし） 【YearEnd】（旧：newyear / それ以外 = PRELAUNCH）
    for (const d of e.dialogues) {
      assert.equal(d.text, src[d.character], `${d.id}：字幕 = ゲーム内のセリフ`);
      assert.equal(d.text.trim(), M[d.voiceId].display_dialogue.trim(), `${d.id}：字幕と音声（manifest の表示セリフ）が一致`);
      assert.equal(M[d.voiceId].scene_type, e.scene);
      assert.equal(sha(d.audio), d.sha256, `${d.id}：音声ファイル`);
      assert.equal(d.audio, `audio/${M[d.voiceId].file}`);
    }
  }
  assert.equal(new Set(L.events.flatMap((e) => e.dialogues.map((d) => d.id))).size, 18 + 27 + 9); // 【Osoji】+ 大掃除 9 件（旧：18 + 27） 【YearEnd】+ 年末の 27 件（旧：18）
});

test('Phase 4：公開は翌日 00:00 JST（端末のタイムゾーンに関係なく）。公開前は字幕・音声・キャラクターを出さない', () => {
  const ny = L.event('newyear-2027');
  const OLD2 = (v) => v.filter((e) => ['prelaunch-2026', 'newyear-2027'].includes(e.eventId)); // 【YearEnd】既存の 2 件（年末の 3 件は yearend_phase で確認）
  assert.equal(isPublished(ny, at('2027-01-01T23:59:59.999+09:00')), false);
  assert.equal(isPublished(ny, at('2027-01-02T00:00:00+09:00')), true);
  assert.equal(isPublished(ny, at('2027-01-01T15:00:00Z')), true, 'UTC 15:00 = JST 翌日 0:00');
  assert.equal(formatPublishJst(ny), '2027/01/02 00:00');
  const before = L.publicView(at('2026-12-31T12:00:00+09:00'));
  assert.deepEqual(OLD2(before).map((e) => e.published), [false, false]); // 【YearEnd】（旧：before.map）
  const s = JSON.stringify(before);
  for (const e of L.events.filter((x) => !['christmas-2026', 'osoji-2026' /* 【Osoji】12/30 公開（旧：christmas だけ除く） */].includes(x.eventId))) for (const d of e.dialogues) assert.ok(!s.includes(d.text) && !s.includes(d.voiceId) && !s.includes(d.id), d.id); // 【YearEnd】12/31 にはクリスマス（12/26 公開）だけ公開済み（旧：L.events すべて）
  assert.equal(L.dialoguesFor('newyear-2027', at('2027-01-01T12:00:00+09:00')), null);
  const after = L.publicView(at('2027-01-02T00:00:00+09:00'));
  assert.deepEqual(OLD2(after).map((e) => e.published), [true, true]); // 【YearEnd】（旧：after.map）
  assert.equal(L.dialoguesFor('newyear-2027', at('2027-01-02T00:00:01+09:00')).length, 9);
  // 当日の取得の有無・TIME SETTINGS は判定に使わない
  assert.doesNotMatch(read('js/collection/specialdialogues.js'), /timecontrol|scheduleclock|heard|localStorage/);
});

// 【Final:specialDate】2026-12-19 02:05 のご指示：公開判定の日付は URL パラメータ（?date=）＞ GSS の today（将来の限定セリフの検証のため）
test('Phase 4：公開判定の「今日」は ?date= ＞ GSS today（JST の暦日）。日付が無いときだけ端末の時計。日付があれば端末の時計は見ない', () => {
  const ny = L.event('newyear-2027');
  const OLD2 = (v) => v.filter((e) => ['prelaunch-2026', 'newyear-2027'].includes(e.eventId)); // 【YearEnd】既存の 2 件（年末の 3 件は yearend_phase で確認）
  const pre = L.event('prelaunch-2026');
  assert.deepEqual([publishDateJst(pre), publishDateJst(ny)], ['2027-01-01', '2027-01-02']);
  const late = at('2027-06-01T00:00:00+09:00'); // 端末の時計が先へ進んでいても
  const early = at('2026-12-19T02:05:00+09:00'); // 端末の時計が前でも
  for (const nowMs of [late, early]) {
    assert.deepEqual(OLD2(L.publicView({ date: '2026-12-31', nowMs })).map((e) => e.published) /* 【YearEnd】既存の 2 件 */, [false, false], '12-31');
    assert.deepEqual(OLD2(L.publicView({ date: '2027-01-01', nowMs })).map((e) => e.published) /* 【YearEnd】既存の 2 件 */, [true, false], '01-01：出発前だけ');
    assert.deepEqual(OLD2(L.publicView({ date: '2027-01-02', nowMs })).map((e) => e.published) /* 【YearEnd】既存の 2 件 */, [true, true], '01-02');
    assert.deepEqual(OLD2(L.publicView({ date: '2027-01-07', nowMs })).map((e) => e.published) /* 【YearEnd】既存の 2 件 */, [true, true], '01-07（UAT の ?date=2027-01-07）');
  }
  assert.equal(L.dialoguesFor('newyear-2027', { date: '2027-01-01', nowMs: late }), null);
  assert.equal(L.dialoguesFor('newyear-2027', { date: '2027-01-07', nowMs: early }).length, 9);
  // 日付が不明（null・不正）のときだけ端末の時計
  assert.deepEqual(OLD2(L.publicView({ date: null, nowMs: early })).map((e) => e.published) /* 【YearEnd】既存の 2 件 */, [false, false]);
  assert.deepEqual(OLD2(L.publicView({ date: 'x', nowMs: late })).map((e) => e.published) /* 【YearEnd】既存の 2 件 */, [true, true]);
  // main.js が Journey State の date（?date= ＞ GSS today）を渡す。TIME SETTINGS（車内の時刻）は使わない
  assert.equal(setSpecialDialoguesDate('2027-01-07'), true);
  assert.equal(specialDialoguesDate(), '2027-01-07');
  assert.equal(setSpecialDialoguesDate('2027-01-07'), false);
  assert.match(read('js/main.js'), /setPersonalItemsDate\(j\.date\);[^\n]*\n {2}setSpecialDialoguesDate\(j\.date\);/);
  const portal = read('js/portal/portal.js');
  assert.match(portal, /_specialWhen\(\) \{\n {4}return \{ date: specialDialoguesDate\(\), nowMs: this\.now\(\)\.getTime\(\) \};/);
  assert.doesNotMatch(portal.slice(portal.indexOf('_specialView('), portal.indexOf('openCollectionChar(')), /timeControl|scheduleclock/);
});

test('Phase 4：通常会話は 365 件のまま。限定会話は通常の台帳・達成率・取得履歴に入れない。ポータルは台帳から描く（イベントごとの個別実装なし）', () => {
  const reg = json('data/dialogue/dialogue_registry.json');
  const R = new DialogueRegistry(reg);
  assert.equal(R.active.length, 409); // 【Dormy3】+ A の 3 件（旧：406） // 【Lunch】+ リンさん・C・S の 6 件（旧：400） // 【Talk400】+ Sy・A・Y の 7 件（旧：393） // 【Banter】+ 掛け合い 16 件（旧：377） // 【Nap】+ 昼寝の前の 4 件（C・S・H・D）（旧：373） // 【Scouter】+ 09:15 の C・S、09:45 のリンさん・C・S の 5 件（旧：368） // 【AromaNight】+ M 16:00 の新しい会話 1 件（旧：367） // 【PonyWalk】+ D の散歩の新しいセリフ 2 件（旧：365）
  assert.ok(!reg.dialogues.some((d) => d.id.startsWith('fse.special.')));
  const st = memStorage();
  const C = new DialogueCollection({ registry: R, store: new CollectionStore({ storage: st }) });
  C.special = L;
  assert.equal(C.summary().total, 409); // 【Dormy3】+ A の 3 件（旧：406） // 【Lunch】+ リンさん・C・S の 6 件（旧：400） // 【Talk400】+ Sy・A・Y の 7 件（旧：393） // 【Banter】+ 掛け合い 16 件（旧：377） // 【Nap】+ 昼寝の前の 4 件（C・S・H・D）（旧：373） // 【Scouter】+ 09:15 の C・S、09:45 のリンさん・C・S の 5 件（旧：368） // 【AromaNight】+ M 16:00 の新しい会話 1 件（旧：367） // 【PonyWalk】+ D の散歩の新しいセリフ 2 件（旧：365）
  assert.equal(C.recordState({ residentId: 'rin', dialogue: NEW_YEAR_DIALOGUE.rin, calendarOverride: 'NEW_YEAR_DAY', startMinutes: 0, endMinutes: 1440, location: 'Room1', vehicle: 'train' }), null);
  assert.equal(st.getItem('forestSchoolExpress.dialogueCollection.v1'), null);
  const portal = read('js/portal/portal.js');
  // 【Final:specialDate】旧：L.publicView(this.now().getTime())（端末の時計だけ）
  assert.match(portal, /_specialView\(c = this\.getCollection\(\)\) \{\n {4}const L = c\?\.special;\n {4}return L && L\.events\.length \? L\.publicView\(this\._specialWhen\(\)\) : null;/);
  assert.doesNotMatch(portal, /newyear-2027|prelaunch-2026|2027-01-02/, 'イベントの ID・日付を画面のコードに書かない');
  assert.match(read('js/collection/dialoguecollection.js'), /shared\.special = await loadSpecialDialogues\(\{ fetchFn \}\);/);
});

/* ====================================================================== */
/* Phase 5：居室の私物                                                       */
/* ====================================================================== */
const SPEC5 = { // 受領の配置表
  train: { rin: ['books', 'sofa'], monkey: ['banana', 'sofa', 'left'], squirrel: ['acorns', 'sofa', 'right'], duck: ['textbook', 'table'], dog: ['kakizome', 'wall'], cat: ['saunaHat', 'sofa', 'left'], pony: ['textbook', 'sofa'], tiger: ['lei', 'wall'], rabbit: ['carrot', 'sofa', 'right'] },
  ship: { rin: ['books', 'floor'], monkey: ['banana', 'sofa2'], squirrel: ['acorns', 'sofa2'], duck: ['textbook', 'bed'], dog: ['kakizome', 'wall'], cat: ['saunaHat', 'bed', 'left'], pony: ['textbook', 'bed'], tiger: ['lei', 'wall'], rabbit: ['carrot', 'bed', 'right'] },
};

test('Phase 5：18 か所（列車 9・船 9）。持ち主の部屋・私物の種類・家具の種類が配置表どおり', () => {
  for (const v of ['train', 'ship']) {
    const L5 = PERSONAL_ITEMS[v];
    assert.equal(L5.length, 9);
    assert.deepEqual(L5.map(ownerOf).sort(), [...ITEM_OWNERS].sort());
    for (const it of L5) {
      const o = ownerOf(it);
      const [kind, place, side] = SPEC5[v][o];
      assert.deepEqual([it.kind, it.place, it.side ?? undefined], [kind, place, side], it.id);
      assert.equal(it.room, HOME_ROOMS[v][o], `${it.id}：持ち主の部屋`);
    }
    assert.deepEqual(PERSONAL_ITEMS[v].filter((i) => i.kind === 'textbook').map((i) => i.title).sort(), ['宅建', '詳説日本史']); // 2026-12-19 00:44 のご訂正（受領の表は「詳細日本史」）
    assert.doesNotMatch(read('js/interior/personalitems.js'), /title: '詳細日本史'|text: '詳細'/);
  }
});

test('Phase 5：左右は本人から見た向き（右 = 本人の右手側。カメラの左右ではない）。席の式は characters.js / shipcharacters.js と同じ', () => {
  for (const v of ['train', 'ship']) {
    for (const it of PERSONAL_ITEMS[v].filter((i) => i.side)) {
      const seat = OWNER_SEATS[v][ownerOf(it)];
      const rel = relativeToSeat(seat, it.x, it.z);
      assert.ok(it.side === 'right' ? rel.right > 0.2 : rel.right < -0.2, `${it.id} ${JSON.stringify(rel)}`);
      assert.ok(Math.abs(rel.forward) <= 0.12 && Math.abs(rel.right) > 2 * Math.abs(rel.forward), `${it.id}：ほぼ真横（前後のずれは座面に収めるための 0.12 m まで）`);
      assert.ok(Math.hypot(it.x - seat.x, it.z - seat.z) - BODY_RADIUS[ownerOf(it)] - ITEM_RADIUS[it.kind] >= 0.01, `${it.id}：本人と重ならない（1 cm 以上あける）`);
    }
  }
  // 席の式の確認（列車 Room 2 の C：-X 側のベンチの廊下側・+X を向く → 左 = 窓側 -Z）
  assert.deepEqual([OWNER_SEATS.train.monkey.x, OWNER_SEATS.train.monkey.z, OWNER_SEATS.train.monkey.facing], [COMPARTMENTS[1].cx - 1.74, 1.42, -Math.PI / 2]);
  assert.ok(PERSONAL_ITEMS.train.find((i) => i.id === 'train:monkey').z < 1.42, 'C の左は窓側（z が小さい）');
  assert.ok(PERSONAL_ITEMS.train.find((i) => i.id === 'train:squirrel').z > 0.42, 'S の右は廊下側（z が大きい）');
  const cs = characterSource();
  assert.match(cs.train, /seat: seatAt\('room2', 'L', 'aisle'\)/);
  assert.match(cs.train, /seat: room3Seat\('L', 0\.45, 0, 1\.35\)/);
  assert.match(cs.train, /seat: room3Seat\('R', 1\.42, 0, 1\.25\)/);
  assert.match(cs.ship, /seat: onBed\('room3', \.\.\.mid\(CAB\.bedB, 0\.62\), 3\.0, 1\.4\)/);
  assert.match(cs.ship, /seat: onBed\('room3', \.\.\.mid\(CAB\.bedC\), 2\.0, 0\.6\)/);
});
function characterSource() {
  return { train: read('js/interior/characters.js'), ship: read('js/interior/shipcharacters.js') };
}

test('Phase 5：家具の上（座面・テーブル・ベッド）・床・壁の高さ。家具の範囲の中（埋まらない・浮かない）', () => {
  const T = PERSONAL_ITEMS.train;
  const cx = (r) => COMPARTMENTS.find((c) => c.id === r.toLowerCase()).cx;
  for (const it of T.filter((i) => i.place === 'sofa')) {
    const d = Math.abs(it.x - cx(it.room));
    assert.equal(it.y, BENCH.seatTop, it.id);
    assert.ok(d >= BENCH.x0 + 0.05 && d <= BENCH.x1 - 0.2 && it.z >= 0.1 && it.z <= BENCH.z1 - 0.1, `${it.id}：座面の中 ${d} ${it.z}`);
  }
  const tb = T.find((i) => i.place === 'table');
  assert.equal(tb.y, TABLE.top);
  assert.ok(Math.abs(tb.x - cx(tb.room)) + 0.105 <= TABLE.hx && tb.z + 0.075 <= TABLE.z1 && tb.z - 0.075 >= 0.35, 'テーブルの中・ランタン（z 0.28）に掛からない');
  for (const it of T.filter((i) => i.place === 'wall')) assert.ok(Math.abs(Math.abs(it.x - cx(it.room)) - 2.055) < 1e-9 && it.yaw === -Math.PI / 2, `${it.id}：後方側の壁・部屋の方を向く`);
  const S = PERSONAL_ITEMS.ship;
  const local = (it) => {
    const c = CABINS.find((x) => x.id === it.room.toLowerCase());
    return { u: it.x - c.x0, w: c.side < 0 ? it.z : 8.14 - it.z };
  };
  const bedOf = { duck: CAB.bedA, cat: CAB.bedB, pony: CAB.bedC, rabbit: CAB.bedC };
  for (const it of S.filter((i) => i.place === 'bed')) {
    const B = bedOf[ownerOf(it)];
    const p = local(it);
    assert.equal(it.y, 0.52, it.id);
    assert.ok(p.u >= B.u0 + 0.1 && p.u <= B.u1 - 0.1 && p.w >= B.w0 + 0.1 && p.w <= B.w1 - 0.1, `${it.id}：本人のベッドの上 ${JSON.stringify(p)}`);
  }
  for (const it of S.filter((i) => i.place === 'sofa2')) {
    const p = local(it);
    assert.ok(it.y === 0.5 && p.u >= CAB.bench.u0 + 0.1 && p.u <= CAB.bench.u1 - 0.1, `${it.id}：2 人掛けのソファー（ベンチ）の上`);
  }
  const floor = S.find((i) => i.place === 'floor');
  const fp = local(floor);
  assert.ok(floor.y === 0 && fp.u + 0.13 < CAB.door.u0 - 0.9 && fp.w > 2.7, 'リンさんの本：廊下側の壁ぎわの床（扉 u 3.08〜3.88 → 窓辺の通路から外れる）');
  for (const it of S.filter((i) => i.place === 'wall')) {
    const p = local(it);
    assert.ok(Math.abs(p.w - 3.17) < 1e-9 && p.u > 0.5 && p.u < 1.9, `${it.id}：廊下側の壁（ベッド B の上）`);
    assert.equal(it.yaw, 0, '左舷の部屋：壁から窓の方（+Z）を向く');
  }
});

test('Phase 5：日付の境界（JST の暦日）。2026-12-31 以前なし・2027-01-01 は元日の額のまま・2027-01-02 以降は常設。TIME SETTINGS の時刻は使わない', () => {
  assert.equal(PERSONAL_ITEMS_FROM, '2027-01-02');
  assert.deepEqual(['2026-12-26', '2026-12-31', '2027-01-01', '2027-01-02', '2027-02-15', '2027-01-01T23:59:59+09:00', '2027-01-01T15:00:00Z', null, 'x'].map(personalItemsVisible), [false, false, false, true, true, false, true, false, false]);
  const v0 = personalItemsVersion();
  assert.equal(setPersonalItemsDate('2027-01-02'), true);
  assert.equal(setPersonalItemsDate('2027-01-02'), false, '同じ日付では作り直さない');
  assert.equal(personalItemsDate(), '2027-01-02');
  assert.equal(personalItemsVersion(), v0 + 1);
  assert.match(read('js/main.js'), /setPersonalItemsDate\(j\.date\); \/\/ 【Final:items】/);
  assert.doesNotMatch(read('js/interior/personalitems.js'), /timecontrol|scheduleclock|getScheduleTime|new Date\(\)/);
});

test('Phase 5：書き初めは元日の素材を流用（同じテクスチャ・同じ寸法）。軽量（GLB・画像ファイルを足さない）・当たり判定なし・住人に追従しない', () => {
  const src = read('js/interior/personalitems.js');
  assert.match(src, /new THREE\.TextureLoader\(\)\.load\(C\.texture\)/);
  assert.match(src, /const C = KAKIZOME;/);
  assert.equal(KAKIZOME.texture, 'media/calligraphy/datsushuku-nyuhen.jpg');
  assert.doesNotMatch(src, /GLTFLoader|\.glb|\.png'|\.webp'/);
  assert.doesNotMatch(src, /\.coll\(|colliders|placeAt|characters\[/, 'collider を足さない・住人の位置に付けない');
  assert.match(src, /mesh\.raycast = \(\) => \{\};/);
  assert.match(src, /const parent = this\.I\.sections\?\.\[ZONE\[item\.room\]\] \?\? this\.I\.scene;/, '部屋の section の子（部屋の culling に従う・住人が出ても残る）');
  assert.match(read('js/interior/train.js'), /this\.personal = new PersonalItemsLayer\(this, \{ THREE \}\); \/\/ 【Final:items】/);
});

/* ====================================================================== */
/* Phase 6：Cさんのセリフ・音声                                               */
/* ====================================================================== */
test('Phase 6：C 20:30「緑色」→「青色」だけ。会話 ID・時刻・場所・列車と船は同じ。添付 MP3 をバイト列のまま使い、旧音声は残す', () => {
  const OLD = '⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️先生は今度は緑色のスムージーをもらうんだって。今日はいっぱい愛情をもらえてよかったね！';
  const NEW = OLD.replace('緑色', '青色');
  assert.notEqual(OLD, NEW);
  const reg = json('data/dialogue/dialogue_registry.json').dialogues.find((d) => d.id === 'fse.c.037');
  assert.deepEqual([reg.text, reg.voiceId, reg.status], [NEW, 'C_2030_u079', 'active']);
  assert.deepEqual(reg.usages, [{ vehicle: 'train', start: 1230, end: 1260, location: 'Room2' }, { vehicle: 'ship', start: 1230, end: 1260, location: 'Room2' }]);
  const M = json('audio/voice_manifest.json');
  assert.deepEqual([M.C_2030_u079.display_dialogue, M.C_2030_u079.audio_source, M.C_2030_u079.sha256], [NEW, 'rerecord_final', '6723d28f7dd3810b495610424ed5470c04de1caff35e4510eb5de2fa9cb20346']);
  assert.equal(sha('audio/voice/C/C_2030_u079.mp3') /* 【Slim】旧：audio/voice/v5/C/ */, '6723d28f7dd3810b495610424ed5470c04de1caff35e4510eb5de2fa9cb20346', '受領した MP3 のまま（再生成・再エンコードなし）');
  assert.deepEqual([M.C_2030_r079.usages, M.C_2030_r079.superseded_by, M.C_2030_r079.display_dialogue], [[], 'C_2030_u079', OLD]);
  assert.equal(sha('audio/voice/C/C_2030_r079.mp3') /* 【Slim】旧：audio/voice/v5/C/ */, '4c34a77b78ac7ee39a96de755fe5f6250a0bd317ad591d4881fdd946debd672d', '旧音声ファイルは残す');
  for (const v of ['train', 'ship']) {
    const tsv = read(`data/residents/dht_express_resident_schedule_${v}_v5.tsv`);
    assert.ok(tsv.includes(`Cさん\t20:30<=t<21:00\tRoom2\t${NEW}`), v);
    assert.ok(!tsv.includes(OLD), v);
  }
  assert.ok(!read('js/interior/data/residentschedule.js').includes('緑色のスムージーをもらう'));
});

/* ====================================================================== */
/* 追加（2026-12-19 00:14）：DOHENTAI RANKING 2027 の TOTAL                  */
/* ====================================================================== */
test('追加：DOHENTAI RANKING 2027 も TOTAL 行（API の年間の総数 totals.currentYear。無ければ人物別の合計）', () => {
  const api = { ok: true, year: 2027, generatedAt: 'x', totals: { currentYear: 15, y2027: 15 }, validation: { rankingTotal: 31 }, ranking: [{ position: 1, rank: 1, name: 'Aさん', emoji: '🐱', count: 11 }] };
  const d = normalizeDohentai(api);
  assert.deepEqual([d.total, d.yearTotal], [11, 15]);
  assert.equal(yearTotalOf({ year: 2027, totals: { y2027: 9 } }), 9);
  assert.equal(yearTotalOf({ year: 2027, totals: {} }), null);
  assert.equal(yearTotalOf({}), null);
  const t = read('js/interior/train.js');
  assert.match(t, /total\.className = 'is-total';\n {6}total\.innerHTML = '<span class="nm">TOTAL<\/span><b class="ct"><\/b>';\n {6}total\.querySelector\('\.ct'\)\.textContent = Number\(d\.yearTotal \?\? d\.total \?\? 0\)\.toLocaleString\('en-US'\);\n {6}list\.replaceChildren\(\n {8}total,/);
});
