# REPORT — Phase 4F-6 New Year's Day Special Mode

2027-01-01 の Train Journey だけ、9 人全員が自分の客室で起きて過ごし、歩かず、寝ず、部屋を施錠せず、元日・旅立ち専用の会話をする特別な一日を追加しました。それ以外の仕様は変更していません。

---

## 1. baseline

- 添付 ZIP `forest-school-express-phase4f5-blink-correctness.zip`（Phase 4F-5 完了版）を唯一の baseline として使いました。
- 作業後の差分は baseline と `diff -rq` で確認済みです（変更ファイルは §20）。

## 2. baseline test count

作業開始時に `npm test` を実行しました。

```text
baseline test count = 159
failures = 0
```

## 3. implementation architecture

Phase 4F-1 の journey resident override と同じく、resolver の外側に薄い層を 1 枚重ねる構造です。

```text
normal resident state      residentschedule.js（schedule resolver。無変更・md5 で凍結）
        ↓
journey override           journeystate.js deriveJourney().residentMode（無変更）
        ↓
calendar special override  calendarmode.js resolveResidentModes(j)   ← 新規
        ↓
final resident state       journeyresidents.js（mode 'newyear' を追加）
```

- `main.js` の `applyJourney(j)` で `resolveResidentModes(j)` を呼び、得られた最終 mode を `setJourneyResidentMode` に登録します。`j`（Journey State の結果）は書き換えません。
- 室内側の `JourneyResidentPlacer` / `JourneyRoomAccess`（`journeyinterior.js`）は、`'schedule'` 以外の mode を同じ経路で扱うため、コード変更はありません（コメントのみ）。
- `'newyear'` は `'prelaunch'` と同じ「固定 state」経路を使います。違うのはセリフ（と QA 用の `calendarOverride` タグ）だけです。

## 4. New Year's Day 判定

- 定数：`js/calendarmode.js` の `NEW_YEAR_DAY = '2027-01-01'`
- 判定（ここが唯一の判定）：`getCalendarMode({ date, state })`

```text
date === NEW_YEAR_DAY AND state === TRAIN_JOURNEY  →  'NEW_YEAR_DAY'
それ以外                                            →  'NONE'
```

- 日付の正規化は既存の `normalizeJourneyDate` を使用（`'2027/1/1'` も同じ日）。2028-01-01 は対象外です。
- `'2027-01-01'` のリテラルが calendar 判定の目的で他ファイルに散らばっていないことを unit test で確認しています（存在するのは `calendarmode.js` と、既存の `journeystate.js` `departureDate` だけ）。
- 新しい query parameter は追加していません。既存の `?date=2027-01-01` で再現できます。

## 5. Journey State との関係

- Journey State の 5 状態（`PRELAUNCH_EMPTY` / `PRELAUNCH_READY` / `TRAIN_JOURNEY` / `SHIP_JOURNEY` / `JOURNEY_COMPLETE`）、距離の境界、`deriveJourney` は無変更です（`journeystate.js` の md5 は baseline と同一）。
- 2027-01-01 に debug で `d >= 1326` を作った場合は `SHIP_JOURNEY` / `JOURNEY_COMPLETE` のまま、calendar override は効きません（Train 0 人・Ship 9 人・通常 schedule）。browser でも 1326 km・2062 km の両方を確認しました。
- 変更されるのは resident mode だけです。effective distance・Journey Progress・列車の位置・景色・route・Ship button は変わりません（unit test で 2027-01-02 の同じ km と `deriveJourney` の結果が一致することを確認）。

## 6. Room assignment

| Room | residents |
|---|---|
| Room1 | Rin |
| Room2 | C・S・H・Y |
| Room3 | A・D・Sy・M |

既存の列車の `HOME_ROOMS`（= `PRELAUNCH_ROOMS`）と同一です。各住人は既存の自席（homeSeat）へ置かれます。00:00 / 06:00 / 12:00 / 18:00 / 23:59 を含む 1440 分すべてで部屋は変わりません（Node で全分、browser で 5 時刻を確認）。

