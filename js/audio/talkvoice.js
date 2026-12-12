/**
 * audio/talkvoice.js — 【Voice】車内・船内（TrainInterior / ShipInterior）の会話とボイスのつなぎ
 * ---------------------------------------------------------------------------
 * train.js には数行のフックだけを足し（【Voice】の印）、判断はすべてここで行う。
 *
 *   onTalkOpen(ch)    … E で会話を開いた（テキストは train.js が即全文表示）。同じ住人の音声が再生中・読み込み待ちなら何もしない、
 *                        それ以外は今の音声を止めて、この住人の今の state の voiceId を再生（読み込み中なら完了後に自動再生）
 *   onRepeatKey(ch)   … 吹き出しを開いたまま E（タッチは右下のボタン）。true を返すと train.js の既存の処理（次へ / 閉じる）をしない
 *                        再生中・読み込み待ち → 無視（true）／ 再生が終わった後 → 最初から再生（true）
 *                        ボイス OFF・音声なし・読み込み失敗・相手が会話できない → false（既存の動きのまま）
 *   onTalkClose()     … ユーザーが会話を閉じた（Esc・吹き出しのクリック / タップ・Warp・MAPへ戻る）→ 即停止
 *                        （住人の置き直しで train.js が吹き出しを閉じたときは呼ばれない：その場合の停止は tick の条件判定に任せる）
 *   tick()            … 毎フレーム：会話の条件を失ったら停止（距離外・部屋の移動・相手が別の部屋 / 非表示）。
 *                        今いる部屋の住人の「今の時間帯の音声」を並列で preload（部屋・分・mode が変わったときだけ計算）
 * 時間帯の境界・schedule のセリフの変化・debug の日付 / 時刻の変更・歩行 ↔ 停止・sleeping への移行では止めない
 * （同じ住人・同じ部屋・会話可能距離内なら最後まで再生する）。
 * three.js にも DOM にも依存しない（interior の公開フィールドを読むだけ）。
 */

/** 船室のバルコニー（room1b など）は同じ船室として扱う */
export const roomOfZone = (zoneId) => (typeof zoneId === 'string' && /^room\d+b$/.test(zoneId) ? zoneId.slice(0, -1) : zoneId ?? null);

export class TalkVoice {
  /**
   * @param {object} interior TrainInterior / ShipInterior（kind・characters・player・zone・talk・access・placer・active）
   * @param {() => import('./audiosystem.js').AudioSystem | null} getSystem
   */
  constructor(interior, getSystem) {
    this.I = interior;
    this.getSystem = getSystem;
    this.talk = null; // { charId, voiceId }：今開いている（最後に開いた）会話の音声
    this._preloadKey = null;
    this.lastStopReason = null;
  }

  get sys() {
    return this.getSystem();
  }

  /** 住人の今の state → voiceId（manifest の usages だけで判定） */
  voiceFor(ch) {
    const cat = this.sys?.catalog;
    if (!cat || !ch) return null;
    return cat.resolve(ch.schedule, this.I.kind);
  }

  _ctxFor(ch) {
    const p = this.I.player?.pos;
    return { zone: roomOfZone(this.I.zone?.id), partnerRoom: roomOfZone(ch.roomId), px: p?.x ?? 0, pz: p?.z ?? 0 };
  }

  _start(ch, voiceId) {
    const sys = this.sys;
    if (!sys || !voiceId) return null;
    return sys.player.play(voiceId, { charId: ch.id, owner: this, ctx: this._ctxFor(ch) });
  }

  onTalkOpen(ch) {
    const sys = this.sys;
    if (!sys || !ch) return;
    const voiceId = this.voiceFor(ch);
    this.talk = { charId: ch.id, voiceId };
    if (!sys.settings.voiceEnabled) return; // ボイス OFF：テキストだけ（ダッキングもしない）
    if (sys.player.isActiveFor(ch.id, this)) return; // 同じ住人の音声が再生中・読み込み待ち：二重再生・頭出し・停止をしない
    if (!voiceId) {
      sys.player.stop('no-voice');
      if (ch.schedule?.dialogue) console.warn(`[voice] この会話の音声が manifest にありません（テキスト会話は通常どおり）: ${ch.id} ${ch.schedule?.span ?? ''} ${ch.schedule?.location ?? ''}`);
      return;
    }
    this._start(ch, voiceId);
  }

  onRepeatKey(ch) {
    const sys = this.sys;
    if (!sys || !ch || !sys.settings.voiceEnabled) return false;
    if (sys.player.isActiveFor(ch.id, this)) return true; // 再生中・読み込み待ち：E は無視
    const voiceId = this.talk?.charId === ch.id ? this.talk.voiceId : null;
    if (!voiceId || sys.player.isFailed(voiceId)) return false;
    if (ch.sleeping || this.lostReason(ch, this._ctxFor(ch))) return false;
    this._start(ch, voiceId); // 再生が終わった後：最初から（吹き出しは開いたまま）
    return true;
  }

  onTalkClose() {
    this.talk = null;
    this._stopMine('talk-closed');
  }

  _stopMine(reason) {
    const p = this.sys?.player;
    if (p && p.current?.owner === this && p.stop(reason)) this.lastStopReason = reason;
  }

  /** 会話の条件を失った理由（無ければ null） */
  lostReason(ch, ctx) {
    const I = this.I;
    if (!I.active) return 'interior-exit';
    if (!ch || ch.unplaced) return 'partner-gone';
    if (ctx && roomOfZone(ch.roomId) !== ctx.partnerRoom) return 'partner-room';
    if (!ch.group?.visible) return 'partner-gone';
    if (ctx && roomOfZone(I.zone?.id) !== ctx.zone) return 'player-room';
    const p = I.player?.pos;
    const a = ch.target?.anchor;
    if (p && a) {
      const d = Math.hypot(a.x - p.x, a.z - p.z);
      if (!(d < ch.target.radius)) {
        const moved = ctx ? Math.hypot(p.x - ctx.px, p.z - ctx.pz) > 0.01 : false;
        return moved ? 'player-out-of-range' : 'partner-out-of-range';
      }
    }
    return null;
  }

  tick() {
    const sys = this.sys;
    if (!sys) return;
    const s = sys.player.current;
    if (s && s.owner === this && sys.player.isActive(s)) {
      const reason = this.lostReason(this.I.characters?.[s.charId], s.ctx);
      if (reason) this._stopMine(reason);
    }
    this._preloadRoom(sys);
  }

  /** 今いる部屋の住人全員の「今の時間帯で使う音声」（sleeping・セリフなしは除く） */
  roomVoiceIds() {
    const I = this.I;
    const room = roomOfZone(I.zone?.id);
    if (!room) return [];
    const ids = [];
    for (const c of Object.values(I.characters ?? {})) {
      if (c.unplaced || roomOfZone(c.roomId) !== room) continue;
      const v = this.voiceFor(c);
      if (v) ids.push(v);
    }
    return [...new Set(ids)];
  }

  _preloadRoom(sys) {
    if (!sys.catalog || !sys.settings.voiceEnabled || !this.I.active) return;
    const I = this.I;
    const key = `${I.kind}|${roomOfZone(I.zone?.id)}|${I.access?.minute}|${I.placer?.mode}|${I.placer?.moves}`;
    if (key === this._preloadKey) return;
    this._preloadKey = key;
    const ids = this.roomVoiceIds();
    if (ids.length) sys.player.preload(ids);
  }

  /** 設定がボイス ON に戻った・manifest が届いた：次の tick で preload をやり直す */
  invalidate() {
    this._preloadKey = null;
  }
}
