/**
 * 【YearEnd】2026-12-20 のご指示：12/24 からのキャラクター登場と年末の限定イベント（クリスマス・大晦日・除夜の鐘）
 *   判定（日付 × 分・境界）・会話（字幕）・部屋割りと席・Lock・音声 27 本・料理と煙・SPECIAL DIALOGUES の公開・通常会話の取得に入れないこと
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { deriveJourney, getJourneyState, JOURNEY_STATES as S, JOURNEY_BOUNDARIES, PRELAUNCH_DIALOGUE, PRELAUNCH_ROOMS } from '../js/journeystate.js';
import {
  resolveResidentModes, getCalendarMode, CALENDAR_MODES as CM, YEAR_END_EVENTS, YEAR_END_ROOMS, YEAR_END_DIALOGUE, yearEndEventAt, yearEndResidentState, NEW_YEAR_DIALOGUE,
} from '../js/calendarmode.js';
import { setJourneyResidentMode, getJourneyResidentMode, getJourneyResidentState, getJourneyAllResidentStates, getJourneyAllRoomStates } from '../js/journeyresidents.js';
import { RESIDENT_IDS, RESIDENT_INFO, getResidentState } from '../js/residentschedule.js';
import { resolvePlacement, HOME_ROOMS, BODY_RADIUS, CALENDAR_PLACEMENTS } from '../js/interior/residentplacement.js';
import { JourneyResidentPlacer } from '../js/interior/journeyinterior.js';
import { VoiceCatalog } from '../js/audio/voicecatalog.js';
import { assignMeals, resolveMealType, MEAL_SMOKE, CALENDAR_MEALS } from '../js/mealprops.js';
import { SpecialDialogueLedger, isPublished } from '../js/collection/specialdialogues.js';
import { DialogueRegistry } from '../js/collection/dialoguecollection.js';

const root = new URL('../', import.meta.url);
const read = (f) => readFileSync(new URL(f, root), 'utf8');
const json = (f) => JSON.parse(read(f));
const sha = (f) => createHash('sha256').update(readFileSync(new URL(f, root))).digest('hex');
const manifest = json('audio/voice_manifest.json');
const SCENES = ['christmas', 'omisoka', 'joya'];
const SCENE_MODE = { christmas: CM.CHRISTMAS, omisoka: CM.OMISOKA, joya: CM.JOYA };
const useDate = (date, km = 0) => {
  const j = deriveJourney({ date, distance: km });
  const cal = resolveResidentModes(j);
  setJourneyResidentMode((v) => cal.residentMode[v]);
  return { j, cal };
};
const reset = () => setJourneyResidentMode(null);
/** その日・その分の 9 人（列車） */
const at = (date, m, v = 'train') => {
  useDate(date);
  try {
    return getJourneyAllResidentStates(m, v);
  } finally {
    reset();
  }
};
const sceneOf = (states) => {
  const s = states[0];
  if (!s) return 'none';
  return s.yearEndScene ?? (s.journeyOverride ? 'prelaunch' : s.calendarOverride === CM.NEW_YEAR_DAY ? 'newyear' : 'schedule');
};

