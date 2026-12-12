/**
 * interior/sleepvisual.js — 【Phase 4E】sleeping の見た目（目を閉じる・頭上の Zzz）
 * ---------------------------------------------------------------------------
 * 判定：schedule state の sleeping === true のとき（resident 本人の状態）。
 *   Room Lock（room.locked）・visual timeMode（?timeMode=day など）は使わない。
 *   Room が OPEN でも、その住人が sleeping なら目を閉じ、Zzz を出す。
 *
 * 目を閉じる方法：GLB にある既存の blink morph target（'blink' / 'Blink'）を weight 1 で保持する。
 *   - 9 人とも GLB に blink の morph がある（REPORT_PHASE4E_SLEEP_POLISH.md §5）。新しい GLB は作らない。
 *   - blink clip を再生して「たまたま閉じている」状態にはしない。mixer.update の後に毎フレーム weight を書く
 *     （idle clip が blink の weight を動かす住人 = A・D でも、閉じたまま）。
 *   - 片目の morph（blink_L / Blink_R / blinkLeft …）は 0 にする（両目の blink と重ねて閉じすぎない）。
 *   - 起きたら、読み込み時（mixer の初回 update 後）の weight へ戻し、通常の blink を再開する。
 *
 * Zzz：Sprite（camera-facing）。texture は CanvasTexture を初回に 1 回だけ作り、material も全員で 1 つを共有する。
 *   住人の Group（placement root）の子にするので、位置（歩行を含む）・culling（Group.visible）にそのまま従う。
 *   collider・interaction target・raycast の対象にしない（decorative）。
 *
 * このファイルは three.js を import しない（node の unit test から使えるように。Sprite を作る関数だけ THREE を受け取る）。
 */

/** Zzz の見た目（world 単位 m） */
export const ZZZ_STYLE = Object.freeze({
  width: 0.22, // Sprite の幅（遠目でも読めて、住人より小さい）
  aspect: 0.68, // 高さ / 幅（canvas 256 × 174）
  gap: 0.07, // 頭のてっぺん → Zzz の下端
  maxHeadOffset: 0.45, // 頭の水平位置の上限（体の中心から）
  centerX: 0.18, // Sprite の基準点（0〜1）。0.5 より小さいと、画面上で少し右へずれる（頭の真上を少し外す）
  opacity: 0.8, // 少し半透明
  bob: 0.012, // 上下のゆれ [m]
  bobSpeed: 1.3, // [rad/s]
  breathe: 0.035, // 大きさのゆれ（±3.5 %）
  breatheSpeed: 0.9,
  pulse: 0.1, // 不透明度のゆれ（±0.1。全員で 1 つの material を共有するので、全員同じ位相）
  pulseSpeed: 0.8,
});

/** 住人ごとの「頭のてっぺん」の高さ [m]（Group の原点 = 足元・座面から）。def.sleepIndicatorHeight があればそれを使う */
export function sleepIndicatorHeight(def = {}, posedHeight = null) {
  if (Number.isFinite(def.sleepIndicatorHeight)) return def.sleepIndicatorHeight;
  if (Number.isFinite(posedHeight)) return posedHeight; // 伏せた D（quadpose で測った高さ）
  return def.height ?? 0.5;
}

/** schedule state → sleeping か（Room Lock とは独立。state が無ければ false） */
export function isScheduleSleeping(state) {
  return state?.sleeping === true;
}

const MAIN_BLINK = /^blink$/i;
const SIDE_BLINK = /^blink[_.\s-]?(l|r|left|right)$/i;

/**
 * GLB の中の blink morph target を探す（mesh ごと）。
 *   戻り値：[{ mesh, main, sides: [index...], rest: number[] }]
 *   rest … いまの weight（読み込み後、mixer の初回 update の後に呼ぶ = 起きているときの通常の顔）
 */
export function findEyeMorphs(root) {
  const out = [];
  const visit = (o) => {
    const dict = o.morphTargetDictionary;
    const inf = o.morphTargetInfluences;
    if (dict && inf) {
      let main = -1;
      const sides = [];
      for (const [name, idx] of Object.entries(dict)) {
        if (MAIN_BLINK.test(name)) main = idx;
        else if (SIDE_BLINK.test(name)) sides.push(idx);
      }
      if (main >= 0) out.push({ mesh: o, main, sides, rest: Array.from(inf) });
    }
    for (const ch of o.children ?? []) visit(ch);
  };
  if (root) visit(root);
  return out;
}

