"""重擺武器姿勢的引擎（在 Blender 的 Python 執行）。
身體沿用遊戲每一個動作片段；手臂讀成人體關節角度，由 plan_<武器>.py 決定怎麼改；引擎負責擺回骨架、求雙手握柄、
檢查關節角度與穿插、匯出成遊戲的資料格式。用法見 README.md。"""
import importlib, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from rig import *
from arm import *
from mathutils import Quaternion
from mathutils.bvhtree import BVHTree
SIDE = {'L': ('Left', 1), 'R': ('Right', -1)}
LOOP = {'Idle', 'Sword_Idle', 'MH_WALK', 'MH_RUN', 'Walking_Backwards', 'Running_Strafe_Left', 'Running_Strafe_Right', 'Sword_Block'}
PALM = np.array((.046, .084, -.017))      # 掌心握點（左手；右手 X 變號）


def mix(A, B, f):
    out = {}
    for k in A:
        a, b = A[k], B[k]; q = Matrix(a[:3, :3].tolist()).to_quaternion().slerp(Matrix(b[:3, :3].tolist()).to_quaternion(), float(f))
        m = np.eye(4); m[:3, :3] = np.array(q.to_matrix()); m[:3, 3] = a[:3, 3] * (1 - f) + b[:3, 3] * f; out[k] = m
    return out


def rx(deg): a = R(deg); return np.array(((1, 0, 0), (0, np.cos(a), -np.sin(a)), (0, np.sin(a), np.cos(a))))
def rz(deg): a = R(deg); return np.array(((np.cos(a), -np.sin(a), 0), (np.sin(a), np.cos(a), 0), (0, 0, 1)))      # 繞劍軸轉，決定刀刃朝哪
def mat(rot, pos): m = np.eye(4); m[:3, :3] = rot; m[:3, 3] = pos; return m


class Clips:
    """遊戲的動作。優先用實際遊玩錄到的（tape：站走跑與三連擊；moves：重擊、劍技、格擋、翻滾…），因為遊戲會在原片段上再加瞄準與傾身；
    沒打到的才用單獨播放的片段（clips）。"""
    def __init__(self, src, sex, tape):
        d = load(f'{src}/clips{sex}.json.gz'); self.sex, self.names, self.parent = sex, d['names'], d['parent']; self.raw = d['clips']; self.memo = {}; self.runs = {}; self.note = {}
        for f in tape['frames']: f['n'] = f['cur']; f['tag'] = f['s']
        ex = Path(f'{src}/moves{sex}.json.gz')
        for D in [tape] + ([load(str(ex))] if ex.exists() else []):
            names, last = D['names'], None
            for f in D['frames']:
                if f['n'] == '__split' or 0 < f['p'] < 1: last = None; continue
                u = f['t'] / f['dur']; key = (f['n'], f['p'] == 1)
                if not last or last[0] != key or last[2] != f['tag'] or u < last[1][-1][0] - 1e-6: last = (key, [], f['tag']); self.runs.setdefault(key, []).append(last)
                last[1].append((u, f['base'], names))
    def real(self, n): return self.raw[n].get('same', n)
    def dur(self, n): return self.raw[self.real(n)]['dur']
    def run(self, n, up):
        """涵蓋最完整的一次實際播放。頭尾缺太多就不用"""
        L = [r for k in {n, self.real(n)} | {a for a in self.raw if self.real(a) == self.real(n)} for r in self.runs.get((k, up), [])]
        L = [r for r in L if len(r[1]) > 6 and r[1][0][0] < .12]
        return max(L, key=lambda r: r[1][-1][0]) if L else None
    def cyc(self, n, up):
        """循環動作：同一段錄影裡的幾圈併成一圈，依時間排好"""
        L = [r for k in {n, self.real(n)} | {a for a in self.raw if self.real(a) == self.real(n)} for r in self.runs.get((k, up), [])]; by = {}
        for r in L: by.setdefault(r[2], []).extend(r[1])
        for tag, l in sorted(by.items(), key=lambda x: -len(x[1])):
            l = sorted(l, key=lambda x: x[0]); keep = [l[0]]
            for x in l[1:]:
                if x[0] - keep[-1][0] > .012: keep.append(x)
            if len(keep) > 12 and keep[0][0] < .12 and keep[-1][0] > .88 and max(b[0] - a[0] for a, b in zip(keep, keep[1:])) < .12: return (n, keep, tag)
    def frames(self, n, count, up=True, loop=False):
        k = (n, up)
        if k not in self.memo:
            r = self.cyc(n, up) if loop else self.run(n, up); W = lambda row, names: {b: unit(M4(m)) for b, m in zip(names, row)}
            if r and r[1][-1][0] > (.9 if loop else .55): u, F = [x[0] for x in r[1]], [W(x[1], x[2]) for x in r[1]]; self.note[n] = f'實錄 {r[2]} {u[0]:.2f}～{u[-1]:.2f}'
            else: F = [W(f, self.names) for f in self.raw[self.real(n)]['frames']]; u = [i / (len(F) - 1) for i in range(len(F))]; self.note[n] = '單播片段'
            if loop: u, F = [u[-1] - 1] + u + [u[0] + 1], [F[-1]] + F + [F[0]]
            self.memo[k] = u, F
        u, F = self.memo[k]; out = []
        for i in range(count + 1):
            if loop and i == count: out.append(out[0]); break
            x = i / count; j = int(np.clip(np.searchsorted(u, x) - 1, 0, len(u) - 2)); out.append(mix(F[j], F[j + 1], np.clip((x - u[j]) / max(1e-6, u[j + 1] - u[j]), 0, 1)))
        return out


