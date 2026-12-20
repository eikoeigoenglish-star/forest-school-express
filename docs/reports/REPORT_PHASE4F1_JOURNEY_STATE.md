# REPORT — Phase 4F-1 Journey State Control

FOREST SCHOOL EXPRESS（repository `forest-school-express`）に、**日付 `t`（GSS の today）と累積距離 `d`** による旅程状態制御を追加しました。
HUD の意匠・ブランド表記・3D コンテンツは変更していません（§26 のとおり、変えたのは Ship ボタンの表示／非表示だけ）。

---

## 1. baseline

| 項目 | 内容 |
|---|---|
| 使用した ZIP | 添付の `dht-express-main.zip`（43.8 MB）。これを唯一の baseline として展開・解析してから実装 |
| 中身 | Phase 4D の baseline に **Phase 4E Sleep Polish のコード**（`js/interior/sleepvisual.js`、`characters.js` の 【Phase 4E】 部分）が入った状態 |
| ⚠ 想定との差 | 依頼文の想定は `dht-express-phase4e-sleep-polish.zip`・既存テスト 93 件でしたが、添付 ZIP には `REPORT_PHASE4E_SLEEP_POLISH.md` と Phase 4E の unit test が含まれておらず、**既存テストは 77 件**でした（`npm test` = 77 / 77 PASS）。Phase 4E の実装コード自体はあるため、そのまま baseline として扱っています。Phase 4E の 16 件のテストが別にある場合は、追加して実行すれば本変更とは独立に通るはずです（本変更は Phase 4E のファイルに触れていません） |
| 旧名 | `package.json` の `dht-express`、historical report の `DHT EXPRESS` 等はそのまま（対象外） |

---

## 2. 変更ファイル一覧

新規

| ファイル | 内容 |
|---|---|
| `js/journeystate.js` | **journey state の判定（唯一）**：`getJourneyState` / `deriveJourney`（effective distance・乗り物の利用可否・resident mode・景色の流れ）、GSS today の読み取り、`?date=` の解析、PRELAUNCH の部屋割り・固定セリフ。three.js / DOM 非依存 |
| `js/journeyresidents.js` | resolver の外側の薄い override 層（乗り物ごとの mode：`schedule` / `absent` / `prelaunch`） |
| `js/interior/journeyinterior.js` | `JourneyResidentPlacer`（ResidentPlacer の subclass）・`JourneyRoomAccess`（RoomAccess の subclass）。入力の state だけを journey 込みに差し替える |
| `tests/journeystate.test.mjs` | 新規 unit test 23 件 |
| `tests/qa_phase4f1_browser.py` | 実ブラウザ QA（9 URL・transition・vehicle switch・fallback） |
| `tools/build_phase4f1_validation.mjs` | `docs/phase4f1_validation.json` の生成 |
| `docs/phase4f1_validation.json` | machine-readable validation（§63） |
| `REPORT_PHASE4F1_JOURNEY_STATE.md` / `changed_files_phase4f1.txt` | 本レポート・変更一覧 |

変更

| ファイル | 変更点 |
|---|---|
| `js/main.js` | journey controller（日付の決定・`applyJourney`・`journeyScenery`・`DHT.journeyStatus()`・`DHT.debug.setJourney()`）。prelaunch は列車・HUD へ 0 km を渡す |
| `js/vehicles.js` | `applyJourney(j)`：船が使えない状態は MAP の船モデル（と札・クリック判定）を出さない、既定の追跡対象を journey state に合わせる |
| `js/ui.js` | `setShipAvailable(on)`：Ship mode button を `hidden` で MAP HUD から取り除く／戻す |
| `js/boarding.js` | 乗れない乗り物はクリック・`openDialog` とも不可。乗車時の車窓 km と景色の流れを journey state から乗り物ごとに渡す |
| `js/interior/train.js` | `JourneyResidentPlacer` / `JourneyRoomAccess` を使用、`setSceneryMoving()`・`applyJourneyState()` を追加（船は継承） |
| `js/interior/scenery.js` | `frozen` フラグ（景色の offset を進めない）。1 行の条件だけ |
| `js/scheduledebug.js` | SCHEDULE DEBUG に Journey / Date / Dist（raw / 列車 / 船）行。住人・部屋は journey override 込みで表示 |
| `css/style.css` | `.mode[hidden] { display: none; }`（既存の `[hidden]` 規則と同じ形。見た目の変更なし） |
| `README.md` | 先頭に Phase 4F-1 の状態表と `?date=` の説明 |

