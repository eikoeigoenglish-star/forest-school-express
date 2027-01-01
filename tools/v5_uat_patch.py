#!/usr/bin/env python3
"""【UATFix】Full Voice v5 本番 UAT 後の修正（2026-12-15 受領「Full Voice v5 本番UAT後の修正」）。
  受領した master CSV（data/voice/fse_fish_audio_master.csv）は無改変のまま、この表で差分だけを当てる。
  tools/build_v5_schedule.py（スケジュール）と tools/build_v5_voice.py（音声の対応付け）の両方が読む。

  MODIFY  … master の行（番号）の 開始・終了・場所・表示セリフ・備考・音声 を変える（車両は master のまま列車・船の両方）
  REMOVE  … master の行をスケジュールから外す（音声は manifest に残し、usages を空にする）
  ADD     … master に無い区間（行番号 401〜。列車・船の両方）
            voiceRow：同じ master 行の音声をそのまま使う（新しい音声なし）
  REST    … セリフの無い休憩（昼寝）。自分の部屋で sleeping（Dynamic Lock は全分の正式ルールで決まる）
  音声 'voice'：再収録 MP3 の新しい voiceId（audio/voice/<人物>/<voiceId>.mp3。命名は v5 と同じ <人物>_<HHMM>_ + u<行番号>）
          None … 音声なし（受領ファイルに無い。表示のみ）
"""

STAR = '⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️'

# 再収録 29 本（再収録.zip の 28 本 + 個別添付の 1 本）：voiceId → 受領ファイル（再収録.zip 内の名前。表示セリフはご指示の確定原稿。ファイル名の誤字・感情タグは使わない）
RERECORD_FILES = {
    'Rin_0000_u401': 'rin-2026-12-15-19-59-[bored]このAnkiデッキが終わるまでは寝れません。。。でも、眠くなってきました。[bor.mp3',
    'Rin_1230_u019': 'rin-2026-12-15-19-22-[worried]何でこの子たちは私に妙なものを食べさせようとするのかしら。。。[worried.mp3',
    'Rin_1300_u020': 'rin-2026-12-15-19-23-worriedさっきの料理は何だったのかしら_工業用品の味がしました___worried.mp3',  # 後から個別添付（2026-12-15 20:16）
    'Rin_1315_u402': 'rin-2026-12-15-19-23-[worried]勝手にパソコンをいじらないで、Cさん！[worried].mp3',
    'Rin_1900_u033': 'rin-2026-12-15-19-24-[worried]さっき食べた料理、命の危険を感じました。[worried].mp3',
    'Rin_1915_u403': 'rin-2026-12-15-19-25-[worried]デミュア、をデマー？私はおしとやかでいたいのに。[worried].mp3',
    'Rin_2030_u037': 'rin-2026-12-15-19-25-[worried]待ってください。今度は青色の煙が出るスムージーなんですか！？[worried].mp3',
    'C_0800_u052': 'Baby-Monkey-2026-12-15-19-25-Mさん、牛窓オリーブ園に行こうよ！.mp3',
    'C_0900_u054': 'Baby-Monkey-2026-12-15-19-26-Sさんはド変態先生をド変態って700回呼ぶのが今年の目標だって。自分は800回を目指そうかな。.mp3',
    'C_1030_u058': 'Baby-Monkey-2026-12-15-19-26-Hさん、シズタニ学校に行ったことある？.mp3',
    'S_1230_u104': 'Squirrel-2026-12-15-19-27-お残しはダメでちゅよ〜.mp3',
    'S_1430_u108': 'Squirrel-2026-12-15-19-27-リン師匠のキラキラ付きのポスト、初めて見た方はおしとやかな人だと思うかもしれませんね。でも中身は.mp3',
    'S_2100_u121': 'Squirrel-2026-12-15-19-28-Cさん、キタギイ石は何キロあるんですか？-リン師匠のお家まで運んだら、いい運動になりそうですね。.mp3',
    'H_0630_u133': 'Duck-2026-12-15-19-28-「いちしな」を「ひとしな」と呼ぶか「いっぽん」と呼ぶかで、歴史好きの本気度が分かりますね。.mp3',
    'H_1030_u141': 'Duck-2026-12-15-19-29-シズタニ学校はまだなので行きたいですね〜.mp3',
    'H_2030_u162': 'Duck-2026-12-15-19-29-リン先生、こちらはエスワイさん特製のスムージーです。.mp3',
    'Y_1200_u184': 'Dog-2026-12-15-19-29-CさんとSさんに愛されているリンさん[laughing].mp3',
    'Y_1300_u186': 'Dog-2026-12-15-19-30-CさんとSさんの愛情料理を食らってリンさん疲れてそう[chuckling].mp3',
    'Y_1315_u405': 'Dog-2026-12-15-19-30-あ、小腹がすく時間に『わんにゃんうさカレー』のカレー、リンさんに食べさせようかな。.mp3',
    'Y_1900_u199': 'Dog-2026-12-15-19-31-Hさんに愛情料理を食らった後かな。.mp3',
    'Y_2345_u210': 'Dog-2026-12-15-19-32-おやすみなさい。明日も楽しい一日になりますように。[yawning].mp3',
    'A_2200_u249': 'Cat-2026-12-15-19-32-この時間になると夜鳴きそばが恋しくなるわ。この乗り物にも一杯くらい出てこないかしら。.mp3',
    'Sy_1630_u321': 'Tiger-2026-12-15-19-32-牡蠣が入ったお好み焼きですか。作ってみたいですね。.mp3',
    'Sy_2030_u330': 'Tiger-2026-12-15-19-33-リンさん、HさんとDさんにも協力してもらいました。青の煙が出る特製スムージーです。飲んだ感想も聞.mp3',
    'M_0800_u346': 'Rabbit-2026-12-15-19-33-[excited]-Cさんの岡山ツアー、楽しみです〜.mp3',
    'M_1900_u406': 'Rabbit-2026-12-15-19-34-愛されているリンさん[laughing].mp3',
    'M_1915_u407': 'Rabbit-2026-12-15-19-34-CさんとSさんが『リンさんのデミュアにデマーする』って言ってましたよ。.mp3',
    'M_2000_u370': 'Rabbit-2026-12-15-19-34-またリンさんが大変な目に遭っている気がします。.mp3',
    'M_2200_u375': 'Rabbit-2026-12-15-19-35-Cさんから、おしとやかさはアナィアレィトしろって教えてもらったわ。どういう意味かしら。.mp3',
}

# 【UATFix2】本番 UAT 後の追加修正（2026-12-15 21:59 受領）の再収録 2 本（audio_source = 'rerecord_uat2'）
RERECORD2_FILES = {
    'C_1315_u404': 'Baby-Monkey-2026-12-15-21-28-ド変態先生_このパソコンで岡山ツアーの予約サイト作っていい_.mp3',
    'S_1400_u107': 'Squirrel-2026-12-15-21-45-フランス語でマルシュは歩くことにも使いますけど_マルシェは市場なんですよね_アクセント記号一つで.mp3',
}

