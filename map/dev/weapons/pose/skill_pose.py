"""新技能的整身動作：用關鍵姿勢排身體、腳步與武器軌跡，兩臂由反向運動學求出，匯出成一般的主角片段。
用系統 Python（numpy、scipy、Pillow），不需要 Blender。角色資料由 skill_cap.py 錄一次。
座標：公尺、Y 朝上、角色面向 +Z、+X 是角色的左邊。時間＝戰鬥秒數（攻速 1）。"""
import gzip, json, sys, types
from pathlib import Path
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import gaussian_filter1d
from scipy.spatial.transform import Rotation
HERE = Path(__file__).resolve().parent; sys.path.insert(0, str(HERE)); sys.dont_write_bytecode = True
import ras
from arm import *
# engine.py 為了 Blender 才 import 這些；這裡只用它純數學的部分（關節角度求解、腰腿）
_rig = types.ModuleType('rig'); _rig.__dict__.update(np=np, json=json, gzip=gzip, Path=Path, N=ras.N, M4=ras.M4, unit=ras.unit, load=None, bpy=None, Matrix=None)
_mu = types.ModuleType('mathutils'); _mu.Quaternion = None; _bv = types.ModuleType('mathutils.bvhtree'); _bv.BVHTree = None
sys.modules.update({'rig': _rig, 'mathutils': _mu, 'mathutils.bvhtree': _bv})
import engine as E
FPS = 60


class Actor:
    def __init__(self, src, kind, sex):
        self.kind, self.sex = kind, sex; self.path = f'{src}/{kind}{sex}.json.gz'
        with gzip.open(self.path, 'rt') as f: self.d = d = json.load(f)
        self.bones = [ras.N(b) for b in d['bones']]; self.parent = {ras.N(b): ras.N(p) for b, p in zip(d['bones'], d['parents'])}; self.clips = types.SimpleNamespace(parent=self.parent)
        F = [f for f in d['frames'] if f['s'] == 'ready'][0]; self.W0 = {b: ras.unit(ras.M4(m)) for b, m in zip(self.bones, F['W'])}
        # 收放中的指頭不算；武器在手裡的位置照遊戲
        self.grip = {}
        for k, m in F['gear'].items():
            s = 'L' if k == 'trial-left' else 'R'; self.grip[k] = (s, np.linalg.inv(self.W0[E.SIDE[s][0] + 'Hand']) @ ras.unit(ras.M4(m)))
        self.hipParent = ras.M4(d['parentW']); self.scale = np.linalg.norm(self.hipParent[:3, :3], axis=0).mean(); self.local0 = {b: l for b, l in zip(self.bones, F['L'])}
        self.q0 = E.angles(self.W0, sex); self._model = None
    def stance(self, row):
        """戰鬥站姿的兩臂換成 weapons/<武器>.bin 現在的那一格（左、右手各四根骨頭的局部四元數）。動作線重擺過站姿時用"""
        W = self.W0; old = dict(W)
        for k, s in enumerate(('Left', 'Right')):
            up = 'Spine2'
            for j, b in enumerate(('Shoulder', 'Arm', 'ForeArm', 'Hand')): b = s + b; off = np.linalg.inv(old[self.parent[b]]) @ old[b]; W[b] = W[up] @ E.mat(Rotation.from_quat(row[16 * k + 4 * j:16 * k + 4 * j + 4]).as_matrix(), off[:3, 3]); up = b
            mv = W[s + 'Hand'] @ np.linalg.inv(old[s + 'Hand'])
            for b in W:
                if b.startswith(s + 'Hand') and b != s + 'Hand': W[b] = mv @ old[b]
        self.q0 = E.angles(W, self.sex)
    def gear(self, W): return {k: W[E.SIDE[s][0] + 'Hand'] @ g for k, (s, g) in self.grip.items()}
    @property
    def model(self):
        if not self._model: self._model = ras.Model(self.path)
        return self._model


