/**
 * boardinghint.js — 【UX】MAP の列車・船が止まって乗れる状態が 2 秒続いたら、「クリック / タップして乗車（乗船）できます」の案内バルーンを 1 つ出す
 * ---------------------------------------------------------------------------
 * 目的：3D の車両がクリック / タップできることを知らせる affordance（警告・イベント通知ではない）。
 *
 * 発火：MAP 上で「今日の乗り物（乗車 / 乗船できるもの）がある・止まっている・Snapshot Mode ではない・乗車ダイアログ / 車内ではない・
 *       クリックで乗れる（canBoard）」状態が 2 秒続いたら 1 つ表示する。その日に Journey を再生したか・実際に動いたかは見ない
 *       （当日 0 km・最初から止まっている・MAP を開いた時点で再生済み、のどれでも MAP 表示から 2 秒後に出る）。
 *       状態が途切れたら（動き出した・Snapshot Mode に入った・カメラ移動中など）2 秒を数え直す。
 * 消去：乗り物が動き始めた・乗車 / 乗船のダイアログを開いた・車内 / 船内へ入った（MAP を離れた）。
 *       一度でも確認ダイアログを開いた乗り物は「クリック / タップできる」と伝わったので、このページにいる間はもう出さない
 *       （いいえ / Esc で MAP に戻っても・車内から戻っても出さない。保存はしないので再読み込みで元に戻る）。
 *       ダイアログを開いていなければ、動き始めて消えたあと、また止まって条件が 2 秒続けば 1 つ出す。
 *       Snapshot Mode の間は出さない（終了して通常の MAP に戻った時点から 2 秒で出す）。
 *       車両が画面の外・カメラの後ろのときは隠すだけ（同じ 1 つの要素を後で出し直す）。
 * 位置：車両の画面座標の近く。車両を隠さず、Journey Progress・左上の HUD・歯車・Snapshot のペインに掛からない側（下 → 上 → 右 → 左）。
 *       画面の端からはみ出さない（8 px の余白）。
 * DOM の要素は 1 つだけ（最初に 1 回作る）。毎フレーム作り直さない。
 * 状態機械（step）は DOM なしで動く（Node の単体テスト用）。
 */
export const HINT_DELAY_SEC = 2;
export const HINT_TEXT = Object.freeze({
  train: Object.freeze({ pc: '列車をクリックして乗車できます', touch: '列車をタップして乗車できます' }),
  ship: Object.freeze({ pc: '船をクリックして乗船できます', touch: '船をタップして乗船できます' }),
});

/** 文言（kind = 'train' | 'ship'、touch = タッチ UI か） */
export function hintText(kind, touch) {
  return HINT_TEXT[kind === 'ship' ? 'ship' : 'train'][touch ? 'touch' : 'pc'];
}

const overlap = (a, b, pad = 6) => a.left < b.right + pad && a.right > b.left - pad && a.top < b.bottom + pad && a.bottom > b.top - pad;

/**
 * 置き場所（純関数）：車両の画面座標 v・バルーンの大きさ w×h・避ける矩形の一覧 → { x, y, side }
 * 候補は 下 → 上 → 右 → 左。どれも避けられなければ「下」を画面内に寄せたもの。車両の点（±18 px）には掛けない
 */
export function placeHint(v, w, h, avoid, vw, vh, M = 8, gap = 26) {
  const cands = [
    { side: 'below', x: v.x - w / 2, y: v.y + gap },
    { side: 'above', x: v.x - w / 2, y: v.y - gap - h },
    { side: 'right', x: v.x + gap + 8, y: v.y - h / 2 },
    { side: 'left', x: v.x - gap - 8 - w, y: v.y - h / 2 },
  ];
  const car = { left: v.x - 18, right: v.x + 18, top: v.y - 18, bottom: v.y + 18 };
  let first = null;
  for (const c of cands) {
    const x = Math.min(Math.max(M, c.x), Math.max(M, vw - w - M));
    const y = Math.min(Math.max(M, c.y), Math.max(M, vh - h - M));
    const r = { left: x, right: x + w, top: y, bottom: y + h };
    const p = { ...c, x, y };
    first ??= p;
    if (overlap(r, car, 0)) continue;
    if (avoid.some((a) => overlap(r, a))) continue;
    return p;
  }
  return first;
}

export class BoardingHint {
  /**
   * @param {{ el?: HTMLElement | null, isTouch?: () => boolean }} [opts] el を省くと DOM なし（テスト）
   */
  constructor(opts = {}) {
    this.el = opts.el ?? null;
    this.isTouch = opts.isTouch ?? (() => false);
    this.t = 0; // 条件がそろってからの秒数
    this.ready = false; // 前のフレームで条件がそろっていたか
    this.streakShown = false; // 今の「止まっている状態」で表示したか
    this.acknowledged = new Set(); // 確認ダイアログを開いた乗り物（このページの間だけ。保存しない）
    this.shows = 0; // 表示した回数（QA：止まっている状態の数と同じになる）
    this.visible = false;
    this.kind = null;
    this.text = '';
    this.side = null;
    this._size = null;
  }

