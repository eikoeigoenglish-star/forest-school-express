# REPORT — Snapshot 再生ボタン位置・SE 設定・ホログラムの車内エンタメポータル（Portal）

基準：UX 5 点＋案内バルーンの表示条件修正の版（`npm test` 382 件）。

## 1. 結果

| 項目 | 結果 |
|---|---|
| `npm test` | **413 件**（pass 413 / fail 0）。既存 382 件はすべて green（md5 の期待値は 1 つも変えていない）。新規 31 件（`tests/portal_phase.test.mjs`） |
| targeted Browser QA（`tests/qa_portal_browser.py`・PC 1440×900 / SP 390×844） | **92 / 92 pass**（PC 64・SP 28）。runtime error 0・unhandled rejection 0・media 404 0・同一オリジンの 404 0 |

既存テストのうち、仕様が変わった項目だけ期待値を更新しました（各行に【Portal】のコメント）。

- 設定の項目：4 → 6（SE の 2 項目を追加）
- Snapshot の再生ボタンの位置：右上 → 現在地の直下

## 2. 変更ファイル

**変更した既存ファイル（9）**

| ファイル | 変更 |
|---|---|
| `index.html` | Snapshot の再生ボタンを「現在地」の直下へ移動（1 行）・設定モーダルに SE の行・`css/portal.css` の読み込み |
| `css/style.css` | Snapshot の再生ボタンの中央揃え（1 規則） |
| `js/main.js` | `initPortal()`（4 行）・import 1 行 |
| `js/interior/train.js` | `_openHolo` を「起動音＋総合メニュー」に変更。従来の本体は名前を `_openRanking` に変えただけで中身は同じ。ランキングの「閉じる」→ 総合メニューへ。`_closeHolo` でポータルも閉じる |
| `js/audio/audiosettings.js` | `seEnabled` / `seVolume`（初期 ON / 20%） |
| `js/audio/audiosystem.js` | `se`（SeController）・`mediaOpen` / `mediaPlay` / `mediaClose`・車内に入ったら起動音を preload |
| `js/audio/bgm.js` | `hold(true/false)`（動画・ラジオの再生中の一時停止と、同じ位置からの再開） |
| `js/audio/settingsui.js` | render の対象に SE の行を追加（1 行） |
| `js/audio/webaudiobackend.js` | BGM の handle に `pause` / `resume`（`<audio>` を pause / play するだけ。位置は戻さない） |

**新規ファイル**

- コード：`js/portal/portal.js`・`js/portal/portalconfig.js`・`js/portal/mediasession.js`・`js/audio/se.js`・`css/portal.css`
- 音源・動画（添付のバイト列そのまま。再エンコード・trim・正規化なし）

| 配置先 | 元のファイル | サイズ・sha256 |
|---|---|---|
| `audio/se/hologram-open.wav` | `mixkit-futuristic-glitch-robot-1039.wav` | 794,530 B・`e017809a…8d76` |
| `media/promotion/forest-school-express-cm.mp4` | `FOREST SCHOOL EXPRESS CM 39s.mp4` | 15,931,299 B・`8e3ef702…166b` |
| `media/radio/episode-001-tsukiji.m4a` | `旅人ラジオ第1回.m4a` | 11,079,560 B・`5e8f9ca7…e1be` |

**テスト・ツール**

- `tests/portal_phase.test.mjs`・`tests/qa_portal_browser.py`
- `tests/fixtures/portal/{revert.mjs, replacements.json, files.json}`
- `tools/build_portal_revert.py`・`tools/build_portal_validation.mjs`
- 既存の revert fixture（`ux/revert.mjs`・`voice/revert.mjs`）：先頭で `revertPortal` を通す 1 行を追加
- 既存テストの更新：`fullvoice_runtime`（設定 6 項目）・`fullvoice_scope`（新規の `js/audio/se.js` を除く）・`ux_phase`（SE の既定値・再生ボタンの位置）

