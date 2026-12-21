#!/usr/bin/env python3
"""【DemureBreaker】元日のYさんの書き初め「脱淑入変」の紙面（2 列の縦書き：右列 脱・淑／左列 入・変。変の左に犬の肉球の朱印）。
  使い方：python3 tools/build_kakizome.py <YujiSyuku-Regular.ttf> <out.png>  → 768×1056 の JPEG（quality 88）に縮小して media/calligraphy/datsushuku-nyuhen.jpg
  文字は毛筆書体のフォント（Yuji Syuku・SIL OFL 1.1）のグリフを描いた画像（画像生成ではない）。フォント自体は同梱しない。
"""
import math, random, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageChops
import numpy as np
W, H = 1024, 1408
rng = np.random.default_rng(20270101)
random.seed(20270101)
# ---- 和紙（生成り・繊維・ムラ） ----
base = np.zeros((H, W, 3), np.float32)
base[:] = (238, 230, 212)
noise = rng.normal(0, 1, (H // 8, W // 8)).astype(np.float32)
mura = np.array(Image.fromarray(((noise - noise.min()) / (np.ptp(noise)) * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC), np.float32) / 255 - 0.5
base += mura[..., None] * 14
base += rng.normal(0, 3.2, (H, W, 1))
paper = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8))
d = ImageDraw.Draw(paper, 'RGBA')
for _ in range(900):  # 繊維
    x, y = random.uniform(0, W), random.uniform(0, H)
    a = random.uniform(0, math.pi); L = random.uniform(8, 46)
    pts = [(x + math.cos(a) * t * L + random.uniform(-1.5, 1.5), y + math.sin(a) * t * L + random.uniform(-1.5, 1.5)) for t in (0, 0.33, 0.66, 1)]
    d.line(pts, fill=(196, 182, 150, random.randint(30, 80)), width=1)
# ---- 墨（筆文字）----
font = None
S = 2  # 2 倍で描いて縮小（にじみ・かすれ）
ink = Image.new('L', (W * S, H * S), 0)
di = ImageDraw.Draw(ink)
fs = ImageFont.truetype(sys.argv[1], 370 * S)
cells = {  # 文字: (中心 x, 中心 y) ［右列 = 先に読む］
    '脱': (0.715 * W, 0.285 * H),
    '淑': (0.715 * W, 0.665 * H),
    '入': (0.345 * W, 0.285 * H),
    '変': (0.345 * W, 0.665 * H),
}
for ch, (cx, cy) in cells.items():
    jx, jy = random.uniform(-6, 6), random.uniform(-8, 8)
    bb = di.textbbox((0, 0), ch, font=fs)
    w, h = bb[2] - bb[0], bb[3] - bb[1]
    di.text(((cx + jx) * S - w / 2 - bb[0], (cy + jy) * S - h / 2 - bb[1]), ch, font=fs, fill=255)
ink = ink.filter(ImageFilter.MaxFilter(5))  # 太筆
a = np.array(ink, np.float32) / 255
# かすれ：筆の運び方向（縦）に流れるノイズで端だけ削る
streak = rng.random((H * S // 3, W * S // 24)).astype(np.float32)
streak = np.array(Image.fromarray((streak * 255).astype(np.uint8)).resize((W * S, H * S), Image.BICUBIC), np.float32) / 255
edge = np.array(ink.filter(ImageFilter.GaussianBlur(6)), np.float32) / 255
dry = (edge < 0.82) & (streak > 0.78)
a[dry] *= 0.25
ink2 = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).resize((W, H), Image.LANCZOS)
bleed = ink2.filter(ImageFilter.GaussianBlur(2.2))  # にじみ
alpha = ImageChops.lighter(ink2, bleed.point(lambda v: int(v * 0.55)))
inkcol = Image.new('RGB', (W, H), (22, 20, 19))
paper.paste(inkcol, (0, 0), alpha)
# ---- 朱印：犬の肉球（変の左） ----
seal = Image.new('RGBA', (W, H), (0, 0, 0, 0))
ds = ImageDraw.Draw(seal)
VER = (205, 52, 34)
sx, sy, r = 0.095 * W, 0.70 * H, 0.062 * W  # 変（中心 x 0.31W・幅 ≈ 0.36W）の左の余白
ds.rounded_rectangle((sx - r * 1.05, sy - r * 1.18, sx + r * 1.05, sy + r * 1.18), radius=r * 0.18, outline=VER + (255,), width=7)
ds.ellipse((sx - r * 0.5, sy - r * 0.02, sx + r * 0.5, sy + r * 0.78), fill=VER + (255,))  # 大きい肉球
for k, (ox, oy, rr) in enumerate([(-0.62, -0.42, 0.21), (-0.22, -0.78, 0.22), (0.22, -0.78, 0.22), (0.62, -0.42, 0.21)]):
    ds.ellipse((sx + (ox - rr) * r, sy + (oy - rr * 1.15) * r, sx + (ox + rr) * r, sy + (oy + rr * 1.15) * r), fill=VER + (255,))
sa = np.array(seal)
grain = rng.random(sa.shape[:2]) < 0.10  # 印肉のかすれ
sa[grain, 3] = (sa[grain, 3] * 0.35).astype(np.uint8)
seal = Image.fromarray(sa).filter(ImageFilter.GaussianBlur(0.6))
paper.paste(seal, (0, 0), seal)
paper.save(sys.argv[2], optimize=True)
# 確認用：各文字のセル位置（テスト・報告用）
import json; json.dump({k: [round(v[0] / W, 3), round(v[1] / H, 3)] for k, v in cells.items()} | {'seal': [round(sx / W, 3), round(sy / H, 3)]}, open(sys.argv[2] + '.layout.json', 'w'), ensure_ascii=False)