**無変更（md5 で確認）**：schedule TSV 2 本・`js/interior/data/residentschedule.js`・`js/residentschedule.js`・`js/interior/residentplacement.js`・`js/interior/roomaccess.js`・`js/interior/residentmovement.js`・`js/interior/sleepvisual.js`・`js/interior/characters.js`・GLB 全部。

---

## 3. journey state architecture

```
GSS（DHT API。既存の loadDhtApi：fetch → JSONP、1 回だけ通信）
  ├─ progress.currentKm ──────────────┐  （?km= があればそちら：既存仕様）
  └─ today（無ければ date） ──────────┤  （?date= があればそちら：QA 用）
                                      ▼
                    journeystate.js  getJourneyState({ date, distance })   ← 判定はここだけ
                                     deriveJourney(...) → { state, effective*Distance, trainAvailable, shipAvailable,
                                                            *SceneryMoving, residentMode{train,ship}, defaultVehicle }
                                      ▼  main.js applyJourney(j)（起動時 1 回 / DHT.debug.setJourney のときだけ）
   ┌──────────────────┬──────────────────────┬──────────────────────────┬───────────────────────────┐
   ▼                  ▼                      ▼                          ▼                           ▼
 ui.setShipAvailable  vehicles.applyJourney  journeyresidents            boarding.journeyScenery     室内.applyJourneyState
 (Ship ボタン)        (MAP の船・追跡対象)    .setJourneyResidentMode     (乗車時の km・景色の流れ)    (住人・Lock・景色を即反映)
                                              ▼
                       JourneyResidentPlacer / JourneyRoomAccess（Phase 4A / Phase 3 の本体は無変更。入力 state だけ差し替え）
```

- Train / Ship / resident / UI 側には日付・距離の条件を書いていません。どこも `deriveJourney` の結果（state・effective distance・利用可否・mode）だけを読みます。
- 当初は resolver（`residentschedule.js`）に override を入れる案でしたが、既存テストがこのファイルと `residentplacement.js`・`roomaccess.js` を md5 で凍結している（Phase 4C 以来の「schedule regression」）ため、**凍結ファイルには触れず**、外側の層（`journeyresidents.js`）と subclass（`journeyinterior.js`）で実装しました。

---

## 4. GSS today source

- 既存のデータ経路 `progress.js` の `loadDhtApi()`（同じ GAS endpoint・fetch → JSONP・ページ内 1 回だけ通信）をそのまま使用。新しい API は作っていません。
- 取り出し（`parseGssToday`）：`today` → `progress.today` → `data.today` → `date` → `data.date` の順で、最初に値があったものを使います。
  - 記録済みの実レスポンス（REPORT.md v21、2026-11-27 取得）はトップレベルに `"date": "2027-01-02"` を持っていました。依頼の `today` を第一に読み、無い場合だけ同じ GSS レスポンスの `date` を使います。
  - `today` に値があるのに日付として読めない場合は、`date` で補わず「日付不明」にします（安全側）。
- 形式：`YYYY-MM-DD` / `YYYY/MM/DD` / タイムゾーン表記なしの日時 → 書かれた日付のまま。`Z` や `+09:00` 付きの日時 → **JST（Asia/Tokyo）の日付**に変換（GAS が Sheets の日付を JSON 化すると `2026-12-25T15:00:00.000Z` = JST 12/26 になるため）。
- 比較は `'YYYY-MM-DD'` の文字列比較で、ブラウザの時計・タイムゾーンは使いません。
- `?km=` のときは進捗 API を呼ばない既存仕様のため、**today だけ**を同じ `loadDhtApi()` から取ります（DOHENTAI Ranking と共有の 1 回の通信）。
- ⚠ この作業環境からは GAS endpoint に到達できず（proxy で 403）、現在の本番レスポンスに `today` が入っていることは実機で確認できていません。§30 に記載。

