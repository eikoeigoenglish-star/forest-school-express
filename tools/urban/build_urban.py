#!/usr/bin/env python3
"""build_urban.py — 【City】4 大都市圏（東京・大阪・名古屋・福岡）の都市景観データ（data/urban/*.json）を事前生成する

公開には不要（生成済みの JSON をリポジトリに同梱）。開発・ビルド時に 1 回だけ実行する。プレイヤーのアクセスごとに外部の地理 API は呼ばない。

入力（どれも公開データ。API キー・認証情報は不要）
  --sections   国土数値情報「鉄道データ（N02, 令和6年 / 2024）」RailroadSection を JSON 化したもの
               （https://github.com/antfu/mlit-json の data/sections.json。route の build_routes.py と同じ）
  --stations   同 Station（mlit-json の data/stations.json）
  --roads      OpenStreetMap の主要道路（motorway / trunk / primary / secondary）を軽量化した GeoJSON（gzip）のあるフォルダ
               （https://github.com/toruseo/road-viewer-finder の public/osm_*.geojson.gz。
                © OpenStreetMap contributors, ODbL 1.0。https://github.com/toruseo/osm-road-extractor-simplifier で生成）

出力
  data/urban/manifest.json   … 4 都市圏の範囲・中心・データファイル・出典（起動時に読む。軽い）
  data/urban/<id>.json       … 鉄道（地上・地下）・主要駅・地区名・道路・公園・建物の地区（カメラが近づいたときに読む）

方法
  鉄道：N02 の路線（路線名・事業者）の区間をグラフにし、駅（N02 の駅位置）を順に結ぶ最短経路 → Douglas-Peucker 10m で間引き。
        同じ線路を走る系統（山手線と京浜東北線、中央線快速と各駅停車）は見分けられるよう左右に 35m ずらす（表示のみ）。
        都市圏の範囲（bbox）の外は切り落とす。地下鉄は "subway": true（破線・半透明で描く）。
  駅  ：N02 の駅位置。同じ名前の駅は 1 つにまとめる（新幹線の駅ラベルと同じ名前は実行時に重複させない）。
  地区：丸の内・西新宿・新世界など駅名ではない地区は、地区の代表点（緯度経度。地図で確認した実在の位置）を手で入力。
  道路：OSM の motorway / trunk / primary / secondary を範囲で切り出し、Douglas-Peucker 15m で間引き。
        名前で指定した主要道路（明治通り・御堂筋など）は "label": true、都市高速は "expressway"。
  公園：公開されている公園のポリゴンをこの環境から取得できなかったため、実在の公園の位置・外形・面積を参考に、
        緯度経度で 4〜11 点の概形を手で作成した（"source": "hand-digitized"）。池・堀も同様。
        概形は公表されている面積（areaKm2）に合うよう、重心を中心に相似で拡大・縮小する。
        OSM のポリゴン（GeoJSON, properties.name）を --parks で渡せば、同じ名前の公園はそれで置き換える。
  建物：建物そのものはデータに入れない。実行時に固定シードの手続き型生成（js/urban.js）。ここでは地区ごとの
        密度・高さ・形の傾向（zones。中心の緯度経度は実在の地区の位置）だけを持つ。

使い方
  python3 tools/urban/build_urban.py --sections /tmp/geo/sections.json --stations /tmp/geo/stations.json --roads /tmp/geo
"""
import argparse
import gzip
import heapq
import json
import math
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
R_EARTH = 6371.0088


def hav(a, b, c, d):
    p1, p2 = math.radians(a), math.radians(c)
    dl, dp = math.radians(d - b), p2 - p1
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * R_EARTH * math.asin(min(1, math.sqrt(h)))


def local_xy(lat0, lon0):
    kx = 111.195 * math.cos(math.radians(lat0))
    return (lambda la, lo: ((lo - lon0) * kx, (la - lat0) * 111.195)), (lambda x, y: (lat0 + y / 111.195, lon0 + x / kx))


def dp_simplify(pts, tol_km):
    """Douglas-Peucker（pts = [(lat, lon)]）"""
    if len(pts) < 3:
        return pts
    to, _ = local_xy(pts[0][0], pts[0][1])
    W = [to(*p) for p in pts]
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    st = [(0, len(pts) - 1)]
    while st:
        i0, i1 = st.pop()
        ax, ay = W[i0]
        bx, by = W[i1]
        vx, vy = bx - ax, by - ay
        l2 = vx * vx + vy * vy or 1e-12
        dmax, im = -1, -1
        for k in range(i0 + 1, i1):
            px, py = W[k]
            t = max(0, min(1, ((px - ax) * vx + (py - ay) * vy) / l2))
            dx, dy = ax + vx * t - px, ay + vy * t - py
            d = dx * dx + dy * dy
            if d > dmax:
                dmax, im = d, k
        if im > 0 and dmax > tol_km * tol_km:
            keep[im] = True
            st += [(i0, im), (im, i1)]
    return [p for p, k in zip(pts, keep) if k]


