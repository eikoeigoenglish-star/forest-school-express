/**
 * interior/characters.js — 【v12】車内の住人（Room 1：リンさん / Room 2：4 匹 / Room 3：将来の 4 匹）
 * ---------------------------------------------------------------------------
 * ★ 差し替え箇所はこのファイルの ROOM_CHARACTERS だけ（部屋 id → キャラクター id → 定義）
 *     model    … GLB のパス（サイトルートから）。null なら仮置き（カプセル + 名札）
 *     enabled  … false ならまだ乗っていない（Room 3 の 4 匹）。true にして model を入れれば座る
 *     kind     … 'animal'（SitIdle などのクリップで座る） / 'human'（骨を回して座らせる。リンさん）
 *     height   … animal：座った姿勢での高さ [m]。human：使わない（モデルの実寸）
 *     seat     … seatAt(部屋, 'L'|'R', 'window'|'center'|'aisle') で座席の位置と向き
 *     lines    … 【Phase 4A】使わない（会話は schedule のいまの state.dialogue。RoomCharacter.lines）
 *   実行中の差し替え：DHT.interior.setCharacterModel('cat', 'models/characters/cat.glb')
 *
 * 向き：facing = 正面の方位角（0 = -Z = 車窓、+π/2 = -X、-π/2 = +X）。glTF の前（+Z）を正面にする。
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { asset } from '../config.js';
import { bubbleTexture, nameTagTexture, radialTexture, lapBlanketTexture } from './textures.js';
import { COMPARTMENTS, BENCH, ROOM1_DESK } from './layout.js'; // 【Room1Desk】ROOM1_DESK
import { lapBlanketGeometry } from './blanket.js';
import { applyQuadPose, filterIdle, bodyMinY, poseTail } from './quadpose.js';
import { isTouchUI } from '../device.js';
import { RESIDENTS } from './data/residents.js'; // 【v21】表示名（Cさん など）。内部 ID・GLB はそのまま
import { SleepVisual, createZzzSprite, findEyeMorphs, isScheduleSleeping, sleepIndicatorHeight } from './sleepvisual.js'; // 【Phase 4E】
import { SleepPose } from './sleeppose.js'; // 【SleepPose】睡眠中の寝姿
import { BLINK_PROFILES, EyeRestGuard, ProceduralBlink, openEyesAtLoad } from './blinkcontroller.js'; // 【Phase 4F-5】A・Y・リンさんの瞬き

const SEAT_Y = BENCH.seatTop;
/** リンさんの席（個室の中心からの x・窓からの z）。x は背もたれの手前、z はクッション（0.92 / 1.8）の間 */
const RIN_SEAT = { x: 1.72, z: 1.36 };
// 【Room1Desk】Room 1 は後方側のベンチを撤去 → オフィスチェア（layout.js ROOM1_DESK.chair）。腰の位置・高さ 0.5 m・正面 -X（テーブルの PC へ向かう）
//   talkOffset：話しかける位置（腰からのずれ）。正面はテーブルの下なので、リンさんの右前・部屋の中央側（+Z）に立って話しかける
const RIN_CHAIR = { x: ROOM1_DESK.chair.dx, z: ROOM1_DESK.chair.z, talkOffset: Object.freeze({ dx: -0.3, dz: 0.62 }) };

/** 個室のベンチの座席。side：L = -X 側のベンチ（+X を向く）、R = +X 側（-X を向く） */
export function seatAt(roomId, side, slot) {
  const cx = COMPARTMENTS.find((c) => c.id === roomId).cx;
  const z = { window: 0.42, center: 0.95, aisle: 1.42 }[slot];
  const s = side === 'L' ? -1 : 1;
  return { x: cx + s * 1.74, y: SEAT_Y, z, facing: s < 0 ? -Math.PI / 2 : Math.PI / 2 };
}

/** 座席の位置から (tx, tz) を向く facing（0 = -Z = 車窓、+π/2 = -X、-π/2 = +X） */
function faceToward(x, y, z, tx, tz) {
  return { x, y, z, facing: Math.atan2(-(tx - x), -(tz - z)) };
}

/**
 * 【v14】Room 3 のソファーの上（座面の奥行きの中央）。部屋の中央 (cx, lookZ) を向く
 *   side：L = 先頭側（-X）、R = 後方側（+X）。z：窓からの距離（窓側 0.45 / 廊下側 1.42）
 */
function room3Seat(side, z, dx, lookZ) {
  const cx = COMPARTMENTS[2].cx;
  const s = side === 'L' ? -1 : 1;
  return faceToward(cx + s * (1.67 + dx), SEAT_Y, z, cx, lookZ);
}

