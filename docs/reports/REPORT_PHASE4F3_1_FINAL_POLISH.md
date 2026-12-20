# REPORT — Phase 4F-3.1 Final Polish

機能変更なし。東京 0 km ラベルと Journey Progress の吹き出しの点の重なり、およびブラウザ title の旧ブランドだけを直しました。

---

## 1. baseline

Phase 4F-3 の作業ツリー（`forest-school-express-phase4f3-baseline.zip` と同じ内容）。変更前に `npm test` = **128 / 128 PASS** を確認しました。

## 2. 変更ファイル一覧

| 種別 | ファイル | 変更 |
|---|---|---|
| modified | `css/style.css` | `.label--route-start` の 2 行（+ コメント 3 行）を追加（§4） |
| modified | `js/journey.js` | 東京 0 km ラベルの item に `wExtra: 176,`（+ コメント 1 行）を追加（§4） |
| modified | `index.html` | `<title>` 1 行だけ（§10） |
| modified | `README.md` | Phase 4F-3.1 の 1 段落を追記 |
| added | `tests/branding_phase4f3_1.test.mjs` | 静的 regression 3 件（§16） |
| added | `tests/qa_phase4f3_1_browser.py` | 今回の browser QA script |
| added | `docs/phase4f3_1_validation.json`・`REPORT_PHASE4F3_1_FINAL_POLISH.md`・`changed_files_phase4f3_1.txt` | |

**変更していないもの**：`js/progress.js`（吹き出し・点）・`js/labels.js`（ラベル配置・重なり除去）・`js/journey.js` のラベル文字列と位置（`getY`）・その他の JS すべて（Journey State・距離・住人・景色・室内）・HUD の CSS（`.jp__*` を含む）・`js/config.js`（`DHT ROUTE 全体`）・`data/**`・`models/**`（GLB）・過去の REPORT。

## 3. 東京 0 km ラベルが重なっていた原因

- 吹き出しの点（`.jp__notch::after`、直径 6px）は、`js/progress.js` の `anchor()` が**追跡中の列車の画面位置の 26px 上**（`TIP = 26`）に置きます
- 東京 0 km ラベルは `labels.js` が**始点（東京駅）の画面位置を中心に**、`translate(-50%, -100%)` で真上に置きます（地表 + 1.2）
- km = 0 では列車は始点にいるので、**点の x はズームによらず常にラベルの中央**に来ます。縦位置はズームで変わります（遠いとラベルが列車へ近づき、近いと上へ離れる）。そのため、東京都心〜0 km dist 14 の範囲で点がラベル 1 行目の中央（`SCHOOL` の `L` 付近）に重なっていました。吹き出しの三角（notch）も、ラベルの中央に食い込んでいました
- 縦にずらす方法は使えません。遠景ではラベルが列車へ近づくので点とまた重なり、近景で上へ逃がすと吹き出しの三角やパネル本体に入るためです。2 行表示も中央に点が来るので解決しません

## 4. 採用した修正方法

**ラベルを地点の左へ寄せる**（横方向の offset）。点は常にラベルの中央の x に来るので、横にずらせばズームによらず避けられます。

```css
/* css/style.css（追加） */
.label--route-start { translate: calc(-50% - 14px) 0; }
.label--route-start::after { left: auto; right: 0; }
```

```js
// js/journey.js（東京 0 km の item に 1 つ追加）
wExtra: 176,
```

- `labels.js` は毎フレーム、要素の `transform` を inline で書きます。CSS の個別 property `translate` は `transform` とは別に合成されるので、`labels.js` の処理（位置計算・重なり除去・fade）に手を入れずに、この 1 つのラベルだけをずらせます。`.label--route-start` は Phase 4F-2 以前からこのラベルにだけ付いている class で、style は未定義でした
- ラベルの足（`::after` の小さな縦線）は右端へ移し、地点の側を指すようにしました
- `wExtra`（既存の仕組み。駅・ランドマークでも使用）：重なり除去（declutter）は、ラベルを**地点を中心にした推定幅の箱**で判定します。左へずらした分、推定幅を 352 → 528 px（片側 264 px）に広げました。実際のラベルは地点の左 241 px まで（幅 227 px + 14 px）なので、ずらした先も判定の箱に含まれ、他のラベルと実際に重なることがありません（片側 23 px の余裕は環境による字幅の差の分）

## 5. ラベル位置の変更量

