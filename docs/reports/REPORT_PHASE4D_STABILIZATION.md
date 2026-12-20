# REPORT — Phase 4D Stabilization / Cleanup（Phase 4C を正式 baseline として凍結）

## 判定

**PASS**（合格条件 40 項目すべて。機械可読は `docs/phase4d_validation.json`）。

- **runtime behavior の変更：なし。** production の HTML / CSS / JS・models・data・tools は、Phase 4C と byte 単位で同一（§3・§23）。
- **テスト**
  - 古い Phase 4A の browser test 3 件を、現在の正式仕様に合わせて更新した（削除はしていない）。
  - 全テスト：known expected failure 0、unexpected failure 0。
- **path issue**：テストのパスを、テストファイルの場所基準に直した（test harness だけ）。repo の外から実行しても通る。
- **パッケージ**
  - runtime baseline：`dht-express-phase4d-baseline.zip`（41.8 MiB）
  - QA archive：`phase4d-qa-artifacts.zip`（319.1 MiB）
  - Phase 4C の ZIP は 414 MiB だった。
- **正式仕様の文書**：`docs/PHASE4C_BASELINE.md`

---

## 1. Phase 4C baseline

| 項目 | 内容 |
|---|---|
| 入力 | `dht-express-phase4c-seven-walkers.zip`（Phase 4C の完成版。md5 `8a5c37a72440cffc9a8c287a41182cda`、347 MiB、981 ファイル） |
| 扱い | 唯一の baseline。展開したものを作業コピーにした。Phase 4B 以前には戻していない |
| 内容の確認 | 7 walker（C/S/H/Y/A/Sy/M）、列車 CORRIDOR 1 本、船 PORT / STARBOARD、`WALK_TUNING` 7 件、GLB の md5（§23）が Phase 4C の REPORT と一致 |

## 2. 今回の目的

Phase 4C の機能を増やさずに、今後の開発の正式 baseline として凍結する。行ったのは次の 4 つだけ。

1. 古いテストの更新
2. テストのパスの改善（harness だけ）
3. runtime と QA 証跡の分離（ZIP の整理）
4. 正式仕様の文書化

## 3. runtime behavior の変更の有無

**変更なし。**

Phase 4C の展開物と Phase 4D の作業コピーを `diff -r` で比べた。違いは次だけ。

| ファイル | 種類 |
|---|---|
| `README.md` | 先頭に 2 行の案内を追加 |
| `tests/qa_phase4a_browser.py` | テスト |
| `tests/residentmovement.test.mjs` | テスト |
| `tests/residentmovement_phase4c.test.mjs` | テスト |
| `docs/`・`package.json`・`tests/fixtures/` | 新規 |
| `qa/` | baseline から外して QA archive へ |

- `js/`・`css/`・`index.html`・`models/`・`data/`・`tools/` は、1 byte も変えていない。
- 変えていないもの：
  - schedule（TSV・生成物・resolver）
  - Lock（`roomaccess.js`）
  - Walk animation・GLB
  - route・route の座標・`WALK_TUNING`
  - placement・dialogue・Door・Warp・culling
- **runtime behavior に関わる production JS の変更は 0 件。** 説明が必要な変更はない。

## 4. 修正した古いテスト 3 件

`tests/qa_phase4a_browser.py` の part 2（同じ室内で `DHT.debug.setTime` による置き直し → 乗り換え）。

- テストの目的は維持した：schedule relocation、placement の正しさ、vehicle-aware な placement、時刻の変更。
- 期待値と数え方だけを、Phase 4C の正式仕様（A・Sy・M も walker、D は non-walker で movement zone 0 分）に合わせた。

