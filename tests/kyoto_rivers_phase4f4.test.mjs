// 【Phase 4F-4】京都 5 河川（鴨川・桂川・宇治川・木津川・大堰川）の regression（node --test tests/kyoto_rivers_phase4f4.test.mjs）
//   data/water.json の河川データ・1km 地形チャンク・production code（JS / CSS / HTML）の範囲を検査する。three.js は使わない。
import { LUNCH_NEW_FILES } from './fixtures/lunch/revert.mjs'; // 【Lunch】
import { OSOJI_NEW_FILES } from './fixtures/osoji/revert.mjs'; // 【Osoji】
import { SLEEPPOSE_NEW_FILES } from './fixtures/sleeppose/revert.mjs'; // 【SleepPose】
import { SCOUTER_NEW_FILES } from './fixtures/scouter/revert.mjs'; // 【Scouter】
import { AROMA_NEW_FILES } from './fixtures/aroma/revert.mjs'; // 【AromaNight】
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { revertUX, readRevertedUX, UX_NEW_FILES } from './fixtures/ux/revert.mjs'; // 【UX】UX 5 点の行（【UX】印・begin〜end・UX_REPLACEMENTS）を先に戻してから従来どおり md5 を確かめる（期待値は変更なし）
import { revertSnapshot, SNAPSHOT_NEW_FILES } from './fixtures/snapshot/revert.mjs'; // 【Snapshot Mode】Snapshot の行（【Snapshot】印・begin〜end）を戻してから確かめる
import { revertVoice, VOICE_NEW_FILES } from './fixtures/voice/revert.mjs'; // 【Voice】フルボイスの行（【Voice】印・begin〜end）を先に戻してから従来どおり確かめる（期待値は変更なし）

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (p, enc = 'utf8') => readFileSync(root + p, enc);
const md5 = (b) => createHash('md5').update(b).digest('hex');
const W = JSON.parse(read('data/water.json'));
const byId = Object.fromEntries(W.rivers.map((r) => [r.id, r]));

// Phase 4F-3.1 baseline の河川（26 本）
const BASELINE_IDS = ['river-shinano', 'river-tone', 'river-abukuma', 'river-kiso', 'river-tenryu', 'river-agano', 'river-shimanto', 'river-gonokawa',
  'river-yoshino', 'river-arakawa', 'river-oi', 'river-hii', 'river-naka', 'river-joganji', 'river-jinzu', 'river-sho', 'river-yodo', 'river-kinokawa',
  'river-nagara', 'river-yahagi', 'river-abe', 'river-fuji', 'river-sakawa', 'river-sagami', 'river-tama', 'river-edo'];
const TARGET = { 'river-kamo': '鴨川', 'river-ooi-kameoka': '大堰川', 'river-katsura': '桂川', 'river-uji': '宇治川', 'river-kizu': '木津川' };

// 正弦図法（js/geo.js と同じ）
const KPD = (6371.0088 * Math.PI) / 180;
const w = ([lat, lon]) => ({ x: (lon - 132.5) * KPD * Math.cos((lat * Math.PI) / 180), z: -(lat - 31) * KPD });
const dist = (a, b) => Math.hypot(w(a).x - w(b).x, w(a).z - w(b).z);
const distToLine = (p, pts) => {
  const P = w(p);
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const A = w(pts[i]), B = w(pts[i + 1]);
    const dx = B.x - A.x, dz = B.z - A.z, L2 = dx * dx + dz * dz || 1e-12;
    const t = Math.max(0, Math.min(1, ((P.x - A.x) * dx + (P.z - A.z) * dz) / L2));
    best = Math.min(best, Math.hypot(P.x - A.x - t * dx, P.z - A.z - t * dz));
  }
  return best;
};

