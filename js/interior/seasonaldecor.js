/**
 * interior/seasonaldecor.js — 【Phase C】季節装飾（共通の decoration factory と、季節装飾スロットへの配置）。【Phase D】年間 17 テーマ
 * ---------------------------------------------------------------------------
 *   seasonal theme（../seasonaltheme.js の getEffectiveSeasonalTheme）
 *     ↓ createSeasonalDecoration(theme)：Train / Ship 共通の factory。three.js の primitive だけの軽い stylized low-poly
 *   THREE.Group（ローカル原点 = 足元の中心・正面 = ローカル +Z。PartBin で材質ごとに結合 = 1 テーマ 4 Mesh 以下）
 *     ↓ placeInSeasonalSlot(getSeasonalDecorationSlot(kind))：位置・向きは seasonalslots.js（Phase B）だけから取る
 *   Train / Ship の Dining & Lounge（区画 'lounge' の Group の子 = その区画が見えるときだけ描く）
 *
 * ・すべての装飾は SEASONAL_SLOT_ENVELOPE（1.3 × 1.2 × 2.1 m）より余白を取った DECOR_LIMIT（1.2 × 1.1 × 1.95 m）に収める。
 * ・窓の前に置く船のスロットのため、箱いっぱいの板にしない（ツリーは上ほど細い・笹は隙間・門松は左右が抜ける）。
 * ・照明は部屋の既存の照明だけ（PointLight を足さない）。光る小物（電球・星・ジャック・オー・ランタンの顔）は unlit の材質。
 * ・アニメーション・クリック・住人との interaction は無い。当たり判定は装飾の床の外形 1 つ（葉っぱが通り抜けない）。
 */
import * as THREE from 'three';
import { PartBin, Collider, trs, rng } from './kit.js';
import { getSeasonalDecorationSlot, placeInSeasonalSlot } from './seasonalslots.js';
import { SEASONAL_THEMES, getEffectiveSeasonalTheme, seasonalThemeVersion } from '../seasonaltheme.js';

/** 装飾の大きさの上限（スロット 1.3 × 1.2 × 2.1 m から左右・前後 5 cm、上 15 cm の余白） */
export const DECOR_LIMIT = Object.freeze({ width: 1.2, depth: 1.1, height: 1.95 });

/* ---------------------------------------------------------------------- */
/* 材質（全テーマ共通・頂点カラー。作るのは最初の 1 回だけ）                   */
/* ---------------------------------------------------------------------- */
let MATS = null;
function mats() {
  MATS ??= {
    matte: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0, flatShading: true, name: 'seasonal-matte' }),
    gloss: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.15, name: 'seasonal-gloss' }),
    sheet: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0, side: THREE.DoubleSide, name: 'seasonal-sheet' }), // 葉・短冊・花びら・紙
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, name: 'seasonal-glow' }), // 電球・星・ランタンの顔（unlit。PointLight は足さない）
  };
  return MATS;
}

/* ---------------------------------------------------------------------- */
/* 部品                                                                      */
/* ---------------------------------------------------------------------- */
const UP = new THREE.Vector3(0, 1, 0);
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

/** a → b の円柱（根元の半径 r0・先の半径 r1） */
function rod(bin, key, a, b, r0, r1, color, seg = 6) {
  const d = b.clone().sub(a);
  const len = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1);
  const m = new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()), v3(1, 1, 1));
  bin.add(key, g, m, color);
}

/** 上を斜めに切った竹（切り口は前 = +Z へ向く） */
function cutBamboo(r, h, slope) {
  const g = new THREE.CylinderGeometry(r, r, h, 8, 1).translate(0, h / 2, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > h - 1e-6) p.setY(i, h - p.getZ(i) * slope);
  g.computeVertexNormals();
  return g;
}

/** 5 つの先の星（XY 平面・厚み d） */
function starGeo(R, d = 0.012) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? R * 0.42 : R;
    if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2);
}

/** 細長い葉（ひし形。長さ L・幅 W。根元が原点、先が +Y） */
function leafGeo(L, W) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, W / 2, L * 0.35, 0, 0, L, 0, 0, 0, 0, 0, L, 0, -W / 2, L * 0.35, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(12), 2));
  g.computeVertexNormals();
  return g;
}

/** 平らな形（Shape → XY 平面） */
const flat = (pts) => {
  const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ShapeGeometry(s);
};

/** 低い角の丸くない台（板 + 脚 2 本） */
function lowStand(bin, w, d, h, color, z = 0) {
  bin.add('matte', new THREE.BoxGeometry(w, 0.04, d), trs(0, h - 0.02, z), color);
  for (const s of [-1, 1]) bin.add('matte', new THREE.BoxGeometry(0.05, h - 0.04, d * 0.9), trs(s * (w / 2 - 0.06), (h - 0.04) / 2, z), color);
}

/* ---------------------------------------------------------------------- */
/* テーマごとの装飾                                                            */
/* ---------------------------------------------------------------------- */
const C = {
  bamboo: 0x6aa24a, bambooDark: 0x3f7430, straw: 0xc9a964, strawDark: 0x8a6a3a, pine: 0x2f5a2c, pine2: 0x3c6e36,
  wood: 0xb98a55, woodDark: 0x5e3b24, white: 0xf4f1ea, red: 0xc42a2a, orange: 0xf08a1c, gold: 0xd9b04a,
};

/** NEW_YEAR：小さな門松 2 つ（左右）と鏡餅（中央の三方の上） */
function newYear(bin) {
  const R = rng(101);
  for (const s of [-1, 1]) {
    const x = s * 0.38;
    const z = -0.12;
    bin.add('matte', new THREE.CylinderGeometry(0.155, 0.175, 0.3, 12), trs(x, 0.15, z), C.straw); // 藁で巻いた台
    for (const y of [0.07, 0.23]) bin.add('matte', new THREE.CylinderGeometry(0.162, 0.178, 0.03, 12), trs(x, y, z), C.strawDark); // 縄
    // 竹 3 本（高さ違い・切り口は前）
    for (const [dx, dz, h] of [[0, -0.03, 0.98], [-0.065, 0.045, 0.82], [0.065, 0.045, 0.7]]) {
      bin.add('matte', cutBamboo(0.037, h, 0.9), trs(x + dx, 0.2, z + dz), C.bamboo);
      for (const ny of [0.42, 0.62]) if (ny < h - 0.06) bin.add('matte', new THREE.CylinderGeometry(0.04, 0.04, 0.018, 8), trs(x + dx, 0.2 + ny, z + dz), C.bambooDark); // 節
    }
    // 松（台の上から外へ広がる小枝）と梅の赤い実
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + 0.3;
      const out = v3(Math.cos(a), 0, Math.sin(a));
      bin.add('matte', new THREE.ConeGeometry(0.06, 0.2, 6), new THREE.Matrix4().compose(v3(x + out.x * 0.13, 0.36, z + out.z * 0.13), new THREE.Quaternion().setFromUnitVectors(UP, out.clone().multiplyScalar(0.8).add(v3(0, 0.6, 0)).normalize()), v3(1, 1, 1)), i % 2 ? C.pine : C.pine2);
    }
    for (let i = 0; i < 5; i++) bin.add('gloss', new THREE.SphereGeometry(0.02, 8, 6), trs(x + (R() - 0.5) * 0.18, 0.4 + R() * 0.08, z + 0.05 + R() * 0.08), C.red);
  }
  // 鏡餅：三方（台）・四方紅の紙・餅 2 段・橙と葉
  const mz = 0.2;
  bin.add('matte', new THREE.BoxGeometry(0.34, 0.03, 0.34), trs(0, 0.135, mz), C.wood);
  bin.add('matte', new THREE.CylinderGeometry(0.11, 0.13, 0.12, 4, 1), trs(0, 0.06, mz, 0, Math.PI / 4, 0), C.wood);
  bin.add('sheet', new THREE.PlaneGeometry(0.3, 0.3), trs(0, 0.152, mz, -Math.PI / 2, 0, Math.PI / 4), C.white);
  bin.add('sheet', new THREE.PlaneGeometry(0.34, 0.34), trs(0, 0.151, mz, -Math.PI / 2, 0, Math.PI / 4), C.red);
  bin.add('gloss', new THREE.SphereGeometry(0.13, 18, 10), trs(0, 0.153 + 0.068, mz, 0, 0, 0, [1, 0.52, 1]), C.white);
  bin.add('gloss', new THREE.SphereGeometry(0.1, 18, 10), trs(0, 0.153 + 0.135 + 0.05, mz, 0, 0, 0, [1, 0.55, 1]), C.white);
  bin.add('gloss', new THREE.SphereGeometry(0.045, 12, 8), trs(0, 0.153 + 0.135 + 0.11 + 0.035, mz), C.orange);
  bin.add('sheet', leafGeo(0.07, 0.035), trs(0.01, 0.153 + 0.135 + 0.11 + 0.075, mz, -0.9, 0, -0.5), 0x3f7a2a);
}

