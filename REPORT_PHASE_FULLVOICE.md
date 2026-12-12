# REPORT — Full Voice（フルボイス）+ 音声 / BGM 設定 UI

baseline：Snapshot Mode（`npm test` 297 件）。今回の Scope は「フルボイス機能 + 設定 UI」だけです。
既存のセリフ本文・住人スケジュール・部屋・座標・歩行・3D モデル・カメラ・Journey・季節装飾・MAP・scenery・meal props・blink・room lock・snapshot mode は変更していません。

## 1. 結果の要約

| 項目 | 結果 |
|---|---|
| baseline テスト件数 | **297**（pass 297 / fail 0） |
| final テスト件数 | **343**（pass 343 / fail 0） |
| 新規テスト件数 | **46**（`fullvoice_manifest` 11・`fullvoice_runtime` 31・`fullvoice_scope` 4） |
| 既存アサーションの削除・緩和 | なし（期待値は 1 つも変えていない。§8） |
| 99 音声の検証 | voiceId 99・重複 0・欠け 0・ファイル 99/99 存在・sha256 99/99 一致・全 99 本が schedule / 出発前 / 元日から到達可能 |
| Browser QA（PC 1440×900・SP 390×844） | **164 / 164 pass**（fail 0） |
| Regression QA（before / after の state 比較） | **13 / 13 シナリオで同一**（差分 0・runtime error 0） |
| production の既存ファイル変更 | 3 ファイル（`index.html`・`js/main.js`・`js/interior/train.js`）。どれも【Voice】の行の**追加だけ** |

## 2. 音声アーキテクチャ（短い説明）

```
index.html ──（歯車・モーダルの markup）
main.js ── initAudioSystem() ─┬─ AudioSettings（localStorage・即時保存）
                              ├─ VoiceCatalog（audio/voice_manifest.json → voiceId 解決）
                              ├─ VoicePlayer（会話チャンネル 1 本・preload・キャッシュ・待機中の取り消し）── WebAudioBackend
                              ├─ BgmController（音源なし。scene・ダッキング・フェードの状態管理）
                              └─ visibilitychange（タブ非表示 → 停止）
         boarding.board / leave を包む → onSceneChange('map' | 'train' | 'ship')
train.js（Ship も継承） ── TalkVoice（talkvoice.js）：onTalkOpen / onRepeatKey / onTalkClose / tick
AudioSettingsUI（settingsui.js）：歯車 → モーダル・ゲーム操作の遮断
```

- **紐付け**：`VoiceCatalog.resolve(state)` は住人の今の schedule state の `vehicle・startMinutes・endMinutes・location` を manifest の `usages` と照合するだけ。出発前は `journeyOverride === PRELAUNCH_READY`、元日は `calendarOverride === NEW_YEAR_DAY` で場面を判定します。表示テキストと音声ファイル名の文字列比較はしていません（テストで静的にも確認）。
- **再生**：Web Audio（`AudioBufferSourceNode → GainNode`）。iOS Safari でも再生中に音量を変えられるよう HTMLAudioElement は使っていません。AudioContext は乗車後の最初の preload で 1 つ作り、E / タップ（ユーザー操作）の中で `resume()` します。
- **会話チャンネル**：`VoicePlayer` はページに 1 つで、列車と船で共有します。`play()` は必ず今の音声を止めてから始めるので、同時に鳴る会話音声は常に 1 本です（QA でも最大同時再生数 1）。
- **train.js のフック（8 行）**：import / build で `attachTalkVoice` / `_primaryAction` の先頭（同じ住人への E）/ `_openTalk` の最後（再生開始）/ `_closeTalk`（ユーザーが閉じたら停止）/ `_placeResident` の前後 2 行（置き直しで吹き出しが閉じてもボイスは止めない）/ `update` の `tick()`。判断はすべて `talkvoice.js` 側です。

## 3. 再生の規則

