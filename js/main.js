/**
 * main.js — エントリポイント
 * ---------------------------------------------------------------------------
 * 構成（モジュール分離）
 *   geo.js         座標変換（緯度経度 ⇔ ワールド）
 *   config.js      アセットパス・カメラプリセット
 *   terrain.js     地形タイル・LOD・標高サンプリング
 *   environment.js 空・海・ライト・フォグ
 *   camera.js      カメラ生成・プリセット変換・滑らか移動
 *   controls.js    MAP VIEW / EXPLORE VIEW の操作
 *   labels.js      地名ラベル（HTML）
 *   cities.js      都市メッシュ（InstancedMesh・距離LOD）と市街地の色付け
 *   stations.js    新幹線駅（【Omiya】大宮〜鹿児島中央 48駅）のマーカーとデータ
 *   landmarks.js   ランドマーク（基本形状で作った簡略モデル）
 *   water.js       湖沼・河川（v3。水面メッシュ 2 つ・水域マスク・ラベル）
 *   meshkit.js     部品の結合・乱数などの小道具
 *   ui.js          HUD
 *   route.js       v5: 距離ベースのルートエンジン（論理 km → 3D 位置。Journey / RailRoute / FerryRoute）
 *   journey.js     v5: ルート線・10km 発光ノード・寄港地の表示
 *   livery.js      v7: FOREST SCHOOL の列車・船の塗装（GLB 読み込み後にマテリアルを差し替え）
 *   vehicles.js    v7: 列車・船の配置と「昨日 → 今日」の移動アニメーション
 *   progress.js    v7: DHT 進捗 API（GAS。fetch → 失敗時 JSONP）と進捗パネル
 *   boarding.js    v11/v12: 列車クリック → 乗車確認 → FOREST SCHOOL EXPRESS の車内（interior/*）⇔ MAP
 *   guide.js       v15: 1 km ごとの現在地（data/routes/locations-1km.json）と「次は / まもなく / ただ今」の駅・港案内
 *   sceneryplan.js v15: 累積 km → 車窓景観 scene（data/scenery/segments.json・presets.json）と境界のクロスフェード
 *   scheduleclock.js Phase 1: 住人スケジュール用の時刻（?time=HHMM で固定。timeMode とは独立）→ getScheduleTime()
 *   scheduledebug.js Phase 1: SCHEDULE DEBUG 枠（?debug=1 のときだけ。MAP / Train / Ship で共通）
 *   residentschedule.js Phase 2: 住人 9 人の時刻別 state（場所・LOCK・SLEEP・セリフ）。3D はまだ動かさない
 *                     Phase 2.5: 列車・船で別の schedule。乗り物は室内 = boarding.kind、MAP = vehicles.plan.ship.active（既存）
 *   journeystate.js  Phase 4F-1: 日付（GSS today）× 累積 km → journey state（PRELAUNCH_EMPTY / PRELAUNCH_READY /
 *                     TRAIN_JOURNEY / SHIP_JOURNEY / JOURNEY_COMPLETE）。Train / Ship / resident / 景色 / Ship ボタンはこの結果だけを使う
 *   calendarmode.js  Phase 4F-6: calendar special resident mode（2027-01-01 の TRAIN_JOURNEY だけ New Year's Day mode）。
 *                     Journey State とは分離。resident mode だけを差し替える（距離・景色・Ship ボタンは変えない）
 *
 * シーングラフ
 *   scene
 *    ├─ environment (sky, sea-surface, seabed, lights)
 *    ├─ terrain     (coarse_*, hi_* タイル)
 *    ├─ cities      (city_* … 64km チャンクごとの InstancedMesh)
 *    ├─ stations    (station-platforms, station-pins … InstancedMesh 2つ)
 *    ├─ landmarks   (landmark_* … 1件 = 1 Mesh)
 *    ├─ water       (lakes, rivers … 全湖・全河川で Mesh 2 つ)   ← v3
 *    ├─ journey     (route-* 線 5 本 + route-nodes 1 つ)          ← v5 DHT EXPRESS ルート
 *    ├─ actors      (dht-vehicles: vehicle-train / vehicle-ship)  ← v7。将来：9体のキャラクター GLB もここへ
 *    └─ fx          ← 将来：演出・パーティクル
 */
import * as THREE from 'three';
import { ASSETS, CAMERA_PRESETS, HUD_PRESET_IDS, asset } from './config.js'; // 【City】asset：都市圏データの URL
import { TerrainSystem, setUrbanField } from './terrain.js';
import { CitySystem } from './cities.js';
import { UrbanSystem } from './urban.js'; // 【City】4 大都市圏の鉄道網・道路・公園・地区ごとの建物
import { StationSystem } from './stations.js';
import { LandmarkSystem } from './landmarks.js';
import { WaterSystem } from './water.js';
import { loadJourney } from './route.js';
import { JourneyLayer } from './journey.js';
import { Environment } from './environment.js';
import { createCamera, CameraRig, presetToView, presetToExploreView } from './camera.js';
import { MapController, ExploreController } from './controls.js';
import { PlaceLabels } from './labels.js';
import { UI } from './ui.js';
import { VehicleSystem } from './vehicles.js';
import { loadProgress, loadDhtApi, ProgressHud } from './progress.js';
import { TimeOfDay } from './timeofday.js';
import { VehicleFollowController } from './vehiclecam.js';
import { LighthouseBeacons } from './lighthouses.js';
import * as geo from './geo.js';
import { Boarding } from './boarding.js';
import { isTouchUI } from './device.js';
import { LocationGuide } from './guide.js';
import { SceneryPlan } from './sceneryplan.js';
import * as schedule from './scheduleclock.js';
import * as residents from './residentschedule.js';
import { ScheduleDebug } from './scheduledebug.js';
import * as journeyState from './journeystate.js';
import * as journeyResidents from './journeyresidents.js';
import * as calendarMode from './calendarmode.js';
import * as seasonal from './seasonaltheme.js'; // 【Phase C】季節テーマ（Journey State の date から。Train / Ship の装飾が読む）
import { setPersonalItemsDate } from './interior/personalitems.js'; // 【Final:items】居室の私物（2027-01-02 以降。同じ effective date）
import { setSpecialDialoguesDate } from './collection/specialdialogues.js'; // 【Final:specialDate】限定会話の公開判定（?date= ＞ GSS today）
import { SnapshotFraming, SNAPSHOT_LAYOUTS } from './snapshotframing.js'; // 【Snapshot】景観ペインの中央に車両を見せる投影のずらし
import { BoardingHint, createBoardingHintElement } from './boardinghint.js'; // 【UX】止まって乗れる状態が 2 秒続いたら乗車案内
import { initAudioSystem } from './audio/audiosystem.js'; // 【Voice】フルボイス（設定・manifest・会話ボイス・BGM の状態）
import { WebAudioBackend } from './audio/webaudiobackend.js'; // 【Voice】
import { AudioSettingsUI } from './audio/settingsui.js'; // 【Voice】歯車 → 音声設定モーダル
import { initPortal } from './portal/portal.js'; // 【Portal】ホログラムの車内エンタメポータル
import { initDialogueCollection, getDialogueCollection } from './collection/dialoguecollection.js'; // 【Collection】DIALOGUE COLLECTION
import { TimeControl } from './timecontrol.js'; // 【Collection】TIME SETTINGS
import { BGM_SOURCES } from './audio/bgm.js'; // 【Voice】【BGM】BGM の音源（MAP / Train・Ship）
import { framePacer } from './framepacer.js'; // 【Perf】描画は最大 60 回 / 秒・操作がなければ 30 回 / 秒
import { parsePerfParams } from './perfparams.js'; // 【Perf3】?aa=0・?pr=・?idle=・?fps= で負荷を試す