export const ROOM_CHARACTERS = {
  room1: {
    rin: {
      name: 'リンさん',
      kind: 'human',
      // 【v13】Room 1 の後部側（+X 側）のソファーに座る。両脚をそろえ、膝〜太もも全体を大きめのひざ掛けで覆う
      //   （低い視点から見てもスカートの内側が見えないよう、blanket.js の布とふさぎ布で隠す）
      //   立ち姿へ戻すときは pose: 'stand'・seat.y: 0・radius: 0.24 にして blanket を外す
      pose: 'sit',
      model: 'models/characters/rin.glb',
      // 座面の上の腰の位置。ベンチの 2 つのクッションの間、部屋の中央（-X）を向く
      // 【Room1Desk】旧：seat: { x: COMPARTMENTS[0].cx + RIN_SEAT.x, y: SEAT_Y, z: RIN_SEAT.z, facing: Math.PI / 2 }（後方側のソファー）
      seat: { x: COMPARTMENTS[0].cx + RIN_CHAIR.x, y: SEAT_Y, z: RIN_CHAIR.z, facing: Math.PI / 2, talkOffset: RIN_CHAIR.talkOffset },
      seatEdge: RIN_SEAT.x - BENCH.x0, // 腰から座面の前の端までの距離（ひざ掛けの脇がここから前で垂れる）【Room1Desk】オフィスチェアも同じ 0.30 m
      blanket: { halfWidth: 0.42, flap: 0.3 }, // ひざ掛け（幅 84 cm・膝から 30 cm 垂らす）
      hideMeshes: ['InnerBrief'], // スカートの内側の部品は描かない
      promptY: 0.98, // 座面からの「E：話しかける」・吹き出しの高さ
      talkAhead: 0.4, // 話しかける位置（座席から正面へ。膝の前あたり）
      color: '#e8c8b0',
      lines: [
        'あら、葉っぱくん。Room 1 へようこそ。',
        'この列車のいちばん後ろには Dining & Lounge があるの。廊下の突き当たりのドアから入れるわ。',
        '（仮のセリフです。characters.js の lines で差し替えできます）',
      ],
    },
  },
  room2: {
    monkey: {
      name: RESIDENTS.monkey.name, // 【v21】旧表示名：赤ちゃん猿
      model: 'models/characters/monkey.glb',
      height: 0.5,
      color: '#b07a4f',
      seat: seatAt('room2', 'L', 'aisle'),
      lines: ['やあ、葉っぱくん！ FOREST SCHOOL EXPRESS へようこそ。', 'この列車、窓から見える木がたくさんで楽しいんだ。', '（仮のセリフです。characters.js の lines で差し替えできます）'],
    },
    squirrel: {
      name: RESIDENTS.squirrel.name, // 【v21】旧表示名：リス
      model: 'models/characters/squirrel.glb',
      height: 0.46,
      color: '#c08a52',
      seat: seatAt('room2', 'L', 'window'),
      lines: ['どんぐり、ひとつ食べる？', '窓際の席、いちばん景色がいいんだよ。'],
    },
    duck: {
      name: RESIDENTS.duck.name, // 【v21】旧表示名：アヒル
      model: 'models/characters/duck.glb',
      height: 0.48,
      color: '#f2ead2',
      seat: seatAt('room2', 'R', 'window'),
      lines: ['ガァ！ 次の駅はどこかなあ。', '青いスカーフ、似合ってる？'],
    },
    dog: {
      name: RESIDENTS.dog.name, // 【v21】旧表示名：柴犬
      model: 'models/characters/dog.glb',
      height: 0.58,
      color: '#d99a52',
      seat: seatAt('room2', 'R', 'aisle'),
      lines: ['ワン！ ぼくはこの部屋の見張り番。', 'ドアの向こうは廊下だよ。E で開けられるよ。'],
    },
  },
  // 【v14】Room 3 の 4 匹（GLB は添付のまま。座り・伏せのクリップは無い）
  //   猫・赤ちゃん虎・ウサギ … ソファーの上で GLB の idle（デフォルトの姿勢）。座面の奥行き（約 0.5 m）に収まるよう、
  //                            部屋の中央へ斜めに向ける
  //   仔馬 … 先頭側（-X）の本棚の前の床に、四肢を折りたたんで伏せる（quadpose.js の foalRest）
  //   height … idle の姿勢での高さ [m]（耳の先まで）。standHeight … 伏せる前の立ち姿の高さ [m]（仔馬）
  //   turnLimit … 話しかけたとき体ごと向きを変える角度の上限 [rad]（ソファーの背・本棚へめり込まない）
  room3: {
    cat: {
      name: RESIDENTS.cat.name, // 【v21】旧表示名：猫
      model: 'models/characters/hachiware_cat.glb',
      height: 0.46,
      color: '#3a3a3a',
      seat: room3Seat('L', 0.45, 0, 1.35), // 先頭側・窓側のソファー
      turnLimit: 0.6,
      maxTex: 2048,
      lines: ['にゃあ。窓の外、ずっと見ていられるにゃ。', 'このソファー、日なたでぽかぽかするんだよ。'],
    },
    pony: {
      name: RESIDENTS.pony.name, // 【v21】旧表示名：仔馬
      model: 'models/characters/kouma.glb',
      pose: 'foalRest', // 床に伏せる（座ったポーズ）。ソファーには乗らない
      standHeight: 0.9, // 立ったときの高さ（伏せると約 0.55 m）
      height: 0.56,
      color: '#c98a4a',
      // 先頭側の本棚（x = cx-2.1〜cx-1.68, z = 2.1〜2.76）の前の床。体は本棚と平行、頭は部屋の中央へ少し向ける
      seat: faceToward(COMPARTMENTS[2].cx - 1.08, 0, 2.47, COMPARTMENTS[2].cx + 1.2, 1.95),
      footprint: { hx: 0.58, hz: 0.28, h: 0.78 }, // 葉っぱ・カメラが体の中へ入らない当たり判定
      talkAhead: 0.7,
      turnLimit: 0.25,
      maxTex: 2048,
      lines: ['ヒヒン。ぼくは体が大きいから、床でのんびりしてるんだ。', '本棚の絵本、あとで読んでくれる？'],
    },
    tiger: {
      name: RESIDENTS.tiger.name, // 【v21】旧表示名：赤ちゃん虎
      model: 'models/characters/baby_tiger.glb',
      height: 0.52,
      color: '#e09a4a',
      seat: room3Seat('R', 0.45, 0, 1.35), // 後方側・窓側のソファー
      turnLimit: 0.6,
      maxTex: 2048,
      lines: ['がおー（小声）', 'しましま、かっこいいでしょ？'],
    },
    rabbit: {
      name: RESIDENTS.rabbit.name, // 【v21】旧表示名：ウサギ
      model: 'models/characters/rabbit.glb',
      height: 0.46,
      color: '#efe0cc',
      seat: room3Seat('R', 1.42, 0, 1.25), // 後方側・廊下側のソファー
      turnLimit: 0.6,
      maxTex: 2048,
      lines: ['ぴょん。廊下の足音、ちゃんと聞こえてるよ。', 'にんじんのケーキ、ラウンジにあるかなあ。'],
    },
  },
};

/** すべての定義を { id, roomId, def } の配列に */
export function listCharacters(table = ROOM_CHARACTERS) {
  const out = [];
  for (const [roomId, chars] of Object.entries(table)) for (const [id, def] of Object.entries(chars)) out.push({ id, roomId, def });
  return out;
}

