#!/usr/bin/env python3
"""
【Phase 4F-4】京都 5 河川（鴨川・桂川・宇治川・木津川・大堰川）を既存の水域データ・1km 地形へ組み込む
=====================================================================================================
usage: python3 tools/kyoto_rivers/build_kyoto_rivers.py [--dry-run]

入力  tools/kyoto_rivers/w05_kyoto_rivers.json（extract_w05.py：国土数値情報 W05 の本流の中心線と節点標高）
      data/water.json・data/terrain/hi/h_*.bin（Phase 4F-3.1 baseline）
出力  data/water.json（rivers に 5 本を追加・淀川を三川合流から下流に短縮）
      data/terrain/hi/h_*.bin（京都周辺のチャンクだけ：新しい 5 河川の河床の掘り下げ・旧淀川上流の誤った谷の復元）
      docs/phase4f4_river_build.json（処理の記録）

既存の河川の仕組み（js/water.js・tools/water.py v4）をそのまま使う：
  ・中心線 + 点ごとの水面標高 [m]・川幅 [km]（water.json の points）→ js/water.js が全河川 1 つのリボンに結合（draw call は増えない）
  ・水面は上流→下流に単調に下がる（isotonic 回帰）。陸の河川の水面の下限 9m（water.py RIVER_LAND_LEVEL）
  ・1km 地形は「水面 − 6m」の河床まで、中心線から 川幅/2 + 0.55km を掘り、外側 0.4〜1km でなだらかに戻す（water.py _carve_along の v4 と同じ式）
  ・点列は water.py simplify（水平 0.05km・水面 1.5m）で間引く

名称区間（大堰川 / 桂川）：W05 では全区間が「桂川」（河川法上の名称）。京都府の資料・河川の一般的な区分に従い
  上桂川（源流〜日吉ダム）は描かない（scope 外）／ 大堰川 = 日吉ダム直下 → 渡月橋 ／ 桂川 = 渡月橋 → 三川合流
  （保津峡の区間は地元で保津川とも呼ばれるが、新しいラベルは追加しない）
宇治川：W05 で RIN = 宇治川 の区間（滋賀県境・天ヶ瀬の上流 → 三川合流）だけを描く。上流の瀬田川（滋賀県）は指定外の河川なので
  描かない（W05 滋賀県データは琵琶湖との接続関係の確認だけに使う）。水面は他の 4 河川と同じく W05 の節点標高から作る。
淀川：既存の線は琵琶湖の出口から山科・醍醐を通って三川合流へ向かう誤った経路だったので、三川合流より上流を外し
  （宇治川に置き換え）、上流側で旧経路に沿って掘られていた谷（新しい 5 河川の回廊の外）だけを周囲の地形から補間して埋め戻す。
  三川合流より下流（大阪側）の点は 1 つも変えない。
"""
import json, math, os, sys, hashlib
import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
from water import simplify, isotonic_decreasing, smoothstep, RIVER_EPS, RIVER_CORE_DEM, RIVER_LAND_LEVEL, CELL_REACH  # noqa: E402

KM_PER_DEG = 6371.0088 * math.pi / 180
LON0, LAT0 = 132.5, 31.0
STEP = 0.25  # km 中心線の再標本化間隔（water.py と同じ）

# 名称区間の境界（出典は REPORT_PHASE4F4_KYOTO_RIVERS.md §12）
HIYOSHI_DAM = (35.14750, 135.51694)   # 日吉ダム（水資源機構・南丹市日吉町）
TOGETSUKYO = (35.012806, 135.677722)  # 渡月橋

# 出力する 5 河川。width = 河口側（合流点）の川幅 [km]、s0 = 描かない上流の長さ [km]（川幅の漸増の起点）
#   既存の淀川は三川合流で 0.34km、河口で 0.49km。支川はそれより細く、互いに見分けられる幅にする
OUT = [
    dict(id='river-kamo', name='鴨川', nameEn='Kamo', src='kamo', width=0.22, s0=0.0, source=True),
    dict(id='river-ooi-kameoka', name='大堰川', nameEn='Ōi (Katsura)', src='katsura', cut=(HIYOSHI_DAM, TOGETSUKYO), width=0.32, s0=None, source=False),
    dict(id='river-katsura', name='桂川', nameEn='Katsura', src='katsura', cut=(TOGETSUKYO, None), width=0.32, s0=None, source=False),
    dict(id='river-uji', name='宇治川', nameEn='Uji', src='uji', namedFrom='宇治川', width=0.34, s0=200.0, source=False),
    dict(id='river-kizu', name='木津川', nameEn='Kizu', src='kizu', width=0.34, s0=48.0, source=False),
]
TARGET_NAMES = ['鴨川', '桂川', '宇治川', '木津川', '大堰川']


