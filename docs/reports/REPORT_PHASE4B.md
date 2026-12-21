# REPORT Phase 4B — 既存 AnimationClip の棚卸し ＋ Corridor / Aft Observation Deck での waypoint 移動

GLB に実在する walk clip を持つ住人だけが、列車の Corridor と船の Aft Observation Deck を固定 waypoint で往復するようにしました。walk clip が無い住人は、Phase 4A の置き場所で静止させています（stationary fallback）。

```text
schedule（resolver。分の変化・乗車・setTime のときだけ）
  → location → Phase 4A placement（ResidentPlacer）
  → movement zone（train: Corridor / ship: Aft Observation Deck）？
  → GLB に使える walk clip がある？（data/residentanimations.js：GLB の棚卸しから生成）
       yes → 固定 waypoint を ping-pong（ResidentMover）／ no → Phase 4A の置き場所で静止（stationary fallback）
```

新しい AnimationClip・procedural walk・retarget・IK・滑る置物は作っていません。使っているのは、既存 clip の再生・停止と timeScale の変更だけです。

---

## 1. Animation Inventory（全 9 人。GLB の実データから）

### 1-1. 調べ方
- `tools/glb_anim_inventory.mjs` で、GLB の JSON / BIN チャンクを直接読みました（three.js は使っていません）。
  - **skeleton**：skin の joints から、骨の数と根の骨を求めました。
  - **clip**：AnimationClip ごとに次の値を取りました。
    - 名前と duration（sampler の入力の min〜max）
    - channel の種類（translation / rotation / scale / morph weights）
  - **ループ可能か**：最初と最後のキーフレームの差を測りました（回転は角度、移動は距離）。
  - **root motion**：骨格の根と腰の translation について、正味の移動量（最初と最後の差）と水平の振れ幅を測りました。
- idle・walk の判定は `classify()` で行いました。名前を決め打ちせず、clip の中身で判定しています。
  - **idle（runtime）**：`characters.js` の `_seatAnimal` と同じ選び方です。`['SitIdle', 'Sit', 'Idle', 'idle']` の順で、GLB にある最初の clip を選びます。
  - **walk**：次の条件をすべて満たす clip だけを使います。
    - 名前に walk を含む
    - ループできる（最初と最後の差が 1° 未満・1 cm 未満）
    - root motion が無い（根と腰の正味の移動が 1 cm 未満、水平の振れが 5 cm 未満）
- 結果は生成ファイル `js/interior/data/residentanimations.js` と `qa/phase4b/animation_inventory.json` に書き出しました（`node tools/emit_resident_animations.mjs`）。
- runtime では、GLB を読み込んだときに一度だけ `RoomCharacter.clips`（名前 → clip）と `anim`（mixer・idle・walk の action）を記録します。毎フレーム clip を探すことはしません。
- 実ブラウザでも、9 人全員の GLB が読み込めることを確認しました。runtime の clip 一覧は生成ファイルと一致し、再生中の idle も表と一致しました。
  - resident missing 0・GLB load failure 0・clip inventory failure 0（列車・船の両方）

### 1-2. 一覧

