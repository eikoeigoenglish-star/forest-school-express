/**
 * games/demurebreaker/ui.js — 【DemureBreaker】DEMURE BREAKER の画面（軽量な 2D の DOM。three.js は使わない）
 * ---------------------------------------------------------------------------
 * 画面：ステージ選択 → （ゲーム設定）→ 3, 2, 1, GO! → 敵カード選択 ⇄ 四択 → 正誤の演出 → リザルト
 *   ポータル（車内エンタメ）の「ゲーム」から開く（portal.js が import して openGame() を呼ぶ）。閉じるとゲーム一覧へ戻る。
 * 時間：engine.js（performance.now の実時間）。表示とタイマーの判定は 100 ms ごと（requestAnimationFrame に依存しない）。
 *   タブが裏に回っても実経過時間で判定し、戻ったときに時間切れなら終了処理をする。TIME SETTINGS の時刻は使わない。
 * 音：gameaudio.js（既存の音声設定に従う。BGM は車内の BGM と重ねない）。
 * 文言はすべて textContent か esc() を通す（問題データも HTML として実行しない）。
 */
import { GAME_TITLE, DB_RULES, ENEMIES, TIERS, FEEDBACK_MS, STAGES_URL, STAGE_BASE } from './config.js';
import { DemureBreakerGame, validateQuestions } from './engine.js';
import { RecordStore } from './records.js';
import { GameAudio } from './gameaudio.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const TIER_JA = { EASY: 'EASY', NORMAL: 'NORMAL', HARD: 'HARD', EXPERT: 'EXPERT', EXTREME: 'EXTREME' };
const HOLD_MS = 2000; // 記録のリセット：2 秒の長押し
/** 【DemureBreaker:art】敵の絵の表示倍率・基準点（config.js の ENEMIES[].art）→ CSS 変数。カード・四択の枠で共通 */
const artStyle = (e) => {
  const a = e.art ?? { zoom: 1, focus: [50, 100] };
  return `--art-zoom:${a.zoom};--art-x:${a.focus[0]}%;--art-y:${a.focus[1]}%`;
};

/** stages.json・問題 JSON の読み込み（失敗しても例外を外へ出さない） */
export async function loadStages(fetchFn = globalThis.fetch?.bind(globalThis)) {
  const res = await fetchFn(STAGES_URL, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`stages HTTP ${res.status}`);
  const data = await res.json();
  const stages = (data?.stages ?? []).filter((s) => s && typeof s.stageId === 'string' && s.enabled !== false).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  if (!stages.length) throw new Error('ステージがありません');
  return stages;
}

export async function loadQuestions(stage, fetchFn = globalThis.fetch?.bind(globalThis)) {
  const res = await fetchFn(STAGE_BASE + stage.questions, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`questions HTTP ${res.status}`);
  const data = await res.json();
  const errs = validateQuestions(data);
  if (errs.length) throw new Error(`問題データの誤り: ${errs.slice(0, 3).join(' / ')}`);
  if (data.stageId && data.stageId !== stage.stageId) throw new Error('stageId が一致しません');
  return data.questions;
}

export class DemureBreakerUI {
  /** @param {{ doc?: Document, parent?: HTMLElement, getAudio?: () => object | null, onExit?: () => void, storage?: Storage | null, rng?: () => number, now?: () => number }} [o] */
  constructor(o = {}) {
    this.doc = o.doc ?? document;
    this.parent = o.parent ?? this.doc.body;
    this.onExit = o.onExit ?? null;
    this.rng = o.rng ?? Math.random;
    this.nowFn = o.now ?? (() => performance.now());
    this.records = new RecordStore('storage' in o ? { storage: o.storage } : {});
    this.audio = new GameAudio({ getSystem: o.getAudio ?? (() => null) });
    this.stages = null;
    this.stage = null;
    this.questions = {};
    this.game = null;
    this.isOpen = false;
    this.screen = null;
    this.timers = new Set();
    this.tickId = null;
    this.lastBeepSec = null;
    this.busy = false;
    this.lastResult = null;
    this.stats = { plays: 0, retries: 0, exits: 0, quits: 0, finishes: 0, resets: [], holdCancels: 0, confirmCancels: 0, rejectedAnswers: 0 };
    this._build();
    this._onKey = (e) => this._keydown(e);
    this._onVis = () => this._tick();
  }

