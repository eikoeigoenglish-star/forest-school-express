# REPORT Phase 3 — Room Lock を Door / Warp / Zone culling へ接続

Phase 2.5 の論理 Room Lock（`getRoomState(roomId, minutesOfDay, vehicleType).locked`）を、車内・船内の次の 4 つにつなぎました。

- **扉**：外からは入れない（中からは出られる）
- **現在地メニュー（Warp）**：項目は残したまま disabled
- **見える区画（zone culling）**：外にいる限り描かない
- **住人の更新**：描かない部屋の住人は、既存の仕組みで AnimationMixer を止める

Lock の判定は Phase 2.5 の API だけを使い、扉・メニュー・culling のどこでも時刻から再計算していません。

住人 GLB の移動、アニメーションの追加、小物・煙は実装していません。

---

## 1. 既存システムの構造（解析結果）

### Door（`interior/train.js _buildDoors` / `ship.js _buildShipDoors`）
- 扉は `{ id, mesh, axis, slide, collider, open, target }` で、`this.doors` / `this.doorById` に入っています。
  - 列車：`room1-door`〜`room3-door`、`lounge-door`
  - 船：`room1-door`〜`room4-door`（廊下側の引き戸）、`roomN-bdoor`（バルコニーのガラス戸）、`vr-bdoor-*`、`lounge-door`、`aft-door`
- 操作できる対象は `this.targets` に `{ kind: 'door', anchor, radius: 0.85 }` として登録されています。
- 処理の流れ：
  - `_nearestTarget()` が葉っぱに最も近い対象を選びます。
  - `_updatePrompt()` が毎フレーム頭上の表示（`[data-room1=prompt]`）を出します。
  - E キーまたはタッチの右下ボタンで `_primaryAction()` → `_interact()` が呼ばれ、`door.target` を 0 / 1 に切り替えます。
  - `update()` で `open` を `target` へ近づけ、`_applyDoor()` で `open < 0.6` の間は当たり判定を有効にします。

### Warp（現在地メニュー）
- `menuZones`（列車：View Room / Room 1〜3 / Corridor / Dining & Lounge。船：Room 4 と Aft Observation Deck を追加）から、`_renderZoneMenu()` が `<button data-zone>` を作ります。乗るたびに作り直します。
- クリックすると `jumpTo(zoneId)` が `jumpPoints[zoneId]` へ瞬時に移動します（`teleport`）。
- バルコニー（`roomNb`）と View Room Balcony（`vrbalc`）は、メニューの項目にも移動先にもありません。

### Zone culling（`_updateVisibility`）
- **portal 方式**です。葉っぱのいる区画（とカメラのいる区画）から**開いている扉だけ**をたどり、届いた区画の `sections[id].visible` だけを true にします。
  - 列車：corridor ⇔ roomN（引き戸）、corridor ⇔ lounge（引き戸）、corridor ⇔ viewroom（アーチ）
  - 船：さらに roomN ⇔ roomNb（ガラス）、lounge ⇔ aft、viewroom ⇔ vrbalc
- `shell`（外殻・車体・船体）と、各区画の境の仕切り壁は常に描かれます。船のバルコニー両端の仕切り壁も `shell` セクションに入っています。
- 扉のメッシュは、隣り合うどちらかの区画が見えていれば描かれます。
- **住人の更新**：`c.group.visible = vis.has(c.roomId)`（`roomId` は住人モデルが置かれている区画で、characters.js / shipcharacters.js の表の値）です。`update()` は `if (!c.group.visible) continue;` で、見えない住人の `RoomCharacter.update`（**`mixer.update(dt)` を含む**）を飛ばします。

---

## 2. 実装

### Room Lock の共有（`js/interior/roomaccess.js` の `RoomAccess`。室内ごとに 1 つ）
- 判定元は **Phase 2.5 の `getRoomState(roomId, getScheduleTime().minutesOfDay, interior.kind)` だけ**です。時刻から Lock を計算するコードはありません。
- Room ↔ 区画の対応：`Room3` ↔ `room3`。船のバルコニー `room3b` は Room3 の一部として扱います。
- 対象の部屋は `getVehicleRooms(kind)` です（列車 Room1〜3、船 Room1〜4）。Dining & Lounge・View Room（とそのバルコニー）・Corridor・Aft Observation Deck は対象外です。
- **共通の更新経路**（§35 への対応）：
  - `TrainInterior.update()` → `access.tick(dt)` が、0.5 秒ごとに schedule clock の**分**だけを比べます。
  - 分が変わったときだけ `getRoomState` を引き直し、Lock が変わったら `onChange` → `_onRoomAccessChanged()` を 1 回呼びます。
  - `_onRoomAccessChanged()` は**同じフレームで**次を行います。
    - 見える区画をすぐ作り直させる（`_visKey = null`）
    - 現在地メニューを更新する（`_applyAccessToMenu`）
    - 扉を閉める（`_enforceRoomLocks`）
  - 乗車時（`enter`）には `refresh(true)` を呼びます。乗り物が変わるときは列車・船で別の室内インスタンスになるため、vehicle change も乗車時の refresh で揃います。
  - 毎フレームの schedule の再評価・URL 解析・Date の解析はしていません。
