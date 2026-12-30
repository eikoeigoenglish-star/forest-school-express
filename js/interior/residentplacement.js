/**
 * interior/residentplacement.js — 【Phase 4A】住人の schedule location → 実際の区画（zone）・置き場所（placement）
 * ---------------------------------------------------------------------------
 * 居場所の判定元は Phase 2.5 の resolver（getAllResidentStates / getResidentState）だけ。ここでは時刻表を持たない。
 *
 *   schedule location ──LOCATION_ZONES──▶ zone（室内の区画 ID）──▶ RoomCharacter.roomId（Phase 3 の culling・mixer 停止の判定元）
 *                     ──RESIDENT_PLACEMENTS──▶ 置き場所 { x, y, z, facing }（RoomCharacter.placeAt）
 *
 * 置き場所の種類
 *   Room（個室・船室）… 'home'：その住人の既存の席（characters.js / shipcharacters.js の seat。v12〜v17 で家具に合わせて決めた位置）。
 *                       住人が schedule で訪れる Room は必ず自分の部屋（TSV で確認。validateResidentPlacements が全分で検証）
 *   公共エリア         … 住人ごとに固定の slot（乱数なし。毎回同じ場所）。座標は既存の家具の定義から取った：
 *                         列車 Dining & Lounge … lounge.js の LOUNGE_SEATS（食卓の椅子 6・窓辺のアームチェア 4）と床
 *                         列車 View Room       … viewroom.js の sofa(-10.6, 1.95, len 1.9)・armchair(-12.35, 0.78 / 3.5)
 *                         船 Dining & Lounge   … shipbuild.js の table4(8.3 / 12.6, 2.05) の椅子・armchair(10.65, 5.65 / 7.05)・sofa(13.25, 6.35, len 1.9)
 *                         船 View Room         … shipbuild.js の sofa(-8.2, 2.2, len 2.1)・armchair(-9.55, 0.95 / BEAM-0.95)
 *                         船 Aft Observation Deck … shipbuild.js の deckBench(15.75, 1.7 / BEAM-1.7, len 1.8) と甲板の床
 *                         列車 Corridor        … layout.js の CORRIDOR（z 3.1〜4.3）の左舷の壁ぎわ。扉（DOOR.rx0〜rx1）の前は避ける
 *                       座面の高さ：食卓の椅子 0.52（革の上面）、アームチェア・ソファー 0.49、甲板のベンチ 0.47、床 0。
 *                       リンさんは座った姿勢（ひざ掛け）のモデルなので、いつも高さ 0.5 前後の椅子に置く（床には置かない）。
 *                       仔馬（Dさん）は伏せた姿勢（体長約 1.16 m）なので、家具の当たり判定に掛からない床に置く。
 *   同じ slot を 2 人が共有するのは「同じ時刻にその場所へ一緒にいることが無い」組み合わせだけ（validateResidentPlacements で全分検証）。
 *
 * three.js・DOM に依存しない（Node の単体テストから読める）。3D への反映は ResidentPlacer（室内 1 つに 1 個）。
 */
import { getScheduleTime, formatMinutes, MINUTES_PER_DAY } from '../scheduleclock.js';
import { getAllResidentStates, getResidentState, getVehicleLocations, RESIDENT_IDS, RESIDENT_INFO } from '../residentschedule.js';
import { LOUNGE_BAY } from './layout.js'; // 【Phase A】列車 Dining & Lounge の延長（three.js に依存しない定数だけ）
import { CALENDAR_MODES as CM } from '../calendarmode.js'; // 【YearEnd】年末の限定イベントの名前（calendarOverride）

const BEAM = 8.14; // shiplayout.js の BEAM（船の右舷の外壁の内面〜左舷の外壁の内面）

/** schedule location → 室内の区画 ID（train.js / ship.js の zones の id） */
export const LOCATION_ZONES = Object.freeze({
  train: Object.freeze({
    Room1: 'room1',
    Room2: 'room2',
    Room3: 'room3',
    Corridor: 'corridor',
    'View Room': 'viewroom',
    'Dining & Lounge': 'lounge',
  }),
  ship: Object.freeze({
    Room1: 'room1',
    Room2: 'room2',
    Room3: 'room3',
    Room4: 'room4',
    'Aft Observation Deck': 'aft',
    'View Room': 'viewroom',
    'Dining & Lounge': 'lounge',
  }),
});

/** 住人の部屋（Phase 2.5 の確定値。既存の characters.js / shipcharacters.js の部屋と同じ） */
export const HOME_ROOMS = Object.freeze({
  train: Object.freeze({ rin: 'Room1', monkey: 'Room2', squirrel: 'Room2', duck: 'Room2', dog: 'Room2', cat: 'Room3', pony: 'Room3', tiger: 'Room3', rabbit: 'Room3' }),
  ship: Object.freeze({ rin: 'Room1', monkey: 'Room2', squirrel: 'Room2', dog: 'Room3', cat: 'Room3', rabbit: 'Room3', duck: 'Room4', pony: 'Room4', tiger: 'Room4' }),
});

/** QA 用の体の大きさ（床の上の半径 [m]）。仔馬は伏せた体長 1.16 m・幅 0.56 m の楕円を包む */
export const BODY_RADIUS = Object.freeze({ rin: 0.32, pony: 0.58, monkey: 0.2, squirrel: 0.18, duck: 0.2, dog: 0.22, cat: 0.18, tiger: 0.2, rabbit: 0.18 });

const P = (x, y, z, facing, slot, extra = {}) => Object.freeze({ x, y, z, facing, slot, ...extra });
const CHAIR = 0.52; // 食卓の椅子の座面（lounge.js diningChair：革の上面）
const ARM = 0.49; // アームチェア・ソファーの座面（lounge.js armchair / furniture.js sofa）
const DECK_BENCH = 0.47; // 甲板のベンチ（furniture.js deckBench）
const RIN_Y = 0.5; // リンさん：座面の高さは常に 0.5（ひざ掛け・脚の形を Room 1 のベンチで合わせてあるため）
const PI = Math.PI;
const HALF = Math.PI / 2;

/**
 * 公共エリアの置き場所（住人 ID → placement）。Room は 'home'（既存の席）なのでここには無い。
 * facing：正面の方位角（0 = -Z、+π/2 = -X、-π/2 = +X、π = +Z。characters.js と同じ）
 * slot：Debug 表示用の名前（同じ slot 名 = 同じ点。共有は同時にいない組み合わせだけ）
 */
