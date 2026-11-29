# REPORT Phase 2 — 住人スケジュールデータ＋状態判定

時刻（Phase 1 の schedule clock）から、リンさん＋8 匹それぞれについて次の 5 つを解決できるようにしました。

- 現在地
- セリフ
- 備考
- 睡眠中か
- 現在地がロック対象か

あわせて、`?debug=1` の SCHEDULE DEBUG に 9 人全員を表示し、ホログラムの時計を schedule clock に同期しました。

**3D には一切触れていません。** GLB の移動、アニメーション、Room Lock の実動作、煙、小物は未着手です。

---

## 1. TSV → runtime data

| 役割 | ファイル |
|---|---|
| **正解データ（single source of truth）** | `data/residents/dht_express_resident_schedule_dialogue.tsv`（受領ファイルをバイト単位で無改変のまま保存。sha256 `64c16aa6…0a2a`） |
| 変換スクリプト | `tools/build_resident_schedule.mjs`（`node tools/build_resident_schedule.mjs`。`--check` を付けると一致確認だけ行う） |
| 生成物（runtime が読む） | `js/interior/data/residentschedule.js`（手で編集しない。ヘッダーに生成元のパスと sha256 を記録） |
| resolver（共有 API） | `js/residentschedule.js` |

- runtime では TSV を fetch・parse せず、生成済みの ES module を `import` します。既存の `interior/data/residents.js`・`dohentai.js` と同じ流儀です。
- スケジュールの定義は TSV の 1 か所だけです。生成物は TSV から機械的に作るので、二重管理になりません。
- 単体テストは「TSV から生成し直した結果」と「コミット済みの生成物」の一致を検証します。どちらかだけ直した場合はテストが落ちます。
- **TSV の文言・時刻・場所・備考・キャラ名は 1 文字も変更していません。** 単体テストで、97 行すべてを TSV の原文と突き合わせています。

### resident ID mapping
既存の内部 ID・GLB・アニメーション・部屋 ID はそのままです。表示名は既存の `interior/data/residents.js` から逆引きしています。

| TSV 表示名 | 内部 ID（既存） | Debug コード | GLB（既存・変更なし） |
|---|---|---|---|
| リンさん | `rin`（characters.js） | Rin | rin.glb |
| Cさん | `monkey` | C | monkey.glb |
| Sさん | `squirrel` | S | squirrel.glb |
| Hさん | `duck` | H | duck.glb |
| Yさん | `dog` | Y | dog.glb |
| Aさん | `cat` | A | hachiware_cat.glb |
| Dさん | `pony` | D | kouma.glb |
| Syさん | `tiger` | **Sy**（S とは別人） | 既存のまま |
| Mさん | `rabbit` | M | 既存のまま |

- 別名の解決は完全一致だけです。`'S'`・`'squirrel'`・`'Sさん'` は Sさん、`'Sy'`・`'tiger'`・`'Syさん'` は Syさんになります。
- 小文字の `'s'` などは `null` になります（テストで確認済み）。

### schedule data schema（生成物の 1 行）
```js
{ id: 'squirrel', start: 900, end: 1020, location: 'Corridor', locked: false, sleeping: false,
  dialogue: '最近ちょっと運動不足なんです。もう少し往復してきます。', note: '運動不足解消のため往復', row: 28 }
```
- `start` / `end`：分単位の半開区間 `start <= t < end`。`24:00` は 1440 です。
- `row`：TSV の行番号（見出しが 1 行目）。QA で原文に戻れるようにしています。

