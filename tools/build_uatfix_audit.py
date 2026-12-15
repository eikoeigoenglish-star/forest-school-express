#!/usr/bin/env python3
"""【UATFix】再収録 29 本の監査表：docs/voice/uatfix_rerecord_audit.csv
  受領ファイル（名前・sha256・長さ）→ 採用した voiceId・ファイル・sha256 → アプリでの区間（列車・船の state）・表示セリフ・差し替えた旧音声
  使い方：python3 tools/build_uatfix_audit.py <再収録.zip を展開したフォルダ> [個別添付のフォルダ ...]（長さは ffprobe）
"""
import csv, json, os, sys, hashlib, subprocess, unicodedata
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import v5_uat_patch as UAT
man = json.load(open(os.path.join(ROOT, 'audio/voice_manifest.json'), encoding='utf-8'))
rows = json.load(open(os.path.join(ROOT, 'data/voice_v5/schedule_rows.json'), encoding='utf-8'))
tsv = {}
for v in ('train', 'ship'):
    L = open(os.path.join(ROOT, f'data/residents/dht_express_resident_schedule_{v}_v5.tsv'), encoding='utf-8').read().split('\n')
    tsv[v] = L
names = {unicodedata.normalize('NFC', f): os.path.join(d, f) for d in sys.argv[1:] for f in os.listdir(d)}
sup = {v['superseded_by']: k for k, v in man.items() if v.get('superseded_by')}
hm = lambda m: f'{m // 60:02d}:{m % 60:02d}'
out = []
for i, (vid, src) in enumerate(UAT.RERECORD_FILES.items(), 1):
    e = man[vid]
    p = names[unicodedata.normalize('NFC', src)]
    rsha = hashlib.sha256(open(p, 'rb').read()).hexdigest()
    asha = hashlib.sha256(open(os.path.join(ROOT, 'audio', e['file']), 'rb').read()).hexdigest()
    dur = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', p], capture_output=True, text=True).stdout.strip()
    spans, texts = [], set()
    for u in e['usages']:
        row = next(r for r in rows[u['vehicle']] if r['start'] == u['start'] and r['end'] == u['end'] and r['location'] == u['location'] and r['masterRow'] == e['master_row'])
        cols = tsv[u['vehicle']][row['tsvRow'] - 1].split('\t')
        texts.add(cols[3])
        spans.append(f"{u['vehicle']} {hm(u['start'])}–{hm(u['end'])} {u['location']}")
    out.append({'No': i, '人物': e['character_name'], 'character_id': e['character_id'], '受領ファイル名': unicodedata.normalize('NFC', src),
                '受領元': '個別添付（2026-12-15 20:16）' if vid == 'Rin_1300_u020' else '再収録.zip', '受領 sha256': rsha, '長さ(秒)': round(float(dur), 3),
                'voiceId': vid, '採用ファイル': 'audio/' + e['file'], '採用 sha256': asha, 'バイト列一致': 'OK' if rsha == asha == e['sha256'] else 'NG',
                'アプリでの区間（車両・時刻・場所）': ' / '.join(spans), '表示セリフ（確定原稿）': e['display_dialogue'],
                'TSV のセリフ一致': 'OK' if texts == {e['display_dialogue']} else 'NG', '列車・船の両方': 'OK' if {u['vehicle'] for u in e['usages']} == {'train', 'ship'} else 'NG',
                '差し替えた旧音声': sup.get(vid, '（新しい区間）'), '旧音声のファイル': ('audio/' + man[sup[vid]]['file']) if vid in sup else ''})
os.makedirs(os.path.join(ROOT, 'docs/voice'), exist_ok=True)
with open(os.path.join(ROOT, 'docs/voice/uatfix_rerecord_audit.csv'), 'w', encoding='utf-8-sig', newline='') as f:
    w = csv.DictWriter(f, fieldnames=list(out[0]))
    w.writeheader(); w.writerows(out)
print(len(out), sum(o['バイト列一致'] == 'OK' and o['TSV のセリフ一致'] == 'OK' and o['列車・船の両方'] == 'OK' for o in out))
