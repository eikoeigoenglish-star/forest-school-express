/**
 * calendarmode.js — 【Phase 4F-6】calendar special resident mode（暦の特別日：2027-01-01 New Year's Day）
 *   【YearEnd】2026-12-20：年末の限定イベント（12/25 クリスマス・12/31 12:00〜21:00 大晦日・21:00〜24:00 除夜の鐘）を追加
 * ---------------------------------------------------------------------------
 * Journey State（journeystate.js）とは分離した「resident behavior だけ」の calendar override。
 * 日付の特別判定はこのファイル 1 か所に集める（他の file に '2027-01-01' を書かない）。
 *
 *   normal resident state（schedule resolver）
 *     ↓ journey override（Phase 4F-1：deriveJourney().residentMode）
 *     ↓ calendar special override（ここ：resolveResidentModes）
 *   final resident state（journeyresidents.js の mode 'newyear'）
 *
 * New Year's Day mode が有効なのは「date === NEW_YEAR_DAY かつ Journey State === TRAIN_JOURNEY」のときだけ。
 *   ・2026-12-31 / 2027-01-02 は無効（1 月 2 日になった瞬間から通常 schedule）
 *   ・debug で 2027-01-01 に d >= 1358（SHIP_JOURNEY / JOURNEY_COMPLETE。【Omiya】旧 1326）を作っても上書きしない（既存挙動のまま）
 *   ・Journey State・距離・effective distance・景色・Ship button には一切触れない（resident mode だけを差し替える）
 *
 * mode 'newyear'：9 人が列車の自分の部屋（PRELAUNCH_ROOMS = 列車の HOME_ROOMS）に固定・awake（sleeping = false）・
 *   元日専用の固定セリフ。部屋は全員 awake → 正式ルールで Lock しない（Room Lock のロジックは変更しない）。
 *   Corridor へ出ないので walk しない（walk の route / animation は変更しない）。
 *
 * three.js にも DOM にも依存しない（Node の単体テストから読める）。
 */
import { JOURNEY_STATES, PRELAUNCH_ROOMS, normalizeJourneyDate } from './journeystate.js';

/** 元日 special mode の日付（唯一の定義） */
export const NEW_YEAR_DAY = '2027-01-01';

/** calendar mode の名前（journeyStatus の calendarMode） */
export const CALENDAR_MODES = Object.freeze({
  NONE: 'NONE',
  NEW_YEAR_DAY: 'NEW_YEAR_DAY',
  CHRISTMAS: 'CHRISTMAS', // 【YearEnd】2026-12-25 終日
  NEW_YEARS_EVE: 'NEW_YEARS_EVE', // 【YearEnd】2026-12-31（日の単位。12:00 までは出発前のまま、12:00〜は下の 2 つ）
  OMISOKA: 'OMISOKA', // 【YearEnd】2026-12-31 12:00〜21:00
  JOYA: 'JOYA', // 【YearEnd】2026-12-31 21:00〜24:00
  OSOJI: 'OSOJI', // 【Osoji】2026-12-29 終日（大掃除スペシャル）
});

/** 元日 special mode の resident mode（journeyresidents.js の RESIDENT_MODES の 1 つ） */
export const NEW_YEAR_RESIDENT_MODE = 'newyear';

/** 元日の部屋割り（PRELAUNCH_READY・列車の HOME_ROOMS と同じ） */
export const NEW_YEAR_ROOMS = PRELAUNCH_ROOMS;

/**
 * 元日専用セリフ（1 人 1 つ。時間帯で変えない）。テーマ：新年・旅の出発日・FOREST SCHOOL EXPRESS の旅への期待。
 * 通常 schedule の TSV セリフ・PRELAUNCH_DIALOGUE は変更しない。
 */
