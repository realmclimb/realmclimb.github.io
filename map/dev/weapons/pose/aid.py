"""劍盾、弓、法杖共用的小工具。engine.py 由另一條線維護，這裡只疊加、不改它。"""
from fast import *

V3 = lambda *a: np.array(a, float)
ZERO = dict(φ=0, a=8, r=0, b=20, p=-10, d=0, e=0)
FLIP = {'Dodge_Forward', 'MH_JUMP', 'MH_JUDGE', 'Death_A'}      # 身體會翻過頭的片段，不能只看轉身角，要跟著整個胸腔
SHO = {'φ': (-60, 175), 'a': (-45, 170), 'r': (-95, 110), 'p': (-95, 95), 'b': (3, 145)}      # 出招時肩膀與前臂的範圍。原動作有幾招前臂轉超過 150 度（像擰毛巾），這裡一律收回人做得到的範圍
HIT = {'MH_A1': .188, 'MH_A2': .26, 'MH_A3': .336, 'MH_HV': .657, 'MH_KICK': .39, 'MH_JUMP': .45, 'MH_SPIN': .35, 'MH_TURN': .2, 'MH_THRUST': .3, 'MH_JUDGE': .45, 'MH_REAP': .35,
       '1H_Melee_Attack_Slice_Diagonal': .175, '1H_Melee_Attack_Slice_Horizontal': .172, '1H_Melee_Attack_Chop': .235, '1H_Melee_Attack_Stab': .215, 'Unarmed_Melee_Attack_Kick': .42,
       'Throw': .5, 'Spellcast_Shoot': .38, 'Spellcast_Raise': .7, 'Cheer': .4}      # 命中時刻（片段秒數），與 combat.js 的 BLADE_AT、HCLIP 相同，只用來對齊姿勢
WRIST = {'d': (-20, 22), 'e': (-18, 18)}      # 手腕要直：製作人 12-23 00:31
_yaw = engine.yaw


def rigid(frames):
    """取樣格落在兩張影格中間時，engine 把關節位置直線內插，揮得快的幾格手臂會變短（最多短四成）。這裡照骨架重接一次，骨長不變"""
    def wrapped(self, *a, **k):
        F = frames(self, *a, **k); up = bones_up(self); W0 = F[0]; seen = {}
        arm = {b: np.linalg.norm(W0[b][:3, 3] - W0[up[b]][:3, 3]) for b in W0 if up.get(b) in W0}; order = sorted(arm, key=lambda b: depth(b, up)); out = []
        for W in F:
            if id(W) in seen: out.append(seen[id(W)]); continue
            X = {b: m.copy() for b, m in W.items()}
            for b in order:
                d = W[b][:3, 3] - W[up[b]][:3, 3]; l = np.linalg.norm(d); X[b][:3, 3] = X[up[b]][:3, 3] + (d * arm[b] / l if l > 1e-5 else d)
            seen[id(W)] = X; out.append(X)
        return out
    return wrapped
def bones_up(c):
    p = c.parent; pairs = p.items() if isinstance(p, dict) else zip(c.names, p); f = lambda x: N(c.names[x] if isinstance(x, int) else x); return {f(b): f(q) for b, q in pairs if q not in (None, '', -1) and f(b) != f(q)}
def depth(b, up): return 0 if b not in up else 1 + depth(up[b], up)
engine.Clips.frames = rigid(engine.Clips.frames)


class Frame:
    """with Frame(clip)：翻滾類片段改以胸腔為準量角度"""
    def __init__(self, clip): self.full = clip in FLIP
    def __enter__(self): engine.yaw = (lambda m: unit(m)[:3, :3].copy()) if self.full else _yaw; return engine.yaw
    def __exit__(self, *a): engine.yaw = _yaw


def around(y, z):
    """求旋轉矩陣：Z 軸＝z，Y 軸盡量朝 y"""
    z = nz(z); x = nz(np.cross(y, z)); return np.column_stack((x, np.cross(z, x), z))


def mean_of(base): return {s: {k: float(np.mean([b[s][k] for b in base[:-1]])) for k in KEYS} for s in 'LR'}
def carry(b, m, s, spec):
    """站走跑的手臂：每個角度給固定值，或 (中心, 倍率)＝跟著原動作擺動的幾成"""
    return {k: v[0] + v[1] * (b[s][k] - m[s][k]) if isinstance(v, tuple) else float(v) for k, v in spec.items()}
