// 【Phase C】production の Phase C の差分を戻す（Phase C で足した行にはすべて【Phase C】の印がある。既存の行は 1 行も書き換えていない）
export const revertPhaseC = (s) => s.split('\n').filter((l) => !l.includes('【Phase C】')).join('\n');
