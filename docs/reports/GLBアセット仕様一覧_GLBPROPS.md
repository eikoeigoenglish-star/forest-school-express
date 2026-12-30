# GLB アセット仕様一覧（2026-12-19 受領・GLB アセット置換）

受領の GLB は **加工せずバイト列のまま** `media/models/props/` に保存しました（受領名 B489_01_sauna_hat.glb は `sauna_hat.glb` に改名。中身は同じ・sha256 一致）。
調整は位置・回転・倍率だけです。テクスチャは読み込み時に 512 px へ縮めて GPU に送ります（ファイルはそのまま。既存の住人の GLB と同じ方法）。

## 1. ファイル

| 受領ファイル | 保存先 | サイズ | sha256 | 生成 | 出典・ライセンス |
|---|---|---|---|---|---|
| banana.glb | media/models/props/banana.glb | 706,292 B | `4d54d937c25abaf0…` | Khronos glTF Blender I/O v5.2.39 | CC0-1.0（grab3d.com・Cozy Home Kit・2026-09-26） |
| acorn.glb | media/models/props/acorn.glb | 718,616 B | `ece8c341fb73a973…` | Khronos glTF Blender I/O v5.2.39 | CC0-1.0（grab3d.com・Cozy Nature Kit・2026-10-26） |
| carrot.glb | media/models/props/carrot.glb | 717,716 B | `d2317141f5dfb1fb…` | Khronos glTF Blender I/O v5.2.39 | CC0-1.0（grab3d.com・Cozy Fruit & Vegetables Kit・2026-10-19） |
| B489_01_sauna_hat.glb | media/models/props/sauna_hat.glb | 2,255,376 B | `b01dc5bf97e88dda…` | Khronos glTF Blender I/O v5.3.43 | 記載なし（GLB の extras・asset に出典・ライセンスの情報がありません。ご確認ください） |

## 2. 中身と使い方

| モデル | メッシュ構成 | 寸法（受領・ノードの位置込み） | 原点・座標軸 | マテリアル・テクスチャ | 使う場所 | 表示倍率 | 1 か所の本数 |
|---|---|---|---|---|---|---|---|
| banana.glb | 1 メッシュ・8,340 頂点・**14,480 三角形** | 17.6 × 3.7 × 6.5 cm（X × Y × Z） | 原点：底面の中心付近（Y = 0 が底）・+Y 上・長さは +X | banana_body_pbr（baseColorTexture, metallicRoughnessTexture, normalTexture・doubleSided）／画像 jpeg 2048px, jpeg 2048px, jpeg 2048px | Cさん：私物のバナナ（3 本の房）・View Room の夕食のバナナ（3 本の房） | 1.0（私物）・0.85（食事。小皿 直径 15 cm に載る大きさ） | 3（私物）＋ 3（View Room） |
| acorn.glb | 1 メッシュ・7,442 頂点・**10,944 三角形** | 13.3 × 2.2 × 12.1 cm（X × Y × Z） | 原点：底面の中心付近（Y = 0 が底）・+Y 上・長さは +X | acorn_body_pbr（baseColorTexture, metallicRoughnessTexture, normalTexture・doubleSided）／画像 jpeg 2048px, jpeg 2048px, jpeg 2048px | Sさん：私物のドングリ（受領の GLB が実 4 個・殻斗 1 個のセット） | 1.9 | 1 |
| carrot.glb | 1 メッシュ・6,195 頂点・**7,776 三角形** | 21.6 × 3.1 × 8.9 cm（X × Y × Z） | 原点：底面の中心付近（Y = 0 が底）・+Y 上・長さは +X | carrot_body_pbr（baseColorTexture, metallicRoughnessTexture, normalTexture・doubleSided）／画像 jpeg 2048px, jpeg 2048px, jpeg 2048px | Mさん：私物のニンジン（3 本） | 1.0 | 3 |
| sauna_hat.glb | 1 メッシュ・6,075 頂点・**8,940 三角形** | 30.5 × 14.7 × 30.5 cm（X × Y × Z） | 原点：底面の中心付近（Y = 0 が底）・+Y 上・長さは +X | B489_01_sauna_hat（baseColorTexture, metallicRoughnessTexture, normalTexture, emissiveTexture・doubleSided）／画像 png 1024px, png 1024px, png 1024px, png 1024px | Aさん：私物のサウナハット | 0.66 | 1 |

