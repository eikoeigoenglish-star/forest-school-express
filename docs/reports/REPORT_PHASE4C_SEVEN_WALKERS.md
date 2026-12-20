# REPORT — Phase 4C：7 匹の walking resident の正式統合（Train 1 route / Ship PORT・STARBOARD 2 route）

## 判定

**PASS。** 合格条件 50 項目すべて PASS（一覧は §38 の後の「合格条件の対応表」、機械可読は `qa/phase4c/phase4c_validation.json`）。

- C・S・H・Y・A・Sy・M の 7 匹が、列車では 1 本の Corridor route を時間で共有し、船では完全に分かれた PORT / STARBOARD の 2 本の route を歩く。
- Dさんは車内で歩かない（Walk なし・route なし・WALK_TUNING なし・movement zone の schedule 0 分）。
- schedule・Lock・dialogue・room assignment は 1 文字も変えていない（TSV・生成物・resolver の md5 が baseline と同一）。
- 3 つの Walk asset は添付ファイルをそのまま使った（md5 一致。再 retarget・keyframe の再制作・GLB の修正はしていない）。

成果物：`dht-express-phase4c-seven-walkers.zip`（repo 一式）、本書、`phase4c_validation.json`・`walker_tuning.json`・`route_assignment.json`。

---

## 1. 入力 8 ファイル

| ファイル | md5 | 扱い |
|---|---|---|
| `dht-express-phase4b-schedule-revised.zip` | `d149797143765444f21ab70d37b058cd` | 唯一のコード baseline。作業コピーに展開 |
| `baby_tiger_walk.glb`（6,134,312 B） | `25ab47d7675dd5a1fd6a3ade5115e68d` | Sy の Walk asset |
| `hachiware_cat_walk.glb`（8,876,332 B） | `c8cdc21faf0c9594c7649f93b1ba0224` | A の Walk asset |
| `rabbit_walk.glb`（3,713,072 B） | `399b82b3c4b3ffa8786a90d3ddd64f3d` | M の Walk asset |
| `REPORT_SY_WALK_RETARGET.md` | `c6f7d85e12727f813573a29032fbca37` | Sy の既知値 |
| `REPORT_A_WALK_RETARGET.md` | `0f46aad4283a1bbd3c1192376593a5e1` | A の既知値 |
| `REPORT_M_WALK_RETARGET.md` | `7499d0cfe2ead24eba6cae15315d8d4f` | M の既知値 |
| `REPORT_SCHEDULE_REVISION.md` | `3d176c661830e085a7cfb061611d76aa` | schedule 改定・occupancy・Lock |

- 3 つの GLB の md5 は、各 REPORT に書かれた出力 md5 と一致した。
- 作業の前後で 8 ファイルの md5 は変わっていない（最後に再確認。添付ファイルは読み取りのみ）。

## 2. baseline 確認

- ZIP の中は `dht-express-main/`。REPORT_SCHEDULE_REVISION.md の内容（列車 109 行・船 106 行、C/H の placement 4 行の追加）と一致した。
- 既存テスト（repo のルートから）：5 本・55 件すべて PASS（residentschedule 17・residentplacement 10・residentmovement 9・roomaccess 9・scheduleclock 10）。
- baseline の movement の状態（実データで確認）：

  | 住人 | baseline の状態 |
  |---|---|
  | S・Y | patrol |
  | A・Sy・M | stationary（GLB に Walk なし） |
  | C・H | stationary（Walk はあるが route なし） |
  | D | movement zone に来ない |

- baseline の GLB の md5：
  - `baby_tiger.glb` `0f323db3…`
  - `hachiware_cat.glb` `2c8af32e…`
  - `rabbit.glb` `64ac4e89…`
  - 各 Walk REPORT の「元の GLB」と一致した。

## 3. 変更ファイル一覧

| ファイル | 種類 | 内容 |
|---|---|---|
| `models/characters/baby_tiger.glb` | asset 置換 | `baby_tiger_walk.glb` をそのままコピー（canonical な名前を維持） |
| `models/characters/hachiware_cat.glb` | asset 置換 | `hachiware_cat_walk.glb` をそのままコピー |
| `models/characters/rabbit.glb` | asset 置換 | `rabbit_walk.glb` をそのままコピー |
| `js/interior/data/residentanimations.js` | 生成物 | `node tools/emit_resident_animations.mjs` で再生成（generator は無変更） |
| `qa/phase4b/animation_inventory.json` | 生成物 | 同じ generator が書き出す棚卸し（Phase 4B と同じ出力先） |
| `js/interior/residentmovement.js` | movement | `WALK_TUNING` の拡張（C・H 実測、A・Sy・M）、名前付き `ROUTES`（CORRIDOR / PORT / STARBOARD）、`ROUTE_ASSIGNMENT`、`WALKING_RESIDENTS`、route を 1 人ずつ使う guard（`afterPlaced`）、snapshot に route |
| `js/interior/train.js` | 3 行 | `_onResidentsPlaced` から `mover.afterPlaced()`、debug の waypoint 表示を `ROUTES` から（共有 route を 1 回だけ描く） |
| `js/scheduledebug.js` | 1 行 | debug パネルの patrol 行に `Route: PORT` などを表示 |
| `tests/residentmovement.test.mjs` | テスト更新 | 旧状態（A・Sy・M は Walk なし、C・H は route なし、S は z 3.42 の lane）を書き込んでいた assertion を Phase 4C の状態に（§37） |
| `tests/residentmovement_phase4c.test.mjs` | 新規 | Phase 4C の単体テスト 22 件（§38） |
| `tests/qa_phase4c_browser.py` | 新規 | Phase 4C の実ブラウザ QA（part 0・1・2・3・5・6） |
| `qa/phase4c/` | 新規 | QA の結果・画像・JSON・回帰の結果 |
| `REPORT_PHASE4C_SEVEN_WALKERS.md`・`changed_files_phase4c.txt` | 新規 | 本書・変更一覧 |

**変更していないもの**（md5 で確認）：

- schedule：TSV 2 本・`js/interior/data/residentschedule.js`・`js/residentschedule.js`（resolver）・`tools/build_resident_schedule.mjs`
- Lock：`js/interior/roomaccess.js`
- placement：`js/interior/residentplacement.js`（C・H の Corridor / Aft の静止 placement を含めて無変更）
- 他の GLB：dog / squirrel / monkey / duck / kouma / rin
- `js/interior/characters.js`
- `tools/glb_anim_inventory.mjs`・`tools/emit_resident_animations.mjs`

## 4. GLB 統合内容

3 ファイルを統合前に直接 parse し、baseline の GLB と比較した（`tools/glb_anim_inventory.mjs` の parser と自前の JSON / BIN 比較）。