const canvas = document.getElementById('scene');
const perf = parsePerfParams(location.search); // 【Perf3】付けなければ既定値【Perf4】（aa なし・pr 1.25・idle 3 秒・車内 fps 45。旧：aa あり・pr 1.5・idle 10 秒・fps 60）

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: perf.aa, // 【Perf3】?aa=0 で切る（旧：true）【Perf4】既定は切る。?aa=1 で入れる
  powerPreference: 'high-performance',
  logarithmicDepthBuffer: true, // 地表 10m 〜 地平線 数千km を1つのカメラで扱うため
  stencil: true, // v5: ルートの発光帯を 1 ピクセル 1 回だけ描く（細かい線分の重なりで白飛びしないように）
});
renderer.setPixelRatio(Math.min(devicePixelRatio, perf.pr)); // 【Perf】描画解像度の上限（旧：1.75。Retina の PC で描く画素数が約 3/4 に）【Perf3】?pr= で変えられる（既定 1.5）
renderer.setSize(innerWidth, innerHeight, false);

const scene = new THREE.Scene();
const camera = createCamera();
scene.add(camera);

const env = new Environment(scene, { pixelRatio: renderer.getPixelRatio() }); // 【MapV11】星の大きさを画面の px でそろえる
let visualClock = null; // 【TimeLook】TIME SETTINGS の時刻（下の Collection ブロックで設定。それまでは実時間）
const tod = new TimeOfDay(env, { now: () => (visualClock ? visualClock() : Date.now()) }); // v8: MORNING / DAY / EVENING / NIGHT（明石市の日出・日没、JST）【TimeLook】判定の時刻は TIME SETTINGS と共通
const terrain = new TerrainSystem({ dir: ASSETS.terrainDir, manifestUrl: ASSETS.terrainManifest, detailManifestUrl: ASSETS.terrainDetail });
scene.add(terrain.group);

// 都市・駅・ランドマーク（地形とは別グループ：将来の Raycaster で対象を選びやすい）
const cities = new CitySystem(terrain);
const stations = new StationSystem(terrain);
const landmarks = new LandmarkSystem(terrain);
const water = new WaterSystem(terrain);
const journeyLayer = new JourneyLayer(terrain, { urbanAt: (x, z) => cities.densityAt(x, z) }); // v5
scene.add(cities.group, stations.group, landmarks.group, water.group, journeyLayer.group);
const urban = new UrbanSystem(terrain, cities); // 【City】（ラベルは下の labels を渡す。都市圏のデータを読んだときに足す）
scene.add(urban.group); // 【City】
const beacons = new LighthouseBeacons(terrain, landmarks); // v8: 灯台 13 件の灯火（夕方・夜）
scene.add(beacons.group);

const actors = new THREE.Group();
actors.name = 'actors';
const fx = new THREE.Group();
fx.name = 'fx';
scene.add(actors, fx);

// v7: FOREST SCHOOL の列車・船。進捗 API は起動と同時に取りに行く（地形の読み込みを待たない）
const vehicles = new VehicleSystem(terrain, { renderer, urbanAt: (x, z) => cities.densityAt(x, z) });
actors.add(vehicles.group);
vehicles.attachTags(document.getElementById('labels-layer'));
const progressPromise = loadProgress().then(
  (r) => r,
  (e) => ({ error: e }),
);
// v15: 1 km 現在地データ・車窓景観の区間（小さな JSON。地形の読み込みと並行して取りに行く）
const guide = new LocationGuide();
const guidePromise = guide.load(ASSETS.locations).catch((e) => console.warn('[guide] 現在地データを読み込めませんでした', e));
const sceneryPlan = new SceneryPlan();
const sceneryPromise = sceneryPlan.load(ASSETS.scenerySegments, ASSETS.sceneryPresets).catch((e) => console.warn('[scenery] 車窓区間を読み込めませんでした', e));

const rig = new CameraRig(camera);
const mapCtl = new MapController(camera, canvas, terrain);
const exploreCtl = new ExploreController(camera, canvas, terrain);
const follow = new VehicleFollowController(camera, canvas, terrain, vehicles); // v8: VEHICLE VIEW
const labels = new PlaceLabels(document.getElementById('labels-layer'), terrain);
urban.labels = labels; // 【City】

let mode = 'vehicle'; // v8: 初期表示は VEHICLE VIEW（列車・船の準備ができたら追跡を開始）
let vehicleReady = false;

const ui = new UI({
  // v9: 通常 UI の CAMERA は 6 件だけ（全プリセットは DHT.presets に残す）
  presets: HUD_PRESET_IDS.map((id) => CAMERA_PRESETS.find((p) => p.id === id)).filter(Boolean),
  onMode: (m) => setMode(m),
  // v13: EXPLORE VIEW 中にタッチ UI へ切り替わったら（外付けマウスを外したタブレットなど）MAP VIEW へ戻す
  onTouchUI: (touch) => touch && mode === 'explore' && queueMicrotask(() => setMode('map')),
  onVehicle: (kind) => followVehicle(kind),
  onPreset: (p) => goPreset(p),
  onToggleLabels: () => {
    labels.setVisible(!labels.visible);
    return labels.visible;
  },
  onToggleCity: () => {
    cities.setVisible(!cities.visible);
    urban.setVisible(cities.visible); // 【City】都市圏の景観も同じ切り替え
    return cities.visible;
  },
  onToggleRoute: () => {
    journeyLayer.setVisible(!journeyLayer.visible);
    labels.setTypeVisible(['routekm', 'routeend', 'port'], journeyLayer.visible);
    return journeyLayer.visible;
  },
});
exploreCtl.onLockChange = (l) => ui.setLocked(l);

/* ---------------------------------------------------------------------- */
/* v11: FOREST SCHOOL EXPRESS / Room 1（列車クリック → 乗車確認 → 車内）      */
/*      Room 1 表示中は MAP の更新・描画を止め、入力だけを一時停止して戻す     */
/* ---------------------------------------------------------------------- */
let mapPaused = null;
const boarding = new Boarding({
  renderer,
  canvas,
  camera,
  vehicles,
  canBoard: () => vehicleReady && !rig.animating && (mode === 'map' || mode === 'vehicle'),
  timeMode: () => tod.mode, // v12: 車窓・室内照明は morning / day / evening / night に対応（interior/looks.js）
  // v15: 車窓の景観は「いまの累積 km」の scene（timeMode とは独立）。再生中・再生後の列車・船の km
  journeyKm: () => vehicles.liveKm ?? app.progress?.progress?.currentKm ?? 0,
  // 【Phase 4F-1】乗り物ごとの車窓 km と景色の流れ（journey state から。乗れない乗り物は null）・乗れるか
  journeyScenery: (kind) => journeyScenery(kind),
  vehicleAvailable: (kind) => !!(app.journeyState && (kind === 'ship' ? app.journeyState.shipAvailable : app.journeyState.trainAvailable)),
  sceneryPlan: () => (sceneryPlan.ready ? sceneryPlan : null),
  refreshTime: () => tod._check(), // v12: 車内にいる間も 30 秒ごとに時刻から時間帯を判定（MAP の更新は止めたまま）
  suspendMap: () => {
    mapPaused = { map: mapCtl.controls.enabled, follow: follow.enabled };
    mapCtl.disable();
    follow.enabled = false; // 追跡の状態（向き・ずらし・距離）は保持したまま止める
  },
  resumeMap: () => {
    if (!mapPaused) return;
    if (mapPaused.map) mapCtl.controls.enabled = true;
    if (mapPaused.follow && mode === 'vehicle') follow.enabled = true;
    mapPaused = null;
  },
});