## 3. Snapshot Mode の再生ボタン

- 位置を変えただけです。ペイン上部の右端（ヘッダー）から、`.snap__main` の中の「現在地」（`.snap__place`）の直下へ移しました。中央揃えで、並びは TODAY 距離 → 次の駅 → 現在地 → 再生ボタンです。
- 処理は従来どおりで、Journey Progress の再生ボタンを押します。
- 次は変えていません：左右のレイアウト・TODAY 距離・駅・現在地・戻るボタン・Snapshot からの乗車・カメラ・歯車の非表示・乗車案内バルーンの非表示。
- QA（PC）：現在地の下端 611px → ボタンの上端 638px。再生後は 200 km、Snapshot のまま乗車ダイアログが開くことも確認しました。

## 4. SE 設定

- 設定モーダルの行は BGM → キャラクターボイス → **SE** の順です。ON/OFF・0〜100% のスライダー・% 表示があり、OFF のときはスライダーが操作不可でグレーアウトします。既存の 2 行と同じ markup・同じ render です。
- 保存先は既存の `forestSchoolExpress.audioSettings.v1` に `seEnabled` / `seVolume` を足しました。
  - 新規ユーザー：SE ON / 20%
  - 既存ユーザー（保存値に SE が無い）：BGM・ボイスの値はそのままで、SE だけ ON / 20% で補います。読んだだけでは保存値を書き換えず、次に設定を変えたときに 6 項目をまとめて保存します。
  - QA で確認：BGM 40%・ボイス 70% を保存済みの状態 → そのまま、SE だけ 20%。

## 5. ホログラムの起動音

- E キー・「調べる」・タップのどれでも、`_openHolo` の同じ処理の中で `se.play('hologramOpen')` を呼び、そのまま総合メニューを開きます。SE の終わり（4.5 秒）は待ちません。QA では E を押してからメニュー表示まで **29 ms** でした。
- 同じ SE が鳴っている間（読み込み中を含む）は `play` しても重ねません。
  - E の連打：再生 1 回。メニューが開いている間は E をポータルが受けるため、開き直しもしません。
  - 閉じてすぐ開き直した場合：鳴り終わる前なら鳴らしません。
- BGM はダッキングしません（目標音量はそのまま）。キャラクターボイスのダッキング（× 0.3）は変えていません。
- SE OFF のときは鳴らしません。鳴っている途中で OFF にすると即停止し、音量の変更は鳴っている SE へ即時反映します。
- 音源が読めない（404・decode 失敗）ときは `console.warn` を 1 回出すだけで、メニューは通常どおり開きます。
- 車内に入ったとき（`onSceneChange('train' | 'ship')`）に先に読み込みます（約 0.8 MB）。

## 6. 総合メニュー（車内エンタメポータル）

- 構造：`HologramPortal`（`js/portal/portal.js`）は DOM 1 つで、起動時に作って隠しておきます。

  | 画面 | 中身 |
  |---|---|
  | `menu` | 総合メニュー |
  | `ranking` | 既存のランキング |
  | `radio` | 番組一覧 |
  | `game` | ゲーム一覧 |
  | `promotion`・`radio-player` | 総合メニューの上に重ねるプレイヤーのモーダル |

- 項目と順番は config（`PORTAL_MENU`）で、HTML には書いていません：①プロモーションビデオ ②DOHENTAI RANKING ③旅人ラジオ ④ゲーム。
- 見た目：ホログラムのランキングと同じ青緑の光・真鍮の縁で、番号・アイコン・題名・英字・一言の大きなタイルにしました。
  - PC：2 × 2
  - スマートフォン：縦 1 列（各 80px 以上）
  - 横持ちの低い画面：2 × 2 の詰めた配置
