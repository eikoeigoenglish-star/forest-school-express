/**
 * games/demurebreaker/engine.js — 【DemureBreaker】ゲームの進行（純粋なロジック。DOM・音・three.js に依存しない）
 * ---------------------------------------------------------------------------
 * 状態（phase）
 *   'ready'    … 作っただけ（カウントダウン中もここ。時間は計らない）
 *   'select'   … 敵カード 3 枚から選ぶ
 *   'quiz'     … 四択に答える
 *   'feedback' … 正誤の演出（時間は進む）
 *   'over'     … 終了（reason：'timeup' | 'gameover' | 'quit'）
 * 時間：start() の時刻から timeLimitSec。時計は now()（既定 performance.now = 単調増加の実時間）。
 *   フレームレート・バックグラウンドタブ・TIME SETTINGS（車内の時刻）の影響を受けない。
 *   締め切りを過ぎた後の解答は受け付けない（スコアは増えない）。1 問に 2 回は答えられない（連打・二重クリック）。
 * 出題：選んだ敵の難易度の問題だけ。未出題を優先 → 全部出したらその難易度の履歴を空にして再出題（直前と同じ問題は避ける）。
 *   選択肢は毎回並べ替える（正誤は元の記号 A〜D で判定するので並べ替えでずれない）。
 */
import { DB_RULES, TIERS, ENEMIES, DIFFICULTY, SPAWN, enemyByTier, tierIndex } from './config.js';

/** 問題データの検査（読み込み時）。戻り値：エラーの配列（空なら正常） */
export function validateQuestions(data) {
  const errs = [];
  const qs = data?.questions;
  if (!Array.isArray(qs) || !qs.length) return ['questions がありません'];
  const ids = new Set();
  for (const q of qs) {
    const where = q?.id ?? '(id なし)';
    if (!q || typeof q.id !== 'string' || !q.id) errs.push(`${where}: id`);
    else if (ids.has(q.id)) errs.push(`${where}: id が重複`);
    else ids.add(q.id);
    if (!TIERS.includes(q?.difficulty)) errs.push(`${where}: difficulty`);
    if (typeof q?.question !== 'string' || !q.question.trim()) errs.push(`${where}: question`);
    const o = q?.options;
    if (!o || !['A', 'B', 'C', 'D'].every((k) => typeof o[k] === 'string' && o[k].trim())) errs.push(`${where}: options A〜D`);
    else if (new Set(Object.values(o)).size !== 4) errs.push(`${where}: 選択肢が重複`);
    if (!['A', 'B', 'C', 'D'].includes(q?.answer)) errs.push(`${where}: answer`);
  }
  return errs;
}

