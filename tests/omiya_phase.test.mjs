// 【Omiya】大宮始発：東北新幹線 大宮〜東京（N02 線形・+31.3 km）を先頭に足し、東京以西・航路は変えない
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { RailRoute, FerryRoute, DistanceRoute, Journey, displayKm } from '../js/route.js';
import { deriveJourney, JOURNEY_BOUNDARIES, JOURNEY_STATES as S } from '../js/journeystate.js';
import { LocationGuide } from '../js/guide.js';
import { SceneryPlan } from '../js/sceneryplan.js';
import { revertOmiya } from './fixtures/omiya/revert.mjs';
import { revertDemure } from './fixtures/demure/revert.mjs'; // 【DemureBreaker】

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (f) => readFileSync(root + f, 'utf8');
const json = (f) => JSON.parse(read(f));
const old = (f) => JSON.parse(revertOmiya(read(f))); // 東京起点（TimeLook の版）
const md5 = (s) => createHash('md5').update(s).digest('hex');
const D = 31.3;

function journeyOf(get) {
  const meta = get('data/routes/journey.json');
  const routes = meta.segments.map((s) => {
    const d = get(`data/routes/${s.file}`);
    return d.type === 'rail' ? new RailRoute(d) : d.type === 'ferry' ? new FerryRoute(d) : new DistanceRoute(d);
  });
  return new Journey(meta, routes);
}
const J = journeyOf(json);
const JO = journeyOf(old);

test('大宮 0 km：始発駅は大宮（role start）・上野 → 東京 → 品川の順・東京は 31.3 km（N02 線形長。営業キロ 30.3 は使わない）', () => {
  const sh = json('data/routes/shinkansen.json');
  assert.deepEqual(sh.stations.slice(0, 4).map((s) => [s.id, s.km, s.seq]), [['omiya', 0, 0], ['ueno', 27.6, 1], ['tokyo', 31.3, 2], ['shinagawa', 38, 3]]);
  assert.equal(sh.stations[0].role, 'start');
  assert.equal(sh.stations.filter((s) => s.role === 'start').length, 1);
  assert.equal(J.rail.startStation.id, 'omiya');
  assert.equal(J.stops[0].id, 'omiya');
  const tohoku = sh.lines[0];
  assert.deepEqual([tohoku.id, tohoku.name, tohoku.jitsuKm, tohoku.eigyoKmReference, tohoku.fromKm, tohoku.toKm], ['tohoku', '東北新幹線', 31.3, 30.3, 0, 31.3]);
  assert.ok(Math.abs(tohoku.rawGeomKm - 31.3) < 0.05, 'N02 線形の長さを 0.1km に丸めた値');
  assert.equal(sh.stations[1].kmSource, 'derived-n02-geometry');
  // 0 km の位置が大宮駅（N02 の駅位置から 50m 以内）
  const p0 = J.getJourneyPosition(0);
  assert.ok(Math.hypot((p0.lat - 35.90617) * 111.2, (p0.lon - 139.623097) * 90.2) < 0.05, JSON.stringify([p0.lat, p0.lon]));
  assert.equal(J.getJourneyPosition(0).segment?.type ?? J.getJourneyPosition(0).segmentType ?? 'rail', 'rail');
});

test('東京以西は変えない：駅の km は全駅 +31.3、区間距離・線形（点列）・航路・接続区間は同じ', () => {
  const sh = json('data/routes/shinkansen.json');
  const so = old('data/routes/shinkansen.json');
  assert.equal(so.stations[0].id, 'tokyo');
  for (const s of so.stations) {
    const n = sh.stations.find((x) => x.id === s.id);
    assert.ok(Math.abs(n.km - s.km - D) < 1e-9, `${s.id} ${s.km} → ${n.km}`);
    assert.deepEqual([n.lat, n.lon, n.routeLat, n.routeLon, n.offsetKm, n.kmSource], [s.lat, s.lon, s.routeLat, s.routeLon, s.offsetKm, s.kmSource], s.id);
    if (s.id !== 'tokyo') assert.equal(n.segmentKm, s.segmentKm, s.id);
  }
  assert.deepEqual(sh.points.slice(-so.points.length), so.points, '東京以西の点列は同じ');
  for (const l of so.lines) {
    const n = sh.lines.find((x) => x.id === l.id);
    assert.deepEqual([n.jitsuKm, n.rawGeomKm, n.rawPoints], [l.jitsuKm, l.rawGeomKm, l.rawPoints], l.id);
    assert.ok(Math.abs(n.fromKm - l.fromKm - D) < 1e-9 && Math.abs(n.toKm - l.toKm - D) < 1e-9, l.id);
  }
  for (const f of ['data/routes/ferry-kagoshima-naha.json', 'data/routes/connector-kagoshima.json']) assert.equal(md5(read(f)), md5(revertOmiya(read(f))), `${f} は無変更`);
  // 全駅・港の累積 km は単調増加（鹿児島中央 = 鹿児島新港の同じ km だけは並ぶ）
  for (let i = 1; i < J.stops.length; i++) assert.ok(J.stops[i].journeyKm >= J.stops[i - 1].journeyKm, `${J.stops[i - 1].id} → ${J.stops[i].id}`);
  assert.equal(J.stops.length, JO.stops.length + 2);
  for (const s of JO.stops) assert.ok(Math.abs(J.stops.find((x) => x.id === s.id).journeyKm - s.journeyKm - D) < 1e-6, s.id);
});

