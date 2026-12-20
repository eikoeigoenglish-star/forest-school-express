# REPORT Phase 2.5 — Train / Ship 住人スケジュール分離

住人スケジュールを **列車用 TSV と船用 TSV の 2 系統** に分けました。同じ時刻でも、乗り物ごとに次の 3 点が別々に決まります。

- 誰がどこにいるか
- 何を話すか
- 各部屋が Lock かどうか

あわせて、Room Lock の正式ルール（部屋に 1 人以上いて、全員が sleeping）を、全 1440 分・全部屋で TSV の Lock 列と照合しました。

3D には触れていません。GLB の移動、door / warp / culling、アニメーション、煙や小物はすべて未着手です。

---

## 1. TSV の保存場所と build process

| 役割 | ファイル |
|---|---|
| 列車の正解データ | `data/residents/dht_express_resident_schedule_train_with_dynamic_lock.tsv`（受領ファイルを無改変で保存。103 行、sha256 `4211efb3…`） |
| 船の正解データ | `data/residents/dht_express_resident_schedule_ship_with_dynamic_lock.tsv`（受領ファイルを無改変で保存。102 行、sha256 `daa7ecac…`） |
| 変換スクリプト | `tools/build_resident_schedule.mjs`（`node tools/build_resident_schedule.mjs` / `--check`） |
| 生成物 | `js/interior/data/residentschedule.js`（手で編集しない。列車・船の両方を 1 ファイルに生成） |
| resolver | `js/residentschedule.js` |

- Phase 2 の 1 系統の TSV（`dht_express_resident_schedule_dialogue.tsv`）は、今回の 2 ファイルに置き換わったため**削除しました**。正解データが 2 か所以上に残らないようにするためです。
- **build script は必ず列車・船の両方を処理します。** 片方の TSV が欠けると生成せず、エラーで止まります（テスト済み）。
- 乗り物ごとに次の検証を行い、どれかに違反すると生成しません。データは修正せず、例外で止めます。
  - 見出し 6 列、時刻の書式、キャラ名
  - **乗り物ごとの場所の語彙**：列車は Corridor あり・Room4 なし、船は Room4 と Aft Observation Deck あり・Corridor なし
  - Lock 列が TRUE / FALSE であること。`(Lock)` 表記と Lock 列が一致すること。Lock = TRUE は部屋だけ
  - セリフ `-` の行は、備考に睡眠を表す語があること
  - gap / overlap がないこと
  - **Room Lock ルールとの全分一致**
- **drift check**：単体テストで、2 つの TSV から生成し直した結果とコミット済みの生成物を、文字単位で比較しています。
- 文字単位の照合：両 TSV の全行（103 行＋102 行）について、表示名・時間帯・場所＋`(Lock)`・Lock 列・セリフ・備考を原文と照合しました。`⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️` もコードポイント単位で照合しています。

> **ご確認ください（TSV の文言差）**：新しい TSV では 2 か所のセリフで、Phase 2 の TSV の**全角スペース（U+3000）が半角スペース**に変わっています。今回の TSV が正解データなので、**そのまま（半角）保持しています。** 意図した変更でなければ、TSV を直して `node tools/build_resident_schedule.mjs` を再実行してください。
> - リンさん 18:00–19:00：「今度は緑色ですか！？ これ、本当に…」
> - Cさん 12:00–13:00：「…これ食べてみて！ 赤い煙はサービスだよ！」
>
> どちらも列車・船の両方の TSV で同じです。文言の変更はこの 2 か所だけです。列車 TSV では、Lock 列に合わせて A・Sy・M の昼寝の行が細かく分割されています（Phase 2 の 97 行 → 103 行）。

