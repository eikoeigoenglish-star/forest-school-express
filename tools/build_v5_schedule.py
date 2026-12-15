#!/usr/bin/env python3
"""【FullVoiceV5】v5（40 コマ）住人スケジュール TSV（列車・船）を、受領した正データから作る。
  入力（受領ファイルを無改変で保存）
    data/voice_v5/fse_fish_audio_master.csv   … 全 378 行（開始・終了・場所・車両・セリフ）= スケジュールの正
    data/voice_v5/manual_recording_manifest.csv … 手動収録 31 本の更新済みセリフ（セリフはこちらを優先）
  出力
    data/residents/dht_express_resident_schedule_{train,ship}_v5.tsv（既存 TSV と同じ 6 列。tools/build_resident_schedule.mjs が読む）
    data/voice_v5/schedule_rows.json … TSV の各行 → マスターの行番号（音声の対応付けに使う）

  規則（master の終了時刻をそのまま使う。次の行の開始から終了を推測しない）
    1. 車両：vehicle 列が train / ship / train/ship。場所 "A (train) / B (ship)"・"A / B (ship)" は車両ごとに分ける
    2. セリフ：手動収録の更新済みセリフ → revised_dialogue → current_dialogue の順
    3. 音声の無い時間（master に行が無い分）は、既存アプリの睡眠の仕様どおり「自分の部屋で睡眠」
       （深夜に 15 分だけラウンジへ行く住人は、その前後とも睡眠）。Lock は既存の Dynamic Lock の正式ルール
       （その部屋に 1 人以上いて全員 sleeping ⇔ Lock）で全分から導き、Lock が変わる所で睡眠の行を分ける
    4. 判断が要った箇所（ADJUSTMENTS）だけ明示的に直す。どれも REPORT に記載
    5. 【UATFix】本番 UAT 後の修正は tools/v5_uat_patch.py（MODIFY・REMOVE・ADD・REST）を master の上に当てる
"""
import csv, json, os, sys, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import v5_uat_patch as UAT  # 【UATFix】

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
MASTER = os.path.join(ROOT, 'data/voice_v5/fse_fish_audio_master.csv')
MANUAL = os.path.join(ROOT, 'data/voice_v5/manual_recording_manifest.csv')
OUT = {v: os.path.join(ROOT, f'data/residents/dht_express_resident_schedule_{v}_v5.tsv') for v in ('train', 'ship')}
OUT_ROWS = os.path.join(ROOT, 'data/voice_v5/schedule_rows.json')

NAMES = {'rin': 'リンさん', 'monkey': 'Cさん', 'squirrel': 'Sさん', 'duck': 'Hさん', 'dog': 'Yさん', 'cat': 'Aさん', 'pony': 'Dさん', 'tiger': 'Syさん', 'rabbit': 'Mさん'}
ORDER = list(NAMES)
HOME = {
    'train': {'rin': 'Room1', 'monkey': 'Room2', 'squirrel': 'Room2', 'duck': 'Room2', 'dog': 'Room2', 'cat': 'Room3', 'pony': 'Room3', 'tiger': 'Room3', 'rabbit': 'Room3'},
    'ship': {'rin': 'Room1', 'monkey': 'Room2', 'squirrel': 'Room2', 'dog': 'Room3', 'cat': 'Room3', 'rabbit': 'Room3', 'duck': 'Room4', 'pony': 'Room4', 'tiger': 'Room4'},
}
ROOMS = {'train': ['Room1', 'Room2', 'Room3'], 'ship': ['Room1', 'Room2', 'Room3', 'Room4']}