/** 名前を付けて話しかけられる対象（interaction の共通形） */
export class RoomCharacter {
  constructor(id, def, roomId) {
    this.id = id;
    this.def = def;
    this.roomId = roomId;
    this.group = new THREE.Group();
    this.group.name = `char-${id}`;
    // 【Phase 4A】homeSeat = 自分の部屋の既存の席（表の seat）。seat = いま置かれている場所（ResidentPlacer が placeAt で変える）
    this.homeSeat = Object.freeze({ ...def.seat, facing: def.seat.facing ?? def.facing ?? 0 });
    this.homeRoomId = roomId;
    this.seat = { ...this.homeSeat };
    this._schedule = null; // 【Phase 4A】いまの schedule state（会話は state.dialogue）。【Phase 4E】get / set schedule（setter で sleeping の見た目も更新）
    this.unplaced = false; // 【Phase 4A】置き場所が決まらない（未知の location など）→ 非表示
    this.group.position.set(this.seat.x, this.seat.y, this.seat.z);
    this.facing = this.seat.facing;
    this.group.rotation.y = this.facing;
    this.body = null;
    this.isPlaceholder = true;
    this.bubble = null;
    this.time = Math.random() * 10;
    this.tint = new THREE.Color(1, 1, 1);
    this._buildMarkers();
    this.setBody(makePlaceholder(def));
  }

  get name() {
    return this.def.name;
  }
  /**
   * 【Phase 4A】会話は schedule のいまの state.dialogue（Phase 2 の TSV のセリフ）。同じセリフをここに書かない。
   *   sleeping（dialogue = null）・state が無いときは空配列（train.js は会話を開かず「眠っています」を出す）
   */
  get lines() {
    const d = this.schedule?.dialogue;
    return typeof d === 'string' && d.length ? [d] : [];
  }
  get sleeping() {
    return !!this.schedule && !this.lines.length;
  }

  /**
   * 【Phase 4E】schedule state（ResidentPlacer.sync が分の変化・乗車・DHT.debug.setTime で入れる）。
   *   入れた瞬間に sleeping の見た目（目・Zzz）を切り替える。判定は state.sleeping だけ（Room Lock・timeMode は見ない）
   */
  get schedule() {
    return this._schedule;
  }
  set schedule(state) {
    this._schedule = state ?? null;
    if (this.sleepVis?.setSleeping(isScheduleSleeping(this._schedule)) && this.bubble) this.bubble.visible = !this.sleepVis.on; // 見えない間も確定
    if (!this.sleepPose?.wanted) this.sleepPose?.release(); // 【SleepPose】起きたらその場で通常の姿勢へ（寝姿にするのは update）
  }
  /** 【Phase 4E】QA：sleeping の見た目（schedule の sleeping・目が閉じているか・Zzz が出ているか） */
  get sleepVisual() {
    const v = this.sleepVis;
    return { sleeping: isScheduleSleeping(this._schedule), on: !!v?.on, eyesClosed: !!v?.eyesClosed, eyeMorphs: v?.morphs.length ?? 0, zzz: !!(v?.indicator?.visible && this.group.visible) };
  }

  /** 【Phase 4A】置き場所へ瞬時に移す（{ x, y, z, facing }）。scale・姿勢・AnimationMixer はそのまま */
  placeAt(seat) {
    this.seat = { x: seat.x, y: seat.y, z: seat.z, facing: seat.facing ?? 0 };
    if (seat.talkOffset) this.seat.talkOffset = seat.talkOffset; // 【Room1Desk】席ごとの話しかける位置（Room 1 のオフィスチェア）
    this.group.position.set(seat.x, seat.y, seat.z);
    this.facing = this.seat.facing;
    this.group.rotation.y = this.facing;
    this._head && (this._head.yaw = 0);
  }
  get anchor() {
    // 座っている人は膝の前あたり（ベンチの手前）を「話しかける位置」にする
    const o = this.seat.talkOffset; // 【Room1Desk】席に話しかける位置があればそれを使う（正面がテーブルの下になる席）
    if (o) return new THREE.Vector3(this.seat.x + o.dx, 0, this.seat.z + o.dz);
    const k = this.def.talkAhead ?? 0;
    return new THREE.Vector3(this.seat.x - Math.sin(this.facing) * k, 0, this.seat.z - Math.cos(this.facing) * k);
  }
  get promptY() {
    if (this.anim?.walking && this.def.standHeight) return this.def.standHeight + 0.22; // 【PonyWalk】D は歩く間だけ立つ → 吹き出し・「話しかける」も頭の上へ
    if (this.sleepPose?.on && !this.sleepVis.on) return this.sleepVis.height + 0.22; // 【SleepPose】寝姿のまま話す A：吹き出しも低い頭の上へ
    return this.def.promptY ?? (this.def.height ?? 0.5) + 0.22;
  }
  get headWorld() {
    return new THREE.Vector3(this.seat.x, this.seat.y + this.promptY, this.seat.z);
  }
  /** 話すとき体ごと向きを変えるか（人は首だけ） */
  get turnsBody() {
    return this.def.kind !== 'human';
  }

  _buildMarkers() {
    _tex.bubble ??= bubbleTexture();
    const b = new THREE.Sprite(new THREE.SpriteMaterial({ map: _tex.bubble, transparent: true, depthWrite: false }));
    b.scale.set(0.22, 0.165, 1);
    b.position.y = this.promptY - 0.02;
    b.renderOrder = 5;
    this.bubble = b;
    this.group.add(b);
    // 【Phase 4E】sleeping の Zzz（Group の子 = 位置・culling に追従。collider・interaction target にしない）
    const z = createZzzSprite(THREE);
    this.group.add(z);
    this.sleepVis = new SleepVisual(z, sleepIndicatorHeight(this.def));
  }

  setBody(obj, placeholder = true) {
    if (this.body) {
      this.group.remove(this.body);
      this.body.traverse?.((o) => {
        if (o.isMesh && o.userData.ownGeo) o.geometry.dispose();
      });
    }
    this.body = obj;
    this.isPlaceholder = placeholder;
    this.group.add(obj);
  }

