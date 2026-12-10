# REPORT — Journey Progress Snapshot Mode（3 つ目の表示状態）

baseline：添付の `forest-school-express-main.zip`（Phase D）。展開直後に `npm test` を実行し、全件 PASS を確認してから実装しました。

## 1. テスト件数

| | 件数 | 結果 |
|---|---|---|
| baseline test count | **282** | 282 pass / 0 fail |
| final test count | **297**（+15） | 297 pass / 0 fail |

既存テストの削除・弱体化はしていません。既存の「差分は Phase ○ の分だけ」を確かめる 4 つの freeze test は、過去の Phase と同じ方法で更新しました。Snapshot の行（`【Snapshot】` 印、`【Snapshot:begin】`〜`【Snapshot:end】`）を戻してから、**元の md5 と同じ値**で照合しています。比較値は 1 つも変えていません。

| test | 変更内容 |
|---|---|
| `kyoto_rivers_phase4f4.test.mjs` | 新規の `js/snapshotframing.js` を除外し、`css/style.css`・`index.html` は Snapshot の行を戻してからハッシュ化（68 ファイル・`289619a4…` のまま） |
| `seasonal_decor_phaseC.test.mjs` | `main.js` に `revertSnapshot` を追加で適用（`6beac5c3…` のまま） |
| `seasonal_slots_phaseB.test.mjs` | 同上（`1a47cff2…` のまま） |
| `seasonal_year_phaseD.test.mjs` | `main.js` は Snapshot の行を戻してから `c9b0a3e0…` と照合 |

`tests/fixtures/snapshot/revert.mjs` で戻した `main.js`・`progress.js`・`style.css`・`index.html` は、baseline と**バイト単位で同一**です（新規テストで md5 照合）。既存の行は 1 行も書き換えていません。

## 2. 変更したファイル

**production**
- `index.html`：吹き出しのヘッダーに Snapshot ボタン（⛶）、`#dht-snapshot`（Snapshot Information Pane）を追加
- `css/style.css`：`.jp__snap`（ボタン）、`.snap*`（ペイン）、Snapshot 中の overlay 非表示
- `js/progress.js`：`JP_VIEW_MODES`・`nextJourneyViewMode`・`viewMode`・`setSnapshot`・ペインへの値の反映（`_snapSet`）・`snapshotValues()`
- `js/main.js`：Snapshot 時の framing、VEHICLE VIEW への切替、乗車の抑止、Esc、`?snapshot=1`、`DHT.debug.snapshotMode`、`DHT.snapshotStatus()`
- `js/snapshotframing.js`（新規）：layout の判定と、screen-space centering（`setViewOffset`）

**tests / docs**
- 新規：`tests/snapshot_mode.test.mjs`（15 件）、`tests/qa_snapshot_browser.py`、`tests/fixtures/snapshot/revert.mjs`
- 更新：上記 freeze test 4 件、`README.md`（1 段落）、本 REPORT、`changed_files_snapshot.txt`

## 3. 既存 2 モードへの影響

- **Minimized**：変更なし。`setMinimized`・localStorage のキー・compact today もそのままです。Browser QA の全 6 ケースで、戻った後に `MINIMIZED → BUBBLE` を確認しました。
- **Bubble**：ヘッダーの最小化ボタンの左に、同じ形・大きさのアイコンボタン（⛶）が 1 つ増えただけです。位置決め（`anchor()`）、ノッチ、再生、電光掲示板は無変更です。
- Snapshot から戻ると Bubble に戻り、吹き出しは次のフレームで車両の位置へ直接置き直されます。最小化の状態は変えません。

## 4. Snapshot Mode state 設計

既存の `minimized` フラグはそのままにし、`snapshot` フラグを 1 つ足しました。state machine の書き換えはしていません。

```text
viewMode = snapshot ? SNAPSHOT : (minimized ? MINIMIZED : BUBBLE)

BUBBLE    --⛶-->        SNAPSHOT
SNAPSHOT  --↩ / Esc-->  BUBBLE
BUBBLE    --−-->        MINIMIZED   （既存）
MINIMIZED --展開-->      BUBBLE      （既存）
```

- 遷移表は純関数 `nextJourneyViewMode(current, action)` です。MINIMIZED → SNAPSHOT、SNAPSHOT → MINIMIZED の直接遷移はありません。
- Snapshot は保存しません。再読み込みすると BUBBLE で開きます。
- 乗車ダイアログ・車内に入るときは、Snapshot を閉じて通常の投影へ戻します（安全側）。Snapshot 中は列車・船のクリックで乗車ダイアログを出しません。

## 5. PC layout（横長）

- 右 50%：Snapshot Information Pane（`left: 50%; right: 0; top: 0; bottom: 0`）。右端・上下端までつながった専用ペインで、浮いたカードではありません。
- 左 50%：既存の 3D MAP / scenery と列車・船。
- 背景は吹き出しと同じ `--hud-dark-bg-strong`（濃紺・alpha 0.95）、境界は `--hud-dark-border` と、景観側の縁に 3px の gold line（`--hud-accent-line`）です。

