/**
 * journeystate.js — 【Phase 4F-1】Journey State Control（日付 t と累積距離 d による旅程状態）
 * ---------------------------------------------------------------------------
 * 旅程の状態判定を 1 か所に集める。Train / Ship / resident / scenery / MAP HUD は、ここで決めた
 * 「状態」と「状態から導いた値」（effective distance・乗り物の利用可否・resident mode）だけを使い、
 * 日付・距離の条件を個別に書かない。
 *
 *   PRELAUNCH_EMPTY   t < 2026-12-24                    列車 0 km・住人なし・Ship なし
 *   PRELAUNCH_READY   2026-12-24 <= t < 2027-01-01     列車 0 km・9 人が自分の部屋で出発待ち（awake・固定セリフ）・Ship なし
 *                     （12/25 と 12/31 12:00〜は年末の限定イベント：calendarmode.js）
 *   【YearEnd】2026-12-20 のご指示で乗車開始（キャラクター登場）を 12/24 に前倒し（旧：12/26）
 *   TRAIN_JOURNEY     t >= 2027-01-01 かつ d <= 1357    Phase 4E の列車（schedule・歩行・睡眠・Lock・景色）
 *   SHIP_JOURNEY      1358 <= d <= 2092（概念上 1357 < d <= 2092）  住人は船。列車は無人・景色は 1357 km で静止
 *   JOURNEY_COMPLETE  d >= 2093（概念上 d > 2092）     住人は船（schedule 継続）。船の景色は 2093 km で静止
 *   【Omiya】大宮起点（鹿児島中央 1357.2・那覇 2092.2 km）。旧：東京起点の 1325 / 1326 / 2061 / 2062
 *
 * 優先順位：日付 → 距離（2026 年中に GSS へ正の距離が入っていても列車を進めない）。
 *   if (t < 2026-12-24) EMPTY else if (t < 2027-01-01) READY else if (d <= 1357) TRAIN else if (d <= 2092) SHIP else COMPLETE
 *   距離が小数でも同じ式（1357 < d < 1358 は SHIP、2092 < d < 2093 は COMPLETE）。
 *
 * 日付：GSS の `today`（無ければ同じ GSS レスポンスの `date`）。'YYYY-MM-DD' の文字列比較で判定（Date / タイムゾーンを使わない）。
 *   日付が不明（取得失敗・欠落・不正）なら PRELAUNCH_EMPTY（旅を勝手に進めない安全側）。
 *   QA 用：?date=YYYY-MM-DD（不正なら無視して GSS の today）。
 *
 * three.js にも DOM にも依存しない（Node の単体テストから読める）。
 */

export const JOURNEY_STATES = Object.freeze({
  PRELAUNCH_EMPTY: 'PRELAUNCH_EMPTY',
  PRELAUNCH_READY: 'PRELAUNCH_READY',
  TRAIN_JOURNEY: 'TRAIN_JOURNEY',
  SHIP_JOURNEY: 'SHIP_JOURNEY',
  JOURNEY_COMPLETE: 'JOURNEY_COMPLETE',
});
const S = JOURNEY_STATES;

/** 正式な境界（日付は 'YYYY-MM-DD'、距離は累積 km） */
export const JOURNEY_BOUNDARIES = Object.freeze({
  boardingDate: '2026-12-24', // PRELAUNCH_READY の開始（乗車開始・キャラクター登場）。【YearEnd】旧：'2026-12-26'
  departureDate: '2027-01-01', // 通常 journey の開始（列車旅の開始）
  trainEndKm: 1357, // 列車旅 END（d <= 1357 は TRAIN_JOURNEY）【Omiya】旧 1325
  shipStartKm: 1358, // 船旅 START【Omiya】旧 1326
  shipLastKm: 2092, // 船旅の最後の SHIP_JOURNEY（d <= 2092）【Omiya】旧 2061
  shipEndKm: 2093, // 船旅 END（d >= 2093 は JOURNEY_COMPLETE。船の景色はここで固定）【Omiya】旧 2062
});
const B = JOURNEY_BOUNDARIES;

