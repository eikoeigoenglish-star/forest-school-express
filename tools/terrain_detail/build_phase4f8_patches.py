#!/usr/bin/env python3
"""Phase 4F-8 Regional Map Fidelity Patch — 詳細地形パッチ 4 つの生成（開発時だけ。ブラウザは使わない）

既存の v10 / v17 詳細地形パッチ（data/terrain/detail/）と **同じデータ形式・同じ読み込み・同じ 1.2 km のなじませ** で、
次の 4 地域だけを追加する（5 地域目は作らない）。

  kawasaki-yokohama-miura  川崎・横浜・横須賀・三浦半島（北辺は既存 tokyo-bay パッチの南辺に接する）
  shizuoka                 静岡市 清水区・駿河区（清水港・三保半島・安倍川河口・駿河湾岸）
  nagoya                   名古屋市南部・名古屋港（港湾の埋立地・伊勢湾奥）
  southern-okinawa         沖縄本島南部（那覇・豊見城・糸満・南城・知念）

データ（v17 の osaka-bay / hakata-bay / hiroshima-bay と同じ組み合わせ）
  海岸線（陸／海）: 国土数値情報 行政区域 N03（2020-01-01, 国土交通省）の市区町村ポリゴンの和集合（全精度）。
                    取得元は N03 を ogr2ogr でそのまま GeoJSON 化したミラー（github.com/niiyz/JapanCityGeoJson, geojson/<pref>/<code>.json）。
  陸の標高      : 既存の 1 km 地形（data/terrain/hi/*.bin = Copernicus DEM GLO-90）を 3 次補間。1 km 格子点の値は変えない。
                    海岸から 0.4 km の範囲だけ build_terrain.py と同じ「下限 2→10 m」でなじませ、海面 0 m を横切る位置を実際の海岸に合わせる。
  海底          : build_terrain.py と同じ合成式（海岸からの距離）。1 km 地形でも海だった所は、浅い方を採る。
  外周          : 1.2 km で 1 km 地形（tokyo-bay と接する辺は tokyo-bay パッチの高さ）へなじませる。

使い方
  python3 -I tools/terrain_detail/build_phase4f8_patches.py --n03 <N03 GeoJSON のディレクトリ> [--root .] [--write]
  --write なしは統計だけ（data/ を書き換えない）。
"""
import argparse
import glob
import json
import math
import os
import sys

import numpy as np
from scipy import ndimage

try:
    import shapely
    from shapely.geometry import shape, box
    from shapely.ops import unary_union
except ImportError:  # pragma: no cover
    sys.exit("shapely が必要です: pip install shapely")

LON0, LAT0 = 132.5, 31.0
R_KM = 6371.0088
KM_PER_DEG = R_KM * math.pi / 180
BLEND_KM = 1.2
SEA_FLOOR = -250
LOW_FLOOR_COAST, LOW_FLOOR_IN, LOW_FLOOR_KM = 2.0, 10.0, 1.5  # build_terrain.py と同じ
COAST_TAPER_KM = 0.15  # v17 は 0.4。1 km 地形は既に Natural Earth の海岸で 0.6 km なじませ済みなので、二重に削らないよう狭める（摩文仁・三浦・久能の海岸崖を残す）
SOURCE = (
    "coastline: MLIT 国土数値情報 行政区域 N03 (2020-01-01)（市区町村ポリゴンの和集合・全精度）; "
    "elevation: existing 1 km terrain (Copernicus DEM GLO-90) + coast-distance shaping; Phase 4F-8"
)

# ---------------------------------------------------------------------------
# 対象 4 地域（ワールド座標 km の矩形。x0 / z0 = 北西の角、step = 頂点間隔）
#   codes: N03 の市区町村コード（窓に掛かる全市区町村。窓の外は切り取る）
# ---------------------------------------------------------------------------
TOKYO_BAY_MAXZ = -524.3 + 211 * 0.1  # 既存 tokyo-bay パッチの南辺（terrain.js の maxZ と同じ浮動小数）

