#!/usr/bin/env python3
"""
【MapSeto】高梁川・旭川・吉井川・太田川（＋旧太田川）を既存の水域データ・1km 地形・詳細地形へ組み込む
=====================================================================================================
usage: python3 -I tools/setouchi_rivers/build_setouchi_rivers.py [--dry-run]

入力  tools/setouchi_rivers/w05_setouchi_rivers.json（extract_w05_08.py：国土数値情報 W05-08 の本流の中心線と節点標高）
      data/water.json・data/terrain/hi/h_*.bin・data/terrain/detail/hiroshima-bay.bin
出力  data/water.json（rivers に 5 本を追加。既存の河川は 1 点も変えない）
      data/terrain/hi/h_*.bin（流域のチャンクだけ：新しい河川の河床の掘り下げ）
      data/terrain/detail/hiroshima-bay.bin（太田川・旧太田川の下だけ「水面 − 2 m」まで掘る。詳細地形の河川の掘り方 river_carve と同じ式）
      docs/mapseto_river_build.json（処理の記録）

京都 5 河川（tools/kyoto_rivers/build_kyoto_rivers.py, Phase 4F-4）と同じ仕組み・同じ関数を使う：
  ・中心線 0.25 km 再標本化、上流→下流に単調に下がる水面（isotonic 回帰）、陸の河川の水面の下限 9 m
  ・1 km 地形は「水面 − 6 m」の河床まで、中心線から 川幅/2 + 0.55 km を掘り、外側でなだらかに戻す（carve_along）
  ・掘っても水面が地形の 10 m 以上下に隠れる源流の狭い谷は描かない（京都の鴨川と同じ trimHead）
  ・点列は water.py simplify（水平 0.05 km・水面 1.5 m）で間引く
岡山南部の新しい詳細地形（build_setouchi_patches.py）は、この後に作るので、そこで河川の下を掘る（river_carve）。
"""
import hashlib
import json
import math
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'kyoto_rivers'))
from water import simplify, isotonic_decreasing, RIVER_LAND_LEVEL  # noqa: E402
from build_kyoto_rivers import ll2w, w2ll, arclen, resample, fill_none, HiMosaic, carve_along, ensure_visible  # noqa: E402

# width = 河口の川幅 [km]（既存の同じ規模の河川：江の川・四万十川 0.4、紀の川・長良川 0.45、吉野川 0.55）
OUT = [
    dict(id='river-takahashi', name='高梁川', nameEn='Takahashi', src='takahashi', width=0.45, source=True),
    dict(id='river-asahi', name='旭川', nameEn='Asahi', src='asahi', width=0.4, source=True),
    dict(id='river-yoshii', name='吉井川', nameEn='Yoshii', src='yoshii', width=0.45, source=True),
    dict(id='river-ota', name='太田川', nameEn='Ōta', src='ota', width=0.45, source=True),
    # 旧太田川：大芝水門で太田川から分かれる市内の分流（本川）。源流ではない始点なので浅く掘らない・幅は始点から一定に近く
    dict(id='river-kyu-ota', name='旧太田川', nameEn='Kyū-Ōta', src='kyu-ota', width=0.3, source=False, s0=60.0, joinMain='ota'),
]
DETAIL_CARVE = ['hiroshima-bay']  # 既存の詳細地形のうち、新しい河川が通るもの（岡山南部は新しく作るパッチの側で掘る）