const TRAIN_PUBLIC = {
  // Dining & Lounge（x 9.12〜24.72・z 0〜4.3）。
  //   【Phase A】ラウンジを最後部側へ 1 区画（LOUNGE_BAY = 3.6 m）延長し、大テーブルから後ろの家具をそのまま +LOUNGE_BAY 平行移動した。
  //   【Phase A】席は家具と一緒に x だけ +LOUNGE_BAY（y・z・向き・slot は v12〜Phase 4F と同じ）。
  //   最後部の丸テーブル（20.3 + BAY, 2.15）を挟む向かい合わせのアームチェア lounge-3 / lounge-4 が「会話の席」
  //   （12:30 リンさん・Cさん・Sさん、18:30 リンさん・Hさん）。食卓の 6 席・窓辺のアームチェアも使う。
  'Dining & Lounge': {
    rin: P(20.3 + LOUNGE_BAY, RIN_Y, 3.1, 0, 'lounge-4'), // 丸テーブル越しに lounge-3 を向く（膝の前 0.6 m にテーブルの縁）
    monkey: P(20.3 + LOUNGE_BAY, ARM, 1.2, PI, 'lounge-3'), // リンさんと向かい合う
    duck: P(20.3 + LOUNGE_BAY, ARM, 1.2, PI, 'lounge-3'), // Cさんと Hさんは同時に Dining にいない（18:30 はリンさんと向かい合う）
    squirrel: P(19.45 + LOUNGE_BAY, 0, 2.15, -HALF, 'floor-roundtable'), // 丸テーブルの横の床。2 人の間（テーブルの方）を向く
    dog: P(18.75 + LOUNGE_BAY, ARM, 0.85, HALF, 'lounge-2'), // 窓辺のアームチェア（ラウンジの方を向く）
    cat: P(12.35 + LOUNGE_BAY, CHAIR, 0.95, PI, 'dining-s1'), // 大テーブルの右舷側の椅子（テーブルを向く）
    tiger: P(13.4 + LOUNGE_BAY, CHAIR, 0.95, PI, 'dining-s2'),
    rabbit: P(17.15 + LOUNGE_BAY, ARM, 0.85, -HALF, 'lounge-1'), // 窓辺のアームチェアの先頭側（Y の lounge-2 と小卓を挟んで向かい合う）
    pony: P(15.9 + LOUNGE_BAY, 0, 2.4, HALF, 'floor-mid', { footprint: true }), // 大テーブルと窓辺の席の間の床（体は前後方向・頭は食卓の方）
  },
  // View Room（x -13.3〜-8.12・z 0〜4.3）。前面展望窓（-X）の方を向く
  'View Room': {
    rin: P(-12.35, RIN_Y, 0.78, HALF - 0.3, 'armchair-s'),
    rabbit: P(-12.35, ARM, 3.5, HALF + 0.3, 'armchair-p'),
    duck: P(-10.64, ARM, 1.3, HALF, 'sofa-1'),
    squirrel: P(-10.64, ARM, 1.95, HALF, 'sofa-2'),
    tiger: P(-10.64, ARM, 1.95, HALF, 'sofa-2'),
    monkey: P(-10.64, ARM, 1.95, HALF, 'sofa-2'),
    dog: P(-10.64, ARM, 2.6, HALF, 'sofa-3'),
    cat: P(-10.64, ARM, 2.6, HALF, 'sofa-3'),
    pony: P(-11.45, 0, 2.18, 0.25, 'floor-front', { footprint: true }), // アームチェアとソファーの間の床（体は窓と平行に近く）
  },
  // Corridor（x -8〜9・z 3.1〜4.3）。左舷の壁ぎわ（z 3.95）に、廊下の方向を向いて立ち止まっている。
  //   扉（Room1 x -4.17〜-3.27 / Room2 0.15〜1.05 / Room3 4.47〜5.37）・ラウンジの入口（x 9）の前は避ける
  Corridor: {
    tiger: P(-5.6, 0, 3.95, -HALF, 'corr-a'),
    squirrel: P(-2.4, 0, 3.95, HALF, 'corr-b'),
    cat: P(-1.2, 0, 3.95, -HALF, 'corr-c'),
    pony: P(2.75, 0, 3.98, HALF, 'corr-d', { footprint: true }), // Room2 と Room3 の扉の間。廊下の幅 1.2 m のうち 0.6 m を残す
    rabbit: P(6.6, 0, 3.95, HALF, 'corr-e'),
    dog: P(7.7, 0, 3.95, HALF, 'corr-f'),
    // 【schedule 改定】C（11:00–12:00）・H（20:00–21:00）の散歩。Corridor は同時に最大 1 人なので、既存の slot を共有（新しい座標は作らない）
    monkey: P(-2.4, 0, 3.95, HALF, 'corr-b'),
    duck: P(-1.2, 0, 3.95, -HALF, 'corr-c'),
  },
};

const SHIP_PUBLIC = {
  // Dining & Lounge（x 6.72〜14.6・z 0〜8.14）。左舷側のラウンジ（アームチェア 2・コーヒーテーブル・ソファー）が会話の席
  'Dining & Lounge': {
    rin: P(10.65, RIN_Y, 5.65, -HALF, 'armchair-1'), // コーヒーテーブル越しにソファーを向く
    duck: P(10.65, ARM, 7.05, -HALF, 'armchair-2'), // 18:30 はリンさんの隣
    monkey: P(13.21, ARM, 5.9, HALF, 'sofa-1'), // 12:30 はリンさんと向かい合う
    squirrel: P(13.21, ARM, 6.8, HALF, 'sofa-2'),
    dog: P(7.98, CHAIR, 1.3, PI, 'table1-s1'), // 船首側の食卓の椅子
    cat: P(8.62, CHAIR, 1.3, PI, 'table1-s2'),
    tiger: P(7.98, CHAIR, 2.8, 0, 'table1-p1'),
    rabbit: P(8.62, CHAIR, 2.8, 0, 'table1-p2'),
    pony: P(14.15, 0, 2.0, PI, 'floor-aft', { footprint: true }), // 船尾側の食卓と後ろの壁の間の床（体は左右方向）
  },
  // View Room（x -10.6〜-5.37・z 0〜8.14）。船首の展望窓（-X）の方を向く
  'View Room': {
    rin: P(-9.55, RIN_Y, 0.95, HALF - 0.35, 'armchair-s'),
    rabbit: P(-9.55, ARM, BEAM - 0.95, HALF + 0.35, 'armchair-p'),
    duck: P(-8.24, ARM, 1.6, HALF, 'sofa-s1'),
    squirrel: P(-8.24, ARM, 2.2, HALF, 'sofa-s2'),
    tiger: P(-8.24, ARM, 2.2, HALF, 'sofa-s2'),
    monkey: P(-8.24, ARM, 2.2, HALF, 'sofa-s2'),
    dog: P(-8.24, ARM, 2.8, HALF, 'sofa-s3'),
    cat: P(-8.24, ARM, 2.8, HALF, 'sofa-s3'),
    pony: P(-9.95, 0, 4.07, 0.25, 'floor-front', { footprint: true }), // 2 つのソファーの間・展望窓の手前の床
  },
  // Aft Observation Deck（屋外。x 14.72〜20.0）。ベンチは船尾（+X・航跡）の方を向く。手すり（z -1.4 / 9.6・x 19.95）から離す
  'Aft Observation Deck': {
    squirrel: P(15.77, DECK_BENCH, 1.2, -HALF, 'bench-s1'),
    cat: P(15.77, DECK_BENCH, 2.2, -HALF, 'bench-s2'),
    rabbit: P(15.77, DECK_BENCH, BEAM - 2.14, -HALF, 'bench-p1'),
    tiger: P(15.77, DECK_BENCH, BEAM - 1.14, -HALF, 'bench-p2'),
    dog: P(18.2, 0, 2.6, -HALF, 'deck-s'), // 甲板の床。船尾の航跡の方を向く
    pony: P(18.2, 0, 5.6, -HALF, 'deck-p', { footprint: true }),
    // 【schedule 改定】C（10:00–11:00）・H（20:00–21:00）の散歩。どちらもその時刻は Aft に 1 人なので、既存の slot を共有（新しい座標は作らない）
    monkey: P(15.77, DECK_BENCH, 1.2, -HALF, 'bench-s1'),
    duck: P(15.77, DECK_BENCH, BEAM - 2.14, -HALF, 'bench-p1'),
  },
};