## 2. runtime data 構造
```js
// js/interior/data/residentschedule.js（自動生成）
export const SCHEDULE_RESIDENTS = [{ id: 'rin', code: 'Rin', name: 'リンさん' }, …];   // 列車・船で共通
export const RESIDENT_SCHEDULES = {
  train: { source: { file, sha256, rows: 103 }, rooms: ['Room1','Room2','Room3'],
           locations: ['Room1','Room2','Room3','Corridor','View Room','Dining & Lounge'], entries: [ … ] },
  ship:  { source: { file, sha256, rows: 102 }, rooms: ['Room1','Room2','Room3','Room4'],
           locations: ['Room1','Room2','Room3','Room4','Aft Observation Deck','View Room','Dining & Lounge'], entries: [ … ] },
};
// entry: { id, start, end, location, locked, sleeping, dialogue, note, row }
```
- **resident ID は列車・船で共通**です（`rin / monkey / squirrel / duck / dog / cat / pony / tiger / rabbit`）。乗り物ごとに ID は作っていません。
- `locked` は TSV の Lock 列の値で、住人個人ではなく「**その住人がその時間帯にいる部屋**」の Lock を表します。
- `sleeping` はセリフが `-` の行です（`dialogue: null`）。Phase 2 と同じ扱いです。

## 3. 乗り物の選択（vehicle selection）

| 画面 | 使う schedule | 判定方法 |
|---|---|---|
| Train interior | **train** | `boarding.kind`（乗った乗り物。km は見ない） |
| Ship interior | **ship** | `boarding.kind` |
| MAP | 今日の担当の乗り物 | **既存の `vehicles.plan.ship.active`**（`vehicles.js setProgress`：今日の累積 km が列車区間の終点 = 鹿児島新港 1325.9 km を越えていれば船）。VEHICLE VIEW の既定の追跡対象（`followTarget()` の override なし）と同じ判定です |
| MAP（乗り物モデルの読み込み前） | 未確定（null） | 一瞬だけ。Debug では `– (MAP: loading)` と表示 |

- **MAP での判定**：新しい km の閾値は作っていません。既存の `vehicles.plan` をそのまま参照しています。
  - 左上のボタンで選ぶ追跡対象（`followOverride`）は「カメラがどちらを見ているか」なので、住人の schedule には使っていません。
  - 進捗 API が取得できないときは、既存の処理で 0 km（列車）になります。
- 実装は `main.js` で `residents.setVehicleProvider(() => …)` を 1 か所登録するだけです。resolver は DOM や `boarding` を直接参照しません。

## 4. resolver API の変更（`js/residentschedule.js`）

すべての関数の**第 3 引数に `vehicleType`（`'train'` | `'ship'`）**を追加しました。Phase 2 の第 1・第 2 引数はそのままです。

```js
getResidentState(residentId, minutesOfDay, vehicleType)
getAllResidentStates(minutesOfDay, vehicleType)          // 例：getAllResidentStates(510, 'ship')
getResidentsInLocation(location, minutesOfDay, vehicleType) // getResidentsInLocation('Room4', 510, 'ship') → [Syさん]、'train' → []
getLocationState(location, minutesOfDay, vehicleType)    // 部屋なら locked = Room Lock。その乗り物に無い場所は null
getLocationOccupancy(minutesOfDay, vehicleType)
getRoomState(roomId, minutesOfDay, vehicleType)          // 新規（下記）
getAllRoomStates(minutesOfDay, vehicleType)              // 新規：乗り物の全部屋
getVehicleRooms(v) / getVehicleLocations(v) / getVehicleContext() / setVehicleProvider(fn) / resolveVehicle(v)
getCurrentResidentStates(vehicleType?)                   // schedule clock の現在の分
// QA 用: findMatchingStates(id, m, v) / validateResidentSchedule({ vehicle }) / printResidentStates(m, v)
```
- **曖昧な fallback はしません。**
  - `vehicleType` が `'train'` / `'ship'` 以外（`'bus'`・`'TRAIN'`・`null`・`''` など）の場合は、`null`（配列を返す関数は `[]`）を返し、console.warn を 1 回だけ出します。**黙って列車として扱うことはしません。**
  - `vehicleType` を**省略した場合だけ**、登録された「現在の乗り物」（§3）を使います。未登録・未確定なら `null` です。
- 戻り値の state に `vehicle` を追加しました。Debug の詳細欄にも「(ship TSV row 28)」のように、どちらの TSV の何行目かを表示します。
- km は今回も判定に使っていません（引数にもありません）。