/* ---------------------------------------------------------------------- */
/* モード切替                                                               */
/* ---------------------------------------------------------------------- */

function setMode(next) {
  if (next === mode || rig.animating) return;
  if (next === 'explore' && isTouchUI()) return; // v13: タッチ端末には EXPLORE VIEW を出さない（キーボード + マウス前提）
  ui.setActivePreset(null);
  if (mode === 'vehicle') follow.disable();
  if (next === 'vehicle') {
    mapCtl.disable();
    exploreCtl.disable();
    mode = 'vehicle';
    ui.setMode(mode);
    enterVehicleView();
    return;
  }
  if (next === 'explore') {
    mapCtl.disable();
    mode = 'explore';
    ui.setMode(mode);
    const T = mapCtl.target.clone();
    const cam = camera.position;
    const agl = cam.y - terrain.getSurfaceY(cam.x, cam.z);
    if (agl > 25) {
      // 高空から：注視点の手前の低空へ降りていく
      const d = new THREE.Vector3(T.x - cam.x, 0, T.z - cam.z);
      if (d.lengthSq() < 1e-6) d.set(0, 0, -1);
      d.normalize();
      const pos = T.clone().addScaledVector(d, -16);
      pos.y = terrain.getSurfaceY(pos.x, pos.z) + 3.2;
      const look = T.clone().addScaledVector(d, 30);
      look.y = terrain.getSurfaceY(look.x, look.z) + 0.6;
      terrain.prefetchAround(pos.x, pos.z);
      rig.flyTo(pos, look, {
        fromTarget: T,
        duration: 1.8,
        getGround: (x, z) => terrain.getSurfaceY(x, z),
        onDone: () => exploreCtl.enable(),
      });
    } else {
      exploreCtl.enable();
    }
  } else {
    exploreCtl.disable();
    mode = 'map';
    ui.setMode(mode);
    mapCtl.enable(groundPointAhead());
  }
}

/**
 * v9: 左上の新幹線・船アイコン。VEHICLE VIEW に切り替えてその乗り物を追跡する。
 * VEHICLE VIEW 中に遠くの乗り物へ切り替えるときは、ワープせず既存の滑らか移動で後ろへ飛ぶ。
 */
function followVehicle(kind) {
  if (rig.animating) return;
  if (kind === 'ship' && !app.journeyState?.shipAvailable) return; // 【Phase 4F-1】Ship は journey state で使えるときだけ
  vehicles.followOverride = kind;
  ui.setVehicleKind(kind);
  if (mode !== 'vehicle') {
    setMode('vehicle');
    return;
  }
  const v = follow.desiredPose();
  if (vehicleReady && v && camera.position.distanceTo(v.pos) > 6) {
    follow.disable();
    enterVehicleView();
  }
}

/**
 * v8: VEHICLE VIEW に入る。カメラが遠ければ既存の滑らか移動（rig.flyTo）で追跡位置まで飛んでから追跡を始める。
 * 列車・船の準備前なら、準備ができた時点（setupVehicles）で呼び直す。
 */
function enterVehicleView() {
  if (!vehicleReady) return 0;
  const v = follow.desiredPose();
  if (!v) return 0;
  terrain.prefetchAround(v.look.x, v.look.z);
  if (camera.position.distanceTo(v.pos) > 6) {
    const duration = camera.position.distanceTo(v.pos) > 300 ? 3.2 : 2.0;
    rig.flyTo(v.pos, v.look, {
      fromTarget: mapCtl.target.clone(),
      duration,
      getGround: (x, z) => terrain.getSurfaceY(x, z),
      onDone: () => mode === 'vehicle' && follow.enable(),
    });
    return duration;
  }
  follow.enable();
  return 0;
}

/** カメラの視線が地表（海面）に当たる点。当たらなければ前方の地表点 */
function groundPointAhead() {
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  const p = camera.position.clone();
  const agl = Math.max(0.05, p.y - terrain.getSurfaceY(p.x, p.z));
  let step = Math.max(0.05, agl * 0.05);
  const q = p.clone();
  for (let i = 0; i < 400; i++) {
    q.addScaledVector(dir, step);
    const g = terrain.getSurfaceY(q.x, q.z);
    if (q.y <= g) {
      q.y = g;
      if (q.distanceTo(p) < 600) return q;
      break;
    }
    step *= 1.04;
  }
  const f = new THREE.Vector3(dir.x, 0, dir.z);
  if (f.lengthSq() < 1e-6) f.set(0, 0, -1);
  f.normalize();
  const t = p.clone().addScaledVector(f, THREE.MathUtils.clamp(agl * 2.5, 6, 300));
  t.y = terrain.getSurfaceY(t.x, t.z);
  return t;
}

/* ---------------------------------------------------------------------- */
/* プリセット                                                               */
/* ---------------------------------------------------------------------- */

function goPreset(p) {
  // v8: VEHICLE VIEW 中にプリセットを選んだら MAP VIEW に切り替えて移動
  if (mode === 'vehicle') {
    follow.disable();
    mode = 'map';
    ui.setMode(mode);
  }
  ui.setActivePreset(p.id);
  const ground = (x, z) => terrain.getSurfaceY(x, z);
  if (mode === 'map') {
    const v = presetToView(p, terrain);
    terrain.prefetchAround(v.target.x, v.target.z, Math.min(400, p.dist));
    const from = mapCtl.target.clone();
    mapCtl.disable();
    rig.flyTo(v.position, v.target, {
      fromTarget: from,
      getGround: ground,
      onDone: () => mapCtl.enable(v.target),
    });
  } else {
    const v = presetToExploreView(p, terrain);
    terrain.prefetchAround(v.position.x, v.position.z);
    exploreCtl.enabled = false;
    rig.flyTo(v.position, v.target, {
      getGround: ground,
      onDone: () => exploreCtl.enable(),
    });
  }
}

/* ---------------------------------------------------------------------- */
/* 都市・駅・ランドマーク                                                    */
/* ---------------------------------------------------------------------- */

/** v3: 湖沼・河川。都市の建物生成（prepareChunks）より前に水域マスクを登録する */
async function setupWater() {
  try {
    await water.load(ASSETS.water);
    water.suppressLakes(terrain.patches.flatMap((p) => p.suppressLakes ?? [])); // v10: 中海は詳細地形の海面で描く
    water.build();
    cities.setWaterMask((x, z, m) => water.isWater(x, z, m));
  } catch (e) {
    console.warn('water', e);
  }
}