| Resident | GLB | 骨（根） | Clips（duration） | Idle（runtime で再生） | Walk | Root Motion | Phase 4B |
|---|---|---|---|---|---|---|---|
| リンさん (rin) | rin.glb | 64（root）・morph 54 | **なし（0 clip）** | なし（骨を回した座り姿勢。mixer 無し） | no | – | 対象外（movement zone に来ない） |
| Cさん (monkey) | monkey.glb | 24（Root） | Idle 4.00 / **Walk 1.00** / Sit 4.00 / SitDown 1.40 / SitIdle 6.00 / StandUp 1.40 / Expr_Blink 0.30 / Expr_MouthOpen 1.20 / Expr_Smile 1.60 | SitIdle | yes | in-place（腰の揺れ 1.4 cm・正味 0） | 対象外（movement zone に来ない） |
| **Sさん (squirrel)** | squirrel.glb | 27（Root） | Idle 4.00 / **Walk 0.60** / Sit 4.00 / SitDown 1.30 / SitIdle 6.00 / StandUp 1.30 / Expr_* | SitIdle | **yes** | in-place（0.8 cm・正味 0） | **eligible（patrol）** |
| Hさん (duck) | duck.glb | 22（Root） | Idle 4.00 / **Walk 0.70** / Sit 4.00 / SitDown 1.20 / SitIdle 6.00 / StandUp 1.20 / Expr_* | SitIdle | yes | in-place（2.4 cm・正味 0） | 対象外（movement zone に来ない） |
| **Yさん (dog)** | dog.glb | 31（Root） | Idle 2.00 / Sit 2.40 / SitIdle 2.00 / Stand 0.03 / TailWag 1.00 / **Walk 1.07** | SitIdle | **yes** | in-place（0.8 cm・正味 0） | **eligible（patrol）** |
| Aさん (cat) | hachiware_cat.glb | 32（root） | idle 4.00 / blink 0.37 / tail_wag 2.00 | idle | **no** | – | **walk clip unavailable → stationary fallback** |
| Dさん (pony) | kouma.glb | 31（root） | idle 4.00 / tail_wag 1.20 / blink 0.33 | idle（v14 から首・頭・耳だけの `idle-upper`。伏せ姿勢は quadpose.js） | **no** | – | **walk clip unavailable → stationary fallback** |
| Syさん (tiger) | baby_tiger.glb | 33（root） | idle 3.00 / tail_wag 1.20 / blink 0.60 | idle | **no** | – | **walk clip unavailable → stationary fallback** |
| Mさん (rabbit) | rabbit.glb | 26（hips） | idle 4.00 / blink 0.36 / ear_twitch 1.20 / nose_twitch 0.80 | idle | **no** | – | **walk clip unavailable → stationary fallback** |

補足
- Walk 以外で名前に walk を含む clip はありません。
- 4 つの Walk はどれも、ループの継ぎ目が 0.05° 以下・0 cm でした。
- Sit / SitDown / StandUp は最初と最後の姿勢が違い（47〜92°）、ループできない clip です。Phase 4B では使いません。
- **Phase 4B eligible**：Sさん・Yさん
  - schedule で movement zone に来る住人は Sさん・Yさん・Aさん・Dさん・Syさん・Mさんです。そのうち、使える walk clip があるのはこの 2 人だけです。
- **stationary fallback**：Aさん・Dさん・Syさん・Mさん（walk clip unavailable → stationary fallback）
  - Phase 4A の置き場所で静止し、既存の idle のままです。滑らせず、起こしもしません。
- Cさん・Hさんは Walk を持っていますが、schedule で movement zone に来ないので歩かせません。
- リンさんも変更していません。

---

## 2. 歩きの速さ・再生速度（実ブラウザで測定）

各 Walk clip を timeScale 1 で 1 周サンプリングし、その住人の scale で、**接地している足が体に対して後ろへ動く速さ**（stance）を測りました（`qa_phase4b_browser.py` part 0）。足が床の上で滑らない移動速度は、stance × timeScale です。

| Resident | clip | stance（測定値） | timeScale | 移動速度 | 実測した足の滑り（接地中の足の床に対する速さ。3 往復分の中央値 / 75%） |
|---|---|---|---|---|---|
| Sさん | Walk 0.60 s（後ろ足の Toes_L/R。二本足の小走りで、前足は 12 cm 浮いている） | 0.110 m/s | **1.2** | **0.134 m/s** | 0.001 / 0.011 m/s（列車）・0.001 / 0.054 m/s（船。U 字の曲がり角を含む） |
| Yさん | Walk 1.07 s（後ろ足 0.205〜0.210・前足 0.144〜0.148 m/s。前後で歩幅の違う clip） | 前後の平均 0.178 m/s | **1.2** | **0.213 m/s** | 0.045 / 0.085 m/s（前後の歩幅の差の分。後ろ足は少し前へ、前足は少し後ろへ滑る） |

- timeScale は 1.2 です。両方とも原寸のままだと体の大きさの割に遅く見えたので、少し速めました。極端な値ではありません。
- 曲がり角と折り返しでは、移動と再生をいっしょに落とします。
  - 移動速度：向きのずれ θ に応じて cos θ 倍（90° 以上なら 0）
  - 再生速度：0.55〜1.0 倍（実際の timeScale は 0.66〜1.2）
  - その場で横滑りしたり、足が空回りしたりしません。
