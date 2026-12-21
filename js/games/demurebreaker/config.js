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
 * 【DemureBreaker:art】敵の絵の見せ方（画像ごとに個別に調整）。表示だけの設定で、ゲームの進行には使わない
 *   crop  … 元の素材（original/<id>.png）から切り出す矩形 [x0, y0, x1, y1]（px）。【Slim】元の素材はアプリが読まないので同梱をやめた（2026-12-20。原本は退避 ZIP）
 *            tools/build_demure_art.py がこの値で Web 表示用の WebP（img/<id>.webp）を作る（白い余白の削除）
 *   zoom  … カードの絵の枠（正方形）の中での表示倍率（1 = 枠に収まる最大。1 より大きいと focus を基準に拡大し、はみ出た分は枠で切れる）
 *   focus … 拡大の基準点と、収めるときの寄せ位置 [x%, y%]（[50, 0] = 上端の中央に合わせる＝頭を残し、足元の側が切れる）
 *   背景：WebP の白背景は ART_BG（254, 254, 254）にそろえ、カードの絵の枠の背景（css/demurebreaker.css の --db-art-bg）と同じ色にする（境界が見えない）
 * 3 人：左右の拳の先だけを切り、3 人全員の頭・胸の「淑」・上半身を残して拡大。基準点を x 60% にして、左右の人の胸の「淑」（元の画像 x 443〜・〜1577）の外側の余白をそろえる。
 * 強い敵ほど大きく見せる：1 人・2 人 1.0 → 3 人 1.14 → エリート 1.12（全身の縦長）→ 怪人 1.2
 */
export const ART_BG = Object.freeze([254, 254, 254]);
const art = (crop, zoom, focus) => Object.freeze({ crop: Object.freeze(crop), zoom, focus: Object.freeze(focus) });

/**
 * 敵（難易度ごとに 1 種類）
 *   score       … 正解時のスコア加算
 *   wrongScore  … 不正解時のスコア減点（スコアの下限は 0）
 *   damage      … 不正解時のライフ減少（ライフの下限は 0。0 で GAME OVER）
 *   defeatCount … 撃破人数換算（正解時に加算。スコアとは別に数え、不正解でも減らさない）
 *   kind：normal（淑ッカー戦闘員）/ elite（エリート）/ boss（怪人）。演出・撃破音の種類
 *   名称（2026-12-18 変更）：淑ッカー戦闘員1人・2人・3人・エリート淑ッカー戦闘員（旧：淑ッカー1人・2人・3人・エリート淑ッカー）
 * 【Final:balance】ルール v2（2026-12-19 確定パラメーター）。強い敵ほど報酬もリスクも大きい
 *   旧（ルール v1）：score = damage = 1 / 2 / 3 / 5 / 10（スコア = 撃破人数換算）、不正解の減点なし、怪人デミュールへの不正解は即 GAME OVER（instantGameOver）
 *   想定正解率（設計上の仮定。出現確率には使わない）：EASY 99% / NORMAL 80% / HARD 50% / EXPERT 30% / EXTREME 25%
 */
export const ENEMIES = Object.freeze([
  Object.freeze({ id: 'shukker-1', tier: 'EASY', name: '淑ッカー戦闘員1人', score: 1, wrongScore: 1, damage: 1, defeatCount: 1, kind: 'normal', image: 'media/games/demure-breaker/img/shukker-1.webp', defeatSe: 'defeatShukker', art: art([150, 40, 840, 1520], 1, [50, 100]) }),
  Object.freeze({ id: 'shukker-2', tier: 'NORMAL', name: '淑ッカー戦闘員2人', score: 2, wrongScore: 1, damage: 2, defeatCount: 2, kind: 'normal', image: 'media/games/demure-breaker/img/shukker-2.webp', defeatSe: 'defeatShukker', art: art([395, 62, 1263, 940], 1, [50, 100]) }),
  Object.freeze({ id: 'shukker-3', tier: 'HARD', name: '淑ッカー戦闘員3人', score: 5, wrongScore: 2, damage: 3, defeatCount: 3, kind: 'normal', image: 'media/games/demure-breaker/img/shukker-3.webp', defeatSe: 'defeatShukker', art: art([300, 80, 1686, 1165], 1.14, [60, 0]) }),
  Object.freeze({ id: 'elite-shukker', tier: 'EXPERT', name: 'エリート淑ッカー戦闘員', score: 10, wrongScore: 3, damage: 5, defeatCount: 5, kind: 'elite', image: 'media/games/demure-breaker/img/elite-shukker.webp', defeatSe: 'defeatElite', art: art([110, 10, 894, 1530], 1.12, [50, 0]) }),
  Object.freeze({ id: 'kaijin-demure', tier: 'EXTREME', name: '怪人デミュール', score: 20, wrongScore: 6, damage: 7, defeatCount: 10, kind: 'boss', image: 'media/games/demure-breaker/img/kaijin-demure.webp', defeatSe: 'defeatDemure', art: art([40, 0, 967, 1530], 1.2, [50, 0]) }),
]);

/** 【Final:balance】スコア体系のルールバージョン（記録を分ける。v1 = 旧ルール・v2 = 2026-12-19 の新ルール） */
export const RULE_VERSION = 2;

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