# 【UATFix3】10:15–10:30 Room1 のしりとり（2026-12-15 22:35 受領）の 3 本（audio_source = 'rerecord_uat3'）
RERECORD3_FILES = {
    'Rin_1015_u408': 'rin-2026-12-15-22-28-soft-じゃあ_しりとりでもしましょうか__りんご_からですよ_.mp3',
    'C_1015_u409': 'Baby-Monkey-2026-12-15-22-30-ゴリラ_-ラッコ_-long-pauseこ_こ_後楽園_-あっ_しまった_.mp3',
    'S_1015_u099': 'Squirrel-2026-12-15-22-31-Cパイセン_岡山愛が強すぎて負けちゃいましたね_もう一回やりましょうか_chuckling.mp3',
}

# 【Collection】会話の列車・船の共通化に合わせた再収録 3 本（2026-12-16 受領。audio_source = 'rerecord_collection'）
RERECORD4_FILES = {
    'Rin_0700_u008': 'rin-2026-12-15-21-32-さて_AIエージェントに今日は何をさせようかしら_excited.mp3',
    'D_1430_u275': 'Foal-2026-12-15-23-53-淑女検定があったら_リンさんにも受けてもらいたいですね_どんな問題が出るんでしょうか_.mp3',
    'M_1330_u357': 'Rabbit-2026-12-15-23-54-Aさんは夜更かしが好きみたいですね_私は朝から体を動かす方が好きです_.mp3',
    'S_2000_u119': 'Squirrel-2026-12-16-00-17-リン師匠に使う英単語なら_デミュアよりインコリッジブルの方がよさそうですね_Mさんにも教えてあげ.mp3',  # 2026-12-16 00:19 追加
}

# 【UATFix4】M 05:30「現存（げんぞん）」の読みを直した再収録 1 本（2026-12-17 受領。audio_source = 'rerecord_uatfix4'。バイト列のままコピー）
RERECORD5_FILES = {
    'M_0530_u341': 'edaadb99-rabbit-0530-0600.mp3',
}

# 【DemureBreaker】Phase 4：リンさん 21:00–22:00「今日のことを一行だけ残して…」の再収録 1 本（2026-12-17 23:43 受領。audio_source = 'rerecord_demure'。バイト列のままコピー）
RERECORD6_FILES = {
    'Rin_2100_u038': 'rin-2026-12-17-23-43.mp3',
}

# 【Final:voice】Phase 6：Cさん 20:30–21:00 Room2「…今度は青色のスムージー…」の差し替え 1 本（2026-12-18 19:57 収録・2026-12-19 受領。audio_source = 'rerecord_final'。
#   バイト列のままコピー（再生成・再エンコード・速度変更なし）。旧音声 C_2030_r079 は manifest とファイルに残す（usages だけ空）
RERECORD7_FILES = {
    'C_2030_u079': 'c-2026-12-18-19-57.mp3',
}

H = lambda h, m=0: h * 60 + m

# 【SyBlue】2026-12-23：Sy 17:00 の「僕は緑にしましょうか」→「青に」の再収録 1 本（audio_source = 'rerecord_syblue'。バイト列のままコピー）
RERECORD8_FILES = {
    'Sy_1700_u322': 'Tiger-2026-12-23-21-28-リンさんは今日_赤と紫の煙が出る料理を食べたそうですね_僕は青にしましょうか_.mp3',
}

# 【PonyWalk】2026-12-24：D 12:15–12:45 の散歩の新しいセリフ 2 本（audio_source = 'rerecord_ponywalk'。バイト列のままコピー）
RERECORD9_FILES = {
    'D_1215_u410': 'Foal-2026-12-24-14-40-最近は英単語検定の勉強で座っている時間が長いので_食後は歩くことにしています_頭だけでなく_体も.mp3',
    'D_1230_u411': 'Foal-2026-12-24-14-41-世界遺産検定のマイスターを目指して勉強しています_歩きながら世界遺産の知識を思い出すのも_いい復.mp3',
}

# 【AromaNight】2026-12-24：M 16:00 の新規 1 本・22:15 の S とリンさんの差し替え 2 本（audio_source = 'rerecord_aroma'。バイト列のままコピー）
RERECORD10_FILES = {
    'M_1600_u412': 'Rabbit-2026-12-24-20-34-Sさんいわく_リンさんはド変態さがゼニス_おしとやかさがネィディア_ですって_どういう意味かしら.mp3',
    'Rin_2215_u040': 'rin-2026-12-24-20-31-目も喉も痛いんですが___って_Sさん_-embarrassed-どうして自分だけガスマスク.mp3',
    'S_2215_u123': 'Squirrel-2026-12-24-20-30-emphasis-夜は冷えますからね_リン師匠が暖かく眠れるように_唐辛子のアロマを焚いてお.mp3',
}