- **接地**：大きさ（scale）は変えていません。歩きの姿勢の高さは、Walk を 1 周サンプリングして決めました。
  - 各コマの「いちばん低い点」の、最低と最高の中間を床（y = 0）にしています。
  - Yさんの Walk は、前足の先が 1 周の中で約 5 cm 上下する clip です。中間に合わせることで、沈み・浮きとも約 2.5 cm 以内に収めました。
  - Sさんはほぼ一定（1 mm）です。
  - これは位置の調整だけで、clip は変えていません。

---

## 3. Waypoint 構造（`js/interior/residentmovement.js`）

- `MOVEMENT_ROUTES[vehicle][residentId] = [[x, z], …]`：住人ごとの固定の折れ線（route variant = lane）です。NavMesh・A* は使っていません。
  - 端に着いたら `dir` を反転し、その場で向きを変えてから逆向きに戻ります（ping-pong）。P0 への teleport はしません。
- 開始位置は、Phase 4A の置き場所（その住人の slot）を経路へ投影した点です。向きは経路の中央の方です。乱数は使っていないので、reload しても毎回同じです。
- 進み具合（弧長 `s`・`dir`・折り返し中か）は、室内インスタンスの `ResidentMover.patrols` に住人ごとに保存しています。
- 座標は、実ブラウザで書き出した当たり判定（扉・壁・手すり・係船柱・旗竿・ベンチ）、Phase 4A の静止している住人の slot、zone の範囲から決めました。

### 列車 Corridor（zone x -8〜9・z 2.98〜4.3）

| | waypoints（x, z） | 長さ |
|---|---|---|
| Sさん | (-6.0, 3.42) → (-3.72, 3.42) → (0.6, 3.42) → (4.92, 3.42) → (8.1, 3.42) | 14.1 m |
| Yさん | (-5.8, 3.47) → (-3.72, 3.47) → (0.6, 3.47) → (4.92, 3.47) → (8.0, 3.47) | 13.8 m |

- lane（z 3.42 / 3.47）の位置
  - 個室の扉の当たり判定（z 2.94〜3.2）と、左舷の壁ぎわ（z 3.95）の間です。左舷の壁ぎわには、Phase 4A の静止している住人（Syさん -5.6・Aさん -1.2・Mさん 6.6）がいます。
  - 仔馬の当たり判定（x 2.17〜3.33・z 3.70〜4.26）にも掛かりません。Yさん（体の幅 ±0.13 m）が通っても 0.1 m 空きます。
- 経路の端
  - 西端 x -6.0：x -6.54 から先は View Room への通路と階段なので、そこには入りません。
  - 東端 x 8.0〜8.1：Dining & Lounge の扉（x 8.94〜9.22）の手前です。
- 中間の waypoint は、各扉の前（Room1 x -3.72・Room2 0.6・Room3 4.92）に置いています。扉の中には入りません。

### 船 Aft Observation Deck（甲板 x 14.85〜19.93・z -1.48〜9.62）

| | waypoints（x, z） | 長さ |
|---|---|---|
| Sさん | (18.9, -0.65) → (16.75, -0.65) → (16.75, 4.07) → (16.75, 8.75) → (18.9, 8.75) | 13.7 m |
| Yさん | (18.6, -0.35) → (17.05, -0.35) → (17.05, 4.07) → (17.05, 8.45) → (18.6, 8.45) | 11.9 m |

- 形は U 字です。甲板のベンチ（x 15.45〜16.05。Aさん・Mさん・Syさんが座る）と、伏せている仔馬（x 17.62〜18.78）の間を船首尾方向へ歩き、両端で船尾側へ曲がります。
- 手すり（z -1.48 / 9.62）・船尾の手すり（x 19.93）・係船柱（x 19.55〜）・旗竿から 0.6 m 以上離しました。海上・航跡・船体の外・Dining の中には入りません。
- 経路の床の高さは y = 0 です（`ROUTE_FLOOR_Y`）。Sさんの Phase 4A の置き場所はベンチ（y 0.47）ですが、歩くのは甲板の床の上です。
  - 最初の実行で、ベンチの高さのまま歩いていたのを QA で見つけて直しました。

