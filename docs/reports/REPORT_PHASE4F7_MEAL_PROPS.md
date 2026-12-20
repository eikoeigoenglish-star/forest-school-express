# REPORT — Phase 4F-7 Meal Props

列車・船の Dining & Lounge / View Room / Aft Observation Deck で、食事中の住人の前に料理（meal props）を表示しました。

- 怪しい料理は、リンさんが C・S にすすめられる場面では赤い煙、H にすすめられる場面では緑の煙を出します。
- C が View Room で食べるのはバナナです。それ以外は breakfast / lunch / dinner の汎用3種です。

分岐は、データの表（規則表）1つと resolver 1つにまとめています。

---

## 1. baseline の test 件数

baseline は Phase 4F-6 完了済みの作業ツリーです。着手前に `npm test` を実行しました。

```text
tests 174 / pass 174 / fail 0
```

完成時は次の通りです。

```text
tests 187 / pass 187 / fail 0   （既存 174 + 新規 13）
```

## 2. 何をどう実装したか

既存の住人配置とセリフの層には手を入れず、その外側に meal prop layer を1枚足しました。

```text
resident state（schedule の行：location・備考・セリフ・時刻）   ← 既存。読むだけ
  + resident mode（schedule / absent / prelaunch / newyear）    ← 既存（Phase 4F-1 / 4F-6）
        ↓ resolveMealType()     js/mealprops.js      … どの料理か（または出さない）
        ↓ resolveMealSlot()     js/mealprops.js      … 住人が座る placement slot → 固定 meal slot
        ↓ MealPropLayer         js/interior/mealvisual.js … その slot の料理（と煙）だけを表示
```

| file | 役割 |
|---|---|
| `js/mealprops.js`（新規） | meal type resolver・規則表・固定 meal slot のデータ。three.js / DOM に依存しない |
| `js/interior/mealvisual.js`（新規） | 料理6種の形、煙、`MealPropLayer`。THREE を外から受け取るので Node のテストでも本物の three.js で動く |
| `js/interior/train.js` | 結線の12行（生成・置き直し時の invalidate・毎フレームの update・dispose・QA 用 getter）。`ShipInterior` は継承するので `ship.js` は無変更 |

GLB の追加はゼロです。料理は three.js の基本図形を組み合わせた簡素な形です。

## 3. meal type resolver の考え方

**if 文を並べず、`MEAL_RULES` というデータの表を上から照合して、最初に当たった行の meal type を返します。**

```js
MEAL_RULES = [
  { type: 'mystery_red',   resident: 'rin', note: /赤い煙/ },   // すすめられる側のリンさんだけ
  { type: 'mystery_green', resident: 'rin', note: /緑の煙/ },
  { type: 'banana',        note: /バナナ/ },
  { type: 'breakfast',     note: /朝食/ },
  { type: 'lunch',         note: /昼食/ },                      // C・S の「赤い煙をすすめながら昼食」もここ
  { type: 'dinner',        note: /夕食/ },                      // H の「緑の煙をすすめながら夕食」もここ
  { type: 'timeBand',      note: /食事/ },                      // 種類の書かれていない食事 → 時間帯（将来用）
]
```

**入力**

- resident（`residentId`）
- いまの state（`location`・`sleeping`）
- 時間帯（`startMinutes` → `mealTimeBand`）
- 既存の文脈（schedule の備考 `note`）
- resident mode

**出さない条件（resolver の入口で判定）**

- resident mode が `schedule` 以外（PRELAUNCH_EMPTY の `absent`、PRELAUNCH_READY の `prelaunch`、元日の `newyear`）
- location が対象の3か所以外（私室 Room1〜4、Corridor）
- sleeping
- どの規則にも当たらない（食事の場面ではない）

**セリフとの整合**

食事の判定に使う備考と、そのときのセリフは schedule の同じ行にあります。そのため、表示される料理とセリフの文脈は必ずそろいます。unit test では列車・船 × 1440 分すべてについて、次を双方向で確認しています。

- 赤い煙の料理 ⇔ リンさん・C・S の「赤い煙」のセリフ
- 緑の煙の料理 ⇔ リンさんの「緑色ですか」と H の「緑の煙」のセリフ
- バナナ ⇔ C の「バナナ」のセリフ

**将来の拡張**