def bump(u, a, b, c, d): return ease((u - a) / max(1e-6, b - a)) * (1 - ease((u - c) / max(1e-6, d - c)))      # a～b 升、c～d 降
def near(q): return {k: (v + 180) % 360 - 180 for k, v in q.items()}


def body(W, pad=0):
    """Body 再加下巴"""
    B = Body(W, pad); up = W['Head'][:3, 1]; f = W['Head'][:3, 2]; c = W['Head'][:3, 3]; B.c.append((c + up * .03, c + up * .06 + f * .08, .13 + pad)); return B


def shift(S, dx=0, dy=0, dz=0, tx=0, tz=0):
    """背上的位置（胸骨座標）挪一點、斜一點：讓開頭髮與披肩"""
    S = S.copy(); S[:3, :3] = rz(tz)[:3, :3] @ rx(tx)[:3, :3] @ S[:3, :3]; S[:3, 3] += (dx, dy, dz); return S


def close_loop(L, n=4):
    """循環動作：最後幾格漸漸回到第一格，頭尾才接得起來"""
    L = [dict(q) for q in L]; d = {k: L[0][k] - L[-1][k] for k in L[0]}
    for j in range(n): i = len(L) - 1 - j; [L[i].__setitem__(k, L[i][k] + d[k] * ease(1 - j / n)) for k in d]
    return L


class Flesh:
    """真正的身體表面：從模型抽樣的點，跟著骨架走。膠囊只是大概形狀，這個才不會漏掉褲管、靴子、頭髮"""
    def __init__(self, kit, step=.028, cloak=False):
        self.set = {}; rng = np.random.default_rng(1)
        for m in kit.d['meshes'] + (kit.d['cloak'] if cloak else []):
            if m['name'] not in ('Mesh_0', 'mixamorigHead') and m not in kit.d['cloak']: continue
            p = np.array(m['pos'], float).reshape(-1, 3)
            if 'si' in m:
                b = M4(m['bind']); p = p @ b[:3, :3].T + b[:3, 3]; si = np.array(m['si']).reshape(-1, 4); sw = np.array(m['sw'], float).reshape(-1, 4); sw /= np.maximum(1e-9, sw.sum(1))[:, None]; B = [N(x) for x in m['bones']]; inv = np.array([np.linalg.inv(unit(np.linalg.inv(M4(i)))) for i in m['inv']]); top = [B[i] for i in si[np.arange(len(p)), sw.argmax(1)]]
                tag = np.array(['cloak' if m['name'] != 'Mesh_0' else 'hand' + n[0] if 'Hand' in n else 'arm' + n[0] if n.endswith('Arm') else 'leg' if any(x in n for x in ('Leg', 'Foot', 'Toe')) else 'trunk' for n in top])
            else: L = M4(m['local']); p = p @ L[:3, :3].T + L[:3, 3]; tag = np.array(['head'] * len(p)); si = None
            for t in sorted(set(tag)):      # 固定順序，每次求解結果才會一樣
                i = np.nonzero(tag == t)[0]; i = i[rng.permutation(len(i))]; keep = []; seen = set()
                for j in i:
                    c = tuple(np.floor(p[j] / (step * (1.4 if t == 'head' else 1))).astype(int))
                    if c not in seen: seen.add(c); keep.append(j)
                k = np.array(keep); self.set.setdefault(t, []).append((p[k], None if si is None else (si[k], sw[k], B, inv), m['parent'] if si is None else None))
    def at(self, W, *tags):
        out = []
        for t in tags:
            for p, skin, par in self.set.get(t, ()):
                if skin is None: m = unit(W[N(par)]); out.append(p @ m[:3, :3].T + m[:3, 3])
                else: si, sw, B, inv = skin; M = np.array([unit(W[b]) for b in B]) @ inv; q = np.einsum('vkij,vj->vki', M[si][:, :, :3, :3], p) + M[si][:, :, :3, 3]; out.append((q * sw[..., None]).sum(1))
            if t == 'leg': out += [core(W[s + a][:3, 3], W[s + b][:3, 3]) for s in ('Left', 'Right') for a, b in (('UpLeg', 'Leg'), ('Leg', 'Foot'))]
            if t == 'trunk': out += [core(W[x][:3, 3], W[y][:3, 3], r) for x, y in (('Hips', 'Spine1'), ('Spine1', 'Neck')) for r in (.05, .1)]
        return np.vstack(out) if out else np.zeros((0, 3))