async function setupOverlays() {
  const [st, lm] = await Promise.allSettled([stations.load(ASSETS.stations), landmarks.load(ASSETS.landmarks, ASSETS.landmarksV8, ASSETS.landmarksV10, ASSETS.mapPointsV11)]); // 【MapV11】猿島（data/map-points-v11.json の landmarks）
  if (st.status === 'rejected') console.warn('stations', st.reason);
  if (lm.status === 'rejected') console.warn('landmarks', lm.reason);
  // 駅・ランドマークの周りには建物を建てない
  if (st.status === 'fulfilled') cities.addExclusions(stations.exclusions());
  if (lm.status === 'fulfilled') cities.addExclusions(landmarks.exclusions());
  // 【City】都市圏の範囲を先に読む（範囲の建物は urban.js が建てる。CitySystem のチャンク生成より前）
  await urban.loadManifest(ASSETS.urbanManifest, asset).catch((e) => console.warn('[urban] manifest を読み込めませんでした', e));
  if (cities.cities.length) {
    cities.prepareChunks();
    // places.json に同じ都市のラベルがあれば重複させない
    // v5: 島名ラベルと同じ名前の都市（宮古島・石垣島）も二重にしない
    labels.addItems(
      cities
        .labelItems()
        .filter((c) => !labels.findNear(c.x, c.z, 9) && !labels.items.some((it) => it.name === c.name && Math.hypot(it.x - c.x, it.z - c.z) < 40)),
    );
  }
  if (st.status === 'fulfilled') labels.addItems(stations.labelItems());
  if (lm.status === 'fulfilled') {
    labels.addItems(landmarks.labelItems());
    beacons.build(); // v8
  }
  if (water.lakes.length) labels.addItems(water.labelItems());
}

/** v5: DHT EXPRESS のルート（新幹線・鹿児島接続・フェリー）。距離エンジンは window.DHT.journey */
async function setupJourney() {
  try {
    const j = await loadJourney(ASSETS.journey, { getSurfaceY: (x, z) => terrain.getSurfaceY(x, z) });
    app.journey = j;
    app.route = { rail: j.rail, connector: j.connector, ferry: j.ferry };
    // v15: 駅・港案内は既存の Journey.stops（46 駅・7 港）から作る
    await guidePromise;
    guide.setJourney(j);
    hud.setGuide(guide);
    journeyLayer.build(j);
    labels.addItems(journeyLayer.labelItems());
    urban.setRouteLines([j.rail.points.map((q) => ({ x: q.x, z: q.z }))]); // 【City】FSE の線路の上に都市圏の建物を建てない
  } catch (e) {
    console.warn('journey', e);
  }
}

/** v7: 列車・船の GLB を読み込み、進捗 API の結果で「昨日 → 今日」を再生する */
const hud = new ProgressHud(document.getElementById('dht-progress'), {
  onReplay: () => vehicles.play(0.2),
  guide,
  snapshotEl: document.getElementById('dht-snapshot'), // 【Snapshot】
  onSnapshotChange: (on) => onSnapshotChange(on), // 【Snapshot】
});
hud.setLoading();
vehicles.onLive = (km) => {
  hud.setLive(km);
  hud.setTodayLive(km, vehicles.playing); // 再生中は Today の数字も車両と同じ進捗でカウントアップ、終了フレームで今日の km に着地
};
// v8: 右上パネルに現在の時間帯（明石市の日出・日没基準）
tod.onChange((m, t) => {
  const el = document.querySelector('.dht-hud__tod');
  if (!el) return;
  const d = t.describe();
  el.textContent = `${m.toUpperCase()} (${d.forced ? 'forced by URL' : 'auto'})`; // v9: ?debug=1 のときだけ見える
  console.info(`[timeofday] ${m.toUpperCase()}（明石市 日出 ${d.sunrise} / 日没 ${d.sunset}${d.forced ? '・URL で固定' : ''}）`);
  el.dataset.mode = m;
  el.title = `明石市 日出 ${d.sunrise} / 日没 ${d.sunset}（夕方 ${d.eveningStart}〜）${d.forced ? '・URL で固定' : ''}`;
});

async function setupVehicles() {
  if (!app.journey) return;
  try {
    await vehicles.load(ASSETS.models);
    vehicles.setJourney(app.journey);
  } catch (e) {
    console.warn('vehicles', e);
    hud.setError('列車・船のモデルを読み込めませんでした');
    return;
  }
  const r = await progressPromise;
  // 【Phase 4F-1】journey state：日付（GSS today。?date= は QA 用）を先に決めてから列車・船・住人へ反映する
  const dateInfo = await resolveJourneyDate(r);
  let p;
  if (r.error) {
    console.warn('[progress] 進捗 API を取得できませんでした', r.error);
    hud.setError('進捗データを取得できませんでした（0 km 表示）');
    p = { previousKm: 0, currentKm: 0 };
    const j = deriveAndLog(dateInfo, { km: null, source: 'GSS unavailable (fallback 0 km)' });
    vehicles.setProgress(journeyState.vehicleProgressFor(j, p));
    applyJourney(j);
  } else {
    p = r.progress;
    const j = deriveAndLog(dateInfo, { km: p.currentKm, source: r.source === 'url' ? 'url (?km=)' : `GSS progress.currentKm (${r.source})` });
    const ep = journeyState.vehicleProgressFor(j, p); // prelaunch は 0 → 0（GSS に正の距離が入っていても進めない）
    const plan = vehicles.setProgress(ep);
    applyJourney(j);
    hud.setProgress(ep, plan, r.source);
    console.info(`[progress] ${r.source.toUpperCase()} 昨日 ${p.previousKm} km（${p.previousFrom}）→ 今日 ${p.currentKm} km`, plan);
    app.progress = { ...r, plan, effective: ep };
    p = ep;
  }
  // 【SnapShare】?snapshot=1：昨日 → 今日 を再生せず、今日の km まで進んで停まった状態にする（SNS で今日の距離を共有する用）
  const snapShare = new URLSearchParams(location.search).get('snapshot') === '1';
  if (snapShare) parkAtToday();
  hud.setLive(vehicles.liveKm ?? p.previousKm);
  // v8: 1 度配置してから VEHICLE VIEW の追跡を始める（初期表示）。
  //     カメラが乗り物の後ろへ飛び終わってから「昨日 → 今日」を再生する（飛行中に動いて追跡位置がずれないように）
  vehicles.update(camera, 0, innerHeight, innerWidth);
  vehicleReady = true;
  if (snapShare) return openSnapshotNow(); // 【SnapShare】飛行も再生もしない
  const fly = mode === 'vehicle' ? enterVehicleView() : 0;
  vehicles.play(1.2 + fly);
}

/* 【SnapShare:begin】 ?snapshot=1 の起動 ---------------------------------- */
/** 列車・船を今日の累積 km に置く（再生しない。昨日の km は残すので、ペインの再生ボタンはそのまま使える） */
function parkAtToday() {
  if (!vehicles.plan) return;
  const { train, ship, cur } = vehicles.plan;
  vehicles.train.userData.km = train.to;
  vehicles.ship.userData.km = ship.to;
  vehicles.liveKm = cur;
}
/** カメラを追跡位置へ直接置き、Snapshot Pane を最初から開く（飛行・投影のずらしの補間なし。最小化の保存値は変えない） */
function openSnapshotNow() {
  const pose = follow.desiredPose();
  if (pose) {
    rig.cancel();
    terrain.prefetchAround(pose.look.x, pose.look.z);
    camera.position.copy(pose.pos);
    camera.lookAt(pose.look);
  }
  if (hud.minimized) hud.setMinimized(false, false, false);
  hud.setSnapshot(true, false); // VEHICLE VIEW でなければ onSnapshotChange が切り替える
  if (mode === 'vehicle') follow.enable();
  snapFraming.weight = 1;
}
/* 【SnapShare:end】 */

/* ---------------------------------------------------------------------- */
/* 【Phase 4F-1】Journey State Control                                      */
/*   判定は journeystate.js の getJourneyState / deriveJourney だけ。ここでは  */
/*   その結果を MAP（列車・船・Ship ボタン）・住人（resolver の mode）・室内へ配る */
/*   （起動時に 1 回。DHT.debug.setJourney でだけ実行中に変わる。毎フレームは何もしない） */
/* ---------------------------------------------------------------------- */
const dateOverride = journeyState.parseDateOverride(location.search);
if (dateOverride.present && !dateOverride.valid) console.warn(`[journey] ?date=${JSON.stringify(dateOverride.raw)} は無効です（YYYY-MM-DD の実在する日付）。無視して GSS の today を使います`);
else if (dateOverride.valid) console.info(`[journey] ?date=${dateOverride.date}（QA 用の日付 override。GSS の today より優先）`);

