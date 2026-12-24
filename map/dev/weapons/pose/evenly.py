"""把姿勢資料裡「一列突然轉一大截」的地方抹平（求解或讓開換邊時留下的）。一列約 1/30 秒：某關節這一列轉的角度超過 14 度，又比前後列都大 1.7 倍，就把那條手臂附近幾列一起抹順。
第一列常常是切入前的殘影，用後兩列往回推。用法：evenly.py shm shf … [--dry]。順序：bake.py → tuck.mjs → evenly.py → stamp.py，之後要重查穿插。"""
import hashlib, json, re, sys
from pathlib import Path
import numpy as np
from scipy.spatial.transform import Rotation as R
HERE = Path(__file__).resolve().parent; TRACKS = HERE / '../../animation/weapon_tracks.mjs'; text = TRACKS.read_text(); LOOP = re.compile(r'Idle$|WALK$|RUN$|Walking|Strafe|Sword_Block$'); KERNEL = np.array([.06, .24, .4, .24, .06]); NAME = ['肩', '上臂', '前臂', '手']
turn = lambda Q: np.degrees((Q[:-1].inv() * Q[1:]).magnitude())
def pops(Q, loop):
    d = turn(Q); n = len(d); out = []
    for m in range(n):
        o = max([d[x % n] if loop else d[x] for x in (m - 1, m + 1) if loop or 0 <= x < n], default=0)
        if d[m] > 14 and d[m] > 1.7 * o: out.append((m + 1, d[m], o))
    return out
for name in [a for a in sys.argv[1:] if a[0] != '-']:
    i = text.index(f'"{name}":'); info = lambda k: json.loads(re.search(rf'"{k}":(\{{.*?\}}|\[.*?\])', text[i:])[1]); ranges = info('ranges'); w = 34 + 7 * len(info('gear')); ver = re.search(r'"v":"(\w+)"', text[i:])[1]
    path = HERE / f'../{name}.bin'; raw = np.fromfile(path, '<i2').copy(); note = []
    for key, (a, c) in ranges.items():
        if key == 'draw' or c < 6: continue
        rows = raw[a * w:(a + c + 1) * w].reshape(-1, w); loop = bool(LOOP.search(key))
        for side in (0, 4):
            Q = [R.from_quat(rows[:, 4 * j:4 * j + 4] / 16000.) for j in range(side, side + 4)]; was = [pops(q, loop) for q in Q]
            if not any(was): continue
            if not loop and any(m == 1 for l in was for m, *_ in l): Q = [R.concatenate([q[1] * (q[1].inv() * q[2]).inv() if j < 3 else q[1], q[1:]]) for j, q in enumerate(Q)]      # 手腕不往回推，會折過頭
            for _ in range(8):
                hot = {m for q in Q for m, *_ in pops(q, loop)}
                if not hot: break
                near = np.array([max(np.clip(1 - (min(abs(r - m + .5), (c - abs(r - m + .5)) if loop else 99) - 1.5) / 2.5, 0, 1) for m in hot) for r in range(c + 1)]); P = []
                for q in Q:
                    v = np.zeros((c + 1, 3))
                    for k, g in zip(range(-2, 3), KERNEL): x = np.arange(c + 1) + k; x = x % c if loop else np.clip(x, 0, c); v += g * (q.inv() * q[x]).as_rotvec()
                    P.append(q * R.from_rotvec(v * near[:, None]))
                Q = P
            left = [pops(q, loop) for q in Q]; note += [f"{key}{'左右'[side // 4]}{NAME[j]} {d:.0f}→{turn(Q[j])[m - 1]:.0f}" + ('（還有）' if left[j] else '') for j, l in enumerate(was) for m, d, _ in l]
            for j, q in enumerate(Q):
                v = q.as_quat(); o = rows[:, 4 * (side + j):4 * (side + j) + 4]; v *= np.where((v * o).sum(1) < 0, -1, 1)[:, None]; o[:] = np.round(v * 16000)
    print(name, len(note), '處', '、'.join(note))
    if '--dry' not in sys.argv: pay = raw.astype('<i2').tobytes(); assert text.count(ver) == 1; path.write_bytes(pay); text = text.replace(ver, hashlib.sha256(pay).hexdigest()[:10])
if '--dry' not in sys.argv: TRACKS.write_text(text)