### sleep / lock の正規化（変換時に明示的な値へ）
- **Lock**：場所列の末尾にある `(Lock)` を切り離し、`location: 'Room2', locked: true` にします。場所は 6 種類の語彙（Room1 / Room2 / Room3 / Corridor / View Room / Dining & Lounge）以外を受け付けません。
- **Sleep**：TSV のセリフが `-` の行を `sleeping: true`、`dialogue: null` にします。
  - ただし、その行の備考に「睡眠」「就寝」「昼寝」のどれかが含まれていなければ、変換をエラーにします（取り違えの防止）。
  - runtime は自然言語を検索せず、生成済みの真偽値を読むだけです。
  - 対象の備考は、就寝・入室不可 / 睡眠・入室不可 / 睡眠状態 / 睡眠・休息状態 / 昼寝 / 昼寝・休息 / 昼寝を含む休憩、の計 23 行です（そのうち `(Lock)` 付きは 12 行）。
  - Dさんの「休憩・うとうと」「時々立ったままうとうと」、Mさんの「就寝前」は、TSV にセリフがあるので `sleeping: false` です（TSV どおり）。
- **空の備考**：Sさん 07:00–10:00 など 9 行（rows 24・30・39・41・51・54・66・73・91）は `note: null` にしています。

### dialogue の扱い
- TSV の `-` は `null` にします（Phase 3 以降で、睡眠中は話しかけられないようにするため）。
- Debug 表示では `-` と出します。
- それ以外のセリフは原文のまま保持しています。`⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️` もコードポイント単位（U+2B50 U+FE0F … U+0049 U+2B50 U+FE0F）で一致することをテストで確認しました。

---

## 2. resolver API（`js/residentschedule.js`）

時刻は Phase 1 の `getScheduleTime()` だけを使います。resolver の中では `Date` も URL も読みません。**km は判定に使いません**（引数もありません）。

```js
import { getScheduleTime } from './scheduleclock.js';
import * as R from './residentschedule.js';
const t = getScheduleTime();
R.getResidentState('S', t.minutesOfDay);          // 1 人分（minutesOfDay を省略すると schedule clock の現在の分）
R.getAllResidentStates(t.minutesOfDay);           // 9 人（Rin → C → S → H → Y → A → D → Sy → M）
R.getCurrentResidentStates();                     // = getAllResidentStates(getScheduleTime().minutesOfDay)
R.getResidentsInLocation('Dining & Lounge', 750); // 12:30 → [Rin, C, S]
R.getLocationState('Room2', 1410);                // { location, residents, count: 4, locked: true, sleeping: 4 }
R.getLocationOccupancy(750);                      // { Room1: 0, Room2: 2, Room3: 4, Corridor: 0, 'View Room': 0, 'Dining & Lounge': 3 }
R.resolveResidentId('Sy');                        // 'tiger'
// QA 用：R.findMatchingStates(id, m)（表を使わずに inTimeRange で全行を走査）/ R.validateResidentSchedule() / R.printResidentStates()
```

`getResidentState` の戻り値は凍結オブジェクトです。同じ行なら毎回同じオブジェクトを返します。
```js
{ residentId: 'squirrel', code: 'S', displayName: 'Sさん', location: 'Corridor', locked: false, sleeping: false,
  dialogue: '最近ちょっと運動不足なんです。もう少し往復してきます。', note: '運動不足解消のため往復',
  startMinutes: 900, endMinutes: 1020, span: '15:00–17:00', row: 28 }
```
- 未知の住人、または不正な分（1440・-1・12.5・NaN）を渡すと `null` を返します。例外は出しません。
- コンソールからは `DHT.residents.*` で呼べます（例：`DHT.residents.printResidentStates()` で console.table を表示）。

### 半開区間の扱い
- **runtime**：初回利用時に一度だけ、住人ごとに 1440 分の表を作ります（`for m = start; m < end`。9 × 1440 = 12,960 要素）。以後の判定は表を引くだけです。
- **QA**：表を使わず、Phase 1 の `inTimeRange(m, start, end)` で全行を走査する `findMatchingStates` を用意し、表引きの結果と 12,960 件すべてで突き合わせました。不一致は 0 件です。

---

## 3. 自動 QA 結果

- `node --test tests/*.test.mjs` → **24 / 24 pass**（Phase 2 の新規 14 件＋Phase 1 の 10 件）
- `node tests/qa_phase2_schedule.mjs qa/phase2` → `qa/phase2/schedule_qa.md` / `.json` を出力