// ご指示の本文（字幕。表記を変えない）
const LINES = {
  christmas: {
    rin: 'メリークリスマス！ あら、二人でケーキを作ってくれたんですか？ ……ちょ、ちょっと待ってください。なんでケーキから赤い煙が出ているんですか！？',
    monkey: '⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️先生、メリークリスマス！ Sさんと一緒にケーキを作ったよ！ 赤い煙もクリスマスカラーだよ！',
    squirrel: 'リン師匠、私たちからのクリスマスプレゼントです。愛情をたっぷり込めましたので、お残しはダメでちゅよ〜。',
    duck: 'クリスマスケーキから赤い煙が出るとは、なかなか歴史に残りそうなクリスマスですね。リン先生、愛されていますね。',
    dog: 'CパイセンとSパイセン、嬉しそうですね。あんなに愛情のこもったケーキをもらえるリン師匠が羨ましいです。',
    cat: 'あら、素敵なクリスマスケーキね。私ならケーキを食べた後にサウナに入りたいところだけど、リン師匠はまず無事に完食できるかしらね。',
    pony: 'あんなに愛情を込めてケーキを作ってもらえるなんて、リンさんは幸せですね。何を入れたのかは聞かないことにします。',
    tiger: 'ハワイで過ごすクリスマスもいいですけど、こうしてみんなで過ごすクリスマスもいいですね。リンさんのケーキ、すごい色ですね。',
    rabbit: 'CさんとSさん、本当にリンさんのことが大好きなんですね。愛されているリンさん。',
  },
  omisoka: {
    rin: '今年もお世話になりました。年越しそばまで用意してくれたんですね。ありがとうございます。……あの、緑色の煙は今年のうちに見納めにできませんか？',
    monkey: '年越しそば、おいしいね！ 来年は⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️先生と一緒に岡山に行きたいな！',
    squirrel: '年越しそば、おいしいですね。食べ終わったら今年最後のお散歩です。今年の歩数をもう少し伸ばしておきたいんですよ。',
    duck: 'リン先生、Aさんと一緒に年越しそばを作りました。今年一年の感謝を込めた一杯です。緑の煙は気にしないでくださいね。',
    dog: 'みんなでいただく年越しそばはおいしいですね。明日の書き初めに備えて、半紙と墨も用意しておきましょう。',
    cat: 'リン師匠、特製の年越しそばよ。ドーミーインの夜鳴きそばに負けないくらい、愛情を込めておいたわ。もちろん緑の煙はサービスよ。',
    pony: '年越しそば、おいしいですね。今年受けた資格試験のことを思い出します。来年の受験計画もそろそろ立てないと。',
    tiger: '沖縄では沖縄そばで年を越す方もいますが、リンさんのおそばは無事に年を越せるか心配になりますね。', // 【Soba】旧：沖縄では沖縄そばで年を越す方もいますね。今度は僕がソーキそばを作って、皆さんに振る舞いたいです。
    rabbit: '温かい年越しそば、おいしいですね。ニンジンの天ぷらもあったら最高です。今年もたくさんお城を巡れてよかったな。',
  },
  joya: {
    rin: 'もうすぐ新年ですね。今年一年、皆さんと過ごせて楽しかったです。……えっ？ 除夜の鐘で私のお淑やかさも消すんですか！？ 煩悩と一緒にしないでください！',
    monkey: '除夜の鐘って百八回鳴らすんだよね？ ⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️先生のお淑やかさを消すには、もうちょっと鳴らした方がいいんじゃないかな？',
    squirrel: '除夜の鐘で百八の煩悩を打ち消すそうですね。ついでにリン師匠のお淑やかさも打ち消して、清々しい新年を迎えたいですね。',
    duck: '今年最後のお願いですね。除夜の鐘とともにリン先生のお淑やかさが滅却されますように。来年の歴史に期待しています。',
    dog: 'SパイセンとHさんのお話を聞いて、明日の書き初めに何を書くか決まりました。リン師匠、楽しみにしていてくださいね。',
    cat: '大晦日の夜更かしなら得意よ。サウナで煩悩を洗い流す年越しもいいわね。リン師匠のお淑やかさは鐘の方にお任せするわ。',
    pony: '今年の勉強はこれでおしまいです。来年も皆さんと切磋琢磨できたら嬉しいですね。リンさんには淑女検定も受けていただきたいですけど。',
    tiger: '日本が新年を迎えても、ハワイではまだ大晦日なんですよね。年越しの瞬間を二度楽しめるのは、なんだか得した気分です。',
    rabbit: '夜更かしはちょっと苦手ですけど、今日は皆さんと年を越したいですね。来年もたくさんお城を巡れますように。',
  },
};
// ご指示の配置案（列車・船）
const PLAN = {
  christmas: {
    // 2026-12-21 のご指示：A は View Room からケーキのそば（Dining & Lounge）へ
    train: { 'Dining & Lounge': ['rin', 'monkey', 'squirrel', 'dog', 'cat'], 'View Room': ['pony', 'rabbit'], Room2: ['duck'], Room3: ['tiger'] },
    ship: { 'Dining & Lounge': ['rin', 'monkey', 'squirrel', 'dog', 'cat'], 'View Room': ['pony', 'rabbit'], Room4: ['duck', 'tiger'] },
  },
  omisoka: {
    train: { 'Dining & Lounge': ['rin', 'duck', 'cat', 'tiger'], 'View Room': ['monkey', 'squirrel', 'rabbit'], Room2: ['dog'], Room3: ['pony'] },
    ship: { 'Dining & Lounge': ['rin', 'duck', 'cat', 'tiger'], 'View Room': ['monkey', 'squirrel', 'rabbit'], Room3: ['dog'], Room4: ['pony'] },
  },
  joya: {
    train: { 'View Room': ['rin', 'squirrel', 'duck'], 'Dining & Lounge': ['monkey', 'cat', 'tiger', 'dog'], Room3: ['pony', 'rabbit'] },
    ship: { 'View Room': ['rin', 'squirrel', 'duck'], 'Dining & Lounge': ['monkey', 'cat', 'tiger', 'dog'], Room4: ['pony'], Room3: ['rabbit'] },
  },
};