REGIONS = [
    {
        "id": "kawasaki-yokohama-miura",
        "name": "川崎・横浜・横須賀・三浦半島（川崎港・京浜運河・横浜港・本牧・根岸・八景島・横須賀・観音崎・猿島・三浦半島・城ヶ島・相模湾側の葉山〜長者ヶ崎）",
        "regionTag": "Kawasaki-Yokohama-Miura",
        "x0": 636.5, "x1": 661.5, "z0": TOKYO_BAY_MAXZ, "z1": -458.0, "step": 0.12,
        "codes": [str(c) for c in list(range(14101, 14119)) + list(range(14131, 14138))]
        + ["14201", "14204", "14205", "14208", "14210", "14301", "13111", "12226"],
        "neighbor": "tokyo-bay",
        "dropOffshoreIslets": False,
    },
    {
        "id": "shizuoka",
        "name": "静岡市 清水区・駿河区（清水港・三保半島・折戸湾・興津・久能海岸・大浜・安倍川河口・用宗）",
        "regionTag": "Shizuoka",
        "x0": 533.5, "x1": 553.0, "z0": -452.1, "z1": -432.5, "step": 0.08,
        "codes": ["22101", "22102", "22103", "22212"],
        "neighbor": None,
        "dropOffshoreIslets": False,
    },
    {
        "id": "nagoya",
        "name": "名古屋市南部・名古屋港（金城ふ頭・ガーデンふ頭・潮見・空見・飛島・弥富ふ頭・東海市の埋立地・庄内川／新川河口・伊勢湾奥）",
        "regionTag": "Nagoya",
        "x0": 388.5, "x1": 404.3, "z0": -461.0, "z1": -444.3, "step": 0.08,
        "codes": [str(c) for c in range(23101, 23117)] + ["23222", "23216", "23235", "23237", "23425", "23427", "23223", "23229"],
        "neighbor": None,
        "dropOffshoreIslets": False,
    },
    {
        "id": "southern-okinawa",
        "name": "沖縄本島南部（那覇・那覇港・那覇空港・瀬長島・豊見城・糸満・喜屋武岬・八重瀬・南城・奥武島・知念岬・与那原・浦添の南部）",
        "regionTag": "Southern Okinawa Main Island",
        "x0": -486.5, "x1": -464.7, "z0": 525.9, "z1": 547.6, "step": 0.08,
        "codes": ["47201", "47205", "47208", "47210", "47212", "47215", "47326", "47327", "47328", "47329", "47348", "47350", "47362"],
        "neighbor": None,
        # 沖縄の周辺離島はスコープ外：本島（と 0.5 km 以内で橋・道路で結ばれた瀬長島・奥武島）以外の島は N03 から入れない
        # （ただし 1 km 地形に既にある陸は維持する）
        "dropOffshoreIslets": True,
    },
]
TARGET_IDS = [r["id"] for r in REGIONS]


def world_to_latlon(x, z):
    lat = LAT0 - z / KM_PER_DEG
    lon = LON0 + x / (KM_PER_DEG * np.cos(np.radians(lat)))
    return lat, lon


def latlon_to_world(lat, lon):
    return (lon - LON0) * KM_PER_DEG * math.cos(math.radians(lat)), -(lat - LAT0) * KM_PER_DEG


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


