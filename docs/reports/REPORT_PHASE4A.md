# REPORT Phase 4A — resident schedule の居場所へ GLB を実際に置く

Phase 2.5 の resolver が返す `state.location` を、リンさん＋動物 8 匹の GLB の**実際の位置**と**zone ownership**（Phase 3 の culling・mixer 停止の判定元）に反映しました。

```text
getResidentState(id, getScheduleTime().minutesOfDay, interior.kind)
  → state.location ─ LOCATION_ZONES ─▶ zone（c.roomId）─▶ Phase 3 の culling / mixer 停止
                   └ RESIDENT_PLACEMENTS ─▶ { x, y, z, facing }（c.placeAt）─▶ 当たり判定・話しかける位置も追従
```

置き換えは瞬間配置だけです。歩行・waypoint・補間・新しいアニメーション・小物・煙は実装していません（Phase 4B 以降）。

---

## 1. Phase 3 までの resident の構造（解析結果）

| 項目 | 既存の実装 |
|---|---|
| GLB の生成 | `TrainInterior._buildCharacters()`（船は `ShipInterior` が継承）が `listCharacters(characterTable)` から `RoomCharacter` を 9 体作り、`scene` 直下に `char-<id>` の Group を追加。`loadModel()` が非同期で GLB を読む（読み込み前はカプセルの仮置き） |
| 定義表 | 列車 `characters.js` の `ROOM_CHARACTERS`（room1〜3）、船 `shipcharacters.js` の `SHIP_CHARACTERS`（room1〜4。GLB・大きさは列車の定義をそのまま使い、`seat` とセリフだけ上書き） |
| 位置・向き・大きさ | `def.seat = { x, y, z, facing }`。y は座面（ベンチ 0.5 / ベッド 0.52 / 床 0）。大きさは読み込み時に `def.height`（仔馬は `standHeight`）から決める |
| 姿勢・アニメーション | 動物は GLB の idle（`SitIdle` など）を `AnimationMixer` で再生。仔馬は `quadpose.js` の伏せ（`foalRest`）。リンさんは骨を回した座り姿勢＋ひざ掛け（座面 0.5 m 前提） |
| zone ownership | `c.roomId`（定義表の部屋キー）。`_updateVisibility()` が `c.group.visible = vis.has(c.roomId)`、`update()` が見えない住人の `RoomCharacter.update`（mixer を含む）を飛ばす |
| interaction | `this.targets` に `{ kind: 'char', anchor: c.anchor（その時点の Vector3）, radius }`。会話は `def.lines`（v12〜v17 の仮セリフ）を表示していた |
| 体の当たり判定 | リンさんの脚・胴（`rin:legs` / `rin:torso`）、仔馬の `footprint`。**構築時に `def.seat` から一度だけ作る固定の箱** |
| 室内インスタンス | `boarding.rooms = { train, ship }`。列車・船は別インスタンスで、再乗車のため破棄せず残す |
| Phase 3 | `RoomAccess.tick()` が 0.5 秒ごとに schedule clock の「分」を比べ、変わったときだけ `getRoomState` を引き直す |

Phase 3 REPORT にあった「船 08:30 の Dさん：schedule = Aft Observation Deck、GLB = Room4」は、`roomId` も座標も定義表の値に固定されていたことが原因でした。

---

## 2. 実装

### 2-1. placement registry（新規 `js/interior/residentplacement.js`。three.js・DOM に依存しない）

- `LOCATION_ZONES[vehicle][location]`：schedule location → 室内の区画 ID

| | Room1 | Room2 | Room3 | Room4 | Dining & Lounge | View Room | Corridor | Aft Observation Deck |
|---|---|---|---|---|---|---|---|---|
| train | room1 | room2 | room3 | — | lounge | viewroom | corridor | — |
| ship | room1 | room2 | room3 | room4 | lounge | viewroom | — | aft |