### Room state helper（Phase 3 の door lock・warp 無効化・culling 用）
```js
getRoomState('Room3', 510, 'train')
// → { roomId: 'Room3', vehicle: 'train', minutesOfDay: 510, locked: true, tsvLocked: true,
//     occupants: ['cat', 'tiger'], sleepingOccupants: ['cat', 'tiger'], residents: [state, state] }
```
- `locked` は正式ルール（`occupants.length > 0 && occupants.every(sleeping)`）で求めた値です。空室は `false` になります。
- `tsvLocked` は、その部屋にいる住人の TSV Lock 列の値です。全分で `locked` と一致することを検証済みです。
- その乗り物に無い部屋（`getRoomState('Room4', …, 'train')`）は `null` を返します。

## 5. 部屋割り

| 部屋 | Train | Ship |
|---|---|---|
| Room1 | リンさん | リンさん |
| Room2 | Cさん・Sさん・Hさん・Yさん | Cさん・Sさん |
| Room3 | Aさん・Dさん・Syさん・Mさん | Yさん・Aさん・Mさん |
| Room4 | （なし） | Hさん・Dさん・Syさん |
| 運動の場所 | Corridor | **Aft Observation Deck** |

単体テストで確認した内容：
- 1440 分のどの時点でも、列車に Room4・Aft Observation Deck は現れず、船に Corridor は現れません。
- 02:30 時点の部屋割りが上の表と一致します。

## 6. Room Lock の時間（住人から導いた値で、TSV の Lock 列と一致）

| 部屋 | Train | Ship |
|---|---|---|
| Room1 | 00:00–05:00 | 00:00–05:00 |
| Room2 | 00:00–05:00, 23:00–24:00 | 00:00–05:00, **21:00–24:00** |
| Room3 | 00:00–05:00, **08:00–12:00, 15:00–16:00**（昼寝） | 00:00–06:00, **08:00–10:00, 13:00–17:00**（昼寝） |
| Room4 | （部屋なし） | 00:00–05:00, **08:00–12:00, 15:00–16:00**（昼寝） |

§10 / §11 の期待値と**完全に一致**しました（単体テストで文字列として比較）。

## 7. 自動 QA 結果

- `node --test tests/*.test.mjs` → **27 / 27 pass**（Phase 2.5 の 17 件＋Phase 1 の 10 件）
- `node tools/build_resident_schedule.mjs --check` → 生成物は 2 つの TSV と一致
- `node tests/qa_phase2_5_schedule.mjs qa/phase2_5` → `qa/phase2_5/schedule_qa.md` / `.json`

| check | Train | Ship |
|---|---|---|
| state resolutions（9 × 1440） | 12,960 | 12,960 |
| **合計** | **25,920（すべてちょうど 1 件に一致）** | |
| gap | **0** | **0** |
| overlap | **0** | **0** |
| 表引き ↔ inTimeRange 全走査の不一致 | 0 | 0 |
| max occupancy | **4**（5 人以上は 0 件） | **4**（5 人以上は 0 件） |
| **Lock rule mismatch**（導いた Room Lock ≠ TSV Lock） | **0** | **0** |
| 部屋以外の場所での Lock = TRUE | 0 | 0 |

Lock ルールは 3 系統で独立に検証しています。
1. build script が生成時に検証します。
2. resolver の `validateResidentSchedule` が検証します。
3. テストが**生の TSV の行だけ**から Lock を導き、各行の Lock 列と比較します。

テストでは次の 2 つの改ざんを TSV に加え、どちらも `Room Lock rule mismatch` で落ちることを確認しました。
- 起きている住人がいる部屋を Lock にする
- 全員が寝ているのに Lock を外す

境界の確認：
- 時刻の境界 10 組（04:59/05:00 … 23:59/00:00）では、両乗り物の全 9 人が、ちょうど 1 件の行に一致しました。
- Lock の境界も確認しました。
  - 船 Room2 は 20:59 に open、21:00 に LOCK
  - 列車 Room2 は 22:59 に open、23:00 に LOCK
  - 船 Room3 は 05:59 に LOCK、06:00 に open
  - 列車 Room3 は 11:59 に LOCK、12:00 に open

## 8. 時刻別の比較（🔒 = 部屋が Lock、💤 = sleeping。Dining = Dining & Lounge、View = View Room、Aft Deck = Aft Observation Deck）