| # | 旧 assertion（Phase 4C で失敗） | 原因 | 更新後 |
|---|---|---|---|
| 1 | `ship 0800 moves 3 vs moved ['cat','dog','rabbit','tiger']` | 「位置が変わった住人の数」と「placer が置き直した数」を比べていた。歩いている Y（07:00–10:00 は Aft を patrol）は、置き直されなくても位置が変わる | 同じ区画で patrol を**続けている** walker（前後とも `moving`・同じ zone）の歩いた分は、置き直しに数えない。walker が zone を出入りしたとき（patrol の開始・終了）は、これまでどおり数える |
| 2 | `ship 1600 moves 2 vs moved ['duck','rabbit','squirrel']` | 同上（S が 15:00–17:00 に Aft を patrol） | 同上 |
| 3 | `ship pony not on aft` | 船 08:30 の D が Aft にいると決め打ちしていた。schedule 改定後の正式仕様では、D は 08:00–11:00 Dining & Lounge、movement zone 0 分 | 期待する zone を resolver（location → zone）から取る（決め打ちしない）。Phase 4C の仕様（lounge）とも照合する。追加で 2 点確認する：D が `moving` でない（non-walker）こと、列車 08:30 の D の座標を船へ持ち越していないこと（vehicle-aware） |

**結果**

- part 2：不一致 0。
- 全ステップで「置き直した数 = 位置が変わった数（patrol を続ける walker を除く）」が**完全に一致**した（旧判定は「多い場合は許容」だった）。

  | 時刻 | 位置が変わった住人 | placer の置き直し | patrol を続けた walker |
  |---|---|---|---|
  | 船 08:00 | A・M・Sy | 3 | Y |
  | 船 16:00 | H・M | 2 | S |

- 船 08:30 の D：lounge（14.15, 2.0）、`moving` false、列車の座標とは別。

## 5. test path issue の扱い

**原因**

- `residentmovement.test.mjs` は、GLB を `inventory('models/characters/xxx.glb')` のように、実行場所（`process.cwd()`）からの相対パスで読んでいた。
- Phase 4C で追加した `residentmovement_phase4c.test.mjs` も同じで、GLB の md5・CSV の fixture を cwd 相対で読んでいた。
- repo の外から実行したときの結果（Phase 4C のまま）：`residentmovement` 1 件失敗、`residentmovement_phase4c` 3 件失敗。

**対応（test harness だけ）**

- 2 本のテストに、次の 1 行を追加した。
  ```js
  const fromRoot = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
  ```
- asset・fixture のパスを、すべて `fromRoot(...)` 経由にした。
- production code・asset のパス（`residentanimations.js` の `model`）・`characters.js`・`tools/glb_anim_inventory.mjs` は変えていない。
- `tools/build_resident_schedule.mjs` は、もとから `import.meta.url` 基準だった。

**結果**：`/tmp` から絶対パスで 6 本を実行し、77 件すべて PASS。

**補足**：`npm test`（`node --test tests/*.test.mjs`）の glob は、repo のルート相対。そのため `npm test` は repo のルートで実行する（文書に明記した）。

## 6. 全テストの結果

| 種類 | 内容 | 結果 |
|---|---|---|
| unit（`npm test`、repo のルート） | 6 本・77 件 | **77 / 77 PASS** |
| unit（repo の外、`/tmp` から絶対パス） | 同じ 77 件 | **77 / 77 PASS** |
| schedule の生成物 | `npm run check:schedule` | 一致 |
| schedule の全数 | `node tests/qa_phase2_5_schedule.mjs` | 実行 OK |
| browser smoke | `qa_phase4c_browser.py` parts 0・1・2・3 | **mismatches 0・page errors 0** |
| browser placement | `qa_phase4a_browser.py` parts 1・2・3・4 | **mismatches 0・page errors 0**（part 2 を含む） |
| browser Lock / Door / Warp | `qa_phase3_browser.py` parts 1・2・4・5 | **mismatches 0・page errors 0**（15 時刻 × 列車・船、player-inside 3、mobile 2、regression URL 4） |

unit の内訳：

| テスト | 件数 |
|---|---|
| residentschedule | 17 |
| residentplacement | 10 |
| residentmovement | 9 |
| roomaccess | 9 |
| scheduleclock | 10 |
| residentmovement_phase4c | 22 |

- **known expected failure = 0、unexpected failure = 0。**
- 削除・skip したテストはない。件数は Phase 4C と同じ（55 + 22 = 77）。

## 7. ZIP が肥大した原因

Phase 4C の ZIP の中身を分類した。対象は 2 回目の 347 MiB 版（最初の 414 MiB 版との差は、Phase 4C の screenshot の PNG 81 MiB を JPEG 14 MiB にしたことだけ）。