  /* ------------------------------------------------------------------ */
  /* DOM                                                                 */
  /* ------------------------------------------------------------------ */
  _build() {
    const d = this.doc;
    const root = (this.$root = d.createElement('div'));
    root.className = 'dbg';
    root.id = 'demure-breaker';
    root.hidden = true;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', GAME_TITLE);
    root.innerHTML = `
      <div class="dbg__shell" data-dbg="shell">
        <div class="dbg__screen" data-dbg="screen"></div>
        <div class="dbg__fx" data-dbg="fx" aria-hidden="true"></div>
        <div class="dbg__count" data-dbg="count" hidden aria-live="assertive"></div>
        <div class="dbg__confirm" data-dbg="confirm" hidden>
          <div class="dbg__confirmcard" role="alertdialog" aria-modal="true" aria-labelledby="dbg-confirm-title" aria-describedby="dbg-confirm-body">
            <h3 id="dbg-confirm-title" data-dbg="ctitle"></h3>
            <div id="dbg-confirm-body" data-dbg="cbody"></div>
            <div class="dbg__confirmacts">
              <button type="button" class="dbg__btn" data-act="confirm-cancel">キャンセル</button>
              <button type="button" class="dbg__btn dbg__btn--danger" data-act="confirm-ok">リセットする</button>
            </div>
          </div>
        </div>
      </div>`;
    this.parent.appendChild(root);
    this.$screen = root.querySelector('[data-dbg="screen"]');
    this.$fx = root.querySelector('[data-dbg="fx"]');
    this.$count = root.querySelector('[data-dbg="count"]');
    this.$confirm = root.querySelector('[data-dbg="confirm"]');
    root.addEventListener('click', (e) => this._click(e));
    root.addEventListener('pointerdown', (e) => this._holdStart(e));
    for (const t of ['pointerup', 'pointercancel', 'pointerleave']) root.addEventListener(t, (e) => this._holdEnd(e), true);
    root.addEventListener('contextmenu', (e) => e.target.closest?.('[data-hold]') && e.preventDefault());
  }

  _later(fn, ms) {
    const id = setTimeout(() => {
      this.timers.delete(id);
      try {
        fn();
      } catch (e) {
        console.warn('[demure-breaker]', e);
      }
    }, ms);
    this.timers.add(id);
    return id;
  }

  _clearTimers() {
    for (const id of this.timers) clearTimeout(id);
    this.timers.clear();
    if (this.tickId) clearInterval(this.tickId);
    this.tickId = null;
    if (this._holdRaf) cancelAnimationFrame(this._holdRaf);
    clearTimeout(this._holdTimer);
    this._holdTimer = null;
    this._hold = null;
  }

  /* ------------------------------------------------------------------ */
  /* 開く・閉じる                                                        */
  /* ------------------------------------------------------------------ */
  async open() {
    if (this.isOpen) return false;
    this.isOpen = true;
    this.$root.hidden = false;
    this.doc.body.classList.add('is-dbg');
    addEventListener('keydown', this._onKey, true);
    addEventListener('keyup', this._onKey, true);
    this.doc.addEventListener('visibilitychange', this._onVis);
    if (!this._preloaded) { // 敵の絵を先に読み込む（初めて出る敵・リザルトの一覧で絵が遅れて出ないように。合計約 140 KB）
      this._preloaded = ENEMIES.map((e) => Object.assign(new Image(), { decoding: 'async', src: e.image }));
    }
    this.audio.enter(); // 車内の BGM を止める（ユーザー操作の中）
    this.audio.bgmStart();
    this._renderLoading();
    try {
      this.stages ??= await loadStages();
      this.stage ??= this.stages[0];
    } catch (e) {
      console.warn('[demure-breaker] ステージを読み込めませんでした', e);
      return this._renderError('ステージのデータを読み込めませんでした。通信を確認して、もう一度お試しください。');
    }
    if (this.isOpen) this.showStageSelect();
    return true;
  }

  close() {
    if (!this.isOpen) return false;
    if (this.game && !this.game.isOver) {
      this.game.quit();
      this.stats.quits++;
    }
    this._clearTimers();
    this._hideConfirm();
    this.game = null;
    this.audio.exit(); // ゲームの音を止めて車内の BGM・音声へ戻す
    this.isOpen = false;
    this.$root.hidden = true;
    this.doc.body.classList.remove('is-dbg');
    removeEventListener('keydown', this._onKey, true);
    removeEventListener('keyup', this._onKey, true);
    this.doc.removeEventListener('visibilitychange', this._onVis);
    this.stats.exits++;
    const cb = this.onExit;
    cb?.();
    return true;
  }

  /* ------------------------------------------------------------------ */
  /* 画面                                                                */
  /* ------------------------------------------------------------------ */
  _set(screen, html) {
    this.screen = screen;
    this.$root.dataset.screen = screen;
    this.$screen.innerHTML = html;
    this._focus();
  }

  _focus() {
    const f = this.$screen.querySelector('[data-autofocus]') ?? this.$screen.querySelector('button:not([disabled])');
    f?.focus?.({ preventScroll: true });
  }

  _renderLoading() {
    this._set('loading', `<div class="dbg__center"><p class="dbg__logo">${esc(GAME_TITLE)}</p><p class="dbg__muted">読み込み中…</p></div>`);
  }

  _renderError(msg) {
    this._set('error', `<div class="dbg__center"><p class="dbg__logo">${esc(GAME_TITLE)}</p><p class="dbg__err" role="alert">${esc(msg)}</p>
      <div class="dbg__acts"><button type="button" class="dbg__btn" data-act="exit">EXIT GAME</button></div></div>`);
  }

