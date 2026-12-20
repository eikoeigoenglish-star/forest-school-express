# Phase D：年間の季節装飾の完成

baseline：Phase C の production ZIP（`forest-school-express-phaseC-seasonal-themes.zip`）

## 1. 結果

正常な日付で FOREST SCHOOL EXPRESS を開けば、**365日（閏年は366日）いつでも**、その季節の装飾が Train と Ship の Lounge にあります。

- Phase C の仕組みはそのままです（日付 → テーマ → 共通の factory → Phase B のスロット）。
- production の変更は2ファイルだけで、新しいファイルはありません。

## 2. テスト

| 時点 | tests | pass | fail |
|---|---|---|---|
| baseline（Phase C） | **271** | 271 | 0 |
| final | **282**（+11） | 282 | 0 |

- 新規テストは `tests/seasonal_year_phaseD.test.mjs`（11件）です。
- `tests/seasonal_decor_phaseC.test.mjs` は、Phase C で NONE だった日付と「装飾は6テーマ」という前提の期待値だけを、年間テーマに合わせて更新しました（理由はコメントに記載）。Phase C の6テーマの期間・日数・装飾・Ship の窓の検査はそのまま残しています。これらは17テーマすべてに適用されます。
- テストの削除や検査の緩和はしていません。

## 3. 年間テーマ

| 月 | theme | 期間（両端を含む） | 優先 | 主役＋補助 |
|---|---|---|---|---|
| 1 | NEW_YEAR | 01-01〜01-07 | 0 | 門松・鏡餅（Phase C） |
| 1 | **WINTER** | 01-08〜01-31 | 0 | 淡青の花器の冬枝（白い小花・淡青のつぼみ）＋雪の結晶3つ |
| 2 | **SETSUBUN** | 02-01〜02-03 | 0 | かわいい鬼のお面＋豆の入った升・柊・床の豆 |
| 2–3 | **UME_EARLY_SPRING** | 02-04〜03-19 | 0 | 黒い花器の紅梅・白梅（角ばった枝・5弁の花・つぼみ）＋小鳥 |
| 3 | **HINAMATSURI** | 03-01〜03-03 | **1** | 赤い毛氈の2段飾り（内裏雛）＋菱餅・ぼんぼり・桃の小枝 |
| 3–4 | SAKURA | 03-20〜04-15 | 0 | 桜の枝（Phase C・色を調整） |
| 4–5 | **NEW_GREEN** | 04-16〜05-31 | 0 | 若いもみじ（明るい新緑）＋小さな藤の房・新芽の小鉢 |
| 5 | **CHILDRENS_DAY** | 05-01〜05-05 | **1** | 台に立てた小さなこいのぼり（矢車・吹き流し・3匹）＋兜・菖蒲 |
| 6 | **RAINY_SEASON** | 06-01〜06-30 | 0 | 鉢植えの紫陽花（紫・青）＋小さな番傘・雫・かたつむり |
| 7 | TANABATA | 07-01〜07-07 | 0 | 笹と短冊（Phase C・葉を調整） |
| 7 | **MIDSUMMER** | 07-08〜07-31 | 0 | あんどん仕立ての朝顔（青・紫・白）＋水色のガラスの風鈴 |
| 8 | **SUMMER_FESTIVAL** | 08-01〜08-31 | 0 | 木枠に下げた赤白の提灯4つ＋うちわ2本・金魚鉢 |
| 9 | **TSUKIMI** | 09-01〜09-30 | 0 | すすき・三方の月見団子＋小さな月・白いうさぎ |
| 10 | HALLOWEEN | 10-01〜10-31 | 0 | かぼちゃ（Phase C） |
| 11 | **AUTUMN_LEAVES** | 11-01〜11-30 | 0 | 秋色の花器のもみじ（深紅・朱）・銀杏＋落ち葉 |
| 12 | CHRISTMAS | 12-01〜12-25 | 0 | ツリー（Phase C） |
| 12 | YEAR_END | 12-26〜12-31 | 0 | 松・南天・輪飾り（Phase C） |

太字が新規の11テーマです。夏祭りは暖色の提灯、盛夏は青と水色の朝顔と風鈴で差をつけ、紅葉は深紅と黄で、ハロウィンの橙とは違う日本の晩秋に寄せました。

## 4. 網羅とテーマの優先

- **網羅**：
  - 平年（2027・2029・2100）は **365/365日**、閏年（2028・2032）は **366/366日**、すべて NONE 以外の既知のテーマです。undefined・NaN もありません。
  - 2月29日は UME_EARLY_SPRING です（閏年の梅・早春は42日、平年は41日）。
  - 年には依存しません。2020〜2040年の全境界日をテストし、2027・2028・2032年の2月3日はどれも SETSUBUN です。
  - 不正な値（実在しない日付・数値・Invalid Date など）は、これまでどおり例外を出さずに NONE を返します。