class OneKm:
    """既存の 1 km 地形（terrain.js の getHeightMeters と同じ双線形。hi が無い所は 4 km 粗データ）"""

    def __init__(self, root):
        m = json.load(open(os.path.join(root, "data/terrain/manifest.json")))
        g = m["grid"]
        self.x0, self.z0, self.chunk = g["x0"], g["z0"], g["chunkKm"]
        self.S = m["hi"]["samples"]
        self.hset = {(c[0], c[1]) for c in m["hi"]["chunks"]}
        self.dir = os.path.join(root, "data/terrain", m["hi"]["dir"])
        self.cache = {}
        self.coarse = np.fromfile(os.path.join(root, "data/terrain", m["coarse"]["file"]), dtype="<i2").reshape(m["coarse"]["nz"], m["coarse"]["nx"]).astype(np.float64)
        self.cstep = m["coarse"]["stepKm"]

    def chunk_data(self, cx, cz):
        k = (cx, cz)
        if k not in self.cache:
            self.cache[k] = np.fromfile(os.path.join(self.dir, f"h_{cx}_{cz}.bin"), dtype="<i2").reshape(self.S, self.S).astype(np.float64) if k in self.hset else None
        return self.cache[k]

    def at(self, x, z, tri=False):
        """tri=False: terrain.js の getHeightMeters と同じ双線形。tri=True: 1 km タイルのメッシュ面（三角形分割、対角線 (i+1,j)-(i,j+1)）"""
        x = np.asarray(x, dtype=np.float64)
        z = np.asarray(z, dtype=np.float64)
        out = np.empty(np.broadcast(x, z).shape)
        X, Z = np.broadcast_arrays(x, z)
        lx, lz = X - self.x0, Z - self.z0
        CX, CZ = np.floor(lx / self.chunk).astype(int), np.floor(lz / self.chunk).astype(int)
        for cx, cz in {(a, b) for a, b in zip(CX.ravel(), CZ.ravel())}:
            sel = (CX == cx) & (CZ == cz)
            hd = self.chunk_data(cx, cz)
            if hd is None:
                fx, fz = lx[sel] / self.cstep, lz[sel] / self.cstep
                i, j = np.floor(fx).astype(int), np.floor(fz).astype(int)
                tx, tz = fx - i, fz - j
                C = self.coarse
                cl = lambda a, n: np.clip(a, 0, n - 1)
                a = C[cl(j, C.shape[0]), cl(i, C.shape[1])]
                b = C[cl(j, C.shape[0]), cl(i + 1, C.shape[1])]
                c = C[cl(j + 1, C.shape[0]), cl(i, C.shape[1])]
                d = C[cl(j + 1, C.shape[0]), cl(i + 1, C.shape[1])]
            else:
                fx = (lx[sel] - cx * self.chunk) + 1
                fz = (lz[sel] - cz * self.chunk) + 1
                i = np.minimum(self.S - 2, np.floor(fx).astype(int))
                j = np.minimum(self.S - 2, np.floor(fz).astype(int))
                tx, tz = fx - i, fz - j
                a, b, c, d = hd[j, i], hd[j, i + 1], hd[j + 1, i], hd[j + 1, i + 1]
            if tri:
                out[sel] = np.where(tx + tz <= 1, a + (b - a) * tx + (c - a) * tz, d + (c - d) * (1 - tx) + (b - d) * (1 - tz))
            else:
                out[sel] = (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz
        return out

    def lattice(self, xa, xb, za, zb):
        """1 km 格子点（チャンクの頂点）の値を並べた配列と、その原点。3 次補間用"""
        i0, i1 = int(math.floor(xa - self.x0)) - 2, int(math.ceil(xb - self.x0)) + 2
        j0, j1 = int(math.floor(za - self.z0)) - 2, int(math.ceil(zb - self.z0)) + 2
        xs = self.x0 + np.arange(i0, i1 + 1)
        zs = self.z0 + np.arange(j0, j1 + 1)
        XX, ZZ = np.meshgrid(xs, zs)
        return self.at(XX, ZZ), xs[0], zs[0]


class Patch:
    """既存の詳細パッチ（tokyo-bay など）の高さ（terrain.js の patchAt / getHeightMeters と同じ双線形）"""

    def __init__(self, root, p):
        self.p = p
        W = p["nx"] + 2
        self.d = np.fromfile(os.path.join(root, "data/terrain/detail", p["file"]), dtype="<i2").reshape(p["nz"] + 2, W).astype(np.float64)
        self.maxX = p["x0"] + (p["nx"] - 1) * p["step"]
        self.maxZ = p["z0"] + (p["nz"] - 1) * p["step"]

    def contains(self, x, z):
        p = self.p
        return (x >= p["x0"]) & (x <= self.maxX) & (z >= p["z0"]) & (z <= self.maxZ)

    def at(self, x, z, tri=False):
        p = self.p
        W = p["nx"] + 2
        fx = (x - p["x0"]) / p["step"] + 1
        fz = (z - p["z0"]) / p["step"] + 1
        i = np.clip(np.floor(fx).astype(int), 0, W - 2)
        j = np.clip(np.floor(fz).astype(int), 0, p["nz"])
        tx, tz = fx - i, fz - j
        d = self.d
        a, b, c, e = d[j, i], d[j, i + 1], d[j + 1, i], d[j + 1, i + 1]
        if tri:
            return np.where(tx + tz <= 1, a + (b - a) * tx + (c - a) * tz, e + (c - e) * (1 - tx) + (b - e) * (1 - tz))
        return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + e * tx) * tz


