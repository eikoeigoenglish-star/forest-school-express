/**
 * urban.js — 【City】4 大都市圏（東京・大阪・名古屋・福岡）の都市景観：鉄道網・主要駅・地区名・道路・公園・地区ごとの建物
 * ---------------------------------------------------------------------------
 * データ：data/urban/manifest.json（起動時。範囲だけ）・data/urban/<id>.json（カメラが近づいたときに読む）
 *         tools/urban/build_urban.py が N02（鉄道・駅）・OpenStreetMap（道路）・手作業の概形（公園）から生成。
 *
 * 表示（距離 d = カメラから都市圏の範囲までの距離 [km]。急に切り替わらないよう範囲の端で薄くする）
 *   広域（d > 70）    … 既存と同じ地形の市街地色 + 高い建物だけ（建物は CitySystem と同じ距離 LOD）
 *   中距離（d < 70）   … 建物群・主要鉄道（地上 70km・地下鉄 30km）・公園
 *   近距離（d < 15〜10）… 都市高速・主要道路・細街路・樹木・地区名・道路名・公園名（駅名は 16km、主要駅は 40km から）
 * FSE の走行ルート（journey.js の発光する水色の線）を最優先で目立たせるため、一般の鉄道・道路は細く、発光させない。
 *   一般の鉄道に 10km の光ノードは置かない。走行距離・経路探索（route.js）には一切関わらない表示専用のレイヤー。
 *
 * 建物：固定シードの手続き型生成（同じ位置は毎回同じ街並み）。都市圏の範囲では CitySystem の建物の代わりにこちらを建てる
 *   （cities.setDetailRegions）。密度・高さは CitySystem の市街地密度（都心から郊外へ下がる）+ 地区（zones）の上乗せ。
 *   道路・鉄道・公園・水域・海・既存ランドマーク・駅（cities.exclusions）・FSE の線路には建てない。
 *   向きは近くの道路の向き（0.4km 格子ごとの道路の主方向）に合わせる。
 *   ジオメトリ・マテリアルは CitySystem と共有（夜の窓の灯りも nightlights.js の同じ仕組み。光源は増やさない）。
 *   4km タイルごとに 1 つの InstancedMesh（高い順。遠いほど count を減らす＝距離 LOD、タイルごとのフラスタムカリング）。
 *   中距離・広域（タイルまで LOD_SWITCH = 9km 超）では、1 棟ずつの代わりに 0.3km 格子ごとの「街区の塊」（その格子の建物の
 *   面積・高さ・色をまとめた 1 つの箱。高さは地区の高さを反映）に切り替える → 遠くからも地区ごとの高さ・密度の違いが見える。
 *
 * 昼夜：建物の窓は TOD_UNIFORMS（既存）。道路は夜に暖色の灯り（線の色を TOD_UNIFORMS.uCityLight で補間）。
 *   公園・樹木は Lambert（既存の環境光・太陽光で暗くなる）。TIME SETTINGS の時刻にも同じく従う（timeofday.js 経由）。
 */
import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { latLonToWorld, VERTICAL_EXAGGERATION } from './geo.js';
import { hash2i, hashString } from './meshkit.js';
import { TOD_UNIFORMS } from './timeofday.js';
import { PRIO_NEAR } from './labels.js';

const M2Y = VERTICAL_EXAGGERATION / 1000;
const FOUNDATION = 0.12;
const LOAD_KM = 330; // これより近い都市圏はデータを読む（広域でも CitySystem と同じく高い建物を残すため）
const TILE = 4; // km 建物タイル
const MASK_RES = 0.02; // km 建物を建てない場所（道路・鉄道・公園）の格子
const GEN_BUDGET_MS = 5;
const LOD_FULL = 5; // km これより近いタイルは全建物
const LOD_HIDE = 320;
const LOD_SWITCH = 9; // km タイルがこれより近いと 1 棟ずつの建物、遠いと街区の塊（中距離・広域）
const BLOCK = 0.3; // km 街区の塊の格子

/** 表示距離 [km]（fade = その手前の何 km で薄くするか） */
export const URBAN_LOD = {
  railSurface: { show: 70, fade: 15 },
  subway: { show: 30, fade: 8 },
  expressway: { show: 15, fade: 4 },
  arterial: { show: 15, fade: 4 },
  street: { show: 10, fade: 3 },
  parks: { show: 90, fade: 20 },
  trees: { show: 12, fade: 3 },
};

/** 線の太さ [px]。FSE の走行ルート（芯 2.3px + 発光帯 7px）より細い */
const LINE_PX = { railSurface: 1.9, subway: 1.5, expressway: 1.6, arterial: 1.25, street: 0.8 };
const ROAD_DAY = { expressway: '#9fb0c2', arterial: '#efe2c2', street: '#d9d2c4' };
const ROAD_NIGHT = { expressway: '#ffd27a', arterial: '#ffbe6a', street: '#c98a4a' };

const PALETTE_LOW = ['#d8d3c8', '#cdc6b9', '#c2bcb1', '#e2ddd3', '#c9c3b8', '#b9b4ab', '#d4cdc0', '#bdb3a4'];
const PALETTE_MID = ['#c9cdd2', '#b7bdc4', '#d3d4d4', '#c2c0ba', '#aeb5bd'];
const PALETTE_TALL = ['#8ea6be', '#9cb2c6', '#7c92aa', '#b7c3ce', '#a4b0bb', '#cfd5da'];
const PALETTE_SHITAMACHI = ['#d9cbb5', '#cdbfa8', '#c9b9a2', '#e0d4c0', '#bfb19c', '#d2c6b4'];