/* ---------------------------------------------------------------------- */
test('切り替え：12/23 は無人・12/24 から 9 人（出発前の既存の固定セリフ）。乗車開始の日付だけ前倒し（出発日・距離は同じ）', () => {
  assert.equal(JOURNEY_BOUNDARIES.boardingDate, '2026-12-24');
  assert.equal(JOURNEY_BOUNDARIES.departureDate, '2027-01-01');
  assert.equal(getJourneyState({ date: '2026-12-23', distance: 0 }), S.PRELAUNCH_EMPTY);
  assert.equal(getJourneyState({ date: '2026-12-24', distance: 0 }), S.PRELAUNCH_READY);
  assert.equal(at('2026-12-23', 1439).length, 0, '12/23 23:59：無人');
  const s = at('2026-12-24', 0);
  assert.equal(s.length, 9, '12/24 00:00：9 人');
  for (const x of s) {
    assert.equal(x.dialogue, PRELAUNCH_DIALOGUE[x.residentId], '既存の年末スペシャルセリフ');
    assert.equal(x.location, PRELAUNCH_ROOMS[x.residentId]);
  }
});

test('切り替え：境界 7 つ（開始を含み、終了を含まない）。列車の 9 人の場面が 1 分で切り替わり、前の場面が残らない', () => {
  const cases = [
    ['2026-12-23', 1439, 'none'], ['2026-12-24', 0, 'prelaunch'],
    ['2026-12-24', 1439, 'prelaunch'], ['2026-12-25', 0, 'christmas'],
    ['2026-12-25', 1439, 'christmas'], ['2026-12-26', 0, 'prelaunch'],
    ['2026-12-31', 719, 'prelaunch'], ['2026-12-31', 720, 'omisoka'],
    ['2026-12-31', 1259, 'omisoka'], ['2026-12-31', 1260, 'joya'],
    ['2026-12-31', 1439, 'joya'], ['2027-01-01', 0, 'newyear'],
    ['2027-01-01', 1439, 'newyear'], ['2027-01-02', 0, 'schedule'],
  ];
  for (const [d, m, want] of cases) {
    const st = at(d, m);
    assert.equal(sceneOf(st), want, `${d} ${m}`);
    assert.ok(st.every((x) => sceneOf([x]) === want), `${d} ${m}：9 人とも同じ場面`);
    if (want === 'schedule') for (const x of st) assert.equal(x, getResidentState(x.residentId, m, 'train'), '1/2 は通常の schedule そのもの');
  }
  // 12/26〜12/30 は終日 出発前・12/25 は終日 クリスマス
  for (const d of ['2026-12-26', '2026-12-28', '2026-12-30']) for (const m of [0, 720, 1260, 1439]) assert.equal(sceneOf(at(d, m)), 'prelaunch', `${d} ${m}`);
  for (const m of [0, 360, 720, 1080, 1260, 1439]) assert.equal(sceneOf(at('2026-12-25', m)), 'christmas', `12/25 ${m}`);
  // 判定の唯一の表
  assert.deepEqual(YEAR_END_EVENTS.map((e) => [e.scene, e.date, e.from, e.to]), [['christmas', '2026-12-25', 0, 1440], ['omisoka', '2026-12-31', 720, 1260], ['joya', '2026-12-31', 1260, 1440]]);
  assert.equal(yearEndEventAt('2026-12-31', 720)?.scene, 'omisoka');
  assert.equal(yearEndEventAt('2026-12-31', 1260)?.scene, 'joya');
  assert.equal(yearEndEventAt('2026-12-31', 719), null);
  assert.equal(yearEndEventAt('2026-12-25', 600, S.TRAIN_JOURNEY), null, '出発前（PRELAUNCH_READY）の外では起きない');
  // 2027 年中の 12/25・12/31（列車旅の途中）は年末イベントにしない（2026 年だけ）
  for (const [d, km] of [['2027-12-25', 10], ['2027-12-31', 10]]) {
    const { cal } = useDate(d, km);
    reset();
    assert.equal(cal.calendarMode, CM.NONE, d);
  }
});