MODIFY = {
    40: {'text': '目も喉も痛いんですが……。って、Sさん！　どうして自分だけガスマスクを着けているんですか！', 'voice': 'Rin_2215_u040', 'voiceSource': 'rerecord_aroma'},  # 【AromaNight】
    123: {'text': '夜は冷えますからね。リン師匠が暖かく眠れるように、唐辛子のアロマを焚いておきました。どうぞ、ぽかぽかの夜をお過ごしください。', 'voice': 'S_2215_u123', 'voiceSource': 'rerecord_aroma'},  # 【AromaNight】
    363: {'start': H(16, 30), 'end': H(16, 45)},  # 【AromaNight】M「夕方も少し走ってきますね。」16:00–16:30 → 16:30–16:45
    364: {'start': H(16, 45)},                    # 【AromaNight】M「Sさんと一緒に運動すると…」16:30–17:00 → 16:45–17:00
    270: {'end': H(12, 15)},    # 【PonyWalk】D「次に受ける資格を調べています…」12:00–12:30 → 12:00–12:15（セリフ・音声・場所はそのまま）
    271: {'start': H(12, 45)},  # 【PonyWalk】D「世界遺産検定の勉強をしてから…」12:30–13:00 → 12:45–13:00（同上）
    322: {'text': 'リンさんは今日、赤と紫の煙が出る料理を食べたそうですね。僕は青にしましょうか。', 'voice': 'Sy_1700_u322', 'voiceSource': 'rerecord_syblue'},  # 【SyBlue】
    38: {'voice': 'Rin_2100_u038', 'voiceSource': 'rerecord_demure'},
    # 【Final:voice】C 20:30「…今度は緑色のスムージー…」→「青色」（変更は「緑色」→「青色」だけ。時刻・場所・列車と船・会話 ID fse.c.037 はそのまま）
    79: {'text': f'{STAR}先生は今度は青色のスムージーをもらうんだって。今日はいっぱい愛情をもらえてよかったね！', 'voice': 'C_2030_u079', 'voiceSource': 'rerecord_final'},
    # 【DemureBreaker】列車だけ：D 09:30–11:00 は Room 3（旧：Dining & Lounge）。Room 3 の A・Sy の二度寝（09:45–10:15）の間も起きている同室の D がいるので
    #   部屋は Lock されず、寝ている 2 匹にプレイヤーが気づける（2026-12-18 00:13 のご指示）。セリフ・音声・時刻・会話 ID はそのまま。船は Dining & Lounge のまま
    265: {'location': 'Room3 (train) / Dining & Lounge (ship)'},  # D 09:30「リンさんが作った学習アプリ…」
    266: {'location': 'Room3 (train) / Dining & Lounge (ship)'},  # D 10:00「情報セキュリティの勉強を始めると…」
    267: {'location': 'Room3 (train) / Dining & Lounge (ship)'},  # D 10:30「SさんとHさんの…統計の問題が作れそうですね。」  # 【DemureBreaker】リンさん 21:00「今日のことを一行だけ残して…」音声だけ差し替え（字幕・時刻・場所・会話 ID fse.rin.040 はそのまま。旧 Rin_2100_r038）
    # ---- 【Collection】列車・船の会話の共通化（会話コレクション：列車だけでも船だけでも全会話を取得できる）----
    #   列車専用の既存音声 3 本を船にも置き（Corridor → 船は Aft）、船だけ延長していた直前の行を列車と同じ終了時刻へ戻す。
    #   'end' を書いた行は v5 の ADJUSTMENTS（船の延長）より優先（tools/build_v5_schedule.py）
    59: {'vehicle': 'train/ship', 'location': 'Corridor (train) / Aft Observation Deck (ship)'},   # C 11:00「ちょっと歩いてこよっと」（船の「甲板」版 row 57 は外す）
    111: {'vehicle': 'train/ship'},                                                                # S 16:00–16:30 Room2「今日はもう十分歩きました」
    110: {'end': H(16)},                                                                           # S 15:30 の散歩（船は 16:30 まで延長していた）
    216: {'vehicle': 'train/ship', 'location': 'Corridor (train) / Aft Observation Deck (ship)', 'start': H(6, 30), 'end': H(6, 45)},  # A「朝は静かでいいわね…」【UATFix4】起床 06:30 → 06:30–06:45（旧：06:00–06:30）
    217: {'start': H(6, 45), 'end': H(7)},  # 【UATFix4】A「朝から元気なSさん…」06:30–07:00 → 06:45–07:00（セリフ・音声・場所はそのまま）
    223: {'end': H(9, 45)},  # 【UATFix4】A「…今から寝るんだけど。」09:30–10:00 → 09:30–09:45（09:45–10:15 は自室で睡眠）
    224: {'start': H(10, 15)},  # 【UATFix4】A「毛布のちょうどいい温度…」10:00–10:30 → 10:15–10:30
    228: {'end': H(12, 15)},  # 【UATFix4】A 櫛 12:00–12:30 → 12:00–12:15
    229: {'start': H(12, 15), 'end': H(12, 30)},  # 【UATFix4】A「飛行機は斜め前から見る787…」12:30–13:00 → 12:15–12:30（既存音声 A_1230_r229 は字幕と同一のセリフ。新しい音声の添付なし）
    # 【UATFix4】A の起床 06:15：会話を消さないよう 30 分の場面を 15 分に（ご指示・リコメンド採用）。旧 05:00 / 05:30 の 2 行は retired にせず時刻を移す
    215: {'start': H(8, 15), 'end': H(8, 30), 'location': 'Room3'},                                # A「ドーミーインの朝風呂…」旧 05:30–06:00（【Collection】旧：'end': H(6)）→ 08:15–08:30（大浴場の話の続き）
    214: {'start': H(6, 15), 'end': H(6, 30), 'location': 'Room3'},                                # A「朝って、どうしてこんなに早く来るのかしら…」旧 05:00–05:30 → 06:15–06:30（起きたばかりの一言）
    220: {'end': H(8, 15)},                                                                        # 【UATFix4】A「大浴場が最上階に…」08:00–08:30 → 08:00–08:15
    350: {'vehicle': 'train/ship', 'location': 'Corridor (train) / Aft Observation Deck (ship)'},  # M 10:00「朝は体を動かしたくなるんです…」
    349: {'end': H(10)},                                                                           # M 09:30 View Room（船は 10:30 まで延長していた）
    340: {'location': 'Room3'}, 341: {'location': 'Room3', 'voice': 'M_0530_u341', 'voiceSource': 'rerecord_uatfix4'}, 342: {'location': 'Room3'}, 343: {'location': 'Room3'},  # M 05:00–07:00（船は Aft）→ 自分の部屋
    88: {'location': 'Corridor (train) / Aft Observation Deck (ship)'},                            # S 05:00「あと何往復しようかな」（船は Room2）→ 船も散歩
    89: {'location': 'Corridor (train) / Aft Observation Deck (ship)'},                            # S 05:30「一日一万歩…」
    # ---- 【Collection】再収録 3 本（時間帯・場所は変えない）----
    8: {'voice': 'Rin_0700_u008', 'voiceSource': 'rerecord_collection'},  # 字幕は master のまま（読みを字幕に合わせた再収録）
    275: {'text': '淑女検定があったら、リンさんにも受けてもらいたいですね。どんな問題が出るんでしょうか。', 'voice': 'D_1430_u275', 'voiceSource': 'rerecord_collection'},
    357: {'text': 'Aさんは夜更かしが好きみたいですね。私は朝から体を動かす方が好きです。', 'voice': 'M_1330_u357', 'voiceSource': 'rerecord_collection'},
    119: {'voice': 'S_2000_u119', 'voiceSource': 'rerecord_collection'},  # S 20:00 の音声だけ差し替え（字幕は master のまま：demure / incorrigible）
    # ---- リンさん ----
    14: {'end': H(10, 15)},  # 【UATFix3】「机の上は触らないで」（既存音声）は 10:00–10:15 だけ。10:15 からは行 408（しりとり）
    3: {'start': H(4, 30), 'end': H(4, 45)},  # 深夜の目覚め（ラウンジ 15 分）0:30 → 4:30（音声はそのまま）
    19: {'text': '何でこの子たちは私に妙なものを食べさせようとするのかしら。。。', 'voice': 'Rin_1230_u019'},
    20: {'end': H(13, 15), 'text': 'さっきの料理は何だったのかしら。工業用品の味がしました。。。', 'voice': 'Rin_1300_u020',
         'note': '【UAT】さっきの料理の感想（13:00–13:15）'},  # 最初の個別 MP3 は 13:15 の音声と同一（sha256 一致）→ 後から正しい音声を受領
    33: {'end': H(19, 15), 'text': 'さっき食べた料理、命の危険を感じました。', 'voice': 'Rin_1900_u033'},
    34: {'start': H(19, 45)},  # 夕景 19:30–20:00 → 19:45–20:00（音声そのまま）
    37: {'text': '待ってください。今度は青色の煙が出るスムージーなんですか！？', 'voice': 'Rin_2030_u037'},
    # ---- Cさん ----
    52: {'location': 'View Room', 'text': 'Mさん、牛窓オリーブ園に行こうよ！', 'voice': 'C_0800_u052'},
    54: {'text': f'Sさんは{STAR}先生を{STAR}って700回呼ぶのが今年の目標だって。自分は800回を目指そうかな。', 'voice': 'C_0900_u054'},
    58: {'location': 'View Room', 'text': 'Hさん、閑谷学校に行ったことある？', 'voice': 'C_1030_u058'},
    56: {'end': H(10, 15)},  # 【UATFix3】「お仕事終わるまで待っててあげるね」（v5 の音声）は 10:00–10:15 だけ（旧：ADJUSTMENTS で 10:30 まで）。10:15 からは行 409
    63: {'end': H(13, 15)},  # 13:00–13:15 Room2（既存のセリフ・音声のまま）
    70: {'location': 'Dining & Lounge'},  # 日生のかきおこ（既存音声のまま。場所だけ View Room → Dining & Lounge）
    # ---- Sさん ----
    99: {'text': 'Cパイセン、岡山愛が強すぎて負けちゃいましたね。もう一回やりましょうか。', 'voice': 'S_1015_u099', 'voiceSource': 'rerecord_uat3',
         'note': '【UAT3】しりとり（Cさんの負け）'},  # 【UATFix3】旧：「Cさん、師匠のお仕事が終わるまで待ちましょう…」S_1015_r099
    107: {'voice': 'S_1400_u107', 'voiceSource': 'rerecord_uat2'},  # 【UATFix2】marche / marché の発音を直した再収録（表示セリフは master のまま）
    104: {'text': 'お残しはダメでちゅよ〜', 'voice': 'S_1230_u104'},
    108: {'text': f'リン師匠の🥹✨付きのポスト、初めて見た方はお淑やかな人だと思うかもしれませんね。でも中身は{STAR}なんです。', 'voice': 'S_1430_u108'},
    121: {'text': 'Cさん、北木石は何キロあるんですか？ リン師匠のお家まで運んだら、いい運動になりそうですね。', 'voice': 'S_2100_u121'},
    # ---- Hさん ----
    133: {'text': '「一品」を「ひとしな」と呼ぶか「いっぽん」と呼ぶかで、歴史好きの本気度が分かりますね。', 'voice': 'H_0630_u133'},
    141: {'text': '閑谷学校はまだなので行きたいですね〜', 'voice': 'H_1030_u141'},
    162: {'text': 'リン先生、こちらはSyさん特製のスムージーです。', 'voice': 'H_2030_u162'},
    # ---- Yさん ----
    184: {'text': 'CさんとSさんに愛されているリンさん😂', 'voice': 'Y_1200_u184'},
    186: {'end': H(13, 15), 'text': 'CさんとSさんの愛情料理を食らってリンさん疲れてそう', 'voice': 'Y_1300_u186'},
    199: {'text': 'Hさんに愛情料理を食らった後かな。', 'voice': 'Y_1900_u199'},
    210: {'text': 'おやすみなさい。明日も楽しい一日になりますように。', 'voice': 'Y_2345_u210'},
    # ---- Aさん ----
    249: {'text': 'この時間になると夜鳴きそばが恋しくなるわ。この乗り物にも一杯くらい出てこないかしら。', 'voice': 'A_2200_u249'},
    # ---- Syさん ----
    # 【UATFix3】散歩と関係のないセリフの時間は Dining & Lounge で過ごす（セリフ・音声・時刻は変えない。旧：列車 Corridor・船 Aft Observation Deck）
    304: {'location': 'Dining & Lounge'},  # 3:30–4:00 Wordle
    334: {'location': 'Dining & Lounge'},  # 22:30–23:00 Wordle の連続正解記録
    335: {'location': 'Dining & Lounge'},  # 23:00–23:30 沖縄のコンビニ
    336: {'location': 'Dining & Lounge'},  # 23:30–24:00 明日の Wordle
    321: {'text': '牡蠣が入ったお好み焼きですか。作ってみたいですね。', 'voice': 'Sy_1630_u321'},
    330: {'text': 'リンさん、HさんとDさんにも協力してもらいました。青の煙が出る特製スムージーです。飲んだ感想も聞かせてくださいね。', 'voice': 'Sy_2030_u330'},
    # ---- Mさん ----
    346: {'text': 'Cさんの岡山ツアー、楽しみです〜', 'voice': 'M_0800_u346'},
    362: {'start': H(14, 0), 'end': H(14, 30)},  # 運動 15:30–16:00 → 14:00–14:30（既存のセリフ・音声・場所のまま）
    369: {'start': H(19, 45), 'end': H(20, 0)},  # お城（既存音声）19:00–19:30 → 19:45–20:00
    370: {'start': H(20, 0), 'end': H(21, 0), 'text': 'またリンさんが大変な目に遭っている気がします。', 'voice': 'M_2000_u370'},
    375: {'text': 'Cさんから、お淑やかさはannihilateしろって教えてもらったわ。どういう意味かしら。', 'voice': 'M_2200_u375'},
}