def angles(W, sex): T = yaw(W['Spine2']); return {s: read(W[n + 'Arm'], W[n + 'ForeArm'], W[n + 'Hand'], k, sex, T) for s, (n, k) in SIDE.items()}


def limb(W, q, s, sex):
    """只算一條手臂：回傳上臂、前臂、手掌的矩陣"""
    n, k = SIDE[s]; l1, l2 = [float(np.linalg.norm(W[n + b][:3, 3] - W[n + a][:3, 3])) for a, b in (('Arm', 'ForeArm'), ('ForeArm', 'Hand'))]
    return build(q, k, sex, W[n + 'Arm'][:3, 3], yaw(W['Spine2']), l1, l2)


def wrists(W, s):
    """arm.build 的批次版：一次算很多組角度，只回傳手掌矩陣與手肘位置。求解時用，快十倍左右"""
    n, k = SIDE[s]; l1, l2 = [float(np.linalg.norm(W[n + b][:3, 3] - W[n + a][:3, 3])) for a, b in (('Arm', 'ForeArm'), ('ForeArm', 'Hand'))]; T = yaw(W['Spine2']).T; sho = W[n + 'Arm'][:3, 3]
    def cross(a, b): return np.stack((a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]))
    def run(X):
        r = np.radians(X).T; (cf, ca, cr, cb, cp, cd, ce), (sf, sa, sr, sb, sp, sd, se) = np.cos(r), np.sin(r)
        u = np.stack((k * sa * cf, -ca * cf, sf)); c = np.stack((-k * sa * sf, ca * sf, cf)); c = c * cr + cross(u, c) * k * sr; h = cross(u, c)
        fo = u * cb + c * sb; t = (c * cb - u * sb) * cp + h * k * sp; y = fo * cd - t * sd; th = t * cd + fo * sd; palm_ = -k * cross(th, y); y2 = y * ce + palm_ * se
        el = sho + (u.T * l1) @ T; H = np.zeros((X.shape[0], 4, 4)); H[:, 3, 3] = 1; H[:, :3, 0] = cross(y2, th).T @ T; H[:, :3, 1] = y2.T @ T; H[:, :3, 2] = th.T @ T; H[:, :3, 3] = el + (fo.T * l2) @ T; return H, el
    return run


def put(W, q, sex):
    W = dict(W)
    for s, (n, k) in SIDE.items():
        old = W[n + 'Hand']; A = limb(W, q[s], s, sex)
        for x, m in zip(('Arm', 'ForeArm', 'Hand'), A): W[n + x] = m
        mv = W[n + 'Hand'] @ np.linalg.inv(old)
        for b in W:
            if b.startswith(n + 'Hand') and b != n + 'Hand': W[b] = mv @ W[b]
    return W


def palm(H, s): return H[:3, 3] + H[:3, :3] @ (PALM * (SIDE[s][1], 1, 1))


