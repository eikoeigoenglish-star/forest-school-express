/**
 * portal/portal.js — 【Portal】ホログラムの「調べる」で開く車内エンタメポータル（総合メニュー）
 * ---------------------------------------------------------------------------
 * 画面（view）
 *   menu       … 総合メニュー（config の PORTAL_MENU の順：プロモーションビデオ → DOHENTAI RANKING → 旅人ラジオ → ゲーム）
 *   ranking    … 既存の DOHENTAI Ranking（train.js の .holo-panel をそのまま使う。中身・見た目は変えない。
 *                 ポータルの最前面に出すため、表示中だけ要素をポータルの中へ移し、閉じたら元の場所へ戻す）
 *   radio      … 旅人ラジオの番組一覧（config の RADIO_EPISODES から作る）
 *   game       … ゲーム一覧（config の GAMES から作る。今は COMING SOON）
 *   collection … 【Collection】DIALOGUE COLLECTION：全体・キャラクター別の取得状況（会話 ID 台帳から数える。件数はハードコードしない）
 *   collection-char … 【Collection】キャラクター別の会話一覧（取得済み：時間帯・字幕全文・音声の再生／未取得：時間帯だけ・字幕は伏せる）
 *   time       … 【Collection】TIME SETTINGS（車内・船内の生活時間を設定・実時間に戻す。timecontrol.js）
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
import { RESIDENTS } from '../interior/data/residents.js'; // 【Collection】キャラクターの名前・アイコン（絵文字）
import { hhmm } from '../collection/dialoguecollection.js'; // 【Collection】
import { specialDialoguesDate } from '../collection/specialdialogues.js'; // 【Final:specialDate】限定会話の公開判定の日付（?date= ＞ GSS today）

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
  collection: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 5.5h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H9l-3.6 3v-3H4.5a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M18.5 9.2h1a2 2 0 0 1 2 2v5.3a2 2 0 0 1-2 2h-.8v2.3l-2.9-2.3h-4.1" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M6 9.4h7M6 12h4.6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12.6" r="8.4" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 7.8v5l3.4 2" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><path d="M9.6 2.6h4.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.4" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
  stop: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="currentColor"/></svg>',
  wave: '<svg viewBox="0 0 120 40" aria-hidden="true"><path d="M2 20h10l4-10 5 22 5-28 5 30 5-20 4 10h10l4-6 4 12 4-16 4 18 4-10 4 4h10l4-8 4 14 4-12 4 6h12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const VIEW_TITLES = { menu: '車内エンタメ', ranking: 'DOHENTAI RANKING', radio: '旅人ラジオ', game: 'ゲーム', collection: 'DIALOGUE COLLECTION', 'collection-char': 'DIALOGUE COLLECTION', time: 'TIME SETTINGS' }; // 【Collection】
const VIEW_EN = { menu: 'ONBOARD ENTERTAINMENT', ranking: 'RANKING', radio: 'TRAVELER RADIO', game: 'GAMES', collection: '会話コレクション', 'collection-char': '会話コレクション', time: '車内・船内の時刻' }; // 【Collection】
/** 【Collection】1 つ前の画面（「戻る」・Esc）。書いていない画面は総合メニューへ */
const VIEW_PARENT = { 'collection-char': 'collection', 'collection-special': 'collection' }; // 【Final:special】限定会話の一覧 → コレクション
// 【Final:special】限定会話の一覧の画面（題名は通常の会話の一覧と同じ）
VIEW_TITLES['collection-special'] = 'DIALOGUE COLLECTION';
VIEW_EN['collection-special'] = '会話コレクション';
const SUBVIEWS = new Set(['collection-char', 'collection-special']); // 「戻る」でコレクションへ戻る画面・音声を止めない画面
/** 【Collection】場所の表示名 */
const PLACE = { Room1: 'Room 1', Room2: 'Room 2', Room3: 'Room 3', Room4: 'Room 4', Corridor: 'Corridor', 'View Room': 'View Room', 'Dining & Lounge': 'Dining & Lounge', 'Aft Observation Deck': 'Aft Observation Deck' };

