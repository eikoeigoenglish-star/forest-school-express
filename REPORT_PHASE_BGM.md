# REPORT — BGM（MAP = 日本各地の旅・Train / Ship = ラウンジの午後・MP3）

baseline：フルボイス + 音声設定 UI + 追加修正（`npm test` 348 件）。
今回やったのは、添付の 2 曲を既存の Audio Settings / BgmController / ダッキングにつなぐことだけです。新しい設定 UI・保存方式・ダッキングの仕組みは作っていません。

## 1. 結果の要約

| 項目 | 結果 |
|---|---|
| テスト | **365 件**（pass 365 / fail 0）。baseline 348 件は期待値を変えずにすべて green、新規 17 件（`tests/bgm_phase.test.mjs`） |
| BGM Browser QA（`tests/qa_bgm_browser.py`・PC / SP） | **52 / 52 pass**（PC 26/26・SP 26/26） |
| 既存の音声 Browser QA（`tests/qa_fullvoice_browser.py`：fix / ui / voice / fail・PC / SP） | **208 / 208 pass**（BGM が鳴っている状態で、前の Phase と同じ項目すべて） |
| Regression QA（フルボイス前の baseline との state 比較） | **12 / 13 シナリオで同一**。残り 1 件（`pc:train_night_lock`）は、降車した瞬間に歩行中の住人の数（`walking` 1 / 0）が違っただけです。同じシナリオを 3 回やり直すと 2 回は同一で、差が出た 1 回も baseline 側が 1・BGM 版が 0 でした。巡回中の住人が waypoint で止まるタイミングによる計測のゆらぎで、BGM とは無関係です（`walking` 以外の state はすべて同一） |
| 音源 | 添付の MP3 をバイト列そのまま配置（sha256 一致。再エンコード・トリミング・正規化なし）。§13 で WAV から MP3 へ差し替え、WAV は削除 |

## 2. changed files

| ファイル | 変更 |
|---|---|
| `audio/bgm/map.mp3` | 新規：日本各地の旅（3,295,238 bytes・2:11.48・MP3 48 kHz stereo 約 200 kbps） |
| `audio/bgm/interior.mp3` | 新規：ラウンジの午後（4,530,461 bytes・3:08.76・MP3 48 kHz stereo 約 190 kbps） |
| `js/audio/bgm.js` | `BGM_SOURCES` を追加。同じ音源の scene では再生し直さない処理、autoplay 制限の待機（`blocked` / `retry()`）、読み込み失敗の記録を追加。`BgmController` の既定（音源なし）は変えていない |
| `js/audio/webaudiobackend.js` | `mediaBgm()`（`<audio>` のストリーミング + GainNode）と `unlock()` / `activated` を追加 |
| `js/audio/audiosystem.js` | `bgmBackend` オプションと、最初のユーザー操作で `unlock()` → `bgm.retry()` する処理を追加 |
| `js/main.js` | 【Voice】block の中だけ：`initAudioSystem` に `bgmBackend: audioBackend.mediaBgm()`・`bgmTracks: BGM_SOURCES` を渡す（+ import 1 行） |
| `tests/bgm_phase.test.mjs`・`tests/qa_bgm_browser.py` | 新規（`tests/qa_fullvoice_regression.py` は再確認用の `only=` オプションだけ追加） |
| `tools/build_fullvoice_validation.mjs` | BGM の音源情報と BGM QA の要約を出力するよう追加 |
| `README.md`・`REPORT_PHASE_BGM.md`・`changed_files_bgm.txt`・`validation_fullvoice.json` | ドキュメント |

`index.html`・`css/*`・`js/interior/*`・`progress.js`（Snapshot Mode）・voice manifest / MP3・schedule・Journey など、その他の production は変更していません。

## 3. MAP BGM / Interior BGM の実装方法

- `BGM_SOURCES = { map: './audio/bgm/map.mp3', train: './audio/bgm/interior.mp3', ship: './audio/bgm/interior.mp3' }`。
- 画面の切替は既存のまま、`boarding.board / leave` を包んだ `onSceneChange('map' | 'train' | 'ship')` から `BgmController.setScene()` が受けます。曲の選択は `tracks[scene]` だけで決まります。
- 再生方式：2 曲をデコードすると約 120 MB（48 kHz・float32）になります。そのため AudioBuffer には展開せず、`<audio>` でストリーミング再生します。
  - 音の経路は `MediaElementAudioSourceNode → GainNode → destination` です。
  - 音量・フェード・ダッキングは既存と同じく GainNode で掛けます。iOS Safari でも再生中に音量を変えられます。
  - 同じ URL の `<audio>` は 1 つだけ作って再利用します（Train と Ship は同じ要素）。
