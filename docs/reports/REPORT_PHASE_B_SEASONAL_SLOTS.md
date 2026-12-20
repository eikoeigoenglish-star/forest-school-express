# Phase B：Train / Ship の季節装飾スロット（定義だけ。装飾はまだ置かない）

baseline：Phase A の production ZIP（`forest-school-express-phaseA-lounge-extension.zip`）

## 1. 結果

- Train と Ship の Dining & Lounge に、**季節装飾スロットを1か所ずつ**正式に定義しました（`js/interior/seasonalslots.js`）。
- 2つのスロットは**同じ外形（幅 1.3 × 奥行 1.2 × 高さ 2.1 m）**です。装飾を1つ作れば、座標を書かずに Train にも Ship にも置けます。
- 装飾・GLB・placeholder・日付ロジックは作っていません。通常の画面は、Phase A と同じ**何も置かれていない空き床**のままです。
- スロットの箱は `?debug=1` のときだけ表示できます（通常は OFF）。
- Train の延長区画には、既存と同じ吊りランプを1つ足しました。天井のリブも既存ピッチのまま並びを均等にしています。

## 2. テスト

| 時点 | tests | pass | fail |
|---|---|---|---|
| Phase B 開始時（Phase A の ZIP のまま） | 241 | 239 | 2 |
| **asset hash 修正後＝Phase B baseline** | **241** | **241** | **0（全件 green）** |
| final | **258**（+17） | 258 | 0 |

### 0. asset hash の正常化

- 原因：`monkey.glb` と `squirrel.glb` が polished 版（正式採用）に差し替わっていて、テストの期待 md5 が旧 asset のままでした。旧値は同梱の `monkey_before.glb` / `squirrel_before.glb` と一致することを確認しています。squirrel の行は、すぐ上の monkey の行でテストが止まっていたため、これまで表に出ていませんでした。
- 修正したテストは2つです。
  - `residentmovement_phase4c`：monkey を `718031283449…`、squirrel を `2dc05c3246a0…` に更新
  - `mealprops_phase4f7`：models/ 全 GLB の集約 md5 を `daa6d5ba…` に更新（GLB は 14 ファイルのまま、増減なし）
- asset 本体は変えていません。アサーションの削除・緩和もありません。無関係なテストにも触れていません。

### Phase B で既存テストを変えた箇所

いずれも Phase A までと同じ方式（期待値の更新＋理由のコメント）で、検査そのものは弱めていません。

- `lounge_extension_phaseA`：照明（吊りランプ 3 → 4、lights 4 → 5）と、train.js の「季節装飾のコードが無い」検査を Phase B の追加分に合わせました。train.js は Phase B の差分を戻してから、Phase A と同じ検査を続けています。
- `kyoto_rivers_phase4f4`：新規の `seasonalslots.js` を集約 md5 の対象から外しました。残り 69 ファイルの md5 は変わっていません。
- `smokepolish_phase4f7_1`：train.js の期待 md5 を更新しました。

新規テストでは、`train.js`・`lounge.js`・`main.js` の **Phase B の差分を戻すと Phase A の md5 に一致する**ことを確認しています。つまり、差分はスロット・照明・リブ・debug の箱だけです。

## 3. スロットの仕様（`js/interior/seasonalslots.js`）

three.js にも DOM にも依存しないので、Phase C の日付ロジックからそのまま読めます。

```js
SEASONAL_DECORATION_SLOTS.train.lounge / .ship.lounge
  { id, vehicle, zone: 'lounge', location: 'Dining & Lounge', side,
    position: { x, y, z }, rotationY, facing: { x, z },
    width, depth, height, floorY, ceilingY }
getSeasonalDecorationSlot(vehicle, zone = 'lounge')
listSeasonalDecorationSlots()
seasonalSlotBox(slot)            // ワールド座標の占有範囲
fitsSeasonalSlot(slot, { width, depth, height })
placeInSeasonalSlot(slot, object3D)
SEASONAL_SLOT_ENVELOPE = { width: 1.3, depth: 1.2, height: 2.1 }
```

**装飾側の約束**（vehicle に依存しません）

