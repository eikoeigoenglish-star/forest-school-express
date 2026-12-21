# REPORT — Phase 4F-2 HUD / Branding Unification

MAP・Train・Ship の HUD を、FOREST SCHOOL EXPRESS の 1 つのデザイン言語（MAP = dark variant、車内・船内 = light variant）にそろえ、今日の距離の数字を主役にしました。
**変更したのは CSS と index.html（文字 1 か所・theme 用の class / data 属性・コメント）だけ**で、JavaScript は 1 行も変えていません（`js/` 全ファイルの md5 が Phase 4F-1 と一致）。

> **Senobi Gothic available: NO** — **FONT ASSET REQUIRED**（§11–12）

---

## 1. baseline

直前に完成した Phase 4F-1 の作業ツリー（`forest-school-express-phase4f1-journey-state`）。Phase 4E / 4D には戻っていません。
unit test は Phase 4F-1 の 100 件（77 既存 + 23 件 Phase 4F-1）。Phase 4E の 16 件が添付 ZIP に無い件は、ご指示どおり今回は扱っていません（別 cleanup）。

## 2. 変更ファイル一覧

| ファイル | 変更 |
|---|---|
| `css/style.css` | HUD design token（§6）を追加。v15 の青白いアクリルの Journey Progress 節（約 270 行）を MAP dark HUD 版に置き換え。左上・左下・車内 HUD の角丸・縁・影・ラベルを token へ。`.brand__mark` の規則を削除。会話の吹き出しを 12px 上げた（§17） |
| `index.html` | 左上の `<span class="brand__mark">DHT EXPRESS</span>` を削除。`aria-label="DHT EXPRESS 表示モード"` → `"表示モード"`、「← MAPへ戻る」の tooltip `DHT EXPRESS のマップへ戻る` → `マップへ戻る`。theme の目印（`hud-dark` / `hud-light` class、`data-hud-theme`）を追加 |
| `tests/hud_phase4f2.test.mjs` | 新規：静的な DOM / CSS テスト 7 件 |
| `tests/qa_phase4f2_browser.py` | 新規：実ブラウザの visual QA |
| `tools/build_phase4f2_validation.mjs` / `docs/phase4f2_validation.json` | 新規：machine-readable validation |
| `REPORT_PHASE4F2_HUD_UNIFICATION.md` / `changed_files_phase4f2.txt` | 本レポート・変更一覧 |

