#!/usr/bin/env python3
"""【FullVoiceV5】tests/fixtures/fullvoicev5/replacements.json を作る（tools/build_room1_revert.py と同じ手順）（開発用。production は変えない）。
変更した既存ファイルごとに、FullVoiceV5 前（git の基準コミット）と今の差分を「今の文字列 → 前の文字列」の組にする。
各組の「今の文字列」は前後 1 行以上を含み、そのファイルの中で 1 回だけ現れる（足りなければ前後を広げる）。
  python3 tools/build_room1_revert.py <基準コミット>  （例：room1 desk phase のコミット）
"""
import difflib, json, subprocess, sys, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = sys.argv[1] if len(sys.argv) > 1 else 'HEAD'
DATA_FILES = ['js/interior/data/residentschedule.js', 'audio/voice_manifest.json']
FILES = json.load(open(os.path.join(ROOT, 'tests/fixtures/fullvoicev5/files.json'), encoding='utf8'))['changed']
# 「今の文字列」は、ほかの production のテキストファイルにも現れないこと（revertFullVoiceV5 はファイル名を見ずに全ファイルへ当てるため）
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
    a, b = old.split('\n'), new.split('\n')
    sm = difflib.SequenceMatcher(None, a, b, autojunk=False)
    for grp in sm.get_grouped_opcodes(1):
        i1, i2, j1, j2 = grp[0][1], grp[-1][2], grp[0][3], grp[-1][4]
        while True:
            nt = '\n'.join(b[j1:j2])
            if (new.count(nt) == 1 and not elsewhere(f, nt)) or (j1 == 0 and j2 == len(b)):
                break
            if j1 > 0 and i1 > 0: j1 -= 1; i1 -= 1
            if j2 < len(b) and i2 < len(a): j2 += 1; i2 += 1
        out.append({'file': f, 'now': '\n'.join(b[j1:j2]), 'base': '\n'.join(a[i1:i2])})
    # 確認：組をすべて当てると基準と同じになる
    s = new
    for r in out:
        if r['file'] == f: s = s.replace(r['now'], r['base'])
    assert s == old, f
    # 生成物（schedule の data module・voice manifest）には印を入れられない → 印の確認はソース（.js の手書きファイル）だけ
    if f not in DATA_FILES:
        assert '【FullVoiceV5' in new and '【FullVoiceV5' not in s, f'{f}: 【FullVoiceV5】の印が無い / 戻した後に残る'
json.dump(out, open(os.path.join(ROOT, 'tests/fixtures/fullvoicev5/replacements.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)
print(len(out), 'hunks')
