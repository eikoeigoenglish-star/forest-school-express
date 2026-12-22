#!/usr/bin/env python3
"""【MapSeto】来島海峡大橋・瀬戸大橋の経路を、実際の島の並びと N03 の海岸線に合わせる（data/landmarks-v10.json の augment を書き換える）

なぜ：v10 の橋の経路は tools/terrain_detail/fit_bridges.py（現在のリポジトリには無い）が「v10 の詳細地形（DEM の 0 m = 海）」に合わせて
寄せたもの。その地形では今治市の糸山・坂出市の番の州（埋立地）が海だったため、
  ・来島海峡大橋：今治側の端が「小島」（来島海峡の中央の別の島）に寄せられ、四国本島につながっていなかった。経路の向きも実際（西南西→東北東）と違う
  ・瀬戸大橋：島の上の点が島から 10〜290 m 外れていた
地形を N03 の海岸線で作り直した（build_setouchi_patches.py）ので、橋の経路も実際の位置に戻す。

来島海峡大橋（資料：ja.wikipedia「来島海峡第一大橋」「馬島 (愛媛県)」「武志島」、気象庁 潮位観測点「今治市馬島」34°7′N 132°59′E、
  国土交通省 道路統計の橋長 第一 960 m・第二 1,515 m・第三 1,570 m、英語版 Wikipedia の中央支間 600 / 1,020 / 1,030 m と主塔 149 / 184 m）
  並び：大島（下田水）—第一大橋—武志島—第二大橋—馬島—第三大橋—今治市（糸山・小浦町）
  N03 の島の間隔（海の幅）：糸山〜馬島 0.94 km・馬島〜武志島 1.02 km・武志島〜大島 0.59 km（＝中央支間とほぼ同じ）
瀬戸大橋：島の並びは v10 と同じ（児島・下津井—櫃石島—岩黒島—羽佐島—与島—三つ子島—坂出・番の州）。島の上の点だけを N03 の島の内側へ寄せる。

usage: python3 -I tools/terrain_detail/fit_bridges_mapseto.py --n03 <N03 GeoJSON のディレクトリ> [--write]
"""
import argparse
import json
import math
import os

import shapely
from shapely.geometry import Point, box, shape
from shapely.ops import nearest_points

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
INSET_KM = 0.03  # 島・陸の点は海岸線から内側へ 30 m 以上


