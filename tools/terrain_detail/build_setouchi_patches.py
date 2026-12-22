#!/usr/bin/env python3
"""【MapSeto】岡山県南部・香川県北部と瀬戸内海の島々の詳細地形、しまなみ海道の詳細地形の作り直し（開発時だけ。ブラウザは使わない）

既存の Phase 4F-8（清水区・名古屋など）/ v17（大阪湾・広島湾など）の詳細地形パッチと **同じデータ・同じ処理・同じ形式**。
処理の本体は tools/terrain_detail/build_phase4f8_patches.py の build() をそのまま呼ぶ（このファイルは対象範囲と manifest の書き換えだけ）。

  setouchi-okayama-kagawa  新規。岡山県南部（福山・笠岡・倉敷・玉野・岡山市南部・牛窓）・香川県北部（丸亀・宇多津・坂出・高松・さぬき）と
                           その間の島々（瀬戸大橋の島・塩飽諸島・笠岡諸島・直島・豊島・小豆島など）。既存の seto（v10・DEM の陸海判定）を置き換える
  shimanami                作り直し（範囲・間隔は v10 と同じ）。v10 は Copernicus DEM の「0 m = 海」で陸海を決めていたため、
                           今治市の糸山（来島海峡大橋の四国側の付け根）などの低い陸が海になっていた → 海岸線を N03 に

データ（Phase 4F-8 と同じ組み合わせ）
  海岸線（陸／海）: 国土数値情報 行政区域 N03（国土交通省）の市区町村ポリゴンの和集合（全精度）。
                    取得元は N03 を GeoJSON 化したミラー（github.com/niiyz/JapanCityGeoJson, geojson/<pref>/<code>.json）。Phase 4F-8 と同じ
  陸の標高      : Copernicus DEM GLO-90（3 秒角）が陸の所は DEM（σ = 1 画素でならして双線形）。島の山を残すため（v10 の seto / shimanami と同じ考え方）。
                  N03 で陸だが DEM では海の所（埋立地・低い岸）と海は、既存の 1 km 地形（data/terrain/hi/*.bin。MapSeto の河川の掘り下げを含む）
                  ※ Phase 4F-8 の都市部（清水区・名古屋など）は 1 km 地形だけ。違いは「陸の起伏に DEM を使う」点だけで、海岸線・海底・なじませ・形式は同じ
  海底          : build_terrain.py と同じ合成式（海岸からの距離）
  河川          : data/water.json の河川（高梁川・旭川・吉井川）の下を「水面 − 2 m」まで掘る（river_carve）
  外周          : 1.2 km で 1 km 地形へなじませる

使い方
  python3 -I tools/terrain_detail/build_setouchi_patches.py --n03 <N03 GeoJSON のディレクトリ> [--dem <Copernicus DEM のキャッシュ>] [--root .] [--write] [--report <json>]
  （DEM のタイル N34E132・N34E133・N34E134 は python3 tools/dem/copernicus.py と同じ AWS Open Data から取得）
"""
import argparse
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_phase4f8_patches as P4  # noqa: E402
import numpy as np  # noqa: E402
from scipy import ndimage  # noqa: E402

sys.path.insert(0, os.path.join(HERE, '..', 'dem'))
import copernicus as COP  # noqa: E402

DEM_SIGMA_PX = 1.0  # DEM（3 秒角 ≒ 90 m）を頂点間隔 0.15〜0.16 km で拾う前に軽くならす（DSM の建物・樹木の凹凸と折り返しを抑える）