  async loadModel(url) {
    if (!url) return false;
    try {
      const gltf = await _loader().loadAsync(url.startsWith('http') || url.startsWith('blob:') ? url : asset(url));
      const root = gltf.scene;
      const maxTex = this.def.maxTex ?? CHAR_TEXTURE_MAX; // 【Perf】maxTex のない住人（リンさん 4096 px など）も 2048 px（タッチ端末は 1024 px）に（旧：maxTex のある住人だけ）
      await capTextures(root, isTouchUI() ? Math.min(1024, maxTex) : maxTex);
      root.traverse((o) => {
        if (o.isMesh) {
          if (this.def.hideMeshes?.some((n) => o.name.startsWith(n) || o.parent?.name?.startsWith(n))) o.visible = false;
          o.castShadow = o.receiveShadow = false;
          if (o.isSkinnedMesh) o.frustumCulled = false;
          // 明るさを時間帯で調整できるよう元の色を覚えておく（unlit = MeshBasicMaterial も含む）
          for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.userData.baseColor ??= m.color?.clone();
        }
      });
      const holder = new THREE.Group();
      const yawed = new THREE.Group();
      yawed.rotation.y = (this.def.yaw ?? 0) + Math.PI; // glTF の +Z（前）→ -Z
      yawed.add(root);
      holder.add(yawed);
      // 【Phase 4F-5】A：GLB の既定の顔が閉じた目（blink_L / R = 1）。mixer を作る前に開いた目へ（歩いて idle が止まっても開いたまま）
      if (BLINK_PROFILES[this.id]?.openEyesAtLoad) this.eyesOpenedAtLoad = openEyesAtLoad(root);
      if (this.def.kind === 'human') this._poseHuman(holder, yawed, root, this.def.pose ?? 'stand');
      else this._seatAnimal(holder, yawed, root, gltf.animations ?? []);
      this.setBody(holder, false);
      this.applyTint(this.tint);
      this._bindSleepVisual(holder, root);
      return true;
    } catch (e) {
      console.warn(`[interior] ${this.def.name} のモデルを読み込めませんでした（仮置きのまま）`, url, e);
      return false;
    }
  }