- `RESIDENT_PLACEMENTS[vehicle][location]`
  - **Room**：`'home'` です。これは住人自身の既存の席（定義表の `seat` = v12〜v17 で家具に合わせた位置）を指します。
    - 住人が schedule で訪れる Room は必ず自分の部屋です（`HOME_ROOMS` と照合し、全分で検証しています）。
    - Room の置き場所は既存の座標をそのまま使っており、新しい座標は作っていません。
  - **公共エリア**：住人ごとの固定 slot `{ x, y, z, facing, slot }` です。乱数は使っていません。
    - 同じ点（slot）を 2 人で共有するのは、「同じ時刻にその場所へ一緒にいることが無い」組み合わせだけです。
      - 例：列車 Dining の lounge-3 は Cさんと Hさんで共有しています。
      - この条件は `validateResidentPlacements` が全 1440 分で検証しています。
- `resolvePlacement(vehicle, id, location)` は `{ ok, zone, home, placement, key }` を返します。
  - `key` は Debug 用の名前で、例は `ship/aft/deck-p/D` です。
  - 引けないときは `{ ok:false, error:'unknown-location' | 'missing-zone' | 'missing-placement' | 'not-home-room' }` を返します。

#### 座標の決め方（推測ではなく既存の家具の定義・実際の当たり判定から）
1. 実ブラウザで列車・船に乗り、`interior.colliders`（家具・壁・扉・手すり 79 / 145 個）・`zones`・住人の位置を書き出しました。
2. 区画ごとに上から見た図を作り、空いている床と座面を確認しました。
3. 座面は家具のコードから取りました。

| 区画 | 使った既存の家具（コード） | 座面の高さ |
|---|---|---|
| 列車 Dining & Lounge | `lounge.js` の `LOUNGE_SEATS`（食卓の椅子 6・窓辺のアームチェア 4。元から「将来の集合場所」として書き出されていた座席） | 椅子 0.52（革の上面）/ アームチェア 0.49 |
| 列車 View Room | `viewroom.js` の `sofa(-10.6, 1.95, len 1.9)`・`armchair(-12.35, 0.78 / 3.5)` | 0.49 |
| 列車 Corridor | `layout.js` の `CORRIDOR`（z 3.1〜4.3）の左舷の壁ぎわ（z 3.95）。扉（`DOOR.rx0〜rx1`）とラウンジの入口の前は避けた | 床 |
| 船 Dining & Lounge | `shipbuild.js` の `table4(8.3, 2.05)` の椅子 4、`armchair(10.65, 5.65 / 7.05)`、`sofa(13.25, 6.35)` | 0.52 / 0.49 |
| 船 View Room | `shipbuild.js` の `sofa(-8.2, 2.2, len 2.1)`・`armchair(-9.55, 0.95 / BEAM-0.95)` | 0.49 |
| 船 Aft Observation Deck | `shipbuild.js` の `deckBench(15.75, 1.7 / BEAM-1.7)` と甲板の床（手すり z -1.4 / 9.6・船尾 x 19.95・係船柱から離した） | 0.47 / 床 |

- **リンさん**：座った姿勢（ひざ掛け・足の裏が床に届く脚の角度）が座面 0.5 m で作られています。そのため、どの場所でも高さ 0.5 のアームチェアに置き、床には置いていません。
- **仔馬（Dさん）**：伏せた姿勢で体長約 1.16 m・幅 0.56 m あります。どの公共エリアでも、家具の当たり判定に掛からない床に置きました。
  - 体の当たり判定（footprint）も一緒に動くので、葉っぱやカメラが体の中に入りません。
  - 置き場所は現在地メニューの移動先（jump point）・扉・通路から離しています。
  - 列車 Corridor では、廊下の幅 1.2 m のうち 0.6 m を通路として残しています。
- **向き**
  - View Room：展望窓（-X）
  - 食卓：テーブルの方
  - 会話の席：向かい合わせ
  - 甲板のベンチと床：船尾の航跡（+X）
  - Corridor：廊下の長手方向