/** SAKURA：低い台の上の花器と、淡い花の付いた桜の枝。台と床に花びら */
function sakura(bin) {
  const R = rng(303);
  lowStand(bin, 0.62, 0.42, 0.09, C.woodDark, -0.02);
  const vase = new THREE.LatheGeometry([[0, 0], [0.11, 0], [0.145, 0.07], [0.155, 0.2], [0.12, 0.34], [0.075, 0.42], [0.09, 0.47], [0.0, 0.47]].map(([x, y]) => new THREE.Vector2(x, y)), 14);
  bin.add('gloss', vase, trs(0, 0.09, -0.02), 0x8fb8a6);
  bin.add('gloss', new THREE.CylinderGeometry(0.158, 0.158, 0.03, 14), trs(0, 0.09 + 0.26, -0.02), 0x5f8a78); // 帯
  const top = v3(0, 0.55, -0.02);
  const tips = [];
  const branch = (a, dir, len, r, depth) => {
    const b = a.clone().add(dir.clone().normalize().multiplyScalar(len));
    rod(bin, 'matte', a, b, r, r * 0.55, 0x4a3426, 5);
    tips.push(b);
    if (depth <= 0) return;
    for (const [t, tw] of [[0.55, 0.9], [0.8, -0.8]]) {
      const p = a.clone().lerp(b, t);
      const side = v3(-dir.z, 0, dir.x).normalize().multiplyScalar(tw);
      tips.push(p);
      branch(p, dir.clone().normalize().add(side).add(v3(0, 0.3, 0)), len * 0.38, r * 0.6, depth - 1);
    }
  };
  branch(top, v3(-0.3, 1, 0.06), 0.95, 0.018, 1);
  branch(top, v3(0.36, 1, -0.12), 1.05, 0.02, 1);
  branch(top, v3(0.04, 1, 0.22), 1.18, 0.02, 1);
  branch(top, v3(-0.1, 0.85, -0.32), 0.72, 0.016, 1);
  const pinks = [0xf4c2d9, 0xf8d6e7, 0xeeb0cc, 0xfdedf5]; // 【Phase D】暖色の照明でサーモンに寄らないよう、ほんの少し青みのある淡い桜色へ（Phase C：f7c9d8 / fadce6 / f2b6ca / fff0f4）
  for (const p of tips) {
    const n = 7 + Math.floor(R() * 4);
    for (let i = 0; i < n; i++) bin.add('matte', new THREE.IcosahedronGeometry(0.036 + R() * 0.012, 0), trs(p.x + (R() - 0.5) * 0.13, p.y + (R() - 0.5) * 0.09, p.z + (R() - 0.5) * 0.13, R(), R(), R(), [1, 0.7, 1]), pinks[i % pinks.length]);
  }
  // 花びら（台の上と床）
  for (let i = 0; i < 16; i++) {
    const onStand = i < 6;
    const x = onStand ? (R() - 0.5) * 0.5 : (R() - 0.5) * 1.0;
    const z = onStand ? -0.02 + (R() - 0.5) * 0.34 : 0.22 + R() * 0.28;
    bin.add('sheet', new THREE.CircleGeometry(0.018, 5), trs(x, onStand ? 0.092 : 0.004, z, -Math.PI / 2, 0, R() * 6), pinks[i % pinks.length]);
  }
}

/** TANABATA：桶に立てた小さな笹（節・小枝・細い葉の房）と、色とりどりの短冊・星の飾り */
function tanabata(bin) {
  const R = rng(707);
  bin.add('matte', new THREE.CylinderGeometry(0.13, 0.15, 0.24, 12), trs(0, 0.12, 0), C.wood); // 桶
  for (const y of [0.05, 0.19]) bin.add('matte', new THREE.CylinderGeometry(0.153, 0.155, 0.025, 12), trs(0, y, 0), C.woodDark);
  const H = 1.82;
  rod(bin, 'matte', v3(0, 0.1, 0), v3(0.02, H, -0.02), 0.026, 0.016, C.bamboo, 7);
  for (let y = 0.4; y < H - 0.1; y += 0.24) bin.add('matte', new THREE.CylinderGeometry(0.027, 0.027, 0.014, 7), trs(0.02 * (y / H), y, -0.02 * (y / H)), C.bambooDark);
  const tanzaku = [0xd9413a, 0xf2c230, 0x3a6fd0, 0x3f9a4a, 0x8a4ac0, 0xf4f1ea];
  let ti = 0;
  const leafTuft = (p, dir, n) => {
    for (let i = 0; i < n; i++) {
      const a = Math.atan2(dir.x, dir.z) + (R() - 0.5) * 1.4;
      // 【Phase D】中央に折り目のある葉（V 字）に・少し幅広く・葉ごとに長軸まわりへ回す（どの向きからも面が見える。三角形の数は同じ）
      bin.add('sheet', foldLeafGeo(0.15 + R() * 0.05, 0.04, 0.6), new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromEuler(new THREE.Euler(1.2 + R() * 0.7, a, (R() - 0.5) * 1.6, 'YXZ')), v3(1, 1, 1)), i % 3 ? 0x4e8a3a : 0x6aa24a);
    }
  };
  for (let i = 0; i < 9; i++) {
    const y = 0.78 + i * 0.11;
    const a = i * 2.4 + 0.4;
    const len = 0.42 - i * 0.025;
    const dir = v3(Math.sin(a), 0.55, Math.cos(a) * 0.8).normalize();
    const a0 = v3(0.02 * (y / H), y, -0.02 * (y / H));
    const b = a0.clone().add(dir.clone().multiplyScalar(len));
    rod(bin, 'matte', a0, b, 0.007, 0.004, C.bambooDark, 4);
    leafTuft(b, dir, 5);
    leafTuft(a0.clone().lerp(b, 0.55), dir, 3);
    // 短冊（小枝の途中から糸で下げる。正面 +Z 向き）と星
    const hp = a0.clone().lerp(b, 0.7);
    rod(bin, 'matte', hp, hp.clone().add(v3(0, -0.05, 0)), 0.002, 0.002, 0xf4f1ea, 3);
    if (i % 3 === 2) bin.add('gloss', starGeo(0.045), trs(hp.x, hp.y - 0.1, hp.z, 0, (R() - 0.5) * 0.6, 0), C.gold);
    else bin.add('sheet', new THREE.PlaneGeometry(0.045, 0.15), trs(hp.x, hp.y - 0.05 - 0.075, hp.z, 0, (R() - 0.5) * 0.6, (R() - 0.5) * 0.15), tanzaku[ti++ % tanzaku.length]);
  }
  leafTuft(v3(0.02, H, -0.02), v3(0, 1, 0.2), 7);
  bin.add('gloss', starGeo(0.06), trs(0.02, H + 0.05, -0.02), C.gold);
}

/** かぼちゃ（縦の溝のある球）。face = true でジャック・オー・ランタン（顔は正面 +Z、unlit の暖色） */
function pumpkin(bin, r, x, y, z, face, R) {
  const g = new THREE.SphereGeometry(r, 18, 10);
  const p = g.attributes.position;
  const k = (th) => 1 + 0.06 * Math.cos(8 * th);
  for (let i = 0; i < p.count; i++) {
    const th = Math.atan2(p.getZ(i), p.getX(i));
    p.setXYZ(i, p.getX(i) * k(th), p.getY(i) * 0.78, p.getZ(i) * k(th));
  }
  g.computeVertexNormals();
  bin.add('matte', g, trs(x, y + r * 0.78, z), 0xe2711d);
  rod(bin, 'matte', v3(x, y + r * 1.5, z), v3(x + r * 0.15, y + r * 1.5 + r * 0.42, z - r * 0.05), r * 0.13, r * 0.09, 0x5a4a22, 6);
  if (!face) return;
  const cy = y + r * 0.78;
  const onSurf = (geo) => {
    const q = geo.attributes.position;
    for (let i = 0; i < q.count; i++) {
      const fx = q.getX(i);
      const fy = q.getY(i);
      const zz = r * Math.sqrt(Math.max(0, 1 - (fx / r) ** 2 - (fy / (r * 0.78)) ** 2));
      q.setXYZ(i, x + fx, cy + fy, z + zz * k(Math.atan2(zz, fx)) + 0.004);
    }
    return geo;
  };
  const e = r * 0.2;
  for (const s of [-1, 1]) bin.add('glow', onSurf(flat([[s * r * 0.32 - e, r * 0.1], [s * r * 0.32 + e, r * 0.1], [s * r * 0.32, r * 0.1 + e * 1.4]])), undefined, 0xffb347);
  bin.add('glow', onSurf(flat([[-r * 0.5, -r * 0.12], [-r * 0.25, -r * 0.24], [-r * 0.1, -r * 0.14], [0, -r * 0.26], [r * 0.1, -r * 0.14], [r * 0.25, -r * 0.24], [r * 0.5, -r * 0.12], [r * 0.3, -r * 0.4], [-r * 0.3, -r * 0.4]])), undefined, 0xffa53a);
  void R;
}

/** HALLOWEEN：藁の束の上と前のかぼちゃ 3 つ（大きい 1 つはジャック・オー・ランタン）と、細い棒の先のこうもり */
function halloween(bin) {
  const R = rng(1031);
  bin.add('matte', new THREE.BoxGeometry(0.56, 0.3, 0.38), trs(0.16, 0.15, -0.14), 0xd2b05a); // 藁の束
  for (const dx of [-0.14, 0.14]) bin.add('matte', new THREE.BoxGeometry(0.03, 0.31, 0.39), trs(0.16 + dx, 0.155, -0.14), 0x9a7a3a);
  pumpkin(bin, 0.21, -0.24, 0, 0.2, true, R);
  pumpkin(bin, 0.14, 0.24, 0.3, -0.12, false, R);
  pumpkin(bin, 0.1, 0.42, 0, 0.27, false, R);
  pumpkin(bin, 0.075, 0.0, 0.3, -0.2, false, R);
  const bat = flat([[0, 0.02], [0.03, 0.035], [0.06, 0.06], [0.11, 0.05], [0.16, 0.07], [0.14, 0.02], [0.12, -0.01], [0.08, 0.0], [0.05, -0.03], [0.02, -0.01], [0, -0.035], [-0.02, -0.01], [-0.05, -0.03], [-0.08, 0.0], [-0.12, -0.01], [-0.14, 0.02], [-0.16, 0.07], [-0.11, 0.05], [-0.06, 0.06], [-0.03, 0.035]]);
  for (const [x, h, z, rz] of [[0.02, 0.95, -0.2, 0.15], [0.34, 1.12, -0.16, -0.2], [-0.12, 0.78, -0.25, 0.05]]) {
    rod(bin, 'matte', v3(x, 0.3, z), v3(x, h - 0.03, z), 0.004, 0.003, 0x2a2330, 3);
    bin.add('sheet', bat.clone(), trs(x, h, z + 0.005, 0, 0, rz, 1.2), 0x2a2330);
  }
}

