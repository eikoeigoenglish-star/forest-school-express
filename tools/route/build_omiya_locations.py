#!/usr/bin/env python3
"""build_omiya_locations.py — 【Omiya】大宮始発に合わせて 1 km ごとの現在地データと車窓景観の区間を作り直す

入力（既存）
  data/routes/shinkansen.json・journey.json・ferry-kagoshima-naha.json（build_routes.py が大宮起点で生成したもの）
  --old-locations  東京起点の旧 data/routes/locations-1km.json（git show 3ff25be 以前の版。東京 0 km・2062 行）
  --old-segments   東京起点の旧 data/scenery/segments.json
  --addresses      Geolonia「japanese-addresses」data/latest.csv（CC BY 4.0。町丁目の代表点）
  data/water.json  河川（「○○川付近」）

方法
  ・東京以西（新 km ≥ 31.3）：旧データの行は 1 km ごとにルート上の点なので、新 km k の位置は旧 km（k − Δ）の前後 2 行を
    直線補間（Δ = 大宮〜東京 31.3 km）。都道府県・市区町村・町丁目と「○○川付近」などの地名は最寄りの旧行のもの。
    鉄道の区間の端（鹿児島中央 = 旧 1325.9）は越えて補間しない。
  ・大宮〜東京（新 km < 31.3）：shinkansen.json の折れ線上の位置。都道府県・市区町村・町丁目は Geolonia の町丁目代表点の
    最寄り（旧データの作り方の「境界付近の照合と town」と同じ資料）。
  ・地名の規則（旧データと同じ）：駅 ±0.5km「○○駅」/ ±2km「○○付近」/ 川の付近 / 市区町村。
  ・次の駅・港・案内（ただ今 / まもなく / 次は）は新しい km で計算し直す。
  ・車窓景観の区間：鉄道は旧区間 +31 km（大宮〜新横浜は都心 urban）、鉄道の最後は鹿児島中央 1357 km。
    船は旧区間 +31 km（最初の区間は船旅の始まり 1358 km から）、最後は那覇 2092 km。

使い方
  python3 tools/route/build_omiya_locations.py --old-locations /tmp/old/locations-1km.json \
      --old-segments /tmp/old/segments.json --addresses /tmp/geo/latest.csv
"""
import argparse
import csv
import json
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
R = 6371.0088
ARRIVE, SOON = 3.0, 10.0


def hav(a, b, c, d):
    p1, p2 = math.radians(a), math.radians(c)
    dl, dp = math.radians(d - b), p2 - p1
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * R * math.asin(min(1, math.sqrt(h)))