| 項目 | 結果 |
|---|---|
| Schedule coverage | **12,960 / 12,960**（9 人 × 1440 分）、すべてちょうど 1 件に一致 |
| Gap | **0** |
| Overlap | **0** |
| 表引きと inTimeRange 全走査の不一致 | **0** |
| Max occupancy | **4**（上限 4 以下。5 人以上になる時間帯は **0 件**） |
| 同じ場所に、Lock の住人と Lock でない住人が混在する分 | 0 |
| 境界 | 04:59/05:00・05:59/06:00・06:59/07:00・11:59/12:00・12:59/13:00・17:59/18:00・18:59/19:00・20:59/21:00・22:59/23:00・23:59/00:00 の全 9 人で 1 件一致。リンさん（rows 2→3→4→5→6→7→8→9）、Cさん（18→19→20→11）、Syさん（77→78）で、境界ちょうどに行が切り替わることを確認 |
| TSV 原文の保持 | 97 行すべてで、表示名・時間帯・場所＋(Lock)・セリフ・備考が TSV と一致 |
| 変換時の検証 | 隙間・重なり・未知の場所・未知のキャラ・時刻書式の誤り・「`-` なのに睡眠語なし」を、それぞれ変換エラーにできることを確認 |

場所ごとの最大人数（4 人になる時間帯）：
- Room2：00:00–05:00、14:00–15:00、20:00–24:00
- Room3：12:00–13:00、14:00–15:00、18:00–19:00
- Dining & Lounge：06:00–08:00

その他の場所の最大人数は、Corridor が 3 人、View Room が 3 人、Room1 が 1 人です。

### 主要時刻の state（🔒 = locked、💤 = sleeping）
| time | Rin | C | S | H | Y | A | D | Sy | M |
|---|---|---|---|---|---|---|---|---|---|
| 02:30 | Room1 🔒 💤 | Room2 🔒 💤 | Room2 🔒 💤 | Room2 🔒 💤 | Room2 🔒 💤 | Room3 🔒 💤 | Room3 🔒 💤 | Corridor | Room3 🔒 💤 |
| 05:30 | Dining | Room2 | Corridor | Room2 | Room2 💤 | Corridor | Room3 | View | Corridor |
| 06:30 | Dining | Room2 | Dining | Dining | Dining | Corridor | Room3 | View | Corridor |
| 07:30 | Room1 | Room2 | Room2 | View | Corridor | Dining | Dining | Dining | Dining |
| 11:30 | Room1 | Room2 | View | Dining | Room2 | Room3 💤 | Dining | Room3 💤 | Dining |
| 12:30 | **Dining** | **Dining** | **Dining** | Room2 💤 | Room2 | Room3 💤 | Room3 | Room3 💤 | Room3 💤 |
| 13:30 | Room1 | Room2 | Room2 | Room2 💤 | Dining | Dining | Room3 | Dining | Room3 💤 |
| 16:30 | Room1 | Room2 | Corridor | View | View | Room3 💤 | View | Room3 | Corridor |
| 17:30 | Room1 | Room2 | Dining | View | View | Corridor | Dining | Room3 | Dining |
| 18:30 | **Dining** | View | Room2 | **Dining** | Room2 | Room3 | Room3 | Room3 | Room3 |
| 19:30 | View | Room2 | Room2 | Room2 | Dining | Dining | Room3 | Dining | View |
| 22:30 | Room1 | Room2 💤 | Room2 💤 | Room2 💤 | Room2 | Room3 | Room3 | Corridor | Room3 |
| 23:30 | Room1 | Room2 🔒 💤 | Room2 🔒 💤 | Room2 🔒 💤 | Room2 🔒 💤 | Room3 | Room3 | Corridor | Room3 |

（Dining = Dining & Lounge、View = View Room。全員のセリフ・備考・TSV 行番号は `qa/phase2/schedule_qa.md` にあります）

