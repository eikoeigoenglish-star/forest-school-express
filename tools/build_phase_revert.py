#!/usr/bin/env python3
"""【Omiya】tests/fixtures/<tag>/replacements.json を作る（tools/build_timelook_revert.py と同じ手順を、フェーズ名を引数にして共通化）（開発用。production は変えない）。
変更した既存ファイルごとに、そのフェーズ前（git の基準コミット）と今の差分を「今の文字列 → 前の文字列」の組にする。
  ・手書きのソース（.js .css .html .py など）：差分の塊ごと。「今の文字列」は前後 1 行以上を含み、production 全体で 1 回だけ現れる。
  ・生成データ（data/ 以下の .json・音声 manifest・schedule の data module）：ファイル全体を 1 組（中身が大きく変わるため）。
  python3 tools/build_phase_revert.py <tag> <印> <基準コミット>   例：python3 tools/build_phase_revert.py omiya 【Omiya a97b6be
"""
import difflib, json, subprocess, sys, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TAG, MARK, BASE = sys.argv[1], sys.argv[2], sys.argv[3]
FIX = os.path.join(ROOT, 'tests/fixtures', TAG)
FILES = json.load(open(os.path.join(FIX, 'files.json'), encoding='utf8'))['changed']
def is_data(f):
    return f.startswith('data/') or f in ('js/interior/data/residentschedule.js', 'js/interior/data/residentanimations.js', 'audio/voice_manifest.json')
OTHERS = {}
for dp, dn, fn in os.walk(ROOT):
    rel = os.path.relpath(dp, ROOT)
    if rel.startswith(('.git', 'node_modules', 'tests', 'tools')): continue
    for n in fn:
        if n.endswith(('.js', '.mjs', '.css', '.html', '.json', '.md', '.txt', '.tsv', '.csv')):
            r = os.path.normpath(os.path.join(rel, n))
            try: OTHERS[r] = open(os.path.join(dp, n), encoding='utf8').read()
            except Exception: pass
def elsewhere(f, t):
    return any(t in v for k, v in OTHERS.items() if k != f)
out = []
for f in FILES:
    old = subprocess.run(['git', 'show', f'{BASE}:{f}'], cwd=ROOT, capture_output=True, text=True, check=True).stdout
    new = open(os.path.join(ROOT, f), encoding='utf8').read()
    if is_data(f):
        assert not elsewhere(f, new), f
        out.append({'file': f, 'now': new, 'base': old})
        continue
    a, b = old.split('\n'), new.split('\n')
    sm = difflib.SequenceMatcher(None, a, b, autojunk=False)
    mine = []
    for grp in sm.get_grouped_opcodes(1):
        i1, i2, j1, j2 = grp[0][1], grp[-1][2], grp[0][3], grp[-1][4]
        while True:
            nt = '\n'.join(b[j1:j2])
            if (new.count(nt) == 1 and not elsewhere(f, nt)) or (j1 == 0 and j2 == len(b)):
                break
            if j1 > 0 and i1 > 0: j1 -= 1; i1 -= 1
            if j2 < len(b) and i2 < len(a): j2 += 1; i2 += 1
        mine.append({'file': f, 'now': '\n'.join(b[j1:j2]), 'base': '\n'.join(a[i1:i2])})
    s = new
    for r in mine: s = s.replace(r['now'], r['base'])
    assert s == old, f
    assert MARK in new and MARK not in s, f'{f}: {MARK}】の印が無い / 戻した後に残る'
    out += mine
json.dump(out, open(os.path.join(FIX, 'replacements.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=0)
print(len(out), 'entries')