### 同時に歩く住人
- 現行の schedule では、Sさん（05:00〜05:59 / 15:00〜16:59）と Yさん（07:00〜09:59）は、同じ movement zone に同時にいません。
- それでも、住人ごとに別の lane と別の開始位置を持たせています。将来同時になっても、同じ経路を同じ位相で重ねて歩くことはありません。

---

## 4. 実装

### 4-1. 構造（既存を優先）
- 位置と向きは、住人の Group（Phase 4A の placement root）へ書きます。骨（root bone）は書き換えていません。
  - `ResidentMover._apply`：`c.group.position` と `c.seat` を更新し、`c.facing` に進む方向を入れます。
- 向きの補間は、既存の `rotation.y += wrap(facing - rotation.y) × damp(5)` をそのまま使っています。折り返しの 180° も、約 0.5 秒でその場で回ります。
- **AnimationMixer は住人に 1 つのまま**です。walk は同じ mixer の別の action です。
  - mixer の update は、既存の `RoomCharacter.update` の 1 か所だけです。update 経路は `TrainInterior._tickResidents` にまとめ、QA もこの経路を呼んでいます。
  - 実ブラウザで、見えている住人の mixer の update が 20 フレームで 20 回（1 フレーム 1 回）であることを確認しました。二重 update はありません。
- **action の切り替え**（`RoomCharacter.setWalking`）
  - idle ↔ walk を切り替えるのは schedule の境目だけで、そのとき Phase 4A の瞬間配置も同時に行います。そのため action も瞬間に切り替えています（fade 0：`from.stop()`・`to.reset().play()`）。
  - 同時に 100 % の weight で再生される action はありません（実ブラウザで weight を確認）。
  - 短いクロスフェード（fade > 0）の経路も用意していますが、今は使っていません。
- `prepareWalk()`：walk の action を作り、接地の位置を測ります。walk zone に初めて入ったときに 1 回だけ実行します。

### 4-2. いつ切り替わるか
- `ResidentPlacer`（Phase 4A）が住人を置いたときだけ切り替わります。
  - 置くタイミングは、分の変化・乗車・`DHT.debug.setTime` のときです。
  - そのとき `_placeResident(c, seat, zone, location)` → `ResidentMover.onPlaced(c, location)` が呼ばれ、patrol の開始・停止を決めます。
  - schedule は毎フレーム引きません。
- **static → movement**：Phase 4A の置き場所を経路へ投影した点へ瞬間配置し、Walk を開始します。
- **movement → static**：patrol をやめ、walk を止めて idle に戻します。Phase 4A の置き場所（Room など）へ瞬間配置し、zone ownership と dialogue を更新します。
- walk clip の無い住人は `stationary`（Reason: no usable walk clip）になり、位置は Phase 4A のままです。
- GLB の読み込み前に movement zone に置かれた場合は `pending` になり、読み込み後に patrol を始めます。
- 進み具合は描画の dt で進めます。`?time=0530` のように schedule の時刻を固定していても歩き続けます。

### 4-3. culling・Room Lock
- `ResidentMover.update` で動かすのは、**見えている（zone が描かれている）・歩いている住人だけ**です。
- 見えない間は、進み具合を保存したまま止めます。mixer も既存のとおり止まります。
- zone ownership は movement zone（`corridor` / `aft`）です。元の部屋の Room Lock では止まりません。
  - 例：船 08:30 は Room4 が LOCK ですが、Yさんは甲板を歩き、Dさんは甲板で静止しています。

### 4-4. interaction
- 話しかける位置は、毎フレーム `_layoutCharacter(c)` でモデルに合わせます。Sさん・Yさんには体の当たり判定が無いので、プレイヤーを押し出しません。
- 会話の中身は、今の schedule の `state.dialogue` です。
- 会話中も歩き続けます。そのとき、プレイヤーの方へ体を回さず、進む方向を向いたままにしています（横滑りしないため）。会話中に止める機能は Phase 5 へ回しました。

### 4-5. Debug（`?debug=1`）
- SCHEDULE DEBUG の住人の詳細欄に、次の 2 行を出します。

  ```
  Schedule: Corridor · Actual Zone: corridor (owner corridor) · Placement: train/corridor/corr-b/S ✓
  Movement: patrol · Animation: Walk · Waypoint: 1 → 2 · Speed: 0.13 m/s · timeScale 1.2
  ```

  静止する住人は、2 行目が次のようになります。

  ```
  Movement: stationary · Reason: no usable walk clip · Animation: idle
  ```