/** CHRISTMAS：鉢植えの小さなツリー（上ほど細い 4 段・オーナメント・小さな電球・星）とプレゼント 3 つ */
function christmas(bin) {
  const R = rng(1225);
  bin.add('gloss', new THREE.CylinderGeometry(0.2, 0.16, 0.26, 14), trs(0, 0.13, 0), 0xb3262e); // 鉢
  bin.add('gloss', new THREE.CylinderGeometry(0.207, 0.207, 0.03, 14), trs(0, 0.245, 0), C.gold);
  bin.add('matte', new THREE.CylinderGeometry(0.05, 0.06, 0.24, 8), trs(0, 0.36, 0), C.woodDark);
  const tiers = [[0.5, 0.55, 0.42], [0.4, 0.5, 0.74], [0.3, 0.45, 1.03], [0.19, 0.38, 1.3]];
  tiers.forEach(([r, h, y], i) => bin.add('matte', new THREE.ConeGeometry(r, h, 9), trs(0, y + h / 2, 0, 0, i * 0.35, 0), i % 2 ? 0x2f6b3a : 0x285e33));
  const top = tiers.at(-1)[2] + tiers.at(-1)[1];
  bin.add('glow', starGeo(0.085, 0.02), trs(0, top + 0.07, 0), 0xffd75e);
  const surf = (i, f, a, out) => {
    const [r, h, y] = tiers[i];
    const rr = r * (1 - f) + out;
    return v3(Math.cos(a) * rr, y + h * f, Math.sin(a) * rr);
  };
  const orn = [0xc42a2a, C.gold, 0xd8d8e0, 0x2f5fb0];
  let n = 0;
  for (let i = 0; i < tiers.length; i++) {
    const m = [7, 6, 5, 3][i];
    for (let j = 0; j < m; j++) {
      const p = surf(i, 0.18 + R() * 0.1, (j / m) * Math.PI * 2 + i * 0.6, 0.02);
      bin.add('gloss', new THREE.SphereGeometry(0.03, 10, 8), trs(p.x, p.y - 0.01, p.z), orn[n++ % orn.length]);
    }
    for (let j = 0; j < 8; j++) {
      const p = surf(i, 0.45 + 0.4 * (j % 2), (j / 8) * Math.PI * 2 + i * 1.1 + 0.3, 0.012);
      bin.add('glow', new THREE.SphereGeometry(0.014, 6, 4), trs(p.x, p.y, p.z), j % 3 ? 0xfff1c4 : 0xffd27a);
    }
  }
  const present = (w, h, d, x, z, ry, col, rib) => {
    bin.add('matte', new THREE.BoxGeometry(w, h, d), trs(x, h / 2, z, 0, ry, 0), col);
    bin.add('gloss', new THREE.BoxGeometry(w + 0.004, h + 0.004, 0.025), trs(x, (h + 0.004) / 2, z, 0, ry, 0), rib);
    bin.add('gloss', new THREE.BoxGeometry(0.025, h + 0.004, d + 0.004), trs(x, (h + 0.004) / 2, z, 0, ry, 0), rib);
    for (const s of [-1, 1]) bin.add('gloss', new THREE.TorusGeometry(0.03, 0.009, 5, 10), trs(x + s * 0.025 * Math.cos(ry), h + 0.022, z - s * 0.025 * Math.sin(ry), 0, ry + Math.PI / 2, s * 0.5), rib);
  };
  present(0.22, 0.15, 0.2, -0.33, 0.3, 0.3, 0xb3262e, C.gold);
  present(0.18, 0.2, 0.18, 0.34, 0.26, -0.25, 0x2f5fb0, 0xf4f1ea);
  present(0.13, 0.11, 0.13, 0.06, 0.42, 0.6, 0x2f7a40, 0xd9b04a);
}

/** YEAR_END：低い台の上の松の盆栽と南天（赤い実）・中央に藁の輪飾り（紙垂と橙） */
function yearEnd(bin) {
  const R = rng(1231);
  lowStand(bin, 1.0, 0.46, 0.14, C.woodDark, -0.05);
  const T = 0.14;
  // 松の盆栽（左）
  bin.add('gloss', new THREE.BoxGeometry(0.32, 0.1, 0.22), trs(-0.3, T + 0.05, -0.05), 0x3c4a5a);
  const trunk = [v3(-0.3, T + 0.1, -0.05), v3(-0.36, T + 0.28, -0.03), v3(-0.27, T + 0.45, -0.06), v3(-0.33, T + 0.62, -0.04)];
  for (let i = 1; i < trunk.length; i++) rod(bin, 'matte', trunk[i - 1], trunk[i], 0.035 - i * 0.006, 0.03 - i * 0.006, 0x5a3c26, 6);
  for (const [x, y, z, s] of [[-0.42, T + 0.34, -0.02, 1], [-0.18, T + 0.5, -0.07, 0.9], [-0.35, T + 0.66, -0.05, 1.1], [-0.24, T + 0.76, -0.03, 0.7]]) {
    bin.add('matte', new THREE.IcosahedronGeometry(0.11 * s, 0), trs(x, y, z, R(), R(), 0, [1, 0.42, 0.85]), 0x2e5a34);
    bin.add('matte', new THREE.IcosahedronGeometry(0.08 * s, 0), trs(x + 0.03, y + 0.03, z + 0.02, R(), R(), 0, [1, 0.4, 0.8]), 0x3c6e3c);
  }
  // 南天（右）：細い茎・葉・赤い実の房
  bin.add('gloss', new THREE.CylinderGeometry(0.1, 0.08, 0.16, 12), trs(0.3, T + 0.08, -0.05), 0xe6dcc8);
  for (let i = 0; i < 4; i++) {
    const a = v3(0.3 + (i - 1.5) * 0.02, T + 0.15, -0.05);
    const b = v3(0.3 + (i - 1.5) * 0.09, T + 0.5 + i * 0.06, -0.05 + (R() - 0.5) * 0.12);
    rod(bin, 'matte', a, b, 0.007, 0.005, 0x6a4a2a, 4);
    for (let j = 0; j < 4; j++) bin.add('sheet', leafGeo(0.09, 0.03), new THREE.Matrix4().compose(a.clone().lerp(b, 0.5 + j * 0.12), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.9 + R() * 0.5, R() * 6.28, 0, 'YXZ')), v3(1, 1, 1)), j % 2 ? 0x5a7a2e : 0x9a4a2a);
    for (let j = 0; j < 7; j++) bin.add('gloss', new THREE.SphereGeometry(0.016, 7, 5), trs(b.x + (R() - 0.5) * 0.07, b.y - 0.02 - R() * 0.07, b.z + (R() - 0.5) * 0.07), 0xd0202a);
  }
  // 輪飾り（中央・後ろ。細い柱に掛ける）
  rod(bin, 'matte', v3(0, T, -0.2), v3(0, T + 0.86, -0.2), 0.012, 0.012, C.woodDark, 5);
  bin.add('matte', new THREE.TorusGeometry(0.15, 0.026, 6, 18), trs(0, T + 0.64, -0.17), C.straw);
  for (const s of [-1, 1]) rod(bin, 'matte', v3(s * 0.03, T + 0.5, -0.16), v3(s * 0.06, T + 0.3, -0.15), 0.012, 0.006, C.straw, 4);
  for (const s of [-1, 1]) {
    // 紙垂（ジグザグの白い紙）
    const x = s * 0.1;
    bin.add('sheet', flat([[0, 0], [0.04, 0], [0.04, -0.05], [0.06, -0.05], [0.06, -0.1], [0.08, -0.1], [0.08, -0.16], [0.04, -0.16], [0.04, -0.11], [0.02, -0.11], [0.02, -0.06], [0, -0.06]]), trs(x - 0.04, T + 0.56, -0.15), C.white);
  }
  bin.add('gloss', new THREE.SphereGeometry(0.04, 10, 8), trs(0, T + 0.49, -0.15), C.orange);
  bin.add('sheet', leafGeo(0.1, 0.05), trs(-0.03, T + 0.5, -0.155, 0, 0, 0.6), 0x3f7a2a);
}

/* ---------------------------------------------------------------------- */
/* 【Phase D】年間の残り 11 テーマ（同じ factory・同じ材質・同じ部品）          */
/* ---------------------------------------------------------------------- */

/** 中央に折り目のある細長い葉（V 字。どの向きからも面が見える）。根元が原点、先が +Y */
function foldLeafGeo(L, W, fold = 0.55) {
  const c = Math.cos(fold) * (W / 2);
  const z = Math.sin(fold) * (W / 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, c, L * 0.35, z, 0, L, 0, 0, 0, 0, 0, L, 0, -c, L * 0.35, z], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(12), 2));
  g.computeVertexNormals();
  return g;
}

/** 5 弁の花（XY 平面。花弁の先が丸い星形） */
function flower5Geo(R, inner = 0.45) {
  const pts = [];
  for (let i = 0; i < 20; i++) {
    const a = Math.PI / 2 + (i / 20) * Math.PI * 2;
    const r = R * (inner + (1 - inner) * Math.abs(Math.cos((i / 20) * Math.PI * 5)));
    pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return flat(pts);
}

/** もみじの葉（XY 平面。7 つの尖り。根元が原点） */
function mapleGeo(R) {
  const pts = [[0, 0]];
  for (let i = 0; i <= 14; i++) {
    const a = -Math.PI * 0.15 + (i / 14) * Math.PI * 1.3;
    const r = i % 2 ? R * 0.45 : R * (1 - Math.abs(i - 7) * 0.07);
    pts.push([Math.cos(a) * r, Math.sin(a) * r + R * 0.1]);
  }
  return flat(pts);
}

/** 銀杏の葉（扇形。根元が原点） */
function ginkgoGeo(R) {
  const pts = [[0, 0]];
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI * 0.2 + (i / 8) * Math.PI * 0.6;
    pts.push([Math.cos(a) * R, Math.sin(a) * R * (i === 4 ? 0.82 : 1)]);
  }
  return flat(pts);
}