def dem_base(cache):
    """【MapSeto】陸の標高の元：Copernicus DEM GLO-90 が陸（> 0.5 m）の所は DEM、それ以外（N03 で陸だが DEM では海＝埋立地・低い岸、と海）は 1 km 地形。
    Phase 4F-8 の都市部（1 km 地形だけ）と違い、しまなみ・瀬戸内の島々は 1 km 格子より小さい山が多いので、v10 の seto / shimanami と同じく DEM の起伏を使う。"""
    mos = COP.DemMosaic(cache)

    def fn(X, Z, LAT, LON, base, _land):
        A, top, left, dlat, dlon = mos.window(float(LAT.min()), float(LAT.max()), float(LON.min()), float(LON.max()), pad_px=6)
        ok = np.isfinite(A)
        A0 = np.where(ok, A, 0.0)
        w = ndimage.gaussian_filter(ok.astype(np.float64), DEM_SIGMA_PX)
        As = ndimage.gaussian_filter(A0.astype(np.float64), DEM_SIGMA_PX) / np.maximum(w, 1e-6)
        r = (top - LAT) / dlat - 0.5
        c = (LON - left) / dlon - 0.5
        dem = ndimage.map_coordinates(As, [r, c], order=1, mode='nearest')
        return np.where(dem > 0.5, dem, base)

    return fn

SOURCE = (
    "coastline: MLIT 国土数値情報 行政区域 N03（市区町村ポリゴンの和集合・全精度。github.com/niiyz/JapanCityGeoJson）; "
    "elevation: Copernicus DEM GLO-90 (land, sigma 1 px) / existing 1 km terrain (reclaimed land, sea) + coast-distance shaping; MapSeto"
)
OKAYAMA = ["33101", "33102", "33103", "33104", "33202", "33204", "33205", "33207", "33208", "33211", "33212", "33213", "33216", "33346", "33423", "33445", "33461"]
KAGAWA = ["37201", "37202", "37203", "37204", "37205", "37206", "37207", "37208", "37322", "37324", "37341", "37364", "37386", "37387", "37403", "37404", "37406"]


def ll(lat, lon):
    x, z = P4.latlon_to_world(lat, lon)
    return round(x, 2), round(z, 2)


def rect(lat0, lat1, lon0, lon1):
    """緯度経度の範囲を、正弦図法で必ず含む world の矩形に（西端は南の緯度・東端は北の緯度の方が内側になる）"""
    xw = min(ll(lat0, lon0)[0], ll(lat1, lon0)[0])
    xe = max(ll(lat0, lon1)[0], ll(lat1, lon1)[0])
    zn = ll(lat1, lon0)[1]
    zs = ll(lat0, lon0)[1]
    return xw, xe, zn, zs