- 更新は既存の 1 秒タイマーで、変わったときだけ行います。
- `DHT.debug.placementMarkers(true)` で、Phase 4A の置き場所の印に加えて、waypoint（黄色の線と点）も出ます。通常表示では作りません。

### 4-6. cleanup
- `dispose()` で、`ResidentMover` の patrol と status を破棄し、Debug の印（route の線を含む）も破棄します。
- action は既存の mixer の中にあり、モデルと一緒に破棄されます。
- 列車と船は別の室内インスタンスなので、route の状態は持ち越しません。

---

## 5. QA 結果

### 5-1. 自動テスト（Node：`node --test tests/*.test.mjs` → **55 / 55 pass**。新規 9 件は `tests/residentmovement.test.mjs`）

| 検証 | 結果 |
|---|---|
| Animation Inventory：9 人の GLB を解析し、生成ファイルと一致 | resident missing **0**・GLB load failure **0**・clip inventory failure **0** |
| walk の判定を GLB の実データで行っているか | Walk を持つのは C・S・H・Y の 4 人で、どれも in-place。リンさん・A・D・Sy・M は walk なし |
| **movement mapping：2 乗り物 × 1440 分 × 9 人 = 25,920 件** | movement zone に入るのは列車・船とも各 1,140 分×人（patrol 360・stationary 780）です。walk 可否は全件で決まり、**unknown movement state 0** でした |
| 経路が zone の中にあり、静止している住人の slot・扉・手すりから離れている | OK（5 cm ごとに検証） |
| ping-pong：端で反転し、1 ステップの移動が速さ × dt を超えない（teleport なし）。2 回実行して同じ軌跡（乱数なし） | OK |
| 速さ = stance × timeScale、timeScale が 0.8〜1.3 | OK |
| `ResidentMover` のモック | Corridor の S → patrol、A → stationary、Room → static（walk 停止）。見えない間は進まない。船は Aft のみで、船の経路を使う |
| Phase 1〜4A の既存テスト 46 件 | すべて pass |

### 5-2. 実ブラウザ QA（Chrome + SwiftShader。`tests/qa_phase4b_browser.py`。結果は `qa/phase4b/phase4b_qa_results.json`）
全体を通して、**不一致 0 件・ページ例外 0 件**でした。

#### 重点時刻（§41・§42）：05:30・08:30・15:30・17:30・22:30・02:30 × 列車・船

| 時刻 | 列車 Corridor | 船 Aft Observation Deck |
|---|---|---|
| 05:30 | **Sさん patrol（Walk）**・Aさん / Mさん stationary | **Sさん patrol**・Aさん / Mさん stationary（ベンチ） |
| 08:30 | **Yさん patrol**・Dさん stationary（伏せ） | **Yさん patrol**・Dさん stationary（Room4 は LOCK でも甲板で表示・更新） |
| 15:30 | **Sさん patrol** | **Sさん patrol** |
| 17:30 | Aさん stationary | Aさん stationary |
| 22:30 / 02:30 | Syさん stationary | Syさん stationary（Room4 の Lock とは無関係に表示） |

各時刻について、次のすべてを確認しました。
- Phase 4A の検査（schedule location == zone ownership == 実位置の区画、話しかける位置の追従、culling、二重表示なし）
- movement の状態
- action の weight：patrol 中は Walk が 1・idle が 0、static / stationary の住人は Walk が 0

#### route collision QA（実際の update 経路 `_tickResidents` を dt 0.05 で進める）
- 列車は 660 秒、船は 640 秒進めました。Sさんで 3 往復（折り返し 6 回）、Yさんで 5〜5.5 往復（折り返し 10〜11 回）です。
- 0.5 秒ごとに、モデルの実際の形（`Box3.setFromObject(body, true)`）で検査しました。サンプル数は 1,280〜1,320 です。