/**
 * 【FullVoiceV5】リンさんの Room 1 を訪ねる住人（v5：C・S 9:30–10:30、C 20:00–20:30、S 22:00–22:30）。Room 1 の家具は変えない。
 *   列車：C … 簡易ベッド（x cx-2.02〜cx-0.34・z 2.2〜2.92・掛け布団の上面 0.52。layout.js ROOM1_DESK.bed）の上。枕（先頭側）から離した中央寄り
 *         S … 先頭側のベンチ（BENCH 座面 0.5）の廊下寄りの席。どちらもオフィスチェアのリンさんの方を向く
 *   船  ：C … 窓側のベッド A（u 0.08〜1.9・w 0.2〜1.15・上面 0.52）の上。足元寄り（動物たちと同じ mid(bedA, 0.62)）
 *         S … 机（丸テーブル）の船尾側の床。リンさんの方を向く。C に話しかける位置はベッドの足元の先（talkOffset）
 *   どちらも C と S は 1 m 以上離れる（validateResidentPlacements が全分で確認）
 */
const RIN_TRAIN = { x: -4.32 + 1.8, z: 0.52 }; // layout.js ROOM1_DESK.chair（cx -4.32）
const RIN_SHIP = { x: -5.25 + 0.62, z: 2.2 }; // shiplayout.js SHIP_ROOM1_DESK.chair（Room1 x0 -5.25・右舷 z = w）
const toward = (x, y, z, t, slot, extra = {}) => P(x, y, z, Math.atan2(-(t.x - x), -(t.z - z)), slot, extra);
export const VISITOR_PLACEMENTS = Object.freeze({
  train: Object.freeze({
    Room1: Object.freeze({
      monkey: toward(-5.45, 0.52, 2.56, RIN_TRAIN, 'room1-bed', { onBed: true }),
      squirrel: toward(-4.32 - 1.74, 0.5, 1.42, RIN_TRAIN, 'room1-bench'),
    }),
  }),
  ship: Object.freeze({
    Room1: Object.freeze({
      // 話しかける位置（talkOffset）：ベッドの足元の先の床（u 2.05）。正面（リンさんの方）だとリンさんの話しかける位置と近すぎて取り違えるため
      monkey: toward(-5.25 + 1.21, 0.52, 0.675, RIN_SHIP, 'room1-bed', { onBed: true, talkOffset: Object.freeze({ dx: 0.84, dz: 0.03 }) }),
      squirrel: toward(-5.25 + 2.2, 0, 2.45, RIN_SHIP, 'room1-floor'), // 机（丸テーブル）の船尾側の床。ベッドの足元（C に話しかける位置）・扉からの通路を空ける
    }),
  }),
});

/**
 * 【FullVoiceV5】イベントの間だけの置き場所（料理をすすめる住人をリンさんのテーブルのまわりへ）。v5 の行の開始時刻 [from, to) で決める。
 *   15:00–15:30 紫の煙のカレーライス（Y・A・M）／20:30–21:00 緑の煙のスムージー（D・Sy。H はいつもの向かいの席）
 *   12:00–13:00 赤（C・S）・18:00–19:00 緑の料理（H）は既存の会話の席のまま（変更なし）
 *   列車：丸テーブル（20.3 + BAY, 2.15）のまわり（後ろは最後部の壁 x 24.72）。向かい（lounge-3）・テーブルの先頭側の床（floor-roundtable）と、その先の通路の床（新しい点）
 *   船  ：コーヒーテーブル（11.95, 6.35）のまわり。ソファー 2 席・テーブルの船首側（-Z 側）の床
 */
const EV = (from, to, placement) => Object.freeze({ from, to, placement });
const T_TABLE = { x: 20.3 + LOUNGE_BAY, z: 2.15 };
const S_TABLE = { x: 11.95, z: 6.35 };
// 【UATFix】C の 10:30–11:00 View Room（H と閑谷学校の話）：いつもの sofa-2 はこの時刻 S が座っているので、空いている sofa-3（H の 2 つ隣）へ
//          C の 16:30–17:00 Dining & Lounge（Sy と日生のかきおこの話）：Sy の隣の食卓の椅子（列車 dining-s1・船は食卓の向かい table1-s1）
export const EVENT_PLACEMENTS = Object.freeze({
  train: Object.freeze({
    'View Room': Object.freeze({
      monkey: EV(630, 660, P(-10.64, ARM, 2.6, HALF, 'sofa-3')), // 【UATFix】
    }),
    'Dining & Lounge': Object.freeze({
      monkey: EV(990, 1020, P(12.35 + LOUNGE_BAY, CHAIR, 0.95, PI, 'dining-s1')), // 【UATFix】Sy（dining-s2）の隣
      dog: EV(900, 930, P(20.3 + LOUNGE_BAY, ARM, 1.2, PI, 'lounge-3')), // 向かいのアームチェア（リンさんと向かい合う）
      cat: EV(900, 930, P(19.45 + LOUNGE_BAY, 0, 2.15, -HALF, 'floor-roundtable')), // テーブルの先頭側の床
      rabbit: EV(900, 930, toward(19.1 + LOUNGE_BAY, 0, 2.75, T_TABLE, 'floor-aisle-near')), // テーブルの先頭側・左舷寄りの通路の床（テーブルの方を向く）
      tiger: EV(1230, 1260, P(19.45 + LOUNGE_BAY, 0, 2.15, -HALF, 'floor-roundtable')),
      pony: EV(1230, 1260, P(18.4 + LOUNGE_BAY, 0, 2.6, -HALF, 'floor-aisle-wide', { footprint: true })), // 伏せた仔馬（体は前後・頭はテーブルの方 +X）
    }),
  }),
  ship: Object.freeze({
    'View Room': Object.freeze({
      monkey: EV(630, 660, P(-8.24, ARM, 2.8, HALF, 'sofa-s3')), // 【UATFix】
    }),
    'Dining & Lounge': Object.freeze({
      monkey: EV(990, 1020, P(7.98, CHAIR, 1.3, PI, 'table1-s1')), // 【UATFix】Sy（table1-p1）と食卓を挟んで向かい合う
      dog: EV(900, 930, P(13.21, ARM, 5.9, HALF, 'sofa-1')), // ソファー（リンさんとテーブル越しに向かい合う）
      cat: EV(900, 930, P(13.21, ARM, 6.8, HALF, 'sofa-2')),
      rabbit: EV(900, 930, toward(11.95, 0, 5.25, S_TABLE, 'floor-table-fore')), // テーブルの船首側の床
      tiger: EV(1230, 1260, P(13.21, ARM, 5.9, HALF, 'sofa-1')),
      pony: EV(1230, 1260, P(12.0, 0, 4.85, PI, 'floor-table-fore-wide', { footprint: true })), // 伏せた仔馬（体は左右・頭はテーブルの方）
    }),
  }),
});