def ll2w(lat, lon):
    lat = np.asarray(lat, float); lon = np.asarray(lon, float)
    return (lon - LON0) * KM_PER_DEG * np.cos(np.radians(lat)), -(lat - LAT0) * KM_PER_DEG


def w2ll(x, z):
    lat = LAT0 - np.asarray(z) / KM_PER_DEG
    return lat, LON0 + np.asarray(x) / (KM_PER_DEG * np.cos(np.radians(lat)))


def arclen(P):
    return np.concatenate([[0], np.cumsum(np.hypot(*np.diff(P, axis=0).T))])


def resample(P, vals, step=STEP):
    s = arclen(P)
    n = max(2, int(math.ceil(s[-1] / step)) + 1)
    u = np.linspace(0, s[-1], n)
    Q = np.stack([np.interp(u, s, P[:, 0]), np.interp(u, s, P[:, 1])], 1)
    return Q, [np.interp(u, s, v) for v in vals], u


def fill_none(e):
    e = np.array([np.nan if v is None else v for v in e], float)
    ok = np.isfinite(e)
    idx = np.arange(len(e))
    return np.interp(idx, idx[ok], e[ok])


# ---------------------------------------------------------------------------
# 1km 地形（hi チャンク）のモザイク
# ---------------------------------------------------------------------------
class HiMosaic:
    def __init__(self, root, cx0, cx1, cz0, cz1):
        m = json.load(open(os.path.join(root, 'data/terrain/manifest.json')))
        self.root = root
        self.X0, self.Z0, self.CH, self.S = m['grid']['x0'], m['grid']['z0'], m['grid']['chunkKm'], m['hi']['samples']
        self.have = {(c[0], c[1]) for c in m['hi']['chunks']}
        self.cx0, self.cx1, self.cz0, self.cz1 = cx0, cx1, cz0, cz1
        CH = self.CH
        # 頂点 g = cx*CH + (i-1)（i = 0..S-1）。範囲内の全頂点
        self.gx0, self.gz0 = cx0 * CH - 1, cz0 * CH - 1
        nx, nz = (cx1 - cx0 + 1) * CH + 3, (cz1 - cz0 + 1) * CH + 3
        self.H = np.zeros((nz, nx), np.int32)
        self.orig = {}
        for cz in range(cz0, cz1 + 1):
            for cx in range(cx0, cx1 + 1):
                if (cx, cz) not in self.have:
                    raise SystemExit(f'hi chunk {cx}_{cz} missing')
                d = np.fromfile(self._path(cx, cz), '<i2').reshape(self.S, self.S)
                self.orig[(cx, cz)] = d.copy()
                j0, i0 = cz * CH - 1 - self.gz0, cx * CH - 1 - self.gx0
                self.H[j0:j0 + self.S, i0:i0 + self.S] = d
        self.H0 = self.H.copy()
        gz, gx = np.mgrid[0:nz, 0:nx]
        self.X = self.X0 + (gx + self.gx0) * 1.0
        self.Z = self.Z0 + (gz + self.gz0) * 1.0
        # 範囲の外周 2 頂点は書き換えない（範囲外のチャンクの縁と食い違わないように）
        self.frozen = np.zeros(self.H.shape, bool)
        self.frozen[:2, :] = self.frozen[-2:, :] = self.frozen[:, :2] = self.frozen[:, -2:] = True

    def _path(self, cx, cz):
        return os.path.join(self.root, f'data/terrain/hi/h_{cx}_{cz}.bin')

    def sample(self, x, z):
        fx = (np.asarray(x) - self.X0) - self.gx0
        fz = (np.asarray(z) - self.Z0) - self.gz0
        return ndimage.map_coordinates(self.H.astype(float), [fz, fx], order=1, mode='nearest')

    def write(self, dry):
        changed = []
        CH = self.CH
        for (cx, cz), d0 in self.orig.items():
            j0, i0 = cz * CH - 1 - self.gz0, cx * CH - 1 - self.gx0
            d = self.H[j0:j0 + self.S, i0:i0 + self.S]
            if np.any(d != d0):
                if d.min() < -32768 or d.max() > 32767:
                    raise SystemExit('int16 overflow')
                n = int(np.sum(d != d0))
                changed.append({'chunk': f'h_{cx}_{cz}.bin', 'verticesChanged': n,
                                'md5Before': hashlib.md5(d0.astype('<i2').tobytes()).hexdigest(),
                                'md5After': hashlib.md5(d.astype('<i2').tobytes()).hexdigest()})
                if not dry:
                    d.astype('<i2').tofile(self._path(cx, cz))
        return changed