test('追加された河川は exactly 5 本（鴨川・桂川・宇治川・木津川・大堰川）。baseline の 26 本は 1 本も消えていない', () => {
  // 【MapSeto】瀬戸内の 5 本（高梁川・旭川・吉井川・太田川・旧太田川）を後から足したので、それらを除いて数える（検査は tests/mapseto_phase.test.mjs）
  const MAPSETO_RIVERS = ['river-takahashi', 'river-asahi', 'river-yoshii', 'river-ota', 'river-kyu-ota'];
  const added = W.rivers.filter((r) => !BASELINE_IDS.includes(r.id) && !MAPSETO_RIVERS.includes(r.id));
  assert.equal(added.length, 5);
  assert.deepEqual(Object.fromEntries(added.map((r) => [r.id, r.name])), TARGET);
  for (const id of BASELINE_IDS) assert.ok(byId[id], `${id} missing`);
  assert.equal(W.rivers.length, 31 + MAPSETO_RIVERS.length); // 【MapSeto】旧値 31（京都の 5 本を含む）。MapSeto の 5 本を足して 36
});

test('5 つの名前が全部あり、河川名の重複・指定外の新しい河川名・新しいラベル専用項目が無い', () => {
  const names = W.rivers.map((r) => r.name);
  for (const n of ['鴨川', '桂川', '宇治川', '木津川', '大堰川']) assert.equal(names.filter((x) => x === n).length, 1, n);
  assert.equal(new Set(names).size, names.length, '同じ名前の河川が 2 本ある（二重ラベル）');
  // ラベル専用項目（琵琶湖・富士五湖）は baseline のまま
  assert.equal(md5(JSON.stringify(W.labels)), 'fca81a53e328548008941b13c6f63969');
  assert.deepEqual(W.labels.map((l) => l.id), ['lake-biwa', 'lakes-fuji5']);
  // 河川ラベルは js/water.js の labelItems が河川ごとに作る（140km 未満は 1 か所）→ 新しい河川ラベルは 5 つだけ
  const newLabels = W.rivers.filter((r) => TARGET[r.id]).flatMap((r) => (r.lengthKm > 140 ? [r.name, r.name] : [r.name]));
  assert.deepEqual(newLabels.sort(), ['大堰川', '宇治川', '木津川', '桂川', '鴨川'].sort());
  // 指定外の河川名（scope 外）は 1 つも無い
  for (const n of ['瀬田川', '保津川', '上桂川', '高野川', '賀茂川', '白川', '琵琶湖疏水', '山科川', '園部川']) assert.ok(!names.includes(n), n);
  // 宇治川は W05 で「宇治川」の区間だけ（滋賀県境より上流の瀬田川は描かない）
  for (const [lat, lon] of byId['river-uji'].points) assert.ok(lon <= 135.8594, `宇治川 point in 瀬田川 section ${lat},${lon}`);
});

test('座標・水面・川幅が有効（京都周辺・NaN / Infinity なし・水面は上流→下流に単調に下がる・陸の下限 9m）', () => {
  const raw = read('data/water.json');
  assert.doesNotMatch(raw, /NaN|Infinity|null/);
  for (const id of Object.keys(TARGET)) {
    const P = byId[id].points;
    assert.ok(P.length >= 20, `${id} points ${P.length}`);
    for (const [lat, lon, h, wd] of P) {
      for (const v of [lat, lon, h, wd]) assert.ok(Number.isFinite(v), id);
      assert.ok(lat > 34.7 && lat < 35.2 && lon > 135.45 && lon < 136.1, `${id} out of Kyoto area ${lat},${lon}`);
      assert.ok(h >= 9 && h < 400, `${id} surface ${h}`);
      assert.ok(wd >= 0.15 && wd <= 0.34, `${id} width ${wd}`);
    }
    for (let i = 1; i < P.length; i++) {
      assert.ok(P[i][2] <= P[i - 1][2] + 1e-9, `${id} surface rises at ${i}`);
      assert.ok(dist(P[i - 1], P[i]) > 0.01, `${id} duplicate point ${i}`);
    }
    assert.ok(Number.isFinite(byId[id].lengthKm) && byId[id].lengthKm > 15);
  }
});

