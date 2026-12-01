# REPORT — Phase 4F-3 Branding Cleanup & Test Consolidation

機能追加なし。旧ブランド表示の残り 1 か所の修正と、Phase 4E 以降のテスト体系の統合だけを行いました。

---

## 1. baseline

| 項目 | 内容 |
|---|---|
| baseline | `forest-school-express-phase4f2-hud-unification.zip`（展開すると `forest-school-express/`） |
| 確認したこと | `REPORT_PHASE4F1_JOURNEY_STATE.md`・`REPORT_PHASE4F2_HUD_UNIFICATION.md`・`js/journeystate.js`・`--hud-num-font` があり、Phase 4F-2 の最新版であること。`npm test` = **107 / 107 PASS**（変更前） |
| 参考に使った別 ZIP | `dht-express-phase4e-sleep-polish.zip`（最初に誤って添付されたもの）。**baseline には使っていません**。Phase 4E の original unit test ファイル 1 本だけを取り出しました（§9） |

## 2. 今回の目的

1. 画面上に残っていた旧ブランド `DHT EXPRESS` を整理する
2. Phase 4E Sleep Polish 以降のテスト体系を最新 baseline に統合する
3. 現在の挙動を変えず、正式 baseline として freeze できる状態にする

## 3. 変更ファイル一覧

| 種別 | ファイル | 内容 |
|---|---|---|
| modified | `js/journey.js` | 497 行目の表示文字列だけ（§5） |
| modified | `README.md` | 冒頭に Phase 4F-3 の 1 段落を追記（既存の記述は変更なし） |
| added | `tests/sleepvisual.test.mjs` | Phase 4E の **original** unit test 16 件（無変更・md5 一致。§9） |
| added | `tests/sleepvisual_phase4f3.test.mjs` | Sleep Polish の補助 test 3 件（§10–11） |
| added | `tests/branding_phase4f3.test.mjs` | branding regression 2 件 |
| added | `tests/qa_phase4f3_browser.py` | 今回の browser QA script（branding / Journey State / Sleep / runtime / performance） |
| added | `docs/phase4f3_validation.json` | machine-readable validation |
| added | `REPORT_PHASE4F3_BASELINE_CONSOLIDATION.md`・`changed_files_phase4f3.txt` | 本 REPORT・変更一覧 |