/** Fisher–Yates（rng は 0 以上 1 未満） */
export function shuffle(arr, rng = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function weightedPick(items, weightOf, rng) {
  const total = items.reduce((s, x) => s + Math.max(0, weightOf(x)), 0);
  if (total <= 0) return items[Math.floor(rng() * items.length)];
  let r = rng() * total;
  for (const x of items) {
    r -= Math.max(0, weightOf(x));
    if (r < 0) return x;
  }
  return items[items.length - 1];
}

/**
 * 敵カードの難易度を決める（純粋関数）。maxTier = 出現できる最高の難易度の index
 *   ・少なくとも 1 枚は SPAWN.safeTiers（EASY / NORMAL）
 *   ・出現できる難易度が 3 つ以上なら 3 枚とも別の難易度、2 つ（開始直後）なら両方を必ず含める
 */
export function dealTiers(maxTier, rng = Math.random, n = DB_RULES.cardsPerRound, spawn = SPAWN) {
  const avail = TIERS.slice(0, maxTier + 1);
  const w = (t) => spawn.weights[t] ?? 1;
  const safe = avail.filter((t) => spawn.safeTiers.includes(t));
  const out = [weightedPick(safe.length ? safe : avail, w, rng)];
  while (out.length < n) {
    const left = spawn.distinct ? avail.filter((t) => !out.includes(t)) : avail;
    out.push(weightedPick(left.length ? left : avail, w, rng));
  }
  return shuffle(out, rng);
}

/** 1 回のプレイ */
export class DemureBreakerGame {
  /**
   * @param {{ stage: { stageId: string, title: string }, questions: object[], rng?: () => number, now?: () => number, rules?: object, difficulty?: object, spawn?: object }} o
   */
  constructor(o) {
    this.stage = o.stage;
    this.questions = o.questions;
    this.rng = o.rng ?? Math.random;
    this.now = o.now ?? (() => globalThis.performance?.now?.() ?? Date.now());
    this.rules = { ...DB_RULES, ...(o.rules ?? {}) };
    this.diff = { ...DIFFICULTY, ...(o.difficulty ?? {}) };
    this.spawn = o.spawn ?? SPAWN;
    this.byTier = Object.fromEntries(TIERS.map((t) => [t, this.questions.filter((q) => q.difficulty === t)]));
    this.phase = 'ready';
    this.reason = null;
    this.life = this.rules.initialLife;
    this.score = this.rules.initialScore;
    this.startedAt = null;
    this.endedAt = null;
    this.maxTier = this.diff.initialMaxTier;
    this.towardUnlock = 0; // 今の最高難易度の敵への正解数（解禁条件）
    this.wrongStreak = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.correct = 0;
    this.wrong = 0;
    this.damageTaken = 0;
    this.defeated = Object.fromEntries(ENEMIES.map((e) => [e.id, 0]));
    this.asked = Object.fromEntries(TIERS.map((t) => [t, new Set()]));
    this.lastQuestionId = null;
    this.cards = [];
    this.current = null; // { enemy, question, options: [{ key, text }], answered: false }
    this.round = 0;
    this.log = []; // 解答の記録（QA）
    this.unlockLog = [];
  }

  /** GO!：計測開始・最初の 3 枚 */
  start() {
    if (this.phase !== 'ready') return false;
    this.startedAt = this.now();
    this.phase = 'select';
    this._deal();
    return true;
  }

  get deadline() {
    return this.startedAt == null ? Infinity : this.startedAt + this.rules.timeLimitSec * 1000;
  }

  /** 残り時間（ms）。開始前は制限時間そのもの、終了後は終了時点の値 */
  remainingMs() {
    if (this.startedAt == null) return this.rules.timeLimitSec * 1000;
    const t = this.endedAt ?? this.now();
    return Math.max(0, this.deadline - t);
  }

  get isOver() {
    return this.phase === 'over';
  }

  /** 毎フレーム・タイマーから：時間切れなら終了。戻り値 true = 今終わった */
  tick() {
    if (this.phase === 'ready' || this.phase === 'over') return false;
    if (this.now() >= this.deadline) return this._end('timeup', this.deadline);
    return false;
  }

  _end(reason, at = this.now()) {
    if (this.phase === 'over') return false;
    this.phase = 'over';
    this.reason = reason;
    this.endedAt = Math.min(at, this.deadline);
    this.cards = [];
    return true;
  }

  /** 途中でやめる（記録はしない） */
  quit() {
    return this._end('quit');
  }

  _deal() {
    this.round++;
    this.cards = dealTiers(this.maxTier, this.rng, this.rules.cardsPerRound, this.spawn).map((t, i) => ({ slot: i, enemy: enemyByTier(t) }));
    return this.cards;
  }

  /** 次の問題（その難易度の未出題を優先。全部出したら履歴を空にする。直前と同じ問題は避ける） */
  pickQuestion(tier) {
    const all = this.byTier[tier] ?? [];
    if (!all.length) return null;
    let pool = all.filter((q) => !this.asked[tier].has(q.id));
    if (!pool.length) {
      this.asked[tier].clear();
      pool = all.length > 1 ? all.filter((q) => q.id !== this.lastQuestionId) : all;
    }
    const q = pool[Math.floor(this.rng() * pool.length)];
    this.asked[tier].add(q.id);
    this.lastQuestionId = q.id;
    return q;
  }

  /** 敵カードを選ぶ（select のときだけ・時間内だけ）。戻り値：current または null */
  selectCard(slot) {
    if (this.phase !== 'select' || this.tick()) return null;
    const card = this.cards[slot];
    if (!card) return null;
    const q = this.pickQuestion(card.enemy.tier);
    if (!q) return null;
    const options = shuffle(['A', 'B', 'C', 'D'], this.rng).map((key) => ({ key, text: q.options[key] }));
    this.current = { enemy: card.enemy, slot, question: q, options, answered: false, startedAt: this.now() };
    this.phase = 'quiz';
    return this.current;
  }

  /**
   * 解答（quiz のときだけ・1 問 1 回・締め切り前だけ）。key = 元の記号 A〜D（並べ替え後の表示位置ではない）
   * 戻り値：{ accepted: false, why } または { accepted: true, correct, correctKey, enemy, scoreDelta, damage, life, score, gameOver, unlocked, demoted }
   */
  answer(key) {
    if (this.phase !== 'quiz' || !this.current || this.current.answered) return { accepted: false, why: this.phase === 'over' ? 'over' : 'not-quiz' };
    if (this.tick()) return { accepted: false, why: 'timeup' };
    const c = this.current;
    c.answered = true;
    const enemy = c.enemy;
    const ok = key === c.question.answer;
    const ti = tierIndex(enemy.tier);
    const res = { accepted: true, correct: ok, key, correctKey: c.question.answer, enemy, questionId: c.question.id, scoreDelta: 0, damage: 0, unlocked: null, demoted: null, gameOver: false };
    if (ok) {
      this.score += enemy.score;
      res.scoreDelta = enemy.score;
      this.correct++;
      this.combo++;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      this.defeated[enemy.id]++;
      this.wrongStreak = 0;
      // 解禁：今の最高難易度の敵に unlock[maxTier] 回正解 → 1 段階上
      const need = this.diff.unlock[this.maxTier];
      if (ti === this.maxTier && need != null && this.maxTier < TIERS.length - 1) {
        this.towardUnlock++;
        if (this.towardUnlock >= need) {
          this.maxTier++;
          this.towardUnlock = 0;
          res.unlocked = TIERS[this.maxTier];
          this.unlockLog.push({ round: this.round, type: 'unlock', tier: res.unlocked });
        }
      }
    } else {
      res.damage = enemy.damage; // 表のとおり（-1 / -2 / -3 / -5 / -10）
      this.life = enemy.instantGameOver ? 0 : Math.max(0, this.life - enemy.damage); // 怪人デミュールへの不正解は即ゲームオーバー
      this.damageTaken += enemy.damage;
      this.wrong++;
      this.combo = 0;
      this.wrongStreak++;
      // 降格：連続 demoteAfterWrongStreak 回不正解 → 最高難易度を 1 段階下（下限 minMaxTier）。解禁の進み具合は 0 から
      if (this.wrongStreak >= this.diff.demoteAfterWrongStreak) {
        this.wrongStreak = 0;
        if (this.maxTier > this.diff.minMaxTier) {
          this.maxTier--;
          this.towardUnlock = 0;
          res.demoted = TIERS[this.maxTier];
          this.unlockLog.push({ round: this.round, type: 'demote', tier: res.demoted });
        }
      }
    }
    res.life = this.life;
    res.score = this.score;
    res.maxTier = TIERS[this.maxTier];
    this.log.push({ round: this.round, q: c.question.id, tier: enemy.tier, key, ok, life: this.life, score: this.score, ms: Math.round(this.now() - (this.startedAt ?? 0)) });
    this.phase = 'feedback';
    if (this.life <= 0) {
      res.gameOver = true;
      this._end('gameover');
    }
    return res;
  }

  /** 演出の後：次の 3 枚（終わっていれば何もしない） */
  next() {
    if (this.phase !== 'feedback') return false;
    if (this.tick()) return false;
    this.current = null;
    this.phase = 'select';
    this._deal();
    return true;
  }

  /** リザルトの数値 */
  result() {
    const answered = this.correct + this.wrong;
    return {
      stageId: this.stage.stageId,
      stageTitle: this.stage.title,
      reason: this.reason,
      score: this.score,
      correct: this.correct,
      wrong: this.wrong,
      accuracy: answered ? Math.round((this.correct / answered) * 1000) / 10 : 0,
      maxCombo: this.maxCombo,
      defeated: { ...this.defeated },
      life: this.life,
      perfect: this.reason === 'timeup' && this.damageTaken === 0,
      elapsedMs: this.startedAt == null ? 0 : Math.round((this.endedAt ?? this.now()) - this.startedAt),
    };
  }

  snapshot() {
    return {
      phase: this.phase,
      reason: this.reason,
      life: this.life,
      score: this.score,
      remainingMs: Math.round(this.remainingMs()),
      maxTier: TIERS[this.maxTier],
      towardUnlock: this.towardUnlock,
      wrongStreak: this.wrongStreak,
      combo: this.combo,
      maxCombo: this.maxCombo,
      correct: this.correct,
      wrong: this.wrong,
      cards: this.cards.map((c) => c.enemy.tier),
      current: this.current ? { tier: this.current.enemy.tier, questionId: this.current.question.id, options: this.current.options.map((o) => o.key), answer: this.current.question.answer, answered: this.current.answered } : null,
      round: this.round,
      asked: Object.fromEntries(TIERS.map((t) => [t, this.asked[t].size])),
    };
  }
}
