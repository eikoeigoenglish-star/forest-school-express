/**
 * scheduledebug.js — SCHEDULE DEBUG 枠（?debug=1 のときだけ）
 * ---------------------------------------------------------------------------
 * 【Phase 1】schedule clock（scheduleclock.js）・km・見た目の timeMode・いまの画面（MAP / TRAIN / SHIP）
 * 【Phase 2.5】Vehicle 行（いま表示している schedule：TRAIN / SHIP と、その決め方）と Rooms 行（部屋ごとの Lock）。
 *            住人の state は「分」か「乗り物」が変わったときだけ引き直す。
 * 【Phase 3】室内では Rooms の各部屋をクリックすると、その部屋の Door（blocked / open）・Warp（disabled / enabled）・
 *            Zone（culled / active / kept (player inside)）を詳細欄に出す（interior/roomaccess.js の snapshot。1 秒ごとに差分だけ反映）。
 * 【Phase 4F-1】Journey 行（currentJourneyState）・Date 行（GSS today / ?date=）・Dist 行（raw / 列車の effective / 船の effective）。
 * 【Phase 2】住人 9 人の現在地・LOCK・SLEEP（residentschedule.js）。行をクリック（タップ）すると、
 *            その人のいまのセリフ・備考・時間帯・TSV 行番号を下の詳細欄に出す（行にマウスを乗せても title で見える）。
 *            起動時に console.table でも 9 人を出す（いつでも DHT.residents.printResidentStates()）。
 *
 * 既存の開発者パネル（#info）は車内・船内で隠れる（body.is-interior #app > .panel）ため、
 * MAP / Train / Ship のどこでも見えるよう .panel ではない独立の要素にしている。
 *   ・枠は pointer-events: none（ゲーム操作の邪魔をしない）。住人の行だけクリックできる
 *   ・DOM は最初に 1 回だけ作る。更新は 1 秒ごとのタイマーで、値が変わった行の textContent だけ書き換える。
 *     住人の state は schedule clock の「分」が変わったときだけ引き直す（?time 固定なら最初の 1 回だけ）
 *     （requestAnimationFrame では何もしない。毎フレーム URL 解析・Date 解析・DOM 再生成をしない）
 */
import { getScheduleTime, getScheduleOverride } from './scheduleclock.js';
import { getVehicleContext, printResidentStates, RESIDENT_IDS, RESIDENT_INFO, SCHEDULE_SOURCES } from './residentschedule.js';
// 【Phase 4F-1】住人・部屋は journey override 込み（PRELAUNCH_READY は固定の部屋・awake、無人の乗り物は空）
import { getJourneyAllResidentStates as getAllResidentStates, getJourneyAllRoomStates as getAllRoomStates, getJourneyResidentMode } from './journeyresidents.js';

const ROWS = [
  ['journey', 'Journey'], // 【Phase 4F-1】currentJourneyState
  ['jdate', 'Date'], // 【Phase 4F-1】GSS today（?date= のときは URL）
  ['jdist', 'Dist raw/T/S'], // 【Phase 4F-1】rawDistance / effectiveTrainDistance / effectiveShipDistance
  ['season', 'Seasonal Theme'], // 【Phase C】季節テーマ（seasonaltheme.js）
  ['vehicle', 'Vehicle'],
  ['time', 'Schedule Time'],
  ['override', 'Override'],
  ['minutes', 'Minutes'],
  ['km', 'KM'],
  ['visual', 'Visual'],
  ['view', 'View'],
];