## 5. distance source

- 通常：GSS `progress.currentKm`（既存の `parseProgress`。`previousProgressKm` は昨日 → 今日の再生にだけ使う）。
- QA：`?km=`（既存仕様のまま GSS より優先。`?prev=` も従来どおり）。
- `rawDistance`（GSS / `?km=` の値そのもの）と `effectiveTrainDistance` / `effectiveShipDistance` を分けて保持（§12）。

## 6. priority rules

```js
if (t is unknown || t < '2026-12-26') PRELAUNCH_EMPTY
else if (t < '2027-01-01')           PRELAUNCH_READY
else if (d <= 1325)                  TRAIN_JOURNEY
else if (d <= 2061)                  SHIP_JOURNEY
else                                 JOURNEY_COMPLETE
```
- **日付が距離より優先**：2026 年中に GSS へ正の距離が入っていても、列車は 0 km（unit test：1 / 100 / 1325 / 1326 / 2062 / 9999 km すべて）。
- 距離は依頼の概念コードどおりの式で、小数でも曖昧さなし（1325 < d < 1326 → SHIP、2061 < d < 2062 → COMPLETE）。距離が不明・負は 0 km 扱い。

---

## 7. PRELAUNCH_EMPTY（t < 2026-12-26）

| 項目 | 結果 |
|---|---|
| effective distance | 0 km（MAP の列車 0 km・HUD の Today 0 km。GSS の値が正でも） |
| Train | 表示・乗車可（既存構造のまま入れる） |
| Ship | MAP の Ship ボタン非表示・船モデル非表示・乗船不可（クリック・`openDialog('ship')` とも開かない） |
| 住人 | Train 0・Ship 0。model 非表示・collider 0・interaction target 0・dialogue なし・Zzz 0（ブラウザ実測 §29） |
| 景色 | 列車 0 km で静止（offset 変化 0.000 m / 1.2 s） |

## 8. PRELAUNCH_READY（2026-12-26 ≤ t < 2027-01-01）

| 項目 | 結果 |
|---|---|
| effective distance | 0 km・Ship なし（EMPTY と同じ） |
| 住人 | 9 人とも列車。Room 1 = Rin / Room 2 = C・S・H・Y / Room 3 = A・D・Sy・M（既存の席 `homeSeat`）。schedule による移動なし |
| walking | 0（Corridor へ出ないので patrol が始まらない） |
| sleeping | 0（目を閉じない・Zzz なし）。01:00（通常なら 8 人 sleeping・3 室 Lock の時刻）でも 0 |
| Room Lock | 全室 OPEN。Lock subsystem は無変更で、入力 state が「住人あり・全員 awake」なので正式ルール上 Lock しない |
| 会話 | 時間帯で変わらない固定セリフ（§14） |
| 景色 | 列車 0 km で静止 |

## 9. TRAIN_JOURNEY（t ≥ 2027-01-01 かつ d ≤ 1325）

Phase 4E baseline の列車そのもの（resident mode `schedule` = resolver の結果を素通し）。schedule・placement・walking・sleeping・Zzz・Room Lock・Door・Warp・dialogue・景色の流れ・時刻 schedule とも従来どおり。Ship ボタンは非表示（`hidden`。disabled ではなく MAP HUD から取り除く）、船モデルも出しません。d = 1325 でも TRAIN_JOURNEY（Ship へ切り替えない）。

## 10. SHIP_JOURNEY（1326 ≤ d ≤ 2061）