| 部分 | 容量 |
|---|---|
| **`qa/`（QA の証跡）** | **307.7 MiB（全体の 82 %）** |
| ├ 内訳：PNG screenshot | 284.7 MiB |
| ├ 内訳：JPEG | 21.4 MiB |
| └ 内訳：JSON・CSV・txt・md | 1.6 MiB |
| `models/`（runtime の GLB） | 60.0 MiB |
| `data/` | 3.7 MiB |
| `js/` | 2.1 MiB |
| その他（README・tests・tools・css） | 0.8 MiB |

**`qa/` の内訳**

| フォルダー | 容量 |
|---|---|
| phase4b | 77 MiB |
| phase4c | 77 MiB（最初の ZIP では 144 MiB） |
| phase4a | 62 MiB |
| phase3 | 30 MiB |
| schedule_revision | 19 MiB |
| phase2_5 | 13 MiB |
| phase2 | 15 MiB |
| phase1 | 11 MiB |
| v4 | 8 MiB |

- **原因**：Phase 1 以降の browser QA の screenshot（PNG）を、毎回 repo の `qa/` に保存し、そのまま ZIP に入れてきたこと。
  - Phase 4C で、regression の再実行分の PNG（`regression_phase3/`・`regression_phase4a/` 62 MiB）と、probe・visual QA の PNG（81 MiB）が加わった。
  - その結果、400 MiB を超えた。
- **重複**：同じ内容の画像が 12 組（4.9 MiB）。例：`qa/phase3/hologram_*.png` が `qa/phase4a/phase3_regression/` と `qa/phase4c/regression_phase3/` にもある。regression の度に同じ画像を保存していた。
- **混入していなかったもの**
  - Blender のファイル（`.blend`）
  - retarget の作業ファイル
  - 一時的な repo のコピー
  - 中間の変換ファイル
  - `node_modules`
  - debug 用の export
- **混入していたもの**
  - Python の `tests/__pycache__/`（Phase 4C の作業コピーでは ZIP 前に削除していた。今回も除外）
- runtime に必要なもの（models・data・js）は 66 MiB で、問題ではなかった。

## 8. runtime / QA archive の分離内容

| | `dht-express-phase4d-baseline.zip` | `phase4d-qa-artifacts.zip` |
|---|---|---|
| 目的 | DHT EXPRESS を動かす・開発する | 証跡（あとから見返す） |
| 中身 | `index.html`・`css/`・`js/`・`models/`（GLB 11 本、無変更）・`data/`・`tools/`（generator・build）・`tests/`（unit・browser QA スクリプト・fixtures）・`docs/`・`package.json`・`README.md`・REPORT 一式・`changed_files_*.txt` | `qa/` 一式（Phase 1〜4C の screenshot・frame montage・browser log・性能 log・結果 JSON）と `qa/phase4d/`（今回の smoke・regression の出力） |
| 除外 | `qa/`・`__pycache__`・一時ファイル | runtime のファイル |

**移したもの**

| 移す前 | 移した後 | 理由 |
|---|---|---|
| `qa/schedule_revision/lock_intervals_after_revision.csv`<br>`qa/schedule_revision/movement_occupancy_by_minute.csv` | `tests/fixtures/schedule_revision/`（同じ内容、md5 一致） | Phase 4C の新テストが読む fixture。QA archive にも元の場所のまま残る |
| `qa/phase4c/{phase4c_validation,walker_tuning,route_assignment}.json` | `docs/phase4c/`（コピー） | 正式仕様の機械可読データ。QA archive にも残る |

**QA archive の使い方**

- repo のルートで展開すると、`qa/` が元の場所に戻る。過去の REPORT が参照する `qa/...` のパスが、そのまま開ける。
- generator（`npm run build:animations` → `qa/phase4b/animation_inventory.json`）や QA スクリプトを実行すると、baseline に `qa/` ができることがある。これは作業出力なので、baseline の ZIP には入れない（`docs/PHASE4C_BASELINE.md` §14）。

**runtime に必要な asset は 1 つも外していない**

- 確認方法：baseline の ZIP を展開した場所を配信して、smoke test を実行した（§24）。
- GLB は再 export・再 encode せず、そのまま入れた（§23）。

## 9. baseline ZIP のサイズ

