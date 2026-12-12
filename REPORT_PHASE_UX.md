# REPORT — UX 5 点（BGM 初期音量・Snapshot の再生ボタンと乗車・乗車案内バルーン・列車の左舷の椅子と M の食事位置）

baseline：BGM MP3（`npm test` 365 件）。今回の 5 点以外は変更していません。
途中で受けた訂正（左舷の椅子は「1 脚」ではなく「3 脚すべて」撤去）を反映しています。

## 1. 結果

| 項目 | 結果 |
|---|---|
| `npm test` | **382 件**（pass 382 / fail 0）。baseline 365 件は期待値の md5 を 1 つも変えずに green。新規 17 件（`tests/ux_phase.test.mjs`。表示条件の修正でバルーンのテストを書き直し・追加） |
| targeted Browser QA（`tests/qa_ux_browser.py`・PC 1440×900 / SP 390×844） | **69 / 69 pass**（PC 49・SP 20。表示条件の修正後に再実行）。runtime error 0・unhandled rejection 0・同一オリジンの 404 0・NaN 0 |
| 大規模な Browser 回帰（音声 208 項目・13 シナリオ比較） | 指示どおり今回は実施していません |

## 2. changed files

| ファイル | 変更 |
|---|---|
| `js/audio/audiosettings.js` | `AUDIO_DEFAULTS.bgmVolume` 50 → **20**（+ 説明） |
| `index.html` | 設定モーダルの BGM の初期表示 50 → 20（JS が現在値で上書きする前の表示）。Snapshot のペイン上部に再生ボタン 1 行（【UX】） |
| `css/style.css` | 末尾に【UX:begin】〜【UX:end】：Snapshot の再生ボタンと乗車案内バルーンの意匠 |
| `js/main.js` | Snapshot 中の乗車を許す 1 行・ダイアログの間は Snapshot を閉じない条件・ダイアログの Esc で Snapshot を閉じない条件・バルーンの組み込み（【UX:begin】〜【UX:end】と 2 行） |
| `js/boardinghint.js` | **新規**：乗車案内バルーン（状態機械・位置決め・要素 1 つ） |
| `js/interior/lounge.js` | 椅子を置くループに 1 行：左舷（+Z）の食卓の椅子 3 脚を置かない（形も当たり判定も作らない） |
| `js/interior/residentplacement.js` | 列車 Dining & Lounge の M（Rabbit）の 1 行 |
| `js/mealprops.js` | M の料理の slot：`dining-p2` → `lounge-1`（1 行を置き換え） |
| `tests/ux_phase.test.mjs`・`tests/qa_ux_browser.py`・`tests/fixtures/ux/revert.mjs` | **新規** |
| 既存テスト 15 ファイル | md5 の確認の前に `revertUX` を通す・新規 `js/boardinghint.js` を除外（md5 の期待値は不変）。M の席・料理・撤去した椅子 3 脚の当たり判定・BGM の既定値・設定 UI の初期表示 20% だけは、仕様変更として期待値を更新（各行に【UX】のコメント）。BGM のダッキングの例（50% → 15%）は「50% を保存済みのユーザー」として同じ値で確認を続ける |
| `tests/qa_fullvoice_browser.py` | ui part の初期値の期待を 20% に（今回は実行していない） |
| `tools/build_ux_validation.mjs`・`validation_ux.json`・`README.md`・`REPORT_PHASE_UX.md`・`changed_files_ux.txt` | ドキュメント |

Ship・boarding.js・progress.js（Snapshot Mode 本体）・音声（BGM 2 曲・ボイス 99 本・manifest）・schedule・Journey・route・scenery・terrain・camera は変更していません。

## 3. BGM default 20% の実装方法