def load_land(n03_dir, codes, win_ll):
    """窓（lon/lat の外接矩形 + 余白）に掛かる N03 市区町村ポリゴンの和集合"""
    geoms, used, rings = [], [], 0
    for c in codes:
        f = os.path.join(n03_dir, f"{c}.json")
        if not os.path.exists(f):
            continue
        d = json.load(open(f))
        for ft in d["features"]:
            g = shape(ft["geometry"])
            if not g.is_valid:
                g = shapely.make_valid(g)  # N03 の一部はリングの並びが不正（穴の帰属）→ 形は変えずに修復
            if not g.intersects(win_ll):
                continue
            g = g.intersection(win_ll)
            g = shapely.union_all([x for x in getattr(g, "geoms", [g]) if x.geom_type in ("Polygon", "MultiPolygon")]) if g.geom_type == "GeometryCollection" else g
            if g.is_empty:
                continue
            geoms.append(g)
            used.append(f"{c} {ft['properties'].get('N03_003') or ''}{ft['properties'].get('N03_004') or ''}")
    land = unary_union(geoms).buffer(0)
    polys = [land] if land.geom_type == "Polygon" else list(land.geoms)
    rings = sum(1 + len(p.interiors) for p in polys)
    return land, sorted(set(used)), rings


def all_codes_intersecting(n03_dir, win_ll):
    """手元の N03 全ファイルのうち、窓に掛かる市区町村コード（scope 確認用）"""
    hit = []
    for f in sorted(glob.glob(os.path.join(n03_dir, "*.json"))):
        d = json.load(open(f))
        for ft in d["features"]:
            g = shape(ft["geometry"])
            if not g.is_valid:
                g = shapely.make_valid(g)
            if g.intersects(win_ll):
                hit.append(os.path.basename(f)[:-5])
                break
    return hit


def river_carve(root, X, Z, H, land):
    """パッチ内の河川リボン（data/water.json）の下を「水面 - 2 m」まで掘る（v10 / v17 と同じ）。河川データは変えない"""
    w = json.load(open(os.path.join(root, "data/water.json")))
    n = 0
    touched = []
    xmin, xmax, zmin, zmax = X.min(), X.max(), Z.min(), Z.max()
    for r in w["rivers"]:
        pts = [(*latlon_to_world(p[0], p[1]), p[2], p[3]) for p in r["points"]]
        if not any(xmin - 1 <= x <= xmax + 1 and zmin - 1 <= z <= zmax + 1 for x, z, _, _ in pts):
            continue
        touched.append(r["id"])
        for (ax, az, al, aw), (bx, bz, bl, bw) in zip(pts[:-1], pts[1:]):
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
    return n, touched


