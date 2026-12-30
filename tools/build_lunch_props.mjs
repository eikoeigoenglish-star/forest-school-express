#!/usr/bin/env node
/**
 * tools/build_lunch_props.mjs — 【Lunch】昼食イベントの料理の GLB（サソリ・タランチュラ）を、受領の GLB から配信用に軽くする
 *   使い方：npm i --no-save @gltf-transform/core @gltf-transform/functions meshoptimizer sharp
 *           node tools/build_lunch_props.mjs <受領のサソリ.glb> <受領のタランチュラ.glb>
 *   受領の GLB は読むだけ（変更しない）。出力：media/models/props/fried_scorpion.glb・fried_tarantula.glb
 *   ・三角形を減らす（meshoptimizer。輪郭の誤差の上限つき）・色 512 px／法線 256 px・ORM は使わない（値で指定）
 *   ・揚げ物の濃い茶色：明暗と模様を残して茶色の階調へ置き換える
 */
import { NodeIO } from '@gltf-transform/core';
import { weld, simplify, prune, dedup } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';

const OUT = process.env.OUT ?? fileURLToPath(new URL('../media/models/props/', import.meta.url));
const JOBS = [
  { src: process.argv[2], out: 'fried_scorpion.glb', name: 'fried_scorpion', triangles: 4000, keep: 0.25, lift: [0.06, 1.0] },
  { src: process.argv[3], out: 'fried_tarantula.glb', name: 'fried_tarantula', triangles: 4000, keep: 0.35, lift: [0.2, 1.75] },
];
/** 明るさ（0..1）→ 揚げ物の茶色（sRGB） */
const RAMP = [[0, [30, 13, 6]], [0.3, [84, 40, 16]], [0.6, [142, 76, 30]], [1, [206, 134, 62]]];
function fried(l) {
  for (let i = 1; i < RAMP.length; i++) {
    const [a, ca] = RAMP[i - 1];
    const [b, cb] = RAMP[i];
    if (l <= b) return ca.map((v, k) => v + ((cb[k] - v) * (l - a)) / (b - a));
  }
  return RAMP.at(-1)[1];
}
await MeshoptSimplifier.ready;
const io = new NodeIO();
for (const j of JOBS) {
  const doc = await io.read(j.src);
  const root = doc.getRoot();
  const mat = root.listMaterials()[0];
  const prim = root.listMeshes()[0].listPrimitives()[0];
  const before = prim.getIndices().getCount() / 3;
  await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: j.triangles / before, error: 0.01 }));
  const { data, info } = await sharp(mat.getBaseColorTexture().getImage()).resize(512, 512).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += info.channels) {
    const l = Math.min(1, j.lift[0] + (j.lift[1] * (0.35 * data[i] + 0.5 * data[i + 1] + 0.15 * data[i + 2])) / 255);
    const c = fried(l);
    for (let k = 0; k < 3; k++) data[i + k] = Math.round(c[k] * (1 - j.keep) + data[i + k] * j.keep * [0.8, 0.55, 0.4][k]);
  }
  mat.getBaseColorTexture().setImage(await sharp(data, { raw: info }).jpeg({ quality: 86 }).toBuffer()).setMimeType('image/jpeg');
  mat.getNormalTexture().setImage(await sharp(mat.getNormalTexture().getImage()).resize(256, 256).jpeg({ quality: 88 }).toBuffer()).setMimeType('image/jpeg');
  mat.setMetallicRoughnessTexture(null).setMetallicFactor(0).setRoughnessFactor(0.5).setName(j.name);
  root.listMeshes()[0].setName(j.name);
  await doc.transform(prune(), dedup());
  const after = root.listMeshes()[0].listPrimitives()[0];
  const bin = await io.writeBinary(doc);
  await (await import('node:fs/promises')).writeFile(OUT + j.out, bin);
  console.log(j.out, 'triangles', before, '→', after.getIndices().getCount() / 3, 'vertices', after.getAttribute('POSITION').getCount(), 'bytes', bin.length);
}