  /**
   * 【Phase 4E】読み込んだ GLB の blink morph を SleepVisual へ渡す（rest = 起きている顔）。Zzz の高さ = 頭のてっぺん + gap
   *   頭のてっぺん：def.sleepIndicatorHeight があればそれ、無ければ読み込んだ形を測る（D は伏せた高さ、リンさんは座った高さ）
   */
  _bindSleepVisual(holder, root) {
    holder.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(holder.matrixWorld).invert();
    let h = this.def.sleepIndicatorHeight;
    if (!Number.isFinite(h)) {
      const bb = new THREE.Box3().setFromObject(holder, true).applyMatrix4(inv);
      h = Number.isFinite(bb.max.y) ? bb.max.y + holder.position.y : sleepIndicatorHeight(this.def, this.posedHeight);
    }
    // 水平位置：頭の骨（9 人とも GLB に head / Head がある）の真上。伏せた D は頭が体の中心より前にあるため
    let head = null;
    root.traverse((o) => {
      if (!head && o.isBone && /^head$/i.test(o.name)) head = o;
    });
    const hp = head ? head.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv) : null;
    this.sleepVis.setHeight(h, hp ? hp.x : 0, hp ? hp.z : 0);
    this.sleepVis.bindModel(findEyeMorphs(root), { blink: holder.userData.blink ?? null });
    this.sleepPose?.discard(); // モデルの差し替え
    this.sleepPose = SleepPose.create(THREE, this, this.vehicle); // 【SleepPose】リンさん・D は null（今までどおり）
    // 【Phase 4F-5】Y・リンさん：瞬きの clip が無い → 既存の blink morph を直接動かす（morph は上で 1 回だけ集めたもの）
    if (BLINK_PROFILES[this.id]?.procedural) this.procBlink = new ProceduralBlink(this.sleepVis.morphs);
    // 【Phase 4F-5】A：歩行中など idle が止まっている間に、mixer が覚え直した「元の値」（閉じた目）へ戻さないように
    if (BLINK_PROFILES[this.id]?.openEyesAtLoad) this.eyeGuard = new EyeRestGuard(this.sleepVis, this.anim, holder.userData.blink ?? null);
  }

  /** 【Phase 4F-5】QA：瞬きの状態（読むだけ。UI には出さない） */
  get blinkDebug() {
    const u = this.body?.userData ?? {};
    const p = this.procBlink;
    const closed = this.sleepVis.eyesClosed;
    const m = this.sleepVis.morphs[0];
    const w = m ? m.mesh.morphTargetInfluences[m.main] : null;
    const sides = m ? m.sides.map((k) => m.mesh.morphTargetInfluences[k]) : [];
    return {
      residentId: this.id,
      mode: p ? 'procedural' : u.blink ? 'clip' : 'none',
      eyeState: closed || (sides.length && sides.every((v) => v >= 0.999)) ? 'closed' : (w ?? 0) <= 0.001 && sides.every((v) => v <= 0.001) ? 'open' : 'partial',
      blinkWeight: w,
      sideWeights: sides,
      blinkActive: p ? p.active : !!u.blink?.isRunning?.(),
      sleeping: this.sleepVis.on,
      nextBlinkIn: p ? Math.max(0, p.nextIn - (p.active ? 0 : p._t)) : (u.blinkIn ?? null),
      blinks: p ? p.blinks : null,
      eyesOpenedAtLoad: this.eyesOpenedAtLoad ?? 0,
    };
  }

  /** 動物：座りのクリップを再生し、ポーズを当てた形を測って座面に置く */
  _seatAnimal(holder, yawed, root, clips) {
    const pick = (names) => names.map((n) => clips.find((c) => c.name === n)).find(Boolean);
    const quad = this.def.pose; // 【v14】クリップに無い姿勢（仔馬の伏せ）は骨を回して付ける（quadpose.js）
    let body = pick(this.def.clips ?? ['SitIdle', 'Sit', 'Idle', 'idle']) ?? clips[0];
    if (body && quad) body = filterIdle(body); // 脚・しっぽは姿勢のまま、首・頭・耳だけ idle で動かす
    // 【Phase 4B】GLB の AnimationClip を読み込み時に一度だけ記録（毎フレーム名前で探さない）
    this.clips = Object.fromEntries(clips.map((c) => [c.name, c]));
    if (body) {
      const mixer = new THREE.AnimationMixer(root);
      const idle = mixer.clipAction(body);
      idle.play();
      // 【Phase 4B】mixer は今までどおり 1 つ（RoomCharacter.update だけが update する）。歩きは同じ mixer の別 action
      this.anim = { mixer, root, idle, idleClip: body.name, walk: null, walkClip: null, walking: false, restOffset: null, walkOffset: null };
      const blink = pick(['Expr_Blink', 'blink']);
      if (blink && blink !== body) {
        const act = mixer.clipAction(blink);
        act.setLoop(THREE.LoopOnce, 1);
        holder.userData.blink = act;
        holder.userData.blinkIn = 1 + Math.random() * 3;
      }
      mixer.update(0.05);
      holder.userData.mixer = mixer;
      holder.userData.clip = body.name;
    }
    const measure = () => {
      holder.updateMatrixWorld(true);
      return new THREE.Box3().setFromObject(holder, true);
    };
    let bb = measure();
    if (quad) {
      // 立ち姿の高さで大きさを決めてから伏せる → しっぽ以外のいちばん低い点を床へ、しっぽを床に沿わせる
      root.scale.multiplyScalar((this.def.standHeight ?? 0.8) / Math.max(1e-3, bb.max.y - bb.min.y));
      holder.updateMatrixWorld(true);
      applyQuadPose(root, quad, yawed.quaternion);
      holder.updateMatrixWorld(true);
      const floor = bodyMinY(root);
      poseTail(root, quad, floor, (this.def.standHeight ?? 0.8) * 0.05, yawed.quaternion);
      bb = measure();
      const c = bb.getCenter(new THREE.Vector3());
      yawed.position.set(-c.x, -floor - 0.005, -c.z);
      this.posedHeight = bb.max.y - floor;
    } else {
      const s = (this.def.height ?? 0.5) / Math.max(1e-3, bb.max.y - bb.min.y);
      root.scale.multiplyScalar(s);
      bb = measure();
      const c = bb.getCenter(new THREE.Vector3());
      yawed.position.set(-c.x, -bb.min.y - 0.01, -c.z);
    }
    if (this.def.offset) yawed.position.add(new THREE.Vector3(...this.def.offset));
    this._yawed = yawed;
    if (this.anim) this.anim.restOffset = yawed.position.clone();
  }

  /**
   * 【Phase 4B】既存の歩きクリップ（residentanimations.js で GLB から確認した名前）を使えるようにする。
   *   クリップを新しく作らない。歩いている間の接地（足の裏 = 床）・体の中心は、そのクリップを 1 周サンプリングして測る
   *   （大きさは変えない。座り姿勢の idle で決めた scale のまま）。戻り値：使えるか
   */
  prepareWalk(clipName, timeScale = 1) {
    this.sleepPose?.release(); // 【SleepPose】歩きの接地は通常の姿勢で測る
    const a = this.anim;
    if (!a || !clipName) return false;
    if (a.walk) return true;
    const clip = this.clips?.[clipName];
    if (!clip) return false;
    const holder = this.body;
    const yawed = this._yawed;
    // 同じ骨を別の一時 mixer で 1 周サンプリング → 終わったら本来の mixer の姿勢へ戻す
    const tmp = new THREE.AnimationMixer(a.root);
    const t = tmp.clipAction(clip);
    t.play();
    const inv = new THREE.Matrix4();
    const box = new THREE.Box3();
    const mins = [];
    const N = 24;
    for (let k = 0; k < N; k++) {
      tmp.setTime((clip.duration * k) / N);
      holder.updateMatrixWorld(true);
      inv.copy(holder.matrixWorld).invert();
      const b = new THREE.Box3().setFromObject(yawed, true).applyMatrix4(inv);
      mins.push(b.min.y);
      if (k === 0) box.copy(b);
      else box.union(b);
    }
    // 接地：1 周の各コマの「いちばん低い点」の最低と最高の中間を床に（柴犬の Walk は前足の先が 1 周の中で約 5 cm 上下する clip なので、
    //   最も低いコマに合わせると他のコマで浮き、最も高いコマに合わせると沈む。中間なら沈み・浮きとも約 2.5 cm 以内。リスはほぼ一定）
    mins.sort((x, y) => x - y);
    const groundY = (mins[0] + mins[N - 1]) / 2;
    t.stop();
    tmp.uncacheRoot(a.root);
    a.mixer.update(0);
    const c = box.getCenter(new THREE.Vector3());
    a.walkOffset = a.restOffset.clone().add(new THREE.Vector3(-c.x, -groundY, -c.z));
    a.walkGroundRange = [mins[0] - groundY, mins[N - 1] - groundY]; // QA：接地の上下（沈み / 浮き）
    a.walk = a.mixer.clipAction(clip);
    a.walk.timeScale = timeScale;
    a.walkClip = clip.name;
    a.walkTimeScale = timeScale;
    a.walkBox = { w: box.max.x - box.min.x, h: box.max.y - box.min.y, d: box.max.z - box.min.z };
    holder.updateMatrixWorld(true);
    return true;
  }

  /** 【Phase 4B】idle ↔ walk（同じ mixer の 2 つの action。fade > 0 なら短くクロスフェード、0 なら瞬間。両方が同時に 100 % にならない） */
  setWalking(on, fade = 0.25) {
    const a = this.anim;
    if (!a || !a.walk || a.walking === !!on) return;
    this.sleepPose?.release(); // 【SleepPose】寝姿のまま idle・walk を切り替えない
    a.walking = !!on;
    const [from, to] = on ? [a.idle, a.walk] : [a.walk, a.idle];
    if (!(fade > 0)) {
      // 瞬間の切り替え（schedule の境目は Phase 4A の瞬間配置と同時なので、混ぜる必要がない。見えない間も重みが確定する）
      from.stop();
      to.reset();
      to.setEffectiveWeight(1);
      to.play();
      if (on) a.walk.timeScale = a.walkTimeScale;
      return;
    }
    to.reset();
    to.setEffectiveWeight(1);
    to.fadeIn(fade).play();
    from.fadeOut(fade);
    if (on) a.walk.timeScale = a.walkTimeScale;
  }

  /** 【Phase 4B】歩きの再生速度（曲がり角・折り返しで少し落とす。極端な値にはしない） */
  setWalkRate(k) {
    const a = this.anim;
    if (a?.walk) a.walk.timeScale = a.walkTimeScale * k;
  }

  /** 【Phase 4B】Debug：いま主に再生している clip */
  get currentClip() {
    const a = this.anim;
    if (!a) return null;
    if (a.walk && a.walking) return a.walkClip;
    return a.idleClip;
  }

  /**
   * 人（リンさん）：アニメーションが無い（T ポーズの）モデルの骨を回してポーズを付ける。
   *   骨のローカル軸に依存しないよう、「骨の向き（関節 → 次の関節）」をワールド空間で目標の向きへ回す。
   *   pose = 'stand'：腕を体の横へ自然に下ろして立つ（足の裏を床に、腰を真上に）
   *   pose = 'sit'  ：左右の太ももを平行にそろえて座る（座面の上に腰）※ 現在は使っていない
   */
  _poseHuman(holder, yawed, root, pose) {
    holder.updateMatrixWorld(true);
    // GLTFLoader はノード名の「.」などを取り除く（upper_leg.L → upper_legL）ので両方で探す
    const bone = (n) => root.getObjectByName(n) ?? root.getObjectByName(n.replace(/[.\[\]:/]/g, ''));
    const yq = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yawed.rotation.y);
    const dir = (x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(yq).normalize();
    const aim = (name, childName, target) => {
      const b = bone(name);
      const c = bone(childName);
      if (!b || !c) return;
      holder.updateMatrixWorld(true);
      const a = b.getWorldPosition(new THREE.Vector3());
      const cur = c.getWorldPosition(new THREE.Vector3()).sub(a).normalize();
      const dq = new THREE.Quaternion().setFromUnitVectors(cur, target);
      const qW = b.getWorldQuaternion(new THREE.Quaternion());
      const qP = b.parent.getWorldQuaternion(new THREE.Quaternion());
      b.quaternion.copy(qP.invert().multiply(dq.multiply(qW)));
      b.updateMatrixWorld(true);
    };
    if (pose === 'stand') {
      for (const s of [1, -1]) {
        const L = s > 0 ? 'L' : 'R';
        aim(`upper_arm.${L}`, `lower_arm.${L}`, dir(s * 0.16, -1, 0.04));
        aim(`lower_arm.${L}`, `hand.${L}`, dir(s * 0.08, -1, 0.2));
        aim(`hand.${L}`, `middle_proximal.${L}`, dir(s * 0.03, -1, 0.12));
      }
      holder.updateMatrixWorld(true);
      // 足の裏を床（グループ原点）に、腰を真上に
      const bb = new THREE.Box3().setFromObject(holder, true);
      const hl = bone('upper_leg.L')?.getWorldPosition(new THREE.Vector3());
      const hr = bone('upper_leg.R')?.getWorldPosition(new THREE.Vector3());
      const hip = hl && hr ? hl.add(hr).multiplyScalar(0.5) : bb.getCenter(new THREE.Vector3());
      yawed.position.set(-hip.x, -bb.min.y, -hip.z);
      this._posed = !!(hl && hr);
      const head = bone('head');
      if (head) this._head = { bone: head, rest: head.quaternion.clone(), yaw: 0 };
      return;
    }
    // ---- 座位（【v13】上品に：背筋を伸ばし、両脚をそろえ、手はひざ掛けの上へ） ----
    // slope：太ももの下がり（膝が腰より少し低い）。座面が高めなので、足の裏が床に届く角度を下で求める
    const poseLegs = (slope) => {
      for (const s of [1, -1]) {
        const L = s > 0 ? 'L' : 'R'; // L はモデルの +X 側
        // 左右の太ももは平行に近く、膝をほんの少しだけ内へ寄せる（1 本に重ねない・開かない）
        //   股関節は左右 ±0.085 m 前後 → 膝は ±0.065 m 前後。左右の太もも・すね・足は別々のまま
        aim(`upper_leg.${L}`, `lower_leg.${L}`, dir(-s * 0.05, -slope, 1));
        // すねはまっすぐ下へ（わずかに前へ出して、かかとをベンチの台座から離す）。つま先を少し下げてそろえる
        aim(`lower_leg.${L}`, `foot.${L}`, dir(0, -1, 0.1));
        aim(`foot.${L}`, `toes.${L}`, dir(0, -0.5, 1));
      }
      holder.updateMatrixWorld(true);
    };
    const HIP_ABOVE_SEAT = 0.1; // 腰（股関節）は座面の少し上（太ももの下側が座面に載る高さ）
    let slope = 0.12;
    poseLegs(slope);
    {
      // 足の裏（靴のいちばん低い点）が床に届くよう、太ももの下がりを 1 度だけ合わせ直す
      const hipY = (bone('upper_leg.L').getWorldPosition(new THREE.Vector3()).y + bone('upper_leg.R').getWorldPosition(new THREE.Vector3()).y) / 2;
      const kneeY = bone('lower_leg.L')?.getWorldPosition(new THREE.Vector3()).y ?? hipY;
      const low = new THREE.Box3().setFromObject(holder, true).min.y; // スキニング後の形で測る
      const floorGap = low - hipY + HIP_ABOVE_SEAT + (this.homeSeat.y ?? 0) - 0.006; // 正 = 足が床から浮いている
      const thigh = Math.hypot(1, slope, 0.05) * Math.max(0.2, (hipY - kneeY) / slope);
      const sin1 = Math.min(0.3, slope / Math.hypot(1, slope) + floorGap / thigh);
      slope = THREE.MathUtils.clamp(Math.tan(Math.asin(Math.max(0, sin1))), 0, 0.32);
      poseLegs(slope);
    }
    for (const s of [1, -1]) {
      const L = s > 0 ? 'L' : 'R';
      // 腕：上腕は体の横を自然に下ろし、前腕を前へ（手の位置はひざ掛けを作ってから合わせる）
      aim(`upper_arm.${L}`, `lower_arm.${L}`, dir(s * 0.2, -1, 0.34));
      aim(`lower_arm.${L}`, `hand.${L}`, dir(-s * 0.5, -0.36, 1));
      aim(`hand.${L}`, `middle_proximal.${L}`, dir(-s * 0.42, -0.3, 1));
    }
    holder.updateMatrixWorld(true);
    const hl = bone('upper_leg.L')?.getWorldPosition(new THREE.Vector3());
    const hr = bone('upper_leg.R')?.getWorldPosition(new THREE.Vector3());
    const hip = hl && hr ? hl.add(hr).multiplyScalar(0.5) : new THREE.Vector3();
    yawed.position.set(-hip.x, -hip.y + HIP_ABOVE_SEAT, -hip.z);
    // 首だけ葉っぱの方を向くため、頭の骨の元の向きを覚える
    const head = bone('head');
    this._posed = !!(hl && hr);
    if (!this._posed) console.warn('[interior] リンさんの骨が見つからないため座らせられませんでした');
    holder.updateMatrixWorld(true);
    if (head) this._head = { bone: head, rest: head.quaternion.clone(), yaw: 0 };
    if (!this._posed) return;

    // ---- 座った形を測る（holder のローカル = キャラクターのローカル。原点 = 腰の真下の座面） ----
    const at = (n) => bone(n)?.getWorldPosition(new THREE.Vector3());
    const kL = at('lower_leg.L');
    const kR = at('lower_leg.R');
    const fL = at('foot.L');
    const tL = at('toes.L');
    if (!kL || !kR) return;
    const rig = {
      seatY: 0,
      hipY: HIP_ABOVE_SEAT,
      kneeY: (kL.y + kR.y) / 2,
      kneeZ: (kL.z + kR.z) / 2,
      kneeX: Math.abs(kL.x - kR.x) / 2,
      thighR: 0.078,
      kneeR: 0.06,
      seatEdgeZ: this.def.seatEdge != null ? -this.def.seatEdge : undefined,
      ...measureLap(holder, (kL.z + kR.z) / 2), // 太もも・スカートの上面の高さ（ひざ掛けを体に沿わせる）
      ankle: fL ? { y: fL.y, z: fL.z } : null,
      toe: tL ? { y: tL.y, z: tL.z } : null,
      hands: ['L', 'R'].map((L) => at(`hand.${L}`)),
    };
    this.sitRig = rig;
    // 手をひざ掛けの上面にそっと載せる（上面の高さを測ってから、前腕の向きを合わせ直す）
    if (this.def.blanket) {
      const mesh = new THREE.Mesh(lapBlanketGeometry(rig, this.def.blanket), this.blanketMaterial());
      mesh.name = 'lap-blanket';
      mesh.userData.ownGeo = true;
      holder.add(mesh);
      this.blanket = mesh;
      const top = mesh.geometry.userData.top;
      for (const s of [1, -1]) {
        const L = s > 0 ? 'L' : 'R';
        const el = at(`lower_arm.${L}`);
        if (!el) continue;
        // 手首の目標：太ももの上（ひざ掛けの上面 + 手の厚み）。左右の手は中央で軽く重ねる
        const tz = top.zBack + (top.zKnee - top.zBack) * 0.42;
        const ty = top.yHip + (top.yKnee - top.yHip) * 0.42 + 0.03;
        //   holder のローカルでは -Z が正面、モデルの左（L）は -X 側。手首は自分の側、指先を中央・前へ向ける
        const target = new THREE.Vector3(-s * 0.06, ty + (s > 0 ? 0.012 : 0), tz + (s > 0 ? -0.02 : 0.02));
        aim(`lower_arm.${L}`, `hand.${L}`, target.clone().sub(el).normalize());
        aim(`hand.${L}`, `middle_proximal.${L}`, new THREE.Vector3(s * 0.7, -0.1, -1).normalize());
      }
      holder.updateMatrixWorld(true);
    }
  }

  /** 【v13】ひざ掛けのマテリアル（1 つを使い回す。train.js が夕方・夜の「電灯の回り込み光」の対象へ加える） */
  blanketMaterial() {
    return (this._blanketMat ??= new THREE.MeshStandardMaterial({
      map: (_tex.blanket ??= lapBlanketTexture()),
      vertexColors: true,
      roughness: 0.96,
      metalness: 0,
      side: THREE.DoubleSide,
    }));
  }

  /** 時間帯に合わせた明るさ（unlit のモデルは照明が効かないので色で調整） */
  applyTint(c) {
    this.tint.copy(c);
    this.body?.traverse?.((o) => {
      if (!o.isMesh) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (m.isMeshBasicMaterial && m.userData.baseColor) m.color.copy(m.userData.baseColor).multiply(c);
      }
    });
  }

  /** 人：首を左右に（rad、正 = 左）。体の正面からの角度 */
  lookYaw(angle, dt) {
    const h = this._head;
    if (!h) return;
    h.yaw += (THREE.MathUtils.clamp(angle, -0.7, 0.7) - h.yaw) * (1 - Math.exp(-dt * 4));
    // 骨のローカル軸は不揃いなので、ワールドの上方向まわりに回してからローカルへ戻す
    const b = h.bone;
    b.quaternion.copy(h.rest);
    b.updateMatrixWorld(true);
    const qW = b.getWorldQuaternion(new THREE.Quaternion());
    const qP = b.parent.getWorldQuaternion(new THREE.Quaternion());
    const dq = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), h.yaw);
    b.quaternion.copy(qP.invert().multiply(dq.multiply(qW)));
  }

  update(dt, highlighted) {
    this.time += dt;
    const t = this.time;
    if (this.isPlaceholder) {
      const s = 1 + Math.sin(t * 2.1) * 0.025;
      this.body.scale.set(1 / Math.sqrt(s), s, 1 / Math.sqrt(s));
      this.body.userData.ring.material.opacity = highlighted ? 0.85 : 0.35;
    } else {
      const u = this.body.userData;
      if (u.blink && this.sleepVis.blinkAllowed) {
        // 【Phase 4E】sleeping 中は瞬きを鳴らさない（閉じた目を保持）。起きたら通常の瞬きへ戻る
        u.blinkIn -= dt;
        if (u.blinkIn <= 0) {
          u.blink.reset().play();
          u.blinkIn = 2.5 + Math.random() * 3.5;
        }
      }
      this.sleepPose?.sync(dt); // 【SleepPose】眠っている間だけ寝姿（mixer より先に idle を止める）
      u.mixer?.update(dt);
      this.procBlink?.update(dt, this.sleepVis.blinkAllowed); // 【Phase 4F-5】Y・リンさん：起きているときだけ瞬き（sleeping は下で閉じた目）
      this.eyeGuard?.update(); // 【Phase 4F-5】A：起きていて blink も idle も目を動かしていない間は開いた目
      this.sleepVis.afterMixer(); // 【Phase 4E】sleeping：clip が blink の weight を書いても閉じたまま
      // 【Phase 4B】歩き ↔ idle のクロスフェード中は、接地の位置（体の中心・足の裏）も重みで補間
      const a = this.anim;
      if (a?.walk && this._yawed) {
        const w = a.walk.isRunning() ? a.walk.getEffectiveWeight() : 0; // stop() した action は重みが残るので isRunning で見る
        this._yawed.position.lerpVectors(a.restOffset, a.walkOffset, w);
      }
      if (this.def.kind === 'human') this.body.position.y = Math.sin(t * 1.6) * 0.003; // 呼吸
    }
    this.bubble.position.y = this.promptY - 0.02 + Math.sin(t * 2.4) * 0.015;
    // 【Phase 4E】sleeping 中は「話しかけられる」吹き出しの代わりに Zzz（同じ頭上で重ならないように）
    this.bubble.visible = !highlighted && !this.sleepVis.on;
    this.sleepVis.update(dt);
  }
}