| | Sy（baby_tiger） | A（hachiware_cat） | M（rabbit） |
|---|---|---|---|
| 実 GLB の clip | idle / tail_wag / blink / **Walk** | idle / blink / tail_wag / **Walk** | idle / blink / ear_twitch / nose_twitch / **Walk** |
| 期待した clip | 一致 | 一致 | 一致 |
| 骨 / skeleton root | 33 / root | 32 / root | 26 / hips |
| Walk | 1.0667 s・20 channel（rotation 19 + translation 1） | 同じ | 同じ |
| ループの継ぎ目 | 0.04° | 0.03° | 0.03° |
| root motion（inventory の判定） | in-place（0.0 cm） | in-place（腰の揺れ 0.4 cm） | in-place（0.0 cm） |
| 元の GLB との差 | animations +1（Walk）、accessors +21、bufferViews +21、BIN は末尾に追記のみ | 同じ | 同じ |
| nodes / skins / meshes / materials / textures / images | **同一** | **同一** | **同一** |
| 元の BIN（先頭から元の長さ） | byte 単位で同一 | 同一 | 同一 |

- 統合方法：作業コピーの canonical な名前（`characters.js` が参照する名前）へ置き換えた。
  - `baby_tiger_walk.glb` → `models/characters/baby_tiger.glb`
  - `hachiware_cat_walk.glb` → `models/characters/hachiware_cat.glb`
  - `rabbit_walk.glb` → `models/characters/rabbit.glb`
- 置換後の md5 は添付と一致（`25ab47d7…`・`c8cdc21f…`・`399b82b3…`）。GLB 自体は 1 byte も変えていない。
- M の Walk は REPORT_M のとおり「M-specific Walk」（後脚は M 専用）。再 retarget していない。

## 5. animation inventory

既存の `node tools/emit_resident_animations.mjs`（無変更）で再生成した。

```
rin: idle=null walk=null no AnimationClip in GLB
monkey: idle=SitIdle walk=Walk
squirrel: idle=SitIdle walk=Walk
duck: idle=SitIdle walk=Walk
dog: idle=SitIdle walk=Walk
cat: idle=idle walk=Walk
pony: idle=idle walk=null no walk clip in GLB
tiger: idle=idle walk=Walk
rabbit: idle=idle walk=Walk
```

| 住人 | Walk | 判定 |
|---|---|---|
| C・S・H・Y・A・Sy・M | Walk available | 7 |
| D | Walk unavailable（walk clip なし） | Walk 対象外 |
| リンさん | clip なし | Walk 対象外 |

- **Walk 対象 7 匹の missing Walk = 0。**
- runtime（実ブラウザ）でも 9 人全員の GLB が読み込まれ、clip の一覧が生成物と一致した（列車・船とも不一致 0、`phase4c_qa_results.json` の `inventory`）。

## 6. 7 walker 確認

| 住人 | Walk | WALK_TUNING | 列車 route | 船 route | 列車 Corridor の時間 | 船 Aft の時間 | runtime |
|---|---|---|---|---|---|---|---|
| C 🐵 | ✓ | ✓ | CORRIDOR | PORT | 11:00–12:00（60 分） | 10:00–11:00（60 分） | patrol |
| S 🐿️ | ✓ | ✓ | CORRIDOR | PORT | 05:00–06:00・15:00–16:00（120 分） | 15:00–17:00（120 分） | patrol |
| H 🦆 | ✓ | ✓ | CORRIDOR | STARBOARD | 20:00–21:00（60 分） | 20:00–21:00（60 分） | patrol |
| Y 🐶 | ✓ | ✓ | CORRIDOR | STARBOARD | 07:00–10:00（180 分） | 07:00–10:00（180 分） | patrol |
| A 🐱 | ✓ | ✓ | CORRIDOR | PORT | 06:00–07:00・17:00–18:00（120 分） | 05:00–07:00・17:00–18:00（180 分） | patrol |
| Sy 🐯 | ✓ | ✓ | CORRIDOR | PORT | 02:00–04:00・22:00–24:00（240 分） | 同じ（240 分） | patrol |
| M 🐰 | ✓ | ✓ | CORRIDOR | STARBOARD | 10:00–11:00・16:00–17:00（120 分） | 05:00–07:00・16:00–17:00（180 分） | patrol |

- **walking residents = 7。**
- movement zone にいる全 resident-minute（列車 900 分・船 1,080 分）で、Walk clip・route・WALK_TUNING・route assignment がそろっている。**missing movement configuration = 0**（§38 の単体テスト 3、実ブラウザ part 0）。

## 7. D non-walker 確認

| 項目 | 結果 |
|---|---|
| Walk clip | なし（kouma.glb に walk clip がない。GLB は無変更） |
| route（列車・船） | なし（`ROUTE_ASSIGNMENT` に pony なし） |
| WALK_TUNING | なし |
| Train Corridor の schedule | **0 分** |
| Ship Aft の schedule | **0 分** |
| 08:00–11:00 | 列車・船とも Dining & Lounge（資格勉強・読書） |

- Horse Walk は作っていない。リンさんも Walk 対象外（route・WALK_TUNING なし）。
- **non-walking D = 1。**

## 8. Train route（CORRIDOR）

- **1 本**。7 匹すべてが同じ waypoint 配列を時間で共有する。複数の lane は作っていない。
- 座標は Phase 4B の Y の lane（z 3.47）を、そのまま共有の route にした。
  - A・Sy・M の asset QA で使われた lane で、Phase 4B の S・Y でも実績がある。
  - S は Phase 4B の自分の lane（z 3.42）から、この共有の route（z 3.47）へ 5 cm 移った。
- 7 匹の実際の体の大きさで、扉・壁・家具に当たらないことを実ブラウザで確認した（§22・§26）。waypoint の調整は不要だった。
- **Corridor walker count**：1440 分すべてで 1 人以下。指定の 11 時刻はすべて 1 人。

  | 時刻 | walker | 時刻 | walker |
  |---|---|---|---|
  | 02:30 | Sy | 11:30 | C |
  | 05:30 | S | 15:30 | S |
  | 06:30 | A | 16:30 | M |
  | 08:30 | Y | 17:30 | A |
  | 10:30 | M | 20:30 | H |
  | | | 22:30 | Sy |

## 9. Ship PORT route

- 左舷（+Z 側）。船首は -X なので、左舷 = +Z（`bench-p` と同じ側）。
- U 字の ping-pong：**P1 ⇄ P2 ⇄ P3 ⇄ P4**。長さ 7.00 m。
- 割り当て：**A・S・C・Sy**（承認済み、変更なし）。

## 10. Ship STARBOARD route

- 右舷（-Z 側）。
- U 字の ping-pong：**S1 ⇄ S2 ⇄ S3 ⇄ S4**。長さ 7.00 m。
- 甲板の中心線 z 4.07 をはさんで、PORT の鏡像。
- 割り当て：**M・Y・H**（承認済み、変更なし）。
- 2 本は path・曲がり角・端点・折り返しの場所を**一切共有しない**（最短 2.74 m）。Phase 4B の「甲板全体の U 字を 30 cm ずらした 2 lane」は廃止した。

## 11. 実 route 座標

`js/interior/residentmovement.js` の `ROUTES`（[x, z]、床 y = 0）。