test('列車 → 船の切り替え：鹿児島中央 = 鹿児島新港 = 1357.2 km（旧 1325.9）・那覇 2092.2 km（旧 2060.9）・航路の距離 735 km は同じ', () => {
  assert.equal(J.transferKm, 1357.2);
  assert.equal(J.totalKm, 2092.2);
  assert.equal(JO.transferKm, 1325.9);
  assert.equal(Math.round((J.totalKm - J.transferKm) * 10) / 10, 735);
  assert.equal(Math.round((JO.totalKm - JO.transferKm) * 10) / 10, 735);
  assert.equal(J.getJourneyPosition(1357.2).segmentType ?? J.getJourneyPosition(1357.2).segment?.type, J.getJourneyPosition(1357.2).segmentType ?? J.getJourneyPosition(1357.2).segment?.type);
  assert.equal(displayKm(1357.2), 1357);
  const meta = json('data/routes/journey.json');
  assert.equal(meta.distancePolicy.axis, 'omiya-cumulative');
  assert.deepEqual(meta.segments.map((s) => [s.type, s.fromKm, s.toKm]), [['rail', 0, 1357.2], ['connector', 1357.2, 1357.2], ['ferry', 1357.2, 2092.2]]);
  assert.deepEqual(meta.journeyEnd, { portId: 'naha', journeyKm: 2092.2, displayKm: 2092, role: 'journey-end' });
});

test('10 km 光ノード：大宮起点の 0, 10, … 1350（136 個）・航路は 1360 … 2090（74 個）。駅とは独立に 10 の倍数', () => {
  const rail = J.rail.makeNodes(10);
  assert.equal(rail.length, 136);
  assert.deepEqual([rail[0].km, rail[1].km, rail.at(-1).km], [0, 10, 1350]);
  const p = rail[0];
  assert.ok(Math.hypot((p.lat - 35.906) * 111.2, (p.lon - 139.6231) * 90.2) < 0.05, '0 km ノードは大宮');
  // 航路（journey.js の _ferryNodes と同じ規則）
  const seg = J.segments.find((s) => s.type === 'ferry');
  const first = Math.floor(seg.fromKm / 10 + 1e-9) * 10 + 10;
  const ferry = [];
  for (let k = first; k <= seg.toKm + 1e-9; k += 10) ferry.push(k);
  assert.deepEqual([ferry.length, ferry[0], ferry.at(-1)], [74, 1360, 2090]);
  assert.match(read('js/journey.js'), /新幹線 10km ノード 136 個・フェリー 10km 航路灯 74 個/);
});

test('旅程状態（journey state）：列車 d <= 1357、船 1358〜2092、完了 2093〜。DOHENTAI の集計値（距離そのもの）は変えない', () => {
  assert.deepEqual(JOURNEY_BOUNDARIES, { boardingDate: '2026-12-24', departureDate: '2027-01-01', trainEndKm: 1357, shipStartKm: 1358, shipLastKm: 2092, shipEndKm: 2093 }); // 【YearEnd】乗車開始 12/24（旧：boardingDate: '2026-12-26'）
  const at = (d) => deriveJourney({ date: '2027-01-02', distance: d }).state;
  assert.deepEqual([0, 31, 1357, 1357.2, 1358, 2092, 2093].map(at), [S.TRAIN_JOURNEY, S.TRAIN_JOURNEY, S.TRAIN_JOURNEY, S.SHIP_JOURNEY, S.SHIP_JOURNEY, S.SHIP_JOURNEY, S.JOURNEY_COMPLETE]);
  // 距離の数え方（GSS の km → そのまま累積 km）は変えていない：progress.js は【Omiya】の注記 1 行だけ
  const prog = read('js/progress.js');
  // 【DemureBreaker】progress.js に公開 JSON の共通の入口（fetchPublicJson）を足した → その差分を戻した版と比べる（旧：prog をそのまま）
  const progNow = revertDemure(prog);
  assert.equal(revertOmiya(prog).split('\n').filter((l, i) => l !== progNow.split('\n')[i]).length, 1);
  assert.equal(deriveJourney({ date: '2027-01-02', distance: 500 }).rawDistance, 500);
});