  _topbar(title) {
    return `<header class="dbg__bar"><p class="dbg__brand">FOREST SCHOOL EXPRESS · ONBOARD GAME</p><h2 class="dbg__title">${esc(title)}</h2>
      <button type="button" class="dbg__x" data-act="exit" aria-label="ゲームを終了してゲーム一覧へ戻る" title="EXIT GAME">✕</button></header>`;
  }

  _recordCells(r) {
    return `<dl class="dbg__rec">
      <div><dt>HIGH SCORE</dt><dd data-rec="highScore">${r.highScore}</dd></div>
      <div><dt>MAX COMBO</dt><dd data-rec="maxCombo">${r.maxCombo}</dd></div>
      <div><dt>PLAY COUNT</dt><dd data-rec="playCount">${r.playCount}</dd></div>
      <div><dt>PERFECT RUN</dt><dd data-rec="perfectRuns">${r.perfectRuns}</dd></div>
    </dl>`;
  }

  showStageSelect() {
    this._clearTimers();
    this.$fx.replaceChildren();
    this.game = null;
    if (!this.audio.bgmHandle) this.audio.bgmStart();
    const list = this.stages
      .map((s) => {
        const r = this.records.get(s.stageId);
        const on = s.stageId === this.stage?.stageId;
        return `<li><button type="button" class="dbg__stage${on ? ' is-on' : ''}" data-act="stage" data-stage="${esc(s.stageId)}" aria-pressed="${on}">
          <span class="dbg__stagename"><b>${esc(s.title)}</b><small>${esc(s.titleEn ?? '')}</small></span>
          <span class="dbg__stagedesc">${esc(s.description ?? '')}</span>
          <span class="dbg__stagehs">HIGH SCORE <b>${r.highScore}</b></span>
        </button></li>`;
      })
      .join('');
    // 【Final:balance】敵の表：正解 +スコア／不正解 スコア -減点・ライフ -減少／撃破人数換算（旧：+score と -damage の 2 列）
    const enemies = ENEMIES.map((e) => `<li data-enemy="${esc(e.id)}"><img src="${esc(e.image)}" alt="" loading="lazy" decoding="async" /><span>${esc(e.name)}</span><em class="t-${e.tier.toLowerCase()}">${e.tier}</em><b title="正解時のスコア">+${e.score}</b><i title="不正解時のスコア／ライフ">-${e.wrongScore}<small>／♥-${e.damage}</small></i></li>`).join('');
    this._set(
      'stage',
      `${this._topbar('STAGE SELECT')}
      <div class="dbg__scroll">
        <div class="dbg__hero"><p class="dbg__logo">${esc(GAME_TITLE)}</p><p class="dbg__muted">敵カードを選び、その強さの四択クイズに正解して撃破せよ。制限時間 ${DB_RULES.timeLimitSec} 秒・ライフ ${DB_RULES.initialLife}。</p></div>
        <ul class="dbg__stages" role="list">${list}</ul>
        ${this._recordCells(this.records.get(this.stage.stageId))}
        <div class="dbg__acts">
          <button type="button" class="dbg__btn dbg__btn--go" data-act="start" data-autofocus>START</button>
          <button type="button" class="dbg__btn" data-act="settings">ゲーム設定</button>
          <button type="button" class="dbg__btn" data-act="exit">EXIT GAME</button>
        </div>
        <details class="dbg__rules"><summary>敵とルール</summary>
          <p class="dbg__enemyhead" aria-hidden="true"><span>敵</span><span>難易度</span><span>正解</span><span>不正解（スコア／ライフ）</span></p>
          <ul class="dbg__enemytable" role="list">${enemies}</ul>
          <p class="dbg__muted" data-dbg="rules">正解で敵を撃破してスコア加算。不正解はスコアが減り（0 未満にはなりません）、ライフも減ります。強い敵ほど報酬もリスクも大きく、怪人デミュールの不正解はスコア -6・ライフ -7。ライフが 0 で GAME OVER、残り時間が 0 で TIME UP。撃破人数（換算）はスコアとは別に数え、不正解でも減りません。NORMAL に 2 回正解で HARD、HARD に 2 回で EXPERT、EXPERT に 2 回で EXTREME が出現。2 回連続で不正解すると出現する最高難易度が 1 段階下がります。</p>
          <p class="dbg__muted dbg__rulever">新ルール（2026 年 12 月改定）のハイスコアは、旧ルールの記録とは別に記録します。</p>
        </details>
      </div>`,
    );
  }

