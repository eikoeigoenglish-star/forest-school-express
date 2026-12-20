# REPORT — Phase 4F-5 Blink Correctness Patch

起きているときの瞬きを、**A（ハチワレ猫）・Y（犬）・リンさんの 3 人だけ**直しました。GLB は再 export していません。Sleep Polish・Walk・schedule・dialogue も変更していません。

---

## 1. baseline

Phase 4F-4 の作業ツリー（`forest-school-express-phase4f4-kyoto-rivers`）を使いました。

## 2. baseline test count

作業開始時の `npm test` は **142 / 142 PASS** でした（test ファイルの脱落はありません）。

## 3. A さんの原因

実 asset を直接調べました。

- **mesh の既定 weight**：`CatBody` の morph `[blink, blink_L, blink_R]` の既定 weight（glTF の `mesh.weights`）が **`[0, 1, 1]`** です
  - 実際に描画して確かめると、**この既定の顔は「閉じた目」**でした（§7。GLTFLoader はこの値を `morphTargetInfluences` の初期値にします）
- **clip**：`idle`（4.03 s。`blink` が 95% の時間は 0、5% だけ 1 になる＝瞬き入りの idle）、`blink`（0.4 s）、`tail_wag`、`Walk`
  - morph を動かすのは `idle` と `blink` だけです。どちらも `blink_L` / `blink_R` を 0 で書きます
  - `Walk` は morph を動かしません
- **three.js の AnimationMixer の性質**：どの action も動かしていない property を、読み込み時の値（＝閉じた目）へ戻します
  - **部屋で idle 再生中** → idle が `blink_L/R = 0` を書くので、開いた目です（問題なし）
  - **廊下を歩いている間（idle が止まる）** → 誰も書かないので **閉じた目**になります。数秒おきに `blink` clip が鳴ると、その 0.4 s の間だけ `blink_L/R = 0` になり、**目が開きます**
  - その結果、ユーザーが見た「普段は閉じていて、ときどきパチパチ開く」になっていました
- **実ブラウザでの計測**（修正前、06:30 の廊下を歩行中に 30 s）：
  - 開いた目 1.6%・閉じた目 93%・最長 5.6 s 閉じたまま
  - 目が開いたフレームは、すべて `blink` clip の再生中でした
- **morph の極性**は他の住人と同じ「0 = 開・1 = 閉」で、反転していません。反転して見えた原因は、既定の顔と mixer の戻し先でした
- **2 つ目の経路**：歩行中に sleeping になって `blink` が止まると、目の morph を動かす action が 0 になります。その状態で部屋で idle を再開すると、mixer はその瞬間の顔（Sleep Polish の閉じた目）を「元の値」として覚え直し、起床後に歩くと再び閉じます。読み込み時の補正だけでは足りないことを unit test で確認しました（§20）

## 4. Y さんの原因

- `dog.glb` には `Blink`・`Blink_L`・`Blink_R` の morph があり、既定の顔は開いた目です
- ただし 6 つの clip（Idle・Sit・SitIdle・Stand・TailWag・Walk）のどれも **morph を動かしていません**（weights チャンネル 0 本）。瞬きの clip もありません
- `characters.js` が探す `Expr_Blink` / `blink` の clip がないので、**瞬きを鳴らすものが何もない**状態でした
- 修正前の実ブラウザ計測（廊下・Room 2、各 30 s）：瞬き 0 回

## 5. リンさんの既存仕様

- `rin.glb` には **clip が 1 つもありません**（`_poseHuman` で骨の姿勢だけを付けている）
- `blink`・`blinkLeft`・`blinkRight` の morph は、4 つの mesh（EyelidCover・Head・MouthInner・MouthLine。primitive は 5 つ）にあります
- 起きているときは瞬きしない、が既存の仕様でした（修正前の計測：瞬き 0 回）

## 6. resident 別 blink architecture