def build(root, n03_dir, R, onekm, neighbors, base_fn=None):
    """base_fn（【MapSeto】で追加・省略時は従来どおり）: (X, Z, LAT, LON, base_1km, land) -> 陸の標高の元にする配列。Phase 4F-8 の 4 地域は渡さない"""
    step = R["step"]
    nx = int(round((R["x1"] - R["x0"]) / step)) + 1
    nz = int(round((R["z1"] - R["z0"]) / step)) + 1
    x0, z0 = R["x0"], R["z0"]
    maxX, maxZ = x0 + (nx - 1) * step, z0 + (nz - 1) * step
    # 縁 1 サンプル付きの格子（i = -1..nx, j = -1..nz）
    xs = x0 + np.arange(-1, nx + 1) * step
    zs = z0 + np.arange(-1, nz + 1) * step
    X, Z = np.meshgrid(xs, zs)
    LAT, LON = world_to_latlon(X, Z)
    pad = 0.02
    win_ll = box(LON.min() - pad, LAT.min() - pad, LON.max() + pad, LAT.max() + pad)

    covered = all_codes_intersecting(n03_dir, win_ll)
    land_geom, used, n_rings = load_land(n03_dir, sorted(set(R["codes"]) | set(covered)), win_ll)
    missing = sorted(set(covered) - {u.split()[0] for u in used})

    land = shapely.contains_xy(land_geom, LON.ravel(), LAT.ravel()).reshape(X.shape)

    # 1 km 地形（3 次補間）と、外周でなじませる相手（1 km 地形 / 接するパッチ）
    lat_g, lx0, lz0 = onekm.lattice(xs[0], xs[-1], zs[0], zs[-1])
    base = ndimage.map_coordinates(lat_g, [Z - lz0, X - lx0], order=3, mode="nearest")
    if base_fn is not None:  # 【MapSeto】
        base = base_fn(X, Z, LAT, LON, base, None)
    # なじませる相手は「実際に描かれているメッシュの面」（1 km タイルの三角形）。双線形だと山地で数十 m ずれ、切り抜き線に隙間が見える
    outer = onekm.at(X, Z, tri=True)
    nb = neighbors.get(R.get("neighbor"))
    if nb is not None:
        # 接するパッチの範囲を少しだけ外まで（境界上で一致させる）
        sel = (X >= nb.p["x0"]) & (X <= nb.maxX) & (Z <= nb.maxZ + 1e-6) & (Z >= nb.p["z0"])
        sel_edge = (X >= nb.p["x0"]) & (X <= nb.maxX) & (np.abs(Z - nb.maxZ) < BLEND_KM + step)
        # 東西の辺（とその外の縁サンプル）は 1 km 地形に接するので、tokyo-bay 寄せは掛けない（角で 1 km 地形と一致させる）
        sel_edge &= (X > x0 + 1e-6) & (X < maxX - 1e-6)
        # 境界より南（パッチ内）でも、なじませる相手は「tokyo-bay の南辺の値」を南へ延ばしたもの
        Zc = np.minimum(Z, nb.maxZ)
        outer = np.where(sel_edge | sel, nb.at(X, Zc, tri=True), outer)
    old_land = onekm.at(X, Z) > 0

    # 本島以外の島（沖縄）：N03 から入れない。ただし 1 km 地形に既にある陸は維持する
    dropped_islets = 0
    if R["dropOffshoreIslets"]:
        lab, nlab = ndimage.label(land)
        sizes = ndimage.sum(np.ones_like(lab), lab, index=np.arange(1, nlab + 1))
        main = int(np.argmax(sizes)) + 1
        near_main = ndimage.binary_dilation(lab == main, iterations=int(math.ceil(0.5 / step)))
        for k in range(1, nlab + 1):
            if k == main:
                continue
            comp = lab == k
            if (comp & near_main).any():
                continue  # 瀬長島・奥武島（本島から 0.5 km 以内・橋／道路で結ばれる）
            if (comp & old_land).any():
                continue  # 既存表示の維持
            land[comp] = False
            dropped_islets += 1

    # 海岸からの距離（km）
    d_land = ndimage.distance_transform_edt(land) * step  # 陸：海までの距離
    d_sea = ndimage.distance_transform_edt(~land) * step  # 海：陸までの距離

    floor = LOW_FLOOR_COAST + (LOW_FLOOR_IN - LOW_FLOOR_COAST) * smoothstep(0, LOW_FLOOR_KM, d_land)
    taper = smoothstep(0, COAST_TAPER_KM, d_land)
    h_land = floor + (np.maximum(base, floor) - floor) * taper
    sea_syn = -np.minimum(-SEA_FLOOR, 4 + d_sea * 7.0 + np.clip(d_sea - 20, 0, None) * 8)
    h_sea = np.where(base < -1, np.maximum(base, sea_syn), sea_syn)
    h_sea = np.minimum(h_sea, -2.0)
    H = np.where(land, h_land, h_sea)

    carved, rivers = river_carve(root, X, Z, H, land)

    # 外周 1.2 km のなじませ
    d_edge = np.minimum.reduce([X - x0, maxX - X, Z - z0, maxZ - Z])
    w = smoothstep(0, BLEND_KM, np.maximum(d_edge, 0))
    Hf = w * H + (1 - w) * outer
    Hi = np.clip(np.round(Hf), SEA_FLOOR, 4000).astype("<i2")

    # 外周の頂点：隣に描かれるメッシュの面より必ず高くする（crack 対策）。
    #   隣の面（1 km タイル / tokyo-bay）は切り抜き線で途切れるだけで壁が無いので、パッチの縁が少しでも低いと下が透けて細い線に見える。
    #   縁が高ければ、外から見た段差はパッチのスカートが覆う。頂点間でタイルの折れ目が縁より上に出ないよう、両隣の区間の最大値 + 1 m にする。
    def ref(xq, zq):
        r = onekm.at(xq, zq, tri=True)
        if nb is not None:
            on_nb = (xq > x0 + 1e-6) & (xq < maxX - 1e-6) & (np.abs(zq - nb.maxZ) < 1e-6) & (xq >= nb.p["x0"]) & (xq <= nb.maxX)
            if on_nb.any():
                r = np.where(on_nb, nb.at(xq, np.minimum(zq, nb.maxZ), tri=True), r)
        return r
    lifted = 0
    lifts = []
    rows = [(1, "z"), (nz, "z"), (1, "x"), (nx, "x")]  # 縁付き配列の index：1 / n が外周
    t17 = np.linspace(0, 1, 17)
    for idx, axis in rows:
        if axis == "z":
            xv, zv, cur = X[idx, 1:nx + 1], Z[idx, 1:nx + 1], Hi[idx, 1:nx + 1].astype(float)
        else:
            xv, zv, cur = X[1:nz + 1, idx], Z[1:nz + 1, idx], Hi[1:nz + 1, idx].astype(float)
        xq = xv[:-1, None] + (xv[1:, None] - xv[:-1, None]) * t17
        zq = zv[:-1, None] + (zv[1:, None] - zv[:-1, None]) * t17
        rq = ref(xq, zq)
        h = np.maximum(cur, np.ceil(ref(xv, zv)) + 1)  # 頂点は面 + 1 m 以上
        for _ in range(20):  # 線分の途中でタイルの折れ目が上に出る所だけ、両端を不足分だけ上げる
            deficit = (rq - (h[:-1, None] + (h[1:, None] - h[:-1, None]) * t17)).max(axis=1)
            bad = deficit > -0.25
            if not bad.any():
                break
            up = np.ceil(np.where(bad, deficit + 0.5, 0))
            h[:-1] = np.maximum(h[:-1], h[:-1] + up)
            h[1:] = np.maximum(h[1:], h[1:] + up)
        lifts.append((idx, axis, h - cur))
        lifted += int((h != cur).sum())
    # 持ち上げは外周の 1 列だけだと陰影（法線）の線になるので、内側 0.6 km にかけてなだらかに減らす（縁の外のサンプルも同じだけ上げる）
    LIFT_KM = 0.6
    Lf = np.zeros(Hi.shape)
    for idx, axis, L in lifts:
        if axis == "z":
            dist = np.abs(Z[:, 0] - Z[idx, 0])  # 行ごとの距離
            inward = (Z[:, 0] - Z[idx, 0]) * (1 if idx == 1 else -1)
            f = np.where(inward < 0, 1.0, np.clip(1 - dist / LIFT_KM, 0, 1))
            prof = np.concatenate([[L[0]], L, [L[-1]]])
            Lf = np.maximum(Lf, f[:, None] * prof[None, :])
        else:
            dist = np.abs(X[0, :] - X[0, idx])
            inward = (X[0, :] - X[0, idx]) * (1 if idx == 1 else -1)
            f = np.where(inward < 0, 1.0, np.clip(1 - dist / LIFT_KM, 0, 1))
            prof = np.concatenate([[L[0]], L, [L[-1]]])
            Lf = np.maximum(Lf, prof[:, None] * f[None, :])
    Hi = np.clip(Hi.astype(float) + np.ceil(Lf), SEA_FLOOR, 4000).astype("<i2")

    # ---- 検証（内側 = なじませ帯の外） ----
    inner = (d_edge >= BLEND_KM) & (d_edge <= 1e9)
    core = np.zeros_like(inner)
    core[1:-1, 1:-1] = True
    overlap_land_as_sea = int((inner & land & (Hi <= 0)).sum())
    overlap_sea_as_land = int((inner & ~land & (Hi > 0)).sum())
    edge_mask = core & (np.abs(d_edge) < 1e-6)
    disc = np.abs(Hi.astype(float)[edge_mask] - outer[edge_mask])
    # crack = 縁の頂点の間（1/16 間隔）で、隣のメッシュの面が縁の線分より上に出る箇所の数
    cracks = 0
    lip = 0.0
    for idx, axis in rows:
        if axis == "z":
            hv = Hi[idx, 1:nx + 1].astype(float); xv = X[idx, 1:nx + 1]; zv = Z[idx, 1:nx + 1]
        else:
            hv = Hi[1:nz + 1, idx].astype(float); xv = X[1:nz + 1, idx]; zv = Z[1:nz + 1, idx]
        t = np.linspace(0, 1, 17)
        xq = xv[:-1, None] + (xv[1:, None] - xv[:-1, None]) * t; zq = zv[:-1, None] + (zv[1:, None] - zv[:-1, None]) * t
        hq = hv[:-1, None] + (hv[1:, None] - hv[:-1, None]) * t
        rq = ref(xq, zq)
        cracks += int((hq < rq - 1e-6).sum())
        lip = max(lip, float((hq - rq).max()))
    # 外周の 1 段内側との段差（なじませが急すぎないか）
    grad_x = np.abs(np.diff(Hi.astype(float), axis=1)).max()
    grad_z = np.abs(np.diff(Hi.astype(float), axis=0)).max()
    # 海岸線の点数（陸／海の境の辺の数）
    lc = land[1:-1, 1:-1]
    coast_edges = int((lc[:, 1:] != lc[:, :-1]).sum() + (lc[1:, :] != lc[:-1, :]).sum())
    polys = [land_geom] if land_geom.geom_type == "Polygon" else list(land_geom.geoms)
    coast_pts = int(sum(len(p.exterior.coords) + sum(len(i.coords) for i in p.interiors) for p in polys))

    lat_c, lon_c = world_to_latlon(np.array([x0, maxX, x0, maxX]), np.array([z0, z0, maxZ, maxZ]))
    entry = {
        "id": R["id"],
        "name": R["name"],
        "lat": [round(float(lat_c.min()), 4), round(float(lat_c.max()), 4)],
        "lon": [round(float(lon_c.min()), 4), round(float(lon_c.max()), 4)],
        "x0": x0, "z0": z0, "step": step, "nx": nx, "nz": nz,
        "file": f"{R['id']}.bin",
        "suppressLakes": [],
        "maxDistKm": 260,
        "colorJitter": "1km-lattice",
        "clipInsetKm": 0.05,
        "source": SOURCE,
        "phase": "4F-8",
        "regionTag": R["regionTag"],
        "stats": {
            "landRatio": round(float(land[1:-1, 1:-1].mean()), 3),
            "maxM": int(Hi.max()),
            "riverCarvedVertices": carved,
            "oldLandRatio": round(float(old_land[1:-1, 1:-1].mean()), 3),
            "n03Rings": n_rings,
        },
    }
    report = {
        "id": R["id"],
        "regionTag": R["regionTag"],
        "window": {"x0": x0, "z0": z0, "maxX": round(maxX, 4), "maxZ": round(maxZ, 4), "lat": entry["lat"], "lon": entry["lon"],
                   "widthKm": round(maxX - x0, 2), "heightKm": round(maxZ - z0, 2)},
        "stepKm": step,
        "vertices": nx * nz,
        "verticesWithSkirt": nx * nz + 2 * nx + 2 * nz,
        "triangles": 2 * (nx - 1) * (nz - 1) + 2 * 2 * ((nx - 1) + (nz - 1)),
        "bytes": int(Hi.nbytes),
        "n03Municipalities": used,
        "n03MunicipalitiesInWindowButNotUsed": missing,
        "n03Rings": n_rings,
        "coastlinePointsN03": coast_pts,
        "coastlineGridEdges": coast_edges,
        "landRatioNew": entry["stats"]["landRatio"],
        "landRatioOld1km": entry["stats"]["oldLandRatio"],
        "landToSeaVertices": int((core & old_land & ~land).sum()),
        # 旧 1 km 地形で海岸から 3 km 以上内陸だったのに水域になった頂点（N03 の取りこぼし検出。実在の水域＝藤前干潟・京浜運河などでも出る）
        "newInlandWaterVertices": int((core & ~land & (ndimage.distance_transform_edt(old_land) * step > 3.0)).sum()),
        "seaToLandVertices": int((core & ~old_land & land).sum()),
        "riversTouched": rivers,
        "riverCarvedVertices": carved,
        "droppedOffshoreIslets": dropped_islets,
        "landWaterInvalidOverlap": overlap_land_as_sea + overlap_sea_as_land,
        "landWaterInvalidOverlapDetail": {"n03LandBelowSea": overlap_land_as_sea, "n03SeaAboveSea": overlap_sea_as_land},
        "edgeLiftedVertices": lifted,
        "terrainCracks": cracks,
        "edgeLipMaxM": round(lip, 2),
        "boundaryDiscontinuityMaxM": round(float(disc.max()), 3) if disc.size else 0.0,
        "boundaryDiscontinuityMeanM": round(float(disc.mean()), 3) if disc.size else 0.0,
        "boundarySamples": int(edge_mask.sum()),
        "maxNeighbourStepM": float(max(grad_x, grad_z)),
        "nan": int(np.isnan(Hf).sum()),
        "infinity": int(np.isinf(Hf).sum()),
        "minM": int(Hi.min()),
        "maxM": int(Hi.max()),
    }
    return entry, Hi, report


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--n03", required=True)
    ap.add_argument("--root", default=".")
    ap.add_argument("--write", action="store_true")
    ap.add_argument("--report", default=None)
    a = ap.parse_args()
    root = a.root
    man_path = os.path.join(root, "data/terrain/detail/manifest.json")
    man = json.load(open(man_path))
    existing = [p for p in man["patches"] if p["id"] not in TARGET_IDS]
    neighbors = {p["id"]: Patch(root, p) for p in existing}
    onekm = OneKm(root)

    # 既存パッチと重ならないこと（接するのは可）
    def overlaps(R, p):
        mx, mz = p["x0"] + (p["nx"] - 1) * p["step"], p["z0"] + (p["nz"] - 1) * p["step"]
        return R["x0"] < mx and p["x0"] < R["x1"] and R["z0"] < mz and p["z0"] < R["z1"]

    out = {"regions": []}
    entries = []
    for R in REGIONS:
        bad = [p["id"] for p in existing if overlaps(R, p)]
        if bad:
            sys.exit(f"{R['id']} が既存パッチ {bad} と重なる")
        entry, Hi, rep = build(root, a.n03, R, onekm, neighbors)
        entries.append(entry)
        out["regions"].append(rep)
        print(json.dumps({k: rep[k] for k in ("id", "vertices", "triangles", "bytes", "n03Rings", "landRatioNew", "landRatioOld1km", "landToSeaVertices", "newInlandWaterVertices", "seaToLandVertices", "riversTouched", "riverCarvedVertices", "droppedOffshoreIslets", "landWaterInvalidOverlap", "boundaryDiscontinuityMaxM", "terrainCracks", "edgeLipMaxM", "edgeLiftedVertices", "maxNeighbourStepM", "nan", "infinity", "minM", "maxM", "n03MunicipalitiesInWindowButNotUsed")}, ensure_ascii=False))
        if a.write:
            Hi.tofile(os.path.join(root, "data/terrain/detail", entry["file"]))
    if a.write:
        man["patches"] = existing + entries
        man["_comment_phase4f8"] = (
            "Phase 4F-8: kawasaki-yokohama-miura / shizuoka / nagoya / southern-okinawa は tools/terrain_detail/build_phase4f8_patches.py"
            "（海岸線 = 国土数値情報 N03 2020、標高 = 既存の 1km 地形。v17 の osaka-bay などと同じ方式）"
        )
        txt = json.dumps(man, ensure_ascii=False, indent=1)
        open(man_path, "w").write(txt)
    if a.report:
        json.dump(out, open(a.report, "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