### 02:30
- Syさん：Corridor、セリフ「この時間なら廊下も空いています。少し歩いてきます。」、備考「夜の運動」
- 他の 8 人：全員 locked かつ sleeping、dialogue は null

### 12:30 特殊イベント（赤い煙）
Dining & Lounge にいるのは、リンさん・Cさん・Sさんの 3 人です（`getResidentsInLocation('Dining & Lounge', 750)` で確認）。
- リンさん：「ちょ、ちょっと待ってください。赤い煙が出ていますけど……！？」
- Cさん：「⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️先生、これ食べてみて！　赤い煙はサービスだよ！」
- Sさん：「リン師匠、遠慮はいりません。赤い煙が出ているだけですから。」

3 人とも、備考に「赤い煙」を含む TSV 行（rows 6 / 15 / 26）が選ばれています。

### 18:30 特殊イベント（緑の煙）
Dining & Lounge にいるのは、リンさん・Hさんの 2 人です。
- リンさん：「今度は緑色ですか！？　これ、本当に食べ物なんですよね……？」
- Hさん：「リン先生、今夜はこちらをどうぞ。緑の煙が出ていますが、味は保証します。」

選ばれている TSV 行は rows 8 / 40 です。

### 23:30
- Room2：Cさん・Sさん・Hさん・Yさんの 4 人がすべて locked（`getLocationState('Room2').locked === true`）
- Room3：Aさん・Dさん・Mさん。TSV の 22:00–24:00 の行には `(Lock)` がないので `locked: false` です。
- Syさん：Corridor

実際の Lock 処理はしていません。

---

## 4. SCHEDULE DEBUG（`?debug=1`）

Phase 1 の枠（Schedule Time / Override / Minutes / KM / Visual / View）の下に、9 人の行を追加しました。

```
Residents:
Rin  Room1      [LOCK][SLEEP]
C    Room2      [LOCK][SLEEP]
…
Sy   Corridor
```
- LOCK / SLEEP は文字のタグにしました。絵文字フォントのない端末でも読めるようにするためです。
- **行をクリック（タップ）すると、詳細欄にその人の現在の内容を表示します。** 表示されるのは次の 4 つです。
  - 表示名
  - 時間帯
  - TSV の行番号
  - セリフ（「…」の形）と備考
- 行にマウスを乗せると、`title` 属性で同じ内容を表示します。起動時には console.table で 9 人を出力します。
- 更新は Phase 1 と同じ 1 秒ごとのタイマーで行います。住人の state は、schedule clock の「分」が変わったときだけ引き直して、該当する行の文字だけを書き換えます。`?time` で固定している場合は、最初の 1 回だけです。
- 枠自体は `pointer-events: none` のままで、住人の行だけクリックできます。行の pointerdown は止めているので、車内の視点ドラッグは始まりません。
- 背景の不透明度を 0.6 から 0.84 に上げ、blur も追加しました。MAP の夜景や地名ラベルが透けると読みにくかったためです。
- 低い画面（横向きのスマホ）では、Minutes / Visual / View を畳み、Time / Override / KM を 1 行に、住人を 3 列にして、左下のスティックと重ならないようにしています。

---

## 5. ホログラム時計の同期

`js/interior/hologram.js` の「ブランド」スライドの時計を、`new Date()`（端末のローカル時刻）から `getScheduleTime().label` に変更しました（import を 1 行追加し、3 行を置き換え）。描き直しの頻度は従来どおりです（表示中は 0.5 秒ごと）。

| URL | ホログラム時計 | 見た目（timeMode） |
|---|---|---|
| `?time=1645&km=750` | **16:45** | night (auto) |
| `?time=0230&timeMode=day` | **02:30** | **day**（独立） |
| `?time=1230`（Train・Ship） | **12:30** | — |
| `?time` なし | JST の現在時刻（QA 時は 06:05。Python で計算した JST と一致） | — |

ホログラムの canvas をそのまま PNG で保存しています（`qa/phase2/hologram_*.png`）。CM・DOHENTAI Ranking・案内図・News の各スライドも同様に保存し、従来どおり描画されることを確認しました。

