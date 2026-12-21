/**
 * config.js — アセットパス・カメラプリセットなど「データ的な設定」を集約
 *
 * パスはすべて import.meta.url 基準の相対URLで解決する。
 * → GitHub Pages のプロジェクトサイト（https://<user>.github.io/<repo>/）でも、
 *   ルート直下でも、ローカルの python -m http.server でも同じように動く。
 */

const ROOT = new URL('../', import.meta.url); // js/ の 1 つ上 = サイトのルート

/** サイトルートからの相対パス → 絶対URL文字列 */
export const asset = (rel) => new URL(rel, ROOT).href;

export const ASSETS = {
  terrainManifest: asset('data/terrain/manifest.json'),
  terrainDir: asset('data/terrain/'),
  terrainDetail: asset('data/terrain/detail/manifest.json'), // v10: 東京湾岸・米子・鳴門・瀬戸大橋・しまなみ・関門の詳細地形（tools/terrain_detail/build_detail.py）
  places: asset('data/places.json'),
  cities: asset('data/cities.json'), // 人口10万人以上の都市（都市メッシュ・市街地色・ラベル）
  stations: asset('data/stations.json'), // 【Omiya】大宮〜鹿児島中央の新幹線駅（全48駅。旧：東京〜 46駅）
  landmarks: asset('data/landmarks.json'), // ランドマーク（モデルは js/landmarks.js）
  landmarksV8: asset('data/landmarks-v8.json'), // v8: 全国ランドマーク・灯台 13 件（モデルは js/landmarks-japan.js。tools/landmarks/build_v8.py が生成）
  mapPointsV11: asset('data/map-points-v11.json'), // 【MapV11】MAP に見える地点の追加（館山・鴨川・茂原・銚子・三浦・近江八幡＝都市 town、猿島＝ランドマークの小島）。停車駅・ルートには入れない
  landmarksV10: asset('data/landmarks-v10.json'), // v10: 詳細地形に合わせた橋（大鳴門橋・瀬戸大橋・しまなみ海道 7 橋・関門橋・レインボーブリッジ・ゲートブリッジ）・追加ランドマーク
  urbanManifest: asset('data/urban/manifest.json'), // 【City】4 大都市圏の都市景観（範囲。各都市のデータは近づいたときに読む。tools/urban/build_urban.py が生成）
  water: asset('data/water.json'), // v3: 湖沼・河川（地形の加工と同時に tools/water.py が生成）
  journey: asset('data/routes/journey.json'), // v5: DHT EXPRESS 全行程（新幹線・鹿児島接続・フェリー。tools/route/build_routes.py が生成）
  locations: asset('data/routes/locations-1km.json'), // v15: 0〜2092 km の 1 km ごとの現在地（【Omiya】tools/route/build_omiya_locations.py が大宮起点で生成）
  scenerySegments: asset('data/scenery/segments.json'), // v15: 車窓景観の区間（累積 km → scene ID）
  sceneryPresets: asset('data/scenery/presets.json'), // v15: 車窓景観 preset（左右の近景・遠景・海の色）

  // v7: FOREST SCHOOL の列車・船（GLB。塗装は js/livery.js が読み込み後に適用）
  models: {
    train: asset('models/forest-school-train.glb'),
    ship: asset('models/forest-school-ship.glb'),
    // 将来：characters/squirrel.glb などをここへ
  },
};

/**
 * カメラプリセット
 *  lat/lon  : 注視点
 *  dist     : 俯瞰時のカメラ距離 [km]
 *  polar    : 俯瞰角（真上=0°, 水平=90°）
 *  azimuth  : 方位（0° = 南から北を見る, 90° = 東から西を見る）
 */
/** v9: 通常 UI の CAMERA に出す 6 件（他のプリセットは内部データとして残す。DHT.presets・URL からは使える） */
export const HUD_PRESET_IDS = ['all', 'tokyo-center', 'kansai', 'fukuoka', 'kagoshima', 'okinawa'];

