# REPORT v21 — 動物の表示名変更 / DOHENTAI Ranking の API 連携 / ホログラム CM 2 本追加

対象：`dht-express-main.zip`（2026-11-27 受領の最新版）に対する局所改修。zone culling・interaction・mobile・列車／船の案内図などは触っていません。

---

## 1. 動物の表示名（display name）

### 変更方針
表示名は新規ファイル **`js/interior/data/residents.js`** の `RESIDENTS` に一本化しました。キャラクター定義とランキングは、どちらもこの表から名前とアイコンを読みます。

| internal ID（据え置き） | GLB（据え置き） | API コード | 旧表示名 | 新表示名 |
|---|---|---|---|---|
| `monkey` | `monkey.glb` | C | 赤ちゃん猿 | **Cさん 🐵** |
| `squirrel` | `squirrel.glb` | S | リス | **Sさん 🐿️** |
| `duck` | `duck.glb` | H | アヒル | **Hさん 🦆** |
| `dog` | `dog.glb` | Y | 柴犬（船では「犬」） | **Yさん 🐶** |
| `cat` | `hachiware_cat.glb` | A | 猫 | **Aさん 🐱** |
| `pony` | `kouma.glb` | D | 仔馬 | **Dさん 🐴** |
| `tiger` | `baby_tiger.glb` | Sy | 赤ちゃん虎 | **Syさん 🐯** |
| `rabbit` | `rabbit.glb` | M | ウサギ | **Mさん 🐰** |

### 変更箇所
- `js/interior/characters.js`：8 匹の `name:` を `RESIDENTS.<id>.name` に変更（旧名はコメントに残しています）。会話の名前と、GLB 読込前の仮名札の両方に反映されます。
- `js/interior/shipcharacters.js`：船の `dog` だけにあった `name: '犬'` の上書きを削除し、列車と同じ「Yさん」を継承するようにしました。
- `js/interior/train.js` の `_showLine()`：会話ウィンドウの名前に、動物の場合だけアイコンを添えます（例：「Cさん 🐵」）。リンさんは従来どおりです。
- `js/interior/data/signage.js`：列車の News「Room 3 に新しい乗客（猫・仔馬・赤ちゃん虎・ウサギ）」を「Aさん・Dさん・Syさん・Mさん」に変更しました。
- ランキング（ホログラム／E パネル）：`residents.js` の名前とアイコンを使います。

### 維持したもの（変更なし）
GLB ファイル名と asset path、`ROOM_CHARACTERS` のキー（internal resident ID）、`roomId` と zone ID、interaction の `targets` ID、animation と mixer、`char-${id}` のノード名、`setCharacterModel(id, …)` などのデバッグ API。

内部コメントやファイル名に残る「猿」「リス」などの旧名は、説明用としてそのまま残しています。ユーザー向け文字列（`name` / `lines` / `label` / `note` / `title` / `items`）に旧名が残っていないことは、grep とブラウザで確認済みです。

---

## 2. DOHENTAI Ranking の API 連携

### 既存処理の確認結果
- 同じ endpoint は、既に `js/progress.js` の `loadProgress()` が読んでいました（fetch → 失敗時 JSONP、timeout 12 秒、`?api=` / `?apiMode=` による上書き）。
- `js/interior/data/dohentai.js` は endpoint が `null` で、**仮データ（DOHENTAI_MOCK）を表示していました**。E を押したときだけ別系統の fetch を行う設計で、自動スライドはずっと仮データのままでした。

### API の実 JSON schema（2026-11-27 18:18 JST 取得。`qa/v21/gas_response_20261127.json`）
```json
{
  "ok": true, "schemaVersion": 1,
  "generatedAt": "2026-11-27T18:18:46+09:00",
  "year": 2027, "date": "2027-01-02",
  "totals": { "currentYear": 15, "y2027": 15 },
  "progress": { "unit": "km", "kmPerDht": 1, "currentKm": 15, "progressKm": 15, "yesterdayKm": 1,
                "previousProgressKm": 1, "todayDeltaKm": 14, "todayDeltaDht": 14 },
  "validation": { "rankingTotal": 15, "progressTotal": 15, "rankingMatchesProgress": true, "progressIsNonDecreasing": true },
  "ranking": [
    { "position": 1, "rank": 1, "name": "Aさん", "emoji": "🐱", "count": 11, "km": 11, "sharePct": 73.3, "gapFromLeader": 0, "isPodium": true },
    { "position": 2, "rank": 2, "name": "Cさん", "emoji": "🐵", "count": 1, ... },
    { "position": 3, "rank": 2, "name": "Hさん", "emoji": "🦆", "count": 1, ... },
    { "position": 4, "rank": 2, "name": "Sさん", "emoji": "🐿️", "count": 1, ... },
    { "position": 5, "rank": 2, "name": "Yさん", "emoji": "🐶", "count": 1, ... }
  ]
}
```
JSONP（`?callback=`）にも対応していることを確認しました。