test('川幅は一律ではない：鴨川 < 大堰川 < 桂川 < 宇治川・木津川（合流点での幅）。淀川（三川合流 0.341km）より太くない', () => {
  const last = (id) => byId[id].points.at(-1)[3];
  assert.ok(last('river-kamo') < last('river-ooi-kameoka'));
  assert.ok(last('river-ooi-kameoka') < last('river-katsura'));
  assert.ok(last('river-katsura') < last('river-uji'));
  for (const id of Object.keys(TARGET)) assert.ok(last(id) <= 0.341 + 1e-9, id);
});

test('river geometry：js/water.js と同じリボン（各点で左右に 川幅/2）を作れる。三角形数が正・座標が有限', () => {
  let tris = 0;
  for (const id of Object.keys(TARGET)) {
    const P = byId[id].points.map((p) => ({ ...w(p), hw: p[3] / 2, h: p[2] }));
    for (let i = 0; i < P.length; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)];
      const tl = Math.hypot(b.x - a.x, b.z - a.z);
      assert.ok(tl > 0, id);
      const mx = -(b.z - a.z) / tl, mz = (b.x - a.x) / tl;
      for (const v of [P[i].x + mx * P[i].hw, P[i].z + mz * P[i].hw, P[i].x - mx * P[i].hw, P[i].z - mz * P[i].hw, (P[i].h * 3) / 1000]) assert.ok(Number.isFinite(v));
    }
    tris += (P.length - 1) * 2;
  }
  assert.ok(tris > 400 && tris < 1200, `tris ${tris}`); // 5 本で数百（広域の性能に影響しない量）
});

test('水系の接続：大堰川 → 桂川（渡月橋で同じ点）、鴨川 → 桂川、桂川・木津川・宇治川 → 三川合流 → 淀川の起点', () => {
  const R = (id) => byId[id].points;
  assert.deepEqual(R('river-ooi-kameoka').at(-1).slice(0, 2), R('river-katsura')[0].slice(0, 2));
  assert.ok(dist(R('river-ooi-kameoka').at(-1), [35.012806, 135.677722]) < 0.1, '大堰川の終点 = 渡月橋');
  assert.ok(dist(R('river-ooi-kameoka')[0], [35.1475, 135.51694]) < 0.2, '大堰川の始点 = 日吉ダム');
  assert.ok(distToLine(R('river-kamo').at(-1), R('river-katsura')) < 0.3, '鴨川の終点は桂川の上');
  const yodo0 = R('river-yodo')[0];
  assert.deepEqual(R('river-uji').at(-1).slice(0, 2), yodo0.slice(0, 2));
  assert.deepEqual(R('river-kizu').at(-1).slice(0, 2), yodo0.slice(0, 2));
  assert.ok(dist(R('river-katsura').at(-1), yodo0) < 1.2, '桂川は三川合流へ');
  // 合流点で支川の水面は本川より低くない（逆流に見えない）
  assert.ok(R('river-kamo').at(-1)[2] >= R('river-katsura').at(-1)[2]);
  assert.ok(R('river-uji').at(-1)[2] >= yodo0[2] && R('river-kizu').at(-1)[2] >= yodo0[2] && R('river-katsura').at(-1)[2] >= yodo0[2]);
});

test('大堰川と桂川は二重描画しない：桂川（渡月橋より下流）の点は大堰川の線から離れている', () => {
  const ooi = byId['river-ooi-kameoka'].points, kat = byId['river-katsura'].points;
  let s = 0;
  for (let i = 1; i < kat.length; i++) {
    s += dist(kat[i - 1], kat[i]);
    if (s > 1.0) assert.ok(distToLine(kat[i], ooi) > 0.5, `桂川 ${i} overlaps 大堰川`);
  }
  // 逆向きも：大堰川（渡月橋の 1km 手前まで）の点は桂川の線から離れている
  let r = 0;
  for (let i = ooi.length - 2; i >= 0; i--) {
    r += dist(ooi[i], ooi[i + 1]);
    if (r > 1.0) assert.ok(distToLine(ooi[i], kat) > 0.5, `大堰川 ${i} overlaps 桂川`);
  }
});

