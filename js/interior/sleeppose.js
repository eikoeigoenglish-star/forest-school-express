/**
 * interior/sleeppose.js — 【SleepPose】睡眠中の寝姿（C・S・H・Y・A・Sy・M。列車・船で共通）
 * ---------------------------------------------------------------------------
 *   判定は SleepVisual.on（= schedule state の sleeping）と、定義の awake（A の 10:15 の会話）だけ。寝姿の定義は data/sleepposes.js。
 *   ・RoomCharacter が 1 つ持つ（部屋ごとの処理は無い）。sync(dt) を update から、release() を起床・歩き出しの前に呼ぶ
 *   ・寝る：idle の action を止める（mixer が骨を元の姿勢へ戻す）→ 元の姿勢を覚える → 骨を回す → 座面へ接地 → 閉じた目を書き直す
 *     結果は覚えておき、2 回目からは同じ値を代入するだけ（毎回「元の姿勢」から始めるので、回転や位置は累積しない）
 *   ・起きる：骨・位置・向き・ウェイト・Zzz の高さを元の値へ代入し、idle を再開する
 *   GLB は変更しない。three.js は import しない（THREE を受け取る）
 */
import { SLEEP_POSES } from './data/sleepposes.js';
import { smoothSkin } from './skinsmooth.js';
import { buildBlanket } from './sleepblanket.js';

const D = Math.PI / 180;
const SINK = 0.008;
const skinCache = new Map(); // 住人 → ならしたウェイト（列車・船で同じ GLB。計算は 1 回だけ）

/** ops を骨へ適用する。frameQ = モデル空間 → ワールドの回転。戻り値：見つからなかった骨 */
export function applyOps(THREE, root, ops, frameQ) {
  const bones = new Map();
  root.traverse((o) => {
    if (o.isBone) bones.set(o.name, o);
  });
  const V = () => new THREE.Vector3();
  const Q = () => new THREE.Quaternion();
  const missing = [];
  const get = (n) => {
    const b = bones.get(n);
    if (!b) missing.push(n);
    return b;
  };
  const spin = (b, dq) => { // dq：ワールド空間の回転
    const w = b.getWorldQuaternion(Q());
    const p = b.parent.getWorldQuaternion(Q());
    b.quaternion.copy(p.invert().multiply(dq.multiply(w)));
    b.updateMatrixWorld(true);
  };
  const inv = frameQ.clone().invert();
  const one = ([op, name, ...a], s) => {
    const nm = (n) => n.replace('*', s < 0 ? 'R' : 'L');
    const b = get(nm(name));
    if (!b) return;
    if (op === 'rot') {
      const [x, y, z] = a[0];
      const q = Q().setFromEuler(new THREE.Euler(x * D, s * y * D, s * z * D, 'YXZ'));
      spin(b, frameQ.clone().multiply(q).multiply(inv));
    } else if (op === 'aim') {
      const c = get(nm(a[0]));
      if (!c) return;
      const [x, y, z] = a[1];
      const cur = c.getWorldPosition(V()).sub(b.getWorldPosition(V())).normalize();
      spin(b, Q().setFromUnitVectors(cur, V().set(s * x, y, z).normalize().applyQuaternion(frameQ)));
    } else if (op === 'move') {
      const [x, y, z] = a[0];
      const w = b.getWorldPosition(V()).add(V().set(s * x, y, z).multiplyScalar(root.getWorldScale(V()).x).applyQuaternion(frameQ));
      b.position.copy(b.parent.worldToLocal(w));
      b.updateMatrixWorld(true);
    }
  };
  root.updateMatrixWorld(true);
  for (const op of ops) {
    one(op, 1);
    if (op.some((v) => typeof v === 'string' && v.includes('*'))) one(op, -1);
  }
  return missing;
}

/** スキニング後の頂点（inv の座標系）を順に渡す */
export function eachVertex(THREE, root, inv, fn) {
  root.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  root.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    const n = o.geometry.attributes.position.count;
    for (let i = 0; i < n; i++) fn(o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld).applyMatrix4(inv), o, i);
  });
}

/** 起きていても寝姿のままでいる会話の区間か（年末などの限定イベントの行は除く） */
export function keepsPoseAwake(def, state) {
  if (!state || state.sleeping || state.calendarOverride) return false;
  return (def.awake ?? []).some((a) => state.startMinutes === a.start && state.endMinutes === a.end && state.location === a.location);
}

