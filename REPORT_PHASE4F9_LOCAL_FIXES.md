# REPORT Phase 4F-9：局所修正 3 点（朝日の向き / Today のカウントアップ / 富士山手前の山の接地）

対象：添付の最新 `forest-school-express-main.zip` を baseline とした局所パッチです。新機能や全面改修は含みません。
production の変更は **4 ファイル**です（`js/interior/looks.js`・`js/progress.js`・`js/main.js`・`js/interior/scenerythemes.js`）。

---

## 0. baseline

| | tests | pass | fail |
|---|---|---|---|
| baseline（作業前） | **211** | 209 | 2 |
| final（作業後） | **228**（+17） | 226 | 2 |

**baseline の時点で 2 件が失敗**していました。今回の修正とは関係ありません。

- `mealprops_phase4f7.test.mjs`「無変更：… GLB は増えない」（全 GLB の md5）
- `residentmovement_phase4c.test.mjs`「7 resident Walk availability」（`monkey.glb` の md5）

原因：添付 ZIP の `models/characters/monkey.glb` が差し替えられています。テストが期待する md5 `f6f78abaef8540b4bdabf19d2901bc8d` は、同梱の `monkey_bofore.glb` と一致しました。いまの `monkey.glb` は `718031283449d9dee651d31ee87f0b99` です。character GLB は今回の対象外なので、テストも GLB も変えていません。**新しい GLB を正とする場合は、この 2 つのテストの期待 md5 を更新してください。**

作業後に失敗しているのも、この 2 件だけです。

---

## 修正1：朝モードの太陽を進行方向の左へ

### 原因
車窓の太陽は MAP（`timeofday.js`、世界座標）ではなく、**車内専用の見た目の表 `js/interior/looks.js` の `ROOM_LOOKS`** で決まっています。

- 車内座標：列車・船とも進行方向が **-X** です（`scenery.js` の `TRAIN_DIR = -1`）。したがって **右 = -Z（右舷、facing -1：個室・View Room の大きな窓）**、**左 = +Z（左舷、facing +1）**になります。
- 船（`ShipInterior`）は `TrainInterior` を継承していて、同じ `ROOM_LOOKS` と同じ向きを使います。
- 太陽のにじみ（空のスプライト）は、景色の 1 枚のドームに 1 つだけ置かれます。景観 preset ごとの上書きはありません。そのため、大都会を含む**すべての preset と列車・船が、同じ朝の値を使います**。

朝の値は、太陽のにじみ `sunGlow.dir = (-0.55, 0.1, -1)` と室内の光 `sunDir = (-0.75, 0.42, -0.6)` の**両方が -Z（右）**を向いていました。これが、右の窓に朝日が見えていた原因です。

### 修正（朝だけ）
| | before | after |
|---|---|---|
| `morning.sunGlow.dir` | (-0.55, 0.1, -1) 右・前寄り | **(0, 0.1, 1) 左の真横** |
| `morning.sunDir` | (-0.75, 0.42, -0.6) 右から | **(0, 0.42, 0.96) 左から**（高さは同じ） |

方位の根拠：朝（日出〜10 時）の太陽は東南東〜南南東（約 105〜150°）にあります。南西（225°）へ進む列車から見ると、進行方向の**左 75〜120°**です。その中央にあたる真横左（南東）にしました。

最初は「左やや後ろ」にしましたが、Browser QA の画像で View Room の左舷の窓が前寄り（x −12.95〜−10.35）にしかなく、朝日が壁と階段の陰に入ることが分かりました。そこで真横に直しています。

- 昼・夕方・夜、朝の色・強さ・大きさ、MAP 側の朝（世界座標で東寄り）は**変えていません**。夕方の太陽は従来どおり右側です（左に固定はしていません）。
- 床の光だまり（右舷の窓から差す光）は、朝は太陽が左にあるため出なくなります（`_layoutSunPatch` の既存の式のまま）。

---

## 修正2：Journey Progress の Today をアニメーション中にカウントアップ

### 原因
`ProgressHud.setProgress()` が Today の大きな数字を**最終値で 1 回書くだけ**でした。再生中は毎フレーム `vehicles.onLive → hud.setLive(km)` が呼ばれていましたが、`setLive` が更新していたのは電光掲示板とデバッグ表示だけです。

### 修正
- `vehicles.liveKm` は、動いている列車・船の補間位置そのものです（`from + (to − from) × easeInOutCubic(u)`。列車→船の日は乗換区間を含めて車両と同じ値）。これを使い、**数字だけ別の速度で動かすことはしていません**。
- `progress.js`
  - `todayCounterKm(prev, cur, liveKm)`：表示値を [yesterday, today] に収めます。yesterday == today のときや、liveKm が数値でないときは today を返します。today < yesterday でも範囲内に収まり、NaN・Infinity にはなりません。
  - `ProgressHud.setTodayLive(km, playing)`：再生中は上の値を表示し、再生していなければ**今日の km へ正確に着地**します。丸めは既存の `displayKm`（四捨五入・整数・桁区切り）のままです。