export const NEW_YEAR_DIALOGUE = Object.freeze({
  rin: 'あけましておめでとうございます。今年もお淑やかな人であり続けたいですね。',
  monkey: 'あけましておめでとう！ 今年も⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️先生にいっぱいくっついて、いっぱい困らせるからね！',
  squirrel: 'あけましておめでとうございます。リン師匠は今年も⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️であり続けると思います。',
  duck: 'あけましておめでとうございます。今年もリン先生の⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️史料が増えそうですね。',
  dog: '書き初めしました。「脱淑入変」です。リン師匠みたいに⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️にならねばですね。',
  cat: 'あけましておめでとう。元日から旅立ちなんて悪くないわね。今年もいい景色と、いいサウナに出会いたいわ。',
  pony: 'あけましておめでとうございます。今年も何か一つ、新しい資格に挑戦したいですね。',
  tiger: 'あけましておめでとうございます。今年は旅先の料理をたくさん覚えて、みんなに作ってみたいです。',
  rabbit: 'あけましておめでとうございます！ 今年もたくさん走って、たくさんお城を見たいです。',
});

/** 'YYYY-MM-DD'（または journeystate の normalizeJourneyDate が読める値）が元日か */
export function isNewYearDay(date) {
  return normalizeJourneyDate(date) === NEW_YEAR_DAY;
}

/**
 * calendar mode（ここが唯一の判定）。
 * @param {{ date: string|null, state: string }} input date = 'YYYY-MM-DD'、state = Journey State
 * @returns {'NONE'|'NEW_YEAR_DAY'}
 */
export function getCalendarMode({ date, state } = {}) {
  if (state === JOURNEY_STATES.TRAIN_JOURNEY && isNewYearDay(date)) return CALENDAR_MODES.NEW_YEAR_DAY;
  if (state === JOURNEY_STATES.PRELAUNCH_READY) { // 【YearEnd】出発前の列車の中の年末イベント（日の単位）
    const t = normalizeJourneyDate(date);
    if (t === CHRISTMAS_DAY) return CALENDAR_MODES.CHRISTMAS;
    if (t === NEW_YEARS_EVE) return CALENDAR_MODES.NEW_YEARS_EVE;
    if (t === OSOJI_DAY) return CALENDAR_MODES.OSOJI; // 【Osoji】
  }
  return CALENDAR_MODES.NONE;
}

/**
 * Journey（deriveJourney の結果）→ calendar override 込みの最終 resident mode。
 *   j.residentMode（Journey State の値）は変更しない。新しい凍結オブジェクトを返す。
 * @param {ReturnType<import('./journeystate.js').deriveJourney>|null} j
 * @returns {{ calendarMode: string, newYearDaySpecial: boolean, residentMode: { train: string, ship: string } }}
 */
export function resolveResidentModes(j) {
  const base = j?.residentMode ?? { train: 'absent', ship: 'absent' };
  const calendarMode = j ? getCalendarMode({ date: j.date, state: j.state }) : CALENDAR_MODES.NONE;
  const special = calendarMode === CALENDAR_MODES.NEW_YEAR_DAY;
  // 【YearEnd】年末のイベント日は、出発前の固定 mode（'prelaunch'）の乗り物だけを差し替える（出発前は船に乗れない：船は 'absent' のまま）
  const yearEnd = calendarMode === CALENDAR_MODES.OSOJI ? OSOJI_RESIDENT_MODE : YEAR_END_RESIDENT_MODE[calendarMode] ?? null; // 【Osoji】
  const swap = (m) => (special && m === 'schedule' ? NEW_YEAR_RESIDENT_MODE : yearEnd && m === 'prelaunch' ? yearEnd : m);
  return Object.freeze({
    calendarMode,
    newYearDaySpecial: special,
    // 元日は住人のいる列車（TRAIN_JOURNEY の 'schedule'）だけを差し替える。船（absent）はそのまま
    residentMode: Object.freeze({
      train: swap(base.train),
      ship: swap(base.ship), // 【YearEnd】（旧：base.ship。船が 'schedule' / 'prelaunch' になる日付は元日・年末に無いので結果は同じ）
    }),
  });
}