- 装飾のローカル原点は足元の中心、正面はローカル +Z（glTF の前向き）とする
- `placeInSeasonalSlot` で `position` と `rotation.y` を設定すると、正面が部屋の中（`facing`）を向く
- **ローカルの外接箱が |x| ≤ 0.65・|z| ≤ 0.6・0 ≤ y ≤ 2.1 に収まれば、安全に置ける**（下の検査で保証）
- 当たり判定は装飾側で足す（スロット自体は何も塞がない）

### Train

| 項目 | 値 |
|---|---|
| position | (13.3, 0, 0.95)・右舷 |
| rotationY | 0（正面 +Z＝通路の方） |
| 占有範囲 | x 12.65〜13.95 / z 0.35〜1.55 / y 0〜2.1 |
| 幅 × 奥行 × 高さ | **1.3 × 1.2 × 2.1 m** |

- x は実装の窓の位置から求めました。右舷の1枚目（10.4〜12.8）と2枚目（13.8〜16.2）の窓の間にある柱（紋章バナー）の中心です。
- 窓に掛かるのは、両側の窓の端 0.15 m ずつ（各窓の 6%）だけです。窓枠・カーテン・壁ランプ・バナーからは 0.1 m 以上離れています。
- 天井まで 0.25 m 以上あります（側壁の上端 2.35 m、その上は丸い天井）。
- ホログラムの像の端から 0.4 m 以上、食卓と最初の椅子から 1.4 m 以上、本棚から 3 m 以上離れています。

### Ship

| 項目 | 値 |
|---|---|
| position | (8.75, 0, 7.2)・船首側・port |
| rotationY | π（正面 −Z＝通路の方） |
| 占有範囲 | x 8.1〜9.4 / z 6.6〜7.8 / y 0〜2.1 |
| 幅 × 奥行 × 高さ | **1.3 × 1.2 × 2.1 m** |

- サービスカウンターの前面（x 7.38）から 0.72 m、アームチェアの背（x 10.25）から 0.85 m あり、どちらの間も歩いて通れます。
- 窓台（z 7.98）からは 0.18 m、天井の梁の下面（2.64 m）までは 0.5 m 以上あります。
- ⚠️ **窓**：左舷1枚目の窓（7.9〜9.9）の前にあり、**窓の幅の 65% に掛かります**。両端（0.2 m と 0.5 m）と上部の海は見え、ほかの窓には掛かりません。これは上限の箱なので、ツリーや笹のように上が細い装飾なら、実際に隠れる面積はもっと小さくなります。この場所の空き床はこの窓の前しかないため、ここに決めました。窓をもっと見せたい場合は、Ship だけ幅を 1.0 m 程度に絞る選択肢があります（ただし共通の外形ではなくなります）。

## 4. 家具・歩行ルートとの関係（Node テスト＋実ブラウザ）

| | Train | Ship |
|---|---|---|
| 家具・当たり判定・メッシュ（床以外）との重なり | 0（実行時の扉・ホログラム・住人の体を含む） | 0 |
| 住人の席（schedule 30 分ごと＋7:30・12:30・18:30、58 件）からの最短距離 | 2.0 m | 1.25 m |
| 料理（meal props）・煙・バナナ | 重ならない | 重ならない |
| 住人の歩行ルート | Corridor だけ（3 m 以上離れている） | Aft Deck だけ（5 m 以上） |
| 主な歩行ルートからの距離 | 0.5 m 以上（入口 → 通路 → 食卓の左舷 → ラウンジ） | 2 m 以上（入口 → 中央 → Aft Deck） |
| プレイヤーの歩行（実際の当たり判定） | 26 区間すべて到達 | 22 区間すべて到達 |
| スロットに将来の装飾の当たり判定を仮置きした場合 | 26 区間すべて到達 | 22 区間すべて到達 |

歩行区間には、入室・退出・食卓（両側）・ソファーとアームチェア・ホログラム・カウンター・スロットの前と両脇が含まれます。

## 5. Train の延長区画の微調整

### 照明：変更あり

- **原因**：点光源の照度を計算すると、延長区画の床は食卓まわりの約6割でした（0.42 対 0.70）。
- **既存の灯を回せない理由**：6灯のどれを回しても、どこかが暗くなります。カウンター用の灯なら天板が 3.27 → 0.94、後方の補助光なら最後部の席が 1.32 → 0.55、ホログラム前の補助光ならホログラムと本棚が 0.82 → 0.15〜0.29、食卓の灯なら食卓が約 −25% です。
- **対応**：
  - 延長区画の通路の上（x 13.3・z 2.15）に、**大テーブルと同じ吊りランプ**（既存の `pendant()`）を1つ足しました。スロットの真上ではありません。
  - 列車の点光源を **6 → 7** にしました（船は6のまま）。数は乗り物ごとに固定なので、シェーダーの再コンパイルは乗車時の1回だけです。