class Curves:
    """{頻道: [(秒, 值), …]}。值可以是一個數字或一組。單調三次曲線不會衝過頭，再用很窄的高斯抹掉加速度的折點"""
    def __init__(self, keys, end, soft=.012, fine=600):
        self.t = np.arange(-60, int(end * fine) + 61) / fine; self.c = {}
        for k, L in keys.items():
            s = soft
            if isinstance(L, dict): s, L = L['soft'], L['keys']
            x = np.array([a[0] for a in L], float); y = np.array([np.atleast_1d(a[1]) for a in L], float)
            v = np.repeat(y, len(self.t), 0) if len(x) == 1 else PchipInterpolator(x, y, axis=0)(np.clip(self.t, x[0], x[-1]))
            self.c[k] = gaussian_filter1d(v, s * fine, axis=0, mode='nearest') if s else v
    def __call__(self, k, t, default=None):
        if k not in self.c: return default
        v = np.array([np.interp(t, self.t, self.c[k][:, i]) for i in range(self.c[k].shape[1])]); return float(v[0]) if len(v) == 1 else v


def blade(theta, tilt=0, yaw=0):
    """揮砍平面裡的劍：theta＝仰角（0 向前、90 向上、180 向後），平面往角色右側倒 tilt 度、再往左轉 yaw 度。回傳（劍尖方向, 往下砍時刀刃朝的方向）"""
    a = np.radians(theta); M = E.ry(yaw) @ E.rz(tilt); return M @ np.array((0, np.sin(a), np.cos(a))), M @ np.array((0, -np.cos(a), np.sin(a)))


def body(A, C, t, torso=None, legs=None):      # legs＝腳步另外給（整個人轉圈的招用，見 skill_sw.py）
    """腰、背、頭、兩腿。都是相對戰鬥站姿的差值，腳的落點是相對站姿腳踝的位移"""
    W = dict(A.W0); g = lambda k, d=0.: C(k, t, d)
    x, y, z = g('hip', np.zeros(3)); M = E.mat(np.eye(3), np.array((x, y, z)))
    for b in E.under(A, W, 'Hips'): W[b] = M @ W[b]
    yaw_, fwd, side = g('hipRot', np.zeros(3)); foot0 = {s: A.W0[E.SIDE[s][0] + 'Foot'] for s in 'LR'}; toe0 = {s: A.W0[E.SIDE[s][0] + 'ToeBase'][:3, 3] for s in 'LR'}
    if torso: torso(A, W, yaw_, fwd, side)      # 軀幹照原生片段，hipRot 只當微調
    else: E.bend(A, W, 'Hips', E.ry(yaw_) @ E.tip(fwd) @ E.rz(side))
    tw, sf, sl = g('spine', np.zeros(3))
    for b, k in (('Spine', .34), ('Spine1', .36), ('Spine2', .30)): E.bend(A, W, b, E.ry(tw * k) @ E.tip(sf * k) @ E.rz(sl * k))
    hy, hp, hr = g('head', np.zeros(3))
    for b, k in (('Neck', .4), ('Head', .6)): E.bend(A, W, b, E.ry(hy * k) @ E.tip(hp * k) @ E.rz(hr * k))
    if 'gaze' in C.c:      # 臉要看哪裡（往左幾度、往上幾度），不管腰怎麼轉都看得準；頸 0.4、頭 0.6
        want = Rotation.from_matrix(E.ry(C('gaze', t)[0]) @ E.tip(-C('gaze', t)[1]) @ E.rz(C('gaze', t)[2])); v = (want * Rotation.from_matrix(W['Head'][:3, :3]).inv()).as_rotvec(); E.bend(A, W, 'Neck', Rotation.from_rotvec(v * .42).as_matrix())
        v = (want * Rotation.from_matrix(W['Head'][:3, :3]).inv()).as_rotvec(); E.bend(A, W, 'Head', Rotation.from_rotvec(v).as_matrix())
    if legs: legs(A, W, C, t)
    for s in '' if legs else 'LR':
        n, k = E.SIDE[s]; dx, dy, dz = g('foot' + s, np.zeros(3)); turn_, heel = g('ball' + s, np.zeros(2))
        # 腳跟抬起時繞前腳掌轉，前腳掌留在地上
        F0 = foot0[s]; rot = E.ry(turn_ * k); toe = np.array((toe0[s][0], 0.0, toe0[s][2])); rel = F0[:3, 3] - toe; R0 = rot @ E.ry(0) @ E.tip(0)
        ax = rot @ F0[:3, :3]; fwdv = rot @ E.nz(np.array((toe0[s][0] - F0[0, 3], 0, toe0[s][2] - F0[2, 3]))); right = np.cross((0, 1, 0), fwdv)
        tipR = Rotation.from_rotvec(right * np.radians(heel)).as_matrix(); ankle = toe + tipR @ rot @ rel + np.array((dx, dy, dz)); kn = E.nz(fwdv + np.array((k * g('knee' + s, .18), 0, 0)))
        W['_bend' + s] = E.leg(A, W, s, ankle, kn, tipR @ ax); W['_reach' + s] = np.linalg.norm(W[n + 'Foot'][:3, 3] - ankle)
    for s in 'LR':
        f, u = g('shrug' + s, np.zeros(2)); E.shrug(A, W, s, f, u)
    return W