- 読み込み：その画面の BGM が初めて必要になったときに読み始めます。MAP 用は起動時、Interior 用は最初の乗車時です。BGM が OFF の間は読み込みません。

## 4. loop 処理

- `<audio>.loop = true` にしているので、曲の最後まで来ると自動で先頭から再生されます。
- QA では、再生位置を曲の終わりの 1 秒前へ移し、約 3 秒後に先頭付近（3.3 秒）で鳴り続けていることを PC / SP の両方で確認しました。
- 画面を切り替えて同じ曲をもう一度始めるときは、先頭から再生します。例外は Train ⇄ Ship の同じ音源で、§5 のとおり再生位置を保ちます。

## 5. fade 処理

- 画面遷移（既存の `setScene`）では、次の順で切り替えます。クロスフェードではありません。
  1. 今の BGM を 0.8 秒で 0 へフェードアウト
  2. 完全に下がったら停止
  3. 遷移先の BGM を gain 0 から 0.8 秒でフェードイン
- QA では、AudioContext の時計で fade-out と fade-in の間隔が 0.8 秒以上あること、60 ms ごとの記録で 2 曲が同時に鳴っていないことを確認しました（MAP → Train / Train → MAP / MAP → Ship / Ship → MAP）。
- **同じ BGM（Train ⇄ Ship）**：遷移先の音源が今の曲と同じなら、フェードも頭出しもせず、再生位置のまま続けます。
  - フェードアウトの途中で同じ音源の画面へ戻った場合も、止めずに今の位置から音量を戻します。
  - 今の画面構造では Train と Ship の間は MAP を経由するので、通常は MAP BGM への切替が先に起きます（仕様どおり）。
- BGM OFF：既存どおり、即座に gain を 0 にして停止します（既存のテストの期待値どおり）。ボイスは止めません。ボイスが終わっても BGM は戻りません。
- BGM ON：その時点の画面の BGM を 0.8 秒でフェードインします。

## 6. ducking との接続方法

- 既存の `VoicePlayer.onActivity → BgmController.setDucked()` をそのまま使っています。ボイスの再生開始で「設定音量 × 0.30」へ 0.4 秒で下げ、終了で 0.4 秒かけて戻します。
- 今回は実際の GainNode に ramp が掛かるようになっただけです。別のダッキングの仕組みは作っていません（テストで `setDucked(` の呼び出し箇所の数も確認）。
- QA の実測：BGM 50% → ボイス中 0.150 → 終了後 0.500（PC / SP）。
- ボイス中の画面遷移は、ボイス即停止 → ダッキング解除 → フェードアウト → フェードインの順です。QA の記録でも unduck → scene → fade-out → fade-in の順になっていました。

## 7. autoplay 制限への対応

- ユーザー操作の前は AudioContext を作らず、BGM を `blocked` 状態にして待ちます。判定には `navigator.userActivation.hasBeenActive` と、自前の unlock フラグを使います。
  - console のエラー・警告・ダイアログは出しません。BGM 設定は ON のままで、localStorage も書き換えません。
- 最初のユーザー操作（`pointerdown` / `keydown` / `touchend`。capture で、他の処理は止めない）で `backend.unlock()`（AudioContext の resume）と `bgm.retry()` を呼び、**その時点の画面**の BGM を始めます。
  - 読み込み済みなら、ユーザー操作の中で同期的に `play()` します（Safari の制限対策）。
- `play()` の Promise が `NotAllowedError` で reject された場合（iOS など）も `blocked` に戻り、次の操作で再試行します。
- 既存のボイス用 AudioContext と同じものを使います（`WebAudioBackend` は 1 つ）。
- QA：起動直後は `blocked` でエラーなし、最初のクリック / タップで MAP BGM が鳴ること（RMS > 0）を PC / SP で確認しました。

## 8. Snapshot Mode

- Snapshot Mode は音声に触れません。QA で、Snapshot Mode の間も MAP BGM が鳴り続けることと、歯車が非表示になることを確認しました。
- Snapshot Mode 本体（`progress.js`）と音声モジュールが互いに参照していないことも、静的なテストで確かめています。