| 操作・状況 | 動き |
|---|---|
| E（タッチは右下の操作ボタン）で話しかける | テキストを即全文表示し、同時に今の state の voiceId を再生します。自動発話はしません |
| 再生中・読み込み待ちに同じ住人へ E | 無視します（二重再生・頭出し・停止・吹き出しを閉じる、のどれもしません） |
| 再生終了後に同じ住人へ E（吹き出し表示中） | 最初から再生します（吹き出しは開いたまま） |
| 別の住人へ話しかける | 今の音声を即停止し、新しい住人の音声を再生します |
| ボイス終了 | 吹き出しは閉じません（既存どおりユーザーが閉じるまで） |
| ボイス OFF | テキスト会話は通常どおりで、音声・preload・ダッキングはしません。E は既存の動き（次へ → 閉じる） |
| 音声の読み込み失敗（404・decode 失敗・manifest に無い区間） | テキストは通常どおり表示します。例外もユーザー向け表示も出さず、`console.warn` だけ残します。その会話の E は既存の動きに戻ります |

> **既存の E の動きとの関係（今回のフックで変わる点）**：既存では、吹き出しを開いたまま E / Enter / Space / 右下ボタンを押すと「次へ」（セリフは 1 行なので閉じる）でした。仕様 §3（再生中の E は無視・再生後の E は再再生・吹き出し表示中でも可）を満たすため、**ボイス ON で音声がある会話に限り**、これらは「無視 / 最初から再生」になります。閉じる操作は **Esc・吹き出しのクリック / タップ・Warp・MAPへ戻る**です（タッチの「タップで次へ」は吹き出しのタップなので従来どおり閉じます）。ボイス OFF・音声なし・読み込み失敗のときは既存どおりです。吹き出しの案内文（「E / Enter で次へ　Esc で閉じる」）はセリフ・UI 文言の変更になるため変えていません（§10 の確認事項）。

## 4. audio stop 条件

**即停止する条件**（読み込み待ちの要求も同じ条件で取り消します。後から鳴ることはありません）

| 条件 | 検出箇所 | 停止理由（`session.reason`） |
|---|---|---|
| MAP へ戻る / Train・Ship の切替（MAP 経由）/ journey の変化で降車 | `boarding.leave` を包む → `onSceneChange` | `scene:map` |
| 別の部屋へ移動（Warp） | `jumpTo` → `_closeTalk` | `talk-closed` |
| 会話吹き出しを閉じる・Esc | `_closeTalk` | `talk-closed` |
| ユーザーが会話可能距離の外へ | `tick`（`_nearestTarget` と同じ `d < radius`） | `player-out-of-range` |
| 相手が移動して会話可能距離の外へ | `tick` | `partner-out-of-range` |
| 相手が別の部屋へ移動・居なくなる | `tick`（`roomId` の比較。船室のバルコニーは同じ船室） | `partner-room` / `partner-gone` |
| プレイヤーが部屋を出る | `tick` | `player-room` |
| ブラウザタブが非表示（再表示しても再開しません） | `visibilitychange` | `tab-hidden` |
| ボイス設定を OFF（ON に戻しても途中から再生しません。次の E から） | 設定の購読 | `voice-off` |
| 別の住人へ話しかける | `play()` | `replaced` |

**停止しない条件**：時間帯の境界・schedule のセリフの変化・debug の日付 / 時刻変更・通常 / 出発前 / 元日の切替・歩行 ↔ 停止・blink・表情・座る / 立つ・食事ポーズ・会話中の sleeping 移行・設定モーダルを開く・BGM 設定の変更。
既存の `_placeResident` は、同じ部屋への置き直し（mode 変更による強制の置き直しなど）でも吹き出しを閉じます。この挙動は変えていません。ただしこのときボイスは止めず、部屋・距離の条件を `tick` で判定します。同じ住人が同じ部屋の会話可能距離内にいる限り、再生開始時点の会話は最後まで流れます。

## 5. preload 方式