FREE = {'φ': (-95, 185), 'a': (-60, 178), 'r': (-110, 115), 'p': (-95, 98), 'b': (2, 142), 'd': (-19.5, 19.5), 'e': (-19.5, 19.5)}


def arm_path(A, Ws, goals, anchors, limit=None, jump=.9, seeds=()):
    """整段兩臂：每格從好幾個起點各求一次，再挑整段連起來最平順的那一條（逐格只看上一格會卡在局部解，中途突然翻手）。
    anchors＝先多方嘗試求好的關鍵格，它們的答案也拿來當起點"""
    lim = {**FREE, **(limit or {})}; vec = lambda q: np.array([q[s][k] for s in 'LR' for k in KEYS]); rng = np.random.default_rng(7)
    def go(i, q0, rounds=36): q, e = E.solve(Ws[i], A.sex, q0, 'LR', goals[i], keep=.012, limit=lim, rounds=rounds); return q, e * e
    base = [A.q0, *seeds]; pool = []
    for i in anchors:
        L = [go(i, q0) for q0 in base + pool[-1:] + [{s: {k: float(np.clip(A.q0[s][k] + rng.normal(0, 40), *lim[k])) for k in KEYS} for s in 'LR'} for _ in range(5)]]; pool.append(min(L, key=lambda x: x[1])[0])
    cand = []
    for i in range(len(Ws)):
        near = sorted(range(len(anchors)), key=lambda j: abs(anchors[j] - i))[:2]; starts = [pool[j] for j in near] + [c[0] for c in (cand[-1] if cand else [])][:3]; L = []
        for q0 in starts:
            q, c = go(i, q0, 24)
            if all(np.abs((vec(q) - vec(x[0]) + 180) % 360 - 180).max() > 2 for x in L): L.append((q, c))
        cand.append(sorted(L, key=lambda x: x[1])[:4])
    far = lambda a, b: (np.radians((vec(a) - vec(b) + 180) % 360 - 180) ** 2).sum() * jump; cost = [c for _, c in cand[0]]; back = []
    for a, b in zip(cand, cand[1:]):
        m = np.array([[cost[j] + far(x[0], y[0]) for j, x in enumerate(a)] for y in b]); back.append(m.argmin(1)); cost = m.min(1) + np.array([c for _, c in b])
    k = int(np.argmin(cost)); path = [k]
    for b in reversed(back): k = int(b[k]); path.append(k)
    return [c[k][0] for c, k in zip(cand, reversed(path))]