def land_polys(n03, codes, bb):
    out = []
    for c in codes:
        d = json.load(open(os.path.join(n03, f'{c}.json')))
        for ft in d['features']:
            g = shape(ft['geometry'])
            g = g if g.is_valid else shapely.make_valid(g)
            g = g.intersection(bb)
            out += [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon' and not p.is_empty]
    return out


def kxky(lat):
    return 111.195 * math.cos(math.radians(lat)), 111.195


def snap_inside(polys, lat, lon, poly_hint=None):
    """点を（指定の）陸の内側へ。すでに内側（海岸から INSET_KM 以上）ならそのまま。戻り値 (lat, lon, 移動 km)"""
    kx, ky = kxky(lat)
    pt = Point(lon, lat)
    poly = poly_hint or min(polys, key=lambda p: p.distance(pt))
    inner = poly.buffer(-INSET_KM / kx)
    if inner.is_empty:
        inner = poly.buffer(-INSET_KM / kx / 3)
    if inner.is_empty:
        inner = poly
    if inner.contains(pt):
        return lat, lon, 0.0
    q = nearest_points(inner, pt)[0]
    return round(q.y, 5), round(q.x, 5), round(math.hypot((q.x - lon) * kx, (q.y - lat) * ky), 3)


def fit_kurushima(n03):
    bb = box(132.95, 34.09, 133.05, 34.19)
    P = land_polys(n03, ['38202'], bb)
    pick = lambda lat, lon: min(P, key=lambda p: p.distance(Point(lon, lat)))
    main, uma, mus, osh = pick(34.10, 132.97), pick(34.117, 132.993), pick(34.122, 133.009), pick(34.13, 133.03)
    # 島と島の最も近い岸（= 吊橋の中央径間の両端の目安）
    def gap(a, b):
        pa, pb = nearest_points(a, b)
        return (pa.y, pa.x), (pb.y, pb.x)
    (m1, u1), (u2, w1), (w2, o1) = gap(main, uma), gap(uma, mus), gap(mus, osh)
    # 陸の取付部：糸山の岸から南西へ 0.35 km・大島の岸から東へ 0.35 km（地表へ下りる区間）
    kx, ky = kxky(34.115)
    def offset(p, dlat_km, dlon_km):
        return (p[0] + dlat_km / ky, p[1] + dlon_km / kx)
    path = [
        (*offset(m1, -0.22, -0.28), 'land'),   # 今治市 糸山（小浦町）
        (*m1, 'anchor'),                       # 四国側のアンカー（10A）
        (*u1, 'island'),                       # 馬島 南西岸
        (*u2, 'island'),                       # 馬島 北東岸（7A）
        (*w1, 'island'),                       # 武志島 西岸
        (*w2, 'island'),                       # 武志島 東岸
        (*o1, 'anchor'),                       # 大島側のアンカー（下田水）
        (*offset(o1, -0.05, 0.35), 'land'),    # 大島 下田水
    ]
    hint = [main, main, uma, uma, mus, mus, osh, osh]
    out, moves = [], []
    for (lat, lon, k), poly in zip(path, hint):
        if k in ('land', 'island'):
            lat2, lon2, mv = snap_inside(P, lat, lon, poly)
        else:
            lat2, lon2, mv = round(lat, 5), round(lon, 5), 0.0
        out.append([round(lat2, 5), round(lon2, 5), k])
        moves.append(mv)
    spans = [
        # 第三大橋（今治側・中央支間 1,030 m・主塔 184 m）
        {'type': 'suspension', 'towers': [0.1, 0.9], 'towerM': 184, 'deckM': 65, 'from': 1, 'to': 2},
        # 第二大橋（中央支間 1,020 m・主塔 184 m）
        {'type': 'suspension', 'towers': [0.1, 0.9], 'towerM': 184, 'deckM': 65, 'from': 3, 'to': 4},
        # 第一大橋（大島側・中央支間 600 m・主塔 149 m）
        {'type': 'suspension', 'towers': [0.12, 0.88], 'towerM': 149, 'deckM': 65, 'from': 5, 'to': 6},
    ]
    seg = lambda a, b: math.hypot((a[1] - b[1]) * kx, (a[0] - b[0]) * ky)
    lengths = [round(seg(out[i], out[i + 1]), 3) for i in range(len(out) - 1)]
    return {'path': out, 'spans': spans, 'connects': ['今治市（糸山・小浦町）', '馬島', '武志島', '大島（下田水）'],
            'lat': round(sum(p[0] for p in out) / len(out), 5), 'lon': round(sum(p[1] for p in out) / len(out), 5)}, {
            'moves': moves, 'segmentKm': lengths, 'totalKm': round(sum(lengths), 3)}


def fit_seto(n03, cur):
    bb = box(133.77, 34.29, 133.86, 34.48)
    P = land_polys(n03, ['33202', '37203', '37202'], bb)
    # 羽佐島（N03 で 0.05 km²）：岩黒島橋の南端（点 6）と与島橋の北端（点 7）。v10 の点 6 は岩黒島と羽佐島の間の海にあったので、2 点とも羽佐島の中へ
    hashima = min(P, key=lambda p: p.distance(Point(133.8115, 34.3957)))
    out, moves = [], []
    for i, (lat, lon, k) in enumerate(cur['path']):
        if i == 6:
            lat2, lon2, mv = snap_inside(P, lat, lon, hashima)  # 羽佐島の北岸側
        elif i == 7:
            nlat, nlon = cur['path'][8][:2]  # 与島の方（南東）の岸側
            lat2, lon2, _ = snap_inside(P, nlat, nlon, hashima)
            mv = round(math.hypot((lon2 - lon) * kxky(lat)[0], (lat2 - lat) * 111.195), 3)
        elif k in ('land', 'island'):
            lat2, lon2, mv = snap_inside(P, lat, lon)
            if mv > 0.35:  # 0.35 km より遠い陸には寄せない（三つ子島のような岩礁は N03 にほぼ無い → 元の位置のまま）
                lat2, lon2, mv = lat, lon, 0.0
        else:
            lat2, lon2, mv = lat, lon, 0.0
        out.append([lat2, lon2, k])
        moves.append(mv)
    return {**cur, 'path': out}, {'moves': moves}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--n03', required=True)
    ap.add_argument('--write', action='store_true')
    a = ap.parse_args()
    path = os.path.join(ROOT, 'data/landmarks-v10.json')
    d = json.load(open(path, encoding='utf-8'))
    aug = d['augment']
    k_new, k_rep = fit_kurushima(a.n03)
    s_new, s_rep = fit_seto(a.n03, aug['seto-ohashi'])
    print(json.dumps({'kurushima': {**k_new, **k_rep}, 'seto': {'path': s_new['path'], **s_rep}}, ensure_ascii=False))
    if a.write:
        aug['kurushima-bridge'] = {**{k: v for k, v in aug['kurushima-bridge'].items() if k not in ('path', 'spans', 'connects', 'lat', 'lon', 'fit')}, **k_new,
                                   'fit': 'MapSeto tools/terrain_detail/fit_bridges_mapseto.py（実際の並び 大島—武志島—馬島—今治・糸山、N03 の海岸線。旧 v10 は小島に寄せていた）'}
        aug['seto-ohashi'] = {**s_new, 'fit': 'MapSeto tools/terrain_detail/fit_bridges_mapseto.py（v10 の経路の島の上の点を N03 の島の内側へ寄せた。patch setouchi-okayama-kagawa）'}
        # 元のファイルの書式（augment の 1 件 = 1 行）を保ち、この 2 件の行だけを書き換える
        lines = open(path, encoding='utf-8').read().split('\n')
        for key in ('kurushima-bridge', 'seto-ohashi'):
            idx = [i for i, l in enumerate(lines) if l.startswith(f'  "{key}": {{')]
            assert len(idx) == 1, key
            comma = ',' if lines[idx[0]].rstrip().endswith(',') else ''
            lines[idx[0]] = f'  "{key}": ' + json.dumps(aug[key], ensure_ascii=False) + comma
        txt = '\n'.join(lines)
        json.loads(txt)  # 壊していないこと
        open(path, 'w', encoding='utf-8').write(txt)


if __name__ == '__main__':
    main()