- 起動時に読むのは `audio/voice_manifest.json`（78 KB、gzip 12 KB）だけで、MP3 は読みません。
- 室内では、**今いる部屋の住人全員の「今の時間帯の音声」だけ**を `Promise.all` で並列に読み込みます。部屋・分・journey mode・置き直しの回数が変わったときだけ計算し直します（毎フレームは文字列の比較 1 回だけ）。sleeping の住人と別の部屋の住人は読みません。ボイス OFF の間は読みません。
- 読み込んだ AudioBuffer は、そのページにいる間キャッシュします（部屋を離れても破棄しません。リロードで消えます）。読み込み中の Promise も共有するので、同じ音声を二重に取りには行きません。
- preload が間に合わない場合は、テキストを即表示し、読み込みが終わってから自動で再生します。待っている間に会話条件を失ったら、その要求は token で無効にします。
- QA の実測：起動から乗車（列車 Dining & Lounge 12:10）までに読んだ MP3 は **3 本**（リンさん・C・S）。PC の QA の全行程を通しても **14 本**（SP 13 本）（99 本の一括読み込みはしません）。

## 6. 設定 UI と localStorage

- 歯車：左下（`bottom: max(16px, safe-area) + 152px; left: max(16px, safe-area)`）にあり、MAP・Train・Ship で同じ位置です（QA：PC は (16, 692)、SP 縦は (16, 632)、SP 横は (16, 178) で 3 画面とも一致）。記号（SVG）だけで、`aria-label="設定"` を付けています。
  - 右上は使っていません。Journey Progress の吹き出しが退避する場所（右上）であり、乗り物を追って動く吹き出しとも重なりやすいためです。左下は、タッチ端末の仮想スティック（136px）と MAP の CONTROLS の 1 段上にあたり、CONTROLS を開いても重なりません（QA で確認）。
- モーダル：中央表示・背景を少し暗くします。PC / SP どちらでも画面内に収まります（QA で確認）。閉じ方は ×・外側クリック・Esc の 3 つです。開いている間は keydown を window の capture 段階で止め、開いた瞬間に `blur` を送って押しっぱなしのキーやスティックを離します。これでキャラ移動・カメラ・E・ショートカットが止まります。3D の描画・再生中のボイス・（将来の）BGM は止めません。
- 項目：BGM / キャラクターボイスの ON/OFF トグル（`role="switch"`）と音量スライダー（0〜100%、現在値を % 表示）。OFF の側のスライダーはグレーアウトし、`disabled` にします。
- 初期値：BGM ON / 50%・ボイス ON / 100%。
- **localStorage key：`forestSchoolExpress.audioSettings.v1`**（値は `{ bgmEnabled, bgmVolume, voiceEnabled, voiceVolume }`）。変更はその場で反映・保存し、保存・適用ボタンはありません。壊れた値や範囲外の値は初期値に戻すか丸めます。保存できない環境でも例外は出しません。
- リロード後は MAP から始まります。復元するのは音声設定だけで、会話・吹き出し・ボイスは復元しません。

## 7. BGM（今回は音源なし）

`BgmController`（`js/audio/bgm.js`）は状態管理だけです。`BGM_TRACKS = { map: null, train: null, ship: null }` に URL を入れれば鳴るように作ってあります。音源を入れた場合の動きは単体テストで fake backend を使って確かめました。

- 画面遷移：ボイス即停止 → ダッキング解除 → 今の BGM をフェードアウト（0.8 秒）→ 終わってから遷移先をフェードイン（0.8 秒）。即時切替・クロスフェードはしません
- ダッキング：ボイスが鳴っている間は「設定音量 × 30%」（50% なら 15%）へ 0.4 秒で下げ、終わったら 0.4 秒で戻します。ボイス OFF のときはダッキングしません
- BGM OFF（ダッキング中でも）：即停止します。ボイスはそのまま続き、ボイス終了後も BGM は戻りません。BGM の音量変更は再生中の BGM に即時反映します（ダッキング中は × 30% のまま）

## 8. 既存ファイルを変更した理由一覧

