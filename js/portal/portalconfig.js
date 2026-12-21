/**
 * portal/portalconfig.js — 【Portal】ホログラムの車内エンタメポータル（総合メニュー）の中身の config
 * ---------------------------------------------------------------------------
 * 番組・ゲーム・メニューの項目はここに書く（HTML に個別に書かない）。配列へ 1 件足すだけで一覧に出る。
 *
 *   PORTAL_MENU     … 総合メニューの項目（順番どおりに表示：プロモーションビデオ → DOHENTAI RANKING → 旅人ラジオ → DIALOGUE COLLECTION → ゲーム → TIME SETTINGS）【Collection】
 *   PROMOTION_VIDEO … プロモーションビデオ（MP4 は添付のバイト列そのまま）
 *   RADIO_EPISODES  … 旅人ラジオの番組（第 2 回以降はここへ 1 件ずつ足す）
 *     id             … 一意の id（'episode-002' など）
 *     episodeNumber  … 第○回
 *     title          … 番組名（表示：旅人ラジオ 第1回）
 *     subtitle       … サブタイトル（築地 など）
 *     description    … 説明文（空なら出さない）
 *     audioSrc       … 音源（index.html からの相対パス。null なら Coming Soon）
 *     thumbnail      … サムネイル画像（null なら番号入りの既定の絵）
 *     enabled        … false なら Coming Soon（一覧には出す・再生できない）
 *     unlockCondition… null なら常に再生できる。{ type: 'date', from: 'YYYY-MM-DD' } ならその日から（それまでは Coming Soon）
 *     publishedAt    … 公開日（'YYYY-MM-DD'。表示用・将来用。未来の日付なら Coming Soon）
 *   GAMES           … ゲーム（今回は本体なし。足すと一覧に出る。module が無い・enabled: false なら Coming Soon）
 *     id / title / description / thumbnail / enabled / module（将来の import 先）/ unlockCondition
 * three.js にも DOM にも依存しない（Node の単体テストから読める）。
 */
export const PORTAL_MENU = Object.freeze([
  Object.freeze({ id: 'promotion', no: '01', title: 'プロモーションビデオ', en: 'PROMOTION MOVIE', caption: 'FOREST SCHOOL EXPRESS の CM（0:39）', icon: 'movie' }),
  Object.freeze({ id: 'ranking', no: '02', title: 'DOHENTAI RANKING', en: 'RANKING', caption: 'リンさんへの「ド変態」カウンター', icon: 'ranking' }),
  Object.freeze({ id: 'radio', no: '03', title: '旅人ラジオ', en: 'TRAVELER RADIO', caption: '旅の途中で聴く番組', icon: 'radio' }),
  // 【Collection】旅人ラジオとゲームの間に DIALOGUE COLLECTION、最後に TIME SETTINGS（旧：ゲームは '04'・項目は 4 つ）
  Object.freeze({ id: 'collection', no: '04', title: 'DIALOGUE COLLECTION', en: 'DIALOGUE COLLECTION', caption: '聞いた会話を集める', icon: 'collection' }),
  Object.freeze({ id: 'game', no: '05', title: 'ゲーム', en: 'GAMES', caption: 'DEMURE BREAKER', icon: 'game' }), // 【DemureBreaker】旧 caption：'COMING SOON'
  Object.freeze({ id: 'time', no: '06', title: 'TIME SETTINGS', en: 'TIME SETTINGS', caption: '車内・船内の時刻を設定', icon: 'clock' }),
]);

export const PROMOTION_VIDEO = Object.freeze({
  id: 'forest-school-express-cm',
  brand: 'FOREST SCHOOL EXPRESS',
  title: 'PROMOTION MOVIE',
  src: './media/promotion/forest-school-express-cm.mp4',
  durationLabel: '0:39',
});