/** 閉じた目を書く（mixer.update の後に呼ぶ） */
export function writeClosedEyes(morphs) {
  for (const m of morphs) {
    const inf = m.mesh.morphTargetInfluences;
    inf[m.main] = 1;
    for (const k of m.sides) inf[k] = 0;
  }
}

/** 起きているときの顔へ戻す（blink の weight だけ。ほかの表情は mixer に任せる） */
export function writeRestEyes(morphs) {
  for (const m of morphs) {
    const inf = m.mesh.morphTargetInfluences;
    inf[m.main] = m.rest[m.main] ?? 0;
    for (const k of m.sides) inf[k] = m.rest[k] ?? 0;
  }
}

/** 目が閉じているか（QA・test：両目の blink の weight が 1） */
export function eyesClosed(morphs) {
  return morphs.length > 0 && morphs.every((m) => m.mesh.morphTargetInfluences[m.main] >= 0.999);
}

/* ---------------------------------------------------------------------- */
/* Zzz の Sprite（texture・material は全員で共有。初回に 1 回だけ作る）      */
/* ---------------------------------------------------------------------- */
const shared = { texture: null, material: null, textureBuilds: 0 };

/** QA・test：共有 texture を作った回数（毎フレーム作り直していないことの確認） */
export function zzzTextureBuildCount() {
  return shared.textureBuilds;
}

function drawZzz() {
  if (typeof document === 'undefined') return null; // node（unit test）では texture なし
  const W = 256;
  const H = Math.round(W * ZZZ_STYLE.aspect);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  if (!g) return null;
  g.clearRect(0, 0, W, H);
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.lineJoin = 'round';
  // 左下の大きな Z → 右上の小さな z（背景なし。読みやすさのため、ごく薄い縁取りと影だけ）
  const letters = [
    { t: 'Z', x: 14, y: H - 16, s: 92 },
    { t: 'z', x: 104, y: H - 62, s: 68 },
    { t: 'z', x: 172, y: H - 104, s: 50 },
  ];
  for (const L of letters) {
    g.font = `800 ${L.s}px "Hiragino Maru Gothic ProN", "Arial Rounded MT Bold", "Nunito", system-ui, sans-serif`;
    g.shadowColor = 'rgba(18, 28, 48, 0.35)';
    g.shadowBlur = 6;
    g.lineWidth = 7;
    g.strokeStyle = 'rgba(40, 56, 92, 0.32)';
    g.strokeText(L.t, L.x, L.y);
    g.shadowBlur = 0;
    g.fillStyle = '#f3f6ff';
    g.fillText(L.t, L.x, L.y);
  }
  return c;
}

function sharedMaterial(THREE) {
  if (shared.material) return shared.material;
  const canvas = drawZzz();
  if (canvas) {
    shared.texture = new THREE.CanvasTexture(canvas);
    shared.texture.colorSpace = THREE.SRGBColorSpace;
    shared.texture.generateMipmaps = true;
    shared.texture.minFilter = THREE.LinearMipmapLinearFilter;
    shared.texture.anisotropy = 4;
    shared.textureBuilds++;
  }
  shared.material = new THREE.SpriteMaterial({
    map: shared.texture,
    transparent: true,
    opacity: ZZZ_STYLE.opacity,
    depthWrite: false,
    fog: false,
    toneMapped: false, // 室内の露出・時間帯で灰色に沈まない（白〜淡い色のまま）
  });
  shared.material.name = 'sleep-zzz';
  return shared.material;
}

/** 住人 1 人分の Zzz（Sprite のインスタンス。texture・material は共有） */
export function createZzzSprite(THREE) {
  const s = new THREE.Sprite(sharedMaterial(THREE));
  s.name = 'sleep-zzz';
  s.center.set(ZZZ_STYLE.centerX, 0); // 下端を頭の上に。少し右へ
  s.scale.set(ZZZ_STYLE.width, ZZZ_STYLE.width * ZZZ_STYLE.aspect, 1);
  s.renderOrder = 6;
  s.visible = false;
  s.raycast = () => {}; // decorative：raycast・click の対象にしない
  s.userData.decorative = true;
  return s;
}