/** 雫（下が丸く上が尖る。中心が原点） */
function dropGeo(r) {
  return new THREE.LatheGeometry([[0, -r], [r * 0.7, -r * 0.75], [r, -r * 0.1], [r * 0.6, r * 0.6], [0, r * 1.6]].map(([x, y]) => new THREE.Vector2(x, y)), 8);
}

/** 細い枝を折れ線で（各区間 rod）。点の列を返す */
function zigzagBranch(bin, start, dirs, r, color) {
  let a = start;
  const pts = [a];
  let rr = r;
  for (const [dx, dy, dz] of dirs) {
    const b = a.clone().add(v3(dx, dy, dz));
    rod(bin, 'matte', a, b, rr, rr * 0.7, color, 5);
    rr *= 0.7;
    pts.push(b);
    a = b;
  }
  return pts;
}

/** 花器（ろくろ形）を台の上に。上端の y を返す */
function vaseOn(bin, key, profile, x, y, z, color) {
  bin.add(key, new THREE.LatheGeometry(profile.map(([a, b]) => new THREE.Vector2(a, b)), 14), trs(x, y, z), color);
  return y + profile.at(-1)[1];
}

/** WINTER：淡い青の細い花器に冬枝（白い小花・淡青のつぼみ）と、枝に下げた雪の結晶 3 つ（白〜淡青） */
function winter(bin) {
  const R = rng(108);
  lowStand(bin, 0.46, 0.36, 0.06, 0xd8dfe6, 0);
  const top = vaseOn(bin, 'gloss', [[0, 0], [0.1, 0], [0.13, 0.12], [0.11, 0.34], [0.06, 0.5], [0.075, 0.56], [0, 0.56]], 0, 0.06, 0, 0xbcd3e6);
  const tips = [];
  for (const dirs of [
    [[-0.05, 0.3, 0.02], [-0.14, 0.28, 0.05], [-0.1, 0.25, -0.02], [-0.06, 0.2, 0.03]],
    [[0.04, 0.32, -0.02], [0.12, 0.3, -0.04], [0.16, 0.2, 0.04], [0.05, 0.22, -0.02]],
    [[0.0, 0.35, 0.05], [0.04, 0.32, 0.1], [-0.05, 0.28, 0.05], [0.02, 0.2, -0.04]],
  ]) for (const p of zigzagBranch(bin, v3(0, top - 0.02, 0), dirs, 0.014, 0x7f7a74).slice(2)) tips.push(p);
  for (const p of tips) for (let i = 0; i < 4; i++) {
    const q = v3(p.x + (R() - 0.5) * 0.1, p.y + (R() - 0.5) * 0.08, p.z + (R() - 0.5) * 0.1);
    if (i % 2) bin.add('gloss', new THREE.SphereGeometry(0.02, 8, 6), trs(q.x, q.y, q.z), 0xcfe0f2);
    else bin.add('sheet', flower5Geo(0.04), trs(q.x, q.y, q.z, R() * 0.8 - 0.4, R() * 6, 0), 0xf4f6fb);
  }
  // 雪の結晶（6 本の腕と小枝。糸で枝から下げる）
  const flake = (x, y, z, s) => {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI;
      bin.add('gloss', new THREE.BoxGeometry(0.17 * s, 0.012 * s, 0.008), trs(x, y, z, 0, 0, a), 0xe6f0ff);
      for (const t of [-1, 1]) for (const sgn of [-1, 1]) bin.add('gloss', new THREE.BoxGeometry(0.045 * s, 0.009 * s, 0.008), trs(x + Math.cos(a) * 0.055 * s * t, y + Math.sin(a) * 0.055 * s * t, z, 0, 0, a + sgn * 0.8), 0xe6f0ff);
    }
  };
  for (const [i, s] of [[2, 1.4], [6, 1.15], [9, 1.3]]) {
    const p = tips[Math.min(i, tips.length - 1)];
    rod(bin, 'matte', p, p.clone().add(v3(0, -0.12, 0)), 0.002, 0.002, 0xeef2f6, 3);
    flake(p.x, p.y - 0.12 - 0.09 * s, p.z + 0.01, s);
  }
}

/** SETSUBUN：かわいい鬼のお面（小さな台の上の棒に掛ける）・豆の入った升・柊の枝。床に豆 */
function setsubun(bin) {
  const R = rng(203);
  // 鬼のお面（赤い丸顔・黄色い角・巻き毛・大きな目・にっこり口）
  const mx = -0.12;
  const my = 0.72;
  const mz = 0.02;
  rod(bin, 'matte', v3(mx, 0.04, mz - 0.06), v3(mx, my, mz - 0.06), 0.018, 0.016, C.woodDark, 6);
  bin.add('matte', new THREE.CylinderGeometry(0.16, 0.18, 0.04, 12), trs(mx, 0.02, mz - 0.06), C.woodDark);
  bin.add('matte', new THREE.SphereGeometry(0.17, 16, 12), trs(mx, my, mz, 0, 0, 0, [1, 1.05, 0.45]), 0xd9473a);
  for (const s of [-1, 1]) {
    bin.add('matte', new THREE.ConeGeometry(0.035, 0.11, 8), trs(mx + s * 0.08, my + 0.19, mz, 0, 0, -s * 0.35), 0xf2c94c);
    bin.add('gloss', new THREE.SphereGeometry(0.038, 10, 8), trs(mx + s * 0.06, my + 0.03, mz + 0.07, 0, 0, 0, [1, 1, 0.5]), C.white);
    bin.add('gloss', new THREE.SphereGeometry(0.018, 8, 6), trs(mx + s * 0.06, my + 0.03, mz + 0.088), 0x2a2026);
    bin.add('matte', new THREE.SphereGeometry(0.025, 8, 6), trs(mx + s * 0.11, my - 0.04, mz + 0.06, 0, 0, 0, [1, 0.6, 0.4]), 0xf08a7a);
  }
  for (let i = 0; i < 7; i++) {
    const a = Math.PI * (0.12 + (i / 6) * 0.76);
    bin.add('matte', new THREE.SphereGeometry(0.045, 8, 6), trs(mx + Math.cos(a) * 0.15, my + Math.sin(a) * 0.15 + 0.02, mz - 0.01), 0x2f2a2a);
  }
  bin.add('matte', new THREE.TorusGeometry(0.05, 0.012, 5, 12, Math.PI), trs(mx, my - 0.06, mz + 0.072, Math.PI, 0, 0), 0x7a1f1a);
  // 升と豆（台の上）
  const bx = 0.25;
  const bz = 0.12;
  lowStand(bin, 0.36, 0.3, 0.08, C.woodDark, bz);
  const T = 0.08;
  for (const [w, d, x, z] of [[0.24, 0.02, 0, -0.11], [0.24, 0.02, 0, 0.11], [0.02, 0.2, -0.11, 0], [0.02, 0.2, 0.11, 0]]) bin.add('matte', new THREE.BoxGeometry(w, 0.12, d), trs(bx + x, T + 0.06, bz + z), 0xd6b27a);
  bin.add('matte', new THREE.BoxGeometry(0.2, 0.01, 0.2), trs(bx, T + 0.005, bz), 0xd6b27a);
  for (let i = 0; i < 26; i++) bin.add('gloss', new THREE.SphereGeometry(0.016, 6, 5), trs(bx + (R() - 0.5) * 0.18, T + 0.1 + R() * 0.035, bz + (R() - 0.5) * 0.18), 0xe8d6a8);
  for (let i = 0; i < 9; i++) bin.add('gloss', new THREE.SphereGeometry(0.016, 6, 5), trs((R() - 0.5) * 0.9, 0.016, 0.3 + R() * 0.15), 0xe8d6a8);
  // 柊（小さな竹筒に挿した枝。尖った葉）
  bin.add('matte', new THREE.CylinderGeometry(0.045, 0.05, 0.22, 10), trs(0.42, 0.11, -0.2), C.bamboo);
  for (let i = 0; i < 3; i++) {
    const a = v3(0.42, 0.2, -0.2);
    const b = v3(0.42 + (i - 1) * 0.1, 0.55 + i * 0.05, -0.2 + (R() - 0.5) * 0.08);
    rod(bin, 'matte', a, b, 0.006, 0.004, 0x4a3a28, 4);
    for (let j = 0; j < 5; j++) bin.add('sheet', foldLeafGeo(0.1, 0.055, 0.5), new THREE.Matrix4().compose(a.clone().lerp(b, 0.35 + j * 0.15), new THREE.Quaternion().setFromEuler(new THREE.Euler(1.0 + R() * 0.6, R() * 6.28, 0, 'YXZ')), v3(1, 1, 1)), j % 2 ? 0x2f5a2c : 0x3c6e36);
  }
}