/**
 * 【v13】座った人の「ひざの上」の形を測る（スキニング後の頂点。腰・脚の骨に付いている頂点だけ）
 *   profile … 前後 3 cm ごとの上面の高さ [[z, y], ...]（z は負 = 前。膝 → お腹の順）
 *   lapHalf … 太もも・スカートの左右の広がり（中心からの距離）
 *   hemZ    … スカートの裾の前端（マテリアル名に skirt を含むメッシュがあれば）
 * 腕は T ポーズのまま（ひざの上に手が無い状態）で呼ぶこと。
 */
function measureLap(holder, kneeZ) {
  holder.updateMatrixWorld(true);
  const inv = holder.matrixWorld.clone().invert();
  const v = new THREE.Vector3();
  const STEP = 0.03;
  const z0 = kneeZ - 0.06;
  const bins = new Array(Math.ceil((0 - z0) / STEP) + 1).fill(-Infinity);
  let lapHalf = 0;
  let hemZ = Infinity;
  holder.traverse((o) => {
    if (!o.isSkinnedMesh || !o.visible) return;
    const g = o.geometry;
    const si = g.attributes.skinIndex;
    const sw = g.attributes.skinWeight;
    if (!si || !sw) return;
    const isLeg = o.skeleton.bones.map((b) => /hips|upper_leg|lower_leg/i.test(b.name));
    const isSkirt = [o.material].flat().some((m) => /skirt/i.test(m?.name ?? ''));
    for (let i = 0; i < si.count; i++) {
      let best = 0;
      let bw = -1;
      for (let k = 0; k < 4; k++) {
        const w = sw.getComponent(i, k);
        if (w > bw) {
          bw = w;
          best = si.getComponent(i, k);
        }
      }
      if (!isLeg[best]) continue;
      o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld).applyMatrix4(inv);
      if (v.z > -0.1 || v.z < z0 || v.y < 0.02 || v.y > 0.3) continue; // お腹より前・膝より後ろ・座面より上だけ
      const b = Math.round((v.z - z0) / STEP);
      if (Math.abs(v.x) < 0.2 && v.y > bins[b]) bins[b] = v.y;
      if (Math.abs(v.x) > lapHalf && Math.abs(v.x) < 0.3) lapHalf = Math.abs(v.x);
      if (isSkirt && v.z < hemZ) hemZ = v.z;
    }
  });
  const profile = [];
  bins.forEach((y, b) => {
    if (y > -Infinity) profile.push([z0 + b * STEP, y]);
  });
  return { profile, lapHalf: lapHalf || undefined, hemZ: Number.isFinite(hemZ) ? hemZ : undefined };
}