- `main.js`：`vehicles.onLive` で `hud.setTodayLive(km, vehicles.playing)` も呼ぶようにしました。終了フレームでは `playing = false` になるため、今日の km がそのまま表示されます。
- 再生前の表示は従来どおり「Yesterday 5 → Today 15」です。再生を始めると 5 から数え始めます。
- Journey Complete（終点を越える km）では、車両は終点で止まり、数字は最後に今日の km を表示します（従来の表示と同じ）。最小化表示の km は従来どおり最終値です。

---

## 修正3：150 km 前後の富士山車窓で、手前の山並みが浮いて見える

### 原因（実装と描画で確認）
手前〜右の山並みは `fuji_right` の遠景 `mt_fuji` の **`bg:ashitaka`（愛鷹、`RANGES.ashitaka`）**で、汎用の `_island()` が作っています。

1. 山の mesh 自体は、底の面が `cy − 4`（地面 −43.8 より下）まであります。mesh の高さ、pivot、scale、offset には問題がありませんでした。
2. 富士山を一時的に隠して描くと、山すそは地面にきちんと接していました（`qa/probe_zoom_compare.png`：上が通常、下が富士山を隠した状態）。
3. 実際の原因は**奥行きの配置**です。愛鷹は d = 6400 m にありますが、富士山（d 8600・R 7600・zs 0.4）の広い裾野は手前 **約 5500 m** まで出ています。そのため、愛鷹の左半分は富士山の裾野の「内側（奥）」に入り、手前にある裾野の斜面が愛鷹の山すそを隠していました。添付画像で山の下に見える明るい帯は、富士山の裾野の色（実測 RGB 131,155,187 ≒ 富士の裾 128,152,184）です。帯は富士山の裾野が終わる位置で途切れていました。

### 修正（富士山は不変）
愛鷹を富士山の裾野より手前に置きました。車窓からの見かけが変わらないよう、L・dx は比 k = 5200/6400 で縮めています。H は、地面より上に見える稜線の見上げ角がもっとも近くなる値にしました。

| RANGES.ashitaka | L | H | d | dx |
|---|---|---|---|---|
| before | 10000 | 560 | 6400 | 5600 |
| after | 8125 | 472 | 5200 | 4550 |

- 見える稜線の見上げ角・方位角の差は **0.0012 rad 未満（約 1 px）**で、画面上での稜線の差は 1 px 以内です。色、峰の数、形の種は変えていません。遠景の素材は `fog: false` なので、近づけても色は変わりません。
- 富士山の形・雪・位置・大きさ・距離、平野、建物、色、preset の構成は**変えていません**（富士山の mesh の範囲・位置・縮尺が同じであること、富士山と空の画素の差が 3/255 以下であることを確認しました）。
- 愛鷹の奥の面（5444 m）は、富士山の裾野の手前端より常に手前にあります。交差しないので z-fighting は起きません。底は地面より下ですが、埋めすぎてはいません（`cy − 4`、従来と同じ）。
- 山すそが地面に届くようになったため、左端は元のジオメトリどおりのやや急な裾として見えます。これは富士山を隠したときの見え方と同じで、もともとの形です。

---

## Browser QA（headless Chrome・swiftshader、before / after を同じ URL・同じカメラで比較）

### QA 1：朝の太陽（`qa/sun/`）
各 preset で、View Room から右舷・左舷を向いて撮影しました。判定は 2 段階です。①太陽のスプライトの投影位置。②スクリーンショット上で、その位置の周辺に朝日の芯（輝度 230 以上）が実際に写っているか。

| preset | before 右窓 | before 左窓 | **after 右窓** | **after 左窓** |
|---|---|---|---|---|
| Train 大都会 10 km | 見える（255） | なし | **なし** | **見える（255）** |
| Train 富士 150 km | 見える | なし | **なし** | **見える（255）** |
| Train default 50 km | 見える | なし | **なし** | **見える（255）** |
| Train 山 650 km | 近くの山に隠れる（152） | なし | **なし** | 近くの山に隠れる（130） |
| Ship 鹿児島湾 1340 km | 見える（233） | なし | **なし** | **見える（237）** |
| Ship 外洋 1500 km | 見える（233） | なし | **なし** | **見える（237）** |

- 山の景色では、低い朝日が近くの山に隠れます。以前の右側でも同じでした。地形による見え方で、今回の不具合ではありません。
- 昼・夕方・夜は、太陽の位置・室内の光・不透明度とも **before と完全に一致**しました（右窓・左窓とも）。
- 一覧画像：`qa/sun/sun_morning_grid.png`（列：before 右、after 右、before 左、after 左）

