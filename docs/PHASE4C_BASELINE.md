# DHT EXPRESS — 正式 baseline の仕様（Phase 4C の挙動を凍結した Phase 4D baseline）

この文書は、車内の住人（resident）の schedule・Room Lock・配置・歩行について、**今の正式仕様**をまとめたものです。今後の開発者・AI は、ここに書かれた状態を正解として扱ってください。

- runtime の挙動：Phase 4C（`REPORT_PHASE4C_SEVEN_WALKERS.md`）のまま。Phase 4D では挙動を変えず、テスト・文書・パッケージだけを整理しました（`REPORT_PHASE4D_STABILIZATION.md`）。
- 数値の正本：コードと生成物。この文書の数値はそれを書き写したものです。食い違ったら、コードとテストが正です。
- 機械可読：
  - `docs/phase4c/route_assignment.json`
  - `docs/phase4c/walker_tuning.json`
  - `docs/phase4c/phase4c_validation.json`
  - `docs/phase4c/performance_baseline.json`

---

## 1. 住人と ID

| 表示 | 内部 ID | GLB | 車内で歩くか |
|---|---|---|---|
| Cさん 🐵 | `monkey` | `models/characters/monkey.glb` | **歩く** |
| Sさん 🐿️ | `squirrel` | `models/characters/squirrel.glb` | **歩く** |
| Hさん 🦆 | `duck` | `models/characters/duck.glb` | **歩く** |
| Yさん 🐶 | `dog` | `models/characters/dog.glb` | **歩く** |
| Aさん 🐱 | `cat` | `models/characters/hachiware_cat.glb` | **歩く** |
| Syさん 🐯 | `tiger` | `models/characters/baby_tiger.glb` | **歩く** |
| Mさん 🐰 | `rabbit` | `models/characters/rabbit.glb` | **歩く** |
| Dさん 🐴 | `pony` | `models/characters/kouma.glb` | 歩かない |
| リンさん | `rin` | `models/characters/rin.glb` | 歩かない |

### Walk resident（7）

```text
C / S / H / Y / A / Sy / M
```

- 7 匹とも、GLB に実在する `Walk` clip（ループ・in-place）を持っている。
- 7 匹とも、`WALK_TUNING`（速さ）と `ROUTE_ASSIGNMENT`（経路）がある。
- 定義：`js/interior/residentmovement.js` の `WALKING_RESIDENTS`。

### Non-walker（2）

```text
D / Rin
```

- **D**
  - `kouma.glb` に walk clip がない。
  - route・`WALK_TUNING` もない。
  - schedule 上、列車 Corridor・船 Aft Observation Deck にいる時間は **0 分**。08:00–11:00 は Dining & Lounge で資格の勉強をしている。
- **リンさん**：AnimationClip がない（骨を回した姿勢）。route・`WALK_TUNING` もない。
- **将来メモ**：D の Horse Walk は、3D の観光地（屋外ステージ）用に作る可能性がある。車内（vehicle interior）では non-walker のまま。

### Walk asset

- A・Sy・M の Walk は、Y（`dog.glb`）の Walk から作った完成 asset。M の後脚は M 専用。
- GLB を再 export・再 encode しない。

| GLB | md5 |
|---|---|
| `baby_tiger.glb` | `25ab47d7675dd5a1fd6a3ade5115e68d` |
| `hachiware_cat.glb` | `c8cdc21faf0c9594c7649f93b1ba0224` |
| `rabbit.glb` | `399b82b3c4b3ffa8786a90d3ddd64f3d` |
| `dog.glb` | `f55d93b60865bd0d7efc95d9d9fc3d1d` |
| `squirrel.glb` | `4aef79fadd5101d26e169c976d773b2c` |
| `monkey.glb` | `f6f78abaef8540b4bdabf19d2901bc8d` |
| `duck.glb` | `3949686d175ffd3eba010869ab72a923` |

- md5 は `tests/residentmovement_phase4c.test.mjs` が確認している。
- clip の棚卸しは `node tools/emit_resident_animations.mjs` → `js/interior/data/residentanimations.js`（生成物。手で編集しない）。

## 2. movement zone と歩き方（共通）

| 乗り物 | movement zone（schedule location） | 同時に歩く最大 | 経路 |
|---|---|---|---|
| 列車 | `Corridor` | **1** | 1 本（`CORRIDOR`）を時間で共有 |
| 船 | `Aft Observation Deck` | **2** | 2 本（`PORT` / `STARBOARD`）。完全に交差しない |

**流れ**