def carve_along(T, P, p, hw, s_src):
    """tools/water.py WaterBuilder._carve_along の v4（実 DEM）と同じ式を HiMosaic に適用。変更した頂点数・最大掘削量を返す"""
    tree = cKDTree(P)
    reach_max = hw.max() + CELL_REACH + 8.0
    bx0, bz0 = P.min(0) - reach_max
    bx1, bz1 = P.max(0) + reach_max
    win = (T.X >= bx0) & (T.X <= bx1) & (T.Z >= bz0) & (T.Z <= bz1) & ~T.frozen
    q = np.stack([T.X[win], T.Z[win]], 1)
    d, k = tree.query(q, distance_upper_bound=reach_max)
    ok = np.isfinite(d)
    h = T.H[win].astype(np.float64)
    kk, dd, hv = k[ok], d[ok], h[ok]
    p_loc = ndimage.minimum_filter1d(p, size=9, mode='nearest')
    bed = p_loc[kk] - RIVER_EPS
    core = hw[kk] + RIVER_CORE_DEM
    R = np.clip(0.4 + np.abs(hv - bed) / 1500.0, 0.4, 1.0)
    s = smoothstep((dd - core) / R)
    target = np.where(dd <= core, bed, bed + (hv - bed) * s)
    target = np.maximum(target, hv - (40.0 + 40.0 * s_src[kk]))  # 源流付近は浅く（water.py と同じ）
    target = np.maximum(target, 1.0)
    fill = np.minimum(np.maximum(hv, target), hv + 25.0)
    new = np.where(hv >= bed, np.minimum(hv, target), np.where(hv > 0, fill, hv))
    new = np.round(new)
    h[ok] = new
    before = T.H[win].copy()
    T.H[win] = h.astype(np.int32)
    diff = before - T.H[win]
    return int(np.sum(diff != 0)), float(diff.max()) if diff.size else 0.0, float(np.percentile(diff[diff != 0], 95)) if np.any(diff != 0) else 0.0


def ensure_visible(T, jobs, margin=1.0, rounds=6):
    """1km 格子の補間（中心線から最大 0.7km 離れた頂点も使う）で、掘った後も中心線上の地形が水面より高くなる所が残る。
    その点を含むセルの 4 頂点のうち高い頂点だけを河床（±1km の最低水面 − 6m）まで下げる（川が地下へ消えて見えないように）"""
    S0 = T.H.copy()
    for _ in range(rounds):
        hit = 0
        for o, P2, p2, hw, s_src in jobs:
            hc = T.sample(P2[:, 0], P2[:, 1])
            bad = np.nonzero(hc > p2 - margin)[0]
            p_loc = ndimage.minimum_filter1d(p2, size=9, mode='nearest')
            for k in bad:
                fx = (P2[k, 0] - T.X0) - T.gx0
                fz = (P2[k, 1] - T.Z0) - T.gz0
                i, j = int(np.floor(fx)), int(np.floor(fz))
                bed = p_loc[k] - RIVER_EPS
                for jj, ii in ((j, i), (j, i + 1), (j + 1, i), (j + 1, i + 1)):
                    if T.frozen[jj, ii] or T.H[jj, ii] <= 0:
                        continue
                    if T.H[jj, ii] > bed:
                        T.H[jj, ii] = int(round(max(bed, 1.0)))
                        hit += 1
        if not hit:
            break
    d = S0 - T.H
    return int(np.sum(d != 0)), int(d.max()) if np.any(d) else 0


def laplace_fill(T, region, iters=4000):
    """region の頂点を周囲（region の外）の地形から調和補間（ラプラス方程式の Jacobi 反復）で埋める"""
    H = T.H.astype(np.float64)
    # 初期値：region の外の値の距離加重（最寄り）
    idx = ndimage.distance_transform_edt(region, return_distances=False, return_indices=True)
    H[region] = H[tuple(i[region] for i in idx)]
    for _ in range(iters):
        nb = (np.roll(H, 1, 0) + np.roll(H, -1, 0) + np.roll(H, 1, 1) + np.roll(H, -1, 1)) / 4
        H[region] = nb[region]
    before = T.H.copy()
    T.H[region] = np.round(H[region]).astype(np.int32)
    return before