  showSettings() {
    this._clearTimers();
    const s = this.stage;
    this._set(
      'settings',
      `${this._topbar('ゲーム設定')}
      <div class="dbg__scroll">
        <section class="dbg__panel">
          <h3>プレイ記録（${esc(s.title)}）</h3>
          ${this._recordCells(this.records.get(s.stageId))}
          <p class="dbg__msg" data-dbg="msg" role="status" aria-live="polite"></p>
        </section>
        <section class="dbg__panel">
          <h3>記録のリセット</h3>
          <p class="dbg__muted">ボタンを 2 秒間押し続けると確認画面が開きます（途中で離すと取り消し）。消えるのは DEMURE BREAKER の記録だけです。</p>
          <button type="button" class="dbg__hold" data-hold="stage" aria-describedby="dbg-hold-note"><span class="dbg__holdfill" aria-hidden="true"></span><span class="dbg__holdtext">選択中のステージ（${esc(s.title)}）の記録をリセット</span></button>
          <button type="button" class="dbg__hold" data-hold="all"><span class="dbg__holdfill" aria-hidden="true"></span><span class="dbg__holdtext">全ステージの記録をリセット</span></button>
          <p class="dbg__muted" id="dbg-hold-note">対象：HIGH SCORE・MAX COMBO・PLAY COUNT・PERFECT RUN。DIALOGUE COLLECTION・音声設定・DOHENTAI カウンターなどほかのデータは変わりません。</p>
        </section>
        <div class="dbg__acts"><button type="button" class="dbg__btn" data-act="stage-select" data-autofocus>STAGE SELECT へ戻る</button></div>
      </div>`,
    );
  }

  /* ---- 記録のリセット：2 秒の長押し → 確認 ---- */
  _holdStart(e) {
    const b = e.target.closest?.('[data-hold]');
    if (!b || this._hold || !this.$confirm.hidden) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    this._holdBegin(b);
  }

  _holdBegin(b) {
    const t0 = this.nowFn();
    this._hold = { b, t0, scope: b.dataset.hold };
    b.classList.add('is-holding');
    // 2 秒の判定は実時間（タイマー）。requestAnimationFrame は進み具合の表示だけ（描画が遅い端末でも 2 秒で確認が開く）
    this._holdTimer = setTimeout(() => this._holdDone(b), HOLD_MS);
    const step = () => {
      if (!this._hold || this._hold.b !== b) return;
      const p = Math.min(1, (this.nowFn() - t0) / HOLD_MS);
      b.style.setProperty('--hold', p.toFixed(3));
      if (p >= 1) return this._holdDone(b);
      this._holdRaf = requestAnimationFrame(step);
    };
    this._holdRaf = requestAnimationFrame(step);
  }

  _holdDone(b) {
    if (!this._hold || this._hold.b !== b) return;
    const scope = this._hold.scope;
    this._holdReset(b);
    this._askReset(scope);
  }

  _holdEnd(e) {
    if (!this._hold) return;
    if (e && e.type === 'pointerleave' && e.target !== this._hold.b) return;
    if (this.nowFn() - this._hold.t0 >= HOLD_MS) return this._holdDone(this._hold.b); // 2 秒押した（離した時点で判定）
    this.stats.holdCancels++;
    this._holdReset(this._hold.b);
    const msg = this.$screen.querySelector('[data-dbg="msg"]');
    if (msg) msg.textContent = '2 秒間押し続けてください（取り消しました）。';
  }

  _holdReset(b) {
    if (this._holdRaf) cancelAnimationFrame(this._holdRaf);
    clearTimeout(this._holdTimer);
    this._holdTimer = null;
    this._holdRaf = null;
    this._hold = null;
    b?.classList.remove('is-holding');
    b?.style.setProperty('--hold', '0');
  }

  _askReset(scope) {
    const s = this.stage;
    const title = scope === 'all' ? '全ステージの記録をリセットしますか？' : `「${s.title}」の記録をリセットしますか？`;
    const target = scope === 'all' ? `すべてのステージ（${this.stages.map((x) => x.title).join('・')}${this.stages.length > 1 ? '' : ''}）` : `ステージ「${s.title}」だけ`;
    this.$confirm.querySelector('[data-dbg="ctitle"]').textContent = title;
    this.$confirm.querySelector('[data-dbg="cbody"]').innerHTML = `<p>対象：<b>${esc(target)}</b> の HIGH SCORE・MAX COMBO・PLAY COUNT・PERFECT RUN。</p>
      <p class="dbg__warn">この操作は元に戻せません。</p>
      <p class="dbg__muted">DIALOGUE COLLECTION・音声設定・DOHENTAI カウンター・そのほかのアプリの設定は変わりません。</p>`;
    this.$confirm.dataset.scope = scope;
    this.$confirm.hidden = false;
    this.$confirm.querySelector('[data-act="confirm-cancel"]').focus({ preventScroll: true });
  }

  _hideConfirm() {
    if (this.$confirm.hidden) return false;
    this.$confirm.hidden = true;
    delete this.$confirm.dataset.scope;
    return true;
  }

  _confirmReset(ok) {
    const scope = this.$confirm.dataset.scope;
    this._hideConfirm();
    const msg = () => this.$screen.querySelector('[data-dbg="msg"]');
    if (!ok) {
      this.stats.confirmCancels++;
      this.showSettings();
      if (msg()) msg().textContent = 'キャンセルしました（記録は変わっていません）。';
      return;
    }
    if (scope === 'all') this.records.resetAll();
    else this.records.resetStage(this.stage.stageId);
    this.stats.resets.push(scope);
    this.showSettings();
    if (msg()) msg().textContent = scope === 'all' ? '全ステージの記録をリセットしました。' : `「${this.stage.title}」の記録をリセットしました。`;
  }