/**
 * 【UATFix4】View Room の席替え（v5 の行の開始時刻 [from, to) で決める。同じ住人に複数の時間帯を持てるよう配列）
 *   左右は「ソファーに座った人の向き（展望窓 = -X）から見て」：左 = +Z 側（列車 sofa-3 / 船 sofa-s3）・右 = -Z 側（sofa-1 / sofa-s1）。
 *   （08:00 H は sofa-1・20:00 A は sofa-3 に座っているので、ご指示の 5 件がすべて重ならずに成り立つのはこの向きだけ）
 *   M 08:00–10:00 … C（sofa-2）の左隣 = H と同じ 3 人掛けソファーの左端（sofa-3）。旧：アームチェア armchair-p
 *   M 19:00–22:00 … 3 人掛けソファーの右端（sofa-1）。旧：armchair-p
 *   リンさん 19:00–20:00 … 3 人掛けソファーの左端。肘掛けの内側から 0.28 m（アームチェアと同じ余白。ひざ掛けが肘掛け・座面を貫通しない）。旧：armchair-s
 *   D 16:00–17:00 … ソファーの左側（+Z 側）の空いた床。C（sofa-2）・H・Y の前を空ける。旧：floor-front（sofa-2 の正面で C に話しかけられなかった）
 *     列車：sofa（z 1.0〜2.9）の +Z の先・アームチェア armchair-p（x ≤ -11.95）と小卓（x ≥ -10.8）の間・左舷の壁（z 4.3）の手前
 *     船  ：2 つのソファー（右舷 z 1.15〜3.25・左舷 z 4.89〜6.99）の間の床（体は前後方向・頭は展望窓の方）
 */
export const SEAT_PLACEMENTS = Object.freeze({
  train: Object.freeze({
    'View Room': Object.freeze({
      rabbit: Object.freeze([EV(480, 600, P(-10.64, ARM, 2.6, HALF, 'sofa-3')), EV(1140, 1320, P(-10.64, ARM, 1.3, HALF, 'sofa-1'))]),
      rin: Object.freeze([EV(1140, 1200, P(-10.62, RIN_Y, 2.5, HALF, 'sofa-3-rin'))]),
      pony: Object.freeze([EV(960, 1020, P(-11.375, 0, 3.64, 0.25, 'floor-sofa-left', { footprint: true }))]),
    }),
  }),
  ship: Object.freeze({
    'View Room': Object.freeze({
      rabbit: Object.freeze([EV(480, 600, P(-8.24, ARM, 2.8, HALF, 'sofa-s3')), EV(1140, 1320, P(-8.24, ARM, 1.6, HALF, 'sofa-s1'))]),
      rin: Object.freeze([EV(1140, 1200, P(-8.22, RIN_Y, 2.8, HALF, 'sofa-s3-rin'))]),
      pony: Object.freeze([EV(960, 1020, P(-8.3, 0, 4.07, HALF, 'floor-sofa-left', { footprint: true }))]),
    }),
  }),
});

/**
 * 【UATFix】自分の部屋・訪問先の Room の中で、イベントの間だけ席を替える（v5 の行の開始時刻 [from, to) で決める）
 *   13:15–13:30 C がリンさんの PC を触る：C … リンさんのオフィスチェア（席・向き・話しかける位置はリンさんの席と同じ）
 *                                      リンさん … ベッドの上（列車：簡易ベッドの足元寄り／船：ベッド A の中央）。オフィスチェアの方を向く
 *   どちらも既存の家具・座る姿勢のまま（新しいモデル・アニメーションは無い）。朝の訪問・夜の跳躍は従来の置き場所のまま
 */
const RIN_TRAIN_CHAIR_TALK = Object.freeze({ dx: -0.3, dz: 0.62 }); // characters.js RIN_CHAIR.talkOffset と同じ
const SHIP_CHAIR_TALK = Object.freeze({ dx: 0.38, dz: -0.65 }); // shiplayout.js SHIP_ROOM1_DESK.talk（du・dw。Room 1 は x = -5.25 + u・z = w）
export const ROOM_EVENT_PLACEMENTS = Object.freeze({
  train: Object.freeze({
    Room1: Object.freeze({
      monkey: EV(795, 810, P(RIN_TRAIN.x, 0.505, RIN_TRAIN.z, HALF, 'room1-chair', { talkOffset: RIN_TRAIN_CHAIR_TALK })),
      // 簡易ベッド（x -6.34〜-4.66・z 2.2〜2.92・上面 0.52）の部屋側の長辺に浅く腰掛ける（ひざ・ひざ掛けは長辺の外へ・足は床）。
      //   【UATFix2】足元の角がひざ掛けを貫通していた → ベッドの中央寄り（x -5.45）・長辺の縁から 0.2 m（z 2.4）・部屋の中央の方を向く（少しだけオフィスチェアの方へ）
      //   旧：toward(-5.05, 0.52, 2.56, RIN_TRAIN, …)（ベッドの奥・足元の角の方を向く）。話しかける位置はベッドの手前の床
      rin: EV(795, 810, P(-5.45, 0.52, 2.4, -0.35, 'room1-bed', { onBed: true, talkOffset: Object.freeze({ dx: 0.25, dz: -0.85 }) })),
    }),
  }),
  ship: Object.freeze({
    Room1: Object.freeze({
      monkey: EV(795, 810, P(RIN_SHIP.x, 0.5, RIN_SHIP.z, -HALF, 'room1-chair', { talkOffset: SHIP_CHAIR_TALK })),
      // ベッド A（x -5.17〜-3.35・z 0.2〜1.15・上面 0.52）の中央。話しかける位置はベッドの足元の先の床（C の位置と取り違えない）
      rin: EV(795, 810, toward(-4.3, 0.52, 0.675, RIN_SHIP, 'room1-bed', { onBed: true, talkOffset: Object.freeze({ dx: 1.1, dz: 0.03 }) })),
    }),
  }),
});

