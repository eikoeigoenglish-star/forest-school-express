/**
 * audio/voicecatalog.js — 【Voice】voice manifest（audio/voice_manifest.json）→ 会話の state から voiceId を引く
 * ---------------------------------------------------------------------------
 * 音声とセリフの紐付けは manifest の voiceId と usages だけで行う。表示テキストと音声ファイル名・audio_source_text の
 * 文字列比較は一切しない（表示は ⭐️ᗪᗝᕼᗴᑎ丅ᗩI⭐️、音声は「ド変態」と読ませるなど、意図的に異なるため）。
 *
 *   normal    … usages の { vehicle, start, end, location } と、schedule の state（vehicle・startMinutes・endMinutes・
 *                location）が一致する voiceId（列車と船で同じ音声を共用するものは usages が 2 つ以上）
 *   prelaunch … PRELAUNCH_READY の固定 state（journeyOverride）→ 住人ごとの prelaunch 音声
 *   newyear   … 元日（calendarOverride NEW_YEAR_DAY）の固定 state → 住人ごとの newyear 音声
 *   christmas / omisoka / joya … 【YearEnd】年末の限定イベント（calendarOverride CHRISTMAS / OMISOKA / JOYA）→ 住人ごとの音声
 * sleeping（dialogue = null）は音声なし（null）。
 * three.js にも DOM にも依存しない（Node の単体テストから読める）。
 */
import { JOURNEY_STATES } from '../journeystate.js';
import { CALENDAR_MODES } from '../calendarmode.js';

/** 【YearEnd】calendarOverride → 音声の場面 */
const YEAR_END_SCENE = Object.freeze({ [CALENDAR_MODES.CHRISTMAS]: 'christmas', [CALENDAR_MODES.OMISOKA]: 'omisoka', [CALENDAR_MODES.JOYA]: 'joya', [CALENDAR_MODES.OSOJI]: 'osoji' }); // 【Osoji】+ osoji

/** manifest の場所（index.html からの相対パス）。音声ファイルの URL は manifest の file をこの場所から解決する */
export const VOICE_MANIFEST_URL = './audio/voice_manifest.json';
export const VOICE_SCENES = Object.freeze(['normal', 'prelaunch', 'newyear', 'christmas', 'omisoka', 'joya', 'osoji']); // 【Osoji】+ osoji  【YearEnd】+ christmas・omisoka・joya

const usageKey = (vehicle, charId, start, end, location) => `${vehicle}|${charId}|${start}|${end}|${location}`;

export class VoiceCatalog {
  /**
   * @param {Record<string, object>} manifest voice_manifest.json の中身（voiceId → entry）
   * @param {{ baseUrl?: string }} [opts] baseUrl：manifest の URL（file の相対パスの基準）
   */
  constructor(manifest, opts = {}) {
    if (!manifest || typeof manifest !== 'object') throw new TypeError('voice manifest must be an object');
    this.baseUrl = opts.baseUrl ?? null;
    this.entries = new Map();
    this.normal = new Map(); // usageKey → voiceId
    this.special = new Map(); // `${scene}|${charId}` → voiceId
    this.errors = [];
    for (const [id, e] of Object.entries(manifest)) {
      if (!e || typeof e.file !== 'string' || typeof e.character_id !== 'string' || !VOICE_SCENES.includes(e.scene_type)) {
        this.errors.push(`invalid entry: ${id}`);
        continue;
      }
      this.entries.set(id, e);
      if (e.scene_type === 'normal') {
        for (const u of e.usages ?? []) {
          const k = usageKey(u.vehicle, e.character_id, u.start, u.end, u.location);
          if (this.normal.has(k) && this.normal.get(k) !== id) this.errors.push(`duplicate usage: ${k} (${this.normal.get(k)} / ${id})`);
          else this.normal.set(k, id);
        }
      } else {
        const k = `${e.scene_type}|${e.character_id}`;
        if (this.special.has(k)) this.errors.push(`duplicate ${e.scene_type} voice: ${e.character_id}`);
        else this.special.set(k, id);
      }
    }
  }

  get size() {
    return this.entries.size;
  }

  has(voiceId) {
    return this.entries.has(voiceId);
  }

  entry(voiceId) {
    return this.entries.get(voiceId) ?? null;
  }

  /** 音声ファイルの URL（manifest の file を manifest の場所から解決） */
  urlFor(voiceId) {
    const e = this.entries.get(voiceId);
    if (!e) return null;
    if (!this.baseUrl) return e.file;
    try {
      return new URL(e.file, this.baseUrl).href;
    } catch {
      return e.file;
    }
  }

  /** 会話の場面（state）の種類：'normal' | 'prelaunch' | 'newyear'（state の印で判定。テキストは見ない） */
  static sceneOf(state) {
    if (!state) return null;
    if (state.journeyOverride === JOURNEY_STATES.PRELAUNCH_READY) return 'prelaunch';
    if (state.calendarOverride === CALENDAR_MODES.NEW_YEAR_DAY) return 'newyear';
    const ye = YEAR_END_SCENE[state.calendarOverride]; // 【YearEnd】
    if (ye) return ye;
    return 'normal';
  }

  /**
   * 住人の今の state（RoomCharacter.schedule = journeyresidents.js の state）→ voiceId（無ければ null）
   * @param {object|null} state { vehicle, residentId, location, startMinutes, endMinutes, dialogue, sleeping, journeyOverride?, calendarOverride? }
   * @param {string} [vehicle] state.vehicle が無いときの乗り物
   */
  resolve(state, vehicle = undefined) {
    if (!state || typeof state.dialogue !== 'string' || !state.dialogue.length) return null; // sleeping・セリフなし
    const charId = state.residentId;
    const scene = VoiceCatalog.sceneOf(state);
    if (scene !== 'normal') return this.special.get(`${scene}|${charId}`) ?? null;
    const v = state.vehicle ?? vehicle;
    return this.normal.get(usageKey(v, charId, state.startMinutes, state.endMinutes, state.location)) ?? null;
  }
}
