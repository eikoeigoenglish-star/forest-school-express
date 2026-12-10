// 【Snapshot Mode】production の Snapshot Mode の差分を戻す。
//   Snapshot Mode で足した行には【Snapshot】の印、まとまった追加は【Snapshot:begin】〜【Snapshot:end】の行で囲んである
//   （既存の行は 1 行も書き換えていない）。新規ファイル js/snapshotframing.js は丸ごと Snapshot Mode の追加。
//   戻した結果が Snapshot Mode 前（Phase D baseline）と同一であることは tests/snapshot_mode.test.mjs で md5 で確かめる。
export const SNAPSHOT_NEW_FILES = ['js/snapshotframing.js'];
export function revertSnapshot(s) {
  const out = [];
  let skip = false;
  for (const l of s.split('\n')) {
    if (l.includes('【Snapshot:begin】')) skip = true;
    if (!skip && !l.includes('【Snapshot】')) out.push(l);
    if (l.includes('【Snapshot:end】')) skip = false;
  }
  return out.join('\n');
}