test('mode：日の単位の calendar mode → resident mode。船は出発前に乗れないので absent のまま（列車だけ差し替え）', () => {
  const want = { '2026-12-23': [CM.NONE, 'absent'], '2026-12-24': [CM.NONE, 'prelaunch'], '2026-12-25': [CM.CHRISTMAS, 'christmas'], '2026-12-26': [CM.NONE, 'prelaunch'], '2026-12-31': [CM.NEW_YEARS_EVE, 'yearend'], '2027-01-01': [CM.NEW_YEAR_DAY, 'newyear'], '2027-01-02': [CM.NONE, 'schedule'] };
  try {
    for (const [d, [mode, train]] of Object.entries(want)) {
      const { j, cal } = useDate(d);
      assert.equal(cal.calendarMode, mode, d);
      assert.equal(getCalendarMode({ date: d, state: j.state }), mode, d);
      assert.equal(cal.residentMode.train, train, d);
      assert.equal(cal.residentMode.ship, 'absent', `${d}：船は出発前は使えない`);
      assert.equal(j.shipAvailable, false, d);
      assert.equal(getJourneyResidentMode('train'), train, d);
    }
  } finally {
    reset();
  }
});

test('会話：字幕はご指示の本文のまま（27 件・表記を変えない）。9 人とも awake・Lock なし・walk しない（公共エリアか自分の部屋）', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(YEAR_END_DIALOGUE)), LINES);
  for (const scene of SCENES) {
    for (const v of ['train', 'ship']) {
      const st = RESIDENT_IDS.map((id) => yearEndResidentState(scene, v, RESIDENT_INFO[id]));
      for (const s of st) {
        assert.equal(s.dialogue, LINES[scene][s.residentId]);
        assert.equal(s.sleeping, false);
        assert.equal(s.locked, false);
        assert.equal(s.calendarOverride, SCENE_MODE[scene]);
        assert.notEqual(s.location, 'Corridor', 'Corridor（歩行の区画）には置かない');
        assert.ok(Object.isFrozen(s));
        // 部屋にいる人は自分の部屋だけ（ほかの人の部屋には入らない）
        if (/^Room/.test(s.location)) assert.equal(HOME_ROOMS[v][s.residentId], s.location, `${scene} ${v} ${s.residentId}`);
      }
      // 配置案どおり
      const got = {};
      for (const s of st) (got[s.location] ??= []).push(s.residentId);
      for (const k of Object.keys(got)) got[k].sort();
      const want = Object.fromEntries(Object.entries(PLAN[scene][v]).map(([k, ids]) => [k, [...ids].sort()]));
      assert.deepEqual(got, want, `${scene} ${v}`);
    }
  }
  // 時刻で変わらない（ランダムなし）・Lock なし（部屋にいる人は全員 awake）
  try {
    for (const [d, ms] of [['2026-12-25', [0, 600, 1439]], ['2026-12-31', [720, 1000, 1259, 1260, 1439]]]) {
      useDate(d);
      for (const m of ms) for (const r of getJourneyAllRoomStates(m, 'train')) assert.equal(r.locked, false, `${d} ${m} ${r.roomId}`);
    }
  } finally {
    reset();
  }
});