- `deriveRoomAccess(roomState, playerInside)`（純粋関数）が、Lock から Door / Warp / Zone の状態を導きます。Lock なら次の 3 つが必ず揃います。
  - Door `blocked`（外からの入室。中からの退出は常に `allowed`）
  - Warp `disabled`
  - Zone は外から `ineligible`（葉っぱが外にいれば culled）

### Door の制御
- **近づいた時点で分かる表示**：Lock 中の部屋の扉（廊下側の引き戸）に近づくと、頭上の表示が `E：ドアを開ける` から **`🔒 Room 3（お昼寝中）`** / **`🔒 Room 2（就寝中）`** に変わります。デザインは既存の表示のままです。
  - 文言は、06:00〜20:00 の Lock を「お昼寝中」、それ以外を「就寝中」としています（表示だけに使い、判定には使いません）。
- **E キー / タッチのボタンを押しても開きません。** 「🔒 Room 3 はお昼寝中のため入室できません」というトーストを出すだけです。
- **開いたまま Lock になった扉は自動で閉めます**（`_enforceRoomLocks`）。
  - 葉っぱがその部屋の外にいて、扉の当たり判定から 0.45 m 以上離れていれば閉めます。
  - 敷居の上にいる間は閉めません（扉で押し出さないため）。
  - 閉まった扉は当たり判定が有効なので、歩いても入れません。
- **OPEN の部屋は従来どおり**です（表示 `E：ドアを開ける` → 開く → 歩いて入れる）。

### Warp の disabled
- Lock 中の部屋の項目は**残したまま**、`🔒` を付けて次の状態にします。
  - `disabled`、`aria-disabled="true"`、`data-locked="true"`
  - `title` に「お昼寝中のため移動できません」
  - 灰色の文字（CSS `.room-hud__menu button:disabled`）
- クリックやタップをしても、disabled のボタンにはイベントが届きません。届いた場合もハンドラで `b.disabled` を見て無視します。さらに `jumpTo()` 自体も Lock 中の部屋へは移動せず `false` を返します（二重の防ぎ）。
- キーボード操作（↑↓）では、disabled の項目を飛ばします。メニューを開いたときのフォーカスも、押せる項目へ当てます。
- **メニューを開いたまま分が変わった場合**も、`onChange` から `_applyAccessToMenu()` が呼ばれ、その場で 🔒 / disabled が切り替わります。

### Culling の統合（既存の portal 方式に条件を足しただけ。新しい visibility の仕組みは作っていません）
- `corridor → roomN` をたどる条件を、`open(door)` から **`_portalOpen(roomN)`** に変えました（列車・船の両方）。
  - Lock 中で葉っぱが外にいる場合、扉が閉まり終わる直前（`open < 0.02`）からはたどりません。
  - 自動で閉まる扉と合わせて、**Lock 中の部屋（と船のバルコニー）は外から描かれず、住人の更新も止まります。**
  - 閉まる途中は描き続けます（扉の隙間から空っぽの空間が見えないようにするため）。
- カメラのいる区画も描く既存の処理には、「葉っぱが外にいるのにカメラだけ Lock 中の部屋に掛かった場合は描かない」というガードを足しました。
- **非表示にするのは部屋の内装区画（`sections.roomN` / `roomNb`）だけ**です。
  - 外殻・車体・船体・仕切り壁・バルコニー両端の壁（`shell`）は描かれたままです。
  - 廊下側の扉メッシュ（廊下が見えていれば描画）と、廊下の壁（`corridor` セクション）も描かれたままです。
  - いずれも既存の「扉が閉まっている部屋」と同じ描き方なので、共有ジオメトリは消えません。