ドングリやニンジンは、`MEAL_RULES` に1行（例：`{ type: 'acorn', resident: 'squirrel', note: /ドングリ/ }`）を足し、`MEAL_SHAPES` に形を1つ足すだけで追加できます。今回は指示どおり実装していません。いまの S の「朝食・ドングリ」は breakfast、M の「朝食・ニンジン」も breakfast として出ます。

## 4. 固定 slot の設計

- 料理は住人の手には持たせません。住人が座る placement slot（`residentplacement.js` の `slot` 名。例：列車ラウンジの丸テーブルを挟む `lounge-4` / `lounge-3`）ごとに、既存の家具の上の1点を meal slot として固定しました（`MEAL_SLOTS[vehicle][location][slot] = { x, y, z, yaw }`）。
- その slot を使っている住人が食事中のときだけ visible にします。時間帯で同じ slot を共有する住人（列車 `lounge-3` の C と H など）は、同じ meal slot を使います。
- 置く面の高さは次の通りです。

| 置く場所 | 高さ（m） |
|---|---|
| 丸テーブル（列車） | 0.60 |
| 窓辺の小卓（列車） | 0.55 |
| コーヒーテーブル（船） | 0.46 |
| 大テーブル・食卓 | 0.777（既存の白い皿の上） |
| ソファーの座面（C のバナナ。隣の座面） | 0.49 |
| 床（S・仔馬 D の頭の前） | 0 |

- slot の数は列車9・船10です。Aft Observation Deck は対象の場所に含めていますが、いまの schedule に食事の場面がないため slot は持たせていません。将来の食事の行は表に1点足すだけで使えます。
- slot の Group は、その区画（zone）の section Group の子として作ります。そのため既存の culling がそのまま効き、Room 1 にいるときにラウンジの料理を描くことはありません。
- 検証結果（全1440分 × 列車・船）
  - 食事中なのに slot がない：0
  - 同じ時刻に2人で1つの slot を取り合う：0
  - 同時に表示される料理：最大4皿
  - 小さな丸テーブルの天板からはみ出す皿：0

## 5. 赤煙・緑煙の実装方法

- `SmokePlume` は料理の slot の子です。リンさんの slot で赤から緑へ切り替わるときは、同じ slot の煙の色が入れ替わります。
- 中身は Sprite 6枚です。2.6秒周期のループで、それぞれ位相をずらしながら上昇（器の縁から 0.45 m）・拡大（0.06 → 0.27 m）・フェードイン／アウトし、少し揺れます。
- テクスチャは中心が濃い丸の DataTexture を1枚だけ作り、全員で共有します。canvas は使いません。
- 「光りすぎない」ように、加算合成はせず通常の合成（NormalBlending）にし、不透明度は最大0.62、depthWrite は false です。色は暗い木の壁でも見える程度の明るい赤（`#e8604f`）と緑（`#7fd060`）です。
- 煙を動かすのは、区画が描かれている（見えている）ときだけです。見えない区画では止まります。
- 料理（Mesh）と煙（Sprite）はどちらも `raycast` を無効にして `userData.decorative = true` を付けています。collider も interaction target も作りません。

## 6. 元日 / prelaunch で非表示にしたこと

resolver の入口で、resident mode が `schedule` のときだけ料理を出します。

| state | 表示 |
|---|---|
| PRELAUNCH_EMPTY（住人なし） | 0 |
| PRELAUNCH_READY（mode `prelaunch`） | 0 |
| 2027-01-01 元日（mode `newyear`） | 0 |
| TRAIN_JOURNEY / SHIP_JOURNEY（通常） | 表示 |
| JOURNEY_COMPLETE | 表示（下記） |

**判断した点：** JOURNEY_COMPLETE でも船の住人は通常 schedule を続けて、同じ食事のセリフを話します。料理を消すと、「バナナおいしい」と言っているのにバナナがない、といった不整合が起きます。そのため、mode が `schedule` であれば表示する、という1つの条件にそろえました。JOURNEY_COMPLETE で出したくない場合は、resolver の入口を1行変えるだけで対応できます。

`DHT.debug.setJourney` で reload せずに 2027-01-03 → 01-01 → 2026-12-31 → 2027-01-02 と切り替えて、表示 → 0 → 0 → 表示 となることを browser で確認しました。