test('席：全員の置き場所が引ける。同じ場所の人どうし重ならない。除夜の鐘のソファーは座った人から見て左から S・リンさん・H', () => {
  for (const scene of SCENES) {
    for (const v of ['train', 'ship']) {
      const st = RESIDENT_IDS.map((id) => yearEndResidentState(scene, v, RESIDENT_INFO[id]));
      const res = st.map((s) => [s, resolvePlacement(v, s.residentId, s.location, s)]);
      for (const [s, r] of res) {
        assert.ok(r.ok, `${scene} ${v} ${s.residentId} ${r.error}`);
        if (/^Room/.test(s.location)) assert.equal(r.home, true, '部屋は既存の席');
        else assert.ok(r.calendar && r.placement === CALENDAR_PLACEMENTS[v][s.calendarOverride][s.location][s.residentId], `${scene} ${v} ${s.residentId}：イベントの席`);
      }
      for (let i = 0; i < res.length; i++) for (let k = i + 1; k < res.length; k++) {
        const [a, ra] = res[i];
        const [b, rb] = res[k];
        if (a.location !== b.location || ra.home || rb.home) continue;
        const d = Math.hypot(ra.placement.x - rb.placement.x, ra.placement.z - rb.placement.z);
        assert.ok(d >= BODY_RADIUS[a.residentId] + BODY_RADIUS[b.residentId] + 0.05, `${scene} ${v} ${a.residentId}+${b.residentId} ${d.toFixed(2)}`);
        assert.notEqual(ra.placement.slot, rb.placement.slot);
      }
    }
  }
  // クリスマスの A：列車は S の右隣の床（大晦日の Sy と同じ席・丸テーブルの方を向く）、船はリンさんの隣のアームチェア
  // 【Soba2】大晦日の Sy は M の指定席へ（旧：クリスマスの A と同じ席）
  assert.equal(CALENDAR_PLACEMENTS.train[CM.CHRISTMAS]['Dining & Lounge'].cat.slot, 'floor-roundtable-side');
  assert.equal(CALENDAR_PLACEMENTS.train[CM.OMISOKA]['Dining & Lounge'].tiger.slot, 'lounge-1');
  {
    // S の右（S は丸テーブルの方 = +X を向く → 右 = +Z）・少し後ろ。リンさんの話しかける位置（席の 0.4 m 前）からは 1 m 以上離す
    const a = CALENDAR_PLACEMENTS.train[CM.CHRISTMAS]['Dining & Lounge'].cat;
    const sq = CALENDAR_PLACEMENTS.train[CM.CHRISTMAS]['Dining & Lounge'].squirrel;
    const rin = CALENDAR_PLACEMENTS.train[CM.CHRISTMAS]['Dining & Lounge'].rin;
    assert.equal(a.slot, 'floor-roundtable-side');
    assert.ok(a.z > sq.z && a.x < sq.x, 'S の右後ろ');
    assert.ok(Math.hypot(a.x - rin.x, a.z - (rin.z - 0.4)) > 1.4);
  }
  assert.equal(CALENDAR_PLACEMENTS.ship[CM.CHRISTMAS]['Dining & Lounge'].cat.slot, 'armchair-2');
  // 除夜の鐘：展望窓（-X）を向いて座る → 左 = +Z。z の大きい順に S・リンさん・H
  for (const v of ['train', 'ship']) {
    const t = CALENDAR_PLACEMENTS[v][CM.JOYA]['View Room'];
    assert.ok(t.squirrel.z > t.rin.z && t.rin.z > t.duck.z, v);
    for (const p of [t.squirrel, t.rin, t.duck]) assert.ok(Math.abs(p.facing - Math.PI / 2) < 1e-9, '3 人とも展望窓の方を向く');
    assert.ok(Math.abs(t.squirrel.x - t.rin.x) < 0.05 && Math.abs(t.duck.x - t.rin.x) < 0.05, '同じソファー');
  }
});