def solve(W, sex, q0, sides, goal, keep=.012, tight=None, rounds=40, limit=None):
    """找出最接近 q0、又滿足 goal 的關節角度。goal({側: 手掌矩陣, 側+'e': 手肘位置}) 回傳誤差陣列（公尺或弧度，已乘權重）。
    關節角度永遠夾在人體範圍內；keep 越大越不想離開 q0"""
    lim = {**LIMIT, **(limit or {})}; lo = np.array([lim[k][0] for _ in sides for k in KEYS], float); hi = np.array([lim[k][1] for _ in sides for k in KEYS], float)
    x0 = np.array([q0[s][k] for s in sides for k in KEYS], float); x = np.clip(x0, lo, hi); w = np.array([(tight or {}).get(k, 1) for _ in sides for k in KEYS]) * keep
    n = len(sides); arms = [wrists(W, s) for s in sides]; step = np.vstack((np.zeros(7), np.eye(7) * .25))
    def total(P, x):
        H = {}
        for s, p in zip(sides, P): H[s], H[s + 'e'] = p
        return np.concatenate((np.atleast_1d(goal(H)), R(x - x0) * w))
    def res(x): return total([[v[0] for v in arms[i](x[None, 7 * i:7 * i + 7])] for i in range(n)], x)
    lam = 1e-3; r = res(x); c = r @ r
    for _ in range(rounds):
        J = np.empty((len(r), len(x))); B = [arms[i](x[7 * i:7 * i + 7] + step) for i in range(n)]; P = [(H[0], e[0]) for H, e in B]
        for j in range(len(x)): y = x.copy(); y[j] += .25; Q = list(P); i, m = divmod(j, 7); Q[i] = B[i][0][m + 1], B[i][1][m + 1]; J[:, j] = (total(Q, y) - r) / .25      # 一次只動一條手臂
        g = J.T @ r; H = J.T @ J
        for _ in range(6):
            y = np.clip(x - np.linalg.solve(H + lam * np.diag(np.diag(H) + 1e-9), g), lo, hi); ry = res(y); cy = ry @ ry
            if cy < c: break
            lam *= 6
        else: break
        done = c - cy < 1e-9; x, r, c, lam = y, ry, cy, lam / 4
        if done: break
    out = {s: dict(q0[s]) for s in q0}
    for i, s in enumerate(sides): out[s] = dict(zip(KEYS, (float(v) for v in x[7 * i:7 * i + 7])))
    return out, float(np.sqrt(c))


def aim(H, d): return H[:3, 2] - d     # 拇指方向（武器長軸）與目標方向的差；差越大誤差越大，不會卡在反方向


class Body:
    """簡化的身體：軀幹、頭、兩腿的膠囊。求解時讓武器離開它；真正的穿插另用三角面檢查"""
    def __init__(self, W, pad=0):
        P = lambda n: W[n][:3, 3]; up = W['Head'][:3, 1]; self.c = [(P('Hips'), P('Spine1'), .135 + pad), (P('Spine1'), P('Neck'), .13 + pad), (P('Head') + up * .1, P('Head') + up * .2, .225 + pad)]
        for s in ('Left', 'Right'): self.c += [(P(s + 'UpLeg'), P(s + 'Leg'), .085 + pad), (P(s + 'Leg'), P(s + 'Foot'), .075 + pad)]
    def add_arm(self, W, s, r=.05):
        n = SIDE[s][0]; P = lambda b: W[n + b][:3, 3]; self.c += [(P('Arm'), P('ForeArm'), r), (P('ForeArm'), P('Hand') + W[n + 'Hand'][:3, 1] * .1, r)]; return self
    def push(self, pts):
        """每個點陷進身體多深（公尺）"""
        if getattr(self, 'n', 0) != len(self.c):
            self.n = len(self.c); self.a = np.array([c[0] for c in self.c]); self.ab = np.array([c[1] for c in self.c]) - self.a; self.r = np.array([c[2] for c in self.c]); self.l = (self.ab ** 2).sum(1)
        v = pts[:, None] - self.a; t = np.clip((v * self.ab).sum(2) / self.l, 0, 1)[..., None]; return np.maximum(0, self.r - np.sqrt(((v - self.ab * t) ** 2).sum(2))).max(1)


def best(W, sex, starts, sides, goal, last=None, stick=.02, **kw):
    """從幾個起點各求一次，取誤差最小、又離上一格不遠的那個"""
    res = []
    for q0 in starts:
        q, e = solve(W, sex, q0, sides, goal, **kw); far = 0 if last is None else np.linalg.norm([R((q[s][k] - last[s][k] + 180) % 360 - 180) for s in sides for k in KEYS]); res.append((e * e + (stick * far) ** 2, q, e))
    r = min(res, key=lambda r: r[0]); return r[1], r[2]


class Pose:
    """一格結果：骨架、武器（name → (握在哪隻手或 None＝掛在背上, 4×4 角色座標)）、手指握緊程度、關節角度"""
    def __init__(self, W, q, gear, close): self.W, self.q, self.gear, self.close = W, q, gear, close