# 【Scouter】2026-12-29：既存の 30 分の会話を前半 15 分に短縮（音声・字幕・会話 ID はそのまま。後半は ADD 413〜417）
for _row, _end in ((54, H(9, 15)), (96, H(9, 15)), (13, H(9, 45)), (55, H(9, 45)), (97, H(9, 45))):
    MODIFY[_row] = {**MODIFY.get(_row, {}), 'end': _end}

# 【Nap】2026-12-30：13:30–15:00 の C・S・H・D に昼寝（REST）を入れる。既存の 30 分の会話 12 本を 15 分にして時刻を移す（音声・字幕・会話 ID・場所はそのまま）
for _row, _start, _end in (
        (64, H(13, 30), H(13, 45)), (65, H(13, 45), H(14, 0)), (66, H(14, 0), H(14, 15)),        # C 路面電車・桃太郎・大手まんぢゅう
        (106, H(14, 15), H(14, 30)), (107, H(14, 30), H(14, 45)), (108, H(14, 45), H(15, 0)),    # S 大英博物館・marche・ポスト
        (147, H(13, 30), H(13, 45)), (148, H(13, 45), H(14, 0)), (149, H(14, 0), H(14, 15)),     # H 枕草子・藩・史跡の説明板
        (274, H(13, 30), H(13, 45)), (273, H(14, 30), H(14, 45)), (275, H(14, 45), H(15, 0))):   # D A さんはもう起きたかな・勉強時間・淑女検定
    MODIFY[_row] = {**MODIFY.get(_row, {}), 'start': _start, 'end': _end}

# 【Banter】2026-12-30：キャラクター同士の掛け合い。既存の 30 分の会話 16 本を前半 15 分に短縮（音声・字幕・会話 ID・場所はそのまま。後半は ADD 422〜437）
for _rows, _end in (
        ((261, 219), H(7, 45)), ((137, 347), H(8, 45)), ((138, 348), H(9, 15)), ((139, 349), H(9, 45)),
        ((269, 353), H(11, 45)), ((277, 192), H(15, 45)), ((278, 69), H(16, 15)), ((281, 114), H(17, 45))):
    for _row in _rows:
        MODIFY[_row] = {**MODIFY.get(_row, {}), 'end': _end}