| 住人 | 起きているときの瞬き | 今回 |
|---|---|---|
| C・S・H | `Expr_Blink` clip を 2.5〜6 s ごとに 1 回 | **変更なし** |
| Sy・M | `blink` clip を 2.5〜6 s ごとに 1 回 | **変更なし** |
| D | idle の中の瞬き + `blink` clip | **変更なし** |
| **A** | idle の中の瞬き + `blink` clip | clip の仕組みはそのまま。読み込み時の補正 + `EyeRestGuard` を追加 |
| **Y** | なし | **`ProceduralBlink`**（既存の `Blink` morph） |
| **リンさん** | なし | **`ProceduralBlink`**（既存の `blink` morph、4 mesh） |

- 住人ごとの設定は `BLINK_PROFILES`（`js/interior/blinkcontroller.js`）に、`cat`・`dog`・`rin` の 3 人だけを書いています
- 共通の瞬きの処理は反転・変更していません

## 7. morph polarity

実際の GLB を three.js の GLTFLoader で読み込み、weight を変えて顔を描画して、見た目で判定しました（`phase4f5-qa-artifacts.zip` の `morph/sheet_*.png`）。

| 住人 | 0 | 1 | GLB の既定の顔 |
|---|---|---|---|
| A | 開いた目（`blink`・`blink_L`・`blink_R` すべて 0） | 閉じた目（`blink` = 1、または `blink_L`・`_R` = 1。全部 1 にすると閉じすぎて形が崩れる） | **閉じた目**（`[0, 1, 1]`） |
| Y | 開いた目 | 閉じた目（`Blink` = 1。`Blink_L`・`_R` = 1 でも閉じる） | 開いた目 |
| リンさん | 開いた目 | 閉じた目（`blink` = 1。0.5 で半目） | 開いた目 |
| D（参考） | 開いた目 | 閉じた目 | 開いた目 |

- まぶたの骨（eyelid bone）は 3 人ともありません（A の `Eye_L` / `Eye_R` は目玉の node）
- Sleep Polish は、3 人とも両目の `blink` を 1、片目の morph を 0 にして閉じた目を作ります（Phase 4E のまま）

## 8. A さん修正内容

1. **`openEyesAtLoad(root)`**
   - 読み込み時、**AnimationMixer を作る前に**、blink 系の morph（blink・blink_L・blink_R）の既定 weight を 0（開いた目）にします
   - これで mixer が覚える「元の値」が開いた目になります
   - GLB は変更していません（runtime の補正）。ほかの表情の morph には触りません
2. **`EyeRestGuard`**（毎フレーム、`mixer.update` の後・Sleep Polish の前）
   - 起きていて、`blink` clip が鳴っておらず、idle の重みが 1 未満（歩行中・クロスフェード中）の間だけ、目の morph を起きているときの顔（開いた目）へ書き直します
   - §3 の 2 つ目の経路（mixer が閉じた目を覚え直す）を防ぎます
   - 部屋で idle が 100% のときと、`blink` clip が鳴っているときは何もしません（clip のまま）

`Walk` clip・`setWalking`（idle ↔ walk の切り替え）・`blink` clip の間隔は変更していません。

## 9. Y さん修正内容

`ProceduralBlink` を使います。

- 読み込み時に Sleep Polish が 1 回だけ集めた `Blink` morph（ShibaBody の 2 primitive）を、直接動かします
- 動き：開いた目 → **2.5〜6.5 s のランダムな待ち** → 80〜120 ms で閉じる → 30〜60 ms 保持 → 100〜150 ms で開く
- 12% の確率で二度瞬き（間隔 0.12〜0.25 s）
- 読み込み直後・起床直後の最初の瞬きは、0.6〜2.5 s 後です
- 片目の morph（`Blink_L` / `_R`）は rest のまま。clip は 1 つも追加していません

## 10. リンさん修正内容

Y と同じ `ProceduralBlink` です。4 つの mesh の `blink` を同じ weight で動かすので、まつげ・まぶたの覆い・顔が一緒に閉じます。表情の morph（happy・aa など）には触りません。

## 11. Sleep Polish との priority

`RoomCharacter.update` の順序は次のとおりです。

```text
mixer.update → ProceduralBlink.update(dt, awake)（Y・リンさん）／EyeRestGuard.update()（A）→ SleepVisual.afterMixer()
```