def offset_path(pts, off_km):
    """折れ線を左右に平行移動（進行方向の左が正）。表示用"""
    if not off_km:
        return pts
    to, back = local_xy(pts[0][0], pts[0][1])
    W = [to(*p) for p in pts]
    out = []
    for i, (x, y) in enumerate(W):
        a = W[max(0, i - 1)]
        b = W[min(len(W) - 1, i + 1)]
        dx, dy = b[0] - a[0], b[1] - a[1]
        L = math.hypot(dx, dy) or 1
        out.append(back(x - dy / L * off_km, y + dx / L * off_km))
    return out


def clip_paths(pts, bbox):
    """bbox（s, w, n, e）の中の部分だけの折れ線のリスト（境界で切る：外の点は捨てる）"""
    s, w, n, e = bbox
    inside = lambda p: s <= p[0] <= n and w <= p[1] <= e
    out, cur = [], []
    for p in pts:
        if inside(p):
            cur.append(p)
        elif cur:
            if len(cur) >= 2:
                out.append(cur)
            cur = []
    if len(cur) >= 2:
        out.append(cur)
    return out


def r5(p):
    return [round(p[0], 5), round(p[1], 5)]


# ---------------------------------------------------------------------------
# 都市圏の定義
# ---------------------------------------------------------------------------
# bbox = (南, 西, 北, 東)。範囲は実際の市街地・既存 MAP のスケール（1 単位 = 1km）・描画負荷から決めた
# rails: 系統（表示名・色・N02 の路線 [(路線名, 事業者)]・経由駅（N02 の駅名）・地下鉄・左右のずらし km）
METROS = [
    {
        "id": "tokyo", "name": "東京", "center": (35.6812, 139.7671), "bbox": (35.570, 139.570, 35.960, 139.880),
        "rails": [
            {"id": "yamanote", "name": "山手線", "color": "#80c241", "lines": [("山手線", "東日本旅客鉄道"), ("東北線", "東日本旅客鉄道"), ("東海道線", "東日本旅客鉄道")],
             "via": ["品川", "渋谷", "新宿", "池袋", "田端", "上野", "東京", "品川"], "offset": 0.035},
            {"id": "keihin-tohoku", "name": "京浜東北線", "color": "#00b2e5", "lines": [("東北線", "東日本旅客鉄道"), ("東海道線", "東日本旅客鉄道")],
             "via": ["大宮", "さいたま新都心", "浦和", "川口", "赤羽", "田端", "上野", "秋葉原", "東京", "新橋", "品川"], "offset": -0.035,
             "note": "N02 では東北線・東海道線の線路（京浜東北線は系統名）"},
            {"id": "chuo-rapid", "name": "中央線快速", "color": "#f15a22", "lines": [("中央線", "東日本旅客鉄道")],
             "via": ["東京", "神田", "御茶ノ水", "新宿", "中野"], "offset": 0.035},
            {"id": "chuo-sobu-local", "name": "中央・総武線各駅停車", "color": "#ffd400", "lines": [("中央線", "東日本旅客鉄道"), ("総武線", "東日本旅客鉄道")],
             "via": ["中野", "新宿", "御茶ノ水", "秋葉原", "錦糸町", "亀戸", "平井"], "offset": -0.035},
        ],
        "stations": [("大宮", True), ("さいたま新都心", False), ("赤羽", False), ("池袋", True), ("新宿", True), ("渋谷", True), ("上野", True),
                     ("秋葉原", False), ("神田", False), ("東京", True), ("有楽町", False), ("新橋", False), ("浜松町", False), ("品川", True),
                     ("中野", False), ("御茶ノ水", False), ("浅草", False), ("銀座", False), ("大手町", False)],
        "districts": [("丸の内", 35.6818, 139.7638), ("西新宿", 35.6905, 139.6930)],
        "roads": {"names": ["明治通り", "青梅街道", "甲州街道", "環七通り", "環状七号線"], "expressway": ["首都高"]},
        "parks": ["ueno", "shinjuku-gyoen", "yoyogi", "omiya"],
        "zones": [
            # id, 名前, lat, lon, 半径km, 高さ m（最小, 最大）, 密度の上乗せ, 形
            ("marunouchi", "丸の内・大手町", 35.6840, 139.7650, 0.85, 95, 200, 0.55, "office"),
            ("nishishinjuku", "西新宿", 35.6905, 139.6925, 0.65, 130, 240, 0.5, "super"),
            ("shibuya", "渋谷", 35.6590, 139.7016, 0.6, 45, 180, 0.5, "commercial-tall"),
            ("ikebukuro", "池袋", 35.7295, 139.7120, 0.65, 40, 160, 0.5, "commercial-tall"),
            ("ginza", "銀座・日本橋", 35.6760, 139.7700, 1.05, 30, 66, 0.6, "dense-mid"),
            ("shimbashi", "汐留・新橋・虎ノ門", 35.6655, 139.7555, 0.8, 70, 180, 0.45, "office"),
            ("shinagawa", "品川", 35.6290, 139.7420, 0.55, 60, 150, 0.4, "office"),
            ("hamamatsucho", "浜松町", 35.6555, 139.7575, 0.45, 50, 150, 0.4, "office"),
            ("akihabara", "秋葉原・神田", 35.6965, 139.7725, 0.7, 25, 70, 0.5, "dense-mid"),
            ("ueno", "上野", 35.7095, 139.7760, 0.5, 20, 60, 0.45, "dense-mid"),
            ("omiya", "大宮", 35.9065, 139.6240, 0.55, 35, 110, 0.45, "station-tall"),
            ("shintoshin", "さいたま新都心", 35.8935, 139.6330, 0.45, 60, 130, 0.4, "office"),
            ("shitamachi", "下町（台東・墨田・荒川）", 35.7170, 139.7980, 3.2, 8, 30, 0.35, "shitamachi"),
            ("nakano", "中野", 35.7060, 139.6658, 0.4, 25, 90, 0.35, "station-tall"),
            ("akabane", "赤羽", 35.7778, 139.7212, 0.4, 20, 70, 0.35, "station-tall"),
            ("urawa", "浦和", 35.8585, 139.6572, 0.4, 20, 80, 0.3, "station-tall"),
            ("kawaguchi", "川口", 35.8020, 139.7180, 0.45, 25, 120, 0.3, "station-tall"),
        ],
        "heightCap": None,
    },
    {
        "id": "osaka", "name": "大阪", "center": (34.6937, 135.5023), "bbox": (34.615, 135.435, 34.765, 135.575),
        "rails": [
            {"id": "osaka-loop", "name": "大阪環状線", "color": "#f18d00", "lines": [("大阪環状線", "西日本旅客鉄道")],
             "via": ["大阪", "京橋", "鶴橋", "天王寺", "新今宮", "西九条", "大阪"]},
            {"id": "midosuji", "name": "Osaka Metro 御堂筋線", "color": "#e5171f", "lines": [("1号線(御堂筋線)", "大阪市高速電気軌道")],
             "via": ["新大阪", "梅田", "淀屋橋", "本町", "心斎橋", "難波", "天王寺"], "subway": True},
            {"id": "jr-kyoto", "name": "JR京都線", "color": "#0072bc", "lines": [("東海道線", "西日本旅客鉄道")],
             "via": ["大阪", "新大阪", "東淀川", "吹田"], "offset": 0.0},
            {"id": "jr-kobe", "name": "JR神戸線", "color": "#0072bc", "lines": [("東海道線", "西日本旅客鉄道")],
             "via": ["大阪", "塚本", "尼崎"]},
        ],
        "stations": [("新大阪", True), ("大阪・梅田", True), ("京橋", False), ("天満", False), ("淀屋橋", False), ("本町", False), ("心斎橋", False),
                     ("難波", True), ("天王寺", True)],
        "districts": [("新世界", 34.6520, 135.5062)],
        "roads": {"names": ["御堂筋", "堺筋", "中央大通"], "expressway": ["阪神高速"]},
        "parks": ["osaka-castle", "nakanoshima", "utsubo", "tennoji"],
        "zones": [
            ("umeda", "梅田・大阪駅周辺", 34.7030, 135.4975, 0.8, 80, 200, 0.55, "office"),
            ("yodoyabashi", "淀屋橋・本町（中之島・御堂筋）", 34.6880, 135.5000, 1.05, 50, 130, 0.5, "office"),
            ("namba", "難波・心斎橋", 34.6690, 135.5010, 0.85, 25, 90, 0.6, "dense-mid"),
            ("tennoji", "天王寺・阿倍野", 34.6465, 135.5140, 0.55, 40, 120, 0.45, "commercial-tall"),
            ("shinosaka", "新大阪", 34.7330, 135.5005, 0.5, 35, 100, 0.4, "office"),
            ("kyobashi", "京橋（OBP）", 34.6950, 135.5330, 0.5, 40, 130, 0.4, "office"),
        ],
        "heightCap": None,
    },
    {
        "id": "nagoya", "name": "名古屋", "center": (35.1709, 136.8815), "bbox": (35.105, 136.845, 35.215, 136.975),
        "rails": [
            {"id": "higashiyama", "name": "地下鉄東山線", "color": "#f8b500", "lines": [("1号線東山線", "名古屋市")],
             "via": ["中村公園", "名古屋", "伏見", "栄", "千種", "今池", "本山"], "subway": True},
            {"id": "meijo", "name": "地下鉄名城線", "color": "#7e318e", "lines": [("2号線名城線", "名古屋市"), ("4号線名城線", "名古屋市")],
             "via": ["金山", "栄", "久屋大通", "大曽根", "本山", "名古屋大学", "八事", "新瑞橋", "金山"], "subway": True},
            {"id": "jr-chuo-nagoya", "name": "JR中央本線", "color": "#f58220", "lines": [("中央線", "東海旅客鉄道")],
             "via": ["名古屋", "金山", "鶴舞", "千種", "大曽根"]},
        ],
        "stations": [("名古屋", True), ("伏見", False), ("栄", True), ("久屋大通", False), ("金山", True), ("千種", False), ("大曽根", False), ("今池", False)],
        "districts": [],
        "roads": {"names": ["久屋大通", "桜通", "広小路通"], "expressway": ["名古屋高速"]},
        "parks": ["meijo", "hisaya-odori", "tsuruma", "shirakawa"],
        "zones": [
            ("meieki", "名古屋駅周辺", 35.1710, 136.8835, 0.6, 90, 240, 0.55, "super"),
            ("sakae", "栄・伏見", 35.1695, 136.9020, 1.0, 35, 110, 0.55, "dense-mid"),
            ("kanayama", "金山", 35.1435, 136.9010, 0.45, 25, 90, 0.4, "station-tall"),
            ("chikusa", "千種・今池", 35.1700, 136.9340, 0.5, 20, 60, 0.3, "dense-mid"),
        ],
        "heightCap": None,
    },
    {
        "id": "fukuoka", "name": "福岡", "center": (33.5903, 130.4017), "bbox": (33.545, 130.315, 33.640, 130.470),
        "rails": [
            {"id": "kuko", "name": "地下鉄空港線", "color": "#f29b26", "lines": [("1号線(空港線)", "福岡市")],
             "via": ["姪浜", "西新", "大濠公園", "赤坂", "天神", "中洲川端", "博多", "福岡空港"], "subway": True},
            {"id": "nanakuma", "name": "地下鉄七隈線", "color": "#5fb336", "lines": [("3号線(七隈線)", "福岡市")],
             "via": ["博多", "天神南", "薬院", "六本松", "金山"], "subway": True},
            {"id": "nishitetsu", "name": "西鉄天神大牟田線", "color": "#1a5aa8", "lines": [("天神大牟田線", "西日本鉄道")],
             "via": ["西鉄福岡(天神)", "薬院", "大橋"]},
        ],
        "stations": [("博多", True), ("天神", True), ("中洲川端", False), ("薬院", False), ("赤坂", False), ("西新", False), ("姪浜", False), ("福岡空港", True)],
        "districts": [("中洲", 33.5925, 130.4065)],
        "roads": {"names": ["渡辺通", "明治通り", "昭和通り"], "expressway": ["福岡高速", "福岡都市高速"]},
        "parks": ["ohori", "maizuru", "tenjin-chuo"],
        "zones": [
            ("hakata", "博多駅周辺", 33.5905, 130.4215, 0.6, 35, 95, 0.5, "office"),
            ("tenjin", "天神", 33.5910, 130.3995, 0.65, 30, 90, 0.6, "dense-mid"),
            ("nakasu", "中洲", 33.5930, 130.4065, 0.35, 18, 45, 0.6, "shitamachi"),
            ("nishijin", "西新・百道", 33.5830, 130.3590, 0.5, 20, 80, 0.3, "station-tall"),
        ],
        # 福岡空港の進入表面（航空法の高さ制限）で、博多・天神の高層は 60〜100m 程度に抑えられている
        "heightCap": 100,
    },
]