# 【Dormy3】2027-01-01：A のドーミーインの新しい会話 3 本（通常会話 409 件）。既存の 30 分の会話 3 本を前半 15 分に短縮（後半は ADD 452〜454。451 は音声名で使用済み）
for _row, _end in ((231, H(13, 45)), (246, H(20, 45)), (249, H(22, 15))):
    MODIFY[_row] = {**MODIFY.get(_row, {}), 'end': _end}

# 【Swap4】2026-12-31：A の 3 本・Y の 1 本の字幕と音声を差し替え（会話 ID・時間・場所は変えない。旧音声のファイルは残す）
#   Y の新しい音声は u199 が使用済みのため u451（行番号ではなく、使っていない番号）
#   prevVoice … 前回の再収録の音声（master の音声ではないもの）からの差し替え。会話 ID を引き継ぐため superseded_by を付ける
for _row, _m in {
    232: {'text': '網走いんこは秀逸ね。まさか刑務所に収監されているなんて。あのセンス、大好きだわ。', 'voice': 'A_1400_u232'},
    241: {'text': '私がドーミーインにいたらサウナの時間ね。あの謎柱が恋しいわ。', 'voice': 'A_1800_u241'},
    242: {'text': 'ドーミーいんこはちょっと抜けているところが愛嬌なのよね。ドミドミちゃんはキャピキャピしているところが可愛いの。どっちも捨てがたいわ。', 'voice': 'A_1830_u242'},
    199: {'text': 'リンさん。Hさんに愛情料理を食らった後かな。', 'voice': 'Y_1900_u451', 'prevVoice': 'Y_1900_u199'},
}.items():
    MODIFY[_row] = {**MODIFY.get(_row, {}), **_m, 'voiceSource': 'rerecord_swap4'}

# 【Lunch】2026-12-30：12:00–13:00 の昼食イベント「世界の食文化体験」（新しい会話 6 本。通常会話 406 件）。既存の 30 分の会話 6 本を前半 15 分に短縮（後半は ADD 445〜450）
for _rows, _end in (((18, 61, 103), H(12, 15)), ((19, 62, 104), H(12, 45))):
    for _row in _rows:
        MODIFY[_row] = {**MODIFY.get(_row, {}), 'end': _end}

# 【Talk400】2026-12-30：Sy・A・Y の新しい会話 7 本（通常会話 400 件）。既存の 30 分の会話 7 本を前半 15 分に短縮（後半は ADD 438〜444）
for _rows, _end in (((314,), H(13, 45)), ((199, 243), H(19, 15)), ((200, 328), H(19, 45)), ((247, 331), H(21, 15))):
    for _row in _rows:
        MODIFY[_row] = {**MODIFY.get(_row, {}), 'end': _end}

REMOVE = {
    57: '【Collection】C の船の「ちょっと甲板を歩こうっと」（02_monkey_normal_09）。列車の版 row 59 を船でも使う（会話の共通化）',
    358: 'M 14:00–14:30 七尾城（運動を 14:00 へ移すため削除。ご指示）',
    371: 'M 20:00–20:30 松本城（20:00–21:00 を再収録の 1 行に統合。ご指示の時間割）',
    372: 'M 20:30–21:00 Dさんの資格試験（同上）',
}

