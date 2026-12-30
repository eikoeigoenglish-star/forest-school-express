/**
 * mealprops.js — 【Phase 4F-7】Meal Props の判定（meal type resolver）と固定 meal slot のデータ
 * ---------------------------------------------------------------------------
 * 「いま、この住人の前に、どの料理を出すか」を 1 か所で決める。3D（three.js）・DOM には依存しない。
 *
 *   resident state（schedule の行：location・note・dialogue・時刻）
 *     + resident mode（journeyresidents.js：schedule / absent / prelaunch / newyear）
 *       ↓ resolveMealType()   … MEAL_RULES（データの表）を上から順に照合。最初に当たった meal type
 *       ↓ resolveMealSlot()   … 住人がいま座っている placement slot（residentplacement.js）→ 固定 meal slot（MEAL_SLOTS）
 *   { slotKey → { type, residentId } }   … interior/mealvisual.js がその slot の料理だけを表示する
 *
 * 表示する条件（すべて満たすとき）：
 *   ・resident mode が 'schedule'（PRELAUNCH_EMPTY / PRELAUNCH_READY・元日 'newyear'・無人 'absent' は出さない）
 *   ・location が MEAL_LOCATIONS（Dining & Lounge / View Room / Aft Observation Deck）。私室（Room1〜4）は対象外
 *   ・住人が awake（sleeping の行は料理を出さない）
 *   ・MEAL_RULES のどれかに当たる（＝その行が食事の場面）
 *
 * 食事かどうかは schedule TSV の「備考」（note：朝食・昼食・夕食・バナナ・赤い煙・緑の煙）で決める。
 * セリフ（dialogue）と備考は同じ行なので、出る料理とその時のセリフの文脈が一致する（unit test で確認）。
 * schedule data・resolver・placement は変更しない（読むだけ）。
 *
 * 将来の拡張（ドングリ・ニンジン・個別メニュー）は MEAL_RULES に 1 行足し、mealvisual.js に形を 1 つ足すだけ。
 */
import { resolvePlacement, facingPlacement } from './interior/residentplacement.js';
import { CALENDAR_MODES as CM } from './calendarmode.js'; // 【YearEnd】年末の限定イベントの名前（calendarOverride）
import { LOUNGE_BAY } from './interior/layout.js'; // 【Phase A】列車 Dining & Lounge の延長（家具・席と同じだけ slot も平行移動）

/** meal type（mealvisual.js の形と 1 対 1） */
export const MEAL_TYPES = Object.freeze(['breakfast', 'lunch', 'dinner', 'banana', 'mystery_red', 'mystery_green', 'mystery_purple_curry', 'mystery_green_smoothie', 'xmas_cake', 'toshikoshi_soba_green', 'toshikoshi_soba']); // 【FullVoiceV5】紫の煙のカレーライス・緑の煙のスムージー。【YearEnd】赤い煙のクリスマスケーキ・緑の煙の年越しそば・湯気の年越しそば

/** 煙の色（料理の子として出す演出）。煙の無い meal type は無い（null） */
export const MEAL_SMOKE = Object.freeze({ mystery_red: 'red', mystery_green: 'green', mystery_purple_curry: 'purple', mystery_green_smoothie: 'blue', xmas_cake: 'red', toshikoshi_soba_green: 'green', toshikoshi_soba: 'steam' }); // 【YearEnd】ケーキ = 赤・リンさんのそば = 緑・ほかの人のそば = 普通の湯気 // 【FullVoiceV5】紫。【UATFix】20:30 のスムージーの煙は青（旧：'green'。グラス・中身・meal type 名は変えない）

/** meal prop を出してよい場所（schedule location） */
export const MEAL_LOCATIONS = Object.freeze(['Dining & Lounge', 'View Room', 'Aft Observation Deck']);

/** 時間帯（備考に種類の書かれていない「食事」の行のための既定値。開始時刻で決める） */
export function mealTimeBand(minutes) {
  if (!Number.isFinite(minutes)) return null;
  const m = ((minutes % 1440) + 1440) % 1440;
  if (m >= 300 && m < 600) return 'breakfast'; // 05:00–10:00
  if (m >= 600 && m < 960) return 'lunch'; // 10:00–16:00
  return 'dinner';
}