| ファイル | 変更 | 理由 |
|---|---|---|
| `index.html` | `<link rel="stylesheet" href="./css/audio.css">` 1 行 + 歯車とモーダルの markup 1 block（【Voice:begin】〜【Voice:end】） | 歯車とモーダルは MAP・Train・Ship の全画面に常に要るため。既存の要素には触れていません |
| `js/main.js` | import 3 行 + 1 block | 音声システムの初期化・manifest の読み込み・設定 UI の生成・`boarding.board / leave` を包んで画面遷移を知らせる・`DHT.audio` / `DHT.audioUI`（QA 用）。`boarding.js` 自体は変更していません |
| `js/interior/train.js` | 8 行 | 会話の開始・終了・E・置き直し・毎フレームのフック（§2）。Ship（`ship.js`）は継承するので変更なし |
| `tests/*.test.mjs` 7 ファイル | md5 の確認の前に `revertVoice()` を通す・新規 `js/audio/*` をファイル一覧から除外 | 既存の「前の Phase と同一（md5）」テストを、期待値を変えずに通すため（Snapshot Mode の `revertSnapshot` と同じ方式）。変更した行には【Voice】のコメントを付けています |

`tests/fullvoice_scope.test.mjs` では次を確かめています。

- 3 ファイルとも【Voice】の行を戻すと baseline と md5 で完全に同一であること
- production 全体（js・css・data・models・index.html・package.json の 354 ファイル）も、新規ファイルを除いて baseline と同一であること

## 9. 99 音声の検証結果

`tests/fullvoice_manifest.test.mjs` と `validation.json` で確認しました。

- voiceId は 99 個で、重複・欠けはありません。`audio/voice/` の MP3 は manifest にあるものとちょうど一致し、99/99 本とも sha256 が manifest と一致します（バイト列は添付のまま）。
- 内訳は通常 81・出発前 9・元日 9 です。9 人それぞれに prelaunch と newyear が 1 本ずつあります。
- 列車・船の schedule の全分 × 9 人を調べました。セリフのある state（158 区間）はすべて 1 つの voiceId に解決し、未解決は 0 です。sleeping（57 区間）は音声なしです。99 本すべてがどこかの場面から使われます。
  - 列車と船で共用する音声（例：`01_rin_normal_01`）と、乗り物ごとに別の音声（例：C 11:00 列車 Corridor `02_monkey_normal_04` / 船 10:00 Aft Observation Deck `02_monkey_normal_09`）の両方を確認しています。
- 監査（実行時には使いません）：manifest の `display_dialogue` は schedule のセリフと一致します。例外は既知の誤字 1 件だけです（船 H 21:00–22:00「**散散歩**から戻りました…」）。音声は列車と同じ 1 本に解決します。**誤字は指示どおり今回は修正していません。**

## 10. Browser QA

`tests/qa_fullvoice_browser.py`（PC 1440×900 / SP 390×844・touch・DPR 2）。結果：**164 / 164 pass**（fail 0）

| part | PC | SP | 主な確認項目 |
|---|---|---|---|
| ui | 26/26 | 26/26 | 歯車の位置（MAP / Train / Ship で同じ）・押せる・文字なし / aria-label・モーダルが画面内・初期値・トグル・slider（マウス / タップ / 矢印キー）・% 表示・OFF で disabled とグレー・× / 外側 / Esc で閉じる・モーダル中は MAP / 車内の操作（1 / 2 / H / L / W / E / V）が効かない・3D 描画は継続・reload で localStorage から復元・reload 後は MAP から開始し会話は復元しない |
| voice | 43/43 | 43/43 | preload（Lounge の 3 本だけ・並列）・E で即全文表示と同時に再生（SP はタップ）・AudioContext running・再生中の E ×3 を無視・終了後の E で再再生・モーダル中もボイス継続・音量の即時反映・ボイス OFF で即停止とダッキング解除・ON に戻しても再開しない・OFF 中はテキストだけ・別キャラ切替（同時 1 本）・Esc / 吹き出しのタップで停止・ユーザーの距離外 / 相手の距離外 / 相手が別部屋 / tab hidden / Warp / MAPへ戻る で停止・時刻境界と sleep 移行と debug の日付変更では継続・Ship・PRELAUNCH・元日・同時再生は最大 1 本・読んだ MP3 は PC 14 本 / SP 13 本 |
| fail | 13/13 | 13/13 | 意図的な 404 でもテキストは表示・warn だけ・toast なし・E は既存の動き・読み込み待ちの間は pending で、E は無視・読み込み完了後に自動再生・読み込み待ちで閉じたら取り消し（後から鳴らない） |