/**
 * 日付（today）を決める。?date=（QA 用・有効なときだけ）＞ GSS の today（同じ API レスポンス）。
 *   ?km= のとき進捗は API を呼ばないので、today だけ同じ GSS endpoint から取る（loadDhtApi は 1 回だけ通信して共有）。
 *   取れない・読めないときは null（→ PRELAUNCH_EMPTY。旅を勝手に進めない）
 */
async function resolveJourneyDate(r) {
  if (dateOverride.valid) return { date: dateOverride.date, source: 'url (?date=)' };
  let raw = r?.raw;
  let src = r?.source;
  if (r?.error) return { date: null, source: 'GSS unavailable → unknown (safe: PRELAUNCH_EMPTY)' };
  if (src === 'url') {
    try {
      ({ raw, source: src } = await loadDhtApi());
    } catch (e) {
      console.warn('[journey] GSS の today を取得できませんでした（日付不明 → PRELAUNCH_EMPTY）', e);
      return { date: null, source: 'GSS unavailable → unknown (safe: PRELAUNCH_EMPTY)' };
    }
  }
  const t = journeyState.parseGssToday(raw);
  if (!t.date) console.warn(`[journey] GSS の today が${t.field ? `読めません（${t.field} = ${JSON.stringify(t.raw)}）` : 'ありません'}。日付不明 → PRELAUNCH_EMPTY`);
  return { date: t.date, source: t.date ? `GSS ${t.field} (${src})` : `GSS ${t.field ? `${t.field} invalid` : 'today missing'} → unknown (safe: PRELAUNCH_EMPTY)` };
}

function deriveAndLog(dateInfo, dist) {
  const j = journeyState.deriveJourney({ date: dateInfo.date, distance: dist.km });
  app.journeyMeta = { ...app.journeyMeta, date: dateInfo.date, dateSource: dateInfo.source, distance: dist.km, distanceSource: dist.source };
  console.info(`[journey] ${j.state}  date ${j.date ?? 'unknown'} (${dateInfo.source})  raw ${j.rawDistance ?? '–'} km (${dist.source})  → train ${j.effectiveTrainDistance} km / ship ${j.effectiveShipDistance ?? '–'} km`);
  return j;
}

/** 乗り物ごとの車窓（km・流れるか）。乗れない乗り物は null */
function journeyScenery(kind) {
  // 「昨日 → 今日」の再生中だけ再生中の km（終わったら journey state の effective distance。経路の端 1325.9 / 2060.9 へ丸めない）
  return journeyState.vehicleScenery(app.journeyState, kind, vehicles.playing ? vehicles.liveKm : null);
}

/** journey state を配る（状態が決まった・変わったときだけ） */
function applyJourney(j) {
  app.journeyState = j;
  // 【Phase 4F-6】Journey State の resident mode に calendar special override（元日）を重ねた最終 mode。j 自体は変えない
  const cal = calendarMode.resolveResidentModes(j);
  app.calendar = cal;
  if (seasonal.setSeasonalDate(j.date)) console.info(`[seasonal] ${seasonal.getEffectiveSeasonalTheme()}  date ${j.date ?? 'unknown'}`); // 【Phase C】同じ effective date（?date= ＞ GSS today）
  journeyResidents.setJourneyResidentMode((v) => cal.residentMode[v]); // 住人：train / ship ごとに schedule / absent / prelaunch / newyear
  setPersonalItemsDate(j.date); // 【Final:items】JST の暦日（?date= ＞ GSS today）。TIME SETTINGS の時刻では変わらない
  setSpecialDialoguesDate(j.date); // 【Final:specialDate】限定会話の公開判定も同じ日付（2026-12-19 02:05 のご指示）
  ui.setShipAvailable(j.shipAvailable); // MAP HUD の Ship mode button（使えない間は表示しない）
  vehicles.applyJourney(j); // MAP の船モデル・既定の追跡対象
  if (!j.shipAvailable && mode === 'vehicle') ui.setVehicleKind('train');
  // 室内（作ったことのある列車・船）：住人・Room Lock・景色を引き直す。乗れなくなった乗り物の中にいたら MAP へ戻す
  for (const [kind, room] of Object.entries(boarding.rooms)) room.applyJourneyState?.(journeyScenery(kind));
  if (boarding.inRoom && !(boarding.kind === 'ship' ? j.shipAvailable : j.trainAvailable)) boarding.leave();
  document.body.dataset.journeyState = j.state; // QA（見た目には使わない）
}

/** 【QA】machine-readable な journey state（DHT.journeyStatus()） */
function journeyStatus() {
  const j = app.journeyState;
  const m = app.journeyMeta;
  const minute = schedule.getScheduleTime().minutesOfDay;
  const count = (v) => journeyResidents.getJourneyAllResidentStates(minute, v).length;
  const placed = (v) => {
    const room = boarding.rooms[v];
    if (!room?.placer) return null;
    const ch = Object.values(room.characters);
    return { placed: ch.filter((c) => !c.unplaced).length, visible: ch.filter((c) => c.group.visible).length, collidersEnabled: ch.reduce((n, c) => n + c.colliders.filter((x) => x.col.enabled).length, 0), sleeping: ch.filter((c) => !c.unplaced && c.sleeping).length, zzz: ch.filter((c) => c.sleepVisual?.zzz).length, walking: ch.filter((c) => !c.unplaced && c.moving).length };
  };
  const shipBtn = document.querySelector('.mode[data-vehicle="ship"]');
  return {
    currentJourneyState: j?.state ?? 'PENDING',
    date: j?.date ?? null,
    dateSource: m.dateSource,
    rawDistance: j?.rawDistance ?? null,
    distanceSource: m.distanceSource,
    effectiveDistance: j?.effectiveDistance ?? null,
    effectiveTrainDistance: j?.effectiveTrainDistance ?? null,
    effectiveShipDistance: j?.effectiveShipDistance ?? null,
    trainAvailable: !!j?.trainAvailable,
    shipAvailable: !!j?.shipAvailable,
    shipButtonVisible: !!shipBtn && !shipBtn.hidden && shipBtn.offsetParent !== null,
    shipModelVisible: !!vehicles.ship?.visible,
    trainSceneryMoving: !!j?.trainSceneryMoving,
    shipSceneryMoving: !!j?.shipSceneryMoving,
    trainScenery: journeyScenery('train'),
    shipScenery: journeyScenery('ship'),
    residentMode: j?.residentMode ?? null,
    // 【Phase 4F-6】calendar special resident mode（追加 field。既存 field の意味は変えない）
    calendarMode: app.calendar?.calendarMode ?? calendarMode.CALENDAR_MODES.NONE,
    seasonalTheme: seasonal.getEffectiveSeasonalTheme(), // 【Phase C】（追加 field）
    newYearDaySpecial: !!app.calendar?.newYearDaySpecial,
    finalResidentMode: app.calendar?.residentMode ?? null,
    trainResidentCount: count('train'),
    shipResidentCount: count('ship'),
    trainInterior: placed('train'),
    shipInterior: placed('ship'),
  };
}