1. schedule（resolver）が location を決める。
2. Phase 4A の ResidentPlacer が、その location に置く。
3. movement zone なら、`ResidentMover` が割り当てた route を **ping-pong**（端で向きを変えて戻る）で歩かせる。

**歩き方の細部**

- 歩き始めの位置：Phase 4A の静止 placement を route へ投影した点（決定論的、乱数なし）。
- 曲がり角：向きを変えながら減速する（速さ × cos(向きの差)）。端では、その場で向きを変える。teleport はしない。
- 速さ：描画の dt で進む。`?time=` で schedule の時刻を固定していても歩き続ける。
- 見えない区画（culling 中）の walker は、movement も animation も止まる。進み具合は保存され、見えると続きから進む。
- 動かすのは住人の Group（placement root）だけ。骨は書き換えない。mixer の update は `RoomCharacter.update` の 1 か所だけ。
- 話しかける位置（interaction target）は、毎フレーム model に追従する。7 匹の walker には体の当たり判定（collider）がない（既存の設計。collider があるのは、床に立つ人と伏せる D だけ）。
- route の guard
  - 1 本の route を同時に歩くのは 1 匹だけ。
  - 交代の分（例：列車 10:59 → 11:00 の M → C）は、全員を置き終えた後（`_onResidentsPlaced` → `mover.afterPlaced()`）に判定し直す。
  - 承認済みの schedule では、この guard が住人を最後まで静止させることはない。

## 3. Train movement 仕様

```text
Train Corridor
maximum simultaneous walker = 1
shared route = 1（CORRIDOR）
```

| waypoint | x | z |
|---|---|---|
| C1（西端） | -5.80 | 3.47 |
| C2 | -3.72 | 3.47 |
| C3 | 0.60 | 3.47 |
| C4 | 4.92 | 3.47 |
| C5（東端） | 8.00 | 3.47 |

- 床 y = 0。一直線で、長さ 13.80 m。
- 端点は C1・C5（View Room へ抜ける通路の手前、ラウンジの扉の手前）。
- 7 匹（C・S・H・Y・A・Sy・M）がこの 1 本を時間で共有する。lane を分けない。
- 中心線から当たり判定までの距離：
  - 個室の扉：0.27 m
  - 内側の壁：0.37 m（C1）
  - 外側の壁：0.73 m

**Corridor の時間割（1440 分すべてで 1 匹以下）**

| 時間帯 | walker | 時間帯 | walker |
|---|---|---|---|
| 02:00–04:00 | Sy | 11:00–12:00 | C |
| 05:00–06:00 | S | 15:00–16:00 | S |
| 06:00–07:00 | A | 16:00–17:00 | M |
| 07:00–10:00 | Y | 17:00–18:00 | A |
| 10:00–11:00 | M | 20:00–21:00 | H |
| | | 22:00–24:00 | Sy |

## 4. Ship movement 仕様

```text
Aft Observation Deck
maximum simultaneous walkers = 2
```

- 船首は -X。したがって **PORT（左舷）= +Z 側**、**STARBOARD（右舷）= -Z 側**（ベンチ `bench-p` / `bench-s` と同じ）。
- 2 本は、甲板の中心線 z 4.07 をはさんだ鏡像の U 字。

| route | 住人 | waypoint（x, z） | 長さ |
|---|---|---|---|
| **PORT** | **A・S・C・Sy** | P1 (18.90, 8.74) ⇄ P2 (16.90, 8.74) ⇄ P3 (16.90, 5.44) ⇄ P4 (18.60, 5.44) | 7.00 m |
| **STARBOARD** | **M・Y・H** | S1 (18.90, -0.60) ⇄ S2 (16.90, -0.60) ⇄ S3 (16.90, 2.70) ⇄ S4 (18.60, 2.70) | 7.00 m |

- **完全非交差**：path・曲がり角・端点・折り返しの場所を共有しない。2 本の最短距離は 2.74 m。
- 必要な間隔（同時に歩く 2 匹の体の半径の和 + 0.30 m）は、A+M で 0.97 m、S+M で 0.94 m。
- 中心線から当たり判定までの距離：
  - 係船柱：0.82 m
  - ベンチ：0.85 m
  - 手すり：0.88 m
  - 旗竿：0.89 m
  - 船尾の手すり：1.03 m

**Aft の時間割**

