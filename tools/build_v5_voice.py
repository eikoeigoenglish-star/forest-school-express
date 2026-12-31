#!/usr/bin/env python3
"""【FullVoiceV5】新規音声 279 本を audio/voice/<人物>/ へ置き、audio/voice_manifest.json を v5 スケジュールに合わせて作り直す。
  採用の優先順位（同じ指定ファイル名が複数ある場合）：
    1. 個別に添付された再収録 MP3（C_1400_r065・M_1430_r359・M_2130_r374）
    2. 手動収録 ZIP（fse_manual_voice_complete.zip）の MP3 31 本
    3. 自動収録統合 ZIP（fse_voice_integrated.zip）audio/ の採用対象 245 本（review/ の不採用 3 本は使わない）
    4. 既存アプリの収録済み MP3（99 本。【Slim】2026-12-20 に audio/voice/<人物>/ へ移動。manifest の file をそのまま使う）
  MP3 はバイト列のままコピーする（再エンコード・音量変更・無音追加なし）。sha256 を manifest に記録する。
  usages（列車・船の区間）は data/voice/schedule_rows.json（tools/build_v5_schedule.py の出力：TSV の行 → master 行）から作る。
  使い方：python3 tools/build_v5_voice.py --integrated <dir> --manual <dir> --rerecord <C_1400_r065.mp3> <M_1430_r359.mp3> <M_2130_r374.mp3>
          （入力を渡さずに実行すると、すでに置いた audio/voice/<人物>/ を使って manifest だけ作り直す）
"""
import argparse, csv, hashlib, json, os, shutil, difflib, unicodedata, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import v5_uat_patch as UAT  # 【UATFix】本番 UAT 後の再収録 28 本と時間割の修正

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
MASTER = os.path.join(ROOT, 'data/voice/fse_fish_audio_master.csv')
AUDIT = os.path.join(ROOT, 'data/voice/recording_audit.csv')
MANUAL = os.path.join(ROOT, 'data/voice/manual_recording_manifest.csv')
ROWS = os.path.join(ROOT, 'data/voice/schedule_rows.json')
MANIFEST = os.path.join(ROOT, 'audio/voice_manifest.json')
V5DIR = os.path.join(ROOT, 'audio/voice')  # 【Slim】2026-12-20 から人物ごとのフォルダ audio/voice/<人物>/（旧：audio/voice/v5）
OUT_MAP = os.path.join(ROOT, 'data/voice/voice_mapping.csv')
NAMES = {'rin': 'リンさん', 'monkey': 'Cさん', 'squirrel': 'Sさん', 'duck': 'Hさん', 'dog': 'Yさん', 'cat': 'Aさん', 'pony': 'Dさん', 'tiger': 'Syさん', 'rabbit': 'Mさん'}


def sha(p):
    return hashlib.sha256(open(p, 'rb').read()).hexdigest()