# 判断が要った箇所（master の行番号 → 車両ごとの修正）。理由は REPORT_PHASE_FULLVOICE_V5.md §判断
ADJUSTMENTS = {
    # C 10:00–10:15 Room1（列車・船）。列車は 10:15–10:30 に行が無く、ご指示の訪問は 9:30–10:30・S 10:15「Cさんを制止」→ 10:30 まで Room1 に居続ける
    (56, 'train'): {'end': 630},
    (56, 'ship'): {'end': 630},
    # C 船「ちょっと甲板を歩こうっと」（既存音声）は master 10:00–10:30 だが、同時刻の Room1 訪問（row 56）と重なる。
    # 列車の row 59（11:00–11:30 Corridor「ちょっと歩いてこよっと」）の船版として、船の空き 11:00–11:30 に置く
    (57, 'ship'): {'start': 660, 'end': 690},
    # Sy 15:30–16:00（row 318）と 15:45–16:00（row 319）が重なる → row 318 を 15:45 で終える
    (318, 'train'): {'end': 945},
    (318, 'ship'): {'end': 945},
    # 船だけ master に行が無い 30 分（列車専用の行の時間）→ 直前の行（同じ場所・同じセリフ）を延ばす
    (110, 'ship'): {'end': 990},   # S 15:30–16:00 Aft → 16:30
    (215, 'ship'): {'end': 390},   # A 5:30–6:00 Aft → 6:30
    (349, 'ship'): {'end': 630},   # M 9:30–10:00 View Room → 10:30
}


def mins(t):
    p = t.split(':')
    return int(p[0]) * 60 + int(p[1])


def hhmm(m):
    return f'{m // 60:02d}:{m % 60:02d}'


def place_for(loc, veh):
    """'Corridor (train) / Aft Observation Deck (ship)' → 車両ごとの場所"""
    if '/' not in loc:
        return loc
    parts = [p.strip() for p in loc.split('/')]
    out = {}
    for p in parts:
        if p.endswith('(train)'):
            out['train'] = p[:-7].strip()
        elif p.endswith('(ship)'):
            out['ship'] = p[:-6].strip()
        else:
            out.setdefault('train', p)
    return out[veh]


def load():
    rows = list(csv.DictReader(open(MASTER, encoding='utf-8-sig')))
    manual = {int(r['row_id']): r for r in csv.DictReader(open(MANUAL, encoding='utf-8-sig'))}
    out = []
    for i, r in enumerate(rows, 1):
        r['row'] = i
        if not r['scene_type'].startswith('通常'):
            continue
        r['s'] = mins(r['time_start'])
        e = mins(r['time_end'])
        r['e'] = 1440 if e == 0 else e
        text = r['revised_dialogue'] or r['current_dialogue']
        if i in manual:
            text = manual[i]['表示用セリフ']
        r['text'] = text
        # 【UATFix】UAT 後の修正（時刻・場所・セリフ・備考）。削除する行は外す
        if i in UAT.REMOVE:
            continue
        m = UAT.MODIFY.get(i, {})
        r['s'], r['e'] = m.get('start', r['s']), m.get('end', r['e'])
        if 'location' in m:
            r['location'] = m['location']
        if 'vehicle' in m:  # 【Collection】列車専用の行を船にも置く
            r['vehicle'] = m['vehicle']
        if 'text' in m:
            r['text'] = m['text']
        if 'note' in m:
            r['note'] = m['note']
        out.append(r)
    # 【UATFix】master に無い区間（行番号 401〜）。voiceRow の行は、その行のセリフをそのまま使う
    texts = {r['row']: r['text'] for r in out}
    for a in UAT.ADD:
        out.append({'row': a['row'], 'character_id': a['id'], 's': a['start'], 'e': a['end'], 'location': a['location'],
                    'vehicle': 'train/ship', 'text': a.get('text') or texts[a['voiceRow']], 'note': a['note'], 'scene_type': '通常'})
    return out


