#!/usr/bin/env python3
"""【FullVoiceV5】Yさんの書道作品「弩変態」の紙面（縦書き・上から 弩 / 変 / 態）を PNG にする（一度だけ実行して media に保存）。
  文字は画像生成ではなく、毛筆書体のフォント（Yuji Syuku・SIL Open Font License 1.1・Google Fonts）のグリフをそのまま描く。
  → どの端末のフォントにも依存せず、字形は常に正確（「弩」を「怒」「努」にしない）。
  紙：生成りの和紙（繊維の筋・わずかなむら）。墨：黒（わずかに滲ませる）。落款：朱の小さな角印（文字なしの模様）。
  使い方：python3 tools/build_calligraphy.py <YujiSyuku-Regular.ttf>
"""
import sys, random, os
from PIL import Image, ImageDraw, ImageFont, ImageFilter

FONT = sys.argv[1]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'media/calligraphy/dohentai.png')
TEXT = '弩変態'
W, H = 320, 640
rnd = random.Random(20261215)

paper = Image.new('RGB', (W, H), (243, 236, 219))
d = ImageDraw.Draw(paper)
for _ in range(1400):  # 和紙の繊維
    x, y = rnd.uniform(0, W), rnd.uniform(0, H)
    l = rnd.uniform(4, 22)
    a = rnd.uniform(-0.6, 0.6)
    c = rnd.randint(222, 236)
    d.line([(x, y), (x + l * (1 if rnd.random() < 0.5 else -1) * 0.9, y + l * a * 0.4)], fill=(c, c - 6, c - 18), width=1)
paper = paper.filter(ImageFilter.GaussianBlur(0.6))

# 墨（グリフ → マスク → 少し滲ませてしきい値 → 縁のかすれ）
font = ImageFont.truetype(FONT, 172)
mask = Image.new('L', (W, H), 0)
md = ImageDraw.Draw(mask)
y = 52
for ch in TEXT:
    bb = md.textbbox((0, 0), ch, font=font)
    cw, chh = bb[2] - bb[0], bb[3] - bb[1]
    md.text(((W - cw) / 2 - bb[0], y - bb[1]), ch, font=font, fill=255)
    y += chh + 24
soft = mask.filter(ImageFilter.GaussianBlur(1.4))
ink = soft.point(lambda v: 255 if v > 110 else int(v * 1.6))
ink_img = Image.new('RGB', (W, H), (22, 20, 18))
paper.paste(ink_img, (0, 0), ink)

# 落款（朱の角印・文字なし）
s = Image.new('RGBA', (34, 34), (0, 0, 0, 0))
sd = ImageDraw.Draw(s)
sd.rectangle([1, 1, 32, 32], outline=(178, 42, 34, 235), width=3)
sd.rectangle([9, 9, 24, 24], fill=(178, 42, 34, 215))
paper.paste(s, (W - 66, H - 74), s)
paper.save(OUT, optimize=False)
print('wrote', OUT, paper.size)