test('置き直し：12/31 11:59 → 12:00 → 20:59 → 21:00 → 23:59 で、席が変わる人を置き直し、前の場面の席が残らない', () => {
  const fake = (kind) => ({
    kind,
    characters: Object.fromEntries(RESIDENT_IDS.map((id) => [id, { id, unplaced: true, group: { visible: false, position: { x: 0, y: 0, z: 0 } }, facing: 0, homeSeat: { x: 0, y: 0, z: 0, slot: 'home' }, seat: null }])),
    zoneAt: () => ({ id: 'x' }),
    _placeResident(c, seat, zone, location) { c.unplaced = !seat; c.seat = seat; c.zone = zone; c.location = location; },
    _onResidentsPlaced() {},
  });
  try {
    useDate('2026-12-31');
    const I = fake('train');
    const P = new JourneyResidentPlacer(I);
    const seats = (m) => {
      P.sync(false, m);
      return Object.fromEntries(Object.entries(I.characters).map(([id, c]) => [id, [c.location, c.seat?.slot ?? null, c.schedule?.dialogue]]));
    };
    const a = seats(719);
    for (const id of RESIDENT_IDS) assert.deepEqual(a[id], [PRELAUNCH_ROOMS[id], 'home', PRELAUNCH_DIALOGUE[id]], `11:59 ${id}`);
    for (const [m, scene] of [[720, 'omisoka'], [1259, 'omisoka'], [1260, 'joya'], [1439, 'joya']]) {
      const b = seats(m);
      for (const id of RESIDENT_IDS) {
        const s = yearEndResidentState(scene, 'train', RESIDENT_INFO[id]);
        const r = resolvePlacement('train', id, s.location, s);
        assert.deepEqual(b[id], [s.location, r.home ? 'home' : r.placement.slot, LINES[scene][id]], `${m} ${id}`);
      }
    }
    // 1 月 1 日 0:00（日付が変わった：元日の固定の部屋へ）
    useDate('2027-01-01');
    const c = seats(0);
    for (const id of RESIDENT_IDS) assert.deepEqual(c[id], [PRELAUNCH_ROOMS[id], 'home', NEW_YEAR_DIALOGUE[id]], `1/1 ${id}`);
  } finally {
    reset();
  }
});

test('音声 27 本：受け取ったファイルのまま（再エンコードなし・sha256）。人物フォルダ・場面・字幕が一致し、会話の state から 1 本に決まる', () => {
  const ids = Object.keys(manifest).filter((k) => /_(xmas|omisoka|joya)2026$/.test(k));
  assert.equal(ids.length, 27);
  const cat = new VoiceCatalog(manifest);
  assert.deepEqual(cat.errors, []);
  const DIR = { rin: 'Rin', monkey: 'C', squirrel: 'S', duck: 'H', dog: 'Y', cat: 'A', pony: 'D', tiger: 'Sy', rabbit: 'M' };
  const TAG = { christmas: 'xmas2026', omisoka: 'omisoka2026', joya: 'joya2026' };
  for (const scene of SCENES) {
    for (const v of ['train', 'ship']) {
      for (const id of RESIDENT_IDS) {
        const s = yearEndResidentState(scene, v, RESIDENT_INFO[id]);
        const vid = cat.resolve(s);
        assert.equal(vid, `${DIR[id]}_${TAG[scene]}`, `${scene} ${v} ${id}`);
        const e = manifest[vid];
        assert.equal(e.scene_type, scene);
        assert.equal(e.character_id, id);
        assert.equal(e.file, `voice/${DIR[id]}/${vid}.mp3`);
        assert.equal(e.display_dialogue, LINES[scene][id], '字幕 = manifest の表示セリフ');
        assert.equal(sha('audio/' + e.file), e.sha256, vid);
        assert.ok(e.received_filename.endsWith('.mp3') && e.received_filename.length > 20, '受け取ったファイル名を記録');
      }
    }
  }
  // 既存の音声（出発前・元日）は同じ住人で別の 1 本のまま
  assert.equal(cat.resolve(at('2026-12-24', 0)[0]), '01_rin_prelaunch');
  assert.equal(cat.resolve(at('2026-12-31', 719)[0]), '01_rin_prelaunch');
  assert.equal(cat.resolve(at('2027-01-01', 0)[0]), '01_rin_newyear');
  // ファイルの中身は 27 本とも違う
  assert.equal(new Set(ids.map((k) => manifest[k].sha256)).size, 27);
  for (const k of ids) assert.ok(existsSync(new URL('audio/' + manifest[k].file, root)), k);
});