test('淀川：三川合流より下流（大阪側）の 17 点は baseline と同一。上流（琵琶湖〜山科の旧経路）だけを宇治川に置き換えた', () => {
  const y = byId['river-yodo'];
  assert.equal(md5(JSON.stringify(y.points.slice(1))), 'bfcf808f70b95406d9b057aef1c812e6');
  assert.equal(y.points.length, 18);
  assert.deepEqual(y.points[0], [34.88399, 135.68087, 9, 0.341]);
  for (const p of y.points) assert.ok(p[1] <= 135.681, '淀川に三川合流より上流の点が残っている');
});

test('他の 25 河川・湖は baseline と同一（大阪・東京・瀬戸内・九州の河川は変えていない）', () => {
  assert.equal(md5(JSON.stringify(W.rivers.filter((r) => BASELINE_IDS.includes(r.id) && r.id !== 'river-yodo'))), '62d7634c0bfb572554cab3b7863ffb07');
  assert.equal(md5(JSON.stringify(W.lakes)), '8afc4c4249cfab2321b2f141be4287ed');
});

test('地形：変更は京都周辺の 1km チャンク 3 つだけ。他の 211 チャンク・詳細パッチ（大阪湾・瀬戸大橋・しまなみ・博多…）・粗地形は baseline と同一', () => {
  const CH = { 'h_20_5.bin': '0e0aa77d8086a631fbd4a99bb3ad1029', 'h_20_6.bin': 'd5cd3019bff31288dd82103be3e258ff', 'h_21_6.bin': '3f0d16356f0105d796a3f139e5a2a93d' };
  for (const [f, h] of Object.entries(CH)) assert.equal(md5(readFileSync(root + 'data/terrain/hi/' + f)), h, f);
  const hi = readdirSync(root + 'data/terrain/hi').sort();
  assert.equal(hi.length, 214);
  const h2 = createHash('md5');
  // 【MapSeto】瀬戸内 4 河川の河道を刻んだ 1km チャンク 8 つは除いて数える（旧値：除外なしで 1b526389f0e9d60f10698322ac644130）。
  //   残り 203 チャンクは baseline と同一（除外後の baseline 値 1bd6acd2d828592f6977b822cd6e6ef0）
  const MAPSETO_CH = ['h_15_6.bin', 'h_15_7.bin', 'h_16_6.bin', 'h_16_7.bin', 'h_17_5.bin', 'h_17_6.bin', 'h_18_5.bin', 'h_18_6.bin'];
  for (const f of hi) if (!CH[f] && !MAPSETO_CH.includes(f)) { h2.update(f); h2.update(readFileSync(root + 'data/terrain/hi/' + f)); }
  assert.equal(h2.digest('hex'), '1bd6acd2d828592f6977b822cd6e6ef0');
  // 【Phase 4F-8】詳細パッチに 4 地域（kawasaki-yokohama-miura / shizuoka / nagoya / southern-okinawa）を追加したので、
  //   ディレクトリ全体の md5（Phase 4F-7.1 まで 65d5a432f186dbcd0ef61a2d9f085323）ではなく、
  //   既存 11 パッチの .bin と manifest の既存 11 項目が baseline と同一であることを確かめる（新規 4 つは tests/regional_map_phase4f8.test.mjs）
  const PHASE4F8 = ['kawasaki-yokohama-miura.bin', 'shizuoka.bin', 'nagoya.bin', 'southern-okinawa.bin'];
  const d = createHash('md5');
  // 【MapSeto】seto.bin を setouchi-okayama-kagawa.bin に置き換え、shimanami.bin / hiroshima-bay.bin を作り直したので除外する
  //   （旧値：除外なしで fa8d6e4515e4a5a607b25290a6a982c5、manifest 先頭 11 項目 476d999c1704f39ceba65fc0971b33f4）。
  //   残り 8 パッチの .bin と manifest 項目は baseline と同一（除外後の baseline 値）
  const MAPSETO_P = ['seto', 'setouchi-okayama-kagawa', 'shimanami', 'hiroshima-bay'];
  for (const f of readdirSync(root + 'data/terrain/detail').sort()) if (f.endsWith('.bin') && !PHASE4F8.includes(f) && !MAPSETO_P.includes(f.slice(0, -4))) { d.update(f); d.update(readFileSync(root + 'data/terrain/detail/' + f)); }
  assert.equal(d.digest('hex'), '5ae46906d18800bd2d593b8c51023a4c');
  const dm = JSON.parse(readFileSync(root + 'data/terrain/detail/manifest.json', 'utf8'));
  assert.equal(md5(JSON.stringify(dm.patches.filter((p) => !MAPSETO_P.includes(p.id)).slice(0, 8))), '7ffc9cd53d9d6f65714138953e53986f');
  assert.equal(md5(readFileSync(root + 'data/terrain/coarse.bin')), 'aa9880bf3fad335cdd46e840335f1838');
  // 1km チャンクの値が有限（Int16）
  for (const f of Object.keys(CH)) {
    const a = new Int16Array(readFileSync(root + 'data/terrain/hi/' + f).buffer.slice(0));
    assert.equal(a.length, 67 * 67);
  }
});