- **12:30 / 18:30 の会話の配置**
  - 列車：最後部の丸テーブルを挟む向かい合わせのアームチェアを使います。
    - 12:30：リンさん（lounge-4）と Cさん（lounge-3）が向かい合い、Sさんはテーブルの横の床にいます。
    - 18:30：リンさん（lounge-4）と Hさん（lounge-3）が向かい合います。
  - 船：左舷のラウンジを使います。
    - 12:30：リンさん（アームチェア）が、コーヒーテーブル越しにソファーの Cさん・Sさんと向き合います。
    - 18:30：リンさんと Hさんがアームチェアに並んで座ります。
- 姿勢は既存のもののままです（動物は GLB の idle、仔馬は伏せ）。座る・眠る・食べるなどの新しいポーズやクリップは追加していません。
- 動物は以前からベンチやベッドの上に「座った idle」で置かれていたので、公共エリアでも椅子・ソファー・ベンチ・床に同じ姿勢で置いています。

### 2-2. 3D への反映（`ResidentPlacer`。室内 1 つに 1 個）
- **更新のタイミング**：次の 4 つだけです。毎フレーム schedule は引きません。
  - 乗車時（`enter()`）
  - 分の変化（`update()` で `RoomAccess.tick` の直後）
  - `DHT.debug.setTime`
  - 乗り物の切り替え（乗車時と同じ経路）
- 住人ごとに前回の `location` を覚えておき、**location が変わった住人だけ**置き直します。
  - location が同じ分は、dialogue の state（`c.schedule`）だけを更新します。
- 置き直し（`TrainInterior._placeResident(c, seat, zone)`）
  - `c.placeAt(seat)`：位置・向きを瞬時に変えます。scale・姿勢・AnimationMixer はそのままです。
  - `c.roomId = zone`：**zone ownership を移します**。Phase 3 の culling と mixer 停止は、そのまま新しい居場所に従います。
  - `_layoutCharacter(c)`：次の 2 つを同じ席に合わせて動かします。
    - 話しかける位置（`target.anchor`）
    - 体の当たり判定（リンさんの脚・胴、仔馬の footprint）
  - `_visKey = null`：次の `_updateVisibility()` で、住人の表示と mixer の対象を作り直します。
- **同じ更新周期**：`update()` の中は次の順に進み、同じフレームの描画の前に揃います。
  1. `access.tick`（Room Lock）
  2. `placer.sync`（置き場所・zone）
  3. `_enforceRoomLocks`
  4. `_updateVisibility`（culling・mixer）
  - `DHT.debug.setTime` は `refreshSchedule()` で、上と同じ処理をその場で行います。
- **乗車直後**：`enter()` の中で `access.refresh(true)` → `placer.sync(true)` → `update(0)` の順に呼びます。最初の描画より前に今の時刻の配置になるので、旧位置は見えません。
- **乗り物の切り替え**：列車と船は別インスタンスで、それぞれ自分の `kind`（schedule・placement）だけを使います。乗るたびに `sync(true)` するので、前の乗り物の座標は持ち越しません。
- **未知の location**：Room1 などへ黙って置くことはしません。
  - `console.error`（`?debug=1`）または `console.warn` を 1 回だけ出します。
  - その住人は非表示にし、当たり判定も無効にします。描画ループは止めません。
- **cleanup**：`dispose()` で、placer の state と Debug の印（geometry・material）を破棄します。
  - Phase 4A では、イベントリスナーを追加していません。
  - 住人の Group・当たり判定・話しかける対象は**作り直さず同じものを動かす**ので、数は増えません。

### 2-3. 会話（dialogue）
- 会話は `RoomCharacter.lines` に統一しました。表示するのは schedule のいまの `state.dialogue`（Phase 2 の TSV のセリフ）だけです。
  - 定義表の `def.lines`（v12〜v17 の仮セリフ）は使いません。
  - 同じセリフをコードに書き足していません。
