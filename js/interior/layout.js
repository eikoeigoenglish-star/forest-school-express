/**
 * interior/layout.js — 【v12】FOREST SCHOOL EXPRESS 車内の配置（寸法・部屋・ゾーン）
 * ---------------------------------------------------------------------------
 * 座標（メートル。MAP の km とは無関係）
 *   X … 列車の長手方向。列車は -X へ進む（-X = 先頭、+X = 最後部）
 *   Z … 車体の幅方向。z = 0 が右舷（starboard）側の車窓、+Z 側が左舷（port side）
 *       ※ -X を向くと左手が +Z。廊下は左舷側（z = 3.1〜4.3）を通る
 *   Y … 上（床 = 0）
 *
 *   ← 先頭(-X)                                                              最後部(+X) →
 *   ┌CREW┐┌──Room 1──┐┌──Room 2──┐┌──Room 3──┐┌(配膳室)┐┌──── Dining & Lounge ────┐
 *   │ROOM││ リンさん ││  4 匹    ││ (空き)   ││        ││ ﾎﾛｸﾞﾗﾑ [空き] 大テーブル ラウンジ│
 *   └────┘└───🚪───┘└───🚪───┘└───🚪───┘└────────┘│ 本棚  【Phase A】+3.6 m カウンター│パノラマ
 *   ═══════════════════ 廊下（左舷側）══════════════════🚪 ← 入口（左舷・先頭側）   │ 車窓
 *                                                          └──────────────────────────┘
 *
 * Room 2 は v11 の「Room 1」をそのまま（座標も同じ x = -2.1〜+2.1）。
 */

export const H = 2.6; // 個室・廊下の天井高
export const WALL = 0.12; // 壁の厚さ

/** 個室の共通寸法（cx = 部屋の中心 x からの相対） */
export const COMP = {
  hw: 2.1, // 半幅（x 方向）
  depth: 3.0, // z = 0〜3.0
  pitch: 4.32, // 部屋の間隔（4.2 + 壁 0.12）
};
export const WIN = { rx0: -1.3, rx1: 1.3, y0: 0.92, y1: 2.12 }; // 個室の車窓（cx 相対）
export const DOOR = { rx0: 0.15, rx1: 1.05, h: 2.05, slide: 0.98 }; // 個室の引き戸（cx 相対）。+X へスライド
export const BENCH = { x0: 1.42, x1: 2.1, z1: 1.98, seatTop: 0.5 }; // 左右対称（cx 相対、左は反転）
export const TABLE = { hx: 0.56, z1: 0.86, top: 0.76 };
/**
 * 【Room1Desk】Room 1（リンさん）の仕事スペースと簡易ベッド（cx 相対）。Room 2・3 は従来どおり
 *   後方側（+X）のベンチを撤去 → オフィスチェア（腰の位置 chair・正面 = -X）。窓際のテーブルを chair の前へ寄せる（tableDx）
 *   先頭側・廊下側の角の本棚（＋鉢植え）を撤去 → 簡易ベッド（長手方向 = 列車の進行方向 X。頭は先頭側の壁）
 *   bedSlot：ベッドの上（将来、赤ちゃん猿（Cさん）が跳ねる場所。掛け布団の上面の中央）
 */
export const ROOM1_DESK = Object.freeze({
  chair: Object.freeze({ dx: 1.8, z: 0.52 }), // 腰の位置（テーブルの手前の端から 0.39 m。座面の前の端はテーブルの端から 0.09 m 手前・膝は天板の下）
  tableDx: 0.85, // テーブルの中心（x = cx + 0.85。範囲 cx + 0.29〜1.41。台座の円盤は cx + 1.12 まで＝リンさんの靴の先 cx + 1.15 の手前）
  laptop: Object.freeze({ dx: 1.29, z: 0.52 }), // 本体の中心（手前の端 cx + 1.395 はテーブルの端から 0.015 m 内側・腰から 0.405 m）
  bed: Object.freeze({ rx0: -2.02, rx1: -0.34, z0: 2.2, z1: 2.92 }), // 1.68 × 0.72 m（頭の板 0.07 m が先頭側の壁の手前に出る）
});

/** 個室の一覧（住人は characters.js の ROOM_CHARACTERS[id]） */
export const COMPARTMENTS = [
  { id: 'room1', label: 'Room 1', cx: -COMP.pitch, seed: 11 },
  { id: 'room2', label: 'Room 2', cx: 0, seed: 2024 },
  { id: 'room3', label: 'Room 3', cx: COMP.pitch, seed: 37 },
];

export const CORRIDOR = { x0: -8, x1: 9.0, z0: 3.1, z1: 4.3 };