/**
 * meal type の規則（上から順に照合。最初に当たった行の type）。
 *   resident … その住人だけ（省略 = 全員）
 *   note     … 備考に含まれる語（正規表現）
 *   type     … meal type。'timeBand' なら mealTimeBand(state.startMinutes)
 * 怪しい料理（赤・緑の煙）は「すすめられる側」のリンさんの前にだけ出す。すすめる側（C・S / H）は同じ行の昼食・夕食。
 */
export const MEAL_RULES = Object.freeze([
  // 【FullVoiceV5】煙の出る料理のイベント（どれもすすめられる側のリンさんの前にだけ。v5 の行の開始時刻で決める）
  //   12:00–13:00 赤（12:30「Cさん・Sさんの後」の行も同じイベント）／15:00–15:30 紫のカレーライス／18:00–19:00 緑の料理／20:30–21:00 緑のスムージー
  //   18 時台の緑の料理と 20:30 の緑のスムージーは別のイベント（別の形・別の行。同じ行に 2 つは当たらない）
  Object.freeze({ type: 'mystery_green_smoothie', resident: 'rin', note: /スムージー/, from: 1230, to: 1260 }),
  Object.freeze({ type: 'mystery_purple_curry', resident: 'rin', note: /紫の煙|カレー/, from: 900, to: 930 }),
  Object.freeze({ type: 'mystery_red', resident: 'rin', note: /Cさん・Sさんの後/, from: 720, to: 780 }), // 12:30–13:00「何であの子たちは…」の行（赤い煙の料理の続き）
  Object.freeze({ type: 'mystery_red', resident: 'rin', note: /赤い煙/ }),
  Object.freeze({ type: 'mystery_green', resident: 'rin', note: /緑の煙/ }),
  Object.freeze({ type: 'banana', note: /バナナ/ }),
  Object.freeze({ type: 'breakfast', note: /朝食/ }),
  Object.freeze({ type: 'lunch', note: /昼食/ }),
  Object.freeze({ type: 'dinner', note: /夕食/ }),
  Object.freeze({ type: 'timeBand', note: /食事/ }), // 種類の書かれていない食事（いまの schedule には無い。将来用）
]);

/**
 * 【YearEnd】年末の限定イベントの料理（calendarOverride → 住人 → meal type）。公共エリアの席（residentplacement.js CALENDAR_PLACEMENTS）の前に出す
 *   クリスマス：リンさんの前に赤い煙のクリスマスケーキ（C・S からのプレゼント）
 *   大晦日   ：リンさんの前に緑の煙の年越しそば（H・A からのプレゼント）。一緒にテーブルを囲む H・A のそばは普通の湯気
 *            （Sy の席は丸テーブルの横の通路の床で、料理を置ける面が無いので出さない。船も同じ顔ぶれにそろえる）
 *   除夜の鐘・元日：料理なし
 */
export const CALENDAR_MEALS = Object.freeze({
  [CM.CHRISTMAS]: Object.freeze({ rin: 'xmas_cake' }),
  [CM.OSOJI]: Object.freeze({ monkey: 'banana' }), // 【Osoji】C と A の間の皿とバナナ 3 本の房（2026-12-27 のご指示：手には持たせない）
  [CM.OMISOKA]: Object.freeze({ rin: 'toshikoshi_soba_green', duck: 'toshikoshi_soba', cat: 'toshikoshi_soba' }),
});

/** 【Soba2】2026-12-29 のご指示：列車の大晦日は残りの 6 人も普通の湯気のそば（船は出発前に乗れないので従来のまま） */
const OMISOKA_TRAIN_MORE = Object.freeze(['monkey', 'squirrel', 'rabbit', 'dog', 'pony', 'tiger']);

/**
 * meal type resolver。食事を出さないときは null。
 * @param {object|null} state resident state（resolver / journey override の state と同じ形）
 * @param {{ mode?: string }} [ctx] mode = その乗り物の resident mode（省略 = 'schedule'）
 */