#### 08:30
| | Rin | C | S | H | Y | A | D | Sy | M | Room Lock |
|---|---|---|---|---|---|---|---|---|---|---|
| **TRAIN** | Room1 | Room2 | Room2 | View | Corridor | Room3 🔒 💤 | Corridor | Room3 🔒 💤 | View | Room1 open · Room2 open · Room3 **LOCK** |
| **SHIP** | Room1 | Room2 | Room2 | View | Aft Deck | Room3 🔒 💤 | Aft Deck | Room4 🔒 💤 | View | Room1 open · Room2 open · Room3 **LOCK** · Room4 **LOCK** |

- 列車の Room3 は A・Sy の 2 人が寝ていて LOCK です。
- 船では A が Room3、Sy が Room4 に分かれ、それぞれの部屋が LOCK です。

#### 15:30
| | Rin | C | S | H | Y | A | D | Sy | M | Room Lock |
|---|---|---|---|---|---|---|---|---|---|---|
| **TRAIN** | Room1 | Room2 | Corridor | Room2 💤 | View | Room3 🔒 💤 | View | Room3 🔒 💤 | Room3 🔒 💤 | Room1 open · Room2 open · Room3 **LOCK** |
| **SHIP** | Room1 | Room2 | Aft Deck | Room4 🔒 💤 | View | Room3 🔒 💤 | View | Room4 🔒 💤 | Room3 🔒 💤 | Room1 open · Room2 open · Room3 **LOCK** · Room4 **LOCK** |

- 列車の H は Room2 で寝ていますが、C が起きているので Room2 は open です。
- 船の H は Room4 で Sy と一緒に寝ていて、Room4 は LOCK です。

#### 21:30
| | Rin | C | S | H | Y | A | D | Sy | M | Room Lock |
|---|---|---|---|---|---|---|---|---|---|---|
| **TRAIN** | Room1 | Room2 💤 | Room2 💤 | Room2 | Room2 | View | Room3 | View | View | Room1 open · **Room2 open** · Room3 open |
| **SHIP** | Room1 | Room2 🔒 💤 | Room2 🔒 💤 | Room4 | Room3 | View | Room4 | View | View | Room1 open · **Room2 LOCK** · Room3 open · Room4 open |

- **列車の Room2 は OPEN** です（C・S は寝ていますが、H・Y が起きています）。
- **船の Room2 は LOCK** です（Room2 にいるのは C・S だけで、2 人とも寝ています）。
- この差は、単体テスト・Node の QA・実ブラウザ QA の 3 つで確認しました。

#### 23:30
| | Rin | C | S | H | Y | A | D | Sy | M | Room Lock |
|---|---|---|---|---|---|---|---|---|---|---|
| **TRAIN** | Room1 | Room2 🔒 💤 | Room2 🔒 💤 | Room2 🔒 💤 | Room2 🔒 💤 | Room3 | Room3 | Corridor | Room3 | Room1 open · Room2 **LOCK** · Room3 open |
| **SHIP** | Room1 | Room2 🔒 💤 | Room2 🔒 💤 | Room4 💤 | Room3 💤 | Room3 | Room4 | Aft Deck | Room3 | Room1 open · Room2 **LOCK** · Room3 open · Room4 open |

- 両方とも Room2 は LOCK です。
- 船の Room3 は Y が寝ていますが、A・M が起きているので OPEN です。
- 船の Room4 は H が寝ていますが、D が起きていて Sy は Aft Deck にいるので OPEN です。

#### 特殊イベント（両方の乗り物）
- 12:30 の Dining & Lounge にはリンさん・Cさん・Sさんがいて、赤い煙のセリフが選ばれます。
- 18:30 の Dining & Lounge にはリンさん・Hさんがいて、緑の煙のセリフが選ばれます。
- 列車・船ともに単体テストと実ブラウザで確認しました。

その他の時刻（02:30・05:30・09:30・11:30・12:30・16:30・18:30）を含む全員の場所・セリフ・TSV 行は、`qa/phase2_5/schedule_qa.md` にあります。