def seg_dist_km(lat, lon, a, b):
    """点と線分（lat, lon）の距離（局所平面近似）"""
    kx = 111.195 * math.cos(math.radians(lat))
    ky = 111.195
    ax, ay = (a[1] - lon) * kx, (a[0] - lat) * ky
    bx, by = (b[1] - lon) * kx, (b[0] - lat) * ky
    vx, vy = bx - ax, by - ay
    l2 = vx * vx + vy * vy or 1e-12
    t = max(0.0, min(1.0, -(ax * vx + ay * vy) / l2))
    return math.hypot(ax + vx * t, ay + vy * t)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--old-locations", required=True)
    ap.add_argument("--old-segments", required=True)
    ap.add_argument("--addresses", required=True)
    a = ap.parse_args()

    shin = json.load(open(os.path.join(ROOT, "data/routes/shinkansen.json"), encoding="utf-8"))
    journey = json.load(open(os.path.join(ROOT, "data/routes/journey.json"), encoding="utf-8"))
    ferry = json.load(open(os.path.join(ROOT, "data/routes/ferry-kagoshima-naha.json"), encoding="utf-8"))
    water = json.load(open(os.path.join(ROOT, "data/water.json"), encoding="utf-8"))
    old = json.load(open(a.old_locations, encoding="utf-8"))
    old_seg = json.load(open(a.old_segments, encoding="utf-8"))

    tokyo = next(s for s in shin["stations"] if s["id"] == "tokyo")
    D = tokyo["km"]  # 31.3
    T = journey["segments"][0]["toKm"]  # 1357.2（鹿児島中央 = 鹿児島新港）
    E = journey["totalKm"]  # 2092.2
    OLD_T = old["transferKm"]
    assert abs((T - D) - OLD_T) < 1e-6, (T, D, OLD_T)
    F = {f: i for i, f in enumerate(old["fields"])}
    orows = old["rows"]

    # ---- 案内の対象（駅・港の新しい km） ----
    stations = [{"id": s["id"], "label": f"{s['name']}駅", "name": s["name"], "km": s["km"], "lat": s["routeLat"], "lon": s["routeLon"]}
                for s in shin["stations"]]
    ports = [{"id": p["id"], "label": p["name"] if p["name"].endswith("港") else f"{p['name']}港", "km": round(T + p["km"], 1)} for p in ferry["ports"]]

    def target(km, mode):
        lst = stations if mode == "rail" else ports
        t = next((x for x in lst if x["km"] >= km - ARRIVE - 1e-9), lst[-1])
        d = round(t["km"] - km, 1)
        ann = "ただ今" if abs(d) <= ARRIVE else "まもなく" if d <= SOON else "次は"
        return t, d, ann

    # ---- 新しい区間（大宮〜東京）の位置：論理 km → 幾何 km（大宮 0 ↔ 0、東京 31.3 ↔ geomKm）
    pts = shin["points"]
    cum = [0.0]
    for p, q in zip(pts, pts[1:]):
        cum.append(cum[-1] + hav(p[0], p[1], q[0], q[1]))
    g_tokyo = tokyo["geomKm"]

    def pos_new(km):
        g = km / D * g_tokyo
        i = max(0, min(len(cum) - 2, next(k for k in range(len(cum) - 1) if cum[k + 1] >= g - 1e-12)))
        t = (g - cum[i]) / max(1e-12, cum[i + 1] - cum[i])
        return pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t

    # ---- 町丁目の代表点（埼玉県・東京都のみ使う） ----
    addr = []
    with open(a.addresses, encoding="utf-8") as fh:
        for r in csv.DictReader(fh):
            if r["都道府県名"] not in ("埼玉県", "東京都"):
                continue
            try:
                addr.append((float(r["緯度"]), float(r["経度"]), r["都道府県名"], r["市区町村名"], r["大字町丁目名"]))
            except ValueError:
                pass

    def town_at(lat, lon):
        best = min(addr, key=lambda e: (e[0] - lat) ** 2 + ((e[1] - lon) * math.cos(math.radians(lat))) ** 2)
        return best[2], best[3], best[4]

    rivers = [(r["name"], [(p[0], p[1]) for p in r["points"]]) for r in water["rivers"]]

    def river_near(lat, lon, rkm):
        """最寄りの川（rkm 以内）→ (名前, 距離)"""
        best = (None, rkm)
        for name, ps in rivers:
            for p, q in zip(ps, ps[1:]):
                d = seg_dist_km(lat, lon, p, q)
                if d <= best[1]:
                    best = (name, d)
        return best if best[0] else (None, None)

    station_names = {s["name"] for s in stations}

    def place_rail(km, lat, lon, muni, old_place):
        st = min(stations, key=lambda s: abs(s["km"] - km))
        d = abs(st["km"] - km)
        if d <= 0.5:
            return f"{st['name']}駅"
        if d <= 2.0:
            return f"{st['name']}付近"
        if old_place is not None:
            # 旧データの駅由来の地名（○○駅・○○付近）は使わない。川・湖・市区町村はそのまま
            base = old_place[:-2] if old_place.endswith("付近") else old_place[:-1] if old_place.endswith("駅") else None
            if base is None or base not in station_names:
                return old_place
            return muni
        return muni  # 川は下で（旧データと同じく、1 回の渡河につき最も川に近い 1 行だけ「○○川付近」）

    # ---- 車窓景観の区間 ----
    rail_old = [g for g in old_seg["segments"] if g["startKm"] <= OLD_T]
    ship_old = [g for g in old_seg["segments"] if g["startKm"] > OLD_T]
    shift = int(math.floor(D))  # 31
    segs = []
    for i, g in enumerate(rail_old):
        ng = dict(g)
        ng["startKm"] = 0 if i == 0 else g["startKm"] + shift
        ng["endKm"] = int(math.floor(T)) if i == len(rail_old) - 1 else g["endKm"] + shift
        if i == 0:
            ng["reason"] = "大宮〜東京〜新横浜"
        segs.append(ng)
    for i, g in enumerate(ship_old):
        ng = dict(g)
        ng["startKm"] = int(math.floor(T)) + 1 if i == 0 else g["startKm"] + shift
        ng["endKm"] = int(round(E)) if i == len(ship_old) - 1 else g["endKm"] + shift
        segs.append(ng)
    for p, q in zip(segs, segs[1:]):
        assert q["startKm"] == p["endKm"] + 1, (p, q)
    scene = {}
    for g in segs:
        for k in range(g["startKm"], g["endKm"] + 1):
            scene[k] = g["sceneId"]

    # ---- 行 ----
    n = int(round(E)) + 1  # 0..2092
    rows = []
    for k in range(n):
        km = min(k, E)
        mode = "rail" if km <= T + 1e-9 else "ship"
        if km < D - 1e-9:
            lat, lon = pos_new(km)
            pref, muni, town = town_at(lat, lon)
            place = place_rail(km, lat, lon, muni, None)
        else:
            x = km - D  # 旧 km
            if mode == "rail":
                x = min(x, OLD_T)
                i0 = int(math.floor(x))
                if x <= int(math.floor(OLD_T)):
                    i1 = min(i0 + 1, int(math.floor(OLD_T)))
                    a0, a1 = orows[i0], orows[i1]
                    t = x - i0 if i1 != i0 else 0.0
                    lat = a0[F["lat"]] + (a1[F["lat"]] - a0[F["lat"]]) * t
                    lon = a0[F["lon"]] + (a1[F["lon"]] - a0[F["lon"]]) * t
                else:  # 旧 1325 〜 1325.9（鹿児島中央）
                    a0 = orows[int(math.floor(OLD_T))]
                    end = shin["points"][-1]
                    t = (x - math.floor(OLD_T)) / (OLD_T - math.floor(OLD_T))
                    lat = a0[F["lat"]] + (end[0] - a0[F["lat"]]) * t
                    lon = a0[F["lon"]] + (end[1] - a0[F["lon"]]) * t
                src = orows[min(int(round(x)), int(math.floor(OLD_T)))]
            else:
                x = max(x, OLD_T)
                i0 = int(math.floor(x))
                i1 = min(i0 + 1, len(orows) - 1)
                a0, a1 = orows[i0], orows[i1]
                if a0[F["mode"]] == "rail":
                    a0 = orows[i0 + 1]
                t = x - i0
                lat = a0[F["lat"]] + (a1[F["lat"]] - a0[F["lat"]]) * t
                lon = a0[F["lon"]] + (a1[F["lon"]] - a0[F["lon"]]) * t
                j = min(len(orows) - 1, int(round(x)))
                src = orows[j] if orows[j][F["mode"]] == "ship" else orows[j + 1]
            pref, muni, town = src[F["prefecture"]], src[F["municipality"]], src[F["town"]]
            place = place_rail(km, lat, lon, muni, src[F["place"]]) if mode == "rail" else src[F["place"]]
        t_, d_, ann = target(km, mode)
        rows.append([k, mode, round(lat, 5), round(lon, 5), place, pref, muni, town, t_["label"], t_["id"],
                     "station" if mode == "rail" else "port", d_, ann, scene.get(k, segs[-1]["sceneId"])])

    # 大宮〜東京の「○○川付近」：渡河ごとに川へ最も近い 1 行（旧データでは川から 0.22〜0.31 km の行。しきい値 0.5 km）
    near = []
    for r in rows:
        if r[0] >= D or r[4].endswith("駅") or r[4].endswith("付近"):
            continue
        name, d = river_near(r[2], r[3], 0.5)
        if name:
            near.append((r[0], name, d))
    groups = []
    for k, name, d in near:
        if groups and groups[-1][-1][1] == name and k - groups[-1][-1][0] == 1:
            groups[-1].append((k, name, d))
        else:
            groups.append([(k, name, d)])
    for g in groups:
        k, name, _ = min(g, key=lambda e: e[2])
        rows[k][4] = f"{name}付近"

    out = dict(old)
    out["_comment"] = ("DHT EXPRESS 1 km ごとの現在地データ（v15・【Omiya】大宮起点）。tools/route/build_omiya_locations.py で "
                       f"旧データ（東京起点）と大宮起点の既存ルート（data/routes/*.json）から生成。rows[i] は km = i（0〜{n - 1}。"
                       f"{n - 1} は終点 {E} にクランプ）。js/guide.js が O(1) で引く。")
    out["count"] = n
    out["transferKm"] = T
    out["endKm"] = E
    out["targets"] = len(stations) + len(ports)
    out["targetsNote"] = old["targetsNote"]
    src = dict(old["sources"])
    src["omiya"] = ("【Omiya】大宮〜東京：位置は shinkansen.json（国土数値情報 N02 の東北新幹線）、都道府県・市区町村・町丁目は Geolonia "
                    "「japanese-addresses」（CC BY 4.0）の町丁目代表点の最寄り。東京以西は旧データ（東京起点）の行を +31.3 km して直線補間")
    out["sources"] = src
    out["rows"] = rows

    s = json.dumps(out, ensure_ascii=False, separators=(",", ":"))  # 旧データと同じ 1 行の JSON
    open(os.path.join(ROOT, "data/routes/locations-1km.json"), "w", encoding="utf-8").write(s + "\n")

    seg_out = dict(old_seg)
    seg_out["_comment"] = (f"v15 車窓景観の区間（累積 km、両端を含む整数 km。【Omiya】大宮起点）。0〜{int(round(E))} km を欠落・重複なく覆う。"
                           "景観の中身は presets.json。js/sceneryplan.js が読む。「都心」はすべて同じ preset（urban）。"
                           "tools/route/build_omiya_locations.py が旧区間（東京起点）+31 km で生成（鉄道の最後は鹿児島中央 1357、船は 1358 から）。")
    seg_out["segments"] = segs
    open(os.path.join(ROOT, "data/scenery/segments.json"), "w", encoding="utf-8").write(json.dumps(seg_out, ensure_ascii=False, indent=1) + "\n")
    print("rows", n, "transfer", T, "end", E, "segments", len(segs))
    for r in rows[:34]:
        print(r)


if __name__ == "__main__":
    main()
