/**
 * interior/data/sleepposes.js — 【SleepPose】住人の寝姿（一元管理。列車・船で共通）
 * ---------------------------------------------------------------------------
 *   GLB は変更しない。sleepvisual.js の「sleeping」の間だけ、interior/sleeppose.js がこの表のとおりに骨を回す。
 *   ここに無い住人（リンさん・D さん）は今までどおり（D は quadpose.js の伏せた姿勢のまま）。
 *   座標はモデル空間（glTF：+Z = 前、+Y = 上、+X = 本人の左）。骨のローカル軸には依存しない。
 *
 *   ops    … 上から順に適用。骨名の * は L / R（R 側は左右を反転）
 *     ['rot', 骨, [x, y, z]]         … モデル空間の軸まわりに回す [度]（子の骨も一緒に動く）
 *     ['aim', 骨, 子の骨, [x, y, z]] … 骨 → 子 の向きを目標へ
 *     ['move', 骨, [x, y, z]]        … 骨の位置をずらす [GLB の単位]
 *   orient … 体全体の向き [度]（C の横寝）
 *   sink   … 座面へ沈める深さ [m]（座面の柔らかさ。省略時 0.008）
 *   place  … 寝ている間だけの位置の微調整 [本人から見て左, 前][m]（列車・船ごと。家具・私物をよける）
 *   smooth … 胴と腕の境目のウェイトをならす（C：腕を大きく曲げると脇の面が裂けるため。寝ている間だけ）
 *   blanket … 下半身の毛布（front = 毛布の前の縁の位置。体の中心から前へ [m]）
 *   awake … 起きていても寝姿のままでいる会話の区間（目は開く・瞬きする・Zzz なし・会話できる）。通常の時間割だけ
 */
