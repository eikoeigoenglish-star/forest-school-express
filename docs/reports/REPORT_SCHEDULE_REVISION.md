# REPORT — Train / Ship 住人スケジュールの改定（承認済み時刻表の反映・Lock 再計算・全分検証）

## 判定

**PASS。** 検証は `qa/schedule_revision/schedule_validation.json` の 49 項目で、すべて PASS。

- 承認済みの時刻表を正本（TSV 2 本）に反映した。
- 既存の生成スクリプトで runtime データを作り直した（生成スクリプトは無変更）。
- Lock を全分で再導出した。結果、Lock 区間は列車・船の全部屋で改定前から **unchanged**。
- 列車・船 × 9 人 × 1440 分 = **25,920 resident-minute がすべて PASS**。
- movement zone の在席は、承認済みの表と **1440 分すべてで一致**。

元の `dht-express-phase4b.zip`（md5 `b9294d4b4347f67da898042624f3c996`）は上書きしていない。成果物は `dht-express-phase4b-schedule-revised.zip`。

---

## 1. 修正したファイル

| ファイル | 種類 | 内容 |
|---|---|---|
| `data/residents/dht_express_resident_schedule_train_with_dynamic_lock.tsv` | **正本** | 7 行を改定 → 103 行から 109 行 |
| `data/residents/dht_express_resident_schedule_ship_with_dynamic_lock.tsv` | **正本** | 4 行を改定 → 102 行から 106 行 |
| `js/interior/data/residentschedule.js` | 生成物 | `node tools/build_resident_schedule.mjs` で再生成。`--check` で 2 本の TSV と一致 |
| `js/interior/residentplacement.js` | placement の表 | C・H の Corridor / Aft の立ち位置を 4 行追加（§23） |
| `tests/residentschedule.test.mjs` ほか 2 本 | テスト | 旧時刻表の値を書き込んでいた assertion を新しい時刻表に更新（§22） |

- 生成スクリプト `tools/build_resident_schedule.mjs` は**無変更**（md5 `3270822b…` 同一）。build script の変更は 0。
- 正本と生成物の関係（スクリプト冒頭のコメントどおり）：正本は TSV 2 本、生成物は `js/interior/data/residentschedule.js`（手で編集しない）。
  - 生成スクリプトは、TSV の Lock 列が正式ルールと一致するかを**検証**するが、Lock を**計算**はしない。
  - そのため Lock の再導出は、repo の外の作業スクリプト（`schedule_revision_scripts.zip` の `revise_schedule.py`）で正式ルールから計算し、TSV の Lock 列と「(Lock)」表記に書き込んだ。
  - その TSV を、既存の生成スクリプトに通した。
- 改定の手順：変更する行は、旧行（キャラ・時間帯・場所）が完全一致することを確認してから置き換えた。
  - 分割した行は、時間帯が元の行の範囲をぴったり埋めることも確認した。
  - それ以外の行は 1 文字も変えていない。

## 2. 列車の変更点

| 住人 | 改定前 | 改定後 |
|---|---|---|
| S | 15:00–17:00 Corridor | 15:00–16:00 Corridor（セリフ・備考は旧行のまま）／**16:00–17:00 Room2**「今日はもう十分歩きました。少し休みます。」運動後の休憩 |
| A | 05:00–07:00 Corridor | **05:00–06:00 Room3**「起きたばかりよ。もう少しここでゆっくりするわ。」起床後、Room3でゆっくり／06:00–07:00 Corridor（旧行のまま、早朝の散歩） |
| M | 05:00–07:00 Corridor | **05:00–07:00 Room3**「おはようございます。体が起きるまで、もう少しゆっくりします。」起床後、Room3でゆっくり |
| M | 08:00–11:00 View Room | 08:00–10:00 View Room（旧行のまま）／**10:00–11:00 Corridor**「朝は体を動かしたくなるんです。少し歩いてきますね。」朝の運動 |
| C | 07:00–12:00 Room2 | 07:00–11:00 Room2（旧行のまま）／**11:00–12:00 Corridor**（§4） |
| H | 19:00–22:00 Room2 | 19:00–20:00 Room2（旧行のまま）／**20:00–21:00 Corridor**／21:00–22:00 Room2（§5） |
| D | 08:00–11:00 Corridor | **08:00–11:00 Dining & Lounge**（§6） |

