# REPORT Phase 1 — 時刻オーバーライド（`?time=HHMM`）＋ Schedule Debug の QA 基盤

住人スケジュール（Phase 2 以降）を検証するための **schedule clock** と **SCHEDULE DEBUG 枠** だけを追加しました。
住人の配置・移動・会話・Room Lock・warp 制御・Animation などには一切手を入れていません。

---

## 1. 既存構造の解析結果

### 既存 URL parameter 処理の場所
共通の URL パーサーはなく、**各モジュールが必要なパラメータを `new URLSearchParams(location.search)` で自分で読む**設計でした。

| パラメータ | 読んでいる場所 | 読むタイミング |
|---|---|---|
| `debug=1` | `js/ui.js` `UI` constructor（`this.debug`、`body.debug` クラス、`#info` 表示） | 起動時 1 回 |
| `timeMode` | `js/timeofday.js` `TimeOfDay` constructor（`this.forced`） | 起動時 1 回 |
| `km` / `prev` | `js/progress.js` `loadProgress()` | 起動時 1 回 |
| `api` / `apiMode` | `js/progress.js` `loadDhtApi()` | 起動時 1 回 |
| `touch` | `js/device.js` | 起動時 1 回 |
| `off` / `stats` | `js/interior/train.js` | 室内の構築時・入室時 |

この「各モジュールが起動時に 1 回だけ読む」流儀に合わせ、新しい独立パーサーは作らず、`?time` も **schedule clock モジュール自身が初回利用時に 1 回だけ**読む形にしました。`debug` の判定は既存の `ui.debug` をそのまま使っています。

### 既存 timeMode の構造
- `js/timeofday.js` の `TimeOfDay`：JST＋明石市の日出・日没から `morning / day / evening / night` を自動判定します（30 秒ごとに再判定）。`?timeMode=` が有効ならその値で固定します。
- `tod.mode` が空・ライト・霧・海・夜景（`TOD_UNIFORMS`）を決めます。室内には `boarding.js` が `timeMode()` を渡し、`interior/looks.js` に反映されます。
- **今回 `timeofday.js` は変更していません。**

### 共有 state・debug UI
- MAP / Train / Ship は 1 ページ内のモジュールで、`boarding.js` が室内（`interior/train.js`・`interior/ship.js`）を動的 import して切り替えます。ページ遷移はありません。そのため、**ES module のモジュールスコープに置いた値は全画面で共有されます。**
- 既存の debug UI は 2 つです。
  - `#info`（FPS などの数値パネル。右下）
  - Journey Progress 内の `.dht-hud__debug`
- 問題点：`#info` は `.panel` なので、車内・船内では `body.is-interior #app > .panel { display:none }` で**隠れます**。

---

## 2. 実装

### `?time=HHMM` の解析場所
- 新規 `js/scheduleclock.js` で解析します。最初に `getScheduleTime()` が呼ばれたときに `location.search` を 1 回だけ読み、以後はモジュール内の固定値を返します。
- このモジュールは DOM・three.js に依存しません。そのため Node の単体テストからも読み込めます。

### schedule clock の shared API（`js/scheduleclock.js`）

```js
import { getScheduleTime, getScheduleOverride, inTimeRange, parseHHMM } from './scheduleclock.js';

getScheduleTime();
// ?time=1645 → { hour: 16, minute: 45, minutesOfDay: 1005, overridden: true,  label: '16:45', source: 'url' }
// ?time なし → { hour: 2,  minute: 7,  minutesOfDay: 127,  overridden: false, label: '02:07', source: 'clock' }（JST の現在時刻）

getScheduleOverride();  // { present, raw, valid, invalid } … デバッグ表示・警告用
inTimeRange(t.minutesOfDay, '0500', '0600');  // 05:00 <= t < 06:00（半開区間。'2300'〜'0500' のような日付またぎも可）
parseHHMM('1645');  // 1005（不正なら null）
```

- 返すオブジェクトは `Object.freeze` 済みです。
  - override 時：常に**同じ**オブジェクトを返します。
  - 通常時：**分単位でキャッシュ**します（同じ分の間は同じオブジェクト）。
- コンソールからは `window.DHT.schedule.getScheduleTime()` で呼べます。
- `createScheduleClock({ search, now })` は、search と now を差し替えられるテスト用のファクトリです。