- `dialogue = null`（sleeping）の住人の扱い
  - 頭上の表示は「💤 おやすみ中」になります。
  - E を押すと、トースト「💤 リンさんは眠っています」を出すだけで、会話の枠は開きません。`undefined` や空の吹き出しは出ません。
- 会話中にその住人が別の場所へ移った場合は、会話を閉じます。
- 描いていない住人（別の区画・非表示）は、話しかける対象から外しました。壁越しに会話が始まることはありません。

### 2-4. SCHEDULE DEBUG
- 室内で住人の行をクリックすると、詳細欄に次の行を出します。一致していれば `✓`、ずれていれば赤字で `≠` になります。

  ```
  Schedule: Aft Observation Deck · Actual Zone: aft (owner aft) · Placement: ship/aft/deck-p/D ✓
  ```

- ずれている住人の行には、赤い枠が付きます。
- 更新は既存の 1 秒タイマーの中で、置き場所が変わったときだけ行います（毎フレームの DOM の生成はしません）。
- `?debug=1` のときだけ、`DHT.debug.placementMarkers(true)` で置き場所の印を出せます。
  - 印は向きの矢印と軸で、公共エリアの slot が赤、各住人の部屋の席が青です。
  - `false` で破棄します。通常表示では作りません。

### 2-5. リンさんの扱い
他の住人と同じ placer・同じ registry で置いています。旧来の固定位置のロジックは残していません。

ただし、モデルが座った姿勢（ひざ掛け）なので、置き場所は**座面 0.5 前後の席に限定**しています（床・甲板には置きません）。脚の角度を座面の高さで合わせているためです。

---

## 3. QA 結果

### 3-1. 自動テスト（Node：`node --test tests/*.test.mjs` → **46 / 46 pass**。新規 10 件）
`tests/residentplacement.test.mjs` の結果は、`qa/phase4a/static_qa.json` と `qa/phase4a/unit_test_results.txt` にあります。

| 検証 | 結果 |
|---|---|
| **static QA：2 乗り物 × 1440 分 × 9 人 = 25,920 件**（location の解決・zone の対応・placement の定義・resident id） | **Train 12,960 / Ship 12,960 / Total 25,920 pass** |
| missing placement / missing zone mapping / unknown location / missing resident / 自分の部屋以外の Room | **すべて 0** |
| schedule で使う location 一覧と、registry の定義の差（列車 6・船 7） | missing anchor 0 |
| 実際に訪れる vehicle × resident × location の全組み合わせ | すべて placement あり |
| 同じ公共エリアに同時にいる 2 人の距離（全 1440 分。体の半径の和より近いと fail） | 重なり 0。中心間距離の最小は Train 0.65 m・Ship 0.60 m（組み合わせは各 34 通り） |
| slot の安定性 | 同じ住人・同じ場所 → 同じ slot（乱数なし） |
| リンさんは常に座面 0.5 前後、仔馬は常に床（footprint あり） | OK |
| 12:30 Dining = リンさん・Cさん・Sさん / 18:30 Dining = リンさん・Hさん（train / ship） | OK。会話できる距離（0.5〜3 m）で、重ならない |
| `ResidentPlacer`（3D 無しのモック）：全 1440 分で zone ownership == schedule location の zone | train / ship とも mismatch 0 |
| `ResidentPlacer`：location が変わった住人だけ置き直す・同じ分では何もしない・dialogue の state は毎分更新 | OK |
| 船 08:30：Dさん = aft（Phase 3 のずれが解消）、Train 02:30 Syさん = corridor、Ship 02:30 Syさん = aft・Hさん / Dさん = room4 | OK |
| `tick()` は schedule clock の分が変わったときだけ | OK |
| Phase 1〜3 の既存テスト 36 件 | すべて pass |