## 9. SCHEDULE DEBUG
- 先頭に **Vehicle** 行を追加しました。
  - 表示は `TRAIN (interior)` / `SHIP (interior)` / `TRAIN (MAP: journey)` / `SHIP (MAP: journey)` のいずれかです。
  - 列車は緑、船は水色で表示します。
- 住人の下に **Rooms** 行を追加しました。
  - 表示例：列車は `R1 open 0/1 · R2 open 2/4 · R3 LOCK 2/2`、船は R4 まで出ます。
  - 数字は「sleeping / 在室人数」です。LOCK の部屋は赤い背景で表示します。
  - マウスを乗せると、在室している住人のコードを表示します。
- 住人の行に出る LOCK タグは「その住人がいる部屋が Lock」の意味です。
- 詳細欄の見出しは「Sさん 15:00–17:00 (ship TSV row 28)」の形です。
- 住人の state を引き直すのは、**分または乗り物が変わったときだけ**です。Rooms 行の DOM は乗り物が変わったとき（部屋数が 3 ↔ 4 になるとき）だけ作り直し、それ以外は文字だけを書き換えます。
- console.table は、乗り物が決まった・変わったときだけ出力します。
- 低い画面では、Vehicle・Time・Override・KM を 1 行にまとめます。

## 10. ホログラム時計
変更していません。Phase 2 の `getScheduleTime().label` を列車・船で共用しています（時計の処理は複製していません）。`?time=1645` では、列車・船の両方でホログラムが 16:45 になることを canvas の画像で確認しました。

## 11. 実ブラウザ QA（Chrome headless + SwiftShader、`tests/qa_phase2_5_browser.py`）

結果は `qa/phase2_5/browser_qa_results.json` にあります（パート 1・2 は `browser_qa_log_part1_2.txt` から取り込み）。**全体を通してページ例外 0 件、不一致 0 件**でした。

- **§35 / §36：11 時刻 × Train / Ship interior**（02:30・05:30・08:30・09:30・11:30・12:30・15:30・16:30・18:30・21:30・23:30）
  - 各時刻で列車に乗って確認し、降りてから船に乗って確認しました。
  - Debug の Vehicle 行（`TRAIN (interior)` / `SHIP (interior)`）、9 人の場所・LOCK・SLEEP、Rooms 行の各部屋の Lock が、resolver の期待値と全件一致しました。
  - 9 人全員の行を実際にクリックし、詳細欄のセリフ・備考・「(train|ship TSV row n)」が一致することを確認しました（**11 時刻 × 2 乗り物 × 9 人 = 198 件すべて一致**）。
  - 実ブラウザで確認した Rooms 行（抜粋）：

| 時刻 | TRAIN | SHIP |
|---|---|---|
| 08:30 | R1 open 0/1 · R2 open 0/2 · **R3 LOCK 2/2** | R1 open 0/1 · R2 open 0/2 · **R3 LOCK 1/1 · R4 LOCK 1/1** |
| 15:30 | R1 open 0/1 · R2 open 1/2 · **R3 LOCK 3/3** | R1 open 0/1 · R2 open 0/1 · **R3 LOCK 2/2 · R4 LOCK 2/2** |
| 21:30 | R1 open 0/1 · **R2 open 2/4** · R3 open 0/1 | R1 open 0/1 · **R2 LOCK 2/2** · R3 open 0/1 · R4 open 0/2 |
| 23:30 | R1 open 0/1 · **R2 LOCK 4/4** · R3 open 0/3 | R1 open 0/1 · **R2 LOCK 2/2** · R3 open 1/3 · R4 open 1/2 |
| 02:30 | R1–R3 すべて LOCK | R1–R4 すべて LOCK |

  （数字は sleeping / 在室人数。Rooms 行は在室を Room 内だけで数えます。たとえば 08:30 の列車の R2 は C・S の 2 人で、Y と D は Corridor にいます）