### validation 仕様
- `/^[0-9]{4}$/`（ASCII 数字ちょうど 4 桁）かつ HH 00〜23・MM 00〜59 のときだけ有効です。
- 無効の例：`2400` `2360` `2500` `1260` `9999` `abcd` `930` `01645` `''`（空）`' 1645'` `16:45` `+100` 全角数字 `１６４５`
- 判定は正規表現と文字コードの計算だけです。`parseInt` / `Number()` を使わないので、`NaN` は発生しません。

### invalid 時の fallback
- 例外は出しません。`?time` を無視し、**通常の時刻（JST）**に戻します。`overridden: false` になります。
- 警告は **`?debug=1` のときだけ**出します。
  - console：`[schedule] ?time="2500" は無効です…`
  - SCHEDULE DEBUG：`⚠ time=2500 invalid → ignored`
- 通常時（debug なし）は何も出しません。

### 「通常時刻」の定義
- アプリの他の時刻判定（`timeofday.js`）と同じく、**日本標準時（JST, UTC+9）**です。
  - `Date.now()` + 9h の UTC 時・分から求めます。
  - 端末のタイムゾーン設定には依存しません。
- `Date` やブラウザ時刻の monkey patch はしていません。PC の時刻にも触れません。

### `timeMode` との独立性
- schedule clock と `tod.mode` は**完全に別の state** です。`?time` は空・照明・夜景にまったく影響しません。逆に `timeMode` も schedule clock に影響しません。
- QA：`?debug=1&time=0230&timeMode=day` の結果は「Schedule Time 02:30 / Visual: day (URL)」で、画面は昼の明るさのままです（Screenshot 2）。

### `km` との共存
- `?km=` の処理（`progress.js`）は変更していません。
- `?time=1645&km=750` の結果は「Schedule Time 16:45 / KM: 750 (url)」で、両方とも有効です（Screenshot 3）。
- Phase 1 では km による分岐は実装していません。Phase 2 では `getScheduleTime().minutesOfDay` と `app.progress.progress.currentKm`（または `vehicles.liveKm`）を組み合わせて使えます。

### SCHEDULE DEBUG 枠（`js/scheduledebug.js`・`#schedule-debug`）
```
SCHEDULE DEBUG
Schedule Time: 16:45
Override:      ON
Minutes:       1005
KM:            750 (url)
Visual:        day (URL)
View:          TRAIN interior
Residents:
(not implemented - Phase 2)
```
- **`?debug=1` のときだけ**表示します。`ui.debug` が false の場合は、DOM も作らずタイマーも起動しません。
- 既存の `#info` に追記しなかった理由：`#info` は車内・船内で隠れるため、MAP / Train / Ship のどこでも見えるように、`.panel` ではない独立した小さな枠にしました。
- 配置は左端の中ほどです（上の VIEW / CAMERA と、下の CONTROLS・タッチのスティックの間）。
  - 半透明・幅約 145〜180px で、`pointer-events: none` なので操作を妨げません。
  - 重なり順は室内 HUD（z-index 10）より上、乗車ダイアログ（20）より下です。
- 低い画面（横向きスマホ）では、上端からの位置を固定し、文字を 9px にしています。
- 時刻と Override は、override 中だけ黄色で表示します。

### Phase 2 からの利用方法
```js
import { getScheduleTime, inTimeRange } from '../scheduleclock.js';
const t = getScheduleTime();                 // 分単位で十分（毎フレーム呼んでも軽いが、1 秒〜1 分ごとの判定を推奨）
getResidentState('S', t.minutesOfDay);       // ← Phase 2 で実装
if (inTimeRange(t.minutesOfDay, '0500', '0600')) { … }  // 05:00 <= t < 06:00
```
- Residents 欄は `scheduledebug.js` の `.sched-debug__res` です。Phase 2 では、この要素の中身を住人 state の表示に差し替えます。
- **Phase 2 で決める必要があること**：既存のホログラム（`interior/hologram.js` 261 行）は `new Date()` のローカル時刻を時計として表示しています。現状、`?time` の影響は受けません（Screenshot 5・6 では、ホログラムが実時刻 02:10 前後、Schedule Time が 16:45 です）。住人の生活時刻に合わせるかどうかは、Phase 2 で決めてください。Phase 1 では触れていません。

---

## 3. QA 結果（実ブラウザ：Google Chrome headless + SwiftShader WebGL）

ページ例外はすべてのケースで **0 件** でした。描画ループはすべての URL で継続しています（`renderer.info.render.frame` の増加で確認）。
生データは `qa/phase1/qa_results.json`、スクリプトは `tests/qa_phase1_*.py` にあります。