- `AUDIO_DEFAULTS.bgmVolume` を 20 にしただけです。既存の `AudioSettings._load()` は、localStorage に保存値が**無いときだけ**既定値を使います。
- 保存値がある場合は `normalizeAudioSettings` で読みます。保存済みの BGM 30% / 80% / 50% はそのままで、書き換え（migration）もしません。
- 保存値に BGM 音量だけ欠けている古い形の場合は、その項目だけが 20% になります。
- 読んだだけでは保存しません（初回は何も書きません）。ボイスの初期値 100%・ON / OFF・key（`forestSchoolExpress.audioSettings.v1`）は不変です。
- QA：fresh storage で設定 20%・MAP BGM の gain 0.20。保存済みの 30% / 80% は再読み込み後もそのまま（保存値の文字列も同一）でした。

## 4. Snapshot Mode の再生ボタン

- Snapshot のペイン上部（↩・タイトルと同じ行の右端）に再生ボタンを 1 つ置きました。Journey Progress の再生ボタンと同じ pill の意匠です。
- 押すと Journey Progress の再生ボタン（`#dht-progress [data-act=replay]`）を押したのと同じになり、同じ `vehicles.play(0.2)` が走ります。再生の処理を複製していません。
- Snapshot の Today の数字も、吹き出しと同じ文字列で count-up します（120 km → 200 km を確認）。
- 歯車・吹き出し・左上の HUD は従来どおり非表示です。Snapshot のペインのほかの要素・レイアウト・カメラ・BGM は変えていません。

## 5. Snapshot Mode からの乗車 / 乗船

- `boarding.o.canBoard` から「Snapshot 中は乗れない」条件を外しただけです（`boarding.o.canBoard = _canBoardBase`）。クリック / タップの当たり判定・確認ダイアログ・乗車処理は、通常の MAP と同じ boarding.js をそのまま使います。
- Snapshot の投影のずらし（`setViewOffset`）は同じカメラの投影行列に入っています。そのため、車両の当たり判定は Snapshot の景観ペインでもずれません。
- 既存では、ダイアログを開いた時点で Snapshot が閉じていました。そこで、閉じる条件を「乗車開始（entering）以降」に変えました。
  - **いいえ**：Snapshot の MAP のまま。
  - **Esc**：boarding.js がダイアログを閉じて `preventDefault` するので、Snapshot の Esc 処理はそれを見て動きません。Snapshot のまま。
  - **はい**：通常どおり乗車 / 乗船します。Snapshot は既存どおり閉じ、BGM は Train / Ship へ切り替わります。
- QA：PC のクリック・SP のタップで Train「FOREST SCHOOL EXPRESS に乗車しますか？」と Ship「FOREST SCHOOL EXPRESS の船に乗船しますか？」のダイアログが出て、いいえ / Esc → Snapshot のまま、はい → 乗車 / 乗船になることを確認しました。

## 6. boarding balloon（乗車案内）

> **改訂（表示条件の修正）**：バルーンは Journey の終了通知ではなく、MAP の列車 / 船をクリック・タップすると乗れることを知らせる affordance です。条件を「動いた → 止まった」から、次の状態が続いたかどうかに改めました。

- **発火条件**：MAP 上で次の状態が実時間で 2 秒続いたら表示します。その日に Journey を再生したか、車両が実際に動いたかは条件に入れていません。
  - 今日の乗り物（Train / Ship）があり、その乗り物に乗れる（journey state）
  - 止まっている（`vehicles.playing` が false）
  - Snapshot Mode ではない
  - MAP にいて（乗車ダイアログ・車内ではない）、`canBoard`（クリックで乗れる）
- 状態が途切れたら 2 秒を数え直します。条件がそろった最初のフレームから数え始めます。
- 具体例（QA の実測）：
  - 当日 0 km・未再生で最初から止まっている → MAP が操作できるようになってから 2.01 秒（PC）/ 2.04 秒（SP）で表示
  - 移動中 → 出さない。止まる → 停止から 2.09〜2.27 秒で表示（ダイアログを開く前なら、再び動いて止まったときも 2.21 秒で再表示）
  - Snapshot Mode → 再生して止まっても出さない。Snapshot を終えて通常の MAP に戻ると 2.29 秒（PC）/ 2.25 秒（SP）で表示
  - 確認ダイアログを開いたあと → いいえで MAP に戻る・再生して止まる・Snapshot を終える・船内から戻る、のどれでも 4.5 秒待って出ないことを確認