/** UME_EARLY_SPRING：黒い花器に紅梅・白梅の枝（角ばった枝ぶり・まばらな 5 弁の花とつぼみ）・枝の小鳥 */
function umeEarlySpring(bin) {
  const R = rng(214);
  lowStand(bin, 0.5, 0.38, 0.07, 0x5e3b24, 0);
  const top = vaseOn(bin, 'gloss', [[0, 0], [0.12, 0], [0.15, 0.06], [0.14, 0.22], [0.08, 0.34], [0.06, 0.4], [0.075, 0.44], [0, 0.44]], 0, 0.07, 0, 0x2b2a30);
  const all = [];
  const branches = [
    [[-0.08, 0.22, 0.03], [-0.16, 0.12, 0.02], [-0.06, 0.24, -0.04], [-0.14, 0.16, 0.05], [-0.04, 0.18, 0.0]],
    [[0.1, 0.18, -0.03], [0.05, 0.26, 0.04], [0.16, 0.12, -0.02], [0.06, 0.24, 0.03], [0.12, 0.1, 0.04]],
    [[0.02, 0.3, 0.06], [-0.06, 0.22, 0.08], [0.04, 0.26, 0.02]],
  ];
  branches.forEach((d, i) => all.push(...zigzagBranch(bin, v3(0, top - 0.02, 0), d, i === 2 ? 0.012 : 0.016, 0x3a2a22).slice(1).map((p) => [p, i])));
  for (const [p, i] of all) for (let k = 0; k < 3; k++) {
    const red = i === 0 || (i === 2 && k % 2);
    const q = v3(p.x + (R() - 0.5) * 0.08, p.y + (R() - 0.5) * 0.06, p.z + (R() - 0.5) * 0.08);
    if (k === 2) bin.add('gloss', new THREE.SphereGeometry(0.014, 6, 5), trs(q.x, q.y, q.z), red ? 0xb5304a : 0xf0e6dc);
    else {
      bin.add('sheet', flower5Geo(0.034), trs(q.x, q.y, q.z, R() * 0.8 - 0.4, R() * 6, 0), red ? 0xd2435a : 0xf6f2ee);
      bin.add('gloss', new THREE.SphereGeometry(0.008, 5, 4), trs(q.x, q.y, q.z + 0.004), 0xf2c94c);
    }
  }
  // 小鳥（うぐいす色）
  const [p] = all[3];
  bin.add('matte', new THREE.SphereGeometry(0.04, 10, 8), trs(p.x + 0.03, p.y + 0.04, p.z + 0.03, 0, 0, 0, [1.3, 0.9, 0.9]), 0x8a9a4a);
  bin.add('matte', new THREE.SphereGeometry(0.028, 8, 6), trs(p.x + 0.075, p.y + 0.07, p.z + 0.03), 0x8a9a4a);
  bin.add('matte', new THREE.ConeGeometry(0.008, 0.025, 5), trs(p.x + 0.105, p.y + 0.07, p.z + 0.03, 0, 0, -Math.PI / 2), 0x3a3020);
  bin.add('matte', new THREE.ConeGeometry(0.02, 0.06, 5), trs(p.x - 0.03, p.y + 0.035, p.z + 0.03, 0, 0, Math.PI / 2 + 0.3), 0x6a7a3a);
}

/** HINAMATSURI：赤い毛氈の小さな 2 段飾り（お内裏様とお雛様・菱餅）と、両脇の桃の花の小枝 */
function hinamatsuri(bin) {
  const R = rng(303);
  const red = 0xc8323c;
  bin.add('matte', new THREE.BoxGeometry(0.78, 0.16, 0.5), trs(0, 0.08, -0.02), red);
  bin.add('matte', new THREE.BoxGeometry(0.62, 0.16, 0.26), trs(0, 0.24, -0.14), red);
  bin.add('matte', new THREE.BoxGeometry(0.8, 0.012, 0.52), trs(0, 0.006, -0.02), 0x2a2026); // 黒い台
  // 人形：円錐の着物・丸い顔・黒髪（お内裏様は烏帽子、お雛様は冠）
  const doll = (x, robe, robe2, hat) => {
    const y = 0.32;
    const z = -0.15;
    bin.add('matte', new THREE.ConeGeometry(0.11, 0.22, 10), trs(x, y + 0.11, z), robe);
    bin.add('matte', new THREE.CylinderGeometry(0.115, 0.13, 0.05, 10), trs(x, y + 0.025, z), robe2);
    bin.add('gloss', new THREE.SphereGeometry(0.045, 12, 10), trs(x, y + 0.25, z), 0xf8eadc);
    bin.add('matte', new THREE.SphereGeometry(0.048, 12, 10), trs(x, y + 0.262, z - 0.012, 0, 0, 0, [1, 0.95, 0.9]), 0x1e1a1c);
    if (hat === 'eboshi') bin.add('matte', new THREE.BoxGeometry(0.035, 0.08, 0.06), trs(x, y + 0.33, z - 0.01), 0x1e1a1c);
    else bin.add('gloss', new THREE.CylinderGeometry(0.03, 0.04, 0.025, 8), trs(x, y + 0.31, z), C.gold);
  };
  doll(-0.12, 0x2b3a6a, 0x6a2a3a, 'eboshi');
  doll(0.12, 0xc8445a, 0xe8c26a, 'crown');
  // 菱餅（桃・白・緑の 3 段の菱形）を下の段に
  for (const [i, col] of [[0, 0x6aa24a], [1, C.white], [2, 0xf2a6b8]]) bin.add('matte', new THREE.CylinderGeometry(0.075, 0.075, 0.02, 4), trs(0.18, 0.165 + 0.01 + i * 0.022, 0.12, 0, 0, 0, [1.3, 1, 1]), col);
  bin.add('matte', new THREE.CylinderGeometry(0.06, 0.07, 0.008, 4), trs(0.18, 0.164, 0.12, 0, 0, 0, [1.3, 1, 1]), C.woodDark);
  // ぼんぼり（小さな灯り。unlit）
  for (const s of [-1, 1]) {
    rod(bin, 'matte', v3(s * 0.27, 0.32, -0.15), v3(s * 0.27, 0.42, -0.15), 0.006, 0.006, C.woodDark, 4);
    bin.add('glow', new THREE.SphereGeometry(0.035, 10, 8), trs(s * 0.27, 0.45, -0.15, 0, 0, 0, [1, 1.2, 1]), 0xffe2b0);
  }
  // 桃の花（両脇の小さな花器）
  for (const s of [-1, 1]) {
    const x = s * 0.47;
    const top = vaseOn(bin, 'gloss', [[0, 0], [0.06, 0], [0.075, 0.08], [0.05, 0.2], [0.04, 0.24], [0, 0.24]], x, 0, 0.12, 0xe8e2d8);
    for (let i = 0; i < 3; i++) {
      const a = v3(x, top - 0.01, 0.12);
      const b = v3(x + s * (0.03 + i * 0.04), top + 0.45 + i * 0.12, 0.12 + (i - 1) * 0.05);
      rod(bin, 'matte', a, b, 0.008, 0.005, 0x4a3426, 4);
      for (let k = 0; k < 5; k++) {
        const q = a.clone().lerp(b, 0.35 + k * 0.15);
        bin.add('sheet', flower5Geo(0.03), trs(q.x + (R() - 0.5) * 0.04, q.y, q.z + (R() - 0.5) * 0.04, R() * 0.6 - 0.3, R() * 6, 0), k % 2 ? 0xf4a6be : 0xf8c4d4);
      }
    }
  }
}

/** NEW_GREEN：木の鉢の若いもみじ（明るい新緑の葉の房）と小さな藤の房・新芽の鉢 */
function newGreen(bin) {
  const R = rng(416);
  bin.add('matte', new THREE.BoxGeometry(0.34, 0.24, 0.34), trs(-0.08, 0.12, -0.05), C.wood);
  for (const y of [0.04, 0.2]) bin.add('matte', new THREE.BoxGeometry(0.35, 0.025, 0.35), trs(-0.08, y, -0.05), C.woodDark);
  const trunk = [v3(-0.08, 0.22, -0.05), v3(-0.1, 0.62, -0.04), v3(-0.04, 1.0, -0.06), v3(-0.08, 1.35, -0.05)];
  for (let i = 1; i < trunk.length; i++) rod(bin, 'matte', trunk[i - 1], trunk[i], 0.03 - i * 0.006, 0.026 - i * 0.006, 0x6a4a2e, 6);
  const greens = [0x9ad25a, 0x7cc24a, 0xb8e07a, 0x8acb52];
  const clusters = [[-0.36, 0.9, 0], [0.18, 0.95, -0.08], [-0.28, 1.22, -0.12], [0.12, 1.28, 0.06], [-0.08, 1.5, -0.04], [-0.42, 1.05, 0.12], [0.26, 1.12, 0.14]];
  for (const [x, y, z] of clusters) {
    rod(bin, 'matte', trunk[Math.min(3, Math.round((y - 0.5) / 0.35) + 1)], v3(x, y, z), 0.01, 0.006, 0x6a4a2e, 4);
    for (let i = 0; i < 15; i++) bin.add('sheet', mapleGeo(0.055 + R() * 0.015), new THREE.Matrix4().compose(v3(x + (R() - 0.5) * 0.2, y + (R() - 0.5) * 0.12, z + (R() - 0.5) * 0.2), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.9 + R() * 0.8, R() * 6.28, R() - 0.5, 'YXZ')), v3(1, 1, 1)), greens[i % 4]);
  }
  // 小さな藤の房（枝から下がる淡い紫）
  for (const [x, y, z] of [[0.2, 0.9, 0.0], [0.27, 1.06, 0.1]]) for (let i = 0; i < 7; i++) bin.add('matte', new THREE.IcosahedronGeometry(0.026 - i * 0.002, 0), trs(x + (R() - 0.5) * 0.02, y - 0.04 - i * 0.04, z + (R() - 0.5) * 0.02), i % 2 ? 0xb9a6e0 : 0xa18ad4);
  // 新芽の小鉢（ぜんまい状に巻いた芽）
  bin.add('gloss', new THREE.CylinderGeometry(0.1, 0.08, 0.14, 12), trs(0.35, 0.07, 0.2), 0xe6dcc8);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const x = 0.35 + Math.cos(a) * 0.04;
    const z = 0.2 + Math.sin(a) * 0.04;
    rod(bin, 'matte', v3(x, 0.13, z), v3(x, 0.3 + i * 0.03, z), 0.006, 0.005, 0x7cc24a, 4);
    bin.add('matte', new THREE.TorusGeometry(0.022, 0.006, 4, 8, Math.PI * 1.5), trs(x, 0.32 + i * 0.03, z, 0, a, 0), 0x9ad25a);
  }
}