def detail_carve(root, patch, rivers, dry):
    """詳細地形パッチの、新しい河川の下だけを「水面 − 2 m」まで掘る（build_phase4f8_patches.river_carve と同じ式。陸の頂点だけ）"""
    path = os.path.join(root, 'data/terrain/detail', patch['file'])
    W, Hn = patch['nx'] + 2, patch['nz'] + 2
    d0 = np.fromfile(path, '<i2').reshape(Hn, W)
    H = d0.astype(np.float64).copy()
    gz, gx = np.mgrid[0:Hn, 0:W]
    X = patch['x0'] + (gx - 1) * patch['step']
    Z = patch['z0'] + (gz - 1) * patch['step']
    land = H > 0
    n = 0
    for r in rivers:
        pts = [(*ll2w(p[0], p[1]), p[2], p[3]) for p in r['points']]
        for (ax, az, al, aw), (bx, bz, bl, bw) in zip(pts[:-1], pts[1:]):
            ax, az, bx, bz = float(ax), float(az), float(bx), float(bz)
            hw = max(aw, bw) / 2 + 0.05
            sel = (X >= min(ax, bx) - hw) & (X <= max(ax, bx) + hw) & (Z >= min(az, bz) - hw) & (Z <= max(az, bz) + hw)
            if not sel.any():
                continue
            px, pz = X[sel], Z[sel]
            vx, vz = bx - ax, bz - az
            L2 = vx * vx + vz * vz or 1e-9
            t = np.clip(((px - ax) * vx + (pz - az) * vz) / L2, 0, 1)
            dist = np.hypot(px - (ax + t * vx), pz - (az + t * vz))
            lvl = al + (bl - al) * t
            on = dist <= hw
            hs = H[sel]
            new = np.where(on & land[sel], np.minimum(hs, lvl - 2), hs)
            n += int((new < hs).sum())
            H[sel] = new
    d1 = np.round(H).astype('<i2')
    rec = {'patch': patch['id'], 'verticesChanged': int(np.sum(d1 != d0)), 'md5Before': hashlib.md5(d0.tobytes()).hexdigest(),
           'md5After': hashlib.md5(d1.tobytes()).hexdigest()}
    if not dry and rec['verticesChanged']:
        d1.tofile(path)
    return rec