## 6. mobile layout（縦長）

- 上 50%：Snapshot Information Pane（`bottom: 50%`）。下端に gold line を引き、上はノッチ等の safe-area を padding で避けます。
- 下 50%：景観と列車・船。

## 7. ボタンの記号

| ボタン | 画面上の表示 | aria-label / title |
|---|---|---|
| Snapshot へ（吹き出しのヘッダー） | **⛶**（四隅のフレーム。SVG） | 「スナップショットモード」/「スナップショットモード（Snapshot mode）」 |
| Bubble へ戻る（ペイン上部左） | **↩**（戻る矢印。SVG・gold の枠） | 「吹き出しモードへ戻る」/「吹き出しモードへ戻る（Back）」 |

既存の HUD のボタン（最小化・再生・mode）がすべて inline SVG のアイコンなので、同じ方式にしました。画面上の文字は 0（`innerText === ''`）で、テストと Browser QA の両方で確認しています。

## 8. 表示値の data source（新しい計算はなし）

| 項目 | source |
|---|---|
| cumulative distance | 吹き出しの Today（`.dht-hud__today b`）に書くのと**同じ文字列**。`setProgress` のあとの `this._last.today` と、`setTodayLive` のあとの `this._last.today`（再生中は `todayCounterKm`、終了後は今日の km） |
| station | 電光掲示板と同じ `guide.board(km)` の `announce`・`target`（1 回の `setLive` で `board()` は 1 回だけ呼ぶ） |
| location | 同じ `guide.board(km)` の `place` |

値は同じメソッドの中で、同じタイミングに書きます。アニメーション中に Snapshot へ入っても、ペインと吹き出しは同じフレームで同じ値です（テスト：100 → 110 の途中の 5 点、Browser QA：`values == bubble` を全ケースで確認）。distance animation 自体は無変更です。

## 9. Train / Ship centering

方法は Train・Ship 共通で、**screen-space の投影オフセット**（`THREE.PerspectiveCamera.setViewOffset`）です。

1. Snapshot に入るとき、MAP / EXPLORE VIEW なら既存の VEHICLE VIEW（追跡カメラ）へ切り替えます。戻ると元のモードに戻します。
2. 毎フレーム、ずらす前の投影で追跡対象（`vehicles.followTarget()`：列車・乗換・船）の画面座標を求めます。
3. その点が景観ペインの中央（PC：`(W/4, 0.56H)`、mobile：`(W/2, H/2 + 0.56·H/2)`）に来るだけ、描画の窓をずらします（画面の ±50% まで）。入るとき・出るときは滑らかにずらし、完全に戻ったら `clearViewOffset` して以後は何もしません。

変えていないもの：journey distance、route 上の位置、車両の world 座標、MAP 上の位置、カメラの位置・向き。projection の scale（`elements[0]`・`[5]`）も変わらないので、車両の札の大きさは同じです。ラベル・札・乗車の当たり判定は `camera.project` を使うので、描画とずれません。

## 10. responsive breakpoint

新しい px breakpoint は作らず、既存 CSS がすでに使っている `@media (orientation: portrait)` を再利用しました。JS 側も `matchMedia('(orientation: portrait)')` で同じ判定をします（`height >= width` → 上下分割）。

- 横向きタブレット（1024×768）：左右分割（PC 方式）
- 縦向きタブレット（768×1024）：上下分割（mobile 方式）
- 横向きスマホ（844×390）：左右分割

文字の大きさはペインの大きさ（container query units：`cqw` / `cqh`）で決まります。画面幅ごとの個別調整は要りません。

## 11. UI overlays（Snapshot 中だけの変更）

Snapshot 中だけ `visibility: hidden` にしたもの（戻ると元どおり）：
- Journey Progress の吹き出し（ペインが代わりに表示）
- 左上の mode アイコン（`.panel--top`）、CAMERA、CONTROLS：mobile ではペインの重要情報に重なり、PC では SNS 画像の景観側に UI が写り込むため

変えていないもの：
- 景観の操作（ドラッグで追跡の向き、ホイールで距離）
- 地名ラベル・列車の札：ペインの下に回り、alpha 0.95 越しにかすかに透けます
- `?debug=1` の SCHEDULE DEBUG・数値パネル

追加の操作：Esc で Bubble へ戻ります。Snapshot 中は乗車しません。

## 12. Browser QA（headless Chrome・SwiftShader）

`python3 -I tests/qa_snapshot_browser.py <url> <out> before=<baseline_url>` の結果は **failures 0** です。全データは `snapshot_qa_results.json`、スクリーンショットは QA ZIP に入れています。

**Mode flow**（Bubble → ⛶ → Snapshot → ↩ → Bubble → 最小化 → 展開）