### 3-2. 実ブラウザ QA（Chrome + SwiftShader、`tests/qa_phase4a_browser.py`。結果は `qa/phase4a/browser_qa_results.json`）
全体を通して、**不一致 0 件・ページ例外 0 件**でした。

#### 重点時刻（§38・§39）：12 時刻 × Train / Ship × 9 人 = **216 件**
対象の時刻は 02:30・05:30・06:30・08:30・10:30・12:30・15:30・17:30・18:30・20:30・21:30・23:30 です。同じ室内のまま `DHT.debug.setTime` で切り替え、GLB の読み込み完了後に測りました。

各時刻・各住人について、次の 3 つが一致することを確認しました。
- schedule location（resolver）
- placer の zone ownership（`c.roomId`）
- **モデルの実際の位置から求めた区画**（`zoneAt(group.position)`）

結果は **216 / 216 一致**で、不一致は 0 件でした。

あわせて、次の項目も確認しました。
- **話しかける位置・体の当たり判定がモデルと一緒に動いている**（全件）
- **公共エリアの住人はその区画にいれば見える**：各時刻で、住人のいる区画すべてへ移動して確認しました。
- **Lock 中の部屋の住人は、外（廊下）からは描かれず mixer も止まる**
- 二重表示が無い：`char-*` の Group は 9 個だけでした。

| | 02:30 の結果 |
|---|---|
| **Train 02:30** | リンさん room1 / C・S・H・Y room2 / A・D・M room3 / **Syさん corridor**（廊下では表示・mixer 更新あり。Room1〜3 の Lock では消えない） |
| **Ship 02:30** | リンさん room1 / C・S room2 / Y・A・M room3 / H・D room4 / **Syさん aft**（Aft Observation Deck に表示。Room4 の Lock で消えない） |
| **Ship 08:30** | Room4 は **Syさんだけ**（LOCK、sleeping）。**Dさん・Yさんは aft の床**に置かれ、旧 Room4 のベッドは空きです。Hさん・Mさんは View Room です。Room4 が Lock されて culled になっても、Dさんの mixer は aft が見えていれば更新されます |
| **12:30** | Dining にリンさん・Cさん・Sさん（Train：丸テーブルを挟む向かい合わせのアームチェア＋横の床。Ship：アームチェア ⇔ ソファー） |
| **18:30** | Dining にリンさん・Hさん（Train：向かい合わせのアームチェア。Ship：アームチェアに並んで） |

#### collision / overlap（Box3。モデルの実際の形 `Box3.setFromObject(body, precise)`）
- **同じ公共エリアにいる住人どうし**：60 組を調べ、xz の重なりは **0** でした。中心間距離の最小は 0.59 m です。
- **家具・壁・手すりとの交差**（座っている椅子・ソファー・ベンチ・ベッドは除く）：重大な交差は 0 件です。軽い接触が 2 件ありました。
  - リンさん（列車 Dining の lounge-4）とラウンジの丸テーブル：4.2 cm。
    - 丸テーブルの当たり判定は、円を包む四角い箱です。ひざ掛けの角がその箱の角に掛かっているだけで、見た目ではテーブルにめり込んでいません（`train_1230_lounge_rear.png`）。
  - 仔馬（列車 Corridor）と廊下の外壁：0.5 cm（しっぽの先）。
- **床・座面への接地**：Box3 の下端と床（人）・座面（動物）の差は −1.1〜+0.9 cm で、全件 ±6 cm の範囲内でした。浮きや沈み込みはありません。

#### runtime 再配置（§56・§57。`DHT.debug.setTime`、reload なし）
- 列車・船とも、同じ室内で 0759 → 0800 → 1200 → 1230 → 1500 → 1600 の順に切り替えました。
- 各ステップで**setTime 直後（フレームを待たない）**と 0.7 秒後の 2 回、すべての項目を評価し、不一致は 0 件でした。
  - 評価した項目は、schedule・zone・実位置・表示・Lock・culling です。