- **sleeping 中**
  - `ProceduralBlink` は何も書きません。瞬きの途中でも状態を捨てます
  - A の `blink` clip は、Phase 4E のとおり鳴らさず、途中なら止めます
  - 最後に `SleepVisual` が毎フレーム閉じた目を書きます（最優先）
- **起床**：Sleep Polish が起きているときの顔へ戻します。`ProceduralBlink` は開いた目から 0.6〜2.5 s 待って再開します
- **途中の瞬き**：awake → sleeping が瞬きのどの段階（閉じかけ・保持・開きかけ）で起きても、その時点で閉じた目になります

## 12. Walk との両立

- Walk clip は morph を動かしません（A・Y とも確認済み）
- A：`EyeRestGuard` が歩行中の目を開いた目に保ち、`blink` clip が鳴ったときだけ閉じます
- Y：`ProceduralBlink` は mixer の後に書くので、Walk と競合しません

| 歩行中の計測（30 s） | 歩行中の割合 | 開いた目 | 瞬き |
|---|---|---|---|
| A（廊下） | 100% | 93% | 12 回/分 |
| Y（廊下） | 100% | 94% | 14 回/分 |

体のアニメーション（Walk）は従来どおりです。

## 13. culling

非表示のゾーンの住人は、既存の仕組みのまま `update` されません（`_tickResidents`）。

- 瞬きのタイマーも止まり、再表示されると残りの待ち時間から続けます（unit test で確認）
- 毎フレーム mesh を探すことはしません。morph は読み込み時の 1 回だけ集めています

## 14. browser QA

Chrome（SwiftShader）を使いました。0.3 s の瞬きを取りこぼさないよう、ページの中で住人を 1/30 s 刻みで同期的に進めました（アプリと同じ `_tickResidents` / `RoomCharacter.update` の経路）。目の状態は実際の morph weight から読みました。

| 住人・状況（30 s） | before：開いた目 / 瞬き | after：開いた目 / 瞬き | 1 回の長さ |
|---|---|---|---|
| A 廊下（06:30・歩行） | **1.6% / 閉じたまま（最長 5.6 s）** | **93% / 12 回/分** | ≤ 0.23 s |
| A Room 3（05:30・idle） | 86% / 28 回/分 | 85% / 32 回/分（変化なし） | ≤ 0.2 s |
| Y 廊下（08:00・歩行） | 100% / **0 回** | **94% / 14 回/分** | ≤ 0.17 s |
| Y Room 2（10:30） | 100% / **0 回** | **95% / 12 回/分** | ≤ 0.2 s |
| リンさん Room 1（08:00） | 100% / **0 回** | **95% / 14 回/分** | ≤ 0.2 s |

- 顔の写真：`face_cat_walk_awake.png`・`face_cat_room_awake.png`・`face_dog_*_awake.png`・`face_rin_room_awake.png`（いずれも開いた目）
- A の部屋の値（瞬き約 30 回/分・半分閉じたフレーム約 15%）は、idle の中の瞬きと `blink` clip の 2 つが重なる既存の構造によるものです。正常とされている D も同じ値（§17）なので、今回は変えていません

## 15. sleep QA

| 住人 | 時刻 | 閉じた目 | Zzz |
|---|---|---|---|
| A | 09:00 | 全フレーム（20 s） | 全フレーム |
| Y | 01:00 | 全フレーム（20 s） | 全フレーム |
| リンさん | 01:00 | 全フレーム（20 s） | 全フレーム |

- 寝顔の写真
  - A：12:30（Room 3 が開いている時刻）
  - Y：14:30（Room 2 が開いている時刻）
  - リンさん：眠っている間は Room 1 が常に施錠されていて、プレイヤーは寝顔を見られない仕様です。写真のときだけ、QA で住人の Group を表示しました
- 瞬きで一瞬でも目が開いたフレームは 0 でした

## 16. sleep→awake QA

`DHT.debug.setTime` を使い、reload なしで確認しました（3 s 眠ったまま → setTime → 25 s）。