- **優先**：期間表 `SEASONAL_THEME_RANGES` を2層にしました。
  - `priority 0`（基本の季節）：01-01〜12-31 を隙間も重なりもなく1回ずつ覆う15区間
  - `priority 1`（割り込む行事）：HINAMATSURI と CHILDRENS_DAY
  - resolver は、一致する期間のうち priority が最も高いものを返します。
  - テストでは、基本の季節が閏年の全日を1回ずつ覆うこと、行事同士が重ならないこと、各行事が基本の季節（梅・早春／新緑）の中に収まることを確認しています。

## 5. 装飾の bounding box・draw calls・triangles

draw calls と三角形は NONE との差です。Train と Ship で同じ値です（車窓の景色を止めて計測）。

| theme | 幅 × 奥行 × 高さ（m） | 三角形 | draw calls | Ship の窓の遮蔽 |
|---|---|---|---|---|
| NEW_YEAR | 1.175 × 0.881 × 1.213 | 2,682 | +3 | 2.0% |
| WINTER | 0.938 × 0.548 × 1.788 | 3,324 | +3 | 7.8% |
| SETSUBUN | 1.111 × 0.925 × 0.962 | 3,630 | +3 | 0% |
| UME_EARLY_SPRING | 1.046 × 0.434 × 1.427 | 2,604 | +3 | 2.6% |
| HINAMATSURI | 1.170 × 0.560 × 0.931 | 2,356 | +4 | 0% |
| SAKURA | 0.972 × 0.978 × 1.899 | 4,148 | +3 | 17.4% |
| NEW_GREEN | 1.111 × 0.600 × 1.601 | 2,338 | +3 | 6.8% |
| CHILDRENS_DAY | 1.100 × 0.760 × 1.765 | 2,280 | +3 | 5.8% |
| RAINY_SEASON | 1.040 × 0.710 × 1.039 | 2,414 | +3 | 0.7% |
| TANABATA | 0.951 × 0.951 × 1.930 | 906 | +3 | 5.8% |
| MIDSUMMER | 1.000 × 0.447 × 1.355 | 1,276 | +3 | 2.2% |
| SUMMER_FESTIVAL | 1.180 × 0.805 × 1.550 | 2,656 | +4 | 8.7% |
| TSUKIMI | 1.066 × 0.800 × 1.761 | 3,758 | +4 | 6.1% |
| HALLOWEEN | 1.090 × 0.836 × 1.240 | 1,527 | +3 | 2.2% |
| AUTUMN_LEAVES | 1.100 × 1.071 × 1.657 | 2,042 | +3 | 6.9% |
| CHRISTMAS | 0.985 × 1.021 × 1.835 | 5,052 | +3 | 13.2% |
| YEAR_END | 1.050 × 0.560 × 1.000 | 2,422 | +3 | 0.2% |

- **大きさ**：すべて余白付きの上限 **1.2 × 1.1 × 1.95 m** に収まり、Phase B のスロット（1.3 × 1.2 × 2.1 m）の外には出ません。y の最小は 0 で、台座も含めて床に接しています。
- **重さ**：Mesh は 3〜4、三角形は 906〜5,052 で、Phase C の装飾と同程度です。特に重いテーマはありません（最大は Phase C の CHRISTMAS）。
  - Train の全景（NONE で 131 draw calls / 685,854 triangles）に対して、増分は最大で +4 draw calls・+0.7% です。
  - frame ms（SwiftShader）は NONE と同じ範囲の揺れでした。
- **材質**：全テーマで共通の4つだけです。PointLight は足していません。提灯・ぼんぼり・月は unlit の材質で、部屋は照らしません。

### Ship の窓

左舷の窓を部屋の中の3か所から見たとき、debug の箱（上限いっぱい）は窓の 80.5% を遮ります。新しい11テーマは最大でも 8.7%（SUMMER_FESTIVAL）で、全体の最大は Phase C の SAKURA（17.4%）のままです。

冬・ひな祭り・梅雨・紅葉も板状の背景は作らず、枝・花・葉の隙間から海が見えます（QA artifacts の `contact_sheet_ship.png`）。

## 6. 既存テーマの調整

- **SAKURA**：形と三角形（4,148）はそのままで、花の色だけを変えました。
  - Phase C：`f7c9d8 / fadce6 / f2b6ca / fff0f4`
  - Phase D：`f4c2d9 / f8d6e7 / eeb0cc / fdedf5`
  - ほんの少し青みを足し、暖色の照明でサーモンに寄らない淡い桜色にしました。派手なマゼンタにはしていません（彩度に上限を設けてテスト）。