### QA 2：Journey Progress（`qa/today/`）
再生ボタンを押し、描画の毎フレームで Today の数字と `vehicles.liveKm` を記録しました。

| case | 再生前 | 再生中 | 数字 ≠ 車両 km | 終了 |
|---|---|---|---|---|
| Train 5 → 15 | 5 → 15 | 5, 6, … 15（単調） | 0 フレーム | **15** |
| Ship 1400 → 1415 | 1,400 → 1,415 | 1,400 … 1,415 | 0 | **1,415** |
| 列車→船 1320 → 1335 | 1,320 → 1,335 | 1,320 …（乗換中 1,326）… 1,335 | 0 | **1,335** |
| 増分 0（15 → 15） | 15 → 15 | アニメーションなし | – | **15** |

- 再生途中で一時停止して撮影した画像：Train は 8.39 km で「8」、12.44 km で「12」、終了で「15」。Ship は 1,406 → 1,411 → 1,415（`qa/today/today_counting_strip.png`）。
- swiftshader ではフレームが粗いため、ブラウザでは 1 km 進む間に描画が 1 回も来ず、表示されない値が出ることがあります（記録済み）。60 fps 相当の Node テストでは、すべての値が表示されることを確認しています。

### QA 3：富士山の景観（`qa/fuji/`）
150 km、添付画像に近い View Room 視点で、before / after を同じカメラから撮影しました（day / morning / evening / night は、それぞれ `?timeMode=` で開き直しています）。

- `fuji_zoom_before_left_after_right.png`：左が before（山すその下に明るい帯）、右が after（地面に接する）。4 つの時間帯すべてで同じ結果です。
- 富士山と空の画素の差の最大：day 3、morning 3、evening 0、night 2（/255）。富士山の mesh は同一です。
- 新しい隙間・ちらつき・z-fighting はありません。山を下げすぎてもいません。
- 原因の切り分け：`probe_zoom_compare.png`（富士山を隠すと接地して見える）

---

## Regression

- 自動テスト：228 件中 226 件が pass です。fail 2 件は baseline と同じ `monkey.glb` の 2 件だけです。
- 新規テスト `tests/local_fixes_phase4f9.test.mjs`（17 件）では、実際のロジックを検証しています。
  - 朝の太陽：`ROOM_LOOKS` の実ベクトルを、座標系（`TRAIN_DIR` から求めた右）に対して判定します。左 75〜120° の範囲にあること、スプライトの位置が +Z であること、昼・夕・夜が従来値と同一であること、preset ごとの上書きがないこと。
  - Today：実際の `VehicleSystem`（play / update / easeInOutCubic / onLive）を 60 fps で回し、main.js と同じ結線で `ProgressHud` を更新します。毎フレーム「数字 = round(車両の補間 km)」であること、単調であること、1 km ずつ増えること、着地すること、増分 0、逆向き、NaN / Infinity、Journey Complete、列車→船の乗換を確認しています。
  - 富士山：実際の `buildFuji` と `_island` の mesh を作り、View Room の 3 か所から山すそへ raycast します。以前の値では富士山の裾野に隠れる視線があることを再現し、修正後は隠れる視線が 0 であることを確認しています。あわせて、底が地面より下であること、富士山と交差しないこと、稜線の見かけの差が 1 px 未満であること、富士山のパラメータが不変であることを確認しています。
- `kyoto_rivers_phase4f4.test.mjs` の production freeze guard：これまでの各 Phase と同じ方式で、今回の 3 ファイルを EXCLUDE に追加しました。残り **72 ファイルの md5 `f03e505d…` は、baseline のファイルから計算した値と一致**しています（それ以外の production ファイルは 1 バイトも変わっていません）。既存テストの削除や弱体化はしていません。

## Runtime

| 項目 | 結果 |
|---|---|
| console error / page error | **0** |
| 読めなかった資源（同一オリジン） | **0** |
| NaN / Infinity（HUD・景色の頂点） | **0** |

QA 環境ではネットワークが制限されているため、外部（Google Fonts / GAS API）への接続は `ERR_TUNNEL_CONNECTION_FAILED` になります。製品の不具合ではないので除外しました（`?km=` で API を使っていません）。

## Performance

- View Room（150 km）での draw calls は 68 → 67、triangles は 101,204 → 101,202 で同等です。追加の mesh やテクスチャはありません。
- 毎フレームの追加処理は、再生中の HUD の数値比較 1 回だけです（DOM は値が変わったときだけ書き換えます）。
- frame ms は swiftshader で別の QA と並行して測ったため参考値です（before 1350 ms / after 917 ms、悪化なし）。

## 変更ファイル

`changed_files_phase4f9.txt` を参照してください。production は 4 ファイル、tests は変更 1・新規 3 です。
