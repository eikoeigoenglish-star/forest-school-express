/**
 * interior/roomaccess.js — 【Phase 3】Room Lock を室内の Door・Warp（現在地メニュー）・区画の描画（culling）へつなぐ
 * ---------------------------------------------------------------------------
 * 判定元は Phase 2.5 の getRoomState(roomId, minutesOfDay, vehicleType) だけ（ここでは時刻から Lock を計算しない）。
 *   Lock の正式ルール（1 人以上いて全員 sleeping）は residentschedule.js で検証済み。
 *
 * 1 つの Room について、Lock なら次の 3 つが必ず一致する（deriveRoomAccess）：
 *   Door … 外から入る扉は開けられない（blocked）。中にいれば退出のために開けられる（閉じ込めない）
 *   Warp … 現在地メニューの項目は残したまま disabled（🔒）
 *   Zone … 葉っぱが部屋（とそのバルコニー）の外にいる限り、その区画は描かない・住人の更新もしない
 *          （中にいる間は描き続ける：lockedButOccupiedByPlayer。強制移動もしない）
 *
 * 更新は 1 か所：TrainInterior.update から tick(dt) を呼び、0.5 秒ごとに schedule clock の「分」を見るだけ。
 *   分が変わった（または乗車した）ときだけ getRoomState を引き直し、変化があれば onChange を 1 回呼ぶ
 *   （室内側で 扉・メニュー・見える区画 を同じフレームで更新する）。毎フレームの再判定はしない。
 *
 * 対象の部屋：列車 Room1〜3・船 Room1〜4（getVehicleRooms）。区画 ID は 'room1'… / 船のバルコニーは 'room1b'…（部屋の一部）。
 * Dining & Lounge・View Room（とそのバルコニー）・Corridor・Aft Observation Deck は対象外（常に入れる）。
 *
 * three.js にも DOM にも依存しない（Node の単体テストから読める）。
 */
import { getScheduleTime } from '../scheduleclock.js';
import { getRoomState, getVehicleRooms } from '../residentschedule.js';

/** 'Room3' → 'room3'（室内の区画 ID） */
export const roomZoneId = (roomId) => `room${roomId.replace(/^Room/, '')}`;
/** 'room3' / 'room3b'（バルコニー） → 'Room3'。部屋でなければ null */
export function zoneRoomId(zoneId) {
  const m = /^room(\d+)b?$/.exec(zoneId ?? '');
  return m ? `Room${m[1]}` : null;
}

/** 日中（06:00〜20:00）に Lock している部屋は「お昼寝中」、それ以外は「就寝中」（表示の文言だけに使う） */
export function lockReason(minutesOfDay) {
  return minutesOfDay >= 360 && minutesOfDay < 1200 ? 'nap' : 'night';
}
export const REASON_TEXT = { nap: 'お昼寝中', night: '就寝中' };

/**
 * Room の Lock と「葉っぱが中にいるか」から、Door・Warp・Zone の状態を導く（純粋関数。テストでも使う）
 * @param {{ locked: boolean }} roomState getRoomState の戻り値
 * @param {boolean} playerInside 葉っぱがその部屋（またはバルコニー）にいる
 */
export function deriveRoomAccess(roomState, playerInside) {
  const locked = !!roomState?.locked;
  return {
    locked,
    playerInside,
    door: locked ? 'blocked' : 'open', // 外からの入室
    exit: 'allowed', // 中からの退出はいつでも
    warp: locked ? 'disabled' : 'enabled',
    zoneEligibleFromOutside: !locked, // 外から描いてよいか（扉が開いていれば）
    lockedOut: locked && !playerInside, // いま入室・描画を止める対象
    lockedButOccupiedByPlayer: locked && playerInside,
  };
}