## 7. walking override

全員が客室に固定されて Corridor（movement zone）に出ないため、既存の `residentmovement.onPlaced` は patrol を始めません。walker 7 人（C・S・H・Y・A・Sy・M）も D も歩きません。walk animation・route data・`residentmovement.js` は無変更（md5 で確認）です。通常 schedule なら C が Corridor を歩く 11:30 でも、元日は `walking = []` でした。

## 8. sleep override

元日の state は `sleeping = false`（全 9 人・全時刻）です。既存の Sleep Polish（`sleepvisual.js`）は `state.sleeping` だけで判断するため、閉眼の固定も Zzz も出ません。通常 blink はそのまま動きます。共通の sleep visual system は変更していません（md5 で確認）。

## 9. Room Lock

全員 awake なので、既存の正式ルール（1 人以上いて全員 sleeping なら Lock）から 3 室とも OPEN になります。Room Lock・Door・Warp のロジックには手を入れていません。通常日の 01:00 は 3 室とも LOCKED ですが、元日の 01:00 は全室 OPEN で、Door は blocked にならず、Warp（`jumpTo`）で 3 室すべてへ入れました。

## 10. dialogue

1 人につき 1 つ、合計 9 つの元日専用セリフです（`NEW_YEAR_DIALOGUE`）。テーマは「新年・旅の出発日・旅への期待」で、既存の口調（リンさんは丁寧語、C はくだけた口調、A は「〜わね」など）に合わせ、新しい設定は加えていません。

| resident | dialogue |
|---|---|
| Rin | あけましておめでとうございます。今日からいよいよ旅の始まりですね。今年もよろしくお願いします。 |
| C | あけましておめでとう！ 今日から出発だね。楽しみで、じっとしていられないよ。 |
| S | あけましておめでとうございます。新しい年と一緒に、新しい旅も始まりますね。 |
| H | あけましておめでとうございます。旅の始まりが元日とは、なんだか縁起がいいですね。 |
| Y | あけましておめでとうございます。旅立ちの日ですし、書き初めでもしたい気分です。 |
| A | あけましておめでとう。新しい年に旅立ちなんて、悪くないわね。 |
| D | あけましておめでとうございます。今年の目標は、この旅を最後まで楽しむことにします。 |
| Sy | あけましておめでとうございます。いよいよ出発ですね。どんな一年の旅になるかな。 |
| M | あけましておめでとうございます！ 今日から旅の始まりですね。わくわくします。 |

- random・variant・no-repeat は使いません。時刻や呼び出し回数でセリフは変わりません。
- TSV の通常セリフ、`PRELAUNCH_DIALOGUE` とは重複しません。どちらも無変更です。
- browser では実際の会話 UI（`_openTalk` → `#talk` のテキスト）で 9 人分を確認しました。

## 11. PRELAUNCH_READY との差

| | PRELAUNCH_READY（2026-12-26〜31） | New Year's Day（2027-01-01） |
|---|---|---|
| Journey State | PRELAUNCH_READY | TRAIN_JOURNEY（そのまま） |
| resident mode | `prelaunch` | `newyear`（calendar override） |
| 部屋・awake・Lock | 自室・awake・OPEN | 自室・awake・OPEN |
| セリフ | 出発を待つ内容（無変更） | 新年・旅立ちの内容 |
| distance | 0 km 固定 | GSS の距離のまま |
| scenery | 静止 | 流れる（`trainSceneryMoving = true`） |
| state のタグ | `journeyOverride: PRELAUNCH_READY` | `calendarOverride: NEW_YEAR_DAY` |

## 12. 1月2日の復帰