**変更していないもの**（Phase 4F-2 と md5 一致を確認済み）：`index.html`（`<title>` を含む）・`css/style.css`・`package.json`・`js/` の `journey.js` 以外すべて（journeystate / journeyresidents / residentschedule / scheduleclock / interior/* / sleepvisual / roomaccess / residentmovement / residentplacement / progress / labels / vehicles など）・`data/**`（schedule TSV を含む）・`models/**`（GLB）・過去の REPORT / changed_files / validation JSON。

## 4. visible DHT EXPRESS 検索結果

`DHT EXPRESS` / `Dht Express` / `dht express` / `dht-express`（と `dht_express`）を大文字小文字無視で全検索（`models/`・`js/vendor/` を除く）。baseline で **141 か所 / 43 ファイル** + ファイル名 2 本。

| 分類 | 件数 | 箇所 | 今回 |
|---|---:|---|---|
| **VISIBLE BRANDING** | 1 | `js/journey.js:497` MAP の東京 0 km ラベル `DHT EXPRESS 0 km` | **修正** |
| VISIBLE（指示で対象外） | 1 | `index.html:6` `<title>DHT EXPRESS — Stage</title>`（ブラウザのタブ） | 変更なし（§6） |
| INTERNAL IDENTIFIER（コードコメント） | 10 | `js/journey.js:2`・`js/config.js`×2・`js/main.js`×2・`js/labels.js`・`js/route.js`・`js/stations.js`・`js/ui.js`・`css/style.css` | 変更なし |
| FILE NAME | 8 + 2 | `data/residents/dht_express_resident_schedule_{train,ship}_with_dynamic_lock.tsv`（実ファイル 2）、それを参照する `js/interior/data/residentschedule.js`×4・`tools/build_resident_schedule.mjs`×4 | 変更なし |
| PACKAGE / METADATA | 15 | `package.json`（`name: "dht-express"`・description）×2、`index.html:7` `<meta name="description">`（画面に出ない）、`data/routes/*.json`・`data/water.json` の `_comment` / `name`（描画されない。`route.js` は `this.name` に保存するだけ）×4、生成 tool（`tools/route/build_routes.py`×3・`tools/water.py`×2・`tools/build_terrain.py`・`tools/water_defs.json`・`tools/build_phase4f2_validation.mjs`）×8 | 変更なし |
| TEST / FIXTURE | 11 | `tests/hud_phase4f2.test.mjs`×3（無いことの assert）・`tests/qa_phase4f2_browser.py`×4（同）・`tests/journeystate.test.mjs`×2・`tests/residentmovement_phase4c.test.mjs`×2（TSV の md5） | 変更なし |
| HISTORICAL DOCUMENT | 95 | `REPORT*.md`・`changed_files*.txt`・`docs/PHASE4C_BASELINE.md`・`docs/phase4c/phase4c_validation.json`・`docs/phase4d_validation.json`・`README.md`（各版の記録） | 変更なし |

変更後：**画面上の `DHT EXPRESS` = 0**（`<title>` を除く）。JS の文字列リテラル（コメント除く）と `index.html` の `<body>` に残っていないことを `tests/branding_phase4f3.test.mjs` で固定しました。browser QA でも MAP ラベル層・HUD に 0（16 view）。

参考（検索語の範囲外・未変更）：CAMERA メニューのプリセット名 `DHT ROUTE 全体`（`js/config.js`）は画面に出ます。`DHT` は距離の単位（1 DHT = 1 km）でもあるため、今回は触っていません（§22）。

## 5. 東京駅 0 km branding 変更

```diff
- id: 'dht-start', name: 'DHT EXPRESS 0 km',           sub: '東京 START', type: 'routeend', cls: 'label--route-start',
+ id: 'dht-start', name: 'FOREST SCHOOL EXPRESS 0 km', sub: '東京 START', type: 'routeend', cls: 'label--route-start',
```

- 表示：1 行目 `FOREST SCHOOL EXPRESS 0 km`（12px・既存の金色）、2 行目 `東京 START`（10px）。もともと 2 段のラベルなので、文字列 1 か所の変更だけで済みました。**文字は小さくしていません**（font は Phase 4F-2 と同じ）
- 実寸の幅：142 px → 227 px（1280×760）
- 内部 id `dht-start` は変更していません（QA script / declutter が参照）
- 指示書で許可されていた「`FOREST SCHOOL EXPRESS` / `0 km`」の 2 行表示は採用していません。1 行でも重なりが出ず（§16）、2 行にしても §22-1 の notch の点は避けられないためです

## 6. browser title untouched 確認

`index.html` は Phase 4F-2 と md5 一致で、`<title>` は **`DHT EXPRESS — Stage` のまま**です。

⚠ 依頼文では「ユーザーが手作業で既に修正済み」とのことでしたが、**添付 ZIP の `<title>` は旧名称のまま**でした。お手元の repo だけで修正されていて ZIP に入っていない可能性があります。今回は指示どおり変更していません。

## 7. historical identifiers の扱い

REPORT_PHASE*・changed_files*・過去の validation JSON・README の各版の記録・TSV のファイル名・`package.json` の package name・`DHT.debug` / `DHT.journeyStatus()`（QA API）・`dht-start` / `dht-rail-end`（ラベル id）・localStorage key（`dht.journeyProgress.minimized`）は**すべて未変更**です。いずれも画面に出ないか、外部（GSS・QA script・保存済み設定）から参照される識別子です。

## 8. test inventory

`npm test` = `node --test tests/*.test.mjs`（依存なし）。件数は test runner の実行結果です。

| file | framework | tests | 対象 | Phase |
|---|---|---:|---|---|
| `scheduleclock.test.mjs` | node:test | 10 | schedule clock・`?time=`・override | Phase 1–2 |
| `residentschedule.test.mjs` | node:test | 17 | TSV → schedule・Room Lock 判定 | Phase 2 / 2.5 / schedule revision |
| `roomaccess.test.mjs` | node:test | 9 | Room Lock / Door | Phase 3 |
| `residentplacement.test.mjs` | node:test | 10 | 住人の配置（location → zone / seat） | Phase 4A |
| `residentmovement.test.mjs` | node:test | 9 | Walk（patrol） | Phase 4B |
| `residentmovement_phase4c.test.mjs` | node:test | 22 | 7 匹の Walk・TSV md5 | Phase 4C / 4D |
| **`sleepvisual.test.mjs`** | node:test | **16** | **Sleep Polish（目・Zzz）** | **Phase 4E（original）** |
| `journeystate.test.mjs` | node:test | 23 | Journey State・日付 / 距離・Ship availability・住人 mode | Phase 4F-1 |
| `hud_phase4f2.test.mjs` | node:test | 7 | HUD（DOM / CSS の静的検査） | Phase 4F-2 |
| **`sleepvisual_phase4f3.test.mjs`** | node:test | **3** | Sleep Polish 補助（9 人・Journey State × Sleep・Zzz decorative） | **Phase 4F-3（新規）** |
| **`branding_phase4f3.test.mjs`** | node:test | **2** | 東京 0 km ラベル・画面の DHT EXPRESS 0 | **Phase 4F-3（新規）** |
| **合計** | | **128** | | |

browser QA（`npm test` 外。Playwright + Chrome。`python3 tests/qa_*.py <url> <out_dir>`）：`qa_phase1_browser.py`・`qa_phase1_mobile.py`・`qa_phase1_smoke.py`・`qa_phase2_5_browser.py`・`qa_phase2_5_schedule.mjs`・`qa_phase3_browser.py`・`qa_phase4a/4b/4c_browser.py`・`qa_phase4f1_browser.py`・`qa_phase4f2_browser.py`・`qa_phase4f3_browser.py`（新規）。

**Phase 別 coverage**
- Phase 4E Sleep Polish：`sleepvisual.test.mjs` 16（original）+ `sleepvisual_phase4f3.test.mjs` 3。browser では `qa_phase4f3_browser.py` part 3
- Phase 4F-1 Journey State：`journeystate.test.mjs` 23（5 状態の境界・Ship button・住人 mode・Lock・景色）。browser では `qa_phase4f1_browser.py`、`qa_phase4f3_browser.py` part 2
- Phase 4F-2 HUD：`hud_phase4f2.test.mjs` 7。browser では `qa_phase4f2_browser.py`（今回 part 2 / 5 / 6 を再実行）

## 9. Phase 4E original tests の有無

| 確認先 | 結果 |
|---|---|
| Phase 4F-2 baseline ZIP | **無い**（`tests/sleepvisual.test.mjs` 不在。`REPORT_PHASE4F1_JOURNEY_STATE.md` §1 にも「添付 ZIP に Phase 4E の unit test が含まれておらず、既存テストは 77 件」と記録あり） |
| `dht-express-phase4e-sleep-polish.zip`（今回のチャットで添付されたもの） | **有る**：`tests/sleepvisual.test.mjs`・16 件（2026-11-29 23:20） |

```text
Original Phase 4E tests: AVAILABLE（添付の Phase 4E ZIP から取り出し・無変更で統合）
Equivalent regression tests: NOT NEEDED（作成していません）
Supplementary tests: CREATED（original に無い 3 点だけ）
```

- 取り出したのは `tests/sleepvisual.test.mjs` 1 ファイルだけで、**内容は一切変更していません**（md5 `70e4e32fa53610ea0fd0113013cad495` が Phase 4E ZIP と一致）
- 対象の production code（`js/interior/sleepvisual.js`・`js/interior/characters.js`）は、Phase 4E ZIP と Phase 4F-2 ZIP で**バイト単位で同一**です。そのため original test がそのまま意味を持ち、統合後も 16 / 16 PASS しました
- 同じ Phase 4E ZIP にある `qa_phase4e_browser.py` / `qa_phase4e_perf.py` は統合していません。これらは `?date=` が無い時代の URL（`?debug=1&time=…`）で住人を読み込む前提です。Phase 4F-1 以降は実際の今日（2026-11-30）が `PRELAUNCH_EMPTY`（無人）になるため、そのままでは住人がいない状態を検査してしまいます。同じ観点は `qa_phase4f3_browser.py` part 3 で `?date=2027-01-01` を付けて確認しました

## 10. equivalent test 方針

original が見つかったので equivalent suite は作っていません（重複を作らないため）。original 16 件を指示書 §15–23 と照合し、足りない点だけを補助 test にしました。

| 指示書 | original 16 件 | 補助 3 件 |
|---|---|---|
| §15 sleeping → 目を閉じる・Zzz / awake → 通常・Zzz 非表示 | ✓（2・4 件目） | 9 人それぞれで ✓ |
| §16 Room OPEN + sleeping | ✓（列車 13:00 Room 2・H） | — |
| §17 Room LOCKED + sleeping | ✓（列車 01:00 Room 2） | — |
| §18 sleeping → awake で目が戻り Zzz が消える | ✓ | 9 人それぞれ・morph 値まで ✓ |
| §19 schedule transition | ✓（placer.tick・船 H） | — |
| §20 `DHT.debug.setTime` | ✓（override → sync の経路） | browser でも ✓（§17） |
| §21 hidden / culling で Zzz も非表示 | ✓（Group の子・`group.visible=false`） | PRELAUNCH_EMPTY で Zzz が空中に残らない ✓ |
| §22 collider / interaction / dialogue が壊れない・Zzz は interaction 対象外 | △（schedule / Lock / movement / placement のファイルが Zzz を参照しないことだけ） | **✓ raycast が当たらない・decorative・interaction / collider を作るファイルが Zzz を参照しない・話しかける target は `c.anchor`** |
| §23 9 resident | △（全分 × 9 人の一致。ただし「誰も寝ない」場合でも通る） | **✓ 9 人 × 列車 / 船で、実際に sleeping になる分があり、目・Zzz が付いて戻る** |
| Phase 4F-1 との組み合わせ | — | **✓ PRELAUNCH_READY は目を閉じない・Zzz 0、TRAIN / SHIP_JOURNEY は schedule どおり** |

**検出力の確認**（一時コピーで production code をわざと壊して実行。成果物には含めていません）

| 壊し方 | 結果 |
|---|---|
| Zzz の raycast 無効化を外す | 1 fail（**補助 test だけが検出**。original 16 件はすべて PASS してしまう） |
| 目を閉じない | 9 fail |
| Zzz を常に表示 | 5 fail |
| ラベルを `DHT EXPRESS 0 km` に戻す | `branding_phase4f3` 2 / 2 fail |

## 11. Sleep Polish coverage

unit：19 件（original 16 + 補助 3）。browser（§17）：列車 13:00 Room 2（OPEN）H sleeping・目を閉じる・Zzz 表示 & 描画、`DHT.debug.setTime` の往復、全 9 人の見た目 = schedule。

## 12. Phase 4F-1 coverage

`journeystate.test.mjs` 23 件（無変更・PASS）。指示書 §28 の境界：2026-12-25 → `PRELAUNCH_EMPTY`、2026-12-26 → `PRELAUNCH_READY`、2027-01-01 + d=1325 → `TRAIN_JOURNEY`、d=1326 → `SHIP_JOURNEY`、d=2062 → `JOURNEY_COMPLETE`、§29 の Ship button（1325 非表示 / 1326 表示）は unit・browser とも PASS。

## 13. Phase 4F-2 coverage

`hud_phase4f2.test.mjs` 7 件（PASS）。`index.html`・`css/style.css` は Phase 4F-2 と md5 一致（HUD の DOM / CSS は 1 バイトも変わっていません）。browser QA の再実行は §19。

## 14. npm test 結果

```text
$ npm test
# tests 128
# pass 128
# fail 0
```

repo の外から `node --test /…/forest-school-express/tests/*.test.mjs`、および `npm --prefix … test` でも 128 / 128 PASS しました（asset path は `import.meta.url` 基準のまま。Phase 4D の構造を維持）。test の都合で production code は変更していません。

## 15. total test count

| | 件数 |
|---|---:|
| existing（Phase 4F-2 baseline） | 107 |
| Phase 4E original（統合・無変更） | 16 |
| new（Phase 4F-3：Sleep 補助 3 + branding 2） | 5 |
| **total** | **128**（runner の実行結果） |

重複 test の整理：test 名の重複は 0 件でした。original 16 件と補助 3 件は観点が違うため、どれも削っていません。

## 16. browser branding QA

Chrome（SwiftShader）・1280×760。Phase 4F-2（before）と Phase 4F-3（after）を、アプリ自身の `goPreset` で**同じカメラ位置**に置いて比較しました（カメラ座標が before / after で一致していることを確認）。

| view | 0 km ラベル | ラベルとの重なり | HUD との重なり |
|---|---|---|---|
| 既定（`?date=2027-01-01&km=0&timeMode=day / night`、Journey Progress 展開 / 最小化） | before / after とも非表示（遠景のため距離で間引かれる。Phase 4F-2 と同じ） | — | — |
| プリセット「東京付近」（dist 150）day / night | before / after とも非表示（同上） | — | — |
| プリセット「東京都心」（dist 26）day / night | **表示** `FOREST SCHOOL EXPRESS 0 km / 東京 START` | 0 | 0 |
| 0 km 中心 dist 45 day / night × 展開 / 最小化 | **表示** | 0 | 0 |
| 0 km 中心 dist 14 day / night | **表示** | 0 | 0 |

- after の 16 view すべてで、画面上の `DHT EXPRESS` は 0、ラベル同士の実寸での重なりも 0、NaN も 0 でした
- **周辺ラベル**：東京・東京駅・東京ドーム・東京都庁・皇居・東京スカイツリーなどとの重なりはありません。ラベル層には重なり除去（declutter。推定幅 13 px/文字で判定）があり、推定幅が 222 → 352 px に増えたため、近景 2 view で優先度の低いランドマークが 1 つ入れ替わりました（例：dist 45 の昼・展開で 東京ドーム → 浅草寺・皇居、dist 14 で 六本木ヒルズ森タワー → 渋谷スクランブル交差点）。表示数は同じか ±1 で、重なりは生じていません
- **night**：暗い背景の上でも金色の文字と暗い地のパネルで読めます（`tokyo0km_night_*_after_zoom.png`）
- **Journey Progress との関係**：HUD パネル本体との重なりはありません。ただし吹き出しの notch 先端の点が、近景でラベル 1 行目の中央にかかります（§22-1。Phase 4F-2 の `DHT EXPRESS` でも同じ位置）
- **列車モデル・経路**：ラベルは 0 km 地点の上（地表 + 1.2）に出て、列車の車体・選択リングの上側にあります。Phase 4F-2 と同じ配置です（配置ロジックは未変更）
- **既定 view の 1 件の差**（夜・最小化で before にだけ「名古屋」）：この view では 0 km ラベル自体が表示されないため declutter に関与できず、遠景の fade 境界での読み込みタイミングの揺れと判断しています

## 17. Sleep Polish smoke QA

`?date=2027-01-01&km=15&timeMode=day&time=1300&debug=1` → 列車に乗車 → Room 2（`sleep_train_1300_room2_H.png`）

| 確認 | 結果 |
|---|---|
| H：schedule sleeping・Room 2 **OPEN**（`roomLocked: false`） | ✓ |
| 目を閉じる（`eyesClosed: true`・blink morph 2 mesh） | ✓ |
| Zzz：表示・実際に描画・住人 Group の子・decorative | ✓ |
| 同じ部屋の C・S（awake）：目は通常・Zzz なし | ✓ |
| `DHT.debug.setTime` 1159 → 1200 → 1600 → 1300（reload なし） | awake → sleeping → awake → sleeping、目・Zzz とも即座に追従 ✓ |
| 13:00 の 9 人全員：見た目 = schedule・Zzz が描かれるのは住人が描かれているときだけ | mismatch 0 ✓ |

## 18. Journey State regression

| URL | `DHT.journeyStatus().currentJourneyState` | Ship button |
|---|---|---|
| `?date=2026-12-25` | `PRELAUNCH_EMPTY` ✓ | 非表示 |
| `?date=2026-12-26` | `PRELAUNCH_READY` ✓ | 非表示 |
| `?date=2027-01-01&km=1325` | `TRAIN_JOURNEY` ✓ | **非表示** ✓ |
| `?date=2027-01-01&km=1326` | `SHIP_JOURNEY` ✓ | **表示** ✓ |
| `?date=2027-01-01&km=2062` | `JOURNEY_COMPLETE` ✓ | 表示 |

## 19. HUD regression

Phase 4F-2 自身の browser QA（`tests/qa_phase4f2_browser.py`）を Phase 4F-3 に対して再実行しました。

- part 2：spec の 7 URL × 展開 / 最小化 = 14 ケース（Journey Progress の dark HUD・Today compact dark・Today 数字の大きさの階層・`--hud-num-font` hook・Ship 1325 / 1326・overlap・NaN）
- part 5：PRELAUNCH_EMPTY / READY の HUD
- part 6：Train / Ship 室内 HUD（Room 2・Aft・Lounge・会話）

**failures 0・runtime errors 0**。part 1 / 3 / 4（before-after 画像・桁数・responsive）は、HUD の DOM / CSS（`index.html`・`css/style.css`）が Phase 4F-2 とバイト単位で同一なので再実行していません。

## 20. runtime smoke

`?date=2027-01-01&km=1500&timeMode=day&time=1030` で MAP → Train 室内 → Ship 室内 → MAP に戻る、の順に開きました（`smoke_*.png`）。各画面とも runtime error 0、HUD・ラベルに NaN / undefined 0。今回の browser QA 全体（branding 32 ページ・Journey 5・Sleep・perf を含む）でも pageerror / console error は 0 件でした。

## 21. performance

before（Phase 4F-2）と after を同じ条件で交互に 5 round 計測し、中央値を比較しました（SwiftShader なので絶対値ではなく A/B の比較だけ）。

| scene | frame ms（before → after） | draws / tris（静止 snapshot） |
|---|---|---|
| MAP「東京都心」km=0 day | 257.9 → 259.2（+0.5 %） | 78 / 452,463 → 77 / 452,259 |
| 列車 13:00 Room 2（H の横でカメラ固定） | 469.4 → 471.6（+0.5 %） | 60 / 276,218 → **60 / 276,218（一致）** |

MAP の 1 draw 差は今回の変更によるものではありません。同じ Phase 4F-2 同士で比べた A/A 対照でも、後から読み込んだページが同じく 1 draw 少なくなりました（78 → 77）。読み込み順による揺れです。ラベルは DOM 要素で、WebGL の draw call には関与しません。frame ms の差は A/A の揺れ（−2.5 %〜+1.9 %）の範囲内です。**意味のある性能変化はありません。**

## 22. known issues

1. **Journey Progress の notch の点が 0 km ラベルにかかる**（既存・未対応）：近景（東京都心 / dist 45 / dist 14）で、吹き出しの notch 先端の点（`.jp__notch::after`、6 px、`js/progress.js` が列車の 26 px 上に置く）が、ラベル 1 行目の中央に重なります（after では `SCHOOL` の `L` 付近、before でも `EXPRESS` の `R` 付近）。ラベルは読めますが、1 文字が部分的に隠れます。文字列の変更や 2 行表示では避けられず、直すには HUD（notch）か label 配置ロジックの変更が必要です。どちらも今回は変更禁止なので、**次のフェーズで判断してください**（案：route-start ラベルの anchor を少し上げる、または notch の点を列車の位置へ下げる）
2. **`<title>` が ZIP では `DHT EXPRESS — Stage` のまま**（§6）。お手元の修正が ZIP に入っているか確認してください
3. **CAMERA プリセット名 `DHT ROUTE 全体`**（`js/config.js`）は画面に出ます。検索語（DHT EXPRESS）の範囲外で、`DHT` は距離の単位でもあるため未変更です。変更するかどうかはご判断ください
4. **Senobi Gothic**：Phase 4F-2 のまま（font asset 無し・fallback 使用中）。今回は扱っていません。font の download・追加もしていません
5. `package.json` の description が `DHT EXPRESS（Phase 4D baseline）` のままです（PACKAGE / METADATA。指示により未変更）

## 23. 今後の freeze 推奨

- このZIP（`forest-school-express-phase4f3-baseline.zip`）を正式 baseline として freeze することを推奨します。js の変更は表示文字列 1 行だけで、Journey State・住人ロジック・HUD の変更は 0。`npm test` 128 / 128、Phase 4F-2 の browser QA も failures 0 です
- 次のフェーズの最初に `npm test` が **128** 件であることを確認してください。件数が減っていたら、test ファイルが ZIP から漏れています（今回の Phase 4E test の欠落と同じ事故の検出）
- QA の画像・ログは `phase4f3-qa-artifacts.zip` に分けています（production ZIP には含めていません）
