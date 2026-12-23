"""雙手劍背在背上：跑步時前臂往後擺、腳跟往後踢，跳躍時後腦往後仰，都會掃到劍。
找一組最小的固定偏移（往後、往下幾公尺，繞前後軸、左右軸轉幾弧度，都在胸口座標、以劍座前 0.25 公尺為支點），站、走、受擊共用（'*'，貼著背），跑跳翻滾一組，落地深蹲仰頭一組；
寫進 tracks 的 back，播放器換狀態時平順切過去。組數越少越好，劍才不會在背上滑來滑去。
用法（Blender 的 Python）：gs_back.py 錄影目錄 gsm [--dry]"""
import os, subprocess, tempfile, bake
from engine import *
from gs_contact import shape
src, name = sys.argv[1:3]; kit = Kit(src, name[:2], name[2]); HERE_ = Path(__file__).parent
GO = {'MH_RUN': (30, 45, 1), 'MH_JUMP_START': (6, 13, 3), 'MH_JUMP_AIR': (6, 15, 3)}; STATE = {'*': {'MH_WALK': (20, 62, 3), 'Idle': (30, 60, 10), 'Hit_Heavy': (6, 40, 6)}, 'MH_RUN': {**GO, 'Dodge_Forward': (6, 40, 5)}, 'MH_JUMP_LAND': {'MH_JUMP_LAND': (5, 34, 3)}}
HANG = np.array((0, 0, .25)); near = lambda v, m: v[(np.abs(v - m).max(1) < .9)]
body = [shape(m) for m in sorted(kit.d['meshes'], key=lambda m: m['name'] != 'Mesh_0') if m['name'] == 'Mesh_0' or m.get('parent') == 'mixamorigHead']
dots = []
for m in kit.d['meshes']:
    if m.get('parent') != 'trial-sword': continue
    l = M4(m['local']); v = np.array(m['pos'], float).reshape(-1, 3) @ l[:3, :3].T + l[:3, 3]; f = np.array(m['idx']).reshape(-1, 3); dots.append(np.vstack([v] + [v[f[:, a]] * u + v[f[:, b]] * (1 - u) for a, b in ((0, 1), (1, 2), (2, 0)) for u in (.25, .5, .75)]))
dots = np.unique((np.vstack(dots) / .022).round(), axis=0) * .022; print(name, len(dots), '個取樣點', flush=True)
def move(G, p):
    b, d, roll, pitch = p; c, s = np.cos(roll), np.sin(roll); Z = np.array(((c, -s, 0), (s, c, 0), (0, 0, 1.))); c, s = np.cos(pitch), np.sin(pitch); X = np.array(((1, 0, 0), (0, c, -s), (0, s, c))); Q = X @ Z; h = G[:3, :3] @ HANG + G[:3, 3]
    return (dots @ G[:3, :3].T + G[:3, 3] - h) @ Q.T + h - np.array((0, d, b))
RAY = [Vector(v).normalized() for v in ((.31, .9, .2), (-.8, .1, .55), (.45, -.2, -.85))]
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
def depth(frames, p, cap=1e9):
    total = 0; worst = 0
    for trees, G in frames:
        for x in move(G, p).tolist():
            for t in trees:
                co, no, _, k = t.find_nearest(x, .13)
                if co is None or (Vector(x) - co).dot(no) >= 0 or k <= .002 or (not inside(x, t) if t is trees[0] else k > .05): continue      # 身體要射線也說在裡面才算（網格有開口，只看法線會誤判）；頭髮是薄片，只看近處
                total += k; worst = max(worst, k)
        if total > cap: break
    return total, worst
with tempfile.TemporaryDirectory() as t: subprocess.run(['node', str(HERE_ / 'cross.mjs'), src, name, t + '/x.json', '-', ','.join(k for g in STATE.values() for k in g)], check=True, stdout=subprocess.DEVNULL, env={**os.environ, 'STOW': '1', 'NOBACK': '1', 'FROM': '架勢', 'FRAMES': '64'}); D_ = json.load(open(t + '/x.json'))
out = {}
clip = {r['to']: r['F'] for r in D_['res']}
for key, group in STATE.items():
    frames = []
    for to, (a, b, k) in group.items():
        for f in clip[to][a:b:k]:
            W = {k_: unit(M4(m)) for k_, m in zip(D_['names'], f['W'])}; I = np.linalg.inv(W['Spine2']); trees = []
            for g, tri in body: v = g(W); trees.append(BVHTree.FromPolygons((v @ I[:3, :3].T + I[:3, 3]).tolist(), tri.tolist(), all_triangles=True))
            frames.append((trees, I @ unit(M4(f['G'][0]))))
    base = depth(frames, (0, 0, 0, 0)); size = lambda p: abs(p[0]) * 1.8 + abs(p[1]) + abs(p[2]) * .3 + abs(p[3]) * .3; cost = lambda p, cap=1e9: (lambda d: d[0] * 40 + size(p))(depth(frames, p, cap)); best = (0., 0., 0., 0.); low = cost(best)
    if base[0] > .004:
        for roll in (0, -.1, .1, .2):      # 斜背的樣子要留著，最多再放平 11 度
            for b_ in (0, .03, .06):
                for d in (0, .05, .1):
                    for pitch in (0, .12):
                        p = (b_, d, roll, pitch)
                        if size(p) < low: c = cost(p, low / 40); low, best = (c, p) if c < low else (low, best)
        step = np.array((.015, .02, .08, .06))
        while step[0] > .003:
            was = low
            for k in range(4):
                for s in (1, -1):
                    p = list(best); p[k] += s * step[k]; p[0] = max(0, p[0]); p[3] = max(0, p[3]); p[2] = min(.2, max(-.2, p[2]))
                    if size(p) < low: c = cost(p, low / 40); low, best = (c, tuple(p)) if c < low else (low, best)
            if low == was: step /= 2
    now = depth(frames, best); out[key] = [round(float(x), 3) for x in best]; print(name, key, len(frames), '格', f'最深 {base[1] * 1000:.0f} → {now[1] * 1000:.0f} 毫米', '往後、往下、傾斜、外翹', out[key], flush=True)
if '--dry' not in sys.argv:
    head, text = bake.TRACKS.read_text().split('export const tracks = '); T = json.loads(text); T[name]['back'] = {**out, **{k: out['MH_RUN'] for k in ('MH_JUMP_START', 'MH_JUMP_AIR', 'Dodge_Forward', 'Dodge_Left', 'Dodge_Backward')}}; bake.TRACKS.write_text(head + 'export const tracks = ' + json.dumps(T, ensure_ascii=False, separators=(',', ':')).replace('},"', '},\n"') + '\n')