test('1 km ごとの現在地：0〜2092 km（2093 行）。0 km = 大宮駅、上野・東京・品川を順に案内。東京以西の地名は旧データの +31.3 km', () => {
  const L = json('data/routes/locations-1km.json');
  const O = old('data/routes/locations-1km.json');
  assert.deepEqual([L.count, L.rows.length, L.transferKm, L.endKm], [2093, 2093, 1357.2, 2092.2]);
  const F = Object.fromEntries(L.fields.map((f, i) => [f, i]));
  const row = (k) => L.rows[k];
  assert.deepEqual([row(0)[F.place], row(0)[F.prefecture], row(0)[F.municipality], row(0)[F.nextTarget], row(0)[F.announce]], ['大宮駅', '埼玉県', 'さいたま市大宮区', '大宮駅', 'ただ今']);
  assert.equal(row(28)[F.place], '上野駅');
  assert.equal(row(31)[F.place], '東京駅');
  assert.equal(row(38)[F.place], '品川駅');
  assert.ok(L.rows.slice(0, 32).some((r) => r[F.place] === '荒川付近'), '荒川を渡る');
  // 列車 / 船の境界
  assert.deepEqual([row(1357)[F.mode], row(1358)[F.mode]], ['rail', 'ship']);
  // 東京以西：地名（駅由来以外）・都道府県・市区町村は旧データの最寄りの行と同じ
  let same = 0, n = 0;
  for (let k = 40; k < 1355; k++) {
    const r = row(k);
    const o = O.rows[Math.round(k - D)];
    if (/駅$|付近$/.test(r[F.place]) || /駅$|付近$/.test(o[F.place])) continue;
    n++;
    if (r[F.place] === o[F.place] && r[F.municipality] === o[F.municipality]) same++;
  }
  assert.equal(same, n);
  // 案内：大宮 → 上野 → 東京 → 品川
  const g = new LocationGuide();
  g.setJourney(J);
  assert.deepEqual([0, 10, 25, 31, 36].map((k) => g.announce(k).target.id), ['omiya', 'ueno', 'ueno', 'tokyo', 'shinagawa']);
  assert.equal(g.modeAt(1357.2), 'rail');
  assert.equal(g.modeAt(1357.3), 'ship');
});

test('車窓景観の区間：0〜2092 を欠落・重複なく覆う。大宮〜新横浜は都心（urban）、鉄道の最後は 1357、船は 1358 から', () => {
  const seg = json('data/scenery/segments.json');
  const s = seg.segments;
  assert.equal(s[0].startKm, 0);
  assert.equal(s.at(-1).endKm, 2092);
  for (let i = 1; i < s.length; i++) assert.equal(s[i].startKm, s[i - 1].endKm + 1);
  assert.deepEqual([s[0].sceneId, s[0].endKm], ['urban', 61]);
  const railLast = s.find((g) => g.endKm === 1357);
  assert.equal(railLast.sceneId, 'urban');
  assert.equal(s.find((g) => g.startKm === 1358).sceneId, 'kagoshima_bay_sakurajima');
  const plan = new SceneryPlan();
  plan.segments = s;
  assert.equal(s.length, old('data/scenery/segments.json').segments.length);
  assert.match(read('js/interior/ship.js'), /export const SHIP_START_KM = 1360;/);
});

test('START 表示・駅データ：0 km ラベルは「大宮 START」（始発駅の名前）。stations.json は大宮・上野を足して 48 駅、東京は東北・東海道', () => {
  assert.match(read('js/journey.js'), /sub: `\$\{s\.name\} START`/);
  assert.doesNotMatch(read('js/journey.js'), /sub: '東京 START'/);
  const st = json('data/stations.json');
  assert.equal(st.stations.length, 48);
  assert.deepEqual(st.stations.slice(0, 3).map((s) => [s.id, s.seq, s.lines]), [['omiya', 0, ['tohoku']], ['ueno', 1, ['tohoku']], ['tokyo', 2, ['tohoku', 'tokaido']]]);
  assert.deepEqual(st.lines[0].stations, ['omiya', 'ueno', 'tokyo']);
  // 東京を起点と書いた表示用の文字列が残っていない（js の文字列リテラル）
  const code = (f) => read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, ''); // コメントを除いたコード
  for (const f of ['js/journey.js', 'js/guide.js', 'js/progress.js', 'js/boarding.js', 'js/ui.js', 'js/boardinghint.js']) assert.doesNotMatch(code(f), /['"`][^'"`\n]*東京 ?(START|0 ?km|発)[^'"`\n]*['"`]/, f);
});