/** 元日の住人 state（schedule の state と同じ形。schedule data は書き換えない） */
export function newYearResidentState(vehicle, info) {
  const id = info.id;
  return Object.freeze({
    vehicle,
    residentId: id,
    code: info.code,
    displayName: info.name,
    location: NEW_YEAR_ROOMS[id],
    locked: false,
    sleeping: false,
    dialogue: NEW_YEAR_DIALOGUE[id],
    note: '元日（New Year\'s Day・calendar special override）',
    startMinutes: 0,
    endMinutes: 1440,
    span: '00:00–24:00',
    row: null,
    calendarOverride: CALENDAR_MODES.NEW_YEAR_DAY,
  });
}

/* ---------------------------------------------------------------------- */
/* 【YearEnd】年末の限定イベント（2026-12-20 のご指示）                       */
/* ---------------------------------------------------------------------- */
/**
 * 判定はすべて JST。日付は Journey State と同じ（?date= ＞ GSS の today）、時刻は車内の生活時間（schedule clock = JST。TIME SETTINGS・?time も同じ）。
 * 各境界は開始を含み、終了を含まない。
 *   2026-12-24            出発前（PRELAUNCH_READY）の既存の固定セリフ（12/24 から乗車開始：journeystate.js の boardingDate）
 *   2026-12-25 終日        クリスマス（resident mode 'christmas'）
 *   2026-12-26〜12-31 12:00 出発前の既存の固定セリフ
 *   2026-12-31 12:00〜21:00 大晦日（resident mode 'yearend' の中で分ごとに切り替え）
 *   2026-12-31 21:00〜24:00 除夜の鐘（同上）
 *   2027-01-01            元日（既存）
 * 出発前（PRELAUNCH_READY）は船に乗れない（Ship なし）。船の部屋割り・席も同じ考え方で決めてあるが、使われるのは列車だけ。
 * 料理（ケーキ・年越しそば）と煙は mealprops.js、席は residentplacement.js（どちらも calendarOverride で判定）。
 */
export const CHRISTMAS_DAY = '2026-12-25';
export const NEW_YEARS_EVE = '2026-12-31';

/** イベント（scene = 音声・限定会話台帳の場面名） */
export const YEAR_END_EVENTS = Object.freeze([
  Object.freeze({ mode: CALENDAR_MODES.CHRISTMAS, scene: 'christmas', date: CHRISTMAS_DAY, from: 0, to: 1440, name: 'クリスマス' }),
  Object.freeze({ mode: CALENDAR_MODES.OMISOKA, scene: 'omisoka', date: NEW_YEARS_EVE, from: 720, to: 1260, name: '大晦日' }),
  Object.freeze({ mode: CALENDAR_MODES.JOYA, scene: 'joya', date: NEW_YEARS_EVE, from: 1260, to: 1440, name: '除夜の鐘' }),
]);

/** 日の単位の calendar mode → resident mode（journeyresidents.js の RESIDENT_MODES） */
export const YEAR_END_RESIDENT_MODE = Object.freeze({ [CALENDAR_MODES.CHRISTMAS]: 'christmas', [CALENDAR_MODES.NEW_YEARS_EVE]: 'yearend' });

/**
 * その日・その分のイベント（無ければ null）。境界：from を含み to を含まない。
 *   state を渡したときは出発前（PRELAUNCH_READY）のときだけ（Journey State の外では起きない）
 */
export function yearEndEventAt(date, minutes, state = JOURNEY_STATES.PRELAUNCH_READY) {
  if (state !== JOURNEY_STATES.PRELAUNCH_READY) return null;
  const t = normalizeJourneyDate(date);
  if (!t || !Number.isInteger(minutes)) return null;
  return YEAR_END_EVENTS.find((e) => e.date === t && minutes >= e.from && minutes < e.to) ?? null;
}