維持したもの：Sy 02:00–04:00・22:00–24:00、Y 07:00–10:00、A 17:00–18:00、S 05:00–06:00、M 16:00–17:00 の Corridor。その他の行もすべて改定前のまま。

## 3. 船の変更点

| 住人 | 改定前 | 改定後 |
|---|---|---|
| S | 05:00–06:00 Aft Observation Deck | **05:00–06:00 Room2**「おはようございます。起きたばかりなので、もう少しゆっくりします。」起床後、Room2でゆっくり |
| C | 07:00–12:00 Room2 | 07:00–10:00 Room2／**10:00–11:00 Aft Observation Deck**／11:00–12:00 Room2（Room2 の 2 行は旧行のセリフ・備考のまま）（§4） |
| H | 19:00–22:00 Room4 | 19:00–20:00 Room4（旧行のまま）／**20:00–21:00 Aft Observation Deck**／21:00–22:00 Room4（§5） |
| D | 08:00–11:00 Aft Observation Deck | **08:00–11:00 Dining & Lounge**（§6） |

維持したもの：Sy 02:00–04:00・22:00–24:00、A 05:00–07:00・17:00–18:00、M 05:00–07:00・16:00–17:00、Y 07:00–10:00、S 15:00–17:00 の Aft。

## 4. C の新しい散歩

| 乗り物 | 時間 | 場所 | セリフ | 備考 |
|---|---|---|---|---|
| 列車 | 11:00–12:00 | Corridor | ちょっと歩いてこよっと。岡山観光でもこれくらい歩くからね。 | 散歩 |
| 船 | 10:00–11:00 | Aft Observation Deck | ちょっと甲板を歩いてこよっと。岡山観光でもこれくらい歩くからね。 | 散歩 |

- 岡山好きの設定（Room2 の「岡山の桃とマスカット…」の行）はそのまま残した。

## 5. H の新しい散歩

| 乗り物 | 時間 | 場所 | セリフ | 備考 |
|---|---|---|---|---|
| 列車 | 20:00–21:00 | Corridor | 食後ですし、少し歩いてきます。夜の景色も悪くありませんね。 | 食後の散歩 |
| 船 | 20:00–21:00 | Aft Observation Deck | 同上 | 食後の散歩 |
| 列車・船 | 21:00–22:00 | Room2 / Room4 | 散歩から戻りました。そろそろ休む準備をしましょう。 | 散歩後の休憩 |

## 6. D の車内散歩の削除

- 列車・船とも、08:00–11:00 を **Dining & Lounge**「朝のうちに少し資格の勉強をしておきます。次は何を受けようかな。」（備考：資格勉強・読書）にした。
- D の movement zone の滞在は、列車・船とも **0 分**（§14）。
- 立ち位置は、D の既存の Dining の床（列車 floor-mid、船 floor-aft）。D は 07:00–08:00・11:00–12:00 にも Dining にいるので、08:00–12:00 は同じ場所に続けていることになる。

## 7. S の変更

- 列車：16:00–17:00 を Room2 での運動後の休憩にした。散歩は 05:00–06:00・15:00–16:00。
- 船：05:00–06:00 を Room2（起床後）にした。散歩は 15:00–17:00。

## 8. A の変更

- 列車：05:00–06:00 を Room3（起床後）にした。散歩は 06:00–07:00（早朝の散歩、旧行のまま）と 17:00–18:00。
- 船：変更なし（05:00–07:00・17:00–18:00）。

## 9. M の変更

- 列車：
  - 05:00–07:00 を Room3（起床後）にした。
  - 08:00–10:00 は View Room。
  - **10:00–11:00 Corridor を朝の運動にした。** セリフは M の既存の「朝は体を動かしたくなるんです。」を引き継いだ。
  - 16:00–17:00 Corridor は維持。
- 船：変更なし（05:00–07:00・16:00–17:00）。

## 10. 列車 Corridor の在席の結果

**最大 1 人、違反 0**（1440 分すべてを確認）。承認済みの表と 1440 分すべてで一致。