def anchor_ends(A, Ws, Q, dt, lead=.10, tail=.16):
    """頭尾幾格漸漸併回戰鬥站姿的手臂，接站姿時手腕不會先轉一下"""
    n = len(Q) - 1; ease = lambda x: float(np.clip(x, 0, 1) ** 2 * (3 - 2 * np.clip(x, 0, 1))); arms = ('Shoulder', 'Arm', 'ForeArm', 'Hand'); out = []
    for i, (W, q) in enumerate(zip(Ws, Q)):
        k = ease(i * dt / lead) * ease((n - i) * dt / tail)
        if k > .999: out.append(q); continue
        F = E.put(W, q, A.sex); w = dict(W); r = {}
        for s in 'LR':
            m = E.SIDE[s][0]
            for a, b in zip(arms, arms[1:]):
                x, y = [Rotation.from_matrix(X[m + a][:3, :3].T @ X[m + b][:3, :3]) for X in (A.W0, F)]; off = np.linalg.inv(W[m + a]) @ W[m + b]; w[m + b] = w[m + a] @ E.mat((x * Rotation.from_rotvec((x.inv() * y).as_rotvec() * k)).as_matrix(), off[:3, 3])
            r[s] = unread(w, s, A.sex)
        out.append(r)
    return out


class Native:
    """原生 Meshy 揮劍片段的手臂：當求解的底（ref），也當「肘該朝哪、上臂能扭多少」的標準（penalty）。
    資料：arm_natural.mjs dump 目錄（範圍）與 capture.py 的 clips（逐格骨架）"""
    def __init__(self, A, src, clips, two=False):      # two＝雙手持握，左右手範圍分開
        d = json.loads(Path(f'{src}/native{2 if two else ""}_{A.sex}.json').read_text()); L = np.array(d['list']); L = L[L[:, 6] >= 15]; self.at, self.dir = L[:, :3], L[:, 3:6]; self.range = {s: d['range'][E.SIDE[s][0]] if two else d['range'] for s in 'LR'}; self.elbow = d['elbow']; self.A = A; self.bind = A.model.bind
        with gzip.open(f'{clips}/clips{A.sex}.json.gz', 'rt') as f: c = json.load(f)
        self.names = [ras.N(b) for b in c['bones']]; self.clips = c['clips']; self.axis = {k: hinge(A.sex, k, 0) for k in (1, -1)}; self.rest = {n + 'Arm': self.bind[n + 'Shoulder'][:3, :3].T @ self.bind[n + 'Arm'][:3, :3] for n in ('Left', 'Right')}
    def frame(self, clip, t):
        F = self.clips[clip]['frames']; x = np.clip(t / self.clips[clip]['dur'], 0, 1) * (len(F) - 1); i = min(len(F) - 2, int(x)); return [{b: ras.unit(ras.M4(m)) for b, m in zip(self.names, F[j])} for j in (i, i + 1)], x - i
    def local(self, clip, t, s, of):
        """片段 clip 的 t 秒，of 那隻手的四節局部旋轉，用在 s 這隻手（不同邊就左右鏡射）"""
        (a, b), f = self.frame(clip, t); n = E.SIDE[of][0]; out = []
        for up, dn in zip(('Spine2', n + 'Shoulder', n + 'Arm', n + 'ForeArm'), (n + 'Shoulder', n + 'Arm', n + 'ForeArm', n + 'Hand')):
            x, y = [Rotation.from_matrix(w[up][:3, :3].T @ w[dn][:3, :3]) for w in (a, b)]; q = (x * Rotation.from_rotvec((x.inv() * y).as_rotvec() * f)).as_quat(); out.append(q * (1, -1, -1, 1) if of != s else q)
        return out
    def stance(self, s):
        n = E.SIDE[s][0]; W = self.A.W0; return [Rotation.from_matrix(W[a][:3, :3].T @ W[b][:3, :3]).as_quat() for a, b in zip(('Spine2', n + 'Shoulder', n + 'Arm', n + 'ForeArm'), (n + 'Shoulder', n + 'Arm', n + 'ForeArm', n + 'Hand'))]
    def penalty(self, W, H, s, slack=12):
        """肘向離最像的原生姿勢太遠、上臂扭過頭、肩轉過頭 → 誤差（弧度）"""
        n, k = E.SIDE[s]; S, e, w = W[n + 'Arm'][:3, 3], H[s + 'e'], H[s][:3, 3]; u, f = e - S, w - e; l1, l2 = np.linalg.norm(u), np.linalg.norm(f); u, f = u / l1, f / l2; h = np.cross(u, f); sb = np.linalg.norm(h)
        if sb < .3: return np.zeros(4)
        h /= sb; M = self.rest[n + 'Arm'].T @ W[n + 'Shoulder'][:3, :3].T @ basis(u, h, self.axis[k]); tr = M[0, 0] + M[1, 1] + M[2, 2]; tw = np.degrees(2 * np.arctan2(M[0, 2] - M[2, 0], 1 + tr)); tw = ((tw + 180) % 360 - 180) * k; turn = np.degrees(np.arccos(np.clip((tr - 1) / 2, -1, 1))); R = self.range[s]
        hand = w - S; d = nz(hand); el = nz((e - S) - d * ((e - S) @ d)); T = W['Spine2'][:3, :3]; m = np.array((k, 1, 1)); p = (T.T @ hand) * m / (l1 + l2); el = (T.T @ el) * m; gap = np.linalg.norm(self.at - p, axis=1); near = gap < .16; off = 0
        if near.any(): off = max(0, np.degrees(np.arccos(np.clip((self.dir[near] @ el).max(), -1, 1))) - self.elbow * .55)
        fade = min(1, (sb - .3) / .2); return np.radians(np.array((off, max(0, tw - R['上臂扭']['high'] + slack), max(0, R['上臂扭']['low'] + slack - tw), max(0, turn - R['肩轉']['high'] + slack)))) * fade