test('料理：クリスマスはリンさんの前に赤い煙のケーキ。大晦日はリンさんの前に緑の煙のそば・H と A のそばは普通の湯気。除夜の鐘・元日・前後の日は無し', () => {
  try {
    const meals = (d, m, v = 'train') => {
      useDate(d);
      const mode = getJourneyResidentMode(v);
      const { meals: x, missingSlot } = assignMeals(v, getJourneyAllResidentStates(m, v), mode);
      assert.deepEqual(missingSlot, [], `${d} ${m}`);
      return Object.fromEntries([...x.values()].map((y) => [y.residentId, [y.type, MEAL_SMOKE[y.type], y.slot.slot]]));
    };
    assert.deepEqual(meals('2026-12-25', 0), { rin: ['xmas_cake', 'red', 'lounge-4'] });
    assert.deepEqual(meals('2026-12-25', 1439), { rin: ['xmas_cake', 'red', 'lounge-4'] });
    assert.deepEqual(meals('2026-12-31', 720), { rin: ['toshikoshi_soba_green', 'green', 'lounge-4'], duck: ['toshikoshi_soba', 'steam', 'lounge-3'], cat: ['toshikoshi_soba', 'steam', 'floor-roundtable'],
      // 【Soba2】残りの 6 人（旧：この 6 行なし）
      tiger: ['toshikoshi_soba', 'steam', 'lounge-1'], rabbit: ['toshikoshi_soba', 'steam', 'soba-rabbit'], squirrel: ['toshikoshi_soba', 'steam', 'soba-squirrel'],
      monkey: ['toshikoshi_soba', 'steam', 'soba-monkey'], dog: ['toshikoshi_soba', 'steam', 'soba-dog'], pony: ['toshikoshi_soba', 'steam', 'soba-pony'] });
    assert.deepEqual(meals('2026-12-31', 1259), meals('2026-12-31', 720));
    for (const [d, m] of [['2026-12-24', 720], ['2026-12-26', 0], ['2026-12-31', 719], ['2026-12-31', 1260], ['2026-12-31', 1439], ['2027-01-01', 0]]) assert.deepEqual(meals(d, m), {}, `${d} ${m}`);
    // 船も同じ顔ぶれ（データとして。出発前は船に乗れない）
    const ship = (scene) => {
      const st = RESIDENT_IDS.map((id) => yearEndResidentState(scene, 'ship', RESIDENT_INFO[id]));
      const { meals: x, missingSlot } = assignMeals('ship', st, 'yearend');
      assert.deepEqual(missingSlot, []);
      return Object.fromEntries([...x.values()].map((y) => [y.residentId, y.type]));
    };
    assert.deepEqual(ship('christmas'), { rin: 'xmas_cake' });
    assert.deepEqual(ship('omisoka'), { rin: 'toshikoshi_soba_green', duck: 'toshikoshi_soba', cat: 'toshikoshi_soba' });
    assert.deepEqual(ship('joya'), {});
  } finally {
    reset();
  }
  assert.deepEqual(Object.keys(CALENDAR_MEALS).sort(), [CM.CHRISTMAS, CM.OMISOKA, CM.OSOJI /* 【Osoji】C と A の間のバナナ */].sort()); // 旧：[CM.CHRISTMAS, CM.OMISOKA]
  // 部屋（Room）・睡眠中は出さない
  const s = yearEndResidentState('omisoka', 'train', RESIDENT_INFO.dog);
  assert.equal(s.location, 'Room2');
  assert.equal(resolveMealType(s, { mode: 'yearend' }), 'toshikoshi_soba'); // 【Soba2】Y の私室にも年越しそば（旧：null）
});