export function resolveMealType(state, { mode = 'schedule', vehicle = 'train' } = {}) {
  if (!state) return null;
  if (state.calendarOverride) { // 【YearEnd】年末の限定イベント：その場面の料理の表（CALENDAR_MEALS）だけ。元日は料理なし（表に無い）
    const more = state.calendarOverride === CM.OMISOKA && vehicle === 'train' && OMISOKA_TRAIN_MORE.includes(state.residentId); // 【Soba2】
    const room = more && (state.location === 'Room2' || state.location === 'Room3'); // Y・D の私室にも年越しそば
    if ((!MEAL_LOCATIONS.includes(state.location) && !room) || state.sleeping) return null;
    return more ? 'toshikoshi_soba' : CALENDAR_MEALS[state.calendarOverride]?.[state.residentId] ?? null;
  }
  if (mode !== 'schedule') return null;
  if (!MEAL_LOCATIONS.includes(state.location)) return null;
  if (state.sleeping) return null;
  const note = state.note ?? '';
  for (const r of MEAL_RULES) {
    if (r.resident && r.resident !== state.residentId) continue;
    if (r.from !== undefined && !(state.startMinutes >= r.from && state.startMinutes < r.to)) continue; // 【FullVoiceV5】時間帯つきの規則
    if (!r.note.test(note)) continue;
    return r.type === 'timeBand' ? mealTimeBand(state.startMinutes) : r.type;
  }
  return null;
}

/* ---------------------------------------------------------------------- */
/* 固定 meal slot                                                           */
/* ---------------------------------------------------------------------- */
/**
 * vehicle → location → placement slot 名 → 料理を置く点 { x, y, z, yaw }（y = 置く面の高さ）。
 * 住人の手には持たせない。住人の座る slot（residentplacement.js の placement.slot）ごとに、
 * 既存の家具（卓・小卓・座面・床）の上の 1 点を決めておき、その slot の住人が食事中のときだけ表示する。
 * 同じ placement slot を時間帯で共有する住人（列車 lounge-3 の C・H など）は同じ meal slot を使う。
 *   列車 Dining & Lounge … 丸テーブル（20.3 + BAY, 2.15・天板 0.60）・窓辺の小卓（17.95 + BAY, 0.85・0.55）・大テーブル（天板 0.76。既存の皿の上）・床
 *                          【Phase A】ラウンジの延長で家具が +LOUNGE_BAY（3.6 m）平行移動したので、slot も x だけ +LOUNGE_BAY
 *   列車 View Room       … ソファーの座面（0.49。C の隣）
 *   船 Dining & Lounge   … コーヒーテーブル（11.95, 6.35・天板 0.46）・食卓 table4（8.3, 2.05・0.76。既存の皿の上）・床
 *   船 View Room         … ソファーの座面（0.49）
 *   船 Aft Observation Deck … いまの schedule に食事の場面は無い（slot なし。足すときはここへ）
 */
