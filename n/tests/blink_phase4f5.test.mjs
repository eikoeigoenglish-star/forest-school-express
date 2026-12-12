// 【Phase 4F-5】瞬きの regression（node --test tests/blink_phase4f5.test.mjs）
//   A（hachiware_cat.glb）・Y（dog.glb）・リンさん（rin.glb）。GLB の JSON / BIN を直接読み、three.js の AnimationMixer（実物）で再現する。
//   乱数は決まった値を返す関数を渡す（flaky にしない）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import * as THREE from '../js/vendor/three.module.js';
import { BLINK_PROFILES, BLINK_TIMING, EyeRestGuard, ProceduralBlink, openEyesAtLoad } from '../js/interior/blinkcontroller.js';
import { SleepVisual, findEyeMorphs } from '../js/interior/sleepvisual.js';

const root = fileURLToPath(new URL('../', import.meta.url));

/* ---- GLB を直接読む（JSON chunk + BIN chunk・accessor は float / 正規化整数） ---- */
function readGlb(rel) {
  const b = readFileSync(root + rel);
  let off = 12, json = null, bin = null;
  while (off < b.length) {
    const len = b.readUInt32LE(off), type = b.readUInt32LE(off + 4);
    off += 8;
    if (type === 0x4e4f534a) json = JSON.parse(b.subarray(off, off + len).toString('utf8'));
    else if (type === 0x004e4942) bin = b.subarray(off, off + len);
    off += len;
  }
  const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
  const acc = (i) => {
    const a = json.accessors[i], bv = json.bufferViews[a.bufferView];
    assert.equal(a.componentType, 5126, 'float accessor');
    const n = a.count * comps[a.type];
    const start = (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const out = new Float32Array(n);
    for (let k = 0; k < n; k++) out[k] = bin.readFloatLE(start + k * 4);
    return out;
  };
  return { json, acc };
}
/** clip の weights チャンネル → three.js の NumberKeyframeTrack（GLTFLoader と同じ名前 <node>.morphTargetInfluences） */
function weightTracks(g, clipName, nodeName) {
  const a = g.json.animations.find((x) => x.name === clipName);
  if (!a) return null;
  const tracks = [];
  for (const c of a.channels) {
    if (c.target.path !== 'weights') continue;
    const s = a.samplers[c.sampler];
    tracks.push(new THREE.NumberKeyframeTrack(`${nodeName}.morphTargetInfluences`, Array.from(g.acc(s.input)), Array.from(g.acc(s.output))));
  }
  return new THREE.AnimationClip(clipName, -1, tracks);
}
/** GLTFLoader と同じ：mesh.weights を morphTargetInfluences の初期値にした Mesh（形は空） */
function meshFromGlb(g, meshIndex, name) {
  const m = g.json.meshes[meshIndex];
  const names = m.extras.targetNames;
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
  mesh.name = name;
  mesh.morphTargetDictionary = Object.fromEntries(names.map((n, i) => [n, i]));
  mesh.morphTargetInfluences = names.map((_, i) => m.weights?.[i] ?? 0);
  return mesh;
}
/** 決まった値を順に返す乱数（最後の値を繰り返す） */
const seq = (...v) => {
  let i = 0;
  return () => v[Math.min(i++, v.length - 1)];
};
/** RoomCharacter.update と同じ順序の 1 フレーム：mixer.update → ProceduralBlink / EyeRestGuard → SleepVisual.afterMixer */
function frame({ mixer, proc, guard, sv }, dt) {
  mixer?.update(dt);
  proc?.update(dt, sv.blinkAllowed);
  guard?.update();
  sv.afterMixer();
}

/* ====================================================================== */
/* A（ハチワレ猫）                                                         */
/* ====================================================================== */
const CAT = readGlb('models/characters/hachiware_cat.glb');
function catRig({ fix }) {
  const mesh = meshFromGlb(CAT, 0, 'CatBody');
  const scene = new THREE.Group();
  scene.add(mesh);
  if (fix) openEyesAtLoad(scene); // characters.js：mixer を作る前
  const mixer = new THREE.AnimationMixer(scene);
  const idle = mixer.clipAction(weightTracks(CAT, 'idle', 'CatBody'));
  const blink = mixer.clipAction(weightTracks(CAT, 'blink', 'CatBody'));
  blink.setLoop(THREE.LoopOnce, 1);
  const walk = mixer.clipAction(new THREE.AnimationClip('Walk', 1, [new THREE.VectorKeyframeTrack('CatBody.position', [0, 1], [0, 0, 0, 0, 0, 0])])); // Walk は morph を動かさない
  idle.play();
  mixer.update(0.05); // characters.js と同じ（読み込み直後）
  const sv = new SleepVisual(null, 0.5);
  sv.bindModel(findEyeMorphs(scene), { blink });
  const guard = fix ? new EyeRestGuard(sv, { idle }, blink) : null; // characters.js と同じ（A だけ）
  return { mesh, mixer, idle, blink, walk, sv, guard, inf: mesh.morphTargetInfluences };
}
const closed = (inf) => inf[0] >= 0.9 || (inf[1] >= 0.9 && inf[2] >= 0.9);
const open = (inf) => inf[0] <= 0.05 && inf[1] <= 0.05 && inf[2] <= 0.05;
function walkStart(r) {
  r.walk.reset().play();
  r.idle.stop(); // characters.js setWalking(on, 0)
}

test('A asset：mesh の既定 weight は [blink 0, blink_L 1, blink_R 1]（＝閉じた目）。idle と blink clip だけが blink を動かし、Walk は動かさない', () => {
  assert.deepEqual(CAT.json.meshes[0].extras.targetNames, ['blink', 'blink_L', 'blink_R']);
  assert.deepEqual(CAT.json.meshes[0].weights, [0, 1, 1]);
  const withWeights = CAT.json.animations.filter((a) => a.channels.some((c) => c.target.path === 'weights')).map((a) => a.name);
  assert.deepEqual(withWeights.sort(), ['blink', 'idle']);
  assert.deepEqual(BLINK_PROFILES.cat, { openEyesAtLoad: true });
});

test('A 原因の再現：補正なしでは、歩いて idle が止まると mixer が既定値（閉じた目）へ戻し、blink clip の間だけ目が開く', () => {
  const r = catRig({ fix: false });
  assert.ok(open(r.inf), 'idle 中は開いている');
  walkStart(r);
  r.mixer.update(0.1);
  assert.ok(closed(r.inf), '歩くと閉じる（旧挙動）');
  r.blink.reset().play();
  r.mixer.update(0.01);
  assert.ok(open(r.inf), 'blink clip の最初で開く（反転して見えていた）');
});

test('A 修正後：awake の通常 = 開眼（idle 中・歩行中）、blink 中 = 閉眼、blink 終了 = 開眼', () => {
  const r = catRig({ fix: true });
  assert.ok(open(r.inf), 'idle');
  walkStart(r);
  for (let i = 0; i < 10; i++) frame(r, 0.1);
  assert.ok(open(r.inf), '歩行中も開いている');
  r.blink.reset().play();
  frame(r, 0.15); // blink clip：0.13〜0.2 s が閉じた目
  assert.ok(closed(r.inf), 'blink 中は閉じる');
  frame(r, 0.4);
  assert.ok(open(r.inf), 'blink 終了で開く');
  // idle に戻っても開いている（idle の中の瞬きの時間以外）
  r.idle.reset().play();
  r.walk.stop();
  r.idle.time = 0.5;
  frame(r, 0);
  assert.ok(open(r.inf));
});

test('A sleep：閉眼を保持（歩行中に瞬きの途中で sleeping → 部屋で idle に戻って idle が blink の weight を書いても）→ wake で開眼・瞬き再開', () => {
  const r = catRig({ fix: true });
  walkStart(r);
  r.blink.reset().play();
  frame(r, 0.05); // 廊下を歩いていて、瞬きの途中で sleeping（schedule の境目）
  r.sv.setSleeping(true);
  assert.equal(r.blink.isRunning(), false, '途中の瞬きを止める');
  assert.equal(r.sv.blinkAllowed, false, 'sleeping 中は blink clip を鳴らさない（characters.js の update）');
  // 部屋（Room 3）へ：setWalking(false) → idle（idle は 4 s ごとに blink を 1 まで動かす）
  r.idle.reset().play();
  r.walk.stop();
  for (let i = 0; i < 120; i++) {
    frame(r, 1 / 15); // 8 s = idle 2 周
    assert.equal(r.inf[0], 1, `sleeping ${i}`);
    assert.ok(r.inf[1] === 0 && r.inf[2] === 0, '片目の morph は 0（閉じすぎない）');
  }
  r.sv.setSleeping(false);
  r.idle.time = 0.5; // idle の中の瞬きではない時刻
  frame(r, 0);
  assert.ok(open(r.inf), 'wake = 開眼');
  assert.equal(r.sv.blinkAllowed, true);
  // wake 後、idle の 1 周（4.03 s）の中で瞬きがあり、その後また開く
  let sawClosed = false;
  for (let i = 0; i < 4.1 * 30; i++) {
    frame(r, 1 / 30);
    if (r.inf[0] >= 0.99) sawClosed = true;
  }
  assert.ok(sawClosed, 'wake 後に瞬きが再開（idle の瞬き）');
  r.idle.time = 0.5;
  frame(r, 0);
  assert.ok(open(r.inf));
  // 歩き出しても開いたまま・blink clip で閉じる
  walkStart(r);
  frame(r, 0.3);
  assert.ok(open(r.inf), '歩行中は開眼');
  r.blink.reset().play();
  frame(r, 0.15);
  assert.ok(closed(r.inf), '歩行中の瞬き');
  frame(r, 0.4);
  assert.ok(open(r.inf));
});

test('A：EyeRestGuard が必要な理由（mixer が sleeping 中の閉じた目を「元の値」として覚え直す経路）と、ガードで開眼を保つこと', () => {
  for (const withGuard of [false, true]) {
    const r = catRig({ fix: true });
    if (!withGuard) r.guard = null;
    walkStart(r);
    frame(r, 0.1);
    r.sv.setSleeping(true); // 歩行中に sleeping（blink は止まる → 目を動かす action が 0）
    frame(r, 0.1);
    r.idle.reset().play(); // 部屋で idle（この瞬間の閉じた目を mixer が覚える）
    r.walk.stop();
    for (let i = 0; i < 20; i++) frame(r, 0.1);
    r.sv.setSleeping(false);
    walkStart(r); // 起きて、また歩く
    for (let i = 0; i < 10; i++) frame(r, 0.1);
    if (withGuard) assert.ok(open(r.inf), 'ガードあり：歩行中は開眼');
    else assert.ok(closed(r.inf), 'ガードなし：mixer が覚えた閉じた目へ戻る（読み込み時の補正だけでは足りない）');
  }
});

/* ====================================================================== */
/* Y（犬）・リンさん：ProceduralBlink                                       */
/* ====================================================================== */
const DOG = readGlb('models/characters/dog.glb');
const RIN = readGlb('models/characters/rin.glb');

test('Y・リンさん asset：瞬きを動かす clip が無い（Y：weights チャンネル 0・リンさん：clip 0）。既定の顔は開いた目（weights 0）', () => {
  assert.equal(DOG.json.animations.flatMap((a) => a.channels).filter((c) => c.target.path === 'weights').length, 0);
  assert.ok(DOG.json.meshes[0].extras.targetNames.includes('Blink'));
  assert.ok(DOG.json.meshes[0].weights.every((w) => w === 0));
  assert.equal((RIN.json.animations ?? []).length, 0);
  const rinMeshes = RIN.json.meshes.filter((m) => m.extras?.targetNames?.includes('blink'));
  assert.deepEqual(rinMeshes.map((m) => m.name).sort(), ['EyelidCover.001', 'Head', 'MouthInner_v217', 'MouthLine_v217'].sort());
  for (const m of rinMeshes) assert.ok((m.weights ?? []).every((w) => w === 0));
  assert.deepEqual(BLINK_PROFILES.dog, { procedural: true });
  assert.deepEqual(BLINK_PROFILES.rin, { procedural: true });
});

function procRig(g, meshSpecs) {
  const scene = new THREE.Group();
  const meshes = meshSpecs.map(([i, n]) => {
    const m = meshFromGlb(g, i, n);
    scene.add(m);
    return m;
  });
  const sv = new SleepVisual(null, 0.5);
  sv.bindModel(findEyeMorphs(scene));
  return { scene, meshes, sv };
}
const dogRig = (rng) => {
  const r = procRig(DOG, [[0, 'ShibaBody_1']]);
  r.proc = new ProceduralBlink(r.sv.morphs, { rng });
  r.main = () => r.meshes[0].morphTargetInfluences[r.meshes[0].morphTargetDictionary.Blink];
  return r;
};
const rinRig = (rng) => {
  const idx = RIN.json.meshes.map((m, i) => [i, m]).filter(([, m]) => m.extras?.targetNames?.includes('blink')).map(([i, m]) => [i, m.name]);
  const r = procRig(RIN, idx);
  r.proc = new ProceduralBlink(r.sv.morphs, { rng });
  r.all = () => r.meshes.map((m) => m.morphTargetInfluences[m.morphTargetDictionary.blink]);
  r.main = () => Math.min(...r.all());
  return r;
};
/** dt 刻みで t 秒進め、weight の列を返す */
function run(r, secs, dt = 1 / 60) {
  const w = [];
  for (let t = 0; t < secs; t += dt) {
    frame(r, dt);
    w.push(r.main());
  }
  return w;
}

for (const [who, rig] of [['Y', dogRig], ['リンさん', rinRig]]) {
  test(`${who}：awake の通常 = 開眼・数秒おきに瞬き（閉じる → 開く）・瞬き終了 = 開眼`, () => {
    const r = rig(seq(0.5)); // すべて中央値：最初 1.55s・間隔 4.5s・閉じる 0.1・保持 0.045・開く 0.125・二度瞬きなし（0.5 ≥ 0.12）
    assert.equal(r.main(), 0, '読み込み直後は開眼');
    const w = run(r, 20);
    const closedFrames = w.filter((x) => x >= 0.999).length;
    const openFrames = w.filter((x) => x <= 0.001).length;
    assert.ok(openFrames / w.length > 0.9, `大半は開眼 ${openFrames}/${w.length}`);
    assert.ok(closedFrames >= 4, '瞬きで閉じる');
    assert.equal(r.proc.blinks, 4, '20 s で 4 回（最初 1.55 s、以後は瞬きの終わりから 4.5 s ＝ 周期 4.77 s）');
    assert.equal(w.at(-1), 0, '最後は開眼');
    // 閉じている時間は 1 回 0.045〜0.06 s 程度（保持）+ 補間。瞬き 1 回の全体は 0.21〜0.33 s
    let longest = 0, cur = 0;
    for (const x of w) { cur = x > 0.001 ? cur + 1 : 0; longest = Math.max(longest, cur); }
    assert.ok(longest / 60 >= 0.2 && longest / 60 <= 0.34, `1 回の瞬き ${longest / 60}s`);
    if (who === 'リンさん') assert.ok(r.all().every((v) => v === 0), '4 つの mesh すべて開眼');
  });

  test(`${who}：瞬きの間隔は固定ではない（乱数で 2.5〜6.5 s）・二度瞬きはまれ`, () => {
    const gaps = (rng) => {
      const r = rig(rng);
      const starts = [];
      let prev = 0;
      for (let i = 0; i < 60 * 40; i++) {
        frame(r, 1 / 60);
        if (r.proc.blinks !== prev) { starts.push(i / 60); prev = r.proc.blinks; }
      }
      return starts.slice(1).map((s, k) => s - starts[k]);
    };
    const a = gaps(seq(0.1, 0.5, 0.5, 0.5, 0.9));
    const b = gaps(seq(0.1, 0.5, 0.5, 0.5, 0.1));
    assert.notDeepEqual(a.map((x) => x.toFixed(2)), b.map((x) => x.toFixed(2)), '乱数で間隔が変わる');
    for (const g of a) assert.ok(g >= BLINK_TIMING.waitMin && g <= BLINK_TIMING.waitMax + 0.4, `gap ${g}`);
    // 二度瞬き：rng < 0.12 のとき、次の瞬きまで 0.12〜0.25 s
    const r = rig(seq(0.5, 0.5, 0.5, 0.5, 0.05, 0.5));
    let t = 0;
    const starts = [];
    let prev = 0;
    while (t < 3) { frame(r, 1 / 120); t += 1 / 120; if (r.proc.blinks !== prev) { starts.push(t); prev = r.proc.blinks; } }
    assert.equal(starts.length, 2, '二度瞬き');
    assert.ok(starts[1] - starts[0] < 0.25 + BLINK_TIMING.closeMax + BLINK_TIMING.holdMax + BLINK_TIMING.openMax + 0.02);
  });

  test(`${who}：sleep = 閉眼を保持（瞬きの途中でも・forceBlink しても開かない）→ wake で開眼・瞬き再開`, () => {
    const r = rig(seq(0.5));
    r.proc.forceBlink();
    frame(r, 0.05); // 瞬きの途中
    assert.ok(r.main() > 0 && r.main() < 1);
    r.sv.setSleeping(true);
    frame(r, 1 / 60);
    for (let i = 0; i < 600; i++) {
      if (i % 100 === 0) r.proc.forceBlink();
      frame(r, 1 / 60);
      assert.equal(r.main(), 1, `sleeping ${i}`);
    }
    assert.equal(r.proc.weight, 0, '瞬きの状態は捨てた');
    assert.equal(r.sv.eyesClosed, true);
    const before = r.proc.blinks;
    r.sv.setSleeping(false);
    frame(r, 1 / 60);
    assert.equal(r.main(), 0, 'wake 直後 = 開眼（古い weight が残らない）');
    const w = run(r, 4);
    assert.ok(r.proc.blinks > before, 'wake 後に瞬きが再開');
    assert.ok(w.some((x) => x >= 0.999) && w.at(-1) === 0);
  });
}

test('awake → sleeping：瞬きの途中（閉じかけ・保持・開きかけ）のどこでも、次のフレームから閉眼で固定', () => {
  for (const at of [0.02, 0.1, 0.13, 0.2]) {
    const r = dogRig(seq(0.5));
    r.proc.forceBlink();
    frame(r, at);
    r.sv.setSleeping(true);
    assert.equal(r.main(), 1, `setSleeping の時点で閉眼 (${at})`);
    frame(r, 1 / 60);
    assert.equal(r.main(), 1);
  }
});

test('culling：見えない間は update しない（タイマーが止まる）→ 再表示で続きから瞬き。NaN / Infinity にならない', () => {
  const r = dogRig(seq(0.5));
  run(r, 1.0); // 最初の瞬きは 1.55 s
  const next = r.proc.nextIn - r.proc._t;
  // 30 s 見えない（update を呼ばない）
  assert.equal(r.proc.blinks, 0);
  const w = run(r, next + 0.3);
  assert.equal(r.proc.blinks, 1, '再表示後、残りの待ち時間で瞬く');
  assert.equal(w.at(-1), 0);
  // 極端な dt・0
  for (const dt of [0, 1e-6, 5, 120, 0.016]) {
    frame(r, dt);
    assert.ok(Number.isFinite(r.main()) && r.main() >= 0 && r.main() <= 1, `dt ${dt}`);
  }
});

test('軽量：毎フレーム mesh を探さない（morph は読み込み時の 1 回だけ）・10 万フレームが短時間', () => {
  const r = rinRig(seq(0.3));
  let traversals = 0;
  for (const m of r.meshes) m.traverse = () => { traversals++; };
  r.scene.traverse = () => { traversals++; };
  const t0 = performance.now();
  for (let i = 0; i < 100000; i++) r.proc.update(1 / 60, true);
  const ms = performance.now() - t0;
  assert.equal(traversals, 0);
  assert.ok(ms < 2000, `${ms} ms`); // 1 フレーム数 µs（上限は CI の遅さを見込んで大きめ）
});

test('他の住人（C・S・H・D・Sy・M）は変更なし：BLINK_PROFILES は A・Y・リンさんだけ・GLB の既定の顔は開いた目・clip の瞬きの経路はそのまま', () => {
  assert.deepEqual(Object.keys(BLINK_PROFILES).sort(), ['cat', 'dog', 'rin']);
  const others = { monkey: 'Expr_Blink', squirrel: 'Expr_Blink', duck: 'Expr_Blink', baby_tiger: 'blink', rabbit: 'blink', kouma: 'blink' };
  for (const [f, clip] of Object.entries(others)) {
    const g = readGlb(`models/characters/${f}.glb`);
    assert.ok(g.json.animations.some((a) => a.name === clip), `${f} ${clip}`);
    for (const m of g.json.meshes) assert.ok((m.weights ?? []).every((w) => w === 0), `${f} ${m.name} 既定の顔`);
  }
  const src = readFileSync(root + 'js/interior/characters.js', 'utf8');
  assert.match(src, /const blink = pick\(\['Expr_Blink', 'blink'\]\);/);
  assert.match(src, /u\.blinkIn = 2\.5 \+ Math\.random\(\) \* 3\.5;/);
  // 順序：mixer → ProceduralBlink → SleepVisual（sleeping が最優先）
  assert.match(src, /u\.mixer\?\.update\(dt\);\s*\n\s*this\.procBlink\?\.update\(dt, this\.sleepVis\.blinkAllowed\);[^\n]*\n\s*this\.eyeGuard\?\.update\(\);[^\n]*\n\s*this\.sleepVis\.afterMixer\(\);/);
  // EyeRestGuard・openEyesAtLoad は A（openEyesAtLoad の profile）だけ、ProceduralBlink は Y・リンさんだけ
  assert.match(src, /if \(BLINK_PROFILES\[this\.id\]\?\.openEyesAtLoad\) this\.eyeGuard = new EyeRestGuard/);
  assert.match(src, /if \(BLINK_PROFILES\[this\.id\]\?\.procedural\) this\.procBlink = new ProceduralBlink/);
  // A の補正は mixer を作る前（_seatAnimal の前）
  const i = src.indexOf('openEyesAtLoad(root)'), j = src.indexOf("this._seatAnimal(holder, yawed, root, gltf.animations ?? [])");
  assert.ok(i > 0 && j > i);
});

test('openEyesAtLoad：blink 系の morph だけを 0 にする（ほかの表情の morph は触らない）', () => {
  const g = new THREE.Group();
  const m = new THREE.Mesh();
  m.morphTargetDictionary = { blink: 0, blink_L: 1, blink_R: 2, Smile: 3, blinkLeft: 4 };
  m.morphTargetInfluences = [0.2, 1, 1, 0.7, 1];
  g.add(m);
  assert.equal(openEyesAtLoad(g), 4);
  assert.deepEqual(m.morphTargetInfluences, [0, 0, 0, 0.7, 0]);
  assert.equal(openEyesAtLoad(g), 0, '2 回目は何もしない');
});
