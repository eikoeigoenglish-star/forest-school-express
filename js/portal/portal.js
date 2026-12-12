/**
 * portal/portal.js — 【Portal】ホログラムの「調べる」で開く車内エンタメポータル（総合メニュー）
 * ---------------------------------------------------------------------------
 * 画面（view）
 *   menu       … 総合メニュー（config の PORTAL_MENU の順：プロモーションビデオ → DOHENTAI RANKING → 旅人ラジオ → ゲーム）
 *   ranking    … 既存の DOHENTAI Ranking（train.js の .holo-panel をそのまま使う。中身・見た目は変えない。
 *                 ポータルの最前面に出すため、表示中だけ要素をポータルの中へ移し、閉じたら元の場所へ戻す）
 *   radio      … 旅人ラジオの番組一覧（config の RADIO_EPISODES から作る）
 *   game       … ゲーム一覧（config の GAMES から作る。今は COMING SOON）
 *   promotion  … 動画プレイヤー（総合メニューの上のモーダル。<video controls>）
 *   radio-player … 音声プレイヤー（番組一覧の上のモーダル。<audio> + 自前の操作）
 * 閉じ方：総合メニューは 右上の ×・Esc・背景のクリック / タップ。下の画面は「戻る」で 1 つ前へ（Esc も 1 つ前へ）。
 *   動画・ラジオのプレイヤーは ×・戻る・Esc で閉じる（総合メニュー / 番組一覧へ）。誤って止めないよう、背景のクリックでは閉じない。
 * 開いている間はゲーム操作（移動・カメラ・E・V など）を止める：keydown を window の capture 段階で受けて下へ流さない
 *   （設定モーダル settingsui.js と同じ方式）。開いた瞬間に blur を送って押しっぱなしのキー・スティックを離した扱いにする。
 *   ポインター操作は全画面の背景が受ける（canvas・HUD へ届かない）。3D の描画・アニメーション・BGM は止めない。
 * 動画・ラジオの再生と BGM / ボイスの排他は mediasession.js（audio.mediaOpen / mediaPlay / mediaClose）。
 */
import { PORTAL_MENU, PROMOTION_VIDEO, RADIO_EPISODES, GAMES, radioList, gameList, formatTime } from './portalconfig.js';
import { MediaSession } from './mediasession.js';