# 公園・緑地（手で作成した概形。lat, lon。外周は時計回り・反時計回りどちらでもよい）
# 出典：実在の公園の位置・外形・面積（公開地図・公園の公式案内図で確認した範囲）を参考にした概略。測量値ではない。
PARKS = {
    "ueno": {"name": "上野恩賜公園", "ring": [(35.7213, 139.7693), (35.7206, 139.7738), (35.7180, 139.7768), (35.7150, 139.7745), (35.7118, 139.7745), (35.7098, 139.7726), (35.7097, 139.7700), (35.7105, 139.7678), (35.7133, 139.7663), (35.7168, 139.7663), (35.7195, 139.7672)],
             "water": [[(35.7139, 139.7672), (35.7143, 139.7702), (35.7121, 139.7716), (35.7103, 139.7705), (35.7104, 139.7682), (35.7120, 139.7670)]], "areaKm2": 0.54},
    "shinjuku-gyoen": {"name": "新宿御苑", "ring": [(35.6890, 139.7055), (35.6893, 139.7100), (35.6880, 139.7160), (35.6850, 139.7172), (35.6818, 139.7160), (35.6812, 139.7115), (35.6830, 139.7075), (35.6862, 139.7052)], "water": [[(35.6853, 139.7113), (35.6852, 139.7132), (35.6843, 139.7134), (35.6842, 139.7114)]], "areaKm2": 0.58},
    "yoyogi": {"name": "代々木公園", "ring": [(35.6745, 139.6935), (35.6740, 139.6972), (35.6715, 139.6990), (35.6690, 139.6985), (35.6668, 139.6962), (35.6670, 139.6925), (35.6695, 139.6905), (35.6725, 139.6908)], "areaKm2": 0.54,
               "note": "明治神宮（既存の面積型ランドマーク）の南西。重ならないよう神宮側の境界を内側に置いた"},
    "omiya": {"name": "大宮公園", "ring": [(35.9212, 139.6312), (35.9218, 139.6362), (35.9195, 139.6398), (35.9158, 139.6392), (35.9140, 139.6355), (35.9150, 139.6318), (35.9180, 139.6300)],
              "water": [[(35.9178, 139.6330), (35.9180, 139.6352), (35.9166, 139.6356), (35.9162, 139.6334)]], "areaKm2": 0.68},
    "osaka-castle": {"name": "大阪城公園", "ring": [(34.6935, 135.5200), (34.6940, 135.5265), (34.6920, 135.5318), (34.6865, 135.5330), (34.6810, 135.5310), (34.6800, 135.5255), (34.6815, 135.5205), (34.6870, 135.5185)],
                     "water": [[(34.6912, 135.5222), (34.6914, 135.5296), (34.6836, 135.5298), (34.6834, 135.5224)]], "waterHole": [(34.6902, 135.5232), (34.6904, 135.5286), (34.6846, 135.5288), (34.6844, 135.5234)], "areaKm2": 1.06,
                     "note": "外堀（水面）は 2 本の四角の間。天守（既存ランドマーク）は内側"},
    "nakanoshima": {"name": "中之島公園", "ring": [(34.6934, 135.5055), (34.6937, 135.5100), (34.6935, 135.5140), (34.6928, 135.5143), (34.6925, 135.5100), (34.6926, 135.5055)], "areaKm2": 0.11},
    "utsubo": {"name": "靱公園", "ring": [(34.6863, 135.4880), (34.6863, 135.4966), (34.6850, 135.4966), (34.6850, 135.4880)], "areaKm2": 0.10, "note": "東西約 800m の帯状（なにわ筋で東西に分かれる）"},
    "tennoji": {"name": "天王寺公園", "ring": [(34.6532, 135.5075), (34.6530, 135.5135), (34.6490, 135.5140), (34.6468, 135.5118), (34.6475, 135.5060), (34.6508, 135.5050)], "areaKm2": 0.28,
                "note": "天王寺動物園・茶臼山を含む範囲の概形"},
    "meijo": {"name": "名城公園", "ring": [(35.1965, 136.8975), (35.1968, 136.9085), (35.1920, 136.9092), (35.1885, 136.9075), (35.1880, 136.9000), (35.1905, 136.8968)],
              "water": [[(35.1940, 136.9010), (35.1942, 136.9050), (35.1922, 136.9052), (35.1920, 136.9012)]], "areaKm2": 0.80, "note": "名古屋城（既存ランドマーク）の北側"},
    "hisaya-odori": {"name": "久屋大通公園", "ring": [(35.1830, 136.9076), (35.1830, 136.9094), (35.1640, 136.9094), (35.1640, 136.9076)], "areaKm2": 0.20, "note": "南北約 2km の帯状"},
    "tsuruma": {"name": "鶴舞公園", "ring": [(35.1595, 136.9180), (35.1590, 136.9228), (35.1555, 136.9240), (35.1530, 136.9215), (35.1540, 136.9178), (35.1570, 136.9168)],
                "water": [[(35.1572, 136.9198), (35.1570, 136.9215), (35.1558, 136.9214), (35.1560, 136.9198)]], "areaKm2": 0.24},
    "shirakawa": {"name": "白川公園", "ring": [(35.1660, 136.8968), (35.1660, 136.9005), (35.1628, 136.9005), (35.1628, 136.8968)], "areaKm2": 0.09},
    "ohori": {"name": "大濠公園", "ring": [(33.5918, 130.3760), (33.5912, 130.3792), (33.5885, 130.3806), (33.5850, 130.3800), (33.5822, 130.3790), (33.5815, 130.3760), (33.5832, 130.3728), (33.5868, 130.3720), (33.5900, 130.3735)],
              "water": [[(33.5908, 130.3758), (33.5902, 130.3786), (33.5880, 130.3797), (33.5850, 130.3791), (33.5828, 130.3780), (33.5824, 130.3760), (33.5838, 130.3737), (33.5868, 130.3731), (33.5895, 130.3742)]],
              "areaKm2": 0.40, "note": "園の大半が池（約 0.23km²）。池の周りに一周 2km の園路"},
    "maizuru": {"name": "舞鶴公園", "ring": [(33.5895, 130.3808), (33.5900, 130.3868), (33.5875, 130.3895), (33.5840, 130.3890), (33.5825, 130.3845), (33.5832, 130.3808)], "areaKm2": 0.46, "note": "福岡城跡。大濠公園の東隣"},
    "tenjin-chuo": {"name": "天神中央公園", "ring": [(33.5938, 130.4018), (33.5938, 130.4042), (33.5912, 130.4045), (33.5912, 130.4020)], "areaKm2": 0.06},
}