class Kit:
    def __init__(self, src, kind, sex):
        self.kind, self.sex, self.src = kind, sex, src; self.d = load(f'{src}/{kind}{sex}.json.gz'); self.clips = Clips(src, sex, self.d); self.plan = importlib.import_module('plan_' + kind)
        f = self.d['frames'][0]; S = np.linalg.inv(unit(M4(f['now'][self.d['names'].index('Spine2')])))
        self.stow = {k: S @ unit(M4(v)) for k, v in f['gear'].items()}          # 收起時武器相對胸骨的位置
        for k, v in getattr(self.plan, 'STOW', {}).items(): self.stow[k] = mat(np.eye(3), v) @ self.stow[k]      # 收起位置的微調（胸骨座標，公尺）
        for k, a in getattr(self.plan, 'ROLL', {}).items(): self.stow[k] = self.stow[k] @ mat(rz(a), np.zeros(3))      # 收起時刀面繞長軸轉幾度
        self.poses = {}
    def hang(self, W, name): return W['Spine2'] @ self.stow[name]
    def held(self, W, s, tilt=0, slide=0, turn=None):
        """握在 s 手的武器矩陣。tilt＝刀柄往指尖方向斜握幾度；slide＝沿長軸挪動；turn＝額外旋轉"""
        r = rx(-tilt); r = r if turn is None else r @ turn; m = mat(r, PALM * (SIDE[s][1], 1, 1)); m[:3, 3] += m[:3, 2] * slide; return W[SIDE[s][0] + 'Hand'] @ m
    def roll(self, w, s, name):
        """收起的武器相對這隻手，刀面轉了幾度。握住那一刻用它，抽出途中再轉到揮砍的方向，刀才不會在手裡瞬間翻面"""
        l = np.linalg.inv(w[SIDE[s][0] + 'Hand']) @ self.hang(w, name); return float(D(np.arctan2(l[1, 0], l[0, 0])))
    def make(self, only=None):
        for key, spec in self.plan.STATES.items():
            if only and key not in only: continue
            F = self.clips.frames(spec['clip'], spec['n'], not key.startswith('dn:') and key != 'draw', spec['clip'] in LOOP); base = [angles(W, self.sex) for W in F]
            self.poses[key] = self.plan.pose(self, key, spec, F, base)
        return self


# ---------- 檢查 ----------
class Check:
    def __init__(self, rig):
        self.rig = rig; o = next(o for o in rig.objs if o.name.startswith('Mesh_0')); self.body = o; names = {g.index: g.name for g in o.vertex_groups}; tag = []
        for v in o.data.vertices:
            n = names[max(v.groups, key=lambda g: g.weight).group]; s = 'L' if n.startswith('Left') else 'R'
            tag.append('hand' + s if 'Hand' in n else 'arm' + s if n.endswith('Arm') else 'leg' if any(x in n for x in ('Leg', 'Foot', 'Toe')) else 'trunk')
        self.tri = {}
        for p in o.data.polygons:
            t = [tag[i] for i in p.vertices]; self.tri.setdefault(max(set(t), key=t.count), []).append(tuple(p.vertices))
    def body_trees(self):
        bpy.context.view_layer.update(); m = self.body.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); a = np.empty(len(m.vertices) * 3); m.vertices.foreach_get('co', a); a = a.reshape(-1, 3)
        head = [self.world(o) for o in self.rig.parts.get('Head', []) or []]
        self.pts = a; T = {k: BVHTree.FromPolygons(a.tolist(), t) for k, t in self.tri.items()}
        if head: T['head'] = head[0]
        return T
    def world(self, part):
        o = part[0]; me = o.data; W = np.array(o.matrix_world); v = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', v)
        return BVHTree.FromPolygons((v.reshape(-1, 3) @ W[:3, :3].T + W[:3, 3]).tolist(), [tuple(p.vertices) for p in me.polygons])
    def hits(self):
        """回傳 {武器: {部位: 相交的三角面對數}}，只列有相交的"""
        T = self.body_trees(); out = {}
        for n, l in self.rig.parts.items():
            if not n.startswith('trial'): continue
            for part in l:
                t = self.world(part)
                for k, b in T.items():
                    c = len(t.overlap(b))
                    if c: out.setdefault(n, {}); out[n][k] = out[n].get(k, 0) + c
        return out


# 出招、翻滾、受擊：肩膀舉過頭時三個角度會互換，不能分開比，只查手肘與手腕。原動作的手腕最多到尺偏 45，留一點餘裕
FREE = {k: (-181, 181) for k in ('φ', 'a', 'r', 'p')} | {'d': (-30, 48)}
def bound(clip): return None if clip in LOOP - {'Sword_Block', 'MH_RUN'} else FREE      # 跑步的肩膀照原動作