_x0, _x1, _z0, _z1 = rect(34.24, 34.68, 133.35, 134.38)
REGIONS = [
    {
        "id": "setouchi-okayama-kagawa",
        "name": "岡山県南部・香川県北部と瀬戸内海の島々（福山・笠岡・倉敷・玉野・岡山市南部・牛窓／丸亀・宇多津・坂出・高松・さぬき／瀬戸大橋・塩飽諸島・笠岡諸島・直島・豊島・小豆島）",
        "regionTag": "Okayama-Kagawa-Setouchi",
        "x0": _x0, "x1": _x1, "z0": _z0, "z1": _z1, "step": 0.2,  # 0.16 km で 182,665 頂点。スマホ負荷のため 0.2 km（117,096 頂点）に下げた（docs/reports/REPORT_MAPSETO.md §5）
        "codes": OKAYAMA + KAGAWA + ["34207", "34205"],
        "neighbor": None,
        "dropOffshoreIslets": False,
        "replaces": ["seto", "setouchi-okayama-kagawa"],  # 作り直すときは自分自身も置き換える
        "maxDistKm": 200,
    },
    {
        # v10 の shimanami と同じ範囲・同じ間隔（x0 / z0 / nx / nz を合わせる）
        "id": "shimanami",
        "name": "しまなみ海道（尾道〜向島〜因島〜生口島〜大三島〜伯方島〜大島〜今治）",
        "regionTag": "Shimanami",
        "x0": 40.35, "x1": 40.35 + 198 * 0.15, "z0": -381.45, "z1": -381.45 + 275 * 0.15, "step": 0.15,
        "codes": ["34204", "34205", "34203", "34431", "38202", "38356"],
        "neighbor": None,
        "dropOffshoreIslets": False,
        "replaces": ["shimanami"],
        "maxDistKm": 260,
    },
]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--n03", required=True)
    ap.add_argument("--root", default=".")
    ap.add_argument("--write", action="store_true")
    ap.add_argument("--report", default=None)
    ap.add_argument("--dem", default=os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(HERE))), "src_data/dem/cop90"), help="Copernicus DEM のキャッシュ（tools/dem/copernicus.py と同じ）")
    a = ap.parse_args()
    base_fn = dem_base(a.dem)
    root = a.root
    man_path = os.path.join(root, "data/terrain/detail/manifest.json")
    man = json.load(open(man_path))
    replaced = {r for R in REGIONS for r in R["replaces"]}
    existing = [p for p in man["patches"] if p["id"] not in replaced]
    onekm = P4.OneKm(root)

    def overlaps(R, p):
        mx, mz = p["x0"] + (p["nx"] - 1) * p["step"], p["z0"] + (p["nz"] - 1) * p["step"]
        return R["x0"] < mx and p["x0"] < R["x1"] and R["z0"] < mz and p["z0"] < R["z1"]

    out = {"regions": []}
    new_entries = {}
    for R in REGIONS:
        bad = [p["id"] for p in existing if overlaps(R, p)]
        if bad:
            sys.exit(f"{R['id']} が既存パッチ {bad} と重なる")
        entry, Hi, rep = P4.build(root, a.n03, R, onekm, {}, base_fn=base_fn)
        entry.update({"source": SOURCE, "phase": "MapSeto", "maxDistKm": R["maxDistKm"]})
        old = next((p for p in man["patches"] if p["id"] == R["id"]), None)
        if old:
            rep["sameGridAsBefore"] = all(old[k] == entry[k] for k in ("x0", "z0", "step", "nx", "nz"))
        rep["replaces"] = R["replaces"]
        new_entries[R["id"]] = (entry, R["replaces"])
        out["regions"].append(rep)
        print(json.dumps({k: rep[k] for k in ("id", "vertices", "triangles", "bytes", "n03Rings", "landRatioNew", "landRatioOld1km", "landToSeaVertices", "newInlandWaterVertices", "seaToLandVertices", "riversTouched", "riverCarvedVertices", "landWaterInvalidOverlap", "boundaryDiscontinuityMaxM", "terrainCracks", "edgeLipMaxM", "edgeLiftedVertices", "maxNeighbourStepM", "nan", "infinity", "minM", "maxM", "n03MunicipalitiesInWindowButNotUsed")}, ensure_ascii=False), rep.get("sameGridAsBefore"))
        if a.write:
            Hi.tofile(os.path.join(root, "data/terrain/detail", entry["file"]))
    if a.write:
        # 置き換え：元のパッチがあった位置（配列の順番）に入れる（shader の矩形スロットの順番を保つ）。新規は末尾
        res = []
        placed = set()
        for p in man["patches"]:
            hit = next((e for e, reps in new_entries.values() if p["id"] in reps), None)
            if hit is None:
                res.append(p)
            elif hit["id"] not in placed:
                res.append(hit)
                placed.add(hit["id"])
        for e, _ in new_entries.values():
            if e["id"] not in placed:
                res.append(e)
        man["patches"] = res
        man["_comment_mapseto"] = (
            "MapSeto: setouchi-okayama-kagawa（seto を置き換え）/ shimanami（作り直し）は tools/terrain_detail/build_setouchi_patches.py"
            "（海岸線 = 国土数値情報 N03・Phase 4F-8 と同じ方式。標高は陸だけ Copernicus DEM GLO-90 の起伏を使い、海・縁は既存の 1km 地形）"
        )
        open(man_path, "w").write(json.dumps(man, ensure_ascii=False, indent=1))
        old_seto = os.path.join(root, "data/terrain/detail/seto.bin")
        if os.path.exists(old_seto):
            os.remove(old_seto)
    if a.report:
        json.dump(out, open(a.report, "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