| route | waypoint |
|---|---|
| train CORRIDOR | C1 (-5.80, 3.47) → C2 (-3.72, 3.47) → C3 (0.60, 3.47) → C4 (4.92, 3.47) → C5 (8.00, 3.47)（一直線。端は C1・C5） |
| ship PORT | P1 (18.90, 8.74) → P2 (16.90, 8.74) → P3 (16.90, 5.44) → P4 (18.60, 5.44) |
| ship STARBOARD | S1 (18.90, -0.60) → S2 (16.90, -0.60) → S3 (16.90, 2.70) → S4 (18.60, 2.70) |

**route の中心線から当たり判定までの最短距離**（実ブラウザで書き出した当たり判定の箱から計算。`route_assignment.json`）

| route | いちばん近いもの |
|---|---|
| CORRIDOR | 扉（room1〜3）0.27 m・内側の壁 0.37 m（西端 C1）・外側の壁 0.73 m・仕切り 0.76 m |
| PORT | 係船柱 0.82 m・ベンチ（bench-p）0.85 m・手すり 0.88 m・船尾の手すり 1.03 m・ゲート 2.05 m |
| STARBOARD | 係船柱 0.82 m・ベンチ（bench-s）0.85 m・手すり 0.88 m・旗竿 0.89 m・船尾の手すり 1.03 m |

**歩き始めの位置**（Phase 4A の placement を route へ投影した点。既存の設計のまま）

- 列車：placement（z 3.95 の slot）から route（z 3.47）へ 0.48 m。
- 船：
  - Y：0.10 m。
  - Sy：1.13 m。
  - A：3.43 m。
  - C・S：4.39 m。
  - H・M：3.49 m。
- 船で距離が大きいのは、C/S/A の slot（bench-s）が右舷、M/H の slot（bench-p）が左舷のベンチにあるため。承認済みの割り当て（C/S/A = PORT、M/H = STARBOARD）と反対側になる。
- どれも schedule の境目（別の場所からの瞬間配置と同じ瞬間）だけで起きる。甲板の上を歩いている途中の teleport ではない（§22–23 の teleport = 0）。
- placement の座標・slot は変えていない（§23 の指示どおり維持）。

## 12. route 安全距離（実測）

固定値を仮定せず、歩いている体の大きさを実ブラウザで測った。

- 測り方：walk 中の skinned mesh の Box3（`Box3.setFromObject(body, precise)`）を、列車 11 + 船 10 の probe で数往復のあいだ記録した。曲がり角・折り返しで向きを変える間も含む。
- R：group の位置から Box の最も遠い角までの距離の最大。

| 住人 | R [m] | まっすぐ歩くときの半幅（進行方向 × 横）[m] |
|---|---|---|
| C | 0.251 | 0.19 × 0.17 |
| S | 0.366 | 0.29 × 0.19 |
| H | 0.263 | 0.22 × 0.15 |
| Y | 0.390 | 0.35 × 0.14 |
| A | 0.396 | 0.33 × 0.18 |
| Sy | 0.369 | 0.33 × 0.14 |
| M | 0.275 | 0.24 × 0.13 |

**同時に歩く 2 人**

| 組 | route | R の和 | 必要な間隔（R の和 + 余裕 0.30） | route の最短距離 | 余裕の倍率 | runtime の体（Box3）の最小の隙間 | 中心の最短距離 |
|---|---|---|---|---|---|---|---|
| A + M | PORT / STARBOARD | 0.671 m | 0.971 m | **2.74 m** | 2.8 倍 | **2.31 m** | 2.78 m |
| S + M | PORT / STARBOARD | 0.641 m | 0.941 m | **2.74 m** | 2.9 倍 | **2.36 m** | 2.85 m |

- 以前の 30 cm の lane 差では、S と M・A の中心が 0.05〜0.30 m まで近づいて重なっていた（REPORT_A §24・REPORT_M §30）。
- 今回は、PORT の 4 人 × STARBOARD の 3 人のどの組み合わせでも、route の間隔が R の和 + 0.3 m を上回る（単体テストで確認）。

## 13. route assignment

| vehicle | route | 住人 |
|---|---|---|
| train | CORRIDOR | C・S・H・Y・A・Sy・M |
| ship | PORT | **A・S・C・Sy** |
| ship | STARBOARD | **M・Y・H** |

**船で同時に歩く組（1440 分から数えた結果）**

| 組 | 分 | route |
|---|---|---|
| A + M | 120 分（05:00–07:00） | PORT + STARBOARD |
| S + M | 60 分（16:00–17:00） | PORT + STARBOARD |
| その他 | 0 | — |

**同じ route を同時に 2 人が使う分 = 0**（列車・船とも）。

**guard**

- コードには「1 本の route を同時に歩くのは 1 人」の guard を入れた。
- ResidentPlacer は住人を 1 人ずつ置き直す。そのため交代の分（例：列車 10:59 → 11:00 の M → C）では、置く順番によって、前の住人がまだ route に残っていることがある。
- この場合は、全員を置き終えた後（`_onResidentsPlaced` → `mover.afterPlaced()`）にもう一度判定する。
- 最初の実装では順番に依存して C が静止したままになった。実ブラウザの QA で見つけて修正した。
- 承認済みの schedule では、この guard が最終的に住人を静止させることはない（全境目で確認。§27）。

## 14. C tuning（実測）

実 GLB の Walk を、runtime の scale（height 0.5 m）で、timeScale 1・128 コマで測った（`qa_phase4c_browser.py` part 0）。

| 項目 | 値 |
|---|---|
| Walk duration | 1.000 s |
| 歩き方 | 二足歩行。接地するのは Toes_L / Toes_R だけ（Hand は床に着かない） |
| contact phase | 左 0.93、右 0.43 から接地（半周ずれの交互）。接地率 75 % |
| stride（足の前後の振れ） | 0.101 m |
| 足の上がり | 3.0 cm |
| stance foot velocity（中央値） | **0.1686 m/s**（p25 0.1682・p75 0.1687。ほぼ一定） |
| **timeScale** | **1.2**（1 周 0.83 s。毎秒 2.4 歩。体高 0.5 m の小柄な二足歩行に自然。既存の住人と同じ値） |
| **speed** | **0.202 m/s**（0.1686 × 1.2） |

- Phase 4B の仮の値 `stance 0.168 / speed 0.2` は、使われていなかったので、実測値に置き換えた。
- 他の住人の速さはコピーしていない。

## 15. S tuning（維持）

- `timeScale 1.2 / stance 0.112 / speed 0.134`（Phase 4B の値のまま）。
- Phase 4C の再計測：Walk 0.6 s、Toes の stance 0.110 m/s。Phase 4B の 60 コマに対して 128 コマで、差は 2 %。
- 値は変えていない（S/Y の tuning regression なし）。

## 16. H tuning（実測）

| 項目 | 値 |
|---|---|
| Walk duration | 0.700 s |
| 歩き方 | 二足歩行。Toes_L / Toes_R が接地 |
| contact phase | 左 0.875、右 0.375 から接地。接地率 84 % |
| stride | 0.040 m |
| 足の上がり | 1.9 cm |
| stance foot velocity（中央値） | **0.1008 m/s** |
| **timeScale** | **1.2**（1 周 0.58 s。毎秒 3.4 歩のアヒルらしい小刻みな歩き） |
| **speed** | **0.121 m/s**（0.1008 × 1.2） |