/* ---------------------------------------------------------------------- */
/* 住人 1 人分の sleeping 表示                                              */
/* ---------------------------------------------------------------------- */
/**
 * SleepVisual：RoomCharacter が 1 つ持つ。
 *   setSleeping(on) … schedule state が変わったとき（ResidentPlacer.sync → RoomCharacter.schedule）。即座に目・Zzz を切り替える
 *   bindModel(morphs, { blink, onWake }) … GLB を読み込んだ後（morph の rest を覚えてから）
 *   afterMixer() … 毎フレーム mixer.update の直後（sleeping なら閉じた目を書き直す）
 *   update(dt) … 毎フレーム（Zzz の上下・大きさのゆれ。visible な住人だけ呼ばれる）
 * indicator … Zzz（Sprite）。null 可（unit test）
 */
export class SleepVisual {
  constructor(indicator = null, height = 0.5) {
    this.on = false;
    this.indicator = indicator;
    this.morphs = [];
    this.blink = null; // 既存の blink action（あれば sleeping 中は止める）
    this.phase = Math.random() * Math.PI * 2;
    this.t = 0;
    this.changes = 0; // QA：切り替えた回数
    this.setHeight(height);
  }

  /** h：頭のてっぺん（Group の原点から）。x, z：頭の水平位置（Group のローカル。体の中心から 0.45 m 以内に制限） */
  setHeight(h, x = 0, z = 0) {
    const r = Math.hypot(x, z);
    const k = r > ZZZ_STYLE.maxHeadOffset ? ZZZ_STYLE.maxHeadOffset / r : 1;
    this.height = h;
    this.baseY = h + ZZZ_STYLE.gap;
    this.anchorX = Number.isFinite(x) ? x * k : 0;
    this.anchorZ = Number.isFinite(z) ? z * k : 0;
    if (this.indicator) this.indicator.position.set(this.anchorX, this.baseY, this.anchorZ);
  }

  bindModel(morphs, { blink = null } = {}) {
    this.morphs = morphs ?? [];
    this.blink = blink;
    this._applyEyes();
  }

  setSleeping(on) {
    on = !!on;
    if (on === this.on) return false;
    this.on = on;
    this.changes++;
    if (on && this.blink?.isRunning?.()) this.blink.stop(); // 途中の瞬きを止める（閉じた状態を優先）
    this._applyEyes();
    if (this.indicator) {
      this.indicator.visible = on;
      if (on) this._animate(); // 位置・大きさを、表示した最初のフレームから決める
    }
    return true;
  }

  /** blink を鳴らしてよいか（sleeping 中は鳴らさない） */
  get blinkAllowed() {
    return !this.on;
  }

  get eyesClosed() {
    return eyesClosed(this.morphs);
  }

  _applyEyes() {
    if (!this.morphs.length) return;
    if (this.on) writeClosedEyes(this.morphs);
    else writeRestEyes(this.morphs);
  }

  /** 毎フレーム：mixer.update の直後。clip が blink の weight を書いても、sleeping 中は閉じたまま */
  afterMixer() {
    if (this.on && this.morphs.length) writeClosedEyes(this.morphs);
  }

  update(dt) {
    if (!this.on || !this.indicator) return;
    this.t += dt;
    this._animate();
  }

  _animate() {
    const S = ZZZ_STYLE;
    const t = this.t + this.phase;
    const ind = this.indicator;
    ind.position.y = this.baseY + Math.sin(t * S.bobSpeed) * S.bob;
    const k = 1 + Math.sin(t * S.breatheSpeed) * S.breathe;
    ind.scale.set(S.width * k, S.width * S.aspect * k, 1);
    // 不透明度は共有 material（全員同じ値・同じ位相）。時計は共有（どの住人が書いても同じ値）
    const m = ind.material;
    if (m) {
      const now = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
      m.opacity = S.opacity + Math.sin(now * S.pulseSpeed) * S.pulse;
    }
  }
}