| 列車 | 動いた住人（location が変わった住人だけ） |
|---|---|
| 07:59 → 08:00 | A・D・Sy・M（Room3 が LOCK になると同時に、Aさん・Syさんは Room3、Dさん・Mさんは Corridor / View Room へ） |
| 08:00 → 12:00 | Rin・C・S・H・Y・D・M |
| 12:00 → 12:30 | なし（location が同じ。dialogue だけ更新） |
| 12:30 → 15:00 | Rin・C・S・Y・D |
| 15:00 → 16:00 | H・M |

船も同じ順に切り替え、同じく不一致 0 件でした。

あわせて、次の経路と条件も確認しました。
- **分の変化を通常の経路（`RoomAccess.tick`）で拾う場合**：`setScheduleTimeOverride` だけを変え、`refreshSchedule` は呼ばずに確認しました。次の tick で置き直され、不一致は 0 件でした。
- 同じ分の間（3 秒）に置き直した回数は 0 回でした。
  - 最初の実行では、QA スクリプトが tick を 1.2 秒しか待たずに判定していたため、不一致が出ました（headless は 1 fps 前後で、dt は 0.1 秒で頭打ちのため、tick の 0.5 秒に届いていませんでした）。
  - 実装の問題ではなかったので、スクリプトを「`placer.minute` が変わるまで待つ」に直して再実行し、不一致 0 件を確認しました。
- 当たり判定の数（列車 79 / 船 145）と、話しかける対象の数（9）は、何度切り替えても変わりませんでした。orphan collider / interaction はありません。
- **乗り物の切り替え**：列車 → MAP → 船（08:30）で、船の Dさんは `aft (18.2, 5.6)` でした。列車の座標は持ち越していません。

#### interaction（§21〜§23）
- 12:30 の Dining で、リンさん・Cさん・Sさんの**移動後の位置**に歩いて近づき、E を押しました（列車・船の両方）。
  - 表示されたセリフは `getResidentState(...).dialogue` と一致しました。例：「ちょ、ちょっと待ってください。赤い煙が出ていますけど……！？」「⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️先生、これ食べてみて！…」
  - 元の席（Room1 のリンさんの席の前）には、話しかける対象が残っていませんでした。
- 02:30 にリンさんの部屋（Lock）の中へ入って近づいた場合（player-inside の例外）
  - 表示は `💤 おやすみ中`、E を押すとトースト「💤 リンさんは眠っています」が出ました。
  - 会話の枠は開かず、`undefined` も出ませんでした。

#### mobile（§67。タッチ UI、縦 390×844・横 844×390、Ship 02:30）
- 縦・横とも、9 人の置き場所は desktop と同じでした。
- 現在地メニューをタップして Aft Observation Deck へ移動でき、Syさんは表示されていました。
- Room2 の項目は 🔒 disabled のままでした。

#### Phase 3 の回帰（`tests/qa_phase3_browser.py` を Phase 4A のビルドでそのまま再実行。結果は `qa/phase4a/phase3_regression/`）
Phase 3 の QA スクリプトの parts 1・2・4・5 を、02:30・08:30・15:30・21:30・23:30 で実行しました。**不一致 0 件・ページ例外 0 件**でした。

- **Room Lock・Door・Warp**：各時刻 × Train / Ship（10 件）で、Lock・扉の表示・現在地メニュー（disabled）・culling が `getRoomState` と一致しました。
- **扉まで実際に歩く確認**：Lock の部屋は 🔒 の表示・トーストが出て入室できず、OPEN の部屋は入れました。
- **player-inside**
  - 対象：Train Room3 07:59 → 08:00、Ship Room2 20:59 → 21:00（バルコニー）、Ship Room4 07:59 → 08:00
  - 結果：強制移動なし・描画継続・退出可・退出後は再入室不可で、すべて OK でした。
