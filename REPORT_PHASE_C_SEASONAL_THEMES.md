# Phase C：日付 → 季節テーマ → Train / Ship の季節装飾

baseline：Phase B の production ZIP（`forest-school-express-phaseB-seasonal-slots.zip`）

## 1. 結果

`?date=2027-01-03` なら NEW_YEAR、`2027-07-05` なら TANABATA、`2027-12-20` なら CHRISTMAS の装飾が、Train と Ship の両方の Lounge に表示されます。`2027-08-15` では何も表示されません。

```text
effective date（Journey State の date：?date= ＞ GSS today）
  ↓ getSeasonalTheme(date)            js/seasonaltheme.js（純粋関数・月日だけで判定）
seasonal theme
  ↓ createSeasonalDecoration(theme)   js/interior/seasonaldecor.js（Train / Ship 共通の factory）
THREE.Group（原点 = 足元の中心、正面 = +Z）
  ↓ placeInSeasonalSlot(getSeasonalDecorationSlot(kind))   Phase B の seasonalslots.js
Train / Ship の Dining & Lounge
```

## 2. テスト

| 時点 | tests | pass | fail |
|---|---|---|---|
| baseline（Phase B） | **258** | 258 | 0 |
| final | **271**（+13） | 271 | 0 |

新規テストは `tests/seasonal_decor_phaseC.test.mjs` です。既存テストの削除や検査の緩和はしていません。今回の変更を固定している既存の guard は、これまでの Phase と同じく、期待値の更新と理由のコメントだけで対応しました。

- Phase A / Phase B のテスト：train.js と main.js は、Phase C の行を戻してから元の検査を行う
- smokepolish：train.js の期待 md5 を更新
- 集約 md5：scheduledebug.js と新規2ファイルを対象から外す（残り68ファイルの md5 は Phase B と同一）

## 3. 季節テーマ

| theme | 期間（両端を含む） | 装飾 |
|---|---|---|
| NEW_YEAR | 01-01〜01-07 | 小さな門松2つ（斜めに切った竹・松・赤い実・藁の台）＋三方の上の鏡餅（四方紅・橙） |
| SAKURA | 03-20〜04-15 | 低い台＋青磁の花器＋桜の枝（淡い花の房）＋台と床の花びら |
| TANABATA | 07-01〜07-07 | 桶に立てた笹（節・小枝・細い葉の房）＋5色の短冊＋金の星 |
| HALLOWEEN | 10-01〜10-31 | 藁の束＋かぼちゃ4つ（1つはジャック・オー・ランタン）＋細い棒の先のこうもり |
| CHRISTMAS | 12-01〜12-25 | 鉢植えのツリー（上ほど細い4段・オーナメント・小さな電球・星）＋プレゼント3つ |
| YEAR_END | 12-26〜12-31 | 低い台＋松の盆栽＋南天（赤い実）＋輪飾り（紙垂・橙） |
| NONE | 上記以外・日付不明・不正な値 | 何も置かない（Mesh も当たり判定も作らない） |

## 4. resolver の設計（`js/seasonaltheme.js`、three.js・DOM に依存しない）

- **`getSeasonalTheme(date)`**：純粋関数で、月日だけで判定します（年に依存しません）。
  - 日付の読み方は、既存の `normalizeJourneyDate` と同じです（`YYYY-MM-DD`・`YYYY/M/D`、Date は JST の日付として読む）。
  - 読めない値（null・実在しない日付・数値・Invalid Date など）は、例外を出さずに NONE を返します。
- **期間の定義**は `SEASONAL_THEME_RANGES` の1か所だけです。
- **日付の取り方**：ブラウザの時計は読みません。main.js の `applyJourney()` が Journey State の `date` を `setSeasonalDate` で渡します。New Year mode や Journey と**同じ effective date** です（`?date=` があれば GSS の today より優先）。
  - `DHT.debug.setJourney()` で日付を変えると、装飾もその場で切り替わります（QA で確認済み）。
- **debug（`?debug=1` のときだけ）**：
  - `DHT.debug.seasonalTheme()` で、テーマ・日付・日付から求めたテーマ・override を確認できます。
  - `DHT.debug.setSeasonalTheme('CHRISTMAS')` でテーマを固定し、`null` で解除します。
  - SCHEDULE DEBUG 枠に「Seasonal Theme: …」の行が出ます。
  - 通常時は `DHT.debug` 自体がなく、override もできません。
