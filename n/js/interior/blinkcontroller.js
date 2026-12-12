/**
 * interior/blinkcontroller.js — 【Phase 4F-5】起きているときの瞬き（A・Y・リンさんだけ）
 * =====================================================================================
 * 住人ごとの瞬きの仕組み（GLB を直接調べた結果。REPORT_PHASE4F5_BLINK_CORRECTNESS.md §6）
 *   C・S・H … 'Expr_Blink' clip を数秒おきに 1 回再生（characters.js。変更なし）
 *   Sy・M   … 'blink' clip を数秒おきに 1 回再生（変更なし）
 *   D       … idle clip に瞬きが入っている + 'blink' clip（変更なし）
 *   A       … idle clip に瞬きが入っている + 'blink' clip。ただし GLB の mesh の既定 weight が
 *             [blink 0, blink_L 1, blink_R 1] ＝ 目を閉じた顔。歩いて idle が止まると、AnimationMixer が
 *             morph をこの既定値（閉じた目）へ戻し、blink clip の間だけ blink_L / R = 0（開いた目）になる
 *             → 「普段は閉じていて、ときどき開く」に見えていた。
 *             補正：読み込み時（mixer を作る前）に blink の morph の既定値を 0（開いた目）にする（openEyesAtLoad）
 *   Y       … GLB に 'Blink' morph はあるが、それを動かす clip が無い → ProceduralBlink
 *   リンさん … GLB に clip が無い（blink morph は 4 つの mesh にある）→ ProceduralBlink
 *
 *             さらに：three.js の AnimationMixer は、目の morph を動かす action（idle・blink）が 1 つも動いていない状態から
 *             action を再開した瞬間の顔を「元の値」として覚え直す。歩行中に sleeping になり（blink を止める）、部屋で idle を
 *             再開すると、SleepVisual の閉じた目を元の値として覚えてしまい、起きた後に歩くと再び閉じる。
 *             → EyeRestGuard：起きていて、blink clip が鳴っておらず、idle が 100 % ではない（歩行中・クロスフェード中）間は、
 *               目の morph を起きているときの顔（開いた目）へ書き直す（A だけ。Walk・idle の切り替えは変更しない）
 *
 * 優先順位（RoomCharacter.update）：mixer.update → ProceduralBlink / EyeRestGuard（起きているときだけ書く）→ SleepVisual.afterMixer
 *   sleeping 中は SleepVisual が毎フレーム閉じた目を書く（瞬きは止まり、タイマーも捨てる）。起きたら開いた目から再開。
 * 毎フレーム mesh を探さない：morph は読み込み時に findEyeMorphs（sleepvisual.js）が 1 回だけ集めたものを使う。
 */

/** 住人ごとの設定（ここに無い住人は今までどおり）。procedural … ProceduralBlink を使う。openEyesAtLoad … 既定の顔を開いた目に */
export const BLINK_PROFILES = Object.freeze({
  cat: Object.freeze({ openEyesAtLoad: true }), // A：GLB の既定 weight が閉じた目（blink_L / R = 1）
  dog: Object.freeze({ procedural: true }), // Y：瞬きの clip が無い
  rin: Object.freeze({ procedural: true }), // リンさん：clip が無い
});

/** 瞬きの時間 [s]（ProceduralBlink）。間隔はランダム（固定の周期にしない） */
export const BLINK_TIMING = Object.freeze({
  waitMin: 2.5,
  waitMax: 6.5,
  closeMin: 0.08,
  closeMax: 0.12,
  holdMin: 0.03,
  holdMax: 0.06,
  openMin: 0.1,
  openMax: 0.15,
  doubleChance: 0.12, // ごくまれに二度瞬き
  doubleGapMin: 0.12,
  doubleGapMax: 0.25,
  firstMin: 0.6, // 読み込み・起床・初回：最初の瞬きまでの待ち（すぐ 1 回目を見られるよう短め）
  firstMax: 2.5,
});

import { writeRestEyes } from './sleepvisual.js';

const BLINK_NAME = /^blink([_.\s-]?(l|r|left|right))?$/i;

/**
 * 【A】読み込み時、mixer を作る前に呼ぶ：blink の morph（blink・blink_L・blink_R …）の既定 weight を 0（開いた目）にする。
 *   GLB は変更しない（runtime の補正）。戻り値：直した morph の数
 */
export function openEyesAtLoad(root) {
  let n = 0;
  const visit = (o) => {
    const dict = o.morphTargetDictionary;
    const inf = o.morphTargetInfluences;
    if (dict && inf) {
      for (const [name, idx] of Object.entries(dict)) {
        if (BLINK_NAME.test(name) && inf[idx] !== 0) {
          inf[idx] = 0;
          n++;
        }
      }
    }
    for (const ch of o.children ?? []) visit(ch);
  };
  if (root) visit(root);
  return n;
}