| 項目 | 結果 |
|---|---|
| MAP | Train / Ship とも表示・選択可（Ship ボタン表示）。VEHICLE VIEW の既定の追跡対象 = 船 |
| 船の住人 | Phase 4E の schedule・配置・Walk・sleeping・Zzz・Lock・dialogue（resolver と同一であることを unit test で全分確認） |
| 列車 | 選択・乗車可。住人 0（Rin も C/S/H/Y/A/D/Sy/M もいない）。model・collider・interaction target・dialogue・Zzz・sleeping visual・walking が残らない |
| 列車の景色 | 1325 km の景色で静止（loop 停止） |
| 船の景色 | 通常どおり進む（既存の距離処理） |

## 11. JOURNEY_COMPLETE（d ≥ 2062）

| 項目 | 結果 |
|---|---|
| MAP | Train / Ship とも表示・選択可（Ship ボタンは残る） |
| 列車 | 住人 0・景色 1325 km で静止 |
| 船の住人 | schedule を継続（01:00 は 8 人 sleeping・4 室 Lock、10:30 は walking 1 人など、時刻どおり） |
| 船の景色 | **2062 km で静止**。raw が 2063 / 2500 / 5000 でも船へ渡す km は 2062、景色の流れは停止 |

---

## 12. effective distance handling

| state | effectiveDistance（MAP・HUD） | effectiveTrainDistance | effectiveShipDistance |
|---|---|---|---|
| PRELAUNCH_EMPTY / READY | 0 | 0 | null（船なし） |
| TRAIN_JOURNEY | d | d（≤ 1325） | null |
| SHIP_JOURNEY | d | 1325 | d |
| JOURNEY_COMPLETE | d（raw のまま表示） | 1325 | 2062 |

- 乗車時の車窓（`vehicleScenery`）：MAP の「昨日 → 今日」再生中だけ再生中の km（d を越えない）、それ以外は effective distance。再生後に経路の端（鉄道 1325.9 km・航路 2060.9 km）へ丸めた値は使いません。
- MAP の列車・船の **位置**は既存の距離エンジン（`vehicles.setProgress` と route.js）のままです。prelaunch だけ 0 → 0 を渡します。d ≥ 1326 の MAP の列車は既存どおり鉄道の終点（鹿児島中央・経路上 1325.9 km）に置かれます（景色の effective 1325 とは別。§30）。
- 船内の車窓は既存の `ShipInterior.setJourneyKm` が `max(km, 1328)` を使う仕様（SHIP_START_KM、v16）のため、d = 1326 / 1327 の船の車窓は 1328 km の景観になります（既存の距離処理を利用。変更していません）。

## 13. resident override

- mode（`deriveJourney().residentMode`）：

| state | train | ship |
|---|---|---|
| PRELAUNCH_EMPTY | absent | absent |
| PRELAUNCH_READY | prelaunch | absent |
| TRAIN_JOURNEY | schedule | absent |
| SHIP_JOURNEY / JOURNEY_COMPLETE | absent | schedule |

- `absent`：`JourneyResidentPlacer` が全員を既存の `_placeResident(c, null)` で外す（Phase 4A の安全な非表示：`unplaced`・`group.visible = false`・collider 無効・`_nearestTarget` の対象外・Zzz は Group の子なので一緒に消える・`mover.onPlaced(null)` で patrol 停止）。`c.schedule = null` なので sleeping visual も外れる。警告は出さない（意図した不在）。
- `prelaunch`：住人ごとに凍結した 1 つの state（`location` = 部屋割り、`sleeping: false`、`locked: false`、`dialogue` = 固定セリフ、`journeyOverride: 'PRELAUNCH_READY'`）。分が変わっても同じオブジェクトなので置き直さない。
- mode が変わったら（`DHT.debug.setJourney`・乗車）同じ分でも強制的に全員を置き直し、Room Lock も引き直す。
- **schedule source は変更なし**（TSV・生成物・resolver とも md5 一致）。override は schedule を書き換えず、journey state で差し替えるだけ。
- **二重存在なし**：住人がいる乗り物は常に高々 1 つ（unit test：9 状態 × 1440 分、ブラウザ：各 URL と Train ⇄ Ship 3 往復）。

## 14. special prelaunch dialogue