**変更なし**：`js/` 全部（journeystate.js・journeyresidents.js・progress.js・ui.js・main.js・vehicles.js・boarding.js・interior/* …）、schedule TSV・生成データ・GLB・data/*。

JS を変えずに済んだ理由：today 数字・Yesterday・案内・再生ボタンなどはすべて既存の DOM の class で選べ、値の更新（`ProgressHud.setProgress / setLive`）は既存の要素の `textContent` を書き換えるだけだったため。

## 3. visual design 方針

- **1 つのデザインシステム・2 つの variant**
  - dark variant（MAP）：濃い slate-navy の面 + クリーム / 白の文字 + warm amber の accent。左上 mode HUD・左下 CONTROLS（既存）が基準。
  - light variant（Train / Ship）：アイボリーの面 + 深緑の文字 + 真鍮の縁。車内の現在地プレート（既存）が基準。
- **共通の意匠**：角丸の段階（9 / 12 / 16 / pill）、縁は 1px、影は柔らかい 1 層、ラベルは等幅の大文字・字間 0.16em、文字のボタンは pill、選択中は warm accent（MAP = amber の塗り、車内 = 真鍮）。
- **青白いアクリルの廃止**：ガラス・cyan glow・シアンのリム・板の厚みの多重影・屈折光・パース（rotateY / skewY）・ネオンの電光掲示板をやめ、「読みやすい HUD panel」にしました。
- 配置（左上 mode・左下 controls・右上 compact today・乗り物の上の吹き出し）、情報の内容と、新しいアニメーションを足さないことは従来どおりです。

## 4. MAP dark HUD palette（既存 CSS から抽出）

| token | 値 | 抽出元 |
|---|---|---|
| `--hud-dark-bg` | `rgba(12, 22, 36, 0.58)` | 既存 `--hud`（左上・左下 HUD） |
| `--hud-dark-bg-strong` | `rgba(12, 22, 36, 0.95)` | 同じ色を濃く（Journey Progress / compact today。3D MAP が透けすぎない） |
| `--hud-dark-border` | `rgba(255, 255, 255, 0.1)` | 既存 `--panel-line` |
| `--hud-text` | `#eef3f8` | 既存 `--ink` |
| `--hud-text-soft` | `#cfd9e4` | `--ink` と `--ink-dim` の中間（Yesterday の数字・km） |
| `--hud-muted` | `#9fb0c2` | 既存 `--ink-dim` |
| `--hud-accent` / `--hud-accent-ink` | `#ffc24a` / `#1b1405` | 既存 `--accent` / `--accent-ink`（左上の選択中） |
| `--hud-hover` | `rgba(255, 255, 255, 0.08)` | 既存 `.mode:hover` |
| `--hud-danger` | `#ff9b8a` | 既存 `.loading.is-error` |

実 CSS の左上・左下 HUD は dark brown / charcoal ではなく**濃い slate-navy**だったため、新しい色を作らずにその値を再利用しました。

## 5. Train / Ship light HUD との共通ルール

| 共通化した項目 | MAP（dark） | Train / Ship（light） |
|---|---|---|
| 大きな panel の角丸 | Journey Progress `--hud-radius-lg` 16px | 現在地プレート・会話・メニュー 16px（メニューは 14 → 16） |
| 小さな panel の角丸 | 左上 mode・CAMERA・CONTROLS・compact today 12px（fold は 9 → 12） | 操作説明 12px（pill → 12） |
| 縁 | 1px `--hud-dark-border` | 1px `--hud-light-border`（真鍮。プレートにも追加） |
| 影 | `--hud-shadow`（柔らかい 1 層。MAP の panel にも追加） | `--hud-shadow-light`（既存のまま token 化） |
| ラベル | `--hud-caps`：CAMERA / CONTROLS / JOURNEY PROGRESS / YESTERDAY / TODAY / 今日 | 同じ `--hud-caps`：FOREST SCHOOL EXPRESS（プレートの小さな行） |
| 文字のボタン | 再生ボタン：pill + amber の縁 | MAPへ戻る：pill + 真鍮の縁 |
| アイコンボタン | `--hud-radius-sm` 9px（mode・最小化） | — |
| 選択中 | amber の塗り（mode） | 現在地の深緑の点（メニュー）。どちらも既存のまま |
| 操作説明 | 左下 CONTROLS（dark） | 右下の操作説明を **MAP と同じ dark variant**（同じ地・縁・kbd）に |
| 強調の光 | ネオンなし | 「E：話しかける」・タッチの「話す」の黄緑ネオンの光 → warm accent の縁 |

Train と Ship は同じ HUD（`#room1-hud`）を共有しているため、角丸・アイコン（34px）・▾・現在地ラベル・余白は元からそろっていました（QA §18 で確認）。

## 6. CSS design tokens

`css/style.css` の先頭に追加しました。既存の `--panel` / `--ink` / `--accent` / `--fs-*` は残し、`--hud` は `var(--hud-dark-bg)` にしたので、既存の規則もそのまま同じ token を使います。

```
形   --hud-radius-sm 9px / --hud-radius 12px / --hud-radius-lg 16px / --hud-radius-pill 999px / --hud-border-width 1px
影   --hud-shadow / --hud-shadow-light
文字 --hud-caps（700 10px/1.2 mono）/ --hud-caps-track 0.16em
dark  --hud-dark-bg / --hud-dark-bg-strong / --hud-dark-border / --hud-inset-bg / --hud-hover / --hud-text / --hud-text-soft / --hud-muted /
      --hud-accent / --hud-accent-ink / --hud-accent-line / --hud-danger
light --hud-light-bg / --hud-light-border / --hud-forest / --hud-forest-ink / --hud-brass
数字 --hud-num-font（せのびゴシックの hook）/ --hud-num-weight 800 / --hud-num-size 64px / --hud-mini-num-size 42px
```

大規模な refactor はしていません。既存のセレクタ構造はそのままで、値を token に置き換えただけです（v15 の Journey Progress 節だけは丸ごと置き換え）。

## 7. DHT EXPRESS 削除

- 左上 mode HUD の `DHT EXPRESS` を削除しました。`.panel--top` は flex なので、文字の分の幅がそのまま詰まります（実測：HUD 幅 194px → 122px。Ship 表示時は 232px → 160px）。mode アイコン（列車・船・地図・目）と機能はそのままです。
- 合わせて、画面に出る文字列（`aria-label` の読み上げと「← MAPへ戻る」の tooltip）からも外しました。
- historical REPORT・内部の TSV 名・JS のコメント・`package.json` は変えていません。
- HUD 以外で画面に残っている `DHT EXPRESS` は §22 に記載しています（MAP の経路ラベル「DHT EXPRESS 0 km」、ブラウザのタブ名）。

## 8. Journey Progress redesign

- 面：`--hud-dark-bg-strong`（不透明度 0.95）+ 1px の縁 + 柔らかい 1 層の影 + 角丸 16px。`backdrop-filter`・リム・多重影・屈折光・パースは廃止しました。
- 見出し：`JOURNEY PROGRESS`（caps ラベル、muted）+ 最小化（ghost のアイコンボタン）。
- 距離：`YESTERDAY 0 km → TODAY 15 km`。矢印（amber）の「から」の意味は維持しています。Today は右寄せで主役です（§10）。
- 案内（次は / まもなく / ただ今・現在地）：黒緑の地の黄緑ネオン・ドットグリッド・走査線・グロー・縦の区切り棒をやめ、同じ palette の inset 面にしました。
  - 文字はクリーム、駅・港名は amber、「次は」「現在地：」は muted です。
  - 列車 / 船アイコン、「まもなく」の既存の軽い点滅、長い名前の縮小は維持しています。
- 再生ボタン：青い glow のボタン → pill + amber の縁（hover で amber の塗り）。`data-act="replay"` と handler は同じです。
- 吹き出しのノッチ：同じ dark の面の三角 + 先端に amber の小さな点（乗り物を指す）。位置・角度は従来どおり `anchor()` が書く `--nx / --na / --nl` です。
- 面積：実測で幅 315 → 332px（+17px）、高さ 248 → 259px（+11px）。数字は約 2 倍ですが、Yesterday・案内・ボタンを詰めたので、面積の増え方は約 +10% に収まっています。情報の量は同じです。

## 9. Today compact HUD redesign（右上の「今日 15 km」）

- Journey Progress を最小化したときの右上の表示（`.jp__mini`。中央と同じ `#dht-progress` の中にある）です。
- 中央と同じ dark の面（`--hud-dark-bg-strong`・縁・影・角丸 12px）。`今日` は caps ラベル（muted）、数字は同じ `--hud-num-font`、`km` はその下の段、再展開ボタンは ghost のアイコンボタンにしました。
- 中央と右上で、同じ面・同じ数字の扱い・同じラベルです。

## 10. Today number hierarchy

| 要素 | 変更前（v15） | 変更後 | 倍率 |
|---|---|---|---|
| Today の数字（中央） | 34px / 800 | **64px** / 800 / line-height 0.9 / letter-spacing −0.035em | **約 1.9 倍** |
| Today の数字（右上 compact） | 21px | **42px** | **2.0 倍** |
| `km`（Today） | 15px | 15px（数字の約 1/4）。右上は 13px | — |
| Yesterday の数字 | 27px | **20px**（従属） | 0.74 倍 |
| TODAY / YESTERDAY / 今日 ラベル | 12.5px | 10px caps（muted。TODAY だけ amber） | — |
| 次は / 現在地 | 18px（ネオン） | 16px（クリーム、駅名は amber） | — |

- `transform: scale` は使っていません（computed `transform: none` を QA で確認）。`font-size`・`line-height`・`letter-spacing` だけで、字形はそのままです。
- 数字は `font-variant-numeric: tabular-nums`。値は既存の `fmt()`（`toLocaleString('ja-JP')`）のままで、1,000 以上は桁区切りが入ります。
- 小画面では数字を v15 の小画面の値（25 / 22 / 23px）の約 2 倍にしています：≤760px 48px、≤400px 40px、低い横向き 44px。compact は 34 / 30 / 30px。

## 11. Senobi Gothic availability

```
Senobi Gothic available: NO
```

- repository 内にフォントファイル（.woff / .woff2 / .ttf / .otf）は 1 つもありません。
- 既存のフォント読み込み（`@font-face`・Google Fonts などの web font・`<link rel="stylesheet">`）もありません。CSS は OS フォントの stack（`--font`：Hiragino / Noto Sans JP / Yu Gothic UI / Meiryo）だけです。
- 作業環境の OS にも「せのびゴシック / Senobi Gothic」は入っていません（`fc-list`）。
- ご指示どおり、インターネットからの download・別フォントの代用はしていません。
- **FONT ASSET REQUIRED**

## 12. font implementation

- **font hook**：`--hud-num-font: "Senobi Gothic", "せのびゴシック", "Avenir Next", "Segoe UI", "Helvetica Neue", var(--font);`
  - Today の数字（中央）と compact today の数字の 2 か所だけがこの hook を使います。
- **現在の fallback**：`"Avenir Next"`（macOS / iOS）→ `"Segoe UI"`（Windows）→ `"Helvetica Neue"` → `--font`（Hiragino / Noto Sans JP …）。v15 の Journey Progress と同じ数字のフォントで、端末に「Senobi Gothic」という名前のフォントがインストールされていればそれが使われます。
- **正式に適用する方法**：`css/style.css` 先頭の `FONT ASSET REQUIRED` のコメントにある `@font-face` を使います。
  1. 正規に入手したせのびゴシックのフォントファイル（web 用なら `.woff2`。数字に使う太さ：Bold 以上を推奨。ライセンス上 web 埋め込みが可能なもの）を `fonts/SenobiGothic-Bold.woff2` に置く。
  2. コメントを外す（`font-family: "Senobi Gothic"` = hook の先頭と同じ名前）。
  3. 他の変更は不要です。数字の大きさは字幅で変わるので、4 桁（`2,062`）で `jp__dist` に収まるかだけ `tests/qa_phase4f2_browser.py parts=3` で確認してください。
- 次に添付していただきたいもの：
  - フォントファイル（実際の family 名・weight が分かるもの）
  - web 埋め込み可否が分かるライセンス文
  - 太さの希望（Regular / Bold など）
- 今回は `@font-face` を有効にしていません（存在しない URL を読むと 404 が出るため）。

## 13. responsive QA

| viewport | Journey Progress（km=15 / 1325） | compact today | CAMERA / CONTROLS を開いた状態 |
|---|---|---|---|
| 1280×760（desktop） | 332px・数字 64px・はみ出し 0・重なり 0 | 数字 42px・重なり 0 | 重なり 0 |
| 1024×700（狭い desktop） | 同上 | 同上 | 重なり 0 |
| 820×1000（tablet 相当） | 同上 | 同上 | 重なり 0 |
| 700×900（≤760px の小画面） | 276px・数字 48px・はみ出し 0 | 数字 34px | 重なり 0 |

- 数字の桁（1 / 15 / 99 / 100 / 999 / 1,000 / 1,325 / 1,326 / 2,062）は `DHT.debug.setJourney` で実行中に変えて確認しました。
- 中央・compact とも、はみ出し・折り返し・clipping・他の HUD との重なりは 0 です（数字の幅は最大 178px、panel は 332px）。
- 吹き出しが 3D の乗り物の上に出る位置の計算（`anchor()`）は変えていないので、左上・CAMERA・CONTROLS を避ける既存の処理がそのまま働きます。

## 14. morning / day / evening / night QA

`?date=2027-01-01&km=15&timeMode=morning|day|evening|night` の 4 つで撮影し、DOM も検査しました。

- 面は不透明度 0.95 なので、昼の明るい空・夕方・夜景のどれでも文字のコントラストは同じです（`rgb(12,22,36)` の面に対して、クリーム `#eef3f8` 16.3:1、soft `#cfd9e4` 12.7:1、muted `#9fb0c2` 8.2:1、amber `#ffc24a` 11.3:1。いずれも WCAG AA 4.5:1 以上）。
- 左上の選択中（amber の塗り + 暗い文字）は 4 つとも一目で分かります。
- disabled（Ship が使えない状態）は表示しない仕様（Phase 4F-1）なので、薄い disabled 表示はありません。
- 画像：`map_{morning,day,evening,night}.png`（＋ `_compact`）。

## 15. Journey State 別 QA

| state | URL | mode ボタン | Today |
|---|---|---|---|
| PRELAUNCH_EMPTY | `date=2026-12-25&km=15` | 列車・地図・目（Ship なし） | 0 km |
| PRELAUNCH_READY | `date=2026-12-26&km=15` | 同上 | 0 km |
| TRAIN_JOURNEY | `date=2027-01-01&km=15` / `km=1325` | 同上 | 15 / 1,325 |
| SHIP_JOURNEY | `km=1326` | 列車・**船**・地図・目 | 1,326 |
| JOURNEY_COMPLETE | `km=2062` | 列車・船・地図・目 | 2,062 |

Phase 4F-1 の機能 QA（`tests/qa_phase4f1_browser.py`：9 URL・transition・vehicle switch・fallback）を 4F-2 のツリーで再実行し、**failures 0・runtime error 0** でした（住人の有無・Walk・sleeping・Zzz・Lock・景色の静止・effective distance・Ship の可否が Phase 4F-1 と同じ）。

## 16. Ship visibility regression

- `km=1325`：Ship ボタン `hidden`・`display: none`・**幅 0**（空白なし。HUD 幅 122px）
- `km=1326`：Ship ボタン表示（HUD 幅 160px）・追跡対象 = 船（選択中の amber）
- 実行中の切り替え（`DHT.debug.setJourney({ km: 1325 })` → `1326`）でも同じでした。
- `.mode[hidden] { display: none; }`（Phase 4F-1）はそのままです。

## 17. Train visual QA

TRAIN_JOURNEY（`km=300`・10:30）の Room 2 で、Cさんとの会話を開いた状態を変更前・変更後で撮影しました（`interior_train_room2_talk_{before,after}.png`）。

- 左上のプレート：アイボリー + 深緑 + 明朝の部屋名はそのまま（ブランド表現を維持）。真鍮の 1px の縁を足し、`FOREST SCHOOL EXPRESS` の行を MAP と同じ caps ラベルにしました。
- 会話：アイボリー・真鍮の縁・深緑の名前 chip・角丸 16px。
- 右下の操作説明：MAP の CONTROLS と同じ dark variant（角丸 12px・kbd）。
- 修正：会話の吹き出しの下端が、右下の操作説明（1280px では 2 行）と 10px 重なっていました（v12 からの既存の重なり）。操作説明が濃い面になって目立つため、吹き出しを `bottom: 64px → 76px` にしました（タッチ端末は別の位置のまま）。変更後は重なり 0（4px の隙間）です。

## 18. Ship visual QA

SHIP_JOURNEY（`km=1500`・10:30）で、Aft Observation Deck（屋外・明るい海と木の甲板）と Dining & Lounge を撮影しました。

- 明るい背景でも、アイボリーのプレート（不透明度 0.94 + 縁 + 影）と dark の操作説明の両方が読めます。
- 船のアイコン・`FOREST SCHOOL EXPRESS · SHIP`・▾・角丸・余白は列車と同じです（同じ `#room1-hud`。アイコンは 34px）。
- 会話（甲板を歩いている Cさん）も表示されます。
- MAP → 船内 → MAP に戻った後も、MAP HUD の検査をすべて通過しました。

## 19. performance

| | 変更前（v15） | 変更後 |
|---|---|---|
| Journey Progress の `backdrop-filter` | `blur(14px) saturate(1.35) brightness(1.06)` | **なし** |
| compact today の `backdrop-filter` | `blur(12px) saturate(1.3)` | **なし** |
| Journey Progress の box-shadow | 14 層 + `::before` / `::after` の重ね + ノッチの drop-shadow 2 つ + 屈折光の blur | **1 層** |
| text-shadow（ネオン・浮き出し） | 4 規則（掲示板の発光・数字の浮き出しなど） | 0 |
| CSS 全体の `box-shadow` 宣言 | 35 | 23 |
| CSS 全体の `backdrop-filter` 宣言 | 11 | 6（左上・左下の既存 `blur(8px)` と debug 枠） |
| 新しいアニメーション | — | なし（「まもなく」の既存の点滅・hover の transition だけ） |

変更前は、乗り物を追う吹き出しが毎フレーム動いていて、その下を 14px の backdrop blur で毎フレーム再合成していました。変更後はこれがなくなり、軽くなる方向の変更です。JS の処理は同じです。

## 20. tests

- `npm test`：**107 / 107 PASS**
  - Phase 4F-1 までの 100 件はそのまま PASS
  - 新規 `tests/hud_phase4f2.test.mjs` 7 件：旧 branding が無いこと、theme の hook、token の値、アクリルの廃止、today 数字（font hook・64 / 42px・scale なし・km < 数字）、Ship の hidden 規則、車内 HUD の token
- 実ブラウザ（headless Chrome・SwiftShader）：`tests/qa_phase4f2_browser.py` の parts 1–6 で **failures 0・runtime error 0・NaN 0**

| part | 内容 | 件数 |
|---|---|---|
| 1 | before / after（day・night × 展開・compact） | 8 枚 |
| 2 | 指定の 6 URL + morning（展開・compact）：DHT EXPRESS なし・dark theme・backdrop なし・font hook・transform なし・大きさの階層・はみ出し / 重なりなし・Ship の表示・選択中・表示する数字 = km | 14 |
| 3 | 桁：1 / 15 / 99 / 100 / 999 / 1,000 / 1,325 / 1,326 / 2,062 を `DHT.debug.setJourney` で動的に更新（展開・compact） | 18 |
| 4 | responsive：4 viewport × 展開・compact × km 15 / 1325（CAMERA・CONTROLS を開いた状態も） | 16 |
| 5 | PRELAUNCH_EMPTY / READY | 2 |
| 6 | 列車 Room 2・船 Aft Observation Deck・船 Dining & Lounge → MAP に戻った後 | 4 |

- Phase 4F-1 の機能 QA（`tests/qa_phase4f1_browser.py` parts 1–3）を 4F-2 のツリーで再実行：**failures 0・runtime error 0**
- 機械可読の結果は `docs/phase4f2_validation.json`（dht_brand_text_present: false・journey_progress_theme: dark・today_number_font・today_number_scale 1.88 / 2.0・ship_hidden_at_1325: true・ship_visible_at_1326: true・journey_state_regression・unit_tests 107/107・runtime_errors 0）

## 21. before / after screenshots

同じ camera（起動時の VEHICLE VIEW = 列車の追跡）、同じ `?date=2027-01-01&km=15&timeMode=day|night`、1280×760 で撮影しました。`phase4f2-qa-artifacts.zip` に入っています。

- `compare_day_expanded_{before,after}.png`：中央 Journey Progress + 左上 mode HUD（before は「DHT EXPRESS」あり）
- `compare_day_compact_{before,after}.png`：右上 compact today + 左上 mode HUD
- `compare_night_expanded_{before,after}.png` / `compare_night_compact_{before,after}.png`
- `interior_train_room2_talk_{before,after}.png`：車内

その他の QA 画像：
- `map_{day,evening,night,morning,boundary_train,boundary_ship,completed}[_compact].png`
- `map_PRELAUNCH_*.png`
- `digits_*.png`
- `responsive_*.png`
- `interior_*.png`
- `map_after_interior.png`

※ before と after では、地形・都市の読み込みの進み具合（LOD）が撮影の瞬間で少し違うことがあります。HUD の比較には影響しません。

## 22. known issues

1. **FONT ASSET REQUIRED**：せのびゴシックは未同梱で、数字は fallback（Avenir Next / Segoe UI / Helvetica Neue / Hiragino…）です（§11–12）。フォントの字幅によっては 4 桁の幅が変わるので、適用後に parts=3 で確認してください。
2. **HUD 以外の「DHT EXPRESS」**（今回の対象外として残しています。変える場合は別途ご指示ください）：
   - MAP の経路ラベル「DHT EXPRESS 0 km / 東京 START」（`js/journey.js`。3D の東京駅の上に出る地図ラベル。今回 JS は変えない方針）
   - ブラウザのタブ名 `<title>DHT EXPRESS — Stage</title>` と `<meta name="description">`
3. 吹き出しのパース（rotateY / skewY の軽い傾き）は「アクリル板」の表現の一部としてやめ、平らな panel にしました。JS は `--ry` などを今も書きますが、使っていません（影響なし）。
4. 車内の「E：話しかける」の表示とタッチの「話す」ボタンは、黄緑のネオンの光をやめ、共通の warm accent の縁にしました（深緑の地はそのまま）。
5. 中央の Journey Progress は、実測で幅 +17px（315 → 332）、高さ +11px（248 → 259）大きくなっています。情報の量は同じです。
6. Phase 4E の unit test 16 件が無い件（Phase 4F-1 REPORT §1）は今回扱っていません（別 cleanup）。