# location：master と同じ書式（'A (train) / B (ship)' 可）
ADD = [
    {'row': 401, 'id': 'rin', 'start': H(0), 'end': H(1), 'location': 'Room1', 'text': 'このAnkiデッキが終わるまでは寝れません。。。でも、眠くなってきました。',
     'note': '【UAT】就寝前のAnki（1:00 から睡眠）', 'voice': 'Rin_0000_u401'},
    {'row': 402, 'id': 'rin', 'start': H(13, 15), 'end': H(13, 30), 'location': 'Room1', 'text': '勝手にパソコンをいじらないで、Cさん！',
     'note': '【UAT・新規イベント】Cさんがリンさんの PC を触る（リンさんはベッドへ）', 'voice': 'Rin_1315_u402'},
    # 【UATFix3】10:15–10:30 Room1：3 人でしりとり（リンさんはベッド・C は窓側に立つ・S はいつもの訪問の位置）
    {'row': 408, 'id': 'rin', 'start': H(10, 15), 'end': H(10, 30), 'location': 'Room1', 'text': 'じゃあ、しりとりでもしましょうか。「りんご」からですよ。',
     'note': '【UAT3】しりとり（ベッドに座る）', 'voice': 'Rin_1015_u408', 'voiceSource': 'rerecord_uat3'},
    {'row': 409, 'id': 'monkey', 'start': H(10, 15), 'end': H(10, 30), 'location': 'Room1', 'text': 'ゴリラ！ ラッコ！ こ、こ、後楽園！ あっ、しまった！',
     'note': '【UAT3】しりとり（窓側に立つ）', 'voice': 'C_1015_u409', 'voiceSource': 'rerecord_uat3'},
    {'row': 403, 'id': 'rin', 'start': H(19, 15), 'end': H(19, 45), 'location': 'View Room', 'text': 'Demureをdemur？ 私はお淑やかでいたいのに。',
     'note': '【UAT】Mさんと demure の話', 'voice': 'Rin_1915_u403'},
    # 【UATFix2】専用のセリフ・再収録の音声（旧：'voiceRow': 63 = 13:00–13:15 の既存のセリフ・音声を流用）
    {'row': 404, 'id': 'monkey', 'start': H(13, 15), 'end': H(13, 30), 'location': 'Room1', 'text': f'{STAR}先生、このパソコンで岡山ツアーの予約サイト作っていい？',
     'note': '【UAT・新規イベント】リンさんの PC を触る', 'voice': 'C_1315_u404', 'voiceSource': 'rerecord_uat2'},
    {'row': 405, 'id': 'dog', 'start': H(13, 15), 'end': H(13, 30), 'location': 'Room2 (train) / Room3 (ship)',
     'text': 'あ、小腹がすく時間に「わんにゃんうさカレー」のカレー、リンさんに食べさせようかな。', 'note': '【UAT】カレーの計画', 'voice': 'Y_1315_u405'},
    {'row': 406, 'id': 'rabbit', 'start': H(19, 0), 'end': H(19, 15), 'location': 'View Room', 'text': '愛されているリンさん😂',
     'note': '【UAT】リンさんの様子', 'voice': 'M_1900_u406'},
    {'row': 407, 'id': 'rabbit', 'start': H(19, 15), 'end': H(19, 45), 'location': 'View Room',
     'text': 'CさんとSさんが「リンさんのdemureにdemurする」って言ってましたよ。', 'note': '【UAT】リンさんに demure の話', 'voice': 'M_1915_u407'},
    # 【PonyWalk】2026-12-24 のご指示：D が食後に歩く（列車 Corridor・船 Aft Observation Deck）
    {'row': 410, 'id': 'pony', 'start': H(12, 15), 'end': H(12, 30), 'location': 'Corridor (train) / Aft Observation Deck (ship)',
     'text': '最近は英単語検定の勉強で座っている時間が長いので、食後は歩くことにしています。頭だけでなく、体も鍛えないといけませんね。',
     'note': '【PonyWalk】食後の散歩', 'voice': 'D_1215_u410', 'voiceSource': 'rerecord_ponywalk'},
    {'row': 411, 'id': 'pony', 'start': H(12, 30), 'end': H(12, 45), 'location': 'Corridor (train) / Aft Observation Deck (ship)',
     'text': '世界遺産検定のマイスターを目指して勉強しています。歩きながら世界遺産の知識を思い出すのも、いい復習になりますよ。',
     'note': '【PonyWalk】食後の散歩', 'voice': 'D_1230_u411', 'voiceSource': 'rerecord_ponywalk'},
    # 【AromaNight】2026-12-24：M 16:00–16:30 は自分の部屋（Room3）
    {'row': 412, 'id': 'rabbit', 'start': H(16, 0), 'end': H(16, 30), 'location': 'Room3',
     'text': f'Sさんいわく、リンさんは{STAR}さがzenithでお淑やかさがnadirですって。どういう意味かしら。',
     'note': '【AromaNight】夕方の運動の前に部屋で', 'voice': 'M_1600_u412', 'voiceSource': 'rerecord_aroma'},
    # 【Scouter】2026-12-29：09:15 の Room2 の相談と 09:45 の測定器の会話
    {'row': 413, 'id': 'monkey', 'start': H(9, 15), 'end': H(9, 30), 'location': 'Room2',
     'text': f'Sさん、そろそろ{STAR}先生のお部屋に遊びに行かない？ 朝からお勉強ばかりしているといけないからね！',
     'note': '【Scouter】リンさんのお部屋へ行く相談', 'voice': 'C_0915_u413', 'voiceSource': 'rerecord_scouter'},
    {'row': 414, 'id': 'squirrel', 'start': H(9, 15), 'end': H(9, 30), 'location': 'Room2',
     'text': 'いいですね、Cパイセン。リン師匠にはお勉強以外にも、私たちとの大切な時間を過ごしていただかなくては。',
     'note': '【Scouter】リンさんのお部屋へ行く相談', 'voice': 'S_0915_u414', 'voiceSource': 'rerecord_scouter'},
    {'row': 415, 'id': 'monkey', 'start': H(9, 45), 'end': H(10, 0), 'location': 'Room1',
     'text': f'{STAR}先生の{STAR}力は……53万！？ すごい！ さすが先生だね！',
     'note': '【Scouter】測定器でリンさんを測る', 'voice': 'C_0945_u415', 'voiceSource': 'rerecord_scouter'},
    {'row': 416, 'id': 'squirrel', 'start': H(9, 45), 'end': H(10, 0), 'location': 'Room1',
     'text': f'リン師匠のお淑やかさは……100、70、40……あら、どんどん下がっていますね。師匠、この際、お淑やか路線はやめて、{STAR}路線はどうでしょうか？',
     'note': '【Scouter】測定器でリンさんを測る', 'voice': 'S_0945_u416', 'voiceSource': 'rerecord_scouter'},
    {'row': 417, 'id': 'rin', 'start': H(9, 45), 'end': H(10, 0), 'location': 'Room1',
     'text': 'ちょっと！ 二人とも勝手に測るのをやめてください！ そもそも何なんですか、その測定器は！',
     'note': '【Scouter】測定される', 'voice': 'Rin_0945_u417', 'voiceSource': 'rerecord_scouter'},
    # 【Nap】2026-12-30：昼寝の前の一言
    {'row': 418, 'id': 'monkey', 'start': H(14, 15), 'end': H(14, 30), 'location': 'Room2',
     'text': f'バナナも食べたし、ちょっとお昼寝するね。夢の中でも{STAR}先生に会えるかなぁ。',
     'note': '【Nap】お昼寝の前', 'voice': 'C_1415_u418', 'voiceSource': 'rerecord_nap'},
    {'row': 419, 'id': 'squirrel', 'start': H(13, 30), 'end': H(13, 45), 'location': 'Room2',
     'text': '少しお昼寝しますね。午後もリン師匠のお淑やかさを削るために、体力を温存しておかないと。',
     'note': '【Nap】お昼寝の前', 'voice': 'S_1330_u419', 'voiceSource': 'rerecord_nap'},
    {'row': 420, 'id': 'duck', 'start': H(14, 15), 'end': H(14, 30), 'location': 'Room2 (train) / Room4 (ship)',
     'text': '春眠暁を覚えず、といいますが、季節を問わず食後は眠くなりますね。日本史の勉強は午睡の後にしましょう。',
     'note': '【Nap】お昼寝の前', 'voice': 'H_1415_u420', 'voiceSource': 'rerecord_nap'},
    {'row': 421, 'id': 'pony', 'start': H(13, 45), 'end': H(14, 0), 'location': 'Room3 (train) / Room4 (ship)',
     'text': 'ふぁ〜、お昼ごはんを食べたら眠くなってきました。世界遺産検定の勉強は起きてからにしましょう。では、おやすみなさい。',
     'note': '【Nap】お昼寝の前', 'voice': 'D_1345_u421', 'voiceSource': 'rerecord_nap'},
    # 【Banter】2026-12-30：同じ場所の 2 人の掛け合い（後半 15 分）
    {'row': 422, 'id': 'pony', 'start': H(7, 45), 'end': H(8, 0), 'location': 'Dining & Lounge',
     'text': 'Aさん、試験の前日はドーミーインに泊まるのもいいですね。大浴場でリラックスして、翌朝は万全の状態で受験できそうです。',
     'note': '【Banter】試験前日のドーミーイン', 'voice': 'D_0745_u422', 'voiceSource': 'rerecord_banter'},
    {'row': 423, 'id': 'cat', 'start': H(7, 45), 'end': H(8, 0), 'location': 'Dining & Lounge',
     'text': 'いいわね。でも朝食ブッフェをゆっくり楽しめないなら、私だったら試験の日程を変えるわ。',
     'note': '【Banter】試験前日のドーミーイン', 'voice': 'A_0745_u423', 'voiceSource': 'rerecord_banter'},
    {'row': 424, 'id': 'duck', 'start': H(8, 45), 'end': H(9, 0), 'location': 'View Room',
     'text': 'Mさん、熊本城の武者返しって、石垣を登ろうとする敵を防ぐための工夫なんですよ。ウサギの跳躍力なら攻略できそうですか？',
     'note': '【Banter】熊本城の武者返し', 'voice': 'H_0845_u424', 'voiceSource': 'rerecord_banter'},
    {'row': 425, 'id': 'rabbit', 'start': H(8, 45), 'end': H(9, 0), 'location': 'View Room',
     'text': 'いくら私でもあれは無理ですよ。加藤清正公もまさかウサギに攻略されることまでは想定していなかったでしょうけど。',
     'note': '【Banter】熊本城の武者返し', 'voice': 'M_0845_u425', 'voiceSource': 'rerecord_banter'},
    {'row': 426, 'id': 'rabbit', 'start': H(9, 15), 'end': H(9, 30), 'location': 'View Room',
     'text': 'Hさん、もし安土城の天主を完全に復元できるとしたら、見に行きたいですか？',
     'note': '【Banter】安土城の天主', 'voice': 'M_0915_u426', 'voiceSource': 'rerecord_banter'},
    {'row': 427, 'id': 'duck', 'start': H(9, 15), 'end': H(9, 30), 'location': 'View Room',
     'text': '見たいですねえ。ただ、どの史料に基づいて復元したのかが気になって、天主に入る前に一日が終わりそうです。',
     'note': '【Banter】安土城の天主', 'voice': 'H_0915_u427', 'voiceSource': 'rerecord_banter'},
    {'row': 428, 'id': 'duck', 'start': H(9, 45), 'end': H(10, 0), 'location': 'View Room',
     'text': 'Mさん、今度一緒に山城巡りをしませんか？ 朝から夕方まで、じっくり調査したいんですよ。',
     'note': '【Banter】山城巡り', 'voice': 'H_0945_u428', 'voiceSource': 'rerecord_banter'},
    {'row': 429, 'id': 'rabbit', 'start': H(9, 45), 'end': H(10, 0), 'location': 'View Room',
     'text': 'いいですね！ でもHさん、前に一緒にお城へ行ったとき、最初の説明板だけで20分も立ち止まっていましたよね。あのペースで山頂まで着くかしら。',
     'note': '【Banter】山城巡り', 'voice': 'M_0945_u429', 'voiceSource': 'rerecord_banter'},
    {'row': 430, 'id': 'rabbit', 'start': H(11, 45), 'end': H(12, 0), 'location': 'Dining & Lounge',
     'text': 'Dさん、incorrigibleってどういう意味かしら。Cさんがリンさんにぴったりの英単語だって教えてくれたの。',
     'note': '【Banter】incorrigible', 'voice': 'M_1145_u430', 'voiceSource': 'rerecord_banter'},
    {'row': 431, 'id': 'pony', 'start': H(11, 45), 'end': H(12, 0), 'location': 'Dining & Lounge',
     'text': '「矯正できない」とか「根っからの」という意味ですね。なるほど、リンさんのお淑やかさを取り戻すのは、もう難しいということでしょうか。',
     'note': '【Banter】incorrigible', 'voice': 'D_1145_u431', 'voiceSource': 'rerecord_banter'},
    {'row': 432, 'id': 'pony', 'start': H(15, 45), 'end': H(16, 0), 'location': 'View Room',
     'text': 'Yさん、合格証書の名前を毛筆で書いてもらえませんか？ 自分の名前が立派に書かれていると、勉強の励みになりますから。',
     'note': '【Banter】合格証書の毛筆', 'voice': 'D_1545_u432', 'voiceSource': 'rerecord_banter'},
    {'row': 433, 'id': 'dog', 'start': H(15, 45), 'end': H(16, 0), 'location': 'View Room',
     'text': 'もちろんです。リンさんの合格証書にも「弩変態」と書き添えておきましょうか。',
     'note': '【Banter】合格証書の毛筆', 'voice': 'Y_1545_u433', 'voiceSource': 'rerecord_banter'},
    {'row': 434, 'id': 'monkey', 'start': H(16, 15), 'end': H(16, 30), 'location': 'View Room',
     'text': f'Dさん、岡山の後楽園みたいな広いお庭があるお家を{STAR}先生に買ってあげたいな。Dさん、宅建持ってるから探せるよね？',
     'note': '【Banter】後楽園のようなお庭', 'voice': 'C_1615_u434', 'voiceSource': 'rerecord_banter'},
    {'row': 435, 'id': 'pony', 'start': H(16, 15), 'end': H(16, 30), 'location': 'View Room',
     'text': 'Cさん、宅建を持っていても購入資金までは用意できませんよ。まずはリンさんの予算を確認しましょう。',
     'note': '【Banter】後楽園のようなお庭', 'voice': 'D_1615_u435', 'voiceSource': 'rerecord_banter'},
    {'row': 436, 'id': 'pony', 'start': H(17, 45), 'end': H(18, 0), 'location': 'Dining & Lounge',
     'text': 'Sさん、フランス語検定の勉強は順調ですか？ 私も英単語検定の勉強をしているので、お互いに語彙力を鍛えたいですね。',
     'note': '【Banter】フランス語検定と英単語検定', 'voice': 'D_1745_u436', 'voiceSource': 'rerecord_banter'},
    {'row': 437, 'id': 'squirrel', 'start': H(17, 45), 'end': H(18, 0), 'location': 'Dining & Lounge',
     'text': '順調ですよ。最近はリン師匠のお淑やかさを否定する表現をフランス語でも覚えています。英語だけではもったいないですからね。',
     'note': '【Banter】フランス語検定と英単語検定', 'voice': 'S_1745_u437', 'voiceSource': 'rerecord_banter'},
    # 【Talk400】2026-12-30：Sy・A・Y の新しい会話（後半 15 分）。備考の「昼食・夕食」は料理の表示に使う（前半の会話と同じ料理を続ける）
    {'row': 438, 'id': 'tiger', 'start': H(13, 45), 'end': H(14, 0), 'location': 'Dining & Lounge',
     'text': 'ハワイでアサイーボウルを食べると、自分でも作ってみたくなるんですよね。今度リンさんにも特製のアサイーボウルを作ってあげましょう。何色の煙にしようかな。',
     'note': '【Talk400】昼食・ハワイのアサイーボウル', 'voice': 'Sy_1345_u438', 'voiceSource': 'rerecord_talk400'},
    {'row': 439, 'id': 'dog', 'start': H(19, 15), 'end': H(19, 30), 'location': 'Dining & Lounge',
     'text': 'Aさん、今度ドーミーインに泊まるとき、私も連れていってください。湯上がりに筆を持つのも風情がありそうです。',
     'note': '【Talk400】夕食・ドーミーインと書道', 'voice': 'Y_1915_u439', 'voiceSource': 'rerecord_talk400'},
    {'row': 440, 'id': 'cat', 'start': H(19, 15), 'end': H(19, 30), 'location': 'Dining & Lounge',
     'text': 'いいわよ。でも夜鳴きそばの提供時間になったら、書道は中断してもらうわね。',
     'note': '【Talk400】夕食・ドーミーインと書道', 'voice': 'A_1915_u440', 'voiceSource': 'rerecord_talk400'},
    {'row': 441, 'id': 'dog', 'start': H(19, 45), 'end': H(20, 0), 'location': 'Dining & Lounge',
     'text': 'Syさん、リン師匠にお出しする料理のお品書きを毛筆で書きましょうか？ 立派なお品書きがあれば、高級料亭みたいになりますよ。',
     'note': '【Talk400】夕食・毛筆のお品書き', 'voice': 'Y_1945_u441', 'voiceSource': 'rerecord_talk400'},
    {'row': 442, 'id': 'tiger', 'start': H(19, 45), 'end': H(20, 0), 'location': 'Dining & Lounge',
     'text': 'いいですね。料理の名前だけ書いてください。煙の色と原材料は、リンさんのお楽しみということで。',
     'note': '【Talk400】片付け・毛筆のお品書き', 'voice': 'Sy_1945_u442', 'voiceSource': 'rerecord_talk400'},
    {'row': 443, 'id': 'cat', 'start': H(21, 15), 'end': H(21, 30), 'location': 'View Room',
     'text': 'Syさん、ハワイに行くときは何の機材に乗るかも確認しているの？ 私は787だと、それだけで旅行が楽しみになるわ。',
     'note': '【Talk400】ハワイ行きの機材', 'voice': 'A_2115_u443', 'voiceSource': 'rerecord_talk400'},
    {'row': 444, 'id': 'tiger', 'start': H(21, 15), 'end': H(21, 30), 'location': 'View Room',
     'text': '僕は機材より機内食のメニューを確認しちゃいますね。ハワイに着いてから何を食べるかも、出発前から考えていますよ。',
     'note': '【Talk400】機内食', 'voice': 'Sy_2115_u444', 'voiceSource': 'rerecord_talk400'},
    # 【Lunch】2026-12-30：昼食イベントの新しい会話（後半 15 分）。備考は料理の表示に使う（リンさんの赤い煙の料理・C と S の昼食を続ける）
    {'row': 445, 'id': 'rin', 'start': H(12, 15), 'end': H(12, 30), 'location': 'Dining & Lounge',
     'text': 'ちょっと！ これ、サソリじゃないですか！ どこから調達したんですか！？',
     'note': '【Lunch】赤い煙が出る怪しい料理とサソリの串揚げをすすめられながら昼食', 'voice': 'Rin_1215_u445', 'voiceSource': 'rerecord_lunch'},
    {'row': 446, 'id': 'monkey', 'start': H(12, 15), 'end': H(12, 30), 'location': 'Dining & Lounge',
     'text': '⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️先生！サソリの串揚げだよ。中国の食材屋さんから取り寄せたんだよ！ 先生のために5匹も用意したよ！',
     'note': '【Lunch】リンさんにサソリの串揚げをすすめながら昼食', 'voice': 'C_1215_u446', 'voiceSource': 'rerecord_lunch'},
    {'row': 447, 'id': 'squirrel', 'start': H(12, 15), 'end': H(12, 30), 'location': 'Dining & Lounge',
     'text': 'リン師匠、中国ではサソリは生薬としても使われているそうですよ。今日は中国の食文化についてもお勉強しましょう。',
     'note': '【Lunch】リンさんにサソリの串揚げをすすめながら昼食', 'voice': 'S_1215_u447', 'voiceSource': 'rerecord_lunch'},
    {'row': 448, 'id': 'rin', 'start': H(12, 45), 'end': H(13, 0), 'location': 'Dining & Lounge',
     'text': '今度はタランチュラですか！？ いったいどこの国から取り寄せているんですか！',
     'note': '【Lunch】赤い煙が出る怪しい料理とタランチュラの唐揚げをすすめられながら昼食', 'voice': 'Rin_1245_u448', 'voiceSource': 'rerecord_lunch'},
    {'row': 449, 'id': 'monkey', 'start': H(12, 45), 'end': H(13, 0), 'location': 'Dining & Lounge',
     'text': '⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️先生！カンボジア産のタランチュラの唐揚げだよ！先生は旅行好きだから、世界のお料理を楽しんでほしいんだ！',
     'note': '【Lunch】リンさんにタランチュラの唐揚げをすすめながら昼食', 'voice': 'C_1245_u449', 'voiceSource': 'rerecord_lunch'},
    {'row': 450, 'id': 'squirrel', 'start': H(12, 45), 'end': H(13, 0), 'location': 'Dining & Lounge',
     'text': 'リン師匠、カンボジアのスクンという町で有名なタランチュラの唐揚げです。感謝して召し上がってくださいね。',
     'note': '【Lunch】リンさんにタランチュラの唐揚げをすすめながら昼食', 'voice': 'S_1245_u450', 'voiceSource': 'rerecord_lunch'},
    # 【Dormy3】2027-01-01：A の新しい会話（後半 15 分）。備考の「昼食」は料理の表示に使う（前半の会話と同じ料理を続ける）
    {'row': 452, 'id': 'cat', 'start': H(13, 45), 'end': H(14, 0), 'location': 'Dining & Lounge',
     'text': '私の中でドーミーのツートップは野乃京都七条と川崎ね。あの2棟はホテルに泊まること自体が旅の目的になるわね。',
     'note': '【Dormy3】昼食・ドーミーインのツートップ', 'voice': 'A_1345_u452', 'voiceSource': 'rerecord_dormy3'},
    {'row': 453, 'id': 'cat', 'start': H(20, 45), 'end': H(21, 0), 'location': 'View Room',
     'text': 'ドーミー高松中央公園前の大浴場は庵治石を使っているのよ。石組みまで鑑賞したくなるわね。',
     'note': '【Dormy3】夜景・大浴場の庵治石', 'voice': 'A_2045_u453', 'voiceSource': 'rerecord_dormy3'},
    {'row': 454, 'id': 'cat', 'start': H(22, 15), 'end': H(22, 30), 'location': 'Room3',
     'text': '豊橋ドーミーの夜鳴きそばの生麺は山本製粉なのよ。「ご麺なさい」と同じメーカーなの。',
     'note': '【Dormy3】夜鳴きそばの生麺', 'voice': 'A_2215_u454', 'voiceSource': 'rerecord_dormy3'},
]