時間帯（morning / day / evening / night・schedule time）で変わりません。通常 journey に入ると TSV のセリフに戻ります（既存セリフは無変更）。

| 住人 | セリフ |
|---|---|
| リンさん | いよいよ出発が近づいてきましたね。どんな旅になるのか、今から楽しみです。 |
| Cさん | もうすぐ出発だね！ 岡山を通るのが今から楽しみだよ。 |
| Sさん | 出発が待ち遠しいです。旅先の博物館、今から調べておこうかな。 |
| Hさん | いよいよですね。どんな景色に出会えるのか、出発の日が待ち遠しいです。 |
| Yさん | もうすぐ旅が始まるんですね。わくわくして、筆が進みそうです。 |
| Aさん | もうすぐ出発ね。どんな景色が見られるのか、楽しみだわ。 |
| Dさん | もうすぐ出発ですね。長い旅になりそうで、今から楽しみです。 |
| Syさん | 旅が始まるのが待ち遠しいです。途中でどんな料理に出会えるかな。 |
| Mさん | もうすぐ出発ですね！ 旅先のお城、たくさん見られるといいな。 |

（個性は既存 TSV の口調と趣味：C = 岡山、S = 博物館、Y = 書、Sy = 料理、M = お城 から。どれも「旅が楽しみ・出発が待ち遠しい」の範囲）

## 15. Ship availability

- `shipAvailable`：SHIP_JOURNEY・JOURNEY_COMPLETE だけ true。
- false の間：Ship mode button は `hidden`（computed `display: none`。disabled ではなく表示しない）、ボタンのクリック・`followVehicle('ship')`・船のクリック・`openDialog('ship')` はすべて無効、MAP の船モデル・遠景の「船」札も出さない、VEHICLE VIEW の `followOverride = 'ship'` は解除。
- journey state が決まるまで（起動直後）は Ship を出さない・住人なし（安全側。乗車は既存どおり `vehicleReady` まで不可）。
- 船の中にいる間に Ship が使えない状態へ変わったら（debug の setJourney のみ起こりうる）MAP へ戻します。

## 16. Train freeze

SHIP_JOURNEY・JOURNEY_COMPLETE の列車：`journeyKm = 1325`（1325 km の景観 scene）、`scenery.frozen = true`（`WindowScenery.update` で offset を進めない → 地面・建物・雲・景観テーマの水面や田園も止まる）。時間帯の見た目・航空障害灯の点滅はそのまま。prelaunch の列車も同じ仕組みで 0 km 静止。

## 17. Ship freeze

JOURNEY_COMPLETE の船：`journeyKm = 2062`・`frozen = true`。raw distance が 2063 / 2500 / 5000 でも 2062。航跡（wake）の模様も scenery の offset に従うので流れません（§30）。

---

## 18. date boundary QA

unit test（`getJourneyState`）とブラウザ（`?date=`）の両方：

| date | state |
|---|---|
| 2026-12-25 | PRELAUNCH_EMPTY |
| 2026-12-26 | PRELAUNCH_READY |
| 2026-12-31 | PRELAUNCH_READY |
| 2027-01-01 | TRAIN_JOURNEY（km=0） |

- `2026-12-31 → 2027-01-01`（ブラウザ、列車内、01:00 のまま `DHT.debug.setJourney`）：before 9 人・sleeping 0・Zzz 0・Lock 0・景色静止 → after 9 人・sleeping 8・Zzz 8・Lock 3 室・景色が流れる（4.8 m / 1.2 s）。fixed-room の special state から通常 schedule（location・sleeping・Walk・Lock・dialogue）へ戻ることを確認。
- `?date=` の検証：`2026-12-32`・`2027-02-29`・`2026/12/26`・`20261226`・空 などは無効 → console 警告 + GSS today へ fallback（unit test 7 種 + ブラウザ `?date=2026-13-40&km=1500` → GSS 到達不可で日付不明 → PRELAUNCH_EMPTY）。

## 19. distance boundary QA