## 7. QA 結果

browser QA は Chrome（SwiftShader）と `tests/qa_phase4f7_browser.py` で行い、**failures 0、runtime errors 0、NaN 0、Infinity 0** でした。screenshot は QA artifacts にあります。

| 項目 | 結果 |
|---|---|
| A 昼食 12:30（列車・船） | リンさん：mystery_red（赤い煙）、C：lunch、S：lunch。3人とも「赤い煙」のセリフ |
| B 夕食 18:30（列車・船） | リンさん：mystery_green（緑の煙）、H：dinner。セリフは「緑色ですか！？」「緑の煙が出ていますが…」 |
| C View Room 18:30（列車・船） | C の隣の座面にバナナ。セリフは「景色を見ながら食べるバナナ…」 |
| D PRELAUNCH_READY / EMPTY | 07:30 / 12:30 / 18:30 / 19:30 すべて0 |
| E 2027-01-01 | 同じ4時刻すべて0 |
| F 汎用 | 07:30 朝食（A・D・Sy・M）、13:30 昼食（Y・A・Sy）、19:30 夕食（Y・A・Sy）。船の食卓、床の仔馬の前も確認 |
| G 食事時間外 | 10:00 / 15:00 / 22:30 は0。12:59 → 13:00 でリンさんの料理が消える |
| H 当たり判定・会話 | 料理・煙の object 30個はすべて decorative。collider 0、interaction target 0、raycast 0。丸テーブルの横で、料理が話しかけ相手として選ばれることはない |
| 煙 | 全皿で sprite が動き、最大不透明度 0.62 以下、加算合成なし、depthWrite なし |

## 8. 性能影響

同じページ・同じフレームで、料理の表示だけを切り替えて測りました。

| 場面 | 料理 | draw calls | 三角形 |
|---|---|---|---|
| 列車 12:30 ラウンジ（3皿・赤い煙） | 116 → 125 | **+9** | **+2,480** |
| 列車 07:30 食卓（4皿） | 81 → 84 | **+3** | **+1,200** |
| 船 18:30 ラウンジ（3皿・緑の煙） | 62 → 70 | **+8** | **+1,116** |

- 料理は1皿1 draw call です（部品を1つの geometry に結合し、室内の既存の頂点カラー material `paint` を共有。新しい material はなし）。1皿あたり400〜900三角形です。
- 煙は1皿あたり Sprite 6枚（6 draw calls、12三角形）です。
- 料理を消したときの値は、Phase 4F-6 baseline とまったく同じでした（列車 12:30 で 686,986 三角形）。別ページで比べた数字（+17k 三角形）は、扉や見える区画などページ間の条件差によるもので、料理の影響ではありません。
- 判定をやり直すのは、分か resident mode が変わったときだけです。毎フレームは鍵の比較と、見えている煙の更新だけで、1回あたり約0.1〜0.8 µs です。
- SwiftShader での frame ms は baseline との差が誤差の範囲でした（列車 12:30：914 → 901 ms）。

## 9. 既知の制限

- **私室の食事は出ません**（仕様どおり）。たとえば C の「朝のバナナは大事なんだよ」（06:00、Room2）は私室なので料理は出ません。
- **ドングリ・ニンジンは汎用の breakfast** です（仕様どおり。追加は表に1行）。
- **Aft Observation Deck に食事の場面はありません。** いまの schedule に存在しないためです（resolver は対応済み、slot は未定義）。
- 煙は1皿あたり6 draw calls です。将来、料理が大幅に増える場合は InstancedMesh 化で1 draw call にできます。
- C のバナナはソファーの隣の座面、S と仔馬の料理は床に置いています。小さい住人に合わせた簡素な表現で、手に持たせる処理や食事アニメーションはありません（仕様どおり）。
- 料理の位置は既存の家具に合わせて手で決めています。家具を動かした場合は `MEAL_SLOTS` の座標も合わせる必要があります（天板からのはみ出しは unit test で検知できます）。

## 変更ファイル

`changed_files_phase4f7.txt` を参照してください。production code の変更は、新規2ファイルと `train.js` の12行だけです。schedule、Room Lock、walk、blink / sleep、Journey State、scenery、河川、HUD、branding、GLB は変更していません（md5 で確認）。
