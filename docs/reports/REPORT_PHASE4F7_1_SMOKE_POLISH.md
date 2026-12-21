# REPORT — Phase 4F-7.1 Smoke Polish

`mystery_red`（赤）と `mystery_green`（緑）の煙の見た目だけを直しました。料理から少し色のついた湯気が出ているだけだった状態から、器から太い煙柱が膨らみながらくねって立ちのぼり、遠くからでも「あの皿から赤／緑の煙」と一目で分かる状態になっています。

煙が出る場面の判定、料理、slot、その他の仕様は Phase 4F-7 のまま変えていません（md5 で確認）。

## 変更前の煙仕様（Phase 4F-7）

| 項目 | 値 |
|---|---|
| 方式 | Sprite 6枚（1枚1 material）、1皿あたり 6 draw calls / 12 三角形 |
| size | 0.06 → 0.27 m |
| height | 器の上 0.45 m（ほぼ直線に上昇） |
| opacity | 1枚最大 0.62 |
| 色 | 赤 `#e8604f` / 緑 `#7fd060` |
| 見え方 | 通常視点で、煙で増える色付きピクセルは canvas の 0.01%（列車 42 px、船 6 px）。ほぼ見えない |

## 変更後の煙仕様

| 項目 | 値 |
|---|---|
| 方式 | **煙塊（puff）40個を1つの Mesh にまとめたもの。1皿 = 1 draw call / 80 三角形**。カメラを向く四角形を ShaderMaterial で描く。テクスチャは全部の煙で1枚を共有 |
| puff 数 | 40（1皿あたり） |
| size | 器の上 0.13 m → 上端 0.52 m（puff ごとに 0.65〜1.4 倍）。見た目の半幅は 下 ≒ 0.10 m（器と同程度）、中 ≒ 0.23 m、上 ≒ 0.35 m と膨らむ |
| height | 器の縁から 0.78 m。床からの上端は列車 1.40 m・船 1.26 m（座ったリンさんの胸〜肩）。天井には届かない |
| opacity | puff 1つあたり最大 0.6（puff ごとに 0.65〜1 倍）。重なる中心部は濃く、外側と上部は薄い。湧き出しはふっと現れ、上端で消える |
| animation | 周期 3.4 s のループ（器から湧く → 上昇 → 横へ漂う → 膨らむ → 薄れて消える → 再生成）。puff ごとに、横への漂う向きと量、サイズ、上昇速度（0.75〜1.3 倍）、不透明度、位相、回転、揺れが違う。さらに煙柱全体が高さと時間でS字にゆっくり蛇行するので、直線の柱にならない |
| 形 | テクスチャは「小さなふくらみが10個重なった雲」で、ふくらみの間に陰影がある。四隅と縁は透明なので板ポリゴンは見えない |
| 色 | 赤 `#f03a22`〜赤橙 `#ff6a3d`、緑 `#62dc2a`〜黄緑 `#a6f04a`（芯と縁で puff ごとに混ぜる）。緑の内装より十分明るい |
| 合成 | 通常の合成（NormalBlending）、depthWrite なし。加算合成・発光はしない |

**途中で見つけた不具合と対策：** 室内の renderer は MAP と共通で logarithmic depth buffer を使っています。自作シェーダーに `common` と `logdepthbuf` のチャンクがないと深度が合わず、煙が家具や壁の「奥」と判定されて見えなくなります。既存の `wake.js` と同じチャンクを入れ、unit test で再発を防いでいます。

## 性能差

同じフレームで、煙の表示を入れたときと切ったときを比べています（通常視点）。

| | 変更前 | 変更後 |
|---|---|---|
| 煙1皿の draw calls | 6 | **1** |
| 煙1皿の三角形 | 12 | 80 |
| 煙で増える色付きピクセル（列車 12:30） | 42 px（0.01%） | 6,847 px（0.89%） |
| 煙で増える色付きピクセル（船 18:30） | 6 px（0.00%） | 5,840 px（0.76%） |
| frame ms（SwiftShader） | 1006 / 627 | 1022 / 636（誤差の範囲） |

- 毎フレームの処理は、見えている煙の puff 40個の属性更新だけです。geometry や属性は作り直しません。煙が見えない区画にいるときは止まります（既存仕様）。
- 同時に出る怪しい煙は、どの時刻でも最大1皿です。

## changed files

| file | 内容 |
|---|---|
| `js/interior/mealvisual.js` | 煙の部分だけ（`SMOKE_STYLE`・`puffTexture`・`SmokePlume`）。料理の形・`buildMealGeometry`・`MealPropLayer` は Phase 4F-7 と同一（区間 md5 で確認） |
| `tests/smokepolish_phase4f7_1.test.mjs` | 新規、10件 |
| `tests/mealprops_phase4f7.test.mjs` | 煙の内部構造に依存していた3か所だけ更新（Sprite → puff の Mesh） |
| `tests/qa_phase4f7_browser.py` | 同上（煙の測り方だけ） |
| `tests/qa_phase4f7_1_smoke_browser.py` | 新規、browser QA |
| `REPORT_PHASE4F7_1_SMOKE_POLISH.md` | このファイル |

以下は変更していません：`js/mealprops.js`（resolver・判定・slot）、`train.js`、schedule、dialogue、料理、Journey State、元日、PRELAUNCH、Room Lock、walk、sleep、blink、HUD、河川、scenery、GLB、HTML、CSS。

## browser QA

Chrome（SwiftShader）と `tests/qa_phase4f7_1_smoke_browser.py` で確認しました。結果は **failures 0、runtime errors 0、NaN 0、Infinity 0** です。

| 場面 | 近景 | 通常 | 遠景 | 煙の上端 |
|---|---|---|---|---|
| Train 12:30 赤（リンさん） | 3.53% | 0.87% | 0.25% | 1.40 m |
| Train 18:30 緑 | — | 0.71% | 0.26% | 1.40 m |
| Ship 18:30 緑 | 2.46% | 0.95% | 0.26% | 1.26 m |
| Ship 12:30 赤 | — | 0.88% | 0.37% | 1.26 m |

- 表の数値は、同じフレームで煙が増やす「はっきりした赤／緑のピクセル」が canvas に占める割合です。遠景（ラウンジの反対側の端）でも煙柱がはっきり分かることを、screenshot で目視でも確認しました。
- 緑の煙は、緑の内装の前でも明るい黄緑の煙柱として浮いて見えます。
- 煙が出ない料理：07:30 / 12:30 / 13:30 / 18:30 / 19:30 の breakfast・lunch・dinner・banana は、すべて煙0本でした。煙が出るのは `mystery_red` / `mystery_green` だけです。

## test result

```text
baseline : 187 / 187 PASS
完成時   : 197 / 197 PASS（新規 10）
```

新規テストで確認していること：高さ（胸〜肩・天井未満）、太さ（下 < 中 < 上）、puff ごとのばらつきと蛇行・再生成、不透明度の分布（中心が濃く、上と外側は薄い）、テクスチャの縁が透明で陰影があること、色の色相・彩度・明度、1皿1 draw call、logdepth のチャンク、煙が出る料理の限定、煙以外が無変更（md5）。

## known issues

- 煙は照明の影響を受けない色です（発光はしません）。夜の暗い室内では、周りよりやや明るく見えます。
- 煙は料理の slot の子なので、近くの家具と前後関係が交差する視点では、一部が家具に隠れます（通常の深度テスト）。