| d | state（unit） | ブラウザ |
|---|---|---|
| 1324 → 1325 | TRAIN → TRAIN | 1325：Train 住人 9・Ship ボタンなし |
| 1325 → 1326 | TRAIN → SHIP | 1326：Train 住人 0・Ship ボタンあり・Ship 住人 9 |
| 1326 → 1327 | SHIP → SHIP | — |
| 2060 → 2061 | SHIP → SHIP | 2061：Ship 景色が流れる（2.88 m / 1.2 s） |
| 2061 → 2062 | SHIP → COMPLETE | 2062：Ship 景色 2062 で静止（0 m）・住人 schedule 継続 |
| 2062 → 2063 | COMPLETE → COMPLETE | 2063：同上（km 2062） |

**1325 → 1326（列車の中で切り替え）**：before 9 人・walker 1（11:30 の C）→ after placed 0・visible 0・collider 0・interaction target 0・walking 0・Zzz 0、列車の車窓 1325 km で静止（offset 変化 0）、MAP の Ship ボタン表示。乗車中のまま（Train は選択可のため）。

**2061 → 2062（船の中）**：before journeyKm 2061・流れる → after 2062・静止・住人 9（schedule 継続）。さらに 5000 → 2062 のまま静止。

## 20. vehicle switch QA

SHIP_JOURNEY（1326 km・11:30）で Ship → MAP → Train → MAP を **3 往復**：

| | 毎回の結果 |
|---|---|
| Ship | placed 9・char group 9（重複 0）・景色が流れる（車窓 1328 km：§12） |
| Train | placed 0・collider 0・interaction target 0・walking 0・景色 1325 km 静止 |

さらに船の中で 1325 km へ戻す（Ship 不可になる）→ 自動で MAP へ戻り、Ship ボタン非表示・船モデル非表示・追跡対象 train。列車に乗ると 9 人・walker 1・景色が流れる（stale な walking / scenery state なし）。

---

## 21. schedule regression

- TSV 2 本・`interior/data/residentschedule.js`・`residentschedule.js`・`residentplacement.js`・`roomaccess.js` の md5 が Phase 4C 以来の値と一致（既存テスト + 新規テスト）。`npm run check:schedule` も一致。
- mode `schedule` の `getJourneyAllResidentStates` / `getJourneyResidentState` / `getJourneyRoomState` は resolver の結果と同一（列車・船 × 6 時刻、通常 journey 3 状態 × 206 分）。

## 22. Walk regression

7 walker（C・S・H・Y・A・Sy・M）の Phase 4C の既存テスト 22 + 9 件すべて PASS。ブラウザ：TRAIN_JOURNEY 11:30 で C が Corridor を patrol、SHIP_JOURNEY / COMPLETE 10:30 で船の Aft に walker 1。D は non-walker のまま（既存テスト）。PRELAUNCH_READY の walking 0。

## 23. Sleep Polish regression

`sleepvisual.js`・`characters.js` は無変更。通常 journey（列車 0 / 1325 km、船 1326 / 2061 / 2062 / 2063 km）の 01:00 で sleeping 8・Zzz（SleepVisual on）8。PRELAUNCH_READY は sleeping 0・Zzz 0・目を閉じている住人 0。

## 24. Lock regression

`roomaccess.js` 無変更。`JourneyRoomAccess` は mode `schedule` のとき `RoomAccess.refresh` そのもの。通常 journey 01:00：列車 3 室・船 4 室 Lock（Phase 4E と同じ）。unit test：01:00 の Lock が `getRoomState` と一致 → PRELAUNCH_READY で全室 OPEN（住人あり）→ 無人で全室 OPEN（空室）→ 通常へ戻ると元の Lock に一致。正式ルール「1 人以上いて全員 sleeping なら Lock」は同じ式。

## 25. Door / Warp / culling regression

Door・Warp・Zone は `RoomAccess` の `rooms[*].locked` から既存の `deriveRoomAccess` が導く（変更なし）。Lock が無ければ Door open・Warp enabled（PRELAUNCH_READY）。culling は既存の `_updateVisibility`（`c.unplaced` の住人は描かない）。既存の roomaccess テスト 9 件 PASS、ブラウザで visible ≤ placed・重複 group 0・NaN 0。