# セリフの無い休憩（自分の部屋・sleeping）。運動を 14:00 へ移して空いた M 15:30–16:00
REST = [
    # 【Nap】2026-12-30：お昼寝（どの部屋も起きている住人がいるので Lock しない）
    {'id': 'monkey', 'start': H(14, 30), 'end': H(15, 0), 'note': '睡眠【Nap】お昼寝'},
    {'id': 'squirrel', 'start': H(13, 45), 'end': H(14, 15), 'note': '睡眠【Nap】お昼寝'},
    {'id': 'duck', 'start': H(14, 30), 'end': H(15, 0), 'note': '睡眠【Nap】お昼寝'},
    {'id': 'pony', 'start': H(14, 0), 'end': H(14, 30), 'note': '睡眠【Nap】お昼寝'},
    {'id': 'rabbit', 'start': H(15, 30), 'end': H(16, 0), 'note': '昼寝（休憩）【UAT】運動を 14:00 へ移した後の待機'},
    # 【UATFix4】A の睡眠（自分の部屋。既存の睡眠ポーズ・Dynamic Lock は既存のルールで再計算）
    {'id': 'cat', 'start': H(5, 0), 'end': H(6, 15), 'note': '睡眠【UATFix4】起床 06:15'},
    {'id': 'cat', 'start': H(9, 45), 'end': H(10, 15), 'note': '睡眠【UATFix4】二度寝'},
    {'id': 'cat', 'start': H(12, 30), 'end': H(13, 0), 'note': '睡眠【UATFix4】昼寝'},
]