def main():
    dry = '--dry-run' in sys.argv
    W05 = {r['id']: r for r in json.load(open(os.path.join(HERE, 'w05_kyoto_rivers.json'), encoding='utf-8'))['rivers']}
    water_path = os.path.join(ROOT, 'data/water.json')
    water = json.load(open(water_path, encoding='utf-8'))
    if any(r['id'] in {o['id'] for o in OUT} for r in water['rivers']):
        raise SystemExit('already applied (water.json has the Kyoto rivers). Start from the Phase 4F-3.1 baseline.')
    log = {'tool': 'tools/kyoto_rivers/build_kyoto_rivers.py', 'rivers': [], 'yodo': {}, 'terrain': {}}

    # ---- 各水系の中心線（0.25km）・水面・川幅 ----
    sys_data = {}
    for key, r in W05.items():
        pts = r['points']
        named = next((o['namedFrom'] for o in OUT if o['src'] == key and o.get('namedFrom')), None)
        if named:
            # 最後の「指定外の名前の区間」の後ろから（＝その名前が下流端まで続く区間だけ）
            runs = r['nameRuns']
            bad = [j for j, (_, n) in enumerate(runs) if n != named]
            k0 = runs[bad[-1] + 1][0] if bad else 0
            pts = pts[k0:]
            log.setdefault('namedCut', {})[key] = {'fromPoint': k0, 'start': pts[0][:2], 'droppedNames': sorted({n for i, n in runs if n != named})}
        P = np.stack(ll2w([p[0] for p in pts], [p[1] for p in pts]), 1)
        ele = fill_none([p[2] for p in pts])
        Q, (e,), s = resample(P, [ele])
        p = np.maximum(isotonic_decreasing(e), RIVER_LAND_LEVEL)
        p = np.minimum.accumulate(p)
        sys_data[key] = dict(P=Q, p=p, s=s, ele=e)

    # 合流点で支川の水面が本川より低くならないように（水が支川へ登って見えない）
    def main_p_at(key, pt):
        d = np.hypot(*(sys_data[key]['P'] - pt).T)
        return sys_data[key]['p'][int(np.argmin(d))]
    kamo = sys_data['kamo']
    jp = main_p_at('katsura', kamo['P'][-1])
    kamo['p'] = np.maximum(kamo['p'], jp)
    for key in ('katsura', 'kizu'):
        jp = main_p_at('uji', sys_data[key]['P'][-1])
        sys_data[key]['p'] = np.maximum(sys_data[key]['p'], jp)

    def idx_near(P, ll):
        x, z = ll2w(*ll)
        return int(np.argmin(np.hypot(P[:, 0] - x, P[:, 1] - z)))

    out_rivers = []
    carve_jobs = []
    for o in OUT:
        D = sys_data[o['src']]
        P, p, s = D['P'], D['p'], D['s']
        a, b = 0, len(P) - 1
        if o.get('cut'):
            c0, c1 = o['cut']
            a = idx_near(P, c0) if c0 else 0
            b = idx_near(P, c1) if c1 else len(P) - 1
        # 川幅：水系全体の源流（描かない上流を含む）からの位置で漸増（water.py の式：0.15 + (W - 0.15) u^0.7）
        L = s[-1]
        s0 = o['s0'] if o['s0'] is not None else 0.0
        u = (s + s0) / (L + s0)
        width = 0.15 + (o['width'] - 0.15) * np.power(u, 0.7)
        seg = slice(a, b + 1)
        P2, p2, w2, s2 = P[seg], p[seg], width[seg], s[seg]
        # 源流からの距離（源流付近は浅く掘る）。源流ではない始点（湖・ダム・府県境）は十分大きく
        s_src = s2 - s2[0] if o['source'] else s2 + 1000.0
        carve_jobs.append((o, P2, p2, w2 / 2, s_src))
        simp = simplify(np.column_stack([P2, p2, w2]), 0.05, 1.5)
        la, lo = w2ll(simp[:, 0], simp[:, 1])
        rv = {'id': o['id'], 'name': o['name'], 'nameEn': o['nameEn'], 'type': 'river', 'widthKm': o['width'],
              'lengthKm': round(float(arclen(P2)[-1]), 1), 'source': 'MLIT KSJ W05 (国土数値情報 河川)',
              'points': [[round(float(la[i]), 5), round(float(lo[i]), 5), round(float(simp[i, 2]), 1), round(float(simp[i, 3]), 3)] for i in range(len(simp))]}
        out_rivers.append(rv)
        log['rivers'].append({'id': o['id'], 'name': o['name'], 'lengthKm': rv['lengthKm'], 'w05LengthKm': round(float(s2[-1] - s2[0]), 1), 'points': len(rv['points']),
                              'start': rv['points'][0][:2], 'end': rv['points'][-1][:2],
                              'surfaceM': [rv['points'][0][2], rv['points'][-1][2]], 'widthKm': [rv['points'][0][3], rv['points'][-1][3]],
                              'w05ElevationM': [round(float(D['ele'][a]), 1), round(float(D['ele'][b]), 1)]})

    # ---- 淀川：三川合流より上流を外す（大阪側の点は変えない） ----
    yodo = next(r for r in water['rivers'] if r['id'] == 'river-yodo')
    yp = yodo['points']
    jll = W05['uji']['points'][-1][:2]  # 三川合流（W05 で宇治川・木津川が合わさる節点）
    jx, jz = ll2w(*jll)
    yP = np.stack(ll2w([q[0] for q in yp], [q[1] for q in yp]), 1)
    dj = np.hypot(yP[:, 0] - jx, yP[:, 1] - jz)
    cut = int(np.argmin(dj))
    # 合流点より上流側（東）の点は捨て、合流点より下流の最初の点から使う
    first = cut + 1 if (yP[cut, 0] > jx) else cut
    old_upper = yP[:first]
    new_pts = [[round(jll[0], 5), round(jll[1], 5), RIVER_LAND_LEVEL, yp[first][3]]] + yp[first:]
    log['yodo'] = {'pointsBefore': len(yp), 'pointsAfter': len(new_pts), 'removedUpstreamPoints': first,
                   'keptPointsUnchanged': yp[first:] == new_pts[1:], 'newStart': new_pts[0][:2],
                   'oldStart': yp[0][:2], 'lengthKmBefore': yodo['lengthKm']}
    yodo['points'] = new_pts
    sY = arclen(np.stack(ll2w([q[0] for q in new_pts], [q[1] for q in new_pts]), 1))
    yodo['lengthKm'] = round(float(sY[-1]), 1)
    log['yodo']['lengthKmAfter'] = yodo['lengthKm']

    # ---- 1km 地形 ----
    allP = np.vstack([j[1] for j in carve_jobs] + [old_upper])
    m = json.load(open(os.path.join(ROOT, 'data/terrain/manifest.json')))
    X0, Z0, CH = m['grid']['x0'], m['grid']['z0'], m['grid']['chunkKm']
    pad = 14.0
    cx0, cx1 = int((allP[:, 0].min() - pad - X0) // CH), int((allP[:, 0].max() + pad - X0) // CH)
    cz0, cz1 = int((allP[:, 1].min() - pad - Z0) // CH), int((allP[:, 1].max() + pad - Z0) // CH)
    T = HiMosaic(ROOT, cx0, cx1, cz0, cz1)

    # (0) 源流から描く川（鴨川）：1km 格子では表せない狭い源流の谷（雲ケ畑）で、掘っても水面が地形の 10m 以上下に隠れる
    #     区間は描かない（地下へ消えて見えないように）。試しに掘った結果で、隠れる区間の終わりを描画の始点にする
    H_save = T.H.copy()
    for jdx, (o, P2, p2, hw, s_src) in enumerate(carve_jobs):
        if not o['source']:
            continue
        carve_along(T, P2, p2, hw, s_src)
        d = p2 - T.sample(P2[:, 0], P2[:, 1])
        head = np.nonzero(d < -10.0)[0]
        start = int(head.max()) + 1 if len(head) and head.max() < len(P2) // 3 else 0
        if start:
            o['trimHeadKm'] = round(float(s_src[start] - s_src[0]), 2)  # W05 の流路長での距離
            carve_jobs[jdx] = (o, P2[start:], p2[start:], hw[start:], s_src[start:])
            ri = next(i for i, r in enumerate(out_rivers) if r['id'] == o['id'])
            P3, p3, w3 = P2[start:], p2[start:], hw[start:] * 2
            simp = simplify(np.column_stack([P3, p3, w3]), 0.05, 1.5)
            la, lo = w2ll(simp[:, 0], simp[:, 1])
            out_rivers[ri]['points'] = [[round(float(la[i]), 5), round(float(lo[i]), 5), round(float(simp[i, 2]), 1), round(float(simp[i, 3]), 3)] for i in range(len(simp))]
            out_rivers[ri]['lengthKm'] = round(float(arclen(P3)[-1]), 1)
            lg = next(x for x in log['rivers'] if x['id'] == o['id'])
            lg.update({'lengthKm': out_rivers[ri]['lengthKm'], 'points': len(simp), 'start': out_rivers[ri]['points'][0][:2],
                       'surfaceM': [out_rivers[ri]['points'][0][2], out_rivers[ri]['points'][-1][2]],
                       'widthKm': [out_rivers[ri]['points'][0][3], out_rivers[ri]['points'][-1][3]], 'trimHeadKm': o['trimHeadKm'],
                       'trimReason': '源流の狭い谷（1km 格子で表せない）で水面が地形の 10m 以上下になる区間は描かない'})
    T.H[:] = H_save

    # (1) 旧淀川上流の誤った谷を埋め戻す：旧経路から 1.8km 以内（旧 _carve_along の core 0.55km + 川幅/2 + 戻し幅 1km）かつ
    #     新しい 5 河川の中心線から 1.8km より遠い（新しい谷の回廊は 2) で掘る）陸の頂点
    trO = cKDTree(old_upper)
    trN = cKDTree(np.vstack([j[1] for j in carve_jobs]))
    dO, _ = trO.query(np.stack([T.X.ravel(), T.Z.ravel()], 1), distance_upper_bound=5)
    dN, _ = trN.query(np.stack([T.X.ravel(), T.Z.ravel()], 1), distance_upper_bound=5)
    dO, dN = dO.reshape(T.H.shape), dN.reshape(T.H.shape)
    region = (dO <= 1.8) & (dN > 1.8) & (T.H > 0) & ~T.frozen
    before = laplace_fill(T, region)
    dfill = (T.H - before)[region]
    log['terrain']['oldYodoValleyRestore'] = {'vertices': int(region.sum()), 'raisedMaxM': int(dfill.max()) if dfill.size else 0,
                                             'raisedMeanM': round(float(dfill.mean()), 1) if dfill.size else 0,
                                             'loweredVertices': int(np.sum(dfill < 0))}

    # (2) 新しい 5 河川の河床
    log['terrain']['carve'] = []
    for o, P2, p2, hw, s_src in carve_jobs:
        n, mx, p95 = carve_along(T, P2, p2, hw, s_src)
        log['terrain']['carve'].append({'id': o['id'], 'name': o['name'], 'verticesChanged': n, 'cutMaxM': round(mx, 0), 'cutP95M': round(p95, 0)})

    n_fix, max_fix = ensure_visible(T, carve_jobs)
    log['terrain']['visibilityPass'] = {'verticesLowered': n_fix, 'maxLoweredM': max_fix}

    # 地形より上に浮く所が無いか（水面 ≥ 中心線上の地形の高さ − 許容 0.5m を確認：水面は地形より上、河床は水面の 6m 下）
    checks = []
    for o, P2, p2, hw, s_src in carve_jobs:
        hc = T.sample(P2[:, 0], P2[:, 1])
        above = p2 - hc  # 正 = 水面が地形より上（川が見える）
        checks.append({'id': o['id'], 'name': o['name'], 'minSurfaceMinusTerrainM': round(float(above.min()), 1),
                       'pointsTerrainAboveWater': int(np.sum(above < 0))})
    log['terrain']['surfaceCheck'] = checks
    log['terrain']['chunks'] = T.write(dry)

    # ---- water.json ----
    water['rivers'] += out_rivers
    water['license'] = water['license'] + ' 鴨川・桂川・大堰川・宇治川・木津川の流路（Phase 4F-4）: 出典：国土数値情報（河川データ）（国土交通省）（https://nlftp.mlit.go.jp/ksj/）を加工して作成。'
    log['addedRivers'] = [o['name'] for o in OUT]
    log['additionalRivers'] = []
    if not dry:
        with open(water_path, 'w', encoding='utf-8') as f:
            json.dump(water, f, ensure_ascii=False, separators=(',', ':'))
        json.dump(log, open(os.path.join(ROOT, 'docs/phase4f4_river_build.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(json.dumps(log, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