`dht-express-phase4d-baseline.zip`：**41.8 MiB**（393 ファイル、展開後 69 MiB）。

- Phase 4C の 347 MiB（最初の ZIP は 414 MiB）から、約 88 %（347 → 41.8 MiB） 減った。
- 中身の大部分は runtime の GLB（60 MiB）。GLB は圧縮済みのため、ZIP ではほとんど小さくならない。

## 10. QA ZIP のサイズ

`phase4d-qa-artifacts.zip`：**319.1 MiB**（700 ファイル）。

- Phase 1〜4C の `qa/` と、Phase 4D の出力を含む。
- 400 MiB の upload 上限より小さい。
- Phase 1〜4C の PNG は、圧縮・解像度変更をしていない（証跡のまま）。
- Phase 4D で新しく出力した画像 92 枚（82 MiB）だけは、JPEG（品質 88、14 MiB）で保存した。
- archive の案内：`qa/README_QA_ARCHIVE.md`。

## 11. 追加した documentation

| ファイル | 内容 |
|---|---|
| `docs/PHASE4C_BASELINE.md` | 正式仕様の 1 枚：住人と ID・7 walker・non-walker（D / リンさん、D の将来メモ）・GLB の md5・movement の共通の挙動・Train / Ship の route と時間割・同時 pair・`WALK_TUNING`・schedule の制約と source of truth・Lock ルール・生成と `--check`・debug 機能・テストの実行方法・QA baseline・performance baseline・パッケージの分け方・known issues |
| `docs/phase4c/route_assignment.json`・`walker_tuning.json`・`phase4c_validation.json` | Phase 4C の機械可読の仕様と検証結果 |
| `docs/phase4c/performance_baseline.json` | 次回以降の性能比較の基準（§21） |
| `docs/phase4d_validation.json` | 本 Phase の 40 条件と根拠 |
| `package.json` | `npm test` などの 1 コマンド化（依存は 0） |
| `README.md` | 先頭に、正式仕様・テスト・QA archive への案内（2 行） |

**`package.json` の補足**

- `"type": "module"` を明記した。
  - `package.json` を置くと、Node が `.js` の module の種類を推測する警告（`MODULE_TYPELESS_PACKAGE_JSON`）を出す。これを防ぐため。
  - repo の `.js` はすべて ES module で、`require` / `module.exports` の使用は 0。
- ブラウザの読み込みには影響しない（`package.json` は静的配信で参照されない）。

## 12. 7 walkers の正式仕様

```text
C / S / H / Y / A / Sy / M
```

- 7 匹とも、GLB に実在する `Walk` clip（ループ・in-place）・`WALK_TUNING`・route の割り当てを持つ。
- missing movement configuration = 0。
- 詳細：`docs/PHASE4C_BASELINE.md` §1–2。

## 13. D non-walker

- D：walk clip なし・route なし・`WALK_TUNING` なし。列車 Corridor・船 Aft の schedule は 0 分（08:00–11:00 は Dining & Lounge）。
- リンさんも non-walker（clip なし）。
- 将来メモ：D の Horse Walk は、3D の観光地・屋外ステージ用として別フェーズの候補。車内では non-walker。今回は実装していない。

## 14. Train route の仕様

```text
Train Corridor：maximum simultaneous walker = 1、shared route = 1（CORRIDOR）
```

- waypoint：(-5.80, 3.47) → (-3.72, 3.47) → (0.60, 3.47) → (4.92, 3.47) → (8.00, 3.47)
- 一直線の ping-pong、長さ 13.80 m。
- 7 匹が時間で共有する。時間割は文書 §3。

## 15. Ship 2 route の仕様

```text
Aft Observation Deck：maximum simultaneous walkers = 2
```

| route | 住人 | waypoint（x, z） |
|---|---|---|
| PORT（+Z） | A・S・C・Sy | P1 (18.90, 8.74) ⇄ P2 (16.90, 8.74) ⇄ P3 (16.90, 5.44) ⇄ P4 (18.60, 5.44) |
| STARBOARD（-Z） | M・Y・H | S1 (18.90, -0.60) ⇄ S2 (16.90, -0.60) ⇄ S3 (16.90, 2.70) ⇄ S4 (18.60, 2.70) |