/** 地区の形（平面寸法 km・1 格子あたりの棟数） */
const STYLE = {
  office: { w: [0.045, 0.07], d: [0.035, 0.06], n: 1 },
  super: { w: [0.05, 0.075], d: [0.045, 0.07], n: 1 },
  'commercial-tall': { w: [0.035, 0.06], d: [0.03, 0.055], n: 2 },
  'station-tall': { w: [0.035, 0.06], d: [0.03, 0.05], n: 2 },
  'dense-mid': { w: [0.03, 0.05], d: [0.028, 0.045], n: 2 },
  shitamachi: { w: [0.018, 0.03], d: [0.016, 0.028], n: 3 },
  residential: { w: [0.022, 0.04], d: [0.02, 0.035], n: 2 },
};

const smooth = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;

/** 0..1 の表示率（d が show より近いと 1、show を越えると 0。fade の幅で滑らかに） */
export function lodFactor(d, rule) {
  return 1 - smooth(rule.show - rule.fade, rule.show, d);
}

/** lat/lon の範囲 → ワールドの矩形（正弦図法なので 4 隅の最小・最大） */
export function bboxToWorld([s, w, n, e]) {
  const c = [latLonToWorld(s, w), latLonToWorld(s, e), latLonToWorld(n, w), latLonToWorld(n, e)];
  return {
    minX: Math.min(...c.map((p) => p.x)), maxX: Math.max(...c.map((p) => p.x)),
    minZ: Math.min(...c.map((p) => p.z)), maxZ: Math.max(...c.map((p) => p.z)),
  };
}

/** 点が多角形（[{x, z}]）の内側か */
export function inPolygon(x, z, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i];
    const b = ring[j];
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}

export class UrbanSystem {
  /**
   * @param {import('./terrain.js').TerrainSystem} terrain
   * @param {import('./cities.js').CitySystem} cities  建物のジオメトリ・マテリアル・密度・除外範囲を共有
   * @param {{ labels?: any, fetchJson?: (url:string)=>Promise<any> }} [opts]
   */
  constructor(terrain, cities, opts = {}) {
    this.terrain = terrain;
    this.cities = cities;
    this.labels = opts.labels ?? null;
    this.fetchJson = opts.fetchJson ?? (async (u) => (await fetch(u)).json());
    this.group = new THREE.Group();
    this.group.name = 'urban';
    this.metros = [];
    this.lineMaterials = [];
    this.routeLines = []; // FSE の線路（ワールド {x, z} の折れ線）：建物を建てない
    this.visible = true;
    this.gen = null;
    this.genQueue = [];
    this.stats = { metrosLoaded: 0, buildings: 0, blocks: 0, buildingsDrawn: 0, lines: 0, parks: 0, trees: 0, labels: 0 };
    this._dayNight = -1;
    this._colA = new THREE.Color();
    this._colB = new THREE.Color();
  }

  /** 起動時：範囲だけ読む（建物を CitySystem から引き継ぐ範囲を先に決める） */
  async loadManifest(url, assetUrl = (rel) => rel) {
    const m = await this.fetchJson(url);
    this.manifest = m;
    this.metros = m.metros.map((d) => {
      const c = latLonToWorld(d.center[0], d.center[1]);
      return { ...d, url: assetUrl(d.file), cx: c.x, cz: c.z, rect: bboxToWorld(d.bbox), state: 'idle', seed: hashString(d.id), lines: {}, tiles: [] };
    });
    this.cities.setDetailRegions?.(this.metros.map((M) => ({ id: M.id, ...M.rect })));
    return this;
  }

  /** FSE の線路（journey.rail.points 相当の {x, z}[]）。都市圏の建物を線路の上に建てない */
  setRouteLines(lines) {
    this.routeLines = lines;
  }

  setVisible(v) {
    this.visible = v;
    this.group.visible = v;
  }

  _rectDist(r, p) {
    const dx = Math.max(r.minX - p.x, 0, p.x - r.maxX);
    const dz = Math.max(r.minZ - p.z, 0, p.z - r.maxZ);
    return Math.hypot(dx, dz, Math.max(0, p.y));
  }

  /* ------------------------------------------------------------------ */
  /* 読み込みと構築                                                         */
  /* ------------------------------------------------------------------ */

  async _load(M) {
    M.state = 'loading';
    try {
      M.data = await this.fetchJson(M.url);
      // 範囲の地形の詳細標高（1km）を先に読む（線・公園・建物の高さ）
      const t = this.terrain;
      if (t.chunkOf && t.requestChunkData) {
        const a = t.chunkOf(M.rect.minX, M.rect.minZ);
        const b = t.chunkOf(M.rect.maxX, M.rect.maxZ);
        const req = [];
        for (let cz = a.cz; cz <= b.cz; cz++) for (let cx = a.cx; cx <= b.cx; cx++) req.push(t.requestChunkData(cx, cz, 0));
        await Promise.all(req);
      }
      this._buildStatic(M);
      M.state = 'building';
      this.genQueue.push(M);
    } catch (e) {
      M.state = 'error';
      console.warn(`[urban] ${M.id} を読み込めませんでした`, e);
    }
  }

  _ll(p) {
    return latLonToWorld(p[0], p[1]);
  }

  /** 地表の高さ（m。海は 0） */
  _hM(x, z) {
    const h = this.terrain.getHeightMeters(x, z);
    return h > 0 ? h : 0;
  }

