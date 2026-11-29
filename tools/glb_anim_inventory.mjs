// 【Phase 4B】resident GLB の AnimationClip 棚卸し（three.js 不要。GLB の JSON / BIN を直接読む）
// usage: node tools/glb_anim_inventory.mjs <glb...>  → JSON（stdout）
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';

const COMP = { 5120: [Int8Array, 127], 5121: [Uint8Array, 255], 5122: [Int16Array, 32767], 5123: [Uint16Array, 65535], 5125: [Uint32Array, 0], 5126: [Float32Array, 0] };
const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

export function parseGlb(path) {
  const buf = readFileSync(path);
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('not glb');
  let off = 12, json = null, bin = null;
  while (off < buf.length) {
    const len = buf.readUInt32LE(off), type = buf.readUInt32LE(off + 4);
    const chunk = buf.subarray(off + 8, off + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(chunk.toString('utf8'));
    else if (type === 0x004e4942) bin = chunk;
    off += 8 + len;
  }
  return { json, bin };
}

function readAccessor(g, i) {
  const a = g.json.accessors[i];
  const bv = g.json.bufferViews[a.bufferView];
  const [T, norm] = COMP[a.componentType];
  const n = NC[a.type];
  const stride = bv.byteStride || T.BYTES_PER_ELEMENT * n;
  const base = (bv.byteOffset || 0) + (a.byteOffset || 0);
  const out = new Float32Array(a.count * n);
  const dv = new DataView(g.bin.buffer, g.bin.byteOffset, g.bin.byteLength);
  for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) {
    const o = base + k * stride + c * T.BYTES_PER_ELEMENT;
    let v;
    switch (a.componentType) {
      case 5126: v = dv.getFloat32(o, true); break;
      case 5123: v = dv.getUint16(o, true); break;
      case 5122: v = dv.getInt16(o, true); break;
      case 5121: v = dv.getUint8(o); break;
      case 5120: v = dv.getInt8(o); break;
      default: v = dv.getUint32(o, true);
    }
    out[k * n + c] = a.normalized && norm ? Math.max(v / norm, -1) : v;
  }
  return { data: out, n, count: a.count, min: a.min, max: a.max };
}