/**
 * 【A】EyeRestGuard：mixer.update の後（SleepVisual.afterMixer の前）に毎フレーム呼ぶ。
 *   sleepVis … SleepVisual（morphs・rest・on）。anim … RoomCharacter.anim（idle action）。blink … blink action（null 可）
 *   起きていて、blink が鳴っておらず、idle の重みが 1 未満 → 目を rest（開いた目）へ。それ以外は何もしない（mixer のまま）
 */
export class EyeRestGuard {
  constructor(sleepVis, anim, blink) {
    this.sleepVis = sleepVis;
    this.anim = anim;
    this.blink = blink;
    this.writes = 0; // QA：書き直したフレーム数
  }

  update() {
    const sv = this.sleepVis;
    if (sv.on || !sv.morphs.length) return false;
    if (this.blink?.isRunning?.()) return false;
    const idle = this.anim?.idle;
    const w = idle?.isRunning?.() ? idle.getEffectiveWeight() : 0;
    if (w >= 0.999) return false;
    writeRestEyes(sv.morphs);
    this.writes++;
    return true;
  }
}

const smooth = (x) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/**
 * ProceduralBlink：既存の blink morph（両目の 'blink' / 'Blink'）を直接動かす軽い瞬き。
 *   morphs … findEyeMorphs(root) の戻り値（読み込み時に 1 回。rest = 起きているときの顔）
 *   rng … () => [0, 1)。test では決まった値を返す関数を渡す
 *   update(dt, awake) … 毎フレーム（mixer.update の後・SleepVisual.afterMixer の前）。awake = false なら何も書かない
 *   forceBlink() … QA・test：すぐ瞬きを始める
 */
export class ProceduralBlink {
  constructor(morphs, { rng = Math.random, timing = BLINK_TIMING } = {}) {
    this.morphs = morphs ?? [];
    this.rng = rng;
    this.T = timing;
    this.weight = 0; // 0 = 開いた目、1 = 閉じた目
    this.blinks = 0; // QA：瞬いた回数
    this._phase = 'wait';
    this._t = 0;
    this._dur = null;
    this._pendingDouble = false;
    this._wasAwake = true;
    this._scheduleFirst();
  }

  _rand(a, b) {
    return a + (b - a) * this.rng();
  }

  _scheduleFirst() {
    this._phase = 'wait';
    this._t = 0;
    this.nextIn = this._rand(this.T.firstMin, this.T.firstMax);
  }

  _scheduleNext() {
    this._phase = 'wait';
    this._t = 0;
    if (this._pendingDouble) {
      this._pendingDouble = false;
      this.nextIn = this._rand(this.T.doubleGapMin, this.T.doubleGapMax);
    } else {
      this.nextIn = this._rand(this.T.waitMin, this.T.waitMax);
    }
  }

  /** 瞬きを始める（close → hold → open）。二度瞬きはここで決める */
  forceBlink() {
    this._phase = 'close';
    this._t = 0;
    this._dur = { close: this._rand(this.T.closeMin, this.T.closeMax), hold: this._rand(this.T.holdMin, this.T.holdMax), open: this._rand(this.T.openMin, this.T.openMax) };
    if (!this._pendingDouble && this.rng() < this.T.doubleChance) this._pendingDouble = true;
    this.blinks++;
  }

  /** 瞬き中か */
  get active() {
    return this._phase !== 'wait';
  }

  get eyeState() {
    return this.weight >= 0.999 ? 'closed' : this.weight <= 0.001 ? 'open' : 'partial';
  }

  update(dt, awake = true) {
    if (!awake) {
      // sleeping：瞬きを捨てる（閉じた目は SleepVisual が書く）。起きたら開いた目から、少し待って再開
      this.weight = 0;
      this._pendingDouble = false;
      this._phase = 'wait';
      this._wasAwake = false;
      return;
    }
    if (!this._wasAwake) {
      this._wasAwake = true;
      this._scheduleFirst();
    }
    this._t += Math.max(0, dt);
    if (this._phase === 'wait') {
      if (this._t >= this.nextIn) this.forceBlink();
    }
    if (this._phase === 'close') {
      this.weight = smooth(this._t / this._dur.close);
      if (this._t >= this._dur.close) {
        this._t -= this._dur.close;
        this._phase = 'hold';
      }
    }
    if (this._phase === 'hold') {
      this.weight = 1;
      if (this._t >= this._dur.hold) {
        this._t -= this._dur.hold;
        this._phase = 'open';
      }
    }
    if (this._phase === 'open') {
      this.weight = 1 - smooth(this._t / this._dur.open);
      if (this._t >= this._dur.open) {
        this.weight = 0;
        this._scheduleNext();
      }
    }
    if (this._phase === 'wait') this.weight = 0;
    this._write();
  }

  /** 両目の blink の weight = 起きている顔（rest）から weight の分だけ閉じる。片目の morph は rest のまま */
  _write() {
    const w = this.weight;
    for (const m of this.morphs) {
      const inf = m.mesh.morphTargetInfluences;
      const r = m.rest[m.main] ?? 0;
      inf[m.main] = r + (1 - r) * w;
    }
  }
}