/* 【Snapshot:begin】 ---------------------------------------------------- */
/* 【Snapshot Mode】Journey Progress の 3 つ目の表示状態（SNS 用スクリーンショット）  */
/*   ・入るとき MAP / EXPLORE なら VEHICLE VIEW へ（車両を追う既存のカメラ）。戻ると元のモード */
/*   ・車両は景観ペインの中央へ：カメラの投影だけをずらす（snapshotframing.js。world 座標は不変） */
/*   ・Snapshot 中は乗車しない（canBoard を包む。乗車ダイアログ・車内では通常の投影へ戻す） */
/* ---------------------------------------------------------------------- */
const snapFraming = new SnapshotFraming(camera);
const portraitMQ = matchMedia('(orientation: portrait)'); // CSS の .snap と同じ media query
let snapPrevMode = null;
function snapshotLayout() {
  return portraitMQ.matches ? SNAPSHOT_LAYOUTS.STACK : SNAPSHOT_LAYOUTS.SIDE;
}
function onSnapshotChange(on) {
  snapFraming.setActive(on);
  if (on) {
    snapPrevMode = mode !== 'vehicle' ? mode : null;
    if (mode !== 'vehicle') setMode('vehicle');
  } else {
    const back = snapPrevMode;
    snapPrevMode = null;
    if (back && mode === 'vehicle' && !rig.animating) setMode(back);
  }
}
const _canBoardBase = boarding.o.canBoard;
boarding.o.canBoard = () => !hud.snapshot && _canBoardBase();
boarding.o.canBoard = _canBoardBase; // 【UX】Snapshot Mode でも列車・船のクリック / タップで乗車確認（通常の MAP と同じ乗車フロー）
const _sv = new THREE.Vector3();
function snapshotVehicleScreen(cam) {
  const t = vehicleReady ? vehicles.followTarget() : null;
  if (!t) return null;
  _sv.set(t.x, t.y + 0.02, t.z).project(cam);
  return { x: (_sv.x + 1) * 0.5 * innerWidth, y: (1 - _sv.y) * 0.5 * innerHeight, behind: _sv.z > 1 || _sv.z < -1 };
}
function snapshotFrame(dt) {
  if (boarding.state !== 'map' && boarding.state !== 'dialog' && (hud.snapshot || snapFraming.weight > 0)) {
    hud.setSnapshot(false, false);
    snapFraming.reset();
  }
}
addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && hud.snapshot && !boarding.inRoom && !e.defaultPrevented && boarding.state === 'map') {
    e.preventDefault();
    hud.setSnapshot(false, true);
  }
});
/* 【Snapshot:end】 */
/** v15: 追跡中の乗り物（再生中は動いている方、乗換中は乗換線上）の画面座標 → hud.anchor */
const _hv = new THREE.Vector3();
function hudAnchor(dt) {
  let v = null;
  const t = vehicleReady ? vehicles.followTarget() : null;
  if (t) {
    _hv.set(t.x, t.y + 0.02, t.z).project(camera);
    const behind = _hv.z > 1 || _hv.z < -1;
    v = { x: (_hv.x + 1) * 0.5 * innerWidth, y: (1 - _hv.y) * 0.5 * innerHeight, behind };
    // 画面のかなり外（遠くを見ている）なら退避
    if (v.x < -innerWidth * 0.25 || v.x > innerWidth * 1.25 || v.y < -innerHeight * 0.25 || v.y > innerHeight * 1.25) v.behind = true;
  }
  hud.anchor(v, dt, innerWidth, innerHeight);
}

/* ---------------------------------------------------------------------- */
/* 起動                                                                     */
/* ---------------------------------------------------------------------- */

async function start() {
  try {
    // 都市データは地形タイルの色付け（市街地色）に使うので地形より先に読む
    await cities
      .load(ASSETS.cities, ASSETS.mapPointsV11) // 【MapV11】追加の地点（都市 town）
      .then(() => setUrbanField((x, z) => cities.densityAt(x, z)))
      .catch((e) => console.warn('cities', e));
    await terrain.init();
    await labels.load(ASSETS.places).catch((e) => console.warn('labels', e));
    await setupWater();
    await setupOverlays();
    await setupJourney();
  } catch (e) {
    console.error(e);
    ui.error(
      location.protocol === 'file:'
        ? 'file:// では読み込めません。README の手順でローカルHTTPサーバー経由で開いてください。'
        : '地形データの読み込みに失敗しました。',
    );
    return;
  }

  const first = CAMERA_PRESETS[0];
  const v = presetToView(first, terrain);
  camera.position.copy(v.position);
  camera.lookAt(v.target);
  if (mode === 'map') mapCtl.enable(v.target);
  else mapCtl.target.copy(v.target); // v8: VEHICLE VIEW の準備ができるまで全体俯瞰のまま待つ
  ui.setMode(mode);
  if (mode === 'map') ui.setActivePreset(first.id);

  // 最初のフレームを描いてからローディングを消す
  renderer.render(scene, camera);
  requestAnimationFrame(() => ui.loaded());
  setupVehicles(); // v7（待たない：モデルと API がそろった時点で表示・再生）

  const timer = new THREE.Timer();
  timer.connect(document);
  framePacer.configure(perf).connect(window); // 【Perf3】?idle=・?fps=
  renderer.setAnimationLoop(() => {
    framePacer.inRoom = boarding.inRoom; // 【Perf3】車内だけ ?fps= の上限
    if (!framePacer.shouldRender()) return; // 【Perf】描かないフレームは時計も進めない（次に描くときにまとめて進む）
    timer.update();
    const rawDt = timer.getDelta();
    const dt = Math.min(0.1, rawDt);
    // 【DemureBreaker】ミニゲーム（画面全体を覆う 2D）を開いている間は 3D の更新・描画を止める（スマートフォンの負荷・電池。閉じれば次のフレームから再開）
    if (document.body.classList.contains('is-dbg')) return;
    // v11: Room 1 表示中は Room 1 だけを更新・描画（MAP の地形・都市・列車の再生は止めたまま保持）
    snapshotFrame(dt); // 【Snapshot】乗車ダイアログ・車内では Snapshot を閉じて通常の投影
    if (boarding.frame(dt)) return;
    if (!rig.update(dt)) {
      if (mode === 'map') mapCtl.update(dt);
      else if (mode === 'vehicle') {
        /* v8: VEHICLE VIEW は乗り物の配置の後で更新する（下） */
      }
      // 飛空艇は速度を km/h で固定しているので、低 FPS（〜4fps）でも実時間どおりに進める
      else exploreCtl.update(Math.min(0.25, rawDt));
    }
    terrain.update(camera);
    cities.update(camera);
    urban.update(camera, innerWidth, innerHeight); // 【City】
    stations.update();
    landmarks.update(camera);
    beacons.update(camera, dt, innerHeight); // v8
    water.update();
    journeyLayer.update(camera, innerWidth, innerHeight);
    // v8: 列車・船の再生は実時間（低 FPS の端末でも 4〜8 秒で終わるように。1 フレーム最大 0.25 秒）
    const vdt = Math.min(0.25, rawDt);
    vehicles.update(camera, vdt, innerHeight, innerWidth); // v7
    if (mode === 'vehicle' && !rig.animating) follow.update(vdt); // v8
    snapFraming.update(snapshotVehicleScreen, snapshotLayout(), innerWidth, innerHeight, dt); // 【Snapshot】投影のずらし（Snapshot でないときは何もしない）
    // v15: Journey Progress の吹き出しを列車／船の画面位置へ（ノッチの先端が乗り物を指す）
    hudAnchor(dt);
    boardHintFrame(rawDt); // 【UX】止まって乗れる状態が 2 秒続いたら乗車案内（実時間で 2 秒。表示中だけ位置を更新）
    if (mode === 'vehicle' && vehicleReady) {
      const k = vehicles.followTarget()?.kind;
      ui.setVehicleKind(k === 'transfer' ? 'ship' : k); // v9: 左上の新幹線／船アイコン
    }
    const p = camera.position;
    tod.update(dt); // v8
    env.update(camera, dt, p.y - terrain.getSurfaceY(p.x, p.z));
    renderer.render(scene, camera);
    labels.setViewMode(mode); // v10: 高度による表示距離（VEHICLE は厳しめ・MAP は広め）
    labels.update(camera, innerWidth, innerHeight);
    ui.tick(dt, { renderer, camera, terrain, speed: mode === 'explore' ? exploreCtl.lastSpeed : null, cities, labels });
  });
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight, false);
  boarding.resize(); // v11
  hud._w = null; // v15: 吹き出しの大きさを測り直す
});