| 時間帯 | walker（route） |
|---|---|
| 02:00–04:00 | Sy（PORT） |
| 05:00–07:00 | **A（PORT）+ M（STARBOARD）** |
| 07:00–10:00 | Y（STARBOARD） |
| 10:00–11:00 | C（PORT） |
| 15:00–16:00 | S（PORT） |
| 16:00–17:00 | **S（PORT）+ M（STARBOARD）** |
| 17:00–18:00 | A（PORT） |
| 20:00–21:00 | H（STARBOARD） |
| 22:00–24:00 | Sy（PORT） |

## 5. 同時 walker の組

schedule 上、同時に歩くのは船の 2 組だけです。どちらも PORT / STARBOARD に分かれます。

| 組 | 時間 | 分 |
|---|---|---|
| **A + M** | 05:00–07:00 | 120 |
| **S + M** | 16:00–17:00 | 60 |

- それ以外の組は 0。
- 列車で同時に歩く組は 0。
- 同じ route を 2 匹が同時に使う分は 0（列車・船とも）。

## 6. WALK_TUNING（正式値）

`js/interior/residentmovement.js` の `WALK_TUNING`。

- **speed = stance × timeScale**
- stance：timeScale 1 で、接地している足が体に対して後ろへ動く速さ。runtime の scale で測る。

| 住人 | timeScale | stance [m/s] | movement speed [m/s] | Walk の長さ | 出典 |
|---|---|---|---|---|---|
| C | 1.2 | 0.1686 | **0.202** | 1.000 s | Phase 4C 実測（二足。Toes の接地 75 %） |
| S | 1.2 | 0.112 | **0.134** | 0.600 s | Phase 4B |
| H | 1.2 | 0.1008 | **0.121** | 0.700 s | Phase 4C 実測（二足。Toes の接地 84 %） |
| Y | 1.2 | 0.178 | **0.213** | 1.067 s | Phase 4B（前後の足の平均） |
| A | 1.2 | 0.131 | **0.157** | 1.067 s | REPORT_A_WALK_RETARGET |
| Sy | 1.2 | 0.156 | **0.187** | 1.067 s | REPORT_SY_WALK_RETARGET |
| M | 1.2 | 0.0863 | **0.104** | 1.067 s | REPORT_M_WALK_RETARGET |

## 7. schedule の正式制約と source of truth

**正本（source of truth）**

- `data/residents/dht_express_resident_schedule_train_with_dynamic_lock.tsv`（列車、109 行）
- `data/residents/dht_express_resident_schedule_ship_with_dynamic_lock.tsv`（船、106 行）

**生成物**：`js/interior/data/residentschedule.js`（手で編集しない）。resolver は `js/residentschedule.js`。

**正式な制約**

```text
Train Corridor <= 1 resident（各分）
Ship Aft Observation Deck <= 2 residents（各分）
各住人：00:00–24:00 を隙間・重なりなく埋める（gap 0・overlap 0）
各場所：最大 4 人（validateResidentSchedule の maxPerLocation）
```

- movement zone の分ごとの在席の正解表：`tests/fixtures/schedule_revision/movement_occupancy_by_minute.csv`
- schedule を変える場合は、この表・route assignment（同じ route を同時に使わない）・Lock を一緒に見直すこと。

## 8. Room Lock の正式ルール

```text
A room is locked iff
the room contains at least one resident
AND
all residents currently in that room are sleeping.
```

- empty room = **OPEN**
- one awake resident = **OPEN**（1 人でも起きていれば OPEN）
- daytime nap may cause **LOCK**（例：列車 Room3 08:00–12:00、船 Room3 13:00–17:00 の昼寝）
- Lock は部屋（Room n）だけ。Corridor・Aft・Dining などの共用の場所は Lock しない。
- sleeping：TSV のセリフが `-` の行（備考は睡眠・就寝・昼寝のどれか）。
- 実装
  - resolver の `getRoomState(roomId).locked`
  - Door / Warp / culling：`js/interior/roomaccess.js`
- 現在の Lock 区間：`tests/fixtures/schedule_revision/lock_intervals_after_revision.csv`

## 9. schedule / Lock の生成と検証

```sh
npm run build:schedule     # = node tools/build_resident_schedule.mjs          （TSV 2 本 → js/interior/data/residentschedule.js）
npm run check:schedule     # = node tools/build_resident_schedule.mjs --check  （生成物が TSV と一致するかだけ。不一致なら exit 1）
npm run build:animations   # = node tools/emit_resident_animations.mjs        （GLB → js/interior/data/residentanimations.js。棚卸しは qa/phase4b/ へ）
```

**生成スクリプトの検証**（違反すると生成しない）