export class ScheduleDebug {
  /**
   * @param {HTMLElement} el #schedule-debug
   * @param {{ enabled: boolean, km?: () => (number|null|undefined), kmSource?: () => string, timeMode?: () => string, timeModeForced?: () => boolean, view?: () => string }} opts
   */
  constructor(el, opts) {
    this.el = el;
    this.o = opts;
    this.enabled = !!(el && opts.enabled);
    this.cells = {};
    this.last = {};
    this.res = {}; // 住人 ID → { row, loc, lock, sleep }
    this.minute = -1;
    this.vehicle = undefined;
    this.selected = null;
    this.selectedRoom = null; // 【Phase 3】
    this.accessKey = '';
    if (!this.enabled) return; // 通常時は DOM も作らず、タイマーも動かさない

    const ov = getScheduleOverride();
    if (ov.invalid) console.warn(`[schedule] ?time=${JSON.stringify(ov.raw)} は無効です（4 桁の HHMM・00:00〜23:59）。無視して通常の時刻（JST）を使います`);
    else if (ov.valid) console.info(`[schedule] schedule clock を ?time=${ov.raw} で固定（${getScheduleTime().label}）`);

    const frag = document.createDocumentFragment();
    const head = document.createElement('p');
    head.className = 'sched-debug__head';
    head.textContent = 'SCHEDULE DEBUG';
    frag.appendChild(head);
    const dl = document.createElement('dl');
    dl.className = 'sched-debug__grid';
    for (const [key, label] of ROWS) {
      const dt = document.createElement('dt');
      dt.textContent = `${label}:`;
      dt.dataset.schedRow = key;
      const dd = document.createElement('dd');
      dd.dataset.sched = key;
      dd.dataset.schedRow = key;
      dl.append(dt, dd);
      this.cells[key] = dd;
    }
    frag.appendChild(dl);
    if (ov.invalid) {
      const w = document.createElement('p');
      w.className = 'sched-debug__warn';
      w.textContent = `⚠ time=${ov.raw === '' ? '(empty)' : ov.raw} invalid → ignored`;
      frag.appendChild(w);
    }

    // 【Phase 2】住人 9 人
    const rh = document.createElement('p');
    rh.className = 'sched-debug__reshead';
    rh.textContent = 'Residents:';
    frag.appendChild(rh);
    const list = document.createElement('ul');
    list.className = 'sched-debug__residents';
    for (const id of RESIDENT_IDS) {
      const li = document.createElement('li');
      li.className = 'sched-debug__resident';
      li.dataset.resident = id;
      li.tabIndex = 0;
      const code = document.createElement('span');
      code.className = 'sched-debug__code';
      code.textContent = RESIDENT_INFO[id].code;
      const loc = document.createElement('span');
      loc.className = 'sched-debug__loc';
      const lock = document.createElement('span');
      lock.className = 'sched-debug__tag sched-debug__tag--lock';
      lock.textContent = 'LOCK';
      const sleep = document.createElement('span');
      sleep.className = 'sched-debug__tag sched-debug__tag--sleep';
      sleep.textContent = 'SLEEP';
      li.append(code, loc, lock, sleep);
      list.appendChild(li);
      this.res[id] = { li, loc, lock, sleep };
    }
    const pick = (ev) => {
      const li = ev.target.closest?.('[data-resident]');
      if (!li) return;
      ev.stopPropagation();
      this.select(this.selected === li.dataset.resident ? null : li.dataset.resident);
    };
    list.addEventListener('click', pick);
    list.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); pick(ev); } });
    // 住人の行を押しても車内の視点ドラッグ・ポインタロックが始まらないように
    list.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    frag.appendChild(list);
    // 【Phase 2.5】部屋ごとの Lock（乗り物が変わったときだけ作り直す：列車 3 室 / 船 4 室）
    this.rooms = document.createElement('p');
    this.rooms.className = 'sched-debug__rooms';
    this.rooms.addEventListener('click', (ev) => {
      const sp = ev.target.closest?.('[data-access]');
      if (!sp) return;
      ev.stopPropagation();
      this.selectRoom(this.selectedRoom === sp.dataset.room ? null : sp.dataset.room);
    });
    this.rooms.addEventListener('pointerdown', (ev) => ev.target.closest?.('[data-access]') && ev.stopPropagation());
    frag.appendChild(this.rooms);
    this.detail = document.createElement('div');
    this.detail.className = 'sched-debug__detail';
    frag.appendChild(this.detail);

    el.replaceChildren(frag);
    el.hidden = false;

    this.update();
    this.select(null);
    console.info(`[residents] schedule data: ${Object.entries(SCHEDULE_SOURCES).map(([v, s]) => `${v} ${s.file} (${s.rows} rows)`).join(' / ')}`);
    this.timer = setInterval(() => this.update(), 1000);
  }

  _set(key, text) {
    if (this.last[key] === text) return;
    this.last[key] = text;
    this.cells[key].textContent = text;
  }

  /** 詳細欄に住人 1 人のいまのセリフ・備考を出す（null で案内文） */
  /** 【Phase 3】部屋を選ぶ（詳細欄に Door / Warp / Zone） */
  selectRoom(roomId) {
    this.selectedRoom = roomId;
    if (roomId) this.selected = null;
    for (const r of Object.values(this.res)) r.li.classList.remove('is-selected');
    for (const sp of this.rooms.querySelectorAll('[data-room]')) sp.classList.toggle('is-selected', sp.dataset.room === roomId);
    this._renderDetail();
  }

  select(id) {
    this.selected = id;
    if (id) {
      this.selectedRoom = null;
      for (const sp of this.rooms?.querySelectorAll('[data-room]') ?? []) sp.classList.remove('is-selected');
    }
    for (const [rid, r] of Object.entries(this.res)) r.li.classList.toggle('is-selected', rid === id);
    this._renderDetail();
  }

  _renderDetail() {
    const d = this.detail;
    if (!d) return;
    if (this.selectedRoom) return this._renderRoomDetail();
    d.dataset.room = '';
    const s = this.selected && this.states?.find((x) => x.residentId === this.selected);
    if (!s) {
      d.dataset.resident = '';
      d.replaceChildren(Object.assign(document.createElement('span'), { className: 'sched-debug__hint', textContent: 'click a resident / room → detail' }));
      return;
    }
    d.dataset.resident = s.residentId;
    const head = document.createElement('b');
    head.textContent = `${s.displayName}  ${s.span}  (${s.vehicle} ${s.journeyOverride ? `journey ${s.journeyOverride}` : `TSV row ${s.row}`})`;
    const dlg = document.createElement('q');
    dlg.className = 'sched-debug__dialogue';
    dlg.textContent = s.dialogue ?? '-';
    const note = document.createElement('small');
    note.className = 'sched-debug__note';
    note.textContent = `note: ${s.note ?? '-'}`;
    // 【Phase 4A】室内では Schedule / Actual Zone / Placement を並べる（ずれていれば ≠）
    const p = this.placement?.find((x) => x.id === s.residentId);
    const extra = [];
    if (p) {
      const ok = p.schedule === s.location && p.roomId === p.expectedZone && p.actualZone === p.expectedZone;
      const pl = document.createElement('small');
      pl.className = 'sched-debug__placement';
      pl.dataset.match = String(ok);
      pl.textContent = `Schedule: ${s.location} · Actual Zone: ${p.actualZone ?? 'hidden'} (owner ${p.roomId ?? '-'}) · Placement: ${p.placement ?? '-'} ${ok ? '✓' : '≠'}`;
      extra.push(pl);
      // 【Phase 4B】Movement / Animation / Waypoint / Speed
      const mv = p.movement;
      if (mv) {
        const m = document.createElement('small');
        m.className = 'sched-debug__placement sched-debug__movement';
        m.textContent =
          mv.movement === 'patrol'
            ? `Movement: patrol · Route: ${mv.route ?? '-'} · Animation: ${p.clip ?? '-'} · Waypoint: ${mv.waypoint}${mv.turning ? ' (turn)' : ''} · Speed: ${mv.speed.toFixed(2)} m/s · timeScale ${mv.timeScale}`
            : `Movement: ${mv.movement}${mv.reason ? ` · Reason: ${mv.reason}` : ''} · Animation: ${p.clip ?? 'none (posed)'}`;
        extra.push(m);
      }
    }
    d.replaceChildren(head, dlg, note, ...extra);
  }

  /** 1 秒ごと。値が変わった行だけ書き換える。住人は分が変わったときだけ */
  update() {
    if (!this.enabled) return;
    const t = getScheduleTime();
    const o = this.o;
    this._set('time', t.label);
    this._set('override', t.overridden ? 'ON' : 'OFF (JST clock)');
    this._set('minutes', String(t.minutesOfDay));
    const km = o.km?.();
    const src = o.kmSource?.();
    this._set('km', km == null || !Number.isFinite(km) ? '–' : `${Math.round(km * 10) / 10}${src ? ` (${src})` : ''}`);
    const tm = o.timeMode?.();
    this._set('visual', tm ? `${tm}${o.timeModeForced?.() ? ' (URL)' : ' (auto)'}` : '–');
    this._set('view', o.view?.() ?? '–');
    // 【Phase 4F-1】Journey State（main.js の app.journeyState。起動時に 1 回決まる）
    const js = o.journey?.() ?? null;
    this._set('journey', js ? js.state : 'PENDING');
    this._set('jdate', js ? `${js.date ?? 'unknown'} (${js.dateSource})` : '–');
    this._set('jdist', js ? `${js.raw ?? '–'} / ${js.train ?? '–'} / ${js.ship ?? '–'}` : '–');
    this._set('season', o.seasonalTheme?.() ?? '–'); // 【Phase C】
    if (js && this.el.dataset.journey !== js.state) this.el.dataset.journey = js.state;
    this.el.classList.toggle('is-override', t.overridden);
    // 【Phase 2.5】いまの乗り物（室内 = boarding.kind / MAP = 既存の vehicles.plan.ship.active。main.js の setVehicleProvider）
    const ctx = getVehicleContext();
    this._set('vehicle', ctx.vehicle ? `${ctx.vehicle.toUpperCase()} (${ctx.source})` : `– (${ctx.source})`);
    if (this.el.dataset.vehicle !== (ctx.vehicle ?? '')) this.el.dataset.vehicle = ctx.vehicle ?? ''; // 同じ値の再代入でも DOM 変更になるので変わったときだけ
    const jm = ctx.vehicle ? `${ctx.vehicle}:${getJourneyResidentMode(ctx.vehicle)}` : '';
    if (t.minutesOfDay !== this.minute || ctx.vehicle !== this.vehicle || jm !== this.journeyModeKey) {
      this.journeyModeKey = jm;
      const vehicleChanged = ctx.vehicle !== this.vehicle;
      this.minute = t.minutesOfDay;
      this.vehicle = ctx.vehicle;
      this._updateResidents(ctx.vehicle ? getAllResidentStates(t.minutesOfDay, ctx.vehicle) : [], vehicleChanged);
      if (ctx.vehicle && vehicleChanged && getJourneyResidentMode(ctx.vehicle) === 'schedule') printResidentStates(t.minutesOfDay, ctx.vehicle); // 乗り物が決まった・変わったときだけ
      this.accessKey = null; // 部屋の表示を作り直したので Door / Warp / Zone も付け直す
      if (vehicleChanged && this.selectedRoom && !getAllRoomStates(this.minute, ctx.vehicle).some((r) => r.roomId === this.selectedRoom)) this.selectRoom(null);
    }
    this._updateAccess();
    this._updatePlacement();
  }

  /** 【Phase 4A】住人の置き場所（室内だけ）。変わったときだけ詳細欄を描き直す */
  _updatePlacement() {
    const snap = this.o.placement?.() ?? null;
    const key = snap ? snap.map((p) => `${p.id}:${p.actualZone}:${p.roomId}:${p.placement}:${p.movement?.movement ?? ''}:${p.movement?.waypoint ?? ''}:${p.clip ?? ''}`).join('|') : '';
    if (key === this.placementKey) return;
    this.placementKey = key;
    this.placement = snap;
    for (const [id, r] of Object.entries(this.res)) {
      const p = snap?.find((x) => x.id === id);
      const st = this.states?.find((x) => x.residentId === id);
      const mismatch = !!p && !!st && (p.actualZone !== p.expectedZone || p.roomId !== p.expectedZone);
      if (p) r.li.dataset.actualZone = p.actualZone ?? '';
      else delete r.li.dataset.actualZone;
      r.li.classList.toggle('is-misplaced', mismatch);
    }
    if (!this.selectedRoom) this._renderDetail();
  }

  _updateResidents(states, vehicleChanged) {
    this.states = states;
    for (const [id, r] of Object.entries(this.res)) {
      const s = states.find((x) => x.residentId === id);
      if (!s) {
        r.loc.textContent = '–';
        r.lock.hidden = r.sleep.hidden = true;
        r.li.dataset.location = '';
        r.li.title = this.vehicle ? 'absent (journey state)' : '';
        continue;
      }
      r.loc.textContent = s.location;
      r.lock.hidden = !s.locked;
      r.sleep.hidden = !s.sleeping;
      r.li.dataset.location = s.location;
      r.li.dataset.locked = String(s.locked);
      r.li.dataset.sleeping = String(s.sleeping);
      r.li.title = `${s.displayName} ${s.span} (${s.vehicle} TSV row ${s.row})\n${s.dialogue ?? '-'}\n${s.note ?? ''}`;
    }
    this._renderRooms(vehicleChanged);
    this._renderDetail();
  }

  /** 【Phase 3】部屋の詳細：Lock（getRoomState）と Door / Warp / Zone（室内のみ） */
  _renderRoomDetail() {
    const d = this.detail;
    const roomId = this.selectedRoom;
    const r = this.vehicle ? getAllRoomStates(this.minute, this.vehicle).find((x) => x.roomId === roomId) : null;
    const a = this.access?.find((x) => x.roomId === roomId) ?? null;
    d.dataset.resident = '';
    d.dataset.room = roomId;
    const line = (cls, text) => Object.assign(document.createElement('span'), { className: `sched-debug__access ${cls}`, textContent: text });
    const head = document.createElement('b');
    head.textContent = r ? `${roomId} (${this.vehicle}) ${r.locked ? 'LOCK' : 'OPEN'} ${r.sleepingOccupants.length}/${r.occupants.length}` : `${roomId}: –`;
    const parts = [head];
    if (r) parts.push(line('sched-debug__occ', `occupants: ${r.occupants.map((id) => RESIDENT_INFO[id].code).join(', ') || '(empty)'}`));
    if (a) {
      parts.push(line('sched-debug__flags', `locked=${a.locked} playerInside=${a.playerInside} zoneActive=${a.zoneActive}`));
      parts.push(line('sched-debug__dwz', `Door: ${a.door} · Warp: ${a.warp} · Zone: ${a.zone}`));
    } else parts.push(line('sched-debug__dwz', 'Door / Warp / Zone: interior only'));
    d.replaceChildren(...parts);
  }

  /** 【Phase 3】室内の Door / Warp / Zone を Rooms の各部屋に反映（1 秒ごと。変わったときだけ） */
  _updateAccess() {
    const snap = this.o.roomAccess?.() ?? null;
    const key = snap ? snap.map((a) => `${a.roomId}:${a.door}:${a.warp}:${a.zone}:${a.playerInside}`).join('|') : '';
    if (key === this.accessKey) return;
    this.accessKey = key;
    this.access = snap;
    for (const sp of this.rooms?.querySelectorAll('[data-room]') ?? []) {
      const a = snap?.find((x) => x.roomId === sp.dataset.room);
      sp.classList.toggle('is-selected', sp.dataset.room === this.selectedRoom);
      if (a) {
        sp.dataset.access = '';
        sp.dataset.door = a.door;
        sp.dataset.warp = a.warp;
        sp.dataset.zoneState = a.zone;
        sp.dataset.playerInside = String(a.playerInside);
      } else for (const k of ['access', 'door', 'warp', 'zoneState', 'playerInside']) delete sp.dataset[k];
    }
    if (this.selectedRoom) this._renderDetail();
  }

  /** Rooms: Room1 open · Room2 LOCK …（部屋の数が変わる乗り物の切り替え時だけ作り直し、それ以外は文字だけ更新） */
  _renderRooms(rebuild) {
    const el = this.rooms;
    if (!el) return;
    const rooms = this.vehicle ? getAllRoomStates(this.minute, this.vehicle) : [];
    if (rebuild || el.childElementCount !== rooms.length + 1) {
      const head = document.createElement('b');
      head.textContent = 'Rooms:';
      el.replaceChildren(head, ...rooms.map((r) => {
        const sp = document.createElement('span');
        sp.className = 'sched-debug__room';
        sp.dataset.room = r.roomId;
        return sp;
      }));
    }
    rooms.forEach((r, i) => {
      const sp = el.children[i + 1];
      sp.textContent = `${r.roomId.replace('Room', 'R')} ${r.locked ? 'LOCK' : 'open'} ${r.sleepingOccupants.length}/${r.occupants.length}`;
      sp.dataset.locked = String(r.locked);
      sp.title = `${r.roomId}: ${r.occupants.map((id) => RESIDENT_INFO[id].code).join(', ') || '(empty)'}${r.locked ? ' — all sleeping → LOCK' : ''}`;
    });
  }

  dispose() {
    clearInterval(this.timer);
  }
}