// 将来の拡張・デバッグ用ハンドル（コンソールから window.DHT で触れる）
export const app = { guide, sceneryPlan, renderer, scene, camera, terrain, env, rig, mapCtl, exploreCtl, labels, cities, urban /* 【City】 */, stations, landmarks, water, journeyLayer, journey: null, route: null, vehicles, follow, beacons, progress: null, tod, boarding, get interior() { return boarding.room; }, get room1() { return boarding.room; }, schedule, residents, scheduleDebug: null, mode: () => mode, layers: { actors, fx }, geo, presets: CAMERA_PRESETS, setMode, goPreset };
window.DHT = app;
Object.assign(app, { hud, snapFraming }); // 【Snapshot】
// 【Phase 4F-1】journey state（決まるまで null。DHT.journeyStatus() で machine-readable に読める）
app.journeyState = null;
app.calendar = null; // 【Phase 4F-6】calendar special resident mode（applyJourney で決まる）
app.journeyMeta = { date: null, dateSource: 'pending', distance: null, distanceSource: 'pending', dateOverride };
app.journeyStatus = journeyStatus;

// Phase 2.5: 住人 schedule の「いまの乗り物」。新しい km の閾値は作らず、既存の state を使う
//   室内：boarding.kind（列車に乗れば train、船に乗れば ship）
//   MAP ：vehicles.plan.ship.active（既存。今日の累積 km が鹿児島新港 = 列車区間の終点を越えていれば船。VEHICLE VIEW の既定の追跡対象と同じ判定）
//   plan がまだ無い（乗り物のモデル読み込み前）は未確定（null）
// 【Phase 3】?debug=1 のときだけ：実行中に schedule clock を変える（例 DHT.debug.setTime('0800')。null で URL の値へ）
//   Room Lock の切り替わり（部屋の中にいるときに OPEN → LOCK など）を確かめる用。URL・localStorage には書かない
if (ui.debug) {
  app.debug = { ...(app.debug ?? {}), setTime: (v) => {
    const ok = schedule.setScheduleTimeOverride(v);
    // 【Phase 4A】Room Lock と住人の置き場所を同じ分で引き直す（reload 不要）
    if (ok && boarding.inRoom) boarding.room?.refreshSchedule?.();
    return ok;
  },
  // 【Phase 4F-1】journey state を実行中に変える（reload 不要。URL・GSS には書かない）。例 DHT.debug.setJourney({ date: '2027-01-01', km: 1326 })
  //   date / km の片方だけでも可（省略した方は今の値）。km は昨日 = 今日（再生なし）として列車・船を置き直す
  setJourney: ({ date, km } = {}) => {
    const d = date === undefined ? app.journeyMeta.date : journeyState.normalizeJourneyDate(date);
    if (date !== undefined && date !== null && !d) return { ok: false, error: `invalid date ${JSON.stringify(date)}` };
    const k = km === undefined ? app.journeyMeta.distance : Number(km);
    if (km !== undefined && !Number.isFinite(k)) return { ok: false, error: `invalid km ${JSON.stringify(km)}` };
    if (!vehicleReady) return { ok: false, error: 'vehicles not ready' };
    const j = deriveAndLog({ date: d, source: 'DHT.debug.setJourney' }, { km: k, source: 'DHT.debug.setJourney' });
    const ep = journeyState.vehicleProgressFor(j, { previousKm: k ?? 0, currentKm: k ?? 0 });
    const plan = vehicles.setProgress(ep);
    applyJourney(j);
    hud.setProgress(ep, plan, 'url');
    hud.setLive(vehicles.liveKm ?? ep.currentKm);
    return { ok: true, ...journeyStatus() };
  },
  // 【Phase 4A】置き場所の印（公共エリアの slot = 赤、各住人の部屋の席 = 青）。true / false
  placementMarkers: (on = true) => (boarding.inRoom ? boarding.room?.showPlacementMarkers?.(on) ?? false : false),
  // 【Phase B】季節装飾スロットの上限の箱（乗っている乗り物の Dining & Lounge）。true / false。?debug=1&seasonalSlots=1 なら乗車時に表示
  seasonalSlots: (on = true) => (boarding.inRoom ? boarding.room?.showSeasonalSlots?.(on) ?? false : false) };
}
/* 【Snapshot:begin】 ?debug=1 のときだけ：DHT.debug.snapshotMode(true / false)。BUBBLE からだけ入れる（MINIMIZED なら先に開く） */
if (ui.debug) Object.assign(app.debug, { snapshotMode: (on = true) => {
  if (on && hud.minimized) hud.setMinimized(false, false);
  hud.setSnapshot(!!on, false);
  return app.snapshotStatus();
} });
// QA 用の状態（読み取りだけ）。vehicle は描画に使っている投影（ずらし込み）での車両の画面位置
app.snapshotStatus = () => {
  const t = vehicleReady ? vehicles.followTarget() : null;
  let vehicle = null;
  if (t) {
    _sv.set(t.x, t.y + 0.02, t.z).project(camera);
    vehicle = { kind: t.kind, x: (_sv.x + 1) * 0.5 * innerWidth, y: (1 - _sv.y) * 0.5 * innerHeight };
  }
  return { viewMode: hud.viewMode, layout: snapshotLayout(), weight: snapFraming.weight, offset: { x: snapFraming.ox, y: snapFraming.oy }, values: hud.snapshotValues(), vehicle };
};
/* 【Snapshot:end】 */
// 【Phase C】?debug=1 のときだけ：季節テーマの確認（DHT.debug.seasonalTheme()）と固定（DHT.debug.setSeasonalTheme('CHRISTMAS') / null で解除）
if (ui.debug) Object.assign(app.debug, { seasonalTheme: () => seasonal.seasonalThemeStatus(), setSeasonalTheme: (t = null) => seasonal.setSeasonalThemeOverride(t) }); // 【Phase C】

// 【Phase 4F-1】journey state が決まるまで：Ship は出さない・住人は誰もいない扱い（安全側。乗車は vehicleReady まで不可）
ui.setShipAvailable(false);
journeyResidents.setJourneyResidentMode(() => 'absent');

residents.setVehicleProvider(() => {
  if (boarding.inRoom) return { vehicle: boarding.kind, source: 'interior' };
  const plan = vehicles.plan;
  if (!plan) return { vehicle: null, source: 'MAP: loading' };
  return { vehicle: plan.ship.active ? 'ship' : 'train', source: 'MAP: journey' };
});