- **mobile**（縦・横）：Lock の Room2 をタップしても移動せず、扉のボタンは `🔒 Room 2（就寝中）` でした。
- **regression**：次の URL で確認しました。
  - 対象の URL：パラメータなし（JST）、`?debug=1&time=2500`、`?debug=1&time=0230&timeMode=day&km=1500`、`?time=0830`（debug なし：`DHT.debug` も Debug 枠も作られない）
  - 確認した内容：MAP・hologram の各スライド・timeMode・km・Room Lock
  - 結果：すべて OK でした。

### 3-3. performance（§61。廊下の中央に立ち、外から入れる個室の扉をすべて開けた状態で 3 秒間の平均。Phase 3 のビルドと同じ条件で比較）

| 条件 | build | draw calls | triangles | 更新中の住人（mixer） |
|---|---|---|---|---|
| Train 02:30 | Phase 3 | 69 | 269,570 | 0 |
| | **Phase 4A** | 72 | 325,906 | **1（Syさん：廊下にいるので正しく表示・更新）** |
| Train 08:30 | Phase 3 | 163 | 765,208 | 5（Room1・2 に固定されたモデル） |
| | **Phase 4A** | 164 | 868,082 | 5（Rin・C・S・Y・D。schedule どおり Hさん → View Room、Yさん・Dさん → 廊下） |
| Train 18:30 | Phase 3 | 200 | 1,145,656 | 9 |
| | **Phase 4A** | 176 | 984,653 | 6（リンさん・Hさんは Dining に移ったので、廊下からは描かない） |
| Ship 02:30 | Phase 3 / **4A** | 86 / 86 | 58,265 / 58,265 | 0 / 0（Syさんは aft。廊下からは見えない） |
| Ship 08:30 | Phase 3 | 182 | 276,679 | 3 |
| | **Phase 4A** | 186 | 391,613 | 5（View Room の Hさん・Mさんが見える） |
| Ship 18:30 | Phase 3 | 264 | 734,869 | 9 |
| | **Phase 4A** | 240 | 629,179 | 7 |

- 差は「どの住人がどこに見えるか」が schedule どおりになったことによるものです。処理が増えたことによる差ではありません。
- 住人の draw call は 1 体あたり数個のまま、増えていません。
- `ResidentPlacer.sync` のコストは、9 人をすべて置き直しても **0.02〜0.07 ms** です。実行されるのは分が変わったときだけです。
- 毎フレームの処理は、`access.minute !== placer.minute` の整数比較 1 回だけです。
  - 毎フレームの schedule の解決・Box3 の計算・DOM の生成はしていません。Box3 は QA スクリプトの中だけで使っています。
- FPS は headless の SwiftShader で 1 fps 前後のため、比較に使えません。

---

## 4. QA スクリーンショット（`qa/phase4a/`。SCHEDULE DEBUG の詳細欄に Schedule / Actual Zone / Placement）

| ファイル | 内容 |
|---|---|
| `train_0230_corridor_w.png` | **Train 02:30：Syさんが Corridor**（Room1〜3 はすべて LOCK ⊘） |
| `ship_0230_aft.png` | **Ship 02:30：Syさんが Aft Observation Deck のベンチ**（Room1〜4 はすべて LOCK） |
| `ship_0830_aft.png` / `ship_0830_room4.png` / `ship_0830_viewroom.png` | **Ship 08:30**：Dさん・Yさんは甲板の床、**Room4 は Syさんだけ**（Dさんのベッドは空）、Hさん・Mさんは View Room |
| `train_0830_corridor_e.png` / `train_0830_viewroom.png` | Train 08:30：Yさん・Dさんは廊下、Hさん・Mさんは View Room |
| `train_1230_lounge_rear.png` / `ship_1230_lounge_rear.png` | **12:30：Dining にリンさん・Cさん・Sさん** |
| `train_1830_lounge_rear.png` / `ship_1830_lounge_rear.png` | **18:30：Dining にリンさん・Hさん** |
| `*_1530_*` / `*_1730_*` / `*_2330_*` | 15:30（View Room の Yさん・Dさん、Corridor / Aft の Sさん）、17:30（Dining に S・D・M）、23:30（Syさん） |
| `train_1230_lounge.png` / `ship_1230_lounge.png` | 食卓側（12:30 は空き） |
| `*_0230_sleeping_rin_prompt.png` | sleeping のリンさん：`💤 おやすみ中` とトースト |
| `mobile_{portrait,landscape}_ship_0230_aft.png` | モバイル |

