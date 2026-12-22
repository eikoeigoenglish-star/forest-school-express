#!/usr/bin/env python3
"""
【MapSeto】国土数値情報（河川）W05-08（2008 年度版・GML / KS-AppSchema W05 v3.1）→ 4 河川の本流の中心線
==============================================================================================
入力（リポジトリには含めない。国土数値情報ダウンロードサービスから取得）
  W05-08_33-g.xml（岡山県）・W05-08_34-g.xml（広島県）
  usage: python3 -I tools/setouchi_rivers/extract_w05_08.py <W05-08_33-g.xml> <W05-08_34-g.xml>
  出力: tools/setouchi_rivers/w05_setouchi_rivers.json

京都（tools/kyoto_rivers/extract_w05.py：W05-09 の JPGIS 2.1 形式）とは XML の形式が違うので別に読む。考え方は同じ：
  ・河川コード（riverCode）が同じ流路（Stream）を、曲線の端点の座標でつないだ網を作る
  ・網の端点のうち、河口のおおよその位置（mouthHint）に最も近い所 = 河口（W05-08 は節点標高 0 が多く、標高では決められない）
  ・河口から最も遠い端点 = 源流。その経路を「本流」とする（支川・名称不明の流路は出さない）
  ・各点の標高は、経路上の節点の標高を流路に沿って線形補間（節点のない所は前後から補間）

出力する本流（河川コードは W05 の riverCode）
  高梁川  8707110001（岡山県）… 水島（倉敷市）で瀬戸内海へ
  旭川    8707120001（岡山県）… 岡山市南区で児島湾へ
  吉井川  8707130001（岡山県）… 岡山市東区（九蟠）で児島湾口へ
  太田川  8707090001（広島県）… 太田川放水路を通って広島湾へ
  旧太田川 8707090009（広島県）… 大芝水門で太田川から分かれ、広島市中区・南区を通って広島湾へ（市内の分流の代表として 1 本だけ）
  ※ 京橋川・元安川・天満川・猿猴川（市内のほかの分流）は出さない（既存の河川は 1 水系 1〜2 本の表現。報告に記載）

出典：国土数値情報（河川データ）（国土交通省）（https://nlftp.mlit.go.jp/ksj/）を加工して作成
"""
import heapq
import json
import math
import os
import re
import sys
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
# mouthHint：河口（下流端）のおおよその位置。W05 の節点標高は 0 の所が多く、標高だけでは河口を決められないため、
#   網の端点のうち、この位置に最も近いものを河口とする（位置は W05 の端点そのものを使う。ヒントは選ぶためだけ）
TARGETS = [
    dict(id='takahashi', name='高梁川', ric='8707110001', pref='33', mouthHint=(34.50, 133.69)),
    dict(id='asahi', name='旭川', ric='8707120001', pref='33', mouthHint=(34.60, 133.95)),
    dict(id='yoshii', name='吉井川', ric='8707130001', pref='33', mouthHint=(34.61, 134.04)),
    dict(id='ota', name='太田川', ric='8707090001', pref='34', mouthHint=(34.36, 132.41)),
    dict(id='kyu-ota', name='旧太田川', ric='8707090009', pref='34', mouthHint=(34.35, 132.44)),
]


def parse(path):
    s = open(path, encoding='utf-8').read()
    curves = {m.group(1): [tuple(map(float, l.split())) for l in m.group(2).strip().splitlines()]
              for m in re.finditer(r'<gml:Curve gml:id="([^"]+)">.*?<gml:posList>(.*?)</gml:posList>', s, re.S)}
    pts = {m.group(1): tuple(map(float, m.group(2).split()))
           for m in re.finditer(r'<gml:Point gml:id="([^"]+)">.*?<gml:pos>(.*?)</gml:pos>', s, re.S)}
    nodes = {}
    for m in re.finditer(r'<ksj:RiverNode gml:id="([^"]+)">.*?<ksj:position xlink:href="#([^"]+)"/>\s*<ksj:elevation>([^<]*)</ksj:elevation>', s, re.S):
        try:
            ele = float(m.group(3))
        except ValueError:
            ele = None
        nodes[m.group(1)] = (pts.get(m.group(2)), ele)
    streams = []
    for m in re.finditer(r'<ksj:Stream gml:id="([^"]+)">(.*?)</ksj:Stream>', s, re.S):
        b = m.group(2)
        g = lambda t: (re.search(rf'<ksj:{t}[^>]*>([^<]*)</ksj:{t}>', b) or [None, None])[1]
        h = lambda t: (re.search(rf'<ksj:{t} xlink:href="#([^"]+)"', b) or [None, None])[1]
        streams.append(dict(id=m.group(1), ric=g('riverCode'), name=g('riverName'), curve=curves[h('location')],
                            a=h('startStreamNode'), b=h('endStreamNode')))  # 区間の端の節点（startRiverNode / endRiverNode は川全体の源流・終点を指す）
    return streams, nodes


SNAP_KM = 0.01  # km 端点をまとめる距離（高梁川の水島付近で 2 m のずれ。短い区間をつぶさないよう小さく）


def key(p):
    return (round(p[0], 6), round(p[1], 6))


def km(p, q):
    la = math.radians((p[0] + q[0]) / 2)
    return math.hypot((p[0] - q[0]) * 111.195, (p[1] - q[1]) * 111.195 * math.cos(la))