2027-01-02 は calendar mode が `NONE`、resident mode が `schedule` に戻り、resolver の結果がそのまま使われます。Node では 1440 分すべてについて、住人 state・部屋の state が resolver と一致すること（walk・sleep・Lock が実際に発生することも含めて）を確認しました。browser でも 11:30 に C の walk と Room3 の Lock、01:00 に 8 人の sleeping と 3 室の Lock が通常どおり戻り、元日のセリフが残っていないことを確認しました。

## 13. debug date switching

同じ browser session のまま reload せず、`DHT.debug.setJourney({ date, km })` で次のように切り替えました。

```text
2026-12-31 → 2027-01-01 → 2027-01-02 → 2027-01-01 → 2027-01-01 km 1326 / 2062
```

結果は PRELAUNCH behavior → New Year's Day behavior → normal schedule → New Year's Day → 既存の SHIP / COMPLETE です。分が同じでも mode が変われば全員を置き直します（既存の仕組み）。`DHT.debug.setTime` で時刻を変えても、元日の配置は変わりませんでした。

`DHT.journeyStatus()` には追加 field として `calendarMode` / `newYearDaySpecial` / `finalResidentMode` を加えました。既存の `residentMode` は今までどおり Journey State の値（元日も `{ train: 'schedule' }`）を返します。

## 14. blink regression

| resident | 20 s の瞬き回数 | 開眼の割合 | sleep lock |
|---|---|---|---|
| A（cat） | 9 | 0.867 | 0 |
| Y（dog） | 6 | 0.930 | 0 |
| Rin | 5 | 0.948 | 0 |
| C / S / H / D / Sy / M | 4〜8 | 0.87〜0.95 | 0 |

元日 01:00（通常 schedule なら A・Y・Rin とも sleeping の時刻）に、実物の `RoomCharacter.update` を dt 1/30 で 20 秒進めて計測しました。全員が通常は開眼し、自然に瞬きしています。Node でも実際の GLB と three.js の AnimationMixer を使い、A・Y・Rin を同じ条件で確認しました。`blinkcontroller.js` と `characters.js` は無変更です。

## 15. Browser QA

Chrome（SwiftShader）と `tests/qa_phase4f6_browser.py` で、`?date=2027-01-01&km=120&time=0100&debug=1` を確認しました。

- Room 1：Rin、awake、通常 blink、元日セリフ、OPEN
- Room 2：C・S・H・Y、全員 awake、no walking、元日セリフ、OPEN
- Room 3：A・D・Sy・M、全員 awake、no walking、元日セリフ、OPEN
- culling：どの部屋にいても、他の部屋の住人 8 人中 8 人が描画されていません（既存どおり）
- collider：既存どおり有効です（Rin 2、D 1。他の動物は元から近接 interaction のみ）
- HUD・branding：`FOREST SCHOOL EXPRESS — Stage` の title、HUD は無変更
- Ship button：d ≤ 1325 は hidden、d ≥ 1326 は visible（MAP で確認）
- **QA failures 0**

QA 中に QA スクリプト側の思い込みを 2 つ直しました（製品の不具合ではありません）。
1. 「全住人に collider がある」→ 実際には baseline から Rin と D だけでした。
2. 瞬きの途中の 1 フレームで pony の目が閉じて見えた件 → 判定を sleep lock（`sleepVis.on`）に変え、開眼の割合は 20 秒の計測で確認しました。

## 16. performance

| | draw calls : triangles（Room 3 静止） | frame ms（SwiftShader） |
|---|---|---|
| 2026-12-31（同じ配置） | 73 : 437,984 | 660.3 |
| 2027-01-01 | 73 : 437,984 | 647.8 |

draw calls と triangles の差はありません。frame ms の差は SwiftShader の揺れの範囲です。calendar 判定は `applyJourney`（起動時と setJourney 時）に 1 回だけ行い、毎フレームの処理は増えていません。元日の state は凍結オブジェクトを使い回すので、分ごとに作り直しません。

## 17. existing tests