  /* ------------------------------------------------------------------ */
  /* プレイ                                                              */
  /* ------------------------------------------------------------------ */
  async startPlay() {
    if (this.busy) return;
    this.busy = true;
    try {
      const st = this.stage;
      if (!this.questions[st.stageId]) {
        this._renderLoading();
        try {
          this.questions[st.stageId] = await loadQuestions(st);
        } catch (e) {
          console.warn('[demure-breaker] 問題を読み込めませんでした', e);
          return this._renderError('問題データを読み込めませんでした。もう一度お試しください。');
        }
      }
      if (!this.isOpen) return;
      this._clearTimers();
      this.game = new DemureBreakerGame({ stage: st, questions: this.questions[st.stageId], rng: this.rng, now: this.nowFn });
      this.lastBeepSec = null;
      this.lastResult = null;
      this.stats.plays++;
      if (!this.audio.bgmHandle) this.audio.bgmStart();
      this._renderBattle(true);
      this._countdown();
    } finally {
      this.busy = false;
    }
  }

  retry() {
    this.stats.retries++;
    this.audio.bgmStop(); // 頭から
    this.audio.stopSe();
    this.startPlay();
  }

  /** 3, 2, 1, GO!（計測しない）→ GO! で engine.start() */
  _countdown() {
    const steps = DB_RULES.countdown;
    const game = this.game;
    this.$count.hidden = false;
    steps.forEach((label, i) => {
      this._later(() => {
        if (this.game !== game) return;
        this.$count.textContent = label;
        this.$count.classList.remove('is-pop');
        void this.$count.offsetWidth;
        this.$count.classList.add('is-pop');
        const go = i === steps.length - 1;
        this.audio.beep(go ? 1320 : 660, go ? 260 : 140, go ? 'triangle' : 'square');
        if (go) {
          game.start();
          this._renderBattle();
          this._startTick();
          this._later(() => (this.$count.hidden = true), 450);
        }
      }, i * DB_RULES.countdownStepMs);
    });
  }

  _startTick() {
    if (this.tickId) clearInterval(this.tickId);
    this.tickId = setInterval(() => this._tick(), 100);
  }

  /** 100 ms ごと（とタブが表に戻ったとき）：残り時間・警告音・時間切れ */
  _tick() {
    const g = this.game;
    if (!g || g.phase === 'ready') return;
    if (g.phase !== 'over' && g.tick()) return this._finish();
    if (g.phase === 'over') return;
    const ms = g.remainingMs();
    const sec = Math.ceil(ms / 1000);
    const t = this.$screen.querySelector('[data-hud="time"]');
    if (t) {
      t.textContent = String(sec);
      t.closest('.dbg__hudtime')?.classList.toggle('is-warn', sec <= DB_RULES.warnAtSec);
    }
    if (sec !== this.lastBeepSec && sec <= DB_RULES.warnAtSec && sec >= 1) {
      this.lastBeepSec = sec;
      if (sec > DB_RULES.highBeepAtSec) this.audio.beep(880, 90);
      else this.audio.beep(1480, 120);
    }
  }

  _hud() {
    const g = this.game;
    const sec = Math.ceil(g.remainingMs() / 1000);
    const hs = this.records.get(this.stage.stageId).highScore;
    const segs = Array.from({ length: DB_RULES.maxLife }, (_, i) => `<i class="${i < g.life ? 'is-on' : ''}"></i>`).join('');
    return `<header class="dbg__hud">
      <p class="dbg__hudstage"><small>STAGE</small><b>${esc(this.stage.title)}</b></p>
      <p class="dbg__hudtime${sec <= DB_RULES.warnAtSec ? ' is-warn' : ''}"><small>TIME</small><b data-hud="time">${sec}</b></p>
      <div class="dbg__hudlife" role="meter" aria-label="ライフ" aria-valuemin="0" aria-valuemax="${DB_RULES.maxLife}" aria-valuenow="${g.life}"><small>LIFE</small><b data-hud="life">${g.life}<span>/${DB_RULES.maxLife}</span></b><span class="dbg__gauge${g.life <= 3 ? ' is-low' : ''}">${segs}</span></div>
      <p class="dbg__hudscore"><small>SCORE</small><b data-hud="score">${g.score}</b></p>
      <p class="dbg__hudhs"><small>HIGH SCORE</small><b>${Math.max(hs, 0)}</b></p>
      <button type="button" class="dbg__x" data-act="quit" aria-label="プレイをやめてステージ選択へ" title="やめる">✕</button>
    </header>`;
  }