/**
 * 【UATFix3】10:15–10:30 Room 1 のしりとり（C・S の朝の訪問の最後の 15 分）
 *   リンさん … ベッドに浅く腰掛ける（列車：13:15 と同じ位置／船：ベッド A の部屋側の長辺から 0.2 m。ひざ・ひざ掛けは長辺の外へ出し、
 *             マットレスの縁がひざ掛けを貫通しないようにする）。話しかける位置は C・S と取り違えない床
 *   C       … 窓側の床に立ち、リンさんの方を向く（列車：机より先頭側の窓の前／船：ベッド A の足元の先の窓ぎわ）
 *   S       … いつもの訪問の位置のまま（VISITOR_PLACEMENTS）
 */
const RIN_TRAIN_BED = { x: -5.45, z: 2.4 };
const RIN_SHIP_BED = { x: -4.3, z: 0.95 }; // ベッド A（z 0.2〜1.15）の部屋側の長辺 z 1.15 から 0.2 m
export const PLAY_PLACEMENTS = Object.freeze({
  train: Object.freeze({
    Room1: Object.freeze({
      rin: EV(615, 630, P(RIN_TRAIN_BED.x, 0.52, RIN_TRAIN_BED.z, -0.35, 'room1-bed', { onBed: true, talkOffset: Object.freeze({ dx: 0.6, dz: -0.75 }) })),
      monkey: EV(615, 630, toward(-4.9, 0, 0.45, RIN_TRAIN_BED, 'room1-window', { talkOffset: Object.freeze({ dx: 0.9, dz: 0.15 }) })),
    }),
  }),
  ship: Object.freeze({
    Room1: Object.freeze({
      rin: EV(615, 630, toward(RIN_SHIP_BED.x, 0.52, RIN_SHIP_BED.z, RIN_SHIP, 'room1-bed', { onBed: true, talkOffset: Object.freeze({ dx: 0, dz: 0.9 }) })),
      monkey: EV(615, 630, toward(-3.05, 0, 0.45, RIN_SHIP_BED, 'room1-window', { talkOffset: Object.freeze({ dx: 0, dz: 0.55 }) })),
    }),
  }),
});

/** 【UATFix】その時刻の Room の中のイベント用の置き場所（無ければ null）。【UATFix3】10:15 のしりとりも */
export function roomEventPlacement(vehicle, residentId, location, state) {
  for (const table of [ROOM_EVENT_PLACEMENTS, PLAY_PLACEMENTS]) { // 【UATFix3】
    const e = table[vehicle]?.[location]?.[residentId];
    if (e && state && !state.sleeping && state.startMinutes >= e.from && state.startMinutes < e.to) return e.placement;
  }
  return null;
}

/**
 * 【Talk400】2026-12-30：Y が話しかける相手は、同じテーブルの真向かいの席へ（Y の席はそのまま）。どれも既存の席の点
 *   19:15–19:30 A／19:45–20:00 Sy（終われば元の席）
 *   列車：窓辺の小卓。Y（lounge-2）の向かい = M の席 lounge-1（この時刻 M は View Room）
 *   船  ：船首側の食卓。Y（table1-s1）の向かい = Sy の席 table1-p1。19:15–19:30 は Sy が隣の椅子 table1-p2（この時刻 M は View Room）へずれる
 *         19:45–20:00 の Sy はもともと Y の向かいなので変更なし
 *   Sy の 19:00–19:30 は 1 つの会話なので、行の開始時刻ではなく「いまの分」で決める（minute が無ければ行の開始時刻）
 */
export const FACING_PLACEMENTS = Object.freeze({
  train: Object.freeze({
    'Dining & Lounge': Object.freeze({
      cat: EV(1155, 1170, TRAIN_PUBLIC['Dining & Lounge'].rabbit),
      tiger: EV(1185, 1200, TRAIN_PUBLIC['Dining & Lounge'].rabbit),
    }),
  }),
  ship: Object.freeze({
    'Dining & Lounge': Object.freeze({
      cat: EV(1155, 1170, SHIP_PUBLIC['Dining & Lounge'].tiger),
      tiger: EV(1155, 1170, SHIP_PUBLIC['Dining & Lounge'].rabbit),
    }),
  }),
});

/** 【Talk400】その分の向かい合わせの席（無ければ null）。料理（mealprops.js）も同じ席へ動かす */
export function facingPlacement(vehicle, residentId, location, state, minute = null) {
  if (!state || state.sleeping || state.calendarOverride) return null;
  const e = FACING_PLACEMENTS[vehicle]?.[location]?.[residentId];
  const m = minute ?? state.startMinutes;
  return e && m >= e.from && m < e.to ? e.placement : null;
}

/** その時刻の住人のイベント用の置き場所（無ければ null） */
export function eventPlacement(vehicle, residentId, location, state, minute = null) {
  if (!state || state.sleeping) return null;
  const face = facingPlacement(vehicle, residentId, location, state, minute); // 【Talk400】
  if (face) return face;
  for (const e of [EVENT_PLACEMENTS[vehicle]?.[location]?.[residentId], ...(SEAT_PLACEMENTS[vehicle]?.[location]?.[residentId] ?? [])]) { // 【UATFix4】席替え
    if (e && state.startMinutes >= e.from && state.startMinutes < e.to) return e.placement;
  }
  return null;
}

/**
 * 【YearEnd】年末の限定イベントの席（calendarmode.js の calendarOverride → 公共エリアの住人の席）。2026-12-20 のご指示の配置案
 *   どれも既存の家具・既存の席（同じ座標）を使う。新しい点はリンさんの「3 人掛けソファーの真ん中」だけ（除夜の鐘）
 *   クリスマス（12/25）：Dining & Lounge … リンさん・C・S・Y はいつもの会話の席（丸テーブル／船はコーヒーテーブル）。ケーキはリンさんの前
 *                                          A は S の右隣の床（大晦日の Sy と同じ席 ROUNDTABLE_SIDE。ケーキの近く）。船はリンさんの隣のアームチェア
 *                                          （2026-12-21 のご指示：A のセリフはリンさんのケーキに触れているので、View Room からケーキのそばへ）
 *                        View Room       … M はソファーの右端（19:00 の M の席）・D はソファーの左側の床（16:00 の D の席）
 *   大晦日（12:00〜21:00）：Dining & Lounge … リンさん・H（18:30 の向かいの席）・A（15:00 のイベントの席）・Sy（ROUNDTABLE_SIDE）が年越しそばのテーブルを囲む
 *                        View Room       … C は左端（10:30 の C の席）・S は真ん中・M は右端
 *   除夜の鐘（21:00〜24:00）：View Room … 3 人掛けソファーに、座った人から見て左から S・リンさん・H（左 = +Z 側。UATFix4 の左右と同じ）
 *                        Dining & Lounge … C・A・Sy・Y はいつもの席
 *   公共エリアに居ない人（Room）は各自の部屋の既存の席（'home'）
 */