/** CHILDRENS_DAY：台に立てた小さなこいのぼり（矢車・吹き流し・黒・赤・青の鯉）と兜飾り・菖蒲 */
function childrensDay(bin) {
  const R = rng(505);
  const px = -0.42;
  const pz = -0.25;
  bin.add('matte', new THREE.BoxGeometry(0.26, 0.05, 0.26), trs(px, 0.025, pz), C.woodDark);
  rod(bin, 'matte', v3(px, 0.05, pz), v3(px, 1.72, pz), 0.016, 0.012, 0xc9a964, 6);
  // 矢車（6 枚羽根）
  for (let i = 0; i < 6; i++) bin.add('gloss', new THREE.BoxGeometry(0.1, 0.012, 0.03), trs(px + Math.cos((i / 6) * Math.PI * 2) * 0.05, 1.74, pz + Math.sin((i / 6) * Math.PI * 2) * 0.05, 0, -(i / 6) * Math.PI * 2, 0.4), [0xd9413a, 0xf2c230, 0x3a6fd0][i % 3]);
  // 吹き流し（5 色の細い帯）
  [0x3a6fd0, 0xd9413a, 0xf4f1ea, 0xf2c230, 0x2f2a2a].forEach((c, i) => bin.add('sheet', new THREE.PlaneGeometry(0.42, 0.02), trs(px + 0.23, 1.6 - i * 0.022, pz + 0.02, 0, 0, -0.18), c));
  // 鯉（先細りの胴・白い目・尾びれ）
  const koi = (y, len, col) => {
    const g = new THREE.CylinderGeometry(len * 0.13, len * 0.05, len, 10, 1, true).rotateZ(Math.PI / 2);
    bin.add('matte', g, trs(px + 0.04 + len / 2, y, pz + 0.03, 0, 0, -0.12), col);
    bin.add('sheet', flat([[0, 0], [len * 0.18, len * 0.1], [len * 0.12, 0], [len * 0.18, -len * 0.1]]), trs(px + 0.04 + len * 0.98, y - len * 0.12, pz + 0.03, 0, 0, -0.12), col);
    for (const s of [-1, 1]) {
      bin.add('gloss', new THREE.SphereGeometry(len * 0.04, 8, 6), trs(px + 0.04 + len * 0.1, y + len * 0.02, pz + 0.03 + s * len * 0.11), C.white);
      bin.add('gloss', new THREE.SphereGeometry(len * 0.02, 6, 4), trs(px + 0.04 + len * 0.09, y + len * 0.02, pz + 0.03 + s * len * 0.125), 0x1e1a1c);
    }
    for (let i = 0; i < 4; i++) bin.add('matte', new THREE.TorusGeometry(len * (0.12 - i * 0.017), 0.004, 4, 10), trs(px + 0.04 + len * (0.2 + i * 0.18), y - len * (0.02 + i * 0.022), pz + 0.03, 0, Math.PI / 2, 0), 0xf4f1ea);
  };
  koi(1.44, 0.42, 0x2f2a2a);
  koi(1.22, 0.36, 0xd9413a);
  koi(1.02, 0.3, 0x3a6fd0);
  // 兜飾り（台・紺の鉢・金の鍬形）
  const kx = 0.12;
  const kz = 0.12;
  bin.add('matte', new THREE.BoxGeometry(0.36, 0.08, 0.28), trs(kx, 0.04, kz), 0x2a2026);
  bin.add('matte', new THREE.BoxGeometry(0.38, 0.015, 0.3), trs(kx, 0.0875, kz), 0x8a2a2a);
  bin.add('gloss', new THREE.SphereGeometry(0.11, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), trs(kx, 0.095, kz), 0x2b3a6a);
  bin.add('gloss', new THREE.CylinderGeometry(0.15, 0.17, 0.035, 12, 1, true), trs(kx, 0.11, kz), 0x2b3a6a);
  // 鍬形（左右対称の V 字。左は形を鏡写しにして点の順を逆に＝表が正面を向く）
  const horn = [[0, 0], [0.02, 0.0], [0.07, 0.17], [0.04, 0.16], [0.0, 0.03]];
  for (const s of [-1, 1]) bin.add('gloss', flat(s > 0 ? horn : horn.map(([x, y]) => [-x, y]).reverse()), trs(kx + s * 0.02, 0.17, kz + 0.07), C.gold);
  bin.add('gloss', new THREE.SphereGeometry(0.018, 8, 6), trs(kx, 0.19, kz + 0.1), C.gold);
  // 菖蒲（細長い葉と紫の花）
  bin.add('gloss', new THREE.CylinderGeometry(0.06, 0.05, 0.16, 10), trs(0.44, 0.08, -0.18), 0x5a7aa0);
  for (let i = 0; i < 6; i++) bin.add('sheet', foldLeafGeo(0.5 + R() * 0.15, 0.03, 0.45), trs(0.44 + (R() - 0.5) * 0.04, 0.15, -0.18 + (R() - 0.5) * 0.04, (R() - 0.5) * 0.3, R() * 6.28, (R() - 0.5) * 0.3), 0x3f7a3a);
  for (const [dx, h] of [[-0.02, 0.62], [0.03, 0.55]]) {
    rod(bin, 'matte', v3(0.44 + dx, 0.15, -0.18), v3(0.44 + dx, h + 0.15, -0.18), 0.005, 0.004, 0x4e8a3a, 4);
    for (let k = 0; k < 3; k++) bin.add('sheet', foldLeafGeo(0.07, 0.045, 0.6), trs(0.44 + dx, h + 0.15, -0.18, 0.9, (k / 3) * Math.PI * 2, 0), 0x6a4ab0);
  }
}

/** RAINY_SEASON：鉢植えの紫陽花（紫・青の丸い花房と広い葉）と小さな番傘・葉の上の雫・かたつむり */
function rainySeason(bin) {
  const R = rng(615);
  bin.add('gloss', new THREE.CylinderGeometry(0.2, 0.15, 0.3, 14), trs(-0.05, 0.15, -0.02), 0x4a5a78);
  bin.add('gloss', new THREE.CylinderGeometry(0.205, 0.205, 0.03, 14), trs(-0.05, 0.29, -0.02), 0x3a4a68);
  const heads = [[-0.2, 0.62, 0.06, 0.16], [0.1, 0.7, -0.05, 0.15], [-0.08, 0.9, -0.08, 0.14], [0.14, 0.52, 0.14, 0.12], [-0.28, 0.48, -0.1, 0.11]];
  const cols = [[0x7a62c8, 0x9a84de, 0x6a58b8], [0x5a7ad8, 0x7a9ae6, 0x4a68c8], [0xa07ad0, 0xc0a0e4, 0x8a68c4], [0x6a8ae0, 0x9ab4ee, 0x5a74d0], [0x8a6ad0, 0xb094e2, 0x7a5ac0]];
  heads.forEach(([x, y, z, r], i) => {
    rod(bin, 'matte', v3(-0.05, 0.28, -0.02), v3(x, y - r * 0.6, z), 0.01, 0.008, 0x4e7a3a, 4);
    for (let k = 0; k < 16; k++) {
      const u = R() * Math.PI * 2;
      const v = Math.acos(1 - R() * 1.3);
      bin.add('matte', new THREE.IcosahedronGeometry(0.034, 0), trs(x + Math.sin(v) * Math.cos(u) * r, y + Math.cos(v) * r * 0.8, z + Math.sin(v) * Math.sin(u) * r, R(), R(), R(), [1, 0.6, 1]), cols[i][k % 3]);
    }
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + i;
      bin.add('sheet', foldLeafGeo(0.17, 0.1, 0.35), trs(x + Math.cos(a) * r * 0.6, y - r * 0.7, z + Math.sin(a) * r * 0.6, 1.2, a + Math.PI / 2, 0), 0x3f7a3a);
    }
  });
  // 雫（葉の上の小さな光る水滴）
  for (const [x, y, z] of [[-0.2, 0.43, 0.2], [0.18, 0.38, 0.24], [0.02, 0.6, 0.12]]) bin.add('gloss', dropGeo(0.022), trs(x, y + 0.03, z), 0xbfe0f4);
  // 小さな番傘（台に立てかける・半開き）
  const ux = 0.38;
  const uz = 0.12;
  rod(bin, 'matte', v3(ux, 0.012, uz), v3(ux - 0.06, 0.95, uz - 0.04), 0.01, 0.01, 0x6a4a2e, 5);
  const can = new THREE.ConeGeometry(0.17, 0.32, 12, 1, true).translate(0, -0.16, 0);
  bin.add('matte', can, trs(ux - 0.05, 0.94, uz - 0.035, 0.06, 0, 0.06), 0x2f5fb0);
  bin.add('matte', new THREE.ConeGeometry(0.06, 0.06, 12, 1, true), trs(ux - 0.05, 0.9, uz - 0.035, 0.06, 0, 0.06), C.white);
  for (const [x, y, z] of [[ux + 0.12, 0.62, uz + 0.02], [ux - 0.17, 0.66, uz + 0.02]]) bin.add('gloss', dropGeo(0.02), trs(x, y, z), 0xbfe0f4);
  // かたつむり（鉢のふち）
  bin.add('matte', new THREE.TorusGeometry(0.03, 0.016, 6, 12), trs(0.12, 0.33, 0.13, 0, 0.3, 0), 0xc89a5a);
  bin.add('matte', new THREE.CapsuleGeometry(0.012, 0.06, 3, 6), trs(0.13, 0.31, 0.15, 0, 0.3, Math.PI / 2), 0xd8c8a8);
}