  /**
   * 線の頂点列（ワールド）。0.15km ごとに細かくし、地表に沿わせる。
   * 川・谷・海（橋・高架）で線が地面へ潜らないよう、前後 0.5km の高い方の小さい方まで持ち上げる（1km までのくぼみを渡る）。
   */
  _drape(path, liftY) {
    const pts = path.map((p) => this._ll(p));
    const dense = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const L = Math.hypot(b.x - a.x, b.z - a.z);
      const n = Math.max(1, Math.ceil(L / 0.15));
      for (let k = 0; k < n; k++) dense.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
    }
    dense.push(pts[pts.length - 1]);
    const h = dense.map((p) => this._hM(p.x, p.z));
    const cum = [0];
    for (let i = 1; i < dense.length; i++) cum.push(cum[i - 1] + Math.hypot(dense[i].x - dense[i - 1].x, dense[i].z - dense[i - 1].z));
    const out = [];
    for (let i = 0; i < dense.length; i++) {
      let L = h[i];
      let R = h[i];
      for (let k = i - 1; k >= 0 && cum[i] - cum[k] <= 0.5; k--) L = Math.max(L, h[k]);
      for (let k = i + 1; k < dense.length && cum[k] - cum[i] <= 0.5; k++) R = Math.max(R, h[k]);
      const hm = Math.max(h[i], Math.min(L, R));
      out.push(new THREE.Vector3(dense[i].x, hm * M2Y + liftY, dense[i].z));
    }
    return out;
  }

  _lineMesh(name, segs, colors, o) {
    const geo = new LineSegmentsGeometry();
    geo.setPositions(segs);
    geo.setColors(colors);
    const mat = new LineMaterial({
      color: 0xffffff,
      vertexColors: true,
      linewidth: o.px,
      transparent: true,
      opacity: o.opacity ?? 1,
      dashed: !!o.dashed,
      dashSize: o.dash?.[0] ?? 0.12,
      gapSize: o.dash?.[1] ?? 0.08,
      dashScale: 1,
      depthWrite: false,
    });
    mat.name = `urban-${name}`;
    const line = new LineSegments2(geo, mat);
    if (o.dashed) line.computeLineDistances();
    line.name = `urban_${name}`;
    line.renderOrder = 2;
    line.frustumCulled = true;
    line.userData = { kind: 'urban-line', layer: name, baseOpacity: o.opacity ?? 1 };
    this.lineMaterials.push(mat);
    this.stats.lines++;
    return line;
  }

  /** 折れ線群 → LineSegments2 の位置・色の配列 */
  _segments(paths, lift, colorOf) {
    const pos = [];
    const col = [];
    const c = new THREE.Color();
    for (const { path, color } of paths) {
      const v = this._drape(path, lift);
      c.set(colorOf ? colorOf(color) : color);
      for (let i = 0; i < v.length - 1; i++) {
        pos.push(v[i].x, v[i].y, v[i].z, v[i + 1].x, v[i + 1].y, v[i + 1].z);
        col.push(c.r, c.g, c.b, c.r, c.g, c.b);
      }
    }
    return { pos, col };
  }

  _buildStatic(M) {
    const D = M.data;
    const g = new THREE.Group();
    g.name = `urban_${M.id}`;
    M.group = g;
    this.group.add(g);
    // ---- 鉄道（地上・地下） ----
    for (const sub of [false, true]) {
      const paths = D.rails.filter((r) => r.subway === sub).flatMap((r) => r.paths.map((p) => ({ path: p, color: r.color })));
      if (!paths.length) continue;
      const { pos, col } = this._segments(paths, sub ? 0.02 : 0.045);
      const key = sub ? 'subway' : 'railSurface';
      const line = this._lineMesh(`${M.id}_${key}`, pos, col, sub ? { px: LINE_PX.subway, opacity: 0.85, dashed: true, dash: [0.09, 0.07] } : { px: LINE_PX.railSurface, opacity: 1 });
      M.lines[key] = line;
      g.add(line);
    }
    // ---- 道路（色は昼夜で変える：頂点色は白、マテリアルの色で切り替え） ----
    for (const kind of ['expressway', 'arterial', 'street']) {
      const paths = D.roads.filter((r) => r.kind === kind).flatMap((r) => r.paths.map((p) => ({ path: p, color: '#ffffff' })));
      if (!paths.length) continue;
      const { pos, col } = this._segments(paths, kind === 'expressway' ? 0.05 : 0.03);
      const line = this._lineMesh(`${M.id}_${kind}`, pos, col, { px: LINE_PX[kind], opacity: kind === 'street' ? 0.75 : 0.9 });
      line.material.vertexColors = true;
      M.lines[kind] = line;
      g.add(line);
    }
    // ---- 公園・池・堀・樹木 ----
    this._buildParks(M);
    // ---- ラベル（駅・地区・公園・道路名） ----
    this._addLabels(M);
    // ---- 建物を建てない格子・道路の向き ----
    this._buildMask(M);
  }

  _buildParks(M) {
    const D = M.data;
    const parkMat = new THREE.MeshLambertMaterial({ color: 0x7fb366, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    parkMat.name = 'urban-park';
    const waterMat = new THREE.MeshLambertMaterial({ color: 0x5b9ccc, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    waterMat.name = 'urban-park-water';
    const mk = (rings, holes, lift, mat, name) => {
      const pos = [];
      const idx = [];
      let base = 0;
      for (let r = 0; r < rings.length; r++) {
        const ring = rings[r];
        const hole = holes[r] ?? [];
        const contour = ring.map((p) => new THREE.Vector2(p.x, p.z));
        const hs = hole.length ? [hole.map((p) => new THREE.Vector2(p.x, p.z))] : [];
        const tri = THREE.ShapeUtils.triangulateShape(contour, hs);
        const all = [...ring, ...hole];
        for (const p of all) pos.push(p.x, this._hM(p.x, p.z) * M2Y + lift, p.z);
        for (const t of tri) {
          // 上（+Y）から見て反時計回りにそろえる（表面を上に向ける）
          const a = all[t[0]], b = all[t[1]], c = all[t[2]];
          const cy = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z);
          if (cy >= 0) idx.push(base + t[0], base + t[1], base + t[2]);
          else idx.push(base + t[0], base + t[2], base + t[1]);
        }
        base += all.length;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      // 法線は上向きに揃える（三角形の向きがリングの向きで変わるため）
      const n = geo.attributes.normal;
      for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = name;
      mesh.renderOrder = 1;
      return mesh;
    };
    const rings = [];
    const waters = [];
    const waterHoles = [];
    M.parkPolys = [];
    for (const P of D.parks) {
      const ring = P.ring.map((p) => this._ll(p));
      rings.push(ring);
      M.parkPolys.push({ id: P.id, name: P.name, ring, water: (P.water ?? []).map((w) => w.map((p) => this._ll(p))), hole: P.waterHole ? P.waterHole.map((p) => this._ll(p)) : null });
      for (const w of P.water ?? []) {
        waters.push(w.map((p) => this._ll(p)));
        waterHoles.push(P.waterHole ? P.waterHole.map((p) => this._ll(p)) : []);
      }
    }
    if (rings.length) {
      const parks = mk(rings, [], 0.012, parkMat, `urban_${M.id}_parks`);
      M.parks = parks;
      M.group.add(parks);
      this.stats.parks += rings.length;
    }
    if (waters.length) {
      const w = mk(waters, waterHoles, 0.016, waterMat, `urban_${M.id}_parkwater`);
      M.parkWater = w;
      M.group.add(w);
    }
    // 樹木（公園の中・池や堀を除く。固定シード）
    const trees = [];
    for (const P of M.parkPolys) {
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const p of P.ring) {
        minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
      }
      const step = 0.045;
      const seed = hashString(P.id);
      for (let i = 0; minX + i * step <= maxX; i++)
        for (let j = 0; minZ + j * step <= maxZ; j++) {
          const r = hash2i(i, j, seed);
          if (r > 0.5) continue;
          const x = minX + (i + hash2i(i, j, seed + 1)) * step;
          const z = minZ + (j + hash2i(i, j, seed + 2)) * step;
          if (!inPolygon(x, z, P.ring)) continue;
          if (P.water.some((w) => inPolygon(x, z, w) && !(P.hole && inPolygon(x, z, P.hole)))) continue;
          trees.push(x, z, 0.012 + 0.012 * hash2i(i, j, seed + 3), hash2i(i, j, seed + 4));
        }
    }
    if (trees.length) {
      const geo = new THREE.ConeGeometry(1, 2.2, 6, 1);
      geo.translate(0, 1.1, 0);
      const mat = new THREE.MeshLambertMaterial({ color: 0x3f7a3c });
      mat.name = 'urban-trees';
      const n = trees.length / 4;
      const mesh = new THREE.InstancedMesh(geo, mat, n);
      const m4 = new THREE.Matrix4();
      const col = new THREE.Color();
      for (let k = 0; k < n; k++) {
        const x = trees[k * 4], z = trees[k * 4 + 1], s = trees[k * 4 + 2], t = trees[k * 4 + 3];
        m4.makeScale(s, s * 1.4, s);
        m4.setPosition(x, this._hM(x, z) * M2Y + 0.01, z);
        mesh.setMatrixAt(k, m4);
        col.setHSL(0.28 + 0.06 * t, 0.4, 0.36 + 0.1 * t);
        mesh.setColorAt(k, col);
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.name = `urban_${M.id}_trees`;
      M.trees = mesh;
      M.group.add(mesh);
      this.stats.trees += n;
    }
  }

  _addLabels(M) {
    const L = this.labels;
    if (!L) return;
    const D = M.data;
    const items = [];
    const taken = (name, x, z, r = 3) => L.items.some((it) => it.name === name && Math.hypot(it.x - x, it.z - z) < r) || items.some((it) => it.name === name);
    for (const s of D.stations) {
      const p = this._ll([s.lat, s.lon]);
      if (taken(s.name, p.x, p.z)) continue; // 新幹線の駅ラベル（大宮・上野・東京・品川・新大阪・名古屋・博多）と重ねない
      items.push({
        id: `urban-st-${M.id}-${s.name}`, name: s.name, type: 'urbanstation', cls: s.major ? 'label--urbanstation-major' : '', x: p.x, z: p.z,
        maxDist: s.major ? 40 : 16, prio: s.major ? 3.0 : 2.0, nearDist: 12, prioNear: PRIO_NEAR.station - 0.7 + (s.major ? 0.3 : 0),
        importance: s.major ? 0.8 : 0.6, yOffset: 0.05, meta: { ...s, metro: M.id },
      });
    }
    for (const d of D.districts) {
      const p = this._ll([d.lat, d.lon]);
      if (taken(d.name, p.x, p.z)) continue;
      items.push({ id: `urban-dist-${M.id}-${d.name}`, name: d.name, type: 'district', x: p.x, z: p.z, maxDist: 12, prio: 1.9, nearDist: 10, prioNear: PRIO_NEAR.city - 0.4, importance: 0.55, yOffset: 0.25, meta: { ...d, metro: M.id } });
    }
    for (const P of M.parkPolys ?? []) {
      let x = 0, z = 0;
      for (const q of P.ring) {
        x += q.x;
        z += q.z;
      }
      x /= P.ring.length;
      z /= P.ring.length;
      if (taken(P.name, x, z)) continue;
      items.push({ id: `urban-park-${M.id}-${P.id}`, name: P.name, type: 'park', x, z, maxDist: 10, prio: 1.6, nearDist: 8, prioNear: PRIO_NEAR.city - 0.8, importance: 0.5, meta: { metro: M.id, park: P.id } });
    }
    for (const r of D.roads) {
      if (!r.label) continue;
      // いちばん長い折れ線の中ほどに 1 つ
      let best = null;
      let bestL = 0;
      for (const p of r.paths) {
        let l = 0;
        for (let i = 1; i < p.length; i++) l += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
        if (l > bestL) {
          bestL = l;
          best = p;
        }
      }
      if (!best) continue;
      const q = this._ll(best[Math.floor(best.length / 2)]);
      if (taken(r.name, q.x, q.z, 8)) continue;
      items.push({ id: `urban-road-${M.id}-${r.name}`, name: r.name, type: 'road', x: q.x, z: q.z, maxDist: 7, prio: 0.9, importance: 0.45, yOffset: -0.25, meta: { metro: M.id } });
    }
    L.addItems(items);
    M.labelItems = items;
    this.stats.labels += items.length;
  }

  /* ------------------------------------------------------------------ */
  /* 建物                                                                  */
  /* ------------------------------------------------------------------ */

  /** 建物を建てない格子（1 道路・2 鉄道・4 公園・8 FSE の線路）と、0.4km 格子ごとの道路の向き */
  _buildMask(M) {
    const r = M.rect;
    const nx = Math.ceil((r.maxX - r.minX) / MASK_RES) + 1;
    const nz = Math.ceil((r.maxZ - r.minZ) / MASK_RES) + 1;
    const mask = new Uint8Array(nx * nz);
    M.mask = { mask, nx, nz };
    const stamp = (x, z, rad, bit) => {
      const i0 = Math.max(0, Math.floor((x - rad - r.minX) / MASK_RES));
      const i1 = Math.min(nx - 1, Math.ceil((x + rad - r.minX) / MASK_RES));
      const j0 = Math.max(0, Math.floor((z - rad - r.minZ) / MASK_RES));
      const j1 = Math.min(nz - 1, Math.ceil((z + rad - r.minZ) / MASK_RES));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) mask[j * nx + i] |= bit;
    };
    const line = (pts, rad, bit) => {
      for (let k = 0; k < pts.length - 1; k++) {
        const a = pts[k];
        const b = pts[k + 1];
        const L = Math.hypot(b.x - a.x, b.z - a.z);
        const n = Math.max(1, Math.ceil(L / (MASK_RES * 0.8)));
        for (let s = 0; s <= n; s++) stamp(a.x + ((b.x - a.x) * s) / n, a.z + ((b.z - a.z) * s) / n, rad, bit);
      }
    };
    const D = M.data;
    // 道路の向き（4θ の平均で 90° の周期）
    const AG = 0.4;
    const anx = Math.ceil((r.maxX - r.minX) / AG) + 1;
    const anz = Math.ceil((r.maxZ - r.minZ) / AG) + 1;
    const ac = new Float32Array(anx * anz);
    const as = new Float32Array(anx * anz);
    for (const rd of D.roads) {
      const rad = rd.kind === 'expressway' ? 0.018 : rd.kind === 'arterial' ? 0.02 : 0.012;
      for (const p of rd.paths) {
        const pts = p.map((q) => this._ll(q));
        line(pts, rad, 1);
        for (let k = 0; k < pts.length - 1; k++) {
          const a = pts[k];
          const b = pts[k + 1];
          const L = Math.hypot(b.x - a.x, b.z - a.z);
          const th = Math.atan2(b.z - a.z, b.x - a.x);
          const i = Math.floor(((a.x + b.x) / 2 - r.minX) / AG);
          const j = Math.floor(((a.z + b.z) / 2 - r.minZ) / AG);
          if (i < 0 || j < 0 || i >= anx || j >= anz) continue;
          const w = L * (rd.kind === 'street' ? 1 : 2);
          ac[j * anx + i] += Math.cos(4 * th) * w;
          as[j * anx + i] += Math.sin(4 * th) * w;
        }
      }
    }
    for (const rl of D.rails) if (!rl.subway) for (const p of rl.paths) line(p.map((q) => this._ll(q)), 0.022, 2);
    for (const rl of this.routeLines) {
      const near = rl.filter((p) => p.x > r.minX - 1 && p.x < r.maxX + 1 && p.z > r.minZ - 1 && p.z < r.maxZ + 1);
      if (near.length > 1) line(near, 0.03, 8);
    }
    for (const P of M.parkPolys ?? []) {
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const p of P.ring) {
        minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
      }
      for (let z = minZ - 0.03; z <= maxZ + 0.03; z += MASK_RES)
        for (let x = minX - 0.03; x <= maxX + 0.03; x += MASK_RES) {
          // 公園の縁から 30m 内側までは建てない（公園と市街地の境界をはっきりさせる）
          if (inPolygon(x, z, P.ring) || inPolygon(x + 0.025, z, P.ring) || inPolygon(x - 0.025, z, P.ring) || inPolygon(x, z + 0.025, P.ring) || inPolygon(x, z - 0.025, P.ring)) stamp(x, z, 0, 4);
        }
    }
    // 道路の向きを近傍 3×3 で平滑化
    const ang = new Float32Array(anx * anz);
    const has = new Uint8Array(anx * anz);
    for (let j = 0; j < anz; j++)
      for (let i = 0; i < anx; i++) {
        let c = 0, s = 0;
        for (let dj = -1; dj <= 1; dj++)
          for (let di = -1; di <= 1; di++) {
            const ii = i + di, jj = j + dj;
            if (ii < 0 || jj < 0 || ii >= anx || jj >= anz) continue;
            const w = di === 0 && dj === 0 ? 2 : 1;
            c += ac[jj * anx + ii] * w;
            s += as[jj * anx + ii] * w;
          }
        if (c * c + s * s > 1e-6) {
          ang[j * anx + i] = Math.atan2(s, c) / 4;
          has[j * anx + i] = 1;
        }
      }
    M.angle = { ang, has, anx, anz, AG };
  }

  _masked(M, x, z) {
    const { mask, nx, nz } = M.mask;
    const i = Math.round((x - M.rect.minX) / MASK_RES);
    const j = Math.round((z - M.rect.minZ) / MASK_RES);
    if (i < 0 || j < 0 || i >= nx || j >= nz) return 0;
    return mask[j * nx + i];
  }

  _angleAt(M, x, z) {
    const A = M.angle;
    const i = Math.floor((x - M.rect.minX) / A.AG);
    const j = Math.floor((z - M.rect.minZ) / A.AG);
    if (i < 0 || j < 0 || i >= A.anx || j >= A.anz) return null;
    const k = j * A.anx + i;
    return A.has[k] ? A.ang[k] : null;
  }

  /** 1 都市圏の建物（ジェネレータ：時間予算で処理を譲る） */
  *_generate(M) {
    const D = M.data;
    const r = M.rect;
    const t = this.terrain;
    const cities = this.cities;
    const zones = D.zones.map((z) => ({ ...z, ...this._ll([z.lat, z.lon]), r2: z.rKm * z.rKm }));
    const cap = D.heightCapM ?? Infinity;
    const G = M.id === 'tokyo' ? 0.13 : 0.1; // km 格子（東京は範囲が広いので少し粗く）
    const excl = (cities.exclusions ?? []).filter((e) => e.x + e.r > r.minX && e.x - e.r < r.maxX && e.z + e.r > r.minZ && e.z - e.r < r.maxZ);
    const waterMask = cities.waterMask;
    const out = [];
    const col = new THREE.Color();
    const seed = M.seed % 100000;
    const ni = Math.floor((r.maxX - r.minX) / G);
    const nj = Math.floor((r.maxZ - r.minZ) / G);
    let work = 0;
    const blocked = (x, z) => {
      if (this._masked(M, x, z)) return true;
      if (excl.length && cities._inExclusion(x, z, excl)) return true;
      return false;
    };
    for (let j = 0; j <= nj; j++) {
      for (let i = 0; i <= ni; i++) {
        if (++work % 1500 === 0) yield;
        const cx = r.minX + (i + 0.5) * G;
        const cz = r.minZ + (j + 0.5) * G;
        const base = cities.densityAt(cx, cz);
        let zw = 0;
        let zone = null;
        let dens = base * 0.85;
        for (const z of zones) {
          const dx = cx - z.x;
          const dz = cz - z.z;
          const w = Math.exp(-(dx * dx + dz * dz) / z.r2);
          dens += w * z.density;
          if (w > zw) {
            zw = w;
            zone = z;
          }
        }
        if (dens > 1) dens = 1;
        const r0 = hash2i(i, j, seed);
        if (r0 > dens * 0.95 || dens < 0.05) continue;
        // 地形：海・海岸際・急斜面には建てない
        const hc = t.getHeightMeters(cx, cz);
        if (hc < 1.5) continue;
        if (waterMask && waterMask(cx, cz, 0.12)) continue;
        const styleId = zone && zw > 0.22 ? zone.style : zone?.style === 'shitamachi' && zw > 0.08 ? 'shitamachi' : 'residential';
        const S = STYLE[styleId];
        const rot0 = this._angleAt(M, cx, cz) ?? ((M.seed % 628) / 400);
        const cosA = Math.cos(rot0);
        const sinA = Math.sin(rot0);
        const nb = S.n;
        for (let k = 0; k < nb; k++) {
          const ra = hash2i(i * 7 + k, j * 13 - k, seed + 17);
          const rb = hash2i(i * 3 - k, j * 5 + k, seed + 19);
          const rc = hash2i(i + k * 31, j - k * 17, seed + 23);
          const rd = hash2i(i - k * 11, j + k * 29, seed + 29);
          const w = lerp(S.w[0], S.w[1], ra);
          const d = lerp(S.d[0], S.d[1], rb);
          // 格子の中の位置（道路の向きに沿って並べる）
          const sub = nb === 1 ? 0 : (k - (nb - 1) / 2) * (G / nb);
          const ox = sub + (ra - 0.5) * G * 0.25;
          const oz = (rb - 0.5) * G * 0.35;
          const x = cx + ox * cosA - oz * sinA;
          const z = cz + ox * sinA + oz * cosA;
          // 中心と 4 隅で道路・鉄道・公園・除外範囲を確かめる
          const hw = w / 2;
          const hd = d / 2;
          let bad = blocked(x, z);
          for (let q = 0; q < 4 && !bad; q++) {
            const u = q & 1 ? hw : -hw;
            const v = q & 2 ? hd : -hd;
            bad = blocked(x + u * cosA - v * sinA, z + u * sinA + v * cosA);
          }
          if (bad) continue;
          // 高さ [m]：住宅地（CitySystem の密度で都心ほど高い）→ 地区の高さへ
          let hm = (6 + 16 * Math.pow(base, 1.4)) * (0.6 + 0.8 * rc);
          if (zone && zw > 0.12) {
            const hz = zone.hMin + (zone.hMax - zone.hMin) * Math.pow(rc, 1.8);
            hm = lerp(hm, hz, smooth(0.12, 0.7, zw));
            if (zw > 0.4 && rd > 0.94) hm *= 1.25; // ところどころ突出したタワー
          }
          if (hm > cap) hm = cap * (0.85 + 0.15 * rd);
          const e = Math.max(hw, hd);
          const h1 = t.getHeightMeters(x - e, z - e);
          const h2 = t.getHeightMeters(x + e, z - e);
          const h3 = t.getHeightMeters(x - e, z + e);
          const h4 = t.getHeightMeters(x + e, z + e);
          const hmin = Math.min(h1, h2, h3, h4);
          if (hmin < 0.5) continue;
          const pal = styleId === 'shitamachi' && hm < 30 ? PALETTE_SHITAMACHI : hm > 60 ? PALETTE_TALL : hm > 24 ? PALETTE_MID : PALETTE_LOW;
          col.set(pal[Math.floor(rd * pal.length) % pal.length]);
          const shade = 0.9 + 0.2 * ra;
          const y = hmin * M2Y - FOUNDATION;
          out.push(x, y, z, w, hm * M2Y + FOUNDATION + (Math.max(hc, hmin) - hmin) * M2Y, d, rot0 + (rb - 0.5) * 0.06, col.r * shade, col.g * shade, col.b * shade, hm + rd * 3);
        }
      }
    }
    return out;
  }

  _finish(M, out) {
    const STR = 11;
    const n = out.length / STR;
    M.state = 'ready';
    this.stats.metrosLoaded++;
    if (!n) return;
    const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => out[b * STR + 10] - out[a * STR + 10]);
    const parts = new Map();
    for (const k of order) {
      const tx = Math.floor((out[k * STR] - M.rect.minX) / TILE);
      const tz = Math.floor((out[k * STR + 2] - M.rect.minZ) / TILE);
      const key = `${tx}_${tz}`;
      if (!parts.has(key)) parts.set(key, []);
      parts.get(key).push(k);
    }
    const cg = this.cities;
    for (const [key, idx] of parts) {
      const mesh = new THREE.InstancedMesh(cg.geometry, cg.material, idx.length);
      mesh.name = `urban_${M.id}_${key}`;
      mesh.matrixAutoUpdate = false;
      const m = mesh.instanceMatrix.array;
      const colors = new Float32Array(idx.length * 3);
      let maxY = 0;
      for (let q = 0; q < idx.length; q++) {
        const s = idx[q] * STR;
        const x = out[s], y = out[s + 1], z = out[s + 2], w = out[s + 3], h = out[s + 4], d = out[s + 5], ro = out[s + 6];
        const cs = Math.cos(ro);
        const sn = Math.sin(ro);
        const o = q * 16;
        m[o] = w * cs; m[o + 1] = 0; m[o + 2] = -w * sn; m[o + 3] = 0;
        m[o + 4] = 0; m[o + 5] = h; m[o + 6] = 0; m[o + 7] = 0;
        m[o + 8] = d * sn; m[o + 9] = 0; m[o + 10] = d * cs; m[o + 11] = 0;
        m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
        colors[q * 3] = out[s + 7];
        colors[q * 3 + 1] = out[s + 8];
        colors[q * 3 + 2] = out[s + 9];
        maxY = Math.max(maxY, y + h);
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor = new THREE.InstancedBufferAttribute(colors, 3);
      mesh.computeBoundingSphere();
      mesh.userData = { kind: 'urban-buildings', metro: M.id, tile: key };
      mesh.count = 0;
      mesh.visible = false;
      const [tx, tz] = key.split('_').map(Number);
      const tile = { key, mesh, total: idx.length, maxY, minX: M.rect.minX + tx * TILE, minZ: M.rect.minZ + tz * TILE };
      tile.maxX = tile.minX + TILE;
      tile.maxZ = tile.minZ + TILE;
      M.tiles.push(tile);
      M.group.add(mesh);
      this.stats.buildings += idx.length;
    }
    this._buildBlocks(M, out, STR);
  }

  /** 中距離・広域用：0.3km 格子ごとに建物をまとめた「街区の塊」（タイルごとの InstancedMesh。高い順） */
  _buildBlocks(M, out, STR) {
    const n = out.length / STR;
    const cells = new Map();
    for (let k = 0; k < n; k++) {
      const s = k * STR;
      const x = out[s], z = out[s + 2];
      const i = Math.floor((x - M.rect.minX) / BLOCK);
      const j = Math.floor((z - M.rect.minZ) / BLOCK);
      const key = j * 100000 + i;
      let c = cells.get(key);
      if (!c) cells.set(key, (c = { i, j, area: 0, n: 0, hs: [], y: Infinity, r: 0, g: 0, b: 0, rot: out[s + 6], sx: 0, sz: 0 }));
      const a = out[s + 3] * out[s + 5];
      c.area += a;
      c.n++;
      c.hs.push(out[s + 4] + out[s + 1]);
      c.y = Math.min(c.y, out[s + 1]);
      c.r += out[s + 7] * a;
      c.g += out[s + 8] * a;
      c.b += out[s + 9] * a;
      c.sx += x * a;
      c.sz += z * a;
    }
    const blocks = [];
    for (const c of cells.values()) {
      if (c.n < 2) continue;
      c.hs.sort((a, b) => b - a);
      const top = c.hs[0];
      const mean = c.hs.reduce((a, b) => a + b, 0) / c.hs.length;
      const yTop = 0.55 * top + 0.45 * mean;
      const side = Math.min(BLOCK * 0.86, Math.sqrt(c.area) * 1.15);
      blocks.push({ x: c.sx / c.area, z: c.sz / c.area, y: c.y, h: Math.max(0.01, yTop - c.y), w: side, d: side, rot: c.rot, r: c.r / c.area, g: c.g / c.area, b: c.b / c.area });
    }
    blocks.sort((a, b) => b.h - a.h);
    const parts = new Map();
    for (const bl of blocks) {
      const key = `${Math.floor((bl.x - M.rect.minX) / TILE)}_${Math.floor((bl.z - M.rect.minZ) / TILE)}`;
      if (!parts.has(key)) parts.set(key, []);
      parts.get(key).push(bl);
    }
    const cg = this.cities;
    for (const [key, list] of parts) {
      const mesh = new THREE.InstancedMesh(cg.geometry, cg.material, list.length);
      mesh.name = `urban_${M.id}_blocks_${key}`;
      mesh.matrixAutoUpdate = false;
      const m = mesh.instanceMatrix.array;
      const colors = new Float32Array(list.length * 3);
      for (let q = 0; q < list.length; q++) {
        const bl = list[q];
        const cs = Math.cos(bl.rot);
        const sn = Math.sin(bl.rot);
        const o = q * 16;
        m[o] = bl.w * cs; m[o + 1] = 0; m[o + 2] = -bl.w * sn; m[o + 3] = 0;
        m[o + 4] = 0; m[o + 5] = bl.h; m[o + 6] = 0; m[o + 7] = 0;
        m[o + 8] = bl.d * sn; m[o + 9] = 0; m[o + 10] = bl.d * cs; m[o + 11] = 0;
        m[o + 12] = bl.x; m[o + 13] = bl.y; m[o + 14] = bl.z; m[o + 15] = 1;
        colors[q * 3] = bl.r;
        colors[q * 3 + 1] = bl.g;
        colors[q * 3 + 2] = bl.b;
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor = new THREE.InstancedBufferAttribute(colors, 3);
      mesh.computeBoundingSphere();
      mesh.userData = { kind: 'urban-blocks', metro: M.id, tile: key };
      mesh.count = 0;
      mesh.visible = false;
      let tile = M.tiles.find((t) => t.key === key);
      if (!tile) {
        // 塊の重心が隣のタイルに入った（1 棟ずつのタイルが無い）：塊だけのタイル
        const [tx, tz] = key.split('_').map(Number);
        tile = { key, mesh: null, total: 0, maxY: 0, minX: M.rect.minX + tx * TILE, minZ: M.rect.minZ + tz * TILE };
        tile.maxX = tile.minX + TILE;
        tile.maxZ = tile.minZ + TILE;
        M.tiles.push(tile);
      }
      tile.blocks = mesh;
      tile.blockTotal = list.length;
      tile.maxY = Math.max(tile.maxY, ...list.slice(0, 1).map((b) => b.y + b.h));
      M.group.add(mesh);
      this.stats.blocks += list.length;
    }
  }

  _runGenerator() {
    const t0 = performance.now();
    while (performance.now() - t0 < GEN_BUDGET_MS) {
      if (!this.gen) {
        if (!this.genQueue.length) return;
        const M = this.genQueue.shift();
        this.gen = { M, it: this._generate(M) };
      }
      const res = this.gen.it.next();
      if (res.done) {
        this._finish(this.gen.M, res.value);
        this.gen = null;
      }
    }
  }

  /** テスト・QA 用：読み込み済みの都市圏の建物を最後まで作る */
  flush(maxMs = 60000) {
    const t0 = performance.now();
    while ((this.gen || this.genQueue.length) && performance.now() - t0 < maxMs) this._runGenerator();
  }

  /* ------------------------------------------------------------------ */
  /* 毎フレーム                                                             */
  /* ------------------------------------------------------------------ */

  update(camera, width, height) {
    const p = camera.position;
    for (const mt of this.lineMaterials) mt.resolution.set(width, height);
    // 昼夜：道路の色（TIME SETTINGS の時刻も timeofday.js 経由で同じく反映）
    const night = TOD_UNIFORMS.uCityLight.value;
    const nightChanged = Math.abs(night - this._dayNight) > 1e-3;
    this._dayNight = night;
    let drawn = 0;
    for (const M of this.metros) {
      const d = this._rectDist(M.rect, p);
      M.dist = d;
      if (M.state === 'idle' && d < LOAD_KM) this._load(M);
      if (!M.group) continue;
      M.group.visible = this.visible;
      for (const [k, line] of Object.entries(M.lines)) {
        const f = lodFactor(d, URBAN_LOD[k]);
        line.visible = f > 0.01;
        line.material.opacity = line.userData.baseOpacity * f;
        if (ROAD_DAY[k] && (nightChanged || !line.userData.colored)) {
          this._colA.set(ROAD_DAY[k]);
          this._colB.set(ROAD_NIGHT[k]);
          line.material.color.copy(this._colA).lerp(this._colB, night);
          line.userData.colored = true;
        }
      }
      const fp = lodFactor(d, URBAN_LOD.parks);
      if (M.parks) M.parks.visible = fp > 0.01;
      if (M.parkWater) M.parkWater.visible = fp > 0.01;
      if (M.trees) M.trees.visible = lodFactor(d, URBAN_LOD.trees) > 0.01;
      for (const tl of M.tiles) {
        const dx = Math.max(tl.minX - p.x, 0, p.x - tl.maxX);
        const dz = Math.max(tl.minZ - p.z, 0, p.z - tl.maxZ);
        const dt = Math.hypot(dx, dz, Math.max(0, p.y - tl.maxY));
        // 近いタイル：1 棟ずつ（LOD_FULL より遠いと高い順に減らす）／遠いタイル：街区の塊（高い順に減らす）
        const fine = dt < LOD_SWITCH; // 塊の無い（建物のまばらな）タイルは遠くでは何も出さない
        let n = 0;
        if (fine) {
          const frac = dt < LOD_FULL ? 1 : dt < LOD_HIDE ? Math.max(0.03, LOD_FULL / dt) * (1 - smooth(LOD_HIDE * 0.8, LOD_HIDE, dt) * 0.6) : 0;
          n = frac > 0 ? Math.max(Math.ceil(tl.total * frac), Math.min(tl.total, 16)) : 0;
        }
        if (tl.mesh) {
          tl.mesh.count = n;
          tl.mesh.visible = n > 0 && this.visible;
          if (tl.mesh.visible) drawn += n;
        }
        if (tl.blocks) {
          let nb = 0;
          if (!fine && dt < LOD_HIDE) {
            const f = dt < 40 ? 1 : Math.max(0.06, Math.pow(40 / dt, 1.2)) * (1 - smooth(LOD_HIDE * 0.8, LOD_HIDE, dt) * 0.6);
            nb = Math.max(Math.ceil(tl.blockTotal * f), Math.min(tl.blockTotal, 8));
          }
          tl.blocks.count = nb;
          tl.blocks.visible = nb > 0 && this.visible;
          if (tl.blocks.visible) drawn += nb;
        }
      }
    }
    this._runGenerator();
    this.stats.buildingsDrawn = drawn;
  }
}