- 列の形式・時刻・場所の語彙・キャラ名
- 00:00–24:00 の隙間・重なり
- 「(Lock)」の表記と Lock 列の一致
- **Lock 列が正式ルールと一致すること**

**注意**

- 生成スクリプトは Lock を**検証**するが、**計算はしない**。schedule を変えたら、正式ルールで Lock を導いて TSV の Lock 列・「(Lock)」の表記を直してから生成する。
- 全分の検証は `validateResidentSchedule({ vehicle })`（resolver）。全数レポートは `node tests/qa_phase2_5_schedule.mjs <outDir>`。

## 10. debug 機能

| 機能 | 内容 |
|---|---|
| `?debug=1` | SCHEDULE DEBUG パネル（住人の location・zone・placement・Movement / Route / Waypoint / Speed、部屋の Door / Warp / Lock）と、下の `DHT.debug.*` を有効にする |
| `?time=HHMM` | **schedule clock** をその時刻に固定（例 `?time=0530`）。不正な値は無視して JST の現在時刻 |
| `?timeMode=morning｜day｜evening｜night` | **見た目の時間帯**（空・光）だけを固定 |
| `?km=1500&prev=1450` | 旅の進捗（今日の累積 km）を API を呼ばずに上書き。km で列車 / 船の区間が決まる |
| `?touch=1` / `?touch=0` | タッチ UI / PC UI を強制 |
| `?off=cull,chars,animals,rin` | 切り分け用：区画の culling を止める・住人を描かない など |
| `DHT.debug.setTime('HHMM')` | （`?debug=1` のとき）実行中に schedule clock を変える。Lock・配置・walker・route をその場で引き直す（reload 不要）。`null` で URL の値へ戻す |
| `DHT.debug.placementMarkers(true/false)` | 置き場所の印（公共の slot = 赤、各住人の席 = 青）と movement route（黄色の線と点）を表示 |
| `window.DHT` | アプリのハンドル。`DHT.interior.mover.snapshot()`・`DHT.residents.getResidentState(id, minute, vehicle)` など |

**schedule clock と見た目の時間帯は独立**

- `?time=` を変えても空・光は変わらない。
- `?timeMode=` を変えても住人の schedule は変わらない。
- 見た目の時間帯は、`?timeMode` が無ければ実際の日の出・日の入り（JST）から決まる。

## 11. テストの実行方法

```sh
npm test                                   # = node --test tests/*.test.mjs（依存パッケージなし。Node 22 で確認）
node --test tests/residentmovement_phase4c.test.mjs   # 1 本だけ
```

- **6 本・77 件**

  | テスト | 件数 |
  |---|---|
  | residentschedule | 17 |
  | residentplacement | 10 |
  | residentmovement | 9 |
  | roomaccess | 9 |
  | scheduleclock | 10 |
  | residentmovement_phase4c | 22 |

- `npm test` は repo のルートで実行する（`package.json` の場所。glob `tests/*.test.mjs` がルート相対のため）。
- テストの中の asset / fixture のパスは、Phase 4D からテストファイルの場所が基準になった。`node --test /path/to/repo/tests/xxx.test.mjs` のように、repo の外から 1 本ずつ実行しても通る。

**実ブラウザの QA**（Python + Playwright + Chrome。静的サーバー、例 `python3 -m http.server 8765` で repo を配信）

| スクリプト | 内容 |
|---|---|
| `python3 tests/qa_phase4c_browser.py http://127.0.0.1:8765/ <outDir> parts=0,1,2,3` | 7 walker・route・衝突・transition・setTime・乗り換え・culling・interaction。`times=1130,2030` で時刻を絞れる。part 5 = 性能、part 6 = 画像 |
| `python3 tests/qa_phase4a_browser.py <url> <outDir> parts=1,2,3,4` | placement・schedule relocation・interaction・mobile |
| `python3 tests/qa_phase3_browser.py <url> <outDir> parts=1,2,4,5` | Room Lock・Door・Warp・culling・mobile・regression URL |

QA の出力（画像・ログ）は baseline に入れず、別の QA archive に置く（§14）。

## 12. QA baseline（Phase 4C で確認済み、Phase 4D で再確認）