def main_stem(streams, nodes, ric, hint):
    ss = [s for s in streams if s['ric'] == ric]
    # 端点のまとめ：W05-08 では、ダム湖・合流点・県境で流路の端点がわずかにずれていることがあるので、
    #   SNAP_KM 以内の端点を同じ点とみなす（代表 = 最初に見つかった端点）
    reps = []
    def rep(p):
        for r in reps:
            if km(r, p) <= SNAP_KM:
                return key(r)
        reps.append(p)
        return key(p)
    adj = defaultdict(list)  # 端点 → [(相手の端点, 流路, 向き)]
    for s in ss:
        c = s['curve']
        ka, kb = rep(c[0]), rep(c[-1])
        L = sum(km(c[i], c[i + 1]) for i in range(len(c) - 1))
        adj[ka].append((kb, s, False, L))
        adj[kb].append((ka, s, True, L))
    # 節点の標高は、節点の位置（RiverNode の position）に最も近い端点へ（流路の向きと節点の始終の対応に頼らない）
    ele = {}
    for s in ss:
        for nid in (s['a'], s['b']):
            if nid and nid in nodes and nodes[nid][0] and nodes[nid][1] is not None:
                ele[rep(nodes[nid][0])] = nodes[nid][1]
    ends = [k for k, v in adj.items() if len(v) == 1]
    # 河口（下流端）= mouthHint に最も近い端点
    mouth = min(ends, key=lambda k: km(k, hint))
    # 河口から各点までの距離（Dijkstra）→ 最も遠い端点 = 源流
    dist, prev = {mouth: 0.0}, {}
    pq = [(0.0, mouth)]
    while pq:
        d, u = heapq.heappop(pq)
        if d > dist[u]:
            continue
        for v, s, rev, L in adj[u]:
            nd = d + L
            if nd < dist.get(v, 1e18):
                dist[v], prev[v] = nd, (u, s, rev)
                heapq.heappush(pq, (nd, v))
    src = max((k for k in ends if k in dist), key=lambda k: dist[k])
    # 網のつながり（河口と同じ成分に入らなかった流路の数 = 本流の経路には使えない）
    comp = len({id(s) for k in dist for _, s, _, _ in adj[k]})
    # 源流 → 河口の点列
    out, names = [], defaultdict(int)
    v = src
    while v != mouth:
        u, s, rev = prev[v]
        c = s['curve']  # u→v の向き：rev=False なら c[0]=u
        seg = c if not rev else c[::-1]  # u → v
        seg = seg[::-1]  # v → u（上流 → 下流）
        names[s['name']] += 1
        e0, e1 = ele.get(rep(seg[0])), ele.get(rep(seg[-1]))
        n = len(seg)
        for i, p in enumerate(seg):
            if out and i == 0:
                continue
            e = None
            if i == 0:
                e = e0
            elif i == n - 1:
                e = e1
            out.append([p[0], p[1], e])
        v = u
    # 標高の補間（節点の標高を流路沿いに線形補間）
    sacc = [0.0]
    for i in range(1, len(out)):
        sacc.append(sacc[-1] + km(out[i - 1], out[i]))
    known = [i for i, p in enumerate(out) if p[2] is not None]
    for a, b in zip(known, known[1:]):
        for i in range(a + 1, b):
            t = (sacc[i] - sacc[a]) / max(1e-9, sacc[b] - sacc[a])
            out[i][2] = out[a][2] + (out[b][2] - out[a][2]) * t
    for i in range(0, known[0]):
        out[i][2] = out[known[0]][2]
    for i in range(known[-1] + 1, len(out)):
        out[i][2] = out[known[-1]][2]
    return dict(points=[[round(p[0], 6), round(p[1], 6), round(p[2], 1)] for p in out], lengthKm=round(sacc[-1], 2),
                segments=len(ss), segmentsConnectedToMouth=comp, usedSegments=sum(names.values()), w05Names=dict(names),
                mouth=list(mouth), source=list(src), mouthElevationM=ele.get(mouth), mouthHintKm=round(km(mouth, hint), 2))


def main():
    files = {'33': sys.argv[1], '34': sys.argv[2]}
    parsed = {k: parse(v) for k, v in files.items()}
    rivers = []
    for t in TARGETS:
        st, nd = parsed[t['pref']]
        r = main_stem(st, nd, t['ric'], t['mouthHint'])
        rivers.append({'id': t['id'], 'name': t['name'], 'ric': t['ric'], **r})
        print(t['name'], r['lengthKm'], 'km', len(r['points']), 'pts', 'source', r['source'], 'mouth', r['mouth'], 'hint', r['mouthHintKm'], 'km', 'conn', r['segmentsConnectedToMouth'], '/', r['segments'], 'used', r['usedSegments'], 'ele', r['points'][0][2], r['points'][-1][2])
    out = {'_comment': 'extract_w05_08.py の出力。points = [lat, lon, 節点標高から補間した標高 m]（源流 → 河口）',
           'source': '国土数値情報（河川データ）W05-08（2008 年度・岡山県 33 / 広島県 34）（国土交通省）（https://nlftp.mlit.go.jp/ksj/）を加工して作成',
           'rivers': rivers}
    json.dump(out, open(os.path.join(HERE, 'w05_setouchi_rivers.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))


if __name__ == '__main__':
    main()