export class SleepPose {
  /** 寝姿の無い住人（リンさん・D）は null */
  static create(THREE, char, vehicle) {
    const def = SLEEP_POSES[char.id];
    return def && char.anim?.idle && char._yawed ? new SleepPose(THREE, char, def, vehicle) : null;
  }

  constructor(THREE, char, def, vehicle) {
    this.THREE = THREE;
    this.char = char;
    this.def = def;
    this.place = def.place?.[vehicle] ?? [0, 0];
    this.on = false;
    this.applied = 0; // QA：寝姿にした回数
    this.t = 0;
    this._rest = null; // 元の姿勢 [[骨, 位置, 回転]]
    this._posed = null; // 寝姿（1 回目に計算して覚える）
  }

  /** いま寝姿でいるべきか：眠っている、または寝姿のまま話す区間（歩いている間は除く） */
  get wanted() {
    const c = this.char;
    return !c.anim.walking && (c.sleepVis.on || keepsPoseAwake(this.def, c.schedule));
  }

  /** RoomCharacter.update から毎フレーム（mixer.update の前） */
  sync(dt) {
    const want = this.wanted;
    if (want !== this.on) want ? this._apply() : this.release();
    if (!this.on || !this._posed.chest) return;
    // 寝息：胸の骨だけをわずかに拡縮（子の骨は打ち消す = 頭・腕は動かない）
    this.t += dt;
    this._breathe(1 + Math.sin(this.t * 1.7) * 0.012);
  }

  _breathe(k) {
    const [chest, ...kids] = this._posed.chest;
    chest[0].scale.copy(chest[1]).multiplyScalar(k);
    for (const [b, s] of kids) b.scale.copy(s).multiplyScalar(1 / k);
  }

  _apply() {
    const { char } = this;
    const yawed = char._yawed;
    char.anim.idle.stop(); // 動かしたままだと idle が骨を書き戻す。止めると mixer が骨を元の姿勢へ戻す
    if (!this._posed) this._compute();
    const P = this._posed;
    this._saved = { restOffset: char.anim.restOffset, pos: yawed.position.clone(), quat: yawed.quaternion.clone(), zzz: [char.sleepVis.height, char.sleepVis.anchorX, char.sleepVis.anchorZ] };
    this._skin(true);
    for (const [b, p, q] of P.bones) {
      b.position.copy(p);
      b.quaternion.copy(q);
    }
    yawed.position.copy(P.pos);
    yawed.quaternion.copy(P.quat);
    char.anim.restOffset = P.pos; // 歩ける住人は update が毎フレーム restOffset の位置へ置く
    char.sleepVis.setHeight(...P.zzz);
    if (P.blanket) P.blanket.visible = true;
    char.sleepVis.afterMixer(); // idle を止めると目の morph も元へ戻る（A）→ 閉じた目を書き直す
    this.on = true;
    this.t = 0;
    this.applied++;
  }

  /** 寝姿をやめて通常の姿勢へ（起床・歩き出し・歩きの計測の前）。寝姿でなければ何もしない */
  release() {
    if (!this.on) return;
    const { char, _saved: S, _posed: P } = this;
    const yawed = char._yawed;
    if (P.chest) this._breathe(1);
    this._skin(false);
    for (const [b, p, q] of this._rest) {
      b.position.copy(p);
      b.quaternion.copy(q);
    }
    yawed.position.copy(S.pos);
    yawed.quaternion.copy(S.quat);
    char.anim.restOffset = S.restOffset;
    char.sleepVis.setHeight(...S.zzz);
    if (P.blanket) P.blanket.visible = false;
    this.on = false;
    if (!char.anim.walking) char.anim.idle.reset().setEffectiveWeight(1).play();
  }