- 完全非交差：path・曲がり角・端点・折り返しを共有しない。最短 2.74 m。
- 同時に歩く組は、**A + M**（05:00–07:00、120 分）と **S + M**（16:00–17:00、60 分）だけ。

## 16. WALK_TUNING

| 住人 | timeScale | movement speed [m/s] | stance [m/s] |
|---|---|---|---|
| C | 1.2 | 0.202 | 0.1686 |
| S | 1.2 | 0.134 | 0.112 |
| H | 1.2 | 0.121 | 0.1008 |
| Y | 1.2 | 0.213 | 0.178 |
| A | 1.2 | 0.157 | 0.131 |
| Sy | 1.2 | 0.187 | 0.156 |
| M | 1.2 | 0.104 | 0.0863 |

- speed = stance × timeScale。値は Phase 4C の実データ（`js/interior/residentmovement.js`）のまま。
- Phase 4D の smoke でも、runtime の stance の再計測は同じ値だった（C 0.1686・H 0.1008・A 0.1319・Sy 0.1556・M 0.0863）。

## 17. schedule の制約

```text
Train Corridor <= 1
Ship Aft Observation Deck <= 2
```

- source of truth：`data/residents/dht_express_resident_schedule_{train,ship}_with_dynamic_lock.tsv`
- 生成物：`js/interior/data/residentschedule.js`
- その他の制約：gap 0・overlap 0、各場所は最大 4 人。
- 分ごとの正解表：`tests/fixtures/schedule_revision/movement_occupancy_by_minute.csv`

## 18. Lock ルール

```text
A room is locked iff the room contains at least one resident AND all residents currently in that room are sleeping.
```

- empty room = OPEN
- one awake resident = OPEN
- daytime nap may cause LOCK（列車 Room3 08:00–12:00 など）
- 生成スクリプトは Lock を**検証**する（計算はしない）。
- 文書 §8–9 に記載した。

## 19. debug 機能

| 機能 | 内容 |
|---|---|
| `?debug=1` | SCHEDULE DEBUG パネルと `DHT.debug.*` を有効にする |
| `?time=HHMM` | schedule clock を固定 |
| `?timeMode=morning｜day｜evening｜night` | 見た目の時間帯だけを固定 |
| `?km=…&prev=…` | 旅の進捗の上書き |
| `?touch=0/1` | タッチ UI / PC UI を強制 |
| `?off=cull,chars,animals,rin` | 切り分け用 |
| `DHT.debug.setTime('HHMM')` | 実行中に schedule clock を変える（reload 不要） |
| `DHT.debug.placementMarkers(true/false)` | 置き場所の印・route を表示 |

- **schedule clock と見た目の timeMode は独立**している。
- 文書 §10 に記載した。

## 20. テストの実行方法

```sh
npm test                    # repo のルートで。6 本・77 件（依存なし、Node 22）
npm run check:schedule      # 生成物が TSV と一致するか
python3 -m http.server 8765 # 別の端末で。その後：
python3 tests/qa_phase4c_browser.py http://127.0.0.1:8765/ <outDir> parts=0,1,2,3
python3 tests/qa_phase4a_browser.py http://127.0.0.1:8765/ <outDir> parts=1,2,3,4
python3 tests/qa_phase3_browser.py  http://127.0.0.1:8765/ <outDir> parts=1,2,4,5
```

- 既存の 1 コマンド化はなかった。`package.json` の scripts で追加した（新しい依存パッケージは 0）。
- browser QA には Python の Playwright と Chrome が要る。

## 21. performance baseline

**Phase 4C の基準**（`docs/phase4c/performance_baseline.json`、文書 §13）

- headless Chrome + SwiftShader、6 s の平均。
- 絶対値は GPU 環境と比べられない。同じ環境での比較に使う。

| 場所・時刻 | walker | FPS | draw calls | triangles | movement update [ms/frame] | 1 walker あたり [ms] |
|---|---|---|---|---|---|---|
| train 05:30 | S | 1.66 | 69 | 337,829 | 0.0030 | 0.0030 |
| train 10:30 | M | 1.62 | 69 | 334,980 | 0.0021 | 0.0021 |
| train 11:30 | C | 1.70 | 68 | 323,744 | 0.0019 | 0.0019 |
| train 20:30 | H | 1.73 | 68 | 311,689 | 0.0017 | 0.0017 |
| ship 05:30 | A+M | 3.32 | 51 | 227,361 | 0.0038 | 0.0019 |
| ship 16:30 | S+M | 3.34 | 32 | 155,302 | 0.0047 | 0.0024 |
| ship 10:30 | C | 3.22 | 33 | 222,148 | 0.0020 | 0.0020 |
| ship 20:30 | H | 3.47 | 29 | 61,235 | 0.0017 | 0.0017 |