def unread(W, s, sex):
    n, k = E.SIDE[s]; return read(W[n + 'Arm'], W[n + 'ForeArm'], W[n + 'Hand'], k, sex, yaw(W['Spine2']))


def settle_arms(A, Ws, goals, Q, sigma=.9, keep=.10, lim=None):
    """整段兩臂在時間上抹平（用四元數，角度繞圈也沒關係），再各走幾步把握點貼回去"""
    out = [{}] * len(Q); arms = ('Shoulder', 'Arm', 'ForeArm', 'Hand'); F = [E.put(W, q, A.sex) for W, q in zip(Ws, Q)]; M = {}
    for s in 'LR':
        n = E.SIDE[s][0]
        for a, b in zip(arms, arms[1:]): M[n + b] = smooth_quats([Rotation.from_matrix(w[n + a][:3, :3].T @ w[n + b][:3, :3]).as_quat() for w in F], sigma)
    for i, W in enumerate(Ws):
        w = dict(W); q0 = {}
        for s in 'LR':
            n = E.SIDE[s][0]
            for a, b in zip(arms, arms[1:]): off = np.linalg.inv(W[n + a]) @ W[n + b]; w[n + b] = w[n + a] @ E.mat(Rotation.from_quat(M[n + b][i]).as_matrix(), off[:3, 3])
            q0[s] = unread(w, s, A.sex)
        out[i] = E.solve(W, A.sex, q0, 'LR', goals[i], keep=keep, limit={**FREE, 'φ': (-181, 181), 'a': (-181, 181), 'r': (-181, 181), 'p': (-108, 108), **(lim or {})}, rounds=12)[0]
    return out