- runtime error 0・unhandled rejection 0・NaN / Infinity 0・404 音声 0（ui / voice part）。fail part の 404 は、fallback 確認のために意図的に返した 1 本だけです。
- 除外したもの：この環境から到達できない外部 API（GSS・DOHENTAI ランキング）の `ERR_TUNNEL_CONNECTION_FAILED` は、既存の QA と同じく除外しました。swiftshader の GPU 警告も除外しています。fail part では、意図的に 404 を返した MP3 についてブラウザ自身が出すネットワークログ（`Failed to load resource`）も除外しています。アプリのコードから出たものではないためです。件数は記録しています。
- QA 用の計測補助：swiftshader（ソフトウェア描画）だとスクリーンショット 1 枚に約 10 秒かかり、5 秒前後の音声は「再生中」の確認前に終わってしまいます。そこで voice part に限り、デコード済み音声の後ろに無音を足して 120 秒にしました。production のコードや読み込み・URL・404 の数え方は変えていません。音声の長さが実時間どおりに流れることは別途確認済みです（5.12 秒の音声が 5.2〜5.5 秒で ended）。

## 11. Regression QA

`tests/qa_fullvoice_regression.py`：baseline（Snapshot Mode）と after に同じ URL・同じ操作を行い、state の JSON を比較しました。**13 / 13 シナリオで差分 0** です。

| シナリオ | 確認した state |
|---|---|
| PRELAUNCH_EMPTY / PRELAUNCH_READY / TRAIN_JOURNEY（12:10・02:30 の Lock・11:05 の歩行）/ New Year / SHIP_JOURNEY（12:10・21:30）/ JOURNEY_COMPLETE / 季節（2027-12-20）/ SP 3 シナリオ | journey 状態・MAP（mode・カメラ・Ship ボタン・電光掲示）・住人の location / zone / sleeping / 会話の有無・movement・Room Lock（扉・メニュー）・sleep の見た目（Zzz・閉じた目）・meal props・seasonal decor・snapshot mode・scenery（sceneId・流れ）・camera・touch UI（スティック・操作ボタン） |

## 12. performance 影響

- 描画：draw call は乗車中の Dining & Lounge で before 95 / after 95 と変わりません。frame 時間（swiftshader の中央値）は before 798〜812 ms / after 819〜820 ms で、同じ環境での測定のばらつきの範囲です。
- 毎フレームの追加：`TalkVoice.tick()` は 1 回 約 0.0004 ms（2000 回の平均）です。行うのは距離・部屋の比較と preload の鍵の文字列比較だけです。
- 通信：起動時は manifest 78 KB（gzip 12 KB）と JS 8 本（約 55 KB、CSS を含む）です。MP3 は 1 本 34〜194 KB で、部屋に入ったときにその部屋の分（列車 Lounge の昼なら 3 本・約 0.3 MB）だけ読みます。
- メモリ：デコード済みの AudioBuffer は 1 本 数百 KB〜約 1 MB（44.1 kHz）。読んだ分だけで、最大でも 99 本です。

## 13. Scope 外で見つけたこと・確認事項（修正していません）

1. **船 H 21:00–22:00 の誤字「散散歩」**（既知・ご指示どおり修正なし）。
2. **吹き出しの案内文**：「E / Enter で次へ　Esc で閉じる」。ボイス ON で音声がある会話では、E / Enter は「無視 / 最初から再生」になり、閉じるのは Esc・クリックです（§3）。文言を変えるかどうかはご判断ください。
3. **Snapshot Mode**：歯車は「常時表示」の指示どおり Snapshot Mode の景観ペイン（左下）にも出ます。SNS 用のスクリーンショットに写り込みます。Snapshot 中だけ隠すかどうかはご判断ください。
4. Journey Progress の吹き出しは乗り物を追って動くため、乗り物が画面の左下に来ると歯車と重なることがあります（歯車が前面）。位置計算（`progress.js`）は Scope 外なので変えていません。
5. 乗車直後に 7 秒だけ出るタッチの操作ガイドとは重なりません（左下に移したため）。