/** MIDSUMMER：あんどん仕立ての朝顔（青・紫・白の花・つる・葉）と、木の小さな掛け台の風鈴（水色のガラス・短冊） */
function midsummer(bin) {
  const R = rng(720);
  bin.add('gloss', new THREE.CylinderGeometry(0.17, 0.13, 0.24, 14), trs(-0.12, 0.12, 0), 0x3a5a8a);
  const posts = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const x = -0.12 + Math.cos(a) * 0.11;
    const z = Math.sin(a) * 0.11;
    rod(bin, 'matte', v3(x, 0.22, z), v3(x, 1.35, z), 0.006, 0.006, 0xc9a964, 4);
    posts.push([x, z]);
  }
  for (const y of [0.7, 1.05, 1.35]) bin.add('matte', new THREE.TorusGeometry(0.11, 0.005, 4, 16), trs(-0.12, y, 0, Math.PI / 2, 0, 0), 0xc9a964);
  // つる（らせん）と葉・花（開いたラッパ形。正面寄り）
  const pts = [];
  for (let t = 0; t <= 1; t += 0.04) {
    const a = t * Math.PI * 6;
    pts.push(v3(-0.12 + Math.cos(a) * 0.125, 0.25 + t * 1.08, Math.sin(a) * 0.125));
  }
  for (let i = 1; i < pts.length; i++) rod(bin, 'matte', pts[i - 1], pts[i], 0.004, 0.004, 0x4e8a3a, 3);
  const flowers = [0x3a5ad8, 0x8a4ac8, 0xf4f1ea, 0x4a7ae0, 0xc04aa0];
  pts.forEach((p, i) => {
    if (i % 2) bin.add('sheet', foldLeafGeo(0.08, 0.07, 0.4), trs(p.x, p.y, p.z, 1.0 + R() * 0.5, R() * 6.28, 0), 0x4e8a3a);
    if (i % 4 === 2) {
      const out = v3(p.x + 0.12, 0, p.z).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(UP, out.clone().add(v3(0, 0.4, 0.6)).normalize());
      bin.add('matte', new THREE.ConeGeometry(0.065, 0.07, 10, 1, true).rotateX(Math.PI), new THREE.Matrix4().compose(p.clone().add(out.multiplyScalar(0.03)), q, v3(1, 1, 1)), flowers[(i / 4) | 0 % flowers.length]);
    }
  });
  // 風鈴（L 字の細い掛け台・水色のガラスの鈴・舌・短冊）
  const fx = 0.32;
  const fz = 0.05;
  bin.add('matte', new THREE.BoxGeometry(0.2, 0.03, 0.2), trs(fx, 0.015, fz), C.woodDark);
  rod(bin, 'matte', v3(fx - 0.06, 0.03, fz), v3(fx - 0.06, 1.2, fz), 0.01, 0.01, C.woodDark, 5);
  rod(bin, 'matte', v3(fx - 0.06, 1.2, fz), v3(fx + 0.16, 1.2, fz), 0.008, 0.008, C.woodDark, 5);
  rod(bin, 'matte', v3(fx + 0.12, 1.2, fz), v3(fx + 0.12, 1.12, fz), 0.002, 0.002, 0xf4f1ea, 3);
  bin.add('gloss', new THREE.SphereGeometry(0.06, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), trs(fx + 0.12, 1.06, fz), 0x9fd4ec);
  bin.add('gloss', new THREE.TorusGeometry(0.055, 0.004, 4, 14), trs(fx + 0.12, 1.06 - 0.008, fz, Math.PI / 2, 0, 0), 0x3a7ad0);
  rod(bin, 'matte', v3(fx + 0.12, 1.06, fz), v3(fx + 0.12, 0.92, fz), 0.002, 0.002, 0xf4f1ea, 3);
  bin.add('sheet', new THREE.PlaneGeometry(0.05, 0.15), trs(fx + 0.12, 0.84, fz), 0x6ab0e0);
}

/** SUMMER_FESTIVAL：細い木枠に下げた赤白の提灯 4 つ（unlit の暖色）・うちわ 2 本・金魚鉢 */
function summerFestival(bin) {
  const R = rng(815);
  for (const s of [-1, 1]) {
    bin.add('matte', new THREE.BoxGeometry(0.14, 0.04, 0.2), trs(s * 0.52, 0.02, -0.3), C.woodDark);
    rod(bin, 'matte', v3(s * 0.52, 0.04, -0.3), v3(s * 0.52, 1.55, -0.3), 0.014, 0.012, C.woodDark, 5);
  }
  rod(bin, 'matte', v3(-0.53, 1.52, -0.3), v3(0.53, 1.52, -0.3), 0.01, 0.01, C.woodDark, 5);
  const lantern = (x, y, body) => {
    rod(bin, 'matte', v3(x, 1.52, -0.3), v3(x, y + 0.13, -0.3), 0.002, 0.002, 0x2a2026, 3);
    const g = new THREE.SphereGeometry(0.1, 12, 8);
    bin.add('glow', g, trs(x, y, -0.3, 0, 0, 0, [1, 1.25, 1]), body);
    for (const d of [-1, 1]) bin.add('matte', new THREE.CylinderGeometry(0.05, 0.05, 0.035, 10), trs(x, y + d * 0.12, -0.3), 0x2a2026);
    for (const d of [-0.06, 0, 0.06]) bin.add('glow', new THREE.TorusGeometry(0.1 * Math.sqrt(1 - (d / 0.125) ** 2) + 0.002, 0.003, 3, 14), trs(x, y + d, -0.3, Math.PI / 2, 0, 0), 0xb83a2a);
  };
  lantern(-0.33, 1.22, 0xf06a4a);
  lantern(-0.11, 1.3, 0xfff1d8);
  lantern(0.11, 1.24, 0xf06a4a);
  lantern(0.33, 1.32, 0xfff1d8);
  // うちわ 2 本（丸い面・竹の柄。立てて飾る）
  for (const [x, ry, face] of [[-0.3, 0.3, 0x3a6fd0], [-0.12, -0.25, 0xf4f1ea]]) {
    bin.add('matte', new THREE.BoxGeometry(0.1, 0.03, 0.06), trs(x, 0.015, 0.15), C.woodDark);
    rod(bin, 'matte', v3(x, 0.03, 0.15), v3(x, 0.32, 0.15), 0.008, 0.008, 0xc9a964, 4);
    bin.add('sheet', new THREE.CircleGeometry(0.12, 14), trs(x, 0.42, 0.15, 0, ry, 0), face);
    bin.add('sheet', new THREE.CircleGeometry(0.035, 10), trs(x, 0.45, 0.153, 0, ry, 0), 0xd9413a);
  }
  // 金魚鉢（ふちの波打つ浅い鉢・水面・金魚 2 匹）
  const gx = 0.28;
  const gz = 0.12;
  bin.add('matte', new THREE.CylinderGeometry(0.1, 0.12, 0.1, 12), trs(gx, 0.05, gz), C.woodDark);
  bin.add('gloss', new THREE.LatheGeometry([[0, 0], [0.12, 0.02], [0.17, 0.1], [0.16, 0.18], [0.14, 0.2], [0.16, 0.215], [0.15, 0.22]].map(([a, b]) => new THREE.Vector2(a, b)), 16), trs(gx, 0.1, gz), 0xbfe0f4);
  bin.add('gloss', new THREE.CircleGeometry(0.15, 16), trs(gx, 0.27, gz, -Math.PI / 2, 0, 0), 0x6ab0e0);
  for (const [dx, dz, a] of [[-0.05, 0.02, 0.4], [0.05, -0.03, 2.6]]) {
    bin.add('gloss', new THREE.SphereGeometry(0.028, 8, 6), trs(gx + dx, 0.278, gz + dz, 0, a, 0, [1.5, 0.6, 0.8]), 0xf05a2a);
    bin.add('sheet', flat([[0, 0], [0.04, 0.025], [0.03, 0], [0.04, -0.025]]), trs(gx + dx - Math.cos(a) * 0.04, 0.279, gz + dz + Math.sin(a) * 0.04, -Math.PI / 2, 0, a + Math.PI), 0xf07a4a);
  }
  void R;
}

/** TSUKIMI：花器のすすき（細い穂）・三方の月見団子・小さな月（細い柱の上）・白いうさぎ */
function tsukimi(bin) {
  const R = rng(915);
  // すすき
  const top = vaseOn(bin, 'gloss', [[0, 0], [0.1, 0], [0.12, 0.1], [0.1, 0.28], [0.07, 0.36], [0.08, 0.4], [0, 0.4]], -0.3, 0, -0.1, 0x8a6a4a);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const h = 0.95 + R() * 0.3;
    const tip = v3(-0.3 + Math.cos(a) * (0.12 + R() * 0.12), top + h, -0.1 + Math.sin(a) * (0.1 + R() * 0.1));
    rod(bin, 'matte', v3(-0.3 + Math.cos(a) * 0.03, top - 0.02, -0.1 + Math.sin(a) * 0.03), tip, 0.005, 0.003, 0xb8a868, 3);
    const dir = tip.clone().sub(v3(-0.3, top, -0.1)).normalize().add(v3(0.25, -0.3, 0)).normalize();
    for (let k = 0; k < 3; k++) rod(bin, 'matte', tip, tip.clone().add(dir.clone().applyAxisAngle(UP, (k - 1) * 0.6).multiplyScalar(0.2)), 0.012, 0.004, 0xe0cc94, 4);
    if (i % 2) bin.add('sheet', foldLeafGeo(0.5, 0.025, 0.4), trs(-0.3 + Math.cos(a) * 0.04, top, -0.1 + Math.sin(a) * 0.04, 0.35, a, 0), 0x8a9a5a);
  }
  // 三方と月見団子（9 + 4 + 1）
  const dx = 0.15;
  const dz = 0.18;
  bin.add('matte', new THREE.CylinderGeometry(0.12, 0.14, 0.14, 4, 1), trs(dx, 0.07, dz, 0, Math.PI / 4, 0), C.wood);
  bin.add('matte', new THREE.BoxGeometry(0.32, 0.03, 0.32), trs(dx, 0.155, dz), C.wood);
  bin.add('sheet', new THREE.PlaneGeometry(0.26, 0.26), trs(dx, 0.171, dz, -Math.PI / 2, 0, Math.PI / 4), C.white);
  const r = 0.04;
  let y = 0.172 + r;
  for (const n of [3, 2, 1]) {
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) bin.add('gloss', new THREE.SphereGeometry(r, 10, 8), trs(dx + (i - (n - 1) / 2) * 2 * r, y, dz + (j - (n - 1) / 2) * 2 * r), 0xf6f2e6);
    y += r * 1.45;
  }
  // 小さな月（細い柱の上の丸い月。うしろ寄り）
  rod(bin, 'matte', v3(0.38, 0.03, -0.32), v3(0.38, 1.18, -0.32), 0.008, 0.008, C.woodDark, 4);
  bin.add('matte', new THREE.BoxGeometry(0.16, 0.03, 0.16), trs(0.38, 0.015, -0.32), C.woodDark);
  bin.add('glow', new THREE.SphereGeometry(0.11, 16, 12), trs(0.38, 1.3, -0.32, 0, 0, 0, [1, 1, 0.35]), 0xf6e3a2);
  // 白いうさぎ（団子の横）
  const bx = 0.4;
  const bz = 0.25;
  bin.add('matte', new THREE.SphereGeometry(0.07, 12, 10), trs(bx, 0.065, bz, 0, 0, 0, [1, 0.9, 1.2]), 0xf4f1ea);
  bin.add('matte', new THREE.SphereGeometry(0.045, 12, 10), trs(bx, 0.14, bz + 0.05), 0xf4f1ea);
  for (const s of [-1, 1]) {
    bin.add('matte', new THREE.CapsuleGeometry(0.012, 0.07, 3, 6), trs(bx + s * 0.018, 0.21, bz + 0.03, -0.25, 0, s * 0.15), 0xf4f1ea);
    bin.add('gloss', new THREE.SphereGeometry(0.007, 6, 4), trs(bx + s * 0.018, 0.15, bz + 0.09), 0xc42a2a);
  }
}