- **MAP での乗り物の判定**
  - `?debug=1&time=0830&km=750`：既存の `vehicles.plan.ship.active = false` なので **TRAIN (MAP: journey)** になり、列車の 08:30 の state が表示されました。
  - `?debug=1&time=0830&km=1500`：`plan.ship.active = true` なので **SHIP (MAP: journey)** になり、Room4 と Aft Observation Deck が表示されました。
  - **§29 / §30 の確認**：km=1500（MAP では SHIP）の状態で列車に乗ると **TRAIN (interior)**、km=750 の状態で船に乗ると **SHIP (interior)** になりました。km によって誤った schedule が選ばれることはありません。降りると MAP の判定に戻ります。KM 行は 750 (url) / 1500 (url) で、`?km=` は従来どおり動作しています。
- **GLB を移動していないこと**：列車・船とも、全キャラクターのワールド座標が 08:30 と 21:30 で完全に一致しました。
- **ホログラム時計**：`?time=1645` で、列車・船とも canvas の時計が **16:45** になりました（`hologram_train_1645.png` / `hologram_ship_1645.png`）。CM・Ranking・案内図・News の各スライドも従来どおり描画されることを確認しました（`hologram_ship_slide_*.png`）。
- **timeMode の独立**：`?debug=1&time=0230&timeMode=day` で船に乗ると、schedule は 02:30（船の 02:30 の state、R1〜R4 すべて LOCK）、見た目は day (URL)、ホログラムは 02:30 でした。
- **regression**
  - `time=2500` と `abcd` は、JST に戻ったうえで、警告と 9 行が表示されました。
  - `?time=2130`（debug なし）は、枠を作らずに clock が 21:30、乗り物は train（MAP: journey）、9 人が解決されました。
  - `?timeMode=evening&km=1200` とパラメータなしも正常でした。
- **Performance（`?time` 固定、QA 用の計測）**：Ship 内 4 秒間と MAP 5 秒間で、`URLSearchParams` の生成・`Date.now()` の呼び出し・SCHEDULE DEBUG の DOM 変更（属性を含む）はすべて **0 回**でした。
  - 初回の計測では、`data-vehicle` 属性を毎秒同じ値で書き直していたため 1 秒に 1 回の DOM 変更が出ていました。値が変わったときだけ書くように直し、0 回になったことを再計測で確認しています。
- **モバイル（Ship 内で Sy を選択した状態）**
  - 縦 390×844：枠は 175–534 px で、スティック（692–）とは重なりません。
  - 横 844×390：枠は 104–237 px で、CAMERA（–98）とスティック（250–）の間に収まります。初回は枠の下端が 250 px でスティックに接していたため、低い画面では「Residents:」の見出しを畳んで詰めました。

### スクリーンショット（`qa/phase2_5/`）
| ファイル | 内容 |
|---|---|
| `0830_train.png` / `0830_ship.png` | 08:30。列車は R3 LOCK（A・Sy）、船は R3 LOCK（A）＋ R4 LOCK（Sy） |
| `1530_train.png` / `1530_ship.png` | 15:30。列車は R3 LOCK（3/3）、船は R3・R4 LOCK。H の居場所が異なる（Room2 / Room4） |
| `2130_train.png` / `2130_ship.png` | 21:30。**列車 R2 open 2/4 / 船 R2 LOCK 2/2**（C を選択） |
| `2330_train.png` / `2330_ship.png` | 23:30。両方 R2 LOCK。船の R3・R4 は open、Sy は Aft Observation Deck |
| `map_0830_km750.png` / `map_0830_km1500.png` | MAP。km に応じて既存の判定で TRAIN / SHIP |
| `ship_0230_timeModeDay.png` | 船で schedule 02:30、見た目は day |
| `invalid2500.png` | invalid 時は fallback |
| `mobile_{portrait,landscape}_ship_0830.png` | モバイル（船・Room4 の表示） |
| `hologram_*.png` | ホログラム canvas（列車・船とも 16:45、02:30 + day、各スライド） |

> 補足：最初の実行はテストの時間上限（50 分）に達し、パート 3 の途中で止まりました。そのため、スクリプトをパートごとに再実行できるようにし（`parts=` / `times=` 引数。結果は JSON に追記）、パート 3〜5 を再実行しました。パート 1・2 の結果は、その実行のログ（`browser_qa_log_part1_2.txt`）に全件残っています。