def core(a, b, r=.055):
    """腿裡面也放點：只有表面的點時，武器整根陷進腿中間反而感覺不到"""
    d = nz(b - a); x = nz(np.cross(d, (0, 0, 1.) if abs(d[2]) < .9 else (0, 1., 0))); y = np.cross(d, x); c = np.linspace(a, b, 11)[1:]
    return np.vstack([c] + [c + r * (np.cos(t) * x + np.sin(t) * y) for t in np.arange(6) * np.pi / 3])


def close_to(pts, segs, H, r=.17):
    """只留離手上這些圓管不到 r 的點，求解才快"""
    keep = np.zeros(len(pts), bool)
    for s in segs:
        a, b = [H[:3, :3] @ np.array(x) + H[:3, 3] for x in (s[:3], s[3:6])]; ab = b - a; t = np.clip(((pts - a) @ ab) / max(1e-9, ab @ ab), 0, 1)[:, None]; keep |= np.linalg.norm(pts - a - ab * t, axis=1) < r + s[6]
    return pts[keep]


def way(keys, u):
    """位置路線 [(時間, 三維點)]：Catmull-Rom，頭尾停住"""
    t = [k[0] for k in keys]; P = [V3(*k[1]) for k in keys]; u = float(np.clip(u, t[0], t[-1])); i = min(len(t) - 2, max(0, int(np.searchsorted(t, u, 'right')) - 1)); h = t[i + 1] - t[i]; x = (u - t[i]) / h
    v = [np.zeros(3) if j in (0, len(t) - 1) else (P[j + 1] - P[j - 1]) / (t[j + 1] - t[j - 1]) for j in (i, i + 1)]
    return (2 * x ** 3 - 3 * x ** 2 + 1) * P[i] + (x ** 3 - 2 * x ** 2 + x) * h * v[0] + (3 * x ** 2 - 2 * x ** 3) * P[i + 1] + (x ** 3 - x ** 2) * h * v[1]


def settle(f, a, b, n=60, times=30):
    """把一條路線（u → 4×4）抹成連續的，不在關鍵點停頓。頭尾不動。回傳新的函式"""
    L = [f(a + (b - a) * i / n) for i in range(n + 1)]
    for _ in range(times): L = [L[0]] + [mix({0: mix({0: L[i - 1]}, {0: L[i + 1]}, .5)[0]}, {0: L[i]}, .5)[0] for i in range(1, n)] + [L[-1]]
    def at(u): x = float(np.clip((u - a) / (b - a), 0, 1)) * n; i = min(n - 1, int(x)); return mix({0: L[i]}, {0: L[i + 1]}, x - i)[0]
    return at


def turnway(keys, u):
    """方向路線 [(時間, 旋轉矩陣)]"""
    i = min(len(keys) - 2, max(0, int(np.searchsorted([k[0] for k in keys], u, 'right')) - 1)); (a, A), (b, B) = keys[i], keys[i + 1]
    qa, qb = [Matrix(np.asarray(m).tolist()).to_quaternion() for m in (A, B)]; return np.array(qa.slerp(qb, ease((u - a) / (b - a))).to_matrix())


def chase(kit, W, s, us, goal, starts, limit=SHO, keep=.02, lam=.02):
    """站定時的一段手部路線（拔收）：沿時間求解，回傳 [(時間, 角度, 誤差)]。goal(u) 回傳 Goal"""
    Q, e = trail(kit, [W] * len(us), s, lambda i: goal(us[i]), starts, lam=lam, limit=limit, keep=keep, slack=.25); return list(zip([float(u) for u in us], Q, e))


def at_time(path, u):
    for (a, p, _), (b, q, _) in zip(path, path[1:]):
        if u <= b: f = float(np.clip((u - a) / (b - a), 0, 1)); return {k: p[k] + ((q[k] - p[k] + 180) % 360 - 180) * f for k in KEYS}
    return dict(path[-1][1])