/**
 * 【YearEnd】2026-12-21：丸テーブルの床の席（S の右後ろ）。大晦日の Sy の席（floor-aisle-near：19.1 + BAY, 2.75）では
 *   リンさんの「話しかける位置」へ近づける場所が 3 割ほどに減る（歩いて届く位置を 5 cm 格子で数えた：67 → 19）ため、
 *   通路側へ 25 cm・窓側へ 20 cm ずらす（67 → 62）。S との間は 34 cm あく。丸テーブル（ケーキ・そば）の方を向く
 */
const ROUNDTABLE_SIDE = toward(18.85 + LOUNGE_BAY, 0, 2.55, T_TABLE, 'floor-roundtable-side');
const CAL = (o) => Object.freeze(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Object.freeze(v)])));
export const CALENDAR_PLACEMENTS = Object.freeze({
  train: Object.freeze({
    [CM.CHRISTMAS]: CAL({
      'Dining & Lounge': { rin: TRAIN_PUBLIC['Dining & Lounge'].rin, monkey: TRAIN_PUBLIC['Dining & Lounge'].monkey, squirrel: TRAIN_PUBLIC['Dining & Lounge'].squirrel, dog: TRAIN_PUBLIC['Dining & Lounge'].dog, cat: ROUNDTABLE_SIDE },
      'View Room': { rabbit: P(-10.64, ARM, 1.3, HALF, 'sofa-1'), pony: P(-11.375, 0, 3.64, 0.25, 'floor-sofa-left', { footprint: true }) },
    }),
    [CM.OMISOKA]: CAL({
      'Dining & Lounge': { rin: TRAIN_PUBLIC['Dining & Lounge'].rin, duck: P(20.3 + LOUNGE_BAY, ARM, 1.2, PI, 'lounge-3'), cat: P(19.45 + LOUNGE_BAY, 0, 2.15, -HALF, 'floor-roundtable'), tiger: TRAIN_PUBLIC['Dining & Lounge'].rabbit }, // 【Soba2】Sy は M の指定席（Y の真向かい）へ（2026-12-29。旧：ROUNDTABLE_SIDE）
      'View Room': { monkey: P(-10.64, ARM, 2.6, HALF, 'sofa-3'), squirrel: P(-10.64, ARM, 1.95, HALF, 'sofa-2'), rabbit: P(-10.64, ARM, 1.3, HALF, 'sofa-1') },
    }),
    [CM.JOYA]: CAL({
      'View Room': { squirrel: P(-10.64, ARM, 2.6, HALF, 'sofa-3'), rin: P(-10.62, RIN_Y, 1.95, HALF, 'sofa-2-rin'), duck: P(-10.64, ARM, 1.3, HALF, 'sofa-1') },
      'Dining & Lounge': { monkey: TRAIN_PUBLIC['Dining & Lounge'].rabbit, cat: TRAIN_PUBLIC['Dining & Lounge'].cat, tiger: TRAIN_PUBLIC['Dining & Lounge'].tiger, dog: TRAIN_PUBLIC['Dining & Lounge'].dog }, // 【Joya】2026-12-29 のご指示：C は M の指定席（Y の向かい）へ（旧：monkey は C の席）
    }),
  }),
  ship: Object.freeze({
    [CM.CHRISTMAS]: CAL({
      'Dining & Lounge': { rin: SHIP_PUBLIC['Dining & Lounge'].rin, monkey: SHIP_PUBLIC['Dining & Lounge'].monkey, squirrel: SHIP_PUBLIC['Dining & Lounge'].squirrel, dog: SHIP_PUBLIC['Dining & Lounge'].dog, cat: SHIP_PUBLIC['Dining & Lounge'].duck },
      'View Room': { rabbit: P(-8.24, ARM, 1.6, HALF, 'sofa-s1'), pony: P(-8.3, 0, 4.07, HALF, 'floor-sofa-left', { footprint: true }) },
    }),
    [CM.OMISOKA]: CAL({
      'Dining & Lounge': { rin: SHIP_PUBLIC['Dining & Lounge'].rin, duck: SHIP_PUBLIC['Dining & Lounge'].duck, cat: P(13.21, ARM, 6.8, HALF, 'sofa-2'), tiger: P(13.21, ARM, 5.9, HALF, 'sofa-1') },
      'View Room': { monkey: P(-8.24, ARM, 2.8, HALF, 'sofa-s3'), squirrel: P(-8.24, ARM, 2.2, HALF, 'sofa-s2'), rabbit: P(-8.24, ARM, 1.6, HALF, 'sofa-s1') },
    }),
    [CM.JOYA]: CAL({
      'View Room': { squirrel: P(-8.24, ARM, 2.8, HALF, 'sofa-s3'), rin: P(-8.22, RIN_Y, 2.2, HALF, 'sofa-s2-rin'), duck: P(-8.24, ARM, 1.6, HALF, 'sofa-s1') },
      'Dining & Lounge': { monkey: SHIP_PUBLIC['Dining & Lounge'].monkey, cat: SHIP_PUBLIC['Dining & Lounge'].cat, tiger: SHIP_PUBLIC['Dining & Lounge'].tiger, dog: SHIP_PUBLIC['Dining & Lounge'].dog },
    }),
  }),
});

/**
 * 【Osoji】大掃除（12/29・列車だけ）の席
 *   Room 1 … リンさん：簡易ベッドに浅く腰掛ける（13:15 と同じ点。オフィスチェアの M の方へ少し向きを変える）
 *            M：オフィスチェア（PC の方 -X を向く）／Y：先頭側のソファー（M の方を向く）／S：窓側の床（ハタキがけ）
 *   View Room … C：3 人掛けソファーの真ん中／A：その左隣（同じソファー）
 *   D は Corridor（往復は residentmovement.js の CORRIDOR_D）、H・Sy は各自の部屋の既存の席
 */
const OSOJI_TALK = (dx, dz) => Object.freeze({ talkOffset: Object.freeze({ dx, dz }) });
export const OSOJI_PLACEMENTS = CAL({
  Room1: {
    rin: P(-5.45, 0.52, 2.4, -0.62, 'room1-bed', { onBed: true, ...OSOJI_TALK(0.45, -0.8) }),
    rabbit: P(RIN_TRAIN.x, 0.505, RIN_TRAIN.z, HALF, 'room1-chair', { talkOffset: RIN_TRAIN_CHAIR_TALK }),
    dog: toward(-6.02, 0.5, 1.32, RIN_TRAIN, 'room1-sofa', OSOJI_TALK(0.75, 0.05)),
    squirrel: toward(-4.55, 0, 0.62, { x: -3.6, z: 2.4 }, 'room1-window'),
  },
  'View Room': {
    monkey: P(-10.64, ARM, 1.95, HALF, 'sofa-2-share'), // sofa-2 と同じ点。皿は A との間（mealprops.js の 'sofa-2-share'）
    cat: P(-10.64, ARM, 2.6, HALF, 'sofa-3'),
  },
});