### player-inside の例外（lockedButOccupiedByPlayer）
- 葉っぱが Lock 中の部屋（またはそのバルコニー）の中にいる場合は、次のように扱います。
  - **強制移動しません。**
  - **部屋の描画を続けます。**
  - **扉は中から開けられます**（退出できます）。Warp の項目は disabled のままです。
- 廊下へ出て扉から離れると、扉が自動で閉まり、その時点で部屋が culled になります。**以後は扉からも Warp からも再入室できません。**

### Debug（SCHEDULE DEBUG）
- 車内・船内では、Rooms 行の各部屋（`R3 LOCK 1/1 ⊘` など。`⊘` = culled）を**クリックすると、詳細欄に次の内容が出ます。**
  ```
  Room3 (ship) LOCK 1/1
  occupants: A
  locked=true playerInside=false zoneActive=false
  Door: blocked · Warp: disabled · Zone: culled
  ```
  - 葉っぱが中にいる場合は `Zone: kept (player inside)` と表示します。MAP では `Door / Warp / Zone: interior only` と表示します（Room access は MAP に持ち込んでいません）。
- `?debug=1` のときだけ、`DHT.debug.setTime('0800')` で schedule clock を実行中に変えられます（`null` で URL の値へ戻ります）。部屋の中で OPEN → LOCK になる場合の確認用です。URL・localStorage には書きません。
- 室内では、SCHEDULE DEBUG を室内 HUD の下（z-index 9）にしました。最初の QA で、**開いた現在地メニューが Debug 枠に隠れていた**ため修正しました。MAP では従来どおり 15 です。

### resident mixer の停止
**実装しました（既存の zone の持ち主に従う安全な形）。**

- Lock 中の部屋が外から culled になると、既存の `c.group.visible = vis.has(c.roomId)` により、**その区画に置かれている住人モデル**の `update`（AnimationMixer を含む）が止まります。
- 判定に使うのは **schedule 上の居場所ではなく、モデルが実際に置かれている区画（`roomId`）** です。そのため、別の区画にいる住人を誤って止めることはありません。
  - 例：列車 08:30 では schedule 上 Aさん・Syさんが Room3 にいます。止まるのは Room3 に置かれている既存の 4 匹のモデルだけです。
- 住人 GLB の位置は変えていません（schedule の居場所への移動は Phase 4）。

---

## 3. QA 結果

### 自動テスト（Node、`node --test tests/*.test.mjs` → **36 / 36 pass**）
`tests/roomaccess.test.mjs`（新規 9 件）は、`RoomAccess` と `deriveRoomAccess` を、Phase 2.5 の `getRoomState` と全分で突き合わせます。

| 検証 | 結果 |
|---|---|
| 全 1440 分 × 列車 Room1〜3 / 船 Room1〜4（= 10,080 件）で `getRoomState.locked` == Door blocked == Warp disabled == Zone（外から culled） | **Door blocked mismatch 0 / Warp disabled mismatch 0 / Room Lock mismatch 0 / zone eligibility mismatch 0** |
| 公共エリア（lounge / viewroom / vrbalc / corridor / aft）は全 1440 分で Lock しない | 0 件 |
| §37 の境界（列車 Room3 07:59/08:00・11:59/12:00・14:59/15:00・15:59/16:00、船 Room2 20:59/21:00、Room3 05:59/06:00・07:59/08:00・09:59/10:00、Room4 07:59/08:00・11:59/12:00・14:59/15:00・15:59/16:00 など） | Lock / Door / Warp / Zone が**同じ分で**切り替わる |
| player-inside（Room3 の中・バルコニーの中 → Lock） | 退出可・Zone は kept・Warp は disabled。退出後は locked out / culled |
| 更新頻度 | 同じ分の 10 秒間（600 tick）で onChange は 0 回。分が変わって Lock が変わったときだけ 1 回 |
| Phase 1〜2.5 のテスト | 27 件すべて pass |

### 実ブラウザ QA（Chrome headless + SwiftShader、`tests/qa_phase3_browser.py`）
結果は `qa/phase3/browser_qa_results.json`、ログは `browser_qa_log_run1.txt` / `browser_qa_log_run2.txt` にあります。**全体を通してページ例外 0 件、不一致 0 件**でした。

#### §36 の 15 URL × Train / Ship interior
`?debug=1&time=` 0230・0459・0500・0830・1159・1200・1530・1559・1600・2059・2100・2130・2259・2300・2330 の各 URL で列車・船に乗り、各部屋について次の 4 つが `getRoomState` と一致することを確認しました（**30 件すべて一致**）。