export const CAMERA_PRESETS = [
  { id: 'all', label: '全体俯瞰', lat: 30.9, lon: 132.4, dist: 1800, polar: 30, azimuth: 0 },
  // v5: 大宮 → 東京 → 鹿児島中央 → 那覇（DHT EXPRESS 全行程）を一望
  { id: 'dht-route', label: 'DHT ROUTE 全体', lat: 30.75, lon: 133.6, dist: 1900, polar: 24, azimuth: 0 },
  { id: 'tokyo', label: '東京付近', lat: 35.62, lon: 139.72, dist: 150, polar: 58, azimuth: 205 },
  { id: 'tokai', label: '名古屋〜東海', lat: 35.0, lon: 137.6, dist: 260, polar: 56, azimuth: 175 },
  { id: 'kansai', label: '関西', lat: 34.72, lon: 135.55, dist: 190, polar: 56, azimuth: 195 },
  { id: 'chugoku', label: '中国地方', lat: 34.85, lon: 132.9, dist: 330, polar: 52, azimuth: 170 },
  { id: 'nkyushu', label: '北部九州', lat: 33.55, lon: 130.6, dist: 200, polar: 56, azimuth: 160 },
  { id: 'kagoshima', label: '鹿児島', lat: 31.6, lon: 130.62, dist: 110, polar: 60, azimuth: 200 },
  { id: 'amami', label: '鹿児島〜奄美', lat: 29.75, lon: 129.95, dist: 720, polar: 48, azimuth: 205 },
  { id: 'okinawa', label: '沖縄', lat: 26.5, lon: 127.95, dist: 170, polar: 58, azimuth: 200 },
  // ---- 都市・駅・ランドマークを近くで見るためのプリセット ----
  { id: 'tokyo-center', label: '東京都心', lat: 35.685, lon: 139.765, dist: 26, polar: 62, azimuth: 200 },
  { id: 'nagoya', label: '名古屋', lat: 35.172, lon: 136.892, dist: 22, polar: 60, azimuth: 190 },
  { id: 'kyoto-osaka', label: '京都・大阪', lat: 34.83, lon: 135.58, dist: 75, polar: 58, azimuth: 215 },
  { id: 'setouchi', label: '岡山・瀬戸大橋', lat: 34.52, lon: 133.84, dist: 55, polar: 58, azimuth: 185 },
  { id: 'hiroshima', label: '広島・宮島', lat: 34.36, lon: 132.40, dist: 45, polar: 58, azimuth: 160 },
  { id: 'kanmon', label: '関門海峡・福岡', lat: 33.75, lon: 130.66, dist: 95, polar: 56, azimuth: 200 },
  { id: 'kumamoto', label: '熊本', lat: 32.80, lon: 130.70, dist: 22, polar: 60, azimuth: 200 },
  // ---- v4: 地形（実測 DEM）確認用 ----
  { id: 'kofu-misaka', label: '甲府・御坂・富士五湖', lat: 35.55, lon: 138.70, dist: 62, polar: 66, azimuth: 225 },
  { id: 'boso', label: '房総半島南部', lat: 35.10, lon: 139.98, dist: 42, polar: 68, azimuth: 200 },
  { id: 'miura', label: '三浦半島', lat: 35.24, lon: 139.64, dist: 32, polar: 64, azimuth: 180 },
  { id: 'tanzawa-hakone', label: '丹沢・箱根', lat: 35.36, lon: 139.08, dist: 70, polar: 62, azimuth: 110 },
  // v9: 折りたたみ CAMERA 用（福岡市街。一覧の末尾に追加したので既存の番号・順序は変わらない）
  { id: 'fukuoka', label: '福岡', lat: 33.59, lon: 130.40, dist: 40, polar: 60, azimuth: 200 },
];

export const WORLD_BOUNDS = { minX: -1100, maxX: 1000, minZ: -900, maxZ: 900 };
