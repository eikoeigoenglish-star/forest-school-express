#!/usr/bin/env python3
"""【Final:questions】FINAL フェーズ（2026-12-19 受領）の問題データを作る。
  日本地理：既存 25 問（geo-001〜025）はそのまま。追加 25 問を geo-026〜050（受領表の No. 26〜50）で足して 50 問（各難易度 10 問）
  築地市場：新しいステージ。受領表の No. 01〜50 を tsukiji-001〜050（各難易度 10 問）
  受領表は「No.<TAB>問題<TAB>A<TAB>B<TAB>C<TAB>D<TAB>正答」。問題文・選択肢・正答は受領のまま（変更は REPLACE だけ。理由を revision に残す）
  使い方：python3 tools/build_final_questions.py <受領の仕様書 .txt>
"""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
QDIR = ROOT / 'data/games/demure-breaker/questions'
TIERS = ['EASY', 'NORMAL', 'HARD', 'EXPERT', 'EXTREME']

# 受領の後に差し替えた問題（2026-12-19 のご判断：「代替問題に差し替え」）
REPLACE = {
    ('geo', 34): {
        'question': '茅葺き屋根の宿場町・大内宿がある県は？',
        'options': {'A': '福島', 'B': '栃木', 'C': '山形', 'D': '宮城'},
        'answer': 'A',
        'reason': '受領の No.34「かずら橋で知られる祖谷がある県は？（徳島）」は既存の geo-008「祖谷のかずら橋がある県は？（徳島）」と問題・正答・難易度（NORMAL）が同じで、同じプレイで重複して出題されるため、2026-12-19 のご判断で代替問題に差し替えた（正答の記号 A は受領のまま）。',
    },
}


def parse(text, first, last):
    """仕様書の表から No. first〜last の行を読む（難易度は見出し「EASY：」などから）"""
    out = {}
    tier = None
    for line in text.splitlines():
        h = re.match(r'^(EASY|NORMAL|HARD|EXPERT|EXTREME)：', line.strip())
        if h:
            tier = h.group(1)
            continue
        cols = line.rstrip('\n').split('\t')
        if len(cols) == 7 and re.fullmatch(r'\d{2}', cols[0]):
            n = int(cols[0])
            if first <= n <= last and n not in out:
                q, a, b, c, d, ans = [x.strip() for x in cols[1:]]
                out[n] = {'tier': tier, 'question': q, 'options': {'A': a, 'B': b, 'C': c, 'D': d}, 'answer': ans}
    assert sorted(out) == list(range(first, last + 1)), sorted(out)
    return out


def section(text, start_marker, end_marker):
    i = text.index(start_marker)
    j = text.index(end_marker, i)
    return text[i:j]


def item(prefix, kind, n, r):
    q = {'id': f'{prefix}-{n:03d}', 'difficulty': r['tier'], 'question': r['question'], 'options': r['options'], 'answer': r['answer']}
    rep = REPLACE.get((kind, n))
    if rep:
        q.update({k: rep[k] for k in ('question', 'options', 'answer')})
        q['revision'] = {'changed': ['question', 'options'], 'original': {'question': r['question'], 'options': r['options'], 'answer': r['answer']}, 'reason': rep['reason']}
    return q


def main():
    text = Path(sys.argv[1]).read_text(encoding='utf-8')
    geo_txt = section(text, 'Phase 2. 日本地理ステージの問題追加', 'Phase 3. 築地市場ステージの新設')
    tsu_txt = section(text, '3-2. 問題データ', '3-3. 問題品質の確認')
    geo = parse(geo_txt, 26, 50)
    tsu = parse(tsu_txt, 1, 50)
    gp = QDIR / 'japan-geography.json'
    g = json.loads(gp.read_text(encoding='utf-8'))
    base = [q for q in g['questions'] if int(q['id'].split('-')[1]) <= 25]
    assert len(base) == 25
    g['questions'] = base + [item('geo', 'geo', n, geo[n]) for n in range(26, 51)]
    gp.write_text(json.dumps(g, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    t = {'stageId': 'tsukiji-market', 'version': 1, 'questions': [item('tsukiji', 'tsukiji', n, tsu[n]) for n in range(1, 51)]}
    (QDIR / 'tsukiji-market.json').write_text(json.dumps(t, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    for name, d in (('japan-geography', g), ('tsukiji-market', t)):
        cnt = {k: sum(1 for q in d['questions'] if q['difficulty'] == k) for k in TIERS}
        print(name, len(d['questions']), cnt)


if __name__ == '__main__':
    main()