def over(q, limit=None):
    l = {**LIMIT, **(limit or {})}; return [f'{s}{k}{q[s][k]:.0f}' for s in q for k in KEYS if not l[k][0] - .6 <= q[s][k] <= l[k][1] + .6]


def arc(a, b, f):
    """兩個方向之間沿大圓轉過去"""
    a, b = nz(a), nz(b); t = np.arccos(np.clip(a @ b, -1, 1)); return a if t < 1e-4 else nz((np.sin((1 - f) * t) * a + np.sin(f * t) * b) / np.sin(t))
def dodge(kit, W, q, s, reach, other=True, prev=None, free=None):
    """s 手的武器（從掌心沿長軸到 reach 公尺）會碰到身體或另一隻手臂時，手稍微讓開；沒碰到就原樣回傳"""
    w = put(W, q, kit.sex); B = Body(w, -.015); o = 'R' if s == 'L' else 'L'
    if other: B.add_arm(w, o)
    along = np.linspace(.03, 1, 10)[:, None] * reach; H0 = w[SIDE[s][0] + 'Hand']; p0, d0 = palm(H0, s), H0[:3, 2]
    fore = lambda H: np.linspace(H[s + 'e'], palm(H[s], s), 5)[1:]
    if B.push(p0 + d0 * along).max() < .004: return q
    goal = lambda H: np.concatenate(((palm(H[s], s) - p0) * 1.2, (H[s][:3, 2] - d0) * .25, B.push(palm(H[s], s) + H[s][:3, 2] * along) * 7, B.push(fore(H)) * 3))
    r, e = solve(W, kit.sex, {s: q[s]}, s, goal, keep=.05, limit=free or {'φ': (-90, 175), 'a': (-90, 175), 'r': (-100, 110), 'p': (-120, 95)}); return {**q, s: r[s]}


def turn(W, q, s, sex):
    """關節角度 → 三節骨頭的局部旋轉。混合與抹平在這裡做；直接混角度，肩膀舉過頭時會繞錯邊"""
    n = SIDE[s][0]; A, F, H = limb(W, q, s, sex); un = lambda a, b: Matrix((np.linalg.inv(a) @ b)[:3, :3].tolist()).to_quaternion(); return [un(W[n + 'Shoulder'], A), un(A, F), un(F, H)]


def unturn(W, Q, s, sex):
    n, k = SIDE[s]; P = W[n + 'Shoulder']; M = []
    for x, r in zip(('Arm', 'ForeArm', 'Hand'), Q):
        up = {'Arm': 'Shoulder', 'ForeArm': 'Arm', 'Hand': 'ForeArm'}[x]; off = np.linalg.inv(W[n + up]) @ W[n + x]; P = P @ mat(np.array(r.to_matrix()), off[:3, 3]); M.append(P)
    return read(*M, k, sex, yaw(W['Spine2']))


def blendarm(W, a, b, f, s, sex): return unturn(W, [x.slerp(y, float(f)) for x, y in zip(turn(W, a, s, sex), turn(W, b, s, sex))], s, sex)


def smooth(L, s, sex, times=2):
    """L＝[(骨架, 角度組, …)…]：同一隻手在時間上抹平（頭尾不動），讓位時才不會一格一格跳"""
    Q = [turn(l[0], l[1][s], s, sex) for l in L]
    for _ in range(times): Q = [Q[0]] + [[b.slerp(a.slerp(c, .5), .5) for a, b, c in zip(Q[i - 1], Q[i], Q[i + 1])] for i in range(1, len(Q) - 1)] + [Q[-1]]
    for l, q in zip(L, Q): l[1][s] = unturn(l[0], q, s, sex)


def touch(pts, a, b, r):
    """點離線段 a–b 不到 r 的深度"""
    ab = b - a; t = np.clip(((pts - a) @ ab) / max(1e-9, ab @ ab), 0, 1)[:, None]; return np.maximum(0, r - np.linalg.norm(pts - a - ab * t, axis=1))


def ease(x): x = float(np.clip(x, 0, 1)); return x * x * (3 - 2 * x)
def blendq(a, b, f): return {s: {k: a[s][k] + ((b[s][k] - a[s][k] + 180) % 360 - 180) * f for k in KEYS} for s in a}


def track(keys, u):
    """關鍵姿勢 [(時間, 角度組)] → u 時的角度組。每段都平滑起停"""
    for (t0, a), (t1, b) in zip(keys, keys[1:]):
        if u <= t1: return blendq(a, b, ease((u - t0) / (t1 - t0)))
    return keys[-1][1]