/** resident mode と分 → 住人の場面（'prelaunch' | 'christmas' | 'omisoka' | 'joya'） */
export function yearEndSceneFor(mode, minutes) {
  if (mode === 'christmas') return 'christmas';
  if (mode !== 'yearend') return null;
  const e = YEAR_END_EVENTS.find((x) => x.date === NEW_YEARS_EVE && minutes >= x.from && minutes < x.to);
  return e ? e.scene : 'prelaunch'; // 12/31 の 12:00 まで（と不正な分）は出発前の既存の固定セリフ
}

/**
 * 部屋割り（scene → vehicle → 住人 → location）。2026-12-20 のご指示の配置案（12/25 の A だけ 2026-12-21 のご指示で Dining & Lounge へ）。
 *   Room は各自の部屋（列車 HOME_ROOMS・船 HOME_ROOMS と同じ部屋だけ）。公共エリアの席は residentplacement.js の CALENDAR_PLACEMENTS
 */
const R = (o) => Object.freeze(o);
export const YEAR_END_ROOMS = Object.freeze({
  christmas: R({
    // 【YearEnd】2026-12-21 のご指示：A はケーキのそば（Dining & Lounge）へ（旧：cat: 'View Room'）
    train: R({ rin: 'Dining & Lounge', monkey: 'Dining & Lounge', squirrel: 'Dining & Lounge', dog: 'Dining & Lounge', cat: 'Dining & Lounge', pony: 'View Room', rabbit: 'View Room', duck: 'Room2', tiger: 'Room3' }),
    ship: R({ rin: 'Dining & Lounge', monkey: 'Dining & Lounge', squirrel: 'Dining & Lounge', dog: 'Dining & Lounge', cat: 'Dining & Lounge', pony: 'View Room', rabbit: 'View Room', duck: 'Room4', tiger: 'Room4' }),
  }),
  omisoka: R({
    train: R({ rin: 'Dining & Lounge', duck: 'Dining & Lounge', cat: 'Dining & Lounge', tiger: 'Dining & Lounge', monkey: 'View Room', squirrel: 'View Room', rabbit: 'View Room', dog: 'Room2', pony: 'Room3' }),
    ship: R({ rin: 'Dining & Lounge', duck: 'Dining & Lounge', cat: 'Dining & Lounge', tiger: 'Dining & Lounge', monkey: 'View Room', squirrel: 'View Room', rabbit: 'View Room', dog: 'Room3', pony: 'Room4' }),
  }),
  joya: R({
    train: R({ rin: 'View Room', squirrel: 'View Room', duck: 'View Room', monkey: 'Dining & Lounge', cat: 'Dining & Lounge', tiger: 'Dining & Lounge', dog: 'Dining & Lounge', pony: 'Room3', rabbit: 'Room3' }),
    ship: R({ rin: 'View Room', squirrel: 'View Room', duck: 'View Room', monkey: 'Dining & Lounge', cat: 'Dining & Lounge', tiger: 'Dining & Lounge', dog: 'Dining & Lounge', pony: 'Room4', rabbit: 'Room3' }),
  }),
});