def norm(s):
    return re.sub(r'\s', '', unicodedata.normalize('NFKC', s or ''))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--integrated')
    ap.add_argument('--manual')
    ap.add_argument('--rerecord', nargs='*', default=[])
    ap.add_argument('--uat', nargs='*', default=[], help='【UATFix】再収録.zip を展開したフォルダ・個別添付のフォルダ（UAT.RERECORD_FILES の受領ファイル名）')
    a = ap.parse_args()
    master = list(csv.DictReader(open(MASTER, encoding='utf-8-sig')))
    audit = {int(r['row_id']): r for r in csv.DictReader(open(AUDIT, encoding='utf-8-sig'))}
    manual = {int(r['row_id']): r for r in csv.DictReader(open(MANUAL, encoding='utf-8-sig'))}
    rows = json.load(open(ROWS, encoding='utf-8'))
    man = json.load(open(MANIFEST, encoding='utf-8'))
    prev_man = dict(man)  # 【Swap4】
    man = {k: v for k, v in man.items() if re.match(r'^\d\d_', k)}  # 既存 99 本だけから作り直す（何度実行しても同じ結果）
    for v in man.values():  # 【UATFix4】前回の実行で付けた superseded_by は持ち越さない（使われるようになった旧音声に残らないよう。毎回 superseded から付け直す）
        v.pop('superseded_by', None)
    rer = {os.path.basename(p): p for p in a.rerecord}
    # 1) 音声ファイル
    if a.integrated or a.manual or rer:
        for i, r in enumerate(master, 1):
            A = audit[i]
            if A['区分'] == '既存収録済み':
                continue
            fn = A['指定ファイル名']
            who = fn.split('_')[0]
            if fn in rer:
                src, how = rer[fn], 'rerecord'
            elif i in manual:
                src, how = os.path.join(a.manual, 'audio', who, fn), 'manual'
                assert sha(src) == manual[i]['sha256'], fn
            else:
                src, how = os.path.join(a.integrated, 'audio', who, fn), 'integrated'
            os.makedirs(os.path.join(V5DIR, who), exist_ok=True)
            shutil.copyfile(src, os.path.join(V5DIR, who, fn))
    # 【UATFix】再収録 28 本（バイト列のままコピー。名前は v5 と同じ規則 <人物>_<HHMM>_u<行>）
    if a.uat:
        names = {unicodedata.normalize('NFC', f): os.path.join(d, f) for d in a.uat for f in os.listdir(d)}  # 受領 ZIP のファイル名は NFD（macOS）
        for vid, src in {**UAT.RERECORD_FILES, **UAT.RERECORD2_FILES, **UAT.RERECORD3_FILES, **UAT.RERECORD4_FILES, **UAT.RERECORD5_FILES, **UAT.RERECORD6_FILES, **UAT.RERECORD7_FILES, **UAT.RERECORD8_FILES, **UAT.RERECORD9_FILES, **UAT.RERECORD10_FILES}.items():  # 【Final:voice】C 20:30 の 1 本も。  #【DemureBreaker】リンさん 21:00 の 1 本も。  #【UATFix4】M 05:30 の 1 本も。 【UATFix2】追加の 2 本も【UATFix3】しりとりの 3 本も【Collection】3 本も
            who = vid.split('_')[0]
            os.makedirs(os.path.join(V5DIR, who), exist_ok=True)
            shutil.copyfile(names[unicodedata.normalize('NFC', src)], os.path.join(V5DIR, who, vid + '.mp3'))
    # 2) master 行 → voiceId
    texts = {}
    for i, r in enumerate(master, 1):
        t = r['revised_dialogue'] or r['current_dialogue']
        if i in manual:
            t = manual[i]['表示用セリフ']
        texts[i] = t
    orig_texts = dict(texts)  # 既存音声の照合は受領時のセリフで行う（UAT で変わる前）
    for i, m in UAT.MODIFY.items():  # 【UATFix】
        if 'text' in m:
            texts[i] = m['text']
    for ad in UAT.ADD:
        texts[ad['row']] = ad.get('text') or texts[ad['voiceRow']]
    row_voice, report = {}, []
    old_normal = {k: v for k, v in man.items() if v['scene_type'] == 'normal'}
    for i, r in enumerate(master, 1):
        A = audit[i]
        if not r['scene_type'].startswith('通常'):
            continue
        if A['区分'] == '既存収録済み':
            cands = [(max(difflib.SequenceMatcher(None, norm(orig_texts[i]), norm(v['display_dialogue'])).ratio(),
                          difflib.SequenceMatcher(None, norm(orig_texts[i]), norm(v['audio_source_text_from_filename'])).ratio()), k)
                     for k, v in old_normal.items() if v['character_id'] == r['character_id']]
            cands.sort(reverse=True)
            sc, k = cands[0]
            if sc < 0.9:
                raise SystemExit(f'row {i}: no existing voice (best {k} {sc:.2f})')
            row_voice[i] = k
            report.append({'row': i, 'voiceId': k, 'source': 'existing', 'file': man[k]['file'], 'score': round(sc, 3)})
        else:
            fn = A['指定ファイル名']
            who = fn.split('_')[0]
            k = fn[:-4]
            src = 'rerecord' if fn in rer or fn in ('C_1400_r065.mp3', 'M_1430_r359.mp3', 'M_2130_r374.mp3') else ('manual' if i in manual else 'integrated')
            row_voice[i] = k
            p = os.path.join(V5DIR, who, fn)
            man[k] = {
                'file': f'voice/{who}/{fn}',
                'character_id': r['character_id'],
                'character_name': NAMES[r['character_id']],
                'scene_type': 'normal',
                'display_dialogue': orig_texts[i],  # 【UATFix】受領時の音声のセリフ（UAT で差し替えた行も旧音声のセリフのまま）
                'audio_source': src,
                'master_row': i,
                'sha256': sha(p),
                'usages': [],
            }
            report.append({'row': i, 'voiceId': k, 'source': src, 'file': man[k]['file'], 'score': ''})
    # 【UATFix】再収録で差し替える行・削除する行の旧音声は manifest に残し（ファイルも変更しない）、usages を空にする
    superseded = {}
    for i, m in UAT.MODIFY.items():
        if 'voice' in m:
            superseded[row_voice[i]] = m['voice']
            if m.get('prevVoice'):  # 【Swap4】再収録をもう一度差し替えた行
                superseded[m['prevVoice']] = m['voice']
                if m['prevVoice'] not in man:  # 旧音声の記録も残す（会話 ID を引き継ぐ手がかり）
                    man[m['prevVoice']] = prev_man[m['prevVoice']]
            if m['voice'] is None:
                del row_voice[i]
                report.append({'row': i, 'voiceId': '', 'source': 'none(UAT: 受領音声なし)', 'file': '', 'score': ''})
            else:
                vid = m['voice']
                who = vid.split('_')[0]
                p = os.path.join(V5DIR, who, vid + '.mp3')
                man[vid] = {'file': f'voice/{who}/{vid}.mp3', 'character_id': master[i - 1]['character_id'], 'character_name': NAMES[master[i - 1]['character_id']],
                            'scene_type': 'normal', 'display_dialogue': texts[i], 'audio_source': m.get('voiceSource', 'rerecord_uat'), 'master_row': i, 'sha256': sha(p), 'usages': []}
                row_voice[i] = vid
                report.append({'row': i, 'voiceId': vid, 'source': man[vid]['audio_source'], 'file': man[vid]['file'], 'score': ''})
    for i in UAT.REMOVE:
        superseded[row_voice.pop(i)] = None
    for ad in UAT.ADD:
        if 'voiceRow' in ad:
            row_voice[ad['row']] = row_voice[ad['voiceRow']]
            report.append({'row': ad['row'], 'voiceId': row_voice[ad['row']], 'source': f'reuse(row {ad["voiceRow"]})', 'file': man[row_voice[ad['row']]]['file'], 'score': ''})
        else:
            vid = ad['voice']
            who = vid.split('_')[0]
            p = os.path.join(V5DIR, who, vid + '.mp3')
            man[vid] = {'file': f'voice/{who}/{vid}.mp3', 'character_id': ad['id'], 'character_name': NAMES[ad['id']], 'scene_type': 'normal',
                        'display_dialogue': texts[ad['row']], 'audio_source': ad.get('voiceSource', 'rerecord_uat'), 'master_row': ad['row'], 'sha256': sha(p), 'usages': []}
            row_voice[ad['row']] = vid
            report.append({'row': ad['row'], 'voiceId': vid, 'source': man[vid]['audio_source'], 'file': man[vid]['file'], 'score': ''})
    # 3) usages（既存の通常音声も v5 の区間で作り直す）
    for k, v in man.items():
        if v['scene_type'] == 'normal':
            v['usages'] = []
    for veh, lst in rows.items():
        for e in lst:
            if not e['masterRow'] or e['masterRow'] not in row_voice:  # 【UATFix】音声の無い行（受領音声なし）
                continue
            k = row_voice[e['masterRow']]
            man[k]['usages'].append({'vehicle': veh, 'start': e['start'], 'end': e['end'], 'location': e['location']})
            if man[k].get('master_row') is None or man[k].get('audio_source') is None:
                man[k]['master_row'] = e['masterRow']
                man[k]['audio_source'] = 'existing'
                man[k]['display_dialogue'] = texts[e['masterRow']]
    for k, v in man.items():
        if v['scene_type'] == 'normal' and not v['usages']:
            if k in superseded:  # 【UATFix】差し替え・削除で使わなくなった旧音声（ファイルは残す）
                v['superseded_by'] = superseded[k]
                if v.get('master_row') is None:
                    v['audio_source'] = 'existing'
                continue
            raise SystemExit(f'unused voice {k}')
    json.dump(man, open(MANIFEST, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))  # 378 本：空白なし（起動時に読むのは manifest だけ）
    with open(OUT_MAP, 'w', encoding='utf-8-sig', newline='') as f:
        w = csv.DictWriter(f, fieldnames=['row', 'voiceId', 'source', 'file', 'score'])
        w.writeheader()
        w.writerows(report)
    print('voices', len(man), 'normal', sum(1 for v in man.values() if v['scene_type'] == 'normal'))


if __name__ == '__main__':
    main()
