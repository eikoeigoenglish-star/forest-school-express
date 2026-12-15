#!/usr/bin/env python3
"""【FullVoiceV5】音声の対応付け監査表（378 行）を作る：docs/voice/fullvoicev5_voice_audit.csv
  master の各行 → 採用した音声（voiceId・ファイル・出典・sha256）・車両ごとの区間（schedule の state）・照合の結果
"""
import csv, json, os, hashlib, re, unicodedata
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
M = list(csv.DictReader(open(os.path.join(ROOT, 'data/voice_v5/fse_fish_audio_master.csv'), encoding='utf-8-sig')))
A = {int(r['row_id']): r for r in csv.DictReader(open(os.path.join(ROOT, 'data/voice_v5/recording_audit.csv'), encoding='utf-8-sig'))}
MAN = {int(r['row_id']): r for r in csv.DictReader(open(os.path.join(ROOT, 'data/voice_v5/manual_recording_manifest.csv'), encoding='utf-8-sig'))}
ROWS = json.load(open(os.path.join(ROOT, 'data/voice_v5/schedule_rows.json'), encoding='utf-8'))
man = json.load(open(os.path.join(ROOT, 'audio/voice_manifest.json'), encoding='utf-8'))
by_row = {v['master_row']: k for k, v in man.items() if v.get('master_row')}
special = {('PRELAUNCH' if 'PRELAUNCH' in r['source_ref'] else 'NEW_YEAR', r['character_id']): i + 1 for i, r in enumerate(M) if not r['scene_type'].startswith('通常')}
FN = {'rin': 'rin', 'monkey': 'monkey', 'squirrel': 'squirrel', 'duck': 'duck', 'dog': 'dog', 'cat': 'cat', 'pony': 'foal', 'tiger': 'tiger', 'rabbit': 'rabbit'}
NUM = {'rin': '01', 'monkey': '02', 'squirrel': '03', 'duck': '04', 'dog': '05', 'cat': '06', 'pony': '07', 'tiger': '08', 'rabbit': '09'}
def norm(s): return re.sub(r'\s', '', unicodedata.normalize('NFKC', s or ''))
def hm(m): return f'{m // 60:02d}:{m % 60:02d}'
NOTES = {
    8: '表示テキスト（master）「さて、AIエージェントに…」と既存音声の読み「さて、エージェントのAIに…」が異なる。既存音声のため差し替えていない（要 UAT）',
    42: 'master のセリフ「Ankiです。」は既存音声と一致（旧アプリの表示「Ankiですね。」から master に合わせて更新）',
    57: '船専用の既存音声。master は 10:00–10:30 だが同時刻の Room1 訪問（row 56）と重なるため、列車 row 59 の船版として 11:00–11:30 Aft Observation Deck に配置（判断）',
    56: 'master は 10:00–10:15。列車は 10:15–10:30 に行が無く、訪問（9:30–10:30）が続くため 10:30 まで延長（判断）',
    134: 'master のセリフ（冒頭の「⭐弩⭕⭕⭐」なし）は既存音声と一致（旧アプリの表示から master に合わせて更新）',
    161: 'master のセリフ「歩いています」は既存音声と一致（旧アプリの表示「歩いてきます」から更新）',
    318: 'master 15:30–16:00 が row 319（15:45–16:00）と重なるため 15:30–15:45 に（判断）',
    110: '船だけ 16:00–16:30 に master の行が無い（row 111 は列車専用）→ 船は直前の行を 16:30 まで延長（判断）',
    215: '船だけ 6:00–6:30 に master の行が無い（row 216 は列車専用）→ 船は直前の行を 6:30 まで延長（判断）',
    349: '船だけ 10:00–10:30 に master の行が無い（row 350 は列車専用）→ 船は直前の行を 10:30 まで延長（判断）',
    115: 'master の preserved_existing は YES だが、台帳（recording_audit）は新規収録 S_1800_r115（本人が未収録と確定）。台帳どおり新規音声を採用',
    125: 'master の preserved_existing は空欄だが、台帳は既存収録済み（既存音声保持・生成不要）。既存 03_squirrel_normal_10 を採用',
    123: '手動収録時にセリフを変更（「淑やか」→「⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️」）。手動収録 ZIP の更新済み台帳を優先',
    163: 'master のセリフは「散歩から戻りました」（旧 TSV の船の誤字「散散歩」は master 側で解消）',
}
out = []
for i, r in enumerate(M, 1):
    a = A[i]
    if not r['scene_type'].startswith('通常'):
        kind = 'prelaunch' if 'PRELAUNCH' in r['source_ref'] else 'newyear'
        vid = f"{NUM[r['character_id']]}_{FN[r['character_id']]}_{kind}"
        spans = '出発前（PRELAUNCH_READY）' if kind == 'prelaunch' else '元日（2027-01-01）'
    else:
        vid = by_row.get(i)
        spans = ' / '.join(f"{v} {hm(e['start'])}–{hm(e['end'])} {e['location']}" for v in ('train', 'ship') for e in ROWS[v] if e['masterRow'] == i)
    e = man[vid]
    p = os.path.join(ROOT, 'audio', e['file'])
    ok_file = os.path.exists(p)
    ok_sha = ok_file and hashlib.sha256(open(p, 'rb').read()).hexdigest() == e['sha256']
    src = e.get('audio_source') or 'existing'
    text = r['revised_dialogue'] or r['current_dialogue']
    if i in MAN: text = MAN[i]['表示用セリフ']
    out.append({
        'row': i, '人物': r['character_code'], 'character_id': r['character_id'], '時刻(master)': f"{r['time_start']}–{r['time_end']}", '車両(master)': r['vehicle'], '場所(master)': r['location'],
        '区分(台帳)': a['区分'], '指定ファイル名': a['指定ファイル名'], 'voiceId': vid, '採用ファイル': 'audio/' + e['file'], '出典': {'existing': '既存アプリ', 'integrated': '自動収録統合ZIP', 'manual': '手動収録ZIP', 'rerecord': '個別添付の再収録'}[src],
        'sha256': e['sha256'], 'ファイル存在': 'OK' if ok_file else 'NG', 'sha256一致': 'OK' if ok_sha else 'NG',
        '人物一致': 'OK' if e['character_id'] == r['character_id'] else 'NG', 'アプリでの区間（車両・時刻・場所）': spans, '表示セリフ': text,
        '表示セリフ一致': 'OK' if (e['scene_type'] != 'normal' or e['display_dialogue'] == text) else 'NG', '備考': NOTES.get(i, ''),
    })
os.makedirs(os.path.join(ROOT, 'docs/voice'), exist_ok=True)
with open(os.path.join(ROOT, 'docs/voice/fullvoicev5_voice_audit.csv'), 'w', encoding='utf-8-sig', newline='') as f:
    w = csv.DictWriter(f, fieldnames=list(out[0].keys()))
    w.writeheader()
    w.writerows(out)
import collections
print(len(out), collections.Counter(o['出典'] for o in out), collections.Counter((o['ファイル存在'], o['sha256一致'], o['人物一致'], o['表示セリフ一致']) for o in out))