- Phase 4B の仮の値 `stance 0.1 / speed 0.12` から、実測値に置き換えた。

## 17. Y tuning（維持）

- `timeScale 1.2 / stance 0.178 / speed 0.213`（Phase 4B の値のまま）。
- 再計測：後ろ足 0.205 / 0.210、前足 0.143 / 0.149（平均 0.177）。Phase 4B の「前後の平均」と同じ。

## 18. A tuning（REPORT 値）

- REPORT_A §22–23：`timeScale 1.2 / stance 0.131 / speed 0.157`。
- runtime の再計測：toe 0.132、paw 0.129 / 0.132。REPORT と一致したので、そのまま採用した。
- Walk 1.0667 s、root motion なし。

## 19. Sy tuning（REPORT 値）

- REPORT_SY §19–20：`timeScale 1.2 / stance 0.156 / speed 0.187`。
- runtime の再計測：toes / hand とも 0.1556。一致。

## 20. M tuning（REPORT 値）

- REPORT_M §27–28：`timeScale 1.2 / stance 0.0863 / speed 0.104`。
- runtime の再計測：4 本とも 0.0863。一致。

**WALK_TUNING（最終）**

```js
squirrel: { timeScale: 1.2, stance: 0.112,  speed: 0.134 },  // S（維持）
dog:      { timeScale: 1.2, stance: 0.178,  speed: 0.213 },  // Y（維持）
monkey:   { timeScale: 1.2, stance: 0.1686, speed: 0.202 },  // C（実測）
duck:     { timeScale: 1.2, stance: 0.1008, speed: 0.121 },  // H（実測）
cat:      { timeScale: 1.2, stance: 0.131,  speed: 0.157 },  // A（REPORT_A）
tiger:    { timeScale: 1.2, stance: 0.156,  speed: 0.187 },  // Sy（REPORT_SY）
rabbit:   { timeScale: 1.2, stance: 0.0863, speed: 0.104 },  // M（REPORT_M）
```

## 21. foot sliding

**runtime（Phase 4B と同じ基準）**

- 実際の update 経路で dt 0.05 s。
- 接地している足（最も低い足 + 6 mm 以内）の world の水平速度。
- 折り返しの間は除く。
- 列車・船の全 probe の最大の中央値。

| 住人 | 中央値 | p75 | speed | 既知の値（REPORT / Phase 4B） |
|---|---|---|---|---|
| C | **0.0004 m/s** | 0.0006 | 0.202 | —（今回初） |
| S | 0.0013 m/s | 0.011 | 0.134 | Phase 4B と同じ |
| H | **0.0003 m/s** | 0.022 | 0.121 | —（今回初） |
| Y | 0.046 m/s | 0.085 | 0.213 | Phase 4B 0.045（既知。前後の歩幅が違う clip） |
| A | 0.0017 m/s | 0.002 | 0.157 | REPORT_A 0.002 |
| Sy | 0.0021 m/s | 0.003 | 0.187 | REPORT_SY 0.002 |
| M | 0.0004 m/s | 0.003 | 0.104 | REPORT_M 0.000 |

- **足ごとの値（REPORT の asset QA の値。runtime の観察と矛盾なし）**
  - Sy：前 9.5 / 12.3、後 1.9 / 1.9 mm/s。
  - A：前 15.5 / 12.3、後 1.6 / 1.6 mm/s。
  - M：4 本とも 0.4 mm/s。
- p95 は、足を上げる・下ろす 1〜2 コマが入るため、0.17〜0.92 m/s と大きくなる。骨の高さで判定する方法の既知の限界（REPORT_M §17 と同じ）。
- 横から見た画像（§38 の visual QA）でも、足が床を擦る様子はない。

## 22. Train runtime QA

`tests/qa_phase4c_browser.py` part 1。実ブラウザ（Chrome、SwiftShader）で、`?debug=1` から乗車して `DHT.debug.setTime` で 11 時刻を確認した。各時刻で次を行った。

1. Phase 4A の評価（schedule = zone = actual、重なり、床、表示）
2. movement status の確認
3. 実時間 12 秒（`?time=` 固定のまま、通常の描画ループ）
4. 実際の update 経路（`_tickResidents`）で 620 s（12,400 step）

| 時刻 | walker | 往復（折り返し回数） | 12 秒の道のり | 衝突 | 床 | teleport | NaN | 中心線外 | 不一致 |
|---|---|---|---|---|---|---|---|---|---|
| 02:30 | Sy | 8 | 0.62 m | 0 | 0 | 0 | 0 | — | 0 |
| 05:30 | S | 6 | 0.43 m | 0 | 0 | 0 | 0 | — | 0 |
| 06:30 | A | 7 | 0.51 m | 0 | 0 | 0 | 0 | — | 0 |
| 08:30 | Y | 9 | 0.69 m | 0 | 0 | 0 | 0 | — | 0 |
| 10:30 | M | 4 | 0.34 m | 0 | 0 | 0 | 0 | — | 0 |
| 11:30 | C | 9 | 0.65 m | 0 | 0 | 0 | 0 | — | 0 |
| 15:30 | S | 6 | 0.43 m | 0 | 0 | 0 | 0 | — | 0 |
| 16:30 | M | 4 | 0.34 m | 0 | 0 | 0 | 0 | — | 0 |
| 17:30 | A | 7 | 0.49 m | 0 | 0 | 0 | 0 | — | 0 |
| 20:30 | H | 5 | 0.39 m | 0 | 0 | 0 | 0 | — | 0 |
| 22:30 | Sy | 8 | 0.60 m | 0 | 0 | 0 | 0 | — | 0 |

- 全時刻で **Corridor walker count = 1**、route = CORRIDOR、walk weight 1 / idle weight 0、両端に到達、Corridor の zone から出ない。
- 12 秒の道のりが speed × 12 より短いのは、SwiftShader が 1〜4 fps で、描画の dt が頭打ちになるため。実時間でも止まらずに歩き続けることの確認。
- schedule の分は 12 秒の間変わらない（`?time=` 固定）。
- **向き**（まっすぐの区間、曲がり角・折り返しを除く）：
  - 頭が進行方向に出ている割合 100 %（7 匹）。
  - C・S・H は、つま先（Toes）が足首（Foot）より前にある割合 100 %。
  - 進行方向と体の向きの差は最大 11.5°（折り返しの直後に向きがそろう途中）。

## 23. Ship runtime QA

船も同じ方法で、10 時刻 × 520 s（10,400 step）。