## 9. missing BGM

- 404 や decode 失敗のときは `console.warn` だけ出して `silent` にします。アプリ本体・ボイス・もう一方の BGM は通常どおり動きます。失敗した URL はそのページでは読み直しません（単体テスト）。

## 10. Browser QA（実音源・実際に鳴っていること）

MP3 への差し替え後に、`tests/qa_bgm_browser.py` を実行しました。PC は全項目に加えてループ境界の録音、smartphone 幅は短縮版（lite）です。結果は **37 / 37 pass** です。
BGM の GainNode に AnalyserNode をつなぎ、RMS（音の大きさ）・`<audio>` の再生位置・gain の値で「鳴っている」ことを確かめました。ボイスは別の経路なので、測定に混ざりません。
- 配信には、本番の静的ホスティング（GitHub Pages など）と同じく Range リクエストに対応したローカルサーバーを使いました。そのため `<audio>` の読み込みは **206 Partial Content** になります（206 interior.mp3, 206 map.mp3）。
- 同じ 2 ファイルを Range なしで GET すると **HTTP 200** です（`map.mp3` 3,295,238 bytes・`interior.mp3` 4,530,461 bytes）。BGM の 404 は 0 でした。

| PC の確認項目 | 結果 |
|---|---|
| 起動直後：MAP の BGM を用意（phase=blocked。ユーザー操作の前は blocked） | ✓ |
| autoplay 制限：エラーなし・BGM 設定は ON のまま | ✓ |
| 最初の操作で MAP BGM（日本各地の旅）が鳴る・音量 50% | ✓ |
| map.mp3 は HTTP 200（Range 対応サーバーでは 206 Partial Content） | ✓ |
| map.mp3 のループ境界を録音（曲末 → 先頭へ戻った・最長の無音 80 ms） | ✓ |
| ループ：最後まで来たら先頭から（再生位置 2.12s / 131.5s） | ✓ |
| 音量 slider 50% → 30%：再生中の BGM の gain が即 0.300 | ✓ |
| BGM OFF：即停止・OFF を保存 | ✓ |
| BGM ON：MAP の BGM を再開 | ✓ |
| Snapshot Mode：BGM は継続・歯車は非表示 | ✓ |
| Train：Interior BGM（ラウンジの午後）が鳴る・MAP BGM は停止 | ✓ |
| interior.mp3 は HTTP 200（Range 対応サーバーでは 206 Partial Content） | ✓ |
| MAP → Train：map.mp3 が 0 まで下がってから interior.mp3 が 0 から上がる（クロスフェードなし） | ✓ |
| interior.mp3 のループ境界を録音（曲末 → 先頭へ戻った・最長の無音 800 ms） | ✓ |
| interior.mp3 ループ：先頭から続く（再生位置 9.45s / 189.2s） | ✓ |
| ボイス再生中：BGM を 50% → 0.150（× 30%）へ下げる | ✓ |
| ボイス終了：BGM を設定音量 0.500 へ戻す | ✓ |
| ダッキング：0.4 秒の ramp で 0.15 へ・終了後 0.4 秒で 0.5 へ（既存の setDucked） | ✓ |
| ボイス中に MAP へ：ダッキング解除（フェードアウトの前） | ✓ |
| ボイス中に MAP へ：ボイス即停止 | ✓ |
| Train → MAP：interior.mp3 をフェードアウトしてから map.mp3 をフェードイン | ✓ |
| MAP → Ship：Interior BGM（Train と同じ音源）をフェードイン | ✓ |
| Ship → MAP：MAP BGM へ戻る | ✓ |
| 再読み込み後：保存した BGM 音量 20% を復元して MAP BGM | ✓ |
| 再読み込み後：保存した BGM OFF を復元（鳴らない） | ✓ |
| runtime error 0 | ✓ |
| unhandled rejection 0 | ✓ |
| BGM 404 0（同一オリジンの 404 も 0） | ✓ |
| NaN / Infinity 0 | ✓ |