def calm_elbows(A, Ws, goals, Q, sigma=1.8, passes=3, pull=5., keep=.03, slow=None, cap=None, firm=None, lim=None):
    """手握的位置照舊，手肘沿一條平順的線走：逐格求解時手肘會在兩三個差不多好的位置之間跳，單格一抖就看得出來。
    slow＝[每格 0～1]：值越大那幾格抹得越寬，把手肘的瞬間高速分攤到前後格。
    cap＝{左右: 肘尖每格最多走手臂長的幾成}：原生量到的上限，超過的位移推給前後格。firm＝[每格 0～1]：越大越聽手肘這條線的"""
    lim = {**FREE, 'φ': (-181, 181), 'a': (-181, 181), 'r': (-181, 181), 'p': (-108, 108), **(lim or {})}
    for _ in range(passes):
        F = [E.put(W, q, A.sex) for W, q in zip(Ws, Q)]; way = {}
        for s in 'LR':
            n = E.SIDE[s][0]; way[s] = gaussian_filter1d(np.array([w['Spine2'][:3, :3].T @ (w[n + 'ForeArm'][:3, 3] - w['Spine2'][:3, 3]) for w in F]), sigma, axis=0, mode='nearest')
            if slow is not None: k = np.array(slow)[:, None]; way[s] = way[s] * (1 - k) + gaussian_filter1d(way[s], 2.6, axis=0, mode='nearest') * k
            if cap:
                root = np.array([w['Spine2'][:3, :3].T @ (w[n + 'Arm'][:3, 3] - w['Spine2'][:3, 3]) for w in F]); top = cap[s] * (np.linalg.norm(F[0][n + 'ForeArm'][:3, 3] - F[0][n + 'Arm'][:3, 3]) + np.linalg.norm(F[0][n + 'Hand'][:3, 3] - F[0][n + 'ForeArm'][:3, 3])); p = way[s] - root
                for _ in range(300):
                    d = np.diff(p, axis=0); v = np.linalg.norm(d, axis=1); over_ = np.maximum(0, v - top) / np.maximum(v, 1e-9)
                    if over_.max() < 1e-3: break
                    m = d * over_[:, None] * .5; p[:-1] += m; p[1:] -= m
                way[s] = p + root
        out = []
        for i, (W, q) in enumerate(zip(Ws, Q)):
            at = {s: W['Spine2'][:3, 3] + W['Spine2'][:3, :3] @ way[s][i] for s in 'LR'}; g = goals[i]
            out.append(E.solve(W, A.sex, q, 'LR', lambda H: np.concatenate((g(H), *[(H[s + 'e'] - at[s]) * (pull if firm is None else pull + 12 * firm[i]) for s in 'LR'])), keep=keep, limit=lim, rounds=14)[0])
        Q = out
    return Q


def local(A, W):
    """世界矩陣 → 片段的局部旋轉與骨盆位置"""
    q = {}
    for b in A.bones:
        p = A.parent[b]; R = W[b][:3, :3] if p not in W else W[p][:3, :3].T @ W[b][:3, :3]
        if b == 'Hips': P = A.hipParent; U = ras.unit(P); R = U[:3, :3].T @ W[b][:3, :3]; hip = np.linalg.inv(P) @ np.append(W[b][:3, 3], 1)
        q[b] = Rotation.from_matrix(R).as_quat()
    return q, hip[:3]


def world(A, q, hip):
    """局部 → 世界（匯出後再算回來檢查，和遊戲看到的一樣）"""
    W = {}; off = {b: (np.linalg.inv(A.W0[A.parent[b]]) @ A.W0[b])[:3, 3] for b in A.bones if A.parent[b] in A.W0}
    for b in A.bones:
        R = Rotation.from_quat(q[b]).as_matrix()
        if b == 'Hips': P = A.hipParent; W[b] = E.mat(ras.unit(P)[:3, :3] @ R, (P @ np.append(hip, 1))[:3])
        else: P = W[A.parent[b]]; W[b] = P @ E.mat(R, off[b])
    return W


def smooth_quats(Q, sigma):
    """同一根骨頭在時間上抹平（先對齊正負號）"""
    Q = np.array(Q)
    for i in range(1, len(Q)):
        if Q[i] @ Q[i - 1] < 0: Q[i] = -Q[i]
    if sigma: Q = gaussian_filter1d(Q, sigma, axis=0, mode='nearest')
    return Q / np.linalg.norm(Q, axis=1, keepdims=True)


# ---------- 出圖 ----------
def picture(A, W, view='右前', close=(1, 1), size=(300, 330), text='', extra=(), **kw):
    W = {k: v for k, v in W.items() if not k.startswith('_')}; m = A.model; V = m.build(m.fist(W, close), A.gear(W), extra); im = ras.shot(V, view, *size, **kw); return ras.label(im, text) if text else im


# ---------- 檢查 ----------
def capsules(A, W, pad=0):
    B = E.Body(W, pad); return B


def report(A, F, dt):
    """每格轉角（度／1/60 秒）、腳底滑動、武器離身體"""
    out = {}
    for b in ('RightHand', 'LeftHand', 'RightForeArm', 'LeftForeArm', 'RightArm', 'LeftArm', 'Spine2', 'Head', 'Hips'):
        a = [np.degrees(np.arccos(np.clip((np.trace(x[b][:3, :3].T @ y[b][:3, :3]) - 1) / 2, -1, 1))) * (1 / 60) / dt for x, y in zip(F, F[1:])]; out[b] = (round(max(a), 1), round((int(np.argmax(a)) + 1) * dt, 3))
    return out


