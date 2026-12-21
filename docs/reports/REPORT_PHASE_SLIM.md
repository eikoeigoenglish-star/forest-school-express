# リファクタ・減量（2026-12-20）

基準：2026-12-20 アップロード版（ローカルコミット `347662e`）。GitHub への commit・push はしていません。
JS のロジック・セリフ・スケジュール・音声の中身・保存データは変えていません。ファイルの置き場所の整理と、使っていないファイルの削除だけです。

## 1. 結果

| 項目 | 前 | 後 |
|---|---|---|
| 展開後の容量 | 205 MB | 185 MB（-20 MB） |
| 全体 ZIP | 152.4 MB（アップロード版） | 140.9 MB（-11.5 MB。GLB・PNG はもともと圧縮が効きにくいため、ZIP での減り幅は展開後より小さい） |
| ルートのファイル | 86 個（REPORT・changed_files・validation など） | 4 個（README.md・index.html・package.json・.gitignore） |
| 音声の置き場所 | 3 か所（audio/voice 直下 99 本・audio/voice/v5/<人物>/・台帳 data/voice_v5/） | 人物ごとのフォルダ `audio/voice/<人物>/` 1 か所・台帳 `data/voice/` |
| 自動テスト | 584 / 587（差し替え 2 本で 3 件不合格） | 591 / 591 |

## 2. やったこと

### 2.1 音声の置き場所を統一

- 419 本すべてを `audio/voice/<人物>/<voiceId>.mp3` に移動しました。人物フォルダは v5 と同じ名前（Rin・C・S・H・Y・A・D・Sy・M）です。
  ファイル名と中身は変えていません（sha256 は manifest と一致）。
- アプリは `audio/voice_manifest.json` の `file` から URL を作るだけなので、**コードは変更なし**です。変えたのは manifest の `file` と、限定会話台帳（`data/dialogue/special_dialogues.json`）の情報用の `audio` だけです。
- 音声の台帳（master CSV・収録の監査・UAT の差分など）は `data/voice_v5/` から `data/voice/` に移しました。
- 台帳を作るツール（`tools/build_v5_voice.py` など 6 つ）のパスも新しい場所に合わせました。
- 過去の記録（`docs/voice/*.csv`・各 REPORT・`data/voice/voice_mapping.csv`）は当時のパスのまま残しています。前のパスから今のパスへの読み替えは `tests/fixtures/slim/paths.mjs` の `slimPath` に 1 か所でまとめています。

### 2.2 使っていないファイルを削除（21.6 MB）

| ファイル | サイズ | 理由 |
|---|---|---|
| `models/characters/monkey_before.glb` | 3.6 MB | Phase B で差し替えた旧版。アプリは読まない |
| `models/characters/monkey_bofore.glb` | 3.6 MB | 上の綴り違いの重複（同じバイト列） |
| `models/characters/squirrel_before.glb` | 8.5 MB | Phase B で差し替えた旧版。アプリは読まない |
| `media/games/demure-breaker/original/*.png`（5 つ） | 6.5 MB | 敵の絵（WebP）を作る元素材。アプリは WebP だけを読む |

- 原本は退避 ZIP（`forest-school-express-removed-originals.zip`）に入れて納品しています。
- 削除時の sha256・md5・寸法は `tests/fixtures/slim/files.json` に記録し、テストで確認しています。
- 元画像から WebP を作り直すとき（`tools/build_demure_art.py`）は、退避 ZIP の `original/` を元の場所に戻してから実行してください。

### 2.3 書類とテストの整理

- ルートの書類は第 2 階層以下に移しました。
  - `REPORT*.md`（46 個）と GLB の書類 → `docs/reports/`
  - `changed_files_*.txt` と GLB の一覧 → `docs/changed_files/`
  - `validation_*.json` → `docs/`
- README のリンクは新しい場所に直しました。
- ブラウザ QA のスクリプトと確認ページ（47 個）は `tests/qa/` に移しました。`tests/` の直下は `npm test` のテストと `fixtures/`・`qa/` だけです。
- `tools/route/__pycache__` を削除し、`.gitignore` に `__pycache__/`・`*.pyc` を足しました。

## 3. 既存テストの修正（理由）