---

## 6. 実ブラウザ QA（Chrome headless + SwiftShader、`tests/qa_phase2_browser.py`）

結果：`qa/phase2/browser_qa_results.json`。**ページ例外 0 件、不一致 0 件。**

- **§26 の 13 時刻**（`?debug=1&time=0230` 〜 `2330`）
  - パネルの 9 行（場所・LOCK・SLEEP）が resolver の期待値と全件一致しました。
  - 9 人全員の行を実際にクリックし、詳細欄のセリフ・備考・TSV 行番号が期待値と一致することを確認しました（**13 時刻 × 9 人 = 117 件すべて一致**）。
- **timeMode の独立**：`?debug=1&time=0230&timeMode=day` は、Schedule 02:30、Visual が day (URL)、ホログラム 02:30、住人は 02:30 の state でした。
- **km との共存**：`?debug=1&time=1645&km=750` は、Schedule 16:45、KM 750 (url) でした。km は住人の判定に影響しません（単体テストでも、同じ分なら同じ結果であることを確認）。
- **MAP / Train / Ship**：`?time=1230&km=1500` で、MAP → Train → MAP → Ship → MAP と移動しても、9 行は完全に同一で、12:30 のままでした。
- **GLB を移動していないこと**：Train 内の全キャラクターのワールド座標は、`?time=1230`（debug あり）と `?time=0230`（debug なし）で**完全に一致**しました。MAP にも何も追加していません。
- **invalid / regression**
  - `time=2500` と `abcd` は、JST に戻ったうえで、警告と 9 行が表示されました。
  - `?time=1230`（debug なし）は、枠を作らずに clock が 12:30 になりました。
  - `?timeMode=evening&km=1200` とパラメータなしも正常でした。
  - Train / Ship の入退室、zone メニュー、ホログラムの全スライドも正常です。
- **Performance**：QA 用の計測で、`URLSearchParams` の生成・`Date.now()` の呼び出し・枠の DOM 変更（属性を含む）は、MAP の定常状態 5 秒間と Train 内 4 秒間のどちらでも **0 回**でした（`?time` 固定時）。
- **モバイル**：縦 390×844 と横 844×390 で、MAP / Train とも Sさんを選択した状態で確認し、既存 UI（CAMERA・CONTROLS・現在地プレート・スティック・戻るボタン）と重ならないことを確認しました。座標の数値は `browser_qa_results.json` の `mobile` にあります。

### スクリーンショット（`qa/phase2/`）
| ファイル | 内容 |
|---|---|
| `01_time0230.png` | 02:30。8 人に LOCK と SLEEP、Sy は Corridor |
| `02_time1230_C_selected.png` | 12:30。Rin / C / S が Dining。Cさんの赤い煙のセリフを表示 |
| `03_time1830_H_selected.png` | 18:30。Rin / H が Dining。Hさんの緑の煙のセリフを表示 |
| `04_time2330.png` | 23:30。Room2 の 4 人が LOCK、A / D / M は Room3、Sy は Corridor |
| `05_time0230_timeModeDay_{map,train}.png` | schedule 02:30 で、画面は day のまま |
| `06_time1645_km750_{map,train}.png` | time と km の両立 |
| `07_ship_time1230.png` | Ship 内でも同じ state |
| `08_invalid2500.png` | invalid 時は fallback |
| `09_mobile_*_map.png` / `10_mobile_*_train.png` | モバイル縦・横 |
| `hologram_*.png` | ホログラム canvas（時計 16:45 / 02:30 / 12:30 / JST、CM・Ranking・案内図・News） |

---

