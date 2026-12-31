# DHT EXPRESS — 広域3Dステージ（プロトタイプ）

> **年末の限定イベント（2026-12-20）**：12/24 から列車に 9 人が登場（出発前のセリフ）。12/25 クリスマス・12/31 12:00〜21:00 大晦日・21:00〜24:00 除夜の鐘は限定会話・配置・料理（ケーキ・年越しそば）と音声 27 本。翌日 00:00（JST）以降は SPECIAL DIALOGUES で再生できる（詳細は [docs/reports/REPORT_PHASE_YEAREND.md](docs/reports/REPORT_PHASE_YEAREND.md)）。

> **リファクタ・減量（2026-12-20）**：音声は人物ごとのフォルダ `audio/voice/<人物>/`（Rin・C・S・H・Y・A・D・Sy・M）に統一（どの音声がどのファイルかは `audio/voice_manifest.json` の `file`）。音声の台帳は `data/voice/`（旧 `data/voice_v5/`）。各フェーズの報告書は `docs/reports/`、変更ファイル一覧は `docs/changed_files/`、検証 JSON は `docs/`。使っていない旧版のキャラ GLB 3 つ・DEMURE BREAKER の元画像 5 つは同梱をやめた（詳細は [docs/reports/REPORT_PHASE_SLIM.md](docs/reports/REPORT_PHASE_SLIM.md)）。

> **【Omiya】大宮始発（最新）**：FOREST SCHOOL EXPRESS は**大宮駅 0 km**から出発します（東北新幹線 大宮 → 上野 → 東京 31.3 km。東京駅で東海道新幹線へ直通する設定）。東京以西の駅・区間・航路は変更していませんが、すべての累積 km は +31.3 km になりました（鹿児島中央 = 鹿児島新港 1357.2 km、那覇 2092.2 km。旅程状態は列車 d ≤ 1357、船 1358〜2092、完了 2093〜）。このファイルの以下の節は東京起点の時期に書いたもので、数値（1325.9 / 2060.9 など）は当時のままです。最新の値は [REPORT_PHASE_OMIYA_CITY.md](docs/reports/REPORT_PHASE_OMIYA_CITY.md) を参照してください。
> **【City】4 大都市圏の都市景観**：東京・大阪・名古屋・福岡に、鉄道網（N02）・主要駅・地区名・道路（© OpenStreetMap contributors）・公園・地区ごとの建物を追加しました（`js/urban.js`・`data/urban/`）。出典とライセンスは [docs/GEODATA_SOURCES_OMIYA_CITY.md](docs/GEODATA_SOURCES_OMIYA_CITY.md) にまとめています。

> **現在の正式 baseline（Phase 4D）**：車内の住人の schedule・Room Lock・配置・7 匹の歩行（C/S/H/Y/A/Sy/M）の正式仕様は **[docs/PHASE4C_BASELINE.md](docs/PHASE4C_BASELINE.md)** にまとめてあります（挙動は Phase 4C のまま凍結）。
> テストは repo のルートで `npm test`（依存なし）。QA の画像・ログは baseline に含めず、`phase4d-qa-artifacts.zip` に分けています。

> **Phase 4F-1（Journey State Control）**：GSS の `today`（日付）と累積 km で、旅程を 5 つの状態に切り替えます（判定は `js/journeystate.js` の `getJourneyState` だけ。詳細は [REPORT_PHASE4F1_JOURNEY_STATE.md](docs/reports/REPORT_PHASE4F1_JOURNEY_STATE.md)）。
> | 状態 | 条件（日付を距離より優先） | 列車 | 船 |
> |---|---|---|---|
> | `PRELAUNCH_EMPTY` | t < 2026-12-26（日付不明もここ） | 0 km・無人・景色静止 | なし（ボタン非表示） |
> | `PRELAUNCH_READY` | 2026-12-26 ≤ t < 2027-01-01 | 0 km・9 人が自分の部屋で出発待ち（awake・Lock なし・固定セリフ）・景色静止 | なし |
> | `TRAIN_JOURNEY` | t ≥ 2027-01-01 かつ d ≤ 1325 | Phase 4E のまま | なし |
> | `SHIP_JOURNEY` | 1326 ≤ d ≤ 2061 | 無人・1325 km で静止 | Phase 4E のまま（景色は進む） |
> | `JOURNEY_COMPLETE` | d ≥ 2062 | 無人・1325 km で静止 | schedule は継続・景色は 2062 km で静止 |
>
> **Phase 4F-3（Branding Cleanup & Test Consolidation・機能変更なし）**：MAP の東京 0 km 経路ラベルを `FOREST SCHOOL EXPRESS 0 km`（2 行目 `東京 START`）に変更（`js/journey.js` の文字列 1 か所だけ）。`<title>`・内部 id（`dht-start`・`DHT.debug`・TSV ファイル名・package name）と過去の REPORT は変更していません。Phase 4E の original unit test 16 件（`tests/sleepvisual.test.mjs`）を統合し、補助 test（`tests/sleepvisual_phase4f3.test.mjs`・`tests/branding_phase4f3.test.mjs`）を追加。`npm test` = **128 件**（詳細は [REPORT_PHASE4F3_BASELINE_CONSOLIDATION.md](docs/reports/REPORT_PHASE4F3_BASELINE_CONSOLIDATION.md)）。

> **Phase 4F-3.1（Final Polish・機能変更なし）**：東京 0 km ラベルを地点の左へ寄せ、Journey Progress の吹き出しの点と重ならないようにしました（`css/style.css` の `.label--route-start` と `js/journey.js` の `wExtra` だけ。文字・文字サイズ・吹き出しは同じ）。ブラウザ title を `FOREST SCHOOL EXPRESS — Stage` に変更。CAMERA の `DHT ROUTE 全体` は維持。`npm test` = **131 件**（詳細は [REPORT_PHASE4F3_1_FINAL_POLISH.md](docs/reports/REPORT_PHASE4F3_1_FINAL_POLISH.md)）。

> **Phase 4F-4（Kyoto River Fidelity Patch・機能変更なし）**：京都周辺に **鴨川・桂川・宇治川・木津川・大堰川の 5 河川だけ**を追加しました（流路：国土数値情報（河川）W05、`tools/kyoto_rivers/`）。既存の河川の仕組み（`data/water.json` のリボン・1km 地形の河床の掘り下げ・ラベル）をそのまま使い、JS / CSS / HTML は無変更。淀川は三川合流より上流（琵琶湖から山科を通っていた誤った経路）を外して宇治川に置き換え、旧経路の谷を埋め戻しました（大阪側の点は不変）。`npm test` = **142 件**（詳細は [REPORT_PHASE4F4_KYOTO_RIVERS.md](docs/reports/REPORT_PHASE4F4_KYOTO_RIVERS.md)）。
>
> 出典：国土数値情報（河川データ）（国土交通省）（https://nlftp.mlit.go.jp/ksj/）を加工して作成
>
> 出典：国土数値情報（行政区域データ）（国土交通省）（https://nlftp.mlit.go.jp/ksj/）を加工して作成（Phase 4F-8 の詳細地形パッチ 4 地域の海岸線。2020-01-01 版 N03 を GeoJSON 化したミラー github.com/niiyz/JapanCityGeoJson から取得）

> **Phase 4F-5（Blink Correctness Patch・A / Y / リンさんだけ）**：起きているときの瞬きを修正しました。A（猫）は GLB の既定の顔が閉じた目だったため、歩行中に目が閉じたままになっていた問題を runtime で補正（`openEyesAtLoad` + `EyeRestGuard`）。Y（犬）・リンさんは瞬きの clip が無いため、既存の blink morph を動かす軽い `ProceduralBlink`（2.5〜6.5 s のランダム間隔）を追加。sleeping 中は Sleep Polish の閉じた目が最優先。他の 6 人・GLB・Walk・schedule は変更なし（`js/interior/blinkcontroller.js`・`js/interior/characters.js`）。`npm test` = **159 件**（詳細は [REPORT_PHASE4F5_BLINK_CORRECTNESS.md](docs/reports/REPORT_PHASE4F5_BLINK_CORRECTNESS.md)）。

> **Phase 4F-6（New Year's Day Special Mode・2027-01-01 だけ）**：2027-01-01 の TRAIN_JOURNEY だけ、9 人全員が列車の自分の部屋（Room1 リンさん / Room2 C・S・H・Y / Room3 A・D・Sy・M）で起きて過ごし、歩かず・寝ず・部屋を施錠せず、元日・旅立ち専用のセリフ（1 人 1 つ）を話します。Journey State とは分離した calendar override（`js/calendarmode.js` の `NEW_YEAR_DAY`）で、距離・景色・Ship button は変更なし。2027-01-02 からは通常 schedule。確認は `?date=2027-01-01` または `DHT.debug.setJourney({ date: '2027-01-01' })`。`npm test` = **174 件**（詳細は [REPORT_PHASE4F6_NEW_YEAR_DAY.md](docs/reports/REPORT_PHASE4F6_NEW_YEAR_DAY.md)）。

> **Phase 4F-7（Meal Props）**：列車・船の Dining & Lounge / View Room / Aft Observation Deck で、食事中の住人の前に料理を出します（breakfast / lunch / dinner の汎用 3 種、C の View Room のバナナ、リンさんが C・S にすすめられる赤い煙の料理、H にすすめられる緑の煙の料理）。食事かどうか・どの料理かは `js/mealprops.js` の meal type resolver（schedule の備考を照合する規則表 1 つ）で決め、料理は住人の手ではなく座席ごとの固定 meal slot に置きます（`js/interior/mealvisual.js`）。PRELAUNCH・元日（2027-01-01）・私室では出しません。collider・会話対象なし、GLB 追加なし。`npm test` = **187 件**（詳細は [REPORT_PHASE4F7_MEAL_PROPS.md](docs/reports/REPORT_PHASE4F7_MEAL_PROPS.md)）。

> **Phase 4F-8（Regional Map Fidelity Patch・4 地域だけ）**：v10 / v17 と同じ詳細地形パッチ方式（`data/terrain/detail/`）で、**川崎・横浜・横須賀・三浦半島 / 静岡市 清水区・駿河区 / 名古屋市南部・名古屋港 / 沖縄本島南部** の 4 つを追加しました。海岸線は国土数値情報 行政区域 N03（2020）、標高は既存の 1 km 地形（Copernicus DEM）。全国の地形・既存 11 パッチ・河川・ランドマーク・ルートは変更なし。`js/terrain.js` は切り抜き枠 12 → 16 と、新規パッチの色を 1 km タイルにそろえる処理（manifest の `colorJitter: '1km-lattice'` で opt-in）だけ。再生成は `python3 -I tools/terrain_detail/build_phase4f8_patches.py --n03 <N03 GeoJSON のディレクトリ> --write`。詳細は [REPORT_PHASE4F8_REGIONAL_MAP_FIDELITY.md](docs/reports/REPORT_PHASE4F8_REGIONAL_MAP_FIDELITY.md)。

> **MapSeto（瀬戸内の橋・地形・ランドマーク・河川）**：来島海峡大橋（今治側）・瀬戸大橋（坂出側）が四国の陸につながるよう、経路と地形を直しました。岡山県南部〜香川県北部と島々（福山〜笠岡〜倉敷〜玉野〜岡山市南部〜牛窓／丸亀・宇多津・坂出・高松・さぬき／直島・豊島・小豆島ほか）を Phase 4F-8 と同じ詳細地形パッチ（`setouchi-okayama-kagawa`、0.2 km 間隔。旧 `seto` を置き換え）にし、しまなみ海道のパッチも同じ方式で作り直しました。ランドマーク 6 件（ゴールドタワー・牛窓オリーブ園・地中美術館・寒霞渓・閑谷学校・備前長船刀剣博物館）と河川 4 本（高梁川・旭川・吉井川・太田川＋旧太田川）を追加。JS / CSS / HTML は無変更。詳細は [REPORT_MAPSETO.md](docs/reports/REPORT_MAPSETO.md)。
>
> 出典：国土数値情報（河川データ）（国土交通省）（https://nlftp.mlit.go.jp/ksj/）を加工して作成（MapSeto の高梁川・旭川・吉井川・太田川・旧太田川。W05-08 岡山県・広島県）
>
> 出典：国土数値情報（行政区域データ）（国土交通省）（https://nlftp.mlit.go.jp/ksj/）を加工して作成（MapSeto の詳細地形パッチの海岸線。2020-01-01 版 N03 を GeoJSON 化したミラー github.com/niiyz/JapanCityGeoJson から取得。岡山県・香川県・広島県・愛媛県の該当市町）
>
> 標高（MapSeto のパッチの陸の起伏）：produced using Copernicus WorldDEM-90 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved
>
> ランドマークの座標の確認：国土地理院 住所検索（msearch.gsi.go.jp）・Wikidata（CC0）・各施設の所在地。座標と資料は `data/landmarks-v10.json` の各項目の `_src`

> **Snapshot Mode（Journey Progress の 3 つ目の表示状態・SNS 用スクリーンショット）**：吹き出しの ⛶（記号だけのボタン）で、画面の半分を Journey Progress の dark HUD のペインにして「累積距離・駅・現在地」を大きく出します（横長 = 右半分、縦長 = 上半分。CSS と同じ `(orientation: portrait)` で切替）。列車・船は残りの景観ペインの中央に見えます（カメラの投影だけを `setViewOffset` でずらす。距離・route・車両の位置は不変）。ペイン上部の ↩ または Esc で吹き出しへ戻ります。値は吹き出しと同じ文字列を同じタイミングで書くだけ（独自の計算なし）。【SnapShare】共有用は `?snapshot=1`（起動した時点でこのペインが開き、列車・船は今日の km に停まった状態。`km`・`prev`・`date`・`time`・`timeMode` と併用可）。確認は `?snapshot=1` または `?debug=1` の `DHT.debug.snapshotMode(true)`。`npm test` = **297 件**（詳細は [REPORT_SNAPSHOT_MODE.md](docs/reports/REPORT_SNAPSHOT_MODE.md)）。

> **UX 5 点**：BGM の初期音量 20%（保存済みの値はそのまま）・Snapshot Mode のペインに再生ボタン・Snapshot Mode でも列車 / 船のクリック / タップで乗車確認・MAP で列車 / 船が止まって乗れる状態が 2 秒続いたら「クリック（タップ）して乗車（乗船）できます」の案内（当日 0 km でも表示・Snapshot Mode では非表示・確認ダイアログを開いた乗り物にはそのページで再表示しない。`js/boardinghint.js`）・列車 Dining & Lounge の左舷の食卓の椅子 3 脚を撤去し、M の食事位置を窓辺のアームチェアの先頭側（Y は後尾側のまま）へ。`npm test` = **382 件**（詳細は [REPORT_PHASE_UX.md](docs/reports/REPORT_PHASE_UX.md)）。

> **車内エンタメポータル（Portal）**：ホログラムを E / 調べる → 起動音（`audio/se/hologram-open.wav`・SE 設定 ON / 20%）と同時に総合メニュー（プロモーションビデオ・DOHENTAI RANKING・旅人ラジオ・ゲーム）。動画・ラジオの再生中は BGM を一時停止し、閉じると同じ位置から再開。番組・ゲームは `js/portal/portalconfig.js` の配列へ足すだけで一覧に出る。Snapshot Mode の再生ボタンは「現在地」の直下へ。`npm test` = **413 件**（詳細は [REPORT_PHASE_PORTAL.md](docs/reports/REPORT_PHASE_PORTAL.md)）。

> **MAP の夜空・地点の追加（v11）**：夜（`?timeMode=night` / 日没〜日出）の MAP の空に星空（`js/environment.js`・1 draw call・昼 / 朝 / 夕方は描かない）。猿島（ランドマークの小島）と、館山・鴨川・茂原・銚子・三浦・近江八幡（都市 town）を `data/map-points-v11.json` で追加（表示のみ。停車駅・ルートは変えていない）。`npm test` = **425 件**（詳細は [REPORT_PHASE_MAPV11.md](docs/reports/REPORT_PHASE_MAPV11.md)）。

> **v11.1**：MAP の星空を列車・船内の窓の星を基準に強化（1,800 個・2.0〜2.8px・明るさ 0.62〜0.95・明るい星 6%。星の光の量は前の版の約 3 倍）。琵琶湖に竹生島（ランドマークの小島・社殿と湖岸の鳥居）を追加。`npm test` = **434 件**（詳細は [REPORT_PHASE_MAPV111.md](docs/reports/REPORT_PHASE_MAPV111.md)）。

> **Room 1 の仕事スペース**：リンさんの個室（列車・船の Room 1）を改装。列車は後方側のソファー → 高機能オフィスチェア、窓際のテーブルを椅子の前へ寄せてノート PC（アルミ・天板に 🌳）、本棚の角に小さなベッド（長手 = 列車の進行方向）。船はベンチと廊下側のベッドを撤去し、船首側にオフィスチェア（背は船首）と丸テーブル + ノート PC。`npm test` = **449 件**（詳細は [REPORT_PHASE_ROOM1.md](docs/reports/REPORT_PHASE_ROOM1.md)）。

> **フルボイス v5**：住人スケジュールを v5（40 コマ・master CSV `data/voice/fse_fish_audio_master.csv`（【Slim】旧 `data/voice_v5/`））に置き換え、全 9 人のセリフ 378 行を音声付きに（既存 99 本 + 新規 279 本。【Slim】2026-12-20 から全員分を人物ごとのフォルダ `audio/voice/<人物>/` に統一）。煙の出る料理を 4 つ（赤・紫のカレー・緑・緑のスムージー）、Cさん・Sさんの Room 1 訪問とベッドの跳躍、Yさんの書道の額「弩変態」を追加。`npm test` = **465 件**（詳細は [REPORT_PHASE_FULLVOICE_V5.md](docs/reports/REPORT_PHASE_FULLVOICE_V5.md)・音声の対応表は `docs/voice/fullvoicev5_voice_audit.csv`）。

> **BGM**：MAP = `audio/bgm/map.mp3`（日本各地の旅・3.3 MB）、Train / Ship = `audio/bgm/interior.mp3`（ラウンジの午後・共通・4.5 MB）。`<audio>` のループをストリーミング再生し、既存の設定（ON/OFF・音量・localStorage）・ダッキング（× 30%）・フェード（0.8 秒でフェードアウト → フェードイン）につなぎました。ブラウザの autoplay 制限中は最初のユーザー操作で開始。`npm test` = **365 件**（詳細は [REPORT_PHASE_BGM.md](docs/reports/REPORT_PHASE_BGM.md)）。

> **Full Voice（フルボイス + 音声設定 UI）**：住人に近づいて `E：話しかける` を押したときだけ、セリフ（即全文表示）と同時にボイスを再生します（自動発話なし）。音声とセリフは `audio/voice_manifest.json` の voiceId / usages だけで紐付け（表示テキストとの文字列比較なし・99/99 本）。会話用の音声はアプリ全体で同時に 1 本、今いる部屋の住人の「今の時間帯の音声」だけを並列で preload。左下の歯車（MAP・Train・Ship で同じ位置）から BGM / キャラクターボイスの ON/OFF と音量（localStorage `forestSchoolExpress.audioSettings.v1` に即時保存）。BGM は状態管理・ダッキング（× 30%）・フェードの仕組みだけで、音源は次の Phase。実装は `js/audio/*`、既存ファイルへの追加は `index.html`・`js/main.js`・`js/interior/train.js` の【Voice】の行だけ。会話吹き出しの案内は「Esc / クリックで閉じる」（タッチ「タップで閉じる」）、Snapshot Mode の間は歯車を隠す。`npm test` = **348 件**（詳細は [REPORT_PHASE_FULLVOICE.md](docs/reports/REPORT_PHASE_FULLVOICE.md)）。

> **QA 用の日付 override `?date=YYYY-MM-DD`**（例 `?date=2026-12-26`、`?date=2027-01-01&km=1326`）：GSS の today の代わりにその日付で判定します（実在する暦日の `YYYY-MM-DD` だけ有効。不正な値は console に警告して無視し、GSS の today を使います）。`?km=` と同じく確認専用で、通常の利用では GSS の today を使います。`?km=` だけのときも日付は GSS の today（取れなければ安全側の `PRELAUNCH_EMPTY`）なので、状態の確認は `?date=` と併用してください。`?debug=1` では SCHEDULE DEBUG に Journey / Date / Dist（raw / 列車 / 船）が出て、`DHT.journeyStatus()` で machine-readable に、`DHT.debug.setJourney({ date, km })` で reload なしに切り替えられます。

北緯 **37°40′23″（37.6731°N）以南** の日本（本州南部・四国・九州・南西諸島〜沖縄・先島）を、
Three.js 上の 1 つの連続した 3D 空間として表示し、**俯瞰（MAP VIEW）** と **一人称の自由飛行（EXPLORE VIEW）** で探索できる Web アプリです。

将来「DHT EXPRESS」の列車と 9 体のキャラクターを載せるための**ステージ（土台）**です。v5 で旅のルート（東京 → 鹿児島中央 → 那覇）と距離エンジンを敷き、v7 で FOREST SCHOOL の列車・船と DHT 進捗 API による「昨日 → 今日」の移動アニメーションを載せました（キャラクターは未実装）。

> **v2 追加（都市・新幹線駅・ランドマーク）**
> 既存の地形・操作・座標系・LOD・カメラ・GitHub Pages 対応はそのままに、次の 3 つを増築しました（詳細は [§11](#11-都市新幹線駅ランドマークv2-追加)）。
> - 人口10万人以上の **240 都市**の簡略都市メッシュ（InstancedMesh・距離 LOD・地形の市街地色）
> - 東京〜鹿児島中央の **新幹線全 46 駅**（マーカー・駅名ラベル・`route.js` と接続できる駅データ）
> - **17 件のランドマーク**（基本形状で作ったオリジナルの簡略モデル。橋 3 件は海峡を跨ぐ構造物）

> **v3 追加（飛空艇操作・湖沼・河川）**
> v2 の地形・都市・駅・ランドマーク・MAP VIEW・LOD・座標系・GitHub Pages 対応はそのままに、次の 2 つを改修しました（詳細は [§12](#12-飛空艇操作湖沼河川v3-追加)）。
> - **EXPLORE VIEW を「飛空艇」操作に**（FF6 の飛空艇・聖剣伝説のフラミーのイメージ）：前進・旋回・上昇下降だけで飛ぶ。固定速度 30,000 km/h（Shift 90,000 km/h）、最低高度 1,000m、マウス視点は上下左右とも反転
> - **湖沼 20（富士五湖は 5 湖別々）と河川 26 本の本流**を、地形に彫り込んだ水面として追加（水面メッシュ 2 つ＝ draw call +2、都市メッシュに水域マスク、距離で出し分けるラベル）

> **v4 改修（実測 DEM による地形標高）**
> 都市・駅・ランドマーク・湖沼・河川・飛空艇操作・MAP VIEW・LOD 構造・座標系・GitHub Pages 対応はそのままに、**陸地の標高を手続き生成から実測 DEM（Copernicus DEM GLO-90）ベースへ置き換えました**（詳細は [§13](#13-実測-dem-による地形v4)）。
> - **御坂山地が甲府盆地と富士五湖を隔てる**、房総丘陵・三浦丘陵・丹沢・箱根・伊豆・鈴鹿・六甲・紀伊・中国・四国・九州山地などの地域地形が実データで再現されます（垂直倍率は従来どおり 3 倍のまま）
> - 細い尾根を消さない「尾根保存ブレンド」で 1km / 4km 格子へ縮約。配信データ量・ファイル数・LOD・draw call は v3 と同じ（生 DEM は配信しない）
> - 湖面標高を DEM から再計算（内陸の湖は湖岸線も DEM の水面から再作成）、河川は流路を DEM の谷筋へ補正し、川のための地形の掘り込みを大幅に縮小
> - 地形確認用カメラプリセット 4 件を追加（甲府・御坂・富士五湖／房総半島南部／三浦半島／丹沢・箱根）

> **v5 追加（DHT EXPRESS ルート基盤・追加 14 都市）**
> v4 の地形・都市・駅・ランドマーク・湖沼・河川・飛空艇操作・MAP VIEW・LOD・座標系・GitHub Pages 対応はそのままに、次を増築しました（詳細は [§14](#14-dht-express-ルート基盤追加-14-都市v5)）。
> - **東京 → 鹿児島中央の新幹線ルート**（国土数値情報の線形）と、`getPositionAtDistance(km)` で**論理距離（実キロ 1,325.9km）から 3D 位置を引く距離エンジン**。10km ごとの発光ノード（100km 強調・0km 東京・RAIL END 鹿児島中央）
> - **鹿児島中央 → 鹿児島新港の接続区間**と、**マルエーフェリー鹿児島航路**に準じた海上ルート（名瀬・亀徳・和泊・与論・本部 → 那覇、公式航路距離 735km）。全行程 2,064.4km を `getJourneyPosition(totalDht)` で 1 本の距離として扱える
> - 都市メッシュ 14 地域（熱海・清水・軽井沢・日光・敦賀・高山・舞鶴・萩・武雄・大村・伊万里・行橋・石垣島・宮古島）。清水は静岡中心部と別の都市核
> - MAP VIEW プリセット「DHT ROUTE 全体」、`R` キーでルート表示 ON/OFF

> **v6 追加・修正（首都圏ランドマーク 38 件・DHT 累積距離軸）**
> v5 の地形・都市・駅・ルート・ノード・水系・既存ランドマーク・MAP VIEW・EXPLORE VIEW・LOD・GitHub Pages 対応はそのままに、次の 2 点だけを増築・修正しました（詳細は [§15](#15-首都圏ランドマーク-38-件dht-累積距離軸v6)）。
> - **東京 15・神奈川 12・千葉 11 の計 38 ランドマーク**（皇居・羽田空港・都庁・レインボーブリッジ・横浜ランドマークタワー・鎌倉大仏・成田空港・海ほたる・犬吠埼灯台など）。基本形状だけで作ったオリジナルの低ポリゴン・シンボリック表現（外部モデル・ロゴ・キャラクターなし）、1 件 = draw call 1、3 段 LOD、建物の除外範囲、ラベル優先度の整理
> - **距離は東京 0 km から那覇 2060.9 km まで一度もリセットしない**。鹿児島中央 = 鹿児島新港 = 1325.9 km（接続区間 3.5km は見た目だけの乗換演出で距離に加算しない）、名瀬 1708.9 … 那覇 2060.9 km。海路の 10km ノードも累積 km（1330〜2060）、海路 100km メジャーノード（1400〜2000 km）を追加

---

## 1. 起動方法

ビルド不要・サーバー処理不要の**純粋な静的サイト**です。

### GitHub Pages で公開する

1. このフォルダの中身をリポジトリのルート（または `docs/`）に置いて push
2. GitHub の **Settings → Pages** で、公開するブランチとフォルダ（`/ (root)` または `/docs`）を選択
3. `https://<ユーザー名>.github.io/<リポジトリ名>/` を開く

- すべて **相対パス**（`./js/...`, `./data/...`）で参照しているので、リポジトリ名付きのプロジェクトサイトでもそのまま動きます。
- Three.js はリポジトリ内に同梱しているため、CDN や外部 API への依存はありません。
- `.nojekyll` を同梱しています（Jekyll 処理をスキップして即公開されます）。

### ローカルで確認する（開発用）

`file://` で直接開くと、ブラウザの制約で ES Modules とデータの読み込みができません。簡易 HTTP サーバー経由で開いてください。

```bash
cd dht-express-stage
python3 -m http.server 8000
# → http://localhost:8000/ をブラウザで開く
```

Node.js がある場合は `npx serve .` などでも構いません。**これは確認用であり、公開時にサーバー処理は不要**です。

推奨ブラウザ：最新の Chrome / Edge / Firefox / Safari（WebGL2 と Import Maps に対応したもの）。

---

## 2. Three.js バージョン

- **three.js r187（npm `three@0.187.0`）**
- 同梱ファイル：`js/vendor/three.module.js`, `js/vendor/three.core.js`, `js/vendor/addons/controls/OrbitControls.js`
  （公式配布物を esbuild で minify したもの。ライセンスは `js/vendor/THREE_LICENSE.txt`＝MIT）
- `index.html` の Import Map で `three` と `three/addons/` を同梱ファイルに割り当てています。
  バージョンを上げるときは、npm から新しい `build/three.module.js`・`build/three.core.js`・`examples/jsm/controls/OrbitControls.js` に差し替えるだけです。

> **v7 追加（FOREST SCHOOL の列車・船と「昨日 → 今日」の移動アニメーション）**
> 地図・地形・都市・ランドマーク・ルート・UI・カメラプリセットはそのままに、次を追加しました（詳細は [§16](#16-forest-school-の列車船と進捗アニメーションv7)）。
> - **列車 GLB・船 GLB**（`models/forest-school-*.glb`）を読み込み、四面図どおりの外観（白基調・下部の深い緑帯・ダークグレーの窓・側面の樹木ロゴと「FOREST SCHOOL」・ヘッドライト・船の流れる緑ライン・煙突ロゴ）を実行時の塗装シェーダ + CanvasTexture で適用
> - **DHT 進捗 API（Google Apps Script）**を読み込み（fetch → 失敗時は JSONP）、`previousProgressKm → currentKm` の差分だけ列車（陸路 0〜1325.9 km）・船（海路 1325.9〜2060.9 km）を約 4.5〜8 秒で前進させる
> - 画面右上に進捗パネル（昨日 → 今日・増分・再生・列車へ / 船へ）

> **v8 追加（VEHICLE VIEW・時間帯・夜景・灯台・全国ランドマーク・南国の海）**
> v7 の全機能（地形・都市・水系・ルート・既存ランドマーク・MAP / EXPLORE VIEW・列車と船・進捗 API・昨日 → 今日のアニメーション）はそのままに、次を追加しました（詳細は [§17](#17-vehicle-view時間帯夜景灯台全国ランドマーク南国の海v8)）。
> - **VEHICLE VIEW**（初期表示）：列車・船を斜め後方・対地高度 1.0 km から追う三人称カメラ。陸 → 海の日は列車 → 乗換区間 → 船へ
> - **時間帯**：明石市の日出・日没（JST）で MORNING / DAY / EVENING / NIGHT を自動判定（`?timeMode=` で固定可）
> - **夜景**：夕方は決定的な 50%、夜は 100% の都市ブロックが窓で光る。遠景は街明かりの光点。**灯台 13 件**が夕方・夜に点灯
> - **全国ランドマーク 195 件**（東京・神奈川・千葉以外、北緯 37°40′23″ 以南、3 段 LOD）と、**沖永良部島以南のエメラルドの浅瀬**

> **v9（HUD の整理）**：機能はそのまま、画面に出す情報だけを減らしました。左上はアイコン 4 つ、CAMERA / CONTROLS は折りたたみ、右上は「昨日 → 今日（大きく）▶」だけ。API・時間帯・数値は `?debug=1`（[§18](#18-hud-の整理v9)）。

> **v10（夜の列車・船、海岸線と橋、街・ランドマーク、ラベル）**：v9 の機能・UI はそのままに（詳細は [§19](#19-夜の列車と船詳細地形と橋街ランドマークラベルv10)）
> - 夕方・夜も列車・船の塗装が昼と同じように読める。足元・前方の淡い光、ヘッドライト、船の航海灯。列車はふわふわ、船はぷかぷか
> - **詳細地形パッチ**（Copernicus DEM の陸／海、0.08〜0.15km 間隔）：東京湾岸・米子／中海・鳴門海峡・瀬戸大橋・しまなみ海道・関門海峡・父島・母島
> - 大鳴門橋・瀬戸大橋・しまなみ海道 7 橋・関門橋・レインボーブリッジ・東京ゲートブリッジを、実際の島と海岸に取り付く経路に
> - 街 24 地域（箱根・伊東・下田…・伊豆諸島・小笠原諸島）、ランドマーク 4 件（ラグーナテンボス・神戸空港・福岡空港・那覇空港）
> - 地名ラベルをカメラの高度で制限（見通し距離 3.57√h km）。低い視点で地平線に遠方の地名が並ばない

> **v16（列車の View Room・Lower Deck への階段・船内の新設）**：v15 までの MAP・列車の Room 1〜3・Corridor・Dining & Lounge・操作・timeMode・景観区間はそのままに（詳細は [§24](#24-列車の-view-room船内v16)・[REPORT_INTERIOR_EXPANSION.md](docs/reports/REPORT_INTERIOR_EXPANSION.md)）
> - 列車：Room 1 よりさらに先頭側に **View Room**（Upper Deck の前面展望室。大きな前面展望窓・左右の窓・前向きのソファーとアームチェア。運転席は置かない＝運転席は下の Lower Deck の設定）。後ろの左舷の角に **Lower Deck へ降りる階段**（1 段目の上に真鍮のポールとチェーン・「CREW ONLY」の札。葉っぱはチェーンの手前で止まる）
> - 船：MAP の船をクリックして乗船。**View Room（＋両舷のバルコニー）・Room 1〜4（各バルコニー・シャワー室・トイレ・収納）・Corridor・Dining & Lounge（ホログラム）・Aft Observation Deck（屋外・航跡 wake）**。リンさん（ひざ掛け）・赤ちゃん猿・リス・犬・猫・ウサギ・アヒル・仔馬・赤ちゃん虎
> - 船の景色は既存の累積 km の景観区間（鹿児島湾・桜島・大隅・薩摩・奄美・徳之島・沖永良部・与論・沖縄本島）をそのまま使用。区画ごとの描画・更新の切り替え（zone culling）を船にも適用

> **v15（Journey Progress のアクリル UI・1 km 現在地と駅・港案内・車窓の景観区間）**：v14 の機能・UI はそのままに（詳細は [REPORT_v15.md](docs/reports/REPORT_v15.md)）
> - 進捗パネルを、MAP 上の列車／船の位置に浮かぶ 3D アクリルの吹き出し **Journey Progress** に（ノッチの先端が乗り物を指す・軽いパース・Yesterday → Today・電光掲示板の「次は / まもなく / ただ今 ＋ 駅・港」と「現在地」・再生ボタン・最小化）
> - **0〜2061 km の 1 km ごとの現在地データ**（`data/routes/locations-1km.json`、2062 件）を既存ルートから生成（`tools/route/build_locations.py`。市区町村ポリゴン + 町丁目代表点 + 既存の湖・川）。自動 QA は `qa/v15/`
> - **車窓の景観区間**（`data/scenery/segments.json`・`presets.json`）。乗車時の累積 km で左右の景色（都心・海・山・田園・工場・富士山・浜名湖・琵琶湖・桜島・島影・エメラルドの海）を切り替え、境界 ±1 km はクロスフェード。timeMode とは独立

> **v14（Room 3 の 4 匹・現在地メニュー・ホログラムの CM）**：v13 の見た目・操作・軽量化はそのままに（詳細は [§23](#23-room-3-の-4-匹現在地メニューホログラムの-cmv14)）
> - Room 3 に猫・仔馬・赤ちゃん虎・ウサギ（添付 GLB をそのまま使用）。仔馬は本棚の前の床に四肢を折りたたんで伏せ、ほかの 3 匹はソファーの上で GLB の idle のまま
> - 左上の部屋名に ▾ を付け、Room 1 / Room 2 / Room 3 / Corridor / Dining & Lounge へ瞬時に移動できるメニューに
> - ホログラムのサイネージに CM 3 枚（リス吉本舗・鴨わさび商店・わんにゃんうさカレー）。4 枚 → 7 枚。像を縦横 1.4 倍に

> **v13（スマートフォン対応・リンさんの着席・車内の軽量化）**：v12 の見た目・機能・PC の操作はそのままに（詳細は [§22](#22-スマートフォン対応リンさんの着席車内の軽量化v13)）
> - タッチ端末：VIEW メニューに EXPLORE VIEW を出さない。車内は左下の仮想スティック（上下 = 前進・後退、左右 = 旋回）・画面ドラッグで視点・タップで話す / 調べる
> - Room 1 のリンさんは後部側のソファーに着席。膝〜太もも全体を大きめのひざ掛けで覆う
> - 車内は「いま見える区画」だけを更新・描画（閉じた扉の向こうの部屋・住人・反対舷の車窓・壁に隠れた車窓のチャンクを描かない）。`?stats=1&off=…` で切り分け

> **v12（車内の拡張：Room 1〜3・Dining & Lounge・4 時間帯・操作とカメラ）**：v11 の MAP ⇔ 車内の切替・4 匹・葉っぱはそのままに（詳細は [§21](#21-forest-school-express-の車内拡張v12)）
> - 先頭から CREW ROOM → Room 1（リンさん）→ Room 2（v11 の部屋・4 匹）→ Room 3（空き）→ 最後部の **Dining & Lounge**（10 席・カウンター・パノラマ車窓・ホログラム投影機）
> - 車窓・室内照明が **morning / day / evening / night** に対応（夕方・夜は窓明かり・街路灯・航空障害灯・星、室内は電灯をつけて明るく）
> - 操作：**↑↓ 前進・後退、←→ 旋回**（WASD も同じ）。カメラは葉っぱを中心に上下 **+32°〜−45°**、壁・天井・床を抜けない

> **v11（FOREST SCHOOL EXPRESS / Room 1）**：v10 の MAP・列車・UI・時間帯はそのままに（詳細は [§20](#20-forest-school-express--room-1v11)）
> - MAP VIEW / VEHICLE VIEW で**列車をクリック → 「乗車しますか？ はい / いいえ」→ Room 1（個室）**。「← MAPへ戻る」で直前の MAP（カメラ・VIEW・timeMode・列車位置）へ
> - Room 1 は別シーン（初回乗車時に動的 import・構築）。表示中は MAP の更新・描画を止める
> - プレイヤー「葉っぱ」（WASD / 矢印・当たり判定・三人称カメラ）、4 匹（赤ちゃん猿・リス・アヒル・柴犬の GLB）に E で話しかける、閉じた引き戸と片側廊下
> - 車窓（DAY）：高架から見下ろす街並み・地平線の山並み・ときどき迫る緑の山。無限スクロールの軽量な視差

---

## 3. ファイル構成

```text
index.html                 エントリ（Import Map / UI の骨組み）
.nojekyll                  GitHub Pages 用
css/
  style.css                HUD のスタイル
js/
  main.js                  起動・ループ・モード切替・プリセット移動の統括
  geo.js                   ★ 緯度経度 ⇔ ワールド座標変換、距離計算
  config.js                アセットパス（相対URL解決）・カメラプリセット・ワールド範囲
  terrain.js               地形チャンク・LOD・遅延読込・標高サンプリング
  environment.js           空・海面・海底・ライト・フォグ
  camera.js                カメラ生成・プリセット→視点変換・滑らか移動（トゥイーン）
  controls.js              MAP VIEW（OrbitControls）/ EXPLORE VIEW（自由飛行）
  labels.js                地名ラベル（HTML オーバーレイ、重なり自動回避、距離・優先度制御）
  ui.js                    HUD（モード表示・プリセット・操作説明・情報表示）
  route.js                 【v5】距離ベースのルートエンジン（論理 km → 3D 位置、駅・港、全行程 Journey）
  journey.js               【v5】ルート線・10km 発光ノード・寄港地の表示
  cities.js                【v2】都市メッシュ（InstancedMesh・距離LOD）・市街地密度フィールド
  stations.js              【v2】新幹線駅マーカー（InstancedMesh）と駅データ API
  landmarks.js             【v2】ランドマークの簡略モデル（基本形状の組み合わせ）と表示制御（v6: 3 段 LOD・除外範囲・橋の拡張）
  landmarks-kanto.js       【v6】東京・神奈川・千葉のランドマーク 38 件のモデルと小道具（drape・pad など）
  water.js                 【v3】湖沼・河川の水面メッシュ（全体で 2 Mesh）・水域マスク・ラベル
  meshkit.js               【v2】部品を頂点カラー付き 1 ジオメトリへ結合する道具・決定的乱数
  livery.js                【v7】FOREST SCHOOL の列車・船の塗装（GLB 読み込み後のマテリアル差し替え・ロゴ/文字の CanvasTexture）
  vehicles.js              【v7】列車・船の配置（向き・高さ・大きさ）と「昨日 → 今日」の移動アニメーション
  progress.js              【v7】DHT 進捗 API の取得（fetch → JSONP）と進捗パネル
  vehiclecam.js            【v8】VEHICLE VIEW の追跡カメラ
  timeofday.js             【v8】時間帯（明石市の日出・日没、JST）と見た目の補間
  nightlights.js           【v8】都市ブロックの窓の灯り・ランドマークのライトアップ
  lighthouses.js           【v8】灯台 13 件の灯火（光点・回転する光芒）
  landmarks-japan.js       【v8】全国ランドマーク・灯台のパラメータ付きビルダー
  vendor/                  three.js 同梱（v7: addons/loaders/GLTFLoader.js・addons/utils/ を追加）
data/
  places.json              地名ラベル用の緯度経度（方位確認用）
  cities.json              【v2】人口10万人以上の都市一覧（240 都市）
  stations.json            【v2】東京〜鹿児島中央の新幹線駅（46 駅）と路線
  landmarks.json           【v2】ランドマーク（17 件 + v6 の首都圏 38 件 = 55 件）の位置・種別・橋の経路・LOD・除外範囲
  landmarks-v10.json       【v10】詳細地形に合わせた橋（augment）・しまなみ海道の橋 5 本・追加ランドマーク 4 件
  landmarks-v8.json        【v8】全国ランドマーク 195 件 + 灯台 12 件（犬吠埼は既存 + augment）。tools/landmarks/build_v8.py が生成
  water.json               【v3】湖沼 20・河川 26 の形状と水面標高（tools/water.py が生成、約 70KB）
  routes/                  【v5】DHT EXPRESS ルート（tools/route/build_routes.py が生成、約 54KB）
    journey.json           全行程（区間の並びと開始・終了 km。v6: 東京からの累積距離軸、総距離 2060.9 km）
    shinkansen.json        東京→鹿児島中央の線形・駅の論理 km（実キロ）
    connector-kagoshima.json  鹿児島中央→鹿児島新港（接続区間）
    ferry-kagoshima-naha.json マルエーフェリー鹿児島航路に準じた海上ルート・寄港地
  terrain/
    manifest.json          グリッド定義・投影定数・チャンク一覧
    coarse.bin             全域 4km 間隔の標高（約 400KB, 起動時に読込）
    hi/h_X_Z.bin           64km 四方・1km 間隔の標高（214 枚 × 約 9KB, 近づいた所だけ遅延読込）
    detail/                【v10】詳細地形パッチ 8 か所（東京湾岸・米子・鳴門・瀬戸大橋・しまなみ・関門・父島・母島。計 約 480KB、起動時に読込）
models/                    【v7】GLB
  forest-school-train.glb  列車（リニアモーターカー風、約 200KB）
  forest-school-ship.glb   船（2 層の旅客船、約 270KB）
qa/                        【v3】QA のコンタクトシートと操作テスト結果（配信には不要・削除可）
  v4/                      【v4】地形 Before/After 比較画像・地形 QA 画像・数値 QA（配信には不要・削除可）
  v6/                      【v6】38 ランドマークのコンタクトシート・首都圏広域・海路ノード・数値・性能（配信には不要・削除可）
  v7/                      【v7】列車・船の外観（四面図との比較）・移動アニメーション・API の QA（配信には不要・削除可）
  v8/                      【v8】VEHICLE VIEW・時間帯・都市照明・灯台・全国ランドマーク・南国の海・性能の QA（配信には不要・削除可）
  v9/                      【v9】HUD の QA（配信には不要・削除可）
  v10/                     【v10】夜の列車・船、詳細地形・橋、追加の街・ランドマーク、ラベル制御の QA（配信には不要・削除可）
tools/
  build_terrain.py         地形データの事前生成スクリプト（公開時には不要）。v4: 実測 DEM → 1km / 4km 格子
  dem/                     【v4】DEM の取得・縮約・検証スクリプト（§13）
    copernicus.py          Copernicus DEM GLO-90 タイルの取得（開発時のみ）と読み出し・貼り合わせ
    resample.py            DEM → ワールド格子への縮約（オープニング＋尾根保存ブレンド）
    compare_methods.py     縮約方法（平均・中央値・最大値・尾根保存など）の比較
    river_overlay.py       河川の手描き流路と谷筋補正後の流路を DEM 陰影図に重ねた確認図
  water.py                 【v3】湖沼・河川で地形を加工し data/water.json を書き出す（build_terrain.py から呼ばれる）
  water_defs.json          【v3】湖沼の外周・河川の流路（緯度経度）のソース定義
  route/                   【v5】ルートデータの生成（build_routes.py）と地形読み出し（terrain_sample.py）
  landmarks/build_v8.py    【v8】data/landmarks-v8.json の生成
  terrain_detail/          【v10】詳細地形パッチと橋の取付位置（§19）
    patches.json           パッチの範囲・頂点間隔・手当て（細い岬・小島）
    build_detail.py        Copernicus DEM → data/terrain/detail/
    bridges.json           橋のおおよその線形と海の区間ごとの構造
    fit_bridges.py         パッチの陸／海に合わせて橋の経路を作り data/landmarks-v10.json へ
    patchlib.py            パッチの読み込み・陸地の連結成分（共通）
```

公開サイズの目安：地形データ合計 **約 2.4MB**（初期ロードは manifest + coarse の約 0.4MB のみ）、three.js 約 0.8MB。v4 の実測 DEM 化後もファイル数・サイズは同じです（§13.7）。
v2 の追加分は **データ JSON 約 60KB + JS 約 65KB** のみ（テクスチャ・3D モデルファイルの追加なし）。

---

## 4. 地形データ（取得元・ライセンス）

### 4.1 海岸線：Natural Earth（1:10m）

| 項目 | 内容 |
|---|---|
| 出典 | Natural Earth — `ne_10m_land`, `ne_10m_minor_islands`, `ne_10m_lakes`（琵琶湖のみ使用） |
| 取得元 | https://www.naturalearthdata.com/ （GeoJSON は https://github.com/nvkelso/natural-earth-vector ） |
| ライセンス | **パブリックドメイン**（Natural Earth Terms of Use） |
| 商用利用 | 可 |
| 再配布 | 可（加工・変換したデータの配布も可、条件なし） |
| クレジット | **不要**（任意。表記する場合は「Made with Natural Earth」） |

元の GeoJSON（約 16MB）はリポジトリに含めず、`tools/build_terrain.py` で
「北緯24°〜38.3°・東経122.3°〜142°の範囲を 0.5km ラスタ化 → 海岸からの符号付き距離に変換 → 1km グリッドへ間引き」
した結果だけを `data/terrain/` に保存しています。朝鮮半島・済州島・台湾・大陸は除外しています。

### 4.2 標高：本プロジェクトでの手続き生成（v1〜v3。v4 で実測 DEM へ置き換え）

> **v4 以降の公開データの陸地標高は Copernicus DEM GLO-90（実測 DSM）です（§4.4・§13）。**
> 以下は v3 までの手続き生成の説明で、現在は `python3 tools/build_terrain.py --elevation procedural` で比較・フォールバック用に同じ地形を再生成できる（v3 と 1 バイト単位で同一であることを確認済み）ほか、海底（水深）の合成にだけ使っています。

| 項目 | 内容 |
|---|---|
| 出典 | 本リポジトリ `tools/build_terrain.py` による生成物 |
| 方法 | 実在の主要山脈（飛騨・木曽・赤石山脈、紀伊山地、中国山地、四国山地、九州山地 など）・主要火山（富士山、浅間山、阿蘇、霧島、桜島 など）・主要平野（関東・濃尾・大阪・筑紫 など）の**位置と概略標高**をパラメータとして置き、海岸からの距離とノイズで地形を合成 |
| ライセンス | **CC0（パブリックドメイン相当）**として扱えます |
| 商用利用 / 再配布 / クレジット | 可 / 可 / 不要 |

> 外部 DEM（国土地理院タイル、SRTM 等）を使っていないため、標高データ由来のライセンス表記・利用条件は発生しません。
> 一方で標高は**実測値ではありません**（「リアル地図」ではなく「広域3Dステージ」用の簡略地形）。
> 将来、実測 DEM に差し替えたい場合は §9 を参照してください。

### 4.4 標高（v4）：Copernicus DEM GLO-90

| 項目 | 内容 |
|---|---|
| データ名 | Copernicus DEM GLO-90（Copernicus WorldDEM-90、DSM） |
| 配布元 | Copernicus（ESA / EU）。AWS Open Data `s3://copernicus-dem-90m/`（https://registry.opendata.aws/copernicus-dem/ ）、Copernicus Data Space Ecosystem |
| 元解像度 | 3 秒角（北緯 50° 未満）＝南北 約 92m × 東西 約 75m（北緯 35°）、鉛直基準 EGM2008 |
| ライセンス | Copernicus DEM ライセンス（GLO-90 は全世界向けに無償で公開。加工・派生物の作成・再配布可。帰属表示が条件） |
| 商用利用 / 再配布 / 加工 | 可 / 可 / 可（加工品は下記の「加工した場合の表記」が必要） |
| クレジット | **必要**。本リポジトリでは `README`・`data/terrain/manifest.json`（`elevation.attribution`）・`data/water.json`（`license`）に記載 |
| 加工した場合の表記 | **produced using Copernicus WorldDEM-90 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved** |
| 加工内容 | 3×3 画素のオープニング → 1km 頂点ごとの尾根保存ブレンド → Int16（m）の 1km / 4km 格子。湖面標高の算出・湖岸線（内陸の湖）・河川の谷筋補正にも使用（§13） |
| 配信するもの | 加工後の `data/terrain/`（約 2.3MB）と `data/water.json` のみ。**元の DEM タイル（約 150MB）はリポジトリにも GitHub Pages にも置きません** |

> 公開ページの画面上（HUD）にクレジットを表示したい場合は `index.html` のフッター等へ上記の表記を追加してください（README とデータファイル内には記載済み）。

### 4.3 Three.js

MIT License（`js/vendor/THREE_LICENSE.txt`）。商用可・再配布可・ライセンス表記の同梱が条件（同梱済み）。

---

## 5. 緯度経度 → 3D 座標の変換ルール

`js/geo.js` にすべて集約しています（`tools/build_terrain.py` と同じ定数）。

### 座標軸

| 軸 | 意味 |
|---|---|
| **+X** | 東（-X が西） |
| **-Z** | 北（+Z が南）＝ Three.js でカメラの「奥」が北 |
| **+Y** | 上（標高）。**海面 = Y 0** |

### スケール

- **水平：1 world unit = 1 km（実距離そのまま）**
- **垂直：Y = 標高[m] ÷ 1000 × 3**（`VERTICAL_EXAGGERATION = 3`、山を見やすく 3 倍誇張）

### 投影法：正弦図法（中央経線 132.5°E、基準緯度 31.0°N）

```js
x =  (lon - 132.5) * KM_PER_DEG * cos(lat)
z = -(lat - 31.0)  * KM_PER_DEG          // KM_PER_DEG = 111.195 km
```

- 南北方向の距離と、各緯線に沿った東西距離が正確。逆変換も厳密。
- 例：東京駅 → `(656.4, -520.5)`、鹿児島中央駅 → `(-185.6, -64.9)`。
  ワールド上の直線距離 957km、大圏距離 967km（誤差 1% 程度）。

### API

```js
import { latLonToWorld, worldToLatLon, metersToY, haversineKm } from './js/geo.js';

const { x, z } = latLonToWorld(35.681, 139.767);    // 東京駅
const { lat, lon } = worldToLatLon(x, z);           // 逆変換
const y = DHT.terrain.getSurfaceY(x, z);            // その地点の地表 or 海面の Y
haversineKm(35.681, 139.767, 31.584, 130.541);      // 実距離 [km]
```

### 実距離・ルート上の位置との関係（将来）

```
緯度経度 ──latLonToWorld()──▶ ワールド (x, z)    [1 unit = 1 km]
     │
     └─haversineKm()──▶ 区間 km ──累積──▶ ルート上の位置 (km)
                                            ▲
         progressKm = totalCount（DHT 1回 = 1km）
```

`js/route.js` の `GeoPolyline` は、ルートの緯度経度列を受け取り、
`getPointAtKm(progressKm)` で「緯度経度・ワールド座標・進行方向」を返します（v2）。
**v5 でルートデータと距離エンジン（`DistanceRoute` / `Journey`）を実装しました**：論理 km（新幹線は実キロ 1,325.9km、フェリーは公式航路距離 735km）と折れ線の幾何長を分け、駅・港をアンカーにして対応させます（[§14.5](#145-論理距離と-3d-幾何距離の分離距離エンジン)）。

---

## 6. 操作方法

### 共通

| キー | 動作 |
|---|---|
| `1` | 俯瞰モード（MAP VIEW） |
| `2` | 一人称探索モード（EXPLORE VIEW） |
| `L` | 地名ラベル表示 ON/OFF（都市・駅・ランドマークのラベルも含む） |
| `B` | 都市メッシュ（建物）表示 ON/OFF（v2。性能比較用。市街地の地表色は残る） |
| `R` | DHT EXPRESS ルート（線・ノード・ルート用ラベル）表示 ON/OFF（v5） |
| `I` | 情報表示（FPS / draw call / 三角形数 / 位置 / 高度）ON/OFF |
| `H` | 操作説明の表示／折りたたみ |

画面左上のボタンでもモードを切り替えられ、現在のモードは黄色で表示されます。

### 俯瞰モード（MAP VIEW）

| 操作 | 動作 |
|---|---|
| 左ドラッグ | 回転 |
| 右ドラッグ（または Shift + 左ドラッグ） | パン（地面に沿って移動） |
| ホイール | ズーム（カーソル位置に向かって寄る） |
| 中ドラッグ | ズーム |
| 矢印キー | パン |

- OrbitControls ベース。慣性（ダンピング）あり。
- 見下ろし角は最大 80° に制限（真横にならず酔いにくい）。
- 毎フレーム、カメラが地表・海面に潜らないよう、注視点が地表付近にあるよう補正。
- ズーム範囲：約 1.2km 〜 3400km（日本全体から地表すれすれまで連続的に寄れる）。

### 一人称探索モード（EXPLORE VIEW）— v3「飛空艇」操作

| 操作 | 動作 |
|---|---|
| `W` / `↑` | 前進（機首方位へ**水平に**飛ぶ。視線を下げても地面へ突っ込まない） |
| `S` / `↓` | 後退 |
| `A` / `←` | 左旋回（Yaw。横移動はしない） |
| `D` / `→` | 右旋回（Yaw。横移動はしない） |
| `Q` | 下降 |
| `E`（`Space` でも可） | 上昇 |
| `Shift` | 高速飛行（水平 90,000 km/h・垂直 30,000 km/h） |
| 画面クリック | マウス視点 ON（ポインタロック） |
| マウス移動 | 見回し。**上下左右とも反転**（右へ動かす → 左を見る、下へ動かす → 上を見る） |
| `Esc` | マウス視点の解除 |

- 速度は固定：水平 **30,000 km/h**（Shift 中 **90,000 km/h**）、上昇・下降 **10,000 km/h**（Shift 中 **30,000 km/h**）。ホイールでは変わりません。
- 慣性なし：押せばすぐ動き、離せばすぐ止まります（旋回だけ約 0.07 秒のなめらかさ）。
- **最低高度 1,000m**：周囲 0.8km で最も高い地表から 1.0 km より下には降りられません。山に向かって飛ぶと先読みで前もって上昇し、富士山などの内部には入りません。
- 俯瞰モードから切り替えると、注視点の手前の空中（地表から約 3km）へ滑らかに降下します。一人称から俯瞰へ戻すと、視線が地面に当たる地点を中心にした俯瞰に切り替わります（v2 と同じ）。
- 詳細・定数は [§12.1](#121-explore-view飛空艇操作)。

<details><summary>v2 までの EXPLORE VIEW（参考・廃止）</summary>

v2 では FPS 風の自由飛行でした：`W/S` は視線方向へ前後、`A/D` は左右の平行移動、`Shift` 4 倍速、ホイールで基準速度 0.1〜12 倍、速度は対地高度に比例、加減速に慣性あり、地表 30m まで降下可能。v3 ですべて上記の飛空艇操作に置き換えました。

</details>

---

## 7. カメラプリセット

左パネル（スマホ幅ではドロップダウン）からワンクリックで移動します。
移動は easeInOut 補間で、遠距離の場合は途中で高度を上げる弧を描きます。

| プリセット | 注視点 | 備考 |
|---|---|---|
| 全体俯瞰 | 北緯30.9° 東経132.4° | 東京〜先島諸島までを一望 |
| DHT ROUTE 全体（v5） | 北緯30.75° 東経133.6° | 東京 → 鹿児島中央 → 那覇の全行程（新幹線・フェリー） |
| 東京付近 | 東京湾 | 富士山・相模湾方向（南南西）を望む |
| 名古屋〜東海 | 浜松の北方 | 南アルプス・浜名湖・遠州灘 |
| 関西 | 大阪 | 大阪湾・紀伊山地 |
| 中国地方 | 中国山地 | 瀬戸内海・四国も入る |
| 北部九州 | 筑紫平野 | 博多〜熊本 |
| 鹿児島 | 錦江湾・桜島 | 南方に屋久島・種子島 |
| 鹿児島〜奄美 | 吐噶喇列島付近 | 鹿児島から沖縄への海上ルート全体 |
| 沖縄 | 沖縄本島中部 | 那覇・与論島 |
| 東京都心（v2） | 丸の内付近 | 都心の高層群・スカイツリー・東京タワー・浅草寺 |
| 名古屋（v2） | 名古屋駅〜名古屋城 | JRセントラルタワーズ・名古屋城 |
| 京都・大阪（v2） | 淀川沿い | 京都〜大阪〜神戸の都市帯、京都タワー・金閣寺・天保山・大仙陵古墳 |
| 岡山・瀬戸大橋（v2） | 児島付近 | 岡山・倉敷・吉備津神社・瀬戸大橋（本州–四国） |
| 広島・宮島（v2） | 広島湾 | 広島市街・厳島神社の大鳥居 |
| 関門海峡・福岡（v2） | 北九州〜福岡 | 関門橋（本州–九州）・小倉・博多・福岡タワー |
| 熊本（v2） | 熊本市街 | 熊本城・熊本駅 |
| 甲府・御坂・富士五湖（v4） | 御坂山地 | 甲府盆地（手前）→ 御坂山地 → 富士五湖 → 富士山。地形 QA 用 |
| 房総半島南部（v4） | 房総丘陵 | 東京湾側から南房総の丘陵を見る。地形 QA 用 |
| 三浦半島（v4） | 三浦半島中央 | 横浜側（北）から三浦丘陵を見る。地形 QA 用 |
| 丹沢・箱根（v4） | 丹沢・箱根の間 | 相模平野側（東）から丹沢山地・箱根・富士山。地形 QA 用 |

多くのプリセットは**南西向き（列車の進行方向）**に向けています。
EXPLORE VIEW 中にプリセットを選ぶと、その地点を低空から眺める位置へ飛びます。
プリセットの定義は `js/config.js` の `CAMERA_PRESETS`（緯度経度・距離・角度）です。

---

## 8. 将来拡張ポイント

| 追加したいもの | 拡張場所 |
|---|---|
| 列車 GLB・9体のキャラクター GLB | `models/` に配置 → `config.js` の `ASSETS.models` に相対パス追加 → `main.js` の `actors` グループへ add |
| GLB の地表配置 | `latLonToWorld()` → `terrain.getSurfaceY(x, z)` で Y を決める |
| 東京→鹿児島中央のルート曲線、1km = 1カウント | 【v5 で実装済み】`DHT.journey.rail.getPositionAtDistance(km)`（§14.6） |
| 鹿児島以南の海上移動 | 【v5 で実装済み】`DHT.journey.ferry` / 全行程は `DHT.journey.getJourneyPosition(totalDht)`（§14.6） |
| 列車追尾カメラ | `controls.js` に `FollowController`（enable/disable/update）を追加し `main.js` のモードに登録 |
| 駅・到達イベント地点 | 【v2 で実装済み】`data/stations.json` / `js/stations.js`（§11.5, §11.10） |
| キャラクタークリック UI | `actors` グループに Raycaster を当てる（地形は別グループなので判定対象から外せる） |
| 都市・駅・ランドマークのクリック | `cities` / `stations` / `landmarks` グループに Raycaster。各 Mesh の `userData` に id・name・type・lat・lon（§11.9） |
| 演出・パーティクル | `main.js` の `fx` グループ |
| 実測 DEM への差し替え | `build_terrain.py` の標高合成部分を DEM サンプリングに置き換える。出力形式（manifest / coarse / hi）が同じなら JS 側は無修正 |

ブラウザのコンソールから `window.DHT`（`scene`, `camera`, `terrain`, `geo`, `layers` など）にアクセスできます。

---

## 9. パフォーマンス上の注意

### 現状の負荷（目安）

| 状況 | draw call | 三角形 |
|---|---|---|
| 全体俯瞰 | 約 86 | 約 19 万 |
| 地域プリセット（詳細タイル表示中） | 約 25〜65 | 約 6〜22 万 |

v2（都市・駅・ランドマーク追加後）の実測値は [§11.9](#119-パフォーマンス) を参照。

- マテリアルは地形 1 + 海 1 + 海底 1 + 空 1 のみ。テクスチャは波の法線マップ 1 枚（128px）だけ。
- 影（shadow map）は未使用。
- 地形は **128km 四方の粗タイル（4km 間隔）** と **64km 四方の詳細タイル（1km 間隔）** の 2 段 LOD。
  カメラから 170km 以内の粗タイルを詳細タイル 4 枚に分割し、215km より離れたら戻します（ヒステリシス付き）。
- 詳細データは近づいた所だけ fetch（同時 6 本まで）。生成済みメッシュは最大 160 枚までキャッシュし、溢れたら古い順に破棄。
- タイルごとに frustum culling が効きます。地名ラベルは HTML なので draw call を使いません。

### GLB を追加するときの目安

- 地形は最大でも 20 万三角形・数十 draw call 程度なので、
  **列車 1 + キャラクター 9 体（各 1〜3 万三角形・数 draw call 程度）を足しても余裕があります。**
- キャラクターのテクスチャは 1024px 程度・KTX2 圧縮、ジオメトリは Draco / meshopt 圧縮を推奨。
- 影を付ける場合は、地形全体ではなく列車周辺だけを照らす小さな影カメラにしてください。

### その他

- 深度精度のため `logarithmicDepthBuffer` を有効にしています（地表 10m 〜 地平線数千 km を 1 カメラで扱うため）。
  カスタム ShaderMaterial を追加する際は `#include <logdepthbuf_*>` チャンクを入れてください。
- ピクセル比は最大 1.75 に制限しています（高 DPI 画面での負荷対策、`main.js`）。

---

## 10. 地形データの再生成（任意）

公開には不要です。パラメータ（山の位置・標高、北限の帯など）を変えたいときだけ実行します。

```bash
pip install numpy scipy pillow tifffile imagecodecs scikit-image
mkdir -p ../src_data && cd ../src_data
B=https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson
for f in ne_10m_land ne_10m_minor_islands ne_10m_lakes ne_10m_rivers_lake_centerlines; do curl -LO $B/$f.geojson; done
cd ../dht-express-stage
python3 tools/dem/copernicus.py --src ../src_data                 # v4: 実測 DEM の取得（初回のみ・88 タイル 約 150MB）
python3 tools/build_terrain.py --src ../src_data --out data/terrain
```

v4 以降は実測 DEM（§13）を使います。初回は DEM の縮約に約 40 秒、2 回目以降は `--reuse-dem` で縮約結果を再利用でき、全体で約 20 秒です。
同じコマンドで、湖沼・河川による地形の加工（`tools/water.py`）と `data/water.json` の書き出しも行われます（`--no-water` で加工なし、`--elevation procedural` で v3 と同一の手続き生成地形）。北限（37°40′23″）より北の帯は、色を落としながら海へ沈めて「範囲外」と分かるようにしています（`NORTH_LIMIT`, `FADE_END`）。

---

## 11. 都市・新幹線駅・ランドマーク（v2 追加）

### 11.1 全体像

```text
scene
 ├─ environment
 ├─ terrain      地形タイル（v2: 市街地の地表色を頂点カラーに追加）
 ├─ cities       建物 InstancedMesh（32km タイルごとに 1 つ）       … js/cities.js
 ├─ stations     駅のホーム板 + ピン（InstancedMesh 2 つ）           … js/stations.js
 ├─ landmarks    ランドマーク（1 件 = 1 Mesh = 1 draw call）         … js/landmarks.js
 ├─ actors       （将来）列車・キャラクター
 └─ fx           （将来）演出
```

- 起動時に読むのは `data/cities.json` / `stations.json` / `landmarks.json`（合計約 60KB）だけ。建物とランドマークのジオメトリは**カメラが近づいたときにブラウザ内で生成**します（追加のモデル・テクスチャファイルなし）。
- 既存の地形・カメラ・操作・LOD・座標系（`latLonToWorld()` / 1 unit = 1 km / 縦 3 倍）は変更していません。
  地形側の変更は「市街地色のフック `setUrbanField()`」「詳細標高の先読み API `requestChunkData()`」の追加のみです。
- 海面（`environment.js`）は、2 枚の巨大三角形から**同心円分割の円板**に置き換えました。
  見た目・UV は同じで、地表近くで海面が陸地・建物の上に描かれてしまう深度精度の問題を防ぎます（v1 でも低空で発生していたもの）。

### 11.2 都市メッシュの仕組み

| 見え方 | 表現 | コスト |
|---|---|---|
| 遠景（全体俯瞰〜数百km） | **地形の頂点色を市街地色（明るい灰色）に**。都市の広がりが地図のように見える | draw call・三角形の追加ゼロ |
| 中景（〜320km） | 32km タイルごとの InstancedMesh で、**高い建物から順に一部だけ**描く（超高層の核＝スカイライン） | タイル 1 枚 = draw call 1 |
| 近景（〜14km） | タイル内の全建物（低層の街区まで） | 1 棟 = 10 三角形 |

- **建物 = 底面なしの単位直方体 1 種類**（geometry・material 共有）。幅・奥行き・高さ・向き・色をインスタンスごとに変える。
  頂点カラーで屋上をやや暗く、壁の足元を暗く（簡易 AO）して、近景でも単調になりすぎないようにしています。
- **配置**：全国共通の 0.37km 格子。各セルは「その地点で最も影響の強い都市」が担当（隣接都市の重複生成なし）。
  - 密度 = 都市中心からのガウス減衰 × 値ノイズ（輪郭を不規則に）、または副都心（`cores`）の強さ
  - 核に近いほど 1 セル 2 棟・高層・細身・ガラス色。郊外ほど低層・広い面・コンクリート／ベージュ系
  - 都市ごとに街路の向き（回転）を変える
- **地形との整合**：
  - 標高 2m 未満・セルの四隅のどこかが海（0.5m 未満）→ 建てない（**海上・海岸線際に生成しない**）
  - 斜面 95m/km 超 → 建てない、45〜95m/km → 確率的に間引き＋高さを抑える（**急斜面に大量生成しない**）
  - 底面はセル内の低い側の標高に合わせ、地中へ基礎を 0.12 伸ばす（**浮かない・突き抜けない**）
  - 詳細標高（1km）を読み込んでから生成（`terrain.requestChunkData()`）
  - ランドマーク・駅の周囲（0.25〜0.95km）には建てない
- **生成**：64km チャンク単位でジェネレータ関数として生成し、1 フレームあたり 5ms までに分割（カクつき防止）。生成結果は同じ seed で毎回同じ街並み。

### 11.3 都市ランク

| ランク | 都市 | 核の高さ（実 m の目安） | ラベル表示距離 |
|---|---|---|---|
| **metro**（大都市圏） | 東京（23区）・横浜・名古屋・京都・大阪・神戸・福岡 | 〜210m（京都は景観規制を反映し 0.5 倍、福岡は空港の高さ制限で 0.75 倍） | 3400km（常時） |
| **major**（地方中枢・主要都市） | 川崎・さいたま・千葉・相模原・静岡・浜松・堺・岡山・広島・北九州・熊本・鹿児島・那覇・宇都宮・金沢・姫路・松山・大分・長崎 | 〜120m | 900km |
| **city**（その他 10 万人以上） | 上記以外の 214 市 | 40〜60m（人口で変化） | 170km（30万人以上は 300km） |

- 市街地の広がり（代表半径）は人口から `2.4km × (人口/10万)^0.45`（10万人 → 2.4km、100万人 → 6.8km、東京23区 → 約17km）。
  人口に完全比例ではなく、**列島全体で見たときの相対的な規模感**を優先した式です。
- 大都市には副都心（`cores`）を設定：東京（丸の内・新宿・渋谷・池袋・六本木/虎ノ門・品川・豊洲・上野）、大阪（梅田・中之島・難波・天王寺）など。

### 11.4 都市一覧（240 都市）と人口基準

- **基準**：2020 年国勢調査の人口がおおむね 10 万人以上の市。人口は変動するため、境界付近（9.9〜10.1 万人程度：筑西・坂戸・伊勢原・江南・泉佐野・津山など）は**旅ステージとして含める側**に倒しました。
- **東京 23 区は 1 つの都市「東京」**として扱います（区ごとの都市は作らない）。
- **範囲**：北緯 37°40′23″ 以南のみ（福島市・仙台市・新潟市などは範囲外）。
- `pop` は千人単位で丸めた概数で、**表示規模の決定にのみ**使います（統計値として使わないでください）。
- 座標は中心市街地（主要駅・市役所付近）の概略位置。Geolonia 住所データ（CC BY 4.0）の町丁目代表点と照合し、**全都市で市域内（最寄りの町丁目代表点から 1km 以内）**にあることを確認しました（座標値そのものは本リポジトリで作成。Geolonia データは同梱していません）。
- 一覧のソースは `data/cities.json`（id・name・pref・rank・lat・lon・pop・cores・heightScale）。太字は metro / major。

| 都道府県 | 都市 |
|---|---|
| 福島県 | 郡山、いわき、会津若松 |
| 新潟県 | 長岡、上越 |
| 茨城県 | 水戸、つくば、日立、ひたちなか、古河、土浦、取手、筑西 |
| 栃木県 | **宇都宮**、小山、栃木、足利、那須塩原、佐野 |
| 群馬県 | 高崎、前橋、太田、伊勢崎、桐生 |
| 埼玉県 | **さいたま**、川口、川越、所沢、越谷、草加、春日部、上尾、熊谷、新座、久喜、狭山、入間、朝霞、戸田、三郷、深谷、鴻巣、ふじみ野、富士見、坂戸、加須 |
| 千葉県 | **千葉**、船橋、松戸、市川、柏、市原、八千代、流山、習志野、佐倉、浦安、野田、木更津、我孫子、成田、鎌ケ谷、印西 |
| 東京都 | **東京**、八王子、町田、府中、調布、西東京、小平、三鷹、日野、立川、東村山、武蔵野、多摩、青梅、国分寺、小金井、東久留米、昭島 |
| 神奈川県 | **横浜**、**川崎**、**相模原**、藤沢、横須賀、平塚、茅ヶ崎、大和、厚木、小田原、鎌倉、秦野、海老名、座間、伊勢原 |
| 山梨県 | 甲府 |
| 長野県 | 長野、松本、上田 |
| 富山県 | 富山、高岡 |
| 石川県 | **金沢**、白山、小松 |
| 福井県 | 福井 |
| 岐阜県 | 岐阜、大垣、各務原、多治見 |
| 静岡県 | **浜松**、**静岡**、富士、沼津、磐田、藤枝、富士宮、焼津、掛川、三島 |
| 愛知県 | **名古屋**、豊田、岡崎、一宮、豊橋、春日井、安城、豊川、西尾、刈谷、小牧、稲沢、瀬戸、半田、東海、江南 |
| 三重県 | 四日市、津、鈴鹿、松阪、桑名、伊勢 |
| 滋賀県 | 大津、草津、長浜、東近江、彦根 |
| 京都府 | **京都**、宇治 |
| 大阪府 | **大阪**、**堺**、東大阪、豊中、吹田、枚方、高槻、茨木、八尾、寝屋川、岸和田、和泉、守口、箕面、門真、松原、大東、羽曳野、富田林、河内長野、池田、泉佐野 |
| 兵庫県 | **神戸**、**姫路**、西宮、尼崎、明石、加古川、宝塚、伊丹、川西、三田 |
| 奈良県 | 奈良、橿原、生駒 |
| 和歌山県 | 和歌山 |
| 鳥取県 | 鳥取、米子 |
| 島根県 | 松江、出雲 |
| 岡山県 | **岡山**、倉敷、津山 |
| 広島県 | **広島**、福山、呉、東広島、尾道、廿日市 |
| 山口県 | 下関、山口、宇部、周南、岩国、防府 |
| 徳島県 | 徳島 |
| 香川県 | 高松、丸亀 |
| 愛媛県 | **松山**、今治、新居浜、西条 |
| 高知県 | 高知 |
| 福岡県 | **福岡**、**北九州**、久留米、飯塚、大牟田、春日、糸島、筑紫野、大野城 |
| 佐賀県 | 佐賀、唐津 |
| 長崎県 | **長崎**、佐世保、諫早 |
| 熊本県 | **熊本**、八代 |
| 大分県 | **大分**、別府 |
| 宮崎県 | 宮崎、都城、延岡 |
| 鹿児島県 | **鹿児島**、霧島、鹿屋 |
| 沖縄県 | **那覇**、沖縄、うるま、浦添 |

### 11.5 新幹線駅データ（東京〜鹿児島中央・全 46 駅）

| 路線 | 駅（太字＝主要駅） |
|---|---|
| 東海道新幹線 | **東京**・品川・**新横浜**・小田原・熱海・三島・新富士・静岡・掛川・浜松・豊橋・三河安城・**名古屋**・岐阜羽島・米原・**京都**・**新大阪** |
| 山陽新幹線 | **新大阪**・新神戸・西明石・姫路・相生・**岡山**・新倉敷・福山・新尾道・三原・東広島・**広島**・新岩国・徳山・新山口・厚狭・新下関・小倉・**博多** |
| 九州新幹線 | **博多**・新鳥栖・久留米・筑後船小屋・新大牟田・新玉名・**熊本**・新八代・新水俣・出水・川内・**鹿児島中央** |

- 列車種別ごとの停車駅ではなく、**区間内に存在する新幹線駅すべて**です（新大阪・博多は 2 路線に属する 1 駅）。
- 表示：白いホーム板（線路の向きに回転）＋ピン。一般駅は青、**主要駅は金色で一回り大きい**（巨大にはしない）。全駅で draw call 2。
- データ形式（`data/stations.json`）:

```js
{ "id": "tokyo", "name": "東京", "type": "station", "lat": 35.6812, "lon": 139.7668,
  "lines": ["tokaido"], "major": true, "seq": 0 }
```

  `seq` は東京 = 0 → 鹿児島中央 = 45 の並び順。`lines` には各路線の `id`・正式名・起終点・駅 id 列も入っています。
- 座標：在来線と同じ位置にある駅は公開駅データとの照合で 0.2km 以内であることを確認。新幹線単独駅（新富士・岐阜羽島・新尾道・東広島・新岩国・新大牟田・新玉名）は地図上の位置から作成（誤差 数百 m 程度）。
- 営業キロは収録していません（ルート上の km は将来のルート折れ線から `attachStationsToRoute()` で求めます。§11.10）。

### 11.6 ランドマーク一覧（17 件）

| 地域 | ランドマーク | モデルの特徴（シルエット） | 表示距離 |
|---|---|---|---|
| 東京 | 東京スカイツリー | 白く細長い塔、2 つの展望台、長いアンテナ | 460km |
| 東京 | 東京タワー | 赤白の帯の角錐台＋4 本脚、メイン/トップデッキ | 460km |
| 東京 | 浅草寺 | 朱色の本堂・五重塔・宝蔵門・仲見世・雷門（大提灯） | 190km |
| 名古屋 | 名古屋城 | 白壁・緑青の屋根・金鯱の天守と小天守 | 190km |
| 名古屋 | JRセントラルタワーズ | 駅ビル低層部の上のツイン円筒タワー | 460km |
| 京都 | 京都タワー | 白い円筒の塔＋赤い展望室、タワービル | 460km |
| 京都 | 金閣寺 | 鏡湖池のほとりの金色の三層楼閣・鳳凰 | 190km |
| 大阪 | 天保山大観覧車 | 大型観覧車（スポーク・色とりどりのゴンドラ・A 字脚） | 190km |
| 堺 | 大仙陵古墳 | **上空から前方後円墳と分かる**三段の墳丘（森）と三重の濠 | 460km |
| 兵庫 | 明石海峡大橋 | 吊橋（主塔 2・主ケーブル・ハンガー）**本州（垂水）–淡路島** | 460km |
| 兵庫 | 姫路城 | 姫山の上の白漆喰の連立式天守（大天守＋小天守 3） | 460km |
| 岡山 | 吉備津神社 | 比翼入母屋造の本殿・拝殿と、斜面に沿って下る長い回廊 | 190km |
| 岡山・香川 | 瀬戸大橋 | 島伝いの吊橋・斜張橋・トラス橋の連続 **本州（児島）–四国（坂出）** | 460km |
| 広島 | 厳島神社 | **海上の大鳥居**（両部鳥居）を象徴的に大きく、高床の朱の社殿 | 460km |
| 関門海峡 | 関門橋 | 吊橋 **本州（下関）–九州（門司）** | 460km |
| 福岡 | 福岡タワー | ハーフミラーの細長い三角柱 | 460km |
| 熊本 | 熊本城 | 黒い下見板の大天守・小天守、反りのある石垣 | 460km |

- 橋のラベルには「本州 – 淡路島」のように**結んでいる陸地**を 2 行目に表示します。
- `data/landmarks.json` の `path` は両岸〜中間の島の緯度経度、`spans` は区間ごとの構造（吊橋・斜張橋・トラス、主塔の位置・高さ）。

### 11.7 ランドマークの簡略化方針

- **すべて Three.js の基本形状（箱・円柱・円錐台・トーラス・押し出し形状）を組み合わせたオリジナルの簡略モデル**です。外部の 3D モデル・画像・テクスチャは一切使っていません。
- 写実より**遠景でのシルエットと色**を優先（スカイツリーの細さ、東京タワーの赤白、名古屋城の緑青と金鯱、熊本城の黒、金閣の金、鳥居の朱など）。
- 大きさ：塔はおおむね**地形と同じ縦 3 倍 × 1.2〜1.4 程度**（スカイツリー 634m → 高さ 2.3 = 地形換算 約 770m）、小さな建物（金閣・鳥居など）は 6〜30 倍に誇張。
  ただし最大でも富士山（Y≒11）の 1/4 未満で、都市全体より大きくはなりません。
- 大仙陵古墳は建築物ではなく、**地表に張り付いた低い板の重なり**（濠＝水色、墳丘＝濃淡の緑）。水平約 2 倍で MAP VIEW から形が読めます。
- 各モデルは部品を `GeoBuilder`（`js/meshkit.js`）で頂点カラー付き 1 ジオメトリに結合し、共有マテリアル 1 枚で描画（1 件 = draw call 1、三角形 60〜約 4,200）。
- 生成はカメラが表示距離 + 40km 以内に入ってから（その地点の詳細標高を読み込んだ後）。地表の高さが変われば自動で置き直します。

### 11.8 ラベルの距離制御

既存の HTML ラベル方式（重なったら優先度の低い方を隠す）をそのまま拡張しています。

| 距離 | 表示されるもの |
|---|---|
| 広域（〜3400km） | 既存の主要地名＋大都市（metro）＋主要駅（〜700km）＋大型ランドマーク（〜420km） |
| 中距離（〜300km） | 地方中枢・30万人以上の都市・ランドマーク |
| 近距離（〜170km） | その他の都市・全駅（〜150km）・小さなランドマーク（〜120km） |

- 重なり時の優先度：大都市 > 主要駅 > 大型ランドマーク > 地方中枢 > 一般都市 > 一般駅。
  ただし**近距離（駅 70km・ランドマーク 40km 以内）では駅名・ランドマーク名を都市名より優先**。
- 既存 `places.json` に同じ都市のラベルがある場合（東京・大阪など）は二重に作りません。
- ラベル DOM は全部で約 310 個ですが、同時に表示されるのは通常 10〜50 個程度。距離外のものは投影計算も省略し、地表高さの再計算は 20 フレームに 1 回です。

### 11.9 パフォーマンス

ヘッドレス Chrome（SwiftShader＝ソフトウェア描画のため FPS は参考外）で計測した描画負荷：

| 視点 | draw call | 三角形 | 描画中の建物 |
|---|---|---|---|
| 全体俯瞰 | 88（v1: 86） | 約 19.7 万（v1: 19.4 万） | 0（市街地色のみ） |
| 東京付近 | 58 | 約 15.6 万 | 約 1,900 |
| 名古屋〜東海 | 100 | 約 22.5 万 | 約 1,400 |
| 関西 | 88 | 約 22.0 万 | 約 1,200 |
| 中国地方 | 70 | 約 15.1 万 | 約 80 |
| 北部九州 | 85 | 約 22.1 万 | 約 750 |
| 鹿児島 | 43 | 約 16.8 万 | 約 700 |
| 沖縄 | 25 | 約 12.6 万 | 約 30 |
| 東京都心（高度 12km） | 41 | 約 25.7 万 | 約 13,900 |
| 名古屋（高度 11km） | 48 | 約 17.7 万 | 約 5,200 |
| 京都・大阪 | 62 | 約 19.6 万 | 約 2,100 |
| 岡山・瀬戸大橋 | 61 | 約 19.8 万 | 約 1,600 |
| 広島・宮島 | 85 | 約 23.5 万 | 約 1,400 |
| 関門海峡・福岡 | 68 | 約 18.6 万 | 約 800 |
| **最も重い例**：東京タワー付近を高度 1.2km から | 76 | 約 32.7 万 | 約 15,500 |

- 全国の建物は生成済みのものをすべて合わせて約 4.8 万棟（133 タイル）。遠いタイルは描かない／高い建物だけ描くので、通常の視点では数百〜2 千棟程度。
- ランドマークの三角形は 1 件 60（福岡タワー）〜約 4,200（瀬戸大橋）。

- 追加のテクスチャ・3D モデルファイルなし。追加ロード量は JSON 約 60KB ＋ JS 約 65KB。
- マテリアル追加は 4 枚（建物・駅ホーム・駅ピン・ランドマーク）。影は引き続き未使用。
- InstancedMesh 数 = 都市タイル数（生成済みのもののみ。全国で 133）＋ 駅 2。各タイルは frustum culling 対象。
- 情報パネルの **CITY** 行に「描画中の建物数 / 表示中の都市タイル数」を表示。`B` キーで建物だけ消して差を比較できます。
- 重くなる場合の調整箇所（`js/cities.js` 冒頭）：`LOD_FULL`（全建物を描く距離）、`LOD_HIDE`（建物を消す距離）、`CELL`（格子間隔＝密度）。

### 11.10 将来の DHT EXPRESS との接続

```js
import { GeoPolyline, attachStationsToRoute } from './js/route.js';

// 1) 東京→鹿児島中央の線路の緯度経度列（将来用意する）からルートを作る
const route = new GeoPolyline(ROUTE_LATLON, { totalKm });

// 2) 駅にルート上の km を付ける（到着イベントの判定用）
const nodes = attachStationsToRoute(route, DHT.stations.list);
//    nodes[i] = { id, name, major, seq, lat, lon, routeKm, offsetKm, ... }

// 3) 進行（DHT 1回 = 1km）ごとに
const p = route.getPointAtKm(progressKm);          // 列車の位置・向き
const arrived = nodes.filter((s) => prevKm < s.routeKm && s.routeKm <= progressKm);
arrived.forEach((s) => s.major ? bigArrivalEvent(s) : smallArrivalEvent(s));

// ランドマーク通過も同様に
const lm = DHT.landmarks.getById('akashi-kaikyo-bridge');
const lmKm = route.locate(lm.lat, lm.lon).km;
```

| 使いたいもの | 参照先 |
|---|---|
| 駅一覧（順番付き） | `DHT.stations.list`（seq 順）、`DHT.stations.getById('hakata')`、`DHT.stations.major` |
| 駅の緯度経度列 | `DHT.stations.latLons()` |
| ランドマーク | `DHT.landmarks.items`、`DHT.landmarks.getById(id)`（`mesh` はモデル） |
| 都市 | `DHT.cities.cities`（id・name・rank・lat・lon・x・z・半径 r） |
| Raycaster | 駅 `mesh.userData.items[instanceId]`、ランドマーク `mesh.userData`（id, name, type, lat, lon）、建物 `DHT.cities.cities[mesh.userData.cityOf[instanceId]]` |
| ルート上の km | `route.locate(lat, lon)` → `{ km, offsetKm }`（`route.js` に追加） |

今回は列車・走行ルート・到着イベント・ポップアップは**実装していません**（データと API だけ用意）。

### 11.11 使用データとライセンス（v2 追加分）

| データ | 内容 | 出典・ライセンス |
|---|---|---|
| `data/cities.json` | 都市名・概略座標・人口概数・ランク | 本リポジトリで作成（CC0 相当）。人口は 2020 年国勢調査（総務省統計局）を参考にした概数。座標の検証に Geolonia 住所データ（CC BY 4.0、同梱なし）を使用 |
| `data/stations.json` | 駅名・概略座標・路線 | 本リポジトリで作成（CC0 相当）。座標の検証に公開駅データを使用（同梱なし） |
| `data/landmarks.json` | 名称・概略座標・橋の経路 | 本リポジトリで作成（CC0 相当） |
| `js/landmarks.js` のモデル | 基本形状の組み合わせ | 本リポジトリで作成したオリジナル（外部モデル・テクスチャ不使用） |

- 名称や緯度経度は事実情報で、外部データセットそのものは再配布していません。
- 外部 API への常時通信はなく、すべてリポジトリ内の静的ファイルで動作します（GitHub Pages のサブパスでも相対パスで動作）。

---

## 12. 飛空艇操作・湖沼・河川（v3 追加）

### 12.1 EXPLORE VIEW（飛空艇操作）

「FPS の自由カメラ」から「日本列島の上を飛ぶ飛空艇」に作り直しました（`js/controls.js` の `ExploreController`）。**MAP VIEW（`MapController`）は一切変更していません**（左ドラッグ回転・右ドラッグパン・ホイールズーム・プリセット・慣性はそのまま）。

| 考え方 | 実装 |
|---|---|
| Yaw ＝ 進行方向 | `A/D`・`←/→` は機首方位の旋回だけ（ストレイフ廃止）。マウスの左右も同じ Yaw を回す（見ている方向へ飛ぶ） |
| Pitch ＝ 視線だけ | マウスの上下は視線のみ。`W` は Pitch に関係なく**水平**に進むので、地面を見下ろしても突っ込まない |
| 高度 ＝ 独立操作 | `Q` 下降・`E` 上昇（`Space` も上昇） |
| 固定速度 | ホイールでの速度変更は廃止。`Shift` だけで高速化 |
| 慣性なし | 押せば即移動・離せば即停止。旋回だけ 0.07 秒程度のなめらかさ |

定数（`js/controls.js` 冒頭の `AIRSHIP`。1 world unit = 1 km）：

| 定数 | 値 | 内部速度 |
|---|---|---|
| `CRUISE_KMH` 水平（通常） | 30,000 km/h | 30000 / 3600 = **8.333… units/s** |
| `BOOST_KMH` 水平（Shift） | 90,000 km/h | 90000 / 3600 = **25 units/s** |
| `CLIMB_KMH` 垂直（通常） | 10,000 km/h | **2.777… units/s** |
| `CLIMB_BOOST_KMH` 垂直（Shift） | 30,000 km/h | **8.333… units/s** |
| `YAW_DEG_PER_SEC` 旋回 | **72°/s**（90° ≒ 1.25 秒、Shift の影響なし） | 30,000 km/h での旋回半径 約 6.6km |
| `MIN_AGL` 最低高度 | **1.0 km**（1,000m） | 周囲 `PROBE_R` = 0.8km の最も高い地表から測る |
| `LOOKAHEAD` 先読み | 1.5・3・5 km 先 | 山が迫ると最大 14 units/s で前もって上昇 |
| `MOUSE_SENS` | 0.0022 rad/px（v2 と同じ） | X・Y とも符号を反転 |
| `PITCH_LIMIT` | ±1.5 rad（±86°） | カメラが上下反転しない |

- 速度はすべて `deltaTime` 基準（`位置 += 速度 × dt`）なので FPS に依存しません。`main.js` では EXPLORE VIEW だけ dt の上限を 0.25 秒にしてあり、**4fps 以上なら実時間どおり**に進みます（MAP VIEW・カメラ移動は従来どおり 0.1 秒）。
- 旋回角速度 72°/s は、30,000 km/h（8.3 km/s）で飛びながら「急すぎず、しかし本州の向きに沿って曲がる・湾を回り込む」のに 1〜2 秒で済む値として選びました。90,000 km/h でも同じ角速度なので、高速時は大きな弧になります。
- 高度の扱い：HUD の **ALT は「対地高度（world unit = km）」**で、v2 と同じ定義です（地形の縦 3 倍誇張とは独立した、カメラの高さ）。最低高度 1.0 は周囲 0.8km で最も高い地表を基準にしているため、山腹では ALT 表示が 1.0 km より大きくなることがあります。
- 富士山（Y ≒ 11.3）・北アルプスなどの高い山に向かって飛んでも、毎フレーム「最低高度 1km」＋「進行方向の先読み上昇」でカメラが山の内部に入ることはありません（§12.11 で毎フレーム検証）。
- HUD の SPD は水平速度：飛行中は **30,000 km/h**（Shift 中 **90,000 km/h**）、停止中は 0 km/h。垂直速度は表示しません。
- MAP VIEW から切り替えたとき、または低い所で EXPLORE VIEW に入ったときに 1km より低ければ、毎秒 20 units でなめらかに 1km まで上昇します（地表には潜りません）。

### 12.2 収録した湖沼（20）

| 湖沼 | 面積（形状） | 水面標高（このステージ上） | 備考 |
|---|---|---|---|
| 霞ヶ浦 | 239 km² | 123 m | 西浦。土浦入・高浜入の 2 つの入江 |
| 北浦 | 61 km² | 84 m | |
| 浜名湖 | 87 km² | 81 m | 引佐細江・猪鼻湖・村櫛半島 |
| 中海 | 141 km² | 92 m | 大根島を「島（穴）」として表現 |
| 宍道湖 | 92 km² | 70 m | 斐伊川が西端に流入 |
| 諏訪湖 | 15 km² | 305 m | 天竜川の起点 |
| 中禅寺湖 | 13 km² | 1,918 m | |
| 池田湖 | 12 km² | 145 m | 開聞岳の北 |
| 桧原湖 | 18 km² | 574 m | 北緯 37°40′ の北限付近（南半分がステージ内で見える） |
| 印旛沼 | 14 km² | 115 m | 西印旛沼〜北印旛沼を 1 つの細長い形で |
| 涸沼 | 14 km² | 117 m | |
| 富士五湖：本栖湖 | 5.8 km² | 307 m | **5 湖はそれぞれ別の形状・別メッシュ範囲** |
| 富士五湖：精進湖 | 1.4 km² | 440 m | |
| 富士五湖：西湖 | 2.9 km² | 488 m | |
| 富士五湖：河口湖 | 9.2 km² | 606 m | |
| 富士五湖：山中湖 | 8.4 km² | 958 m | 相模川（桂川）の起点 |
| 芦ノ湖 | 9.0 km² | 682 m | 箱根の火山体の中のくぼ地 |
| 東郷池 | 4.5 km² | 329 m | |
| 湖山池 | 5.6 km² | 144 m | |
| 猪苗代湖 | 128 km² | 1,143 m | |

- **水面標高は実際の湖面標高ではありません。** 標高が手続き生成（§4.2）のため、湖の周囲の地形の下位 20% 値を水面にし、地形の方を湖に合わせて切土・盛土しています（実際の値に合わせると、地形によっては湖が宙に浮いたり地中に埋まったりするため）。
- 琵琶湖は v1 から地形データ（Natural Earth）側で水面として表現済みのため、形状はそのままで**ラベルだけ**追加しました。広域では「富士五湖」のまとめラベル、近づくと各湖のラベルに切り替わります。

### 12.3 収録した河川（26 本の本流）

信濃川（千曲川）・利根川・阿武隈川・木曽川・天竜川・阿賀野川（阿賀川）・四万十川・江の川・吉野川・荒川・大井川・斐伊川・那珂川・常願寺川・神通川（宮川）・庄川・淀川（瀬田川・宇治川）・紀の川（吉野川〈奈良〉）・長良川・矢作川・安倍川・富士川（釜無川）・酒匂川・相模川（桂川）・多摩川・江戸川

- 支流網は含みません（本流のみ）。源流→河口の向きで 1 本の折れ線。
- 北限より北へ流れる **信濃川（長岡の北）・阿賀野川（会津盆地の西）・阿武隈川（二本松の北）** は、地形が海へ沈んでいく北緯 37.74° でいったん終わります。
- 天竜川は諏訪湖から、相模川は山中湖から、淀川は琵琶湖（瀬田）から流れ出し、斐伊川は宍道湖に流れ込みます。
- 川幅（表示）は源流 0.15km → 河口 0.35〜0.6km に広がります（実際より太め。1km 以上の高さから見えるように誇張。ただし運河のようにはしない）。

### 12.4 水域の描画方式

| 要素 | 描き方 | コスト |
|---|---|---|
| 湖 | 全 20 湖を 1 つの BufferGeometry に結合した水平な面（`ShapeUtils.triangulateShape`、島は穴） | **draw call 1**・203 三角形 |
| 河川 | 中心線の左右に川幅/2 ずつ広げた**リボン（三角形ストリップ）**を全 26 河川で 1 つに結合 | **draw call 1**・約 3,600 三角形 |
| マテリアル | 湖 1 枚・川 1 枚（`MeshPhongMaterial`、フォグ・ライト共通） | テクスチャなし |
| 地形の LOD 対応 | 河川の頂点に「詳細地形用の水面高」「粗地形（4km）用の高さ」の 2 つを持たせ、粗タイルごとの詳細化フラグ（16×16 の小さなテクスチャ）を頂点シェーダで参照して切り替え | ジオメトリの作り直しなし |

- 色：海（`#1f6a96` 半透明＋海底色）とケンカしないよう、湖は少し明るい青緑 `#2f7fa6`、川はさらに明るい `#3f8fb8`。不透明なので並べ替えの問題も起きません。
- 湖・川は別グループ `water`（`DHT.water.group`）。`B` キー（都市）とは独立。
- 全体で頂点 約 7,300・三角形 約 3,800。frustum culling は 1 メッシュ単位（2 つしかないので実質コストなし）。

### 12.5 地形との干渉対策（`tools/water.py`）

手続き生成の地形に青い板を置くだけだと、丘が湖面を突き抜けたり、川が山を登ったりします。そこで地形データ（`data/terrain/`）を**事前生成の段階で加工**しています（JS の実行時処理は増えません）。

**湖**
1. 湖の範囲と、1km 格子のセルが湖に掛かる範囲（湖岸から 1.45km）の地形を **水面 − 7m の平坦面**にならす（切土・盛土）。
2. その外側は、高低差に応じて 2〜8km かけて元の地形へなめらかに戻す。
3. 粗い地形（4km 間隔）も同様にならす（遠景・全体俯瞰で湖が地形に埋もれない）。
4. → 湖面の下に必ず地形が 7m（Y で 0.021）以上あるので、**Z ファイティングも突き抜けも起きません**（対数深度バッファの精度に対して十分な差）。

**河川**
1. 流路を 0.25km 間隔に細分化（Catmull-Rom で滑らかに）。
2. 各点で「左右 1.2km の断面の最低標高」を取り、**上流から下流への累積最小値**を水面高にする（＝**水面は必ず下流に向かって単調に下がる。山を登らない**）。2km 窓で平滑化した後もう一度単調化。
3. 水面の下限は陸上で 25m、海に注ぐ川は河口 4km で 7m まで下げる（低地を掘り過ぎて、地形色が海岸の砂色の帯にならないように）。下限も下流へ単調なので、水面の単調性は保たれます。
4. 流路沿いの地形を「前後 ±1km の水面の最小値 − 6m」まで掘り下げ、両側は掘った深さに応じて 2〜7km の幅で元の地形へ戻す（谷になる）。水面の下限より低い低地だけは最大 +25m まで盛る（自然堤防程度。海・湖の湖底は埋めない）。
5. 河口は、最後の向きのまま流路を延長して地形が海面に達した所で終わる（河口がわずかに内陸で切れない）。陸の川沿いは海面下にしない（海が入り込まない）。
6. 湖は先に処理した隣の湖（富士五湖どうし、霞ヶ浦と北浦など）の湖底を高くしないよう、加工済みの地形に対して順に適用します。

**検証**（`data/terrain` と `data/water.json` を突き合わせた数値チェック）
- 20 湖すべてで、湖面ポリゴン内（50m 間隔でサンプリング）の地形の最高点が水面より **6.6〜7.4m 低い**（突き抜け 0 件）。
- 26 河川すべてで、リボンの中心と両岸（各区間 12 点）の地形が水面より低い（最も近い所でも 1.2m 下、それ以外は 4.7m 以上下）。
- 26 河川すべてで、水面標高が上流→下流で一度も上がらない（単調減少）。

- 地形が実際の谷筋と一致していない所（例：木曽谷、江の川が中国山地を横切る所、紀の川上流）では、川が深い谷を刻む形になります。**流路は地理的に正しい位置を優先し、地形の方を川に合わせて削る**という妥協点です（最大 700〜1,100m の掘り込み）。
- 加工で変わった頂点は詳細地形全体の約 3.1%。湖・川から離れた地形は v2 と 1m 単位で同一です（`--no-water` で v2 と完全に同じ地形を再生成できることを確認済み）。
- 地形の再生成：`python3 tools/build_terrain.py --src ../src_data --out data/terrain`（§10 の手順に `ne_10m_rivers_lake_centerlines.geojson` を追加）。湖・河川の定義は `tools/water_defs.json`。

### 12.6 データの作り方・出典・ライセンス

| データ | 出典 | ライセンス | 商用利用 | 再配布 | 加工内容 |
|---|---|---|---|---|---|
| 利根川の流路 | Natural Earth `ne_10m_rivers_lake_centerlines`（https://github.com/nvkelso/natural-earth-vector） | **パブリックドメイン** | 可 | 可（条件なし） | 0.25km に細分化・平滑化、水面高と川幅を付与、簡略化 |
| 利根川以外の 25 河川の流路 | **本リポジトリで作成**（下記の方法） | **CC0** として扱えます | 可 | 可 | 同上 |
| 20 湖沼の形状 | **本リポジトリで作成**（下記の方法） | **CC0** として扱えます | 可 | 可 | 三角形分割 |
| 水面標高・地形の加工 | `tools/water.py` による計算結果 | CC0 | 可 | 可 | — |

**作成方法（利根川以外）**
- 一般に公開されている地図（地形図・道路地図など）の知識をもとに、各河川の**源流・主要な通過地点（市町村・合流点・峡谷・河口）**の緯度経度を、本流に沿って 6〜29 点（平均約 12 点）ずつ手で置き、Catmull-Rom 曲線で滑らかにつないでいます。湖も同様に、湖岸の特徴的な地点（入江・半島・流出口）を 4〜29 点で囲んでいます。
- 検証は、Natural Earth の海岸線（パブリックドメイン）と本リポジトリの都市・駅座標（`cities.json`・`stations.json`）に重ねた確認図で行いました（例：天竜川が浜松の東を通る、多摩川が府中・調布の南を通る、荒川が熊谷の南を通る、四万十川が江川崎で南へ曲がる など）。
- 精度はおおむね **0.5〜2km**（ステージの地形 1km 格子と同程度）。GIS レベルの精密さではありません。
- 公的な水系データ（国土数値情報・地理院ベクトルタイル・OpenStreetMap 等）は、作業環境からダウンロードできなかったこと、また **ライセンス表記・継承義務を増やさない**ために使っていません。OpenStreetMap 由来のデータ（ODbL）は一切含みません。
- 将来、国土数値情報（河川 W05・湖沼 W09 など）へ差し替える場合は、`tools/water_defs.json` の `line` / `rings` を置き換えて `build_terrain.py` を再実行するだけです（出典表記の追加を忘れずに）。

### 12.7 都市メッシュとの水域マスク

- `cities.js` の建物配置ループに **水域判定 `waterMask(x, z, 0.22)`** を追加しました（`water.isWater()` を `cities.setWaterMask()` で登録）。
- 判定する場所は、既存の「海（標高 2m 未満・四隅が 0.5m 未満）」「急斜面」「駅・ランドマーク周辺」と同じ並び。**湖面・川面の上と、水際から 0.22km 以内のセル**（格子 0.37km の半分＋余裕）には建物を作りません。
- 判定は 8km バケットの空間ハッシュ（湖は外接矩形 → 多角形内外・岸までの距離、川は線分までの距離 − 川幅/2）。1 チャンク生成あたりの増加時間はわずかで、既存の 5ms/フレームの生成予算に収まっています。
- 駅・ランドマークの位置は変更していません。湖・川のための地形の加工は駅・ランドマークから離れており、表示位置は従来どおり地表の高さから自動で決まります。

### 12.8 ラベル

既存の重なり回避（`labels.js`）にそのまま統合しました。優先度は **ランドマーク・主要駅 > 都市 > 湖沼 > 河川**。

| 種類 | 表示距離 | 優先度 |
|---|---|---|
| 主要湖（霞ヶ浦・浜名湖・宍道湖・中海・猪苗代湖・琵琶湖・「富士五湖」まとめ） | 〜420 km | 1.75 |
| その他の湖（北浦・諏訪湖・芦ノ湖・中禅寺湖 など） | 〜170 km | 1.5 |
| 小さな湖（東郷池・湖山池・本栖湖・精進湖・西湖） | 〜75 km（富士五湖の各湖は 〜95 km） | 1.3 |
| 「富士五湖」まとめラベル | 95〜420 km（近づくと各湖名に切り替え） | 1.75 |
| 河川名 | 〜55 km（近距離のみ。140km 超の川は上流寄り・下流寄りの 2 か所） | 0.8 |

- `labels.js` に `minDist`（これより近いと出さない）を追加しただけで、既存ラベルの距離・優先度は変更していません。
- ラベルの見た目：湖は青い札、川は背景なしの白い文字（都市名より控えめ）。

### 12.9 データ構造（将来のクリック対象）

```js
// data/water.json
{ "lakes": [ { "id": "lake-kasumigaura", "name": "霞ヶ浦", "nameEn": "Kasumigaura", "type": "lake",
               "rank": 1, "levelM": 122.6, "areaKm2": 238.9, "center": [lat, lon], "rings": [[[lat, lon], …]] }, … ],
  "rivers": [ { "id": "river-shinano", "name": "信濃川", "nameEn": "Shinano", "type": "river",
                "widthKm": 0.6, "lengthKm": 251.0, "points": [[lat, lon, 水面標高m, 川幅km], …] }, … ],
  "labels": [ { "id": "lake-biwa", "name": "琵琶湖", "type": "lake", … } ] }
```

| 使いたいもの | 参照先 |
|---|---|
| 湖・河川の一覧 | `DHT.water.lakes` / `DHT.water.rivers` / `DHT.water.items`（id・name・type・lat・lon） |
| Raycaster | `DHT.water.lakeMesh` / `DHT.water.riverMesh`。`mesh.userData.items[mesh.userData.triItem[faceIndex]]` でどの湖・川か分かる |
| 水上かどうか | `DHT.water.isWater(x, z, marginKm)` |

### 12.10 パフォーマンス（v2 → v3）

ヘッドレス Chrome（SwiftShader＝ソフトウェア描画）で、v2 と v3 を同じスクリプト・同じ待ち時間で計測しました（各プリセットへ移動 → 6 秒待って 1 フレーム描画）。

| 視点（MAP VIEW プリセット） | draw call v2 → v3 | 三角形 v2 → v3 | CITY（描画中の建物）v2 → v3 |
|---|---|---|---|
| 全体俯瞰 | 88 → 90 | 19.7 万 → 20.1 万 | 0 → 0 |
| 東京付近 | 44 → 51 | 14.9 万 → 15.7 万 | 536 → 951 |
| 名古屋〜東海 | 100 → 103 | 22.5 万 → 22.8 万 | 1,423 → 1,402 |
| 関西 | 88 → 90 | 22.0 万 → 22.4 万 | 1,213 → 1,203 |
| 中国地方 | 70 → 72 | 15.1 万 → 15.5 万 | 82 → 82 |
| 北部九州 | 85 → 87 | 22.1 万 → 22.5 万 | 746 → 746 |
| 鹿児島 | 43 → 44 | 16.8 万 → 16.8 万 | 700 → 700 |
| 鹿児島〜奄美 | 47 → 49 | 10.3 万 → 10.7 万 | 0 → 0 |
| 沖縄 | 25 → 25 | 12.6 万 → 12.6 万 | 32 → 32 |
| 東京都心 | 41 → 43 | 25.8 万 → 25.7 万 | 13,803 → 13,198 |
| 名古屋 | 49 → 51 | 18.1 万 → 18.4 万 | 5,369 → 5,234 |
| 京都・大阪 | 62 → 64 | 19.9 万 → 20.3 万 | 2,114 → 2,083 |
| 岡山・瀬戸大橋 | 63 → 65 | 21.8 万 → 22.1 万 | 1,678 → 1,665 |
| 広島・宮島 | 86 → 88 | 23.8 万 → 24.2 万 | 1,417 → 1,412 |
| 関門海峡・福岡 | 70 → 72 | 21.2 万 → 21.6 万 | 781 → 781 |
| 熊本 | 51 → 52 | 19.7 万 → 19.7 万 | 1,641 → 1,641 |

- **draw call は湖・川の 2 つだけ増加**（全体で +2。沖縄など水域が視野外なら +0）。三角形は最大 +約 3,800（全 26 河川・20 湖ぶん）。
- 東京付近の差（44 → 51、建物 536 → 951）は、計測時点で生成を終えていた都市チャンク数の違いです（都市チャンクの生成は 1 フレーム 5ms ずつ。同じ v3 の 1 回目の計測では 47・526）。
- CITY（建物数）は、水上・河岸に建てなくなった分だけ少し減ります（東京都心 13,803 → 13,198 ＝ 荒川・隅田周辺・多摩川沿いなど約 4%）。
- 追加の配信データ：`data/water.json` 約 71KB、`js/water.js` 約 18KB。地形データのファイル数・サイズは v2 と同じ（中身の標高だけ加工）。テクスチャ・モデルの追加なし。マテリアル +2（湖・川）。
- **FPS**：この QA 環境はソフトウェア描画のため絶対値は参考外ですが、同条件で v2 と v3 の EXPLORE VIEW を比べて差はありませんでした（どちらも 4〜7fps）。実 GPU（v2 で 60fps）での負荷増は draw call +2・三角形 +2% 未満です。
- 都市の水域マスク：東京・大阪・名古屋・土浦・浜松・松江・徳島・富山・水戸・静岡を巡って全国の生成済み建物 **44,784 棟を検査し、湖面・川面の上の建物は 0 棟**。


### 12.11 QA 結果

ローカル HTTP サーバー（`python3 -m http.server`）＋ Chromium（Playwright。マウス視点はポインタロックが正しく動くよう Xvfb 上の**ヘッド付き**ブラウザ）で、**実際のキー入力・マウス移動・ホイール**を送って確認しました。速度は「ゲーム内時間（各フレームの移動量の合計 ÷ dt の合計）」と「実時間」の両方で計測しています（実時間はソフトウェア描画で 4〜5fps のため、dt 上限 0.25 秒に掛かったフレームの分だけ低めに出ます）。

**EXPLORE VIEW 操作：40 / 40 PASS**

| 項目 | 結果 | 実測値 |
|---|---|---|
| MAP VIEW：ホイールズームが従来どおり動く | ✅ PASS | distBefore=260, distAfter=159.2 |
| `2` キーで EXPLORE VIEW | ✅ PASS | aglKm=3.2 |
| 切替直後の高度 1km 以上 | ✅ PASS | aglKm=3.2 |
| 操作説明が飛空艇操作（ホイール・基準速度の記載なし） | ✅ PASS |  |
| クリック → マウス視点 ON（ポインタロック） | ✅ PASS | pointerLocked=True, dragFallback=False |
| マウス右 → 左を見る | ✅ PASS | dYawDeg=15.1, expectedDeg=15.1 |
| マウス左 → 右を見る | ✅ PASS | dYawDeg=-30.3 |
| マウス下 → 上を見る | ✅ PASS | pitchDeg=[0, 12.6] |
| マウス上 → 下を見る | ✅ PASS | pitchDeg=[12.6, -12.6] |
| マウス右下 → 左上を見上げる | ✅ PASS | dYawDeg=12.6, dPitchDeg=12.6 |
| Pitch 上限（反転しない） | ✅ PASS | pitchDeg=85.9 |
| Pitch 下限（反転しない） | ✅ PASS | pitchDeg=-85.9 |
| Esc → マウス視点解除 | ✅ PASS | pointerLocked=False |
| 解除後はマウスで視点が動かない | ✅ PASS | dYaw=0 |
| W → 機首方位へ前進 | ✅ PASS | km=20.52 |
| W の水平速度（ゲーム内時間 Σ距離/Σdt） | ✅ PASS | kmh=30000, frames=17 |
| W の水平速度（実時間） | ✅ PASS | kmh=30012, fps=6.9 |
| 地面を見下ろして W → 突っ込まず高度維持 | ✅ PASS | dyKm=0, pitchDeg=-72 |
| HUD SPD 表示（通常） | ✅ PASS | hud=30,000 km/h |
| 離すと HUD SPD 0 km/h | ✅ PASS | hud=0 km/h |
| 慣性なし（離すと即停止） | ✅ PASS | driftKm=0 |
| ↑ → 前進 | ✅ PASS | km=10.05, kmh=30000 |
| Shift+W の水平速度（ゲーム内時間） | ✅ PASS | kmh=90000 |
| Shift+W の水平速度（実時間） | ✅ PASS | kmh=88130, fps=6.3 |
| HUD SPD 表示（Shift） | ✅ PASS | hud=90,000 km/h |
| S → 後退 | ✅ PASS | km=10.34, kmh=30000 |
| ↓ → 後退 | ✅ PASS | km=10.09 |
| A → 左旋回（横移動なし） | ✅ PASS | yawDeg=128.5, degPerSecGame=71.7, movedKm=0 |
| ← → 左旋回（横移動なし） | ✅ PASS | yawDeg=112.2, degPerSecGame=71.7, movedKm=0 |
| D → 右旋回（横移動なし） | ✅ PASS | yawDeg=-106.9, degPerSecGame=-71.6, movedKm=0 |
| → → 右旋回（横移動なし） | ✅ PASS | yawDeg=-151.9, degPerSecGame=-71.7, movedKm=0 |
| Shift は旋回速度に影響しない | ✅ PASS | degPerSecGame=71.4 |
| W + A → 旋回しながら前進 | ✅ PASS | yawDeg=98, km=11.4 |
| E → 上昇 10,000 km/h | ✅ PASS | kmh=10000, wallKmh=8385 |
| Shift+E → 上昇 30,000 km/h | ✅ PASS | kmh=30000, wallKmh=25929 |
| Q → 下降 10,000 km/h | ✅ PASS | kmh=10000, wallKmh=8584 |
| Shift+Q → 下降 30,000 km/h | ✅ PASS | kmh=30000 |
| 高度 1,000m 未満へ下降しない | ✅ PASS | aglKm=1, hudAlt=1.0 km |
| ホイールで EXPLORE の速度が変わらない | ✅ PASS | kmh=30000, hud=30,000 km/h |
| 富士山へ突っ込む飛行：毎フレーム 1km 以上・山の内部に入らない | ✅ PASS | minAboveFloorKm=0.006, minAglKm=1.329, summitY=11.14, maxCamY=12.17 |

**地域ごとの飛行**（実キー入力で `E` 上昇 → `W` 前進、各地点で撮影。コンタクトシート参照）：東京周辺（荒川・江戸川・多摩川）／富士山周辺（富士五湖）／関東平野（利根川）／中部（諏訪湖〜天竜川）／関西（淀川）／山陰（宍道湖・中海）／四国（吉野川）／九州（池田湖・開聞岳）。いずれも高度 1km 以上を保ち、コンソールエラー 0 件。

**水域（MAP VIEW・EXPLORE VIEW のスクリーンショット）**：霞ヶ浦・北浦／富士五湖（5 湖が別々に見える）／芦ノ湖／諏訪湖／猪苗代湖／浜名湖／宍道湖・中海（大根島）／池田湖／利根川／信濃川／木曽川・長良川／天竜川／淀川／吉野川／四万十川。

| 確認項目 | 結果 |
|---|---|
| 地形を不自然に突き抜けていない | 数値チェックで湖 20/20・河川 26/26 とも水面より下（§12.5）。画面上も突き抜けなし |
| 水が山を登っていない | 全河川で水面標高が単調減少（§12.5） |
| 都市建物が水上に大量生成されていない | 44,784 棟中、水上 0 棟（§12.10） |
| ラベルが過密になっていない | 広域では主要湖のみ（例：関東広域で湖ラベル 3〜4 個）、河川名は 55km 以内だけ。既存の重なり回避で都市名・駅名が優先 |
| MAP VIEW / EXPLORE VIEW の双方で認識できる | コンタクトシート（湖沼・河川・飛行）参照 |
| コンソールのエラー・警告 | 0 件（全 QA スクリプト） |

QA の画像は `qa/`（ZIP 内、配信には不要）にまとめてあります：`contact_lakes.jpg`・`contact_rivers.jpg`・`contact_flight.jpg`。

---

## 13. 実測 DEM による地形（v4）

### 13.1 目的と結果

v3 までの標高は「主要な山脈・火山・平野の位置と概略標高をパラメータで置き、ノイズで補う」手続き生成でした。大きな山脈は表現できていましたが、**御坂山地・房総丘陵・三浦丘陵・丹沢の尾根・鈴鹿・六甲などの地域スケールの山地・尾根・盆地の情報がそもそも存在しない**ことが問題でした（高さ倍率の問題ではない）。

v4 では陸地の標高を **実測 DEM（Copernicus DEM GLO-90）** に置き換えました。**垂直倍率は v3 と同じ 3 倍のまま**、高さの誇張は一切増やしていません。

- **御坂山地**：甲府盆地（約 280m）と河口湖（湖面 831m）の間に、1km 格子で 1,480〜1,640m の山地帯が連続して再現され、甲府側の低空からは富士五湖が見えなくなります（v3 では甲府盆地の縁から富士五湖まで平坦な緑地が続き、湖が丸見えでした）。
- **房総半島南部・三浦半島南部**：清澄山・鋸山・愛宕山周辺の数百 m の丘陵、三浦丘陵（大楠山など）の起伏が実データどおりに出ます。北側の平野（下総台地・横浜〜川崎の低地）との差も実データ由来です。
- 丹沢・箱根・伊豆・八ヶ岳・南／中央／北アルプス・鈴鹿・紀伊・六甲・中国・四国・九州山地も、平野・盆地との境界が実際の位置に出ます。
- 配信データ量・ファイル数・LOD 構造・draw call・三角形数は **v3 とほぼ同じ**です（§13.7）。

比較画像（同じカメラ位置・同じ FOV 55°・1280×720、左 v3 / 右 v4）：`qa/v4/compare/cmp_*.jpg`（ZIP 同梱・配信不要）

| # | 視点 | 画像 |
|---|---|---|
| 1 | 甲府盆地から富士五湖方向（低空 海抜 1,200m）**← 最重要** | `cmp_01_kofu_low.jpg` |
| 1b | 甲府盆地上空から御坂山地・富士五湖 | `cmp_02_kofu_mid.jpg` |
| 1c | 御坂山地を東から（甲府盆地＝右、富士五湖＝左） | `cmp_03_misaka_side.jpg` |
| 2 | 房総半島南部（東京湾上空・低空） | `cmp_04_boso_south.jpg` / `cmp_05_boso_low.jpg` |
| 3 | 三浦半島（横浜側から・相模湾から） | `cmp_06_miura.jpg` / `cmp_07_miura_low.jpg` |
| 4 | 丹沢・箱根 | `cmp_08_tanzawa_hakone.jpg` |
| 5 | 日本中部広域 | `cmp_09_central.jpg` |
| 他 | 伊豆／アルプス・八ヶ岳／六甲・鈴鹿・紀伊／六甲（近景）／中国山地／四国山地／九州山地／明石海峡大橋／瀬戸大橋／関門橋 | `cmp_10`〜`cmp_19` |

### 13.2 使用 DEM の選定

| 候補 | 判断 |
|---|---|
| **Copernicus DEM GLO-90**（採用） | 日本全域を 90m でカバー。実測（TanDEM-X）ベース。**全世界向けに無償公開、加工・再配布可、帰属表示のみ必要**（ライセンス本文を確認）。1°タイルの COG で、必要範囲だけを取得できる。 |
| 国土地理院 標高タイル / 基盤地図情報 DEM | 精度は最良（5m / 10m）。ただし基盤地図情報の大量複製・公開には測量法の承認手続きが関わる場合があり、本リポジトリの「事前生成した派生データを GitHub Pages で再配布する」形では条件の確認が重くなるため今回は不採用。1km 格子への縮約では 90m との差はほぼ出ない。 |
| SRTM（NASA, 3 秒角） | パブリックドメインで再配布も自由。ただし Copernicus より古く（2000 年）、急峻な山地に欠損（void）が残る。 |
| Copernicus GLO-30 | 30m。1km 格子への縮約には過剰（取得量 約 9 倍）で、得られる地形は GLO-90 とほぼ同じ。 |

> 作業環境では当初 DEM 配布元への通信が制限されていたため、許可ドメインに `copernicus-dem-90m.s3.amazonaws.com` を追加してもらい取得しました（実行時・公開時には一切アクセスしません）。

データの出典・ライセンス・クレジット表記は [§4.4](#44-標高v4copernicus-dem-glo-90) にまとめています。**DSM（建物・樹木を含む表面高）** なので、都市部は数 m〜十数 m 高めに出ますが、1km 格子・3 倍強調の広域ステージでは影響は小さく、超高層ビル・鉄塔などの細い突起は下記のオープニングで除いています。

### 13.3 処理の流れ（`tools/build_terrain.py` + `tools/dem/`）

```text
Copernicus DEM GLO-90（1°タイル 88 枚、約 150MB、開発機のキャッシュにだけ保存）
  ↓ tools/dem/copernicus.py      … Natural Earth の陸地に掛かるタイルだけ取得（海だけのタイルは存在しない）
  ↓ tools/dem/resample.py        … 64km チャンクごとに
  │   1) 3×3 画素（約 270m × 225m）のグレースケール・オープニング … DSM のビル・鉄塔など細い突起を除去
  │   2) ワールド座標（正弦図法）0.125km 間隔へ双線形で再標本化
  │   3) 1km 頂点ごとに「頂点を中心とする 1km 四方」の 64 サンプルから mean / p90 などを計算
  │   4) 尾根保存ブレンド  h = mean + 0.5 × (p90 − mean)
  ↓ build_terrain.py
  │   ・海岸線は Natural Earth のまま（陸／海の判定は v3 と同一）。陸側 0.6km で DEM 標高へなじませる
  │   ・陸の下限：海岸線上 2m → 内陸 1.5km 以上で 10m（海抜 0m 以下の干拓地なども 10m に。海面 Y=0 の板が透けない）
  │   ・海底は DEM に無いので v3 と同じ「海岸からの距離」による簡易水深（実測ではない）
  │   ・北限より北の帯は v3 と同じく海へ沈める
  │   ・ランドマーク（橋以外）の足元 0.6km を実際の地盤高にそろえる（下記 13.6）
  │   ・湖沼・河川の加工（tools/water.py、13.5）
  ↓
data/terrain/coarse.bin（4km）・hi/h_X_Z.bin（1km × 214 チャンク）・manifest.json（形式は v3 と同一）
```

- 4km の粗データは v3 では 1km データの単純な間引きでしたが、それだと 4km 未満の山地・尾根が遠景で消えるので、**1km 格子上の 5×5 で同じ尾根保存ブレンド**を取っています（海岸の頂点は間引き値を使い、海岸線は動かさない）。
- DEM が欠けた陸地（タイルが無い所）は v3 の手続き生成で補完する仕組みを残していますが、**今回の生成では補完 0 頂点**（陸地 252,183 頂点すべて DEM）。下限 10m を適用した低地の頂点は 13,994（5.5%）。
- `manifest.json` の `elevation` に DEM 名・帰属表示・縮約方法・頂点数を記録しています。

### 13.4 縮約方法の比較（`tools/dem/compare_methods.py`）

単純平均だと細い尾根が数百 m 削られ、最大値だと尖りすぎ（DSM のビルも拾う）ます。7 本の断面で 90m 原データと比べました（`qa/v4/dem_methods.md`・`qa/v4/dem_profiles.png`）。

| 断面（90m 原データの最高点） | 平均 | 中央値 | p75 | p90 | 最大値 | **尾根保存（採用）** |
|---|---|---|---|---|---|---|
| 甲府→御坂山地→河口湖（1,587m） | −190 | −178 | −110 | −80 | −28 | **−135** |
| 房総半島南部（315m） | −59 | −55 | −38 | −19 | +1 | **−39** |
| 三浦半島（138m） | −36 | −39 | −21 | −9 | +5 | **−24** |
| 六甲山地（875m） | −100 | −95 | −58 | −32 | −14 | **−67** |
| 鈴鹿山脈（1,202m） | −104 | −87 | −54 | −36 | −18 | **−73** |
| 丹沢山地（1,296m） | −100 | −88 | −32 | +24 | +104 | **−43** |
| 箱根（1,315m） | −98 | −84 | −21 | +5 | +29 | **−47** |
| 盆地・谷の最低点（7 断面） | +0〜+9 | +0〜+11 | +0〜+12 | +1〜+18 | +1〜+32 | **+0〜+13** |
| 山地（1km 平均 600m 超）の平均の水増し | 0 | +1 | +57 | +99 | +142 | **+50** |

→ **尾根保存ブレンド（平均と p90 の中間）** を採用。尾根の高さは平均より 40〜60% 多く残り、盆地を埋めず（甲府盆地 +3m）、p90・最大値のように山全体を太らせたり丹沢を実際より高くしたりしません。

### 13.5 湖沼・河川との統合（`tools/water.py` を実 DEM 対応に改修）

**湖面標高**：v3 の値は手続き地形に合わせたもの（例：猪苗代湖 1,143m、中禅寺湖 1,918m）だったので、すべて再計算しました。Copernicus DEM は水面を一定の高さに編集してあるので、**湖内の DEM 画素の最頻値＝湖面標高**として求めています（`levelSource` に方法を記録）。

| 湖 | v3（手続き地形に合わせた値） | **v4（DEM 最頻値）** | 参考：一般に公表されている湖面標高（概数） | 湖岸線 |
|---|---|---|---|---|
| 河口湖 | 606.2 | **831.0** | 約 831 | DEM 水面から再作成 |
| 山中湖 | 957.6 | **981.5** | 約 981 | DEM |
| 西湖・本栖湖・精進湖 | 488.2 / 307.0 / 440.0 | **899.0 / 899.0 / 899.0** | 約 900（3 湖はほぼ同じ高さ） | DEM（精進湖は手描き） |
| 芦ノ湖 | 682.4 | **727.5** | 約 725 | DEM |
| 諏訪湖 | 304.8 | **758.5** | 約 759 | DEM |
| 中禅寺湖 | 1,918.0 | **1,268.5** | 約 1,269 | DEM |
| 猪苗代湖 | 1,143.0 | **513.0** | 約 514 | DEM |
| 桧原湖 | 574.4 | **820.0** | 約 822 | DEM |
| 池田湖 | 145.4 | **65.0** | 約 66 | DEM |
| 霞ヶ浦・北浦・浜名湖・中海・宍道湖・印旛沼・東郷池・湖山池 | 70〜329 | **3.0**（DEM は 0m） | ほぼ 0m | 手描き（v3） |
| 涸沼 | 116.8 | **6.0**（DEM 下位 10%） | ほぼ 0m | 手描き（v3） |

- 「参考」列は検算用の概数で、データには使っていません（データの値はすべて DEM から算出）。
- 海抜 0m 付近の湖は、海面（Y=0 の板）と重ならないよう水面を 3m に置いています（周囲の低地の下限 10m より下）。
- **湖岸線**：湖面 20m 以上の内陸の湖 10 か所は、手描きの湖岸線（位置が 0.5〜1km ずれているものがあった）の代わりに **DEM の水面（湖面 ±0.6m の画素の連結成分）の輪郭**を使いました（約 40m で簡略化）。海抜 0m 付近の湖は DEM で海と区別できないので手描きのまま、精進湖は小さすぎて水面が取れないため手描きのままです。
- 湖の加工は「湖面に掛かる 1km セルの 4 隅だけを湖面 −7m にならし、外側 0.4〜1km で元の地形へ戻す」に縮小（v3 は湖岸 1.45km ＋ 2〜8km のなだらかな戻し）。湖岸 0.7km 以内でも湖面より 120m 以上高い頂点は削りません。→ **河口湖の北岸に迫る御坂山地や、芦ノ湖の東の神山などの実在の山を削らない**。
- 検証：20 湖すべてで、湖面ポリゴン内（50m 間隔）の地形の最高点が水面より 2.8〜7.2m 低い（突き抜け 0、湖面が地形に隠れる所 0%）。

**河川**：v3 では手描き流路が実際の谷から 1〜10km ずれていても、地形の方を削って川に合わせていたため、木曽川・江の川・紀の川などで 700〜1,100m 級の人工峡谷ができていました。v4 では **川を実際の谷へ合わせる** 方針に変えました。

1. **流路の谷筋補正**：手描き流路から ±7km の「回廊」の中だけで、0.25km 平均標高ラスタ上の最小コスト経路（コスト＝標高＋手描き流路からの距離のペナルティ）を源流→河口で求め、流路にします。谷底は標高が低いので経路は谷筋をたどり、回廊の外（別の流域）へは出ません。補正量は平均 0.2〜3.2km、最大 1.1〜7.2km（`water.json` の `valleySnap`）。補正前後の流路を DEM 陰影図に重ねた確認図：`qa/v4/rivers_overlay.png`（26 本すべて、別の流域へ飛んでいないことを目視確認）。
2. **水面標高**：流路の左右 ±0.5km の **実 DEM の谷底**を基準に、単調に下る水面を isotonic 回帰で求めます（v3 の「累積最小値」は上流の 1 点の誤差で下流全体を掘ってしまうため）。
3. **掘る範囲を縮小**：河床の高さへ下げるのは中心線から 0.55km（＋川幅/2）以内の頂点だけ、両側は 0.4〜1km で元の地形へ戻す（v3 は 1.45km ＋ 2〜7km）。源流から 1km ごとに最大 40m ずつしか深く掘れないようにして、源流の山頂（大台ヶ原など）を削らない。
4. 水面の下限は陸上 9m・河口 3m（v3 は 25m / 7m。実 DEM の低地の下限 10m に合わせた）。

| 河川 | v3：中心線の掘り込み最大（手続き地形） | **v4：中心線の掘り込み最大**（1km 格子 → 水面） | v4：水面が実 DEM の谷底より低い量（95 パーセンタイル） | 谷筋補正 最大 |
|---|---|---|---|---|
| 信濃川 | 341 | **317** | 37 | 4.62 km |
| 利根川 | 372 | **217** | 6 | 1.52 km |
| 阿武隈川 | 346 | **196** | 27 | 6.25 km |
| 木曽川 | 749 | **271** | 22 | 3.21 km |
| 天竜川 | 614 | **325** | 31 | 5.08 km |
| 阿賀野川 | 130 | **265** | 44 | 6.52 km |
| 四万十川 | 641 | **196** | 75 | 3.86 km |
| 江の川 | 1,125 | **240** | 142 | 7.21 km |
| 吉野川 | 599 | **307** | 21 | 4.23 km |
| 荒川 | 316 | **301** | 37 | 1.48 km |
| 大井川 | 556 | **618** | 53 | 7.04 km |
| 斐伊川 | 456 | **161** | 39 | 3.73 km |
| 那珂川 | 260 | **247** | 8 | 3.97 km |
| 常願寺川 | 153 | **327** | 130 | 2.68 km |
| 神通川 | 154 | **440** | 217 | 4.89 km |
| 庄川 | 347 | **453** | 71 | 5.1 km |
| 淀川 | 108 | **241** | 89 | 7.17 km |
| 紀の川 | 886 | **283** | 23 | 2.88 km |
| 長良川 | 302 | **209** | 10 | 2.43 km |
| 矢作川 | 209 | **220** | 25 | 6.7 km |
| 安倍川 | 56 | **336** | 33 | 1.94 km |
| 富士川 | 405 | **347** | 21 | 4.43 km |
| 酒匂川 | 41 | **168** | 54 | 1.09 km |
| 相模川 | 104 | **489** | 85 | 3.41 km |
| 多摩川 | 213 | **281** | 29 | 1.21 km |
| 江戸川 | 25 | **8** | 4 | 1.36 km |

- **木曽川 749 → 271m、江の川 1,125 → 240m、紀の川 886 → 283m** に縮小。
- v4 の「中心線の掘り込み」は、1km 格子（尾根保存で谷が浅く見える）と実際の川の高さの差です。大井川・神通川・庄川・相模川などは実際に深い峡谷（谷底から両岸の尾根まで 500〜1,000m）を流れるので、1km 格子では幅 1km 程度の谷として表現されます。**実在しない掘り込み**（水面が実 DEM の谷底より低い量）は 95 パーセンタイルで多くの川が 10〜80m、最も大きい神通川でも 217m です。
- 深い峡谷では 1km 格子の地形が川面を部分的に覆う所があります（源流 3km 以降の中心線・両岸サンプルの 0〜5.6%）。地形を削って川を見せるより、実在の谷壁を残すことを優先しました。
- 全河川で水面標高は上流→下流で単調減少（水が山を登らない）。`data/water.json` の河川 `points` は補正後の流路・水面・川幅です。`tools/water_defs.json`（手描きのソース）は変更していません（補正は生成時に毎回再計算）。
- 湖沼・河川の加工で変わった頂点は陸地の 3.4%（v3 は 3.1%）。

### 13.6 都市・駅・ランドマーク・橋

- 都市の建物・駅・ランドマークは v3 から **地表の高さを実行時に `terrain.getSurfaceY()` で取って置く** 実装なので、旧地形の高さに固定されているものはありません（コードの変更なし）。
- **ランドマークの足元**：1km の尾根保存ブレンドは周囲の山の高さを拾うため、海辺の厳島神社が山腹（80m）に乗る・金閣寺／姫路城／熊本城が背後の山の高さに引っ張られるなどの問題がありました。`build_terrain.py` で、橋以外の 14 件の足元 0.6km の頂点を **実際の地盤高（DEM の半径 300m の下位 20% 値＝DSM の樹木・建物を避けた値）** にそろえ、外側 0.7km で元の地形へ戻しています（例：厳島神社 392m → 3m、金閣寺 → 96m、熊本城 → 24m）。
- 検証（実ブラウザ、各ランドマークを近景で撮影：`qa/v4/landmarks/`）：17 件すべて構築され、**浮き 0 件**（モデルの底＝周囲 5 点の最も低い地表）、中心の地表への埋まり 0〜2m（斜面のため。従来と同じ設計）。駅 46 件は全件、地表の高さに一致（差 0）。
- 都市の建物 **45,773 棟**（東京・横浜・横須賀・名古屋・大阪・京都・広島・福岡・甲府・静岡・館山・熊本を巡回して生成）を検査：**水上 0 棟、基礎が地表から浮いた建物 0 棟**、屋上が地表より下 9 棟（v3 の同じ検査では 1 棟。急斜面の小さな建物で、基礎は地中に伸びているため画面上は埋まって見えない） 棟。急斜面・海岸・水域・駅／ランドマーク周辺の除外ロジックは v3 のまま有効です。
- 橋（明石海峡大橋・瀬戸大橋・関門橋）は海上の構造物で、橋脚・主塔は地表（海面）から、両端は陸の地表から立ち上がる既存の実装のまま、新地形で不自然な浮き・埋まりがないことを画像で確認（`cmp_17`〜`cmp_19`）。淡路島北部・塩飽諸島・関門の両岸の起伏が実データになりました。

### 13.7 ファイルサイズ・パフォーマンス

| 項目 | v3 | **v4** |
|---|---|---|
| 地形データ合計（`data/terrain/`） | 2,325,348 B | **2,326,143 B**（+0.03%） |
| 初期ロード（manifest + coarse 4km） | 約 0.40MB | **約 0.40MB**（同じ） |
| 詳細チャンク（1km, 64km 四方） | 214 枚 × 8,978 B | **214 枚 × 8,978 B**（同じ・近づいた所だけ遅延読込） |
| `data/water.json` | 71KB | **128KB**（DEM から作った湖岸線のぶん増加） |
| 生 DEM の配信 | — | **なし**（開発機のキャッシュのみ。海域・範囲外の DEM も保存しない） |
| 外部への実行時アクセス | なし | **なし** |

ヘッドレス Chromium（SwiftShader＝ソフトウェア描画）で v3 と v4 を同じスクリプトで計測（各プリセットへ移動 → 詳細チャンクの読込完了＋4.5 秒待って計測）：

| 視点（MAP VIEW） | draw call v3 → v4 | 三角形 v3 → v4 | プリセット移動〜計測完了 [s] v3 → v4（参考） |
|---|---|---|---|
| 全体俯瞰 | 90 → 90 | 20.1 万 → 20.4 万 | 25 → 28 |
| 東京付近 | 53 → 47 | 15.9 万 → 15.8 万 | 33 → 45 |
| 名古屋〜東海 | 111 → 110 | 24.4 万 → 24.8 万 | 32 → 36 |
| 関西 | 99 → 97 | 24.9 万 → 25.2 万 | 45 → 34 |
| 中国地方 | 74 → 74 | 15.8 万 → 16.1 万 | 42 → 29 |
| 北部九州 | 87 → 86 | 22.5 万 → 22.8 万 | 40 → 30 |
| 鹿児島 | 46 → 46 | 17.9 万 → 17.9 万 | 49 → 33 |
| 鹿児島〜奄美 | 54 → 55 | 11.8 万 → 12.4 万 | 39 → 30 |
| 沖縄 | 25 → 25 | 12.6 万 → 12.6 万 | 39 → 25 |
| 東京都心 | 43 → 43 | 25.7 万 → 26.0 万 | 42 → 39 |
| 名古屋 | 55 → 55 | 20.4 万 → 20.7 万 | 48 → 35 |
| 京都・大阪 | 67 → 67 | 20.4 万 → 20.7 万 | 40 → 32 |
| 岡山・瀬戸大橋 | 69 → 67 | 22.8 万 → 23.2 万 | 47 → 31 |
| 広島・宮島 | 95 → 95 | 25.4 万 → 25.7 万 | 43 → 31 |
| 関門海峡・福岡 | 77 → 76 | 23.0 万 → 23.3 万 | 51 → 32 |
| 熊本 | 52 → 52 | 19.7 万 → 19.8 万 | 44 → 33 |
| 甲府・御坂・富士五湖（v4 追加） | — → 58 | — → 20.9 万 | — → 32 |
| 房総半島南部（v4 追加） | — → 29 | — → 12.8 万 | — → 29 |
| 三浦半島（v4 追加） | — → 41 | — → 18.1 万 | — → 23 |
| 丹沢・箱根（v4 追加） | — → 123 | — → 34.2 万 | — → 31 |

- メッシュの構造（粗タイル 32×32 セル・詳細タイル 64×64 セル・スカート）は v3 と同一なので、**地形の三角形数・draw call は変わりません**（差は表示中の都市チャンク数・水面リボンの長さによる数 % の揺れ）。全地形を常時高密度にするようなことはしていません。
- FPS：この QA 環境はソフトウェア描画（1〜4fps）のため絶対値は参考外ですが、同条件で v3 と v4 に差はありませんでした。実 GPU（v3 で 60fps）での負荷は v3 と同等です。
- LOD 切替：ファイルサイズ・タイル構成が同じなので、詳細チャンクの読み込み・メッシュ生成のコストも v3 と同じです。

### 13.8 500m など、さらに細かい LOD について（今回は追加しない）

- まず v3 と同じ 1km / 4km 構造に実 DEM を入れて検証した結果、**御坂山地・房総丘陵・三浦丘陵・丹沢・箱根・六甲は 1km 格子で十分に地形として認識でき**（13.1 の比較画像・13.10 の数値）、今回の目的は 1km で達成できたため、500m LOD は追加していません。
- 1km で不足が残るのは、幅 1km 未満の峡谷（大井川・天竜川・木曽谷など）と、尾根の最高点の高さ（尾根保存でも 90m 原データの最高点より 100〜200m 低い）です。EXPLORE VIEW の最低高度 1,000m（Y で 1 unit ≒ 実標高 333m の 3 倍強調）から見る限り、主な違和感はありません。
- 追加する場合の見積もり：同じ 64km チャンクで 0.5km 格子（131×131）なら 1 枚 約 34KB、全 214 枚で約 7.3MB（1km の約 3.8 倍）。カメラから 40〜60km 以内だけを 500m にする 3 段目の LOD として、`tools/dem/resample.py` の `SUB`（1km あたりの細格子数）を変えたもう 1 系統の出力を作り、`terrain.js` の詳細タイルを 4 分割する形が素直です（13.11）。250m は 1 枚 約 130KB・全体 約 28MB になり、GitHub Pages では範囲を絞らない限り推奨しません。

### 13.9 再生成手順

```bash
pip install numpy scipy pillow tifffile imagecodecs scikit-image
mkdir -p ../src_data && cd ../src_data
B=https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson
for f in ne_10m_land ne_10m_minor_islands ne_10m_lakes ne_10m_rivers_lake_centerlines; do curl -LO $B/$f.geojson; done
cd ../dht-express-stage
python3 tools/dem/copernicus.py --src ../src_data          # Copernicus DEM GLO-90 を ../src_data/dem/cop90/ へ（88 タイル・約 150MB・初回のみ）
python3 tools/build_terrain.py --src ../src_data --out data/terrain   # 約 1 分（2 回目以降は --reuse-dem で約 20 秒）
# 任意：検証
python3 tools/dem/compare_methods.py --src ../src_data --out qa/v4/dem_methods.md --png qa/v4/dem_profiles.png
python3 tools/dem/river_overlay.py   --src ../src_data --water data/water.json --out qa/v4/rivers_overlay.png
```

| オプション | 内容 |
|---|---|
| `--elevation procedural` | v3 の手続き生成地形（比較用。v3 の `data/terrain` と 1 バイト単位で同一になることを確認済み） |
| `--dem-method mean\|median\|p75\|p90\|max\|ridge` | 縮約方法（既定 `ridge`＝尾根保存ブレンド） |
| `--reuse-dem` | 前回の DEM 縮約結果（`../src_data/dem/cop90/_grids_cache.npz`）を再利用 |
| `--no-water` | 湖沼・河川による加工なし |
| 環境変数 `DHT_SNAP_KM` / `DHT_RIVER_CORE` | 河川の谷筋補正の回廊の半幅（既定 7km）／河床へ下げる範囲（既定 0.55km） |

`copernicus.py --list` で取得するタイルの URL 一覧だけを出せます。タイルは `https://copernicus-dem-90m.s3.amazonaws.com/Copernicus_DSM_COG_30_N{lat}_00_E{lon}_00_DEM/…tif`（認証不要）。

### 13.10 QA

**数値 QA**（DEM 原データ → リサンプリング → `data/terrain` → ブラウザの `terrain.getSurfaceY()`）。地点は地図上の概略位置から半径 2km 以内の DEM 最高点（山頂）または駅・湖面。全表：`qa/v4/numeric_qa.md`。

| 地点（DEM 上の位置） | 区分 | 参考標高（地図）m | ① DEM 原データ 90m | ② 1km 単純平均 | ③ リサンプリング後（尾根保存・水系加工前） | ④ data/terrain（hi, 1km） | ⑤ getSurfaceY() → m | ⑤−① |
|---|---|---|---|---|---|---|---|---|
| 富士山 剣ヶ峰（35.3608, 138.7275） | 富士山周辺 | 3776 | 3755 | 3497 | 3554 | 3554 | 10.661 → 3554 | -201 |
| 富士山 五合目（吉田口）（35.3950, 138.7330） | 富士山周辺 | — | 2302 | 2253 | 2319 | 2319 | 6.957 → 2319 | +18 |
| 御坂山地 黒岳（35.5408, 138.7192） | 御坂山地 | 1793 | 1652 | 1429 | 1481 | 1481 | 4.444 → 1481 | -171 |
| 御坂山地 三ツ峠山（35.5500, 138.8100） | 御坂山地 | 1785 | 1770 | 1579 | 1638 | 1638 | 4.915 → 1638 | -132 |
| 御坂山地 節刀ヶ岳（35.5692, 138.6633） | 御坂山地 | 1736 | 1229 | 1040 | 1092 | 1092 | 3.276 → 1092 | -137 |
| 甲府駅（35.6667, 138.5689） | 甲府盆地 | — | 286 | 283 | 294 | 294 | 0.881 → 294 | +8 |
| 甲府盆地 石和（35.6519, 138.6311） | 甲府盆地 | — | 267 | 272 | 280 | 280 | 0.840 → 280 | +13 |
| 河口湖（湖面）（35.5130, 138.7600） | 富士五湖 | 831 | 831 | 835 | 837 | 824 | 2.472 → 824 | -7 |
| 房総 愛宕山（35.0633, 139.9842） | 房総半島南部 | 408 | 292 | 168 | 192 | 192 | 0.578 → 193 | -100 |
| 房総 鋸山（35.1600, 139.8400） | 房総半島南部 | 329 | 314 | 126 | 163 | 163 | 0.489 → 163 | -151 |
| 房総 清澄山（35.1625, 140.1525） | 房総半島南部 | 377 | 379 | 284 | 300 | 300 | 0.899 → 300 | -79 |
| 三浦 大楠山（35.2500, 139.6283） | 三浦半島南部 | 241 | 236 | 124 | 142 | 142 | 0.425 → 142 | -95 |
| 三浦 武山（35.2083, 139.6533） | 三浦半島南部 | 200 | 68 | 50 | 57 | 57 | 0.171 → 57 | -11 |
| 丹沢 蛭ヶ岳（35.4867, 139.1392） | 丹沢 | 1673 | 1659 | 1426 | 1478 | 1478 | 4.435 → 1478 | -181 |
| 丹沢 塔ノ岳（35.4675, 139.1650） | 丹沢 | 1491 | 1495 | 1252 | 1334 | 1334 | 4.002 → 1334 | -160 |
| 箱根 神山（35.2333, 139.0208） | 箱根 | 1438 | 1429 | 1210 | 1271 | 1271 | 3.814 → 1271 | -158 |
| 六甲山（34.7775, 135.2642） | 六甲山地 | 931 | 927 | 784 | 818 | 818 | 2.456 → 819 | -108 |
| 紀伊 八経ヶ岳（34.1733, 135.9067） | 紀伊山地 | 1915 | 1892 | 1687 | 1747 | 1747 | 5.240 → 1747 | -146 |
| 紀伊 大台ヶ原 日出ヶ岳（34.1850, 136.1092） | 紀伊山地 | 1695 | 1687 | 1553 | 1582 | 1582 | 4.745 → 1582 | -106 |
| 四国 石鎚山（33.7675, 133.1150） | 四国山地 | 1982 | 1926 | 1639 | 1710 | 1710 | 5.130 → 1710 | -216 |
| 四国 剣山（33.8542, 134.0950） | 四国山地 | 1955 | 1944 | 1682 | 1759 | 1759 | 5.277 → 1759 | -185 |
| 九州 祖母山（32.8283, 131.3467） | 九州山地 | 1756 | 1737 | 1448 | 1523 | 1523 | 4.570 → 1523 | -213 |
| 東京駅（35.6812, 139.7671） | 平野 | — | 11 | 14 | 16 | 16 | 0.048 → 16 | +5 |
| 濃尾平野 名古屋駅（35.1709, 136.8815） | 平野 | — | 9 | 4 | 4 | 4 | 0.011 → 4 | -6 |

- ③ → ④ → ⑤ は 1m 単位で一致（④⑤の差は Y の丸めのみ）。④ が ③ と違うのは湖面（河口湖：湖底 = 湖面 −7m）だけで、加工の仕様どおりです。
- 山頂は 1km 格子のため 90m 原データより 100〜200m 低くなります（単純平均なら 250〜290m 低い）。**山地が数百 m 単位で消える・平野が山になる・盆地が埋まる** といった変化はありません（甲府盆地 +8〜+13m、東京・名古屋 +1〜+5m）。
- 御坂山地の 1km 格子での高さ 1,480〜1,640m は、甲府盆地より約 1,200〜1,350m、河口湖面より約 650〜800m 高く、3 倍強調で Y 差 3.6〜4.0（甲府側）・2.0〜2.4（湖側）の障壁になります。

**実ブラウザ QA**（ローカル HTTP サーバー＋ Chromium／Playwright、`qa/v4/browser_qa.json`）

| 項目 | 結果 |
|---|---|
| コンソールエラー・警告 | **0 件**（全スクリプト） |
| HTTP 404 など | **0 件** |
| MAP VIEW：全 20 プリセット（追加 4 件含む）への移動・LOD 切替・詳細チャンク読込 | 正常（画像 `qa/v4/browser/map_*.jpg`） |
| EXPLORE VIEW：甲府→御坂山地、相模平野→丹沢、東京湾→房総、三浦半島縦断、富士山南麓→山頂越え、箱根、中央アルプス越えを Shift（90,000 km/h）・通常速度で最低高度から突入 | **地形の内部に入ったフレーム 0**、最低高度（周囲の最高地表＋1,000m）を下回ったフレーム 0。山岳の先読み上昇もそのまま機能 |
| 都市・駅・ランドマーク・湖沼・河川・地名ラベル | 13.5・13.6 のとおり |
| MAP VIEW / EXPLORE VIEW の操作系 | コード変更なし（`controls.js` 未変更） |

### 13.11 将来さらに高解像度化する場合

- **DEM の差し替え**：`tools/dem/copernicus.py` の `DemMosaic` と同じインターフェース（`window(lat0, lat1, lon0, lon1)` → 配列と緯度経度の原点・画素間隔）を持つクラスを作れば、GLO-30・国土地理院 DEM（10m/5m、GeoTIFF 化したもの）などに差し替えられます。縮約・水系・出力は共通です。ライセンスと帰属表示を §4.4 と `manifest.json` に追記してください。
- **500m の 3 段目 LOD**：`resample.py` の `SUB` を 16 にして 0.5km 格子の統計を作り、`hi2/` などの別ディレクトリに 64km × 131² のチャンクとして出力、`terrain.js` で詳細タイルをさらに 4 分割する（スカートと双線形補間の `getHeightMeters` に 3 段目の参照を追加）。範囲を本州中部などに限れば数 MB で済みます。
- **海底**：GEBCO 等の水深データを同じ方法で縮約すれば、海底も実測にできます（現在は簡易水深）。
- **湖岸線・川**：国土数値情報（湖沼・河川）などに差し替える場合は `tools/water_defs.json` を置き換えて再生成（谷筋補正・湖面標高の算出はそのまま使える）。


---

## 14. DHT EXPRESS ルート基盤・追加 14 都市（v5）

v4 の地形（Copernicus DEM）・MAP VIEW・EXPLORE VIEW（飛空艇操作）・都市・駅・ランドマーク・湖沼・河川・LOD・ラベル・`latLonToWorld()` / `worldToLatLon()`・1 world unit = 水平 1km・GitHub Pages 対応はそのままに、次を増築しました。**列車・船・キャラクター・到着イベントはまだ置いていません**（「世界に旅のルートを敷く」ところまで）。

- 都市メッシュ 14 地域の追加（熱海・清水・軽井沢・日光・敦賀・高山・舞鶴・萩・武雄・大村・伊万里・行橋・石垣島・宮古島）
- 東京 → 鹿児島中央の新幹線ルート（国土数値情報の線形）と、**論理 km（実キロ）で位置を引く距離エンジン**
- 10km ごとの発光ノード（100km ごとに強調、0km = 東京、RAIL END = 鹿児島中央）
- 鹿児島中央 → 鹿児島新港の接続区間、マルエーフェリー鹿児島航路に準じた海上ルート（鹿児島新港 → 那覇、公式航路距離 735km）
- 全行程を 1 本の距離として扱う `getJourneyPosition(totalDht)`
- MAP VIEW プリセット「DHT ROUTE 全体」、`R` キーでルート表示 ON/OFF

```text
東京 ──新幹線 1325.9 km（実キロ）──▶ 鹿児島中央 ──接続 3.5 km──▶ 鹿児島新港 ──フェリー 735 km──▶ 那覇
0 km                               1325.9 km              1329.4 km                    2064.4 km
```

### 14.1 ファイル（v5 で追加・変更）

| ファイル | 内容 |
|---|---|
| `js/route.js` | **距離ベースのルートエンジン**（`DistanceRoute` / `RailRoute` / `FerryRoute` / `Journey` / `loadJourney`）。v2 の `GeoPolyline`・`attachStationsToRoute` は互換のため残置 |
| `js/journey.js` | 【新規】ルート線・10km 発光ノード・寄港地・ルート用ラベルの表示（`JourneyLayer`） |
| `js/vendor/addons/lines/*` | three.js r187 同梱の `Line2` / `LineMaterial` など 5 ファイル（MIT、esbuild で minify。画面上で一定の太さの線） |
| `data/routes/shinkansen.json` | 新幹線の線形（1,293 点）・駅ごとの論理 km・幾何 km（約 43KB） |
| `data/routes/connector-kagoshima.json` | 鹿児島中央 → 鹿児島新港（接続区間） |
| `data/routes/ferry-kagoshima-naha.json` | 海上ルートの線形（262 点）・寄港地 7（約 9KB） |
| `data/routes/journey.json` | 全行程の区間の並びと各区間の開始・終了 km |
| `data/cities.json` | 14 都市を追加（`rank: "town"`、`rKm`、`separators`、熱海の `slopeMax`） |
| `data/stations.json` | 新幹線単独駅 5 駅の座標を国土数値情報の駅位置へ補正（新尾道・東広島・新岩国・新大牟田・新玉名。0.6〜1.4km） |
| `js/cities.js` | `town` ランク・`rKm`・`separators`（都市間の密度を下げる）・都市ごとの許容斜度 |
| `js/main.js` / `js/ui.js` / `js/labels.js` / `js/config.js` / `index.html` / `css/style.css` | ルートの読込と描画登録、`R` キー、ラベル種別（`routekm` / `routeend` / `port`）、プリセット、`stencil: true`（14.13） |
| `tools/route/build_routes.py` | 【開発時のみ】ルートデータの生成（N02 の 1 本化・間引き・駅の射影・フェリー曲線・陸地横断チェック） |
| `tools/route/terrain_sample.py` | 【開発時のみ】`data/terrain` を Python で読む（JS と同じ補間） |
| `qa/v5/` | 【配信不要・削除可】QA 画像・コンタクトシート・数値 QA |

### 14.2 追加 14 都市

人口 10 万人の基準とは別に、**新幹線停車駅・重要観光地・地域拠点・将来 DHT EXPRESS で訪れる価値のある場所**として追加しました。人口に比例させず、「3D マップ上で都市として認識できること」を優先して市街地の半径 `rKm` を直接指定しています。

| 区分 | 都市 | rank | 市街地半径 rKm | 高さ倍率 | 備考 |
|---|---|---|---|---|---|
| 比較的大きめ | 清水 | city | 3.0 | 1.0 | 静岡市清水区。清水駅・清水港の 2 核。**静岡中心部とは別クラスター**（下記） |
| 比較的大きめ | 敦賀 | town | 2.4 | 1.0 | |
| 比較的大きめ | 高山 | town | 2.3 | 0.6 | 古い町並みに合わせて低層 |
| 比較的大きめ | 舞鶴 | town | 2.6 | 1.0 | 西舞鶴・東舞鶴の 2 核 |
| 比較的大きめ | 大村 | town | 2.4 | 1.0 | |
| 中小規模 | 熱海 | town | 2.2 | 1.0 | 海岸の急斜面の街（下記） |
| 中小規模 | 軽井沢 | town | 2.0 | 0.45 | 駅南・旧軽井沢・中軽井沢の 3 核、低層の別荘地 |
| 中小規模 | 日光 | town | 1.6 | 0.5 | 東武日光駅〜東照宮入口の谷 |
| 中小規模 | 萩 | town | 1.8 | 0.55 | 三角州の城下町 |
| 中小規模 | 武雄 | town | 1.6 | 0.8 | |
| 中小規模 | 伊万里 | town | 1.7 | 0.9 | |
| 中小規模 | 行橋 | town | 1.9 | 0.9 | |
| 島嶼都市 | 石垣島 | town | 2.0 | 1.0 | 石垣市中心部（石垣港） |
| 島嶼都市 | 宮古島 | town | 2.1 | 1.0 | 平良の市街地 |

- `town` ランク：核の高さ 34m 前後（人口で 0.8〜1.05 倍）、中層 13m、ラベルは 140km 以内・優先度 2.0（一般都市 2.1 より少し下）。巨大都市にはなりません。
- **清水**：`data/cities.json` の `separators`（静岡駅と清水駅の中間・草薙付近、半径 2.4km・強さ 0.8）で両都市の市街地密度を下げています。静岡駅 → 清水駅を 10 等分した市街地密度は `1, 1, 1, 0.87, 0.18, 0, 0, 0, 0.34, 1, 1` で、間に建物のない帯ができ、**2 つの都市核**として見えます（`qa/v5/cities/c_shizuoka_shimizu.jpg`）。静岡側の建物・地表色は中間帯以外 v4 と同じです。
- **熱海**：1km 格子の地形では海岸の平地がほとんど無く、既定の斜度上限（95 m/km）では建物がほぼ建たないため、熱海だけ上限を 170 m/km（間引き開始 90 m/km）に緩め、中心を海岸側へ寄せました。斜度に応じて高さも最大半分まで下げます。山腹の上の方（斜度 170 m/km 超）には建ちません。
- 宮古島・石垣島は既存の島名ラベルと同名のため、都市ラベルは出さず島名ラベルを共用します（重複表示の防止）。
- 人口 `pop` は概数（清水は清水区、日光・高山は中心市街地相当）。表示規模の参考値で、統計値として使わないでください。

**地形との整合**（ブラウザで生成された建物を全数検査。`qa/v5/city_numeric.json`）

| 都市 | 建物数 | 海上 | 湖・川の上 | 浮き | 斜度の最大 m/km | 95 m/km 超の建物 |
|---|---|---|---|---|---|---|
| 熱海 | 33 | 0 | 0 | 0 | 144 | 19 |
| 清水 | 120 | 0 | 0 | 0 | 50 | 0 |
| 軽井沢 | 51 | 0 | 0 | 0 | 84 | 0 |
| 日光 | 24 | 0 | 0 | 0 | 108 | 1 |
| 敦賀 | 77 | 0 | 0 | 0 | 93 | 0 |
| 高山 | 68 | 0 | 0 | 0 | 78 | 0 |
| 舞鶴 | 85 | 0 | 0 | 0 | 88 | 0 |
| 萩 | 35 | 0 | 0 | 0 | 47 | 0 |
| 武雄 | 39 | 0 | 0 | 0 | 69 | 0 |
| 大村 | 82 | 0 | 0 | 0 | 63 | 0 |
| 伊万里 | 57 | 0 | 0 | 0 | 92 | 0 |
| 行橋 | 65 | 0 | 0 | 0 | 41 | 0 |
| 石垣島 | 45 | 0 | 0 | 0 | 35 | 0 |
| 宮古島 | 62 | 0 | 0 | 0 | 28 | 0 |
| （参考）静岡 | 325 | 0 | 0 | 0 | 92 | 0 |

- 海上（標高 0.5m 未満）・湖面・川面の上の建物は **全都市 0 棟**、地表から浮いた建物 0 棟。
- 斜度 95 m/km を超える所の建物は熱海（上記の例外）と日光の 1 棟だけ。軽井沢（浅間山麓の高原）・日光（大谷川の谷）・高山（盆地）は周囲の山腹に広がらず、谷底・盆地・高原の平らな所にまとまります。石垣島・宮古島は海岸線から内陸側にだけ建ちます。
- 建物数は 0.37km 格子の「棟」（1 棟 = 街区の代表）で、v4 の一般都市（10 万人規模で 40〜120 棟）と同程度の規模感です。

### 14.3 新幹線線形データ

| 項目 | 内容 |
|---|---|
| 出典 | **国土数値情報「鉄道データ（N02）」令和6年度（2024）** 国土交通省（https://nlftp.mlit.go.jp/ksj/ ） |
| 取得経路 | N02 の RailroadSection を JSON 化した https://github.com/antfu/mlit-json の `data/sections.json`（開発時に 1 回だけ取得。リポジトリには加工後の線形だけを同梱） |
| ライセンス | 国土数値情報利用約款に基づくオープンデータ（CC BY 4.0 互換。出典の明示で加工・再配布・商用利用可）。表記：**「国土数値情報（鉄道データ）」（国土交通省）を加工して作成**。公開前に国土数値情報のダウンロードページで最新の利用条件を確認してください |
| 加工 | 東海道・山陽・九州新幹線の区間を路線ごとにグラフ化し、起点駅 → 終点駅の最短経路で 1 本化（車両基地・引込線などの分岐を除外）→ 3 路線を連結 → Douglas-Peucker（許容 12m）で 11,640 点 → 1,293 点に間引き |
| 精度 | 原データの幾何長：東海道 515.32km（公表の実キロ 515.4）・山陽 552.69km（553.7）・九州 257.53km（256.8）。駅の座標からルート線までの距離は最大 0.17km |
| 実行時 | 外部 API へのアクセスなし。`data/routes/*.json` を相対パスで読むだけ |

- 精密な GIS 路線そのものではなく、表示用に 12m 許容で間引いた線形です（位置精度は数十 m 程度）。「概略線形（手作業）」ではなく、公的な路線データ由来です。
- OpenStreetMap（ODbL）由来のデータは使っていません。
- 駅データ（`stations.json`）は既存のまま使い、新幹線単独駅 5 駅だけ N02 の駅位置に合わせて座標を補正しました（v2 で地図上の位置から作成していた駅で、ルート線から 0.6〜1.4km 離れていたため）。

### 14.4 採用した距離定義：実キロ

| 区間 | 実キロ（線路の実際の長さ） | 営業キロ（運賃計算用） |
|---|---|---|
| 東海道新幹線 東京〜新大阪 | **515.4 km** | 552.6 km（在来線の東海道本線の営業キロを使用） |
| 山陽新幹線 新大阪〜博多 | **553.7 km** | 644.0 km（同上、山陽本線ほか） |
| 九州新幹線 博多〜鹿児島中央 | **256.8 km** | 288.9 km |
| **東京〜鹿児島中央** | **1,325.9 km** | 1,485.5 km |

- **採用：実キロ（1,325.9 km）**。「1 DHT = 1 km だけ列車が線路の上を進む」ゲームでは、画面上の線路の長さと進んだ km が一致する実キロが最も自然です。営業キロは在来線と運賃を揃えるための制度上の値で、新幹線の線路の長さより 7〜16% 長く、3D 上の線路と一致しません。
- 実際に、国土数値情報の線形から測った長さ（1,325.3 km）は実キロと 0.05% の差で一致しました。
- **既存企画値「約 1,395 km」との差**：実キロより **69.1 km 長く**、営業キロより **90.5 km 短い**値で、どちらの定義とも一致しません（中間付近の概算値と思われます）。黙って合わせず、実キロ 1,325.9 km を採用しました。企画側で「1,395 DHT で鹿児島中央」としたい場合は、`data/routes/shinkansen.json` の `totalKm` と駅の `km` を比例で伸ばす（`DistanceRoute` は無修正で動きます）か、営業キロ（1,485.5 km）に切り替えるのが整合的です。
- 公表値の出典：路線ごとの実キロ・営業キロ、九州新幹線の全駅と山陽新幹線（新大阪〜東広島）の駅ごとの実キロは、各新幹線の路線諸元・駅一覧（JR 九州「路線別営業キロ」https://www.jrkyushu.co.jp/company/info/data/line_km.html ほか）による。
- **公表値を確認できなかった駅**（東海道新幹線の途中駅・山陽新幹線の広島〜小倉）は、前後の公表値の駅の間を **N02 線形の長さの比で配分**して求めました（`kmSource: "derived-n02-geometry"`）。公表値がある駅で同じ計算をした場合の差は最大 1.2km（多くは 0.5km 以内）なので、算出値の誤差もその程度です。

**駅の論理 km（東京起点の実キロ）**

| seq | 駅（★ 主要駅） | 累積 km | 駅間 km | 根拠 | 幾何 km（線形上） | ルート線からのずれ km |
|---|---|---|---|---|---|---|
| 0 | 東京 ★ | 0.0 | — | 公表値 | 0.00 | 0.12 |
| 1 | 品川 | 6.7 | 6.7 | N02 線形から算出 | 6.74 | 0.10 |
| 2 | 新横浜 ★ | 25.5 | 18.8 | N02 線形から算出 | 25.52 | 0.01 |
| 3 | 小田原 | 76.7 | 51.2 | N02 線形から算出 | 76.64 | 0.01 |
| 4 | 熱海 | 95.5 | 18.8 | N02 線形から算出 | 95.42 | 0.06 |
| 5 | 三島 | 111.4 | 15.9 | N02 線形から算出 | 111.31 | 0.07 |
| 6 | 新富士 | 135.0 | 23.6 | N02 線形から算出 | 134.89 | 0.03 |
| 7 | 静岡 | 167.4 | 32.4 | N02 線形から算出 | 167.29 | 0.05 |
| 8 | 掛川 | 211.4 | 44.0 | N02 線形から算出 | 211.20 | 0.00 |
| 9 | 浜松 | 238.9 | 27.5 | N02 線形から算出 | 238.72 | 0.02 |
| 10 | 豊橋 | 274.1 | 35.2 | N02 線形から算出 | 273.92 | 0.08 |
| 11 | 三河安城 | 312.9 | 38.8 | N02 線形から算出 | 312.64 | 0.08 |
| 12 | 名古屋 ★ | 342.1 | 29.2 | N02 線形から算出 | 341.80 | 0.05 |
| 13 | 岐阜羽島 | 367.1 | 25.0 | N02 線形から算出 | 366.84 | 0.01 |
| 14 | 米原 | 408.3 | 41.2 | N02 線形から算出 | 407.99 | 0.09 |
| 15 | 京都 ★ | 476.4 | 68.1 | N02 線形から算出 | 476.04 | 0.10 |
| 16 | 新大阪 ★ | 515.4 | 39.0 | 公表値 | 514.98 | 0.01 |
| 17 | 新神戸 | 548.0 | 32.6 | 公表値 | 547.60 | 0.01 |
| 18 | 西明石 | 570.2 | 22.2 | 公表値 | 569.75 | 0.17 |
| 19 | 姫路 | 601.3 | 31.1 | 公表値 | 600.76 | 0.04 |
| 20 | 相生 | 621.3 | 20.0 | 公表値 | 620.85 | 0.02 |
| 21 | 岡山 ★ | 676.3 | 55.0 | 公表値 | 675.64 | 0.01 |
| 22 | 新倉敷 | 702.1 | 25.8 | 公表値 | 701.50 | 0.01 |
| 23 | 福山 | 733.1 | 31.0 | 公表値 | 732.34 | 0.00 |
| 24 | 新尾道 | 750.5 | 17.4 | 公表値 | 749.68 | 0.01 |
| 25 | 三原 | 761.0 | 10.5 | 公表値 | 760.19 | 0.04 |
| 26 | 東広島 | 791.9 | 30.9 | 公表値 | 791.03 | 0.01 |
| 27 | 広島 ★ | 821.2 | 29.3 | N02 線形から算出 | 820.27 | 0.05 |
| 28 | 新岩国 | 865.3 | 44.1 | N02 線形から算出 | 864.36 | 0.00 |
| 29 | 徳山 | 903.5 | 38.2 | N02 線形から算出 | 902.55 | 0.15 |
| 30 | 新山口 | 944.5 | 41.0 | N02 線形から算出 | 943.48 | 0.09 |
| 31 | 厚狭 | 968.7 | 24.2 | N02 線形から算出 | 967.60 | 0.01 |
| 32 | 新下関 | 992.6 | 23.9 | N02 線形から算出 | 991.51 | 0.07 |
| 33 | 小倉 | 1013.1 | 20.5 | N02 線形から算出 | 1012.02 | 0.06 |
| 34 | 博多 ★ | 1069.1 | 56.0 | 公表値 | 1067.95 | 0.04 |
| 35 | 新鳥栖 | 1095.4 | 26.3 | 公表値 | 1094.22 | 0.01 |
| 36 | 久留米 | 1101.1 | 5.7 | 公表値 | 1100.01 | 0.02 |
| 37 | 筑後船小屋 | 1117.0 | 15.9 | 公表値 | 1115.87 | 0.08 |
| 38 | 新大牟田 | 1128.8 | 11.8 | 公表値 | 1127.80 | 0.01 |
| 39 | 新玉名 | 1145.4 | 16.6 | 公表値 | 1144.32 | 0.00 |
| 40 | 熊本 ★ | 1167.3 | 21.9 | 公表値 | 1166.24 | 0.02 |
| 41 | 新八代 | 1199.1 | 31.8 | 公表値 | 1198.12 | 0.01 |
| 42 | 新水俣 | 1241.9 | 42.8 | 公表値 | 1240.95 | 0.01 |
| 43 | 出水 | 1257.9 | 16.0 | 公表値 | 1257.01 | 0.06 |
| 44 | 川内 | 1290.6 | 32.7 | 公表値 | 1289.85 | 0.04 |
| 45 | 鹿児島中央 ★ | 1325.9 | 35.3 | 公表値 | 1325.25 | 0.03 |

- 駅ごとのデータ：`data/routes/shinkansen.json` の `stations[]`（`id, name, seq, major, lines, lat, lon, routeLat, routeLon, km, kmSource, geomKm, offsetKm, segmentKm, role`）。`role` は東京 = `"start"`、鹿児島中央 = `"rail-end"`。

### 14.5 論理距離と 3D 幾何距離の分離（距離エンジン）

```text
論理 km（DHT の累積。新幹線 = 実キロ、フェリー = 公式航路距離）
   │  logicalToGeom()：駅・港をアンカーにした区分線形
   ▼
幾何 km（折れ線の実測長 = haversine の累積）
   │  getPointAtGeom()
   ▼
緯度経度 / ワールド座標 (x, z) / 進行方向 headingRad / （任意で）地表の Y
```

- 駅・港は「論理 km ↔ 幾何 km」の**アンカー**です。駅の論理 km を渡すと、必ずその駅のルート上の位置になります。
- 折れ線と公式距離のずれは**駅間にだけ薄く分配**されます。10km あたりの幾何長の伸び縮みは最大 0.09km（新幹線）。フェリーは港間の曲線長と公式距離の差を区間ごとに配分します（曲線全長 736.1km / 公式 735km）。
- **1 DHT = 1 km のゲームロジックは論理 km だけを使う**ので、線形の作り直し・間引き・投影の誤差に依存しません（線形を差し替えても駅・港の km は変わりません）。

### 14.6 API（`getPositionAtDistance` ほか）

```js
const J = DHT.journey;                 // main.js が起動時に loadJourney(ASSETS.journey) で作成
const rail = J.rail;                   // RailRoute（totalKm 1325.9）
const ferry = J.ferry;                 // FerryRoute（totalKm 735）

// 論理 km → 3D 位置（範囲外はクランプして inRange:false）
const p = rail.getPositionAtDistance(500);
// → { km, requestedKm, inRange, progress, geomKm, x, z, y, lat, lon, headingRad, segmentIndex, routeId }
train.position.set(p.x, p.y + 0.05, p.z);   // y は地表（terrain.getSurfaceY）
train.rotation.y = p.headingRad;

rail.getNextStation(500);              // → 新大阪（{ id, name, km: 515.4, ... }）
rail.getPreviousStation(500);          // → 京都
rail.getDistanceToNextStation(500);    // → 15.4
rail.stopsBetween(prevKm, curKm);      // その間に到着した駅（将来の到着イベント用）
rail.locate(lat, lon);                 // 任意の地点 → { km, geomKm, offsetKm }

ferry.getPositionAtDistance(383);      // → 名瀬
ferry.getNextPort(400);                // → 亀徳

// 全行程（新幹線 → 接続 → フェリー）を 1 本の距離で
const q = J.getJourneyPosition(totalDht);
// → 位置に加えて totalKm, segmentType（'rail' | 'connector' | 'ferry'）, segmentId, segmentKm,
//   journeyProgress, finished, nextStop, previousStop
J.getNextStop(totalDht); J.getDistanceToNextStop(totalDht); J.stopsBetween(prevDht, totalDht);
```

| 入力 | 結果 |
|---|---|
| 負の km / `-Infinity` / `NaN` | 始点（0 km）、`inRange: false` |
| 全長を超える km / `Infinity` | 終点、`inRange: false`（`Journey` では `finished: true`） |
| 区間の境界ちょうど（1325.9） | 次の区間（接続区間）の 0 km として扱う（位置は鹿児島中央で同じ）。終点 2064.4 は最後の区間に含める **→ v6 で変更：1325.9 は鹿児島新港（フェリー 0 km 地点・`atTransfer`）、終点は 2060.9（§15.10）** |

**将来の DHT 進行との接続**

```js
// 累計 DHT（回数）を取得 → 1 DHT = 1 km
const q = DHT.journey.getJourneyPosition(totalDht);
express.position.set(q.x, q.y, q.z);
express.rotation.y = q.headingRad;
if (q.segmentType === 'ferry') useShip(); else useTrain();
for (const s of DHT.journey.stopsBetween(prevDht, totalDht)) onArrive(s); // s.type: 'station' | 'ferry-port'
```

### 14.7 10km ノード・100km ノード

| ノード | データ | 見た目 | 表示距離（カメラから） |
|---|---|---|---|
| 0 km（東京） | `tier: 'start'` | 金色の発光球 + 二重リング、ラベル「DHT EXPRESS 0 km / 東京 START」 | 常時（ラベル 420km） |
| 10 km ごと | `tier: 'minor'` | シアンの小さな発光球（遠くでは光点） | 160km まで、300km で消える |
| 50 km ごと | `tier: 'mid'`（13 個） | 少し大きいシアン | 450km まで、700km で消える |
| 100 km ごと | `tier: 'major'`（13 個） | 大きめ・明るい水色 + リング、近距離で「100 km」ラベル | 常時（ラベル 70km 以内） |
| RAIL END（鹿児島中央 1325.9 km） | `tier: 'rail-end'` | 橙の発光球 + 二重リング、ラベル「RAIL END / 鹿児島中央 1325.9 km」 | 常時（派手な到着演出はなし） |
| フェリー航路灯 10 km ごと | `tier: 'ferry'`（寄港地と重なるものを除く 71 個）**→ v6：東京からの累積 1330〜2060 km の 74 個（うち 100km 節目 7 個は `ferry-major`、§15.11）** | 白〜アクアの小さく淡い光 | 130km まで、230km で消える |
| 寄港地 7 | `tier: 'port'` | アクアの発光球 + リング | 常時（ラベル 300〜380km） |

- 内部データは**全ノードを常に保持**：`DHT.journeyLayer.railNodes`（0〜1320km の 10km ごと 133 個 + RAIL END）、`ferryNodes`、`portNodes`。`rail.makeNodes(10)` でいつでも作り直せます。
- 1 つのシェーダで、近くでは実寸の球（陰影とハイライト）、遠くでは最小ピクセル数の光点。外側に柔らかい glow。**ポストプロセス（Bloom）は使っていません**（加算合成のみ）。10km ノードに数字ラベルは出しません。
- 球が地面・海面に半分埋まらないよう見かけの半径ぶん持ち上げ、深度は球の手前側で判定しています。

### 14.8 ルートの見た目（河川との区別）

| 要素 | 表現 |
|---|---|
| 新幹線 | 明るいシアン `#7ff8ff` の 2.3px の芯 + シアン `#00d4ff` の 7px 加算合成の発光帯（シャープ・発光） |
| 接続区間（鹿児島中央→新港） | 暖色 `#ffd98a` の 3px 破線（鉄道ではないことが分かる） |
| フェリー | アクア〜白 `#e6fffa` の 1.7px 破線 + アクアの淡い発光帯（柔らかい） |
| 河川（既存） | 不透明・ライティングありの落ち着いた青 `#3f8fb8`（発光なし） |

- 彩度・発光・線の太さ（画面上で一定）・ノードの有無で河川と明確に区別できます。
- 線は `Line2`（画面上で一定の太さ）。地表の少し上を通り、カメラから遠いほど少し持ち上げて（最大 Y 3.0）遠景でも地形に埋もれません。近景（〜120km）は詳細地形、遠景（200km〜）は粗い地形の高さに切り替えます（地形の LOD に追従）。
- 山岳のトンネル区間は地形を削らず、山の上を地表に沿って通る「ルート表示」としています。市街地では建物に隠れないよう、市街地密度に応じて最大 Y 0.42 持ち上げます。
- 詳細地形のチャンクが読み込まれると（約 45 フレームごとに確認）、線とノードの高さを計算し直します（GPU バッファは作り直さず中身だけ更新）。

### 14.9 鹿児島中央 → 鹿児島新港（接続区間）

- マルエーフェリーは鹿児島中央駅ではなく**鹿児島新港**から出るため、間を「接続区間」（`type: "connector"`、鉄道ではない）としてつなぎました。中央駅 → 加治屋町 → 天文館 → 南林寺 → 新港の道路沿いの概略線形で、論理距離は線形の長さ **3.5 km**（0.1km 丸め）。
- 新港のフェリーターミナルの先で、ステージの海岸線上の船の発着点（14.10）まで延ばしています。

### 14.10 マルエーフェリー鹿児島航路（海上ルート）

**マルエーフェリー公式の鹿児島航路（鹿児島新港 → 名瀬 → 亀徳 → 和泊 → 与論 → 本部 → 那覇）の寄港順と公式航路距離を基準**にしています。

| seq | 寄港地 | 累積 km（公式） | 区間 km | 港の座標（概略） | ステージ海岸へ寄せた距離 km | 曲線上の幾何 km |
|---|---|---|---|---|---|---|
| 0 | 鹿児島新港（鹿児島） | 0 | — | 31.5848, 130.5665 | 0.9 | 0.0 |
| 1 | 名瀬（奄美大島） | 383 | 383 | 28.3858, 129.5003 | 2.3 | 377.4 |
| 2 | 亀徳（徳之島） | 492 | 109 | 27.7262, 129.0185 | 0.0 | 494.8 |
| 3 | 和泊（沖永良部島） | 546 | 54 | 27.3925, 128.6625 | 0.0 | 553.7 |
| 4 | 与論（与論島） | 594 | 48 | 27.0395, 128.4085 | 1.3 | 609.0 |
| 5 | 本部（沖縄本島） | 679 | 85 | 26.6555, 127.8800 | 0.8 | 680.8 |
| 6 | 那覇（沖縄本島） | 735 | 56 | 26.2405, 127.6795 | 0.3 | 736.1 |

- **v6 で変更**：全行程の距離は東京からの累積に統一（鹿児島新港 1325.9 km … 那覇 2060.9 km、接続区間は距離 0）。表の「累積 km（公式）」はフェリー区間の内部 km（`segmentKm`）として引き続き使います（§15.8）。
- 寄港地データ：`data/routes/ferry-kagoshima-naha.json` の `ports[]`（`id, name, island, type: "ferry-port", lat, lon, stageLat, stageLon, km, geomKm, seq, segmentKm, role`）。`km` が鹿児島新港からの累積 km（cumulativeKm）。全行程では鹿児島新港 = 1329.4 km、那覇 = 2064.4 km。
- **ステージ海岸への寄せ**：ステージの海岸線は Natural Earth 1:10m・1km 格子のため、名瀬湾のような小さな湾が陸地になっています。船の発着点（`stageLat/stageLon`）は実際の港の座標から最寄りの「標高 -3m 以下の海」へ寄せました（0〜2.3km）。ラベル・ノードはこの発着点に置きます。
- **航路の形**：鹿児島湾を南下 → 佐多岬の西 → 竹島の東・屋久島と口永良部島の間 → 吐噶喇列島の東側 → 奄美大島の北から名瀬へ → 奄美大島の西岸沖を南下し徳之島の東岸の亀徳へ → 沖永良部島の北東の和泊へ → 与論島の北を回り西岸の港へ → 沖縄本島北端の西沖・伊江島と本部半島の間を通って本部へ → 残波岬の西沖を南下して那覇へ。制御点を手で置き、centripetal Catmull-Rom で平滑化しています（航海用の実航路ではありません）。
- **島を横切らない**：生成時に曲線を 0.2km 間隔で調べ、港の 1.5km 以内を除いて詳細地形（1km）の陸地（標高 0.5m 超）を通る点が **0 件**であることを確認しています（検出したら一覧を出す。`qa/v5/route_build_log.json`、確認図 `qa/v5/ferry_landcheck.png`）。

### 14.11 ラベル

| 種類 | 表示 | 表示距離 | 優先度 |
|---|---|---|---|
| 10km ノード | **なし（光だけ）** | — | — |
| 100km ノード | 「100 km」（小さなシアンの札） | 70km 以内 | 1.4（25km 以内は 3.0） |
| 0km / RAIL END | 2 行（「DHT EXPRESS 0 km / 東京 START」「RAIL END / 鹿児島中央 1325.9 km」） | 420km | 3.6（60km 以内は 6.8） |
| 寄港地 | 2 行（⚓「名瀬港 / 奄美大島 · 航路 383 km」）**→ v6：「名瀬港 / 奄美大島 · 1709 km」（累積 km）** | 300km（鹿児島新港・那覇は 380km） | 2.6（80km 以内は 5.5） |
| 駅・都市 | 既存ルールのまま | — | — |

`R` キーでルート（線・ノード・ルート用ラベル）をまとめて非表示にできます。

### 14.12 MAP VIEW / EXPLORE VIEW

- MAP VIEW の操作・既存プリセットは変更していません。追加プリセット **「DHT ROUTE 全体」**（一覧の 2 番目）で東京〜鹿児島〜那覇の全行程を俯瞰できます。
- EXPLORE VIEW（飛空艇）の操作は変更していません（`controls.js` 未変更）。飛びながらルート線・ノードを見られます。

### 14.13 パフォーマンス

ヘッドレス Chromium（SwiftShader＝ソフトウェア描画。FPS は参考外）で、v4 と v5 を同じスクリプト・同じ待ち時間で計測（各プリセットへ移動 → 移動完了から 6 秒後の 1 フレーム。`qa/v5/perf_v4.json` / `perf_v5.json`）。

| 視点（MAP VIEW プリセット） | draw call v4 → v5 | 三角形 v4 → v5 | 描画中の建物 v4 → v5 |
|---|---|---|---|
| 全体俯瞰 | 90 → 96 | 20.4 万 → 25.4 万 | 0 → 0 |
| DHT ROUTE 全体（v5 追加） | — → 96 | — → 25.4 万 | — → 0 |
| 東京付近 | 61 → 57 | 16.5 万 → 21.0 万 | 1,445 → 707 |
| 名古屋〜東海 | 107 → 118 | 24.2 万 → 29.3 万 | 1,396 → 1,501 |
| 関西 | 93 → 102 | 23.9 万 → 28.9 万 | 1,177 → 1,230 |
| 中国地方 | 73 → 80 | 16.1 万 → 21.1 万 | 81 → 97 |
| 北部九州 | 86 → 92 | 22.8 万 → 27.8 万 | 720 → 736 |
| 鹿児島 | 46 → 52 | 17.9 万 → 23.0 万 | 652 → 679 |
| 鹿児島〜奄美 | 52 → 58 | 11.7 万 → 16.7 万 | 0 → 0 |
| 沖縄 | 25 → 31 | 12.6 万 → 17.6 万 | 32 → 32 |
| 東京都心 | 43 → 49 | 26.0 万 → 31.0 万 | 13,170 → 13,264 |
| 名古屋 | 53 → 59 | 20.5 万 → 25.5 万 | 5,193 → 5,300 |
| 京都・大阪 | 65 → 71 | 20.6 万 → 25.6 万 | 2,012 → 2,107 |
| 岡山・瀬戸大橋 | 66 → 72 | 22.9 万 → 27.9 万 | 1,605 → 1,659 |
| 広島・宮島 | 91 → 97 | 25.6 万 → 30.6 万 | 1,293 → 1,333 |
| 関門海峡・福岡 | 76 → 82 | 23.3 万 → 28.3 万 | 748 → 771 |
| 熊本 | 52 → 58 | 19.8 万 → 24.8 万 | 1,526 → 1,576 |

- draw call はほぼすべての視点で **+6**（ルート線 5 + ノード 1）。名古屋〜東海の +11 は清水・熱海の都市タイル追加分（+5）を含みます。東京付近の −4 は計測時点で生成を終えていた都市チャンク数の差です（v3 の README §12.10 と同じ揺れ）。
- 三角形は一律 **約 +5 万**（`Line2` は線分 1 本 = 箱 1 つの instanced 描画。新幹線 3,248・フェリー 737・接続 36 の線分 × 発光帯と芯の 2 重 ≒ 8,300 線分）。地形・都市に比べて軽く、実 GPU では無視できる量です。

- ルート全体の追加は **draw call +6**（新幹線 2・接続 1・フェリー 2・ノード 1。ノードは全 214 個で 1 つの InstancedMesh）。追加三角形は線分（約 8,300 頂点 → 1 線分 = 2 三角形 + 端の丸め）とノード 214 × 2。
- 線・ノードは列島を縦断するため frustum culling はしていません（どこから見ても一部が映るため）。
- 追加のテクスチャ・ポストプロセスなし。マテリアル +6（線 5、ノード 1）。
- 発光帯は細かい線分が遠景で 1 ピクセルに何十本も重なり、加算合成が白飛びするため、ステンシル（線ごとに 1 ビット）で「同じピクセルに 1 回だけ」描いています。このため `WebGLRenderer` を `stencil: true` で作成しています（v4 は既定の false）。
- 追加 14 都市の建物は合計約 840 棟（既存の都市チャンク方式にそのまま統合）。
- 配信データの追加：`data/routes/` 約 54KB、`js/route.js` +約 12KB、`js/journey.js` 約 20KB、`Line2` 一式 約 19KB。

### 14.14 データ出典・ライセンス（v5 追加分）

| データ | 出典 | ライセンス・表記 |
|---|---|---|
| 新幹線の線形・新幹線単独駅 5 駅の座標 | 国土数値情報「鉄道データ（N02）」令和6年度、国土交通省（取得経路：github.com/antfu/mlit-json） | 国土数値情報利用約款（CC BY 4.0 互換のオープンデータ）。**「国土数値情報（鉄道データ）」（国土交通省）を加工して作成** |
| 実キロ・営業キロ（路線・駅） | 各新幹線の路線諸元・駅一覧（JR 九州「路線別営業キロ」ほか、§14.4） | 事実情報（数値のみ使用） |
| フェリー航路の寄港順・航路距離 | **マルエーフェリー株式会社 公式サイトの鹿児島航路**（鹿児島→名瀬 383km / 名瀬→亀徳 109km / 亀徳→和泊 54km / 和泊→与論 48km / 与論→本部 85km / 本部→那覇 56km） | 事実情報（数値のみ使用） |
| フェリー航路の形・港の座標・接続区間 | 本リポジトリで作成（Natural Earth の海岸線（パブリックドメイン）を参照） | CC0 相当 |
| 追加 14 都市 | 本リポジトリで作成（概略座標・概数人口） | CC0 相当 |
| `Line2` / `LineMaterial` ほか | three.js r187（npm `three@0.187.0` の `examples/jsm/lines/`） | MIT（`js/vendor/THREE_LICENSE.txt`） |

### 14.15 QA 結果

ローカル HTTP サーバー（`python3 -m http.server`）＋ Chromium（Playwright・SwiftShader）で、実際にページを開いて確認しました。

**数値 QA**（`qa/v5/numeric_browser.json`＝ブラウザ内、`qa/v5/numeric_route_qa.json`＝Node で同じ `route.js` を実行）

| 項目 | 結果 |
|---|---|
| 新幹線 10km ノード | **133 個（0〜1320km）、すべて論理距離 10km 刻み**（`every10: true`）＋ RAIL END（1325.9km） |
| 100km ノード | 0（START）・100・200 … 1300 の 14 個、すべて 100 の倍数 |
| ノード順序 | 論理 km・幾何 km とも逆転なし（`nodeOrder: true`） |
| 駅の累積距離 | 46 駅すべて単調増加。駅の km で取った位置とルート上の駅位置の差は最大 0.1179 km（東京駅の端点。他は 0.1km 未満） |
| フェリー寄港地の累積距離 | **383, 492, 546, 594, 679, 735 km**（鹿児島新港 0）。港の km で取った位置と発着点の差は最大 0.0216 km |
| 10km あたりの幾何長のずれ | 最大 0.093 km（新幹線） |
| `getPositionAtDistance()` の範囲外 | -1e9・-1・NaN・undefined・-Infinity → 0km、Infinity・1e9 → 1325.9km。いずれも `inRange: false`、座標・方位はすべて有限値（破綻なし） |
| `getJourneyPosition()` | 0 → rail / 1325.9 → connector 0km / 1329.4 → ferry 0km（鹿児島新港）/ 1712.4 → 名瀬 / 2064.4 → 那覇・`finished: true` / 2065.4 → 那覇でクランプ |
| 総距離 | 新幹線 1325.9 + 接続 3.5 + フェリー 735 = **2064.4 km** |
| フェリーの陸地横断 | 0 件（14.10） |
| コンソールエラー・警告 / HTTP 4xx | **0 件 / 0 件** |

**実ブラウザ QA（画像）**：`qa/v5/contact_*.jpg`（コンタクトシート）と各フォルダの JPEG。

| 対象 | 画像 | 確認したこと |
|---|---|---|
| 追加都市 14（＋静岡・清水の並び） | `contact_cities.jpg`, `cities/` | すべて市街地として認識でき、海上・川の上・山腹に広がっていない。清水は静岡中心部と別の核 |
| 新幹線ルート × 駅（東京・新横浜・静岡・名古屋・京都・新大阪・岡山・広島・博多・熊本・鹿児島中央） | `contact_stations.jpg`, `stations/` | 線が駅を通り、市街地では建物の上に見える。東京に START、鹿児島中央に RAIL END |
| フェリー（鹿児島新港・名瀬・亀徳・和泊・与論・本部・那覇） | `contact_ports.jpg`, `ports/` | 港へ海側から入り海へ出る。島を横切らない |
| 視覚 QA 1〜10 | `contact_route.jpg`, `route/` | 東京〜名古屋 / 名古屋〜大阪 / 山陽 / 九州 / 鹿児島中央・新港 / 鹿児島〜奄美 / 奄美〜沖縄 / 全ルート / 10km ノード近景 / 100km ノード近景 |
| EXPLORE VIEW（富士山・東海道、関西、瀬戸内、関門海峡、鹿児島、奄美、沖縄） | `contact_explore.jpg`, `explore/` | 飛空艇の高さからルート線とノードが地形に沿って見え、河川の青と区別できる |
| フェリー航路の陸海判定 | `ferry_landcheck.jpg` | ステージの 1km 地形の陸地（緑）と航路（白）・発着点（赤） |

- 富士山周辺で EXPLORE VIEW の画面右下に出る水色の三角形は v4 から存在する海面の表示で（ルート非表示でも同じ）、今回の変更とは無関係です（`explore/e_fuji_off.jpg`）。
- 既存の MAP VIEW / EXPLORE VIEW の操作コード（`controls.js` / `camera.js`）は変更していません。

### 14.16 ルートデータの再生成（任意）

```bash
mkdir -p ../src_data/mlit-json && cd ../src_data/mlit-json
curl -LO https://raw.githubusercontent.com/antfu/mlit-json/main/data/sections.json
curl -LO https://raw.githubusercontent.com/antfu/mlit-json/main/data/stations.json
cd ../../dht-express-stage
python3 tools/route/build_routes.py --sections ../src_data/mlit-json/sections.json \
    --n02-stations ../src_data/mlit-json/stations.json
```

- 公表の実キロ（`PUBLISHED_JITSU_KM`）、フェリーの港と公式距離（`PORTS`）、航路の制御点（`FERRY_LEGS`）、接続区間（`CONNECTOR_POINTS`）はスクリプト冒頭の定数です。
- 航路の制御点を変えた後は、出力の `ferry land hits: 0` を確認してください（陸地を通る点があれば緯度経度を一覧表示します）。

---

## 15. 首都圏ランドマーク 38 件・DHT 累積距離軸（v6）

v5 の地形（Copernicus DEM）・都市メッシュ・新幹線 46 駅・東京〜鹿児島中央の新幹線ルート・鹿児島中央〜鹿児島新港の接続区間・鹿児島〜那覇のフェリー航路・10km / 100km ノード・湖沼・河川・既存 17 ランドマーク・MAP VIEW・EXPLORE VIEW（飛空艇）・LOD・GitHub Pages 対応・`getPositionAtDistance()` はそのままに、次の 2 点だけを増築・修正しました。

1. **東京・神奈川・千葉に 38 件のランドマークを追加**（§15.1〜15.7）
2. **鹿児島以南の距離表示とノードを「東京からの累積距離」に統一**（§15.8〜15.12）

### 15.1 ファイル（v6 で追加・変更）

| ファイル | 内容 |
|---|---|
| `js/landmarks-kanto.js` | **新規**。38 件のモデル（ビルダー関数）と、地表に沿わせる面（drape）・埋立地の基盤（pad）・楕円リングなどの小道具 |
| `js/landmarks.js` | 新規ビルダーの統合、**3 段 LOD**（完全形・簡略形・非表示）、ランドマークごとの表示距離、データ駆動の建物除外範囲（円・向きのある長方形）、面積型の地形先読み、橋の拡張（色・幅・東京ゲートブリッジ型トラス・埋立地の端点） |
| `js/meshkit.js` | `GeoBuilder({ minPart })`：小さな部品を省いた簡略形を同じビルダーから作る |
| `js/cities.js` | 向きのある長方形の除外範囲。建物のずらした後の中心でも除外を判定。都市ラベルの近距離優先度 |
| `js/labels.js` | ラベルの近距離優先度の帯 `PRIO_NEAR`（ROUTE > 駅 > ランドマーク > 都市 > 水系）と `nearBoost` |
| `js/stations.js` | 駅ラベルの近距離優先度を `PRIO_NEAR` に合わせた |
| `js/route.js` | `Journey` を東京からの累積距離軸に変更（接続区間は距離 0）。`displayKm()`・`getTransferPosition(t)`・`toJourneyKm()` を追加 |
| `js/journey.js` | フェリーの 10km ノードを累積 km（1330〜2060）に、海路 100km メジャーノード（1400〜2000）を追加、寄港地ラベルを累積 km 表示に |
| `css/style.css` | 海路 100km ラベルの色（`.label--routekm-sea`） |
| `data/landmarks.json` | 38 件を追加（`group: "kanto-v6"`）。既存 17 件は変更なし |
| `data/routes/journey.json` | 区間の km を累積距離軸に（接続区間 `fromKm = toKm = 1325.9`）、総距離 2060.9 |
| `tools/route/build_routes.py` | `journey.json` の生成を新しい距離軸に合わせた（ほかのルートデータの生成は変更なし） |
| `qa/v6/` | QA 画像・数値結果（配信には不要・削除可） |

`shinkansen.json`・`connector-kagoshima.json`・`ferry-kagoshima-naha.json`・`stations.json`・地形・水系・都市データは**変更していません**（新幹線のノード位置・線の形は v5 と同一）。

### 15.2 追加した 38 ランドマーク

| # | 地域 | 名称 | 表現（シンボリックな要素） | 種類 |
|---|---|---|---|---|
| 1 | 東京 | 皇居 | 緑の島・堀・石垣・森・緑青屋根の宮殿・伏見櫓・二重橋・天守台・皇居外苑の松 | 面積型 |
| 2 | 東京 | 東京ドーム | 白い大型ドーム屋根と外周の広場 | 建物 |
| 3 | 東京 | 羽田空港 | 海に張り出した基盤、平行な A・C 滑走路・南の B・沖合の D（連絡誘導路）、T1・T2・T3、管制塔 | 面積型 |
| 4 | 東京 | 東京都庁 | 33 階で北塔・南塔に分かれるツインタワー、第二本庁舎、都民広場、議会棟 | 高層 |
| 5 | 東京 | 東京駅（丸の内駅舎） | 赤レンガの長い駅舎と南北の八角ドーム（線路の西側。START ノードと線路は東側） | 建物 |
| 6 | 東京 | 国立競技場 | 楕円リング、3 段の木の庇と緑、銀の屋根、トラックとフィールド | 建物 |
| 7 | 東京 | 東京ビッグサイト | 4 つの逆ピラミッド（会議棟）と横長の展示棟 | 建物 |
| 8 | 東京 | レインボーブリッジ | 芝浦〜お台場を結ぶ白い吊橋（`path` で両岸を結ぶ橋梁） | 橋 |
| 9 | 東京 | フジテレビ本社 | 2 棟を格子状の通路でつなぎ、間に銀の球体展望室（ロゴなし） | 建物 |
| 10 | 東京 | お台場・自由の女神 | 台座の上の小さな像のシルエット（松明を掲げた姿） | 像 |
| 11 | 東京 | 渋谷スクランブル交差点 | 大きな交差点・横断歩道の縞（4 辺 + 対角）・放射状の道路・周囲の密な街並み・駅東の超高層（大型ビジョンは無地の発光色） | 面積型 |
| 12 | 東京 | 六本木ヒルズ森タワー | 濃いガラスの太い多角形の塔、明るい頂部の冠 | 高層 |
| 13 | 東京 | 明治神宮 | 森（面積型）・参道・木の鳥居 2 基・回廊で囲まれた社殿 | 面積型 |
| 14 | 東京 | 代々木第一体育館 | 2 本の主柱から吊ったサドル形の曲面屋根と主ケーブル | 建物 |
| 15 | 東京 | 東京ゲートブリッジ | 主橋脚の上で上下に張り出すトラス（向かい合う 2 頭の恐竜の輪郭）、中央防波堤側は埋立地の基盤 | 橋 |
| 16 | 神奈川 | 横浜ランドマークタワー | 細くなる角柱・段状の頂部・ヘリポート。周囲の市街地より明確に高い（Y 1.24） | 高層 |
| 17 | 神奈川 | コスモクロック21 | 大観覧車（中心に文字のない大きな時計盤、色とりどりのゴンドラ。天保山とは大きさ・色・ハブが別） | 観覧車 |
| 18 | 神奈川 | 横浜赤レンガ倉庫 | 赤レンガの横長倉庫 2 棟（2 号館・1 号館）と鉄のバルコニー | 建物 |
| 19 | 神奈川 | 横浜マリンタワー | 細長い十角形の塔と展望台 | 塔 |
| 20 | 神奈川 | 山下公園・氷川丸 | 海沿いの公園の帯と、係留された船（黒い船体・白い上部構造・煙突） | 船 |
| 21 | 神奈川 | 横浜ベイブリッジ | 本牧ふ頭〜大黒ふ頭を結ぶ斜張橋（2 層の太い桁） | 橋 |
| 22 | 神奈川 | パシフィコ横浜 | 帆の形の三日月形ホテル、波打つ屋根の展示ホール、貝殻屋根のホール | 建物群 |
| 23 | 神奈川 | 鎌倉大仏 | 台座の上の青銅色の坐像シルエット（実物の約 10 倍に誇張） | 像 |
| 24 | 神奈川 | 鶴岡八幡宮 | 段葛（桜並木の参道）・朱の鳥居 3 基・舞殿・大石段・楼門・本宮 | 社寺 |
| 25 | 神奈川 | 江の島シーキャンドル | 江の島（小さな島の起伏）の上の展望灯台・弁天橋 | 塔 |
| 26 | 神奈川 | 八景島シーパラダイス | 人工島・ガラスのピラミッド・高い塔・小さな観覧車・施設群・橋 | 島 |
| 27 | 神奈川 | 横須賀軍港 | 岸壁・桟橋 3 本・クレーン・灰色の抽象化した艦船 4 隻（実在艦の再現ではない） | 港湾 |
| 28 | 千葉 | 成田空港 | 内陸の台地、平行な A（4000m）と北東にずれた B、T1（円形サテライト）・T2・T3、管制塔、周囲の緑地 | 面積型 |
| 29 | 千葉 | 成田山新勝寺 | 大本堂・朱の三重塔・平和大塔・仁王門 | 社寺 |
| 30 | 千葉 | 幕張メッセ | 横長・低層の展示ホール群（アーチ屋根 8 連）・イベントホール・国際会議場 | 建物群 |
| 31 | 千葉 | ZOZOマリンスタジアム | 海沿いの楕円の球場・芝・内野の土・照明塔（ロゴ・広告なし） | 建物 |
| 32 | 千葉 | 千葉ポートタワー | 菱形断面の細長いハーフミラーの塔 | 塔 |
| 33 | 千葉 | 東京ディズニーランド | 中央の一般的な西洋風の塔の集まり（城を想起させる簡略シルエット）、色分けした区画、水路、抽象化した施設（キャラクター・ロゴなし） | 面積型 |
| 34 | 千葉 | 東京ディズニーシー | 大きな内海と港町の建物の輪、火山の形の山、区画、灯台（キャラクター・ロゴなし） | 面積型 |
| 35 | 千葉 | 海ほたるPA | 海上の細長い人工島（護岸付き）・船形の建物・島の上の道路・西端のトンネル口・木更津へのアクアブリッジ | 島 |
| 36 | 千葉 | マザー牧場 | 丘の上の草地・牧場区画・白い柵・羊・花畑・赤い屋根の牧舎 | 面積型 |
| 37 | 千葉 | 鋸山・地獄のぞき | 山頂付近の石切場の岩壁と、崖から突き出す展望の岩・手すり（山自体は DEM のまま） | 目印 |
| 38 | 千葉 | 犬吠埼灯台 | 太平洋岸の白い円筒形の灯台と付属舎 | 塔 |

### 15.3 簡略化の方針・商標の扱い

- **精密建築模型ではなく「飛んで見たとき、あれは○○だと分かる」低ポリゴン・シンボリック表現**。優先順位はシルエット > 位置 > 色・特徴 > 軽さ > 細部。既存の東京スカイツリー・東京タワー・浅草寺・名古屋城・姫路城・厳島神社と同じ作り方です。
- **外部 3D モデル（Sketchfab・CGTrader など）は使用・ダウンロードしていません。** すべて Three.js の基本形状（箱・円柱・円錐台・球・トーラス・押し出し形状）と、地表に沿わせた多角形の面を組み合わせたオリジナルの簡略モデルです。テクスチャもありません。
- **企業ロゴ・キャラクター・商標デザインは再現していません。** 東京ディズニーランド・シーは「一般的な西洋風の塔の集まり」「火山の形」「水域」「色分けした区画」だけで場所を識別させ、固有キャラクターや特定のアトラクションの意匠は作っていません。フジテレビ・ZOZOマリンスタジアム・空港・渋谷の大型ビジョンも、ロゴ・文字・広告の代わりに無地の色だけです。
- **大きさの誇張**：塔・高層は縦横とも実物の約 4 倍（既存ランドマークと同じ「地形の縦 3 倍 × 1.2〜1.4」）、小さな像・建物は最大約 10 倍（鎌倉大仏・自由の女神・灯台）。面積型（皇居・空港・明治神宮・テーマパーク・牧場）は実寸に近い広さ。都市全体・山より大きくならず、近くの施設を隠さない大きさに抑えています（例：お台場の自由の女神とフジテレビは約 0.3km 離して重ならない）。
- **1km 格子の地形との整合**：地形データは一切変更していません。埋立地・人工島で地形が海になっている所（羽田の東半分と D 滑走路・海ほたる・八景島・東京ディズニーシーの一部・ゲートブリッジの中央防波堤側・横須賀の岸壁など）は、ランドマーク自身が持つ低い基盤（上面 = 海面 + 約 5m、縁は海面下までの護岸）で陸地として見せます。江の島は 1km 格子では島が表現されていないため、ランドマーク側で小さな島の起伏（高さ 60m 相当）を持ち、その上に塔を立てています。
- **位置の寄せ**（地形の海岸線・山頂に合わせたもの。`data/landmarks.json` の lat/lon に反映済み）

| ランドマーク | 実際の位置 | ステージ上の位置 | 理由 |
|---|---|---|---|
| 山下公園・氷川丸 | 35.4458, 139.6487 | 35.4500, 139.6525（約 0.55km） | 1km 格子では岸壁付近が陸地。船を海側、公園を陸側に置くため |
| 江の島シーキャンドル | 35.2997, 139.4803 | 35.2960, 139.4803（約 0.4km 南） | 1km 格子の海岸線が実際より南にあり、島が本土と重なるため |
| 八景島シーパラダイス | 35.3383, 139.6447 | 35.3383, 139.6600（約 1.4km 東） | 1km 格子では八景島の位置が陸地。沖の人工島として見せるため |
| 横須賀軍港 | 約 35.293, 139.667 | 35.2925, 139.6745（約 0.7km 東） | 桟橋・艦船を地形の海側に置くため |
| 千葉ポートタワー | 35.6010, 140.0950 | 35.6030, 140.0830（約 1.1km 西） | 1km 格子の海岸線が実際より西にあり、海沿いの塔として見せるため |
| 犬吠埼灯台 | 35.7078, 140.8687 | 35.7080, 140.8745（約 0.5km 東） | 1km 格子の岬の先端に合わせるため |
| 鋸山・地獄のぞき | 約 35.160, 139.837 | 35.1625, 139.8380 | 縮約後の地形の山頂付近に合わせるため |

### 15.4 ランドマークの LOD

既存の距離 LOD（モデルを詳細地形の読込後に 1 フレーム 1 件ずつ生成、`DIST` を越えたら非表示）に統合し、**3 段**にしました。

| 段 | 条件 | 内容 |
|---|---|---|
| 完全表示 | カメラ距離 < `fullKm` | すべての部品 |
| 簡略表示 | `fullKm` 〜 `showKm` | 同じビルダーを `GeoBuilder({ minPart })` で作り直し、最大辺が 0.045km（既存 17 件は 0.03km）未満の部品（窓の帯・木・ゴンドラ・手すり・横断歩道の縞・像の細部など）を省いた形 |
| 非表示 | `showKm` より遠い | 描画しない（ラベルも `labelKm` より遠いと出ない） |

| 区分（新規 38 件） | `showKm` | `fullKm` | `labelKm` | 例 |
|---|---|---|---|---|
| 空港 | 130 | 35 | 110 | 羽田・成田 |
| 高層・皇居 | 90 | 25 | 70 | 都庁・森タワー・ランドマークタワー・皇居 |
| 中規模 | 70 | 20〜22 | 50 | ドーム・競技場・ビッグサイト・橋 3・明治神宮・テーマパーク 2・幕張メッセ・海ほたる・江の島・犬吠埼 |
| 小規模 | 45 | 14 | 30 | 東京駅・自由の女神・渋谷・大仏・鶴岡八幡宮・赤レンガ・マリンタワー・氷川丸ほか |

- どちらの形も **1 件 = 1 ジオメトリ = draw call 1**（共有マテリアル 1 つ・頂点カラー）。切り替えは `mesh.geometry` の差し替えだけで、新しいマテリアル・テクスチャは増えません。
- 既存 17 件の表示距離（460km / 190km）は変えず、`fullKm` の既定 30km で簡略形を使うようにしました。
- 面積型・長い橋は `extentKm`（四隅）や `path` の各点を含む**すべての地形チャンクの詳細標高を読み込んでから**生成するので、チャンク境界をまたいでも地表に沿います。

### 15.5 ラベルの優先度と東京湾岸の密集対策

近距離（各ラベルの `nearDist` 以内）では、種類ごとに優先度の帯を固定しました（`js/labels.js` の `PRIO_NEAR`）。

| 順位 | 種類 | 近距離の優先度 |
|---|---|---|
| 1 | DHT ROUTE 重要ノード（0km START / RAIL END 9.6、寄港地 9.3、100km 距離ラベル 9.0） | 9.0〜9.6 |
| 2 | 新幹線駅（主要 8.6・一般 8.2） | 8.2〜8.6 |
| 3 | ランドマーク：7.0 + 重要度 `imp`（0.3〜0.9）+ 近さ（最大 0.3） | 7.0〜7.9 |
| 4 | 都市：6.0 + 0〜0.5（都市ランク） | 6.0〜6.5 |
| 5 | 湖沼・河川（近距離帯なし。0.8〜1.75 のまま） | 〜1.75 |

- 画面上で重なったら優先度の低い方を隠します（既存の仕組み）。ランドマーク同士は **重要度 → 近さ** で残す方が決まります（例：お台場ではレインボーブリッジ・フジテレビ・自由の女神、横浜ではランドマークタワー・コスモクロック・パシフィコ・赤レンガが近いものから順に出る）。
- 遠距離（`nearDist` より遠い）は全国俯瞰の読みやすさのため従来の値を使い、新規 38 件は駅（1.9〜）より下・湖沼（〜1.75）より上（1.82〜1.87）にしました。既存 17 件の遠距離の値は変えていません。
- 新規ランドマークのラベルは表示距離自体を 30〜110km に絞り、遠景ではモデルもラベルも出ません（首都圏全体の俯瞰 150km ではランドマークのラベル 0、都市名だけ）。
- 鹿児島新港のラベルは RAIL END（3.5km 先）と画面上で重なりやすいため、2 行目を短くして少し高い位置に出すようにしました（v5 でも近景では重なって隠れていた）。

### 15.6 都市メッシュとの干渉対策

- `data/landmarks.json` の `exclude`（円 `[lx, lz, r]`）・`excludeRect`（向きのある長方形 `[lx, lz, 半幅, 半奥行]`、heading で回転）で、ランドマークの範囲 + 約 0.15〜0.2km の余白には都市の建物を生成しません（既存のランドマーク除外マスクに追加）。空港・皇居・明治神宮・ビッグサイト・幕張メッセ・都庁などは長方形、塔・ドームは円。
- v6 から、セル中心だけでなく**ずらした後の建物の中心**でも除外を判定します（除外範囲の縁にビルが食い込まない）。
- 結果（QA で全 38 件の範囲内に残った建物数）：**0 棟**（都庁・ドームのグラウンド・皇居・羽田と成田の滑走路を含む）。

### 15.7 データ形式（landmarks.json の追加フィールド）

```jsonc
{ "id": "haneda-airport", "name": "羽田空港", "kind": "haneda", "lat": 35.5494, "lon": 139.7798, "heading": 0,
  "region": "東京", "tier": 1, "group": "kanto-v6",
  "showKm": 130, "fullKm": 35, "labelKm": 110, "nearKm": 110, "imp": 0.9,   // LOD・ラベル
  "extentKm": 4.5,                                                           // 生成前に詳細地形を読む範囲
  "excludeRect": [[-0.2, 0.2, 2.45, 2.5]], "exclude": [[3.4, 2.45, 1.8]] }   // 建物を建てない範囲（ローカル km）
// 橋：deckColor / deckW / deckT / trussColor、path の端点 "pad"（埋立地の基盤）、span type "gateTruss"（topM = 上弦の頂点の高さ m）
```

`mesh.userData` に `group: 'kanto-v6'` を追加（Raycaster で v6 追加分を区別できる）。

### 15.8 DHT 累積距離の新仕様

**DHT EXPRESS の距離は、東京 0 km から那覇 2060.9 km まで一度もリセットしません。** 交通手段が新幹線 → 接続 → フェリーと変わっても、同じ 1 本の距離軸で進みます。

| 地点 | DHT 累積距離（内部） | 表示 |
|---|---|---|
| 東京 | 0 | 0 km |
| 鹿児島中央（RAIL END） | 1325.9 | 1326 km（RAIL END ラベルは v5 どおり「鹿児島中央 1325.9 km」） |
| 鹿児島新港（FERRY START） | **1325.9** | **1326 km** |
| 名瀬 | 1708.9 | 1709 km |
| 亀徳 | 1817.9 | 1818 km |
| 和泊 | 1871.9 | 1872 km |
| 与論 | 1919.9 | 1920 km |
| 本部 | 2004.9 | 2005 km |
| 那覇（JOURNEY END） | **2060.9** | **2061 km** |

- 総距離 `journey.totalKm = 2060.9`（表示 2061 km）。v5 の 2064.4 km から変更。
- 表示は `displayKm(km) = Math.round(km)`（`route.js` から export）。
- v5 の「鹿児島新港 0 km」「航路 383 km」のような区間ごとの距離表示は**廃止**し、ラベルはすべて累積 km です（例：「名瀬港 / 奄美大島 · 1709 km」「鹿児島新港 / 1326 km · FERRY START」「那覇港 / 沖縄本島 · 2061 km · JOURNEY END」）。

### 15.9 鹿児島中央 → 鹿児島新港は距離に加算しない

- 接続区間（3.5km の道路沿いの線形）は **RAIL → FERRY の乗換演出区間**として、**見た目（暖色の破線）だけ残し、DHT 累積距離には加算しません**。`journey.json` では `fromKm = toKm = 1325.9`、`dhtKm: 0`、`visualKm: 3.5`、`role: "transfer"`。
- `getJourneyPosition(1325.9)` は鹿児島新港（フェリー区間の 0 km 地点）を返し、`atTransfer: true` を付けます。鹿児島中央の位置は 1325.8 などで新幹線区間の終端として引けます。
- 将来の乗換アニメーション用に `journey.getTransferPosition(t)`（t = 0..1、DHT は 1325.9 のまま）を用意しました（今回は使っていません）。
- `journey.stops` には鹿児島中央・鹿児島新港の両方が 1325.9 km で入り（v5 は同じ km の 2 件目を落としていた）、`stopsBetween(1325, 1326)` は両方を順に返します。

### 15.10 `getJourneyPosition()`（v6）

```js
const J = DHT.journey;
const q = J.getJourneyPosition(totalDht);   // totalDht = 東京からの累積 km（DHT 回数）だけを受け取る
// q.totalKm / q.journeyKm … 累積 km（クランプ後）   q.displayKm … 表示用の整数 km
// q.segmentType … 'rail' | 'ferry'（接続区間は距離 0 なので返らない）  q.segmentKm … 区間内の km（内部用）
// q.finished … 2060.9 以上   q.inRange … 0〜2060.9 の有限値   q.atTransfer … 1325.9 ちょうど
// q.nextStop / q.previousStop … journeyKm 付きの駅・港    q.x, q.y, q.z, q.lat, q.lon, q.headingRad
J.toJourneyKm('ferry-kagoshima-naha', 383);   // → 1708.9（区間内 km → 累積 km）
J.getTransferPosition(0.5);                    // → 接続区間の中ほど（DHT 1325.9）
```

| 入力 | 結果 |
|---|---|
| 0 | 東京・rail |
| 500 | 新幹線区間（京都〜新大阪） |
| 1325.9 | 鹿児島新港・ferry・segmentKm 0・`atTransfer: true` |
| 1500 | ferry（segmentKm 174.1） |
| 1708.9 | 名瀬 |
| 2004.9 | 本部 |
| 2060.9 | 那覇・`finished: true` |
| 2061 / 3000 / Infinity | 那覇でクランプ・`finished: true`・`inRange: false` |
| -5 / NaN | 東京でクランプ・`inRange: false` |

区間ごとの `rail.getPositionAtDistance(km)`・`ferry.getPositionAtDistance(km)` は v5 と同じ（区間内の km）。フェリーの寄港地データ（`ferry.ports[i].km`）も区間内 km のままで、`journeyKm`・`displayKm` を追加で持ちます。

### 15.11 海路 10km ノード・100km メジャーノード

| ノード | データ | 見た目 | 表示距離 |
|---|---|---|---|
| 海路 10km（74 個） | `journeyLayer.ferryNodes`：`km`（= 累積 1330, 1340 … 2060）、`segmentKm`（区間内）、`tier: 'ferry'` | 白〜アクアの小さく淡い光（v5 と同じ） | 130km まで、230km で消える |
| 海路 100km（7 個） | `journeyLayer.ferryMajorNodes`：1400・1500・1600・1700・1800・1900・2000、`tier: 'ferry-major'` | 航路灯より大きい（半径 0.55・最大 34px）・発光 1.45 倍・**リング付き**、色はアクア〜白 `#bdfff0`。新幹線の 100km ノードと同じ大きさ・リングで「同じ累積距離の節目」と分かる | 常時（遠景では光点）、ラベルは 70km 以内 |

- 最初の海路ノードは 1325.9 より大きい最初の 10 の倍数 **1330 km**、最後は **2060 km**。**鹿児島で 0 / 10 / 20 … にリセットしません。** 位置は累積 km → 区間内 km（−1325.9）→ フェリーの距離エンジンで求めます。
- 100km ラベルは新幹線と同じ書式「1400 km」…「2000 km」（`FERRY 100km` のような別距離表記はしない）。色だけアクア寄り（`.label--routekm-sea`）。
- v5 は寄港地から 3km 以内の航路灯を省いていましたが、v6 は 10km の倍数をすべて置きます（寄港地の球より小さいので重なっても見分けられる）。
- 新幹線側（0〜1320km の 10km ノード 133 個・100km・START・RAIL END）は v5 と同一です。ノードは全 222 個で 1 つの InstancedMesh（draw call 1）のまま。
- ルートの見た目（新幹線＝シアンの発光線、接続区間＝暖色の破線、フェリー＝アクア〜白の破線）は変更していません。

### 15.12 QA

ローカル HTTP サーバー（`python3 -m http.server`）＋ Chromium（Playwright・SwiftShader）で実際にページを開いて確認しました。結果は `qa/v6/`。

**数値 QA**（`qa/v6/numeric_route_qa.json`＝Node で `route.js` を実行、`qa/v6/ferry_qa.json`＝ブラウザ内）

| 項目 | 結果 |
|---|---|
| 東京 / 鹿児島中央 / 鹿児島新港 / 名瀬 / 亀徳 / 和泊 / 与論 / 本部 / 那覇 | 0 / 1325.9 / 1325.9 / 1708.9 / 1817.9 / 1871.9 / 1919.9 / 2004.9 / 2060.9（すべて一致） |
| `journeyTotal` | **2060.9**（表示 2061） |
| 海路 10km ノード | 74 個、1330〜2060、すべて 10 の倍数、累積 km（1325.9 以下へ戻らない） |
| 海路 100km ノード | 1400・1500・1600・1700・1800・1900・2000 の 7 個 |
| ノード順 | 新幹線 0〜1320・RAIL END 1325.9・海路 1330〜2060 が単調増加 |
| `getJourneyPosition(1500)` | ferry |
| `getJourneyPosition(2060.9)` | 那覇・`finished: true`（那覇港の位置と一致） |
| `getJourneyPosition(2061 以上)` | 那覇でクランプ・`finished: true`・`inRange: false`・座標は有限値 |
| 新幹線ノード | 133 個 + RAIL END 1325.9（v5 と同一） |

**ランドマーク QA**（`qa/v6/landmark_qa.json`、コンタクトシート `qa/v6/contact_landmarks_1〜5.jpg`）

38 件すべて：生成済み・地域が正しい（画像で目視）・地表に接地（モデルの頂点のいずれかが地表から 0.01 以内、塔・建物の足元は地表より少し下）・水中に沈んでいない（頂部は海面より上、海上のものは基盤の上）・空中に浮いていない・建物の侵入 0 棟・ラベルあり。

- ラベルは 38 件すべて存在し、近景（4〜5km）で表示されることを確認。お台場・自由の女神とパシフィコ横浜は、隣のより重要なランドマーク（フジテレビ・レインボーブリッジ／コスモクロック 21・ランドマークタワー）と画面上で重なる距離では優先度により隠れ、約 2.5km まで近づくと表示されます（重なり回避の仕様どおり）。
- 接地差（モデルの頂点と地表の最小差）は全件 0.02 以下（Y 単位。0.02 ≒ 標高 7m 相当）、モデルの頂部は全件海面より上（最小 Y 0.1）。

**首都圏広域 QA**（`qa/v6/region_*.jpg`）：東京 23 区 / 東京湾岸 / 羽田〜横浜 / 横浜〜鎌倉〜江の島 / 千葉・幕張・浦安 / 成田空港周辺 / 房総半島 / 東京・神奈川・千葉全体。

**海路 QA**（`qa/v6/ferry_*.jpg`）：鹿児島（RAIL END 1325.9 km と鹿児島新港 1326 km · FERRY START が両方表示）/ 1400 km / 1700 km と名瀬港 1709 km / 2000 km と本部港 2005 km / 那覇港 2061 km · JOURNEY END / 鹿児島〜奄美の広域。

**ブラウザ QA**（`qa/v6/browser_qa.json`）

| 項目 | 結果 | 詳細 |
|---|---|---|
| MAP VIEW: プリセット移動（東京都心） | OK | `{"target": [656.15, 0.04, -520.95], "cam": [648.3, 12.27, -542.52], "presetUsed": "UI ボタン「東京都心」をクリック"}` |
| MAP VIEW: ホイールでズーム | OK | `{"distBefore": 26.01, "distAfter": 12.82}` |
| MAP VIEW: 左ドラッグで回転 | OK | `{"dAzDeg": 331.9}` |
| ランドマーク LOD: 都庁 6km=完全 / 50km=簡略 / 130km=非表示 | OK | `{"near": {"lod": "full", "visible": true, "tris": 686, "label": true}, "mid": {"lod": "simple", "visible": true, "tris": 686, "label": fa…` |
| 都市 LOD: 近いほど建物が多く、遠景では 0 | OK | `{"near8km": 14591, "mid120km": 1934, "far500km": 0}` |
| R キー: ルート表示 OFF → ON | OK | `{"before": true, "afterOff": {"vis": false, "hiddenLabels": 29}, "afterOn": true}` |
| フェリー海路ノード（GPU 側のインスタンス） | OK | `{"instanceCount": 215, "ferryMinorInstances": 67, "ferryMajorInstances": 7, "first": 1330, "last": 2060}` |
| EXPLORE VIEW: キー 2 で飛空艇モード、高度 1km 以上 | OK | `{"aglKm": 11.38}` |
| EXPLORE VIEW: W で前進 | OK | `{"movedKm": 4.17}` |
| EXPLORE VIEW: A で左旋回 | OK | `{"dYawDeg": -324}` |
| EXPLORE VIEW: E で上昇 | OK | `{"dY": 1.39}` |
| キー 1 で MAP VIEW に戻る | OK | `{"map": true, "explore": false}` |
| console errors = 0 | OK | `[]` |
| HTTP 4xx/5xx = 0 | OK | `[]` |

- 起動〜全視点の移動・全 38 件の生成を通して **console error 0・HTTP 4xx/5xx 0**（ランドマーク QA・広域 QA・海路 QA の各セッションでも 0）。
- すべて `http://localhost:<port>/dht-express-stage/`（サブパス）で確認。ビルド不要・サーバー側処理なし・外部通信なし・相対パスのまま（GitHub Pages 対応は v5 と同じ）。
- MAP VIEW・EXPLORE VIEW の操作コード（`controls.js` / `camera.js`）は変更していません。

### 15.13 パフォーマンス

ヘッドレス Chromium（SwiftShader＝ソフトウェア描画）で、v5 と v6 を**同じスクリプト・同じ視点・同じ待ち時間**で計測しました（`qa/v6/perf_v5.json` / `perf_v6.json`。カメラを直接置き、地形・都市・ランドマークの生成が落ち着いてから `renderer.info` を取得）。ソフトウェア描画のため FPS・描画時間は実 GPU の参考にならないので、負荷は draw call と三角形で比較しています。

| 視点 | draw call v5 → v6 | 三角形 v5 → v6 | 表示中のランドマーク v5 → v6（うち簡略形） | ランドマークの三角形 v5 → v6 | 表示ラベル v5 → v6 |
|---|---|---|---|---|---|
| 全体俯瞰 | 96 → 96 | 25.4 万 → 25.4 万 | 0 → 0（0） | 0 → 0 | 11 → 11 |
| DHT ROUTE 全体 | 96 → 96 | 25.4 万 → 25.4 万 | 0 → 0（0） | 0 → 0 | 11 → 11 |
| 東京付近（150km） | 67 → 67 | 21.3 万 → 21.3 万 | 8 → 8（8） | 4,720 → 4,672 | 52 → 52 |
| 名古屋〜東海 | 112 → 112 | 28.2 万 → 28.2 万 | 7 → 7（7） | 3,864 → 3,816 | 28 → 28 |
| 関西 | 98 → 98 | 27.8 万 → 27.7 万 | 10 → 10（10） | 8,864 → 8,744 | 26 → 26 |
| 鹿児島 | 50 → 50 | 21.9 万 → 21.9 万 | 5 → 5（5） | 6,148 → 6,052 | 14 → 14 |
| 鹿児島〜奄美 | 56 → 56 | 16.2 万 → 16.2 万 | 0 → 0（0） | 0 → 0 | 15 → 15 |
| 沖縄 | 31 → 31 | 17.6 万 → 17.6 万 | 0 → 0（0） | 0 → 0 | 4 → 4 |
| 東京都心（26km） | 49 → 72 | 31.0 万 → 34.0 万 | 7 → 31（27） | 4,108 → 41,063 | 23 → 30 |
| 房総半島南部 | 33 → 35 | 16.8 万 → 16.9 万 | 7 → 43（41） | 4,108 → 52,366 | 0 → 1 |
| 三浦半島 | 43 → 49 | 22.3 万 → 22.9 万 | 8 → 44（37） | 4,720 → 52,954 | 4 → 7 |
| 東京湾岸（20km, 追加視点） | 53 → 70 | 35.0 万 → 37.6 万 | 7 → 43（34） | 4,108 → 53,974 | 49 → 56 |
| 横浜（8km, 追加視点） | 49 → 66 | 34.4 万 → 36.3 万 | 8 → 44（32） | 4,720 → 54,390 | 8 → 14 |
| 新宿上空（4km, 追加視点） | 49 → 54 | 36.2 万 → 37.0 万 | 7 → 41（20） | 4,108 → 52,983 | 28 → 33 |

- **東京から離れた視点（全体俯瞰・東海・関西・九州・沖縄・東京付近 150km）は v5 と完全に同じ**（draw call・三角形とも差 0〜0.1%）。新規 38 件は表示距離 45〜130km なので遠景では生成も描画もされません。
- 首都圏の近景では draw call **+5〜+23**、三角形 **+2〜+3 万**。ランドマークは 1 件 = draw call 1 で、表示距離内でも画面外は frustum culling で描かれません（東京都心 26km で表示対象 31 件 → 増えた draw call は 23）。
- 中距離では簡略形（`landmarkSimple`）が使われ、例えば東京湾岸 20km では 43 件中 34 件が簡略形。
- ランドマーク 1 件の三角形：完全形 160〜5,300（空港・皇居・競技場が多め）、合計（38 件すべて完全形）約 5.9 万。共有マテリアル 1 つ・テクスチャなし。ランドマークのジオメトリは「完全形 + 簡略形」の最大 2 つ／件（部品を省けないものは 1 つを共有）で、全 55 件生成時 85 個。
- ラベル DOM：399 → **444**（+38 ランドマーク + 海路 100km ラベル 7）。画面に出るラベルは重なり回避で首都圏近景でも +5〜7 程度。
- ルートノード：212 → **215**（新幹線 134 + 海路 74 + 寄港地 7。1 つの InstancedMesh、draw call 1 のまま）。
- 都市の建物数はランドマークの除外範囲の分だけわずかに減ります（東京都心 13,264 → 13,083）。
- 実 GPU（PC Chrome）での目安：v5 の首都圏近景（draw call 約 50・三角形 約 35 万）に対し v6 は draw call 約 70・三角形 約 37 万で、いずれも 60fps 帯の範囲です（draw call・三角形とも v5 の関西・東海の視点と同程度）。


---

## 16. FOREST SCHOOL の列車・船と進捗アニメーション（v7）

v6 の地図・地形・都市・ランドマーク・ルート・ノード・ラベル・UI・カメラプリセット・MAP VIEW / EXPLORE VIEW はそのままに、**列車・船の外観・配置・「昨日 → 今日」の移動アニメーション**だけを追加しました（クリックで内部画面へ切り替える機能は今回は対象外）。

### 16.1 ファイル（v7 で追加・変更）

| ファイル | 内容 |
|---|---|
| `models/forest-school-train.glb` | **新規**。列車 GLB（添付のまま。形状・頂点は変更なし） |
| `models/forest-school-ship.glb` | **新規**。船 GLB（同上） |
| `js/livery.js` | **新規**。塗装シェーダ（MeshStandardMaterial + onBeforeCompile）とロゴ・文字の CanvasTexture |
| `js/vehicles.js` | **新規**。`VehicleSystem`：距離 → 位置・向き・高さ・大きさ、アニメーション、遠景用の札 |
| `js/progress.js` | **新規**。進捗 API の取得（fetch → JSONP）・JSON の解釈・進捗パネル |
| `js/vendor/addons/loaders/GLTFLoader.js` ほか `addons/utils/BufferGeometryUtils.js`・`SkeletonUtils.js` | **新規**。three.js r187 同梱版（npm `three@0.187.0` の `examples/jsm/`、MIT） |
| `js/main.js` | 列車・船の生成（`actors` グループ）、API の読込開始、毎フレームの `vehicles.update()`、`window.DHT.vehicles` / `DHT.progress` |
| `js/config.js` | `ASSETS.models.train / ship`（相対パス） |
| `index.html` / `css/style.css` | 右上の進捗パネル、遠景の札（`.vehicle-tag`） |
| `qa/v7/` | QA 画像・結果（配信には不要・削除可） |

既存のデータ（地形・ルート JSON・駅・都市・ランドマーク）と `route.js`・`journey.js`・`controls.js`・`camera.js`・`ui.js`・`labels.js` は**変更していません**。

### 16.2 外観（四面図の再現）

GLB は 1 メッシュ・1 マテリアル・UV なし・テクスチャなし（Tripo 生成）。形状はそのまま使い、**読み込み後にマテリアルを差し替えて塗装**します。

- 塗り分けは**モデル座標（GLB の頂点座標）と法線の関数**（GLSL）。白ボディ・下部の深い緑帯・屋根肩の緑・窓（黒い枠 + ダークグレーのガラス、上がわずかに明るい）・ドアの目地と緑の取っ手・ヘッドライト（発光）を、GLB の窓の凹み・ドア・ライトの位置を正射影で測った座標に合わせて角丸矩形などの距離関数で描いています。輪郭は `fwidth()` でアンチエイリアス（近づいてもにじまない）。
- **ロゴと「FOREST SCHOOL」**は実行時に Canvas 2D で描いた CanvasTexture を側面へ投影。**左右どちらの側面でも「樹木ロゴ → FOREST SCHOOL」の順に読める**向き（四面図と同じ。鏡文字にならない）。列車は前後のドアの間、船は船体中央、船の煙突側面には樹木ロゴ。
- 質感：ラフネス 0.42〜0.45・メタルネス 0（テカりすぎない）、ガラスは 0.26。外部画像・フォントの読み込みなし（文字は端末のサンセリフ太字で描画し、幅を四面図の比率に合わせる）。
- 色（四面図から採取した sRGB）：白 `#f1f0ec`、緑帯 `#1d5a2b`、ライン `#25693a`、ガラス `#3b4046`、窓枠 `#121517`、文字 `#1c5a2a`。

| 列車 | 船 |
|---|---|
| リニア風の丸い先頭はそのまま。屋根の肩の緑が先頭で下りて前面窓の両脇の柱になり、屋根の中央は白。側面 3 枚窓・前後ドア・先頭の回り込み窓・後端の窓・左右のヘッドライト | 2 層の窓（下層 5 枚・上層 5 枚、船尾面にも回り込み）、上層の上を流れて操舵室の上へ持ち上がる緑の波ライン、操舵室の窓、船首の V 字に下がる緑の船底、両舷の前照灯、煙突の緑の頂部・前縁と樹木ロゴ |

四面図との並べ比べ：`qa/v7/compare_train.jpg`、`qa/v7/compare_ship.jpg`。

### 16.3 進捗 API

```text
https://script.google.com/macros/s/AKfycbxsONUT6yWRWFNE2KYs3tcagDWqtWEVcg-GDlFN5YJCOoDOolCMphfs0gXYDR1jW-le/exec
```

- **まず通常の fetch**（GET、カスタムヘッダなし＝プリフライトなしの単純リクエスト）。応答が取れない・JSON でない（CORS・ネットワーク・ログイン画面の HTML など）ときは **JSONP（`?callback=__dhtProgressCb…`）に自動で切り替え**ます。GAS の ContentService は通常 `Access-Control-Allow-Origin: *` を返すので、GitHub Pages では fetch で取得できる想定です。
- `?apiMode=jsonp` / `?apiMode=fetch` で方式を固定、`?api=<URL>` で取得先を差し替え可能。
- 解釈：`progress.currentKm` = 今日の終点、`progress.previousProgressKm` = 昨日までの始点（無ければ `progress.yesterdayKm`、それも無ければ 0）。数値は文字列（`"1,150.5"`）でも可。`todayDeltaKm` はパネルの表示用（移動量は常に `currentKm − 始点`）。
- 取得は起動と同時に始め、地形の読み込みを待ちません。失敗時はパネルに「進捗データを取得できませんでした（0 km 表示）」と出し、列車は東京に置きます（`console.warn` のみ）。
- **確認用の上書き**（API を呼ばない）：`?km=1500&prev=1450`。

### 16.4 距離 → 列車・船

| | 表示用距離 | 位置 |
|---|---|---|
| 列車（陸路） | start = min(prev, 1325.9)、end = min(cur, 1325.9) | `journey.rail.getPositionAtDistance(km)` |
| 船（海路） | start = clamp(max(prev, 1325.9), 1325.9, 2060.9)、end = clamp(max(cur, 1325.9), 1325.9, 2060.9) | 累積 km → フェリー区間内 km → `journey.ferry.getPositionAtDistance()`（`getJourneyPosition` と同じ換算） |

- cur ≤ 1325.9：列車が昨日 → 今日へ進み、船は**鹿児島新港で出航待ち**（停泊表示）。
- cur > 1325.9：列車は**鹿児島中央（RAIL END）で停止**、船が海路上を昨日 → 今日へ。昨日が陸路・今日が海路のときは**列車（→ 鹿児島中央）→ 船（鹿児島新港 →）の順**に続けて再生。接続区間（鹿児島中央 → 新港）はアニメーション対象外。
- 那覇（2060.9 km）以降は那覇で停止。距離はすべて既存の累積 km（v6）と同じ軸です。

### 16.5 配置・向き・アニメーション

- **向き**：ルート上の km ± 車体長の 4 割の 2 点から接線を求め、常に東京 → 那覇の進行方向を向く（後退データでも逆を向かない）。
- **高さ**：列車はルート線と同じ規則（詳細地形の周囲最大標高 + 市街地の持ち上げ + 遠景での粗い地形・距離に応じた持ち上げ）を車体の前・中・後の 3 点で取った最大値の上に、車体長の 1.5% 浮かせて置く（坂・谷・市街地でめり込まない）。船は海面（Y = 0、港の近くで陸地にかかる場合は地表）の少し上。
- **大きさ**：画面上で列車 約 64px・船 約 58px の長さになるよう、カメラ距離に応じて車体長を 0.4〜44 km（船 0.36〜40 km）で変える。近景ではほぼ実物大、遠景でも位置が分かる。さらに画面上で 34px 未満になる遠景では小さな札（「列車」「船」）を車体の上に出す（出航前で遠い船は出さない）。
- **アニメーション**：ページ表示後に自動で 1 回再生（開始 1.2 秒後）。1 区間 4.5〜7 秒（増分に応じて）、陸路 → 海路をまたぐ日は合計 8 秒以内、easeInOutCubic。増分 0 km ならその場に静止。ループはせず、右上パネルの「▶ 再生」で何度でも再生。パネルには「昨日 → 今日」「増分」「現在 km（再生中は数字が進む）」「列車 / 船 / 列車 → 船」と取得方式（FETCH / JSONP / URL 指定）。
- **カメラ**：既存のプリセット・初期視点は変更なし。パネルの「列車へ」「船へ」で今日の位置へ移動（進行方向の斜め後ろ、距離 14 km。既存の `goPreset()` を使用）。

```js
DHT.vehicles.plan;                 // { prev, cur, train:{from,to,moving}, ship:{from,to,moving,active,docked} }
DHT.vehicles.play();               // 再生し直す
DHT.vehicles.positionAt('ship', 1708.9); // 累積 km → 位置（名瀬）
DHT.progress;                      // { progress, raw, source:'fetch'|'jsonp'|'url', plan }
```

### 16.6 パフォーマンス

- 追加の draw call は **+2**（列車 1・船 1。全体俯瞰で 96 → 98）。三角形 +約 1.9 万（列車 8,292・船 11,114）。テクスチャは CanvasTexture 4 枚（2048×330 前後 ×2、256×256 ×2）。
- 配信データの追加：GLB 2 つ 約 470KB、v7 の JS 約 41KB ＋ three.js 同梱の GLTFLoader 一式 約 170KB。ビルド不要・外部ライブラリなし。

### 16.7 QA（ローカル HTTP サーバー + Chromium / Playwright・SwiftShader、サブパス `/dht-express-stage/`）

API は Playwright で応答を差し替えて検証しました（このサンドボックスからは script.google.com に接続できないため。実 API の応答形式は §16.3 の想定に基づく）。結果は `qa/v7/browser_qa.json`。

| シナリオ | 取得方式 | 列車 km | 船 km | 結果 |
|---|---|---|---|---|
| A 陸路（521.0 → 562.4） | fetch | 521 → 562.4 | 鹿児島新港で待機 | OK |
| B 海路（1660.8 → 1702.3） | fetch | 鹿児島中央で停止 | 1660.8 → 1702.3 | OK |
| B2 fetch が HTML を返す → JSONP | fetch → JSONP | 〃 | 1660.8 → 1702.3 | OK（自動切替） |
| C 陸路 → 海路（1301.5 → 1361.0） | fetch | 1301.5 → 1325.9 | 1325.9 → 1361.0 | OK（列車 → 船の順） |
| D 増分 0（800 → 800） | fetch | 800 で静止 | 待機 | OK |
| E 那覇超え（2040 → 2075） | fetch | 停止 | 2040 → 2060.9（那覇で停止） | OK |
| F previousProgressKm なし・文字列（yesterdayKm "1,120" → "1,150.5"） | fetch | 1120 → 1150.5 | 待機 | OK |
| G 始点なし（→ 35） | fetch | 0 → 35 | 待機 | OK（仕様どおり 0 から） |
| H 山間部（865 → 905、徳山付近） | fetch | 865 → 905 | 待機 | OK |
| I `?apiMode=jsonp` | JSONP | 280 → 300 | 待機 | OK |

- 全シナリオで **console error 0・HTTP 4xx/5xx 0**。進行方向と車体の向きの内積はすべて正（逆向きなし）。車体の底は地表・海面より上（めり込みなし）。
- 既存機能：プリセット 21 件のまま・「東京都心」移動・`R` キー・EXPLORE VIEW ⇄ MAP VIEW を確認（`controls.js` / `camera.js` 未変更）。
- 画像：`qa/v7/compare_*.jpg`（四面図との比較）、`close_*.jpg`（近景：列車・船・鹿児島）、`<シナリオ>_overview / focus_mid / focus_end.jpg`（全体・再生中・再生後）。

### 16.8 既知の注意点

- **実 API には未接続で検証**しています（開発環境から Google に接続できないため、同じ形式の JSON で fetch / JSONP の両経路を確認）。GitHub Pages 上で初回に「FETCH」または「JSONP」がパネル右上に出ることを確認してください。fetch が CORS で拒否される環境では、ブラウザが CORS エラーを 1 行コンソールに出したうえで JSONP に切り替わります（気になる場合は `progress.js` の既定 `mode` を `'jsonp'` に）。
- 文字は端末のサンセリフ太字で描くため、OS によって字形がわずかに変わります（幅・位置は固定）。
- 塗装は GLB の現在の形状に合わせた座標で描いています。GLB を作り直した場合は `js/livery.js` の座標（窓・ドア・デカールの範囲）を合わせ直してください。
- RAIL END（鹿児島中央）で停止中の列車は、近景では RAIL END の発光ノードと重なって見えにくいことがあります。
- 増分がマイナス（データ修正などで今日 < 昨日）の場合は後退して表示しますが、車体は進行方向を向いたままです。

---

## 17. VEHICLE VIEW・時間帯・夜景・灯台・全国ランドマーク・南国の海（v8）

v7 の地形（実 DEM）・都市メッシュ・湖沼・河川・新幹線ルート・フェリー航路・距離ノード・既存ランドマーク 55 件・MAP VIEW・EXPLORE VIEW・FOREST SCHOOL の列車と船・2027 GAS API（fetch → JSONP）・昨日 → 今日のアニメーション・`?km=&prev=`・GitHub Pages 対応はそのままに、次を増築しました。

1. **VEHICLE VIEW**（`3` キー / 上部の 3 番目のボタン）を追加し、**初期表示**にした（§17.2）
2. **時間帯モード**：明石市の日出・日没（JST）から MORNING / DAY / EVENING / NIGHT を自動判定（§17.3〜17.4）
3. **都市の灯り**：夕方は決定的な 50%、夜は 100% の都市ブロックが窓の灯りで光る。遠景は街明かりの光点（§17.5）
4. **灯台 13 件**（夕方・夜に点灯。灯火の光点と回転する光芒）（§17.6）
5. **全国ランドマーク 195 件**（東京・神奈川・千葉以外、北緯 37°40′23″ 以南。3 段 LOD）（§17.7）
6. **沖永良部島以南のエメラルドの浅瀬**（§17.8）

### 17.1 ファイル（v8 で追加・変更）

| ファイル | 内容 |
|---|---|
| `js/vehiclecam.js` | **新規**。VEHICLE VIEW の追跡カメラ（`VehicleFollowController`） |
| `js/timeofday.js` | **新規**。明石市の日出・日没計算、時間帯判定、見た目のプリセットと補間、共有 uniform（`TOD_UNIFORMS`） |
| `js/nightlights.js` | **新規**。都市ブロックの窓の灯り・ランドマークのライトアップ（既存マテリアルへの onBeforeCompile） |
| `js/lighthouses.js` | **新規**。灯台の灯火（光点 + 回転する光芒、InstancedMesh 2 つ） |
| `js/landmarks-japan.js` | **新規**。全国ランドマークと灯台のパラメータ付きビルダー（城・神社・寺・塔・像・滝・峡谷・庭園・町並み・海岸の岩・山頂・空港など 50 種） |
| `data/landmarks-v8.json` | **新規**。全国ランドマーク 195 件 + 灯台 12 件（犬吠埼は既存モデルに `augment` で灯火を追加） |
| `tools/landmarks/build_v8.py` | **新規**。`landmarks-v8.json` の生成（1 行 = 1 件の表。北限・東京/神奈川/千葉・既存との重複を検査） |
| `js/main.js` | VEHICLE VIEW（初期モード）、時間帯、灯台の組み込み。列車・船の再生を実時間に（低 FPS でも 4〜8 秒で終わる） |
| `js/vehicles.js` | `followTarget()`（追跡対象）、陸 → 海をまたぐ日の乗換区間（1.6 秒）、`followOverride` |
| `js/environment.js` | `applyLook()`（時間帯の空・霧・ライト・海）、沖永良部島以南の海面を少し透明に |
| `js/terrain.js` | 頂点属性 `urban`（夜の街明かりの光点）と、海面下の地形のエメラルド〜ターコイズの色（シェーダのみ） |
| `js/cities.js` / `js/landmarks.js` | 夜の灯りのパッチ。landmarks.js は `landmarks-v8.json` の読み込み・ビルダーの統合・「待ち行列のうちカメラに近いものから生成」 |
| `js/landmarks-kanto.js` | 小道具（drape・pad・torii など）を export しただけ（既存モデルは変更なし） |
| `js/ui.js` / `index.html` / `css/style.css` | 3 モード（`1` MAP / `2` EXPLORE / `3` VEHICLE）、VEHICLE VIEW の操作説明、右上パネルの時間帯バッジ |
| `js/config.js` | `ASSETS.landmarksV8` |
| `qa/v8/` | QA 画像・数値（配信には不要・削除可） |

`route.js`・`journey.js`・`progress.js`・`livery.js`・`controls.js`・`camera.js`・`labels.js`・`stations.js`・`water.js`、地形・ルート・都市・水系のデータは**変更していません**。

### 17.2 VEHICLE VIEW

- **三人称の追跡カメラ**：乗り物の**斜め後方（右後ろ 18°）2.6 km・対地高度 1.0 km**。注視点は乗り物の 1.4 km 前方で、進行方向の先・ルート・地形・都市・ランドマークが見える。乗り物は画面中央のやや下。
- **高さ**：カメラ直下と乗り物直下の地表の高い方 + 1.0 km（時定数 0.5 秒で追従）。急斜面でもカメラ直下の地表 + 0.25 km は必ず確保（山で地面に潜らない）。
- **スムージング**：位置は乗り物にほぼ遅れずに付く（高速の再生中でも画面から逃げない）。向きは進行方向の角度を時定数 0.9 秒・**最大 50°/秒**で追う（ガタつき・急カーブでの極端な回り込みを防ぐ）。進行方向は v7 の接線（km ± 車体長の 4 割）なので常に前向き。
- **追跡対象**：0〜1325.9 km は列車、1325.9 km 超〜2060.9 km は船。再生中は「今動いている区間」の乗り物。
- **陸 → 海をまたぐ日**（例：昨日 1315 → 今日 1340 km）：①列車を鹿児島中央まで追跡 → ②**乗換区間**：v6 の `journey.getTransferPosition(t)` で鹿児島中央 → 鹿児島新港の接続線上を 1.6 秒かけて移動（向きは終盤に船の向きへなめらかに）→ ③船へ切り替え → ④船を今日の位置まで追跡。カメラは連続した位置を追うのでワープしない。
- **初期表示**：ページを開くと全体俯瞰 → 列車・船と API の準備ができた時点で、既存の滑らか移動（`rig.flyTo`、約 3 秒）で今日担当の乗り物の後ろへ飛び、追跡を開始。飛び終わってから「昨日 → 今日」を再生する（飛行中に乗り物が動いて追跡位置がずれないように）。
- **操作**：ドラッグで追跡の方位を左右にずらす（離すとゆっくり真後ろへ戻る）、ホイールで距離 0.5〜4 倍。右上の「列車へ / 船へ」は VEHICLE VIEW 中は追跡対象の切り替え（他モードでは v7 どおりその位置へ移動）。カメラプリセットを選ぶと MAP VIEW に切り替えて移動。`1` / `2` で MAP / EXPLORE へ。

### 17.3 時間帯の判定（明石市の日出・日没）

- 基準：**JST（Asia/Tokyo）**と、日本標準時の基準子午線（東経 135°）が通る**兵庫県明石市**（明石市立天文科学館付近 北緯 34.6492°・東経 135.0012°）。
- 日出・日没：外部 API を使わず、**日出の方程式**（平均近点角・中心差・黄経 → 赤緯、均時差、高度 -0.833°＝大気差と太陽の視半径）でその日ごとに計算（`js/timeofday.js` の `sunTimes()`）。神戸の公表値との差は 1〜2 分程度（2026-11-10：日出 06:28・日没 16:59、夏至 04:47・19:15、冬至 07:03・16:53）。

| モード | 期間 |
|---|---|
| NIGHT | 日没 〜 翌日の日出 |
| EVENING | 日没の 1 時間前 〜 日没 |
| MORNING | 日出 〜 10:00 JST |
| DAY | 10:00 JST 〜 EVENING の開始 |

- 30 秒ごとに判定し、変わったら約 4 秒かけて見た目を補間。朝は日出後 30 分だけ夕方と同じ 50% の建物の灯りを徐々に消す（暗い時間帯との境界をなめらかに）。
- **確認用**：`?timeMode=morning|day|evening|night` で固定（公開状態でも有効）。右上パネルに現在のモード（バッジにカーソルを置くと日出・日没時刻）。

### 17.4 時間帯ごとの見た目

| | MORNING | DAY | EVENING | NIGHT |
|---|---|---|---|---|
| 空・霧 | 爽やかな青 | v7 と同じ | 地平線が橙、天頂は青紫 | 深い紺 |
| 太陽 | 東の低い暖かい光（強さ 2.05） | v7 と同じ北西の光（2.3） | 西の低い橙の光（2.2）、環境光を弱めて山の陰影を強く | 月明かり（青白 0.5）+ 青い環境光 0.62（地形は真っ黒にしない・海岸線が読める） |
| 都市の灯り | なし（日出直後のみ残光） | なし | 50% の棟・街明かりの点 | 100% の棟・街明かりの点、壁を暗くして窓を際立たせる |
| 灯台 | 消灯 | 消灯 | 点灯 | 点灯 |
| ランドマーク | — | — | 淡いライトアップ | ライトアップ |
| 南国の浅瀬 | 明るいターコイズ | 最も鮮やかなエメラルド | 暖色を受けた青緑 | 暗い青緑 |

ルートの発光線・10km / 100km ノードは v7 のまま（加算合成なので夜に映える）。比較画像：`qa/v8/timeofday/contact_timeofday.jpg`（東京都心・山岳部・瀬戸内・鹿児島・沖縄 × 4 モード）。

### 17.5 都市ブロックの灯り（夕方 50%・夜 100%）

v8 の途中経過では、地形の市街地全体に一様な emissive を乗せていたため「オレンジの染み」に見えていました（地形の 1km / 4km 格子の頂点に持たせた都市密度がなめらかに補間されていた）。これを廃止し、次の 2 段構成にしています（いずれも bloom・ブラー・スプライト・テクスチャなし）。

- **建物（近景・中景）**：既存の都市ブロック（InstancedMesh、1 インスタンス = 1 棟）の共有マテリアルを onBeforeCompile で拡張。
  - 棟ごとの値 `h = hash(棟の位置 x, z)`（`instanceMatrix` の平行移動成分から）。**`h < 点灯率` の棟だけ点灯**：EVENING は 0.5、NIGHT は 1.0。位置から決まる値なので**毎回同じ 50% の棟**が点き、フレームごとに変わらない（チラつかない）。
  - 点灯した棟は**壁の窓**（階高 3.6m × 間口 6m の格子、窓ごとのハッシュで約 5〜6 割が点灯、暖色と白の 2 色）と**屋上の小さな灯り**。
  - 窓の格子が画面上で 1px より細かくなる中景では、窓を 2×2・4×4…とまとめた「窓の塊」の格子に切り替え（隣の段と混ぜる）、点灯／消灯の斑を保ったまま粗くする（のっぺり光らない）。
  - NIGHT は壁のアルベドを 62% 暗くして窓の灯りを際立たせる（EVENING は 18%）。
- **街明かりの光点（遠景）**：地形の頂点属性 `urban`（都市密度 × 平坦さ）の範囲に、格子ごとに最大 1 点の小さな光点（画面上 1〜2px）。格子はカメラ距離で 0.15km → 4.8km と 2 倍ずつ切り替え（隣の段と混ぜる）、点灯は格子ごとの決定的ハッシュ < 都市密度 × 点灯率（夕方 0.5 / 夜 1.0）。建物が描かれない全国俯瞰でも、都市が「光の点の集まり」として見える。
- 比較画像：`qa/v8/citylights/contact_citylights.jpg`（昼 / 夕方 / 夜 × 近景 1.6km / 中景 8km / 遠景 120km）。

### 17.6 灯台 13 件

| # | 灯台 | 所在 | 緯度 | 経度 | モデル |
|---|---|---|---|---|---|
| 1 | 犬吠埼灯台 | 千葉県銚子市 | 35.7080 | 140.8745 | v6 の既存モデル（white）+ v8 灯火 |
| 2 | 野島埼灯台 | 千葉 | 34.9020 | 139.8880 | 高さ 140 m 相当（ワールド） |
| 3 | 観音埼灯台 | 神奈川 | 35.2563 | 139.7449 | 高さ 100 m 相当（ワールド） |
| 4 | 城ヶ島灯台 | 神奈川 | 35.1348 | 139.6110 | 高さ 75 m 相当（ワールド） |
| 5 | 神子元島灯台 | 静岡 | 34.5706 | 138.9439 | 高さ 120 m 相当（ワールド）・黒帯 |
| 6 | 御前埼灯台 | 静岡 | 34.5960 | 138.2260 | 高さ 110 m 相当（ワールド） |
| 7 | 潮岬灯台 | 和歌山 | 33.4352 | 135.7540 | 高さ 110 m 相当（ワールド） |
| 8 | 経ヶ岬灯台 | 京都 | 35.7790 | 135.2240 | 高さ 80 m 相当（ワールド） |
| 9 | 出雲日御碕灯台 | 島根 | 35.4334 | 132.6300 | 高さ 210 m 相当（ワールド） |
| 10 | 角島灯台 | 山口 | 34.3536 | 130.8460 | 高さ 150 m 相当（ワールド）・石造の灰色 |
| 11 | 室戸岬灯台 | 高知 | 33.2445 | 134.1776 | 高さ 90 m 相当（ワールド） |
| 12 | 足摺岬灯台 | 高知 | 32.7248 | 133.0189 | 高さ 100 m 相当（ワールド） |
| 13 | 都井岬灯台 | 宮崎 | 31.3657 | 131.3449 | 高さ 90 m 相当（ワールド） |

- モデル：白い（角島は石の灰色）円筒の塔・回廊・灯室・ドーム・付属舎。1km 格子の地形では岬の先端や神子元島が海になるため、足元が海面以下なら**岩と草の基盤**の上に立てる（神子元島など）。高さは実物の約 5 倍（日御碕は日本一高い石造灯台として最も高い）。
- **点灯方式**（`js/lighthouses.js`）：
  - 灯火の光点：13 個で 1 つの InstancedMesh（カメラを向く板 + 自前シェーダ、加算合成）。近くでは灯室の大きさ、遠くでも**最小 4px**の暖色の光点（全国俯瞰でも海岸線に点々と見える）。
  - **回転する光芒**：灯台ごとに反対向き 2 本 × 縦横 2 面 = 4 枚の細長い板（全 52 枚で 1 つの InstancedMesh）。周期 10〜18 秒で回転し、光芒がカメラを向いた瞬間に光点が明るくなる（閃光）。長さは距離に応じて 2.5〜14 km。
  - PointLight・影・ポストプロセスは使わない。draw call は点灯時のみ +2、MORNING / DAY は描画しない。
- 画像：`qa/v8/landmarks/contact_lighthouses_day.jpg` / `contact_lighthouses_night.jpg`。

### 17.7 全国ランドマーク（195 件）

- 対象：**東京・神奈川・千葉以外、かつ北緯 37°40′23″ 以南**（生成スクリプトで検査）。新幹線沿線だけでなく、山陰・四国・紀伊半島・宮崎・南西諸島を含む 38 府県。
- **既存との重複なし**：v7 までの 55 件（東京スカイツリー〜犬吠埼灯台）と id・名称が重複しないことを生成時に検査。富士山・阿蘇山・桜島・屋久島は既存の地形と地名ラベルを使い、阿蘇は「中岳火口」、屋久島は「縄文杉」として追加。浜名湖・中禅寺湖・猪苗代湖・宍道湖・諏訪湖・富士五湖は既存の水系のまま（湖を新しく作らない）。
- **対象外**：弥彦神社・弥彦山（北緯 37.70°）、佐渡島（南端でも北緯 37.8°）は北限より北のため対象外。
- 表現：Three.js の基本形状を組み合わせた**パラメータ付きビルダー**（`js/landmarks-japan.js`）。シルエット・色・高さ・配置・地形との関係を優先し、細部は省略。商標ロゴ・キャラクターは使わない（ハウステンボスは欧風の街区、境港は観光の通り、サンメッセ日南は一般的な石像の列）。
- **LOD**（既存の 3 段 LOD をそのまま使用）：L（大型）は 140km、M は 85km、S は 50km より遠いと**非表示**（生成もしない）。近距離（32 / 22 / 14 km 以内）は完全形、その先は小部品（木・灯籠・手すりなど 0.03km 未満）を省いた簡略形。生成は詳細地形の読み込み後、**待ち行列のうちカメラに最も近いものから 1 フレーム 1 件**。
- ラベル：既存の優先順位（ROUTE ノード > 駅 > ランドマーク > 都市 > 水系）と距離の間引き・重なり回避をそのまま使用（遠距離の優先度は首都圏 38 件と同じ帯）。
- 建物の除外範囲：ビルダー種別ごとの半径（`JAPAN_EXCLUDE`）、モデルが大きいものは `excludeR` で個別に指定。

| 都道府県 | 件数 | ランドマーク（表現） |
|---|---|---|
| 新潟 | 3 | アオーレ長岡・長岡駅（建物）、苗場スキー場（山頂の目印）、清津峡（峡谷） |
| 福島 | 5 | 鶴ヶ城（城（天守））、白河小峰城（城（天守））、猪苗代湖畔・天鏡閣（洋館・教会）、磐梯山（山頂の目印）、大内宿（町並み） |
| 茨城 | 5 | 牛久大仏（像）、偕楽園（庭園）、筑波山（山頂の目印）、鹿島神宮（神社）、袋田の滝（滝） |
| 栃木 | 5 | 日光東照宮（神社）、華厳の滝（滝）、中禅寺湖畔・二荒山神社中宮祠（神社）、宇都宮二荒山神社（神社）、足利学校（建物） |
| 群馬 | 5 | 富岡製糸場（建物）、草津温泉・湯畑（町並み）、榛名山・榛名湖（山頂の目印）、赤城山（山頂の目印）、高崎白衣大観音（像） |
| 埼玉 | 6 | 川越・時の鐘（塔（五重塔など））、川越・蔵造りの町並み（町並み）、さいたまスーパーアリーナ（建物）、鉄道博物館（建物）、秩父神社（神社）、首都圏外郭放水路（放水路） |
| 山梨 | 5 | 富士急ハイランド（テーマパーク）、武田神社（神社）、甲府城（舞鶴城公園）（城跡（石垣））、昇仙峡（峡谷）、河口湖大橋（橋（既存の橋ビルダー）） |
| 長野 | 6 | 松本城（城（天守））、善光寺（寺）、諏訪大社（上社本宮）（神社）、諏訪湖畔・上諏訪温泉（間欠泉）（町並み）、上高地・河童橋（小さな橋）、軽井沢駅（建物） |
| 静岡 | 5 | 三保松原（砂浜・砂州・松原）、久能山東照宮（神社）、浜松城（城（天守））、浜名湖・弁天島の大鳥居（大鳥居）、熱海城（城（天守）） |
| 富山 | 5 | 富山城（城（天守））、立山（雄山）（山頂の目印）、黒部ダム（ダム）、雨晴海岸（海岸の岩）、新湊大橋（橋（既存の橋ビルダー）） |
| 石川 | 5 | 金沢城（城（天守））、兼六園（庭園）、金沢駅・鼓門（鼓門）、千里浜なぎさドライブウェイ（砂浜・砂州・松原）、能登島大橋（橋（既存の橋ビルダー）） |
| 福井 | 5 | 福井県立恐竜博物館（卵形ドーム）、永平寺（寺）、東尋坊（海岸の岩）、丸岡城（城（天守））、敦賀赤レンガ倉庫（建物） |
| 岐阜 | 5 | 岐阜城（城（天守））、白川郷（町並み）、高山・古い町並（町並み）、郡上八幡城（城（天守））、養老の滝（滝） |
| 愛知 | 5 | 犬山城（城（天守））、熱田神宮（神社）、名古屋港水族館（水族館）、豊田スタジアム（スタジアム／ドーム）、中部国際空港セントレア（空港（人工島）） |
| 三重 | 5 | 伊勢神宮（内宮）（神明造）、夫婦岩（海岸の岩）、鳥羽水族館（水族館）、志摩スペイン村（テーマパーク）、鈴鹿サーキット（サーキット） |
| 滋賀 | 5 | 彦根城（城（天守））、延暦寺（根本中堂）（寺）、琵琶湖大橋（橋（既存の橋ビルダー））、近江八幡の水郷（町並み）、安土城跡（城跡（石垣）） |
| 京都 | 5 | 清水寺（清水寺（舞台））、伏見稲荷大社（千本鳥居）、平等院鳳凰堂（鳳凰堂）、東寺五重塔（塔（五重塔など））、天橋立（砂浜・砂州・松原） |
| 大阪 | 5 | 大阪城（城（天守））、通天閣（塔）、あべのハルカス（塔）、太陽の塔（太陽の塔）、関西国際空港（空港（人工島）） |
| 兵庫 | 4 | 神戸ポートタワー（塔）、南京町（町並み）、六甲山（山頂の目印）、竹田城跡（城跡（石垣）） |
| 奈良 | 5 | 東大寺大仏殿（大仏殿）、春日大社（神社）、興福寺五重塔（塔（五重塔など））、法隆寺（寺）、平城宮跡（宮跡） |
| 和歌山 | 6 | 和歌山城（城（天守））、高野山・根本大塔（塔（五重塔など））、那智の滝（滝）、青岸渡寺（三重塔）（塔（五重塔など））、潮岬（本州最南端）（草地の岬）、白浜・円月島（海岸の岩） |
| 鳥取 | 5 | 鳥取砂丘（砂浜・砂州・松原）、砂の美術館（建物）、三徳山投入堂（懸造の堂）、大山（山頂の目印）、境港・水木しげるロード（街区）（町並み） |
| 島根 | 5 | 出雲大社（大社造）、松江城（城（天守））、石見銀山（町並み）、宍道湖・嫁ヶ島（大鳥居）、足立美術館（庭園）（庭園） |
| 岡山 | 4 | 岡山城（城（天守））、後楽園（庭園）、倉敷美観地区（町並み）、備中松山城（城（天守）） |
| 広島 | 3 | 原爆ドーム（原爆ドーム）、広島城（城（天守））、尾道・千光寺（寺） |
| 広島・愛媛 | 1 | 多々羅大橋（しまなみ海道）（橋（既存の橋ビルダー）） |
| 山口 | 6 | 錦帯橋（小さな橋）、瑠璃光寺五重塔（塔（五重塔など））、角島大橋（橋（既存の橋ビルダー））、秋吉台（カルスト）、秋芳洞（峡谷）、萩城下町（町並み） |
| 徳島・兵庫 | 1 | 大鳴門橋（橋（既存の橋ビルダー）） |
| 徳島 | 4 | 鳴門の渦潮（渦潮）、阿波おどり会館（建物）、眉山（山頂の目印）、祖谷のかずら橋（小さな橋） |
| 香川 | 5 | 高松城（玉藻城）（城（天守））、栗林公園（庭園）、金刀比羅宮（神社）、丸亀城（城（天守））、瀬戸大橋記念公園・瀬戸大橋タワー（塔） |
| 愛媛 | 5 | 松山城（城（天守））、道後温泉本館（道後温泉）、今治城（城（天守））、来島海峡大橋（橋（既存の橋ビルダー））、宇和島城（城（天守）） |
| 高知 | 6 | 高知城（城（天守））、桂浜（砂浜・砂州・松原）、坂本龍馬像（像）、はりまや橋（小さな橋）、四万十川・佐田沈下橋（小さな橋）、室戸岬・中岡慎太郎像（像） |
| 福岡 | 5 | 太宰府天満宮（神社）、福岡PayPayドーム（スタジアム／ドーム）、門司港駅（建物）、海の中道（砂浜・砂州・松原）、宗像大社（神社） |
| 佐賀 | 5 | 吉野ヶ里遺跡（環濠集落）、唐津城（城（天守））、祐徳稲荷神社（懸造の堂）、虹の松原（砂浜・砂州・松原）、佐賀バルーンフェスタ（嘉瀬川河川敷）（気球） |
| 長崎 | 6 | グラバー園（洋館・教会）、大浦天主堂（洋館・教会）、平和祈念像（像）、稲佐山（山頂の目印）、軍艦島（端島）（軍艦島）、ハウステンボス（欧風の街区）（町並み） |
| 熊本 | 4 | 阿蘇・中岳火口（山頂の目印）、通潤橋（小さな橋）、水前寺成趣園（庭園）、天草五橋（天門橋）（橋（既存の橋ビルダー）） |
| 大分 | 5 | 別府の湯けむり（鉄輪）（町並み）、宇佐神宮（神社）、由布岳（山頂の目印）、九重“夢”大吊橋（小さな橋）、大分スポーツ公園総合競技場（スタジアム／ドーム） |
| 宮崎 | 6 | 青島神社（海岸の岩）、鬼の洗濯板（海岸の岩）、高千穂峡（峡谷）、鵜戸神宮（神社）、サンメッセ日南（石像の並ぶ丘）（像）、都井岬（御崎馬）（草地の岬） |
| 鹿児島 | 5 | 仙巌園（庭園）、霧島神宮（神社）、知覧武家屋敷（町並み）、開聞岳（山頂の目印）、屋久島・縄文杉（巨樹） |
| 沖縄 | 9 | 首里城（首里城）、守礼門（守礼門）、沖縄美ら海水族館（水族館）、万座毛（海岸の岩）、古宇利大橋（橋（既存の橋ビルダー））、平和祈念公園（糸満）（平和祈念公園）、斎場御嶽（御嶽）、伊良部大橋（宮古島）（橋（既存の橋ビルダー））、川平湾（石垣島）（湾と小島） |

（灯台 13 件は §17.6。兵庫の「鳴門海峡方向の橋梁景観」と広島の「しまなみ海道」は、それぞれ大鳴門橋（徳島・兵庫）、多々羅大橋・来島海峡大橋で表現）

### 17.8 沖永良部島以南の南国の海

- 対象：**北緯 27.58° → 27.47° でなめらかに切り替わる線より南**（沖永良部島・与論島・沖縄本島と周辺離島・宮古島・石垣島・八重山諸島）。徳之島（南端 27.66°）より北は v7 のまま。
- 方式：既存の地形は海底を「海岸からの距離」で合成しているため、**水深 ≒ 海岸からの距離**（0〜7m ≒ 1.5km 以内、22m ≒ 3km）。地形シェーダで海面下の地形の色を水深で塗り分け：0〜5m エメラルド → 15m ターコイズ → 32m 青緑 → 48m より深いと既存の紺のまま。海面（半透明の板）はこの範囲だけ不透明度を 0.74 → 約 0.46 にして浅瀬を見せる。**沖合は深い青のまま**（海全体を緑にしない）。
- 時間帯：MORNING 明るいターコイズ / DAY 最も鮮やかなエメラルド / EVENING 暖色を受けた青緑 / NIGHT 暗い青緑。
- 画像：`qa/v8/emerald/contact_emerald.jpg`（徳之島（対象外）と沖永良部島（対象）の境目、石垣島 昼・夜、宮古島・伊良部大橋）。

### 17.9 QA

ローカル HTTP サーバー + Chromium（Playwright・SwiftShader）、サブパス `/dht-express-stage/` で確認。API は Playwright で同じ形式の応答に差し替え（開発環境から script.google.com に接続できないため）。

**VEHICLE VIEW**（`qa/v8/vehicleview/`）

| 日 | 追跡対象の推移 | 乗り物までの距離 | 対地高度 | console error |
|---|---|---|---|---|
| 陸路のみ（521→562 km） | train | 2.77〜2.81 km | 1.03〜1.14 km | 0 |
| 海路のみ（1661→1702 km） | ship | 2.78〜2.78 km | 1.00〜1.00 km | 0 |
| 陸→海（1315→1340 km） | train → ship | 2.76〜2.80 km | 1.00〜1.13 km | 0 |
| 0 km 増分（800 km） | train | 2.77〜2.77 km | 1.12〜1.12 km | 0 |
| 山岳部（845→880 km） | train | 2.81〜2.84 km | 1.00〜1.07 km | 0 |
| 都市部・夜（0→30 km 東京） | train | 2.77〜2.77 km | 1.40〜1.50 km | 0 |
| フェリー海上・朝（1520→1560 km） | ship | 2.78〜2.78 km | 1.00〜1.00 km | 0 |
| 沖縄本島沖（2010→2050 km） | ship | 2.78〜2.78 km | 1.00〜1.00 km | 0 |

- 陸 → 海の日は train → ship（間に乗換区間 1.6 秒）。すべての日でカメラは乗り物から 2.8 km 前後・対地高度 1.0〜1.5 km（都市部は市街地の持ち上げで少し高い）。

**v7 機能の回帰**（`qa/v8/api_regression_qa.json`）

| シナリオ | 取得方式 | 列車 km | 船 km | console error / HTTP 4xx |
|---|---|---|---|---|
| A_rail_fetch | FETCH | 521 → 562.4 | 1325.9 → 1325.9 | 0 / 0 |
| B2_html_to_jsonp | JSONP | 1325.9 → 1325.9 | 1660.8 → 1702.3 | 0 / 0 |
| C_cross | FETCH | 1301.5 → 1325.9 | 1325.9 → 1361 | 0 / 0 |
| F_yesterday | FETCH | 1120 → 1150.5 | 1325.9 → 1325.9 | 0 / 0 |
| I_jsonp_forced | JSONP | 280 → 300 | 1325.9 → 1325.9 | 0 / 0 |
| E_naha | FETCH | 1325.9 → 1325.9 | 2040 → 2060.9 | 0 / 0 |

- fetch → JSONP の切り替え、`?apiMode=jsonp`、`yesterdayKm` の代替、文字列の数値、陸 → 海、那覇での停止はすべて v7 と同じ結果。

**ランドマーク**（`qa/v8/landmarks/landmark_qa.json`、都道府県ごとのコンタクトシート `contact_01〜09.jpg`）

| 項目 | 結果 |
|---|---|
| 存在（生成できた） | 208 / 208（灯台 13 件を含む） |
| ラベル | 208 / 208 |
| 接地（最も低い頂点 − 中心の地表 > 0.013 で「浮き」） | 浮き 0 件（気球は意図的に空中） |
| 海没（頂部が海面より上） | 208 / 208 |
| 湖・川の上に建っていない（水上のものを除く） | 違反 0 件 |
| 建物の侵入 | 除外半径がモデルの外形以上であることを全件確認（都市メッシュは生成時に除外範囲を避ける） |
| 地形格子では海になる場所 | 4 件（瀬戸大橋タワー・唐津城・鵜戸神宮・斎場御嶽）は岩と草の基盤の上に配置 |

**時間帯・都市照明・灯台・南国の海**：`qa/v8/timeofday/`、`qa/v8/citylights/`、`qa/v8/landmarks/contact_lighthouses_*.jpg`、`qa/v8/emerald/`。

- 全セッションを通して **console error 0・HTTP 4xx/5xx 0**。

### 17.10 パフォーマンス（v7 との比較）

同じスクリプト・同じ視点（MAP VIEW プリセット、`timeMode=day`、移動 6 秒後）で計測（`qa/v8/perf_v7_v8.json`）。

| 視点 | draw call v7 → v8 | 三角形 v7 → v8 | 表示距離内のランドマーク v7 → v8 | 描画中の都市ブロック v7 → v8 |
|---|---|---|---|---|
| all | 98 → 98 | 27.4 万 → 27.4 万 | 0 → 0 | 0 → 0 |
| tokyo | 56 → 57 | 21.0 万 → 20.7 万 | 6 → 12 | 973 → 1,224 |
| kansai | 99 → 100 | 28.6 万 → 28.8 万 | 10 → 12 | 1,230 → 1,245 |
| chugoku | 81 → 81 | 22.8 万 → 22.8 万 | 7 → 7 | 97 → 97 |
| kagoshima | 51 → 51 | 23.0 万 → 23.0 万 | 5 → 17 | 678 → 678 |
| okinawa | 31 → 31 | 17.6 万 → 17.6 万 | 0 → 0 | 32 → 32 |
| tokyo-center | 65 → 59 | 33.2 万 → 32.8 万 | 24 → 26 | 13,083 → 13,066 |
| kyoto-osaka | 70 → 84 | 25.5 万 → 26.0 万 | 14 → 35 | 2,107 → 2,104 |
| hiroshima | 95 → 99 | 30.6 万 → 30.7 万 | 11 → 26 | 1,330 → 1,328 |
| kanmon | 79 → 84 | 28.1 万 → 29.2 万 | 7 → 15 | 771 → 771 |
| kumamoto | 59 → 61 | 25.9 万 → 25.9 万 | 7 → 29 | 1,573 → 1,572 |

- **全体俯瞰は v7 と完全に同じ**（draw call 98・三角形 27.4 万）。全国のランドマークは表示距離の外では生成も描画もしない。
- 地方の視点で draw call −6〜+14（表示距離内のランドマーク 1 件 = draw call 1、画面外は frustum culling。東京都心の −6 は計測時点で生成済みの都市チャンク数の揺れ）。三角形の増加は最大 +1.1 万。
- 都市ブロック数は除外範囲の分だけわずかに変わる（±数十棟。東京付近は計測時点で生成済みのチャンク数の差）。
- 夜景・浅瀬はシェーダ内の計算だけで、ジオメトリ・テクスチャ・draw call は増えない。夕方・夜は灯台の +2 draw call。

### 17.11 既知の問題

- 実 API には未接続のまま検証（v7 と同じ）。
- 1km 格子の地形では、岬の先端・小さな湾・埋立地が海になっている所がある。灯台と一部のランドマークは岩と草の基盤の上に立てている。
- ランドマークの座標は公開地図から読んだ概略値（数百 m の誤差を含む）。地形格子の都合で海・湖・川に掛かったものは近くの陸へ寄せた（天鏡閣・アオーレ長岡・犬山城・豊田スタジアム・和歌山城など 0.1〜0.6 km）。
- 小さな施設（山頂の目印・小さな橋・像）は、広域では目立たないよう実物比で控えめな大きさ。
- ソフトウェア描画（SwiftShader）では FPS が低く、夜の近景は窓の計算で重くなるが、実 GPU では v7 と同程度の負荷（draw call・三角形は §17.10）。

---

## 18. HUD の整理（v9）

v8 の機能（VEHICLE / MAP / EXPLORE VIEW、列車・船、昨日 → 今日のアニメーション、列車 → 船、API の fetch → JSONP、時間帯、夜景、灯台、全国ランドマーク、エメラルドの海、DHT ROUTE、距離ノード、URL パラメータ）はそのままに、**画面に出す情報だけを減らしました**。3D の世界（地形・列車と船・ルート・ランドマーク・夜景）が主役で、HUD は小さく、必要なときだけ開きます。

### 18.1 変更ファイル

| ファイル | 内容 |
|---|---|
| `index.html` | 4 か所の HUD を作り直し（アイコンのモード切替・折りたたみの CAMERA / CONTROLS・距離だけの進捗パネル）。数値パネルは既定で非表示 |
| `css/style.css` | 軽い HUD のスタイル（小さく・余白を減らし・半透明は維持）、小画面での配置 |
| `js/ui.js` | アイコンの動作、折りたたみ、表示中の乗り物アイコンの強調、`?debug=1` |
| `js/progress.js` | `ProgressHud`：昨日 → 今日と再生だけ（詳細は `?debug=1`） |
| `js/main.js` | 新幹線 / 船アイコン → VEHICLE VIEW でその乗り物を追跡（遠ければ滑らかに移動）、CAMERA を 6 件に、API・時間帯の情報を console へ |
| `js/config.js` | `HUD_PRESET_IDS`（CAMERA に出す 6 件）と福岡のプリセット（一覧の末尾に追加。既存のプリセットは内部データとして全件残す） |
| `js/timeofday.js` | コメントのみ（`?timeMode=` の仕様を明記。動作は v8 と同じ） |

### 18.2 各部

- **左上**：アイコン 4 つだけ（新幹線 = 列車を追跡する VEHICLE VIEW / 船 = 船を追跡する VEHICLE VIEW / 地図 = MAP VIEW / 目玉 = EXPLORE VIEW）と、ごく小さな `DHT EXPRESS`。選択中のアイコンだけ明るい黄色。VEHICLE VIEW では**今追っている乗り物**（再生中は列車 → 船と自動で切り替わる）のアイコンが光る。VEHICLE VIEW 中に遠くの乗り物へ切り替えるときは、ワープせず既存の滑らか移動で後ろへ飛ぶ。キー `1` 地図 / `2` 探索 / `3` 追跡はそのまま。
- **CAMERA**：通常は `CAMERA ▼` だけ。開くと（`CAMERA ▲`）全体俯瞰・東京都心・関西・福岡・鹿児島・沖縄の 6 件。選ぶとその視点へ移動して自動で閉じる。他の 16 件のプリセットは `config.js` の `CAMERA_PRESETS`（`DHT.presets`）に残している。
- **CONTROLS**：通常は `CONTROLS ▼` だけ。開くと今のモードの操作説明（VEHICLE：ドラッグで追跡の向き・ホイールで距離・列車 / 船アイコンで切替、MAP：左ドラッグ回転・右ドラッグでパン・ホイールでズーム、EXPLORE：WASD / 矢印・Q / E・Shift・マウス視点）とキー一覧。`H` キーでも開閉。
- **右上の進捗**：`昨日 12 km → 今日 36 km` と `▶`（再生）だけ。**今日の累積距離をいちばん大きく**（34px、昨日は 13px）。通常表示から `FOREST SCHOOL TODAY`・`FETCH / JSONP`・時間帯・増分・区間・「列車へ / 船へ」をなくした（乗り物の切り替えは左上のアイコン）。取得に失敗したときだけ小さな赤字。
- **数値パネル**（FPS・DRAW など）：既定で非表示。

### 18.3 デバッグ情報の移動先

| 情報 | 移動先 |
|---|---|
| API の取得方式（FETCH / JSONP / URL）・増分・区間・再生中の km | `?debug=1` のとき右上パネルの下に小さく表示。console にも `[progress] FETCH 昨日 … → 今日 …` |
| 時間帯 | `?debug=1` のとき `NIGHT (forced by URL)` / `DAY (auto)` の形で表示。console に `[timeofday] …（明石市 日出 … / 日没 …）` |
| FPS・DRAW・TRIS・TILES・CITY・POS・ALT | `?debug=1` または `I` キー |

### 18.4 時間帯の URL 指定（`?timeMode=`）

- 優先順位：①有効な `timeMode` → ②JST + 明石市の日出・日没による自動判定。
- `morning` / `day` / `evening` / `night`。大文字・小文字は区別しない（`night` / `NIGHT` / `Night`）。
- 不正な値（`?timeMode=abc`）はエラーにせず無視して自動判定。
- `?km=600&prev=580&timeMode=night`、`?timeMode=evening&debug=1` のように他のパラメータと併用できる。URL だけ変えれば同じ地点を 4 つの時間帯で比較撮影できる。
- 通常の HUD には時間帯の文字を出さない（空・光・都市の灯り・灯台・海の色で分かる）。

### 18.5 QA

`qa/v9/`（スクリーンショット・`ui_qa.json`・`timemode_qa.json`）。

| 確認 | 結果 |
|---|---|
| VEHICLE VIEW 列車走行中（昨日 12 → 今日 36 km） | 新幹線アイコンが点灯・列車を追跡（`1_vehicle_train_running.jpg`） |
| 船アイコン → 列車アイコン | 船へ滑らかに移動して追跡 → 列車へ戻る（`2_vehicle_ship_icon.jpg`） |
| VEHICLE VIEW 船走行中（1661 → 1702 km） | 船アイコンが自動で点灯（`11_vehicle_ship_running.jpg`） |
| 地図アイコン / 目玉アイコン / キー `3` | MAP / EXPLORE / VEHICLE へ切り替わる |
| CAMERA | 通常は 1 行（77×28px）。開くと 6 件、選ぶと移動して閉じる。2 回押すと閉じる |
| CONTROLS | 通常は 1 行。開くとモードごとの説明（MAP / EXPLORE / VEHICLE）、閉じる |
| 右上 | 今日 34px・昨日 13px。表示は「昨日 今日 12 → 36km ▶」だけ |
| `?debug=1` | 数値パネルと「FETCH NIGHT (forced by URL) 列車 +24 km now 36 km」 |
| fetch / JSONP | `?apiMode=jsonp` → JSONP、fetch が HTML を返す → JSONP、通常 → FETCH（`api_qa.txt`） |
| `?timeMode=` | morning / day / evening / night / NIGHT / Evening は固定、なし・`invalid` は自動判定（`timemode_qa.json`、`contact_timemode.jpg`） |
| 併用 | `?km=600&prev=580&timeMode=night`、`?timeMode=evening&debug=1&km=600&prev=580` とも正常 |
| 小画面（390×780） | 左上アイコン・CAMERA・右上の距離・CONTROLS が重ならない（`13_mobile.jpg`） |
| console error / HTTP 4xx | 0 / 0 |

---

## 19. 夜の列車と船・詳細地形と橋・街・ランドマーク・ラベル（v10）

v9 の機能（API の fetch → JSONP、`?km=` `?prev=` `?timeMode=` `?debug=1`、列車・船のアニメーション、VEHICLE / MAP / EXPLORE VIEW、時間帯、既存のランドマーク・灯台・夜景・都市・ラベル、簡素化した HUD）はそのままに、次を追加・修正しました。

### 19.1 変更・追加ファイル

| ファイル | 内容 |
|---|---|
| `js/livery.js` | 夕方・夜も塗装（白・緑の帯・窓・ロゴ）が読めるように塗装色を控えめに足す。ヘッドライトを夜ほど強く |
| `js/vehicles.js` | 浮遊感（列車：ふわふわ、船：ぷかぷか）。夕方・夜の足元の光・前方の光・ヘッドライトの光芒・航海灯 |
| `js/timeofday.js` | 時間帯の値に `vehicle`（0 / 0 / 0.6 / 1）、共有 uniform `uVehicleLit` |
| `js/terrain.js` | 詳細地形パッチの読み込み・メッシュ・標高サンプリング。1km / 4km タイルはパッチの範囲をシェーダで切り抜く |
| `js/water.js` | 詳細地形の中で海面として描く湖（中海）の湖面を外す（ラベルは残す） |
| `js/cities.js` | 詳細地形と重なる範囲はパッチの高さで建物を配置（埋立地に建つ・海に建たない） |
| `js/landmarks.js` | 追加データを複数重ねられるように（`landmarks-v10.json`）。橋の構造に「アーチ」「桁」 |
| `js/landmarks-japan.js` | テーマパークの `laguna`（ラグーナテンボス） |
| `js/labels.js` | 高度による表示距離・地平線付近の過密抑制・重要度による消え方 |
| `js/main.js` / `js/config.js` / `js/ui.js` / `index.html` | 上記の接続。`?debug=1` の数値パネルに LABEL（表示数 / 表示距離） |
| `data/terrain/detail/`（新規） | 詳細地形パッチ 8 か所（manifest + Int16 バイナリ、計 約 480KB） |
| `data/landmarks-v10.json`（新規） | 橋の経路の差し替え（augment）・しまなみ海道の橋 5 本・追加ランドマーク 4 件 |
| `data/cities.json` | 追加 24 地域（`added: "v10"`） |
| `tools/terrain_detail/`（新規） | パッチの生成（`build_detail.py`）と橋の取付位置の計算（`fit_bridges.py`） |

`data/landmarks.json`・`data/landmarks-v8.json`・地形の 1km / 4km データは変更していません（橋の経路は v10 のファイルで上書き）。

### 19.2 夕方・夜の列車と船

- **車体**：照明で暗くなる分を、塗装色そのものを控えめに足して補う（夜は昼の見え方の 4〜5 割程度の明るさの白。ネオンのような自己発光にはしない）。ヘッドライトは夜ほど強く。
- **周囲を照らす光**（加算合成の板。PointLight は使わない＝他のマテリアルの再計算・負荷なし）
  - 足元の淡い光：列車は地表、船は海面に落ちる暖色の楕円
  - 前方の光：列車のヘッドライト、船の前照灯が前方の地面・海面を照らす台形の光
  - ヘッドライトの小さな光芒、船の航海灯（左舷 赤・右舷 緑・マスト 白）。遠景では光芒を相対的に大きくして暗闇に埋もれないように
- 明るさは時間帯の `vehicle`（朝・昼 0、夕方 0.6、夜 1）。朝・昼は照明を描かない。bloom 等のポストプロセスは使っていません。

### 19.3 浮遊感

| | 上下 | ピッチ | ロール |
|---|---|---|---|
| 列車（リニア） | 車体長の ±0.5%・周期 2.4 秒（＋ 1.3 秒の小さな揺れ） | ±0.2°・3.1 秒 | なし |
| 船 | 車体長の ±0.55%・周期 3.6 秒 | ±0.9°・4.3 秒 | ±1.4°・5.6 秒 |

走行中も停止中も揺れます。VEHICLE VIEW のカメラは揺れを含まない高さを追うので、画面全体は揺れません（酔わない）。足元の光は揺れても水平のまま。

### 19.4 詳細地形パッチ（地形修正の対象領域）

全国の地形は 1km 間隔・海岸線は Natural Earth 1:10m のため、1km 未満〜数 km の埋立地・砂州・海峡・島が再現できませんでした。次の範囲だけ **Copernicus DEM GLO-90 の陸／海（DEM は海面を 0m に平らにしてある）と標高**から 0.08〜0.15km 間隔の高さグリッドを作り、1km 地形の代わりに描きます（`tools/terrain_detail/build_detail.py`）。

| パッチ | 範囲（緯度 / 経度） | 間隔 | 主な対象 |
|---|---|---|---|
| `tokyo-bay` | 35.525–35.715 / 139.700–139.955 | 0.10km | 品川・芝浦・台場・有明・東雲・豊洲・晴海・夢の島・若洲・中央防波堤・葛西臨海公園・舞浜（TDL / TDS）・羽田 |
| `yonago` | 35.395–35.605 / 133.070–133.400 | 0.15km | 米子・弓ヶ浜半島・境港・中海（大根島）・島根半島東部・美保関 |
| `naruto` | 34.180–34.300 / 134.560–134.720 | 0.10km | 鳴門海峡（大毛島の孫崎 ↔ 淡路島の門崎） |
| `seto` | 34.320–34.480 / 133.740–133.880 | 0.10km | 児島・櫃石島・岩黒島・羽佐島・与島・三つ子島・坂出（番の州） |
| `shimanami` | 34.060–34.430 / 132.940–133.260 | 0.15km | 尾道・向島・因島・生口島・大三島・伯方島・見近島・大島・馬島・武志島・今治 |
| `kanmon` | 33.915–34.000 / 130.885–131.000 | 0.08km | 関門海峡（下関・彦島・門司） |
| `ogasawara-chichi` / `-haha` | 父島・母島 | 0.10km | 1km 地形の範囲外の島（追加した街のため） |

- **陸**：DEM のグレーオープニング（建物・樹木を除く）。下限 3m（海岸）〜10m（0.35km 内陸）。DSM に写る橋桁（1 画素幅の線）は 2×2 のオープニングで除去。
- **海**：1km 地形と同じ「海岸からの距離」による合成水深（小笠原は外洋なので急に深く）。
- **継ぎ目**：パッチの外周 1.2km で 1km 地形へなじませ、外周にスカートを付ける。1km / 4km タイルはパッチの範囲を描かない（シェーダで切り抜き）。260km より遠いとパッチは描かず、1km / 4km タイルに戻す。
- **手当て**：90m の DEM で途切れる細い岬・小島だけ足した（`patches.json` の `forceLand`）：門崎（大鳴門橋の淡路側）、羽佐島・三つ子島（瀬戸大橋）、武志島（来島海峡大橋）。
- **川**：パッチ内の河川リボン（荒川・江戸川など）の下は水面より 2m 下まで掘る。中海はパッチ内では海面（DEM の水域）として描く（湖面メッシュは外し、ラベルは残す）。
- 都市の建物もパッチの高さで判定するので、台場・有明・豊洲などの埋立地に建物が建ち、海には建ちません。お台場・自由の女神と瀬戸大橋タワーは陸側へ 0.2〜0.3km 移動しました。

### 19.5 橋（`tools/terrain_detail/fit_bridges.py`）

`bridges.json` の「おおよその線形」と「海の区間ごとの構造」から、詳細地形の陸／海を 20m ごとに判定して、**海岸線の位置に橋台・主塔の基部を置いた経路**を作ります（島の上は高架で通過）。

| 橋 | 結ぶ陸地（経路の順） | 構造 |
|---|---|---|
| 大鳴門橋 | 鳴門市（大毛島・孫崎）→ 淡路島（門崎） | 吊橋 |
| 瀬戸大橋 | 児島（下津井）→ 櫃石島 → 岩黒島 → 羽佐島 → 与島 → 三つ子島 → 坂出（番の州） | 吊橋（下津井瀬戸）・斜張橋 ×2（櫃石島・岩黒島）・トラス（与島）・吊橋 ×2（北・南備讃瀬戸） |
| しまなみ海道 ① 新尾道大橋 | 尾道（本州）→ 向島 | 斜張橋 |
| ② 因島大橋 | 向島 → 因島 | 吊橋 |
| ③ 生口橋 | 因島 → 生口島 | 斜張橋 |
| ④ 多々羅大橋 | 生口島 → 大三島 | 斜張橋 |
| ⑤ 大三島橋 | 大三島 → 伯方島 | アーチ |
| ⑥ 伯方・大島大橋 | 伯方島 → 見近島 → 大島 | 桁橋 + 吊橋 |
| ⑦ 来島海峡大橋 | 大島 → 馬島 → 武志島 → 今治（糸山） | 吊橋 ×3 |
| 関門橋 | 下関（壇之浦）→ 門司 | 吊橋 |
| レインボーブリッジ | 芝浦 → 台場 | 吊橋 |
| 東京ゲートブリッジ | 若洲 → 中央防波堤 | トラス |

既存の橋（大鳴門・瀬戸・多々羅・来島・関門・レインボー・ゲート）は `landmarks-v10.json` の `augment` で経路を差し替え、しまなみ海道の残り 5 本を新規に追加しました。

### 19.6 追加した街（24 地域）

箱根・伊東・伊豆・下田・富士吉田・御殿場（伊豆・富士）、淡路・洲本・南あわじ（淡路島）、小松島・阿南（徳島）、南国・四万十（高知）、宇和島（愛媛）、熊野（三重）、田辺・御坊（和歌山）、亀岡（京都）、丹波篠山（兵庫）、伊豆諸島の大島町・八丈島、小笠原諸島の父島・母島・硫黄島。

既存の都市と同じ仕組み（`cities.json`、rank `town`、市街地半径 `rKm` 0.4〜2.0km）で、建物ブロック・地表の市街地色・夜の窓明かり・地名ラベルが付きます。父島・母島は 1km 地形の範囲外なので詳細地形パッチの上に建ちます。硫黄島は民間人の居住地ではない（自衛隊の基地）ため、ごく小さな建物群とラベルだけです。

### 19.7 追加したランドマーク（4 件）

| 名前 | 表現 |
|---|---|
| ラグーナテンボス（蒲郡） | 海辺のテーマパーク：ラグーン・パステル色の街並み・マリーナ・コースター・観覧車 |
| 神戸空港 | 神戸沖の人工島（東西の滑走路） |
| 福岡空港 | 市街地の中の空港（滑走路の範囲は建物を建てない） |
| 那覇空港 | 海側へ張り出した空港島と 2 本の滑走路 |

### 19.8 地名ラベルの表示制御

- **見通し距離**：D = 3.57 × √h [km]（h = カメラの高さ m。ワールドの Y をそのまま km として換算。高度 1000m → 約 113km）。
- **モード倍率**：VEHICLE 0.85（厳しめ、高度 1km → 約 96km）／ EXPLORE 1.2 ／ MAP 1.6（広め）。最小 16 / 20 / 28km。
- **重要度**（D に掛ける）：主要都市・DHT ROUTE の起終点・寄港地 1.0、大都市 0.9、主要駅 0.9、島・山 0.85、距離ノード 0.8、大型ランドマーク 0.75、都市 0.72、駅 0.65、中小都市 0.55、ランドマーク 0.5、川 0.45。重要度の低いものほど早く消えます。
- **地平線付近の過密抑制**：カメラから見た俯角が浅い（VEHICLE 1.0°・EXPLORE 0.7°・MAP 0.4° 未満）ラベルは、12km より遠く重要度 0.95 未満なら出さない。表示距離の半分より遠いラベルは優先度の高い順に 4 / 6 / 10 件まで。
- 表示距離の端では徐々に透明に。全国俯瞰（高度数千 km）では制限はかからず、従来どおり主要都市が出ます。
- `?debug=1` の LABEL に「表示中の数 / 表示距離」。

### 19.9 データの再生成（任意・開発時のみ）

```bash
pip install numpy scipy pillow tifffile imagecodecs
python3 tools/dem/copernicus.py --src ../src_data          # Copernicus DEM タイル（未取得なら）
python3 tools/terrain_detail/build_detail.py --dem ../src_data/dem/cop90   # → data/terrain/detail/
python3 tools/terrain_detail/fit_bridges.py               # 橋の経路の確認（陸／海の区間を表示）
python3 tools/terrain_detail/fit_bridges.py --write       # → data/landmarks-v10.json（橋の augment・新規の橋）
```

パッチの範囲は `patches.json`、橋の線形・構造は `bridges.json` を編集します。公開時に Python・DEM は不要です（生成物だけを配信）。

### 19.10 QA（`qa/v10/`）

| 確認 | 結果 |
|---|---|
| 列車・船の見え方（昼 / 夕方 / 夜） | 夜も白い車体・緑の帯・窓・ロゴが読める。足元・前方の淡い光、ヘッドライト、航海灯（`compare_train_tod.jpg`・`compare_ship_tod.jpg`・`vehicles/`） |
| 浮遊感 | 列車：上下 3.7m（ワールド）・ピッチ 0.4° の幅、船：ピッチ 1.8°・ロール 2.7° の幅。VEHICLE VIEW のカメラの高さの変動 0.0007 / 0 （揺れない） |
| 東京湾岸 | 台場・有明・東雲・豊洲・晴海・若洲・中央防波堤・葛西・舞浜・羽田が島・埋立地として見える。レインボーブリッジは芝浦 ↔ 台場、ゲートブリッジは若洲 ↔ 中央防波堤、ビッグサイト・TDL / TDS は陸の上（`terrain_bridges/01〜04`、`before_after.jpg`） |
| 米子周辺 | 弓ヶ浜半島・境港・中海・大根島・島根半島の関係（`05_yonago`・`06_yumigahama`） |
| 大鳴門橋 / 瀬戸大橋 / しまなみ海道 / 関門橋 | いずれも両端が陸（島）に取り付き、島の上は高架で通過。しまなみは 7 橋が連続（`07〜13`） |
| ランドマーク（全国 223 件の生成・ラベル） | 生成エラー 0、ラベル 223/223。橋 22 件・追加 4 件すべて正常。海辺の 3 件（唐津城・鵜戸神宮・斎場御嶽）は v8 からの岩の台座つき（意図どおり）（`landmarks_qa.json`） |
| ラベル（VEHICLE VIEW、v9 → v10） | 表示中の最も遠いラベル：605km 地点 528 → 19km、300km 地点 226 → 33km、1100km 地点 591 → 36km、海上 1505km 地点 887km → 表示なし。100km より遠いラベル 3〜6 件 → 0 件（`labels/`） |
| v9 の UI（アイコン・CAMERA・CONTROLS・右上の距離・`?debug=1`・小画面） | v9 と同じ結果（`1_vehicle_train_running.jpg` 〜 `13_mobile.jpg`） |
| `?timeMode=` | morning / day / evening / night / NIGHT / Evening は固定、なし・`invalid` は自動、`?km=600&prev=580&timeMode=night`・`?timeMode=evening&debug=1&km=600&prev=580` とも正常 |
| API | `?apiMode=jsonp` → JSONP、fetch が HTML → JSONP、通常 → FETCH |
| console error / HTTP 4xx | 0 / 0（UI・時間帯・API・ランドマーク・地形・車両のすべての QA） |

### 19.11 既知の限界・簡略化

- 詳細地形は 90m の DEM が元なので、200m 未満の運河・桟橋・細い岬は表現できません（大鳴門橋の門崎・羽佐島・三つ子島・武志島だけ手当て）。海岸線は 0.08〜0.15km の格子の段がわずかに見えます。パッチの外周 1.2km は 1km 地形となじませるため、海岸線が中間の形になります。
- 海底の深さは引き続き「海岸からの距離」による合成値です（実測の水深ではありません）。
- 橋は記号的な簡略モデルです。長さ・主塔の高さ・径間の割合は概略で、瀬戸大橋の道路・鉄道の 2 層、尾道大橋（新尾道大橋と並ぶ旧橋）、レインボーブリッジのループ橋などは省略しています。
- 列車・船の光は「光の板」による表現で、周囲の建物の壁は照らしません。高い建物の陰では足元の光が隠れることがあります。
- ラベルの見通し距離はワールドの Y（km）をそのまま高さとして計算します（地形の高さの 3 倍強調は考慮しません）。VEHICLE VIEW で海上を進む区間では、近くに地名がないとラベルが 1 つも出ないことがあります（意図どおり）。
- 硫黄島・母島・父島は DHT ROUTE から遠く、CAMERA のプリセットはありません（MAP / EXPLORE VIEW で移動して見られます）。硫黄島は 1km 地形のままです。
- 福岡空港の滑走路の向き・那覇空港の 2 本目の滑走路の位置は概略です。


---

## 20. FOREST SCHOOL EXPRESS / Room 1（v11）

### 20.1 操作

| 場所 | 操作 |
|---|---|
| MAP VIEW / VEHICLE VIEW | 列車（または遠景の「列車」札）を**クリック** → 確認ダイアログ。**はい**（Enter）で乗車、**いいえ**（Esc）で閉じる。ドラッグは対象外 |
| Room 1 | **W A S D / 矢印** 移動、**Shift** 走る、**E** 話しかける・ドアの開閉・調べる（会話中は E / Enter / Space で次へ、Esc で閉じる） |
| | **ドラッグ** 視点の向き、**ホイール** 距離、**V** 部屋を見渡す視点の ON/OFF |
| | 右上 **← MAPへ戻る** |

EXPLORE VIEW（飛空艇）はクリックがマウス視点に使われるため、乗車の対象外です。

### 20.2 しくみ（既存への追加は最小限）

```text
js/boarding.js            列車のクリック判定（先頭・後尾を画面へ投影した線分との距離）・確認ダイアログ・フェード・MAP 入力の停止/復帰
js/interior/room1.js      Room 1（別の THREE.Scene）。部屋・家具・引き戸・廊下・葉っぱ・当たり判定・カメラ・話しかける
js/interior/scenery.js    車窓（高架から見下ろす街・緑の山・地平線の山並み・雲・空。チャンク 2 枚の入れ替えで無限スクロール）
js/interior/characters.js ROOM1_CHARACTERS（4 匹の GLB・座る位置・セリフ）と読み込み（座りポーズで測って座面に置く）
js/interior/looks.js      ROOM1_LOOKS（timeMode ごとの車窓・照明。v11 は day のみ）
js/interior/kit.js        角丸箱・部品の結合（PartBin）・当たり判定の箱
js/interior/textures.js   木目・布・絨毯・腰壁などの Canvas テクスチャ
models/characters/*.glb   赤ちゃん猿・リス・アヒル・柴犬
```

- `main.js` の変更は 4 か所だけ：`Boarding` の生成（MAP 入力の停止・復帰のコールバック）、ループ先頭の `if (boarding.frame(dt)) return;`、resize、`window.DHT.boarding / DHT.room1`。`ui.js` は Room 1 表示中・確認中に MAP のショートカット（1/2/3/H/L/B/R/I）を無視するだけ。
- Room 1 表示中は MAP の地形・都市・ラベル・列車の再生を**更新も描画もしない**（MAP の状態に触れないので、戻ると同じカメラ・VIEW・timeMode・列車位置のまま。再生途中だった「昨日 → 今日」も続きから）。
- Room 1 は初回乗車時に `import()` → 構築（約 0.6〜0.8 秒、フェード中）。2 回目以降は再利用（葉っぱは扉の前、扉は閉じた状態から）。MAP の初期読み込みは増えない。
- 室内だけ `NeutralToneMapping` を使い、戻るときに元へ戻す。影は使わない（接地影は板 1 枚）。

### 20.3 部屋の構造

- 車窓側（z = 0）に大きな窓、反対側（z = 3.0）は**天井まで届く壁**と**引き戸（初期状態で閉）**。左右も天井までの仕切り壁で、完全な個室。
- 引き戸の外は列車の長手方向に続く**片側廊下**（x = -8〜+8）。反対側の窓・手すり・壁ランプ。廊下には将来用の扉「Room 2」（+X 側）と端の「Dining & Lounge」（-X 端）があり、E で「準備中です」。
- 当たり判定は XZ の箱（壁・ベンチ・テーブル・本棚・植物・扉）。葉っぱは半径 0.15 m の円で、4 cm ごとに分割して押し出す（低 FPS でも壁をすり抜けない）。テーブルの下にも入れない（カメラから隠れない）。
- カメラ：葉っぱの後方・上方。後ろの壁で距離が取れないときは「近づく」より「上がる」（最大 1.6 m。窓の外が見える高さ）。家具で葉っぱが隠れると更に上げる → 近づく。

### 20.4 4 匹（`js/interior/characters.js` の `ROOM1_CHARACTERS`）

| id | 名前 | モデル | 座る位置 |
|---|---|---|---|
| monkey | 赤ちゃん猿 | models/characters/monkey.glb | 左ベンチ・通路側 |
| squirrel | リス | models/characters/squirrel.glb | 左ベンチ・窓側 |
| duck | アヒル | models/characters/duck.glb | 右ベンチ・窓側 |
| dog | 柴犬 | models/characters/dog.glb | 右ベンチ・通路側 |

- `model` を差し替えれば別の GLB になる（`null` なら仮置きのカプセル）。`height` は**座った姿勢での高さ [m]**。読み込み時に `SitIdle → Sit → Idle` の順でクリップを選んでループ、`Expr_Blink` があれば数秒おきにまばたき。座りポーズを当てた形（スキニング後）を測って座面に置く。`yaw` / `offset` で微調整。
- 実行中の差し替え：`DHT.room1.setCharacterModel('dog', 'models/characters/dog.glb')`
- 会話：`lines`（配列）を書き換えるだけ。E で 1 行ずつ進む。長い会話・選択肢は `room1.js` の `_openTalk / _advanceTalk` を拡張。
- 4 体で約 17.8 MB・約 20 万三角形（Room 1 に入ったときだけ読み込む）。

### 20.5 車窓（`js/interior/scenery.js`）

高架（街より 45 m 上）から見下ろす景色。すべての層が同じ実速度（24 m/s ≒ 86 km/h）で +X へ流れ、距離の差で自然な視差になる。

| 層 | 距離 | 内容 |
|---|---|---|
| 架線柱 | 3.4 m | 40 m おき（速く流れる）。架線・隣の高架橋は固定 |
| 近い街 | 18〜260 m | 2〜4 階の住宅（色付きの屋根）・ところどころ中層マンション・公園の木 |
| 遠い街 | 260〜1000 m | 建物の塊・遠くにぽつぽつ塔状のマンション |
| 緑の山 | 1.5〜3.8 km | 9 km ごとに 2 か所（約 3 分おきに街の向こうへ山が迫る区間と、平野が続く区間） |
| 山並み | 7 km | 地平線の青くかすんだ稜線（常に見える） |
| 雲・空・地面 | — | 雲は板 1 枚、空はドーム、地面は屋根の並ぶテクスチャ |

各層は「長さ W のチャンク（1 ジオメトリ）× 2 枚」を入れ替えるだけで、毎フレームの更新は position.x のみ。確認用：`DHT.room1.scenery.seek(7020)`（山の区間）、`seek(4950)`（平野）。

### 20.6 timeMode（将来の拡張）

`js/interior/looks.js` の `ROOM1_LOOKS` に `morning / day / evening / night` の枠があり、v11 は `day` のみ（他は `null` → day で表示し、コンソールに 1 度だけ案内）。乗車時に MAP の `tod.mode` を `Room1.setTimeMode()` へ渡しているので、`ROOM1_LOOKS.night = { ...ROOM1_LOOKS.day, skyZenith: …, lamp: … }` のように埋めるだけで車窓・照明に反映される（夜の街明かりは scenery.js の建物マテリアルに emissive を足す）。

### 20.7 Room 2 / Dining & Lounge を追加するとき

1. `js/interior/room1.js` の構造（`_buildShell` の壁・`_buildFurniture`・当たり判定）を参考に `room2.js` を作る（同じ `kit.js` / `textures.js` / `scenery.js` を使う）。座標は列車の長手方向 X に並べ、Room 1 の +X 側（x = 2.2〜6.4、扉 x ≈ 4.9）を想定。
2. 廊下の `CORRIDOR_DOORS` の `note`（「準備中」）を、部屋を切り替える処理に置き換える（例：`onInteract: () => boarding.goto('room2')`）。
3. `boarding.js` の `this.room` を「部屋 id → インスタンス」の表にし、`frame()` は今の部屋を描く。Dining & Lounge は廊下の -X 端の扉から。
4. 車両を 1 シーンにまとめる場合は、廊下（x = -8〜+8）を延ばし、部屋ごとに `active` を切り替えて見えない部屋の更新を止める。

### 20.8 QA（v11）

ヘッドレス Chrome（SwiftShader・1280×720）で確認。
- MAP：従来どおり表示・列車の再生・時間帯（NIGHT 自動判定）・VEHICLE / MAP VIEW。列車クリックでダイアログ、空き地のクリックでは出ない、ドラッグでは出ない。
- いいえ → MAP のまま。はい → Room 1（初回構築 約 0.7 秒）。
- Room 1：歩行・走行・矢印キー、ベンチ・テーブル・壁への侵入 0 件（100 ms ごとに検査）、会話（4 匹とも）・会話中は移動しない、扉は初期状態で閉・閉じた扉は室内／廊下の両側から通れない・開ければ廊下を端まで歩ける、Room 2 の扉で「準備中」、MAP のショートカット無効。
- Room 1 → MAP：カメラ位置・回転・注視点・VIEW・列車 km・timeMode が入る前と**完全に一致**。MAP → Room 1 → MAP を 5 往復（VEHICLE VIEW 4 回・MAP VIEW 1 回）してエラーなし、再入室ごとに扉は閉・葉っぱは扉の前。
- Room 1 の描画：draw call 約 45〜60、約 34〜47 万三角形（うち動物 4 体で約 20 万）。SwiftShader（ソフトウェア描画）のため FPS は参考外。デスクトップ GPU での 60fps 確認は実機でお願いします。


---

## 21. FOREST SCHOOL EXPRESS の車内拡張（v12）

### 21.1 車内の構成

```text
← 列車先頭（-X）                                                                 最後部（+X）→
[CREW ROOM]  Room 1        Room 2          Room 3        (配膳室)   Dining & Lounge
 入れない     リンさん      4 匹（v11）      空き（将来 4 匹）          大テーブル 6 席 + ラウンジ 4 席
 ══════════════ 廊下（左舷 = 進行方向左側）══════════════🚪入口（左舷・先頭側）   パノラマ車窓
```

- v11 の部屋はそのまま **Room 2**（座標も同じ x = -2.1〜+2.1）。4 匹・会話もそのまま。
- **Room 1**（x = -6.42〜-2.22）と **Room 3**（x = 2.22〜6.42）は Room 2 と同じ構造（完全な個室・廊下側の閉じた引き戸・大きな車窓・緑のベンチ・テーブル・荷物棚）。荷物・本・絵の並びは部屋ごとに少し変えている。どの扉も廊下・室内の両側から E で開閉。
- 先頭側の扉は **CREW ROOM**（入れない。E で「乗務員室です」）。Dining & Lounge は最後部の 1 か所だけ。
- **Dining & Lounge**（x = 9.12〜21.12、車体の全幅、丸い天井）：入口は**左舷（port side）の先頭側**＝廊下の突き当たりの引き戸（初期状態で閉）。大テーブル 6 席 + 窓辺のラウンジ 4 席（向かい合わせ 2 組）= **10 席**（`LOUNGE_SEATS` に位置と向き）、サービスカウンター（ケトル・ケーキドーム・瓶・カップ・壁の棚）、最後部の**パノラマ車窓**（3 枚の大ガラス）と左右の大きな窓、本棚・天球儀・植物・吊りランプ・紋章のバナー。
- 座標：X = 列車の長手方向（-X が先頭）、Z = 幅方向（z = 0 が右舷の車窓、+Z が左舷＝廊下側）。寸法・部屋・ゾーンは `js/interior/layout.js`。

### 21.2 住人（`js/interior/characters.js` の `ROOM_CHARACTERS`）

| 部屋 | 住人 | モデル |
|---|---|---|
| Room 1 | リンさん | `models/characters/rin.glb`（アニメーションが無いので骨を回して自然な立ち姿に） |
| Room 2 | 赤ちゃん猿・リス・アヒル・柴犬 | v11 と同じ（SitIdle で座る） |
| Room 3 | 猫・仔馬・赤ちゃん虎・ウサギ | 【v14 で乗車 → §23.1】`hachiware_cat.glb`・`kouma.glb`・`baby_tiger.glb`・`rabbit.glb` |

- 【v13 で変更：ソファーに着席 + ひざ掛け → §22.2】v12 時点ではリンさんは**立ち姿**です。太ももをそろえて座らせても、床すれすれの角度からスカートの内側が見えるため、座らせていません。さらに、リンさんの半径 1.4 m 以内ではカメラをスカートの裾（0.85 m）より下げず、体の中へも入れません。スカートの内側の部品（InnerBrief）は描画しません。
- 近づくと首だけ葉っぱの方を向き、「E：話しかける」で仮の会話。セリフは `lines` で差し替え。
- 座席は `seatAt('room3', 'L'|'R', 'window'|'center'|'aisle')`。実行中の差し替え：`DHT.interior.setCharacterModel('cat', 'models/characters/cat.glb')`（`enabled: true` のキャラクターのみ）。

### 21.3 ホログラム投影機（`js/interior/hologram.js`）

- 大テーブルの横（右舷の窓際・通路の邪魔にならない位置）。木の胴 + 深緑の帯 + 真鍮の輪 + 葉の紋章、上面のレンズからミント色のやわらかい像。
- **通常モード**：サイネージとして **10 秒ごと**に切り替え（FOREST SCHOOL EXPRESS / 車内案内 / News / DOHENTAI Ranking）。内容は `js/interior/data/signage.js`。
- **E：調べる** → 像が「ド変態カウンター」に切り替わり、画面に情報 UI（各動物がリンさんへ「ド変態」と言った回数）。E / Esc で戻る。
- データは表示と分離（`js/interior/data/dohentai.js`）。【v21】仮データは廃止し、DHT API（進捗と同じ GAS endpoint・同じ 1 回の通信、`js/progress.js` の `loadDhtApi()`）の `ranking[]` を表示。自動スライドと E のパネルは同じ共通 state（`sharedDohentai().last`）。失敗時は前回成功値（localStorage）→ それも無ければ「ランキングデータを取得できませんでした」。詳細は `REPORT.md`。
- **年度の切り替え（E のパネル）**【Rank2026】：2025 = 確定値（TOTAL 1,205・C さん 601・その他の人 604）／2026 = 確定値（TOTAL 1,531・1 位 S さん 551・2 位 H さん 538・3 位 C さん 296・その他 146。4 位以下の内訳は公開しない）／2027 = API のライブ集計（全員）。2025・2026 は `js/interior/data/rankingyears.js` の固定データで、API・2027 の集計には依存しない。

### 21.4 車窓・照明の 4 時間帯（`js/interior/looks.js` の `ROOM_LOOKS`）

乗車時に MAP の `tod.mode` を受け取り、乗車中も 30 秒ごとに時刻から判定し直す（`?timeMode=evening` などで固定も可）。Room 1〜3・廊下・Dining & Lounge のすべての窓に反映。

| モード | 車窓 | 室内 |
|---|---|---|
| morning | 淡い青〜暖色の空、朝日のにじみ、窓明かりが少し残る | やわらかい光 |
| day | 青空・街並み（v11 の昼） | 太陽光 + ランプ |
| evening | オレンジ → ピンク → 紫の夕焼け、夕日のにじみ、窓明かりが点き始める、街路灯・赤い航空障害灯 | 電灯をつけて明るく（暖色） |
| night | 深い青〜黒の夜空・星、たくさんの窓明かり（白・黄色）、街路灯、点滅する航空障害灯、遠くの街の光 | 電灯をつけて明るく（さらに暖色） |

- 窓明かりは密度の違う 3 枚の発光マップ（`litWindowsTexture`）を切り替え、地面には道路の街路灯の発光マップ、遠景には光の点（Points）。
- 夕方・夜の室内は、室内の面だけを電灯の色で持ち上げる「回り込み光」（`interiorFill`）と 6 灯のランプ（葉っぱがいるゾーンへ配置）で明るくする。車窓の景色には効かないので夜景は暗いまま。
- 無限スクロールの視差（架線柱 → 近い街 → 遠い街 → 緑の山 → 山並み）は v11 のまま。最後部のパノラマ車窓から見える後方 3.2 km まで層の枚数を増やして覆い、自分の線路の高架も後ろへ続いて見える。

### 21.5 操作（室内だけ。MAP の操作は変えていない）

| キー | 動き |
|---|---|
| ↑ / W | 前進 |
| ↓ / S | 後退 |
| ← / A | 左旋回（向きを変える。平行移動ではない） |
| → / D | 右旋回 |
| Shift | 走る |
| E | 話す / 調べる / ドアの開閉 |
| ドラッグ | 視点（左右：葉っぱのまわりを回る・離すと少しずつ後ろへ戻る／上下：上へドラッグで見上げる） |
| ホイール | 距離 |
| V | そのゾーンを見渡す |

↑ を押しながら ←→ で曲がる（飛空艇・フラミーのような操作）。カメラは葉っぱの向きへ少し遅れて追従する。

### 21.6 カメラ

- 葉っぱの少し上（0.58 m）を中心に円弧を描く第三者視点。視線の上下は **+32°（見上げ）〜 −45°（見下ろし）**、初期 −14°。
- 壁・閉じた扉の箱へ後ろ向きに光線を飛ばして腕を縮める（壁から 0.16 m）＋ 床・天井（ラウンジは丸い天井の高さ）で制限。大きな家具は手前へ寄せる。縮むときは即座、伸びるときはゆっくり。

### 21.7 拡張ポイント

- 住人の追加：`ROOM_CHARACTERS` に追加（Room 3 は枠あり）。ラウンジに集める場合は `LOUNGE_SEATS` の位置・向きを `seat` に使う。
- 部屋を増やす：`layout.js` の `COMPARTMENTS` に `{ id, label, cx }` を足すと、`compartment.js` が同じ内装を作り、廊下の扉・プレート・ゾーン・照明も自動で付く（廊下の長さ `CORRIDOR.x1` とラウンジの位置は合わせて調整）。
- 時間帯の見た目：`looks.js`。ホログラムの表示：`data/signage.js`。ランキングの実データ：`data/dohentai.js`。
- 確認用：`?stats=1` で右上に FPS・draw call・三角形数。`DHT.interior.teleport(x, z, heading)`、`DHT.interior.scenery.seek(m)`。

### 21.8 QA（v12）

ヘッドレス Chrome（SwiftShader・1280×720）で確認。
- 移動：↑ 前進・↓ 後退・←→ はその場で旋回（位置は変わらない）・↑+← / ↑+→ で曲がる。実際のキー入力（WASD・矢印）も確認。Room 2 → 廊下 → Dining & Lounge → ラウンジの奥 → 廊下と続けて歩ける。Room 1・Room 3 にも廊下から扉を開けて入れる。
- カメラ：見上げ +32°・水平 0°・見下ろし −45°。Room 1〜3・廊下・ラウンジの 20 地点 × 16 方向 × 5 段階の上下（1,600 通り）で、壁の中・天井の上・床の下・車内の外へ出たのは 0 件。
- Room 1 のリンさん（立ち姿・話しかけ）、Room 2 の 4 匹（SitIdle・会話）、Room 3 の空き枠 4、CREW ROOM の案内。
- Dining & Lounge：左舷・先頭側の入口、10 席（6 + 4）、大テーブル、ラウンジ席、カウンター、パノラマ車窓、ホログラムの 10 秒切替・E で情報 UI（8 匹分）・E で戻る。
- 4 時間帯 × 6 か所（Room 1・Room 2・Room 3・廊下・ラウンジ・最後部のパノラマ）を目視。夕方・夜の窓明かりと室内の電灯を確認。
- MAP → 車内 → MAP を 3 往復：毎回ダイアログ表示、扉はすべて閉、MAP のカメラ・VIEW・列車 km・timeMode は完全一致。
- 負荷：JS の 1 フレームの更新 0.02〜0.07 ms。描画は場所により draw call 83〜173、約 49 万〜90 万三角形（うち住人 5 体で約 26 万）。SwiftShader はソフトウェア描画のため FPS は参考外。実機の GPU で `?stats=1` を付けて確認してください。


---

## 22. スマートフォン対応・リンさんの着席・車内の軽量化（v13）

### 22.1 タッチ端末（スマートフォン・タブレット）

判定は `js/device.js`（userAgent は使わない）。タッチができて（`maxTouchPoints > 0`）、かつ「主な入力が指（`pointer: coarse`）でホバーできない（`hover: none`）」「精密なポインタがひとつも無い（`any-pointer: fine` が偽）」「指で触れられて画面の短辺が 600px 未満」のいずれか → `<body class="is-touch">`。タッチパネル付きノート PC（主な入力がマウス）は PC の UI のまま。確認用に `?touch=1` / `?touch=0` で固定できる。

| 場所 | タッチ端末での変更 |
|---|---|
| MAP | MAP VIEW 1 の操作（1 本指ドラッグ = 回転、2 本指ドラッグ = 移動、ピンチ = ズーム）は**変更なし**（OrbitControls のまま）。**EXPLORE VIEW のボタンは VIEW メニューから取り除く**（無効化ではなく DOM から外す。キー `2`・`DHT.setMode('explore')` も無視）。列車のタップは指の太さぶん当たり判定を広げ、描画が重い端末でも短いタップを長押しと取り違えない（`e.timeStamp`） |
| 車内：移動 | 左下の**仮想スティック**（`js/interior/touch.js`）。上 = 前進、下 = 後退、左 = 左旋回、右 = 右旋回（平行移動ではない）。斜め = 前進しながら旋回。いっぱいまで前へ倒すと走る。アナログ（倒した量で速さ・旋回の速さが変わる） |
| 車内：視点 | UI 以外の場所を **1 本指でドラッグ**（左右・上下。見上げ +32° 〜 見下ろし −45° は PC と同じ）。2 本指のピンチ = カメラの距離（PC のホイール） |
| 車内：話す・調べる | 近づくと右下に **「話しかける」「調べる」「ドアを開ける / 閉める」** のボタン。相手の上の表示もタップできる。会話中は「次へ」、ホログラム表示中は「閉じる」。会話の吹き出しもタップで進む |
| 車内：その他 | 目のボタン = 見渡す（PC の V）。`?` = 操作ガイド（乗車直後は 7 秒だけ自動表示）。PC 用のキー操作ガイドは出さない。縦持ちでは左右の視野が狭くなりすぎないよう画角を広げる |

- **指の分離**：スティックは「スティックの上で始まった指」だけを `setPointerCapture` で追い、視点は「canvas の上で始まった指（pointerId）」だけを追う。左手で移動しながら右手で視点を回しても混ざらない。HUD のボタンに触れても視点は動かない。
- レイアウト：上段 = 部屋名（左）・`?`・MAPへ戻る（右）、下段 = スティック（左）・見渡す / 話しかける（右）。会話は縦持ちでは下段の上、横持ちではスティックとボタンの間。セーフエリア（ノッチ）は `env(safe-area-inset-*)`。
- PC（マウス・キーボード）の操作・表示は v12 のまま。

### 22.2 リンさん（Room 1 の後部側のソファー）

- `characters.js` の `rin`：`pose: 'sit'`、席は Room 1 の +X 側（後部側）のベンチ・2 つのクッションの間、部屋の中央を向く。
- 姿勢：背筋は伸ばしたまま、左右の太もも・すね・足は別々で膝をわずかに寄せる（開かない・1 本に重ねない）。座面が高めなので、スキニング後の形を測って**靴の裏が床に届く角度**へ太ももの下がりを合わせる。手はひざ掛けの上に軽く重ねる。近づくと首だけこちらを向く（v12 と同じ）。
- **ひざ掛け**（`js/interior/blanket.js`・`textures.js` の `lapBlanketTexture`）：幅 84 cm の固定メッシュ（約 2,700 三角形・draw call 1・布シミュレーションなし）。深緑 × アイボリーのチェックに小さな葉の模様。
  - 太もも・スカートの上面の高さを**モデルから測って**沿わせ、脇は丸く折れて座面まで垂れ（余りは座面の上へ広がる）、膝を回り込んで**すねの中ほどまで前へ垂れる**。前垂れの両端は後ろへ回り込んでベンチの前面まで届く。
  - 内側に「ふさぎ布」（裾のすぐ前、座面の下 9 cm 〜 上面）。前垂れの下からのぞいても見えるのはひざ掛けの裏まで。
  - 葉っぱ・カメラは膝・すね・前垂れをすり抜けない（当たり判定 2 つ）。v12 の「リンさんの近くではカメラを 0.85 m より下げない」制限は外した（ひざ掛けで隠すので、カメラが急に持ち上がらない）。
- 立ち姿へ戻す：`pose: 'stand'`・`seat.y: 0`・`radius: 0.24` にして `blanket` を外す。

### 22.3 車内の軽量化（見た目は変えない）

**原因（実測）**：v12 で最後部のパノラマ車窓のために車窓のチャンクを後方 3.2 km ぶん増やした（近い街 2 → 6 枚など）。three.js 標準の視錐台カリングは外接球で判定するので、列車の長手方向（特に後方）を向くと、**壁の向こうで見えない車窓のチャンク**がほぼすべて描かれていた（Room 2 で後方を向くと 176 draws / 82 万三角形、車窓を向くと 94 draws / 51 万三角形）。加えて、車内全体がマテリアルごとに 1 メッシュだったため他の部屋・廊下・ラウンジも常に描かれ、住人 5 体（スキンメッシュ 25.7 万三角形・カリング無効）も、どの部屋にいても毎フレーム更新・描画されていた。夜景の追加要素（窓明かり・街路灯・航空障害灯・星）そのものの負荷はほぼ 0。

**対策**

| | 内容 | ファイル |
|---|---|---|
| 区画ごとの描画 | 車内の部品を `shell`（仕切り壁など）/ `room1`〜`room3` / `corridor` / `lounge` に分けて結合。葉っぱ・カメラのいる区画から**開いている扉をたどって届く区画だけ**を描く（個室は天井までの壁と不透明な引き戸で囲まれている） | `builder.js`・`train.js`（`_updateVisibility`） |
| 住人・ホログラム | 見えない部屋の住人は描画もアニメーション（mixer）も止める。ホログラムの Canvas 描き直し・テクスチャ転送はラウンジが見えるときだけ | `train.js`・`hologram.js` |
| 車窓：舷 | 右舷 / 左舷をグループに分け、見えない側を描かない（閉じた個室 → 左舷なし、扉がすべて閉じた廊下 → 右舷なし） | `scenery.js`（`setVisibleSides`） |
| 車窓：チャンク | チャンクごとに「視錐台 × 箱（AABB）」で判定。個室の中だけが見えているときは、さらに「カメラから窓枠を通して見える範囲（くさび形）× 箱」で判定 | `scenery.js`（`cull`） |
| 自動解像度（保険） | それでも 45 fps を 2 秒下回る端末では、車内だけ描画解像度を段階的に下げる（下限 pixelRatio 1.0。58 fps 以上が続けば戻す。MAP へ戻ると元の値）。`?off=res` で無効 | `train.js`（`_adaptResolution`） |

建物・木・夜景・動物のモデル・テクスチャ・照明の数は減らしていない。

**切り分け用スイッチ**（実機の GPU で同じ A/B ができる）：`?stats=1&off=animals,scenery` のように指定、またはコンソールで `DHT.interior.ab('animals', false)`。

| 名前 | 止めるもの |
|---|---|
| `animals` / `rin` / `chars` | 4 匹 / リンさん / 住人すべて |
| `scenery` | 車窓 |
| `nightfx` | 夜景の追加要素（窓明かり・街路灯・航空障害灯・星・遠景の光・朝夕のにじみ） |
| `lights` | 室内の電灯（PointLight 6 灯と回り込み光） |
| `holo` | ホログラム |
| `cull` | v13 の「見える区画だけ描く」・車窓のチャンク判定（v12 に近い描き方になる） |
| `res` | 自動解像度 |

`?stats=1` の表示は `fps · draws · tris · x解像度の倍率 · off: …`。

### 22.4 QA（v13）

ヘッドレス Chrome（SwiftShader = ソフトウェア描画）で確認。FPS の絶対値は実機と異なるので、**同じ条件での前後比**と draw call・三角形数で比べている。数値と手順は `qa/v13/REPORT.md`。

- PC 回帰 49 項目・タッチ縦 45 項目は合格。タッチ横は 44 項目合格（残る 1 件「列車のタップ」はソフトウェア描画での判定タイミングによるもので、乗車自体は成功）。MAP → 車内 → MAP を 10 往復してジオメトリ・テクスチャ・シェーダ・イベントリスナーの数・ヒープは一定。
- 見た目：旧・新を同じ視点・同じ車窓位置で描いて画素を比較（4 時間帯 × 14 視点。住人は隠して比較）。各時間帯 8〜10 視点は完全一致、残りは差のある画素 0.3% 以下（閉じた扉と壁のすき間など）。
- リンさん：正面・斜め・横・床すれすれ（高さ 0.1 m）・ゲームでは届かない前垂れの内側、の 11 視点を目視で確認（スカートの内側は見えない）。全方位の自動走査は未実施（残課題）。
- 実機の GPU での FPS は未確認。`?stats=1` で確認してください。

---

## 23. Room 3 の 4 匹・現在地メニュー・ホログラムの CM（v14）

### 23.1 Room 3 の住人（`js/interior/characters.js` の `ROOM_CHARACTERS.room3`）

| 住人 | モデル | 場所 | 姿勢・大きさ |
|---|---|---|---|
| 猫 | `models/characters/hachiware_cat.glb` | 先頭側（-X）・窓側のソファー | GLB の idle のまま。高さ 0.46 m |
| 仔馬 | `models/characters/kouma.glb` | 先頭側・本棚の前の床（ソファーには乗せない） | 四肢を折りたたんで床に伏せる（`pose: 'foalRest'`）。立ち姿 0.9 m → 伏せて約 0.55 m |
| 赤ちゃん虎 | `models/characters/baby_tiger.glb` | 後方側（+X）・窓側のソファー | GLB の idle のまま。高さ 0.52 m |
| ウサギ | `models/characters/rabbit.glb` | 後方側・廊下側のソファー（2 つのクッションの間） | GLB の idle のまま。高さ 0.46 m（耳の先まで） |

- GLB は添付ファイルをバイト単位でそのまま同梱（変換・減量なし）。4 つとも idle / blink のクリップを持つので、idle を再生しまばたきを数秒ごとに入れる（Room 2 と同じ仕組み）。
- 仔馬の伏せ：GLB に座り・伏せのクリップが無いため、`js/interior/quadpose.js` で骨を回して付ける。「骨 → 子の関節」の向きをモデル空間（+Z = 前）で目標の向きへ回す（リンさんの `_poseHuman` と同じ考え方）。前脚は膝を前へ折って蹄を胸の下へ、後脚は横へ流してたたむ。しっぽは床に沿わせる。首・頭・耳は idle の該当トラックだけを残して動かす（`filterIdle`）。接地は、しっぽ以外のスキニング後の頂点のいちばん低い点で合わせる。
- 向き：ソファーの 3 匹は部屋の中央へ斜めに向ける（座面の奥行き約 0.5 m に体が収まる）。仔馬は本棚と平行に、頭を部屋の中央へ少し向ける。話しかけると体ごとこちらを向くが、ソファーの背・本棚へめり込まないよう角度に上限（`turnLimit`）。
- 仔馬の体には当たり判定（`footprint`）。葉っぱもカメラも体の中へ入らない。
- 軽量化：v13 の「見える区画だけ描く・動かす」にそのまま乗る（Room 3 が見えないときは 4 匹の描画も mixer も止まる）。4096 px のテクスチャは読み込み時に 2048 px（タッチ端末は 1024 px）へ縮める（`maxTex`。GLB ファイルはそのまま）。

### 23.2 現在地メニュー（左上）

- 部屋名の横の ▾ を押す（タップ）と、Room 1 / Room 2 / Room 3 / Corridor / Dining & Lounge の一覧。今いる場所に「現在地」。選ぶと**フェードなしで瞬時に移動**し、部屋名・照明・見える区画もその場で切り替わる。
- 移動先（`js/interior/layout.js` の `JUMP_POINTS`）：Room 1 = リンさんの方を向く／Room 2 = 乗車時の出発点（SPAWN）／Room 3 = 扉から入ったところで本棚の前の仔馬・窓側の猫の方を向く／Corridor = Room 2 の扉の前でラウンジの方を向く／Dining & Lounge = ホログラム投影機の前。扉の開閉はそのまま、会話・ホログラムの情報 UI・見渡すは閉じる。
- キーボード：Enter / Space で開く、↑↓ で選ぶ、Esc で閉じる。メニューを開いている間は矢印キーで葉っぱが動かない。メニューの外を押すと閉じる。
- タッチ端末：各項目は高さ 44 px 以上。縦持ち・横持ちとも上段の部屋名プレートの下に開く。
- コンソール：`DHT.interior.jumpTo('room3')`。

### 23.3 ホログラムの CM（`js/interior/data/signage.js`）

既存の 4 枚（FOREST SCHOOL EXPRESS / 車内案内 / News / DOHENTAI Ranking）のあとに `kind: 'cm'` の 3 枚を追加（計 7 枚、10 秒ごとに循環）。描画は `hologram.js` の `_slide_cm`（既存と同じミント × 金の線・同じ書体・下の 7 つの点と進行バー）。右上に線画のアイコン（どんぶり・ソフトクリーム・カレー皿）。

| | スポンサー | 品 | リンさんだけ |
|---|---|---|---|
| A | リス吉本舗 | 麻辣湯 新発売 | 10倍辛さ 無料 |
| B | 鴨わさび商店 | ワサビソフト 新発売 | 100%ワサビソフト 無料 |
| C | わんにゃんうさカレー | トッピングのご案内 | キャロライナ・リーパーのトッピング 無料 |

あわせて、車内案内の Room 3 の注記を「準備中」→「4 匹」、News の「まもなく新しい乗客が到着予定」を「乗車しました」に更新。

### 23.5 ホログラムの像を縦横 1.4 倍に（v14 追加修正）

- 像の板を 1.06 m 幅 → 約 1.48 m 幅（高さ約 0.73 → 1.02 m）に（`hologram.js` の `SCREEN_SCALE = 1.4`）。像の下端の高さは据え置き（光の輪のすぐ上）にして、中心を 1.32 → 約 1.46 m へ上げた（上端 約 1.97 m）。
- 合わせて：光の円錐の上側の半径 0.5 → 0.7、金の輪の高さを像に合わせて上げる、「E：調べる」の札を像の上端の少し上（約 2.14 m）へ。
- Canvas を 2 倍の解像度（1024 × 704 px）で描くようにした（描画の座標は 512 × 352 のまま `ctx.scale(2, 2)`）。像を大きくしても文字がにじまない。
- 現在地メニューの Dining & Lounge の移動先を、像の上端まで画面に入る位置・視線に変更（z 2.35 → 2.6、視線 -14° → -3°。`JUMP_POINTS` に `pitch` を追加）。

### 23.4 QA（v14）

ヘッドレス Chrome（SwiftShader）で確認。結果の詳細は `REPORT_v14.md`。
- Room 3 の 4 匹の位置・姿勢・大きさを 6 視点で目視（めり込み・浮きなし）。仔馬に E で話しかけられる。
- メニューから 5 か所へ移動（PC はクリック、タッチは縦 390×844・横 844×390 でタップ）。部屋名・見える区画が正しく切り替わる。移動後も矢印キーで歩ける。
- ホログラム 7 枚の循環（0→6→0）、CM 3 枚の文字切れなし。
- MAP へ戻る・再乗車の往復、コンソールのエラーは v13 と同じ（外部の進捗 API に届かない 2 件のみ）。
- 負荷（Room 3 の中）：74 draws・約 44 万三角形（Room 2 は 65 draws・約 31 万）。JS の 1 フレームの更新 約 0.08 ms。


---

## 24. 列車の View Room・船内（v16）

### 24.1 列車（`js/interior/viewroom.js`・`layout.js`）

```
← 先頭(-X)
┌──────── View Room ────────┐┌横┐┌── Room 1 ──┐┌── Room 2 ──┐┌── Room 3 ──┐┌ Dining & Lounge ┐
│ 前面展望窓  ソファー    ▣棚 ││通││            ││            ││            ││                │
│(x=-13.3)               入口 ││路│└────🚪─────┘└────🚪─────┘└────🚪─────┘│                │
│                     ┌▤階段─┘│  ═══════════════════ 廊下（左舷）═══════════════🚪               │
└─────────────────────┴───────┘                                                └────────────────┘
```

- **View Room**（x = -13.3〜-8.12）：Upper Deck の乗客用の前面展望室。運転席は置かない（この下の Lower Deck にある設定）。前面展望窓は窓台 0.6 m・ガラス 0.6〜2.42 m・細い縦桟 2 本、左右にも大きな窓。家具は前向きのソファー 1・アームチェア 2・小卓 1・飾り棚 1・鉢植え 1 だけ
- 前方の景色：既存の車窓（`scenery.js`）に `front: 1600`（前方 1.6 km まで景色の層を足す）を追加。線路・架線柱・街が前から近づき、左右へ流れていく（列車は -X へ進む）。timeMode 4 種がそのまま反映
- **横通路**（x = -8.0〜-6.54）：廊下の突き当たり → 右へ曲がって View Room の入口（扉の無いアーチ）。v15 までの「CREW ROOM」の扉は撤去
- **Lower Deck への階段**：廊下の突き当たりから -X へ 9 段降りる（踏面・蹴上 0.22 m）。1 段目の上に真鍮のポール 2 本とたるんだチェーン、中央に「CREW ONLY」の札、壁に「関係者以外立入禁止」。段の先の踊り場に Lower Deck の閉じた扉が見える（Lower Deck は作らない）。葉っぱは降り口の縁（チェーンの手前）で止まる。E で「この先は Lower Deck（運転室）です…」
- View Room の後ろの右舷の角（見取り図の右上の四角）は造り付けの飾り棚（本・望遠鏡・地球儀・鉢植え）
- 現在地メニュー：View Room / Room 1 / Room 2 / Room 3 / Corridor / Dining & Lounge
- 区画：`viewroom` を追加。廊下 ⇔ View Room は常に見える（アーチと階段の上の手すり壁越し）。個室の扉が閉まっていれば View Room は描かない

### 24.2 船（`js/interior/ship.js`・`shipbuild.js`・`shiplayout.js`・`shipcharacters.js`・`wake.js`）

- 乗船：MAP の船（または遠景の「船」の札）をクリック →「FOREST SCHOOL EXPRESS の船に乗船しますか？」→ View Room から（【v17】Dining & Lounge からに変更。§25）。← MAPへ戻る で MAP へ。列車と船は別々のインスタンス（初回だけ構築・2 回目以降は速い）。HUD は共有（左上のアイコン・ブランド名が船に変わる）
- 操作・カメラ・当たり判定・会話・ホログラム・タッチ操作・自動解像度は列車と同じ（`ShipInterior extends TrainInterior`）
- 配置（見取り図どおり。右舷 = 見取り図の上、左舷 = 下）：View Room（船首・全幅・両舷バルコニー）→ 中央廊下の右舷に Room 1・2、左舷に Room 3・4（各部屋の外にバルコニー）→ 廊下の後端の右舷に Lower Deck への階段（チェーン）→ Dining & Lounge → Aft Observation Deck（屋外）
- 各 Room：ベッド 2〜3・シャワー室とトイレ（真鍮の札付きの扉。入れない。E で案内）・観音開きの収納・窓辺の小卓・バルコニーへのガラス戸（E で開閉）・屋外のバルコニー（床・ガラスの手すり・両端の仕切り壁・壁のランプ・小さな鉢）
- 住人：Room 1 リンさん（列車と同じ寸法のベンチ・同じひざ掛け）、Room 2 赤ちゃん猿・リス、Room 3 犬・猫・ウサギ、Room 4 アヒル・仔馬（いちばん広いベッドで四肢を折りたたんで伏せる）・赤ちゃん虎。GLB は既存のまま（`shipcharacters.js` は席とセリフだけ）
- Dining & Lounge：4 人掛けの食卓 2・ラウンジ（ソファー・アームチェア 2・コーヒーテーブル）・サービスカウンター・本棚・既存のホログラム（スライド・ド変態カウンターのデータ構造は無変更）
- Aft Observation Deck：屋外の後方展望デッキ（チークの甲板・ガラスの手すり・ベンチ 2・足元の灯り・救命浮き輪・旗竿）。**航跡（wake）**：海面の上の 1 枚の帯に軽いシェーダ（船尾の直後は白い泡と強い乱れ → 後方ほど細く・薄く・左右へ広がり海へ馴染む。ケルビン波の 2 本の筋。模様は海に固定され後方へ流れる）。draw call 1
- 景色：既存の景観区間（`data/scenery/*.json`）と `scenerythemes.js` の海・島影・浅瀬をそのまま使用（二重定義なし）。船内に乗ったときの累積 km（列車の区間にいるときは 1328 km = 鹿児島湾）
- 区画（zone culling）：`viewroom / vrbalc / room1〜4 / room1b〜room4b / corridor / lounge / aft`。ガラスで仕切られた隣（部屋 ⇔ バルコニー、ラウンジ ⇔ デッキ、View Room ⇔ バルコニー）と、開いている扉の先だけを描く・動かす
- 確認用：`DHT.interior.jumpTo('aft')`、`DHT.interior.setJourneyKm(1720)`（奄美大島）、`?stats=1`、`DHT.interior.ab('wake', false)`

---

## 25. 船室の会話導線・出発点・ホログラム案内図・大阪湾／博多湾／広島湾の海岸線（v17）

v16 の列車・船・MAP・操作・カリング・timeMode・タッチ操作はそのままに、次の不具合と不整合だけを局所修正しました（詳細は `REPORT_v17.md`）。

### 25.1 船の Room 3・Room 4（`js/interior/shiplayout.js`・`shipbuild.js`・`shipcharacters.js`）

- **Room 3 の窓辺の椅子を撤去**（`CABINS` の `chair: false`）。v16 では椅子がテーブルとベッド C の間の唯一の通路を塞ぎ、犬・猫へ近づけなかった。
- **ベッド A（窓側）を窓へ 0.1 m、ベッド B を廊下側へ 0.1 m** 寄せ、A・B の間の通路を当たり判定で 0.40 → **0.56 m**（葉っぱの直径 0.30 m）。ナイトテーブル・壁の額・ブラケット灯は新しい位置に追従。
- **ベッド C（Room 3・4）を船尾側へ 0.2 m、窓側の端を 0.1 m 短く**。ベッド A の足元の角とベッド C の角の間（斜め）が 0.19 m で通れなかったのを 0.42 m に。扉 → 室内の通路は 0.69 m。
- Room 1・2 も同じ寸法（ベッド A・B）になる（椅子は残す）。
- 仔馬の「話しかける位置」を 0.95 → 0.6 m（アヒルの足元に立ったとき仔馬が選ばれないように）。
- **住人が話しかけられる距離にいるときは、扉の前（0.25 m 以内）に立っていない限り「調べる」より「話しかける」を優先**（`train.js` の `_nearestTarget`。列車にも同じ規則が効くが、列車では住人と「調べる」が重なる場所はない）。
- 猫・赤ちゃん虎は**室内のまま**（ベランダへは移していない）。室内だけで 3 匹ずつ全員に歩いて近づけたため。カリング（`roomN ⇔ roomNb`）は変更なし。

### 25.2 出発点（`layout.js` の `SPAWN`・`shiplayout.js` の `SHIP_SPAWN`）

- 列車・船とも、乗車／乗船したときの出発点を **Dining & Lounge（ホログラム投影機の前。現在地メニューの Dining & Lounge と同じ位置・向き・視線）** に変更。
- 現在地メニューの移動先は変更なし（列車の Room 2 は v16 までの出発点のまま）。MAP → 乗車／乗船の流れも変更なし。

### 25.3 ホログラムの案内図（`js/interior/data/signage.js`・`hologram.js`）

- ホログラムの部品・描画は列車と船で共用し、**表示データだけを `signageFor(kind)` で切り替え**（コードの複製なし）。
- 案内図は箱を横に並べる表示から、**添付の見取り図どおりの平面図**に変更（線・色・書体・走査線・金の現在地は既存のまま）。
  - 列車「車内案内」：View Room（前面展望）・横通路と廊下（左舷側）・Room 1〜3・Dining & Lounge（現在地）・Lower Deck への階段（立入不可）。**Room 4 は無い**。
  - 船「船内案内」：View Room（両舷バルコニー）・Room 1・2（右舷）／Room 3・4（左舷）と各バルコニー・中央廊下・Lower Deck への階段・Dining & Lounge（現在地）・**Aft Observation Deck**（屋外）。向きは「← 船首／船尾 →」。
- News の 3 行も乗り物ごと（船に「車窓・高架」の話が出ない）。ブランド・ランキング・CM は共通。

### 25.4 大阪湾・博多湾・広島湾の海岸線（`data/terrain/detail/`・`tools/terrain_detail/build_coast_patch.py`）

v10 の詳細地形パッチ（お台場・東京湾岸など）と**同じデータ形式・同じ読み込み・同じ 1.2 km のなじませ**で、パッチを 3 つ追加しました（`terrain.js` は無変更。切り抜きの枠 12 のうち 11 を使用）。

| パッチ | 範囲（緯度 / 経度） | 間隔 | 頂点 | 主な対象 |
|---|---|---|---|---|
| `osaka-bay` | 34.40–34.76 / 135.05–135.50 | 0.15 km | 282 × 267 | 神戸港・ポートアイランド・六甲アイランド・神戸空港・西宮〜尼崎の埋立地・大阪港・舞洲・夢洲・咲洲・堺泉北・関西国際空港 |
| `hakata-bay` | 33.54–33.76 / 130.13–130.48 | 0.13 km | 254 × 189 | 博多湾・アイランドシティ・海の中道・志賀島・能古島・玄界島・糸島半島・今津湾 |
| `hiroshima-bay` | 34.04–34.42 / 132.20–132.80 | 0.18 km | 308 × 235 | 広島市沿岸（太田川の三角州）・廿日市・宮島・岩国・似島・江田島・能美島・倉橋島・呉・音戸の瀬戸・安芸灘の島々 |

- **陸／海**：国土数値情報 N03（行政区域）の市区町村ポリゴンの和集合（全精度）。90 m DEM では途切れる埋立地の形・運河・防波堤まで、上空から見て分かる程度に再現。
- **高さ**：既存の 1 km 地形（Copernicus DEM）をそのまま使い、海岸の近くだけ「海岸からの距離」で高さを付け直す（海面 0 m を横切る位置が実際の海岸線に来る）。1 km 地形で海だった島（江田島・能美島・能古島・玄界島など）は、海岸からの距離で低い山を付ける（埋立地・砂州は平ら）。海底は v10 と同じ合成値。
- 淀川のリボンの下は v10 と同じく水面 - 2 m まで掘る。
- 260 km より遠いと描かない（v10 と同じ。manifest の `maxDistKm` でパッチごとに短くできる。`terrain.js` の変更はこの 1 行だけ）。追加の描画は見えているパッチ 1 つにつき draw call 1。
- 再生成（開発時だけ）：N03 の市区町村 GeoJSON を置き `python3 tools/terrain_detail/build_coast_patch.py --city-dir <dir>`。