補足：

- バナナの軸は +X の端、ニンジンの葉は +X 側。どちらも私物では持ち主の前後方向（座面の奥行き）に寝かせます（yaw 90°）。
- サウナハットの発光テクスチャ（emissiveTexture）は全面が黒で、夜に光りません。法線マップはほぼ平坦です（質感は受領のまま）。
- ドングリの GLB は実 4 個（熟した茶色 2・未熟の緑 1・殻斗が外れた実 1）と空の殻斗 1 個のセットなので、そのまま 1 セットを置いています（「複数個・殻斗」を満たす）。

## 3. 描画負荷（1 乗り物あたり）

| 項目 | 値 |
|---|---|
| GLB の Mesh | 私物 8 個（バナナ 3・ニンジン 3・ドングリ 1・ハット 1）＋ View Room のバナナ 3 個（夕食の時間だけ） |
| 共有 | ジオメトリ 4・マテリアル 4（列車・船・私物・食事で共有。同じ GLB は 1 回だけ読み込み） |
| 三角形 | 私物：バナナ 43,440・ニンジン 23,328・ドングリ 10,944・ハット 8,940（各部屋の区画が見えているときだけ描画）。View Room のバナナ 43,440 |
| テクスチャ | 読み込み時に 512 px（受領 1024〜2048 px → GPU メモリ 1/4〜1/16） |
| ダウンロード | 4 ファイル 計 4.4 MB（2027-01-02 以降の私物の表示時・View Room の夕食の時だけ。2 回目以降はキャッシュ） |

## 4. 将来改善候補（今回は実施していません）

- ダウンロードを小さくするなら、テクスチャを 512 px にした配信用 GLB（約 0.3〜0.5 MB）を別に作る方法があります（受領の GLB は残したまま）。
- バナナの三角形（1 本 14,480）は小物としては多めです。描画が重い端末があれば、簡略化した配信用 GLB が候補です。
- サウナハットの出典・ライセンスは GLB に記載がないため、受領元でのご確認をおすすめします。

## 5. 昼食イベントの料理（2026-12-30 受領・追加）

受領の GLB は変更せず、`tools/build_lunch_props.mjs` で軽くした配信用の GLB を別に作った。受領の GLB はアプリが読まないため、リポジトリには入れていない（再生成には受領の GLB が必要）。

| 受領ファイル | 受領時 | 配信用 | 配信用の中身 | 出典・ライセンス |
|---|---|---|---|---|
| desert-scorpion.glb | 2,003,312 B・18,748 三角形・`ecd291bae73048a9…` | media/models/props/fried_scorpion.glb（205,824 B・`4091b531197f85dd…`） | 4,000 三角形・色 512 px・法線 256 px | **未確認**（GLB の asset・extras に記載なし。配布元とライセンスの情報が必要） |
| brown-tarantula.glb | 2,184,112 B・19,784 三角形・`7cc672beaf29189c…` | media/models/props/fried_tarantula.glb（204,368 B・`e464f0becdf68061…`） | 4,000 三角形・色 512 px・法線 256 px | **未確認**（同上） |

- 加工：三角形の削減、テクスチャの縮小、揚げ物の濃い茶色への置き換え、金属・粗さの画像を省いて値で指定。形は変えていない。
- 使う場所：12:15–13:00 のサソリの串揚げ（5 匹・倍率 0.0375）、12:45–13:00 のタランチュラの唐揚げ（3 匹・倍率 0.054、高さだけ 0.85 倍）。
- 共有：各モデルのジオメトリとマテリアルは 1 つだけで、匹数ぶんの Mesh が共有する。読み込みは 1 ページにつき 1 回。
- サソリの受領モデルは歩く脚が左右 2 本ずつの造形（実物は 4 本ずつ）。足していない。
- 皿と串は手作りの形（`js/interior/lunchdishes.js`）。