- 閉じ方：右上の ×・Esc・背景のクリック / タップ。
- 戻り方：下の画面には「メニュー」ボタンがあり、Esc・背景でも 1 つ前に戻ります。
- 開いている間の操作：keydown を window の capture 段階で受けて下へ流しません。移動・カメラ・E・V・矢印キーは効きません（PC は ↑↓←→ でタイルを選ぶ）。開いた瞬間に `blur` を送るので、押しっぱなしのキー・スティックは離した扱いになります。ポインターは全画面の背景が受けます。3D の描画・アニメーション・BGM は止めません。
- 降車・MAP へ戻る・Warp のときは `_closeHolo` でポータルも閉じ、再生中の動画・ラジオも止めます。

## 7. Promotion Video

- プレイヤーは `<video controls playsinline preload="metadata" disablepictureinpicture>` を 16:9 で中央に置きました。
  - タイトル：「FOREST SCHOOL EXPRESS / PROMOTION MOVIE / 0:39」
  - native の操作：再生・一時停止・seek・現在時刻 / 長さ・音量・ミュート・全画面
  - 追加したもの：最初の再生用の大きな ▶ と「全画面」ボタン（iOS は `webkitEnterFullscreen`）
- 開いただけでは再生しません（autoplay なし・metadata だけ読む）。▶ を押したときに始めます。
- 再生を始めた時点で、BGM を一時停止し、ボイスと SE を止めます。
- 一時停止中も、プレイヤーを開いている間は BGM を止めたままです。
- 閉じると BGM を止めた位置から再開します。QA では 136.99 秒で止めて 138.13 秒で再開で、先頭からではありませんでした。
- 最後まで再生してもプレイヤーのままで、「もう一度再生」・「メニュー」・× を選べます。× と「メニュー」は総合メニューへ戻ります。
- PiP は無効にしたので、閉じた後に動画が残りません。

## 8. DOHENTAI RANKING の再利用

- 本体は変えていません。データ（`data/dohentai.js`）・描画（`_renderHoloPanel`）・HTML・CSS の md5 は前の版と同一で、テストで固定しています。
- 入口だけを変えました：総合メニューの項目 → 従来の `_openHolo` と同じ中身（名前を `_openRanking` に変えただけ）。
- 最前面に出すため、表示している間だけ既存の `.holo-panel` 要素をポータルの中へ移し、戻るときに元の場所へ戻します。見た目は変わりません。
- パネルの「閉じる（E / Esc）」・E・Esc は総合メニューへ戻ります。

## 9. 旅人ラジオ

- config：`js/portal/portalconfig.js` の `RADIO_EPISODES` に配列で書きます。項目は `id / episodeNumber / title / subtitle / description / audioSrc / thumbnail / enabled / unlockCondition / publishedAt` です。

  ```js
  { id: 'episode-001', episodeNumber: 1, title: '旅人ラジオ 第1回', subtitle: '築地', description: '',
    audioSrc: './media/radio/episode-001-tsukiji.m4a', thumbnail: null, enabled: true, unlockCondition: null, publishedAt: null }
  ```

- 第2回以降は配列に 1 件足すだけで、第○回の順に一覧へ出ます。
- 次の場合は COMING SOON として一覧に出し、再生はできません：
  - `enabled: false`
  - `audioSrc` が無い
  - `publishedAt` が未来の日付
  - `unlockCondition`（`{ type: 'date', from }`）を満たしていない
- 一覧のカードには「第1回」・題名・サブタイトル・「再生できます / COMING SOON」を出します。総合メニューのタイルには最新の回（「第1回『築地』配信中」）を出します。
- 第1回の M4A（15:08）を読み込み、QA で実際に再生しました。

## 10. ラジオのプレイヤー