export class HologramPortal {
  /**
   * @param {{ parent?: HTMLElement, doc?: Document, getAudio?: () => object | null, config?: { menu?: object[], promotion?: object, radio?: object[], games?: object[] }, now?: () => Date,
   *   getCollection?: () => object | null, timeControl?: object | null, getVehicle?: () => string | null }} [opts]
   *   【Collection】getCollection … DIALOGUE COLLECTION（collection/dialoguecollection.js）／timeControl … TIME SETTINGS（timecontrol.js）／getVehicle … 今の乗り物（場所の表示）
   */
  constructor(opts = {}) {
    const d = (this.doc = opts.doc ?? document);
    this.getAudio = opts.getAudio ?? (() => null);
    this.getCollection = opts.getCollection ?? (() => null); // 【Collection】
    this.timeControl = opts.timeControl ?? null; // 【Collection】
    this.getVehicle = opts.getVehicle ?? (() => null); // 【Collection】
    this.collChar = null; // 【Collection】一覧を開いているキャラクター
    this.collSpecial = null; // 【Final:special】一覧を開いている限定イベント
    this._tick = null; // 【Collection】時計・再生状態の更新（画面を開いている間だけ）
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
      <!-- 【DemureBreaker】確認ダイアログ（DIALOGUE COLLECTION の取得履歴のリセットなど。キャンセルなら何も変えない） -->
      <div class="pconfirm" data-portal="confirm" hidden>
        <div class="pconfirm__card" role="alertdialog" aria-modal="true" aria-labelledby="pconfirm-title" aria-describedby="pconfirm-body">
          <h3 class="pconfirm__title" id="pconfirm-title" data-confirm="title"></h3>
          <div class="pconfirm__body" id="pconfirm-body" data-confirm="body"></div>
          <div class="pconfirm__acts">
            <button type="button" class="pconfirm__cancel" data-act="confirm-cancel">キャンセル</button>
            <button type="button" class="pconfirm__ok" data-act="confirm-ok" data-confirm="ok"></button>
          </div>
        </div>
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
    this.$confirm = q('[data-portal="confirm"]'); // 【DemureBreaker】
    this._confirmOk = null;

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
    if (this.gameOpen) this.game?.close?.(); // 【DemureBreaker】Warp・降車など：ゲームも閉じる（音を止めて車内の BGM へ）
    this._stopVoice('portal-close'); // 【Collection】コレクションの音声を止める
    this._hideConfirm(); // 【DemureBreaker】開いていた確認は取り消し（何も変えない）
    this._stopTick();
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
    if (this._confirmOk) return this._cancelConfirm(); // 【DemureBreaker】確認ダイアログ → キャンセル
    if (this.modal) return this._closeMedia(true);
    if (this.view !== 'menu') return this._show(VIEW_PARENT[this.view] ?? 'menu'); // 【Collection】キャラクター別の一覧 → コレクション
    this.close();
  }

  /** 総合メニューの項目を選ぶ */
  select(id) {
    if (!this.isOpen) return false;
    if (id === 'promotion') return this.openPromotion();
    if (id === 'ranking' || id === 'radio' || id === 'game' || id === 'collection' || id === 'time') return this._show(id), true; // 【Collection】
    return false;
  }