| 時間帯 | Corridor |
|---|---|
| 00:00–02:00 | なし |
| 02:00–04:00 | Sy |
| 04:00–05:00 | なし |
| 05:00–06:00 | S |
| 06:00–07:00 | A |
| 07:00–10:00 | Y |
| 10:00–11:00 | M |
| 11:00–12:00 | C |
| 12:00–15:00 | なし |
| 15:00–16:00 | S |
| 16:00–17:00 | M |
| 17:00–18:00 | A |
| 18:00–20:00 | なし |
| 20:00–21:00 | H |
| 21:00–22:00 | なし |
| 22:00–24:00 | Sy |

分ごとの一覧は `movement_occupancy_by_minute.csv`。

## 11. 船 Aft Observation Deck の在席の結果

**最大 2 人、違反 0。** 承認済みの表と 1440 分すべてで一致。

| 時間帯 | Aft |
|---|---|
| 00:00–02:00 | なし |
| 02:00–04:00 | Sy |
| 04:00–05:00 | なし |
| 05:00–07:00 | A + M |
| 07:00–10:00 | Y |
| 10:00–11:00 | C |
| 11:00–15:00 | なし |
| 15:00–16:00 | S |
| 16:00–17:00 | S + M |
| 17:00–18:00 | A |
| 18:00–20:00 | なし |
| 20:00–21:00 | H |
| 21:00–22:00 | なし |
| 22:00–24:00 | Sy |

## 12. 船で同時に歩く 2 人の組み合わせ

| 組み合わせ | 時間 |
|---|---|
| A + M | 120 分（05:00–07:00） |
| S + M | 60 分（16:00–17:00） |

**この 2 組以外の組み合わせは 0。**

route の割り当て（今回は記録のみ。route の座標・waypoint・`residentmovement.js` は変更していない）：

| route | 住人 |
|---|---|
| PORT ROUTE | A・S・C・Sy |
| STARBOARD ROUTE | M・Y・H |

同時に歩く A + M・S + M は、どちらも PORT / STARBOARD に分かれる。

## 13. Walk 対象 7 人の movement 時間

| 住人 | 列車 Corridor | 船 Aft |
|---|---|---|
| C | 11:00–12:00（60 分） | 10:00–11:00（60 分） |
| S | 05:00–06:00・15:00–16:00（120 分） | 15:00–17:00（120 分） |
| H | 20:00–21:00（60 分） | 20:00–21:00（60 分） |
| Y | 07:00–10:00（180 分） | 07:00–10:00（180 分） |
| A | 06:00–07:00・17:00–18:00（120 分） | 05:00–07:00・17:00–18:00（180 分） |
| Sy | 02:00–04:00・22:00–24:00（240 分） | 02:00–04:00・22:00–24:00（240 分） |
| M | 10:00–11:00・16:00–17:00（120 分） | 05:00–07:00・16:00–17:00（180 分） |

7 人全員に散歩の時間がある。

## 14. D の movement 時間 = 0 の確認

- 列車 Corridor 0 分、船 Aft 0 分。
- 08:00–11:00 は列車・船とも、180 分すべて「Dining & Lounge／資格勉強・読書」。

## 15. 隙間（gap）の結果

**gap = 0**（列車・船、9 人 × 1440 分）。

次の 3 つの独立した確認で、すべて 0。

- 生成スクリプトの内部検査
- repo の `validateResidentSchedule`
- 生 TSV から計算する独立実装

## 16. 重なり（overlap）の結果

**overlap = 0**（同じ 3 つの確認で 0）。

## 17. 部屋の在席数の結果

Phase 2.5 / 3 と同じ基準（`validateResidentSchedule`、1 つの場所に最大 4 人）で確認した。

- **定員超過 0。** 最大は列車・船とも 4 人（列車 00:00 の Room2 = C・S・H・Y、船 06:00 の Dining & Lounge など）で、改定前と同じ。
- placement（Phase 4A の検証、全分）：
  - 立ち位置の欠落 0、同時刻の立ち位置の重なり 0。
  - 住人間の最短距離：列車 0.65 m、船 0.60 m。

## 18. Lock の再計算の結果

正式ルール「その部屋に 1 人以上いて、そこにいる全員が睡眠中 ⇔ Lock」で、列車・船 × 全部屋 × 1440 分を、改定後の住人の状態から再導出し、TSV の Lock 列へ書き戻した。