| | 列車 S（05:30 / 15:30） | 列車 Y（08:30） | 船 S（05:30 / 15:30） | 船 Y（08:30） |
|---|---|---|---|---|
| wall penetration | 0 | 0 | 0 | 0 |
| door penetration（扉の当たり判定との交差） | 0 | 0 | – | 0 |
| railing crossing（手すり・係船柱・旗竿） | – | – | 0 | 0 |
| floor fall（Box3 の下端が ±3.5 cm を超える） | 0 | 0 | 0 | 0 |
| zone を出る | 0（corridor のみ） | 0 | 0（aft のみ） | 0 |
| 静止している住人との重なり（xz） | 0（最小の中心間距離 0.51 m） | 0（0.51 m・仔馬） | 0（0.95 m） | 0（1.15 m・仔馬） |
| teleport（1 ステップの最大移動） | 6.7 mm（= 0.134 × 0.05） | 10.7 mm（= 0.213 × 0.05） | 6.7 mm | 10.7 mm |
| 両端に到達して反転 | 6 回 | 10 回 | 6 回 | 11 回 |

#### 実時間の観察（§57・§58。`?debug=1&time=0530` など、時刻は固定）
- 通常の描画ループのまま 12 秒観察しました。
- 歩く住人の位置は毎回変わっていました（headless は 1 fps 前後で、dt は 0.1 秒で頭打ちのため、移動量は小さめです）。
  - 列車：S 0.25〜0.27 m・Y 0.43 m
  - 船：S 0.51〜0.54 m・Y 0.77 m
- **zone ownership は変わりませんでした**。
- 歩かない住人の位置は、12 秒間まったく変わりませんでした（滑らない）。

#### runtime 切り替え（§60・§61。`DHT.debug.setTime`。列車・船とも同じ結果）

| setTime | 結果 |
|---|---|
| 04:59 → **05:00** | Sさん：Room2 → Corridor / Aft の経路へ瞬間配置し、patrol（Walk）開始。Aさん・Mさんは stationary |
| 05:59 → **06:00** | Sさん：walk 停止 → idle（SitIdle）、Phase 4A の置き場所（Room2）へ、zone ownership = room2、dialogue も 06:00 の state へ |
| 06:59 → **07:00** | Yさん patrol 開始 |
| 09:59 → **10:00** | Yさん walk 停止 → Room へ。Dさんは 10:00 も stationary |
| **15:00** / **17:00** | Sさん patrol 開始 / 停止 |

各ステップは、setTime の直後と 0.6 秒進めた後の 2 回評価し、不一致は 0 件でした。

#### culling（§33・§34）
- 15:30 に、列車ではラウンジ、船では廊下に移動し、Dining & Lounge の扉を閉めました。
- 扉を閉めている間
  - Sさんは描かれません。
  - **進み具合 s は 3.8814 のまま変わりません**（mover が動かした人数 0、mixer も停止）。
- 戻ると、保存した s から再開しました（列車 3.8814 → 4.0154、船 4.2814 → 4.4154）。

#### vehicle 切替（§62）
（QA スクリプト側の 2 点の修正後の結果です。どちらも実装の不具合ではありませんでした）
- 最初の実行では、同じページで先に船へ乗っていたため、船の Sさんが**船自身の**進み具合から再開しました。これは正しい動きでしたが、スクリプトがそれを不一致と判定していました。
  - 船の室内を初めて作るページで確かめるよう直しました。
- 乗車の待ち時間の間に進んだ分（約 3 cm）を許容するよう、判定の許容幅を 0.5 m にしました。
- 列車で Sさんを歩かせ（s = 6.28・x 0.28）、MAP → 船へ移りました。
- 船の Sさんは、**船の経路**の上で、**船の Phase 4A の置き場所を投影した点**（s = 4.00）から歩き始めました（`aft`、(16.75, 0, 1.23)）。列車の進み具合は持ち越していません。

#### interaction（§36・§37）
- 列車・船の両方で、05:30 の Sさん・08:30 の Yさん（どちらも歩いている）に近づいて話しかけました。
  - セリフは今の `state.dialogue` と一致しました。
  - 会話中も歩き続け、会話の枠は開いたままでした。
  - 話しかける位置と Group の位置は、`c.seat` と一致していました。
- stationary fallback の Aさん・Mさん（05:30）、Dさん（08:30）にも話しかけられ、セリフは一致しました。移動はしていません。