---

## 5. 変更ファイル一覧（Phase 3 → Phase 4A）

| ファイル | 種別 | 内容 |
|---|---|---|
| `js/interior/residentplacement.js` | 新規 | `LOCATION_ZONES`・`HOME_ROOMS`・`RESIDENT_PLACEMENTS`・`resolvePlacement`・`validateResidentPlacements`・`ResidentPlacer` |
| `js/interior/characters.js` | 変更 | `RoomCharacter` に `homeSeat` / `seat` / `placeAt()` / `schedule` / `unplaced` を追加。`anchor`・`headWorld` を現在の席から計算。会話は `state.dialogue`（`lines` / `sleeping`） |
| `js/interior/train.js` | 変更 | 体の当たり判定と話しかける位置を `_layoutCharacter` で席に追従。`_placeResident`・`refreshSchedule`・`residentPlacementSnapshot`・`showPlacementMarkers`。乗車時の `placer.sync(true)`・分の変化での sync・表示条件に `!c.unplaced`・sleeping の表示・描いていない住人を対象外に・`def.seat` の参照を `c.seat` に |
| `js/interior/ship.js` | 変更 | `_updateVisibility` の住人の表示条件に `!c.unplaced`（1 行） |
| `js/main.js` | 変更 | `DHT.debug.setTime` → `refreshSchedule()`、`DHT.debug.placementMarkers`、SCHEDULE DEBUG に placement を渡す |
| `js/scheduledebug.js` | 変更 | 住人の詳細欄の Schedule / Actual Zone / Placement、ずれの表示 |
| `css/style.css` | 変更 | 上の表示の 3 行 |
| `tests/residentplacement.test.mjs` | 新規 | 単体テスト 10 件（25,920 件の static QA を含む） |
| `tests/qa_phase4a_browser.py` | 新規 | 実ブラウザ QA（重点時刻・runtime・interaction・mobile・performance） |
| `qa/phase4a/*` | 新規 | スクリーンショット・`browser_qa_results.json`・`static_qa.json`・`unit_test_results.txt`・Phase 3 の回帰の結果 |
| `REPORT_PHASE4A.md` / `changed_files_phase4a.txt` | 新規 | 本書・変更一覧 |

次のものは変更していません。
- `roomaccess.js`（Room Lock / Door / Warp / player-inside）
- `residentschedule.js`・生成データ・TSV
- `shipcharacters.js`・GLB
- hologram

---

## 6. Phase 4B へ残した項目
- 部屋間・公共エリア間の**歩行**（waypoint / Corridor・Aft Observation Deck の往復 / 補間 / NavMesh / A*）、walk アニメーション
  - いまは分の境目で瞬時に置き直します。プレイヤーの目の前でも瞬間移動します（Phase 4A の仕様）。
- sit / sleep / eat / look_out の姿勢・アニメーション、食事の演出・赤い煙・緑の煙・小物
  - いまは既存の idle のまま、椅子・ソファー・ベンチ・床に置いています。
- 公共エリアの slot は住人ごとの固定です。Phase 4B で歩かせるときは、この slot を各 location の到着点として使えます。
- 定義表に残っている `def.lines`（v12〜v17 の仮セリフ）は、もう使っていません。データとして残しているだけなので、整理は任意です。