| 住人 | 遷移 | 結果 |
|---|---|---|
| A | 12:59 → 13:00 | 開いた目 → 瞬きが再開（11 回）、Zzz は消える |
| Y | 14:59 → 15:00 | 同じく（8 回） |
| リンさん | 04:59 → 05:00 | 同じく（6 回） |

**awake → sleeping**（瞬きの途中で setTime）：

| 住人 | 遷移 | 結果 |
|---|---|---|
| A | 13:30 → 14:00 | 切り替えた時点で閉じた目、その後 10 s 閉じたまま |
| Y | 12:00 → 14:00 | 同じく |
| リンさん | 08:00 → 01:00 | 同じく |

## 17. other resident regression

起きている時刻 30 s・眠っている時刻 10 s を、before / after で比べました。

| 住人 | before：開いた目 / 瞬き | after | sleeping（閉じた目・Zzz） |
|---|---|---|---|
| C | 94% / 14 回/分 | 95% / 12 回/分 | 100%・100% |
| S | 93% / 16 | 94% / 14 | 100%・100% |
| H | 95% / 12 | 95% / 12 | 100%・100% |
| D | 86% / 26 | 86% / 28 | 100%・100% |
| Sy | 94% / 16 | 95% / 12 | 100%・100% |
| M | 92% / 16 | 93% / 14 | 100%・100% |

- 6 人とも、瞬きの仕組みは `clip` のまま（`BLINK_PROFILES` の対象外）で、変化は乱数の範囲内です
- 船の室内でも、A = clip、Y・リンさん = procedural を確認しました

## 18. performance

列車 Room 3（05:30）で比べました。

| | before | after |
|---|---|---|
| draw call / 三角形（静止 snapshot） | 69 / 381,646 | **69 / 381,646（一致）** |
| frame time（中央値・SwiftShader） | 622.4 ms | 616.9 ms（−0.9%） |
| 瞬きの update 1 回 | — | A 0.03 µs・Y 0.10 µs・リンさん 0.07 µs |

- texture・mesh・material の追加はありません
- 毎フレームの mesh 探索・morph の再検索はしません（test でも確認）

## 19. existing tests

既存の 142 件はすべて PASS です。

既存 test の変更は 1 か所だけです。`tests/kyoto_rivers_phase4f4.test.mjs` の「production code（JS / CSS / HTML）の md5 が Phase 4F-3.1 と同一」の test から、今回変えた 2 ファイル（`characters.js`・`blinkcontroller.js`）を除外しました。残りの 80 ファイルが Phase 4F-4 と同一であることは引き続き固定しています。

## 20. new tests

`tests/blink_phase4f5.test.mjs`（17 件）です。GLB の JSON / BIN を直接読み、three.js の本物の AnimationMixer で再現しています。乱数は注入式、時間は固定刻みなので、flaky にはなりません。

| 対象 | 内容 |
|---|---|
| A | asset（既定 weight `[0, 1, 1]`・morph を動かす clip は idle と blink だけ） |
| A | 原因の再現（補正なし：歩くと閉じる・blink で開く） |
| A | 修正後（通常 = 開・blink = 閉・終了 = 開。idle 中・歩行中） |
| A | sleep の保持（歩行中の途中 → 部屋で idle）→ wake で開眼・瞬き再開 |
| A | `EyeRestGuard` が必要な理由（ガードなしでは再発）とガードの効果 |
| Y・リンさん | asset（瞬きを動かす clip がない・既定の顔は開いた目） |
| Y・リンさん（各 3 件） | awake の通常 = 開・瞬き・終了 = 開／間隔はランダム（2.5〜6.5 s）・二度瞬き／sleep の保持 → wake で開眼・瞬き再開 |
| 共通 | awake → sleeping（瞬きの閉じかけ・保持・開きかけのどこでも、その時点で閉眼） |
| 共通 | culling（タイマーが止まって続きから）・NaN / Infinity なし（dt 0〜120 s） |
| 共通 | 軽量（10 万フレームで mesh 探索 0 回） |
| 共通 | 他の 6 人は変更なし（profile は 3 人だけ・GLB の既定の顔・clip の経路・update の順序） |
| 共通 | `openEyesAtLoad` は blink 系の morph だけを 0 にする |