/** 【YearEnd】年末の限定イベントの席（state.calendarOverride。無ければ null） */
export function calendarPlacement(vehicle, residentId, location, state) {
  if (!state?.calendarOverride || state.sleeping) return null;
  if (state.calendarOverride === CM.OSOJI) return (vehicle === 'train' && OSOJI_PLACEMENTS[location]?.[residentId]) || null; // 【Osoji】
  return CALENDAR_PLACEMENTS[vehicle]?.[state.calendarOverride]?.[location]?.[residentId] ?? null;
}

/** vehicle → location → residentId → placement（Room は 'home'） */
export const RESIDENT_PLACEMENTS = Object.freeze({
  train: Object.freeze({
    ...Object.fromEntries(['Room1', 'Room2', 'Room3'].map((r) => [r, 'home'])),
    ...Object.fromEntries(Object.entries(TRAIN_PUBLIC).map(([k, v]) => [k, Object.freeze(v)])),
  }),
  ship: Object.freeze({
    ...Object.fromEntries(['Room1', 'Room2', 'Room3', 'Room4'].map((r) => [r, 'home'])),
    ...Object.fromEntries(Object.entries(SHIP_PUBLIC).map(([k, v]) => [k, Object.freeze(v)])),
  }),
});

const placementKey = (vehicle, location, residentId, slot) => `${vehicle}/${LOCATION_ZONES[vehicle]?.[location] ?? '?'}/${slot}/${RESIDENT_INFO[residentId]?.code ?? residentId}`;

/**
 * 住人の置き場所を引く。戻り値：
 *   { ok: true, zone, home: true, key }                         … 自分の部屋（既存の席）
 *   { ok: true, zone, home: false, placement: {x,y,z,facing,slot}, key }
 *   { ok: false, error: 'unknown-location' | 'missing-zone' | 'missing-placement' | 'not-home-room' }
 */
export function resolvePlacement(vehicle, residentId, location, state = null, minute = null) { // 【Talk400】minute = いまの分
  const zones = LOCATION_ZONES[vehicle];
  const table = RESIDENT_PLACEMENTS[vehicle];
  if (!zones || !table) return { ok: false, error: 'unknown-vehicle' };
  if (!getVehicleLocations(vehicle).includes(location)) return { ok: false, error: 'unknown-location' };
  const zone = zones[location];
  if (!zone) return { ok: false, error: 'missing-zone' };
  const entry = table[location];
  if (!entry) return { ok: false, error: 'missing-placement' };
  if (entry === 'home') {
    const rev = roomEventPlacement(vehicle, residentId, location, state); // 【UATFix】Room の中のイベントの席
    if (rev) return { ok: true, zone, home: false, event: true, placement: rev, key: placementKey(vehicle, location, residentId, rev.slot) };
    const osoji = state?.calendarOverride === CM.OSOJI ? calendarPlacement(vehicle, residentId, location, state) : null; // 【Osoji】Room 1 に 4 人
    if (osoji) return { ok: true, zone, home: false, event: true, calendar: true, placement: osoji, key: placementKey(vehicle, location, residentId, osoji.slot) };
    const visit = VISITOR_PLACEMENTS[vehicle]?.[location]?.[residentId]; // 【FullVoiceV5】ほかの住人の部屋を訪ねる（Room 1 の C・S）
    if (visit && HOME_ROOMS[vehicle][residentId] !== location) return { ok: true, zone, home: false, visitor: true, placement: visit, key: placementKey(vehicle, location, residentId, visit.slot) };
    if (HOME_ROOMS[vehicle][residentId] !== location) return { ok: false, error: 'not-home-room' };
    return { ok: true, zone, home: true, key: placementKey(vehicle, location, residentId, 'home') };
  }
  const cal = calendarPlacement(vehicle, residentId, location, state); // 【YearEnd】年末の限定イベントの席（いちばん先に見る）
  if (cal) return { ok: true, zone, home: false, event: true, calendar: true, placement: cal, key: placementKey(vehicle, location, residentId, cal.slot) };
  const ev = eventPlacement(vehicle, residentId, location, state, minute); // 【FullVoiceV5】イベントの間だけの置き場所
  if (ev) return { ok: true, zone, home: false, event: true, placement: ev, key: placementKey(vehicle, location, residentId, ev.slot) };
  const placement = entry[residentId];
  if (!placement) return { ok: false, error: 'missing-placement' };
  return { ok: true, zone, home: false, placement, key: placementKey(vehicle, location, residentId, placement.slot) };
}

/**
 * 【QA】1 つの乗り物について 1440 分 × 9 人の全数検証（Node でも実行できる）。
 *   unknownLocation / missingZone / missingPlacement / missingResident / notHomeRoom … 件数 0 が合格
 *   overlaps … 同じ時刻に同じ場所にいる 2 人の置き場所が近すぎる（中心間距離 < 体の半径の和。Room は既存の席なので対象外）
 */
