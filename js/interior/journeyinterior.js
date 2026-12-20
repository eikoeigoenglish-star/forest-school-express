/**
 * interior/journeyinterior.js — 【Phase 4F-1】室内の住人配置・Room Lock を journey state に従わせる（薄い subclass）
 * ---------------------------------------------------------------------------
 * Phase 4A の ResidentPlacer（residentplacement.js）と Phase 3 の RoomAccess（roomaccess.js）は変更しない（md5 で凍結）。
 * 入力の state だけを journeyresidents.js（journey override 込み）に差し替える。
 *
 *   mode 'schedule'  … 親クラスの処理そのもの（Phase 4E と同じ：schedule・walk・sleeping・Zzz・Lock・dialogue）
 *   mode 'absent'    … 住人を全員 _placeResident(c, null) で外す（model 非表示・collider 無効・interaction target 対象外・
 *                      Zzz は Group の子なので一緒に消える・walk の patrol も onPlaced(null) で止まる）。部屋は空室 → Lock しない
 *   mode 'prelaunch' … 9 人を列車の自分の部屋の既存の席（homeSeat）へ。awake・固定セリフ。部屋は全員 awake → Lock しない。
 *                      Corridor へ出ないので walk しない（patrol は movement zone の location でだけ始まる）
 *   mode 'newyear'   … 【Phase 4F-6】元日（calendarmode.js）。'prelaunch' と同じ経路（固定の部屋・awake・Lock なし・walk なし）で、
 *                      セリフだけ元日専用。この file のコードは mode 名に依存しない（schedule 以外は同じ処理）
 *   mode 'christmas' / 'yearend' … 【YearEnd】年末の限定イベント。公共エリアの席（residentplacement.js CALENDAR_PLACEMENTS）は state で決まり、
 *                      12/31 は同じ mode のまま分で場面が変わるので、場所だけでなく置き場所の鍵（key）・state が変わっても置き直す
 *
 * mode が変わったら（乗車・DHT.debug.setJourney）その分の判定を強制的にやり直す（同じ分でも置き直す）。
 * three.js にも DOM にも依存しない（Node の単体テストから読める）。
 */
import { getScheduleTime } from '../scheduleclock.js';
import { ResidentPlacer, resolvePlacement } from './residentplacement.js';
import { RoomAccess, roomZoneId } from './roomaccess.js';
import { getJourneyResidentMode, getJourneyResidentState, getJourneyRoomState } from '../journeyresidents.js';

export class JourneyResidentPlacer extends ResidentPlacer {
  constructor(interior) {
    super(interior);
    this.mode = null;
  }

  sync(force = false, minute = getScheduleTime().minutesOfDay) {
    const mode = getJourneyResidentMode(this.vehicle);
    if (mode !== this.mode) {
      this.mode = mode;
      force = true; // mode が変わった：同じ分でも全員を置き直す
    }
    if (mode === 'schedule') return super.sync(force, minute);
    if (!force && minute === this.minute) return false;
    this.minute = minute;
    const I = this.interior;
    let moved = false;
    for (const [id, c] of Object.entries(I.characters)) {
      const state = getJourneyResidentState(id, minute, this.vehicle);
      const prev = this.current[id];
      c.schedule = state; // absent は null（sleeping の見た目も外れる）、prelaunch は awake の固定 state
      if (!state) {
        if (force || prev?.zone !== null) {
          I._placeResident(c, null, null, null);
          moved = true;
        }
        this.current[id] = { location: null, zone: null, key: null, state: null, absent: true };
        continue;
      }
      const r = resolvePlacement(this.vehicle, id, state.location, state); // 【YearEnd】イベントの席は state で決まる（旧：state を渡さない）
      if (!force && prev && !prev.absent && prev.location === state.location && (!r.ok || prev.key === r.key)) { // 【YearEnd】席が変われば置き直す
        prev.state = state;
        continue;
      }
      if (!r.ok) {
        this._fail(id, minute, `${r.error}: ${state.location} (journey ${mode})`);
        I._placeResident(c, null, null, null);
        this.current[id] = { location: state.location, zone: null, key: null, state, error: r.error };
        moved = true;
        continue;
      }
      I._placeResident(c, r.home ? c.homeSeat : r.placement, r.zone, state.location);
      this.current[id] = { location: state.location, zone: r.zone, key: r.key, state };
      this.moves++;
      moved = true;
    }
    if (moved || force) I._onResidentsPlaced?.();
    return moved;
  }

  snapshot() {
    return super.snapshot().map((p) => ({ ...p, absent: !!this.current[p.id]?.absent, journeyMode: this.mode ?? 'schedule' }));
  }
}

export class JourneyRoomAccess extends RoomAccess {
  constructor(interior, opts) {
    super(interior, opts);
    this.journeyMode = null;
  }

  refresh(force = false) {
    const mode = getJourneyResidentMode(this.vehicle);
    if (mode !== this.journeyMode) {
      this.journeyMode = mode;
      force = true;
    }
    if (mode === 'schedule') return super.refresh(force); // Phase 3 の Room Lock そのもの
    // absent / prelaunch：入力の room state だけを journey override 込みにして、同じ形で持つ（Lock の式は同じ）
    const m = getScheduleTime().minutesOfDay;
    if (!force && m === this.minute) return false;
    this.minute = m;
    let changed = force;
    for (const roomId of this.roomIds) {
      const zoneId = roomZoneId(roomId);
      const state = getJourneyRoomState(roomId, m, this.vehicle);
      const locked = !!state?.locked;
      const prev = this.rooms[zoneId];
      if (!prev || prev.locked !== locked) changed = true;
      this.rooms[zoneId] = { roomId, zoneId, locked, state };
    }
    if (changed) this.onChange?.(this);
    return changed;
  }
}