def main():
    dry = '--dry-run' in sys.argv
    W05 = {r['id']: r for r in json.load(open(os.path.join(HERE, 'w05_setouchi_rivers.json'), encoding='utf-8'))['rivers']}
    water_path = os.path.join(ROOT, 'data/water.json')
    water = json.load(open(water_path, encoding='utf-8'))
    if any(r['id'] in {o['id'] for o in OUT} for r in water['rivers']):
        raise SystemExit('already applied (water.json has the Setouchi rivers).')
    log = {'tool': 'tools/setouchi_rivers/build_setouchi_rivers.py', 'rivers': [], 'terrain': {}}

    sys_data = {}
    for key, r in W05.items():
        pts = r['points']
        P = np.stack(ll2w([p[0] for p in pts], [p[1] for p in pts]), 1)
        ele = fill_none([p[2] for p in pts])
        Q, (e,), s = resample(P, [ele])
        p = np.maximum(isotonic_decreasing(e), RIVER_LAND_LEVEL)
        p = np.minimum.accumulate(p)
        sys_data[key] = dict(P=Q, p=p, s=s, ele=e)

    # 分流（旧太田川）：分かれる点の水面を本川（太田川）のその地点の水面以下に（水が本川から流れ込むように）
    for o in OUT:
        if o.get('joinMain'):
            D, M = sys_data[o['src']], sys_data[o['joinMain']]
            dd = np.hypot(*(M['P'] - D['P'][0]).T)
            k = int(np.argmin(dd))
            D['p'] = np.minimum(D['p'], M['p'][k])
            log.setdefault('branch', {})[o['id']] = {'fromMainPointKm': round(float(M['s'][k]), 2), 'gapKm': round(float(dd[k]), 3),
                                                     'mainSurfaceM': round(float(M['p'][k]), 1)}

    out_rivers, carve_jobs = [], []
    for o in OUT:
        D = sys_data[o['src']]
        P, p, s = D['P'], D['p'], D['s']
        L = s[-1]
        s0 = o.get('s0', 0.0)
        u = (s + s0) / (L + s0)
        width = 0.15 + (o['width'] - 0.15) * np.power(u, 0.7)  # water.py と同じ漸増
        s_src = s - s[0] if o['source'] else s + 1000.0
        carve_jobs.append([o, P, p, width / 2, s_src])

    # 1 km 地形
    allP = np.vstack([j[1] for j in carve_jobs])
    m = json.load(open(os.path.join(ROOT, 'data/terrain/manifest.json')))
    X0, Z0, CH = m['grid']['x0'], m['grid']['z0'], m['grid']['chunkKm']
    pad = 14.0
    cx0, cx1 = int((allP[:, 0].min() - pad - X0) // CH), int((allP[:, 0].max() + pad - X0) // CH)
    cz0, cz1 = int((allP[:, 1].min() - pad - Z0) // CH), int((allP[:, 1].max() + pad - Z0) // CH)
    T = HiMosaic(ROOT, cx0, cx1, cz0, cz1)

    # (0) 源流の狭い谷で水面が地形の 10 m 以上下に隠れる区間は描かない（京都の鴨川と同じ）
    H_save = T.H.copy()
    for job in carve_jobs:
        o, P2, p2, hw, s_src = job
        if not o['source']:
            continue
        carve_along(T, P2, p2, hw, s_src)
        d = p2 - T.sample(P2[:, 0], P2[:, 1])
        head = np.nonzero(d < -10.0)[0]
        start = int(head.max()) + 1 if len(head) and head.max() < len(P2) // 3 else 0
        if start:
            o['trimHeadKm'] = round(float(s_src[start] - s_src[0]), 2)
            job[1:] = [P2[start:], p2[start:], hw[start:], s_src[start:]]
    T.H[:] = H_save

    log['terrain']['carve'] = []
    for o, P2, p2, hw, s_src in carve_jobs:
        n, mx, p95 = carve_along(T, P2, p2, hw, s_src)
        log['terrain']['carve'].append({'id': o['id'], 'name': o['name'], 'verticesChanged': n, 'cutMaxM': round(mx, 0), 'cutP95M': round(p95, 0)})
    n_fix, max_fix = ensure_visible(T, [tuple(j) for j in carve_jobs])
    log['terrain']['visibilityPass'] = {'verticesLowered': n_fix, 'maxLoweredM': max_fix}
    checks = []
    for o, P2, p2, hw, s_src in carve_jobs:
        above = p2 - T.sample(P2[:, 0], P2[:, 1])
        checks.append({'id': o['id'], 'name': o['name'], 'minSurfaceMinusTerrainM': round(float(above.min()), 1), 'pointsTerrainAboveWater': int(np.sum(above < 0))})
    log['terrain']['surfaceCheck'] = checks
    log['terrain']['chunks'] = T.write(dry)

    for o, P2, p2, hw, s_src in carve_jobs:
        simp = simplify(np.column_stack([P2, p2, hw * 2]), 0.05, 1.5)
        la, lo = w2ll(simp[:, 0], simp[:, 1])
        rv = {'id': o['id'], 'name': o['name'], 'nameEn': o['nameEn'], 'type': 'river', 'widthKm': o['width'],
              'lengthKm': round(float(arclen(P2)[-1]), 1), 'source': 'MLIT KSJ W05-08 (国土数値情報 河川)',
              'points': [[round(float(la[i]), 5), round(float(lo[i]), 5), round(float(simp[i, 2]), 1), round(float(simp[i, 3]), 3)] for i in range(len(simp))]}
        out_rivers.append(rv)
        log['rivers'].append({'id': o['id'], 'name': o['name'], 'lengthKm': rv['lengthKm'], 'w05LengthKm': W05[o['src']]['lengthKm'], 'points': len(rv['points']),
                              'start': rv['points'][0][:2], 'end': rv['points'][-1][:2], 'trimHeadKm': o.get('trimHeadKm', 0),
                              'surfaceM': [rv['points'][0][2], rv['points'][-1][2]], 'widthKm': [rv['points'][0][3], rv['points'][-1][3]]})

    man = json.load(open(os.path.join(ROOT, 'data/terrain/detail/manifest.json'), encoding='utf-8'))
    log['detailCarve'] = [detail_carve(ROOT, p, out_rivers, dry) for p in man['patches'] if p['id'] in DETAIL_CARVE]

    water['rivers'] += out_rivers
    water['license'] = water['license'] + ' 高梁川・旭川・吉井川・太田川・旧太田川の流路（MapSeto）: 出典：国土数値情報（河川データ）（国土交通省）（https://nlftp.mlit.go.jp/ksj/）を加工して作成。'
    if not dry:
        with open(water_path, 'w', encoding='utf-8') as f:
            json.dump(water, f, ensure_ascii=False, separators=(',', ':'))
        json.dump(log, open(os.path.join(ROOT, 'docs/mapseto_river_build.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(json.dumps(log, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