#### mobile（§67 相当。タッチ UI、縦 390×844・横 844×390、船 08:30）
- 現在地メニューをタップして Aft Observation Deck へ移動しました。
- Yさん patrol・Dさん stationary で、8 秒の間に Yさんが動きました（縦 0.89 m・横 0.58 m）。
- Room4 の項目は 🔒 disabled のままでした。

### 5-3. performance（§67。Phase 4A ビルドと同じ条件で比較。movement zone に立ち、5 秒間の平均。SwiftShader）

| 条件 | build | FPS | draw calls | triangles | 更新中の mixer | 歩いている住人 | movement update |
|---|---|---|---|---|---|---|---|
| 列車 05:30 | 4A | 1.25 | 78 | 494,775 | S・A・M | – | – |
| | **4B** | 1.19 | 78 | 495,783 | S・A・M | S | 0.033 ms/フレーム |
| 列車 08:30 | 4A | 1.10 | 74 | 442,344 | Y・D | – | – |
| | **4B** | 1.13 | 73 | 438,816 | Y・D | Y | 0.067 ms/フレーム |
| 列車 15:30 | 4A / **4B** | 1.29 / 1.25 | 69 / 69 | 337,627 / 337,627 | S / S | – / S | 0.086 ms/フレーム |
| 船 05:30 | 4A / **4B** | 2.38 / 2.45 | 54 / 54 | 298,458 / 298,458 | S・A・M | – / S | 0.031 ms/フレーム |
| 船 08:30 | 4A / **4B** | 2.53 / 2.50 | 34 / 33 | 188,043 / 188,041 | Y・D | – / Y | 0.054 ms/フレーム |
| 船 15:30 | 4A / **4B** | 2.63 / 2.58 | 30 / 30 | 86,350 / 86,350 | S | – / S | 0.050 ms/フレーム |

- FPS・draw calls・三角形数・mixer の数は、Phase 4A と同じです（±数 %。SwiftShader の測定誤差の範囲）。
  - 三角形数がわずかに違うのは、歩いている住人の位置が違うためです。
- `ResidentMover.update` の単体コストは、1 人分の 1 フレームで 0.003〜0.012 ms です。
- 毎フレーム行うのは、見えていて歩いている住人の位置と向きの更新だけです。schedule・waypoint・clip の検索・DOM の生成はしていません。

### 5-4. 回帰（Phase 4A・Phase 3 の QA スクリプトを Phase 4B のビルドでそのまま再実行）

| スクリプト | 範囲 | 結果 |
|---|---|---|
| `tests/qa_phase4a_browser.py` parts 1・3・4 | 12 時刻 × 列車・船 × 9 人（216 件。下の項目を含む）、interaction、mobile | **不一致 0 件・ページ例外 0 件**（`qa/phase4b/regression_phase4a/`） |
| `tests/qa_phase3_browser.py` parts 1・2・4・5 | 02:30・08:30 × 列車・船（下の項目を含む）、player-inside（列車 Room3・船 Room2・Room4）、mobile 縦横、regression の URL 4 種 | **不一致 0 件・ページ例外 0 件**（`qa/phase4b/regression_phase3/`） |

Phase 4A のスクリプト（parts 1・3・4）で確認した項目
- schedule location == zone ownership == 実位置
- Box3 の重なり・家具・床
- Lock の部屋の culling
- 12:30 / 18:30 の Dining の配置

Phase 3 のスクリプト（parts 1・2・4・5）で確認した項目
- Room Lock・Door（扉まで歩く）・Warp
- regression の URL 4 種：パラメータなし・`?debug=1&time=2500`・`?time=0230&timeMode=day&km=1500`・`?time=0830`
- regression の URL で見た項目：hologram・timeMode・`?km`

- movement zone 以外（Room / Dining / View Room）の配置と、12:30・18:30 の Dining の配置は、Phase 4A と同じでした。
- Phase 4A の検査は、歩いている Sさん・Yさんについても通りました。
  - 歩いている間も `c.seat`・Group・話しかける位置が一致し、zone は corridor / aft のままでした。

---

## 6. スクリーンショット・ログ（`qa/phase4b/`）