| | before（Phase 4F-3） | after |
|---|---|---|
| 横位置 | 地点を中心（左右に 113.5 px ずつ） | 右端 = 地点 − 14 px（左へ **半分の幅 + 14 px** = 1280×760 で **−128 px**） |
| 縦位置 | 地表 + 1.2 の真上 | **変更なし** |
| 文字・大きさ | `FOREST SCHOOL EXPRESS 0 km` 12px / `東京 START` 10px | **同じ**（幅 227 px・高さ 34 px も同じ） |

## 6. 黄色い点の変更有無

**変更なし**。点・吹き出しの三角・パネルの位置、`progress.js` と `.jp__*` の CSS は Phase 4F-3 と同一です（静的 test で固定。§16）。

## 7. before / after

同じ camera（アプリ自身の `goPreset`。camera 座標が before / after で一致することを確認）・同じ date / km / timeMode で比較しました。画像は `phase4f3-1-qa-artifacts.zip` の `f31/tokyo0km_<view>_<before|after>[_zoom].png` です。

吹き出しの点とラベルの距離（ラベルの実際の DOM の箱からの最短距離 − 点の半径。負 = 重なり）：

| view | before | after |
|---|---:|---:|
| 東京都心（dist 26） | **−3.0**（重なり） | **+10.9** |
| 0 km 中心 dist 45 | **−3.0** | **+10.9** |
| 0 km 中心 dist 25 | **−3.0** | **+10.9** |
| 0 km 中心 dist 14 | +2.0（ただし三角が −9.5 で食い込む） | **+11.7**（三角 +3.6） |
| 0 km 中心 dist 8 | +89.8（吹き出しが下側へ反転） | +90.8 |

吹き出しが出ている 10 view（day / night）で、点の重なり：before 6 → **after 0**、三角の重なり：before 8 → **after 0**。点との最小距離は 10.9 px、三角との最小距離は 3.6 px でした。

## 8. zoom 別 QA

7 段階 × day / night × Journey Progress 展開 / 最小化（一部）= 20 view、before / after で計 40 ページ。

| zoom | 0 km ラベル | 点 / 三角 | ラベル同士 | HUD パネル |
|---|---|---|---|---|
| overview（既定の起動画面） | 非表示（遠景のため。before も同じ） | — | 重なり 0 | — |
| 東京付近（dist 150） | 非表示（同上） | — | 0 | — |
| 東京都心（dist 26） | 表示 | 重なりなし | 0 | 0 |
| 0 km dist 45 / 25 / 14 | 表示 | 重なりなし | 0 | 0 |
| 0 km close dist 8 | 表示 | 重なりなし（吹き出しは下側） | 0 | 0 |

- **近くのラベル**：東京（駅）・東京駅（丸の内駅舎）（dist 8 で表示）・皇居・東京ドーム・東京都庁などとの重なりは 0 です
- **route line・列車**：ラベルは列車と経路の左上にあり、列車の車体・選択リング・発光ノードの上には乗りません
- **重なり除去の副作用**：判定の箱が広がったため、近景で優先度の低いラベルが 1〜3 件減ります。具体的には、dist 14 で 東京スカイツリー・渋谷スクランブル交差点（夜は 代々木第一体育館・明治神宮 ⇄ 国立競技場 の入れ替えもあり）、dist 45 で 市川・船橋 です。東京スカイツリーは、ずらしたラベルの左端と実際に接する位置なので、隠れるのが正しい動作です。dist 25 / 26 / 8 は増減なしでした。overview の「名古屋」の ±1 は before / after の両方向に出ており、読み込みタイミングの揺れです（0 km ラベル自体が表示されない view のため無関係）

## 9. day / night QA

day / night の両方で、上の zoom すべてを確認しました。夜も金色の文字と暗い地のパネルのまま読めます（`tokyo0km_night_expanded_start14_after.png` など）。数値（点との距離・重なり）は day と同じでした。

## 10. ブラウザ title 変更

```diff
- <title>DHT EXPRESS — Stage</title>
+ <title>FOREST SCHOOL EXPRESS — Stage</title>
```

`index.html` の変更はこの 1 行だけです（`<meta name="description">` などは未変更）。browser でも 40 ページすべてで `document.title` = `FOREST SCHOOL EXPRESS — Stage` を確認しました。

## 11. visible DHT EXPRESS 残存確認