# 駅名の表示名 → N02 の駅名（候補）
STATION_ALIASES = {"大阪・梅田": ["大阪", "梅田"], "難波": ["難波", "なんば"], "西鉄福岡(天神)": ["西鉄福岡（天神）", "西鉄福岡(天神)"]}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sections", required=True)
    ap.add_argument("--stations", required=True)
    ap.add_argument("--roads", required=True, help="osm_{motorway,trunk,primary,secondary}.geojson.gz のあるフォルダ")
    ap.add_argument("--parks", help="（任意）OSM の公園ポリゴン GeoJSON。properties.name が PARKS の name と同じものを置き換える")
    ap.add_argument("--out", default=os.path.join(ROOT, "data", "urban"))
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)

    sections = json.load(open(a.sections, encoding="utf-8"))
    n02st = json.load(open(a.stations, encoding="utf-8"))
    roads_src = {}
    for fc in ("motorway", "trunk", "primary", "secondary"):
        roads_src[fc] = json.load(gzip.open(os.path.join(a.roads, f"osm_{fc}.geojson.gz")))["features"]
    osm_parks = {}
    if a.parks:
        for f in json.load(open(a.parks, encoding="utf-8"))["features"]:
            nm = f["properties"].get("name")
            if nm and f["geometry"]["type"] in ("Polygon", "MultiPolygon"):
                ring = f["geometry"]["coordinates"][0] if f["geometry"]["type"] == "Polygon" else f["geometry"]["coordinates"][0][0]
                osm_parks[nm] = [(p[1], p[0]) for p in ring]

    manifest = {
        "_comment": "【City】4 大都市圏の都市景観（鉄道・主要駅・地区名・道路・公園・建物の地区）。tools/urban/build_urban.py が生成。js/urban.js が読む。",
        "version": 1,
        "metros": [],
        "sources": {
            "rail": "国土数値情報「鉄道データ（N02, 令和6年 / 2024）」国土交通省（https://nlftp.mlit.go.jp/ksj/）を加工して作成（https://github.com/antfu/mlit-json の JSON 化データを使用）。国土数値情報利用約款（CC BY 4.0 互換）",
            "stations": "同上（駅の位置）",
            "roads": "© OpenStreetMap contributors（Open Database License 1.0, https://www.openstreetmap.org/copyright）。瀬尾亨 osm-road-extractor-simplifier / road-viewer-finder の軽量化データ（https://github.com/toruseo/road-viewer-finder）を範囲で切り出し・間引き",
            "parks": "手作業の概形（実在の公園の位置・外形・面積を参考に作成。測量値ではない）。本リポジトリで作成（CC0 相当）",
            "districts": "地区の代表点・建物の地区（zones）：実在の地区の位置を参考に手で入力（本リポジトリで作成、CC0 相当）。建物は実行時の手続き型生成（固定シード）",
        },
        "license": "鉄道・駅：出典「国土数値情報（鉄道データ）」（国土交通省）を加工して作成。道路：© OpenStreetMap contributors（ODbL 1.0。このデータは ODbL のもとで提供）。それ以外：CC0 相当",
        "generatedBy": "tools/urban/build_urban.py",
    }
    log = {}

    for M in METROS:
        bbox = M["bbox"]
        s0, w0, n0, e0 = bbox
        inb = lambda la, lo, pad=0.0: s0 - pad <= la <= n0 + pad and w0 - pad <= lo <= e0 + pad
        # ---- 鉄道 ----
        rails_out = []
        for R in M["rails"]:
            keys = set(R["lines"])
            adj = {}
            K = lambda p: (round(p[0], 5), round(p[1], 5))  # (lon, lat)
            for s in sections:
                if (s["line"], s["operator"]) not in keys:
                    continue
                c = s["coordinates"]
                if not any(inb(p[1], p[0], 0.15) for p in c):
                    continue
                for p, q in zip(c, c[1:]):
                    kp, kq = K(p), K(q)
                    w = hav(p[1], p[0], q[1], q[0])
                    adj.setdefault(kp, []).append((kq, w))
                    adj.setdefault(kq, []).append((kp, w))
            nodes = list(adj)

            def st_pos(name):
                names = STATION_ALIASES.get(name, [name])
                cand = [e for e in n02st if e["name"] in names and (e["line"], e["operator"]) in keys and inb(e["lat"], e["lng"], 0.1)]
                if not cand:
                    cand = [e for e in n02st if e["name"] in names and inb(e["lat"], e["lng"], 0.1)]
                if not cand:
                    raise SystemExit(f"駅が見つからない: {M['id']} {R['id']} {name}")
                return cand[0]["lat"], cand[0]["lng"]

            def near(q):
                return min(nodes, key=lambda k: (k[1] - q[0]) ** 2 + ((k[0] - q[1]) * math.cos(math.radians(q[0]))) ** 2)

            path = []
            for u_name, v_name in zip(R["via"], R["via"][1:]):
                s_, e_ = near(st_pos(u_name)), near(st_pos(v_name))
                dist, prev, pq = {s_: 0.0}, {}, [(0.0, s_)]
                while pq:
                    d, u = heapq.heappop(pq)
                    if u == e_:
                        break
                    if d > dist[u]:
                        continue
                    for v, w in adj[u]:
                        nd = d + w
                        if nd < dist.get(v, 1e18):
                            dist[v] = nd
                            prev[v] = u
                            heapq.heappush(pq, (nd, v))
                if e_ not in dist:
                    raise SystemExit(f"経路なし {M['id']} {R['id']} {u_name}→{v_name}")
                seg = [e_]
                while seg[-1] != s_:
                    seg.append(prev[seg[-1]])
                seg.reverse()
                pts = [(lat, lon) for lon, lat in seg]
                path += pts if not path else pts[1:]
            simp = dp_simplify(path, 0.010)
            simp = offset_path(simp, R.get("offset", 0.0))
            pieces = clip_paths(simp, bbox)
            L = sum(hav(*p, *q) for pc in pieces for p, q in zip(pc, pc[1:]))
            rails_out.append({"id": R["id"], "name": R["name"], "color": R["color"], "subway": bool(R.get("subway")),
                              "n02": [f"{l}（{o}）" for l, o in R["lines"]], "via": R["via"], "offsetKm": R.get("offset", 0.0),
                              **({"note": R["note"]} if R.get("note") else {}),
                              "lengthKm": round(L, 2), "paths": [[r5(p) for p in pc] for pc in pieces]})

        # ---- 駅（N02。同名は 1 つ） ----
        st_out = []
        for nm, major in M["stations"]:
            names = STATION_ALIASES.get(nm, [nm])
            cand = [e for e in n02st if e["name"] in names and inb(e["lat"], e["lng"])]
            if not cand:
                raise SystemExit(f"駅なし {M['id']} {nm}")
            # JR・幹線の駅を優先（type 11）。同名の複数の駅は最初の候補の 0.6km 以内の平均
            cand.sort(key=lambda e: (e["type"] != 11, names.index(e["name"])))
            c0 = cand[0]
            grp = [e for e in cand if hav(e["lat"], e["lng"], c0["lat"], c0["lng"]) < 0.6]
            lat = sum(e["lat"] for e in grp) / len(grp)
            lon = sum(e["lng"] for e in grp) / len(grp)
            st_out.append({"name": nm, "lat": round(lat, 5), "lon": round(lon, 5), "major": major,
                           "lines": sorted({e["line"] for e in grp}), "source": "N02"})
        districts = [{"name": n, "lat": la, "lon": lo, "source": "hand"} for n, la, lo in M["districts"]]

        # ---- 道路（OSM） ----
        roads_out = {"expressway": [], "arterial": [], "street": []}
        named = M["roads"]["names"]
        exps = M["roads"]["expressway"]
        for fc, feats in roads_src.items():
            for f in feats:
                g = f["geometry"]
                if g["type"] != "LineString":
                    continue
                c = g["coordinates"]
                if not any(inb(p[1], p[0]) for p in c):
                    continue
                nm = f["properties"].get("name") or ""
                pts = [(p[1], p[0]) for p in c]
                if fc == "motorway":
                    kind = "expressway" if any(nm.startswith(x) for x in exps) or not nm else "expressway"
                    tol = 0.015
                elif any(x == nm or nm.startswith(x) for x in named):
                    kind = "arterial"
                    tol = 0.015
                    # 表示名は括弧・交差点名・踏切名を除いた道路名（「環七通り(泉南)」→「環七通り」、環状七号線 → 環七通り）
                    nm = re.split(r"[(（;]", nm)[0].strip()
                    nm = {"環状七号線": "環七通り"}.get(nm, nm)
                else:
                    kind = "street"
                    tol = 0.02
                    if fc == "secondary":
                        # 細街路は都心（中心から 7km 以内）だけ（街区の形が分かる範囲。全域は描画負荷が大きい）
                        cx, cy = M["center"]
                        if min(hav(p[0], p[1], cx, cy) for p in pts[:: max(1, len(pts) // 4)]) > 7.0:
                            continue
                for pc in clip_paths(dp_simplify(pts, tol), bbox):
                    roads_out[kind].append({"name": nm, "paths": [[r5(p) for p in pc]], **({"label": True} if kind == "arterial" else {})})
        # 名前ごとにまとめる（ラベルは道路名ごとに 1 つ）
        for kind in roads_out:
            byname = {}
            for r in roads_out[kind]:
                byname.setdefault(r["name"], {"name": r["name"], "kind": kind, "paths": [], **({"label": True} if r.get("label") else {})})["paths"] += r["paths"]
            roads_out[kind] = list(byname.values())

        # ---- 公園 ----
        parks_out = []
        for pid in M["parks"]:
            P = PARKS[pid]
            ring = osm_parks.get(P["name"]) or P["ring"]
            src = "OpenStreetMap" if P["name"] in osm_parks else "hand-digitized"
            if src == "hand-digitized" and P.get("areaKm2"):
                # 手作業の概形は、公表面積（areaKm2）に合うよう重心を中心に相似で拡大・縮小（池・堀も同じ倍率）
                to, back = local_xy(ring[0][0], ring[0][1])
                W = [to(*q) for q in ring]
                A = abs(sum(W[i - 1][0] * W[i][1] - W[i][0] * W[i - 1][1] for i in range(len(W)))) / 2
                k = math.sqrt(P["areaKm2"] / A)
                cx = sum(q[0] for q in W) / len(W)
                cy = sum(q[1] for q in W) / len(W)
                sc = lambda pts: [back(cx + (to(*q)[0] - cx) * k, cy + (to(*q)[1] - cy) * k) for q in pts]
                P = dict(P, ring=sc(ring), water=[sc(w) for w in P.get("water", [])], **({"waterHole": sc(P["waterHole"])} if P.get("waterHole") else {}))
                ring = P["ring"]
            parks_out.append({"id": pid, "name": P["name"], "ring": [r5(p) for p in ring], "water": [[r5(p) for p in w] for w in P.get("water", [])],
                              **({"waterHole": [r5(p) for p in P["waterHole"]]} if P.get("waterHole") else {}),
                              "areaKm2": P.get("areaKm2"), "source": src, **({"note": P["note"]} if P.get("note") else {})})

        zones = [{"id": z[0], "name": z[1], "lat": z[2], "lon": z[3], "rKm": z[4], "hMin": z[5], "hMax": z[6], "density": z[7], "style": z[8]} for z in M["zones"]]
        out = {
            "id": M["id"], "name": M["name"], "center": list(M["center"]), "bbox": list(bbox),
            "heightCapM": M["heightCap"],
            "rails": rails_out, "stations": st_out, "districts": districts,
            "roads": roads_out["expressway"] + roads_out["arterial"] + roads_out["street"],
            "parks": parks_out, "zones": zones,
        }
        path = os.path.join(a.out, f"{M['id']}.json")
        txt = json.dumps(out, ensure_ascii=False, separators=(",", ":"))
        open(path, "w", encoding="utf-8").write(txt + "\n")
        manifest["metros"].append({"id": M["id"], "name": M["name"], "center": list(M["center"]), "bbox": list(bbox), "file": f"data/urban/{M['id']}.json",
                                   "bytes": len(txt.encode())})
        log[M["id"]] = {
            "rails": {r["id"]: r["lengthKm"] for r in rails_out},
            "stations": len(st_out), "districts": len(districts),
            "roads": {k: sum(len(p) for r in v for p in r["paths"]) for k, v in roads_out.items()},
            "roadNames": sorted({r["name"] for r in roads_out["arterial"]}),
            "expressways": sorted({r["name"] for r in roads_out["expressway"]})[:30],
            "parks": [p["id"] for p in parks_out], "kb": round(len(txt) / 1024, 1),
        }
        print(M["id"], json.dumps(log[M["id"]], ensure_ascii=False))
    open(os.path.join(a.out, "manifest.json"), "w", encoding="utf-8").write(json.dumps(manifest, ensure_ascii=False, indent=1) + "\n")


if __name__ == "__main__":
    main()