const S = (x, y, z, yaw = 0) => Object.freeze({ x, y, z, yaw });
const PLATE = 0.777; // 大テーブル・食卓：既存の白い皿の上面
export const MEAL_SLOTS = Object.freeze({
  train: Object.freeze({
    'Dining & Lounge': Object.freeze({
      'lounge-4': S(20.3 + LOUNGE_BAY, 0.6, 2.4, 0), // リンさん（丸テーブルのリンさん側）
      'lounge-3': S(20.3 + LOUNGE_BAY, 0.6, 1.9, Math.PI), // C・H（丸テーブルの向かい側）
      'floor-roundtable': S(19.72 + LOUNGE_BAY, 0, 2.15, -Math.PI / 2), // S（丸テーブルの横の床。S の正面）
      'lounge-2': S(18.08 + LOUNGE_BAY, 0.55, 0.99, Math.PI / 2), // Y（窓辺の小卓）
      'lounge-1': S(17.82 + LOUNGE_BAY, 0.55, 0.99, -Math.PI / 2), // 【UX】M（窓辺の小卓の先頭側。食卓の左舷の椅子を撤去したため）
      'dining-s1': S(12.35 + LOUNGE_BAY, PLATE, 1.62, Math.PI), // A
      'dining-s2': S(13.4 + LOUNGE_BAY, PLATE, 1.62, Math.PI), // Sy
      'floor-mid': S(15.15 + LOUNGE_BAY, 0, 2.4, Math.PI / 2), // D（伏せた仔馬の頭の前の床）
    }),
    Room2: Object.freeze({ 'soba-dog': S(1.72, 0.49, 0.92, -Math.PI / 2) }), // 【Soba2】Y の隣の座面
    Room3: Object.freeze({ 'soba-pony': S(3.12, 0, 1.95, -Math.PI / 2) }), // 【Soba2】D の隣の床
    'View Room': Object.freeze({
      'sofa-2': S(-10.64, 0.49, 1.62, Math.PI / 2), // C のバナナ（ソファーの隣の座面）
      'sofa-2-share': S(-10.64, 0.49, 2.28, Math.PI / 2), // 【Osoji】C と A の間の座面
      'soba-rabbit': S(-10.64, 0.49, 1.62, Math.PI / 2), // 【Soba2】大晦日だけ：M の左隣（本人から見て = +Z）
      'soba-squirrel': S(-10.64, 0.49, 2.28, Math.PI / 2), // 【Soba2】S の左隣
      'soba-monkey': S(-10.68, 0.55, 3.09, Math.PI / 2), // 【Soba2】C の左のサイドテーブル（天板 0.55・ランタンの手前）
    }),
    'Aft Observation Deck': Object.freeze({}),
  }),
  ship: Object.freeze({
    'Dining & Lounge': Object.freeze({
      'armchair-1': S(11.8, 0.46, 6.12, -Math.PI / 2), // リンさん（コーヒーテーブルのリンさん側）
      'armchair-2': S(11.8, 0.46, 6.6, -Math.PI / 2), // H
      'sofa-1': S(12.12, 0.46, 6.13, Math.PI / 2), // C
      'sofa-2': S(12.12, 0.46, 6.57, Math.PI / 2), // S
      'table1-s1': S(7.98, PLATE, 1.78, Math.PI), // Y
      'table1-s2': S(8.62, PLATE, 1.78, Math.PI), // A
      'table1-p1': S(7.98, PLATE, 2.32, 0), // Sy
      'table1-p2': S(8.62, PLATE, 2.32, 0), // M
      'floor-aft': S(14.15, 0, 2.75, Math.PI), // D（伏せた仔馬の頭の前の床）
    }),
    'View Room': Object.freeze({
      'sofa-s2': S(-8.24, 0.49, 1.87, Math.PI / 2), // C のバナナ
    }),
    'Aft Observation Deck': Object.freeze({}),
  }),
});

/** meal slot の一意な鍵（vehicle/location/slot） */
export const mealSlotKey = (vehicle, location, slot) => `${vehicle}/${location}/${slot}`;

/** すべての meal slot（vehicle ごと）：[{ key, vehicle, location, slot, x, y, z, yaw }] */
export function listMealSlots(vehicle) {
  const t = MEAL_SLOTS[vehicle];
  if (!t) return [];
  return Object.entries(t).flatMap(([location, slots]) => Object.entries(slots).map(([slot, p]) => ({ key: mealSlotKey(vehicle, location, slot), vehicle, location, slot, ...p })));
}

/**
 * 住人のいまの placement slot → meal slot。無ければ null（私室 'home'・slot 未定義）
 * @returns {{ key, vehicle, location, slot, x, y, z, yaw } | null}
 */