既存の 159 件はすべて PASS です。1 件だけ既存 test を更新しました。`kyoto_rivers_phase4f4.test.mjs` の「production code md5 凍結」guard で、Phase 4F-5 が行ったのと同じ方法で今回変更した 4 ファイルを除外し、残り 77 ファイルを baseline の hash（`10a587b19e03c585179007de5b1f6aeb`）に固定し直しています。

## 18. new tests

`tests/newyearday_phase4f6.test.mjs`、15 件：

1. date boundary（12-31 false・01-01 true・01-02 false、2028-01-01 / 不正値 false、`?date=` parser）
2. TRAIN_JOURNEY だけ有効。01-01 でも SHIP / COMPLETE は既存どおり、PRELAUNCH も影響なし、Journey State は 5 つのまま
3. distance・scenery・Ship button・train position が変わらない
4. 日付判定が 1 か所に集約されている
5. placement（Rin / C・S・H・Y / A・D・Sy・M）
6. all-day（5 時刻と 1440 分）：部屋固定・awake・no walk・no Lock・同じセリフ
7. awake（9 人、通常は全員寝ている 01:00）
8. dialogue（9 種、1 人 1 つ、新年と旅立ち、TSV / PRELAUNCH と重複なし、12-31 / 01-02 では返らない）
9. PRELAUNCH_READY 無変更
10. 01-02 regression（1440 分で resolver と完全一致）
11. 室内モック：walker 7 人と D が歩かない・目が開いている・Zzz なし・毎分置き直さない
12. Room Lock / Door / Warp（3 室 OPEN）と、01-02 で通常 Lock に戻ること
13. 日付切替（12-31 → 01-01 → 01-02 → 01-01 → 1326 km）、stale state なし、01-02 の Sleep Polish
14. blink regression（A / Y / Rin、実際の GLB と AnimationMixer）
15. 無変更ファイルの md5（journeystate・resolver・placement・roomaccess・movement・sleepvisual・blink・water）

```text
npm test
tests 174 / pass 174 / fail 0
```

## 19. runtime errors

```text
runtime errors = 0
NaN = 0
Infinity = 0
```

browser QA の全工程で pageerror / console error は 0 でした。住人の位置と瞬きの weight に NaN / Infinity は出ていません。

## 20. changed files

| file | 内容 |
|---|---|
| `js/calendarmode.js` | 新規。`NEW_YEAR_DAY`・判定・最終 mode・元日セリフ・state |
| `js/journeyresidents.js` | mode `'newyear'` を追加（固定 state の経路を共有） |
| `js/main.js` | `applyJourney` で calendar override を登録し、`journeyStatus` に 3 field を追加 |
| `js/interior/journeyinterior.js` | コメントのみ |
| `tests/newyearday_phase4f6.test.mjs` | 新規（15 件） |
| `tests/qa_phase4f6_browser.py` | 新規（browser QA） |
| `tests/kyoto_rivers_phase4f4.test.mjs` | md5 guard の除外リストを更新 |
| `README.md` | Phase 4F-6 の 1 段落 |
| `docs/phase4f6_validation.json` / `changed_files_phase4f6.txt` / このファイル | 新規 |

以下は無変更です：GLB（全件 md5 一致）・`index.html`・`css/style.css`・HUD・京都 5 河川と `data/water.json`・schedule TSV・`journeystate.js`・resolver・placement・Room Lock・movement・sleep visual・blink。

## 21. known issues

- 元日判定は、既存の Journey State と同じく起動時（または `DHT.debug.setJourney` 実行時）の日付で決まります。2027-01-01 から 01-02 へ実時間で日付をまたいでページを開いたままにすると、reload するまで元日 mode が続きます。これは既存の Journey State（12-31 → 01-01 など）と同じ挙動で、今回は仕様の範囲外として変えていません。
- 元日の 9 人は終日部屋にいるため、Dining & Lounge・View Room・Corridor に住人はいません（仕様どおり）。
- frame ms は SwiftShader での計測のため絶対値は大きいですが、12-31 との差は誤差の範囲です。
