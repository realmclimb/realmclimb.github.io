"""fast.c 的 Python 介面。Goal 收集條件，trail 整段一起求解一隻手。"""
import ctypes, os, subprocess, tempfile
from engine import *
import engine
_c = Path(__file__).with_name('fast.c'); _so = Path(tempfile.gettempdir()) / f'fast_{os.getuid()}_{int(_c.stat().st_mtime)}.so'
if not _so.exists(): subprocess.run(['gcc', '-O3', '-march=native', '-ffast-math', '-shared', '-fPIC', '-w', str(_c), '-o', str(_so), '-lm'], check=True)
_L = ctypes.CDLL(str(_so)); _d = np.ctypeslib.ndpointer(np.float64, flags='C'); _i = np.ctypeslib.ndpointer(np.int32, flags='C'); _L.solve.restype = ctypes.c_double
_L.solve.argtypes = [_d, _d, ctypes.c_int, ctypes.c_int, _i, _i, _d, _d, _d, _d, _d, _d, _d, ctypes.c_int, _d]; _L.hand.argtypes = [_d, _d, _d]
arr = lambda v: np.ascontiguousarray(v, np.float64)


class Goal:
    """一格的條件。點與方向都用手骨座標（公尺）；w＝權重"""
    def __init__(self, caps=None): self.t, self.n, self.w, self.p, self.d = [], [], [], [], []; self.caps = arr([[*a, *b, r] for a, b, r in caps] if caps else np.zeros((0, 7)))
    def add(self, t, n, w, p, *d): self.t.append(t); self.n.append(n); self.w.append(w); self.p.append(p); self.d += [arr(x).ravel() for x in d]; return self
    def at(self, p, to, w): return self.add(0, 1, w, 0, p, to)
    def aim(self, d, to, w): return self.add(1, 1, w, 0, d, to)
    def elbow(self, to, w): return self.add(2, 1, w, 0, to)
    def clear(self, pts, w, pad=0): return self.add(3, len(pts), w, pad, pts)      # 手上的點不進身體
    def fore(self, w, pad=.035, n=5): return self.add(4, n, w, pad)      # 前臂不進身體
    def above(self, pts, w, y): return self.add(5, len(pts), w, y, pts)
    def disc(self, G, pts, w, thick=.1): return self.add(6, len(pts), w, thick, G[:3, :3], G[:3, 3], pts)      # 手上的盾不被這些點（世界座標）切過
    def away(self, p, pts, r, w): return self.add(7, len(pts), w, r, p, pts)
    def pass_disc(self, S, pts, w, thick=.1): I = np.linalg.inv(S); return self.add(8, len(pts), w, thick, I[:3, :3], I[:3, 3], pts)      # 手上的點不切過世界座標的盾
    def under(self, d, to, w, most): return self.add(9, 1, w, most, d, to)
    def own(self, pts, w, r=.05): return self.add(10, len(pts), w, r, pts)      # 手上的點不碰自己的上臂與前臂
    def tube(self, segs, pts, w, pad=0): return self.add(12, len(segs), w, pad, [len(pts)], segs, pts) if len(pts) else self      # 手上的圓管不碰身體表面的點
    def lift(self, y, w): return self.add(11, 1, w, y)
    def pack(self): return (np.array(self.t, np.int32), np.array(self.n, np.int32), arr(self.w), arr(self.p), np.concatenate(self.d) if self.d else np.zeros(1))


class Arm:
    """一格裡的一條手臂"""
    def __init__(self, W, s, sex):
        n, k = SIDE[s]; self.s, self.k, self.sex = s, k, sex; P = lambda b: W[n + b][:3, 3]; self.T = engine.yaw(W['Spine2']); self.l = [float(np.linalg.norm(P(b) - P(a))) for a, b in (('Arm', 'ForeArm'), ('ForeArm', 'Hand'))]; self.sho = P('Arm'); self.a = arr([k, *self.sho, *self.T.ravel(), *self.l])
    def solve(self, g, q0, limit, keep, start=None, rounds=60):
        """回傳（角度, 誤差）。q0＝偏好的姿勢，start＝從哪裡開始找"""
        lim = {**LIMIT, **limit}; q = arr([(start or q0)[k] for k in KEYS]).copy(); t, n, w, p, d = g if isinstance(g, tuple) else g.pack(); caps = self.caps
        e = _L.solve(self.a, caps, len(caps), len(t), t, n, w, p, d, arr([q0[k] for k in KEYS]), arr([lim[k][0] for k in KEYS]), arr([lim[k][1] for k in KEYS]), arr(keep), rounds, q); return dict(zip(KEYS, (float(v) for v in q))), e
    def hand(self, q): o = np.empty(15); _L.hand(self.a, arr([q[k] for k in KEYS]), o); return o[:9].reshape(3, 3), o[9:12], o[12:]
    def bones(self, q): return build(q, self.k, self.sex, self.sho, self.T, *self.l)