| 時刻 | walker（route） | 折り返し | 12 秒の道のり | 衝突（手すり・ベンチ・係船柱・旗竿） | 床 | teleport | 中心線をまたぐ | 不一致 |
|---|---|---|---|---|---|---|---|---|
| 02:30 | Sy（PORT） | 14 | 0.85 m | 0 | 0 | 0 | 0 | 0 |
| 05:30 | A（PORT）+ M（STARBOARD） | 11 / 7 | 0.52 / 0.35 m | 0 | 0 | 0 | 0 | 0 |
| 06:30 | A（PORT）+ M（STARBOARD） | 12 / 7 | 0.51 / 0.28 m | 0 | 0 | 0 | 0 | 0 |
| 08:30 | Y（STARBOARD） | 15 | 0.92 m | 0 | 0 | 0 | 0 | 0 |
| 10:30 | C（PORT） | 15 | 0.90 m | 0 | 0 | 0 | 0 | 0 |
| 15:30 | S（PORT） | 10 | 0.49 m | 0 | 0 | 0 | 0 | 0 |
| 16:30 | S（PORT）+ M（STARBOARD） | 10 / 7 | 0.42 / 0.34 m | 0 | 0 | 0 | 0 | 0 |
| 17:30 | A（PORT） | 11 | 0.51 m | 0 | 0 | 0 | 0 | 0 |
| 20:30 | H（STARBOARD） | 9 | 0.54 m | 0 | 0 | 0 | 0 | 0 |
| 22:30 | Sy（PORT） | 14 | 0.83 m | 0 | 0 | 0 | 0 | 0 |

- 曲がり角（P2・P3・S2・S3）：体の向きを変えながらゆっくり進む（Phase 4B の設計：進む速さ × cos(向きの差)）。横滑りはしない。
  - 曲がり角の近く（0.4 m 以内）の向きの差は最大 70°。90° の角を回り込む途中の値。
  - まっすぐの区間では最大 11.5°。

## 24. A+M QA

| 項目 | 05:30 | 06:30 |
|---|---|---|
| route | A = PORT、M = STARBOARD | 同じ |
| sim | 520 s。A 11 回・M 7 回の折り返し（M でも 3 往復以上） | A 12 回・M 7 回 |
| resident-resident collision | **0** | **0** |
| 体（Box3）の最小の隙間 | **2.34 m**（全体の最小は 05:30 の 2.31 m） | 2.36 m |
| 中心の最短距離 | 2.78 m | 2.78 m |
| route crossing（体が中心線 z 4.07 をまたぐ） | **0** | **0** |
| 折り返し中の最小の隙間（turnaround / endpoint） | 2.34 m | 2.36 m |
| 衝突・床・teleport | 0 | 0 |

- 衝突の確認は 6 step ごと（0.3 s）。どちらかが向きを変えている間は 2 step ごと（0.1 s）。
- 実時間 12 秒（`?time=0530` / `0630` 固定）で、2 匹とも歩き続けた。

## 25. S+M QA

| 項目 | 16:30 |
|---|---|
| route | S = PORT、M = STARBOARD |
| sim | 520 s。S 10 回・M 7 回の折り返し |
| resident-resident collision | **0** |
| 体の最小の隙間 | **2.36 m** |
| 中心の最短距離 | 2.85 m |
| route crossing | **0** |
| turnaround / endpoint collision | **0**（折り返し中の最小 2.36 m） |

- 境目の 15:59 → 16:00 で M が加わったときも、S の PORT の patrol は続いたまま、M は STARBOARD で歩き始めた（§27）。

## 26. collision QA（まとめ）

| 項目 | 列車（11 probe） | 船（10 probe） |
|---|---|---|
| wall collision | 0 | — |
| door collision | 0 | — |
| railing collision | — | 0 |
| furniture collision（ベンチ・係船柱・旗竿・ゲート） | 0 | 0 |
| floor fall（Box の下端が ±3.5 cm を超える・y ≠ 0） | 0 | 0 |
| route-end teleport（1 step の移動 > speed × dt） | 0 | 0 |
| resident overlap（静止している住人・歩いている住人） | 0 | 0 |
| animation error / page error / console error | 0 | 0 |
| NaN（位置・向き・弧長） | 0 | 0 |

**体の下端の範囲**

| 住人 | 下端 |
|---|---|
| C・H・A・Sy・M | 0.000 m |
| S | ±0.001 m |
| Y | ±0.025 m（Phase 4B の既知値。前足の clip が 1 周で約 5 cm 上下するため、中間に接地を合わせている） |

## 27. schedule transition

`DHT.debug.setTime` で、境目の 1 分前（40 step 歩かせる）から境目へ移した。

- 確認①：直後（tick なし）
- 確認②：0.6 s 後
- それぞれ、Phase 4A の評価と、walker・route・weight・dialogue・anchor を確認した。

| 境目 | 列車 | 船 |
|---|---|---|
| 05:59 → 06:00 | S → A | A+M → A+M（継続） |
| 06:59 → 07:00 | A → Y | A+M → Y |
| 09:59 → 10:00 | Y → M | Y → C |
| 10:59 → 11:00 | M → C（route の交代） | C → なし |
| 15:59 → 16:00 | S → M | S → S+M |
| 16:59 → 17:00 | M → A | S+M → A |
| 17:59 → 18:00 | A → なし | A → なし |
| 19:59 → 20:00 | なし → H | なし → H |
| 20:59 → 21:00 | H → なし | H → なし |
| 21:59 → 22:00 | なし → Sy | なし → Sy |

- 全 20 件で**不一致 0**。
- movement zone を出た住人には、次のどれも残っていない。
  - old route state（patrol の削除）
  - old animation state（walk weight 0・idle 1、`moving` false）
  - 静止 placement 以外の位置
- 入った住人は、割り当てた route の配列で patrol を始めた。
- 単体テストでは、同じ 20 境目で「交代待ち」（`_blocked`）が 0 に戻ることも確認した。

## 28. debug.setTime

同じページ（reload なし）で、次の順に飛んだ（列車・船）。

`02:30 → 16:30 → 05:30 → 20:30 → 11:30 → 10:30 → 06:30 → 17:30 → 08:30 → 22:30 → 12:30`

- 各ステップの直後に、次がその時刻のものになった。
  - resident の位置（zone = actual）
  - route assignment
  - animation（weight）
  - interaction target（anchor = seat = group）
- 22 件で**不一致 0**。
- 例：船 16:30 は S = PORT・M = STARBOARD、05:30 は A = PORT・M = STARBOARD、12:30 は walker なし。

## 29. vehicle switch

同じページで `train → ship → train → ship`（16:30）に乗り換えた。

| 乗車 | walker | 位置（例） | 判定 |
|---|---|---|---|
| train | M（CORRIDOR） | x 5.54, z 3.47 | OK |
| ship | M（STARBOARD）・S（PORT） | z 1.52 / 6.93（甲板の x 16.9） | OK |
| train（2 回目） | M（CORRIDOR） | x 4.45, z 3.47（列車自身の進み具合から） | OK |
| ship（2 回目） | M・S | z 0.34 / 8.46 | OK |

- Train の route の座標が Ship に残らない（逆も）。
- mover の vehicle も一致した。
- 相手の乗り物の座標範囲にいる walker：0。
- animation state・interaction target も、その乗り物の室内のものだけ。