/** PRELAUNCH_READY の部屋割り（正式。列車の HOME_ROOMS と同じであることを unit test で確認） */
export const PRELAUNCH_ROOMS = Object.freeze({
  rin: 'Room1',
  monkey: 'Room2', squirrel: 'Room2', duck: 'Room2', dog: 'Room2',
  cat: 'Room3', pony: 'Room3', tiger: 'Room3', rabbit: 'Room3',
});

/**
 * PRELAUNCH_READY の固定セリフ（時間帯で変えない）。意味はすべて「もうすぐ始まる旅が楽しみ」の範囲。
 * 通常 journey の TSV のセリフ（schedule data）は変更しない。
 */
export const PRELAUNCH_DIALOGUE = Object.freeze({
  rin: 'いよいよ出発ですね。旅先の観光情報も、本も、Ankiも、準備はできています。　',
  monkey: 'もうすぐ出発だね！ 岡山も楽しみだけど、⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️先生とずっと一緒に旅できるのが一番楽しみ！',
  squirrel: '出発が待ち遠しいです。旅先の博物館、⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️師匠とまわりたいです。',
  duck: '出発が待ち遠しいです。リン先生が⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️なことをしていても、史跡だけは見逃さないようにします。',
  dog: 'もうすぐ旅が始まるんですね。書道セットも万全です。',
  cat: 'もうすぐ出発ね。旅先にドーミーインがあったら、大浴場の階と夜景は先に調べておきたいわ。',
  pony: 'もうすぐ出発ですね。旅の途中でも勉強できるように、参考書はちゃんと持ってきました。',
  tiger: '旅が始まるのが待ち遠しいです。途中で見つけた郷土料理、できるだけ覚えて帰りたいですね。',
  rabbit: 'もうすぐ出発ですね！ 旅の途中で、いくつお城を見つけられるか楽しみです。',
});

/* ---------------------------------------------------------------------- */
/* 日付                                                                   */
/* ---------------------------------------------------------------------- */
const pad2 = (n) => String(n).padStart(2, '0');
const JST_OFFSET_MS = 9 * 3600 * 1000;