test('production code（JS / CSS / HTML）は Phase 4F-3.1 と同一：Journey State・住人・HUD・東京 0 km の branding とブラウザ title は不変', () => {
  const walk = (d) => readdirSync(root + d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(d + '/' + e.name) : [d + '/' + e.name]));
  // 【Phase 4F-5】瞬きの修正で変える 2 ファイル（characters.js・新規の blinkcontroller.js）だけを除き、残りの 80 ファイルは Phase 4F-4 と同一
  //   （Phase 4F-4 時点の全ファイルの md5 は 946fa85cf12b0458928f6eca29bd89eb。瞬き以外の変更が無いことは tests/blink_phase4f5.test.mjs でも確認）
  // 【Phase 4F-6】New Year's Day mode で変える 4 ファイル（main.js・journeyresidents.js・interior/journeyinterior.js・新規の calendarmode.js）も除く。
  //   残りの 77 ファイルは Phase 4F-5 と同一（Phase 4F-5 の 80 ファイル md5 bd3729962362e19d123c4925e8ec0577 から 3 ファイルを外した値）
  // 【Phase 4F-7】Meal Props で変える 3 ファイル（interior/train.js・新規の mealprops.js・interior/mealvisual.js）も除く。
  //   残りの 76 ファイルは Phase 4F-6 と同一（Phase 4F-6 の 77 ファイル md5 10a587b19e03c585179007de5b1f6aeb から train.js を外した値）
  // 【Phase 4F-8】Regional Map Fidelity で変える js/terrain.js（詳細パッチの切り抜き枠 12 → 16 だけ）も除く。
  //   残りの 75 ファイルは Phase 4F-7.1 と同一（76 ファイル md5 4f90809e52a66a413480b350a30ca086 から terrain.js を外した値）。
  //   terrain.js が枠の数以外は baseline と同一であることは tests/regional_map_phase4f8.test.mjs で確認
  // 【Phase 4F-9】局所修正 3 点で変える 3 ファイル（interior/looks.js：朝日の向き・progress.js：Today のカウントアップ・
  //   interior/scenerythemes.js：愛鷹の距離と RANGES の export）も除く（main.js は除外済み）。残りの 72 ファイルは Phase 4F-8 と同一
  //   （Phase 4F-8 の 75 ファイル md5 926e6e58eb88e1b08e7b006c9e4842cc から 3 ファイルを外した値。変更内容は tests/local_fixes_phase4f9.test.mjs で確認）
  // 【Phase A】列車 Dining & Lounge の延長で変える 3 ファイル（interior/layout.js・interior/lounge.js・interior/residentplacement.js）も除く
  //   （train.js・mealprops.js は除外済み）。残りの 69 ファイルは Phase 4F-9 と同一（Phase 4F-9 の 72 ファイル md5 f03e505d… から 3 ファイルを外した値。
  //   変更内容は tests/lounge_extension_phaseA.test.mjs で確認）
  const EXCLUDE = ['js/interior/characters.js', 'js/interior/blinkcontroller.js', 'js/main.js', 'js/journeyresidents.js', 'js/interior/journeyinterior.js', 'js/calendarmode.js', 'js/interior/train.js', 'js/mealprops.js', 'js/interior/mealvisual.js', 'js/terrain.js', 'js/interior/looks.js', 'js/progress.js', 'js/interior/scenerythemes.js', 'js/interior/layout.js', 'js/interior/lounge.js', 'js/interior/residentplacement.js', 'js/interior/seasonalslots.js', 'js/scheduledebug.js', 'js/seasonaltheme.js', 'js/interior/seasonaldecor.js'];
  // 【Phase C】季節テーマで変える scheduledebug.js（debug 枠の 1 行）と新規の seasonaltheme.js・interior/seasonaldecor.js も除く。残りの 68 ファイルは Phase B と同一
  // 【Phase B】新規の interior/seasonalslots.js（季節装飾スロットの定義）も除く。Phase B で変える lounge.js・train.js・main.js は除外済みなので、残りの 69 ファイルは Phase A と同一（md5 も同じ）
  // 【Snapshot Mode】新規の js/snapshotframing.js を除き、css/style.css・index.html は Snapshot の行を戻してから（戻すと Phase D と同一。68 ファイル・md5 は同じ値のまま）
  const files = walk('js').filter((f) => f.endsWith('.js') && !EXCLUDE.includes(f) && !SNAPSHOT_NEW_FILES.includes(f) && !VOICE_NEW_FILES.includes(f) && !UX_NEW_FILES.includes(f) && !AROMA_NEW_FILES.includes(f) /* 【AromaNight】 */ && !OSOJI_NEW_FILES.includes(f) && !LUNCH_NEW_FILES.includes(f) /* 【Lunch】新規（旧：この条件なし） */ && !SCOUTER_NEW_FILES.includes(f) && !SLEEPPOSE_NEW_FILES.includes(f) /* 【SleepPose】新規 4 ファイル（旧：この条件なし） */ /* 【Scouter】新規 scouter.js（旧：この条件なし） */ /* 【Osoji】（旧：この条件なし） */).sort().concat(['css/style.css', 'index.html']);
  assert.equal(files.length, 68);
  const h = createHash('md5');
  for (const f of files) { h.update(f); h.update(revertSnapshot(revertVoice(revertUX(readFileSync(root + f, 'utf8'))))); } // 【Voice】新規の js/audio/* を除き、index.html はフルボイスの行を戻してから（68 ファイル・md5 は同じ値のまま）
  assert.equal(h.digest('hex'), '96841150ad300dd605c3cd131118ee39'); // 【Phase C】scheduledebug.js を外した 68 ファイル（Phase B と同じ中身）
  // 東京 0 km（Phase 4F-3.1）・title・DHT ROUTE も明示的に
  assert.match(read('js/journey.js'), /name: 'FOREST SCHOOL EXPRESS 0 km'[\s\S]{0,400}wExtra: 176,/);
  assert.match(read('css/style.css'), /\.label--route-start \{ translate: calc\(-50% - 14px\) 0; \}/);
  assert.match(read('index.html'), /<title>FOREST SCHOOL EXPRESS — Stage<\/title>/);
  assert.match(read('js/config.js'), /label: 'DHT ROUTE 全体'/);
});