置き場所と削除は仕様の変更なので、該当する行だけを直しました。直した行には【Slim】の印と旧の値を付けています。テストは削除していません。

| 内容 | ファイル |
|---|---|
| ユーザーが差し替えた 2 本の sha256：`se-defeat-demure.mp3`（期待値）、`01_rin_normal_04.mp3`（manifest） | demure_phase・uatfix_phase |
| 音声のパスの期待値：`voice/v5/<人物>/…`・`voice/<id>.mp3` → `voice/<人物>/…` | collection・demure・final・fullvoice_manifest・fullvoice_runtime・fullvoicev5・uatfix〜uatfix4 |
| 台帳のパス：`data/voice_v5/` → `data/voice/` | fullvoicev5_phase・uatfix_phase |
| 旧版 GLB・元画像：ファイルの md5／sha256 → 削除時の記録と一致し、もう置いていないこと。GLB の数 14 → 11 | seasonal_slots_phaseB・demure_phase |
| production 全体・models の md5 の集計値 | fullvoice_scope・mealprops_phase4f7 |
| fixture：当時のパスを読み替える（記録は書き換えない）。最新の差分を戻す `revertSlim` を連鎖の先頭に追加 | fixtures/fullvoicev5・demure・final・glbprops |

- 集計値（fullvoice_scope のファイル数 354→351・md5 `863fa9bc…`、mealprops の GLB の md5 `626facbc…`）は、アップロード版 `347662e` から同じ 3 つの GLB を除いて計算した値と一致することを確かめています。削除以外は何も変わっていません。
- 新規テスト：`tests/slim_phase.test.mjs`（4 件）。
  - 419 本が人物フォルダにあり、sha256 が一致し、フォルダの外に MP3 がないこと
  - 前のパスを読み替えると全件 manifest と一致し、コードに旧パスの参照がないこと
  - 削除したファイルの記録と、どこからも参照されていないこと
  - ルート・docs・tests の構成と README のリンク先

## 4. 検証

| 確認 | 環境 | 結果 |
|---|---|---|
| npm test | Node | 591 / 591 |
| 全音声 419 本：アプリが作る URL で取得（200）・sha256 一致・デコード可、URL は人物フォルダ 9 つだけ | PC・SP | 3/3・3/3 |
| 話しかけて再生（v5 以降の音声 Rin_2100_u038）・DEMURE BREAKER（差し替えた SE を含む）・会話・時刻・回帰 | 列車・船 × PC・SP | 41/41 × 4 |
| 元日：限定会話の再生（最初の 99 本の 01_rin_newyear） | PC・SP | 10/10・10/10 |
| DIALOGUE COLLECTION の SPECIAL DIALOGUES | PC・SP | 20/20・20/20 |
| runtime error・unhandled rejection・同一オリジンの 404 | すべて | 0 |

- ブラウザ確認はすべてエミュレーションです（Playwright の Chromium。PC 1440×900、スマートフォン幅 390×844・DPR 2）。実機では確認していません。

## 5. 反映のときの注意

- 置き場所の移動（約 560 ファイル）と削除があるため、**差分 ZIP の上書きだけでは古いファイルが残ります**（`audio/voice/*.mp3` の直下・`audio/voice/v5/`・`data/voice_v5/`・削除した GLB・ルートの書類・`tests/qa_*`）。全体 ZIP の中身でリポジトリを丸ごと置き換えてください。
- 公開直後は、ブラウザや GitHub Pages のキャッシュに古い `voice_manifest.json` が残ると、音声が旧パスを探して鳴らないことがあります（GitHub Pages のキャッシュは約 10 分）。そのときは再読み込みしてください。

## 6. 今回やっていないこと（ご判断いただいた範囲外）と気づいた点

- キャラ GLB の画像の軽量化（約 76 MB → 30 MB 前後の見込み）と、音声の再圧縮（約 57 MB → 45 MB の見込み）は、見た目・音質が変わるため行っていません。
- README のリンクのうち `REPORT_INTERIOR_EXPANSION.md`・`REPORT_v15.md` の 2 つは、アップロード版の時点で既にファイルがなく、リンク切れでした（今回は変えていません）。
- 過去の REPORT の中に書かれたパス（`audio/voice/v5/…`・`tests/qa_…` など）は、当時の記録としてそのまま残しています。