/** 限定セリフ（字幕。2026-12-20 のご指示の本文のまま。表記を変えない） */
export const YEAR_END_DIALOGUE = Object.freeze({
  christmas: Object.freeze({
    rin: 'メリークリスマス！ あら、二人でケーキを作ってくれたんですか？ ……ちょ、ちょっと待ってください。なんでケーキから赤い煙が出ているんですか！？',
    monkey: '⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️先生、メリークリスマス！ Sさんと一緒にケーキを作ったよ！ 赤い煙もクリスマスカラーだよ！',
    squirrel: 'リン師匠、私たちからのクリスマスプレゼントです。愛情をたっぷり込めましたので、お残しはダメでちゅよ〜。',
    duck: 'クリスマスケーキから赤い煙が出るとは、なかなか歴史に残りそうなクリスマスですね。リン先生、愛されていますね。',
    dog: 'CパイセンとSパイセン、嬉しそうですね。あんなに愛情のこもったケーキをもらえるリン師匠が羨ましいです。',
    cat: 'あら、素敵なクリスマスケーキね。私ならケーキを食べた後にサウナに入りたいところだけど、リン師匠はまず無事に完食できるかしらね。',
    pony: 'あんなに愛情を込めてケーキを作ってもらえるなんて、リンさんは幸せですね。何を入れたのかは聞かないことにします。',
    tiger: 'ハワイで過ごすクリスマスもいいですけど、こうしてみんなで過ごすクリスマスもいいですね。リンさんのケーキ、すごい色ですね。',
    rabbit: 'CさんとSさん、本当にリンさんのことが大好きなんですね。愛されているリンさん。',
  }),
  omisoka: Object.freeze({
    rin: '今年もお世話になりました。年越しそばまで用意してくれたんですね。ありがとうございます。……あの、緑色の煙は今年のうちに見納めにできませんか？',
    monkey: '年越しそば、おいしいね！ 来年は⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️先生と一緒に岡山に行きたいな！',
    squirrel: '年越しそば、おいしいですね。食べ終わったら今年最後のお散歩です。今年の歩数をもう少し伸ばしておきたいんですよ。',
    duck: 'リン先生、Aさんと一緒に年越しそばを作りました。今年一年の感謝を込めた一杯です。緑の煙は気にしないでくださいね。',
    dog: 'みんなでいただく年越しそばはおいしいですね。明日の書き初めに備えて、半紙と墨も用意しておきましょう。',
    cat: 'リン師匠、特製の年越しそばよ。ドーミーインの夜鳴きそばに負けないくらい、愛情を込めておいたわ。もちろん緑の煙はサービスよ。',
    pony: '年越しそば、おいしいですね。今年受けた資格試験のことを思い出します。来年の受験計画もそろそろ立てないと。',
    tiger: '沖縄では沖縄そばで年を越す方もいますが、リンさんのおそばは無事に年を越せるか心配になりますね。', // 【Soba】2026-12-29 のご指示で台詞と音声を差し替え
    rabbit: '温かい年越しそば、おいしいですね。ニンジンの天ぷらもあったら最高です。今年もたくさんお城を巡れてよかったな。',
  }),
  joya: Object.freeze({
    rin: 'もうすぐ新年ですね。今年一年、皆さんと過ごせて楽しかったです。……えっ？ 除夜の鐘で私のお淑やかさも消すんですか！？ 煩悩と一緒にしないでください！',
    monkey: '除夜の鐘って百八回鳴らすんだよね？ ⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️先生のお淑やかさを消すには、もうちょっと鳴らした方がいいんじゃないかな？',
    squirrel: '除夜の鐘で百八の煩悩を打ち消すそうですね。ついでにリン師匠のお淑やかさも打ち消して、清々しい新年を迎えたいですね。',
    duck: '今年最後のお願いですね。除夜の鐘とともにリン先生のお淑やかさが滅却されますように。来年の歴史に期待しています。',
    dog: 'SパイセンとHさんのお話を聞いて、明日の書き初めに何を書くか決まりました。リン師匠、楽しみにしていてくださいね。',
    cat: '大晦日の夜更かしなら得意よ。サウナで煩悩を洗い流す年越しもいいわね。リン師匠のお淑やかさは鐘の方にお任せするわ。',
    pony: '今年の勉強はこれでおしまいです。来年も皆さんと切磋琢磨できたら嬉しいですね。リンさんには淑女検定も受けていただきたいですけど。',
    tiger: '日本が新年を迎えても、ハワイではまだ大晦日なんですよね。年越しの瞬間を二度楽しめるのは、なんだか得した気分です。',
    rabbit: '夜更かしはちょっと苦手ですけど、今日は皆さんと年を越したいですね。来年もたくさんお城を巡れますように。',
  }),
});

const SCENE_EVENT = Object.fromEntries(YEAR_END_EVENTS.map((e) => [e.scene, e]));