class Clip:
    """原生片段（two_hand_clips.json，由 hdump 轉成男女各一份的逐格局部四元數）：每 1/60 秒一格"""
    CORE = ('Spine', 'Spine1', 'Spine2', 'Neck', 'Head')
    def __init__(self, A, path, name): self.F = json.loads(Path(path).read_text())[name]; self.A = A; self.P = ras.unit(A.hipParent)[:3, :3]; self.rest = {b: Rotation.from_matrix(A.W0[A.parent[b]][:3, :3].T @ A.W0[b][:3, :3]) for b in A.bones if A.parent[b] in A.W0}
    def rot(self, b, u): x = np.clip(u * 60, 0, len(self.F) - 1.001); i = int(x); p, q = [Rotation.from_quat(self.F[j][b]) for j in (i, i + 1)]; return p * Rotation.from_rotvec((p.inv() * q).as_rotvec() * (x - i))
    @staticmethod
    def mix(a, b, k): return a * Rotation.from_rotvec((a.inv() * b).as_rotvec() * k)
    def torso(self, u, k, turn):
        """回傳給 body 用的函式：骨盆與脊椎照片段 u 秒，k＝蓋過站姿幾成，turn＝整個人再往左轉幾度（片段是右腳在前，我們是左腳在前）"""
        def go(A, W, yaw_, fwd, side):
            hips = self.mix(Rotation.from_matrix(A.W0['Hips'][:3, :3]), Rotation.from_matrix(E.ry(turn) @ self.P) * self.rot('Hips', u), k); at = W['Hips'][:3, 3]; old = dict(W); W['Hips'] = E.mat(E.ry(yaw_) @ E.tip(fwd) @ E.rz(side) @ hips.as_matrix(), at)
            for b in A.bones:
                if b == 'Hips' or b not in E.under(A, W, 'Hips'): continue
                p = A.parent[b]; off = np.linalg.inv(A.W0[p]) @ A.W0[b]
                W[b] = W[p] @ (E.mat(self.mix(self.rest[b], self.rot(b, u), k).as_matrix(), off[:3, 3]) if b in self.CORE else off)
        return go
    def arm(self, s, u, k):
        n = E.SIDE[s][0]; return [self.mix(self.rest[n + b], self.rot(n + b, u), k) for b in ('Shoulder', 'Arm', 'ForeArm', 'Hand')]


class Depth:
    """武器表面的點陷進身體多深（公尺）。身體＝蒙皮網格加頭髮，兩手與手腕不算（握柄本來就貼著）"""
    def __init__(self, A):
        from scipy.spatial import cKDTree
        self.tree = cKDTree; self.A = A; m = A.model; self.rigid = {}
        for p, c, t, par, loc, name in m.rigid:
            if par.startswith('trial-'): v = p @ loc[:3, :3].T + loc[:3, 3]; self.rigid[par] = v[(v[:, 2] > .1) | (v[:, 2] < -.2 if 'sword' in par else v[:, 2] > 9)][::3]
        self.keep = []
        for p, c, t, si, sw, B, inv in m.skin: names = np.array(B)[si[np.arange(len(si)), sw.argmax(1)]]; self.keep.append(np.array([not (n.endswith('Hand') or 'Hand' in n) for n in names])); self.part = names
    def __call__(self, W):
        A = self.A; W = {k: v for k, v in W.items() if not k.startswith('_')}; m = A.model; P, NN, L = [], [], []
        for (p, c, t, si, sw, B, inv), keep in zip(m.skin, self.keep):
            M = np.array([ras.unit(W[b]) @ i for b, i in zip(B, inv)]); q = np.einsum('vkij,vj->vki', M[si][:, :, :3, :3], p) + M[si][:, :, :3, 3]; q = (q * sw[..., None]).sum(1) / np.maximum(1e-6, sw.sum(1))[:, None]; P.append((q, t, keep, self.part))
        for p, c, t, par, loc, name in m.rigid:
            if not par.startswith('trial-'): w = ras.unit(W[ras.N(par)]) @ loc; P.append((p @ w[:3, :3].T + w[:3, 3], t, np.ones(len(p), bool), np.array(['Head'] * len(p))))
        out = {}
        for q, t, keep, part in P:
            n = np.zeros_like(q); fn = np.cross(q[t[:, 1]] - q[t[:, 0]], q[t[:, 2]] - q[t[:, 0]]); [np.add.at(n, t[:, j], fn) for j in range(3)]; n /= np.maximum(1e-12, np.linalg.norm(n, axis=1))[:, None]; tree = self.tree(q[keep]); nk = n[keep]; pk = part[keep]; qk = q[keep]
            for g, v in self.rigid.items():
                M = A.gear(W)[g]; x = v @ M[:3, :3].T + M[:3, 3]; d, i = tree.query(x, distance_upper_bound=.06); ok = np.isfinite(d); s = ((x[ok] - qk[i[ok]]) * nk[i[ok]]).sum(1)
                bad = s < -.004
                if bad.any(): j = np.argmin(s); out[g] = max(out.get(g, (0, '')), (float(-s[j]), str(pk[i[ok][j]])))
        return out