def turned(A, B): return np.array([np.arccos(np.clip((np.trace(a.T @ b) - 1) / 2, -1, 1)) for a, b in zip(A, B)])


def trail(kit, F, s, goal, starts, prefer=None, lam=.02, most=6, ref=None, slack=.2, limit=None, keep=.02, tight=None, loop=False):
    """整段一起求解一隻手，避免中途換到另一種手肘位置（一格之內翻轉）。每格從 starts 與上一格的每個解各求一次，留下幾種擺法，
    最後挑「誤差＋相鄰兩格轉動量」總和最小的一條路。prefer(i)＝偏好的角度（關節盡量靠近它）；ref＝原動作角度，轉得比原動作快很多的部分加重處罰。
    goal(i) 回傳 Goal。回傳（每格角度, 每格誤差）"""
    limit = limit or {}; wk = [keep * (tight or {}).get(k, 1) for k in KEYS]; cand = []; A = []; N = len(F)
    for i, W in enumerate(F):
        a = Arm(W, s, kit.sex); g = goal(i); a.caps = g.caps; g = g.pack(); A.append(a); seen = []; like = prefer(i) if prefer else None
        for q0 in list(starts) + ([like] if like else []) + ([c[0] for c in cand[-1]] if cand else []):
            q, e = a.solve(g, like or q0, limit, wk, q0); q = {k: (v + 180) % 360 - 180 for k, v in q.items()}; M = [m[:3, :3] for m in a.bones(q)]; same = next((k for k, c in enumerate(seen) if (turned(c[2], M) ** 2).sum() < .02), None); row = (q, e * e, M)
            if same is None: seen.append(row)
            elif e * e < seen[same][1]: seen[same] = row
        cand.append(sorted(seen, key=lambda c: c[1])[:most])
    loc = [[[A[i].T.T @ m for m in c[2]] for c in L] for i, L in enumerate(cand)]; own = [[A[i].T.T @ unit(W[SIDE[s][0] + b])[:3, :3] for b in ('Arm', 'ForeArm', 'Hand')] for i, W in enumerate(F)] if ref else None
    def run(first=None):
        cost = [c[1] + (0 if first is None or j == first else 1e6) for j, c in enumerate(cand[0])]; back = []
        for i in range(1, N):
            free = turned(own[i - 1], own[i]) + slack if ref else slack + .1
            def step(P, Q): t = turned(P, Q); return lam * (t ** 2).sum() + .3 * (np.maximum(0, t - free) ** 2).sum()
            new, frm = [], []
            for j, c in enumerate(cand[i]): v = [cost[k] + step(loc[i - 1][k], loc[i][j]) for k in range(len(cand[i - 1]))]; k = int(np.argmin(v)); new.append(v[k] + c[1]); frm.append(k)
            cost = new; back.append(frm)
        if first is not None: cost = [c + .3 * (turned(loc[-1][j], loc[0][first]) ** 2).sum() for j, c in enumerate(cost)]
        j = int(np.argmin(cost)); best_ = cost[j]; path = [j]
        for frm in back[::-1]: j = frm[j]; path.append(j)
        return best_, path[::-1]
    path = min((run(j) for j in range(len(cand[0]))), key=lambda x: x[0])[1] if loop else run()[1]      # 循環動作：頭尾要是同一種擺法
    return [dict(cand[i][k][0]) for i, k in enumerate(path)], [round(cand[i][k][1] ** .5, 3) for i, k in enumerate(path)]