## 7. Performance
- TSV の parse は runtime では行いません（生成済みの module を import するだけ）。JSON の parse もありません。
- 表の構築は初回に 1 回だけです（12,960 要素、数 ms 未満）。1 回の判定は表引きのみで、Node で約 0.05 µs でした。
- `getAllResidentStates` は、直前と同じ分なら同じ配列をそのまま返します。
- 毎フレームの処理は追加していません。ホログラムの時計は従来の 0.5 秒ごとの描き直しで `getScheduleTime()` を呼びます。この値は分単位でキャッシュされ、`?time` 固定時は定数です。
- 全数検証（`validateResidentSchedule`、約 50 ms）は QA 専用で、起動時には実行しません。起動時に実行するのは、表を作るときの軽い coverage チェックだけで、異常時のみ console.error を出します。

## 8. Phase 3 から使う API
```js
const t = getScheduleTime();
const room2 = R.getLocationState('Room2', t.minutesOfDay);  // room2.locked → ドア Lock・warp 無効化
R.getResidentsInLocation('Dining & Lounge', t.minutesOfDay); // 配置・culling
R.getResidentState('rin').sleeping;                          // 話しかけの無効化（dialogue === null）
```
- `RESIDENT_LOCATIONS`（6 種）と `getLocationOccupancy()` は、warp メニューの項目ごとの判定にそのまま使えます。
- **Phase 3 で決めていただく必要があること（船）**：TSV の場所は列車の構成（Room1〜3・Corridor・View Room・Dining & Lounge）に合っています。一方、既存の**船内**は Room 4 まであり、住人の部屋割りが違います（`shipcharacters.js`：Room2 = C・S、Room3 = Y・A・M、Room4 = H・D・Sy）。Phase 2 の state は TSV どおりなので、船で Room Lock や配置を行うときは、TSV の Room2 / Room3 を船のどの部屋に対応させるかの決定が必要です。

## 9. 変更ファイル一覧（Phase 1 → Phase 2）
| ファイル | 種別 | 内容 |
|---|---|---|
| `data/residents/dht_express_resident_schedule_dialogue.tsv` | 新規 | 正解データ（受領ファイルを無改変で保存） |
| `tools/build_resident_schedule.mjs` | 新規 | TSV → data module の変換と検証（`--check`） |
| `js/interior/data/residentschedule.js` | 新規（生成物） | 97 行の entry、住人一覧、場所の語彙 |
| `js/residentschedule.js` | 新規 | resolver（共有 API・QA 用の検証） |
| `js/scheduledebug.js` | 変更 | Residents の 9 行、LOCK / SLEEP、クリックで表示する詳細欄、console.table |
| `js/interior/hologram.js` | 変更 | 時計を `getScheduleTime().label` に（import 1 行と 3 行の置き換え） |
| `js/main.js` | 変更 | `import * as residents`、`window.DHT.residents` |
| `js/scheduleclock.js` | 変更 | コメント 1 行のみ |
| `css/style.css` | 変更 | SCHEDULE DEBUG の住人行・タグ・詳細欄・低い画面用の配置、不透明度 |
| `tests/residentschedule.test.mjs` | 新規 | 単体テスト 14 件 |
| `tests/qa_phase2_schedule.mjs` | 新規 | 全数 QA レポートの出力 |
| `tests/qa_phase2_browser.py` | 新規 | 実ブラウザ QA |
| `qa/phase2/*` | 新規 | スクリーンショット・ホログラム画像・QA の JSON / MD |
| `REPORT_PHASE2.md` / `changed_files.txt` | 新規 / 更新 | 本書・変更一覧 |

## 10. 未実装（Phase 3 以降）
次の項目は、いずれも未着手です。
- 住人の 3D 配置：resident GLB の移動、Corridor 歩行、waypoint、View Room / Dining への実際の移動
- アニメーション：AnimationMixer、walk / sit / sleep / eat の各アニメーション
- Room Lock と通行制御：Room Lock の実動作、door lock、warp メニューの無効化、culling の変更
- 演出と小物：赤い煙・緑の煙、怪しい料理・食器・バナナ・ドングリ・ニンジン・本・筆などの小物
- 話しかけ：睡眠中の話しかけ無効化、会話内容の差し替え（既存の会話はそのまま）
- km による分岐