- **TANABATA**：笹の葉を、中央に折り目のある V 字の葉（`foldLeafGeo`）に変えました。
  - 幅を 0.032 → 0.04 にし、葉ごとに長軸まわりへ回しています。三角形の数（906）は同じです。
  - どの方向から見ても面が見えます。前後左右の4方向とも、真横向きの三角形は1割未満です（テストで確認）。

## 7. Browser QA（headless Chrome + SwiftShader、`tests/qa_phaseD_seasonal_browser.py`）

FAIL は 0 件です。

- **日付**：新規11テーマの指定日付と Phase C の6テーマ（計17日付）を、Train（km 100）と Ship（km 1500）の両方で開きました。どちらも同じテーマが出ます。
- **見た目**：テーマが一目で分かり、スロットからはみ出さず、床に接しています。天井（Train 2.81 m、Ship 2.7 m）まで十分な余裕があり、向きも自然です。
- **干渉**：家具・扉・ホログラム・住人の体の当たり判定と重なりません。住人からの最短距離は Train 2.06 m・Ship 1.31 m、食事からは Train 2.08 m・Ship 2.48 m でした。
- **歩行**：装飾の当たり判定がある状態で、全テーマとも Train 21/21 区間、Ship 22/22 区間を歩けました。
- **一覧画像**：17テーマを同じカメラで撮った一覧を、`contact_sheet_train.png` と `contact_sheet_ship.png` に入れました。
- **debug**：
  - `DHT.debug.setSeasonalTheme()` で新テーマを選べます。`'NONE'` を指定すると装飾が消え（Mesh 0）、不明な名前は拒否されます。
  - `DHT.debug.setJourney({date: '2027-09-15'})` で TSUKIMI に切り替わり、debug 枠には「Seasonal Theme: …」が出ます。
- **regression**：MAP だけで `DHT.journeyStatus()` を Phase C と比べ、季節テーマ以外の field はすべて同一でした（PRELAUNCH_EMPTY / READY・元日の New Year Day mode・TRAIN / SHIP_JOURNEY・JOURNEY_COMPLETE）。

## 8. Time Mode QA

装飾の周りの明るさ（画素の平均）です。

| theme（乗り物） | morning | day | evening | night |
|---|---|---|---|---|
| WINTER（Train） | 93 | 74 | 79 | 79 |
| HINAMATSURI（Ship） | 85 | 100 | 78 | 54 |
| RAINY_SEASON（Train） | 81 | 65 | 69 | 69 |
| SUMMER_FESTIVAL（Ship） | 90 | 99 | 84 | 64 |
| TSUKIMI（Train） | 88 | 70 | 77 | 76 |
| AUTUMN_LEAVES（Ship） | 81 | 91 | 74 | 54 |

どれも部屋全体の明るさに沿って変わり、真っ黒になることも、夜だけ光ることもありません。提灯は暖色に灯りますが、部屋は照らしません。

## 9. Runtime QA

console error・page error・読めなかった資源・NaN・Infinity は、すべてのページ（Phase C／Phase D、MAP／Train／Ship）で 0 でした。

## 10. Memory / disposal QA

- **ブラウザ**：Train と Ship それぞれで、17テーマ＋NONE を5周（90回）切り替えました。
  - GPU の geometry 数は、NONE のたびにもとの値（Train 178・Ship 174）へ戻りました。
  - 装飾は常に1つ以下で、2テーマが同時に出ることはありません。当たり判定の数も増えません。
- **Node**：17テーマ＋NONE を3周切り替え、前の装飾の geometry がすべて dispose され、表示中のものは dispose されないことを確認しました。材質は全テーマ共通の4つです。
- **生成のタイミング**：今のテーマだけを作ります。作った直後（builds 0）には何も作らず、表示していない16テーマは生成しません。

## 11. production の変更ファイル

| ファイル | 内容 |
|---|---|
| `js/seasonaltheme.js` | 17テーマ・2層の期間表・priority の resolver |
| `js/interior/seasonaldecor.js` | 新規11テーマの factory・部品（折り目のある葉・5弁の花・もみじ・銀杏・雫）・SAKURA の色・TANABATA の葉 |

- 新規ファイルはありません。
- train.js・main.js・scheduledebug.js・seasonalslots.js・lounge / ship・calendarmode.js・journeystate.js は無変更です（テストで md5 を確認）。debug override と debug 枠はテーマ一覧から自動で17テーマに対応します。
- character GLB・MAP / route / scenery data・schedule は無変更です。

## 12. regression

journey states・distance・MAP・scenery・Train / Ship の切り替え・walking・resident schedule・sleep・Room Lock・blink・meal props・smoke・banana・dialogue・New Year Day mode・camera・rivers・regional patches について、既存のテストがすべて pass し、上の Browser QA でも問題はありませんでした。
