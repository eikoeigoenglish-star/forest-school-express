// 【Voice】フルボイスの単体テスト用の fake（Node で動く。three.js・DOM・Web Audio なし）
//   FakeBackend   … Web Audio の代わり。load は即時 / 保留（deferred）/ 失敗を選べる。play した音は end() で自然終了、stop() で onEnded（Web Audio と同じ）
//   FakeInterior  … TrainInterior の会話まわりだけを、train.js の【Voice】フックと同じ順序で再現（_openTalk / _closeTalk / _primaryAction /
//                   _placeResident / jumpTo / exit / update）。住人の state は本物の resolver（journeyresidents.js 経由）から入れる
import { TalkVoice } from '../../../js/audio/talkvoice.js';

export class FakeBackend {
  constructor() {
    this.mode = 'immediate'; // 'immediate' | 'deferred'
    this.fail = new Set(); // 失敗させる URL（部分一致）
    this.loads = [];
    this.pending = new Map(); // url → { resolve, reject }
    this.active = new Set();
    this.maxActive = 0;
    this.played = [];
  }
  load(url) {
    this.loads.push(url);
    if ([...this.fail].some((f) => url.includes(f))) return Promise.reject(new Error(`HTTP 404 ${url}`));
    if (this.mode === 'deferred') return new Promise((resolve, reject) => this.pending.set(url, { resolve: () => resolve({ url }), reject }));
    return Promise.resolve({ url });
  }
  /** 保留中の読み込みを完了させる（url の部分一致。省略で全部） */
  async resolveLoads(match = '') {
    for (const [u, p] of [...this.pending]) if (u.includes(match)) { this.pending.delete(u); p.resolve(); }
    await flush();
  }
  play(handle, gain, onEnded) {
    const pb = { url: handle.url, gain, gains: [gain], stopped: false, ended: false };
    const finish = () => {
      if (!this.active.has(pb)) return;
      this.active.delete(pb);
      onEnded();
    };
    pb.stop = () => { pb.stopped = true; if (this.asyncStop) setImmediate(finish); else finish(); }; // asyncStop：Web Audio と同じく onended が遅れて届く
    pb.setGain = (g) => { pb.gain = g; pb.gains.push(g); };
    pb.end = () => { pb.ended = true; finish(); };
    this.active.add(pb);
    this.maxActive = Math.max(this.maxActive, this.active.size);
    this.played.push(pb);
    return pb;
  }
  get last() { return this.played.at(-1); }
  loop(handle, gain) {
    const l = { url: handle.url, ops: [['start', gain]], stopped: false };
    l.rampTo = (v, sec) => l.ops.push(['ramp', v, sec]);
    l.set = (v) => l.ops.push(['set', v]);
    l.stop = () => { l.stopped = true; l.ops.push(['stop']); };
    (this.loops ??= []).push(l);
    return l;
  }
}

export const flush = async (n = 4) => { for (let i = 0; i < n; i++) await Promise.resolve(); await new Promise((r) => setImmediate(r)); };

export class FakeStorage {
  constructor(init = {}) { this.m = new Map(Object.entries(init)); this.writes = 0; }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.writes++; this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
}

export class FakeDoc {
  constructor() { this.visibilityState = 'visible'; this.l = []; }
  addEventListener(t, f) { if (t === 'visibilitychange') this.l.push(f); }
  setHidden(h) { this.visibilityState = h ? 'hidden' : 'visible'; for (const f of this.l) f(); }
}

/** 住人（RoomCharacter の会話に要る部分だけ） */
export class FakeChar {
  constructor(id, { roomId, x = 0, z = 0, radius = 0.95, state = null } = {}) {
    this.id = id;
    this.roomId = roomId;
    this.schedule = state;
    this.unplaced = false;
    this.moving = false;
    this.group = { visible: true };
    this.target = { anchor: { x, z }, radius };
  }
  get lines() { const d = this.schedule?.dialogue; return typeof d === 'string' && d.length ? [d] : []; }
  get sleeping() { return !!this.schedule && !this.lines.length; }
  moveTo(x, z) { this.target.anchor.x = x; this.target.anchor.z = z; }
}

export class FakeInterior {
  constructor(kind, getSystem, { zone = 'lounge' } = {}) {
    this.kind = kind;
    this.characters = {};
    this.player = { pos: { x: 0, z: 0 } };
    this.zone = { id: zone };
    this.active = true;
    this.talk = null;
    this.bubble = { on: false, text: '', name: '' };
    this.access = { minute: 600 };
    this.placer = { mode: 'schedule', moves: 0 };
    this.voice = new TalkVoice(this, getSystem); // train.js: this.voice = attachTalkVoice(this)
  }
  add(c) { this.characters[c.id] = c; return c; }
  // --- train.js と同じ順序（【Voice】の行はそのまま） ---
  _primaryAction() {
    if (this.talk && this.voice?.onRepeatKey(this.talk.ch)) return; // 【Voice】
    if (this.talk) this._advanceTalk();
    else this._interact();
  }
  pressE() { this._primaryAction(); }
  _interact(ch = this.nearest) {
    if (!ch) return;
    if (ch.sleeping || !ch.lines.length) return;
    this._openTalk(ch);
  }
  talkTo(ch) { this.nearest = ch; this.pressE(); }
  _openTalk(ch) {
    this.talk = { ch, i: 0 };
    this.bubble = { on: true, text: ch.lines[0], name: ch.id }; // テキストは即全文表示
    this.voice?.onTalkOpen(ch); // 【Voice】
  }
  _advanceTalk() {
    if (!this.talk) return;
    this.talk.i++;
    if (this.talk.i >= this.talk.ch.lines.length) this._closeTalk();
  }
  _closeTalk() {
    this.talk = null;
    this.bubble = { ...this.bubble, on: false };
    if (!this._voiceKeep) this.voice?.onTalkClose(); // 【Voice】
  }
  escape() { if (this.talk) this._closeTalk(); }
  clickBubble() { if (this.talk) this._advanceTalk(); }
  _placeResident(c, seat, zone) {
    this._voiceKeep = true; // 【Voice】
    if (this.talk?.ch === c && !(c.moving && zone === c.roomId)) this._closeTalk();
    this._voiceKeep = false; // 【Voice】
    if (!seat || !zone) { c.unplaced = true; c.group.visible = false; return; }
    c.unplaced = false;
    c.group.visible = zone === this.zone.id;
    c.roomId = zone;
    c.moveTo(seat.x, seat.z);
    this.placer.moves++;
  }
  jumpTo(zoneId, x = 50, z = 50) {
    this._closeTalk();
    this.player.pos = { x, z };
    this.zone = { id: zoneId };
  }
  exit() { this.active = false; this._closeTalk(); }
  update() { this.voice?.tick(); } // 【Voice】
}
