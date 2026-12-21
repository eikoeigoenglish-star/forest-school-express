/**
 * collection/specialdialogues.js — 【Final:special】SPECIAL DIALOGUES（限定会話の台帳と公開判定）
 * ---------------------------------------------------------------------------
 * 台帳：data/dialogue/special_dialogues.json（tools/build_special_dialogues.mjs が既存の限定会話から作る）
 *   { events: [{ eventId, name, nameEn, startDate, endDate, publishAt（ISO・+09:00）, scene, vehicles, dialogues: [{ id, character, text, voiceId, audio }] }] }
 * 公開判定：publishAt（イベント最終日の翌日 00:00 JST）と「今日の日付」の比較だけ。
 *   【Final:specialDate】日付の優先順位（2026-12-19 02:05 のご指示。将来の限定セリフの検証のため）：
 *     1. URL パラメータ ?date=YYYY-MM-DD　2. GSS の today（どちらも JST の暦日。main.js が Journey State の date を setSpecialDialoguesDate で渡す）
 *     3. どちらも無いとき（GSS の取得失敗など）だけ端末の時計（実時間）
 *     旧：端末の時計（実時間）だけ（?date= では公開されなかった）
 *   公開日時は 00:00 JST なので、暦日どうしの比較（今日 >= 公開日）で「翌日 00:00 に公開」と同じになる
 *   ・TIME SETTINGS（車内の生活時間）・旅程の距離・イベント当日に会話を聞いたかどうかは使わない
 *   ・公開前は字幕・音声・会話の数より細かい内容を画面へ出さない（publicView）
 * 通常会話（dialogue_registry.json・365 件）・取得履歴・達成率とは別。取得の記録もしない（公開後はいつでも聞ける）。
 * three.js にも DOM にも依存しない（Node の単体テストから読める）。
 */
import { normalizeJourneyDate } from '../journeystate.js';

export const SPECIAL_DIALOGUES_URL = './data/dialogue/special_dialogues.json';

let currentDate = null;
/** 【Final:specialDate】main.js から：Journey State の date（?date= ＞ GSS today。JST の暦日）。変わったら true */
export function setSpecialDialoguesDate(date) {
  const d = normalizeJourneyDate(date);
  if (d === currentDate) return false;
  currentDate = d;
  return true;
}
export const specialDialoguesDate = () => currentDate;

/** 'YYYY-MM-DDTHH:mm:ss+09:00' → epoch ms（読めなければ NaN） */
export function publishTime(event) {
  const t = Date.parse(event?.publishAt ?? '');
  return Number.isFinite(t) ? t : NaN;
}

/** 公開日（JST の暦日 'YYYY-MM-DD'。読めなければ null） */
export function publishDateJst(event) {
  return Number.isFinite(publishTime(event)) ? normalizeJourneyDate(event.publishAt) : null;
}

/**
 * 公開済みか。when：{ date?: 'YYYY-MM-DD'（?date= ＞ GSS today）, nowMs?: 実時間 } または実時間の epoch ms（数）
 *   date があれば暦日で比べ（今日 >= 公開日）、無いときだけ実時間で比べる。公開日時が読めないイベントは公開しない（安全側）
 */
export function isPublished(event, when) {
  const w = typeof when === 'number' ? { nowMs: when } : when ?? {};
  const date = normalizeJourneyDate(w.date ?? null);
  if (date) {
    const p = publishDateJst(event);
    return !!p && date >= p;
  }
  const t = publishTime(event);
  return Number.isFinite(t) && Number.isFinite(w.nowMs) && w.nowMs >= t;
}

/** 公開日時の表示（JST・'YYYY/MM/DD HH:mm'）。端末のタイムゾーンに関係なく JST で出す */
export function formatPublishJst(event) {
  const t = publishTime(event);
  if (!Number.isFinite(t)) return '';
  const j = new Date(t + 9 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, '0');
  return `${j.getUTCFullYear()}/${p(j.getUTCMonth() + 1)}/${p(j.getUTCDate())} ${p(j.getUTCHours())}:${p(j.getUTCMinutes())}`;
}

export class SpecialDialogueLedger {
  /** @param {{ events?: object[] }} json */
  constructor(json) {
    const evs = Array.isArray(json?.events) ? json.events : [];
    this.errors = [];
    const ids = new Set();
    const eventIds = new Set();
    this.events = [];
    for (const e of evs) {
      if (!e || typeof e.eventId !== 'string' || !e.eventId || eventIds.has(e.eventId) || !Number.isFinite(publishTime(e)) || !Array.isArray(e.dialogues)) {
        this.errors.push(`invalid event: ${e?.eventId ?? '?'}`);
        continue;
      }
      eventIds.add(e.eventId);
      const dialogues = e.dialogues.filter((d) => {
        const ok = d && typeof d.id === 'string' && !ids.has(d.id) && typeof d.character === 'string' && typeof d.text === 'string' && d.text.trim() && typeof d.voiceId === 'string';
        if (!ok) this.errors.push(`invalid dialogue: ${e.eventId}/${d?.id ?? '?'}`);
        else ids.add(d.id);
        return ok;
      });
      this.events.push(Object.freeze({ ...e, dialogues: Object.freeze(dialogues.map((d) => Object.freeze({ ...d }))) }));
    }
    // 【YearEnd】同じ公開日時（大晦日・除夜の鐘・出発前）は開始日順、同じ日は台帳の順（時刻順に並べてある）。旧：公開日時 → eventId の文字順
    this.events.sort((a, b) => publishTime(a) - publishTime(b) || String(a.startDate ?? '').localeCompare(String(b.startDate ?? '')));
  }

  get size() {
    return this.events.reduce((s, e) => s + e.dialogues.length, 0);
  }

  event(eventId) {
    return this.events.find((e) => e.eventId === eventId) ?? null;
  }

  /**
   * 画面に出してよい形（公開前は字幕・音声・キャラクターを含めない）
   * @param {{ date?: string|null, nowMs?: number } | number} when isPublished と同じ
   */
  publicView(when) {
    return this.events.map((e) => {
      const published = isPublished(e, when);
      const base = { eventId: e.eventId, name: e.name, nameEn: e.nameEn, publishAt: e.publishAt, publishLabel: formatPublishJst(e), count: e.dialogues.length, published };
      return published ? { ...base, startDate: e.startDate, endDate: e.endDate, dialogues: e.dialogues } : base;
    });
  }

  /** 公開済みのイベントの会話（公開前は null） */
  dialoguesFor(eventId, when) {
    const e = this.event(eventId);
    return e && isPublished(e, when) ? e.dialogues : null;
  }
}

/** 台帳を読む（失敗しても例外を出さない。null = SPECIAL DIALOGUES を出さない） */
export async function loadSpecialDialogues({ url = SPECIAL_DIALOGUES_URL, fetchFn = globalThis.fetch?.bind(globalThis) } = {}) {
  try {
    const res = await fetchFn(url, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return new SpecialDialogueLedger(await res.json());
  } catch (e) {
    console.warn('[collection] 限定会話台帳を読み込めませんでした（SPECIAL DIALOGUES は出しません）', e);
    return null;
  }
}