| ファイル | 内容 |
|---|---|
| `train_{0530,0830,1530,2230}_corridor_{before,after}.png` | 列車 Corridor。before → 実際の update 経路で 6 秒 → after（同じ構図。`?debug=1` の waypoint は黄色の線）。`train_*_east.png` は東側から |
| `ship_{0530,0830,1530,2230}_aft_{before,after}.png` | 船 Aft Observation Deck。同上 |
| `phase4b_qa_results.json` の `shots` | 上の before / after の位置のログ（例：列車 08:30 Yさん x 7.459 → 5.940（1.52 m）・Dさん 0 m、船 05:30 Sさん 0.956 m・Aさん / Mさん 0 m） |
| `phase4b_qa_results.json` の `focus.*.track` | 経路の軌跡（1.5 秒ごとの x, z, 向き, s） |
| `*_0830_talk_walking.png` | 歩いている Yさんとの会話 |
| `mobile_{portrait,landscape}_ship_0830_aft.png` | モバイル |
| `animation_inventory.json` / `inventory_static.json` / `movement_mapping.json` | 棚卸しの全データ・25,920 件の movement mapping |

---

## 7. 変更ファイル一覧（Phase 4A → Phase 4B）

| ファイル | 種別 | 内容 |
|---|---|---|
| `js/interior/residentmovement.js` | 新規 | `MOVEMENT_LOCATIONS`・`MOVEMENT_ROUTES`・`WALK_TUNING`・`ROUTE_FLOOR_Y`・`movementEligibility`・経路の計算・`ResidentMover` |
| `js/interior/data/residentanimations.js` | 新規（生成） | 9 人の AnimationClip の棚卸し（idle / walk / root motion） |
| `tools/glb_anim_inventory.mjs` / `tools/emit_resident_animations.mjs` | 新規 | GLB の解析・判定・生成 |
| `js/interior/characters.js` | 変更 | 読み込み時に clip と action を記録（`clips` / `anim`）。`prepareWalk`（接地の測定）・`setWalking`・`setWalkRate`・`currentClip`。歩きの接地位置の補間 |
| `js/interior/train.js` | 変更 | `ResidentMover` の生成・破棄。`_placeResident` に location を渡して `onPlaced`。住人の毎フレームの処理を `_tickResidents` にまとめた（mover → mixer → 向き）。歩いている住人は会話中も進む方向を向く。waypoint の Debug 表示 |
| `js/interior/residentplacement.js` | 変更 | `_placeResident` に schedule location を渡す（3 か所） |
| `js/scheduledebug.js` | 変更 | Movement / Animation / Waypoint / Speed の行 |
| `tests/residentmovement.test.mjs` | 新規 | 単体テスト 9 件 |
| `tests/qa_phase4b_browser.py` | 新規 | 実ブラウザ QA（inventory・stride・重点時刻・collision・runtime・culling・vehicle 切替・interaction・ownership・mobile・performance・証拠画像） |
| `qa/phase4b/*` | 新規 | QA の結果 |
| `REPORT_PHASE4B.md` / `changed_files_phase4b.txt` | 新規 | 本書・変更一覧 |

次のものは変更していません。
- `ship.js`・`roomaccess.js`・`residentschedule.js`・GLB・CSS

---

## 8. Phase 5 へ残した課題
- **walk clip の無い Aさん・Dさん・Syさん・Mさん**：今は movement zone でも静止しています（stationary fallback）。
  - 歩かせるには、GLB 側に walk clip を追加する必要があります。Phase 4B では作っていません。
- Yさんの Walk は前足と後ろ足の歩幅が違う clip です（後ろ足 0.21・前足 0.15 m/s）。
  - そのため、どの速さにしても足が少し滑ります（中央値 0.045 m/s）。
  - 前足の先も 1 周の中で約 5 cm 上下するので、接地は中間に合わせています。
  - clip を直せば改善します。
- 会話中に歩いている住人を止める・プレイヤーの方を向く処理
- Room ⇔ movement zone の間を歩いて移動する処理（今は schedule の境目で瞬間配置）
- 同じ movement zone に複数の住人が同時に歩くときの、動的な回避（今は lane と開始位置の分離だけ。現行の schedule では同時に歩くことはない）
- sit / sleep / eat / look_out・小物・煙