> ⚠ **要確認**：API は現在 `year: 2027`、`date: "2027-01-02"`（`totals.y2027`）を返しています。依頼文には「2026年ランキング」とありますが、年は決め打ちせず **API の `year` をそのまま表示**しています（現状の表示は「DOHENTAI Ranking 2027」）。GAS 側のテスト日付設定の可能性があるため、シートや GAS の設定をご確認ください。値が変われば、次回ロード時にそのまま反映されます。

### 使用 field
| 表示 | API の field |
|---|---|
| 順位 | `ranking[].rank`（同率あり。API の値をそのまま使用） |
| 並び順 | `ranking[].position` |
| 人物 | `ranking[].name` から「さん」を除いた文字列をコードとみなします（`code` / `id` が来れば優先）。C→monkey、S→squirrel、H→duck、Y→dog、A→cat、D→pony、Sy→tiger、M→rabbit。**C は猿 🐵 に固定**し、アイコンは `residents.js` の値を使います |
| 回数 | `ranking[].count`（無い場合は `km`） |
| 年 | `year` |
| 更新時刻 | `generatedAt` |

- **`ranking` に出てこない動物**（現在は Dさん・Syさん・Mさん）は 0 回として末尾に並べ、順位は「0 より多い人数 + 1」（現在は 6 位）としています。`validation.rankingTotal`（15）が `ranking` の count の合計と一致するため、出てこない＝ 0 回と判断しました。
- `rank` が無い API の場合に限り、count の降順で順位を計算します（同数は API の順序）。
- 8 匹以外の人物（ゲスト）が来た場合は、API の名前とアイコンのまま、API の順位で一覧に入ります（既存のランキングにはゲストの扱いがなかったため、この扱いにしました）。

### データの流れ（API → UI）
```
GAS endpoint
  └─ progress.js  loadDhtApi()      … ページ内で 1 回だけ取得し、Promise を共有（fetch → JSONP）
       ├─ loadProgress()            … 進捗（列車・船の前進）。従来どおり
       └─ dohentai.js  sharedDohentai().load() → normalizeDohentai() → .last（共通 ranking state）
             ├─ hologram.js  _slide_ranking   自動スライド（上位 3 + 「ほか 同率2位 2名」）
             ├─ hologram.js  _drawStats       E 中のホログラム表示（全員）
             └─ train.js     _renderHoloPanel E で開く DOM パネル（全員）
```
- 列車と船のラウンジは**同じ 1 つの state**（`sharedDohentai()`）を購読します。データが届くと、自動スライドと E パネルの両方が描き直されます。
- QA では、ページロードから列車／船への乗車、E パネル表示までの **GAS への通信は 1 回** でした（進捗とランキングで共用）。10 秒ごとのスライド切り替えでも、render loop の中でも通信はしません。
- 旧コードにあった「E を開いている間は 60 秒ごとに再取得」は廃止しました（ページロード時の値を共有する設計にしたため）。
- ランキングの**数値はリポジトリ内のどこにも保持していません**（`DOHENTAI_MOCK` は削除済み）。

### fallback
1. 取得成功時は、正規化した state を `localStorage`（`dht.dohentai.lastGood.v1`）に保存します。
2. 失敗時（fetch と JSONP の両方が失敗、`ok:false`、`ranking` が無い）で前回の成功値がある場合は、それを表示します。サブタイトルに「（前回取得分）」、E パネルに「前回取得分（通信できませんでした）」と明記します。
3. 前回の成功値も無い場合は、**数値を描かず**「ランキングデータを取得できませんでした」とだけ表示します（自動スライド・E パネル・ホログラムの stats すべて）。
4. 取得前は「ランキングを読み込み中…」と表示します。0 件を本物のランキングとして描くことはありません。全員 0 回が本当の値の場合（`rankingTotal: 0`）は「まだ記録がありません」と表示します。
5. 例外は投げないため、render loop とラウンジは止まりません（QA で確認済み）。失敗後に E を押すと 1 回だけ再取得します。