export const SLEEP_POSES = {
  monkey: { // 左半身を下にした横寝（-90 度回すので、モデルの +X が下）
    orient: [0, 0, -90], sink: 0.015, smooth: true,
    place: { train: [0, 0.1] }, // 列車：バナナ・クッションをよけて座面の手前へ
    ops: [
      ['rot', 'Spine', [16, 0, 0]], ['rot', 'Chest', [12, 0, 0]], ['rot', 'Neck', [2, 0, -6]], ['rot', 'Head', [-10, -14, -6]], ['rot', 'Ear_L', [0, 60, 0]],
      ['aim', 'UpperArm_L', 'LowerArm_L', [0.05, -0.45, 0.9]], ['aim', 'LowerArm_L', 'Hand_L', [0.0, 0.55, 0.85]],
      ['aim', 'UpperArm_R', 'LowerArm_R', [0.15, -0.62, 0.78]], ['aim', 'LowerArm_R', 'Hand_R', [0.75, 0.05, 0.65]],
      ['aim', 'UpperLeg_L', 'LowerLeg_L', [0.1, -0.2, 1]], ['aim', 'LowerLeg_L', 'Foot_L', [0.0, -0.95, -0.35]],
      ['aim', 'UpperLeg_R', 'LowerLeg_R', [0.55, -0.12, 0.85]], ['aim', 'LowerLeg_R', 'Foot_R', [0.12, -0.95, -0.3]],
    ],
  },
  squirrel: {
    place: { train: [0, 0.085] }, // 列車：ベンチの背もたれをよける
    sink: 0.012,
    ops: [
      ['rot', 'Hips', [68, 0, 0]], ['rot', 'Spine', [6, 0, 0]], ['rot', 'Chest', [4, 0, 0]], ['rot', 'Neck', [-34, 0, 0]], ['rot', 'Head', [-26, 0, 0]],
      ['aim', 'Tail1', 'Tail2', [-0.35, 0.1, -1]], ['aim', 'Tail2', 'Tail3', [-1, 0.0, -0.35]], ['aim', 'Tail3', 'Tail4', [-0.75, 0, 0.8]], ['aim', 'Tail4', 'Tail5', [0.0, 0.12, 1]],
      ['aim', 'UpperArm_*', 'LowerArm_*', [0.1, -0.45, -0.9]], ['aim', 'LowerArm_*', 'Hand_*', [-0.2, 0.0, 1]],
      ['aim', 'UpperLeg_*', 'LowerLeg_*', [0.35, -0.2, 1]], ['aim', 'LowerLeg_*', 'Foot_*', [0.1, -0.35, -1]], ['aim', 'Foot_*', 'Toes_*', [0.1, -0.1, 1]],
    ],
  },
  duck: {
    place: { train: [0, 0.03] },
    sink: 0.022,
    ops: [
      ['aim', 'UpperLeg_*', 'LowerLeg_*', [-0.35, 0.8, -0.1]], ['aim', 'LowerLeg_*', 'Foot_*', [-0.1, 0.5, 0.6]], ['aim', 'Foot_*', 'Toes_*', [0, 0.6, 0.6]],
      ['move', 'Neck', [0, -0.12, 0.01]], ['rot', 'Neck', [6, 0, 0]], ['rot', 'Head', [12, 0, 0]],
    ],
  },
  dog: {
    place: { train: [0, 0.075] },
    ops: [
      ['aim', 'FrontUpper*', 'FrontLower*', [0.12, -0.4, -0.9]], ['aim', 'FrontLower*', 'FrontPaw*', [-0.1, 0.12, 1]], ['rot', 'FrontPaw*', [72, 0, 0]],
      ['aim', 'Thigh*', 'Shin*', [0.35, -0.3, 0.95]], ['aim', 'Shin*', 'HindFoot*', [0.1, -0.27, -1]], ['aim', 'HindFoot*', 'HindToe*', [0.1, -0.42, 1]], ['rot', 'HindToe*', [48, 0, 0]],
      ['rot', 'Tail0', [28, 0, 0]],
      ['rot', 'Neck', [56, 0, 0]], ['rot', 'Head', [-42, 0, 0]],
    ],
  },
  cat: { // 前足は胸の前に出し、下半身は毛布（10:15 の会話「毛布のちょうどいい温度…」に合わせる）
    blanket: { front: 0.05 },
    awake: [{ start: 615, end: 630, location: 'Room3' }], // 10:15–10:30「毛布のちょうどいい温度ってあるのよ。」（fse.a.012）：目を開けて毛布のまま話す
    ops: [
      ['move', 'upperarm_*', [0.004, -0.012, 0.03]], ['aim', 'upperarm_*', 'forearm_*', [0.12, -0.5, -0.62]], ['aim', 'forearm_*', 'paw_*', [-0.14, 0.02, 1]], ['rot', 'paw_*', [70, 0, 0]],
      ['aim', 'thigh_*', 'shin_*', [0.35, -0.36, 0.9]], ['aim', 'shin_*', 'foot_*', [0.1, -0.35, -1]], ['aim', 'foot_*', 'toe_*', [0.05, -0.12, 1]], ['rot', 'toe_*', [70, 0, 0]],
      ['rot', 'neck', [32, 0, 0]], ['rot', 'head', [-10, 0, 0]],
      ['aim', 'tail_01', 'tail_02', [0.1, -0.5, -0.9]], ['aim', 'tail_02', 'tail_03', [0.35, -0.9, -0.5]], ['aim', 'tail_03', 'tail_04', [0.75, -0.8, -0.1]], ['aim', 'tail_04', 'tail_05', [0.9, -0.8, 0.4]],
      ['aim', 'tail_05', 'tail_06', [0.6, -0.55, 0.8]], ['aim', 'tail_06', 'tail_07', [0.15, -0.2, 1]], ['aim', 'tail_07', 'tail_08', [-0.1, 0, 1]],
    ],
  },
  tiger: {
    place: { train: [0, 0.045] },
    ops: [
      ['aim', 'upperArm_*', 'lowerArm_*', [0.12, -0.67, -0.74]], ['aim', 'lowerArm_*', 'hand_*', [-0.05, 0.12, 1]], ['rot', 'hand_*', [95, 0, 0]],
      ['aim', 'upperLeg_*', 'lowerLeg_*', [0.35, -0.55, 1]], ['aim', 'lowerLeg_*', 'foot_*', [0.1, -0.5, -1]], ['aim', 'foot_*', 'toes_*', [0.05, -0.1, 1]], ['rot', 'toes_*', [60, 0, 0]],
      ['rot', 'neck', [46, 0, 0]], ['rot', 'head', [-28, 0, 0]],
      ['aim', 'tail_1', 'tail_2', [0.3, -0.6, -0.8]], ['aim', 'tail_2', 'tail_3', [0.6, -0.6, -0.5]], ['aim', 'tail_3', 'tail_4', [0.9, -0.8, -0.1]], ['aim', 'tail_4', 'tail_5', [0.8, -0.6, 0.5]],
      ['aim', 'tail_5', 'tail_6', [0.4, -0.3, 1]], ['aim', 'tail_6', 'tail_7', [0.1, 0, 1]],
    ],
  },
  rabbit: {
    ops: [
      ['aim', 'upper_arm_*', 'lower_arm_*', [0.05, -0.5, -0.8]], ['aim', 'lower_arm_*', 'front_paw_*', [-0.1, 0.25, 1]], ['rot', 'front_paw_*', [95, 0, 0]],
      ['aim', 'thigh_*', 'shin_*', [0.25, -0.1, 1]], ['aim', 'shin_*', 'hind_foot_*', [0.05, -0.25, -1]], ['aim', 'hind_foot_*', 'hind_toes_*', [0.0, -0.1, 1]],
      ['rot', 'neck', [20, 0, 0]], ['rot', 'head', [-4, 0, 0]], ['rot', 'ear_*_1', [-46, 0, 0]], ['rot', 'ear_*_2', [-28, 0, 0]],
    ],
  },
};
