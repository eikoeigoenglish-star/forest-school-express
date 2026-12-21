/**
 * interior/textures.js — 【v11】室内用の手続きテクスチャ（Canvas 2D・外部画像なし）
 * ---------------------------------------------------------------------------
 * すべて 512px 以下。木目・布・絨毯・腰壁・テーブルクロス・額の絵・ドアの曇りガラスなど。
 * UV はメートル単位なので、tile（1 枚が何 m か）を userData.tile に持たせ repeat を合わせる。
 */
import * as THREE from 'three';
import { rng } from './kit.js';

function canvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function tex(c, tile = 1, { repeat = true, srgb = true, aniso = 4 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    const [tx, ty] = Array.isArray(tile) ? tile : [tile, tile];
    t.repeat.set(1 / tx, 1 / ty);
  }
  t.anisotropy = aniso;
  t.userData.tile = tile;
  return t;
}

function noise(g, w, h, amt, seed = 7, size = 1) {
  const r = rng(seed);
  for (let i = 0; i < (w * h) / (size * size * 3); i++) {
    const a = (r() - 0.5) * amt;
    g.fillStyle = a > 0 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${-a})`;
    g.fillRect(r() * w, r() * h, size, size);
  }
}

/** 木目（縦方向 = v に沿う）。tile 0.9 m */
export function woodTexture(base = '#8a5530', seed = 3) {
  const S = 512;
  const [c, g] = canvas(S);
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  const r = rng(seed);
  for (let i = 0; i < 70; i++) {
    const x = r() * S;
    const w = 1 + r() * 4;
    const dark = r() < 0.6;
    g.strokeStyle = dark ? `rgba(60,30,12,${0.08 + r() * 0.16})` : `rgba(255,220,170,${0.05 + r() * 0.08})`;
    g.lineWidth = w;
    g.beginPath();
    const amp = 2 + r() * 6;
    const f = 0.004 + r() * 0.01;
    const ph = r() * 6;
    for (let y = -4; y <= S + 4; y += 8) {
      const xx = x + Math.sin(y * f + ph) * amp;
      if (y < 0) g.moveTo(xx, y);
      else g.lineTo(xx, y);
    }
    g.stroke();
  }
  noise(g, S, S, 0.06, seed + 1, 2);
  return tex(c, 0.9);
}

/** 床の板張り（板幅 0.16 m）。tile 1.28 m */
export function plankTexture() {
  const S = 512;
  const [c, g] = canvas(S);
  const r = rng(11);
  const n = 8;
  const pw = S / n;
  for (let i = 0; i < n; i++) {
    const l = 0.86 + r() * 0.2;
    g.fillStyle = `rgb(${Math.round(128 * l)},${Math.round(82 * l)},${Math.round(46 * l)})`;
    g.fillRect(0, i * pw, S, pw);
    for (let k = 0; k < 14; k++) {
      g.strokeStyle = `rgba(60,30,10,${0.06 + r() * 0.1})`;
      g.lineWidth = 1 + r() * 2;
      const y = i * pw + r() * pw;
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(S * 0.3, y + (r() - 0.5) * 6, S * 0.6, y + (r() - 0.5) * 6, S, y);
      g.stroke();
    }
    // 継ぎ目
    g.fillStyle = 'rgba(40,20,8,0.55)';
    g.fillRect(0, i * pw, S, 2);
    const jx = r() * S;
    g.fillRect(jx, i * pw, 2, pw);
  }
  noise(g, S, S, 0.05, 12, 2);
  return tex(c, 1.28);
}

/** 【v16】船の甲板（チーク材：明るい茶の細い板 + 黒いコーキングの目地）。tile 1.28 m */
export function deckTexture() {
  const S = 512;
  const [c, g] = canvas(S);
  const r = rng(1607);
  const n = 12;
  const pw = S / n;
  for (let i = 0; i < n; i++) {
    const l = 0.88 + r() * 0.18;
    g.fillStyle = `rgb(${Math.round(176 * l)},${Math.round(128 * l)},${Math.round(82 * l)})`;
    g.fillRect(0, i * pw, S, pw);
    for (let k = 0; k < 10; k++) {
      g.strokeStyle = `rgba(90,55,25,${0.05 + r() * 0.08})`;
      g.lineWidth = 1 + r() * 1.5;
      const y = i * pw + r() * pw;
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(S * 0.3, y + (r() - 0.5) * 4, S * 0.6, y + (r() - 0.5) * 4, S, y);
      g.stroke();
    }
    g.fillStyle = 'rgba(25,20,15,0.85)';
    g.fillRect(0, i * pw, S, 3); // コーキングの目地
    const jx = r() * S;
    g.fillRect(jx, i * pw, 2, pw);
  }
  noise(g, S, S, 0.05, 12, 2);
  return tex(c, 1.28);
}

/** 緑の布（ベンチ）：細かい織り目とわずかなムラ。tile 0.5 m */
export function fabricTexture(base = '#3f6b45') {
  const S = 256;
  const [c, g] = canvas(S);
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 2) {
    g.fillStyle = `rgba(255,255,255,${y % 4 === 0 ? 0.035 : 0})`;
    g.fillRect(0, y, S, 1);
  }
  for (let x = 0; x < S; x += 2) {
    g.fillStyle = `rgba(0,0,0,${x % 4 === 0 ? 0.04 : 0})`;
    g.fillRect(x, 0, 1, S);
  }
  noise(g, S, S, 0.08, 21, 2);
  return tex(c, 0.5);
}

/** 絨毯（深緑の地にアイボリーの縁取りと小さな唐草）。UV 0..1 で 1 枚貼り */
export function carpetTexture() {
  const W = 512;
  const H = 384;
  const [c, g] = canvas(W, H);
  g.fillStyle = '#4c6b4a';
  g.fillRect(0, 0, W, H);
  // 地模様（小さな菱形）
  g.strokeStyle = 'rgba(220,226,190,0.13)';
  g.lineWidth = 1.5;
  for (let y = 0; y < H; y += 24) {
    for (let x = (y / 24) % 2 ? 12 : 0; x < W; x += 24) {
      g.beginPath();
      g.moveTo(x, y - 6);
      g.lineTo(x + 6, y);
      g.lineTo(x, y + 6);
      g.lineTo(x - 6, y);
      g.closePath();
      g.stroke();
    }
  }
  // 縁
  const bd = (inset, w, col) => {
    g.strokeStyle = col;
    g.lineWidth = w;
    g.strokeRect(inset, inset, W - inset * 2, H - inset * 2);
  };
  g.fillStyle = '#365236';
  g.fillRect(0, 0, W, 30);
  g.fillRect(0, H - 30, W, 30);
  g.fillRect(0, 0, 30, H);
  g.fillRect(W - 30, 0, 30, H);
  bd(8, 3, '#d9d3ae');
  bd(26, 2, '#c9b77a');
  bd(36, 1.5, 'rgba(217,211,174,0.6)');
  // 葉の模様（縁の中）
  g.fillStyle = 'rgba(217,211,174,0.55)';
  const leaf = (x, y, a) => {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.beginPath();
    g.ellipse(0, 0, 6, 2.6, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  };
  for (let x = 44; x < W - 40; x += 22) {
    leaf(x, 17, 0.5);
    leaf(x + 9, 17, -0.5);
    leaf(x, H - 17, -0.5);
    leaf(x + 9, H - 17, 0.5);
  }
  for (let y = 44; y < H - 40; y += 22) {
    leaf(17, y, 1.1);
    leaf(W - 17, y, -1.1);
  }
  noise(g, W, H, 0.09, 31, 2);
  return tex(c, 1, { repeat: false });
}

/** アイボリーの壁（漆喰風のわずかなムラ）。tile 1 m */
export function plasterTexture() {
  const S = 256;
  const [c, g] = canvas(S);
  g.fillStyle = '#f1e9d6';
  g.fillRect(0, 0, S, S);
  noise(g, S, S, 0.05, 41, 3);
  noise(g, S, S, 0.03, 42, 1);
  return tex(c, 1);
}

/** 緑の腰壁（縦板の溝）。tile 0.6 m（横）× 0.9 m（縦） */
export function wainscotTexture() {
  const W = 256;
  const H = 384;
  const [c, g] = canvas(W, H);
  g.fillStyle = '#365a3c';
  g.fillRect(0, 0, W, H);
  const n = 4;
  for (let i = 0; i < n; i++) {
    const x = (i * W) / n;
    g.fillStyle = 'rgba(0,0,0,0.28)';
    g.fillRect(x, 0, 3, H);
    g.fillStyle = 'rgba(255,255,255,0.08)';
    g.fillRect(x + 3, 0, 2, H);
  }
  // 上下の框
  g.fillStyle = 'rgba(0,0,0,0.18)';
  g.fillRect(0, 0, W, 10);
  g.fillRect(0, H - 14, W, 14);
  noise(g, W, H, 0.06, 51, 2);
  return tex(c, [0.6, 0.9]);
}

/** テーブルクロス（緑とアイボリーのギンガム）。tile 0.24 m */
export function ginghamTexture() {
  const S = 128;
  const [c, g] = canvas(S);
  g.fillStyle = '#efe9d6';
  g.fillRect(0, 0, S, S);
  g.fillStyle = 'rgba(58,104,70,0.55)';
  for (let i = 0; i < 4; i++) {
    g.fillRect(i * 32, 0, 16, S);
    g.fillRect(0, i * 32, S, 16);
  }
  noise(g, S, S, 0.06, 61, 1);
  return tex(c, 0.24);
}

/** 額の絵（森）。UV 0..1 */
export function forestPaintingTexture(seed = 5) {
  const W = 256;
  const H = 192;
  const [c, g] = canvas(W, H);
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#cfe3e6');
  sky.addColorStop(0.6, '#e9efe0');
  sky.addColorStop(1, '#b9cf9e');
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  const r = rng(seed);
  const tree = (x, base, h, col) => {
    g.fillStyle = '#5d4128';
    g.fillRect(x - 2, base - h * 0.25, 4, h * 0.25);
    g.fillStyle = col;
    for (let k = 0; k < 3; k++) {
      const y = base - h * 0.2 - k * h * 0.25;
      const w = h * (0.32 - k * 0.07);
      g.beginPath();
      g.moveTo(x, y - h * 0.35);
      g.lineTo(x + w, y);
      g.lineTo(x - w, y);
      g.closePath();
      g.fill();
    }
  };
  g.fillStyle = '#9bb98a';
  g.beginPath();
  g.moveTo(0, H * 0.62);
  g.quadraticCurveTo(W * 0.4, H * 0.45, W, H * 0.6);
  g.lineTo(W, H);
  g.lineTo(0, H);
  g.fill();
  for (let i = 0; i < 9; i++) tree(r() * W, H * (0.68 + r() * 0.1), 50 + r() * 40, ['#3f6e46', '#2f5a3a', '#4f8152'][i % 3]);
  for (let i = 0; i < 5; i++) tree(r() * W, H * (0.9 + r() * 0.08), 80 + r() * 40, ['#2c5235', '#3a6a40'][i % 2]);
  noise(g, W, H, 0.08, seed + 3, 2);
  return tex(c, 1, { repeat: false });
}

/** 小さな花柄（クッション）。tile 0.3 m */
export function cushionTexture() {
  const S = 128;
  const [c, g] = canvas(S);
  g.fillStyle = '#f2ecdb';
  g.fillRect(0, 0, S, S);
  g.fillStyle = 'rgba(86,130,88,0.55)';
  const r = rng(71);
  for (let i = 0; i < 10; i++) {
    const x = r() * S;
    const y = r() * S;
    for (let k = 0; k < 5; k++) {
      g.save();
      g.translate(x, y);
      g.rotate((k / 5) * Math.PI * 2 + r());
      g.beginPath();
      g.ellipse(6, 0, 6, 2.4, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  }
  noise(g, S, S, 0.05, 72, 1);
  return tex(c, 0.3);
}

/** ドアの曇りガラス（葉の紋章）。UV 0..1 */
export function frostedLeafTexture() {
  const W = 128;
  const H = 192;
  const [c, g] = canvas(W, H);
  const gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, '#e8efe6');
  gr.addColorStop(1, '#d4dfd2');
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(60,110,70,0.55)';
  g.fillStyle = 'rgba(80,130,85,0.35)';
  g.lineWidth = 2;
  g.save();
  g.translate(W / 2, H / 2 + 10);
  for (const [a, s] of [[0, 1], [-0.7, 0.75], [0.7, 0.75], [-1.25, 0.55], [1.25, 0.55]]) {
    g.save();
    g.rotate(a);
    g.beginPath();
    g.ellipse(0, -26 * s, 9 * s, 24 * s, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.restore();
  }
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(0, 26);
  g.stroke();
  g.restore();
  noise(g, W, H, 0.06, 81, 2);
  return tex(c, 1, { repeat: false });
}

/** 真鍮の部屋番号プレート（「Room 1」など）。UV 0..1 */
export function plateTexture(text = 'Room 1') {
  const W = 256;
  const H = 96;
  const [c, g] = canvas(W, H);
  const gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, '#3a5a3e');
  gr.addColorStop(1, '#2a4630');
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);
  g.strokeStyle = '#d6b46a';
  g.lineWidth = 6;
  g.strokeRect(5, 5, W - 10, H - 10);
  g.fillStyle = '#ecd69a';
  // 長い文字列（Dining & Lounge・CREW ROOM など）は幅に合わせて小さく
  let fs = 46;
  const fnt = (n) => `600 ${n}px Georgia, "Times New Roman", "Hiragino Mincho ProN", serif`;
  g.font = fnt(fs);
  while (fs > 18 && g.measureText(text).width > W - 84) g.font = fnt(--fs);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, W / 2 + 14, H / 2 + 3);
  // 小さな葉
  g.save();
  g.translate(38, H / 2);
  g.rotate(-0.5);
  g.beginPath();
  g.ellipse(0, 0, 7, 15, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();
  return tex(c, 1, { repeat: false });
}

/** 本の背（色違い）は頂点カラーで塗るので、背の帯だけのテクスチャ。tile 0.04 m（幅）× 0.25 m */
export function bookSpineTexture() {
  const W = 32;
  const H = 128;
  const [c, g] = canvas(W, H);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(214,180,106,0.9)';
  g.fillRect(0, 14, W, 5);
  g.fillRect(0, H - 22, W, 5);
  g.fillStyle = 'rgba(0,0,0,0.12)';
  g.fillRect(0, 0, 2, H);
  return tex(c, [0.04, 0.25], { aniso: 2 });
}

/** 籐かご */
export function wickerTexture() {
  const S = 128;
  const [c, g] = canvas(S);
  g.fillStyle = '#b98a50';
  g.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 8) {
    for (let x = 0; x < S; x += 16) {
      const o = (y / 8) % 2 ? 8 : 0;
      g.fillStyle = 'rgba(255,230,180,0.25)';
      g.fillRect(x + o, y, 10, 6);
      g.fillStyle = 'rgba(70,40,10,0.35)';
      g.fillRect(x + o + 10, y, 2, 8);
    }
  }
  noise(g, S, S, 0.07, 91, 1);
  return tex(c, 0.12);
}

/** 放射状のやわらかい円（影・光だまり・接地リング）。UV 0..1 */
export function radialTexture(inner = 0, outer = 1, ring = false) {
  const S = 128;
  const [c, g] = canvas(S);
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  if (ring) {
    gr.addColorStop(0, 'rgba(255,255,255,0)');
    gr.addColorStop(0.62, 'rgba(255,255,255,0.05)');
    gr.addColorStop(0.8, 'rgba(255,255,255,1)');
    gr.addColorStop(0.9, 'rgba(255,255,255,0.35)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
  } else {
    gr.addColorStop(inner, 'rgba(255,255,255,1)');
    gr.addColorStop((inner + outer) / 2, 'rgba(255,255,255,0.45)');
    gr.addColorStop(outer, 'rgba(255,255,255,0)');
  }
  g.fillStyle = gr;
  g.fillRect(0, 0, S, S);
  return tex(c, 1, { repeat: false, srgb: false });
}

/** 葉っぱ（プレイヤー）の葉脈。UV 0..1（葉の外形の外接矩形） */
export function leafVeinTexture() {
  const W = 128;
  const H = 192;
  const [c, g] = canvas(W, H);
  const gr = g.createLinearGradient(0, H, W, 0);
  gr.addColorStop(0, '#5fae3c');
  gr.addColorStop(1, '#93d14f');
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(214,240,160,0.85)';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(W / 2, H);
  g.quadraticCurveTo(W / 2 + 4, H / 2, W / 2, 8);
  g.stroke();
  g.lineWidth = 1.6;
  for (let i = 1; i <= 5; i++) {
    const y = H - i * (H / 6.2);
    g.beginPath();
    g.moveTo(W / 2 + 1, y);
    g.quadraticCurveTo(W * 0.72, y - 12, W * 0.9, y - 28);
    g.moveTo(W / 2 - 1, y);
    g.quadraticCurveTo(W * 0.28, y - 12, W * 0.1, y - 28);
    g.stroke();
  }
  return tex(c, 1, { repeat: false });
}

/** 吹き出し・名札のスプライト用 Canvas テクスチャ */
export function bubbleTexture() {
  const W = 128;
  const H = 96;
  const [c, g] = canvas(W, H);
  g.fillStyle = 'rgba(0,0,0,0)';
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#fbf8ef';
  g.strokeStyle = 'rgba(40,70,46,0.35)';
  g.lineWidth = 3;
  g.beginPath();
  g.roundRect(8, 8, W - 16, H - 34, 26);
  g.moveTo(W / 2 - 10, H - 27);
  g.lineTo(W / 2, H - 10);
  g.lineTo(W / 2 + 10, H - 27);
  g.fill();
  g.stroke();
  g.fillStyle = '#3d5f45';
  for (let i = -1; i <= 1; i++) {
    g.beginPath();
    g.arc(W / 2 + i * 18, (H - 26) / 2 + 4, 5, 0, Math.PI * 2);
    g.fill();
  }
  return tex(c, 1, { repeat: false });
}

export function nameTagTexture(text) {
  const W = 256;
  const H = 64;
  const [c, g] = canvas(W, H);
  g.font = '700 26px "Hiragino Kaku Gothic ProN", "Noto Sans JP", "Yu Gothic UI", sans-serif';
  const tw = Math.min(W - 16, g.measureText(text).width + 32);
  g.fillStyle = 'rgba(38,68,45,0.88)';
  g.beginPath();
  g.roundRect((W - tw) / 2, 10, tw, H - 20, 20);
  g.fill();
  g.fillStyle = '#f6efd8';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, W / 2, H / 2 + 1);
  return tex(c, 1, { repeat: false });
}

/** 廊下のランナー（深緑の地にアイボリーの縁線）。U = 長手方向 tile 1 m、V = 幅 0..1 */
export function runnerTexture() {
  const W = 256;
  const H = 128;
  const [c, g] = canvas(W, H);
  g.fillStyle = '#466a48';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#d9d3ae';
  g.fillRect(0, 10, W, 4);
  g.fillRect(0, H - 14, W, 4);
  g.fillStyle = 'rgba(217,211,174,0.35)';
  for (let x = 0; x < W; x += 32) {
    g.save();
    g.translate(x + 16, H / 2);
    g.rotate(Math.PI / 4);
    g.fillRect(-7, -7, 14, 14);
    g.restore();
  }
  noise(g, W, H, 0.08, 111, 2);
  return tex(c, [1, 1]);
}

/** 窓の光だまり（四辺がやわらかい矩形）。UV 0..1 */
export function softRectTexture() {
  const S = 128;
  const [c, g] = canvas(S);
  const img = g.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const e = Math.min(x, y, S - 1 - x, S - 1 - y) / (S * 0.18);
      const a = Math.max(0, Math.min(1, e));
      const k = (y * S + x) * 4;
      img.data[k] = img.data[k + 1] = img.data[k + 2] = 255;
      img.data[k + 3] = Math.round(a * a * (3 - 2 * a) * 255);
    }
  }
  g.putImageData(img, 0, 0);
  return tex(c, 1, { repeat: false, srgb: false });
}


/** 葉の紋章（金）を描く共通関数 */
function drawLeafEmblem(g, x, y, s, col = '#d9b864') {
  g.save();
  g.translate(x, y);
  g.fillStyle = col;
  g.strokeStyle = col;
  for (const [a, k] of [[0, 1], [-0.72, 0.72], [0.72, 0.72], [-1.3, 0.5], [1.3, 0.5]]) {
    g.save();
    g.rotate(a);
    g.beginPath();
    g.ellipse(0, -s * 0.48 * k, s * 0.17 * k, s * 0.46 * k, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  g.lineWidth = Math.max(1.5, s * 0.06);
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(0, s * 0.5);
  g.stroke();
  g.restore();
}

/** 食堂のテーブルランナー（深緑 + 金の縁 + 葉の紋章）。UV 0..1 */
export function runnerLeafTexture() {
  const W = 512;
  const H = 96;
  const [c, g] = canvas(W, H);
  g.fillStyle = '#2f5a3a';
  g.fillRect(0, 0, W, H);
  g.strokeStyle = '#d9b864';
  g.lineWidth = 3;
  g.strokeRect(6, 6, W - 12, H - 12);
  g.lineWidth = 1.2;
  g.strokeRect(13, 13, W - 26, H - 26);
  for (const x of [W * 0.15, W * 0.5, W * 0.85]) drawLeafEmblem(g, x, H / 2 + 4, 34);
  noise(g, W, H, 0.06, 121, 2);
  return tex(c, 1, { repeat: false });
}

/** 壁のバナー（深緑の布に金の葉の紋章、下が燕尾）。UV 0..1・透明部分あり */
export function bannerTexture() {
  const W = 128;
  const H = 192;
  const [c, g] = canvas(W, H);
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#2c5236';
  g.beginPath();
  g.moveTo(8, 6);
  g.lineTo(W - 8, 6);
  g.lineTo(W - 8, H - 10);
  g.lineTo(W / 2, H - 40);
  g.lineTo(8, H - 10);
  g.closePath();
  g.fill();
  g.strokeStyle = '#d9b864';
  g.lineWidth = 3;
  g.stroke();
  drawLeafEmblem(g, W / 2, 84, 46);
  g.beginPath();
  g.arc(W / 2, 80, 40, 0, Math.PI * 2);
  g.lineWidth = 2;
  g.stroke();
  return tex(c, 1, { repeat: false });
}

/** 葉の紋章だけ（透明地）。UV 0..1 */
export function emblemTexture() {
  const S = 128;
  const [c, g] = canvas(S);
  g.clearRect(0, 0, S, S);
  drawLeafEmblem(g, S / 2, S / 2 + 10, 60, '#e2c071');
  return tex(c, 1, { repeat: false });
}

/**
 * 【v13】リンさんのひざ掛け（深緑 × アイボリーの落ち着いたチェック + 小さな葉の模様）。UV 0..1（1 枚の布）
 * 両端（v = 0 / 1）にアイボリーの帯と房（フリンジ）風の縁取り。
 */
export function lapBlanketTexture() {
  const S = 512;
  const [c, g] = canvas(S);
  g.fillStyle = '#2f5a3a';
  g.fillRect(0, 0, S, S);
  const N = 6; // チェックの数
  const cell = S / N;
  // 太い濃淡の帯（縦・横が重なる所が少し濃くなる）
  g.fillStyle = 'rgba(18,40,24,0.34)';
  for (let i = 0; i < N; i++) {
    g.fillRect(i * cell + cell * 0.5, 0, cell * 0.3, S);
    g.fillRect(0, i * cell + cell * 0.5, S, cell * 0.3);
  }
  g.fillStyle = 'rgba(120,160,110,0.20)';
  for (let i = 0; i < N; i++) {
    g.fillRect(i * cell + cell * 0.06, 0, cell * 0.16, S);
    g.fillRect(0, i * cell + cell * 0.06, S, cell * 0.16);
  }
  // アイボリーの細い二重線・真鍮色の細線
  for (let i = 0; i < N; i++) {
    const p = i * cell;
    g.fillStyle = 'rgba(244,236,214,0.86)';
    for (const o of [0.33, 0.39]) {
      g.fillRect(p + cell * o, 0, 2.2, S);
      g.fillRect(0, p + cell * o, S, 2.2);
    }
    g.fillStyle = 'rgba(214,178,98,0.7)';
    g.fillRect(p + cell * 0.9, 0, 1.4, S);
    g.fillRect(0, p + cell * 0.9, S, 1.4);
  }
  // 小さな葉（升目のひとつおき）
  const leaf = (x, y, s, rot) => {
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.fillStyle = 'rgba(236,228,200,0.88)';
    g.beginPath();
    g.moveTo(0, -s);
    g.bezierCurveTo(s * 0.75, -s * 0.4, s * 0.75, s * 0.5, 0, s);
    g.bezierCurveTo(-s * 0.75, s * 0.5, -s * 0.75, -s * 0.4, 0, -s);
    g.fill();
    g.strokeStyle = 'rgba(47,90,58,0.9)';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(0, -s * 0.8);
    g.lineTo(0, s * 1.25);
    g.stroke();
    g.restore();
  };
  const r = rng(913);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if ((i + j) % 2 === 0) leaf(i * cell + cell * 0.66, j * cell + cell * 0.2, 7.5, 0.5 + (r() - 0.5) * 0.5);
  // 織り目
  g.globalAlpha = 0.1;
  for (let y = 0; y < S; y += 3) {
    g.fillStyle = y % 6 ? '#000' : '#fff';
    g.fillRect(0, y, S, 1);
  }
  g.globalAlpha = 1;
  noise(g, S, S, 0.07, 914, 2);
  // 両端の帯と房
  for (const y0 of [0, S - 26]) {
    g.fillStyle = '#efe6cf';
    g.fillRect(0, y0, S, 26);
    g.fillStyle = 'rgba(47,90,58,0.85)';
    g.fillRect(0, y0 === 0 ? 20 : y0 + 2, S, 4);
    g.strokeStyle = 'rgba(150,132,92,0.55)';
    g.lineWidth = 1;
    for (let x = 2; x < S; x += 5) {
      g.beginPath();
      g.moveTo(x, y0 === 0 ? 0 : y0 + 8);
      g.lineTo(x, y0 === 0 ? 18 : S);
      g.stroke();
    }
  }
  // 左右の縁（かがり縫い）
  g.fillStyle = 'rgba(239,230,207,0.9)';
  g.fillRect(0, 0, 5, S);
  g.fillRect(S - 5, 0, 5, S);
  return tex(c, 1, { repeat: false, aniso: 8 });
}

/* 【Room1Desk:begin】リンさんの仕事スペース（オフィスチェアのメッシュ・ノート PC の画面） */
/** オフィスチェアの座面・背のメッシュ（濃いグレーの細かい織り目）。tile 0.06 m */
export function meshWeaveTexture() {
  const S = 64;
  const [c, g] = canvas(S);
  g.fillStyle = '#3a3e42';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < S; i += 4) {
    g.fillStyle = 'rgba(120,128,134,0.55)';
    g.fillRect(i, 0, 1.4, S);
    g.fillStyle = 'rgba(20,22,24,0.55)';
    g.fillRect(0, i + 2, S, 1.2);
  }
  return tex(c, 0.06);
}

/** ノート PC の画面（森の緑の壁紙に、作業中の窓 2 枚と 🌳 のドック）。UV 0〜1 に 1 枚 */
export function laptopScreenTexture() {
  const W = 256;
  const H = 168;
  const [c, g] = canvas(W, H);
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#2f5d48');
  bg.addColorStop(1, '#173329');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  const win = (x, y, w, h, light) => {
    g.fillStyle = light ? '#f4efe2' : '#1f2a2e';
    g.fillRect(x, y, w, h);
    g.fillStyle = light ? '#d8cfb8' : '#2f3d42';
    g.fillRect(x, y, w, 9);
    for (const [k, col] of [[0, '#e06b5a'], [1, '#e8c04f'], [2, '#6fb36a']]) {
      g.fillStyle = col;
      g.beginPath();
      g.arc(x + 6 + k * 7, y + 4.5, 2.2, 0, Math.PI * 2);
      g.fill();
    }
    const R = rng(x * 7 + y);
    for (let ly = y + 15; ly < y + h - 6; ly += 8) {
      g.fillStyle = light ? 'rgba(60,70,60,0.55)' : ['#7fd1a8', '#e8c27a', '#9cc4e4', '#c9d1c9'][Math.floor(R() * 4)];
      g.fillRect(x + 8 + (light ? 0 : Math.floor(R() * 3) * 6), ly, 20 + R() * (w - 40), 3);
    }
  };
  win(14, 14, 136, 106, false); // コードを書く窓
  win(122, 38, 120, 92, true); // メモ・地図の窓
  // ドック（🌳）
  g.fillStyle = 'rgba(255,255,255,0.18)';
  g.fillRect(84, H - 22, 88, 16);
  g.fillStyle = '#6a4a2a';
  g.fillRect(126.5, H - 14, 3, 6);
  g.fillStyle = '#58b05a';
  for (const [dx, dy, r] of [[0, -16, 5], [-4, -12, 4], [4, -12, 4]]) {
    g.beginPath();
    g.arc(128 + dx, H + dy + 4, r, 0, Math.PI * 2);
    g.fill();
  }
  return tex(c, 1, { repeat: false });
}
/* 【Room1Desk:end】 */
