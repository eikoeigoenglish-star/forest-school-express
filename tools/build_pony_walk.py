#!/usr/bin/env python3
"""【PonyWalk】Dさん（kouma.glb）の四足歩行 clip「Walk」を作って GLB に足す（既存の mesh・骨・テクスチャ・clip は 1 byte も変えない）。
usage: python3 tools/build_pony_walk.py <元の kouma.glb> <出力.glb>

歩き方：4 拍の常歩（左後 → 左前 → 右後 → 右前）。どの瞬間も 2〜3 本の脚が接地している。その場で足踏みする clip（前へは進まない）で、
移動は residentmovement.js が Group を動かす。接地中の蹄は一定の速さ（STANCE_SPEED）でまっすぐ後ろへ動くので、同じ速さで進めれば滑らない。
脚の骨は「休みの姿勢からの、体の左右軸まわりの回転」だけで決める（前後・上下の面の中の 2 本リンクの IK）。
"""
import json, struct, sys
import numpy as np
from scipy.spatial.transform import Rotation as R

T, FR = 1.2, 48                 # 1 周の秒数・コマ数
DUTY = 0.63                     # 接地している割合
STEP = 0.205                    # 接地中に蹄が動く長さ（モデル空間 m）
STANCE_SPEED = STEP / (DUTY * T)
LIFT = {'F': 0.050, 'H': 0.040} # 蹄を上げる高さ
PHASE = {'HL': 0.0, 'FL': 0.25, 'HR': 0.5, 'FR': 0.75}
CENTER = {'F': 0.215, 'H': -0.180}  # 蹄（球節）が中央に来る z
LEGS = {'FL': ('upperArm_L', 'lowerArm_L', 'hand_L', 'hoof_L'), 'FR': ('upperArm_R', 'lowerArm_R', 'hand_R', 'hoof_R'),
        'HL': ('upperLeg_L', 'lowerLeg_L', 'foot_L', 'toes_L'), 'HR': ('upperLeg_R', 'lowerLeg_R', 'foot_R', 'toes_R')}
# モデルの休みの姿勢は踵だけが床に着いている（つま先が上がっている）ので、接地中は蹄を BASE だけ前へ倒して足裏を平らに近づける（大きく倒すと蹄の継ぎ目が開いて見えるので控えめに）
BASE = {'F': 0.20, 'H': 0.12}   # rad
SOLE = {'FL': (-0.0330, -0.014), 'FR': (-0.0320, -0.014), 'HL': (-0.0572, 0.005), 'HR': (-0.0572, 0.005)}  # 置いたときの 球節 → つま先側の接地点 (y, z)
DROP = 0.012                    # 体を少し下げる（脚が伸びきらないように）

src, dst = sys.argv[1:3]
b = open(src, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]
g = json.loads(b[20:20 + n]); BIN = b[28 + n:28 + n + g['buffers'][0]['byteLength']]
assert not any(a['name'] == 'Walk' for a in g['animations']), '元の GLB に Walk がある'
N = g['nodes']; par = {c: i for i, x in enumerate(N) for c in x.get('children', [])}; ID = {x.get('name'): i for i, x in enumerate(N)}
joints = g['skins'][0]['joints']
Q0, P0, L0 = {}, {}, {}
def rest(i):
    if i not in Q0:
        q = R.from_quat(N[i].get('rotation', [0, 0, 0, 1])); L0[i] = np.array(N[i].get('translation', [0, 0, 0]), float)
        if i in par: rest(par[i]); Q0[i] = Q0[par[i]] * q; P0[i] = P0[par[i]] + Q0[par[i]].apply(L0[i])
        else: Q0[i] = q; P0[i] = L0[i]
for j in joints: rest(j)
order = sorted(joints, key=lambda j: (lambda d: d)(sum(1 for _ in iter(lambda s=[j]: s.__setitem__(0, par.get(s[0])) or s[0], None))))
rx = lambda a: R.from_euler('x', a)
def rot2(v, a): c, s = np.cos(a), np.sin(a); return np.array([c * v[0] - s * v[1], s * v[0] + c * v[1]])  # (y, z)
yz = lambda v: np.array([v[1], v[2]])
bump = lambda s, c, w: np.exp(-((s - c) / w) ** 2)
smooth = lambda x: (lambda u: u * u * (3 - 2 * u))(np.clip(x, 0, 1))

def foot(leg, p):
    """位相 p の (つま先の z のずれ, つま先の高さ, 蹄の傾き rad, 膝・飛節の曲げ rad)"""
    f = leg[0]; off = 0.18
    if p < DUTY:
        u = p / DUTY; return STEP * (0.5 - u), 0.0, off * smooth((u - 0.82) / 0.18), 0.0
    s = (p - DUTY) / (1 - DUTY); m = -STEP * (1 - DUTY) / DUTY          # 接地と同じ速さでつながる（エルミート）
    h00, h10, h01, h11 = 2*s**3 - 3*s**2 + 1, s**3 - 2*s**2 + s, -2*s**3 + 3*s**2, s**3 - s**2
    z = h00 * -STEP / 2 + h10 * m + h01 * STEP / 2 + h11 * m
    w = np.sin(np.pi * s) ** 1.3
    pitch = off * (1 - smooth(s / 0.75)) + (0.50 if f == 'F' else 0.32) * np.sin(np.pi * min(1, s / 0.85)) ** 2
    flex = (0.95 if f == 'F' else -0.42) * np.sin(np.pi * s ** 0.85) ** 1.6
    return z, LIFT[f] * w, pitch, flex