## 12. Performance
- TSV の parse は runtime では行いません（生成済みの module を import するだけ）。
- 表は乗り物ごとに、初回利用時に 1 回だけ作ります（各 12,960 要素）。判定は表引きのみで、Node で約 0.1 µs です。
- `getAllResidentStates` は、乗り物ごとに直前の分の結果をそのまま返します。
- 毎フレームの処理は追加していません。
  - 列車・船の両方を毎フレーム評価することはありません。
  - Debug は 1 秒ごとのタイマーで、乗り物（`boarding.inRoom` / `vehicles.plan` のフラグ）と分を比べ、変わったときだけ再評価します。
  - DOM の探索はしていません。
- 全数検証（両乗り物で約 150 ms）は QA 専用で、起動時には実行しません。

## 13. Phase 3 から使う API
```js
const t = getScheduleTime();
const v = getVehicleContext().vehicle;                  // 'train' | 'ship'（室内では乗った乗り物）
getRoomState('Room2', t.minutesOfDay, v).locked         // door lock・warp メニュー無効化
getAllRoomStates(t.minutesOfDay, v)                     // warp メニュー全体の判定
getResidentsInLocation('Aft Observation Deck', t.minutesOfDay, 'ship') // 配置・culling
getResidentState('rin', t.minutesOfDay, v).sleeping     // 話しかけの無効化（dialogue === null）
```

## 14. 変更ファイル一覧（Phase 2 → Phase 2.5）
| ファイル | 種別 | 内容 |
|---|---|---|
| `data/residents/dht_express_resident_schedule_train_with_dynamic_lock.tsv` | 新規 | 列車の正解データ（無改変） |
| `data/residents/dht_express_resident_schedule_ship_with_dynamic_lock.tsv` | 新規 | 船の正解データ（無改変） |
| `data/residents/dht_express_resident_schedule_dialogue.tsv` | **削除** | Phase 2 の 1 系統の TSV（上の 2 ファイルに置き換え） |
| `tools/build_resident_schedule.mjs` | 変更 | 2 系統の生成。乗り物ごとの場所の語彙、Lock 列、Room Lock ルールの検証 |
| `js/interior/data/residentschedule.js` | 変更（生成物） | `RESIDENT_SCHEDULES = { train, ship }` |
| `js/residentschedule.js` | 変更 | vehicle 対応の resolver、`getRoomState` / `getAllRoomStates`、乗り物の provider、Lock ルールの検証 |
| `js/scheduledebug.js` | 変更 | Vehicle 行・Rooms 行・乗り物の切り替えに追従 |
| `js/main.js` | 変更 | `residents.setVehicleProvider`（boarding / 既存の vehicles.plan） |
| `css/style.css` | 変更 | Rooms 行・Vehicle 行の色、低い画面で 1 行にまとめる配置 |
| `tests/residentschedule.test.mjs` | 変更 | 列車・船の単体テスト 17 件 |
| `tests/qa_phase2_5_schedule.mjs` / `tests/qa_phase2_5_browser.py` | 新規 | Phase 2 の QA スクリプト（`qa_phase2_schedule.mjs` / `qa_phase2_browser.py`）を置き換え。旧 API 前提だったため削除 |
| `qa/phase2_5/*` | 新規 | スクリーンショット・ホログラム画像・QA の JSON / MD |
| `REPORT_PHASE2_5.md` / `changed_files_phase2_5.txt` | 新規 | 本書・変更一覧 |

`js/interior/hologram.js`・`js/scheduleclock.js`・室内の 3D コードは変更していません。`qa/phase1`・`qa/phase2` の過去の結果は記録として残しています。

## 15. 未実装（Phase 3 以降）
次の項目は、いずれも未着手です。
- 住人の 3D 配置：resident GLB の位置変更、部屋への実際の配置、Corridor / Aft Observation Deck への移動、waypoint
- アニメーション：AnimationMixer、walk / sit / sleep / eat の各アニメーション
- Lock と通行制御：door lock、warp メニューの無効化、Room culling・resident culling の変更
- 演出と小物：赤い煙・緑の煙、料理・バナナ・ドングリ・ニンジン・書道・資格本などの小物
- 話しかけ：睡眠中の話しかけ無効化
- km によるセリフ分岐