export function resolveMealSlot(vehicle, residentId, location, state = null, minute = null) {
  if (state?.calendarOverride === CM.OMISOKA) { // 【Soba2】大晦日の隣に置くそば（住人ごとの位置）
    const q = MEAL_SLOTS[vehicle]?.[location]?.[`soba-${residentId}`];
    if (q) return { key: mealSlotKey(vehicle, location, `soba-${residentId}`), vehicle, location, slot: `soba-${residentId}`, ...q };
  }
  const r = resolvePlacement(vehicle, residentId, location, state?.calendarOverride ? state : null); // 【YearEnd】イベントの席の料理（通常の行は従来どおり state なし）
  if (!r.ok || r.home) return null;
  const seat = (facingPlacement(vehicle, residentId, location, state, minute) ?? r.placement).slot; // 【Talk400】向かい合わせの席では料理も一緒に動く
  const p = MEAL_SLOTS[vehicle]?.[location]?.[seat];
  return p ? { key: mealSlotKey(vehicle, location, seat), vehicle, location, slot: seat, ...p } : null;
}

/**
 * いま表示する料理（slot 単位）。states = その乗り物の住人 state の配列（journey override 込み）。
 * @returns {{ meals: Map<string, { type: string, residentId: string, slot: object }>, missingSlot: string[] }}
 *   missingSlot … 食事中なのに meal slot が無い住人（QA。0 が合格）
 */
export function assignMeals(vehicle, states, mode = 'schedule', minute = null) { // 【Talk400】minute = いまの分
  const meals = new Map();
  const missingSlot = [];
  for (const s of states ?? []) {
    const type = resolveMealType(s, { mode, vehicle });
    if (!type) continue;
    const slot = resolveMealSlot(vehicle, s.residentId, s.location, s, minute); // 【YearEnd】
    if (!slot) {
      missingSlot.push(`${vehicle} ${s.residentId} ${s.location}`);
      continue;
    }
    meals.set(slot.key, { type, residentId: s.residentId, slot });
  }
  return { meals, missingSlot };
}

/* ---------------------------------------------------------------------- */
/* 【Lunch】昼食イベント「世界の食文化体験」（2026-12-30）                     */
/* ---------------------------------------------------------------------- */
/**
 * 12:00–13:00 のリンさん・C・S の昼食に、時刻で追加される料理。一度出たら 13:00 まで減らない（数も変わらない）。
 *   12:15– サソリの串揚げ（1 串に 5 匹）／12:45– タランチュラの唐揚げ（1 皿に 3 匹）。赤い煙の料理（mystery_red）は 12:00–13:00 のまま
 *   出すかどうかは「いまの分」だけで決める（直接入室・時刻設定・再読み込みでも同じ構成）。煙は付けない
 *   位置は、いまある皿・ランタン・花瓶・カップと重ならない卓上の点（y = 天板。yaw = 0 で串が X 方向）
 */
export const LUNCH_EVENT = Object.freeze({ from: 720, to: 780, location: 'Dining & Lounge', resident: 'rin' });
export const LUNCH_DISHES = Object.freeze([
  Object.freeze({ type: 'fried_scorpions', from: 735, at: Object.freeze({ train: S(20.3 + LOUNGE_BAY - 0.253, 0.6, 2.15, Math.PI / 2), ship: S(12.115, 0.46, 6.35, 0) }) }),
  Object.freeze({ type: 'fried_tarantulas', from: 765, at: Object.freeze({ train: S(20.3 + LOUNGE_BAY + 0.185, 0.6, 2.258, 0), ship: S(11.8, 0.46, 6.52, 0) }) }),
]);

/** いま出す追加の料理の type（リンさんが昼食イベントの席にいるときだけ。年末の限定イベント・元日・無人は出さない） */
export function lunchDishes(states, mode = 'schedule', minute = null) {
  const s = (states ?? []).find((x) => x.residentId === LUNCH_EVENT.resident);
  if (!s || mode !== 'schedule' || s.calendarOverride || s.sleeping || s.location !== LUNCH_EVENT.location) return [];
  const m = minute ?? s.startMinutes;
  return LUNCH_DISHES.filter((d) => m >= d.from && m < LUNCH_EVENT.to).map((d) => d.type);
}

/** 昼食イベントの時間（12:00–13:00）か：料理の GLB の先読みに使う */
export const inLunchEvent = (minute) => minute >= LUNCH_EVENT.from && minute < LUNCH_EVENT.to;