## 26. performance

- journey state の判定は起動時に 1 回（と debug の setJourney）。毎フレームの GSS parse・DOM 再構築はなし。
- 毎フレーム増えた処理：`WindowScenery.update` の `if (!this.frozen)` 1 つだけ。`JourneyRoomAccess.tick` は既存どおり 0.5 秒ごと（mode の読み取り 1 回を追加）。`JourneyResidentPlacer.sync` は既存どおり分が変わったときだけ。
- Node での計測：`getJourneyState` 0.38 µs / 回、`getJourneyResidentMode` 0.06 µs / 回、船の全室 state（schedule）12.7 µs / 回（0.5 秒ごと）。
- SCHEDULE DEBUG の 3 行は既存の 1 秒タイマーで、値が変わったときだけ書き換え。
- HUD の見た目の変更なし（Ship ボタンの hidden 切り替えだけ。配色・フォント・Journey Progress の意匠は Phase 4F-2 の対象）。

## 27. existing tests

`npm test`（baseline の 77 件）：**77 / 77 PASS**（変更前も 77 / 77）。§1 のとおり、添付 ZIP の既存テストは 93 件ではなく 77 件でした。

## 28. new tests

`tests/journeystate.test.mjs`：**23 / 23 PASS**（合計 `npm test` 100 / 100）。
状態の境界・日付と距離の transition・日付優先・不明時の安全側・GSS today の形式（UTC → JST を含む）・`?date=` の検証・各状態の effective distance / availability / scenery・部屋割り・固定セリフ・override（未登録 = resolver そのもの、READY 1440 分、無人の Train、通常 schedule との同一性、二重存在 0）・`JourneyResidentPlacer`（READY → 01-01、1325 → 1326、stale なし）・`JourneyRoomAccess`（01:00 の Lock の切り替え）・凍結ファイルの md5。

## 29. browser QA

Chrome（headless・SwiftShader）、`tests/qa_phase4f1_browser.py`。各 URL に `&debug=1&time=0100` を付け、乗車後 `DHT.debug.setTime` で日中（列車 11:30 / 船 10:30）も確認。**failures 0・runtime error 0・NaN 0**。

| URL | state | Ship ボタン / モデル | Train 01:00（住人 / sleeping / Zzz / Lock / 景色） | Ship 01:00 |
|---|---|---|---|---|
| `date=2026-12-25` | PRELAUNCH_EMPTY | 非表示 / 非表示（乗船不可） | 0 / 0 / 0 / 0 / 0 km 静止 | — |
| `date=2026-12-26` | PRELAUNCH_READY | 非表示 / 非表示 | 9 / 0 / 0 / 0 / 0 km 静止 | — |
| `date=2026-12-31` | PRELAUNCH_READY | 非表示 / 非表示 | 9 / 0 / 0 / 0 / 0 km 静止 | — |
| `date=2027-01-01&km=0` | TRAIN_JOURNEY | 非表示 / 非表示 | 9 / 8 / 8 / 3 / 0 km 流れる | — |
| `date=2027-01-01&km=1325` | TRAIN_JOURNEY | 非表示 / 非表示 | 9 / 8 / 8 / 3 / 1325 km 流れる | — |
| `date=2027-01-01&km=1326` | SHIP_JOURNEY | 表示 / 表示 | 0 / 0 / 0 / 0 / 1325 km 静止 | 9 / 8 / 8 / 4 / 流れる |
| `date=2027-01-01&km=2061` | SHIP_JOURNEY | 表示 / 表示 | 0 / 0 / 0 / 0 / 1325 km 静止 | 9 / 8 / 8 / 4 / 2061 km 流れる |
| `date=2027-01-01&km=2062` | JOURNEY_COMPLETE | 表示 / 表示 | 0 / 0 / 0 / 0 / 1325 km 静止 | 9 / 8 / 8 / 4 / 2062 km 静止 |
| `date=2027-01-01&km=2063` | JOURNEY_COMPLETE | 表示 / 表示 | 0 / 0 / 0 / 0 / 1325 km 静止 | 9 / 8 / 8 / 4 / 2062 km 静止 |

