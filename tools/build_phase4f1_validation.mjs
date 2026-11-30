// 【Phase 4F-1】docs/phase4f1_validation.json を作る（repo のルートから）
//   node tools/build_phase4f1_validation.mjs [qa_results.json]
// 各 QA 状態について、journeystate.js の判定（純粋関数）と journeyresidents.js の住人数（01:00 / 11:30）を記録する。
// tests/qa_phase4f1_browser.py の結果（phase4f1_qa_results.json）を渡すと、実ブラウザで測った値も同じ行に入れる。
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { deriveJourney, vehicleScenery, JOURNEY_BOUNDARIES } from '../js/journeystate.js';
import { setJourneyResidentMode, getJourneyAllResidentStates, getJourneyAllRoomStates } from '../js/journeyresidents.js';

const root = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const qaPath = process.argv[2];
const qa = qaPath && existsSync(qaPath) ? JSON.parse(readFileSync(qaPath, 'utf8')) : null;

const CASES = [
  ['2026-12-25', null], ['2026-12-26', null], ['2026-12-31', null],
  ['2027-01-01', 0], ['2027-01-01', 1324], ['2027-01-01', 1325], ['2027-01-01', 1326], ['2027-01-01', 1327],
  ['2027-01-01', 2060], ['2027-01-01', 2061], ['2027-01-01', 2062], ['2027-01-01', 2063], ['2027-01-01', 2500], ['2027-01-01', 5000],
];

const at = (m, v) => {
  const rs = getJourneyAllResidentStates(m, v);
  return { residents: rs.length, sleeping: rs.filter((s) => s.sleeping).length, locked_rooms: getJourneyAllRoomStates(m, v).filter((r) => r.locked).map((r) => r.roomId) };
};

const states = CASES.map(([date, km]) => {
  const j = deriveJourney({ date, distance: km ?? 0 });
  setJourneyResidentMode((v) => j.residentMode[v]);
  const row = {
    date,
    raw_distance: km ?? 0,
    journey_state: j.state,
    train_available: j.trainAvailable,
    ship_available: j.shipAvailable,
    ship_button_visible: j.shipAvailable,
    train_resident_count: getJourneyAllResidentStates(600, 'train').length,
    ship_resident_count: getJourneyAllResidentStates(600, 'ship').length,
    train_effective_distance: j.effectiveTrainDistance,
    ship_effective_distance: j.effectiveShipDistance,
    train_scenery: vehicleScenery(j, 'train'),
    ship_scenery: vehicleScenery(j, 'ship'),
    resident_mode: { ...j.residentMode },
    at_0100: { train: at(60, 'train'), ship: at(60, 'ship') },
    at_1130: { train: at(690, 'train'), ship: at(690, 'ship') },
  };
  setJourneyResidentMode(null);
  const q = `?date=${date}${km != null ? `&km=${km}` : ''}&debug=1&time=0100`;
  const b = qa?.urls?.[q];
  if (b) {
    const pick = (ev) => ev && { placed: ev.placed, visible: ev.visible, colliders_enabled: ev.collidersEnabled, talk_targets: ev.talkTargets, sleeping: ev.sleeping, zzz: ev.zzz, walking: ev.walking, locks: ev.locks, journey_km: ev.journeyKm, scenery_frozen: ev.frozen, scenery_delta_1_2s: ev.sceneryDelta, duplicate_groups: ev.dupGroups.length, nan: ev.nan };
    row.browser = {
      query: q,
      state: b.map.status.currentJourneyState,
      ship_button_display: b.map.shipBtnDisplay,
      ship_model_visible: b.map.shipVisible,
      map_train_km: b.map.trainKm,
      follow_default: b.map.follow,
      ship_boarding_blocked: b.shipBoardingBlocked ?? null,
      train_0100: pick(b.train_0100), train_day: pick(b.train_day),
      ship_0100: pick(b.ship_0100) ?? null, ship_day: pick(b.ship_day) ?? null,
    };
  }
  return row;
});

const out = {
  phase: '4F-1 Journey State Control',
  generated_by: 'tools/build_phase4f1_validation.mjs',
  boundaries: JOURNEY_BOUNDARIES,
  priority: 'date before distance: t < 2026-12-26 EMPTY; t < 2027-01-01 READY; d <= 1325 TRAIN; d <= 2061 SHIP; else COMPLETE',
  date_unknown: 'PRELAUNCH_EMPTY (safe side)',
  states,
  browser_transitions: qa?.transitions ?? null,
  browser_fallback: qa?.fallback ?? null,
  browser_summary: qa ? { failures: qa.failures?.length ?? null, runtime_errors: qa.errors?.length ?? null } : null,
};
writeFileSync(root('docs/phase4f1_validation.json'), `${JSON.stringify(out, null, 1)}\n`);
console.log(`docs/phase4f1_validation.json: ${states.length} states${qa ? ' (+ browser QA)' : ''}`);