- **「MAP 表示から 2 秒」の起点**：読み込みのあと、既存の最初のカメラ移動（`rig.animating`）の間は、車両をクリックしても乗れません（既存の `canBoard` が false）。乗れない車両に「クリックして乗車できます」は出さないため、2 秒はカメラ移動が終わって乗れるようになった時点から数えます。swiftshader の QA では、読み込み完了からカメラ移動の終わりまで約 6〜9 秒かかりました。
- **文言**：Train は「列車をクリックして乗車できます」/ touch「列車をタップして乗車できます」、Ship は「船をクリックして乗船できます」/ touch「船をタップして乗船できます」。PC / touch の判定は既存の `isTouchUI` です。
- **同じ状態では 1 つ**：DOM の要素は 1 つだけ（起動時に 1 回作成）。表示の切り替えと位置の更新だけで、毎フレームは作りません。QA で、表示中に数秒たっても要素 1 つ・表示 1 回のままであることを確認しました。
- **消去条件**（既存どおり）：
  - 車両が動き始めた（再生ボタン）
  - 乗車 / 乗船のダイアログを開いた
  - 乗車 / 乗船した・MAP を離れた
- **再表示しない条件**：一度でも確認ダイアログを開いた乗り物（列車 / 船ごと）には、そのページにいる間は二度と出しません。クリック / タップできると伝わったためです。
  - 「いいえ」/ Esc で MAP に戻っても、車内 / 船内から MAP に戻っても、再生して動いて止まっても、Snapshot を終えても出しません。
  - 保存はしません（localStorage 等は使いません）。再読み込みすると元に戻ります。
  - ダイアログを一度も開いていなければ、動き始めて消えたあと、また止まって 2 秒で 1 つ出します。
- 車両が画面外・カメラの後ろのときは隠すだけです（2 秒は数え直しません）。画面に戻れば同じ 1 つを出し直します。
- **位置**：車両の画面座標の近くに置きます。候補は下 → 上 → 右 → 左の順です。
  - 車両の点（±18 px）と、Journey Progress・Snapshot のペイン・左上の HUD・歯車に掛からない候補を選びます。
  - 画面の端から 8 px の内側に収めます。
  - 車両の方を指す小さな矢印を付けています。`pointer-events: none` なので、バルーンの下の車両もそのままクリック / タップできます。
  - 意匠は MAP の dark HUD（Journey Progress と同じ地色・amber の縁）です。
- QA：
  - 条件がそろってから表示までの実測は 2.01〜2.29 秒でした。swiftshader の描画は 1 フレーム約 0.8 秒なので、2 秒 + 1 フレーム以内です。
  - 画面内に収まり、Journey Progress と車両に重ならないことを、PC / SP・Train / Ship で確認しました。

## 7. Train の椅子の撤去箇所

- 列車 Dining & Lounge の大テーブルの**左舷側（+Z・カウンター側）の椅子 3 脚 `dining-p1`〜`dining-p3`** を撤去しました。位置は x = 15.95 / 17.0 / 18.05（12.35 / 13.4 / 14.45 + LOUNGE_BAY 3.6）、z = 2.95 です。
- `lounge.js` の椅子を置くループで、左舷の食卓の椅子だけを飛ばしています。形（革の座面・木の脚など）も当たり判定（`lounge:chair`）も作りません。
- 右舷の 3 脚・窓辺のアームチェア 4 脚・食卓・カウンター・その他の家具は位置も数も同じです。Ship は変更していません。
- 確認：
  - 単体テスト：左舷の 3 席の 0.3 m 以内に当たり判定も座面も無いこと。食卓の左舷側を z = 2.95 / 3.2 で一直線に通れること（通路の幅 1.0 m 超）。入口から最後部（丸テーブルの奥）まで歩けること。
  - Browser QA：車内の当たり判定の椅子は右舷の 3 脚だけでした。入口の左舷側から前進キーだけで食卓の横を通り、x 21.08（食卓の後ろのラウンジ）まで z = 3.0 のまま押し戻されずに歩けました（`pc_train_port_aisle_*.png`・`pc_port_aisle_view_from_rear.png`）。