export function inventory(path) {
  const g = parseGlb(path);
  const J = g.json;
  const nodes = J.nodes ?? [];
  const parent = new Array(nodes.length).fill(-1);
  nodes.forEach((nd, i) => (nd.children ?? []).forEach((c) => (parent[c] = i)));
  const name = (i) => nodes[i]?.name ?? `node${i}`;
  const skins = (J.skins ?? []).map((s) => {
    const set = new Set(s.joints);
    // skeleton の根：親が joint でない joint
    const roots = s.joints.filter((j) => !set.has(parent[j]));
    return { joints: s.joints.length, roots: roots.map(name), jointSet: set };
  });
  const jointsAll = new Set(skins.flatMap((s) => [...s.jointSet]));
  // 「体の根」= skeleton の根とその子のうち、最初に translation channel を持つ骨（hips / pelvis / root など）
  const depth = (i) => { let d = 0; while (parent[i] >= 0) { i = parent[i]; d++; } return d; };
  const clips = (J.animations ?? []).map((an) => {
    let t0 = Infinity, t1 = -Infinity;
    const paths = { translation: 0, rotation: 0, scale: 0, weights: 0 };
    const loopErr = { rotation: 0, translation: 0 };
    const trans = [];
    for (const ch of an.channels) {
      const s = an.samplers[ch.sampler];
      const inp = readAccessor(g, s.input);
      t0 = Math.min(t0, inp.min?.[0] ?? inp.data[0]);
      t1 = Math.max(t1, inp.max?.[0] ?? inp.data[inp.count - 1]);
      paths[ch.target.path] = (paths[ch.target.path] ?? 0) + 1;
      if (ch.target.path === 'weights' || ch.target.node == null) continue;
      const out = readAccessor(g, s.output);
      const n = out.n;
      const cubic = s.interpolation === 'CUBICSPLINE';
      const val = (k) => { const o = (cubic ? k * 3 + 1 : k) * n; return Array.from(out.data.subarray(o, o + n)); };
      const first = val(0), last = val(inp.count - 1);
      if (ch.target.path === 'rotation') {
        const dot = Math.abs(first.reduce((a, v, i) => a + v * last[i], 0));
        loopErr.rotation = Math.max(loopErr.rotation, 2 * Math.acos(Math.min(1, dot)) * 180 / Math.PI);
      }
      if (ch.target.path === 'translation') {
        const d = Math.hypot(...first.map((v, i) => v - last[i]));
        let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
        for (let k = 0; k < inp.count; k++) { const v = val(k); for (let c = 0; c < 3; c++) { mn[c] = Math.min(mn[c], v[c]); mx[c] = Math.max(mx[c], v[c]); } }
        trans.push({ node: name(ch.target.node), nodeIndex: ch.target.node, depth: depth(ch.target.node), isJoint: jointsAll.has(ch.target.node), net: +d.toFixed(5), range: mx.map((v, c) => +(v - mn[c]).toFixed(5)), keys: inp.count });
        loopErr.translation = Math.max(loopErr.translation, d);
      }
    }
    trans.sort((a, b) => a.depth - b.depth);
    // root motion：最上位（skeleton の根 / その親）の translation の正味の移動量・水平の振れ幅
    const top = trans.filter((t) => t.depth <= (trans[0]?.depth ?? 0) + 1);
    const rootNet = top.reduce((m, t) => Math.max(m, t.net), 0);
    const rootHoriz = top.reduce((m, t) => Math.max(m, Math.max(t.range[0], t.range[2])), 0);
    return {
      name: an.name ?? '(unnamed)', duration: +(t1 - Math.max(0, t0)).toFixed(4), channels: an.channels.length, paths,
      loopEndMismatchDeg: +loopErr.rotation.toFixed(2), loopEndMismatchTrans: +loopErr.translation.toFixed(5),
      rootTranslation: top.map((t) => ({ node: t.node, net: t.net, range: t.range })),
      rootNet: +rootNet.toFixed(5), rootHorizRange: +rootHoriz.toFixed(5), translatedNodes: trans.length,
    };
  });
  return {
    file: basename(path), bytes: readFileSync(path).length, generator: J.asset?.generator ?? null,
    meshes: (J.meshes ?? []).length, nodes: nodes.length, skins: skins.map(({ joints, roots }) => ({ joints, roots })),
    bones: jointsAll.size, morphTargets: (J.meshes ?? []).reduce((a, m) => a + Math.max(0, ...m.primitives.map((p) => p.targets?.length ?? 0)), 0),
    clips,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const out = process.argv.slice(2).map((p) => { try { return inventory(p); } catch (e) { return { file: basename(p), error: String(e) }; } });
  console.log(JSON.stringify(out, null, 1));
}

/**
 * 【Phase 4B】棚卸しから idle / walk / root motion を判定する（名前を推測で決めず、GLB の実際の clip 名と中身で判定）
 *   idle（runtime）… characters.js の _seatAnimal と同じ選び方：def.clips ?? ['SitIdle', 'Sit', 'Idle', 'idle'] の最初にある clip（無ければ先頭）
 *   walk          … 名前に walk を含み、ループできる（最初と最後の姿勢の差 < 1°・< 1 cm）、その場で足踏みする
 *                   （骨格の根・腰の正味の移動 < 1 cm・水平の振れ < 5 cm = root motion なし）clip
 */
export const IDLE_PICK = ['SitIdle', 'Sit', 'Idle', 'idle'];
export function classify(inv, idlePick = IDLE_PICK) {
  const names = inv.clips.map((c) => c.name);
  const idle = inv.clips.length ? idlePick.find((n) => names.includes(n)) ?? names[0] : null;
  const walkCands = inv.clips.filter((c) => /walk/i.test(c.name));
  const usable = walkCands.filter((c) => c.duration > 0.2 && c.loopEndMismatchDeg < 1 && c.loopEndMismatchTrans < 0.01 && c.rootNet < 0.01 && c.rootHorizRange < 0.05);
  const walk = usable[0] ?? null;
  const rm = (c) => (!c ? null : c.rootTranslation.length === 0 ? 'none（根・腰に translation なし）' : c.rootNet < 0.01 && c.rootHorizRange < 0.05 ? `in-place（腰の揺れ ${(c.rootHorizRange * 100).toFixed(1)} cm・正味 0）` : `root motion あり（正味 ${(c.rootNet * 100).toFixed(1)} cm）`);
  return {
    clips: names,
    idle,
    walk: walk?.name ?? null,
    walkDuration: walk?.duration ?? null,
    walkRootMotion: rm(walk),
    walkRejected: walkCands.filter((c) => c !== walk).map((c) => c.name),
    reason: walk ? null : walkCands.length ? 'walk clip rejected (not loopable / root motion)' : inv.clips.length ? 'no walk clip in GLB' : 'no AnimationClip in GLB',
  };
}