| 項目 | 値 |
|---|---|
| Train Corridor max walkers | 1 |
| Ship Aft max walkers | 2 |
| 同時 pair | A+M 120 分・S+M 60 分のみ |
| resident-minute validation | 25,920 PASS（列車 12,960 + 船 12,960） |
| gap / overlap / 定員超過 | 0 / 0 / 0 |
| Lock mismatch | 0（Lock 区間は schedule 改定前から unchanged） |
| missing movement configuration | 0 |
| wall / door / railing / furniture collision | 0 |
| floor fall / route teleport / NaN | 0 / 0 / 0 |
| resident collision（walker どうし・静止している住人） | 0 |
| route crossing（PORT / STARBOARD が中心線をまたぐ） | 0 |
| A+M の体の最小の隙間 | 2.31 m |
| S+M の体の最小の隙間 | 2.36 m |
| foot sliding（中央値、Phase 4B の基準） | C 0.0004・S 0.0013・H 0.0003・Y 0.046・A 0.0017・Sy 0.0021・M 0.0004 m/s |

## 13. performance baseline（Phase 4C）

測定条件

- `tests/qa_phase4c_browser.py` part 5。headless Chrome + SwiftShader（CPU、2 コア）。
- プレイヤーを movement zone に置き、6 s の平均。
- 絶対値は GPU 環境と比べられない。**同じ環境で、この表と比べる**。
- 数値の JSON：`docs/phase4c/performance_baseline.json`

| 場所・時刻 | walker | FPS | draw calls | triangles | active mixer | movement update [ms/frame] | 1 walker あたり [ms] |
|---|---|---|---|---|---|---|---|
| train 05:30 | S | 1.66 | 69 | 337,829 | 1 | 0.0030 | 0.0030 |
| train 10:30 | M | 1.62 | 69 | 334,980 | 1 | 0.0021 | 0.0021 |
| train 11:30 | C | 1.70 | 68 | 323,744 | 1 | 0.0019 | 0.0019 |
| train 20:30 | H | 1.73 | 68 | 311,689 | 1 | 0.0017 | 0.0017 |
| ship 05:30 | A+M | 3.32 | 51 | 227,361 | 2 | 0.0038 | 0.0019 |
| ship 16:30 | S+M | 3.34 | 32 | 155,302 | 2 | 0.0047 | 0.0024 |
| ship 10:30 | C | 3.22 | 33 | 222,148 | 2 | 0.0020 | 0.0020 |
| ship 20:30 | H | 3.47 | 29 | 61,235 | 1 | 0.0017 | 0.0017 |

- Phase 4B と比べて、FPS・draw calls・triangles・mixer 数に差はない。
- walker 1 匹あたり、約 0.002 ms/frame。

## 14. パッケージ（runtime baseline と QA archive）

**`dht-express-phase4d-baseline.zip`**（動かす・開発するためのもの）

- `index.html`・`css/`・`js/`・`models/`・`data/`・`tools/`・`tests/`
- `docs/`・`README.md`・各 REPORT・`changed_files_*.txt`・`package.json`

**`phase4d-qa-artifacts.zip`**（証跡）

- 以前の `qa/` 一式。Phase 1〜4C の画像・ログ・結果 JSON と、Phase 4D の smoke / regression の出力。
- 過去の REPORT が参照する `qa/...` のパスは、この archive を repo のルートに展開すればそのまま開ける。
- generator（`emit_resident_animations.mjs`）や QA スクリプトを実行すると、baseline に `qa/` ができることがある。これは作業出力なので、baseline の ZIP には入れない。

## 15. known issues（現状仕様として許容）

1. **Train の西端（C1）の折り返し**
   - 向きを変える間、体と内側の壁（z 3.10）の距離は約 3〜4 cm（A・Sy・Y）。
   - 現在の 7 匹では collision 0。
   - 将来、より大きい住人を加える場合は、route の z を ≈ 3.55 へ寄せるのが候補。D の Corridor の slot は使われていない。
2. **Ship の静止 placement と route の開始位置**
   - C・S・A・H・M の静止 placement（ベンチ）は、割り当てた舷の route と反対側にある。そのため、甲板に現れるときの開始位置は slot から約 3.4〜4.4 m 離れる。
   - schedule の境目で別の location から配置されるのと同時なので、歩いている途中の teleport ではない。**現状仕様として許容**。
3. **Ship の曲がり角**：向きの差は最大約 70°。90° の角で、体を回しながら減速する設計。滑りはない。
4. **Y**：接地 ±2.5 cm、前足の stance の滑り（中央値 0.045 m/s）。Phase 4B からの既知値（`dog.glb` は無変更）。
5. **A・Sy・M**
   - Walk に尾・耳の track がない。歩く間は rest の姿勢。
   - 歩様は Y の斜め順の四足歩行。
6. **性能の数値**：SwiftShader（CPU）での値。GPU 実機では別途確認が要る。