def facing(A):
    """站姿時臉朝哪：（往左幾度、往上幾度、側傾）"""
    y, x, z = Rotation.from_matrix(A.W0['Head'][:3, :3]).as_euler('YXZ', degrees=True); return np.array((y, -x, z))


CLIPS = {'GS_CRAG': ('gs', 1.15), 'TW_CROSS': ('tw', .72), 'GS_SWEEP': ('gs', .95), 'TW_FLOW': ('tw', .62)}      # 片段名 → 武器、長度（含收回站姿）


def export(src, out, *names):
    """把 skill_gs.py、skill_tw.py、skill_sw.py 解好的整身姿勢（src 裡的 .npy）寫成 map/c/skill020.json：每 1/60 秒一格的局部旋轉（萬分之一）與骨盆位置。
    骨盆存成「比戰鬥站姿的骨盆多多少公尺」，遊戲裡再依身體換算。後面寫了片段名就只換那幾段，其他原封不動"""
    parts = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head'] + [s + b for s in ('Left', 'Right') for b in ('Shoulder', 'Arm', 'ForeArm', 'Hand', 'UpLeg', 'Leg', 'Foot')]
    data = json.loads(Path(out).read_text()) if names else {'fps': FPS, 'parts': parts, 'clips': {}}; assert data['parts'] == parts
    for sex in 'mf':
        for name in names or CLIPS:
            kind, dur = CLIPS[name]
            A = Actor(src, kind, sex); F = [dict(zip(A.bones, W.astype(float))) for W in np.load(f'{src}/{name}_{sex}.npy')]; assert len(F) == round(dur * FPS) + 1, name
            rows = [local(A, W) for W in F]; q = {b: smooth_quats([r[0][b] for r in rows], 0) for b in parts}; hips = np.array([W['Hips'][:3, 3] for W in F])
            data['clips'].setdefault(name, {})[sex] = {'dur': dur, 'hips': (hips * 1e4).round().astype(int).ravel().tolist(), 'rot': [(q[b] * 1e4).round().astype(int).ravel().tolist() for b in parts]}
            if name == "GS_SWEEP" and sex == "f":
                from sweep_clearance import clear_sweep
                clear_sweep(parts, data["clips"][name][sex])
            D = Depth(A); deep = [(i, v) for i, W in enumerate(F) for v in D(W).values()]; worst = max(deep, key=lambda x: x[1][0], default=(0, (0, '無'))); print(name, sex, len(F), '格　最深', round(worst[1][0] * 1000), 'mm', worst[1][1], '第', worst[0], '格，共', len({i for i, _ in deep}), '格', flush=True)
    Path(out).write_text(json.dumps(data, separators=(',', ':')))


if __name__ == '__main__': export(*sys.argv[1:])