/**
 * 【v16】View Room（Upper Deck の前面展望室）と、先頭側の横通路・Lower Deck への階段
 *
 *   ← 先頭(-X)
 *   ┌──────── View Room ────────┐┌横┐┌── Room 1 ──
 *   │ 前面展望窓   ソファー        ▣棚││通││
 *   │(x=-13.3)                   入口  路││
 *   │                         ┌▤階段┘│  │└──🚪────
 *   └─────────────────────────┴──────┘══ 廊下（左舷）══
 *   運転席は Upper Deck には無い（View Room の下の Lower Deck。階段はチェーンで閉鎖、Lower Deck は作らない）
 */
export const VIEW = {
  x0: -13.3, // 前面展望窓の内面（床の高さ）
  x1: -8.12, // 後ろの壁（横通路との境）の内面
  z0: 0,
  z1: 4.3,
  rearWall: -8.0, // 後ろの壁の横通路側の面（= CORRIDOR.x0）
  door: { z0: 1.05, z1: 2.55, h: 2.2 }, // 横通路からの入口（扉の無いアーチ）
  cabinet: { x0: -9.0, z0: 0, z1: 0.9 }, // 後ろの右舷の角の造り付け棚（見取り図の右上の四角）
  winS: { x0: -12.95, x1: -9.35 }, // 右舷の窓
  winP: { x0: -12.95, x1: -10.35 }, // 左舷の窓（階段の手前まで）
  win: { y0: 0.93, y1: 2.3 },
};
/** Lower Deck への階段（View Room の後ろの左舷の角。廊下の突き当たりから -X へ降りる） */
export const STAIR = {
  x0: -9.98, // 段の先端（9 段 × 0.22 m）
  x1: -8.0, // 降り口（廊下の突き当たり）
  z0: 3.1,
  z1: 4.3,
  top: -8.0, // 1 段目の縁（降り口）
  run: 0.22,
  rise: 0.22,
  steps: 9,
  chainX: -8.14, // チェーンを張る位置（1 段目の上）
};
/** 先頭側の横通路（廊下の突き当たり → View Room の入口）。Room 1 の前の壁との間 */
export const CROSS = { x0: -8.0, x1: -6.54, z0: 0, z1: 3.1 };

/**
 * 【Phase A】Dining & Lounge の延長：長手方向（+X = 最後部側）へ 1 区画。
 *   1 区画 = 右舷の大きな窓のピッチ 3.6 m（v12 の窓 13.8 → 17.4）。幅（z）・天井高は変えない。
 *   前の壁・入口・本棚・ホログラムは据え置き。x ≥ LOUNGE_SHIFT_X（ホログラムの像の端 〜 大テーブルの手前）の
 *   既存の家具・住人の席・料理の slot は、そのまま +LOUNGE_BAY 平行移動する（lounge.js・residentplacement.js・mealprops.js）。
 *   空いた x ≈ 11.6〜15.5 の右舷側が、将来の季節装飾用の空き床（Phase A では何も置かない）。
 */
export const LOUNGE_BAY = 3.6;
export const LOUNGE_SHIFT_X = 11.5;

/** Dining & Lounge（最後部の車両。車体の全幅） */
export const LOUNGE = {
  x0: 9.12, // 前の壁（x = 9.0〜9.12）の内面
  x1: 21.12 + LOUNGE_BAY, // 最後部の壁の内面（【Phase A】v12〜の 21.12 + 1 区画 = 24.72）
  z0: 0,
  z1: 4.3,
  wallTop: 2.35, // 側壁の上端（ここから丸い天井）
  crown: 2.98, // 天井の頂
};
/** 入口：前の壁の左舷側（廊下の突き当たり）。ラウンジ側の面を -Z へスライド */
export const LOUNGE_DOOR = { z0: 3.25, z1: 4.15, h: 2.05, slide: 0.98 };

/** ラウンジの丸い天井の高さ（z の関数） */
export function loungeCeil(z) {
  // 円筒の一部（lounge.js の天井と同じ円）
  const zc = (LOUNGE.z0 + LOUNGE.z1) / 2;
  const chord = LOUNGE.z1 - LOUNGE.z0 + 2 * WALL;
  const s = LOUNGE.crown - LOUNGE.wallTop;
  const R = (chord * chord) / 4 / (2 * s) + s / 2;
  const dz = Math.min(chord / 2, Math.abs(z - zc));
  return LOUNGE.crown - R + Math.sqrt(R * R - dz * dz);
}