export function validateResidentPlacements(vehicle) {
  const out = { vehicle, checked: 0, unknownLocation: [], missingZone: [], missingPlacement: [], missingResident: [], notHomeRoom: [], overlaps: [], locations: new Set(), combos: 0, minDistance: Infinity };
  const seenPair = new Set();
  for (let m = 0; m < MINUTES_PER_DAY; m++) {
    const states = getAllResidentStates(m, vehicle);
    for (const id of RESIDENT_IDS) {
      out.checked++;
      const s = states.find((x) => x.residentId === id);
      if (!s) {
        out.missingResident.push(`${id} ${formatMinutes(m)}`);
        continue;
      }
      out.locations.add(s.location);
      const r = resolvePlacement(vehicle, id, s.location);
      if (!r.ok) {
        const bucket = { 'unknown-location': 'unknownLocation', 'missing-zone': 'missingZone', 'missing-placement': 'missingPlacement', 'not-home-room': 'notHomeRoom' }[r.error] ?? 'missingPlacement';
        out[bucket].push(`${RESIDENT_INFO[id].name} ${formatMinutes(m)} ${s.location}`);
      }
    }
    // 同じ公共エリアに同時にいる住人どうしの距離
    const byLoc = {};
    for (const s of states) (byLoc[s.location] ??= []).push(s.residentId);
    for (const [loc, ids] of Object.entries(byLoc)) {
      if (RESIDENT_PLACEMENTS[vehicle][loc] === 'home') {
        // 【FullVoiceV5】訪問者どうし（Room 1 の C・S）も重ならないこと
        const vis = ids.filter((id) => VISITOR_PLACEMENTS[vehicle]?.[loc]?.[id] && HOME_ROOMS[vehicle][id] !== loc);
        for (let i = 0; i < vis.length; i++) for (let j = i + 1; j < vis.length; j++) {
          const a = VISITOR_PLACEMENTS[vehicle][loc][vis[i]];
          const b = VISITOR_PLACEMENTS[vehicle][loc][vis[j]];
          const d = Math.hypot(a.x - b.x, a.z - b.z);
          if (d < BODY_RADIUS[vis[i]] + BODY_RADIUS[vis[j]]) out.overlaps.push(`${formatMinutes(m)} ${loc} ${vis[i]}+${vis[j]} ${d.toFixed(2)} m`);
        }
        continue;
      }
      for (let i = 0; i < ids.length; i++) {
        for (let j = i + 1; j < ids.length; j++) {
          const sa = states.find((x) => x.residentId === ids[i]); // 【FullVoiceV5】イベントの置き場所も含めて（時刻つき）
          const sb = states.find((x) => x.residentId === ids[j]);
          const a = eventPlacement(vehicle, ids[i], loc, sa, m) ?? RESIDENT_PLACEMENTS[vehicle][loc]?.[ids[i]];
          const b = eventPlacement(vehicle, ids[j], loc, sb, m) ?? RESIDENT_PLACEMENTS[vehicle][loc]?.[ids[j]];
          if (!a || !b) continue;
          const d = Math.hypot(a.x - b.x, a.z - b.z);
          const key = `${loc}:${ids[i]}+${ids[j]}`;
          if (!seenPair.has(key)) {
            seenPair.add(key);
            out.combos++;
            out.minDistance = Math.min(out.minDistance, d);
          }
          if (d < BODY_RADIUS[ids[i]] + BODY_RADIUS[ids[j]]) out.overlaps.push(`${formatMinutes(m)} ${loc} ${ids[i]}+${ids[j]} ${d.toFixed(2)} m`);
        }
      }
    }
  }
  out.locations = [...out.locations];
  out.missingLocationDefs = getVehicleLocations(vehicle).filter((l) => !RESIDENT_PLACEMENTS[vehicle][l] || !LOCATION_ZONES[vehicle][l]);
  out.ok = !out.unknownLocation.length && !out.missingZone.length && !out.missingPlacement.length && !out.missingResident.length && !out.notHomeRoom.length && !out.overlaps.length && !out.missingLocationDefs.length;
  return out;
}

/* ---------------------------------------------------------------------- */
/* 3D への反映（室内 1 つに 1 個）                                          */
/* ---------------------------------------------------------------------- */
const warned = new Set();
const isDev = () => typeof location !== 'undefined' && /[?&]debug=1\b/.test(location.search ?? '');

/**
 * schedule の居場所を RoomCharacter へ反映する。
 *   sync(force) … 分が変わったとき・乗車・DHT.debug.setTime のときだけ呼ぶ（毎フレームは tick が「分」を比べるだけ）。
 *   住人ごとに前回の location を覚え、変わった住人だけ置き直す（同じ location なら dialogue の state だけ更新）。
 * interior 側に要るもの：kind・characters（id → RoomCharacter）・_placeResident(c, seat|null, zone|null, location|null)・_onResidentsPlaced()
 */
export class ResidentPlacer {
  constructor(interior) {
    this.interior = interior;
    this.vehicle = interior.kind;
    this.minute = -1;
    this.current = {}; // id → { location, zone, key, state }
    this.moves = 0; // QA：置き直した回数
  }

  /** 分が変わったときだけ sync（RoomAccess と同じ「分」を見る） */
  tick(minute = getScheduleTime().minutesOfDay) {
    if (minute === this.minute) return false;
    return this.sync(false, minute);
  }

  sync(force = false, minute = getScheduleTime().minutesOfDay) {
    if (!force && minute === this.minute) return false;
    this.minute = minute;
    const I = this.interior;
    let moved = false;
    for (const [id, c] of Object.entries(I.characters)) {
      const state = getResidentState(id, minute, this.vehicle);
      const prev = this.current[id];
      c.schedule = state; // 会話（state.dialogue）は同じ場所でも毎分更新
      if (!state) {
        this._fail(id, minute, 'no-state');
        if (prev?.zone !== null || force) {
          I._placeResident(c, null, null, null);
          moved = true;
        }
        this.current[id] = { location: null, zone: null, key: null, state: null };
        continue;
      }
      const r = resolvePlacement(this.vehicle, id, state.location, state, minute); // 【FullVoiceV5】イベントの置き場所は時刻で変わる
      if (!force && prev && prev.location === state.location && (!r.ok || prev.key === r.key)) {
        prev.state = state;
        continue;
      }
      if (!r.ok) {
        this._fail(id, minute, `${r.error}: ${state.location}`);
        I._placeResident(c, null, null, null); // 黙って Room1 などへ置かない。安全に非表示
        this.current[id] = { location: state.location, zone: null, key: null, state, error: r.error };
        moved = true;
        continue;
      }
      I._placeResident(c, r.home ? c.homeSeat : r.placement, r.zone, state.location); // 【Phase 4B】location も渡す（movement zone の判定）
      this.current[id] = { location: state.location, zone: r.zone, key: r.key, state };
      this.moves++;
      moved = true;
    }
    if (moved || force) I._onResidentsPlaced?.();
    return moved;
  }

  _fail(id, minute, why) {
    const k = `${this.vehicle}:${id}:${why}`;
    if (warned.has(k)) return;
    warned.add(k);
    const msg = `[residents] Phase 4A placement: ${this.vehicle} ${id} ${formatMinutes(minute)} ${why} → hidden`;
    if (isDev()) console.error(msg);
    else console.warn(msg);
  }

  /** Debug / QA：住人ごとの schedule location・実際の区画・置き場所 */
  snapshot() {
    const I = this.interior;
    return Object.entries(I.characters).map(([id, c]) => {
      const cur = this.current[id] ?? {};
      const p = c.group.position;
      const actualZone = c.unplaced ? null : I.zoneAt(p.x, p.z).id;
      return {
        id,
        code: RESIDENT_INFO[id]?.code ?? id,
        schedule: cur.location ?? null,
        expectedZone: cur.zone ?? null,
        roomId: c.unplaced ? null : c.roomId, // zone ownership（culling・mixer の判定元）
        actualZone, // モデルの位置から求めた区画
        placement: cur.key ?? null,
        pos: [+p.x.toFixed(3), +p.y.toFixed(3), +p.z.toFixed(3)],
        facing: +c.facing.toFixed(3),
        visible: c.group.visible,
        unplaced: !!c.unplaced,
        dialogue: c.schedule?.dialogue ?? null,
      };
    });
  }

  dispose() {
    this.current = {};
    this.minute = -1;
  }
}