def build(veh, rows):
    segs = collections.defaultdict(list)
    for r in rows:
        if veh not in r['vehicle'].split('/') and not (r['row'], veh) in ADJUSTMENTS:
            continue
        if veh not in r['vehicle'].split('/'):
            continue
        a = ADJUSTMENTS.get((r['row'], veh), {})
        if 'end' in UAT.MODIFY.get(r['row'], {}) or 'start' in UAT.MODIFY.get(r['row'], {}):  # 【UATFix3】UAT で時刻を決めた行は ADJUSTMENTS より優先
            a = {}
        s, e = a.get('start', r['s']), a.get('end', r['e'])
        loc = place_for(r['location'], veh)
        if loc not in ROOMS[veh] + ['Dining & Lounge', 'View Room'] + (['Corridor'] if veh == 'train' else ['Aft Observation Deck']):
            raise SystemExit(f'row {r["row"]} bad location for {veh}: {loc}')
        segs[r['character_id']].append({'s': s, 'e': e, 'loc': loc, 'text': r['text'], 'note': r['note'], 'row': r['row']})
    # 1 分ごとの表（睡眠で隙間を埋める）
    table = {}
    for cid in ORDER:
        t = [None] * 1440
        for g in sorted(segs[cid], key=lambda g: g['s']):
            for m in range(g['s'], g['e']):
                if t[m] is not None:
                    raise SystemExit(f'{veh} {cid} overlap at {hhmm(m)} rows {t[m]["row"]} / {g["row"]}')
                t[m] = g
        for rest in UAT.REST:  # 【UATFix】セリフの無い休憩（自分の部屋・sleeping）
            if rest['id'] == cid:
                g = {'sleep': True, 'loc': HOME[veh][cid], 'note': rest['note']}
                for m in range(rest['start'], rest['end']):
                    if t[m] is not None:
                        raise SystemExit(f'{veh} {cid} rest overlaps row {t[m]["row"]} at {hhmm(m)}')
                    t[m] = g
        for m in range(1440):
            if t[m] is None:
                t[m] = {'sleep': True, 'loc': HOME[veh][cid]}
        table[cid] = t
    # Lock（全分）：部屋に 1 人以上・全員 sleeping
    def locked(m, room):
        occ = [table[c][m] for c in ORDER if table[c][m]['loc'] == room]
        return bool(occ) and all(o.get('sleep') for o in occ)
    lines, rowmap = [], []
    for cid in ORDER:
        t = table[cid]
        m = 0
        while m < 1440:
            g = t[m]
            if g.get('sleep'):
                lk = locked(m, g['loc'])
                n = m
                while n < 1440 and t[n].get('sleep') and locked(n, g['loc']) == lk and t[n].get('note') == g.get('note'):  # 【UATFix】休憩の備考が変わる所でも分ける
                    n += 1
                lines.append((cid, m, n, g['loc'] + ('(Lock)' if lk else ''), '-', '睡眠・入室不可' if lk else g.get('note', '睡眠状態'), 'TRUE' if lk else 'FALSE'))
                rowmap.append(None)
            else:
                n = m
                while n < 1440 and t[n] is g:
                    n += 1
                lines.append((cid, m, n, g['loc'], g['text'].replace('\n', '\\n'), g['note'], 'FALSE'))
                rowmap.append(g['row'])
            m = n
    return lines, rowmap


def main():
    rows = load()
    maps = {}
    for veh in ('train', 'ship'):
        lines, rowmap = build(veh, rows)
        with open(OUT[veh], 'w', encoding='utf-8', newline='') as f:
            f.write('キャラ\t時間帯\t場所\tセリフ\t備考\tLock\n')
            for cid, s, e, loc, text, note, lk in lines:
                for x in (text, note):
                    assert '\t' not in x and '\n' not in x
                f.write(f'{NAMES[cid]}\t{hhmm(s)}<=t<{hhmm(e)}\t{loc}\t{text}\t{note}\t{lk}\n')
        maps[veh] = [{'tsvRow': i + 2, 'id': l[0], 'start': l[1], 'end': l[2], 'location': l[3].replace('(Lock)', ''), 'masterRow': r} for i, (l, r) in enumerate(zip(lines, rowmap))]
        print(veh, len(lines), 'rows')
    json.dump(maps, open(OUT_ROWS, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    # 【UATFix】テスト・監査用に、当てた修正の一覧を JSON でも残す（正は tools/v5_uat_patch.py）
    json.dump({'modify': {str(k): v for k, v in UAT.MODIFY.items()}, 'remove': {str(k): v for k, v in UAT.REMOVE.items()}, 'add': UAT.ADD, 'rest': UAT.REST,
               'rerecordFiles': UAT.RERECORD_FILES, 'rerecord2Files': UAT.RERECORD2_FILES, 'rerecord3Files': UAT.RERECORD3_FILES, 'rerecord4Files': UAT.RERECORD4_FILES},  # 【UATFix3】rerecord3Files【Collection】rerecord4Files  # 【UATFix2】rerecord2Files
              open(os.path.join(ROOT, 'data/voice_v5/uat_patch.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()
