"""雙手劍基本段：柄尾或護手掃過腿、腰的那幾列，兩手一起往外鼓開（方向、握法不變）。逐列用真正的身體表面算最少要鼓幾公分，再抹成前後幾列的鐘形，交給 gs_nudge.mjs 改資料。
方向試幾種，挑整段最省的。用法（Blender 的 Python）：gs_puff.py 錄影目錄 gsm MH_REAP,MH_SPIN"""
import subprocess, tempfile, bake
from engine import *
from gs_contact import shape
src, name, acts = sys.argv[1:4]; kit = Kit(src, name[:2], name[2]); skin = next(m for m in kit.d['meshes'] if m['name'] == 'Mesh_0'); flesh, tri = shape(skin)
bones = [N(b) for b in skin['bones']]; ids = np.array(skin['si']).reshape(-1, 4); top = ids[np.arange(len(ids)), np.argmax(np.array(skin['sw']).reshape(-1, 4), 1)]; arm = np.array(['Arm' in b or 'Hand' in b for b in bones])[top]
RAY = [Vector(v).normalized() for v in ((.31, .9, .2), (-.8, .1, .55), (.45, -.2, -.85))]; dots = []
for m in kit.d['meshes']:
    if m.get('parent') != 'trial-sword': continue
    l = M4(m['local']); v = np.array(m['pos'], float).reshape(-1, 3) @ l[:3, :3].T + l[:3, 3]; f = np.array(m['idx']).reshape(-1, 3); dots.append(np.vstack([v] + [v[f[:, a]] * .5 + v[f[:, b]] * .5 for a, b in ((0, 1), (1, 2), (2, 0))]))
dots = np.unique((np.vstack(dots) / .02).round(), axis=0) * .02; dots = dots[dots[:, 2] < .5]
def turned(q): x, y, z, w = q / np.linalg.norm(q); return np.array(((1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)), (2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)), (2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y))))
def inside(p, t):
    n = 0
    for d in RAY:
        o, c = Vector(p), 0
        while c < 24:
            h = t.ray_cast(o, d)
            if h[0] is None: break
            c += 1; o = h[0] + d * 1e-4
        n += c % 2
    return n >= 2
def touch(P, t):      # 沉進去超過 2 毫米
    for p in P.tolist():
        co, no, _, k = t.find_nearest(p, .15)
        if co is not None and ((Vector(p) - co).dot(no) < 0 and k > .002 and inside(p, t)): return True
    return False
T_ = json.loads(bake.TRACKS.read_text().split('export const tracks = ')[1])[name]; raw = np.frombuffer((bake.HERE.parent / f'{name}.bin').read_bytes(), '<i2')
DIRS = {'前上': (0, .45, .89), '上前': (0, .8, .6), '右前': (-.6, .3, .74), '左前': (.6, .3, .74), '右上': (-.7, .6, .4), '左上': (.7, .6, .4)}
for act in acts.split(','):
    key = 'up:' + act; at, n = T_['ranges'][key]; F = kit.clips.frames(act, n, True, False); rows = []
    for i in range(n + 1):
        W = F[i]; I = np.linalg.inv(W['Spine2']); v = flesh(W); v = v @ I[:3, :3].T + I[:3, 3]; q = raw[(at + i) * 41:][:41] / 16000; f = tri[~arm[tri].any(1)]; M = np.eye(4)
        for j, b, p in ((16, 'RightShoulder', 'Spine2'), (20, 'RightArm', 'RightShoulder'), (24, 'RightForeArm', 'RightArm'), (28, 'RightHand', 'RightForeArm')): x = np.eye(4); x[:3, :3] = turned(q[j:j + 4]); x[:3, 3] = (np.linalg.inv(W[p]) @ W[b])[:3, 3]; M = M @ x
        g = np.eye(4); g[:3, :3] = turned(q[37:41]); g[:3, 3] = q[34:37]; M = M @ g; rows.append((BVHTree.FromPolygons(v.tolist(), f.tolist(), all_triangles=True), dots @ M[:3, :3].T + M[:3, 3]))
    best = None
    for tag, d in DIRS.items():
        d = np.array(d) / np.linalg.norm(d); need = []
        for t, P in rows:
            s = 0.
            while s < .16 and touch(P + d * s, t): s += .01
            need.append(s)
        w = max(3, round(n / 6)); swell = [max(need[j] * np.cos(np.pi * (i - j) / (2 * w)) ** 2 if abs(i - j) < w else 0 for j in range(n + 1)) for i in range(n + 1)]
        c = sum(swell) + 2 * max(need) + 5 * sum(x >= .16 for x in need)
        if best is None or c < best[0]: best = c, tag, d, need, swell
    _, tag, d, need, swell = best; print(name, act, '方向', tag, '需要（公分）', [round(x * 100) for x in need], flush=True)
    if not any(need): continue
    with tempfile.NamedTemporaryFile('w', suffix='.json') as f: json.dump([[round(float(x * k * 1000), 2) for k in d] for x in swell], f); f.flush(); subprocess.run(['node', str(Path(__file__).with_name('gs_nudge.mjs')), src, name, key, '0', '1e9', '@' + f.name], check=True)
    T_ = json.loads(bake.TRACKS.read_text().split('export const tracks = ')[1])[name]; raw = np.frombuffer((bake.HERE.parent / f'{name}.bin').read_bytes(), '<i2')