- 住人 0 の乗り物は collider 0・interaction target 0・walking 0。PRELAUNCH_READY は 01:00 / 11:30 とも 9 人が Room 1 / 2 / 3 の割り当てどおり、固定セリフ（両時刻で同じ）。
- fallback：`?km=1500`（`?date=` なし）は GSS の today が取れない（sandbox）ため日付不明 → PRELAUNCH_EMPTY（列車 0 km）。`?date=2027-01-01` だけ（API 不可）は既存の 0 km fallback → TRAIN_JOURNEY 0 km。
- 画像・ログは `phase4f1-qa-artifacts.zip`（production ZIP には入れていません）。
- 実行：`python3 -m http.server 8765` を repo のルートで起動し、`python3 tests/qa_phase4f1_browser.py http://127.0.0.1:8765/ <out_dir>`。

### GSS failure 時の fallback（§51）

| 失敗 | 既存の動作 | Phase 4F-1 |
|---|---|---|
| 進捗 API（距離）が取れない | 「進捗データを取得できませんでした（0 km 表示）」・0 km | そのまま。距離 0 km |
| today が取れない・無い・読めない | （日付は使っていなかった） | **PRELAUNCH_EMPTY**（列車 0 km・住人なし・Ship なし）。無条件に通常 journey へ入れない。console に `[journey] … 日付不明 → PRELAUNCH_EMPTY` |
| `?date=` が不正 | — | console 警告・無視して GSS today |
| `?km=` で today だけ取れない | — | PRELAUNCH_EMPTY（QA は `?date=` と併用） |

---

## 30. known issues

1. **本番 GSS に `today` があるかは未確認**：この環境から GAS endpoint に届かず、記録済みのレスポンス（2026-11-27）は `date` だけを持っていました。`today` が無ければ同じレスポンスの `date` を使います。どちらも無い・読めない場合は PRELAUNCH_EMPTY（安全側）になるので、デプロイ後に `?debug=1` の SCHEDULE DEBUG の `Date:` 行（`GSS today (fetch)` などと出ます）で確認してください。
2. **GSS の `date` / `today` の意味**：2026-11-27 時点の記録では `date: "2027-01-02"`（GAS 側のテスト日付と思われる値）でした。本番でこの値のままだと、12 月中でも TRAIN_JOURNEY になります。GAS 側の日付設定をご確認ください。
3. **日付は読み込み時に 1 回だけ判定**：ページを開いたまま日付をまたいでも状態は変わりません（GSS 自体も 1 回だけ取得する既存仕様）。reload で反映されます。
4. **d ≥ 1326 の MAP の列車位置**は既存の距離エンジンのまま鉄道の終点（経路上 1325.9 km）。列車の車窓（effective 1325）とは 0.9 km の差がありますが、見た目の差はありません。
5. **船内の車窓は 1328 km 未満を 1328 km として描く**既存仕様（v16 の SHIP_START_KM）。1326 / 1327 km の船の車窓は 1328 km の景観です。
6. **JOURNEY_COMPLETE の船の航跡**：景色に合わせて模様は流れませんが、航跡そのものは表示されたまま（停泊中の演出は今回の範囲外として変更していません）。
7. **非表示の住人のモデルはメモリに残る**：absent の住人は Phase 4A の安全な非表示（`group.visible = false`・collider 無効・会話対象外）で、GLB を破棄はしません（再表示を即時にするため。描画・更新はされません）。
8. 既存の QA スクリプト（`qa_phase*_browser.py`）の一部は `?km=` を単独で使っています。GSS に届かない環境では日付不明 → PRELAUNCH_EMPTY になるため、それらを再実行するときは `&date=2027-01-01` を併用してください。
9. Phase 4E の unit test（93 件中の 16 件）は添付 ZIP に含まれていなかったため実行できていません（§1）。