- Train と Ship で日付ロジックを二重に持っていません。

## 5. Train / Ship への配置

- **共通の factory**：`createSeasonalDecoration(theme)`。three.js の primitive を組み合わせた low-poly です。既存の PartBin で材質ごとにまとめるので、どのテーマも Mesh 3つ（draw call +3）です。
- **配置する層**：`SeasonalDecorLayer` を TrainInterior の build で1つ作ります。ShipInterior も同じものを継承します。
  - 位置と向きは `getSeasonalDecorationSlot(interior.kind)` と `placeInSeasonalSlot()` だけから取ります。Phase C 側に座標の再ハードコードはありません（テストで検査）。
  - 装飾は区画 `lounge` の Group の子です。Lounge が見えているときだけ描かれます。
  - 作り直すのは、テーマ（日付・override）が変わったときだけです。
  - 当たり判定は装飾の床の外形1つだけで、プレイヤーが通り抜けないようにしています。カメラは遮りません。
- **向き**：Train は rotationY 0、Ship は π です。どちらも正面が部屋の中（通路側）を向きます。
- **照明**：部屋の既存の照明だけを使い、PointLight は足していません。光る小物（電球・星・ランタンの顔）は unlit の材質です。

## 6. 装飾の bounding box とスロットへの適合

上限はスロット（1.3 × 1.2 × 2.1 m）から左右・前後に 5 cm、上に 15 cm の余白をとった **DECOR_LIMIT 1.2 × 1.1 × 1.95 m** です。

| theme | 幅 × 奥行 × 高さ（m） | ローカルの箱 x / z | 三角形 |
|---|---|---|---|
| NEW_YEAR | 1.175 × 0.881 × 1.213 | −0.588〜0.581 / −0.329〜0.440 | 2,682 |
| SAKURA | 0.972 × 0.978 × 1.899 | −0.457〜0.486 / −0.429〜0.489 | 4,148 |
| TANABATA | 0.946 × 0.977 × 1.930 | −0.473〜0.464 / −0.489〜0.475 | 906 |
| HALLOWEEN | 1.090 × 0.836 × 1.240 | −0.463〜0.545 / −0.335〜0.418 | 1,527 |
| CHRISTMAS | 0.985 × 1.021 × 1.835 | −0.492〜0.492 / −0.470〜0.510 | 5,052 |
| YEAR_END | 1.050 × 0.560 × 1.000 | −0.525〜0.500 / −0.280〜0.180 | 2,422 |

- すべて y の最小が 0 で、床に接しています（浮かない・沈まない）。
- Train / Ship とも、スロットの内側に 5 cm 以上の余白があります。
- 天井まで、Train は 0.88 m 以上（天井 2.81 m）あります。Ship は天井（2.7 m）まで 0.77 m 以上、梁の下面（2.64 m）まで 0.71 m 以上です。
- 窓枠・壁・家具・ホログラム・扉・住人の体の当たり判定とは重なりません（実行時に確認）。

### Ship の窓（スロットは 1.3 × 1.2 × 2.1 m のまま）

左舷の窓を、通路の正面・ラウンジ・入口の3点から見たときに遮られる割合をレイで測りました。

| | 窓が隠れる割合 |
|---|---|
| debug の箱（上限いっぱい） | 80.5% |
| NEW_YEAR | 2.0%（門松の間が抜けている） |
| SAKURA | 17.4% |
| TANABATA | 4.3% |
| HALLOWEEN | 2.2% |
| CHRISTMAS | 13.2%（上ほど細い） |
| YEAR_END | 0.2% |

どのテーマも海の景色は大きく見えたままです。

## 7. Browser QA（headless Chrome + SwiftShader、`tests/qa_phaseC_seasonal_browser.py`）

FAIL は 0 件です。

