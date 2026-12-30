/**
 * interior/propmodels.js — 【GLBProps】小物の GLB（バナナ・ドングリ・サウナハット・ニンジン）の読み込みと共有
 * ---------------------------------------------------------------------------
 * ・GLB は media/models/props/ に受領のまま保存（加工しない）。URL ごとに 1 回だけ読み込み、列車・船・私物・食事で
 *   ジオメトリとマテリアルを共有する（3 本のバナナ・ニンジンも同じジオメトリ・マテリアルの Mesh を 3 つ）。
 * ・テクスチャ（受領は 1024〜2048 px）は読み込み時に PROP_TEXTURE_MAX px に縮める（characters.js の capTextures と同じ方法。
 *   ファイルはそのまま）。小物は画面上で数十 px なので見た目は変わらず、GPU メモリを 1/16 に抑える（スマートフォンの負荷）。
 * ・ノードの位置（GLB の translation）はジオメトリへ焼き込む（原点 = モデルの中心の床・+Y が上）。
 * ・読み込みに失敗しても例外を外へ出さない（null を返す。呼び出し側は手作りの形に戻す）。
 * ・three.js と GLTFLoader を import するので、three.js を使わない Node のテストからは import しない（呼び出し側が動的 import）。
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { asset } from '../config.js';

/** 受領の GLB（バイト列のまま）。出典・ライセンスは GLB の extras（受領時の記録は報告書の GLB アセット仕様一覧） */
export const PROP_MODELS = Object.freeze({
  banana: 'media/models/props/banana.glb', // CC0-1.0・grab3d.com（Cozy Home Kit）
  acorn: 'media/models/props/acorn.glb', // CC0-1.0・grab3d.com（Cozy Nature Kit）。実 4 個と殻斗 1 個のセット
  carrot: 'media/models/props/carrot.glb', // CC0-1.0・grab3d.com（Cozy Fruit & Vegetables Kit）
  friedScorpion: 'media/models/props/fried_scorpion.glb', // 【Lunch】受領の GLB から tools/build_lunch_props.mjs で軽くした配信用（出典・ライセンスは素材対応一覧）
  friedTarantula: 'media/models/props/fried_tarantula.glb', // 【Lunch】同上
  saunaHat: 'media/models/props/sauna_hat.glb', // 受領名 B489_01_sauna_hat.glb（GLB に出典・ライセンスの記載なし）
});

export const PROP_TEXTURE_MAX = 512;

const cache = new Map(); // key → Promise<{ geometry, material, triangles } | null>
const status = new Map(); // key → 'loading' | 'ready' | 'failed'
let loader = null;

async function capTextures(material, max) {
  if (typeof createImageBitmap !== 'function') return;
  const byImage = new Map();
  for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) {
    const t = material?.[k];
    const img = t?.image;
    if (!img || Math.max(img.width ?? 0, img.height ?? 0) <= max) continue;
    if (!byImage.has(img)) byImage.set(img, []);
    byImage.get(img).push(t); // metalness と roughness は同じ画像を共有する
  }
  await Promise.all(
    [...byImage].map(async ([img, texs]) => {
      const k = max / Math.max(img.width, img.height);
      try {
        const bmp = await createImageBitmap(img, { resizeWidth: Math.round(img.width * k), resizeHeight: Math.round(img.height * k), resizeQuality: 'high', imageOrientation: 'none' });
        for (const t of texs) {
          t.image = bmp;
          t.needsUpdate = true;
        }
        img.close?.();
      } catch {
        /* 縮められない環境ではそのまま */
      }
    }),
  );
}

/**
 * 小物の GLB を読む（同じ key は 1 回だけ）。戻り値：{ geometry, material, triangles } または null（読めない）
 * @param {keyof typeof PROP_MODELS} key
 */
export function loadPropModel(key) {
  if (cache.has(key)) return cache.get(key);
  const url = PROP_MODELS[key];
  status.set(key, 'loading');
  const p = (async () => {
    if (!url) throw new Error(`unknown prop ${key}`);
    loader ??= new GLTFLoader();
    const gltf = await loader.loadAsync(asset(url));
    gltf.scene.updateMatrixWorld(true);
    let mesh = null;
    gltf.scene.traverse((o) => {
      if (o.isMesh && !mesh) mesh = o;
    });
    if (!mesh) throw new Error(`no mesh in ${url}`);
    const geometry = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld); // ノードの位置を焼き込む
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    geometry.name = `prop:${key}`;
    const material = mesh.material;
    material.name ||= `prop:${key}`;
    await capTextures(material, PROP_TEXTURE_MAX);
    mesh.geometry.dispose();
    const triangles = (geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3;
    status.set(key, 'ready');
    return { key, geometry, material, triangles };
  })().catch((e) => {
    status.set(key, 'failed');
    console.warn(`[props] ${key} の GLB を読み込めませんでした（手作りの形で表示します）`, e);
    return null;
  });
  cache.set(key, p);
  return p;
}

/** 共有ジオメトリ・マテリアルの Mesh（当たり判定・raycast なし） */
export function propMesh(model) {
  const m = new THREE.Mesh(model.geometry, model.material);
  m.name = model.geometry.name;
  m.raycast = () => {};
  m.castShadow = m.receiveShadow = false;
  m.userData.decorative = true;
  m.userData.sharedProp = true; // dispose しない（共有）
  return m;
}

/**
 * 並べ方（pieces）どおりに同じモデルを並べた Group
 *   pieces：[{ p: [x, y, z], r: [rx, ry, rz] }]（モデルの座標・m）。scale は全体の倍率
 */
export function arrangeProp(model, { scale = 1, yaw = 0, pieces = [{}] } = {}) {
  const g = new THREE.Group();
  g.name = `prop:${model.key}:x${pieces.length}`;
  g.rotation.y = yaw;
  g.scale.setScalar(scale);
  for (const pc of pieces) {
    const m = propMesh(model);
    if (pc.p) m.position.set(...pc.p);
    if (pc.r) m.rotation.set(...pc.r);
    g.add(m);
  }
  return g;
}

/** QA 用：読み込みの状態 */
export function propModelStatus() {
  return Object.fromEntries([...status]);
}