/** 実在する暦日なら 'YYYY-MM-DD'、そうでなければ null */
function ymd(y, m, d) {
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return null;
  if (y < 1900 || y > 9999 || m < 1 || m > 12 || d < 1) return null;
  const dim = new Date(Date.UTC(y, m, 0)).getUTCDate(); // その月の日数
  if (d > dim) return null;
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

/**
 * 日付の値 → 'YYYY-MM-DD'（不正なら null）。
 *   'YYYY-MM-DD' / 'YYYY/MM/DD' / 'YYYY-M-D'                → その日付（タイムゾーン変換なし）
 *   'YYYY-MM-DDTHH:mm[:ss]'（タイムゾーン表記なし）          → 日付部分
 *   'YYYY-MM-DDTHH:mm:ss(.sss)Z' / '+09:00' などの時刻つき   → その瞬間の JST（Asia/Tokyo）の日付
 *     （GAS が Sheets の日付を JSON にすると UTC の ISO 文字列になる：2026-12-25T15:00:00.000Z = JST 2026-12-26）
 */
export function normalizeJourneyDate(value) {
  if (value == null) return null;
  if (value instanceof Date) {
    const t = value.getTime();
    if (!Number.isFinite(t)) return null;
    const j = new Date(t + JST_OFFSET_MS);
    return ymd(j.getUTCFullYear(), j.getUTCMonth() + 1, j.getUTCDate());
  }
  if (typeof value !== 'string') return null;
  const s = value.trim();
  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(s);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/i.exec(s);
  if (!m) return null;
  if (!ymd(+m[1], +m[2], +m[3])) return null;
  if (!m[7]) return ymd(+m[1], +m[2], +m[3]); // タイムゾーン表記なし：書かれた日付のまま
  const t = Date.parse(s);
  if (!Number.isFinite(t)) return null;
  return normalizeJourneyDate(new Date(t));
}

/**
 * GSS（DHT API）の生 JSON から today を取り出す。
 *   探す順：today → progress.today → data.today → date → data.date（どれも同じ GSS レスポンスの日付）
 * @returns {{ date: string|null, field: string|null, raw: any }}
 */
export function parseGssToday(json) {
  const cands = [
    ['today', json?.today],
    ['progress.today', json?.progress?.today],
    ['data.today', json?.data?.today],
    ['date', json?.date],
    ['data.date', json?.data?.date],
  ];
  for (const [field, v] of cands) {
    if (v == null || v === '') continue;
    const date = normalizeJourneyDate(v);
    if (date) return { date, field, raw: v };
    return { date: null, field, raw: v }; // 値はあるが日付として読めない → 不明（下の候補で補わない）
  }
  return { date: null, field: null, raw: null };
}

/**
 * QA 用の ?date=YYYY-MM-DD を読む（実在する暦日の 'YYYY-MM-DD' だけ）。
 * @param {string} search location.search
 * @returns {{ present: boolean, valid: boolean, date: string|null, raw: string|null }}
 */
export function parseDateOverride(search = '') {
  const q = new URLSearchParams(search);
  if (!q.has('date')) return { present: false, valid: false, date: null, raw: null };
  const raw = q.get('date') ?? '';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
  const date = m ? ymd(+m[1], +m[2], +m[3]) : null;
  return { present: true, valid: !!date, date, raw };
}

/* ---------------------------------------------------------------------- */
/* 状態判定（純粋関数）                                                     */
/* ---------------------------------------------------------------------- */
const toNum = (v) => (typeof v === 'number' ? v : v == null || v === '' ? NaN : Number(v));

/**
 * 日付 t と累積距離 d → journey state（ここが唯一の判定）。
 * @param {{ date: string|null, distance: number|null }} input date = 'YYYY-MM-DD'（不明なら null）、distance = 累積 km
 */
export function getJourneyState({ date, distance } = {}) {
  const t = normalizeJourneyDate(date);
  if (!t || t < B.boardingDate) return S.PRELAUNCH_EMPTY; // 日付不明も「出発前・空」（安全側）
  if (t < B.departureDate) return S.PRELAUNCH_READY;
  let d = toNum(distance);
  if (!Number.isFinite(d) || d < 0) d = 0; // 距離が不明・負：進めない
  if (d <= B.trainEndKm) return S.TRAIN_JOURNEY;
  if (d <= B.shipLastKm) return S.SHIP_JOURNEY;
  return S.JOURNEY_COMPLETE;
}

/**
 * 状態から導く値（Train / Ship / resident / scenery / MAP が使う）。
 * @param {{ date: string|null, distance: number|null }} input
 * @returns {{
 *   state: string, date: string|null, rawDistance: number|null,
 *   effectiveDistance: number,            // MAP・HUD に出す累積 km（prelaunch は 0）
 *   effectiveTrainDistance: number,       // 列車の位置・車窓
 *   effectiveShipDistance: number|null,   // 船の位置・車窓（船が使えない状態は null）
 *   trainAvailable: boolean, shipAvailable: boolean,
 *   trainSceneryMoving: boolean, shipSceneryMoving: boolean,
 *   residentMode: { train: 'absent'|'prelaunch'|'schedule', ship: 'absent'|'prelaunch'|'schedule' },
 *   residentVehicle: 'train'|'ship'|null, // 住人がいる乗り物
 *   defaultVehicle: 'train'|'ship',       // VEHICLE VIEW の既定の追跡対象
 * }}
 */
export function deriveJourney({ date, distance } = {}) {
  const state = getJourneyState({ date, distance });
  const t = normalizeJourneyDate(date);
  const n = toNum(distance);
  const raw = Number.isFinite(n) ? n : null;
  const d = raw != null && raw > 0 ? raw : 0;
  const base = { state, date: t, rawDistance: raw };
  switch (state) {
    case S.PRELAUNCH_EMPTY:
    case S.PRELAUNCH_READY:
      return Object.freeze({
        ...base,
        effectiveDistance: 0,
        effectiveTrainDistance: 0,
        effectiveShipDistance: null,
        trainAvailable: true,
        shipAvailable: false,
        trainSceneryMoving: false,
        shipSceneryMoving: false,
        residentMode: Object.freeze({ train: state === S.PRELAUNCH_READY ? 'prelaunch' : 'absent', ship: 'absent' }),
        residentVehicle: state === S.PRELAUNCH_READY ? 'train' : null,
        defaultVehicle: 'train',
      });
    case S.TRAIN_JOURNEY:
      return Object.freeze({
        ...base,
        effectiveDistance: d,
        effectiveTrainDistance: Math.min(d, B.trainEndKm),
        effectiveShipDistance: null,
        trainAvailable: true,
        shipAvailable: false,
        trainSceneryMoving: true,
        shipSceneryMoving: false,
        residentMode: Object.freeze({ train: 'schedule', ship: 'absent' }),
        residentVehicle: 'train',
        defaultVehicle: 'train',
      });
    case S.SHIP_JOURNEY:
      return Object.freeze({
        ...base,
        effectiveDistance: d,
        effectiveTrainDistance: B.trainEndKm,
        effectiveShipDistance: d,
        trainAvailable: true,
        shipAvailable: true,
        trainSceneryMoving: false,
        shipSceneryMoving: true,
        residentMode: Object.freeze({ train: 'absent', ship: 'schedule' }),
        residentVehicle: 'ship',
        defaultVehicle: 'ship',
      });
    default: // JOURNEY_COMPLETE
      return Object.freeze({
        ...base,
        effectiveDistance: d,
        effectiveTrainDistance: B.trainEndKm,
        effectiveShipDistance: B.shipEndKm,
        trainAvailable: true,
        shipAvailable: true,
        trainSceneryMoving: false,
        shipSceneryMoving: false,
        residentMode: Object.freeze({ train: 'absent', ship: 'schedule' }),
        residentVehicle: 'ship',
        defaultVehicle: 'ship',
      });
  }
}

/**
 * 乗車時の車窓（乗り物ごと）。liveKm = MAP の「昨日 → 今日」再生中の km（無ければ null）。
 *   列車：TRAIN_JOURNEY は再生中の km（<= 1357）、それ以外は effective（0 または 1357）で静止【Omiya】旧 1325
 *   船  ：SHIP_JOURNEY は再生中の km（1358〜d）、JOURNEY_COMPLETE は 2093 で静止【Omiya】旧 1326・2062
 * @returns {{ km: number, moving: boolean } | null} 乗れない乗り物は null
 */
export function vehicleScenery(j, kind, liveKm = null) {
  if (!j) return null;
  const live = Number.isFinite(liveKm) ? liveKm : null;
  if (kind === 'train') {
    if (!j.trainAvailable) return null;
    if (j.state === S.TRAIN_JOURNEY) return { km: Math.max(0, Math.min(live ?? j.effectiveTrainDistance, j.effectiveTrainDistance)), moving: true };
    return { km: j.effectiveTrainDistance, moving: false };
  }
  if (kind === 'ship') {
    if (!j.shipAvailable) return null;
    if (j.state === S.SHIP_JOURNEY) {
      const km = live != null && live >= B.shipStartKm ? Math.min(live, j.effectiveShipDistance) : j.effectiveShipDistance;
      return { km: Math.max(B.shipStartKm, Math.min(km, B.shipLastKm)), moving: true };
    }
    return { km: j.effectiveShipDistance, moving: false };
  }
  return null;
}

/** MAP の列車・船の「昨日 → 今日」に渡す km（prelaunch は 0 → 0。それ以外は従来どおり GSS の値） */
export function vehicleProgressFor(j, progress) {
  if (!j || j.state === S.PRELAUNCH_EMPTY || j.state === S.PRELAUNCH_READY) return { ...progress, previousKm: 0, currentKm: 0 };
  return progress;
}

/** PRELAUNCH_READY の住人 state（schedule の state と同じ形。schedule data は書き換えない） */
export function prelaunchResidentState(vehicle, info) {
  const id = info.id;
  return Object.freeze({
    vehicle,
    residentId: id,
    code: info.code,
    displayName: info.name,
    location: PRELAUNCH_ROOMS[id],
    locked: false,
    sleeping: false,
    dialogue: PRELAUNCH_DIALOGUE[id],
    note: '出発待機（PRELAUNCH_READY・journey state override）',
    startMinutes: 0,
    endMinutes: 1440,
    span: '00:00–24:00',
    row: null,
    journeyOverride: S.PRELAUNCH_READY,
  });
}