  _cardHtml(c, i) {
    const e = c.enemy;
    return `<li><button type="button" class="dbg__card k-${e.kind} t-${e.tier.toLowerCase()}" data-act="card" data-slot="${i}" data-tier="${e.tier}" aria-label="${esc(`${e.name}・${e.tier}・正解でスコア +${e.score}・不正解でスコア -${e.wrongScore}・ライフ -${e.damage}`)}">
      <span class="dbg__cardart"><img src="${esc(e.image)}" alt="" decoding="async" draggable="false" style="${artStyle(e)}" data-art="${esc(e.id)}" /><span class="dbg__key" aria-hidden="true">${i + 1}</span></span>
      <span class="dbg__cardinfo"><b class="dbg__cardname">${esc(e.name)}</b><em class="dbg__tier t-${e.tier.toLowerCase()}">${e.tier}</em>
        <span class="dbg__cardnums"><span class="dbg__plus">正解 <b>+${e.score}</b></span><span class="dbg__minus">不正解 <b>-${e.wrongScore}</b> ライフ <b>-${e.damage}</b></span></span></span>
    </button></li>`;
    // 【DemureBreaker:art】番号（1〜3 キー）は絵の枠の左下（足元）へ。旧：カードの左上（左の人の頭に重なっていた）
  }

  _renderBattle(waiting = false) {
    const g = this.game;
    const cards = waiting ? '' : g.cards.map((c, i) => this._cardHtml(c, i)).join('');
    this._set(
      'battle',
      `${this._hud()}
      <div class="dbg__field">
        <p class="dbg__prompt">${waiting ? 'まもなく開始…' : '戦う相手を選べ！'}<small>出現する最高難易度：<b class="t-${TIERS[g.maxTier].toLowerCase()}">${TIERS[g.maxTier]}</b></small></p>
        <ul class="dbg__cards" role="list">${cards}</ul>
      </div>`,
    );
  }

  _selectCard(slot) {
    const g = this.game;
    if (!g || g.phase !== 'select') return;
    const cur = g.selectCard(slot);
    if (!cur) {
      if (g.isOver) this._finish();
      return;
    }
    this.audio.play('cardSelect');
    this._renderQuiz();
  }

  _renderQuiz() {
    const g = this.game;
    const c = g.current;
    const e = c.enemy;
    const opts = c.options
      .map((o, i) => `<li><button type="button" class="dbg__opt" data-act="answer" data-key="${o.key}"><span class="dbg__optno" aria-hidden="true">${'ABCD'[i]}</span><span class="dbg__opttext">${esc(o.text)}</span></button></li>`)
      .join('');
    this._set(
      'quiz',
      `${this._hud()}
      <div class="dbg__quiz k-${e.kind}">
        <div class="dbg__foe t-${e.tier.toLowerCase()}" data-dbg="foe"><span class="dbg__foeart"><img src="${esc(e.image)}" alt="" decoding="async" draggable="false" style="${artStyle(e)}" data-art="${esc(e.id)}" /></span>
          <span class="dbg__foeinfo"><b>${esc(e.name)}</b><em class="dbg__tier t-${e.tier.toLowerCase()}">${e.tier}</em><small>正解 +${e.score}／不正解 スコア -${e.wrongScore}・ライフ -${e.damage}</small></span></div>
        <p class="dbg__q" data-dbg="question" data-qid="${esc(c.question.id)}">${esc(c.question.question)}</p>
        <ol class="dbg__opts" role="list">${opts}</ol>
        <p class="dbg__verdict" data-dbg="verdict" role="status" aria-live="assertive"></p>
      </div>`,
    );
  }

  _answer(key) {
    const g = this.game;
    if (!g || g.phase !== 'quiz') {
      this.stats.rejectedAnswers++;
      return null;
    }
    const r = g.answer(key);
    if (!r.accepted) {
      this.stats.rejectedAnswers++;
      if (r.why === 'timeup') this._finish();
      return r;
    }
    for (const b of this.$screen.querySelectorAll('[data-act="answer"]')) {
      b.disabled = true;
      if (b.dataset.key === r.correctKey) b.classList.add('is-correct');
      if (b.dataset.key === key && !r.correct) b.classList.add('is-wrong');
    }
    const v = this.$screen.querySelector('[data-dbg="verdict"]');
    const e = r.enemy;
    this._hudUpdate();
    let wait;
    if (r.correct) {
      this.audio.play('correct');
      this.audio.play(e.defeatSe); // 撃破音は 1 回だけ（人数にかかわらず）
      v.innerHTML = `<b class="is-ok">正解！</b> ${esc(e.name)}を撃破 <span class="dbg__gain">+${r.scoreDelta}</span><span class="dbg__kills">撃破人数 +${r.defeatDelta}</span>`;
      this.$screen.querySelector('[data-dbg="foe"]')?.classList.add('is-defeated');
      this._fx(`hit k-${e.kind}`, `+${r.scoreDelta}`);
      wait = FEEDBACK_MS.correct[e.kind] ?? FEEDBACK_MS.correct.normal;
    } else {
      this.audio.play('wrong');
      const right = g.current.options.find((o) => o.key === r.correctKey)?.text ?? '';
      // 【Final:balance】不正解：スコア -（実際に減った分。0 なら 0）とライフ -damage を並べて出す
      v.innerHTML = `<b class="is-ng">不正解</b> <span class="dbg__loss" data-dbg="loss">スコア -${-r.scoreDelta}</span> ライフ -${r.damage}<span class="dbg__right">正解：${esc(right)}</span>`;
      this.$root.classList.remove('is-shake');
      void this.$root.offsetWidth;
      this.$root.classList.add('is-shake');
      this._fx('dmg', `♥-${r.damage}`);
      this._fx('penalty', `SCORE -${-r.scoreDelta}`); // 【Final:balance】減点の演出（HUD のスコアの近くで赤く沈む）
      const sc = this.$screen.querySelector('.dbg__hudscore');
      if (sc) {
        sc.classList.remove('is-penalty');
        void sc.offsetWidth;
        sc.classList.add('is-penalty');
      }
      wait = r.gameOver ? FEEDBACK_MS.gameOver : FEEDBACK_MS.wrong;
    }
    if (r.unlocked) this._toastFx(`${r.unlocked} 解禁！`);
    else if (r.demoted) this._toastFx(`最高難易度が ${r.demoted} に下がった`);
    this._later(() => this._afterFeedback(), wait);
    return r;
  }