test('SPECIAL DIALOGUES：3 イベント 27 件を台帳に追加。公開はクリスマス 12/26 00:00・大晦日 / 除夜の鐘 1/1 00:00（JST）。公開前は中身を出さない', () => {
  const L = new SpecialDialogueLedger(json('data/dialogue/special_dialogues.json'));
  assert.deepEqual(L.errors, []);
  assert.deepEqual(L.events.map((e) => [e.eventId, e.publishAt, e.scene, e.dialogues.length]), [
    ['christmas-2026', '2026-12-26T00:00:00+09:00', 'christmas', 9],
    ['osoji-2026', '2026-12-30T00:00:00+09:00', 'osoji', 9], // 【Osoji】（旧：この行なし）
    ['prelaunch-2026', '2027-01-01T00:00:00+09:00', 'prelaunch', 9],
    ['omisoka-2026', '2027-01-01T00:00:00+09:00', 'omisoka', 9],
    ['joya-2026', '2027-01-01T00:00:00+09:00', 'joya', 9],
    ['newyear-2027', '2027-01-02T00:00:00+09:00', 'newyear', 9],
  ]);
  for (const scene of SCENES) {
    const e = L.events.find((x) => x.scene === scene);
    assert.deepEqual(e.dialogues.map((d) => d.character), RESIDENT_IDS.slice());
    for (const d of e.dialogues) {
      assert.equal(d.text, LINES[scene][d.character]);
      assert.equal(manifest[d.voiceId].scene_type, scene);
      assert.equal(d.audio, `audio/${manifest[d.voiceId].file}`);
      assert.equal(sha(d.audio), d.sha256);
      assert.match(d.id, new RegExp(`^fse\\.special\\.${scene}2026\\.${d.character}$`));
    }
  }
  const pub = (date) => Object.fromEntries(L.publicView({ date }).map((e) => [e.eventId, e.published]));
  assert.deepEqual(pub('2026-12-25'), { 'osoji-2026': false /* 【Osoji】（旧：この項なし） */, 'christmas-2026': false, 'prelaunch-2026': false, 'omisoka-2026': false, 'joya-2026': false, 'newyear-2027': false });
  assert.deepEqual(pub('2026-12-26'), { 'osoji-2026': false /* 【Osoji】（旧：この項なし） */, 'christmas-2026': true, 'prelaunch-2026': false, 'omisoka-2026': false, 'joya-2026': false, 'newyear-2027': false });
  assert.deepEqual(pub('2026-12-31'), { 'osoji-2026': true /* 【Osoji】（旧：この項なし） */, 'christmas-2026': true, 'prelaunch-2026': false, 'omisoka-2026': false, 'joya-2026': false, 'newyear-2027': false });
  assert.deepEqual(pub('2027-01-01'), { 'osoji-2026': true /* 【Osoji】（旧：この項なし） */, 'christmas-2026': true, 'prelaunch-2026': true, 'omisoka-2026': true, 'joya-2026': true, 'newyear-2027': false });
  assert.deepEqual(pub('2027-01-02'), { 'osoji-2026': true /* 【Osoji】（旧：この項なし） */, 'christmas-2026': true, 'prelaunch-2026': true, 'omisoka-2026': true, 'joya-2026': true, 'newyear-2027': true });
  // 公開前は字幕・音声を画面へ出さない（12/31 の時点の大晦日・除夜の鐘）
  const view = JSON.stringify(L.publicView({ date: '2026-12-31' }).filter((e) => !e.published));
  for (const scene of ['omisoka', 'joya']) for (const t of Object.values(LINES[scene])) assert.ok(!view.includes(t));
  // 実時間（日付が不明のときだけ）も同じ境界
  const xmas = L.event('christmas-2026');
  assert.equal(isPublished(xmas, Date.parse('2026-12-25T23:59:59+09:00')), false);
  assert.equal(isPublished(xmas, Date.parse('2026-12-26T00:00:00+09:00')), true);
});

test('通常会話の取得：年末の限定会話は記録しない（取得数・達成率・取得履歴は変わらない）', () => {
  const reg = new DialogueRegistry(json('data/dialogue/dialogue_registry.json'));
  for (const scene of SCENES) for (const v of ['train', 'ship']) for (const id of RESIDENT_IDS) assert.equal(reg.resolve(yearEndResidentState(scene, v, RESIDENT_INFO[id]), v), null, `${scene} ${v} ${id}`);
  assert.equal(reg.all.filter((d) => d.status === 'active').length, 409, '通常会話の数は 409 のまま'); // 【Dormy3】+ 3 件（旧：406） // 【Lunch】+ 6 件（旧：400） // 【Talk400】+ 7 件（旧：393） // 【Banter】+ 掛け合い 16 件（旧：377） // 【Nap】+ 昼寝の前の 4 件（C・S・H・D）（旧：373） // 【Scouter】+ 09:15 の C・S、09:45 のリンさん・C・S の 5 件（旧：368） // 【AromaNight】+ M 16:00 の新しい会話 1 件（旧：367） // 【PonyWalk】+ D の散歩の新しいセリフ 2 件（旧：365）
});