  _show(view) {
    this._hideConfirm(); // 【DemureBreaker】
    if (this.modal) this._closeMedia();
    if (view !== 'ranking') this._hideRanking();
    if (!SUBVIEWS.has(view)) this._stopVoice('view-change'); // 【Collection】一覧を離れたら音声を止める【Final:special】限定会話の一覧も（旧：view !== 'collection-char'）
    this._stopTick();
    this.view = view;
    this.$root.dataset.view = view;
    this.$title.textContent = VIEW_TITLES[view] ?? '';
    this.$en.textContent = VIEW_EN[view] ?? '';
    const back = this.$frame.querySelector('.portal__bar .portal__back');
    back.hidden = view === 'menu';
    back.querySelector('span').textContent = SUBVIEWS.has(view) ? 'コレクション' : 'メニュー'; // 【Collection】【Final:special】旧：view === 'collection-char'
    back.setAttribute('aria-label', SUBVIEWS.has(view) ? 'DIALOGUE COLLECTION へ戻る' : '総合メニューへ戻る');
    if (view === 'ranking') return this._showRanking();
    this.$frame.hidden = false;
    if (view === 'menu') this._renderMenu();
    else if (view === 'radio') this._renderRadioList();
    else if (view === 'game') this._renderGameList();
    else if (view === 'collection') this._renderCollection(); // 【Collection】
    else if (view === 'collection-char') this._renderCollectionChar();
    else if (view === 'collection-special') this._renderCollectionSpecial(); // 【Final:special】
    else if (view === 'time') this._renderTime();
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
    if (m.id === 'collection') { // 【Collection】取得状況（台帳から数える）
      const c = this.getCollection();
      if (!c) return m.caption;
      const s = c.summary();
      return `取得済み ${s.got} / ${s.total}（${s.rate.toFixed(1)}%）`;
    }
    if (m.id === 'time' && this.timeControl) { // 【Collection】
      const t = this.timeControl.status();
      return t.set ? `時刻設定中：${t.current}` : `実時間（JST ${t.real}）`;
    }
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
          .map((g) => {
            const ok = g.state === 'playable'; // 【DemureBreaker】遊べるゲームはボタンを押せる（旧：すべて disabled・「まもなく遊べます」）
            return `<li><button type="button" class="portal__card${ok ? ' is-game' : ' is-soon'}" data-item="game-play" data-game="${esc(g.id)}" ${ok ? '' : 'disabled aria-disabled="true"'}>
              <span class="portal__cardart">${g.thumbnail ? `<img src="${esc(g.thumbnail)}" alt="" loading="lazy" />` : ICONS.game}</span>
              <span class="portal__cardtext"><b>${esc(g.title)}</b>${g.description ? `<i>${esc(g.description)}</i>` : ''}</span>
              <span class="portal__status${ok ? ' is-on' : ''}">${ok ? `${ICONS.play}遊ぶ` : 'COMING SOON'}</span>
            </button></li>`;
          })
          .join('')}</ul><p class="portal__msg" data-portal="gamemsg" role="status" aria-live="polite"></p>`
      : `<div class="portal__soon"><span class="portal__sooncon">${ICONS.game}</span><b>COMING SOON</b><p>車内で遊べるミニゲームを準備中です。</p></div>`;
  }

  /* ------------------------------------------------------------------ */
  /* 【Collection】DIALOGUE COLLECTION                                    */
  /* ------------------------------------------------------------------ */
  _face(c) {
    const em = RESIDENTS[c]?.emoji;
    return `<span class="coll__face${em ? '' : ' is-rin'}" aria-hidden="true">${em ? esc(em) : 'R'}</span>`;
  }

  _name(c) {
    return c === 'rin' ? 'リンさん' : RESIDENTS[c]?.name ?? c;
  }

  _bar(rate) {
    return `<span class="coll__bar" aria-hidden="true"><i style="width:${Math.min(100, Math.max(0, rate))}%"></i></span>`;
  }

  _renderCollection() {
    const c = this.getCollection();
    if (!c) {
      this.$body.innerHTML = `<div class="portal__soon"><span class="portal__sooncon">${ICONS.collection}</span><b>LOADING</b><p>会話の一覧を読み込めませんでした。再読み込みしてからお試しください。</p></div>`;
      return;
    }
    const s = c.summary();
    this.$body.innerHTML = `<section class="coll" aria-label="会話の取得状況">
      <div class="coll__total" role="group" aria-label="全体の達成状況">
        <p class="coll__cap">全体の達成状況</p>
        <p class="coll__nums" data-coll="total"><b>${s.got}</b><span>/ ${s.total}</span><em>${s.rate.toFixed(1)}%</em></p>
        ${this._bar(s.rate)}
        <p class="coll__lead">キャラクターに話しかけると、その会話が取得済みになります。キャラクターを選ぶと会話の一覧を確認できます。</p>
      </div>
      <ul class="coll__chars" role="list">${s.characters
        .map(
          (p) => `<li><button type="button" class="coll__char" data-item="char" data-char="${esc(p.character)}" aria-label="${esc(this._name(p.character))} ${p.got} / ${p.total} 取得（${p.rate.toFixed(1)}%）">
            ${this._face(p.character)}
            <span class="coll__cname">${esc(this._name(p.character))}</span>
            <span class="coll__cnum"><b>${p.got}</b> / ${p.total}</span>
            <span class="coll__crate">${p.rate.toFixed(1)}%</span>
            ${this._bar(p.rate)}
          </button></li>`,
        )
        .join('')}</ul>
      ${this._specialSection(c)}
      <div class="coll__reset">
        <p class="coll__msg" data-coll="msg" role="status" aria-live="polite"></p>
        <button type="button" class="coll__resetbtn" data-act="coll-reset">取得履歴をリセット</button>
        <small>すべてのキャラクターの取得履歴（列車・船で共通）を消去します。会話の一覧・音声・総数は変わりません。</small>
      </div>
    </section>`;
  }

  /* 【DemureBreaker:begin】ゲームを開く（module を読み込んで openGame。閉じたらゲーム一覧へ戻る）。
   *   ゲームの画面は portal の上に重なる（z-index 38）。開いている間、portal はキー操作を受け取らない（ゲームが受け取る） */
  async openGame(id) {
    const g = gameList(this.config.games, this.now()).find((x) => x.id === id && x.state === 'playable');
    if (!g || this.gameOpen) return false;
    this.gameOpen = id;
    const msg = this.$body.querySelector('[data-portal="gamemsg"]');
    try {
      const mod = await import(g.module);
      if (!this.isOpen) return (this.gameOpen = null), false;
      this.game = mod.openGame({
        getAudio: this.getAudio,
        onExit: () => {
          this.gameOpen = null;
          if (this.isOpen && this.view === 'game') this.$body.querySelector(`[data-game="${id}"]`)?.focus?.({ preventScroll: true });
        },
      });
      this.gameOpens = (this.gameOpens ?? 0) + 1;
      return true;
    } catch (e) {
      this.gameOpen = null;
      console.warn('[portal] ゲームを開けませんでした', e);
      if (msg) msg.textContent = 'ゲームを読み込めませんでした。再読み込みしてからお試しください。';
      return false;
    }
  }

  /* 【DemureBreaker】DIALOGUE COLLECTION の取得履歴のリセット（確認 → OK のときだけ。キャンセルなら何も変えない） */
  _askCollectionReset() {
    const c = this.getCollection();
    if (!c) return;
    const s = c.summary();
    this._openConfirm({
      title: '会話の取得履歴をリセットしますか？',
      body: `<p><b>取得済みのすべてのキャラクター（リンさん・Cさん・Sさん・Hさん・Yさん・Aさん・Dさん・Syさん・Mさん）の会話の取得履歴を消去します。</b></p>
        <p>現在の取得数：${s.got} / ${s.total}（列車・船で共通の履歴）</p>
        <p class="pconfirm__warn">この操作は元に戻せません。</p>
        <p class="pconfirm__note">会話の一覧・セリフ・音声・総会話数、ゲームのハイスコア・音量設定などほかの保存データは変わりません。</p>`,
      okLabel: 'リセットする',
      danger: true,
      onOk: () => {
        const n = c.reset();
        this._stopVoice('collection-reset');
        if (this.view === 'collection') this._renderCollection();
        const msg = this.$body.querySelector('[data-coll="msg"]');
        if (msg) msg.textContent = `取得履歴をリセットしました（${n} 件を消去）。`;
        this.$body.querySelector('[data-act="coll-reset"]')?.focus?.({ preventScroll: true });
      },
    });
  }

  /** 確認ダイアログを開く（本文は呼び出し側の固定の文言。利用者の入力は入れない） */
  _openConfirm({ title, body, okLabel, danger = false, onOk }) {
    this._confirmOk = onOk;
    this._confirmReturn = this.doc.activeElement;
    this.$confirm.querySelector('[data-confirm="title"]').textContent = title;
    this.$confirm.querySelector('[data-confirm="body"]').innerHTML = body;
    const ok = this.$confirm.querySelector('[data-confirm="ok"]');
    ok.textContent = okLabel;
    ok.classList.toggle('is-danger', danger);
    this.$confirm.hidden = false;
    this.$confirm.querySelector('[data-act="confirm-cancel"]').focus({ preventScroll: true }); // 既定はキャンセル（Enter の押し間違いで消さない）
  }

  _hideConfirm() {
    if (!this.$confirm || this.$confirm.hidden) return false;
    this.$confirm.hidden = true;
    this._confirmOk = null;
    return true;
  }

  _cancelConfirm() {
    if (!this._hideConfirm()) return;
    this.confirmCancels = (this.confirmCancels ?? 0) + 1;
    this._confirmReturn?.focus?.({ preventScroll: true });
  }

  _acceptConfirm() {
    const fn = this._confirmOk;
    this._hideConfirm();
    try {
      fn?.();
    } catch (e) {
      console.warn('[portal] 確認後の処理でエラー', e);
    }
  }
  /* 【DemureBreaker:end】 */

  /* 【Final:special】SPECIAL DIALOGUES（限定会話）。通常会話の達成率・取得履歴とは別。公開判定は実時間（this.now()）と台帳の publishAt だけ
   *   公開前：イベント名・会話の数・公開日時だけ（字幕・音声・キャラクターは出さない）／公開後：一覧を開いて字幕を読み、音声を再生できる
   *   【Final:specialDate】「今日」は ?date= ＞ GSS today（無いときだけ端末の時計）。旧：this.now()（端末の時計）だけ */
  _specialView(c = this.getCollection()) {
    const L = c?.special;
    return L && L.events.length ? L.publicView(this._specialWhen()) : null;
  }

  /** 【Final:specialDate】公開判定の「今日」：?date= ＞ GSS today（main.js が渡す暦日）。無いときだけ端末の時計（this.now()） */
  _specialWhen() {
    return { date: specialDialoguesDate(), nowMs: this.now().getTime() };
  }

  _specialSection(c) {
    const list = this._specialView(c);
    if (!list) return '';
    return `<section class="coll__special" aria-label="SPECIAL DIALOGUES（限定会話）" data-coll="special">
        <h3 class="coll__sptitle">SPECIAL DIALOGUES<small>限定会話</small></h3>
        <p class="coll__splead">イベント期間の限定会話は、公開日時（翌日 0:00）を過ぎるといつでも聞けます。通常会話の達成率には含みません。</p>
        <ul class="coll__spevents" role="list">${list
          .map((e) =>
            e.published
              ? `<li><button type="button" class="coll__spevent is-open" data-item="special" data-event="${esc(e.eventId)}" aria-label="${esc(`${e.name}の限定会話 ${e.count} 件を開く`)}">
                  <span class="coll__spname"><b>${esc(e.name)}</b><small>${esc(e.nameEn ?? '')}</small></span>
                  <span class="coll__spmeta">${e.count} 件<em>公開中</em></span></button></li>`
              : `<li><div class="coll__spevent is-locked" data-event="${esc(e.eventId)}" aria-label="${esc(`${e.name}の限定会話（${e.publishLabel} 公開）`)}">
                  <span class="coll__spname">${ICONS.lock}<b>${esc(e.name)}</b></span>
                  <span class="coll__spmeta">${e.count} 件<em>${esc(e.publishLabel)} 公開</em></span></div></li>`,
          )
          .join('')}</ul>
      </section>`;
  }

  openCollectionSpecial(eventId) {
    if (!this.isOpen || !this.getCollection()?.special?.dialoguesFor(eventId, this._specialWhen())) return false;
    this.collSpecial = eventId;
    this._show('collection-special');
    return true;
  }

  _renderCollectionSpecial() {
    const c = this.getCollection();
    const L = c?.special;
    const ev = L?.event(this.collSpecial);
    const list = ev ? L.dialoguesFor(ev.eventId, this._specialWhen()) : null;
    if (!list) return this._show('collection'); // 公開前・台帳なし：一覧へは入れない
    this.$title.textContent = `${ev.name}の限定会話`;
    this.$body.innerHTML = `<section class="coll coll--special" data-special="${esc(ev.eventId)}">
      <p class="coll__splead">${esc(ev.startDate === ev.endDate ? ev.startDate : `${ev.startDate}〜${ev.endDate}`)} の限定会話（列車）。${ev.dialogues.length} 件</p>
      <p class="coll__msg" data-coll="msg" role="status" aria-live="polite"></p>
      <ol class="coll__list" role="list">${list
        .map(
          (d, i) => `<li class="dlg is-got is-special" data-dialogue="${esc(d.id)}">
              <p class="dlg__time"><span class="dlg__no">${String(i + 1).padStart(2, '0')}</span>${this._face(d.character)}<span class="dlg__who">${esc(this._name(d.character))}</span></p>
              <p class="dlg__text">${esc(d.text)}</p>
              <p class="dlg__foot"><button type="button" class="dlg__play" data-act="dlg-play" data-voice="${esc(d.voiceId)}" data-char="${esc(d.character)}" aria-label="音声を再生">${ICONS.play}<span>再生</span></button><small>SPECIAL</small></p>
            </li>`,
        )
        .join('')}</ol>
    </section>`;
    this._startTick(() => this._renderPlayState());
  }

  openCollectionChar(charId) {
    if (!this.isOpen || !this.getCollection()) return false;
    this.collChar = charId;
    this._show('collection-char');
    return true;
  }

  /** 会話の時間帯（今の乗り物の区間。乗っていなければ列車 → 船の順） */
  _spans(d) {
    const v = this.getVehicle() ?? null;
    let us = (d.usages ?? []).filter((u) => u.vehicle === v);
    if (!us.length) us = (d.usages ?? []).filter((u) => u.vehicle === 'train');
    if (!us.length) us = d.usages ?? [];
    return us.map((u) => `${hhmm(u.start)}–${u.end >= 1440 ? '24:00' : hhmm(u.end)}<small>${esc(PLACE[u.location] ?? u.location)}</small>`).join(' ');
  }

  _renderCollectionChar() {
    const c = this.getCollection();
    const id = this.collChar;
    if (!c || !id) return this._show('collection');
    const list = c.registry.forCharacter(id);
    const got = list.filter((d) => c.heardAt(d.id)).length;
    const total = list.length;
    const rate = total ? Math.floor((got / total) * 1000) / 10 : 0;
    this.$title.textContent = `${this._name(id)}の会話`;
    this.$body.innerHTML = `<section class="coll coll--char">
      <div class="coll__head">${this._face(id)}<div><p class="coll__nums"><b>${got}</b><span>/ ${total}</span><em>${rate.toFixed(1)}%</em></p>${this._bar(rate)}</div></div>
      <p class="coll__msg" data-coll="msg" role="status" aria-live="polite"></p>
      <ol class="coll__list" role="list">${list
        .map((d, i) => {
          const at = c.heardAt(d.id);
          const date = at ? new Date(at) : null;
          const ds = date && !Number.isNaN(date.getTime()) ? `${date.getFullYear()}/${String(date.getMonth() + 1).padStart(2, '0')}/${String(date.getDate()).padStart(2, '0')} 取得` : '取得済み';
          return at
            ? `<li class="dlg is-got" data-dialogue="${esc(d.id)}">
                <p class="dlg__time"><span class="dlg__no">${String(i + 1).padStart(2, '0')}</span>${this._spans(d)}</p>
                <p class="dlg__text">${esc(d.text)}</p>
                <p class="dlg__foot"><button type="button" class="dlg__play" data-act="dlg-play" data-voice="${esc(d.voiceId)}" data-char="${esc(id)}" aria-label="音声を再生">${ICONS.play}<span>再生</span></button><small>${ds}</small></p>
              </li>`
            : `<li class="dlg is-locked" data-dialogue="${esc(d.id)}">
                <p class="dlg__time"><span class="dlg__no">${String(i + 1).padStart(2, '0')}</span>${this._spans(d)}</p>
                <p class="dlg__text" aria-label="未取得の会話">${ICONS.lock}<span>？？？　この時間帯に話しかけると取得できます</span></p>
              </li>`;
        })
        .join('')}</ol>
    </section>`;
    this._startTick(() => this._renderPlayState());
  }

  /** コレクションの音声：既存の会話ボイスのチャンネル（同時に 1 本・音量・ON / OFF の設定どおり） */
  _playVoice(voiceId, charId) {
    const sys = this.getAudio();
    const msg = this.$body.querySelector('[data-coll="msg"]');
    const say = (t) => msg && (msg.textContent = t);
    if (!sys?.player || !sys.catalog) return say('音声の準備ができていません。少し待ってからもう一度お試しください。');
    if (!sys.settings?.voiceEnabled) return say('キャラクターボイスが OFF です（歯車の音声設定で ON にできます）。');
    const cur = sys.player.current;
    if (cur?.owner === this && cur.voiceId === voiceId && sys.player.isActive(cur)) {
      sys.player.stop('collection-stop');
      return this._renderPlayState();
    }
    say('');
    sys.player.play(voiceId, { charId, owner: this });
    this._renderPlayState();
  }

  _stopVoice(reason) {
    const p = this.getAudio()?.player;
    if (p && p.current?.owner === this) p.stop(reason);
  }

  _renderPlayState() {
    const p = this.getAudio()?.player;
    const cur = p?.current;
    const playing = cur && cur.owner === this && p.isActive(cur) ? cur.voiceId : null;
    for (const b of this.$body.querySelectorAll('[data-act="dlg-play"]')) {
      const on = b.dataset.voice === playing;
      if (b.classList.contains('is-playing') === on) continue;
      b.classList.toggle('is-playing', on);
      b.innerHTML = on ? `${ICONS.stop}<span>停止</span>` : `${ICONS.play}<span>再生</span>`;
      b.setAttribute('aria-label', on ? '再生を停止' : '音声を再生');
    }
  }

  _startTick(fn, ms = 250) {
    this._stopTick();
    this._tick = setInterval(() => {
      try {
        fn();
      } catch (e) {
        console.warn('[portal] 更新でエラー', e);
      }
    }, ms);
  }

  _stopTick() {
    if (this._tick) clearInterval(this._tick);
    this._tick = null;
  }

  /* ------------------------------------------------------------------ */
  /* 【Collection】TIME SETTINGS                                          */
  /* ------------------------------------------------------------------ */
  _renderTime() {
    const tc = this.timeControl;
    if (!tc) {
      this.$body.innerHTML = '<p class="portal__empty">TIME SETTINGS は使えません</p>';
      return;
    }
    const t = tc.status();
    const [h, m] = t.current.split(':');
    const opts = (n, sel) => Array.from({ length: n }, (_, i) => String(i).padStart(2, '0')).map((v) => `<option value="${v}"${v === sel ? ' selected' : ''}>${v}</option>`).join('');
    this.$body.innerHTML = `<section class="tset" aria-label="車内・船内の時刻">
      <div class="tset__clocks">
        <div class="tset__clock"><small>現在の実時間（JST）</small><b data-tset="real">${t.real}</b></div>
        <div class="tset__clock${t.set ? ' is-set' : ''}" data-tset="curbox"><small>車内・船内の時刻</small><b data-tset="cur">${t.current}</b><span class="tset__badge" data-tset="badge">${t.set ? '時刻設定中' : '実時間'}</span></div>
      </div>
      <div class="tset__pick" role="group" aria-label="設定する時刻">
        <label class="tset__field"><span>時</span><select data-tset="h" aria-label="時（00〜23）">${opts(24, h)}</select></label>
        <span class="tset__colon" aria-hidden="true">:</span>
        <label class="tset__field"><span>分</span><select data-tset="m" aria-label="分（00〜59）">${opts(60, m)}</select></label>
      </div>
      <div class="tset__steps" role="group" aria-label="時刻を少しずつ変える">
        <button type="button" class="pmodal__tool" data-act="time-step" data-step="-60">−1時間</button>
        <button type="button" class="pmodal__tool" data-act="time-step" data-step="-15">−15分</button>
        <button type="button" class="pmodal__tool" data-act="time-step" data-step="-1">−1分</button>
        <button type="button" class="pmodal__tool" data-act="time-step" data-step="1">+1分</button>
        <button type="button" class="pmodal__tool" data-act="time-step" data-step="15">+15分</button>
        <button type="button" class="pmodal__tool" data-act="time-step" data-step="60">+1時間</button>
      </div>
      <div class="tset__acts">
        <button type="button" class="tset__apply" data-act="time-apply" data-item="time-apply">この時刻にする</button>
        <button type="button" class="tset__reset" data-act="time-reset" data-item="time-reset">実時間に戻す</button>
      </div>
      <p class="tset__msg" data-tset="msg" role="status" aria-live="polite"></p>
      <!-- 【TimeLook】空・照明も設定時刻（旧：住人だけ） --><p class="tset__note">キャラクターの居場所・セリフ・睡眠・部屋のロック・イベントと、窓の外の空・照明が、設定した時刻のものになります。設定した時刻は「実時間に戻す」まで進みません。<br>現実の日付・旅の進み具合・DOHENTAI カウンター・会話の取得日時は変わりません。ページを再読み込みすると実時間に戻ります。</p>
    </section>`;
    this._startTick(() => this._renderTimeClocks(), 1000);
  }

  _renderTimeClocks() {
    const tc = this.timeControl;
    if (!tc || this.view !== 'time') return;
    const t = tc.status();
    const q = (k) => this.$body.querySelector(`[data-tset="${k}"]`);
    q('real').textContent = t.real;
    q('cur').textContent = t.current;
    q('badge').textContent = t.set ? '時刻設定中' : '実時間';
    q('curbox').classList.toggle('is-set', t.set);
  }

  _timeStep(step) {
    const h = this.$body.querySelector('[data-tset="h"]');
    const m = this.$body.querySelector('[data-tset="m"]');
    const v = (((Number(h.value) * 60 + Number(m.value) + step) % 1440) + 1440) % 1440;
    h.value = String(Math.floor(v / 60)).padStart(2, '0');
    m.value = String(v % 60).padStart(2, '0');
  }

  _timeApply() {
    const tc = this.timeControl;
    const h = Number(this.$body.querySelector('[data-tset="h"]').value);
    const m = Number(this.$body.querySelector('[data-tset="m"]').value);
    const ok = tc?.set({ hour: h, minute: m });
    this.$body.querySelector('[data-tset="msg"]').textContent = ok ? `車内・船内の時刻を ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')} にしました。` : '時刻を設定できませんでした。';
    this._renderTimeClocks();
  }

  _timeReset() {
    const tc = this.timeControl;
    tc?.reset();
    const t = tc?.status();
    this.$body.querySelector('[data-tset="msg"]').textContent = `実時間（JST ${t?.current ?? ''}）に戻しました。`;
    const [h, m] = (t?.current ?? '00:00').split(':');
    this.$body.querySelector('[data-tset="h"]').value = h;
    this.$body.querySelector('[data-tset="m"]').value = m;
    this._renderTimeClocks();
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
    if (t === this.$confirm) return this._cancelConfirm(); // 【DemureBreaker】確認ダイアログの外 → キャンセル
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
    if (act === 'dlg-play') return this._playVoice(b.dataset.voice, b.dataset.char); // 【Collection】
    if (act === 'coll-reset') return this._askCollectionReset(); // 【DemureBreaker】
    if (act === 'confirm-cancel') return this._cancelConfirm();
    if (act === 'confirm-ok') return this._acceptConfirm();
    if (act === 'time-step') return this._timeStep(Number(b.dataset.step));
    if (act === 'time-apply') return this._timeApply();
    if (act === 'time-reset') return this._timeReset();
    const item = b.dataset.item;
    if (item === 'char') return this.openCollectionChar(b.dataset.char); // 【Collection】
    if (item === 'special') return this.openCollectionSpecial(b.dataset.event); // 【Final:special】
    if (item === 'episode') return this.openEpisode(b.dataset.episode);
    if (item === 'game-play') return this.openGame(b.dataset.game); // 【DemureBreaker】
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
    if (this.gameOpen) return; // 【DemureBreaker】ゲームの画面がキー操作を受け取る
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
    else if (this._confirmOk) { /* 【DemureBreaker】確認ダイアログ中は ↑↓ で一覧を動かさない */ }
    else if (!this.modal && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k) && this.view !== 'ranking' && !(e.target?.tagName === 'SELECT')) this._moveFocus(e); // 【Collection】時刻の選択（select）の ↑↓ はそのまま
    else if (this.modal === 'radio-player' && (e.code === 'Space' || k === ' ') && !(e.target instanceof HTMLButtonElement) && !(e.target instanceof HTMLInputElement)) {
      e.preventDefault();
      this.session?.toggle();
    }
    e.stopImmediatePropagation(); // ゲーム操作へ流さない（既定動作 = ボタン・スライダー・動画の操作は止めない）
  }

  _focusables() {
    const scope = this._confirmOk ? this.$confirm : this.modal ? this._modalEl() : this.view === 'ranking' ? this.$rank : this.$frame; // 【DemureBreaker】確認ダイアログの中だけ
    return [...scope.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), video[controls]')] // 【Collection】select も.filter((el) => !el.closest('[hidden]') && el.offsetParent !== null);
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
    return { isOpen: this.isOpen, view: this.view, modal: this.modal, opens: this.opens, episode: this.episode?.id ?? null, session: this.session?.snapshot() ?? null, rankingShown: !this.$rank.hidden, collChar: this.collChar, confirmOpen: !!this._confirmOk, confirmCancels: this.confirmCancels ?? 0, gameOpen: this.gameOpen ?? null }; // 【Collection】collChar【DemureBreaker】confirm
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