  /** モデルを差し替えるとき：毛布を外すだけ（骨は古いモデルごと捨てられる） */
  discard() {
    const b = this._posed?.blanket;
    if (b) {
      b.removeFromParent();
      b.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose();
      });
    }
    this.on = false;
  }

  /** 1 回目だけ：骨を回し、スキニング後の形を測って座面へ接地させ、結果を覚える（終わったら元の姿勢へ戻す） */
  _compute() {
    const { THREE, char, def } = this;
    const { root } = char.anim;
    const yawed = char._yawed;
    const q0 = yawed.quaternion.clone();
    const p0 = yawed.position.clone();
    const list = [];
    root.traverse((o) => {
      if (o.isBone) list.push(o);
    });
    const snap = () => list.map((b) => [b, b.position.clone(), b.quaternion.clone()]);
    this._rest = snap();
    this._skins = def.smooth ? this._smoothed(root) : [];
    this._skin(true);
    char.group.updateMatrixWorld(true);
    const inv = char.group.matrixWorld.clone().invert();
    const missing = applyOps(THREE, root, def.ops, yawed.getWorldQuaternion(new THREE.Quaternion()));
    if (missing.length) console.warn(`[residents] SleepPose: ${char.id} の骨が見つかりません`, missing);
    const [ox, oy, oz] = def.orient ?? [0, 0, 0];
    yawed.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(ox * D, oy * D, oz * D, 'YXZ')));
    yawed.position.set(0, 0, 0);
    char.group.updateMatrixWorld(true);
    const box = new THREE.Box3();
    const pts = [];
    eachVertex(THREE, root, inv, (v, o, i) => {
      box.expandByPoint(v);
      if (def.blanket && i % 3 === 0) pts.push(v.clone());
    });
    const c = box.getCenter(new THREE.Vector3());
    const sink = def.sink ?? SINK;
    const [left, ahead] = this.place;
    const pos = new THREE.Vector3(-c.x - left, -box.min.y - sink, -c.z - ahead);
    let head = null;
    root.traverse((o) => {
      if (!head && o.isBone && /^head$/i.test(o.name)) head = o;
    });
    const h = head.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv).add(pos);
    const chest = list.find((b) => /^chest$/i.test(b.name)) ?? null;
    let blanket = null;
    if (def.blanket) {
      for (const p of pts) p.add(pos);
      blanket = buildBlanket(THREE, pts, { ...def.blanket, front: def.blanket.front + ahead });
      blanket.visible = false;
      char.group.add(blanket);
    }
    this._posed = {
      bones: snap(), pos, quat: yawed.quaternion.clone(), blanket,
      zzz: [box.max.y + pos.y, h.x, h.z],
      size: box.getSize(new THREE.Vector3()),
      chest: chest && [chest, ...chest.children.filter((b) => b.isBone)].map((b) => [b, b.scale.clone()]), // 寝息（元の大きさも覚える）
    };
    // 元へ（_apply がこの後あらためて代入する）
    this._skin(false);
    for (const [b, p, q] of this._rest) {
      b.position.copy(p);
      b.quaternion.copy(q);
    }
    yawed.position.copy(p0);
    yawed.quaternion.copy(q0);
  }

  /** ならしたウェイトの属性（C の体の mesh だけ） */
  _smoothed(root) {
    const { THREE, char } = this;
    const out = [];
    root.traverse((o) => {
      if (!o.isSkinnedMesh || o.geometry.attributes.position.count < 20000) return;
      const a = o.geometry.attributes;
      const flat = (at, n) => {
        const r = new Float32Array(at.count * n);
        for (let i = 0; i < at.count; i++) for (let k = 0; k < n; k++) r[i * n + k] = at.getComponent(i, k);
        return r;
      };
      let s = skinCache.get(char.id);
      if (s?.skinIndex.length !== a.position.count * 4) {
        s = smoothSkin({ position: flat(a.position, 3), skinIndex: flat(a.skinIndex, 4), skinWeight: flat(a.skinWeight, 4), index: o.geometry.index.array, bones: o.skeleton.bones.length });
        skinCache.set(char.id, s);
      }
      out.push({ geo: o.geometry, rest: [a.skinIndex, a.skinWeight], sleep: [new THREE.BufferAttribute(s.skinIndex, 4), new THREE.BufferAttribute(s.skinWeight, 4)] });
    });
    return out;
  }

  _skin(sleep) {
    for (const s of this._skins ?? []) {
      const [i, w] = sleep ? s.sleep : s.rest;
      s.geo.setAttribute('skinIndex', i);
      s.geo.setAttribute('skinWeight', w);
    }
  }
}