- **日付**：2027-01-03 / 03-25 / 07-05 / 10-15 / 12-20 / 12-28 / 08-15 を、Train（km 100）と Ship（km 1500）の両方で確認しました。どちらも同じテーマが出ます。
- **位置**：スロットに乗っていて、床から浮かず沈まず、天井・壁・窓枠・家具にめり込みません。Train と Ship で向きも自然です。
- **住人と食事**：schedule の 1 時間ごと＋食事の時刻で見ると、住人からの最短距離は Train 2.07 m・Ship 1.31 m、食事からは Train 2.08 m・Ship 2.47 m でした。
- **歩行**：装飾の当たり判定がある状態で、Train 21/21 区間、Ship 22/22 区間をすべて歩けました。入口・出口・食卓・ソファー/アームチェア・ホログラム・カウンター・装飾の前と両脇を含みます。
- **NONE**（08-15）：Lounge に装飾の Mesh は0、当たり判定もありません。debug の箱を ON にしたときだけ箱が見えます。
- **既存機能**：MAP だけで `DHT.journeyStatus()` を Phase B と比べ、**季節テーマ以外の field はすべて同一**でした（PRELAUNCH_EMPTY 12-20 / PRELAUNCH_READY 12-28 / 元日 / TRAIN_JOURNEY / SHIP_JOURNEY / JOURNEY_COMPLETE / 2027-12-20）。
  - PRELAUNCH_EMPTY でもテーマの値が入るだけで、副作用はありません。
  - 元日は New Year Day mode と NEW_YEAR の装飾が両立します。calendarmode.js は無変更です。
- **debug**：`DHT.debug.seasonalTheme()`、`setSeasonalTheme`（HALLOWEEN → NONE → NEW_YEAR → 不明な名前は拒否 → null で日付どおりの CHRISTMAS へ戻る）、debug 枠の表示、`?debug=1` なしでも装飾が出ることを確認しました。

## 8. Time Mode QA

CHRISTMAS（Train）・NEW_YEAR（Train）・TANABATA（Ship）を、morning / day / evening / night で撮影し、装飾の周りの明るさ（画素の平均）を測りました。

| | morning | day | evening | night |
|---|---|---|---|---|
| CHRISTMAS（Train） | 76 | 62 | 66 | 64 |
| NEW_YEAR（Train） | 95 | 73 | 79 | 77 |
| TANABATA（Ship） | 86 | 95 | 77 | 56 |

真っ黒になる時間帯はなく、夜だけ浮いて光ることもありません。電球と星は小さな unlit の点だけです。

## 9. Runtime QA

console error・page error・読めなかった資源・NaN・Infinity は、すべてのページ（Phase B／Phase C、MAP／Train／Ship）で 0 でした。

## 10. Performance（車窓の景色を止めて計測）

NONE との差です。

| theme | draw calls | triangles |
|---|---|---|
| NEW_YEAR | +3 | +2,682 |
| SAKURA | +3 | +4,148 |
| TANABATA | +3 | +906 |
| HALLOWEEN | +3 | +1,527 |
| CHRISTMAS | +3 | +5,052 |
| YEAR_END | +3 | +2,422 |
| NONE | 0 | 0（装飾を作らない） |

- Train の全景は NONE で 131 draw calls / 685,854 triangles、Ship は 75 / 252,231 です。増分は最大でも +3 draw calls・+0.7%（Train）／+2.0%（Ship）の三角形です。
- frame ms（SwiftShader＝CPU 描画）は Train 1,257〜1,437、Ship 886〜1,065 で、NONE の2回の計測（Train 1,334 / 1,352、Ship 886 / 976）と同じ範囲の揺れでした。
- 最初の計測では車窓の景色が流れていて三角形の数が揺れたため、景色を止めて測り直しました。

## 11. production の変更ファイル

| ファイル | 内容 |
|---|---|
| `js/seasonaltheme.js`（新規） | resolver・effective date・debug override |
| `js/interior/seasonaldecor.js`（新規） | 共通の factory・`SeasonalDecorLayer` |
| `js/interior/train.js` | +5 行（import・build・update・snapshot・dispose） |
| `js/main.js` | +6 行（import・applyJourney・journeyStatus・DHT.debug・debug 枠） |
| `js/scheduledebug.js` | +2 行（Seasonal Theme の行） |

既存の行は1行も書き換えていません。足した行にはすべて【Phase C】の印があり、それを戻すと Phase B の md5 に一致します（テストで確認）。

character GLB・MAP data・seasonalslots.js・lounge / ship・schedule・Room Lock・meal・calendarmode.js（New Year mode）・journeystate.js は無変更です。

## 12. regression なし

journey states・distance・scenery・Train / Ship・walking・resident schedule・sleep・Room Lock・blink・meal props・smoke・banana・dialogue・New Year mode・camera・MAP・rivers・regional patches について、既存の 258 tests がすべて pass し、上の Browser QA でも問題はありませんでした。
