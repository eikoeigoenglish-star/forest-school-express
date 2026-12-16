# 地理データの出典・ライセンス・加工方法（【Omiya】大宮始発・【City】4 大都市圏）

取得日：2026-12-16（JST）。取得はすべて開発時に 1 回だけで、プレイヤーのアクセスごとに外部の地理 API は呼びません（アプリは同梱の `data/` だけを読みます）。API キー・認証情報は使っておらず、リポジトリにも含みません。

| データ | 出典 | ライセンス・帰属表示 | 取得元（開発時） | 使った場所 | 加工方法 |
|---|---|---|---|---|---|
| 鉄道の線形（東北新幹線 大宮〜東京、都市圏の JR・地下鉄・私鉄） | 国土交通省「国土数値情報（鉄道データ N02, 令和6年 / 2024）」 | 国土数値情報利用約款（CC BY 4.0 互換）。表示：「国土数値情報（鉄道データ）」（国土交通省）を加工して作成 | https://github.com/antfu/mlit-json の `data/sections.json`（N02 を JSON 化したもの） | `data/routes/shinkansen.json`・`data/urban/*.json`（rails） | 路線名・事業者で区間を選び、経由駅を順に結ぶ最短経路にして、Douglas-Peucker で間引きました（新幹線 12m、都市圏 10m）。同じ線路を走る系統（山手線と京浜東北線、中央線快速と各駅停車）は、見分けられるよう左右に 35m ずらしています（表示のみ）。都市圏の範囲の外は切り落としました |
| 駅の位置 | 同上（N02 Station） | 同上 | 同 `data/stations.json` | `data/stations.json`（大宮・上野）・`data/urban/*.json`（stations） | 同じ名前の駅は 0.6km 以内の平均位置にまとめました |
| 主要道路（都市高速・幹線・街路） | OpenStreetMap | © OpenStreetMap contributors。Open Database License（ODbL）1.0（https://www.openstreetmap.org/copyright）。加工したデータ（`data/urban/*.json` の roads）も ODbL のもとで提供します | https://github.com/toruseo/road-viewer-finder の `public/osm_{motorway,trunk,primary,secondary}.geojson.gz`（瀬尾亨氏が osm-road-extractor-simplifier で OSM から抽出・軽量化したもの。MIT / ODbL） | `data/urban/*.json`（roads） | 都市圏の範囲で切り出し、Douglas-Peucker 15〜20m で間引きました。名前で指定した道路だけにラベルを付けています（括弧書きの交差点名などは取り除いた名前）。secondary は都心から 7km 以内に限りました |
| 町丁目の代表点（大宮〜東京の現在地表示） | Geolonia「japanese-addresses」 | CC BY 4.0（© Geolonia） | https://github.com/geolonia/japanese-addresses の `data/latest.csv` | `data/routes/locations-1km.json`（0〜31 km の都道府県・市区町村・町丁目） | ルート上の 1km ごとの点から、最寄りの町丁目代表点を選びました |
| 河川（「荒川付近」の判定） | 既存の `data/water.json` | 既存のとおり | — | locations-1km（0〜31 km） | 既存データの川との距離が 0.5km 以内の行のうち、1 回の渡河につき川に最も近い 1 行だけを「○○川付近」にしました（旧データと同じ規則） |
| 公園・緑地の外形（池・堀を含む） | **手作業の概形**（本リポジトリで作成、CC0 相当） | — | — | `data/urban/*.json`（parks） | 公開されている公園ポリゴン（OSM など）をこの環境から取得できなかったため、実在の公園の位置・外形・面積を参考に、緯度経度で 4〜11 点の概形を手で作りました。外形は公表面積に合うよう、相似で拡大・縮小しています。**測量値ではありません**。`tools/urban/build_urban.py --parks <OSM GeoJSON>` で公園名が一致するものを OSM のポリゴンに置き換えられます |
| 地区の代表点（丸の内・西新宿・新世界・中洲）と建物の地区（zones） | **手入力**（本リポジトリで作成、CC0 相当） | — | — | `data/urban/*.json`（districts・zones） | 実在の地区の中心の緯度経度を手で入れました。地区ごとの高さ・密度・形の傾向も手で設定しています |
| 建物 | **実行時の手続き型生成**（固定シード） | — | — | `js/urban.js` | 実在の建物の再現ではありません。CitySystem の市街地密度と地区（zones）から、固定シードで生成しています。道路・鉄道・公園・水域・海・ランドマークには建てず、近くの道路の向きに合わせて並べています |
| 大宮〜東京の距離 | N02 線形の長さ（31.33km を 0.1km に丸めて 31.3km） | — | — | `data/routes/*` | 既存ルートと同じ方式です。公表された実キロを確認できなかったため、線形の長さを実キロとしました。営業キロ 30.3km は使っていません |

## 生成スクリプト（再現手順）

```bash
# 入力（開発時に 1 回。どれも公開データ）
curl -O https://raw.githubusercontent.com/antfu/mlit-json/main/data/sections.json
curl -O https://raw.githubusercontent.com/antfu/mlit-json/main/data/stations.json
curl -O https://raw.githubusercontent.com/geolonia/japanese-addresses/master/data/latest.csv
for f in motorway trunk primary secondary; do curl -O https://raw.githubusercontent.com/toruseo/road-viewer-finder/main/public/osm_$f.geojson.gz; done

# 【Omiya】新幹線ルート（大宮〜東京を先頭に追加）→ 1 km ごとの現在地・車窓景観の区間
python3 tools/route/build_routes.py --sections sections.json --n02-stations stations.json
python3 tools/route/build_omiya_locations.py --old-locations <東京起点の locations-1km.json> --old-segments <東京起点の segments.json> --addresses latest.csv
# 【City】4 大都市圏
python3 tools/urban/build_urban.py --sections sections.json --stations stations.json --roads .
```
