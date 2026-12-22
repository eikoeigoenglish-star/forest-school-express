/**
 * 【Perf2】車内（列車・船・Room 1）だけ、対数の深度（logarithmicDepthBuffer）を使わずに描く。
 *
 * MAP は地表 10 m 〜 地平線 数千 km を 1 つのカメラで扱うため、レンダラーを logarithmicDepthBuffer で作っている。
 * この方式では、すべてのシェーダーが画素ごとに深度を書き換える（gl_FragDepth）。
 * すると GPU は「手前の物に隠れて見えない画素の計算を省く」仕組み（early-Z・Apple GPU の HSR）を使えなくなる。
 * その結果、車内では壁や床に隠れた車窓の景色（空・地面・雲・街）まで画面全体を計算していた（PC のファン・スマートフォンの発熱）。
 *
 * three.js の設定はレンダラー全体で 1 つなので、車内のシーンにある素材（マテリアル）だけ、
 * シェーダーを組み立てるときに USE_LOGARITHMIC_DEPTH_BUFFER を取り消す（#undef）。
 * 車内の物はすべて同じ方式（通常の深度）になるので、前後関係は正しく比べられる。
 * MAP の素材には触れない（同じ素材が車内に入っていないことはブラウザ QA で確認）。
 *
 * 使い方：車内の render() の直前に linearDepthScene(scene)。
 * 新しく足された素材（住人の読み込み・料理・私物など）も、初めて描く前にここで印を付ける。
 */
const UNDEF = '#undef USE_LOGARITHMIC_DEPTH_BUFFER\n';
const KEY = '|fse-linear-depth';
const done = new WeakSet();

/** 1 つの素材に印を付ける（何度呼んでも 1 回だけ） */
export function useLinearDepth(material) {
  if (!material || done.has(material)) return false;
  done.add(material);
  if (material.isRawShaderMaterial) return false; // 自前の GLSL（three.js の define を受けない）
  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;
  material.onBeforeCompile = function (shader, renderer) {
    prevCompile.call(this, shader, renderer);
    shader.vertexShader = UNDEF + shader.vertexShader;
    shader.fragmentShader = UNDEF + shader.fragmentShader;
  };
  material.customProgramCacheKey = function () {
    return prevKey.call(this) + KEY;
  };
  material.userData.linearDepth = true;
  material.needsUpdate = true;
  return true;
}

/** シーンの中の素材に印を付ける（毎フレーム呼んでよい。済みの素材は WeakSet で飛ばす） */
export function linearDepthScene(scene) {
  let n = 0;
  scene.traverse((o) => {
    const m = o.material;
    if (!m) return;
    if (Array.isArray(m)) {
      for (const x of m) if (useLinearDepth(x)) n++;
    } else if (useLinearDepth(m)) n++;
  });
  return n;
}

export const LINEAR_DEPTH_KEY = KEY;