> 補足：サンドボックスからは DHT 進捗 API（GAS）に接続できません。そのため `?km` を付けない URL では、Journey Progress が既存のエラー表示（「進捗データを取得できませんでした（0 km 表示）」）になり、SCHEDULE DEBUG の KM は `–` になります。これは既存の挙動で、今回の変更とは無関係です。

### Valid
| URL | Schedule Time | minutesOfDay | Override |
|---|---|---|---|
| `?debug=1&time=0000` | 00:00 | 0 | ON |
| `?debug=1&time=0459` | 04:59 | 299 | ON |
| `?debug=1&time=0500` | 05:00 | 300 | ON |
| `?debug=1&time=0645` | 06:45 | 405 | ON |
| `?debug=1&time=1200` | 12:00 | 720 | ON |
| `?debug=1&time=1645` | 16:45 | 1005 | ON |
| `?debug=1&time=1830` | 18:30 | 1110 | ON |
| `?debug=1&time=2359` | 23:59 | 1439 | ON |

### 既存パラメータとの組合せ
| URL | Schedule | Visual (tod.mode) | KM |
|---|---|---|---|
| `?debug=1&time=1645&km=750` | 16:45 ON | night (auto) | 750 (url) |
| `?debug=1&time=0230&km=1500` | 02:30 ON | night (auto) | 1500 (url) |
| `?debug=1&time=0230&timeMode=day` | 02:30 ON | **day (URL)** | – |
| `?debug=1&time=1830&timeMode=night` | 18:30 ON | night (URL) | – |
| `?debug=1&timeMode=evening&km=1200`（time なし） | JST 時刻・OFF | evening (URL) | 1200 (url) |

### Invalid（アプリはすべて正常に起動し、JST 時刻に戻る。debug 時だけ警告を表示）
`2400` `2360` `9999` `abcd` `930`（必須分）に加え、`2500` `1260` `''`（空）も確認しました。いずれも `Override: OFF (JST clock)`、`⚠ time=… invalid → ignored`、例外 0 件です。

### 時刻境界（§15。実ブラウザで各 URL を読み込んで確認）
04:59→299 / 05:00→300、05:59→359 / 06:00→360、11:59→719 / 12:00→720、12:59→779 / 13:00→780、17:59→1079 / 18:00→1080、20:59→1259 / 21:00→1260、22:59→1379 / 23:00→1380、23:59→1439 / 00:00→0。
いずれも minutesOfDay が 1 分差の整数で、半開区間で曖昧さなく判定できます。`inTimeRange` の境界・日付またぎは単体テストで確認しました。

### MAP / Train / Ship
`?debug=1&time=1645&km=1500` で次の順に遷移し、**すべて 16:45 / 1005 / ON のまま**でした。

MAP → MAP VIEW 切替 → Train interior → MAP → Ship interior → MAP → Train interior（再入室）

- View 欄は `MAP (vehicle)` / `TRAIN interior` / `SHIP interior` と正しく切り替わりました。
- invalid（`time=2500`）でも、Ship 内で fallback 表示を確認しました（`07_ship_invalid2500.png`）。

### Reload
`?time=1645` で reload した後も 16:45 / overridden のままでした。`localStorage` には何も保存していません（URL が唯一の override source です）。

### `?debug` なし
`?time=1645`（debug なし）の場合、枠は非表示で子要素も 0 個です。clock の値は 16:45 です（Phase 2 から利用可能）。
パラメータなし（`/`）でも、例外 0 件で Train / Ship の入退室と zone（warp）メニューの動作を確認しました。

### mobile（タッチ UI、`is-touch` を確認）
| 画面 | 枠の位置（top–bottom, px） | 周囲 |
|---|---|---|
| 縦 390×844 MAP | 279–430 | CAMERA 52–86、CONTROLS 798– |
| 縦 390×844 Train | 279–430 | プレート 12–56、スティック 692– |
| 横 844×390 MAP | 104–227 | CAMERA 64–98、CONTROLS 344– |
| 横 844×390 Train | 104–227 | プレート 12–66、スティック 250– |

既存 UI とは重なりません。初回は横向きでスティックと 5px 重なっていたため、修正しました。

