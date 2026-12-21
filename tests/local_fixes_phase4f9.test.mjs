// 【Phase 4F-9】局所修正 3 点の回帰テスト（node --test tests/local_fixes_phase4f9.test.mjs）
//   1. 朝モードの太陽（車窓のにじみ・室内の光）が進行方向の左（+Z = 左舷）にある。昼・夕・夜は従来値のまま
//   2. Journey Progress の Today：再生中は車両の補間 km と同じ進捗でカウントアップし、終了時に今日の km へ着地
//   3. 150 km 付近（fuji_right）の愛鷹の山並み：富士山の裾野に山すそが隠れない（実 mesh の raycast）。富士山は不変
//   three.js は importmap の代わりに resolve hook で js/vendor へ向ける（production code は変えない）
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BASE = JSON.stringify(new URL('../js/vendor/', import.meta.url).href);
register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(s, c, next) {
  if (s === 'three') return next(new URL('three.module.js', ${BASE}).href, c);
  if (s.startsWith('three/addons/')) return next(new URL('addons/' + s.slice(13), ${BASE}).href, c);
  return next(s, c);
}`));

const THREE = await import('three');
const { ROOM_LOOKS } = await import('../js/interior/looks.js');
const { TRAIN_DIR, SCENERY } = await import('../js/interior/scenery.js');
const { RANGES, SceneryThemes } = await import('../js/interior/scenerythemes.js');
const LF = await import('../js/interior/scenerylandforms.js');
const { todayCounterKm, ProgressHud } = await import('../js/progress.js');
const { VehicleSystem } = await import('../js/vehicles.js');
const { displayKm } = await import('../js/route.js');

const read = (p) => readFileSync(fileURLToPath(new URL(`../${p}`, import.meta.url)), 'utf8');

/* ====================================================================== */
/* 1. 朝の太陽                                                              */
/* ====================================================================== */
// 車内座標：進行方向 forward = (TRAIN_DIR, 0, 0)、上 = +Y。右 = forward × up
const FORWARD = new THREE.Vector3(TRAIN_DIR, 0, 0);
const RIGHT = new THREE.Vector3().crossVectors(FORWARD, new THREE.Vector3(0, 1, 0));

test('座標系：列車は -X へ進み、右 = -Z（右舷 facing -1 = 個室・View Room の大きな窓）、左 = +Z（facing +1）', () => {
  assert.equal(TRAIN_DIR, -1);
  assert.deepEqual(RIGHT.toArray().map((v) => Math.round(v) + 0), [0, 0, -1]);
  const train = read('js/interior/train.js');
  assert.match(train, /\{ facing: -1, z0: -WALL, xc: 4 \}, \/\/ 右舷/);
  assert.match(train, /\{ facing: 1, z0: CORRIDOR\.z1 \+ WALL, xc: 4, lite: true \}, \/\/ 左舷/);
  // 船は TrainInterior を継承し、同じ ROOM_LOOKS・同じ向き（facing -1 = 右舷）の景色を使う
  const ship = read('js/interior/ship.js');
  assert.match(ship, /class ShipInterior extends TrainInterior/);
  assert.match(ship, /\{ facing: -1, z0: HULL\.z0, xc: 4 \}, \/\/ 右舷/);
  assert.match(ship, /\{ facing: 1, z0: HULL\.z1, xc: 4 \}, \/\/ 左舷/);
  assert.doesNotMatch(ship, /sunGlow|sunDir/); // 船だけの太陽の上書きは無い
});

test('朝：太陽のにじみ（車窓の空のスプライト）と室内の光の向きが、どちらも進行方向の左（右の窓には出ない）', () => {
  const M = ROOM_LOOKS.morning;
  for (const [name, dir] of [['sunGlow.dir', M.sunGlow.dir], ['sunDir', M.sunDir]]) {
    assert.ok(Number.isFinite(dir.x) && Number.isFinite(dir.y) && Number.isFinite(dir.z), name);
    assert.ok(dir.dot(RIGHT) < -0.5, `${name} は左側（dot(right) = ${dir.dot(RIGHT).toFixed(3)}）`);
    assert.ok(dir.y > 0, `${name} は地平線より上`);
    assert.ok(Math.abs(dir.length() - 1) < 1e-6, `${name} は正規化済み`);
  }
  // scenery.applyLook と同じ式で置いたスプライトの位置：左舷（+Z）の空。右舷の景色の側（z < 0）には無い
  const p = M.sunGlow.dir.clone().multiplyScalar(SCENERY.skyR * 0.85);
  assert.ok(p.z > 0, `glow z = ${p.z}`);
  // 朝（日出〜10 時）の太陽の方位は東南東〜南南東（≒ 105〜150°）。南西（225°）へ進む列車からは左 75〜120°
  for (const [name, dir] of [['sunGlow.dir', M.sunGlow.dir], ['sunDir', M.sunDir]]) {
    const leftDeg = (Math.atan2(-dir.dot(RIGHT), dir.dot(FORWARD)) * 180) / Math.PI; // 進行方向から左回りの角度
    assert.ok(leftDeg >= 75 && leftDeg <= 120, `${name}: 進行方向から左 ${leftDeg.toFixed(1)}°`);
  }
  // 窓からの床の光だまり（右舷の窓）は朝は出ない：train._layoutSunPatch の奥行き clamp(-d.z * k, 0, …) = 0
  assert.ok(-M.sunDir.z <= 0);
});

test('昼・夕方・夜の太陽は従来値のまま（朝だけを直した。夕方は左へ固定していない）', () => {
  const v = (x, y, z) => new THREE.Vector3(x, y, z).normalize();
  const same = (a, b, tag) => assert.ok(a.distanceTo(b) < 1e-9, `${tag}: ${a.toArray()} vs ${b.toArray()}`);
  same(ROOM_LOOKS.day.sunDir, v(-0.35, 1.0, -0.8), 'day.sunDir');
  same(ROOM_LOOKS.day.sunGlow.dir, v(0.3, 0.55, -1), 'day.sunGlow');
  assert.equal(ROOM_LOOKS.day.sunGlow.opacity, 0);
  same(ROOM_LOOKS.evening.sunDir, v(0.75, 0.22, -0.62), 'evening.sunDir');
  same(ROOM_LOOKS.evening.sunGlow.dir, v(0.65, 0.06, -1), 'evening.sunGlow');
  assert.ok(ROOM_LOOKS.evening.sunGlow.dir.dot(RIGHT) > 0, '夕日は右側（従来どおり）');
  same(ROOM_LOOKS.night.sunDir, v(-0.2, 1.0, -0.6), 'night.sunDir');
  same(ROOM_LOOKS.night.sunGlow.dir, v(-0.2, 0.55, -1), 'night.sunGlow');
  // 朝の色・強さ・大きさは変えていない
  const M = ROOM_LOOKS.morning;
  assert.equal(M.sunGlow.color.getHexString(), 'ffd9a0');
  assert.equal(M.sunGlow.opacity, 0.75);
  assert.equal(M.sunGlow.size, 3200);
  assert.equal(M.sun, 1.7);
  assert.equal(M.sunColor.getHexString(), 'ffe2bc');
});

test('景観 preset ごとの太陽の上書きは無い（大都会を含むすべての preset・列車・船が同じ朝の向きを使う）', () => {
  for (const f of ['js/interior/scenerythemes.js', 'js/interior/scenerylandforms.js', 'js/interior/scenery.js', 'js/sceneryplan.js']) {
    const src = read(f);
    assert.doesNotMatch(src, /sunGlow\s*[:=]|sunDir\s*[:=]/, f);
  }
  assert.match(read('js/interior/scenery.js'), /this\.glow\.position\.copy\(sg\.dir\)\.multiplyScalar\(SCENERY\.skyR \* 0\.85\)/);
});

test('MAP 側の朝（世界座標 +X = 東、-Z = 北）は従来どおり東寄り（今回は変更しない）', () => {
  assert.match(read('js/timeofday.js'), /sunColor: c\('#ffe6c4'\), sun: 2\.05, sunDir: v3\(0\.85, 0\.62, -0\.32\)/);
});

/* ====================================================================== */
/* 2. Journey Progress の Today                                            */
/* ====================================================================== */
test('todayCounterKm：yesterday + (today − yesterday) × progress を [yesterday, today] に収める', () => {
  for (const u of [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1]) assert.equal(todayCounterKm(5, 15, 5 + 10 * u), 5 + 10 * u);
  assert.equal(todayCounterKm(5, 15, -3), 5);
  assert.equal(todayCounterKm(5, 15, 99), 15);
  // yesterday == today：カウントしない
  assert.equal(todayCounterKm(15, 15, 3), 15);
  assert.equal(todayCounterKm(15, 15, NaN), 15);
  // today < yesterday：逆向きでも範囲内（暴走しない）
  assert.equal(todayCounterKm(15, 5, 10), 10);
  assert.equal(todayCounterKm(15, 5, 99), 15);
  assert.equal(todayCounterKm(15, 5, -99), 5);
  // NaN / Infinity
  for (const bad of [NaN, Infinity, -Infinity, undefined, null]) {
    assert.equal(todayCounterKm(5, 15, bad), 15, String(bad));
    assert.ok(Number.isFinite(todayCounterKm(bad, 15, 10)), `prev=${bad}`);
    assert.ok(Number.isFinite(todayCounterKm(5, bad, 10)), `cur=${bad}`);
    assert.ok(Number.isFinite(todayCounterKm(bad, bad, bad)), `all=${bad}`);
  }
  assert.equal(todayCounterKm(5, Infinity, 10), 5);
});

/** ProgressHud の DOM の必要な部分だけ（textContent / classList / setAttribute） */
function fakeHud() {
  const nodes = {};
  const node = (k) => (nodes[k] ??= { textContent: '–', hidden: false, title: '', dataset: {}, classList: { toggle() {}, add() {}, remove() {} }, setAttribute() {}, focus() {} });
  const hud = Object.create(ProgressHud.prototype);
  hud.el = node('root');
  hud.$ = (sel) => node(sel);
  hud.$miniKm = node('mini');
  hud._last = {};
  hud.guide = null;
  return { hud, today: () => node('.dht-hud__today b').textContent, mini: () => node('mini').textContent, nodes };
}
const plan0 = { ship: { active: false }, train: { moving: true } };

test('ProgressHud.setTodayLive：再生中は補間 km、再生していなければ今日の km（着地）。setProgress 前は触らない', () => {
  const { hud, today } = fakeHud();
  hud.setLoading();
  hud.setTodayLive(10, true);
  assert.equal(today(), '…', '進捗の取得前は何もしない');
  hud.setProgress({ previousKm: 5, currentKm: 15 }, plan0, 'url');
  assert.equal(today(), '15', '再生前は今日の km');
  hud.setTodayLive(5, true);
  assert.equal(today(), '5');
  hud.setTodayLive(9.6, true);
  assert.equal(today(), '10');
  hud.setTodayLive(14.2, true);
  assert.equal(today(), '14');
  hud.setTodayLive(14.2, false); // 再生終了 → 今日の km へ正確に
  assert.equal(today(), '15');
  // 再表示の setProgress 後も（_last の記憶が古くならない）
  hud.setTodayLive(6, true);
  hud.setProgress({ previousKm: 5, currentKm: 15 }, plan0, 'url');
  assert.equal(today(), '15');
  hud.setTodayLive(6, true);
  assert.equal(today(), '6');
});

/**
 * 実際の VehicleSystem（play / update / onLive / easeInOutCubic）を回し、main.js と同じ結線で HUD を更新する。
 * 画面配置（_place / _tag）だけ差し替え。毎フレーム Today の数字 = round(列車・船の補間 km) を確かめる。
 */
function runJourney(prevKm, curKm, { dt = 1 / 60 } = {}) {
  const v = new VehicleSystem({});
  const obj = (kind) => ({ userData: { kind, km: null }, visible: false });
  v.train = obj('train');
  v.ship = obj('ship');
  v.setJourney({ segments: [], transferKm: 1325.9, totalKm: 2060.9 });
  v._place = () => 0;
  v._tag = () => {};
  const { hud, today, mini } = fakeHud();
  v.onLive = (km) => {
    hud.setLive(km);
    hud.setTodayLive(km, v.playing);
  };
  const plan = v.setProgress({ previousKm: prevKm, currentKm: curKm });
  hud.setProgress({ previousKm: prevKm, currentKm: curKm }, plan, 'url');
  const before = today();
  v.play(0.2);
  const frames = [];
  const cam = { projectionMatrix: { elements: [0, 0, 0, 0, 0, 1] } };
  for (let i = 0; i < 60 * 30 && (frames.length === 0 || v.playing); i++) {
    v.update(cam, dt, 800, 1200);
    const seg = v.anim?.timeline.find((s) => v.anim.t >= s.t0 && v.anim.t <= s.t1);
    const vehKm = seg && seg.kind !== 'transfer' ? (seg.kind === 'train' ? v.train : v.ship).userData.km : null;
    frames.push({ text: today(), live: v.liveKm, vehKm, phase: seg?.kind ?? (v.playing ? 'wait' : 'end'), playing: v.playing });
    if (!v.anim) break;
  }
  return { before, frames, after: today(), mini: mini(), plan, v };
}

test('列車（5 → 15 km）：再生中は 5, 6, … 15 と車両と同じ進捗で増え、終了時に 15 で止まる', () => {
  const { before, frames, after, mini } = runJourney(5, 15);
  assert.equal(before, '15', '再生前：Yesterday 5 → Today 15');
  const shown = frames.map((f) => Number(f.text));
  assert.equal(shown[0], 5, '再生直後は昨日の km から');
  for (let i = 1; i < shown.length; i++) assert.ok(shown[i] >= shown[i - 1], `単調増加 frame ${i}`);
  const distinct = [...new Set(shown)];
  assert.deepEqual(distinct, [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
  for (const f of frames) {
    if (f.playing && f.vehKm != null) assert.equal(f.text, String(displayKm(f.vehKm)), `数字 = 車両の補間位置（${f.vehKm}）`);
    assert.ok(Number.isFinite(Number(f.text)));
  }
  assert.equal(after, '15');
  assert.equal(frames.at(-1).playing, false);
  assert.equal(mini, '15', '最小化表示（今日の km）は従来どおり最終値');
});

test('船（1400 → 1415 km）・列車→船をまたぐ日（1320 → 1335 km）も同じ。終了時に今日の km へ着地', () => {
  for (const [a, b] of [[1400, 1415], [1320, 1335]]) {
    const { frames, after, plan } = runJourney(a, b);
    const num = (t) => Number(t.replace(/,/g, ''));
    const shown = frames.map((f) => num(f.text));
    assert.equal(shown[0], a);
    for (let i = 1; i < shown.length; i++) assert.ok(shown[i] >= shown[i - 1], `${a}→${b} 単調 frame ${i}`);
    assert.deepEqual([...new Set(shown)], Array.from({ length: b - a + 1 }, (_, i) => a + i), `${a}→${b} 1 km ずつ`);
    for (const f of frames) if (f.playing && f.vehKm != null) assert.equal(num(f.text), displayKm(f.vehKm));
    assert.equal(num(after), b, `${a}→${b} 終了`);
    if (a < 1325.9 && b > 1325.9) {
      // 乗換区間（transfer）は 1325.9 km（列車の終点）で止まって見える
      const mid = frames.filter((f) => f.phase === 'transfer');
      assert.ok(mid.length > 0 && mid.every((f) => num(f.text) === 1326), 'transfer 中は 1,326');
      assert.ok(plan.train.moving && plan.ship.moving);
    }
  }
});

test('yesterday == today：アニメーションしない（数字は今日の km のまま）', () => {
  const { before, frames, after } = runJourney(15, 15);
  assert.equal(before, '15');
  assert.ok(frames.every((f) => f.text === '15'));
  assert.equal(after, '15');
});

test('today < yesterday・範囲外・Journey Complete：NaN / Infinity にならず、最後は今日の km', () => {
  const r1 = runJourney(15, 5);
  for (const f of r1.frames) {
    const n = Number(f.text);
    assert.ok(Number.isFinite(n) && n >= 5 && n <= 15, f.text);
  }
  assert.equal(r1.after, '5');
  // Journey Complete（終点 2060.9 を越える今日の km）：車両は終点で止まり、数字は最後に今日の km（従来どおり）
  const r2 = runJourney(2050, 2062);
  for (const f of r2.frames) assert.ok(Number.isFinite(Number(f.text.replace(/,/g, ''))), f.text);
  assert.equal(r2.after, (2062).toLocaleString('ja-JP'));
  assert.equal(r2.frames[0].text, (2050).toLocaleString('ja-JP'));
});

test('main.js の結線：onLive で setLive（電光掲示板）に加え setTodayLive(km, vehicles.playing)', () => {
  const main = read('js/main.js');
  assert.match(main, /vehicles\.onLive = \(km\) => \{\s*hud\.setLive\(km\);\s*hud\.setTodayLive\(km, vehicles\.playing\);/);
});

/* ====================================================================== */
/* 3. 富士山の手前の山並み（愛鷹）の接地                                    */
/* ====================================================================== */
// 景色の座標：右舷（facing -1）の z(d) = z0 − d、z0 = -WALL（-0.12）、xc = 4、cy = cityY = -45
const Z0 = -0.12;
const zf = (d) => Z0 - d;
const CY = -45;
const XC = 4;
const PADDY_Y = CY + 1.2; // theme-paddy（-43.8）

function fujiOpts() {
  const m = read('js/interior/scenerythemes.js').match(/name === 'bg:mt_fuji'\) it\.objs\.push\(LF\.buildFuji\(this, z, cy, xc, (\{[^}]*\})\)\)/);
  assert.ok(m, 'bg:mt_fuji の呼び出し');
  return Function(`return (${m[1]});`)();
}
function fakeTheme() {
  return { mats: { far: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }) }, sc: { group: new THREE.Group() } };
}
const buildRange = (spec) => {
  const th = fakeTheme();
  const m = SceneryThemes.prototype._island.call(th, zf, CY, XC + spec.dx, spec, !!spec.island);
  m.updateMatrixWorld(true);
  return m;
};
const OLD_ASHITAKA = { L: 10000, H: 560, d: 6400, dx: 5600, peaks: 5, flat: 0.3, seed: 51, cTop: '#4d6688', cBot: '#7690ac' };

test('富士山本体（bg:mt_fuji）の形・位置・大きさ・雪の式は変えていない', () => {
  assert.deepEqual(fujiOpts(), { d: 8600, H: 1330, R: 7600, zs: 0.4, dx: -600 });
  const src = read('js/interior/scenerylandforms.js');
  assert.match(src, /const p = 2\.05; \/\/ 裾野の広がり/);
  assert.match(src, /pts\.push\(new THREE\.Vector2\(o\.R \* 1\.02, -40\)\);/);
  assert.match(src, /const base = new THREE\.Color\('#9db0cb'\);\n  const top = new THREE\.Color\('#7f95b8'\);/);
  assert.match(read('js/interior/scenerythemes.js'), /mt_fuji: \['bg:mt_fuji', 'bg:ashitaka', 'bg:tenshi'\]/);
  const t = RANGES.tenshi;
  assert.deepEqual([t.L, t.H, t.d, t.dx], [11000, 300, 9500, -9500], '左遠くの低い山並みも不変');
});

/** View Room から愛鷹の山すそ（田畑の地面のすぐ上）へ視線を投げ、最初に当たるのが愛鷹か（富士の裾野に隠れていないか） */
function footOcclusion(spec) {
  const fuji = LF.buildFuji(fakeTheme(), zf, CY, XC, fujiOpts());
  fuji.updateMatrixWorld(true);
  const range = buildRange(spec);
  const ray = new THREE.Raycaster();
  const results = [];
  for (const eye of [new THREE.Vector3(-11, 1.6, 1.4), new THREE.Vector3(-3, 1.6, 0.8), new THREE.Vector3(9, 1.6, 0.8)]) {
    const x0 = XC + spec.dx - spec.L * 0.42;
    const x1 = XC + spec.dx + spec.L * 0.42;
    for (let i = 0; i <= 40; i++) {
      const x = x0 + ((x1 - x0) * i) / 40;
      for (const hy of [2, 12]) {
        const target = new THREE.Vector3(x, PADDY_Y + hy, zf(spec.d) + 0.5);
        const dir = target.clone().sub(eye).normalize();
        ray.set(eye, dir);
        ray.far = eye.distanceTo(target) + 400;
        const hit = ray.intersectObjects([fuji, range], false)[0];
        results.push({ x, hy, hit: hit?.object === range ? 'range' : hit ? 'fuji' : 'none' });
      }
    }
  }
  return results;
}

test('原因の再現：以前の愛鷹（d 6400）は左半分の山すそが富士山の裾野の斜面に隠れていた（浮いて見えた）', () => {
  const r = footOcclusion(OLD_ASHITAKA);
  const hidden = r.filter((h) => h.hit === 'fuji');
  assert.ok(hidden.length > 10, `隠れていた視線 ${hidden.length}`);
});

test('修正後：愛鷹の山すそは全幅で富士山の裾野より手前に見え、地面へつながる（隠れる視線 0）', () => {
  const r = footOcclusion(RANGES.ashitaka);
  assert.deepEqual(r.filter((h) => h.hit !== 'range'), []);
});

test('修正後：山の底は地面より下（地面と山すその間にすき間なし）、富士山と交差しない（z-fighting なし）', () => {
  const A = RANGES.ashitaka;
  const box = new THREE.Box3().setFromObject(buildRange(A));
  assert.ok(box.min.y < PADDY_Y - 2, `底 ${box.min.y} < 地面 ${PADDY_Y}`);
  assert.ok(box.min.y > CY - 10, '大きく地中へ埋めていない');
  // 富士山の裾野の手前端（各 x での楕円の手前側）より、愛鷹の奥の面（稜線の上面の奥端）が手前
  const o = fujiOpts();
  const Rz = o.R * 1.02 * o.zs;
  const fx = XC + o.dx;
  const back = A.d + 0.12 * A.L * 0.25; // _island の rows[1]
  for (let x = box.min.x; x <= box.max.x; x += 200) {
    const q = (x - fx) / (o.R * 1.02);
    if (Math.abs(q) >= 1) continue;
    const front = o.d - Rz * Math.sqrt(1 - q * q);
    assert.ok(back < front, `x=${Math.round(x)}: 愛鷹の奥 ${back} < 富士の手前端 ${Math.round(front)}`);
  }
});

test('修正後：車窓から見た稜線の形・高さ・横位置はほぼ同じ（見上げ角・方位角の差 < 0.0015 rad ≒ 1 px）', () => {
  const eye = new THREE.Vector3(-11, 1.6, 1.4);
  const ridge = (spec) => {
    const m = buildRange(spec);
    const p = m.geometry.attributes.position;
    // 前面の稜線（各四角の 2 番目の頂点 = v[0][i]）。地面より十分上に見える部分（cy + 50 m 以上）だけを比べる
    //   （両端の山すそは手前へ寄せたぶん約 0.0017 rad 下がるが、そこは地面の線より下 = 地面に隠れる。これが接地させる変更そのもの）
    const pts = [];
    for (let i = 0; i < p.count; i += 12) pts.push(new THREE.Vector3(p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)));
    return pts.map((q) => {
      const d = q.clone().sub(eye);
      return { az: Math.atan2(d.x, -d.z), el: Math.atan2(d.y, Math.hypot(d.x, d.z)), visible: q.y > CY + 50 };
    });
  };
  const a = ridge(OLD_ASHITAKA);
  const b = ridge(RANGES.ashitaka);
  assert.equal(a.length, b.length);
  assert.ok(a.filter((q, i) => q.visible && b[i].visible).length > a.length * 0.8, '稜線の大部分を比べている');
  let maxAz = 0;
  let maxEl = 0;
  for (let i = 0; i < a.length; i++) {
    if (!a[i].visible || !b[i].visible) continue;
    maxAz = Math.max(maxAz, Math.abs(a[i].az - b[i].az));
    maxEl = Math.max(maxEl, Math.abs(a[i].el - b[i].el));
  }
  assert.ok(maxAz < 0.0015, `方位角の差 ${maxAz}`);
  assert.ok(maxEl < 0.0015, `見上げ角の差 ${maxEl}`);
  // 色・峰の数・形のパラメータは同じ
  for (const k of ['peaks', 'flat', 'seed', 'cTop', 'cBot']) assert.equal(RANGES.ashitaka[k], OLD_ASHITAKA[k], k);
});