**Phase 4D での再測定**（runtime は無変更。同じスクリプトで確認）

| 場所・時刻 | FPS 4C → 4D | draw calls 4C → 4D | triangles 4C → 4D | movement update [ms/frame] 4C → 4D | 1 walker あたり 4C → 4D |
|---|---|---|---|---|---|
| train 0530 | 1.66 → 1.72 | 69 → 68 | 337,829 → 336,802 | 0.00295 → 0.0062 | 0.00295 → 0.0062 |
| train 1030 | 1.62 → 1.65 | 69 → 69 | 334,980 → 335,686 | 0.00205 → 0.0022 | 0.00205 → 0.0022 |
| train 1130 | 1.7 → 1.71 | 68 → 68 | 323,744 → 323,744 | 0.0019 → 0.0021 | 0.0019 → 0.0021 |
| train 2030 | 1.73 → 1.68 | 68 → 68 | 311,689 → 311,689 | 0.0017 → 0.0022 | 0.0017 → 0.0022 |
| ship 0530 | 3.32 → 3.26 | 51 → 51 | 227,361 → 227,361 | 0.00375 → 0.0031 | 0.00187 → 0.00155 |
| ship 1630 | 3.34 → 3.32 | 32 → 32 | 155,302 → 155,302 | 0.0047 → 0.0038 | 0.00235 → 0.0019 |
| ship 1030 | 3.22 → 3.25 | 33 → 33 | 222,148 → 222,148 | 0.002 → 0.00335 | 0.002 → 0.00335 |
| ship 2030 | 3.47 → 3.51 | 29 → 29 | 61,235 → 61,235 | 0.0017 → 0.00285 | 0.0017 → 0.00285 |

- 測定元：baseline の ZIP を展開して配信したもの（`qa/phase4d/baseline_zip_smoke/`）。
- FPS の差は ±0.07 以内。ship の draw calls・triangles は同一。
- 列車の draw calls・triangles の ±1・±1,000 程度の差は、測る瞬間の walker の位置で、見えるかどうかの境目にある小物が入るかどうかによる。Phase 4B と 4C の間でも同じ揺れがあった。
- movement update は μs の単位で揺れる（0.002〜0.006 ms）。
- runtime は無変更なので、**performance regression はない**。

## 22. known issues

1. **Train の西端の折り返し**
   - 内側の壁との余裕は約 3〜4 cm。現在の 7 匹では collision 0。
   - より大きい住人を加える場合は、z ≈ 3.55 への route の調整が候補。
2. **Ship の静止 placement と route の開始位置**
   - C・S・A・H・M の静止 placement（ベンチ）と、割り当てた舷の route の開始位置が、約 3.4〜4.4 m 離れている。
   - schedule の境目で別の location から配置されるので、歩行中の teleport ではない。**現状仕様として許容。**
3. **Ship の曲がり角**：90° の角で、向きを変えながら減速する（向きの差は最大約 70°）。
4. **Y**：接地 ±2.5 cm、前足の滑り（中央値 0.045 m/s）。Phase 4B からの既知値。
5. **A・Sy・M**：Walk 中は尾・耳が rest。歩様は Y の斜め順の四足歩行。
6. **unit test の glob**：`npm test` は repo のルートで実行する。個々のテストファイルは、どこから実行しても通る。
7. **QA スクリプトの出力**：QA スクリプト・generator は、指定した場所（既定は `qa/...`）へ書き出す。baseline に `qa/` ができても、ZIP に含めない運用。

## 23. asset hash の確認