## 30. culling

| | 列車 15:30（S） | 船 16:30（S+M） |
|---|---|---|
| 隠した方法 | プレイヤーをラウンジへ移し、ラウンジの扉を閉める | プレイヤーを船内の corridor へ |
| walker の表示 | 非表示 | 非表示 |
| movement update（隠れている 60 フレーム） | 0 人（`updatedCount` 0）。弧長 s は変化 0 | 同じ（2 人とも） |
| animation update | mixer の累積時間の変化 0（停止） | 同じ |
| 戻ったとき | 続きから進む（S +0.134 m / 1 s） | S +0.134・M +0.104 m / 1 s |

- 戻ったときの「続きから」は、teleport ではない。
- 単体テストでも、PORT / STARBOARD の 2 人を同時に隠して確認した。

## 31. interaction / collider

- 7 匹それぞれ、歩いている最中に実際に近づいて `E` で話しかけた（列車 7 件・船 7 件）。
  - 会話の文 = その時刻の schedule の dialogue：**14 / 14**。
  - 会話中も歩き続ける：14 / 14。会話の枠は開いたまま。
- **visible model・interaction target・collider の位置**
  - 全 probe の全 step で、talk anchor = seat = group の位置（誤差 < 1e-6 m）。
  - 21 probe の status 確認と、§27・§28 の全ステップでも同じ。
  - 「モデルだけ歩いて interaction が元の位置に残る」状態は 0。
- **collider について**
  - 7 匹の歩く住人には、既存の設計で体の当たり判定（collider）がない。当たり判定があるのは、床に立つ人（`def.radius`）と伏せる仔馬（`def.footprint`）だけ。
  - そのため、残る collider もない。当たり判定の数は境目の前後で変わらない（Phase 4A の評価）。

## 32. Lock regression

| 確認 | 結果 |
|---|---|
| `js/interior/roomaccess.js`・TSV の Lock 列・resolver | md5 が baseline と同一 |
| 単体テスト（roomaccess 9 件、residentschedule の Lock 区間） | PASS |
| `validateResidentSchedule`（列車・船） | Lock mismatch 0、部屋以外の Lock 0 |
| Lock 区間（7 部屋） | `qa/schedule_revision/lock_intervals_after_revision.csv` の after と一致（unchanged） |
| 1440 分 × 全部屋 | `locked`（1 人以上・全員睡眠中）= TSV の Lock |
| 実ブラウザ（`tests/qa_phase3_browser.py` parts 1・2・4・5） | 15 時刻 × 列車・船の Lock・menu・door が resolver と一致、player-inside 3 件、mobile 2 件、regression URL 4 件。**mismatches 0・page errors 0**（`qa/phase4c/regression_phase3/`） |

## 33. Door / Warp regression

- 同じ `qa_phase3_browser.py` で、Door / Warp / room culling / locked-room behavior を確認した。
  - 15 時刻 × 列車・船（00:00 台〜23:30、境目 04:59・05:00・11:59・12:00・15:59・16:00・20:59・21:00・22:59・23:00 を含む）：
    - warp menu の disabled
    - 物理的な扉の blocking（prompt）
    - 個室の culling
  - player-inside：列車 Room3 07:59 → 08:00、船 Room2 20:59 → 21:00、Room4。
  - mobile（タップでの warp・扉）。
  - regression の URL 4 種。
- 結果：**mismatches 0・page errors 0**。各時刻の Lock 中の部屋・warp menu の disabled・扉の blocking が resolver と一致した。player-inside（列車 Room3・船 Room2・Room4）・mobile（縦・横）・regression URL 4 種もすべて OK（`qa/phase4c/regression_phase3/log.txt`）

## 34. placement regression

`tests/qa_phase4a_browser.py` parts 1・2・3・4（Phase 4B の回帰は parts 1・3・4。今回は part 2 も実行）。

| part | 内容 | 結果 |
|---|---|---|
| 1 | 12 時刻 × 列車・船 × 9 人：schedule = zone ownership = actual zone、重なり、家具、床、culling | **不一致 0**（24 件） |
| 3 | interaction（話しかける位置・dialogue・睡眠中） | **不一致 0**（列車・船、9 人） |
| 4 | mobile | **不一致 0**（縦・横） |
| 2 | 同じ室内での setTime の再配置・乗り換え | 不一致 3 件。**baseline（添付 ZIP のまま）でも同じ 3 件**（`qa/phase4c/regression_phase4a_baseline_part2/`） |

**part 2 の 3 件は Phase 4C の回帰ではない。** baseline で同じ part 2 を実行しても、同じ文言の 3 件が出た。どれも、テストスクリプトが古い前提を書き込んでいることによる。

| 件 | 原因 |
|---|---|
| `ship 0800 moves 3 vs moved [...]` | 時刻を 1 分進める間に、歩いている住人（Y）の位置も変わる。この「placer が動かした人数」と「位置が変わった人数」を比べる判定は、歩く住人がいる前提を持たない（Phase 4B の回帰でも part 2 は実行していない） |
| `ship 1600 moves 2 vs moved [...]` | 同上（S が歩いている） |
| `ship pony not on aft` | 船 08:30 の D を Aft と仮定している。schedule 改定で D は Dining & Lounge（lounge）になった。D が lounge にいるのは正しい状態 |

part 2 のその他の確認（setTime の直後と 700 ms 後の Phase 4A の評価、tick による分の変化、同じ分の間に置き直さない、乗り換え）は不一致 0。

- 単体テスト residentplacement 10 件：PASS。`residentplacement.js` は無変更。
- schedule relocation（列車・船 × 1440 分、Phase 4A の検証）：placement の欠落 0。

## 35. schedule regression

| 項目 | 結果 |
|---|---|
| TSV 2 本・生成物・resolver・build script | md5 が baseline と同一（`build_resident_schedule.mjs --check` も一致） |
| resident-minute | 列車 12,960・船 12,960、**計 25,920** を `validateResidentSchedule` で確認。gap 0・overlap 0・mismatch 0 |
| room capacity violation | 0（最大 4 人、改定時と同じ） |
| Lock mismatch | 0 |
| Train Corridor max occupancy | **1** |
| Ship Aft max occupancy | **2** |
| Ship simultaneous pairs | **A+M 120 分・S+M 60 分のみ** |
| movement zone の在席 | `qa/schedule_revision/movement_occupancy_by_minute.csv` と 1440 分すべて一致 |
| dialogue | resolver・TSV が無変更。歩行中も実ブラウザで schedule の dialogue と一致（§31） |

## 36. performance

`tests/qa_phase4c_browser.py` part 5 を、Phase 4B baseline（添付 ZIP をそのまま配信）と Phase 4C で、同じ条件・同じマシンで交互に測った。

- 条件：Chrome（SwiftShader、CPU 2 コア）、プレイヤーは movement zone、6 秒の平均。
- movement update は 2,000 回の平均。