- Lock の値が変わった行：**0**。
- 時間帯の途中で Lock が変わるために分割が必要になった行：**0**。
- 理由：今回の移動先は、どれも次のどちらかで、睡眠中だけの部屋の構成が変わる分がなかった。
  - 起きている住人がすでにいる部屋（列車 05:00 台の Room3 は D が起きている、など）
  - 部屋ではない場所（Corridor・Aft・Dining）

## 19. Lock の不一致の結果

**Lock mismatch = 0**（列車・船 × 1440 分）。次の 3 つすべてが一致。

- 住人の状態から導いた Lock
- TSV の Lock 列と「(Lock)」表記
- resolver の `getRoomState().locked / tsvLocked`

部屋以外の場所での Lock = TRUE も 0。

## 20. Lock 区間の before / after

| 乗り物 | 部屋 | before | after | 状態 |
|---|---|---|---|---|
| 列車 | Room1 | 00:00–05:00 | 00:00–05:00 | **unchanged** |
| 列車 | Room2 | 00:00–05:00 / 23:00–24:00 | 同じ | **unchanged** |
| 列車 | Room3 | 00:00–05:00 / 08:00–12:00 / 15:00–16:00 | 同じ | **unchanged** |
| 船 | Room1 | 00:00–05:00 | 同じ | **unchanged** |
| 船 | Room2 | 00:00–05:00 / 21:00–24:00 | 同じ | **unchanged** |
| 船 | Room3 | 00:00–06:00 / 08:00–10:00 / 13:00–17:00 | 同じ | **unchanged** |
| 船 | Room4 | 00:00–05:00 / 08:00–12:00 / 15:00–16:00 | 同じ | **unchanged** |

`lock_intervals_after_revision.csv` にも同じ内容を出力した。既存テストの「Lock 区間が仕様どおり」（Phase 2.5 の train §10 / ship §11）も PASS。

## 21. 25,920 resident-minute の検証結果

| 乗り物 | 件数 | 結果 |
|---|---|---|
| 列車 | 12,960 | **PASS** |
| 船 | 12,960 | **PASS** |
| **合計** | **25,920** | **PASS** |

- 各分・各住人について、resolver の状態（場所・睡眠・Lock・セリフ・TSV 行番号）が生 TSV の行と完全に一致した。
- placement の検証（Phase 4A）も 12,960 × 2 で ok。

## 22. resolver の回帰

- `js/residentschedule.js`（resolver）は**無変更**（md5 同一）。API の名前・引数の数・戻り値の形は変わっていない。
  - 対象：`getResidentState` / `getAllResidentStates` / `getRoomState` / `getAllRoomStates` / `getLocationState` / `getResidentsInLocation` / `getLocationOccupancy` / `findMatchingStates` / `validateResidentSchedule` など 15 関数。
- 乗り物の分離：同じ時刻でも列車と船の状態は独立している（違う場所にいる resident-minute は 4,500）。
  - 列車に Room4 / Aft は出てこない。船に Corridor は出てこない。
- 既存テスト（repo のルートから実行）：**5 本・55 件すべて PASS**。

  | テスト | 件数 |
  |---|---|
  | residentschedule | 17 |
  | residentplacement | 10 |
  | residentmovement | 9 |
  | roomaccess | 9 |
  | scheduleclock | 10 |

- 旧時刻表の値を書き込んでいたため更新した assertion（意味は変えず、値だけ新しい時刻表に合わせた）：

  | テスト | 更新前 | 更新後 |
  |---|---|---|
  | residentschedule：行数 | 列車 103 / 船 102 | 109 / 106 |
  | residentschedule：船 08:30 の Aft | Y・D | Y のみ（D は列車・船とも Dining & Lounge も追加で確認） |
  | residentschedule：列車 S 16:45 | Corridor（900–1020） | Room2（960–1020、運動後の休憩）。15:30 は Corridor も追加で確認 |
  | residentmovement：movement zone に入る住人 | cat, dog, pony, rabbit, squirrel, tiger | cat, dog, duck, monkey, rabbit, squirrel, tiger（D なし、C・H あり）。C・H は「walk clip はあるが route なし → stationary」 |
  | residentmovement：船の甲板で静止する住人の例 | D 08:30 | M 05:30（D 08:30 は Dining であることも確認） |
  | residentplacement：船 08:30 の D の zone | aft | lounge（schedule の場所の zone と一致することも確認） |