| GLB | md5 | Phase 4C の完成版 | Phase 4C の入力（添付の Walk asset） |
|---|---|---|---|
| baby_tiger.glb | `25ab47d7675dd5a1fd6a3ade5115e68d` | 同一 | `baby_tiger_walk.glb` と同一 |
| hachiware_cat.glb | `c8cdc21faf0c9594c7649f93b1ba0224` | 同一 | `hachiware_cat_walk.glb` と同一 |
| rabbit.glb | `399b82b3c4b3ffa8786a90d3ddd64f3d` | 同一 | `rabbit_walk.glb` と同一 |
| dog.glb | `f55d93b60865bd0d7efc95d9d9fc3d1d` | 同一 | （Phase 4B から無変更） |
| squirrel.glb | `4aef79fadd5101d26e169c976d773b2c` | 同一 | 同上 |
| monkey.glb | `f6f78abaef8540b4bdabf19d2901bc8d` | 同一 | 同上 |
| duck.glb | `3949686d175ffd3eba010869ab72a923` | 同一 | 同上 |
| kouma.glb | `a7c91888698879dfc7cb9f979d37a68e` | 同一 | 同上 |
| rin.glb | `4b32ff38c39c2b82e071670989e4406f` | 同一 | 同上 |
| forest-school-train.glb | `37d3ba70b14b4414277573498fde1918` | 同一 | 同上 |
| forest-school-ship.glb | `08cb8767b4bc32bbdf891fbca425ee2d` | 同一 | 同上 |

- baseline の ZIP の中の GLB も、ZIP を作った後に展開して同じ md5 であることを確認した。
- 単体テスト（`residentmovement_phase4c` の 1 件目）も、主要 7 つの GLB の md5 を確認している。

**production のファイル**

- 対象：`js/`・`css/`・`index.html`・`data/`・`tools/`
- Phase 4C と `diff -r` で差分 0。
- schedule の TSV 2 本・生成物・resolver・`roomaccess.js`・`residentplacement.js` は、Phase 4B の schedule 改定版からも md5 が同一（`residentmovement_phase4c` の 21・22 件目）。

## 24. browser smoke test

`tests/qa_phase4c_browser.py` parts 0・1・2・3（`times=1130,2030,1030,0530,1630,2230`）。

- 対象：作業コピー（baseline の ZIP と同じ中身）。加えて、**baseline の ZIP を展開した場所**を配信して、parts 0・1（列車 11:30 C・05:30 S、船 05:30 A+M）と性能を測り、不一致 0 だった（runtime に必要な asset が欠けていないことの確認）。
- 各 probe で行ったこと：
  - Phase 4A の評価・movement status
  - 実時間 12 秒
  - 実際の update 経路で数往復（列車 620 s・船 520 s）

| 指定の代表点 | walker（route） | 折り返し | 衝突・床・teleport・NaN | 体の最小の隙間 | 中心線またぎ | 結果 |
|---|---|---|---|---|---|---|
| Train 11:30 | C（CORRIDOR） | 9 | 0 | — | — | PASS |
| Train 20:30 | H（CORRIDOR） | 5 | 0 | — | — | PASS |
| Train 10:30 | M（CORRIDOR） | 4 | 0 | — | — | PASS |
| Ship 05:30 | A（PORT）+ M（STARBOARD） | 11 / 7 | 0 | **2.33 m** | 0 | PASS |
| Ship 16:30 | S（PORT）+ M（STARBOARD） | 10 / 7 | 0 | **2.35 m** | 0 | PASS |
| Ship 22:30 | Sy（PORT） | 14 | 0 | — | — | PASS |

**同じ実行で確認したこと**

- 追加の probe（列車 05:30 S・16:30 M・22:30 Sy、船 10:30 C・20:30 H）
- part 0：9 人の GLB の読み込み・clip の一致・7 walker の設定
- part 2：
  - schedule transition 20（境目）
  - `debug.setTime` 22
  - vehicle switch 4
  - culling（列車 S、船 S+M。movement・animation とも停止して再開）
- part 3：歩いている 7 匹との会話 14（dialogue が schedule と一致、anchor が追従）

すべて**不一致 0・page error 0**（`qa/phase4d/smoke/`、QA archive）。

**foot slip（中央値）**：Phase 4C と同じ値。

| C | S | H | A | Sy | M |
|---|---|---|---|---|---|
| 0.0004 | 0.0013 | 0.0003 | 0.0017 | 0.0021 | 0.0004 |

