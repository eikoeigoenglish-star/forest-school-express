#!/usr/bin/env python3
"""
【Phase 4F-4】国土数値情報（河川）W05 → 京都 5 河川の本流の中心線（tools/kyoto_rivers/w05_kyoto_rivers.json）
=====================================================================================================
入力（リポジトリには含めない。国土数値情報ダウンロードサービスから取得）
  W05-09_26.xml（京都府）・W05-09_25.xml（滋賀県）  … JPGIS 2.1 / JGD2000 (B, L)
  usage: python3 tools/kyoto_rivers/extract_w05.py <W05-09_26.xml> <W05-09_25.xml>

抽出するのは次の 4 本の「本流」だけ（流路 GB02 を端点でつないだ網の、下流端から最も遠い源流までの経路）
  鴨川   RIC 8606040182（京都府）              … 雲ケ畑 → 下鳥羽（桂川合流）
  桂川   RIC 8606040167（京都府）              … 広河原 → 三川合流（大堰川 / 桂川への分割は build_kyoto_rivers.py）
  宇治川 RIC 8606040001 のうち RIN = 瀬田川 / 宇治川（滋賀県・京都府） … 琵琶湖の出口 → 三川合流
         （瀬田川の区間は接続関係の確認用。描画は build_kyoto_rivers.py が RIN = 宇治川 の区間だけにする：nameRuns）
  木津川 RIC 8606040371（京都府）              … 京都府境（南山城村）→ 三川合流
支流・名称不明の流路・他の河川は出力しない（Phase 4F-4 の scope = 5 河川だけ）。
各点の標高は、流路の始点・終点の節点（GB03）の標高 ELE [m] を流路に沿って線形補間した値。

出典：国土数値情報（河川データ）（国土交通省）（https://nlftp.mlit.go.jp/ksj/）を加工して作成
"""
import sys, json, math, heapq, collections, os
import xml.etree.ElementTree as ET

KSJ = '{http://nlftp.mlit.go.jp/ksj/schemas/ksj-app}'
JPS = '{http://www.gsi.go.jp/GIS/jpgis/standardSchemas}'


def parse(path, pref):
    pts, curves, segs, nodes = {}, {}, [], {}
    for _, el in ET.iterparse(path, events=('end',)):
        t = el.tag
        if t == JPS + 'GM_Point':
            c = el.find('.//DirectPosition.coordinate')
            if c is not None:
                pts[el.get('id')] = tuple(map(float, c.text.split()))
            el.clear()
        elif t == JPS + 'GM_Curve':
            arr = []
            for col in el.iter('GM_PointArray.column'):
                ind = col.find(JPS + 'GM_Position.indirect')
                if ind is not None:
                    arr.append(('ref', ind.find('GM_PointRef.point').get('idref')))
                else:
                    arr.append(('xy', tuple(map(float, col.find('.//DirectPosition.coordinate').text.split()))))
            curves[el.get('id')] = arr
            el.clear()
        elif t == KSJ + 'GB02':
            g = lambda n: el.find(KSJ + n)
            segs.append({'id': f'{pref}:{el.get("id")}', 'ric': g('RIC').text, 'name': g('RIN').text, 'odc': g('ODC').text,
                         'loc': g('LOC').get('idref'), 'sos': g('SOS').get('idref'), 'eos': g('EOS').get('idref')})
            el.clear()
        elif t == KSJ + 'GB03':
            nodes[el.get('id')] = {'pos': el.find(KSJ + 'POS').get('idref'), 'ele': float(el.find(KSJ + 'ELE').text)}
            el.clear()
    for s in segs:
        s['line'] = [pts[v] if k == 'ref' else v for k, v in curves[s['loc']]]
        s['sosEle'] = nodes[s['sos']]['ele'] if s['sos'] in nodes else None
        s['eosEle'] = nodes[s['eos']]['ele'] if s['eos'] in nodes else None
        s['pref'] = pref
    return segs


def km(a, b):
    return math.hypot((b[0] - a[0]) * 110.95, (b[1] - a[1]) * 111.32 * math.cos(math.radians(35)))


def plen(L):
    return sum(km(a, b) for a, b in zip(L, L[1:]))


