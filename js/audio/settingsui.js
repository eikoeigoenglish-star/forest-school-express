/**
 * audio/settingsui.js — 【Voice】歯車アイコン → 音声設定モーダル（BGM / キャラクターボイス / 【Portal】SE）
 * ---------------------------------------------------------------------------
 * 歯車（#audio-gear）は MAP・Train・Ship のすべてで同じ位置に常時表示（css/audio.css）。文字ラベルは無く aria-label="設定"。
 * モーダル（#audio-settings）
 *   ・中央表示・背景を少し暗く。3D の描画・BGM・再生中のボイスは止めない
 *   ・開いている間はゲーム操作（キャラ移動・カメラ・E 会話・ショートカット）を止める：
 *       keydown を window の capture 段階で受けて下へ流さない（スライダーの矢印キーなど、モーダル内の既定動作はそのまま）
 *       開いた瞬間に window へ blur を送り、押しっぱなしのキー・スティックを離した扱いにする（既存の blur 処理を使う）
 *       ポインター操作は全画面の背景（backdrop）が受ける（canvas・HUD へ届かない）
 *   ・閉じ方：右上の ×・モーダルの外のクリック・Esc
 *   ・トグル / スライダーは即時反映・即時保存（AudioSettings.set）。OFF の側のスライダーはグレーアウト・操作不可
 */
export class AudioSettingsUI {
  /**
   * @param {{ settings: import('./audiosettings.js').AudioSettings, doc?: Document }} opts
   */
  constructor(opts) {
    this.settings = opts.settings;
    const d = (this.doc = opts.doc ?? document);
    this.$gear = d.getElementById('audio-gear');
    this.$modal = d.getElementById('audio-settings');
    if (!this.$gear || !this.$modal) {
      console.warn('[audio] 設定 UI の要素が見つかりません');
      return;
    }
    this.$card = this.$modal.querySelector('.aset__card');
    this.isOpen = false;
    this._returnFocus = null;

    this.$gear.addEventListener('click', (e) => {
      this._openedByKeyboard = e.detail === 0;
      this.open();
    });
    this.$modal.querySelector('[data-act="close"]').addEventListener('click', () => this.close());
    // モーダルの外（背景）：押し始めと離した位置が両方とも背景のときだけ閉じる（スライダーのドラッグの終わりで閉じない）
    this.$modal.addEventListener('pointerdown', (e) => (this._downOnBackdrop = e.target === this.$modal));
    this.$modal.addEventListener('click', (e) => {
      if (e.target === this.$modal && this._downOnBackdrop) this.close();
      this._downOnBackdrop = false;
    });
    for (const sw of this.$modal.querySelectorAll('[role="switch"][data-aset]')) {
      sw.addEventListener('click', () => this.settings.set({ [sw.dataset.aset]: !this.settings[sw.dataset.aset] }));
    }
    for (const r of this.$modal.querySelectorAll('input[type="range"][data-aset]')) {
      r.addEventListener('input', () => this.settings.set({ [r.dataset.aset]: Number(r.value) }));
    }
    this.settings.subscribe(() => this.render());
    // ゲーム操作を止める（capture：既存の window / document / canvas の keydown より先）
    this._onKeyDown = (e) => {
      if (!this.isOpen) return;
      if (e.key === 'Escape' || e.code === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.close();
        return;
      }
      if (e.key === 'Tab') this._trapTab(e);
      e.stopImmediatePropagation(); // 既定動作（スライダー・ボタン）は止めない
    };
    addEventListener('keydown', this._onKeyDown, true);
    this.render();
  }

  _focusables() {
    return [...this.$modal.querySelectorAll('button:not([disabled]), input:not([disabled])')];
  }

  _trapTab(e) {
    const f = this._focusables();
    if (!f.length) return;
    const i = f.indexOf(this.doc.activeElement);
    const next = e.shiftKey ? (i <= 0 ? f.length - 1 : i - 1) : i === -1 || i === f.length - 1 ? 0 : i + 1;
    e.preventDefault();
    f[next].focus();
  }

  open() {
    if (this.isOpen || !this.$modal) return;
    this.isOpen = true;
    this._returnFocus = this._openedByKeyboard ? this.$gear : null;
    this.render();
    // 押しっぱなしのキー・スティック・ドラッグを離した扱いに（MAP の探索・車内の移動が続かない）
    dispatchEvent(new Event('blur'));
    this.$modal.hidden = false;
    this.doc.body.classList.add('is-audio-settings');
    this.$gear.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => this.$modal.classList.add('is-on'));
    this.$modal.querySelector('[data-act="close"]').focus({ preventScroll: true });
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.$modal.classList.remove('is-on');
    this.$modal.hidden = true;
    this.doc.body.classList.remove('is-audio-settings');
    this.$gear.setAttribute('aria-expanded', 'false');
    const back = this._returnFocus ?? this.doc.getElementById('scene');
    back?.focus?.({ preventScroll: true });
  }

  /** 今の設定値を表示へ（開き直したときも同じ値） */
  render() {
    if (!this.$modal) return;
    const v = this.settings.snapshot();
    for (const [on, vol] of [['bgmEnabled', 'bgmVolume'], ['voiceEnabled', 'voiceVolume'], ['seEnabled', 'seVolume']]) { // 【Portal】SE の行を追加
      const sw = this.$modal.querySelector(`[role="switch"][data-aset="${on}"]`);
      const r = this.$modal.querySelector(`input[data-aset="${vol}"]`);
      const out = this.$modal.querySelector(`[data-aset-out="${vol}"]`);
      const row = sw.closest('.aset__row');
      sw.setAttribute('aria-checked', String(v[on]));
      sw.querySelector('.aset__state').textContent = v[on] ? 'ON' : 'OFF';
      if (r.value !== String(v[vol])) r.value = String(v[vol]);
      r.disabled = !v[on];
      r.setAttribute('aria-valuetext', `${v[vol]}%`);
      r.style.setProperty('--aset-fill', `${v[vol]}%`);
      out.textContent = `${v[vol]}%`;
      row.classList.toggle('is-off', !v[on]);
    }
  }
}