## 8. Rabbit / Dog の新旧の食事位置（列車 Dining & Lounge）

| | 旧 | 新 |
|---|---|---|
| M（Rabbit） | 左舷の食卓の椅子 `dining-p2`：x 17.0, z 2.95, 座面 0.52, 正面 -Z（食卓の方） | **窓辺のアームチェアの先頭側 `lounge-1`**：x 20.75, z 0.85, 座面 0.49, 正面 +X（小卓を挟んで Y の方） |
| M の料理（meal slot） | 食卓の左舷の皿の上 `dining-p2`（17.0, 0.777, 2.28） | 窓辺の小卓の先頭側 `lounge-1`（21.42, 0.55, 0.99） |
| Y（Dog） | 窓辺のアームチェアの後尾側 `lounge-2`：x 22.35, z 0.85 | **変更なし** |

- M と Y は小卓を挟んだ別々のアームチェアに座ります（席の間は 1.6 m で、重なりません）。どちらも食事の時間帯（M 7:00 / 11:00 / 17:00、Y 6:00 / 13:00 / 19:00）は重ならないので、同じ時刻に 2 人で同じ小卓を使うこともありません。
- `lounge-1` は他の住人が使っていない席です。全分の placement の検証（Phase 4A の validator）も通ります。
- schedule・セリフ・料理の種類は変更していません。Ship の M（`table1-p2`）・Y（`table1-s1`）も変更していません。
- QA：07:00 に M が `lounge-1`（料理も `lounge-1`）、06:00 に Y が `lounge-2` にいることを PC / SP で確認しました（`pc_lounge_armchairs_0700.png` / `_0600.png`）。

## 9. Regression（指示の範囲）

- Journey の距離計算：Snapshot の再生で 120 → 200 km（`rawDistance` 200）。Journey State / resolver / route の md5 テストも不変です。
- Snapshot の Journey Progress：既存の Snapshot のテスト（値・レイアウト・md5）はすべて green です。
- 通常の乗車：MAP で車両をクリック → ダイアログ → 乗車 / 乗船を確認しました。
- Audio / Voice：BGM が 20% で鳴ること、ボイス 1 件の再生とダッキングを確認しました（smoke）。
- 車内の移動：左舷の通路の歩行を確認しました。
- M 以外の住人の placement：Phase A の席のテスト（M の行以外は不変）・validator が green です。

## 10. Scope 外で見つけた事項（修正していません）

1. **大テーブルの左舷側の食器 3 組**（白い皿とカップ）は、指示どおり「椅子以外は動かさない」ためそのまま残っています。椅子の無い側に食器だけがある状態です。
2. ~~Snapshot Mode でも乗車案内のバルーンが出ます~~ → 表示条件の修正で、Snapshot Mode では出さないようにしました（終了して通常の MAP に戻ってから 2 秒で出ます）。
3. 乗車案内は、車両が画面の端にあるとき（スマートフォンで車両が左寄りのときなど）、画面内に収めるため車両から少し離れた位置に出ることがあります。
4. 前の Phase までに記録した事項は引き続き未対応です。
   - タブが非表示の間も BGM が流れる
   - スマートフォンの会話中に歯車と吹き出しの角が重なる
   - タッチの操作ボタンが会話中に「次へ」と表示される