  _hudUpdate() {
    const g = this.game;
    const life = this.$screen.querySelector('[data-hud="life"]');
    if (life) life.innerHTML = `${g.life}<span>/${DB_RULES.maxLife}</span>`;
    const gauge = this.$screen.querySelector('.dbg__gauge');
    if (gauge) {
      gauge.classList.toggle('is-low', g.life <= 3);
      gauge.querySelectorAll('i').forEach((el, i) => el.classList.toggle('is-on', i < g.life));
    }
    this.$screen.querySelector('.dbg__hudlife')?.setAttribute('aria-valuenow', String(g.life));
    const sc = this.$screen.querySelector('[data-hud="score"]');
    if (sc) sc.textContent = String(g.score);
  }

  _fx(cls, text) {
    const n = this.doc.createElement('div');
    n.className = `dbg__fxitem ${cls}`;
    n.textContent = text;
    this.$fx.appendChild(n);
    this._later(() => n.remove(), 1500);
  }

  _toastFx(text) {
    this._fx('toast', text);
  }

  _afterFeedback() {
    const g = this.game;
    if (!g) return;
    if (g.isOver) return this._finish();
    if (g.next()) this._renderBattle();
    else if (g.isOver) this._finish();
  }

  /** 終了（TIME UP / GAME OVER）：BGM 停止 → 終了の SE → 記録 → リザルト。2 回は呼ばない */
  _finish() {
    const g = this.game;
    if (!g || !g.isOver || this.lastResult?.game === g) return;
    if (this.tickId) clearInterval(this.tickId);
    this.tickId = null;
    for (const id of this.timers) clearTimeout(id);
    this.timers.clear();
    this.$count.hidden = true;
    this.$fx.replaceChildren();
    const res = g.result();
    this.audio.bgmStop();
    this.audio.play(res.reason === 'timeup' ? 'timeUp' : 'gameOver');
    const saved = this.records.commit(res);
    this.lastResult = { game: g, res, saved };
    this.stats.finishes++;
    this._renderResult(res, saved);
  }

  _renderResult(res, saved) {
    const title = res.reason === 'timeup' ? 'TIME UP' : 'GAME OVER';
    const rows = ENEMIES.map((e) => `<li><img src="${esc(e.image)}" alt="" decoding="async" /><span>${esc(e.name)}</span><b data-defeated="${e.id}">${res.defeated[e.id]}</b></li>`).join('');
    this._set(
      'result',
      `${this._topbar('RESULT')}
      <div class="dbg__scroll">
        <div class="dbg__result ${res.reason === 'timeup' ? 'is-timeup' : 'is-gameover'}">
          <p class="dbg__end" data-dbg="end">${title}</p>
          <p class="dbg__muted">STAGE：${esc(res.stageTitle)}</p>
          <p class="dbg__final"><small>SCORE</small><b data-res="score">${res.score}</b>${saved.newRecord ? '<span class="dbg__new" data-dbg="new-record">NEW RECORD</span>' : ''}</p>
          <dl class="dbg__stats">
            <div><dt>HIGH SCORE</dt><dd data-res="highScore">${saved.record.highScore}</dd></div>
            <div><dt>撃破人数（換算）</dt><dd data-res="defeatCount">${res.defeatCount}</dd></div>
            <div><dt>正解数</dt><dd data-res="correct">${res.correct}</dd></div>
            <div><dt>不正解数</dt><dd data-res="wrong">${res.wrong}</dd></div>
            <div><dt>正答率</dt><dd data-res="accuracy">${res.accuracy.toFixed(1)}%</dd></div>
            <div><dt>最大連続正解</dt><dd data-res="maxCombo">${res.maxCombo}</dd></div>
            ${res.perfect ? '<div class="is-perfect"><dt>PERFECT RUN</dt><dd>ライフを失わずに完走</dd></div>' : ''}
          </dl>
          <h3 class="dbg__sub">敵の種類別撃破数</h3>
          <ul class="dbg__defeated" role="list">${rows}</ul>
        </div>
        <div class="dbg__acts">
          <button type="button" class="dbg__btn dbg__btn--go" data-act="retry" data-autofocus>RETRY</button>
          <button type="button" class="dbg__btn" data-act="stage-select">STAGE SELECT</button>
          <button type="button" class="dbg__btn" data-act="exit">EXIT GAME</button>
        </div>
      </div>`,
    );
  }