def solve(u, c, d):
    """rot2(u, a) + rot2(c, b) = d。休みの姿勢に近い方の解"""
    lu, lc, ld = map(np.linalg.norm, (u, c, d)); over = max(0.0, ld - (lu + lc) * 0.9995)
    ld2 = min(ld, (lu + lc) * 0.9995); ang = lambda v: np.arctan2(v[1], v[0])
    k = np.arccos(np.clip((lu**2 + ld2**2 - lc**2) / (2 * lu * ld2), -1, 1)); best = None
    w = lambda a: np.arctan2(np.sin(a), np.cos(a))
    for sg in (1, -1):
        a = w(ang(d) + sg * k - ang(u)); e = d * ld2 / ld - rot2(u, a); bb = w(ang(e) - ang(c))
        if best is None or abs(a) + abs(bb) < best[0]: best = (abs(a) + abs(bb), a, bb)
    return best[1], best[2], over

times = np.linspace(0, T, FR + 1); rotk = {j: [] for j in joints}; hipk = []; over = 0; sole = {k: [] for k in LEGS}
for t in times:
    ph = (t / T) % 1; c2 = lambda o=0: np.cos(4 * np.pi * (ph + o)); s1 = lambda o=0: np.sin(2 * np.pi * (ph + o))
    D = {ID['root']: R.identity()}; pos = {ID['root']: P0[ID['root']]}
    swing = {k: foot(k, (ph - PHASE[k]) % 1)[0] / STEP for k in LEGS}
    ex = {'hips': R.from_euler('yz', [0.035 * (swing['HR'] - swing['HL']), 0.022 * s1(0.03)]),
          'spine': R.from_euler('y', -0.018 * (swing['HR'] - swing['HL'])),
          'chest': R.from_euler('yz', [0.02 * (swing['FR'] - swing['FL']) - 0.017 * (swing['HR'] - swing['HL']), -0.03 * s1(0.03)]),
          'neck': R.from_euler('xz', [0.045 * c2(0.06), 0.010 * s1()]), 'head': R.from_euler('x', -0.028 * c2(0.10)),
          'shoulder_L': rx(-0.22 * swing['FL']), 'shoulder_R': rx(-0.22 * swing['FR']),
          'tail_1': R.from_euler('z', 0.05 * s1(0.0)), 'tail_2': R.from_euler('z', 0.06 * s1(-0.08)), 'tail_3': R.from_euler('z', 0.07 * s1(-0.16)),
          'tail_4': R.from_euler('z', 0.07 * s1(-0.24)), 'tail_5': R.from_euler('z', 0.06 * s1(-0.32)),
          'ear_L': rx(0.04 * c2(0.2)), 'ear_R': rx(0.04 * c2(0.2))}
    legd = {}
    hip = P0[ID['hips']] + np.array([0.004 * s1(0.03), -DROP + 0.005 * c2(0.12), 0])
    for j in order[1:]:
        p = par[j]; name = N[j]['name']
        pos[j] = hip if name == 'hips' else pos[p] + D[p].apply(P0[j] - P0[p])
        for k, (a, bb, c, h) in LEGS.items():
            if name == a:
                z, y, pitch, flex = foot(k, (ph - PHASE[k]) % 1)
                H = P0[ID[h]]; toe = np.array(SOLE[k])
                tip = np.array([y, CENTER[k[0]] + z + SOLE[k][1]]); F = tip - rot2(toe, pitch)
                u = yz(P0[ID[bb]] - P0[j]); fore = yz(P0[ID[c]] - P0[ID[bb]]); can = yz(H - P0[ID[c]])
                al, be, ov = solve(u, fore + rot2(can, flex), F - yz(pos[j])); over = max(over, ov)
                legd.update({a: rx(al), bb: rx(be), c: rx(be + flex), h: rx(BASE[k[0]] + pitch)}); break
        D[j] = legd[name] if name in legd else ex.get(name, R.identity()) * D[p]
    for k, l in LEGS.items(): sole[k].append(yz(pos[ID[l[3]]]))
    for j in joints:
        if j == ID['root']: continue
        p = par[j]; rotk[j].append(((D[p] * Q0[p]).inv() * (D[j] * Q0[j])).as_quat())
    r = ID['root']; hipk.append(Q0[r].inv().apply(hip - P0[r]))
print(f'伸びきり {over*1000:.1f} mm / 接地の速さ {STANCE_SPEED:.4f} m/s（モデル空間）')

out = bytearray(BIN)
def add(arr, typ, mm=False):
    while len(out) % 4: out.append(0)
    a = np.asarray(arr, '<f4'); g['bufferViews'].append({'buffer': 0, 'byteOffset': len(out), 'byteLength': a.nbytes}); out.extend(a.tobytes())
    x = {'bufferView': len(g['bufferViews']) - 1, 'componentType': 5126, 'count': len(a), 'type': typ}
    if mm: x['min'] = [float(a.min())]; x['max'] = [float(a.max())]
    g['accessors'].append(x); return len(g['accessors']) - 1
ti = add(times, 'SCALAR', True); an = {'name': 'Walk', 'channels': [], 'samplers': []}
def ch(node, path, acc):
    an['samplers'].append({'input': ti, 'interpolation': 'LINEAR', 'output': acc}); an['channels'].append({'sampler': len(an['samplers']) - 1, 'target': {'node': node, 'path': path}})
ch(ID['hips'], 'translation', add(hipk, 'VEC3'))
for j in joints:
    if j == ID['root']: continue
    q = np.array(rotk[j])
    for i in range(1, len(q)):
        if q[i] @ q[i - 1] < 0: q[i] = -q[i]
    ch(j, 'rotation', add(q, 'VEC4'))
g['animations'].append(an)
while len(out) % 4: out.append(0)
g['buffers'][0]['byteLength'] = len(out)
js = json.dumps(g, ensure_ascii=False, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
open(dst, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(out)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(out), b'BIN\0') + bytes(out))
