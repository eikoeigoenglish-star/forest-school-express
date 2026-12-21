#!/usr/bin/env python3
"""【Collection】会話 ID 台帳 data/dialogue/dialogue_registry.json を作る・更新する（会話コレクション DIALOGUE COLLECTION の正）。
  会話 ID（fse.<キャラ>.<連番3桁>）は一度付けたら変えない。時間帯・場所・字幕・音声（再収録・ファイル名）・列車 / 船が変わっても同じ ID。
    初回：data/dialogue/dialogue_id_seed.csv（read-only audit の Excel「2. 列車・船の全通常会話対応表」の会話 ID 案）から作る
    以後：今の台帳を読み、voice manifest の superseded_by（差し替えの連鎖）で各 ID の「今の音声」を辿る
      ・今の音声が通常会話の区間（usages）で使われている → active（字幕・音声・区間を今の値に更新）
      ・辿った先が無い・使われていない → retired（ID は残し、別の会話に再利用しない）
      ・どの ID にも属さない通常会話の音声 → 新しい会話：そのキャラの最大の番号 + 1 で新しい ID（分割で増えた分も新規だけ）
  通常会話 = voice manifest の scene_type 'normal' で usages がある音声（出発前・元日・旧音声は含めない）。
  使い方：python3 tools/build_dialogue_registry.py   （tools/build_v5_voice.py の後に実行）
"""
import csv, json, os, sys
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
MANIFEST = os.path.join(ROOT, 'audio/voice_manifest.json')
SEED = os.path.join(ROOT, 'data/dialogue/dialogue_id_seed.csv')
OUT = os.path.join(ROOT, 'data/dialogue/dialogue_registry.json')
ORDER = ['rin', 'monkey', 'squirrel', 'duck', 'dog', 'cat', 'pony', 'tiger', 'rabbit']
CODE = {'rin': 'rin', 'monkey': 'c', 'squirrel': 's', 'duck': 'h', 'dog': 'y', 'cat': 'a', 'pony': 'd', 'tiger': 'sy', 'rabbit': 'm'}


def main():
    man = json.load(open(MANIFEST, encoding='utf-8'))
    active = {k: v for k, v in man.items() if v['scene_type'] == 'normal' and v.get('usages')}
    if os.path.exists(OUT):
        reg = json.load(open(OUT, encoding='utf-8'))
        entries = reg['dialogues']
    else:
        entries = []
        for r in csv.DictReader(open(SEED, encoding='utf-8-sig')):
            entries.append({'id': r['dialogue_id'], 'character': r['character_id'], 'status': 'active', 'voiceId': None,
                            'voices': r['voice_ids'].split(), 'text': r['text'], 'usages': []})
    claimed = {}
    for e in entries:
        cur = None
        for v in reversed(e['voices']):  # 最後に使った音声から差し替えの連鎖を辿る
            seen = set()
            while v and v not in active and v not in seen:
                seen.add(v)
                v = man.get(v, {}).get('superseded_by')
            if v in active:
                cur = v
                break
        if cur and cur in claimed:
            raise SystemExit(f'voice {cur} claimed by {claimed[cur]} and {e["id"]}')
        if cur:
            claimed[cur] = e['id']
            if cur not in e['voices']:
                e['voices'].append(cur)
            a = active[cur]
            if a['character_id'] != e['character']:
                raise SystemExit(f'{e["id"]}: character mismatch {cur}')
            e.update(status='active', voiceId=cur, text=a['display_dialogue'],
                     usages=sorted(({'vehicle': u['vehicle'], 'start': u['start'], 'end': u['end'], 'location': u['location']} for u in a['usages']), key=lambda u: (u['vehicle'] != 'train', u['start'])))
            e.pop('retiredReason', None)
        elif e['status'] == 'active':
            e.update(status='retired', voiceId=None, usages=[], retiredReason='通常会話の区間で使われなくなった（差し替え先なし）')
    # どの ID にも属さない通常会話 → 新しい ID（キャラごとに最大の番号 + 1。retired の番号も含めて再利用しない）
    nums = {c: max([int(e['id'].rsplit('.', 1)[1]) for e in entries if e['character'] == c] or [0]) for c in ORDER}
    for vid, a in sorted(active.items(), key=lambda kv: (ORDER.index(kv[1]['character_id']), min(u['start'] for u in kv[1]['usages']))):
        if vid in claimed:
            continue
        c = a['character_id']
        nums[c] += 1
        e = {'id': f'fse.{CODE[c]}.{nums[c]:03d}', 'character': c, 'status': 'active', 'voiceId': vid, 'voices': [vid], 'text': a['display_dialogue'],
             'usages': sorted(({'vehicle': u['vehicle'], 'start': u['start'], 'end': u['end'], 'location': u['location']} for u in a['usages']), key=lambda u: (u['vehicle'] != 'train', u['start']))}
        entries.append(e)
        claimed[vid] = e['id']
        print('new', e['id'], vid)
    entries.sort(key=lambda e: (ORDER.index(e['character']), int(e['id'].rsplit('.', 1)[1])))
    ids = [e['id'] for e in entries]
    assert len(ids) == len(set(ids))
    out = {'version': 1, 'note': '会話 ID 台帳（tools/build_dialogue_registry.py）。ID は変えない・再利用しない。status: active = 今の通常会話 / retired = 廃止',
           'characters': ORDER, 'dialogues': entries}
    # 1 会話 1 行（差分が読みやすく、実行時に読む量も小さい）
    head = json.dumps({k: v for k, v in out.items() if k != 'dialogues'}, ensure_ascii=False)[:-1]
    body = ',\n'.join(json.dumps(e, ensure_ascii=False, separators=(',', ':')) for e in entries)
    open(OUT, 'w', encoding='utf-8').write(f'{head}, "dialogues": [\n{body}\n]}}\n')
    act = [e for e in entries if e['status'] == 'active']
    print('dialogues', len(entries), 'active', len(act), {c: sum(1 for e in act if e['character'] == c) for c in ORDER}, 'retired', [e['id'] for e in entries if e['status'] == 'retired'])


if __name__ == '__main__':
    main()