---

## 3. ホログラム CM の追加

`js/interior/data/signage.js` の `SIGNAGE.slides` に 2 枚を挿入し、`hologram.js` の `_cmIcon` に線画アイコン 2 種を追加しました。描画は既存の `_slide_cm` をそのまま使っています（同じミント × 金の線、書体、「リンさんだけ」の金のラベル、下部の点と進行バー）。3D オブジェクトの追加はありません。

| CM | 内容 | アイコン（`icon`） |
|---|---|---|
| **C運輸** | 品目の帯「北木石 100kg」／サブ「大きな石材も、トラックでお届け」／**リンさんだけ：北木石100kg 無料** | `stone`：トラックの荷台に大きな石材と金の「100kg」、走行線 |
| **鴨馬虎スムージー** | 品目の帯「新鮮スムージー」／サブ「しぼりたての、ひんやりスムージー」／**リンさんだけ：天城わさび 丸ごと1本付きます** | `smoothie`：ふた付きカップ、ストロー、葉付きのわさび 1 本 |

### slide 順（列車・船で同一。案内図と News だけ乗り物ごとに差し替え）
```
1 FOREST SCHOOL EXPRESS
2 車内案内（列車）／船内案内（船）
3 News
4 DOHENTAI Ranking
5 C運輸              ← 新規（Ranking の直後、リス吉本舗の直前）
6 リス吉本舗
7 鴨わさび商店
8 わんにゃんうさカレー
9 鴨馬虎スムージー    ← 新規（わんにゃんうさカレーの直後）
```
既存スライドの相対順序は変えていません。ページの点は、`slides.length` から自動で 9 個になります。

---

## 4. QA 結果（ローカル Chrome + Playwright、WebGL は SwiftShader）

**注意**：作業環境から script.google.com へは直接接続できない（egress 制限）ため、API の実レスポンスはユーザー環境の Chrome から取得しました。ブラウザ QA では、その実レスポンスを request interception で同じ URL に返して検証しています（JSON も JSONP も同じ経路）。スクリプトは `qa/v21/qa_v21.py` にあります。

| 項目 | 結果 |
|---|---|
| 8 匹の表示名（列車：`monkey=Cさん` … `rabbit=Mさん`、船も同じ） | ✅ |
| 会話画面「Cさん 🐵」（列車・船・モバイル） | ✅ |
| 自動 Ranking スライド = API（1位 Aさん 11 / 2位 Cさん 1 / 2位 Hさん 1 ＋ 同率2位 2名） | ✅ |
| E パネル = API（1 A 11, 2 C 1, 2 H 1, 2 S 1, 2 Y 1, 6 D 0, 6 Sy 0, 6 M 0） | ✅ 自動スライドと一致 |
| GAS への通信回数（ロード → 乗車 → E） | ✅ 1 回 |
| slide 順（列車・船） | ✅ 上記のとおり |
| 船内案内／車内案内が乗り物ごとに正しい | ✅（`10_*` のスクリーンショット） |
| API 失敗時：文言のみ表示、render loop は継続、MAP へ戻れる | ✅ |
| API 失敗時かつ前回成功値あり：「前回取得分」として表示 | ✅ |
| モバイル（390×844 タッチ）：E パネルが画面内（16〜374px）、閉じるボタンが押せる | ✅ |
| MAP へ戻る（列車・船） | ✅ |
| コンソールエラー（成功時） | なし |

スクリーンショットは `qa/v21/` にあります（`01`〜`05` が依頼の 5 枚。`06`〜`10` は船、`11`〜`15` はモバイル、`16`〜`18` は API 失敗時）。`*_canvas.png` はホログラムの像を原寸で保存したものです。

### 既知の注意点
- 3D 内のホログラムは、モバイルの縦画面では文字が小さく見えます（像の大きさは v14.1 から据え置き）。全員のランキングは、従来どおり E 相当の「調べる」で開く DOM パネルで読める設計です。
- 実機 GPU での確認は行っていません（SwiftShader での描画確認のみ）。