/**
 * 【v14】大きすぎるテクスチャ（4096 px）を読み込み時に縮める（GLB のファイルはそのまま）。
 *   住人の画面上の大きさでは 2048 px（タッチ端末は 1024 px）で見た目は変わらず、GPU メモリを 1/4〜1/16 に抑える。
 */
/** 【Perf】maxTex を指定していない住人のテクスチャの上限（PC）。タッチ端末は 1024 px */
export const CHAR_TEXTURE_MAX = 2048;

async function capTextures(root, max) {
  const seen = new Set();
  root.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of [o.material].flat()) for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) if (m?.[k]) seen.add(m[k]);
  });
  // 同じ画像を複数のテクスチャが共有していることがある（kouma.glb の目とまぶた）ので画像ごとに 1 回だけ縮める
  const byImage = new Map();
  for (const t of seen) {
    const img = t.image;
    if (!img || Math.max(img.width ?? 0, img.height ?? 0) <= max) continue;
    if (!byImage.has(img)) byImage.set(img, []);
    byImage.get(img).push(t);
  }
  if (typeof createImageBitmap !== 'function') return;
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

const _tex = {};
let _gltf = null;
const _loader = () => (_gltf ??= new GLTFLoader());

/** 仮置き：カプセル（テーマ色）＋ 名札 ＋ 足元のリング */
function makePlaceholder(def) {
  const g = new THREE.Group();
  g.name = 'placeholder';
  const H = def.kind === 'human' ? (def.pose === 'stand' ? 1.55 : 0.8) : def.height ?? 0.5;
  const R = H * 0.3;
  const geo = new THREE.CapsuleGeometry(R, Math.max(0.01, H - 2 * R), 6, 16);
  geo.translate(0, H / 2, 0);
  const body = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: def.color, roughness: 0.75, metalness: 0 }));
  body.userData.ownGeo = true;
  g.add(body);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(R * 0.18, 10, 8), new THREE.MeshStandardMaterial({ color: '#2e3b30', roughness: 0.5 }));
  dot.position.set(0, H * 0.68, -R * 0.95);
  dot.userData.ownGeo = true;
  g.add(dot);
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: nameTagTexture(`${def.name}（仮）`), transparent: true, depthWrite: false }));
  tag.scale.set(0.42, 0.105, 1);
  tag.position.y = H * 0.55;
  tag.position.z = -R - 0.02;
  tag.renderOrder = 4;
  g.add(tag);
  _tex.ring ??= radialTexture(0, 1, true);
  const ring = new THREE.Mesh(
    new THREE.PlaneGeometry(R * 3.2, R * 3.2),
    new THREE.MeshBasicMaterial({ map: _tex.ring, color: '#d6f2a0', transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.006;
  ring.userData.ownGeo = true;
  g.add(ring);
  g.userData.ring = ring;
  return g;
}