| 場所・時刻 | walker（4B → 4C） | FPS（4B → 4C） | draw calls | triangles | active mixer | movement update / frame（ms、単体 2,000 回） | 1 walker あたり（ms） | `_tickResidents`（ms） |
|---|---|---|---|---|---|---|---|---|
| train 0530 | S → S | 1.66 → 1.66 | 68 → 69 | 336,802 → 337,829 | 1 → 1 | 0.00205 → 0.00295 | 0.00205 → 0.00295 | 0.016 → 0.0225 |
| train 1030 | — → M | 1.64 → 1.62 | 68 → 69 | 334,274 → 334,980 | 1 → 1 | 0 → 0.00205 | — → 0.00205 | 0.009 → 0.0125 |
| train 1130 | — → C | 1.66 → 1.7 | 68 → 68 | 323,744 → 323,744 | 1 → 1 | 0 → 0.0019 | — → 0.0019 | 0.012 → 0.019 |
| train 2030 | — → H | 1.67 → 1.73 | 68 → 68 | 311,689 → 311,689 | 1 → 1 | 0 → 0.0017 | — → 0.0017 | 0.019 → 0.013 |
| ship 0530 | — → M+A | 3.29 → 3.32 | 51 → 51 | 227,361 → 227,361 | 2 → 2 | 0 → 0.00375 | — → 0.00187 | 0.0225 → 0.022 |
| ship 1630 | S → M+S | 3.28 → 3.34 | 32 → 32 | 155,302 → 155,302 | 2 → 2 | 0.00205 → 0.0047 | 0.00205 → 0.00235 | 0.019 → 0.017 |
| ship 1030 | — → C | 3.22 → 3.22 | 33 → 33 | 222,148 → 222,148 | 2 → 2 | 0 → 0.002 | — → 0.002 | 0.012 → 0.022 |
| ship 2030 | — → H | 3.53 → 3.47 | 29 → 29 | 61,235 → 61,235 | 1 → 1 | 5e-05 → 0.0017 | — → 0.0017 | 0.011 → 0.027 |

- **FPS**：同じ時刻・同じ場所で差は ±0.1 fps 以内（測定の揺れの範囲）。
  - SwiftShader の CPU 描画なので、絶対値は低い（列車の廊下 約 1.7 fps、船の甲板 約 3.3 fps）。
- **draw calls / triangles**：walker が増えても変わらない。
  - 住人の数・メッシュは同じで、歩くかどうかだけが違う。
  - 列車 05:30 の +1 draw call・+1,027 triangles は、S の位置が z 3.42 → 3.47 に変わり、見えるかどうかの境目にある小物が 1 つ入ったため。
- **active AnimationMixer**：movement zone の中で見えている住人の数と同じで、4B → 4C で変化なし。
  - mixer は住人ごとに 1 つのまま。walk は同じ mixer の action。
- **movement update**
  - 1 フレームあたり、walker 1 人で 0.0017〜0.0030 ms、2 人で 0.0038〜0.0047 ms。
  - 1 walker あたり約 0.002 ms で、Phase 4B の S（0.002 ms）と同じ水準。
  - `_tickResidents` 全体も 0.01〜0.03 ms で変わらない。
  - 「avg frame」の値は描画ループ中の `updateMs`（`performance.now` の分解能 0.1 ms 程度）なので、参考値として JSON にだけ残した。
- **重大な performance regression はない。**

## 37. existing tests

repo のルートから `node --test tests/<file>`。

| テスト | baseline | Phase 4C |
|---|---|---|
| residentschedule | 17 PASS | 17 PASS（無変更） |
| residentplacement | 10 PASS | 10 PASS（無変更） |
| residentmovement | 9 PASS | **9 PASS**（assertion を 4 か所更新。下表） |
| roomaccess | 9 PASS | 9 PASS（無変更） |
| scheduleclock | 10 PASS | 10 PASS（無変更） |

**更新した assertion**：旧 Phase の状態を書き込んでいた値だけを変えた。意味（walk の判定・patrol の有無・lane の位置・stationary fallback）は変えていない。

| テスト | 更新前 | 更新後 |
|---|---|---|
| Walk を持つ住人 | C・S・H・Y（A・Sy・M は walk null） | C・S・H・Y・A・Sy・M（D・リンさんは null） |
| movement zone の可否 | S・Y = patrol、A・Sy・M = stationary（no walk clip）、C・H = stationary（no route） | 7 人とも patrol、stationary 0 |
| 経路と静止 slot の距離 | 歩かない住人の slot から離れている | 同じ。ただし、その場所に来ない住人（D は 0 分）の slot は除く（新しい PORT が D の旧 slot `deck-p` を通るため） |
| Corridor の S | z 3.42 の lane、A を stationary の例に | 共有 route z 3.47・route = CORRIDOR、stationary の例は D（walk clip なし） |
| 船の M 05:30 | stationary（walk clip なし） | Y と同じ STARBOARD に同時に置くと guard で静止 → Y が出ると patrol（STARBOARD） |

- `residentmovement.test.mjs` の 1 件目は、GLB を実行場所（cwd）相対で読む。repo の外から実行すると、baseline でも落ちる（既知の性質で、今回の回帰ではない）。今回はすべて repo のルートから実行した。

## 38. new tests

**`tests/residentmovement_phase4c.test.mjs`：22 件すべて PASS**（repo のルートから）

| # | 内容 |
|---|---|
| 1 | 7 resident Walk availability（実 GLB を parse、生成物と一致、3 asset の md5 = 添付、既存 4 GLB 無変更） |
| 2 | D non-walker（Walk・route・WALK_TUNING なし、Corridor / Aft 0 分）、リンさん |
| 3 | movement configuration coverage（missing 0） |
| 4 | Train route coverage（1 本・7 人共有・各分 ≤ 1・指定 11 時刻） |
| 5 | Ship PORT assignment（A・S・C・Sy、+Z 側） |
| 6 | Ship STARBOARD assignment（M・Y・H、-Z 側） |
| 7 | 同時 pair = A+M 120 分・S+M 60 分のみ、同じ route を同時に 2 人 = 0 |
| 8 | PORT / STARBOARD 完全非交差（線分の最短 2.74 m、waypoint どうし > 2.5 m） |
| 9 | A+M route separation（実際の開始位置から 1200 s、3 往復以上、中心線またぎ 0、R の和 + 0.3 m 超） |
| 10 | S+M route separation（同上。PORT 4 人 × STARBOARD 3 人の全組み合わせも） |
| 11 | route と当たり判定（体の箱：向きを変える場所は全姿勢の箱、まっすぐは進行方向 × 横） |
| 12–16 | C / H / A / Sy / M walking（列車・船で patrol、割り当てた route、WALK_TUNING の速さ、placement からの開始、ping-pong） |
| 17 | time transition（§26 の 10 境目 × 2 乗り物。交代待ち 0） |
| 18 | debug.setTime 相当の任意の飛び（12 時刻） |
| 19 | vehicle switch（route の配列を持ち込まない、dispose が他方に影響しない） |
| 20 | movement zone culling（2 人同時に隠す → 進まない → 続きから） |
| 21 | C / H placement の維持と歩き始めの位置 |
| 22 | schedule regression（md5、25,920、Lock 区間、Lock = TSV、occupancy の CSV と全分一致） |