/** AUTUMN_LEAVES：秋色の花器にもみじの枝（深紅・朱）と銀杏の小枝（黄）。台と床に落ち葉 */
function autumnLeaves(bin) {
  const R = rng(1115);
  lowStand(bin, 0.56, 0.4, 0.08, 0x4a2e1e, -0.02);
  const top = vaseOn(bin, 'gloss', [[0, 0], [0.12, 0], [0.15, 0.08], [0.14, 0.24], [0.09, 0.38], [0.07, 0.44], [0.085, 0.48], [0, 0.48]], 0, 0.08, -0.02, 0x9a5a2a);
  const reds = [0xb8322a, 0x9b2a1f, 0xd0502a, 0xc43a2e];
  const branch = (dirs, leaves, col) => {
    const pts = zigzagBranch(bin, v3(0, top - 0.02, -0.02), dirs, 0.014, 0x4a3426);
    for (const p of pts.slice(1)) for (let i = 0; i < leaves; i++) {
      const g = col === 'ginkgo' ? ginkgoGeo(0.06) : mapleGeo(0.065 + R() * 0.015);
      bin.add('sheet', g, new THREE.Matrix4().compose(v3(p.x + (R() - 0.5) * 0.14, p.y + (R() - 0.5) * 0.1, p.z + (R() - 0.5) * 0.14), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.7 + R() * 1.0, R() * 6.28, R() - 0.5, 'YXZ')), v3(1, 1, 1)), col === 'ginkgo' ? (i % 2 ? 0xe8c02a : 0xd8b020) : reds[i % 4]);
    }
  };
  branch([[-0.1, 0.3, 0.02], [-0.16, 0.24, 0.06], [-0.08, 0.26, -0.04], [-0.1, 0.18, 0.02]], 11, 'maple');
  branch([[0.08, 0.34, -0.04], [0.12, 0.26, 0.04], [0.06, 0.24, -0.02], [0.1, 0.16, 0.05]], 11, 'maple');
  branch([[0.02, 0.28, 0.08], [0.08, 0.22, 0.1], [0.12, 0.14, 0.04]], 8, 'ginkgo');
  // 落ち葉（台の上と床）
  for (let i = 0; i < 14; i++) {
    const onStand = i < 5;
    const x = onStand ? (R() - 0.5) * 0.48 : (R() - 0.5) * 1.0;
    const z = onStand ? -0.02 + (R() - 0.5) * 0.32 : 0.24 + R() * 0.26;
    const g = i % 3 === 0 ? ginkgoGeo(0.035) : mapleGeo(0.04);
    bin.add('sheet', g, trs(x, onStand ? 0.083 : 0.004, z, -Math.PI / 2, 0, R() * 6), i % 3 === 0 ? 0xe8c02a : reds[i % 4]);
  }
}

const FACTORIES = Object.freeze({
  [SEASONAL_THEMES.NEW_YEAR]: newYear,
  [SEASONAL_THEMES.SAKURA]: sakura,
  [SEASONAL_THEMES.TANABATA]: tanabata,
  [SEASONAL_THEMES.HALLOWEEN]: halloween,
  [SEASONAL_THEMES.CHRISTMAS]: christmas,
  [SEASONAL_THEMES.YEAR_END]: yearEnd,
  [SEASONAL_THEMES.WINTER]: winter, // 【Phase D】
  [SEASONAL_THEMES.SETSUBUN]: setsubun,
  [SEASONAL_THEMES.UME_EARLY_SPRING]: umeEarlySpring,
  [SEASONAL_THEMES.HINAMATSURI]: hinamatsuri,
  [SEASONAL_THEMES.NEW_GREEN]: newGreen,
  [SEASONAL_THEMES.CHILDRENS_DAY]: childrensDay,
  [SEASONAL_THEMES.RAINY_SEASON]: rainySeason,
  [SEASONAL_THEMES.MIDSUMMER]: midsummer,
  [SEASONAL_THEMES.SUMMER_FESTIVAL]: summerFestival,
  [SEASONAL_THEMES.TSUKIMI]: tsukimi,
  [SEASONAL_THEMES.AUTUMN_LEAVES]: autumnLeaves,
});

/** 装飾のあるテーマ（NONE は無い） */
export const DECORATED_THEMES = Object.freeze(Object.keys(FACTORIES));

/**
 * テーマ → 装飾（THREE.Group。ローカル原点 = 足元の中心・正面 = +Z）。NONE・不明なテーマは null。
 * userData.size = ローカルの外接箱（width = X、depth = Z、height = Y）・userData.theme
 */
export function createSeasonalDecoration(theme) {
  const f = FACTORIES[theme];
  if (!f) return null;
  const bin = new PartBin();
  f(bin);
  const g = bin.build(mats(), `seasonal-${theme}`);
  const box = new THREE.Box3().setFromObject(g);
  g.userData.theme = theme;
  g.userData.localBox = { x0: box.min.x, x1: box.max.x, y0: box.min.y, y1: box.max.y, z0: box.min.z, z1: box.max.z };
  g.userData.size = { width: 2 * Math.max(-box.min.x, box.max.x), depth: 2 * Math.max(-box.min.z, box.max.z), height: box.max.y };
  return g;
}

/* ---------------------------------------------------------------------- */
/* 室内（TrainInterior / ShipInterior 共通）への配置                            */
/* ---------------------------------------------------------------------- */
export class SeasonalDecorLayer {
  /** @param {import('./train.js').TrainInterior} interior kind・sections・colliders・scene を使う */
  constructor(interior) {
    this.I = interior;
    this.slot = getSeasonalDecorationSlot(interior.kind);
    this.theme = SEASONAL_THEMES.NONE;
    this.group = null;
    this.version = -1;
    this.builds = 0;
    // 装飾の床の外形（テーマがあるときだけ有効。葉っぱが通り抜けない。カメラは遮らない）
    this.collider = new Collider(0, 0, 0, 0, 0, 0, { name: 'seasonal:decoration' });
    this.collider.enabled = false;
    interior.colliders.push(this.collider);
  }

  /** 毎フレーム：テーマ（日付・debug override）が変わったときだけ作り直す */
  update() {
    const v = seasonalThemeVersion();
    if (v === this.version) return false;
    this.version = v;
    this.apply(getEffectiveSeasonalTheme());
    return true;
  }

  apply(theme) {
    if (theme === this.theme && (this.group || theme === SEASONAL_THEMES.NONE)) return;
    this._clear();
    this.theme = theme;
    const g = this.slot ? createSeasonalDecoration(theme) : null;
    if (!g) return;
    placeInSeasonalSlot(this.slot, g);
    g.updateMatrixWorld(true);
    g.traverse((o) => {
      o.matrixAutoUpdate = false;
      o.updateMatrix();
    });
    (this.I.sections?.lounge ?? this.I.scene).add(g);
    g.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(g);
    const c = this.collider;
    c.min.set(b.min.x, 0, b.min.z);
    c.max.set(b.max.x, b.max.y, b.max.z);
    c.box.set(c.min, c.max);
    c.enabled = true;
    this.group = g;
    this.builds++;
  }

  _clear() {
    if (this.group) {
      this.group.parent?.remove(this.group);
      this.group.traverse((o) => o.geometry?.dispose()); // 材質は全テーマ共通なので残す
      this.group = null;
    }
    this.collider.enabled = false;
  }

  /** QA / debug：いまの装飾（テーマ・ワールドの外接箱・メッシュ数・三角形数） */
  snapshot() {
    const g = this.group;
    let meshes = 0;
    let tris = 0;
    g?.traverse((o) => {
      if (!o.isMesh) return;
      meshes++;
      const gg = o.geometry;
      tris += (gg.index ? gg.index.count : gg.attributes.position.count) / 3;
    });
    const b = g ? new THREE.Box3().setFromObject(g) : null;
    return {
      vehicle: this.I.kind,
      theme: this.theme,
      slot: this.slot?.id ?? null,
      visible: !!g && g.parent?.visible !== false,
      meshes,
      triangles: tris,
      size: g?.userData.size ?? null,
      box: b ? { x0: b.min.x, x1: b.max.x, y0: b.min.y, y1: b.max.y, z0: b.min.z, z1: b.max.z } : null,
      position: g ? [g.position.x, g.position.y, g.position.z] : null,
      rotationY: g ? g.rotation.y : null,
      collider: this.collider.enabled,
      builds: this.builds,
    };
  }

  dispose() {
    this._clear();
  }
}