def route(F, s, keys, start, stop, spin=False):
    """自己畫的揮砍路線：keys＝[(時間, 掌心相對兩肩中點, 武器方向)]（角色座標，公尺）；spin＝身體會轉圈的動作，座標跟著胸口轉。start＝(開始離開原動作, 完全照新路線)、stop＝(開始回去, 完全回到原動作)"""
    N = len(F) - 1; n, k = SIDE[s]
    def at(i):
        W = F[i]; u = i / N; H = W[n + 'Hand']; f = ease((u - start[0]) / (start[1] - start[0])) * (1 - ease((u - stop[0]) / (stop[1] - stop[0]))); c = (W['LeftArm'][:3, 3] + W['RightArm'][:3, 3]) / 2
        T = _yaw(W['Spine2']) if spin else np.eye(3)
        return palm(H, s) * (1 - f) + (c + T @ way([x[:2] for x in keys], u)) * f, arc(H[:3, 2], T @ nz(way([(x[0], x[2]) for x in keys], u)), f), None
    return at


ANY = [dict(φ=0, a=40, r=0, b=60, p=-20, d=5, e=0), dict(φ=60, a=20, r=30, b=60, p=0, d=5, e=0), dict(φ=60, a=90, r=-40, b=80, p=-40, d=5, e=0), dict(φ=100, a=30, r=0, b=90, p=0, d=5, e=0), dict(φ=-30, a=60, r=20, b=50, p=-40, d=5, e=0), dict(φ=20, a=120, r=0, b=90, p=-60, d=5, e=0)]
def straight(kit, F, base, s, clip, pts=(), pad=0, wrist=WRIST, elbow=.8, keep=.012, wide=1, floor=.02, extra=None, loop=False, path=None, hold=3, face=.8, calm=0):
    """出招的持械手：掌心的路線、武器的方向、手肘的位置照原動作（命中前後抓得更緊），手腕打直、前臂不擰過頭，差的角度由手肘與肩膀分擔。
    pts＝武器上要避開身體與地面的點（手骨座標）；path(i)＝改用這條路線（掌心, 方向, 手肘或 None）；hold、face＝位置與方向的權重；
    calm＝抹平後再解幾次，讓動作連續（位置與方向會差一點）；extra(i, 條件) 可再加條件。回傳（每格角度, 每格誤差）"""
    lim = {**SHO, **wrist}; n = SIDE[s][0]; N = len(F) - 1; hit = HIT.get(clip, -9) / kit.clips.dur(clip); P = PALM * (SIDE[s][1], 1, 1); pts = np.asarray(pts, float).reshape(-1, 3)
    def goal(i):
        H0 = F[i][n + 'Hand']; p0, d0, e0 = path(i) if path else (palm(H0, s), H0[:3, 2], F[i][n + 'ForeArm'][:3, 3]); k = 1 + .7 * bump(i / N, hit - .16, hit - .05, hit + .05, hit + .16); g = Goal(body(F[i], pad).c).at(P, p0, hold * k).aim((0, 0, 1), nz(d0), face * k)
        if e0 is not None: g.elbow(e0, elbow)
        if len(pts): g.clear(pts, 4 * wide).above(pts, 3, floor).own(pts[pts[:, 2] > .1], 3, .055)
        if extra: extra(i, g)
        return g
    fit = lambda q: {k: float(np.clip(v, *lim.get(k, (-181, 181)))) for k, v in q.items()}
    Q, e = trail(kit, F, s, goal, ANY, prefer=lambda i: fit(base[i][s]), ref=base, keep=keep, limit=lim, loop=loop)
    for _ in range(calm): M = [fit(q) for q in flat(F, Q, s, kit.sex, 3, loop)]; Q, e = trail(kit, F, s, goal, [], prefer=lambda i: M[i], ref=base, keep=.12, limit=lim, loop=loop)
    return Q, e


def flat(F, L, s, sex, times=2, loop=False, wrist=None):
    """一隻手的角度序列在時間上抹平。循環動作頭尾相接；wrist＝抹平後手腕再夾回這個範圍"""
    n = len(L) - 1; idx = list(range(n)) * 3 + [0] if loop else list(range(n + 1)); row = [(F[i], {s: dict(L[i])}) for i in idx]; smooth(row, s, sex, times); got = [near(r[1][s]) for r in row]
    out = got[n:2 * n] + [dict(got[n])] if loop else got
    if wrist:
        for q in out:
            for k, (a, b) in wrist.items(): q[k] = float(np.clip(q[k], a, b))
    return out