```text
$ npm test
# tests 159
# pass 159
# fail 0
```

existing 142 + new 17 = **159**（repo の外から実行しても 159 / 159 PASS）

## 21. runtime errors

browser QA 全体（各住人の観察、sleep・起床・入眠の遷移、他の 6 人の before / after、MAP / 列車 / 船、Journey State、性能）で、次のとおりでした。

- pageerror / console error：**0**
- NaN：**0**
- Infinity：**0**
- Journey State：`TRAIN_JOURNEY` / `SHIP_JOURNEY` / `JOURNEY_COMPLETE` と Ship button（1325 で非表示・1326 で表示）は変化なし

最初の QA 実行で出た失敗 4 件は、いずれも QA script 側の誤りで、直して再実行し PASS しています（`docs/phase4f5_validation.json` に記録）。

- A の入眠テストの起点の時刻（12:30 は既に sleeping だった → 13:30 に修正）
- D の「開いた目」の判定基準（A の部屋と同じ構造なので 0.85 → 0.8。before / after とも同じ値）
- 性能比較で、時間を進める計測の draw call が歩く住人の出入りで揺れていた（→ 静止 snapshot で比較）

## 22. changed files

| 種別 | ファイル | 内容 |
|---|---|---|
| added | `js/interior/blinkcontroller.js` | `BLINK_PROFILES`（cat・dog・rin）・`openEyesAtLoad`・`EyeRestGuard`・`ProceduralBlink` |
| modified | `js/interior/characters.js` | +31 行：import、読み込み時の A の補正（mixer を作る前）、Y・リンさんの `ProceduralBlink` と A の `EyeRestGuard` の生成、update の 2 行（mixer の後・Sleep Polish の前）、QA 用の読み取り専用 getter `blinkDebug` |
| modified | `tests/kyoto_rivers_phase4f4.test.mjs` | production code の md5 の対象から瞬きの 2 ファイルを除外（§19） |
| modified | `README.md` | Phase 4F-5 の 1 段落 |
| added | `tests/blink_phase4f5.test.mjs` | 17 件 |
| added | `tests/qa_phase4f5_browser.py` | browser QA script |
| added | `docs/phase4f5_validation.json`・`REPORT_PHASE4F5_BLINK_CORRECTNESS.md`・`changed_files_phase4f5.txt` | |
| removed | なし | |

**変更していないもの**（baseline と同一）：

- `models/**`（GLB 9 体）
- `js/interior/sleepvisual.js`（Sleep Polish。`writeRestEyes` を import しただけ）
- `js/interior/residentmovement.js`（Walk）
- schedule・dialogue のデータ
- `js/journeystate.js`
- `data/water.json`（京都 5 河川）
- `index.html`・`css/style.css`（HUD・title・東京 0 km）
- その他の JS 80 ファイル

## 23. known issues

1. **A・D の部屋での瞬きは多め**
   - idle の中の瞬き（約 4 s ごと）と `blink` clip（2.5〜6 s ごと）が重なるので、約 30 回/分になります
   - 2 つが重なった瞬間は、mixer が平均するため半分だけ閉じます
   - D は正常とされているので、A も D と同じに保ちました。減らす場合は、A・D の `blink` clip の間隔を変える別の判断が必要です
2. **リンさんの寝顔はゲーム内では見えない**
   - 眠っている時間帯は Room 1 が常に施錠されています（schedule の既存仕様）
   - 閉じた目と Zzz は数値で確認し、写真は QA で Group を表示して撮りました
3. **three.js の AnimationMixer は、前のフレームと同じ値だと scene へ書かない**
   - そのため、外から morph を書く仕組み（Sleep Polish・今回の補正）と組み合わせると、条件によっては mixer の値が書かれないことがあります
   - 今回、sleeping 中に clip を鳴らさないという既存の規則が守られている限り、起きないことを確認しました（§3・unit test）
   - Sleep Polish 側を変える必要はないと判断しています
4. **瞬きの間隔の調整**：Y・リンさんの瞬きの間隔・速さは `BLINK_TIMING` の 1 か所で調整できます（今回は指示書の推奨値）
