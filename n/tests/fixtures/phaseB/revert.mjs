// 【Phase B】production の Phase B の差分を戻す（Phase A の md5 と比べて、差分がスロット・照明・リブ・debug の箱だけであることを確かめる）
const dropLines = (s) => s.split('\n').filter((l) => !l.includes('【Phase B】')).join('\n');
const swap = (s, pairs) => {
  for (const [now, before] of pairs) {
    if (!s.includes(now)) throw new Error(`revert: not found: ${now.slice(0, 80)}`);
    s = s.replace(now, before);
  }
  return s;
};

export function revertTrainJs(s) {
  const head = '\n  /**\n   * 【Phase B】?debug=1 のときだけ：季節装飾スロット';
  const a = s.indexOf(head);
  const tail = '    this._seasonalSlotDebug = g;\n    return true;\n  }\n';
  const b = s.indexOf(tail, a);
  if (a < 0 || b < 0) throw new Error('revert: showSeasonalSlots not found');
  s = s.slice(0, a) + s.slice(b + tail.length);
  s = swap(s, [
    ['PointLight 6 つ（【Phase B】列車は 7 つ） + 夕方', 'PointLight 6 つ + 夕方'],
    ["    const n = this.kind === 'train' ? 7 : 6;\n    for (let i = 0; i < n; i++) {", '    for (let i = 0; i < 6; i++) {'],
  ]);
  return dropLines(s);
}

export function revertLoungeJs(s) {
  s = swap(s, [
    [
      "    const ribN = Math.floor((x1 - x0) / 1.5);\n    const rib0 = x0 + (x1 - x0 - (ribN - 1) * 1.5) / 2;\n    for (let i = 0; i < ribN; i++) vault(Rv - 0.035, 0.1, 'vaultWood', rib0 + i * 1.5);",
      "    for (let x = x0 + 0.75; x < x1; x += 1.5) vault(Rv - 0.035, 0.1, 'vaultWood', x);",
    ],
    ['    for (let x = rib0 + 0.75; x < rib0 + (ribN - 1) * 1.5; x += 1.5) { // 【Phase B】リブとリブの真ん中（12.0 m のときは v12 と同じ x0 + 1.5 から）', '    for (let x = x0 + 1.5; x < x1; x += 1.5) {'],
    [', new THREE.Vector3(13.3, 2.35, ZC)], // 【Phase B】5 つ目 = 延長区画の吊りランプ', '],'],
  ]);
  return dropLines(s);
}

export function revertMainJs(s) {
  return dropLines(swap(s, [['(on) ?? false : false),\n', '(on) ?? false : false) };\n'], ["  seasonalSlots: (on = true) => (boarding.inRoom ? boarding.room?.showSeasonalSlots?.(on) ?? false : false) };\n", '']]));
}