/** 年末イベントの住人 state（schedule の state と同じ形。schedule data は書き換えない）。awake・Lock なし・walk なし */
export function yearEndResidentState(scene, vehicle, info) {
  const e = SCENE_EVENT[scene];
  const id = info.id;
  const location = YEAR_END_ROOMS[scene]?.[vehicle]?.[id];
  if (!e || !location) return null;
  const hm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  return Object.freeze({
    vehicle,
    residentId: id,
    code: info.code,
    displayName: info.name,
    location,
    locked: false,
    sleeping: false,
    dialogue: YEAR_END_DIALOGUE[scene][id],
    note: `${e.name}（${e.date} ${hm(e.from)}–${hm(e.to)}・calendar special override）`,
    startMinutes: e.from,
    endMinutes: e.to,
    span: `${hm(e.from)}–${hm(e.to)}`,
    row: null,
    calendarOverride: e.mode,
    yearEndScene: scene,
  });
}

/* ---------------------------------------------------------------------- */
/* 【Osoji】大掃除スペシャル（2026-12-27 のご依頼）                          */
/* ---------------------------------------------------------------------- */
/** 2026-12-29 の終日（JST・出発前）。年末の 3 イベント（YEAR_END_*）とは別に持ち、列車だけ（出発前は船に乗れない） */
export const OSOJI_DAY = '2026-12-29';
export const OSOJI_RESIDENT_MODE = 'osoji';
export const OSOJI_EVENT = Object.freeze({ mode: CALENDAR_MODES.OSOJI, scene: 'osoji', date: OSOJI_DAY, from: 0, to: 1440, name: '大掃除' });
/** 部屋割り（列車）。公共エリアと Room 1 の席は residentplacement.js の CALENDAR_PLACEMENTS */
export const OSOJI_ROOMS = Object.freeze({
  train: Object.freeze({ rin: 'Room1', monkey: 'View Room', squirrel: 'Room1', duck: 'Room2', dog: 'Room1', cat: 'View Room', pony: 'Corridor', tiger: 'Room3', rabbit: 'Room1' }),
});
/** 限定セリフ（ご依頼の本文のまま） */
export const OSOJI_DIALOGUE = Object.freeze({
  rin: '勝手に人のパソコンをいじらないでください！ やましいものなんてありませんから！',
  monkey: '大掃除疲れたよ〜。もうバナナ食べる〜。Aさんもバナナ食べる？',
  squirrel: 'リン師匠のお淑やかさも、今年のうちに綺麗さっぱり取り除いておきたいですね。',
  duck: '本を整理していたら、読み返したくなってしまいました。これではなかなか掃除が進みませんね。',
  dog: 'リン師匠のお部屋から何かすごいものが見つかりそうですね。Mさん、何か発見したら私にも教えてくださいね。',
  cat: 'Cさん、バナナありがと、疲れにしみるわ〜。掃除が終わったらサウナに入りたいわね。一年分の疲れも洗い流したいわ。',
  pony: '掃除もいい運動になりますね。今日はいつもより体を動かせそうです。',
  tiger: 'ハワイでは年末を暖かく過ごせるのにね。掃除が終わったらハワイの写真でも眺めようかな。',
  rabbit: 'リンさんのパソコンも大掃除しておきますね。やましいファイルがないか、念入りに確認しなくちゃ。',
});

export function osojiResidentState(vehicle, info) {
  const id = info.id;
  const location = OSOJI_ROOMS[vehicle]?.[id];
  if (!location) return null;
  return Object.freeze({
    vehicle,
    residentId: id,
    code: info.code,
    displayName: info.name,
    location,
    locked: false,
    sleeping: false,
    dialogue: OSOJI_DIALOGUE[id],
    note: `大掃除（${OSOJI_DAY} 00:00–24:00・calendar special override）`,
    startMinutes: 0,
    endMinutes: 1440,
    span: '00:00–24:00',
    row: null,
    calendarOverride: CALENDAR_MODES.OSOJI,
  });
}