### Performance
- `?time` の解析は初回に 1 回だけです。`requestAnimationFrame` には何も追加していません。
- QA 用の計測で、MAP の定常状態 5 秒間について次を確認しました。
  - `URLSearchParams` の生成：**0 回**
  - `Date.now()` の呼び出し：**0 回**
  - SCHEDULE DEBUG の DOM 変更：**0 回**
  - Train 内 3 秒間の `URLSearchParams` の生成も 0 回でした。
- debug 時は 1 秒ごとのタイマーで値を比較し、変わった行の `textContent` だけを書き換えます。DOM は最初に 1 回作るだけです。
- debug でないときは、タイマーも DOM もありません。

### 自動テスト（`tests/scheduleclock.test.mjs`、`node --test tests/scheduleclock.test.mjs`）
**10 / 10 pass**（`qa/phase1/unit_test_results.txt`）
- 有効値：0000→0、0459→299、0500→300、1200→720、1645→1005、2359→1439 など
- 無効値：2400 / 2360 / 1260 / abcd / 930 / 空 / 全角 / 非文字列 → null
- その他：`?time` と km / timeMode / debug の併用、invalid 時の JST fallback、JST 計算が端末のタイムゾーンに依存しないこと、分単位キャッシュ、半開区間と日付またぎの境界、Node 環境（`location` なし）で例外が出ないこと

### スクリーンショット（`qa/phase1/`）
| ファイル | 内容 |
|---|---|
| `01_time1645_map.png` | `?debug=1&time=1645`：Schedule Time 16:45 |
| `02_time0230_timeModeDay.png` | `?debug=1&time=0230&timeMode=day`：schedule 02:30、画面は day |
| `03_time1645_km750.png` | `?debug=1&time=1645&km=750`：time と km の両立 |
| `04_invalid2500_fallback.png` | `?debug=1&time=2500`：正常起動・JST に fallback・警告表示 |
| `05_train_interior_time1645.png` / `06_ship_interior_time1645.png` | Train / Ship 内でも 16:45 |
| `07_ship_invalid2500.png` | Ship 内の invalid fallback |
| `08_nodebug_time1645.png` | debug なしでは枠が出ない |
| `09_mobile_*_map.png` / `10_mobile_*_train.png` | モバイル縦・横（MAP / Train） |

---

## 4. 回帰
- 変更した既存ファイルは `main.js`（import と初期化の追加のみ）・`index.html`（空の `<aside>` 1 つ）・`style.css`（末尾への追記のみ）の 3 つです。
- `timeofday.js`・`progress.js`・`ui.js`・`boarding.js`・`interior/*` には手を入れていません。
- そのため、次の項目のコードパスは変わっていません：timeMode、km override、Journey Progress、hologram / DOHENTAI Ranking、resident interaction、mobile controls、warp menu、scenery、wake、zone culling。
- 実ブラウザでは、MAP の描画、Train / Ship の入退室・移動・zone メニュー、timeMode の固定・自動、km override を確認し、例外は 0 件でした。

## 5. Phase 1 でやっていないこと
住人の時間別配置、resident 移動、Room Lock、warp menu 制御、dialogue 変更、Corridor 歩行、AnimationMixer、sleep / eat animation、View Room 移動、Dining 配置、怪しい料理、赤い煙・緑の煙は、いずれも未着手です。

## 6. 変更ファイル一覧
| ファイル | 種別 | 内容 |
|---|---|---|
| `js/scheduleclock.js` | 新規 | schedule clock（`?time` の解析・validation・JST fallback・shared API・`inTimeRange`） |
| `js/scheduledebug.js` | 新規 | SCHEDULE DEBUG 枠（debug 時のみ、1 秒ごとに差分だけ更新） |
| `js/main.js` | 変更 | import 2 行、`window.DHT.schedule` / `scheduleDebug`、枠の初期化（`app` 定義の後） |
| `index.html` | 変更 | `<aside id="schedule-debug" hidden>` を 1 つ追加 |
| `css/style.css` | 変更 | 末尾に `.sched-debug` のスタイルを追記 |
| `tests/scheduleclock.test.mjs` | 新規 | 単体テスト（node:test） |
| `tests/qa_phase1_browser.py` / `qa_phase1_mobile.py` / `qa_phase1_smoke.py` | 新規 | 実ブラウザ QA（Playwright。Chrome のパスは `/usr/bin/google-chrome`） |
| `qa/phase1/*` | 新規 | スクリーンショット・`qa_results.json`・`unit_test_results.txt` |
| `REPORT_PHASE1.md` / `changed_files.txt` | 新規 | 本書・変更一覧 |