export const RADIO_EPISODES = Object.freeze([
  Object.freeze({
    id: 'episode-001',
    episodeNumber: 1,
    title: '旅人ラジオ 第1回',
    subtitle: '築地',
    description: '',
    audioSrc: './media/radio/episode-001-tsukiji.m4a', // 【Radio3】2026-12-22 再収録版に差し替え（同じファイル名・同じ id）
    thumbnail: null,
    enabled: true,
    unlockCondition: null,
    publishedAt: null,
  }),
  // 【Radio3】2026-12-22：第2回・第3回を追加（説明文は音声の内容を確かめられないので空のまま）
  Object.freeze({
    id: 'episode-002',
    episodeNumber: 2,
    title: '旅人ラジオ 第2回',
    subtitle: '皇居',
    description: '',
    audioSrc: './media/radio/episode-002-imperial-house.m4a',
    thumbnail: null,
    enabled: true,
    unlockCondition: null,
    publishedAt: null,
  }),
  Object.freeze({
    id: 'episode-003',
    episodeNumber: 3,
    title: '旅人ラジオ 第3回',
    subtitle: '浅草・スカイツリー',
    description: '',
    audioSrc: './media/radio/episode-003-asakusa.m4a',
    thumbnail: null,
    enabled: true,
    unlockCondition: null,
    publishedAt: null,
  }),
]);

// 【DemureBreaker】1 本目のゲーム（module は portal.js からの相対パス。openGame(opts) を持つ）
export const GAMES = Object.freeze([
  Object.freeze({
    id: 'demure-breaker',
    title: 'DEMURE BREAKER',
    description: '敵カードを選んで四択クイズで撃破する、100 秒のクイズバトル（ステージ：日本地理）',
    thumbnail: 'media/games/demure-breaker/img/kaijin-demure.webp',
    enabled: true,
    module: '../games/demurebreaker/ui.js',
    unlockCondition: null,
  }),
]);

const ymd = (d) => {
  const t = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(t.getTime())) return null;
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
};

/** unlockCondition を満たすか（null = 常に）。知らない種類の条件は満たさない（Coming Soon） */
export function isUnlocked(cond, now = new Date()) {
  if (!cond) return true;
  if (cond.type === 'date') {
    const today = ymd(now);
    return !!today && typeof cond.from === 'string' && today >= cond.from;
  }
  return false;
}

/** 番組の状態：'playable'（再生できる）| 'coming-soon' */
export function episodeState(ep, now = new Date()) {
  if (!ep || ep.enabled === false || !ep.audioSrc) return 'coming-soon';
  if (ep.publishedAt && (ymd(now) ?? '') < ep.publishedAt) return 'coming-soon';
  return isUnlocked(ep.unlockCondition, now) ? 'playable' : 'coming-soon';
}

/** 一覧に出す番組（第○回の昇順）と状態 */
export function radioList(episodes = RADIO_EPISODES, now = new Date()) {
  return [...episodes]
    .filter((e) => e && e.id)
    .sort((a, b) => (a.episodeNumber ?? 0) - (b.episodeNumber ?? 0))
    .map((e) => ({ ...e, state: episodeState(e, now), label: `第${e.episodeNumber}回` }));
}

/** ゲームの状態：module があり enabled で unlockCondition を満たせば 'playable'、それ以外は 'coming-soon' */
export function gameState(g, now = new Date()) {
  if (!g || g.enabled === false || !g.module) return 'coming-soon';
  return isUnlocked(g.unlockCondition, now) ? 'playable' : 'coming-soon';
}

export function gameList(games = GAMES, now = new Date()) {
  return games.filter((g) => g && g.id).map((g) => ({ ...g, state: gameState(g, now) }));
}

/** 秒 → m:ss（1 時間以上は h:mm:ss）。不明（NaN・Infinity）は '--:--' */
export function formatTime(sec) {
  if (typeof sec !== 'number' || !Number.isFinite(sec) || sec < 0) return '--:--';
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}