## 14. 成果物

- production ZIP（`audio/` の MP3 99 本と manifest を含む）
- `changed_files_fullvoice.txt`
- `REPORT_PHASE_FULLVOICE.md`（この文書）
- `validation.json`（`node tools/build_fullvoice_validation.mjs --browser … --regression … --tests …`）
- QA artifacts ZIP（Browser QA・Regression QA の結果 JSON・スクリーンショット・実行ログ・performance）
- 新規 / 更新テスト（§1・§8）

---

## 15. 追加修正（2 点）

### 15.1 会話吹き出しの案内文
- `index.html` の会話吹き出しの案内（`<small>` 1 行）を書き換えました。

  | 端末 | 修正前 | 修正後 |
  |---|---|---|
  | PC | E / Enter で次へ　Esc で閉じる | **Esc / クリックで閉じる** |
  | タッチ | タップで次へ | **タップで閉じる** |

- PC 用とタッチ用の span・class・大きさ・位置は既存のままです。どちらも 1 行で吹き出しの中に収まります（QA で確認）。E / Enter は「次へ」「閉じる」として案内しません。
- 既存の行を書き換えたのはこの 1 行だけです。`tests/fixtures/voice/revert.mjs` の `VOICE_REPLACEMENTS` で baseline の文言に戻せるので、既存の md5 テストは期待値を変えずに通ります。
- 案内文は実際の動きと一致しています。Esc は `_closeTalk`、吹き出しのクリック / タップは `_advanceTalk` で、セリフは 1 行なので閉じます。ボイス ON の E は `onRepeatKey`（無視 / 最初から再生）です。ボイス OFF のときの E は既存どおり閉じますが、案内には書いていません。

### 15.2 Snapshot Mode の間だけ歯車を隠す
- `css/audio.css` に 1 規則を足しました：`body.is-snapshot .audio-gear { visibility: hidden; pointer-events: none; }`
- `body.is-snapshot` は Snapshot Mode 本体（`progress.js`）が付け外ししている既存のクラスで、Snapshot Mode が他の HUD を隠すのと同じ方法です。
- JS・Snapshot Mode 本体・設定値・audio state は変えていません。隠し方は visibility なので、歯車の位置は動きません。↩ でも Esc でも、Snapshot Mode を抜けると元の位置に戻ります。

### 15.3 テストと QA
- `npm test`：**348 件**（pass 348 / fail 0）。新規は `tests/fullvoice_fixes.test.mjs` の 5 件です。
- Browser QA：`tests/qa_fullvoice_browser.py` に `fix` part を足し、`fix,ui,voice,fail` を PC / SP で実行しました。結果は **208 / 208 pass**（fix PC 22/22・SP 22/22 / ui PC 26/26・SP 26/26 / voice PC 43/43・SP 43/43 / fail PC 13/13・SP 13/13）。runtime error 0・unhandled rejection 0・NaN / Infinity 0・音声 404 0（fail part で意図的に返した 1 本を除く）。
- Regression QA（baseline の Snapshot Mode との比較）：**13 / 13 シナリオで同一**（Snapshot Mode の layout・値も含む）。

### 15.4 Scope 外で見つけたこと（修正していません）
1. **スマートフォン縦で、会話中の吹き出しの左下と歯車が重なります。** タッチ端末の会話吹き出しは仮想スティックの上に出るため、左下の歯車（前面）が吹き出しの左下の角に乗ります。セリフの本文にはかかっていません（QA のスクリーンショット `sp_fix_train_talk_hint.png`）。対応するなら、会話中（`.room-hud__talk.is-on`）だけ歯車を吹き出しの上へずらすか、歯車の z-index を吹き出しより下げる、のどちらかになりそうです。
2. **タッチ端末の右下の操作ボタン**は、会話中に「**次へ**」と表示されます（`train.js` の `touch.setAction(this.talk ? '次へ' : …)`）。ボイス ON で音声がある会話では、このボタンは E と同じく「無視 / 最初から再生」で、閉じません。吹き出しの案内文と同じ食い違いです。