**0**。対象は MAP のラベル層（20 view）・HUD・`<title>`・JS の表示文字列・`index.html` の `<body>` です（`tests/branding_phase4f3.test.mjs`・`tests/branding_phase4f3_1.test.mjs` で固定）。過去の REPORT・TSV ファイル名・内部 id・package name などに残っているものは、Phase 4F-3 と同じく変更していません。

## 12. DHT ROUTE を維持したこと

CAMERA の `DHT ROUTE 全体`（`js/config.js`）は**変更していません**（DHT = 距離の単位）。`tests/branding_phase4f3_1.test.mjs` で、この preset の定義が変わらないことも固定しました。

## 13. Journey State regression

| URL | 状態 | Ship button |
|---|---|---|
| `?date=2026-12-25` | `PRELAUNCH_EMPTY` ✓ | 非表示 |
| `?date=2026-12-26` | `PRELAUNCH_READY` ✓ | 非表示 |
| `?date=2027-01-01&km=1325` | `TRAIN_JOURNEY` ✓ | **非表示** ✓ |
| `?date=2027-01-01&km=1326` | `SHIP_JOURNEY` ✓ | **表示** ✓ |
| `?date=2027-01-01&km=2062` | `JOURNEY_COMPLETE` ✓ | 表示 |

unit（`journeystate.test.mjs` 23 件）も PASS です。

## 14. Sleep Polish regression

browser：`?date=2027-01-01&km=15&timeMode=day&time=1300&debug=1` で列車 Room 2（**OPEN**）の H が sleeping になり、目を閉じて Zzz が表示・描画されることを確認しました。`DHT.debug.setTime` 1159 → 1200 → 1600 → 1300 の往復でも、目と Zzz が即座に追従しました。13:00 の 9 人全員で、見た目と schedule の不一致は 0。unit（original 16 + 補助 3）も PASS です。

## 15. Train / Ship smoke

MAP → Train 室内 → Ship 室内 → MAP の順に開き、runtime error 0、NaN / undefined 0 でした。

## 16. tests

```text
$ npm test
# tests 131
# pass 131
# fail 0
```

| | 件数 |
|---|---:|
| existing（Phase 4F-3） | 128（全件 PASS・脱落なし） |
| new（`branding_phase4f3_1.test.mjs`） | 3：title、0 km ラベル（文字列・左寄せの CSS・`wExtra`・文字サイズ 12px / 10px・吹き出しと点が不変）、`DHT ROUTE 全体` が不変 |
| **total** | **131** |

## 17. runtime errors

browser QA 全体（branding 40 ページ・Journey State 5・Sleep・runtime smoke・performance）で、pageerror / console error は **0**、NaN も **0** でした。

## 18. performance

before（Phase 4F-3）と after を交互に 5 round 計測し、中央値を比較しました（SwiftShader のため A/B 比較のみ）。

| scene | frame ms（FPS） | draws / triangles（静止 snapshot） |
|---|---|---|
| MAP 東京都心 km=0 day | 253.6 → 254.0（+0.2 %） | 78 / 452,463 → **78 / 452,463（一致）** |
| 列車 13:00 Room 2 | 473.0 → 475.2（+0.5 %） | 60 / 276,218 → **60 / 276,218（一致）** |

CSS の `translate` は DOM のラベル 1 つだけにかかり、WebGL には影響しません。**性能の変化はありません。**

## 19. known issues

1. **近景で低優先度のラベルが 1〜3 件減ります**（§8）。左へずらしたラベルが実際に占める範囲を重なり除去に含めたためです。重なりを許すよりもこちらを選びました。減るのは地名・ランドマークの一部だけで、東京・東京駅（丸の内駅舎）・皇居・東京ドーム・東京都庁は残ります
2. ズーム中の数フレーム：吹き出しは滑らかに追従する（`progress.js` の補間）ので、カメラが速く動く間はパネルの位置が一瞬遅れます。点とラベルの距離は静止時に 10.9 px 以上ありますが、高速移動の途中のフレームまでは保証していません（Phase 4F-2 からの既存の挙動）
3. Senobi Gothic の font asset は引き続き未導入です（Phase 4F-2 / 4F-3 と同じ。今回は対象外）

**freeze 推奨**：機能・HUD・Journey State・住人ロジックへの変更は 0、`npm test` 131 / 131、browser QA の failures 0 です。2026 年末の運行版として freeze できる状態です。次のフェーズでは、最初に `npm test` が **131** 件であることを確認してください。
