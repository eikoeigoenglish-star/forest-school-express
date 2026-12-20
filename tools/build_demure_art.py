#!/usr/bin/env python3
"""【DemureBreaker:art】DEMURE BREAKER の敵の絵（Web 表示用 WebP）を元の素材から作る。
  使い方：python3 tools/build_demure_art.py
  設定は js/games/demurebreaker/config.js の ENEMIES[].art.crop（画像ごとの切り出し矩形）と ART_BG（背景色）だけ（node で読む）。
  処理：元の PNG（media/games/demure-breaker/original/<id>.png。変更しない）→ crop で切り出し
  【Slim】元の PNG は 2026-12-20 の減量で同梱をやめた。作り直すときは退避 ZIP の original/ をこの場所に戻してから実行する
        → 画像の縁につながる白い背景（明るく彩度の低い画素）を ART_BG の 1 色にそろえる（マスクの白など人物の中の白は縁とつながらないので残す）
        → 長辺 720 px に縮小（縦横比そのまま）→ WebP（品質 86）で img/<id>.webp
  人物のデザイン・縦横比は変えない（拡大縮小と切り出し・背景色の統一だけ）。
"""
import json, subprocess, sys, os
from collections import deque
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = os.path.join(ROOT, 'media/games/demure-breaker')
cfg = json.loads(subprocess.check_output(['node', '-e', "import('./js/games/demurebreaker/config.js').then((m) => console.log(JSON.stringify({ bg: m.ART_BG, enemies: m.ENEMIES.map((e) => ({ id: e.id, art: e.art })) })))"], cwd=ROOT))
BG = np.array(cfg['bg'], np.uint8)

def flatten_bg(a):
    """縁から連結した「白っぽい」画素を BG にする（明るさ ≥ 222・彩度の幅 ≤ 18）。境界は 1 px ぼかしてなじませる"""
    h, w, _ = a.shape
    mx, mn = a.max(2).astype(int), a.min(2).astype(int)
    white = (mn >= 222) & (mx - mn <= 18)
    seen = np.zeros((h, w), bool)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if white[y, x] and not seen[y, x]: seen[y, x] = True; q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if white[y, x] and not seen[y, x]: seen[y, x] = True; q.append((y, x))
    while q:
        y, x = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and white[ny, nx] and not seen[ny, nx]:
                seen[ny, nx] = True; q.append((ny, nx))
    out = a.copy()
    out[seen] = BG
    return out, seen.mean()

report = {}
for e in cfg['enemies']:
    x0, y0, x1, y1 = e['art']['crop']
    im = Image.open(os.path.join(D, 'original', f"{e['id']}.png")).convert('RGB')
    assert 0 <= x0 < x1 <= im.width and 0 <= y0 < y1 <= im.height, e['id']
    c = im.crop((x0, y0, x1, y1))
    s = 720 / max(c.size)
    small = c.resize((round(c.width * s), round(c.height * s)), Image.LANCZOS)
    a, ratio = flatten_bg(np.asarray(small).copy())
    out = os.path.join(D, 'img', f"{e['id']}.webp")
    Image.fromarray(a).save(out, quality=86, method=6)
    report[e['id']] = {'crop': [x0, y0, x1, y1], 'size': small.size, 'bgRatio': round(float(ratio), 3), 'kb': os.path.getsize(out) // 1024}
print(json.dumps(report, ensure_ascii=False))