- 補足：`tests/residentmovement.test.mjs` の 1 件目は GLB を実行場所（cwd）相対で読む。repo の外から実行すると、**元の ZIP でも**落ちる（既存の性質で、今回の回帰ではない）。
- ブラウザ（一時サーバー、本体と同じ repo）で 11 ケースを確認した。対象は、列車 11:30 C・20:30 H・10:30 M・06:30 A・16:30 M・08:30 D、船 10:30 C・20:30 H・05:30 A+M・16:30 S+M・08:30 D。
  - placement エラー 0、ページエラー 0。
  - schedule の場所 = 実際の zone、表示あり。

## 23. 今回変更していないもの

| 対象 | 状態 |
|---|---|
| `tools/build_resident_schedule.mjs`（生成スクリプト） | 無変更 |
| `js/residentschedule.js`（resolver） | 無変更 |
| `js/interior/residentmovement.js`（MOVEMENT_ROUTES・WALK_TUNING・歩行ロジック） | 無変更 |
| `js/interior/data/residentanimations.js` | 無変更 |
| GLB（dog / squirrel / monkey / duck / hachiware_cat / baby_tiger / rabbit / kouma ほか） | すべて無変更 |
| `baby_tiger_walk.glb`・`hachiware_cat_walk.glb`・`rabbit_walk.glb` | 未導入 |
| 船の Port / Starboard route | 未実装（§12 は記録のみ） |
| 元の `dht-express-phase4b.zip` | 上書きなし |

**placement の追加（ご承認済み）**：`residentplacement.js` に、新しい座標を作らず既存の slot を共有する 4 行だけを追加した。

| 乗り物・場所 | 住人・時間 | slot（元の持ち主） | 座標 |
|---|---|---|---|
| 列車 Corridor | C 11:00–12:00 | corr-b（S） | (-2.4, 0, 3.95) |
| 列車 Corridor | H 20:00–21:00 | corr-c（A） | (-1.2, 0, 3.95) |
| 船 Aft | C 10:00–11:00 | bench-s1（S のベンチ） | (15.77, 0.47, 1.2) |
| 船 Aft | H 20:00–21:00 | bench-p1（M のベンチ） | (15.77, 0.47, 6.0) |

- どれも、その時刻はその場所に C / H の 1 人だけ。placement の検証で、同時刻の共有 0。
- これがないと、C・H はその時間 placement エラーで非表示になっていた（ResidentPlacer の安全側の挙動）。

## 24. 次の Walk 正式統合に必要な情報

1. **歩く住人の割り当て（新しい時刻表で確定）**
   - 列車 Corridor は常に 1 人なので、lane は 1 本で足りる。同時に歩く住人がいないので、既存の lane（Y・S 用）を流用しても重ならない。
   - 船 Aft は、同時に 2 人になるのが A+M（05–07）と S+M（16–17）だけ。PORT（A・S・C・Sy）と STARBOARD（M・Y・H）で分ければ重ならない。
2. **現在の movement の状態**（今の GLB・route のまま）

   | 住人 | 状態 |
   |---|---|
   | S・Y | patrol |
   | A・Sy・M | stationary（Walk GLB が未導入） |
   | C・H | stationary（Walk clip はあるが MOVEMENT_ROUTES / WALK_TUNING がない） |
   | D | movement zone に来ない |

3. **統合で必要な作業**
   - `baby_tiger_walk.glb`・`hachiware_cat_walk.glb`・`rabbit_walk.glb` への置き換え
   - `emit_resident_animations.mjs` の再実行
   - `MOVEMENT_ROUTES` に tiger / cat / rabbit / monkey / duck を追加。船は PORT / STARBOARD の 2 系統
   - `WALK_TUNING` を追加。asset の QA で出した推奨値：

     | 住人 | timeScale | stance | speed |
     |---|---|---|---|
     | Sy | 1.2 | 0.156 | 0.187 m/s |
     | A | 1.2 | 0.131 | 0.157 m/s |
     | M | 1.2 | 0.0863 | 0.104 m/s |

     C・H はまだ計測していない。
4. **テストの更新が必要になる箇所**：統合時は residentmovement テストの「C・H は stationary（route なし）」を patrol の確認に、placement の C・H 共有 slot を、歩き始めの位置の確認に置き換える。