// Phase 1: SCHEDULE DEBUG（?debug=1 のときだけ。1 秒ごとに変わった値だけ書き換える。render loop には入れない）
app.scheduleDebug = new ScheduleDebug(document.getElementById('schedule-debug'), {
  enabled: ui.debug,
  km: () => app.progress?.progress?.currentKm,
  kmSource: () => app.progress?.source,
  timeMode: () => tod.mode,
  timeModeForced: () => !!tod.forced,
  view: () => (boarding.inRoom ? (boarding.kind === 'ship' ? 'SHIP interior' : 'TRAIN interior') : `MAP (${mode})`),
  // 【Phase 3】室内にいるときだけ：部屋ごとの Door / Warp / Zone（interior/roomaccess.js）。MAP には持ち込まない
  roomAccess: () => (boarding.inRoom ? boarding.room?.roomAccessSnapshot?.() ?? null : null),
  // 【Phase 4A】室内にいるときだけ：住人ごとの Actual Zone / Placement（residentplacement.js の snapshot）
  placement: () => (boarding.inRoom ? boarding.room?.residentPlacementSnapshot?.() ?? null : null),
  // 【Phase 4F-1】Journey State（currentJourneyState・rawDistance・effectiveTrainDistance・effectiveShipDistance）
  seasonalTheme: () => { const s = seasonal.seasonalThemeStatus(); return `${s.theme}${s.override ? ' (debug override)' : ''}`; }, // 【Phase C】
  journey: () => (app.journeyState ? { state: app.journeyState.state, date: app.journeyState.date, dateSource: app.journeyMeta.dateSource, raw: app.journeyState.rawDistance, train: app.journeyState.effectiveTrainDistance, ship: app.journeyState.effectiveShipDistance } : null),
});

/* 【UX:begin】(2) Snapshot Mode の再生ボタン：Journey Progress の再生ボタンと同じ処理（同じボタンを押す）
 *   (4) MAP の列車・船が止まって乗れる状態が 2 秒続いたら乗車案内（js/boardinghint.js。要素は 1 つ。Snapshot Mode では出さない） */
document.querySelector('#dht-snapshot [data-act="snap-replay"]')?.addEventListener('click', (e) => {
  e.currentTarget.blur();
  document.querySelector('#dht-progress [data-act="replay"]').click();
});
const boardHint = new BoardingHint({ el: createBoardingHintElement(document.getElementById('app')), isTouch: isTouchUI });
const _bh = new THREE.Vector3();
const boardHintRects = () => ['#dht-progress', '#dht-snapshot', '.panel--top', '#presets', '#help', '#audio-gear']
  .map((q) => document.querySelector(q))
  .filter((n) => n && !n.hidden && n.offsetParent !== null && getComputedStyle(n).visibility !== 'hidden')
  .map((n) => n.getBoundingClientRect());
function boardHintFrame(dt) {
  if (!vehicleReady) return;
  boardHint.step(dt, {
    playing: vehicles.playing,
    kind: vehicles.plan ? (vehicles.plan.ship.active ? 'ship' : 'train') : null, // 今日の乗り物（再生していなくても・0 km でも）
    snapshot: hud.snapshot, // Snapshot Mode の間は出さない
    onMap: boarding.state === 'map',
    dialogKind: boarding.state === 'dialog' ? boarding.kind : null, // 乗車 / 乗船確認ダイアログを開いた乗り物（このページではもう案内しない）
    canBoard: boarding.o.canBoard(),
    available: (k) => !boarding.o.vehicleAvailable || boarding.o.vehicleAvailable(k),
    screen: (k) => {
      const o = vehicles[k];
      if (!o || !o.visible) return null;
      _bh.set(o.position.x, (o.userData.baseY ?? o.position.y) + 0.02, o.position.z).project(camera);
      const x = (_bh.x + 1) * 0.5 * innerWidth;
      const y = (1 - _bh.y) * 0.5 * innerHeight;
      return { x, y, behind: _bh.z > 1 || _bh.z < -1 || x < 0 || x > innerWidth || y < 0 || y > innerHeight };
    },
    avoid: boardHintRects,
    vw: innerWidth,
    vh: innerHeight,
  });
}
Object.assign(app, { boardHint });
/* 【UX:end】 */
/* 【Voice:begin】フルボイス・音声設定（js/audio/*）。boarding.js は変えず、board / leave を包んで画面遷移を音声へ知らせるだけ
 *   画面遷移の順序：ボイス即停止 → ダッキング解除 → 今の BGM をフェードアウト → 遷移先の BGM をフェードイン（audio/audiosystem.js） */
const audioBackend = new WebAudioBackend();
const audio = initAudioSystem({ backend: audioBackend, bgmBackend: audioBackend.mediaBgm(), bgmTracks: BGM_SOURCES }); // 【BGM】MAP = map.mp3・Train / Ship = interior.mp3
audio.loadManifest(); // 小さい JSON 1 つだけ（音声は乗車後、今いる部屋の住人の分だけ preload）
audio.onSceneChange('map'); // リロード後は MAP から（復元するのは音声設定だけ）
const audioUI = new AudioSettingsUI({ settings: audio.settings });
const _boardBase = boarding.board.bind(boarding);
boarding.board = async () => {
  if (boarding.state === 'dialog') audio.onSceneChange(boarding.kind);
  const r = await _boardBase();
  if (!boarding.inRoom && audio.scene !== 'map') audio.onSceneChange('map'); // 乗車に失敗して MAP のまま
  return r;
};
const _leaveBase = boarding.leave.bind(boarding);
boarding.leave = async () => {
  if (boarding.state === 'room') audio.onSceneChange('map');
  return _leaveBase();
};
Object.assign(app, { audio, audioUI });
/* 【Voice:end】 */
/* 【Portal:begin】ホログラムの「調べる」→ 車内エンタメポータル（総合メニュー・Promotion Video・DOHENTAI RANKING・旅人ラジオ・ゲーム。js/portal/*） */
/* 【Collection:begin】DIALOGUE COLLECTION（会話 ID 台帳を読み込む）・TIME SETTINGS（車内・船内の生活時間だけを固定。日付・旅程・カレンダーは変えない） */
initDialogueCollection();
const $timeset = document.querySelector('[data-room1="timeset"]');
const $timesetTime = document.querySelector('[data-room1="timeset-time"]');
const timeControl = new TimeControl({
  onChange: (t) => {
    if (boarding.inRoom) boarding.room?.refreshSchedule?.(); // 住人の居場所・セリフ・睡眠・Lock・料理・イベントを同じ分で引き直す（DHT.debug.setTime と同じ）
    tod.refresh({ instant: true }); // 【TimeLook】空・照明・夜景も同じ時刻へ即時に（MAP と車内・船内。?timeMode の固定は優先）
    if (boarding.inRoom && boarding.room && boarding.room.timeMode !== tod.mode) boarding.room.setTimeMode(tod.mode); // 【TimeLook】車窓・室内照明を次のフレームを待たずに
    if ($timeset) $timeset.hidden = !t.set;
    if ($timesetTime) $timesetTime.textContent = t.current;
  },
});
app.timeControl = timeControl;
visualClock = () => timeControl.visualNow(); // 【TimeLook】
Object.defineProperty(app, 'collection', { get: () => getDialogueCollection(), enumerable: true });
/* 【Collection:end】 */
const portal = initPortal({ parent: document.getElementById('app'), getAudio: () => audio, getCollection: () => getDialogueCollection(), timeControl, getVehicle: () => (boarding.inRoom ? boarding.kind : null) }); // 【Collection】getCollection・timeControl・getVehicle
Object.assign(app, { portal });
/* 【Portal:end】 */
start();