export class RoomAccess {
  /**
   * @param {{ kind: 'train'|'ship', zone?: { id: string } }} interior 室内（kind と、いまの区画 zone を読む）
   * @param {{ onChange?: (access: RoomAccess) => void }} [opts]
   */
  constructor(interior, opts = {}) {
    this.interior = interior;
    this.onChange = opts.onChange ?? null;
    this.vehicle = interior.kind;
    this.roomIds = getVehicleRooms(this.vehicle); // ['Room1', …]
    this.zoneIds = this.roomIds.map(roomZoneId); // ['room1', …]
    this.minute = -1;
    this.rooms = {}; // zoneId → { roomId, zoneId, locked, state }
    this._t = 0;
  }

  /** 乗車したとき・時刻を変えたときなど：すぐに引き直す */
  refresh(force = false) {
    const m = getScheduleTime().minutesOfDay;
    if (!force && m === this.minute) return false;
    this.minute = m;
    let changed = force;
    for (const roomId of this.roomIds) {
      const zoneId = roomZoneId(roomId);
      const state = getRoomState(roomId, m, this.vehicle);
      const locked = !!state?.locked;
      const prev = this.rooms[zoneId];
      if (!prev || prev.locked !== locked) changed = true;
      this.rooms[zoneId] = { roomId, zoneId, locked, state };
    }
    if (changed) this.onChange?.(this);
    return changed;
  }

  /** 毎フレーム呼ばれる。0.5 秒ごとに「分」が変わったかだけを見る */
  tick(dt) {
    this._t += dt;
    if (this._t < 0.5 && this.minute >= 0) return false;
    this._t = 0;
    return this.refresh();
  }

  /** 区画 ID（'room3' / バルコニー 'room3b'）が Lock 中の部屋か */
  isLocked(zoneId) {
    const r = zoneRoomId(zoneId);
    return !!(r && this.rooms[roomZoneId(r)]?.locked);
  }

  /** 葉っぱがその部屋（またはバルコニー）にいる */
  isPlayerInside(zoneId) {
    const r = zoneRoomId(zoneId);
    return !!r && zoneRoomId(this.interior.zone?.id) === r;
  }

  /** Lock 中で、葉っぱが外にいる（入室・描画を止める） */
  isLockedOut(zoneId) {
    return this.isLocked(zoneId) && !this.isPlayerInside(zoneId);
  }

  /** 扉 ID → その扉が外（廊下）と仕切っている部屋の区画 ID。廊下側の引き戸だけ（バルコニーのガラス戸などは null） */
  doorRoomZone(doorId) {
    const m = /^(room\d+)-door$/.exec(doorId ?? '');
    return m && this.zoneIds.includes(m[1]) ? m[1] : null;
  }

  /** 'room3' → 'nap' | 'night' | null（Lock していない） */
  reason(zoneId) {
    return this.isLocked(zoneId) ? lockReason(this.minute) : null;
  }

  /** 表示用の部屋名：'room3' → 'Room 3' */
  label(zoneId) {
    const r = zoneRoomId(zoneId);
    return r ? r.replace(/^Room/, 'Room ') : zoneId;
  }

  /** Debug / QA 用：部屋ごとの Door・Warp・Zone（visible = いま描いている区画の Set） */
  snapshot(visible) {
    return this.zoneIds.map((zoneId) => {
      const r = this.rooms[zoneId];
      const a = deriveRoomAccess(r?.state, this.isPlayerInside(zoneId));
      const zoneActive = !!visible?.has(zoneId);
      return {
        roomId: r?.roomId ?? zoneRoomId(zoneId),
        zoneId,
        locked: a.locked,
        playerInside: a.playerInside,
        door: a.door,
        warp: a.warp,
        zone: a.lockedOut ? (zoneActive ? 'closing' : 'culled') : a.lockedButOccupiedByPlayer ? 'kept (player inside)' : zoneActive ? 'active' : 'idle',
        zoneActive,
        lockedOut: a.lockedOut,
        reason: this.reason(zoneId),
      };
    });
  }
}