def mainstem(sel, mouth_hint, tol_km):
    """流路網（端点を tol_km 以内で同一の節点とみなす）で、河口側の端点から最も遠い端点＝源流までの経路。上流→下流の点列"""
    reps = []

    def key(p):
        for r in reps:
            if km(r, p) < tol_km:
                return r
        reps.append((p[0], p[1]))
        return reps[-1]

    G = collections.defaultdict(list)
    for s in sel:
        a, b = key(s['line'][0]), key(s['line'][-1])
        G[a].append((b, s, False))
        G[b].append((a, s, True))
    mouth = min(G, key=lambda n: km(n, mouth_hint))
    D, prev, q = {mouth: 0.0}, {}, [(0.0, mouth)]
    while q:
        d, u = heapq.heappop(q)
        if d > D[u]:
            continue
        for v, s, rev in G[u]:
            nd = d + plen(s['line'])
            if nd < D.get(v, 1e18):
                D[v], prev[v] = nd, (u, s, rev)
                heapq.heappush(q, (nd, v))
    src = max(D, key=D.get)
    out, v = [], src
    while v != mouth:  # src → mouth の向きにたどる（prev は mouth 側の節点）
        u, s, rev = prev[v]
        # s は u–v を結ぶ。上流（v）→ 下流（u）の向きの点列と標高
        line, e0, e1 = (s['line'], s['sosEle'], s['eosEle']) if rev else (s['line'][::-1], s['eosEle'], s['sosEle'])
        out.append((s, line, e0, e1))
        v = u
    pts, segids, names = [], [], []
    for s, line, e0, e1 in out:
        L = plen(line) or 1e-9
        acc = 0.0
        for k, p in enumerate(line):
            if k:
                acc += km(line[k - 1], p)
            if pts and k == 0:
                continue
            e = None if e0 is None or e1 is None else e0 + (e1 - e0) * acc / L
            pts.append([round(p[0], 6), round(p[1], 6), None if e is None else round(e, 1)])
            names.append(s['name'])
        segids.append(s['id'])
    runs = [[0, names[0]]]
    for i, n in enumerate(names):
        if n != runs[-1][1]:
            runs.append([i, n])
    return pts, segids, runs


SPEC = [
    # id, 名称, 抽出条件, 河口側の目安（三川合流・桂川合流）, 端点の同一視 [km]
    ('kamo', '鴨川', lambda s: s['ric'] == '8606040182' and s['pref'] == 26, (34.930, 135.735), 0.03),
    ('katsura', '桂川', lambda s: s['ric'] == '8606040167' and s['pref'] == 26, (34.885, 135.690), 0.03),
    # 宇治川は府県境・三川合流付近で流路の端点が最大 0.35km 離れている（W05 の流路分割）ので 0.4km で接続
    ('uji', '宇治川', lambda s: s['ric'] == '8606040001' and s['name'] in ('宇治川', '瀬田川'), (34.883, 135.680), 0.4),
    ('kizu', '木津川', lambda s: s['ric'] == '8606040371' and s['pref'] == 26, (34.884, 135.681), 0.03),
]

if __name__ == '__main__':
    segs = parse(sys.argv[1], 26) + parse(sys.argv[2], 25)
    out = {'_comment': '国土数値情報（河川）W05（京都府 26・滋賀県 25、JGD2000）から tools/kyoto_rivers/extract_w05.py で抽出した本流の中心線。points = [lat, lon, ELE m（節点の標高を流路沿いに線形補間）]。上流 → 下流。',
           'source': '出典：国土数値情報（河川データ）（国土交通省）（https://nlftp.mlit.go.jp/ksj/）を加工して作成。W05-09_26 / W05-09_25（2009）',
           'rivers': []}
    for rid, name, f, mouth, tol in SPEC:
        sel = [s for s in segs if f(s)]
        pts, ids, runs = mainstem(sel, mouth, tol)
        names = collections.Counter(s['name'] for s in sel if s['id'] in set(ids))
        out['rivers'].append({'id': rid, 'name': name, 'ric': sorted({s['ric'] for s in sel})[0], 'w05Names': dict(names),
                              'segments': len(ids), 'lengthKm': round(plen([p[:2] for p in pts]), 2),
                              'nameRuns': runs,  # [点の番号, W05 の河川名 RIN]（その点から次の run まで）
                              'points': pts})
        print(f'{name}: {len(ids)} 流路 {len(pts)} 点 {plen([p[:2] for p in pts]):.1f} km  {pts[0][:2]} ({pts[0][2]} m) → {pts[-1][:2]} ({pts[-1][2]} m)  {dict(names)}')
    dst = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'w05_kyoto_rivers.json')
    json.dump(out, open(dst, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('wrote', dst, os.path.getsize(dst), 'bytes')