- **画面の明るさ**（スロット周りの画素の平均、Phase B ÷ Phase A）：
  - morning 1.03 / day 1.04 / evening 1.06 / night 1.10
  - 暗すぎも明るすぎもせず、夜は昼より暗いままで、夜だけ光るようなことはありません。

### 天井リブ：変更あり

- ピッチは既存の 1.5 m のままです。前後の余りを Phase A の「前 0.75 m・後ろ 1.35 m」から、**両端とも 1.05 m**（10本）にしました。
- 天井の埋め込み灯は、リブとリブの真ん中（9つ）に置き直しました。
- 同じ式で長さを 12.0 m にすると v12〜Phase 4F の並びと一致するので、既存部分の作り方は変わっていません。

## 6. Browser QA（headless Chrome + SwiftShader、`tests/qa_phaseB_slots_browser.py`）

FAIL は 0 件です。

| 項目 | 結果 |
|---|---|
| debug 表示 | 何も付けない／`?debug=1` だけ／`?seasonalSlots=1` だけでは表示しない。`?debug=1&seasonalSlots=1` で表示。`DHT.debug.seasonalSlots(true/false)` で付け外しでき、外した後に残らない。`DHT.debug` 自体が `?debug=1` のときだけ存在 |
| Train | 右舷、ホログラムと食卓の間に見える。家具・住人・歩行ルートに重ならず、周囲を歩ける |
| Ship | Lounge の船首側・port。家具・住人・歩行ルートに重ならず、周囲を歩ける |
| Time modes（Train のスロット周り） | morning / day / evening / night とも異常なし（上の明るさ） |

## 7. Runtime QA

console error・page error・読めなかった資源・NaN・Infinity は、すべてのページ（Phase A／Phase B、Train／Ship）で 0 でした。

## 8. Performance

| | Phase A | Phase B |
|---|---|---|
| Train Lounge 区画のメッシュ数 / 三角形 | 29 / 67,952 | 29 / 68,954（+1,002＝吊りランプ1つ） |
| Train 全景の draw calls / 三角形 | 132 / 702,694 | 133 / 709,643 |
| Train の PointLight | 6 | 7 |
| Train frame ms（10 秒 × 2 回、2 回目の中央値） | 1,289 | 1,294（7個目の灯を外すと 1,226） |
| Ship 全景の draw calls / 三角形 | 105 / 259,899 | 105 / 259,899（同一） |
| debug の箱を表示したとき | — | draw calls +5・三角形 +32（debug 時だけ） |

SwiftShader は CPU 描画なので、1回目の計測は 1,423〜1,699 ms と大きく揺れました。2回目の値の差（+0.4%）はノイズの範囲で、目立った増加はありません。点光源が1つ増えるぶん、フラグメントごとの照明計算は1つ増えますが、実際の GPU では軽微なはずです（この環境では計測できません）。

## 9. production の変更ファイル

| ファイル | 内容 |
|---|---|
| `js/interior/seasonalslots.js`（新規） | スロットの定義と API |
| `js/interior/lounge.js` | 吊りランプ1つ・リブの並び・埋め込み灯の位置 |
| `js/interior/train.js` | 列車の PointLight 7・debug の箱（`showSeasonalSlots`。Ship も継承） |
| `js/main.js` | `DHT.debug.seasonalSlots` |

ship.js・shipbuild.js・shiplayout.js・layout.js・residentplacement.js・mealprops.js・schedule・Room Lock・movement・sleep・blink・journey は無変更です（md5 で確認）。詳細は `changed_files_phaseB.txt` にあります。

## 10. Phase C へ

```js
import { getSeasonalDecorationSlot, fitsSeasonalSlot, placeInSeasonalSlot } from './interior/seasonalslots.js';
const slot = getSeasonalDecorationSlot(interior.kind);          // 'train' | 'ship'
if (fitsSeasonalSlot(slot, decoration.size)) placeInSeasonalSlot(slot, decoration.object);
```

日付 → テーマ → 装飾の選択は Phase C 側の仕事です。スロットは日付を知りません。