| case | viewport | layout | Pane | 車両の screen X | 景観ペイン中央 | 差 |
|---|---|---|---|---|---|---|
| Train PC | 1440×900 | side | x 720–1440 × y 0–900 | 360.0 | 360 | 0.01 px |
| Ship PC | 1440×900 | side | 同上 | 360.0 | 360 | 0.00 px |
| Train mobile | 390×844 | stack | y 0–422 | 195.0（y 658） | 195 | 0.01 px |
| Ship mobile | 390×844 | stack | 同上 | 195.0（y 658） | 195 | 0.00 px |
| Train tablet 横 | 1024×768 | side | x 512–1024 | 256.0 | 256 | 0.01 px |
| Ship tablet 縦 | 768×1024 | stack | y 0–512 | 384.0（y 799） | 384 | 0.00 px |

いずれも「画面全体の中央」（PC 720 px）ではなく、景観ペインの中央にあります。

文字の大きさ（PC / mobile、px）：
- 累積距離：165 / 94（吹き出しの Today は 64 / 40）
- 駅：47 / 28
- 現在地：32 / 20

全ケースで「累積距離 > 駅 > 現在地」でした。

**複数距離**（PC・mobile、`?snapshot=1`）：5 / 110 / 999 / 1,325 / 1,500 / 2,062 km。すべてペイン内に収まり、吹き出しと同じ値でした。車両の中央からのずれは最大 14.9 px（PC 999 km。追跡カメラの追従中。許容 5% = 36 px 以内）です。

**長い駅名・現在地**：「鹿児島中央駅・鹿児島新港（マルエーフェリー乗り場）」と 40 字の現在地を入れても、PC・mobile とも折り返してペイン内に収まり、横の overflow はありませんでした。

**Time mode**：morning / day / evening / night のすべてで、`tod.mode`・太陽・半球光（色・強さ）・fog・背景色が Bubble と Snapshot で同一でした（lighting 無変更）。

**Journey state**：

| state | Snapshot の表示 |
|---|---|
| TRAIN_JOURNEY | 110 / ただ今 三島駅 / 三島付近 |
| SHIP_JOURNEY | 1,500 / 次は 名瀬港 / 屋久島沖 |
| JOURNEY_COMPLETE | 2,062 / ただ今 那覇港 / 那覇 |
| PRELAUNCH_EMPTY | 0 / ただ今 東京駅 / 東京駅 |

PRELAUNCH_EMPTY では、既存仕様どおり吹き出しが表示されているので、Snapshot にも入れます。

## 13. Runtime QA

全ケースで以下はすべて 0 でした：console error、page error、missing resource（同一オリジンの 4xx / requestfailed）、NaN、Infinity（ペインの全テキストを検査）。

## 14. Performance

canvas / renderer は 1 つのままです（`document.querySelectorAll('canvas').length === 1`、`new THREE.WebGLRenderer` は 1 か所）。Snapshot は同じ scene・renderer・camera を使います。

4 秒間の平均です。frame time は SwiftShader（CPU 描画）の値なので、実機より大きく、ばらつきも大きくなります。

| | baseline Bubble | Bubble | Snapshot |
|---|---|---|---|
| PC Train draw calls / tris | 93 / 509k | 97 / 509k | 113 / 493k |
| PC Ship | 52 / 196k | 52 / 196k | 53 / 199k |
| mobile Train | 57 / 402k | 61 / 403k | 87 / 415k |
| mobile Ship | 36 / 144k | 36 / 144k | 36 / 136k |
| frame ms（median、PC Train） | 788 | 685 | 631 |

- Bubble は baseline と同等です（差は LOD とタイル読み込みのタイミングによる揺れ）。
- Snapshot では draw calls が、列車の市街地で **+16（PC）/ +26（mobile）** 増えます。投影をずらすと、景観の窓が元の画面の外側（PC は右、mobile は手前）まで広がり、frustum culling を通る都市チャンク・地形タイルが変わるためです。triangles はほぼ同じ（±4%）、海上（船）では差はほぼありません。
- frame time に Snapshot による悪化は見られませんでした（測定の揺れの範囲内）。
- 投影の計算は、Snapshot 中だけ 1 フレームに `updateProjectionMatrix` 2 回と `project` 1 回です。Snapshot でないときは 0 です。

## 15. Regression

- `npm test` 297 / 297 PASS（既存 282 件を含む）
- 変更していないもの：journey / distance 計算、route、MAP geography、scenery、seasonal decorations、resident schedule、dialogue、audio、Room Lock、New Year mode、meal props、smoke、camera controls、timeMode
  - production の差分は上記 5 ファイルだけで、戻すと baseline と同一です
  - そのほかの JS に `【Snapshot】` の印はありません（テストで確認）
- X API、screenshot export、share、download は追加していません

## 16. 確認方法

- 吹き出しの ⛶ → Snapshot、↩ または Esc → 吹き出し
- `?snapshot=1`：起動時に Snapshot（吹き出しが最小化されていないとき）
- `?debug=1` で `DHT.debug.snapshotMode(true | false)`
- `DHT.snapshotStatus()`：viewMode・layout・ずらし量・ペインと吹き出しの値・描画上の車両の画面位置