- 操作：再生 / 一時停止・seek バー（クリック・ドラッグ・タップ・指のドラッグ）・現在 / 全体の時間・音量スライダー・ミュート・10 秒戻る / 進む。±10 秒は 0〜長さの範囲に収めます。
- 見た目：音楽プレイヤー風です。番号入りのアート（再生中は ON AIR と波形が光る）を置きました。
- 開いただけでは再生しません。
- 再生を始めた時点で BGM を一時停止し、ボイスを止めます。一時停止中も BGM は止めたままです。
- 閉じる（番組一覧・×）と BGM を止めた位置から再開します。
- 一時停止 → 再開は同じ位置から再開します（QA：19.29 秒で止めて 19.29 秒から）。
- 再生位置はプレイヤーを閉じたら破棄し、保存はしません。
- 最後まで再生してもプレイヤーのままで、「もう一度」・「番組一覧」・「閉じる」を選べます。
- ラジオのプレイヤーを開いている間は、キャラクターボイスを新しく鳴らしません。閉じると通常に戻ります。

## 11. ゲーム

- config：`GAMES` の配列（`id / title / description / thumbnail / enabled / module / unlockCondition`）。
- 今は空で、「COMING SOON・車内で遊べるミニゲームを準備中です。」と出します。
- config に足すと一覧に出ます。本体を作るまでは `module` を入れなければ COMING SOON です。

## 12. media と BGM / ボイスの排他

| 時点 | 動き |
|---|---|
| プレイヤーを開く（`audio.mediaOpen`） | キャラクターボイスを新しく鳴らさない（`VoicePlayer.isEnabled` に条件を 1 つ追加。voiceplayer.js は変えていない） |
| 再生を始める（`audio.mediaPlay`） | ボイス即停止（ダッキングも既存どおり解除）・SE 停止・`bgm.hold(true)`（`<audio>` を pause。位置はそのまま） |
| 閉じる（`audio.mediaClose`） | `bgm.hold(false)`：同じ位置から 0.8 秒でフェードイン。止めている間に BGM を ON にした / autoplay 待ちだった場合は、閉じた時点で今の画面の BGM を始める |

- `MediaSession` はページに 1 つだけで、新しいプレイヤーを開くと前のものを閉じます。QA では、動画の再生中にラジオを開くと動画が止まることを確認しました。
- 後片付け（`close()`）：pause → listener をすべて外す → `src` を外して `load()`（読み込みも止める）→ BGM 再開。閉じた後のイベントでは何もしないので、幽霊再生は残りません。
- QA で確認した閉じ方：Esc 3 回・× ・ラジオ再生中の降車。どれも再生が残らず、BGM が流れることを確認しました。

## 13. performance

- ポータルの DOM は起動時に 1 回作って隠しておくだけです。毎フレームの処理（rAF）は足していません。
- 動画・ラジオは開いたときに metadata だけ読みます。本体は再生したときに Range 読み込みでストリーミングし、閉じたら読み込みを止めます。
- SE は車内に入ったときに 0.8 MB を読み、AudioBuffer 約 1.6 MB に展開します。
- 追加した JS / CSS は約 72 KB（minify なし）です。
- 配布サイズは音源・動画で約 27.8 MB 増えます（MP4 15.9 MB・M4A 11.1 MB・WAV 0.8 MB）。ページを開いただけでは読み込みません。

## 14. Scope 外で見つけた事項（修正していません）

1. ポータルを開いている間は歯車（音声設定）が背景の下になり、押せません。動画とラジオにはそれぞれ音量・ミュートがあります。
2. iOS Safari は `<audio>` の `volume` を変えられない仕様のため、ラジオの音量スライダーが効きません。ミュートと端末の音量は効きます。
3. 第1回の説明文（`description`）は内容の情報が無いため空にしています。config に入れれば表示します。
4. この環境（QA）ではランキングのデータ（GAS）に接続できないため、「ランキングデータを取得できませんでした」の表示で確認しました。本番での表示は既存どおりです。
5. 前の Phase までに記録した事項は引き続き未対応です。
   - タブが非表示の間も BGM が流れる
   - スマートフォンの会話中に歯車と吹き出しの角が重なる
   - タッチの操作ボタンが会話中に「次へ」と表示される
   - 大テーブルの左舷側の食器 3 組