## 25. final regression

| 項目 | 方法 | 結果 |
|---|---|---|
| all unit tests | `npm test`（77） | PASS |
| schedule validation | `residentmovement_phase4c` の 22 件目（25,920 resident-minute・gap 0・overlap 0・定員超過 0・Lock mismatch 0・Lock 区間・occupancy の CSV と全分一致）、`npm run check:schedule` | PASS |
| movement validation | unit 22 件（7 walker・D・route・pair・非交差・transition・switch・culling）、browser smoke | PASS |
| placement validation | `residentplacement` 10 件、`qa_phase4a_browser.py` parts 1・2・3・4（24 件・runtime・interaction・mobile） | PASS（不一致 0） |
| Lock | `roomaccess` 9 件、Lock 区間、`qa_phase3_browser.py` | PASS（不一致 0） |
| Door | `qa_phase3_browser.py`（扉の blocking・player-inside） | PASS（不一致 0） |
| Warp | `qa_phase3_browser.py`（warp menu の disabled・mobile） | PASS（不一致 0） |
| culling | `qa_phase4c_browser.py` part 2（movement zone）、`qa_phase3_browser.py`（個室）、`qa_phase4a_browser.py` part 1（Lock 中の住人の非表示） | PASS（不一致 0） |
| runtime browser smoke | §24 | PASS |

## 26. 変更ファイル一覧

**modified**

| ファイル | 内容 | runtime への影響 |
|---|---|---|
| `tests/qa_phase4a_browser.py` | part 2 の古い期待値 3 件を現在の仕様へ（§4） | なし（テスト） |
| `tests/residentmovement.test.mjs` | GLB のパスをテストファイル基準に（§5） | なし（テスト） |
| `tests/residentmovement_phase4c.test.mjs` | GLB・fixture のパスをテストファイル基準に。fixture を `tests/fixtures/` から読む（§5・§8） | なし（テスト） |
| `README.md` | 先頭に案内 2 行 | なし（文書） |

**added**

| ファイル | 内容 |
|---|---|
| `docs/PHASE4C_BASELINE.md` | 正式仕様 |
| `docs/phase4c/route_assignment.json`・`walker_tuning.json`・`phase4c_validation.json` | `qa/phase4c/` からのコピー |
| `docs/phase4c/performance_baseline.json` | 性能の基準 |
| `docs/phase4d_validation.json` | 本 Phase の検証 |
| `tests/fixtures/schedule_revision/lock_intervals_after_revision.csv`・`movement_occupancy_by_minute.csv` | `qa/schedule_revision/` からのコピー |
| `package.json` | scripts のみ、依存 0 |
| `REPORT_PHASE4D_STABILIZATION.md`・`changed_files_phase4d.txt` | 本書・変更一覧 |

**removed（baseline の ZIP から）→ moved（QA archive へ）**

| 対象 | 内容 |
|---|---|
| `qa/`（runtime 外の証跡、Phase 1〜4C の 599 ファイル、307.7 MiB） | `phase4d-qa-artifacts.zip` へ。同じ相対パス。削除ではなく分離 |
| `tests/__pycache__/` | Python の一時ファイル。どちらにも入れない |

**production JS の変更**：0 件。

## 27. 次フェーズへの推奨

1. **QA の出力先を repo の外に固定する**：QA スクリプトの出力の既定を、repo の外または `.gitignore` された場所にする。baseline と QA archive の分離を自動で保てる。
2. **regression の screenshot を減らす**：前回と同じ画像は保存しない（hash を比べる）か、JPEG にする。regression の度に同じ PNG が増えていた。
3. **Train CORRIDOR の z ≈ 3.55 への調整**：より大きい住人を加える前に、別フェーズとして行い、QA をやり直す。
4. **Ship の静止 placement を、割り当てた舷の近くへ**：placement の改定として承認を取ってから。
5. **GPU 実機での性能の基準**：今の基準は SwiftShader の値。実機の基準を `docs/phase4c/performance_baseline.json` に並べて残す。
6. **新機能は、この baseline（`dht-express-phase4d-baseline.zip`）から始める**：`docs/PHASE4C_BASELINE.md` を先に読み、変える場合は文書・テスト・fixture を一緒に更新する。
