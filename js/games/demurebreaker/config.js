/**
 * games/demurebreaker/config.js — 【DemureBreaker】ゲームの定数・バランス調整用の設定（ゲーム本体と分離）
 * ---------------------------------------------------------------------------
 * ここの値だけでバランスを調整できる：制限時間・ライフ・敵の強さ・出現の重み・解禁 / 降格の条件・演出の長さ。
 * three.js にも DOM にも依存しない（Node の単体テストから読める）。
 */
export const GAME_ID = 'demure-breaker';
export const GAME_TITLE = 'DEMURE BREAKER';

export const DB_RULES = Object.freeze({
  timeLimitSec: 100, // GO! から 100 秒
  initialLife: 10,
  maxLife: 10, // ライフ回復は無い（初期値 = 最大値）
  initialScore: 0,
  cardsPerRound: 3,
  countdown: Object.freeze(['3', '2', '1', 'GO!']),
  countdownStepMs: 800,
  warnAtSec: 10, // 残り 10 秒：タイマーを赤・毎秒の電子音
  highBeepAtSec: 3, // 残り 3〜1 秒：高い電子音
});

/** 難易度（低 → 高）。index が強さの順 */
export const TIERS = Object.freeze(['EASY', 'NORMAL', 'HARD', 'EXPERT', 'EXTREME']);

/**
 * 敵（難易度ごとに 1 種類）。score = 正解時の加算（＝撃破した通常淑ッカー換算の人数）、damage = 不正解時のライフ減少
 *   kind：normal（淑ッカー）/ elite（エリート）/ boss（怪人）。演出・撃破音の種類
 */
export const ENEMIES = Object.freeze([
  Object.freeze({ id: 'shukker-1', tier: 'EASY', name: '淑ッカー1人', score: 1, damage: 1, kind: 'normal', image: 'media/games/demure-breaker/img/shukker-1.webp', defeatSe: 'defeatShukker' }),
  Object.freeze({ id: 'shukker-2', tier: 'NORMAL', name: '淑ッカー2人', score: 2, damage: 2, kind: 'normal', image: 'media/games/demure-breaker/img/shukker-2.webp', defeatSe: 'defeatShukker' }),
  Object.freeze({ id: 'shukker-3', tier: 'HARD', name: '淑ッカー3人', score: 3, damage: 3, kind: 'normal', image: 'media/games/demure-breaker/img/shukker-3.webp', defeatSe: 'defeatShukker' }),
  Object.freeze({ id: 'elite-shukker', tier: 'EXPERT', name: 'エリート淑ッカー', score: 5, damage: 5, kind: 'elite', image: 'media/games/demure-breaker/img/elite-shukker.webp', defeatSe: 'defeatElite' }),
  Object.freeze({ id: 'kaijin-demure', tier: 'EXTREME', name: '怪人デミュール', score: 10, damage: 10, kind: 'boss', image: 'media/games/demure-breaker/img/kaijin-demure.webp', defeatSe: 'defeatDemure', instantGameOver: true }),
]);

/**
 * 適応型難易度
 *   initialMaxTier … 開始直後に出る最高の難易度（1 = NORMAL：EASY・NORMAL が出る）
 *   minMaxTier     … 降格の下限（NORMAL より下げない = EASY・NORMAL は常に出る）
 *   unlock[i]      … 「最高難易度が i のとき、i の敵に何回正解すると i + 1 を解禁するか」（NORMAL 2 → HARD、HARD 2 → EXPERT、EXPERT 2 → EXTREME）
 *   demoteAfterWrongStreak … 連続で何回不正解すると最高難易度を 1 段階下げるか（下げた後は、その段階の解禁条件をもう一度満たすと上がる）
 */
export const DIFFICULTY = Object.freeze({
  initialMaxTier: 1,
  minMaxTier: 1,
  unlock: Object.freeze({ 1: 2, 2: 2, 3: 2 }),
  demoteAfterWrongStreak: 2,
});

/**
 * 敵カードの出し方
 *   weights   … 出現できる難易度の中での相対的な出やすさ
 *   safeTiers … 毎回少なくとも 1 枚は出す「低リスク」の難易度（ライフが少ないときの逃げ道）
 *   distinct  … 出現できる難易度が 3 つ以上なら、3 枚を別々の難易度にする（同じ敵だけ・同じ並びの繰り返しを避ける）
 */
export const SPAWN = Object.freeze({
  weights: Object.freeze({ EASY: 3, NORMAL: 3, HARD: 2.4, EXPERT: 1.8, EXTREME: 1.2 }),
  safeTiers: Object.freeze(['EASY', 'NORMAL']),
  distinct: true,
});

/** 正誤の演出の長さ（ms）。音源の終わりは待たない */
export const FEEDBACK_MS = Object.freeze({
  correct: Object.freeze({ normal: 650, elite: 1000, boss: 1400 }),
  wrong: 800,
  gameOver: 1100, // ライフ 0 の後、リザルトまで
});

/** 音源（index.html からの相対パス）。BGM はループ・SE は重ねない */
export const DB_AUDIO = Object.freeze({
  bgm: 'media/games/demure-breaker/audio/bgm-demure-breaker.mp3',
  se: Object.freeze({
    cardSelect: 'media/games/demure-breaker/audio/se-card-select.mp3',
    correct: 'media/games/demure-breaker/audio/se-correct.mp3',
    wrong: 'media/games/demure-breaker/audio/se-wrong.mp3',
    defeatShukker: 'media/games/demure-breaker/audio/se-defeat-shukker.mp3',
    defeatElite: 'media/games/demure-breaker/audio/se-defeat-elite.mp3',
    defeatDemure: 'media/games/demure-breaker/audio/se-defeat-demure.mp3',
    gameOver: 'media/games/demure-breaker/audio/se-gameover.wav',
    timeUp: 'media/games/demure-breaker/audio/se-timeup.wav',
  }),
  beepGain: 0.5, // 電子音は SE 音量 × 0.5（大きすぎないように）
});

export const STAGES_URL = 'data/games/demure-breaker/stages.json';
export const STAGE_BASE = 'data/games/demure-breaker/';

export const enemyByTier = (tier) => ENEMIES.find((e) => e.tier === tier) ?? null;
export const tierIndex = (tier) => TIERS.indexOf(tier);