**実ブラウザ：`tests/qa_phase4c_browser.py`**

| part | 内容 | 結果 |
|---|---|---|
| 0 | runtime inventory・stride | 不一致 0 |
| 1 | 21 probe（列車 11・船 10）× 数往復 | 不一致 0 |
| 2 | transitions 20・setTime 22・culling 2・vehicle switch 4 | 不一致 0 |
| 3 | interaction 14 | 不一致 0 |
| 6 | visual QA 88 枚 | 下記 |
| 全体 | | **mismatches 0・page errors 0** |

**visual QA**（`qa/phase4c/walk_{train,ship}_{C,H,S,Y,A,Sy,M}_{side,oblique,front}_{n}.jpg`）

- C・H は、列車・船それぞれ 4 コマ × side / oblique / front の 12 枚ずつを見て確認した。
  - forward walking（進行方向へ歩く）
  - correct facing（正面図で顔がカメラ側）
  - no leg inversion（膝・足首の反転なし。左右の脚が交互）
  - no floating（足裏が床）
  - no sliding catastrophe
- 他の 5 匹は side / oblique × 2 コマ。
- probe ごとの区画全体の before / after も `qa/phase4c/{train,ship}_{HHMM}_*.jpg` にある。

## 合格条件の対応表

| # | 条件 | 結果 | 根拠 |
|---|---|---|---|
| 1 | baseline ZIP を唯一の baseline | PASS | §1–2 |
| 2 | 4 REPORT を読み込む | PASS | §14–21（既知値）、§11–13（schedule / occupancy） |
| 3 | schedule を変更しない | PASS | §35（md5） |
| 4 | Lock を変更しない | PASS | §32 |
| 5–7 | Sy / A / M Walk 正式統合 | PASS | §4–6 |
| 8 | C Walk 有効化 | PASS | §6・§14・§22–23 |
| 9 | S Walk 維持 | PASS | §15 |
| 10 | H Walk 有効化 | PASS | §6・§16 |
| 11 | Y Walk 維持 | PASS | §17 |
| 12 | 7 匹すべて歩行 | PASS | §6・§22–23 |
| 13 | D は非 Walk | PASS | §7 |
| 14 | Train Corridor 同時最大 1 | PASS | §8・§35 |
| 15 | Train は 1 route | PASS | §8 |
| 16 | Ship Aft 同時最大 2 | PASS | §35 |
| 17 | Ship は PORT / STARBOARD の 2 route | PASS | §9–10 |
| 18 | 完全非交差 | PASS | §10・§12・§24–25 |
| 19 | A+M collision = 0 | PASS | §24 |
| 20 | S+M collision = 0 | PASS | §25 |
| 21 | turning point collision = 0 | PASS | §24–26 |
| 22 | C tuning を実測 | PASS | §14 |
| 23 | H tuning を実測 | PASS | §16 |
| 24 | S/Y tuning regression なし | PASS | §15・§17 |
| 25 | A/Sy/M 既知 tuning を反映 | PASS | §18–20 |
| 26 | missing movement config = 0 | PASS | §6 |
| 27 | wall collision = 0 | PASS | §26 |
| 28 | railing collision = 0 | PASS | §26 |
| 29 | floor fall = 0 | PASS | §26 |
| 30 | route teleport = 0 | PASS | §26 |
| 31 | resident overlap = 0 | PASS | §26 |
| 32 | animation error = 0 | PASS | §26 |
| 33 | NaN = 0 | PASS | §26 |
| 34 | schedule transition 正常 | PASS | §27 |
| 35 | debug.setTime 正常 | PASS | §28 |
| 36 | vehicle switch 正常 | PASS | §29 |
| 37 | hidden-zone pause / resume 正常 | PASS | §30 |
| 38 | collider 追従正常 | PASS | §31 |
| 39 | dialogue regression なし | PASS | §31・§35 |
| 40 | Lock regression = 0 | PASS | §32 |
| 41 | Door regression = 0 | PASS | §33 |
| 42 | Warp regression = 0 | PASS | §33 |
| 43 | placement regression = 0 | PASS | §34 |
| 44 | schedule regression = 0 | PASS | §35 |
| 45 | existing tests PASS | PASS | §37 |
| 46 | new tests PASS | PASS | §38 |
| 47 | 重大な performance regression なし | PASS | §36 |
| 48 | 入力 8 ファイルを変更しない | PASS | §1 |
| 49 | 完成 ZIP | PASS | `dht-express-phase4c-seven-walkers.zip` |
| 50 | REPORT | PASS | 本書 |

## 39. 残存 issue

1. **列車の西端の折り返しの余裕が小さい**
   - C1（-5.80, 3.47）で向きを変える間、A・Sy・Y の体の箱と内側の壁（z 3.10）の距離は最小 3〜4 cm。
   - 当たりは 0（2 step ごとの判定で確認）だが、体の大きい住人を将来追加する場合は、route を z 3.55 付近へ寄せる余地がある。
   - D の Corridor の slot（z 3.70〜）は現在使われていないので、寄せても問題はない。
2. **船の歩き始めの位置が遠い**
   - C・S・A・H・M は、Phase 4A の静止 slot（ベンチ）が割り当てた route と反対の舷にある。そのため、甲板に現れるときの開始位置は slot から 3.4〜4.4 m 離れる。
   - schedule の境目の瞬間配置と同時なので、歩行中の teleport ではない。
   - slot を route 側へ移すと placement の変更になるので、指示どおり変えていない。
3. **船の曲がり角で向きの差が最大 70°**：90° の角では、体を回しながらゆっくり進む（Phase 4B と同じ設計）。滑りはないが、角で一瞬スピードが落ちる。
4. **Y の接地**：±2.5 cm と前足の stance の滑り（中央値 0.045 m/s）は、Phase 4B の既知値のまま（dog.glb は無変更）。
5. **Walk 中の尾・耳**：A・Sy・M は Walk に尾・耳の track がない。歩く間は rest に戻る（各 REPORT の既知事項）。tail_wag との重ね再生はしていない。
6. **歩様**：A・Sy・M は Y の斜め順の四足歩行（猫・虎・兎専用の歩き方ではない）。
7. **headless の FPS**：性能の絶対値は SwiftShader（CPU）の値。GPU 環境では別途の確認が要る（比較は同条件）。

## 40. 次フェーズ候補

1. 列車 CORRIDOR の z を 3.55 付近へ寄せる（D の slot が使われないので可能）。端の折り返しの余裕を 10 cm 以上にする。
2. 船の静止 slot を、割り当てた舷の route の近くへ（placement の改定として承認が要る）。
3. Walk と tail_wag / ear_twitch の上半身の重ね再生（layer / additive）。
4. 曲がり角で、内側へ少し先回りする smoothing（現状は角で減速して向きを変える）。
5. Dさんの屋外 3D 観光地用の Walk（別フェーズ）。
6. GPU 実機（モバイル含む）での 7 walker の性能確認。