- 1 つ目：RoomAccess の locked
- 2 つ目：扉の表示（🔒 になるか）
- 3 つ目：現在地メニュー（disabled・`aria-disabled`・🔒）
- 4 つ目：見える区画（外から zoneActive = false / culled）

あわせて、公共エリアの項目が disabled にならないことも確認しました。

| URL | Train の Lock（Door / Warp / Zone） | Ship の Lock（Door / Warp / Zone） |
|---|---|---|
| 0230 | Room1・Room2・Room3 | Room1・Room2・Room3・Room4 |
| 0459 / 0500 | Room1〜3 / なし | Room1〜4 / **Room3 のみ**（Y が 05〜06 時も睡眠） |
| 0830 | **Room3** | **Room3・Room4** |
| 1159 / 1200 | Room3 / なし | Room4 / なし |
| 1530 | **Room3** | Room3・**Room4** |
| 1559 / 1600 | Room3 / なし | Room3・Room4 / Room3 |
| 2059 / 2100 | なし / なし | なし / **Room2** |
| 2130 | **なし（Room2 OPEN）** | **Room2 LOCK** |
| 2259 / 2300 | なし / **Room2** | Room2 / Room2 |
| 2330 | **Room2**（Room3 OPEN） | **Room2**（Room3・Room4 OPEN） |

> §26 の「15:30 Ship Room4 = LOCK」は満たしています。ただし船の 15:30 は、Phase 2.5 の確定値（§11 / §23：Ship Room3 13:00–17:00 LOCK）どおり **Room3（A・M が昼寝）も LOCK** です。TSV・getRoomState・Door・Warp・Culling はすべてこの値で一致しています。

#### 実際に扉まで歩いて確認（02:30・08:30・15:30・21:30・23:30 × Train / Ship × 全部屋 = 35 件）
手順は次のとおりです。
1. 廊下で扉の 1.2 m 手前に立ち、↑キーで扉まで歩く（頭上の表示が その扉になるまで）。
2. 表示を読む。
3. **E キーを押す**。
4. 扉の正面から部屋へ向かって ↑ で歩く。

| 部屋 | 表示 | E を押した結果 | 歩いた結果 |
|---|---|---|---|
| **Lock** | `🔒 Room 3（お昼寝中）` / `🔒 Room 2（就寝中）` | 扉は開かない（open = 0）。トースト「🔒 Room N は…のため入室できません」 | **廊下のまま**。部屋は描かれない |
| **OPEN** | `E：ドアを開ける` | 開く | **部屋に入れる**（従来どおり） |

全 35 件が期待どおりでした。

#### Warp（同じ 5 時刻 × 2 乗り物）
現在地メニューを開いた状態で、次を確認しました。
- Lock 中の部屋のボタンは 🔒 付きで表示されたまま disabled です。
- マウスで**強制的に押しても**（Playwright の `force: true`）移動しませんでした。
- `jumpTo()` を直接呼んでも `false` が返り、移動しませんでした。
- OPEN の部屋（すべて Lock の 02:30 は Aft Observation Deck / View Room）は押すと移動しました。

#### player-inside（§42。`DHT.debug.setTime` で時刻を進める）
| ケース | Lock の瞬間 | 中から退出 | 退出後 |
|---|---|---|---|
| Train Room3 07:59 → 08:00（部屋の中） | **強制移動なし**（座標・区画が同じ）、`sections.room3.visible = true`、`Zone: kept (player inside)`、メニューの Room 3 は disabled | E で扉が開き、歩いて廊下へ出られた | 扉が自動で閉まり **culled**。扉から入れない（🔒 + トースト）、`jumpTo('room3')` も false |
| Ship Room2 20:59 → 21:00（**バルコニーの中**） | 強制移動なし。Room2 とバルコニーの両方を描き続ける | 船室に戻り、扉から廊下へ出られた | 同上（culled・再入室不可） |
| Ship Room4 07:59 → 08:00（部屋の中） | 同上 | 同上 | 同上 |

葉っぱが落下しないこと（座標の y が変わらない）、部屋が消えないことも、スクリーンショットで確認しました。