const ICONS = {
  movie: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.8" y="5" width="18.4" height="14" rx="2.6" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M10 9.1v5.8c0 .4.4.6.8.4l4.6-2.9c.3-.2.3-.6 0-.8l-4.6-2.9c-.4-.2-.8 0-.8.4z" fill="currentColor"/></svg>',
  ranking: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20V13M10 20V6M16 20v-9M21 20H3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M10 3.2l.9 1.7 1.9.3-1.4 1.3.3 1.9-1.7-.9-1.7.9.3-1.9-1.4-1.3 1.9-.3z" fill="currentColor"/></svg>',
  radio: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="8" width="18" height="12" rx="2.6" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M6.5 8 16 3.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="15.6" cy="14" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M6.5 12.2h3.2M6.5 15.6h3.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  game: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.2 7.5h9.6a4.6 4.6 0 0 1 4.4 5.9l-.9 3.2a2.6 2.6 0 0 1-4.3 1.2L14 15.9h-4l-2 1.9a2.6 2.6 0 0 1-4.3-1.2l-.9-3.2a4.6 4.6 0 0 1 4.4-5.9z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M8 10.6v3.2M6.4 12.2h3.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="15.6" cy="11.2" r="1.05" fill="currentColor"/><circle cx="17.4" cy="13.2" r="1.05" fill="currentColor"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5.5 8 12l6.5 6.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  close: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.6v12.8c0 .7.8 1.1 1.4.7l9.6-6.4c.5-.3.5-1.1 0-1.4L9.4 4.9C8.8 4.5 8 4.9 8 5.6z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="5" width="4" height="14" rx="1.2" fill="currentColor"/><rect x="13.5" y="5" width="4" height="14" rx="1.2" fill="currentColor"/></svg>',
  replay: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M4 3.8v4.6h4.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  back10: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.6 12a7.4 7.4 0 1 0 2.2-5.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M4.2 3.9v4.4h4.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><text x="12.2" y="15.4" text-anchor="middle" font-size="7.4" font-weight="800" fill="currentColor" font-family="system-ui, sans-serif">10</text></svg>',
  fwd10: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.4 12a7.4 7.4 0 1 1-2.2-5.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M19.8 3.9v4.4h-4.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><text x="11.8" y="15.4" text-anchor="middle" font-size="7.4" font-weight="800" fill="currentColor" font-family="system-ui, sans-serif">10</text></svg>',
  vol: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.2L12 5.6v12.8l-4.8-3.9H4z" fill="currentColor"/><path d="M15.4 9a4.2 4.2 0 0 1 0 6M17.8 6.6a7.6 7.6 0 0 1 0 10.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  mute: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.2L12 5.6v12.8l-4.8-3.9H4z" fill="currentColor"/><path d="M15.5 9.5l5 5M20.5 9.5l-5 5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
  full: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 7.5v-4h4M12.5 3.5h4v4M16.5 12.5v4h-4M7.5 16.5h-4v-4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  wave: '<svg viewBox="0 0 120 40" aria-hidden="true"><path d="M2 20h10l4-10 5 22 5-28 5 30 5-20 4 10h10l4-6 4 12 4-16 4 18 4-10 4 4h10l4-8 4 14 4-12 4 6h12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const VIEW_TITLES = { menu: '車内エンタメ', ranking: 'DOHENTAI RANKING', radio: '旅人ラジオ', game: 'ゲーム' };
const VIEW_EN = { menu: 'ONBOARD ENTERTAINMENT', ranking: 'RANKING', radio: 'TRAVELER RADIO', game: 'GAMES' };

export class HologramPortal {
  /**
   * @param {{ parent?: HTMLElement, doc?: Document, getAudio?: () => object | null, config?: { menu?: object[], promotion?: object, radio?: object[], games?: object[] }, now?: () => Date }} [opts]
   */
  constructor(opts = {}) {
    const d = (this.doc = opts.doc ?? document);
    this.getAudio = opts.getAudio ?? (() => null);
    this.config = { menu: PORTAL_MENU, promotion: PROMOTION_VIDEO, radio: RADIO_EPISODES, games: GAMES, ...(opts.config ?? {}) };
    this.now = opts.now ?? (() => new Date());
    this.isOpen = false;
    this.view = 'menu';
    this.modal = null; // 'promotion' | 'radio-player' | null
    this.session = null; // MediaSession
    this.episode = null;
    this.ranking = null; // { el, show(), hide() }（train.js から）
    this.onClose = null;
    this.opens = 0;
    this._build(opts.parent ?? d.getElementById('app') ?? d.body);
    this._onKeyDown = (e) => this._keydown(e);
    addEventListener('keydown', this._onKeyDown, true);
    this._onFsChange = () => this._renderVideo();
    d.addEventListener('fullscreenchange', this._onFsChange);
  }

  /* ------------------------------------------------------------------ */
  /* DOM                                                                 */
  /* ------------------------------------------------------------------ */
  _build(parent) {
    const d = this.doc;
    const root = (this.$root = d.createElement('div'));
    root.className = 'portal';
    root.id = 'holo-portal';
    root.hidden = true;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'portal-title');
    root.innerHTML = `
      <div class="portal__frame" data-portal="frame">
        <header class="portal__bar">
          <button type="button" class="portal__btn portal__back" data-act="back" aria-label="総合メニューへ戻る">${ICONS.back}<span>メニュー</span></button>
          <div class="portal__heading">
            <p class="portal__brand"><span>FOREST SCHOOL EXPRESS</span><i aria-hidden="true"></i><span data-portal="en">ONBOARD ENTERTAINMENT</span></p>
            <h2 class="portal__title" id="portal-title" data-portal="title">車内エンタメ</h2>
          </div>
          <button type="button" class="portal__btn portal__close" data-act="close" aria-label="閉じる" title="閉じる（Esc）">${ICONS.close}</button>
        </header>
        <div class="portal__body" data-portal="body"></div>
        <p class="portal__foot" data-portal="foot"><span class="only-pc">↑↓←→ で選ぶ・Enter で決定・Esc で閉じる</span><span class="only-touch">項目をタップしてください</span></p>
      </div>
      <div class="portal__rank" data-portal="rank" hidden>
        <div class="portal__rankbar">
          <button type="button" class="portal__btn portal__back" data-act="back" aria-label="総合メニューへ戻る">${ICONS.back}<span>メニュー</span></button>
          <button type="button" class="portal__btn portal__close" data-act="close" aria-label="閉じる" title="閉じる">${ICONS.close}</button>
        </div>
        <div class="portal__rankslot" data-portal="rankslot"></div>
      </div>
      <div class="pmodal pmodal--video" data-portal="promotion" hidden>
        <div class="pmodal__card" role="group" aria-label="プロモーションビデオ">
          <header class="pmodal__head">
            <button type="button" class="portal__btn portal__back" data-act="media-back" aria-label="総合メニューへ戻る">${ICONS.back}<span>メニュー</span></button>
            <div class="pmodal__titles">
              <p class="pmodal__brand" data-video="brand"></p>
              <h3 class="pmodal__title"><span data-video="title"></span><span class="pmodal__dur" data-video="dur"></span></h3>
            </div>
            <button type="button" class="portal__btn portal__close" data-act="media-close" aria-label="動画を閉じる" title="閉じる（Esc）">${ICONS.close}</button>
          </header>
          <div class="pmodal__screen" data-video="screen">
            <video class="pmodal__video" data-video="el" controls playsinline preload="metadata" controlslist="nodownload noremoteplayback" disablepictureinpicture disableremoteplayback></video>
            <button type="button" class="pmodal__bigplay" data-act="video-play" aria-label="再生">${ICONS.play}</button>
          </div>
          <div class="pmodal__tools">
            <span class="pmodal__state" data-video="state">▶ を押すと再生します</span>
            <button type="button" class="pmodal__tool" data-act="video-replay" hidden>${ICONS.replay}<span>もう一度再生</span></button>
            <button type="button" class="pmodal__tool" data-act="video-full">${ICONS.full}<span>全画面</span></button>
          </div>
        </div>
      </div>
      <div class="pmodal pmodal--radio" data-portal="radio-player" hidden>
        <div class="pmodal__card radio" role="group" aria-label="旅人ラジオ プレイヤー">
          <header class="pmodal__head">
            <button type="button" class="portal__btn portal__back" data-act="media-back" aria-label="番組一覧へ戻る">${ICONS.back}<span>番組一覧</span></button>
            <div class="pmodal__titles">
              <p class="pmodal__brand">TRAVELER RADIO</p>
              <h3 class="pmodal__title">旅人ラジオ</h3>
            </div>
            <button type="button" class="portal__btn portal__close" data-act="media-close" aria-label="プレイヤーを閉じる" title="閉じる（Esc）">${ICONS.close}</button>
          </header>
          <div class="radio__top">
            <div class="radio__art" data-radio="art"></div>
            <div class="radio__info">
              <p class="radio__no" data-radio="no"></p>
              <h4 class="radio__title" data-radio="title"></h4>
              <p class="radio__sub" data-radio="sub"></p>
              <p class="radio__desc" data-radio="desc" hidden></p>
            </div>
          </div>
          <div class="radio__seekwrap">
            <input type="range" class="radio__seek" data-radio="seek" min="0" max="1000" step="1" value="0" aria-label="再生位置" />
            <div class="radio__times"><span data-radio="cur">0:00</span><span data-radio="total">--:--</span></div>
          </div>
          <div class="radio__ctrls">
            <button type="button" class="radio__skip" data-act="radio-back10" aria-label="10秒戻る" title="10秒戻る">${ICONS.back10}</button>
            <button type="button" class="radio__play" data-act="radio-toggle" aria-label="再生" title="再生 / 一時停止">${ICONS.play}</button>
            <button type="button" class="radio__skip" data-act="radio-fwd10" aria-label="10秒進む" title="10秒進む">${ICONS.fwd10}</button>
          </div>
          <div class="radio__vol">
            <button type="button" class="radio__mute" data-act="radio-mute" aria-label="ミュート" aria-pressed="false" title="ミュート">${ICONS.vol}</button>
            <input type="range" class="radio__volume" data-radio="volume" min="0" max="100" step="1" value="100" aria-label="音量" />
            <output class="radio__volpct" data-radio="volpct">100%</output>
          </div>
          <div class="radio__end" data-radio="end" hidden>
            <p>最後まで再生しました</p>
            <div>
              <button type="button" class="pmodal__tool" data-act="radio-replay">${ICONS.replay}<span>もう一度</span></button>
              <button type="button" class="pmodal__tool" data-act="media-back">${ICONS.back}<span>番組一覧</span></button>
              <button type="button" class="pmodal__tool" data-act="media-close">${ICONS.close}<span>閉じる</span></button>
            </div>
          </div>
          <audio data-radio="el" preload="metadata"></audio>
        </div>
      </div>`;
    parent.appendChild(root);
    const q = (s) => root.querySelector(s);
    this.$frame = q('[data-portal="frame"]');
    this.$body = q('[data-portal="body"]');
    this.$title = q('[data-portal="title"]');
    this.$en = q('[data-portal="en"]');
    this.$rank = q('[data-portal="rank"]');
    this.$rankSlot = q('[data-portal="rankslot"]');
    this.$promo = q('[data-portal="promotion"]');
    this.$video = q('[data-video="el"]');
    this.$radio = q('[data-portal="radio-player"]');
    this.$audio = q('[data-radio="el"]');
    this.$seek = q('[data-radio="seek"]');
    this.$vol = q('[data-radio="volume"]');

    root.addEventListener('click', (e) => this._click(e));
    // 背景（総合メニュー・一覧の外）：押し始めと離した位置が両方とも背景のときだけ
    root.addEventListener('pointerdown', (e) => (this._downOnBackdrop = this._isBackdrop(e.target)));
    // ラジオの再生位置：ドラッグ中は表示だけ追従しつつ、その位置へ移動（指を離しても同じ位置）
    this.$seek.addEventListener('input', () => {
      if (!this.session) return;
      this._seeking = true;
      const d = this.session.duration;
      if (Number.isFinite(d)) this.session.seek((Number(this.$seek.value) / 1000) * d);
      this._renderRadio();
    });
    this.$seek.addEventListener('change', () => (this._seeking = false));
    this.$seek.addEventListener('pointerup', () => (this._seeking = false));
    this.$vol.addEventListener('input', () => {
      if (!this.session) return;
      this.$audio.volume = Number(this.$vol.value) / 100;
      if (this.$audio.volume > 0 && this.$audio.muted) this.$audio.muted = false;
      this._renderRadio();
    });
  }

  _isBackdrop(t) {
    return t === this.$root || t === this.$rank || t === this.$rankSlot;
  }

  /* ------------------------------------------------------------------ */
  /* 開く・閉じる                                                        */
  /* ------------------------------------------------------------------ */
  /**
   * 総合メニューを開く（train.js の _openHolo から）。
   * @param {{ ranking?: { el: HTMLElement, show: () => void, hide: () => void }, onClose?: () => void }} [opts]
   */
  open(opts = {}) {
    if (this.isOpen) return false;
    this.isOpen = true;
    this.opens++;
    this.ranking = opts.ranking ?? null;
    this.onClose = opts.onClose ?? null;
    dispatchEvent(new Event('blur')); // 押しっぱなしのキー・スティック・ドラッグを離した扱いに
    this.$root.hidden = false;
    this.doc.body.classList.add('is-portal');
    this._show('menu');
    requestAnimationFrame(() => this.$root.classList.add('is-on'));
    return true;
  }

  /** すべて閉じる（再生中の動画・ラジオも止めて BGM を戻す） */
  close() {
    if (!this.isOpen) return false;
    this._closeMedia();
    this._hideRanking();
    this.isOpen = false;
    this.view = 'menu';
    this.$root.classList.remove('is-on');
    this.$root.hidden = true;
    this.doc.body.classList.remove('is-portal');
    const cb = this.onClose;
    this.onClose = null;
    this.ranking = null;
    cb?.();
    this.doc.getElementById('scene')?.focus?.({ preventScroll: true });
    return true;
  }

  /** 1 つ前へ（プレイヤー → 一覧 / 総合メニュー、一覧 → 総合メニュー、総合メニュー → 閉じる） */
  back() {
    if (!this.isOpen) return;
    if (this.modal) return this._closeMedia(true);
    if (this.view !== 'menu') return this._show('menu');
    this.close();
  }

  /** 総合メニューの項目を選ぶ */
  select(id) {
    if (!this.isOpen) return false;
    if (id === 'promotion') return this.openPromotion();
    if (id === 'ranking' || id === 'radio' || id === 'game') return this._show(id), true;
    return false;
  }

  _show(view) {
    if (this.modal) this._closeMedia();
    if (view !== 'ranking') this._hideRanking();
    this.view = view;
    this.$root.dataset.view = view;
    this.$title.textContent = VIEW_TITLES[view] ?? '';
    this.$en.textContent = VIEW_EN[view] ?? '';
    this.$frame.querySelector('.portal__bar .portal__back').hidden = view === 'menu';
    if (view === 'ranking') return this._showRanking();
    this.$frame.hidden = false;
    if (view === 'menu') this._renderMenu();
    else if (view === 'radio') this._renderRadioList();
    else if (view === 'game') this._renderGameList();
    this._focusFirst();
  }

  _focusFirst() {
    const f = (this.modal ? this._modalEl() : this.view === 'ranking' ? this.$rank : this.$body).querySelector('[data-item]:not([disabled]), button:not([disabled]):not([hidden])');
    (f ?? this.$frame.querySelector('.portal__close'))?.focus?.({ preventScroll: true });
  }

  /* ------------------------------------------------------------------ */
  /* 総合メニュー・一覧                                                  */
  /* ------------------------------------------------------------------ */
  _renderMenu() {
    const items = this.config.menu;
    this.$body.innerHTML = `<ul class="portal__menu" role="list">${items
      .map(
        (m) => `<li><button type="button" class="portal__tile" data-item="${esc(m.id)}" data-icon="${esc(m.icon)}">
          <span class="portal__tileno">${esc(m.no)}</span>
          <span class="portal__tileicon">${ICONS[m.icon] ?? ''}</span>
          <span class="portal__tiletext"><b>${esc(m.title)}</b><small>${esc(m.en)}</small><em>${esc(this._menuCaption(m))}</em></span>
          <span class="portal__tilego" aria-hidden="true">›</span>
        </button></li>`,
      )
      .join('')}</ul>`;
  }

  _menuCaption(m) {
    if (m.id === 'radio') {
      const playable = radioList(this.config.radio, this.now()).filter((e) => e.state === 'playable');
      const last = playable[playable.length - 1];
      return last ? `${last.label}「${last.subtitle}」配信中` : m.caption;
    }
    return m.caption;
  }

  _renderRadioList() {
    const list = radioList(this.config.radio, this.now());
    this.$body.innerHTML = `<p class="portal__lead">旅の途中で聴ける番組です。新しい回は順次追加されます。</p>
      <ul class="portal__cards" role="list">${list
        .map((ep) => {
          const ok = ep.state === 'playable';
          return `<li><button type="button" class="portal__card${ok ? '' : ' is-soon'}" data-item="episode" data-episode="${esc(ep.id)}" ${ok ? '' : 'disabled aria-disabled="true"'}>
            <span class="portal__cardart">${ep.thumbnail ? `<img src="${esc(ep.thumbnail)}" alt="" loading="lazy" />` : `<span class="radio__badge"><small>第</small>${esc(ep.episodeNumber)}<small>回</small></span>`}</span>
            <span class="portal__cardtext"><small>${esc(ep.label)}</small><b>${esc(ep.title)}</b><em>${esc(ep.subtitle)}</em>${ep.description ? `<i>${esc(ep.description)}</i>` : ''}</span>
            <span class="portal__status ${ok ? 'is-on' : ''}">${ok ? `${ICONS.play}再生できます` : 'COMING SOON'}</span>
          </button></li>`;
        })
        .join('')}</ul>${list.length ? '' : '<p class="portal__empty">COMING SOON</p>'}`;
  }

  _renderGameList() {
    const list = gameList(this.config.games, this.now());
    this.$body.innerHTML = list.length
      ? `<ul class="portal__cards" role="list">${list
          .map(
            (g) => `<li><button type="button" class="portal__card is-soon" data-item="game" data-game="${esc(g.id)}" disabled aria-disabled="true">
              <span class="portal__cardart">${g.thumbnail ? `<img src="${esc(g.thumbnail)}" alt="" loading="lazy" />` : ICONS.game}</span>
              <span class="portal__cardtext"><b>${esc(g.title)}</b>${g.description ? `<i>${esc(g.description)}</i>` : ''}</span>
              <span class="portal__status">${g.state === 'playable' ? 'まもなく遊べます' : 'COMING SOON'}</span>
            </button></li>`,
          )
          .join('')}</ul>`
      : `<div class="portal__soon"><span class="portal__sooncon">${ICONS.game}</span><b>COMING SOON</b><p>車内で遊べるミニゲームを準備中です。</p></div>`;
  }

  /* ------------------------------------------------------------------ */
  /* DOHENTAI RANKING（既存の .holo-panel をそのまま使う）                */
  /* ------------------------------------------------------------------ */
  _showRanking() {
    this.$frame.hidden = true;
    this.$rank.hidden = false;
    const r = this.ranking;
    if (r?.el) {
      this._rankHome = { parent: r.el.parentNode, next: r.el.nextSibling };
      this.$rankSlot.appendChild(r.el);
      r.show();
    }
    this._focusFirst();
  }

  _hideRanking() {
    if (this.$rank.hidden) return;
    this.$rank.hidden = true;
    const r = this.ranking;
    if (r?.el) {
      r.hide();
      const h = this._rankHome;
      if (h?.parent) h.parent.insertBefore(r.el, h.next && h.next.parentNode === h.parent ? h.next : null);
    }
    this._rankHome = null;
  }

  /* ------------------------------------------------------------------ */
  /* プレイヤー（動画・ラジオ）                                          */
  /* ------------------------------------------------------------------ */
  _modalEl() {
    return this.modal === 'promotion' ? this.$promo : this.modal === 'radio-player' ? this.$radio : null;
  }

  openPromotion() {
    if (!this.isOpen) return false;
    if (this.modal) this._closeMedia();
    const p = this.config.promotion;
    this.modal = 'promotion';
    this.$root.dataset.modal = 'promotion';
    this.$promo.querySelector('[data-video="brand"]').textContent = p.brand;
    this.$promo.querySelector('[data-video="title"]').textContent = p.title;
    this.$promo.querySelector('[data-video="dur"]').textContent = p.durationLabel;
    this.session = new MediaSession({ el: this.$video, kind: 'promotion', src: p.src, audio: this.getAudio(), onChange: () => this._renderVideo() });
    this.$promo.hidden = false;
    this._renderVideo();
    this.$promo.querySelector('[data-act="media-close"]').focus({ preventScroll: true });
    return true;
  }

  openEpisode(id) {
    if (!this.isOpen) return false;
    const ep = radioList(this.config.radio, this.now()).find((e) => e.id === id);
    if (!ep || ep.state !== 'playable') return false;
    if (this.modal) this._closeMedia();
    this.view = 'radio';
    this.modal = 'radio-player';
    this.episode = ep;
    this.$root.dataset.modal = 'radio-player';
    const r = this.$radio;
    r.querySelector('[data-radio="art"]').innerHTML = ep.thumbnail
      ? `<img src="${esc(ep.thumbnail)}" alt="" />`
      : `<span class="radio__onair">ON AIR</span><span class="radio__badge"><small>第</small>${esc(ep.episodeNumber)}<small>回</small></span><span class="radio__wave">${ICONS.wave}</span>`;
    r.querySelector('[data-radio="no"]').textContent = `${ep.label}${ep.publishedAt ? ` ・ ${ep.publishedAt}` : ''}`;
    r.querySelector('[data-radio="title"]').textContent = ep.title;
    r.querySelector('[data-radio="sub"]').textContent = ep.subtitle ?? '';
    const desc = r.querySelector('[data-radio="desc"]');
    desc.textContent = ep.description ?? '';
    desc.hidden = !ep.description;
    this.$audio.volume = 1;
    this.$audio.muted = false;
    this.$vol.value = '100';
    this.$seek.value = '0';
    this._seeking = false;
    this.session = new MediaSession({ el: this.$audio, kind: 'radio', src: ep.audioSrc, audio: this.getAudio(), onChange: () => this._renderRadio() });
    this.$radio.hidden = false;
    this._renderRadio();
    r.querySelector('[data-act="radio-toggle"]').focus({ preventScroll: true });
    return true;
  }

  /** プレイヤーを閉じる：再生停止・後片付け・BGM 再開。toPrev = true なら前の一覧へ（ラジオ → 番組一覧、動画 → 総合メニュー） */
  _closeMedia(toPrev = false) {
    if (!this.modal) return;
    const was = this.modal;
    if (this.doc.fullscreenElement) this.doc.exitFullscreen?.().catch?.(() => {});
    this.session?.close();
    this.session = null;
    this.modal = null;
    this.episode = null;
    delete this.$root.dataset.modal;
    this.$promo.hidden = true;
    this.$radio.hidden = true;
    if (toPrev) {
      if (was === 'radio-player') this._show('radio');
      else this._show('menu');
    }
  }

  /** プレイヤーの ×：総合メニューへ */
  _closeMediaToMenu() {
    if (!this.modal) return;
    this._closeMedia();
    this._show('menu');
  }

  _renderVideo() {
    const s = this.session;
    if (!s || s.kind !== 'promotion') return;
    const v = this.$video;
    const st = this.$promo.querySelector('[data-video="state"]');
    st.textContent = s.ended ? '再生が終わりました。もう一度再生・メニューへ戻る・閉じるを選べます' : !v.paused ? '再生中（BGM は一時停止中）' : s.started ? '一時停止中' : '▶ を押すと再生します';
    this.$promo.querySelector('[data-act="video-replay"]').hidden = !s.ended;
    this.$promo.querySelector('[data-act="video-play"]').hidden = s.started; // 最初の再生までの大きな ▶（以後は <video controls> の操作）
    this.$promo.classList.toggle('is-ended', s.ended);
  }

  _renderRadio() {
    const s = this.session;
    if (!s || s.kind !== 'radio') return;
    const a = this.$audio;
    const d = s.duration;
    const cur = a.currentTime || 0;
    if (!this._seeking) this.$seek.value = String(Number.isFinite(d) && d > 0 ? Math.round((cur / d) * 1000) : 0);
    this.$seek.style.setProperty('--fill', `${Number(this.$seek.value) / 10}%`);
    this.$seek.setAttribute('aria-valuetext', `${formatTime(cur)} / ${formatTime(d)}`);
    this.$radio.querySelector('[data-radio="cur"]').textContent = formatTime(cur);
    this.$radio.querySelector('[data-radio="total"]').textContent = formatTime(d);
    const playing = !a.paused && !a.ended;
    const btn = this.$radio.querySelector('[data-act="radio-toggle"]');
    btn.innerHTML = playing ? ICONS.pause : ICONS.play;
    btn.setAttribute('aria-label', playing ? '一時停止' : '再生');
    btn.classList.toggle('is-playing', playing);
    const vol = Math.round((a.muted ? 0 : a.volume) * 100);
    this.$vol.value = String(a.muted ? Number(this.$vol.value) : Math.round(a.volume * 100));
    this.$vol.style.setProperty('--fill', `${this.$vol.value}%`);
    this.$radio.querySelector('[data-radio="volpct"]').textContent = a.muted ? 'MUTE' : `${vol}%`;
    const mute = this.$radio.querySelector('[data-act="radio-mute"]');
    mute.innerHTML = a.muted || a.volume === 0 ? ICONS.mute : ICONS.vol;
    mute.setAttribute('aria-pressed', String(a.muted));
    this.$radio.querySelector('[data-radio="end"]').hidden = !s.ended;
    this.$radio.classList.toggle('is-ended', s.ended);
    this.$radio.classList.toggle('is-playing', playing);
  }

  /* ------------------------------------------------------------------ */
  /* 入力                                                                */
  /* ------------------------------------------------------------------ */
  _click(e) {
    const t = e.target;
    if (this._isBackdrop(t)) {
      // 総合メニュー：閉じる／一覧・ランキング：1 つ前へ（プレイヤーの背景では閉じない）
      if (this._downOnBackdrop && !this.modal) this.back();
      this._downOnBackdrop = false;
      return;
    }
    this._downOnBackdrop = false;
    const b = t.closest?.('button');
    if (!b || b.disabled || !this.$root.contains(b)) return;
    const act = b.dataset.act;
    if (act === 'close') return this.close();
    if (act === 'back') return this.back();
    if (act === 'media-back') return this._closeMedia(true);
    if (act === 'media-close') return this._closeMediaToMenu();
    if (act === 'video-play') return this.session?.play();
    if (act === 'video-replay') return this.session?.replay();
    if (act === 'video-full') return this.enterFullscreen();
    if (act === 'radio-toggle') return this.session?.toggle();
    if (act === 'radio-back10') return this.session?.skip(-10), this._renderRadio();
    if (act === 'radio-fwd10') return this.session?.skip(10), this._renderRadio();
    if (act === 'radio-replay') return this.session?.replay();
    if (act === 'radio-mute') {
      this.$audio.muted = !this.$audio.muted;
      return this._renderRadio();
    }
    const item = b.dataset.item;
    if (item === 'episode') return this.openEpisode(b.dataset.episode);
    if (item) return this.select(item);
  }

  /** 動画の全画面（iOS Safari は <video> の webkitEnterFullscreen） */
  enterFullscreen() {
    const v = this.$video;
    const box = this.$promo.querySelector('[data-video="screen"]');
    try {
      if (box.requestFullscreen) return box.requestFullscreen().catch(() => v.webkitEnterFullscreen?.());
      if (v.webkitEnterFullscreen) return v.webkitEnterFullscreen();
    } catch (e) {
      console.warn('[portal] 全画面にできませんでした', e);
    }
  }

  _keydown(e) {
    if (!this.isOpen) return;
    const k = e.key;
    if (k === 'Escape' || e.code === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (this.doc.fullscreenElement) return; // 全画面の解除はブラウザに任せる
      this.back();
      return;
    }
    // 既存のランキングの「閉じる（E / Esc）」：E でも総合メニューへ戻る
    if (this.view === 'ranking' && !this.modal && e.code === 'KeyE' && !e.repeat) {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.back();
      return;
    }
    if (k === 'Tab') this._trapTab(e);
    else if (!this.modal && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k) && this.view !== 'ranking') this._moveFocus(e);
    else if (this.modal === 'radio-player' && (e.code === 'Space' || k === ' ') && !(e.target instanceof HTMLButtonElement) && !(e.target instanceof HTMLInputElement)) {
      e.preventDefault();
      this.session?.toggle();
    }
    e.stopImmediatePropagation(); // ゲーム操作へ流さない（既定動作 = ボタン・スライダー・動画の操作は止めない）
  }

  _focusables() {
    const scope = this.modal ? this._modalEl() : this.view === 'ranking' ? this.$rank : this.$frame;
    return [...scope.querySelectorAll('button:not([disabled]), input:not([disabled]), video[controls]')].filter((el) => !el.closest('[hidden]') && el.offsetParent !== null);
  }

  _trapTab(e) {
    const f = this._focusables();
    if (!f.length) return;
    const i = f.indexOf(this.doc.activeElement);
    const next = e.shiftKey ? (i <= 0 ? f.length - 1 : i - 1) : i === -1 || i === f.length - 1 ? 0 : i + 1;
    e.preventDefault();
    f[next].focus();
  }

  _moveFocus(e) {
    const items = [...this.$body.querySelectorAll('[data-item]:not([disabled])')];
    if (!items.length) return;
    const i = items.indexOf(this.doc.activeElement);
    const dir = e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 1;
    e.preventDefault();
    items[i === -1 ? 0 : (i + dir + items.length) % items.length].focus();
  }

  snapshot() {
    return { isOpen: this.isOpen, view: this.view, modal: this.modal, opens: this.opens, episode: this.episode?.id ?? null, session: this.session?.snapshot() ?? null, rankingShown: !this.$rank.hidden };
  }
}

let portal = null;

/** main.js から 1 回 */
export function initPortal(opts) {
  if (!portal) portal = new HologramPortal(opts);
  return portal;
}

/** train.js から（無ければ null：Node のテストなど） */
export function getPortal() {
  return portal;
}
