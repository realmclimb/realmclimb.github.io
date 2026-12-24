"""雙手劍基本段（招式本身）的讓位：逐列用真正的身體表面，算兩手要一起平移多少才不碰腿、腰、頭、披肩，抹平後交給 gs_nudge.mjs 只移右臂和劍（方向不變）；之後左臂用 arm_fix.py 的 段/L/hold --force 重新扣上。取代要開 Blender 的 gs_puff.py。手臂或劍路改過之後，先跑這支再跑 route.py、detour.py。
用法：base_clear.py 錄影目錄 gsm MH_REAP,MH_TURN [--dry]"""
import sys
JOB = sys.argv[3].split(','); DRY = '--dry' in sys.argv; sys.argv = [sys.argv[0], sys.argv[1], sys.argv[2], '-']
import detour as d
from detour import *
from scipy.spatial.transform import Rotation as Rot
C = json.load(gzip.open(f'{src}/clips{name[2]}.json.gz')); names = [N(b) for b in C['bones']]; IX = {b: i for i, b in enumerate(names)}
d.load({'names': names}); F = d.F; grip = np.array(read()[name]['grip'][0])
for act in JOB:
    T = read()[name]; at, n = T['ranges']['up:' + act]; raw = np.frombuffer((HERE.parent / f'{name}.bin').read_bytes(), '<i2')[at * 41:(at + n + 1) * 41].reshape(-1, 41) / 16000; B = C['clips'][C['clips'][act].get('same', act)]['frames']; g = []
    for i in range(n + 1):
        x = i / n * (len(B) - 1); k = min(len(B) - 2, int(x)); W = norm(np.array(B[round(x)]).reshape(-1, 4, 4).transpose(0, 2, 1))
        for s, o in (('Left', 0), ('Right', 16)):      # 換上資料裡的手臂（手指跟著手掌走）
            hand = W[IX[s + 'Hand']].copy(); up = 'Spine2'
            for j, b in enumerate(('Shoulder', 'Arm', 'ForeArm', 'Hand')):
                off = (np.linalg.inv(norm(np.array(B[round(x)]).reshape(-1, 4, 4).transpose(0, 2, 1)[[IX[up]]])[0]) @ np.array(B[round(x)][IX[s + b]]).reshape(4, 4).T)[:3, 3]; m = np.eye(4); m[:3, :3] = Rot.from_quat(raw[i, o + 4 * j:o + 4 * j + 4]).as_matrix(); m[:3, 3] = off; W[IX[s + b]] = W[IX[up]] @ m; up = s + b
            fix = W[IX[s + 'Hand']] @ np.linalg.inv(hand)
            for q, b in enumerate(names):
                if b.startswith(s + 'Hand') and b != s + 'Hand': W[q] = fix @ W[q]
        m = np.eye(4); m[:3, :3] = Rot.from_quat(raw[i, 37:41]).as_matrix(); m[:3, 3] = raw[i, 34:37]; g.append(d.Frame(W, {'sword': W[IX['RightHand']] @ m}))
    was = [f.cost(0) for f in g]; h = np.array([f.all() for f in g]); mv = 330 * STEP ** 2 + np.where(STEP > .02, 60 * (STEP - .02) / .03, 0); cost = h + 5 * SIZE; E = cost[0]; back = []      # 頭尾也可以挪：整段一起找最平順、不碰的平移
    for i in range(1, n + 1): t = E[:, None] + mv; back.append(t.argmin(0)); E = t.min(0) + cost[i]
    k = int(E.argmin()); path = [k]
    for b in back[::-1]: k = b[k]; path.append(k)
    P = CAND[path[::-1]].copy(); c0 = sum(f.costs(p[None])[0] for f, p in zip(g, P))
    for _ in range(10):
        Q = P.copy(); Q[1:-1] = (P[:-2] + 2 * P[1:-1] + P[2:]) / 4; Q[0] = (2 * P[0] + P[1]) / 3; Q[-1] = (2 * P[-1] + P[-2]) / 3; c = sum(f.costs(p[None])[0] for f, p in zip(g, Q))
        if c > c0 + .5: break
        P, c0 = Q, min(c, c0)
    print(name, act, f'碰撞 {sum(was):.0f} → {c0:.0f}，最多挪 {np.linalg.norm(P, axis=1).max() * 100:.1f} 公分，單列 {np.linalg.norm(np.diff(P, axis=0), axis=1).max() * 100:.1f}', flush=True)
    if sum(was) < 1 or DRY: continue
    with tempfile.NamedTemporaryFile('w', suffix='.json', dir='/dev/shm') as f: json.dump(np.round(P * 1000, 2).tolist(), f); f.flush(); subprocess.run(['node', str(HERE / 'gs_nudge.mjs'), src, name, 'up:' + act, '0', '1e9', '@' + f.name], check=True, env={**os.environ, 'ONLY': 'R'})