> **QA で見つけて直した既存の問題**：船室の中では、廊下側の扉のすぐ横にトイレ・シャワーの札（調べるだけの対象）があり、扉の前に立っても札の方が近いため **E で扉を開けられませんでした**（Phase 2.5 以前から同じで、Warp でしか出られなかった）。§8「退出 Door は必ず利用可能」を満たすため、`_nearestTarget` を次のように変えました。
> - 札が最寄りでも、**葉っぱが向いている方向（±60°）に範囲内の扉があれば扉を優先**します。
> - 札の方を向けば、従来どおり「調べる」になります。

#### mobile（タッチ UI、`is-touch`。縦 390×844 / 横 844×390、Ship 21:30）
- 現在地メニュー：`Room 2 🔒` は灰色の disabled です。**タップしても移動せず**（Dining & Lounge のまま）、Room 1 をタップすると移動しました。
- Room 2 の扉の前：右下のアクションボタンが `🔒 Room 2（就寝中）` になります。**タップしても扉は開かず**、トーストが出ました。
- 縦・横どちらも OK です。メニューは Debug 枠より上に表示されます。

#### regression（§48）
次の URL で列車・船に乗って確認しました。
- 対象の URL：パラメータなし（JST の現在時刻：10:58 の列車 Room3 / 船 Room4 の昼寝 Lock も一致）、`?debug=1&time=2500`（JST に戻る・警告あり）、`?debug=1&time=0230&timeMode=day&km=1500`（見た目は day・km 1500・ホログラムの各スライド）、`?time=0830`（debug なし：Debug 枠と `DHT.debug` は作られない）
- 結果：すべての URL で Lock / Door / Warp が一致しました。
- ホログラム（brand の時計・CM・Ranking・案内図・News）は `qa/phase3/hologram_ship_*.png` で確認しました。hologram.js は変更していません。

### performance（§44。廊下の中央に立ち、すべての個室の扉を開けた状態で 4 秒間の平均）
比較対象は Phase 2.5 のビルド（`http://localhost:8766/`）です。Phase 3 では、Lock 中の部屋の扉は葉っぱが離れているので自動で閉まります。

| 条件 | build | draw calls | triangles | active mixers（住人 9） | active Room zones |
|---|---|---|---|---|---|
| **Train 02:30**（Room1〜3 すべて Lock） | Phase 2.5 | 169 | 580,959 | 9 | room1・room2・room3 |
| | **Phase 3** | **63** | **262,512** | **0** | **なし** |
| **Ship 02:30**（Room1〜4 すべて Lock） | Phase 2.5 | 249 | 235,442 | 9 | room1〜room4 |
| | **Phase 3** | **84** | **58,263** | **0** | **なし** |
| Train 18:30（すべて OPEN） | Phase 2.5 | 167 | 500,226 | 9 | room1〜room3 |
| | Phase 3 | 172 | 641,026 | 9 | room1〜room3 |
| Ship 18:30（すべて OPEN） | Phase 2.5 | 248 | 211,884 | 9 | room1〜room4 |
| | Phase 3 | 248 | 250,978 | 9 | room1〜room4 |

- Lock の部屋が多い時間帯（02:30）は、**draw calls が 63〜66 % 減り、triangles が 55〜75 % 減り、住人の更新（mixer）が 9 → 0** になりました。
- OPEN の時間帯（18:30）は Phase 2.5 と同等です（扉を開けた部屋はすべて描く）。triangles の差は、時間帯の違う車窓・夜景の描き分け（同じ条件でも計測ごとに変わる）によるものです。
- FPS は headless の SwiftShader（ソフトウェア描画）で 1 fps 前後のため、比較には使えません（参考値：02:30 は 0.7〜0.8 → 1.2 fps）。実機の GPU では `?stats=1` で確認できます。
- 共有ジオメトリ（shell・廊下・扉）は消していません。各条件で描いている区画は `browser_qa_results.json` の `perf` にあります。