  /** プレイ中にやめる（記録しない）→ ステージ選択 */
  quitPlay() {
    if (this.game && !this.game.isOver) {
      this.game.quit();
      this.stats.quits++;
    }
    this.audio.stopSe();
    this.$count.hidden = true;
    this.showStageSelect();
  }

  /* ------------------------------------------------------------------ */
  /* 入力                                                                */
  /* ------------------------------------------------------------------ */
  _click(e) {
    const t = e.target;
    if (t === this.$confirm) return this._confirmReset(false);
    const b = t.closest?.('button');
    if (!b || b.disabled || !this.$root.contains(b)) return;
    const act = b.dataset.act;
    if (act === 'exit') return this.close();
    if (act === 'confirm-cancel') return this._confirmReset(false);
    if (act === 'confirm-ok') return this._confirmReset(true);
    if (act === 'stage') {
      this.stage = this.stages.find((s) => s.stageId === b.dataset.stage) ?? this.stage;
      return this.showStageSelect();
    }
    if (act === 'start') return this.startPlay();
    if (act === 'settings') return this.showSettings();
    if (act === 'stage-select') return this.showStageSelect();
    if (act === 'retry') return this.retry();
    if (act === 'quit') return this.quitPlay();
    if (act === 'card') return this._selectCard(Number(b.dataset.slot));
    if (act === 'answer') return this._answer(b.dataset.key);
  }

  _keydown(e) {
    if (!this.isOpen) return;
    e.stopImmediatePropagation(); // 車内の移動・ポータルへ流さない
    const k = e.key;
    if (e.type === 'keyup') {
      if ((k === ' ' || k === 'Enter') && this._hold) this._holdEnd(null);
      return;
    }
    if (k === 'Escape') {
      e.preventDefault();
      if (this._hold) return this._holdEnd(null);
      if (!this.$confirm.hidden) return this._confirmReset(false);
      if (this.screen === 'battle' || this.screen === 'quiz') return this.quitPlay();
      if (this.screen === 'settings') return this.showStageSelect();
      return this.close();
    }
    // 長押しのボタンは Space / Enter の押しっぱなしでも（離すと取り消し）
    const hb = e.target?.closest?.('[data-hold]');
    if (hb && (k === ' ' || k === 'Enter')) {
      e.preventDefault();
      if (!e.repeat && !this._hold) this._holdBegin(hb);
      return;
    }
    if (/^[1-4]$/.test(k) && !e.repeat) {
      const n = Number(k) - 1;
      if (this.screen === 'battle' && this.game?.phase === 'select' && n < 3) return e.preventDefault(), this._selectCard(n);
      if (this.screen === 'quiz' && this.game?.phase === 'quiz') {
        const b = this.$screen.querySelectorAll('[data-act="answer"]')[n];
        if (b && !b.disabled) return e.preventDefault(), this._answer(b.dataset.key);
      }
    }
    if (k === 'Tab') this._trapTab(e);
  }

  _trapTab(e) {
    const scope = this.$confirm.hidden ? this.$root : this.$confirm;
    const f = [...scope.querySelectorAll('button:not([disabled]), summary')].filter((el) => el.offsetParent !== null && !el.closest('[hidden]'));
    if (!f.length) return;
    const i = f.indexOf(this.doc.activeElement);
    e.preventDefault();
    f[e.shiftKey ? (i <= 0 ? f.length - 1 : i - 1) : i === -1 || i === f.length - 1 ? 0 : i + 1].focus();
  }

  snapshot() {
    return {
      isOpen: this.isOpen,
      screen: this.screen,
      stageId: this.stage?.stageId ?? null,
      game: this.game?.snapshot() ?? null,
      result: this.lastResult ? { ...this.lastResult.res, newRecord: this.lastResult.saved.newRecord } : null,
      records: JSON.parse(JSON.stringify(this.records.stages)),
      confirmOpen: !this.$confirm.hidden,
      holding: !!this._hold,
      stats: { ...this.stats, resets: [...this.stats.resets] },
      audio: this.audio.snapshot(),
    };
  }
}

let ui = null;

/** portal.js から（ゲーム一覧の「DEMURE BREAKER」）。1 つの画面を使い回す */
export function openGame(opts = {}) {
  ui ??= new DemureBreakerUI(opts);
  if (opts.onExit) ui.onExit = opts.onExit;
  ui.open();
  return ui;
}

export function getGame() {
  return ui;
}