def nudge(kit, F, s, Q, clear, limit=None, keep=.1, times=1, loop=False, wrist=None, hold=1.2, face=.3):
    """最後一道：對著真正的身體表面，把會穿過去的地方讓開一點點，其他維持不動。clear(i, 條件, 手骨矩陣) 加上要避開的東西"""
    P = PALM * (SIDE[s][1], 1, 1)
    for t in range(times + 1):
        def goal(i): H = limb(F[i], Q[i], s, kit.sex)[2]; g = Goal(body(F[i]).c).at(P, palm(H, s), hold).aim((0, 0, 1), H[:3, 2], face); clear(i, g, H); return g
        Q = trail(kit, F, s, goal, [], prefer=lambda i: Q[i], keep=keep, limit={**SHO, **(limit or {})}, loop=loop, lam=.1)[0]
        if t < times: Q = flat(F, Q, s, kit.sex, 1, loop, wrist)
    return despike(kit, F, s, Q)


def despike(kit, F, s, Q, far=.05):
    """單獨一格跳開的（卡在局部解），改用前後兩格的中間"""
    p = [(np.linalg.inv(W['Spine2']) @ np.array((*limb(W, q, s, kit.sex)[2][:3, 3], 1)))[:3] for W, q in zip(F, Q)]; Q = list(Q)
    for i in range(1, len(Q) - 1):
        if np.linalg.norm(p[i] - (p[i - 1] + p[i + 1]) / 2) > max(far, .8 * np.linalg.norm(p[i + 1] - p[i - 1])): q = blendarm(F[i], Q[i - 1], Q[i + 1], .5, s, kit.sex); q.update({k: float(np.clip(q[k], min(Q[i - 1][k], Q[i + 1][k]), max(Q[i - 1][k], Q[i + 1][k]))) for k in 'de'}); Q[i] = q
    return Q


def chest(W): T = yaw(W['Spine2']); return float(D(np.arctan2(T[0, 2], T[2, 2])))      # 胸口朝向（度，正＝轉向角色左邊）
def square(kit, W, want, hip=.5):
    """把胸口轉到 want 度（負＝朝角色右邊，左肩在前）：骨盆分一半、腳掌留在原地、膝蓋對著腳尖，其餘由脊椎轉，頭看前方"""
    d = want - chest(W); h = float(np.clip(d * hip, -42, 42)); s = float(np.clip(d - h, -55, 55)); W = dict(W); feet = {k: W[SIDE[k][0] + 'Foot'].copy() for k in 'LR'}; knee = {}
    for k in 'LR':
        P = lambda b: W[SIDE[k][0] + b][:3, 3]; line = P('Foot') - P('UpLeg'); v = P('Leg') - P('UpLeg'); v = v - line * (v @ line) / (line @ line); toe = nz((P('ToeBase') - P('Foot')) * (1, 0, 1)); knee[k] = v + toe * .06
    bend(kit, W, 'Hips', ry(h))
    for k in 'LR': leg(kit, W, k, feet[k][:3, 3], nz(ry(h * .3) @ knee[k]), feet[k][:3, :3])
    for b, f in (('Spine', .4), ('Spine1', .35), ('Spine2', .25)): bend(kit, W, b, ry(s * f))
    bend(kit, W, 'Neck', ry(-(h + s) * .4)); bend(kit, W, 'Head', ry(-(h + s) * .6)); return W


def blend_body(kit, a, b, f):
    """原動作與轉身後的身體，按比例"""
    if f <= 0: return a
    if f >= 1: return b
    loc = lambda W, x: np.linalg.inv(W[kit.clips.parent[x]]) @ W[x] if kit.clips.parent.get(x) in W else W[x]; out = {}
    for x in kit.clips.names:
        if x not in a: continue
        m = mix({0: loc(a, x)}, {0: loc(b, x)}, f)[0]; p = kit.clips.parent.get(x); out[x] = out[p] @ m if p in out else m
    return out