### QA スクリーンショット（`qa/phase3/`）
| ファイル | 内容 |
|---|---|
| `train_0830_door_room3.png` / `train_0830_warp_menu.png` | Train 08:30：Room 3 の扉に 🔒（お昼寝中）とトースト、メニューの Room 3 🔒 は disabled、Debug の詳細欄に Door / Warp / Zone |
| `ship_0830_door_room3.png` / `ship_0830_door_room4.png` / `ship_0830_warp_menu.png` | Ship 08:30：Room 3・Room 4 が LOCK |
| `train_2130_door_room2.png` / `train_2130_warp_menu.png` | Train 21:30：**Room 2 OPEN**（扉が開いて中が見える、メニューは押せる） |
| `ship_2130_door_room2.png` / `ship_2130_warp_menu.png` | Ship 21:30：**Room 2 LOCK**（🔒 就寝中、メニューは disabled） |
| `ship_1530_door_room4.png` / `ship_1530_warp_menu.png` | Ship 15:30：Room 4 LOCK |
| `train_1530_*` / `*_2330_*` / `*_0230_*` | 15:30・23:30・02:30 の比較 |
| `inside_*_open.png` → `inside_*_locked_still_rendered.png` | player-inside：OPEN → LOCK になっても部屋が消えない（Debug：`Zone: kept (player inside)`） |
| `inside_*_reentry_blocked.png` | 退出後は扉から入れない |
| `mobile_{portrait,landscape}_ship_2130_*.png` | モバイル：メニューの Room 2 🔒（disabled）、扉の前のアクションボタン `🔒 Room 2（就寝中）` |

---

## 4. Phase 4 から使う API
```js
interior.access                          // RoomAccess（室内ごと）
interior.access.isLocked('room3')        // Room Lock（Phase 2.5 の getRoomState）
interior.access.isLockedOut('room3')     // Lock 中かつ葉っぱが外
interior.access.isPlayerInside('room3')  // 部屋かバルコニーの中
interior.roomAccessSnapshot()            // [{ roomId, locked, playerInside, door, warp, zone, zoneActive }]
deriveRoomAccess(getRoomState(...), playerInside) // Door / Warp / Zone の対応（純粋関数）
// 住人の移動（Phase 4）：getResidentsInLocation(loc, m, v) で配置し、c.roomId を移動先の区画に更新すれば、
// 既存の culling と mixer 停止がそのまま新しい居場所に従う
```

## 5. 変更ファイル一覧（Phase 2.5 → Phase 3）
| ファイル | 種別 | 内容 |
|---|---|---|
| `js/interior/roomaccess.js` | 新規 | RoomAccess・deriveRoomAccess（Lock → Door / Warp / Zone。three.js・DOM に依存しない） |
| `js/interior/train.js` | 変更 | 乗車時の refresh、tick と自動で閉める処理、扉の表示と操作、メニューの disabled、jumpTo のガード、`_portalOpen`、カメラ区画のガード、`roomAccessSnapshot` |
| `js/interior/ship.js` | 変更 | `_updateVisibility` の船室の portal を `_portalOpen` に変更、カメラ区画のガード |
| `js/scheduleclock.js` | 変更 | `setScheduleTimeOverride`（確認用に実行中に固定し直す。URL の解析は従来どおり 1 回） |
| `js/scheduledebug.js` | 変更 | Rooms の各部屋のクリックで Door / Warp / Zone を表示（1 秒ごとに差分だけ反映） |
| `js/main.js` | 変更 | Debug に roomAccess を渡す、`DHT.debug.setTime`（?debug=1 のみ） |
| `css/style.css` | 変更 | メニューの disabled 表示、Debug の Rooms のクリック表示、室内での Debug の z-index |
| `tests/roomaccess.test.mjs` | 新規 | 単体テスト 9 件（全 1440 分 × 部屋の一致・境界・公共エリア・player-inside・更新頻度） |
| `tests/qa_phase3_browser.py` | 新規 | 実ブラウザ QA（パートごとに再実行できる） |
| `qa/phase3/*` | 新規 | スクリーンショット・`browser_qa_results.json`・ログ |
| `REPORT_PHASE3.md` / `changed_files_phase3.txt` | 新規 | 本書・変更一覧 |

`js/interior/hologram.js`・`residentschedule.js`・生成データ・TSV・住人モデル（characters.js / shipcharacters.js）は変更していません。

## 6. 未実装（Phase 4 以降）
- **住人の移動**：schedule に基づく GLB の移動・部屋間の移動・Corridor / Aft Observation Deck の歩行・waypoint・NavMesh・A*
- **アニメーションと姿勢**：walk / sit / sleep / eat の各アニメーションの追加、住人の姿勢の変更
- **小物・演出**：食事・バナナ・ドングリ・ニンジン・書道・資格本、赤い煙・緑の煙、特殊料理イベントの描画
- **住人モデルと schedule の居場所の不一致**（モデルは既存の位置のまま）：
  - 例：船 08:30 では、Room4 に置かれた仔馬・アヒルも、Room4 が Lock されると更新が止まります（schedule 上の Dさんは Aft Observation Deck）。
  - Phase 4 で、住人モデルを schedule の居場所へ移すときに一致させます。