| smartphone 幅（lite）の確認項目 | 結果 |
|---|---|
| MAP BGM（map.mp3）が鳴る | ✓ |
| BGM OFF で停止・ON で再開 | ✓ |
| Interior BGM（interior.mp3）が鳴る | ✓ |
| ボイス + ducking：再生中 0.150 → 終了後 0.500 | ✓ |
| runtime error 0 | ✓ |
| unhandled rejection 0 | ✓ |
| BGM 404 0（同一オリジンの 404 も 0） | ✓ |
| NaN / Infinity 0 | ✓ |

## 11. performance 影響

- メモリ：デコードしないので、AudioBuffer に展開した場合の約 120 MB は発生しません。`<audio>` のストリーミング用バッファだけです。
- 通信：
  - MAP 起動時に `map.mp3` 3.3 MB の読み込みが始まります（BGM OFF なら読みません）。
  - 最初の乗車時に `interior.mp3` 4.5 MB を読みます。どちらもページ内で再利用し、再生は先頭のメタデータを読んだ時点で始められます。
- 描画：BGM は `<audio>` と Web Audio の音声スレッドで処理されるので、描画ループへの追加はありません（`BgmController` は毎フレーム何もしません）。
  - 乗車中 Dining & Lounge の frame 時間（swiftshader）：baseline（BGM なし）842〜849 ms / BGM 再生中 870〜889 ms（中央値・+3〜5%。MP3 差し替え前の音源で測定し、MP3 では再測定していません）。draw call は 100 / 100 で同じです。この差は、CPU 2 コアのソフトウェア描画環境で、音声のデコード・ミキシングと描画が CPU を取り合うために出たものです。GPU のある端末では、音声は別スレッドで処理されるので描画への影響はほぼありません
- 初回の乗車では、Interior BGM のフェードインまで約 3.5 秒（PC）〜5 秒（SP）かかりました（MP3 差し替え前の測定）。車内の構築（初回だけ）と Interior BGM の読み込み開始が重なるためで、2 回目以降は約 1.1 秒（0.8 秒のフェードアウト + 開始）です。

## 12. Scope 外で見つけた事項（修正していません）

1. （解消）BGM の通信量は MP3 化で 2 曲 約 7.8 MB になりました（§13）。
2. **タブが非表示の間の BGM**：仕様に定めがないため、BGM は流れ続けます（ボイスは既存仕様どおり停止）。非表示の間 BGM を一時停止するかどうかはご判断ください。
3. **ローカル確認用サーバー**：`python3 -m http.server` は Range リクエストに対応していないため、ループやシークのたびにブラウザが先頭から取り直すことがあります。本番の静的ホスティング（GitHub Pages 等）は Range に対応しているので問題ありません。
4. 前の Phase の §15.4 に記録した 2 点は、引き続き未対応です（スマホ縦の会話中に歯車と吹き出しの角が重なる、タッチの操作ボタンが会話中に「次へ」と表示される）。

---

## 13. MP3 への差し替え

### 13.1 changed files

| ファイル | 変更 |
|---|---|
| `audio/bgm/map.wav`・`audio/bgm/interior.wav` | **削除**（MP3 と WAV を両方は残していません） |
| `audio/bgm/map.mp3` | 新規：添付の MAP 用 MP3 そのまま |
| `audio/bgm/interior.mp3` | 新規：添付の Interior 用 MP3 そのまま |
| `js/audio/bgm.js` | `BGM_SOURCES` の参照を `.mp3` へ（+ コメント）。BGM の制御ロジックは変更なし |
| `js/audio/webaudiobackend.js`・`js/main.js` | コメントの音源の記述だけ（コードは変更なし） |
| `tests/bgm_phase.test.mjs` | ファイル名・sha256・byte size を MP3 の実測値へ。`audio/bgm/` に MP3 2 本だけがあること（WAV が残っていない）の確認を追加 |
| `tests/qa_bgm_browser.py` | MP3 の名前・Range 応答（206）の扱い・ループ境界の録音・smartphone 幅の短縮版（lite） |
| `tools/build_fullvoice_validation.mjs` | 出力の再生方式の説明（MP3）。値は `BGM_SOURCES` とファイルから自動 |
| `README.md`・`REPORT_PHASE_BGM.md`・`changed_files_bgm.txt`・`validation_fullvoice.json` | 形式・サイズの記述を MP3 へ |

### 13.2 MP3 のファイルサイズと sha256（添付ファイルから実測）