/** 歩けるゾーン（HUD の表示名・カメラの天井・照明の切替に使う） */
export const ZONES = [
  { id: 'viewroom', label: 'View Room', x0: VIEW.x0, x1: VIEW.x1 + 0.06, z0: VIEW.z0, z1: VIEW.z1, ceil: () => H },
  ...COMPARTMENTS.map((c) => ({ id: c.id, label: c.label, x0: c.cx - COMP.hw, x1: c.cx + COMP.hw, z0: 0, z1: COMP.depth, ceil: () => H })),
  { id: 'corridor', label: 'Corridor', x0: CORRIDOR.x0, x1: CORRIDOR.x1, z0: CORRIDOR.z0 - 0.12, z1: CORRIDOR.z1, ceil: () => H },
  { id: 'corridor', label: 'Corridor', x0: CROSS.x0 - 0.06, x1: CROSS.x1, z0: CROSS.z0, z1: CROSS.z1, ceil: () => H }, // 【v16】先頭側の横通路
  { id: 'lounge', label: 'Dining & Lounge', x0: LOUNGE.x0 - 0.13, x1: LOUNGE.x1, z0: LOUNGE.z0, z1: LOUNGE.z1, ceil: loungeCeil },
];

export function zoneAt(x, z) {
  for (const zn of ZONES) if (x >= zn.x0 && x <= zn.x1 && z >= zn.z0 && z <= zn.z1) return zn;
  // 境目（扉の敷居など）：いちばん近いゾーン
  let best = ZONES[0];
  let bd = Infinity;
  for (const zn of ZONES) {
    const dx = Math.max(zn.x0 - x, 0, x - zn.x1);
    const dz = Math.max(zn.z0 - z, 0, z - zn.z1);
    const d = dx * dx + dz * dz;
    if (d < bd) {
      bd = d;
      best = zn;
    }
  }
  return best;
}

/** 【v16】ゾーンの一覧（現在地メニュー用。id の重複を除いた並び） */
export const MENU_ZONES = ['viewroom', 'room1', 'room2', 'room3', 'corridor', 'lounge'].map((id) => ZONES.find((z) => z.id === id));

/** 【v16】Lower Deck への階段（入れない）。旧 v12〜v15 の「CREW ROOM」の扉は View Room と階段に置き換え */
export const CREW_DOOR = { id: 'crew', label: 'CREW ONLY', note: 'この先は Lower Deck（運転室）です。乗務員以外は立ち入れません。' };

/** 乗車したときの出発点（Room 2 の扉の前） */
/** 【v17】乗車したときの出発点 = Dining & Lounge（ホログラム投影機の前。現在地メニューの lounge と同じ位置・向き） */
export const SPAWN = { x: 10.75, z: 2.6, heading: 0, pitch: -3 };
/** v16 までの出発点（Room 2 の中央）。現在地メニューの Room 2 の移動先として残す */
const ROOM2_POINT = { x: 0.6, z: 1.75, heading: 0 };

/**
 * 【v14】左上の現在地メニューから瞬時に移動する先（葉っぱの位置と、見る方向の点）
 *   id は ZONES の id。heading は (lookX, lookZ) を向く向きとして train.js が計算する。pitch は視線の上下 [度]（省略 = 既定の -14°）
 *   Room 2 は v16 までの乗車時の出発点（ROOM2_POINT）。【v17】乗車時の出発点（SPAWN）は lounge と同じ。
 */
export const JUMP_POINTS = {
  viewroom: { x: -12.25, z: 2.05, lookX: -14, lookZ: 2.05, pitch: -8 }, // 【v16】ソファーの前から前面展望窓の方へ
  room1: { x: COMPARTMENTS[0].cx + 0.15, z: 1.95, lookX: COMPARTMENTS[0].cx + 1.8, lookZ: 0.52 }, // リンさんの方へ（【Room1Desk】旧 lookX: cx + 1.72, lookZ: 1.3。オフィスチェアの位置へ）
  room2: { ...ROOM2_POINT },
  room3: { x: COMPARTMENTS[2].cx + 0.9, z: 2.25, lookX: COMPARTMENTS[2].cx - 0.9, lookZ: 1.0 }, // 扉から入ったところ。本棚の前の仔馬・窓側の猫の方へ
  corridor: { x: 0.6, z: (CORRIDOR.z0 + CORRIDOR.z1) / 2, lookX: CORRIDOR.x1, lookZ: (CORRIDOR.z0 + CORRIDOR.z1) / 2 }, // ラウンジの方へ
  lounge: { x: 10.75, z: 2.6, lookX: 10.75, lookZ: 0.6, pitch: -3 }, // ホログラム投影機の前。1.4 倍の像の上端まで入るよう視線は水平に近く
};