  /**
   * 1 フレーム。input：
   *   playing        … vehicles.playing（再生中 = 移動中）
   *   kind           … 今日の乗り物（'train' | 'ship'。乗り物がまだ無ければ null）
   *   snapshot       … Snapshot Mode か
   *   onMap          … boarding.state === 'map'（ダイアログ・車内では false）
   *   dialogKind     … 確認ダイアログを開いている乗り物（'train' | 'ship' | null）
   *   canBoard       … いまクリックで乗れるか（boarding.o.canBoard）
   *   available(k)   … その乗り物に乗れるか（journey state）
   *   screen(k)      … 乗り物の画面座標 { x, y, behind } | null
   *   avoid()        … 避ける矩形の一覧（表示中だけ呼ぶ）
   * @returns {boolean} 表示中か
   */
  step(dt, input) {
    const kind = input.kind ?? null;
    if (input.dialogKind) this.acknowledged.add(input.dialogKind); // 確認ダイアログを開いた：この乗り物はもう案内しない
    // 動いている・ダイアログ / 車内（MAP を離れた）・Snapshot Mode・カメラ移動中など乗れない・乗り物が無い：消して 2 秒を数え直す
    const ready = !input.playing && !!input.onMap && !input.snapshot && !!kind && !this.acknowledged.has(kind) && !!input.canBoard && !!input.available?.(kind);
    if (!ready) return this._reset();
    if (!this.ready) {
      this.ready = true; // 条件がそろったフレーム：ここから数え始める（このフレームの dt は数えない）
      this.t = 0;
      return this._hide();
    }
    this.t += dt;
    if (this.t < HINT_DELAY_SEC) return this._hide();
    const v = input.screen?.(kind) ?? null;
    if (!v || v.behind) return this._hide(); // 画面の外：隠すだけ（数え直さない）
    if (!this.streakShown) {
      this.streakShown = true;
      this.shows++;
    }
    this._show(kind, v, input);
    return true;
  }

  _reset() {
    this.ready = false;
    this.t = 0;
    this.streakShown = false;
    return this._hide();
  }

  /** 乗車した・MAP を離れた（main.js から明示的にも呼べる） */
  dismiss() {
    this._reset();
  }

  _show(kind, v, input) {
    const text = hintText(kind, this.isTouch());
    const el = this.el;
    if (!this.visible || text !== this.text || kind !== this.kind) {
      this.kind = kind;
      this.text = text;
      if (el) {
        el.querySelector('.board-hint__text').textContent = text;
        el.dataset.kind = kind;
        el.hidden = false;
        this._size = null;
      }
      this.visible = true;
    }
    if (!el) return;
    if (!this._size) this._size = { w: el.offsetWidth || 220, h: el.offsetHeight || 34 };
    const vw = input.vw ?? innerWidth;
    const vh = input.vh ?? innerHeight;
    const p = placeHint(v, this._size.w, this._size.h, input.avoid?.() ?? [], vw, vh);
    const X = Math.round(p.x);
    const Y = Math.round(p.y);
    if (X !== this._x || Y !== this._y) {
      this._x = X;
      this._y = Y;
      el.style.transform = `translate3d(${X}px, ${Y}px, 0)`;
    }
    if (p.side !== this.side) {
      this.side = p.side;
      el.dataset.side = p.side;
    }
    // 吹き出しの矢印（車両の方）：横位置はバルーンの中で車両に近い所
    const ax = Math.max(14, Math.min(this._size.w - 14, v.x - X));
    const ay = Math.max(12, Math.min(this._size.h - 12, v.y - Y));
    el.style.setProperty('--ax', `${ax}px`);
    el.style.setProperty('--ay', `${ay}px`);
  }

  _hide() {
    if (this.visible) {
      this.visible = false;
      if (this.el) this.el.hidden = true;
    }
    return false;
  }

  snapshot() {
    return { visible: this.visible, kind: this.kind, text: this.visible ? this.text : null, side: this.side, t: this.t, ready: this.ready, acknowledged: [...this.acknowledged], shows: this.shows };
  }
}

/** 要素を 1 つだけ作る（#app の中。MAP の HUD と同じ dark の意匠） */
export function createBoardingHintElement(parent) {
  const el = document.createElement('div');
  el.className = 'board-hint hud-dark';
  el.id = 'board-hint';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.hidden = true;
  el.innerHTML = '<span class="board-hint__icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8.5 3.5v10.2l-2-1.6a1.6 1.6 0 0 0-2.2 2.3l4.6 5.1c.6.7 1.5 1 2.4 1h4.4a3 3 0 0 0 3-2.6l.8-5.6a2 2 0 0 0-1.7-2.3l-4.8-.7V3.5a1.75 1.75 0 0 0-3.5 0z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg></span><span class="board-hint__text"></span>';
  parent.appendChild(el);
  return el;
}