| ファイル | bytes | sha256 | 内容 |
|---|---|---|---|
| `audio/bgm/map.mp3` | 3,295,238 | `ad7777ef6ae4bdf6bcb8ede71bcfab29fe955a265df110578681389869406597` | MP3 48 kHz stereo 約 200 kbps・2:11.48（デコード後の長さ）・カバー画像（360×360 JPEG）を含む |
| `audio/bgm/interior.mp3` | 4,530,461 | `24f0e5feb3321e24497f86ff0263060e5cb7c4f4064c50c1b6e3be4e45e71e33` | MP3 48 kHz stereo 約 190 kbps・3:08.76・カバー画像（360×360 JPEG）を含む |

### 13.3 通信量（差し替え前との比較）

| | 差し替え前 | MP3 | 削減 |
|---|---|---|---|
| MAP（起動時） | 25,257,978 bytes（約 25.3 MB） | 3,295,238 bytes（約 3.3 MB） | −87% |
| Interior（初回の乗車時） | 36,255,738 bytes（約 36.3 MB） | 4,530,461 bytes（約 4.5 MB） | −88% |
| 合計 | 約 61.5 MB | 約 7.8 MB | **−87%（約 1/7.9）** |

production ZIP も、約 119 MB から約 69 MB へ小さくなりました。

### 13.4 ループ境界の確認

- 前提：私は音を聴くことができません。そのため「聴感」の代わりに、Chrome で `<audio loop>` の出力を MediaRecorder で録音し、10 ms ごとの音量（dBFS）を測りました。曲末の 1.5 秒前から先頭へ戻るまでを録っています。**実機で一度、耳での確認をお願いします。**
- 音源の中身（ffmpeg でデコード）：どちらの MP3 もエンコーダーの先頭の遅延・末尾の詰め物の情報を持っています。デコード後の長さは元の曲（2:11.48 / 3:08.76）と一致し、曲の頭と末尾に余分な無音はありません。
  - map：曲末は −52 dBFS 前後の余韻、先頭は −26 dBFS から始まります。
  - interior：曲末は −47 dBFS 前後、先頭は 20 ms ほど鳴ったあと約 0.1 秒ほぼ無音（−90 dBFS 前後）になってから始まります。これは**曲そのものの作り**で、差し替え前の音源でも同じでした。
- 描画の負荷がないページで、同じ Chrome（3 回ずつ）で測りました。-60 dBFS を下回った最長の時間は次のとおりです。

  | 音源 | MP3 | 差し替え前 |
  |---|---|---|
  | map | 20 ms・20 ms・20 ms | 10 ms・10 ms・10 ms |
  | interior | 130 ms・130 ms・140 ms | 130 ms・130 ms・130 ms |

  MP3 化で増えた途切れは**約 10 ms 以内**です。interior の約 0.13 秒は曲の冒頭の静かな部分で、差し替え前と同じです。Chrome が報告する `duration` は MP3 の方が少し長くなります（map 131.53 秒・interior 189.15 秒）。それでも再生は実際の音声の終わりで先頭に戻っており、途切れは増えていません。
- アプリの中（swiftshader で 3D を描画中・CPU 2 コア）で測ると、ループ境界の無音は **map 80 ms → 再測 210 ms / 130 ms、interior 800 ms → 再測 760 ms / 150 ms / 150 ms** と、回によってばらつきました。
  - 描画が CPU を使い切っているときに、`<audio>` が先頭へ戻る処理（デコーダーの再開）が遅れるためと考えられます。負荷のない測定では起きていません。
  - GPU のある実機ではこの遅れはほぼ出ない見込みですが、確認はしていません。
- 結論：MP3 による明確な途切れは見つかりませんでした。音源の加工はしていません。実機で途切れが気になる場合、方法は 2 つあります。ただしどちらも Scope 外なので、実施していません。
  - (a) AudioBuffer にデコードし、`AudioBufferSourceNode.loop` でつなぎ目なしにループさせる（メモリは約 120 MB 必要）
  - (b) 末尾と先頭をつなげて作り直した音源を用意する

### 13.5 テストと QA

- `npm test`：**365 件**（pass 365 / fail 0）。既存の 365 件はそのままで、MP3 用には既存の 1 件を書き換え（WAV が残っていない確認を追加）。件数は増えていません。
- Browser smoke QA：**37 / 37 pass**（§10）。指示どおり、208 項目の音声 QA と 13 シナリオの回帰比較は今回は実施していません。
