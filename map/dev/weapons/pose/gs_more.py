"""雙手劍其餘招式：劍技、踢擊、翻滾、閃步、受擊、戰鬥中後退與側移。都是兩手握，手腕不超過 20 度。
出招＝劍跟著原動作的右手，兩手收到身前；翻滾、受擊、閃步＝第一格握好後兩臂跟著胸口整塊走，不會在途中亂甩。"""
from engine import *
import gs_pair as g

ARMS = [a + b for a in ('Left', 'Right') for b in ('Shoulder', 'Arm', 'ForeArm', 'Hand')]
SWING = {'MH_JUDGE': 34, 'MH_REAP': 30, '1H_Melee_Attack_Slice_Diagonal': 18, '1H_Melee_Attack_Slice_Horizontal': 18, '1H_Melee_Attack_Chop': 22, '1H_Melee_Attack_Stab': 20, 'MH_THRUST': 24}
#        劍方向（角色座標：右轉幾度、上仰幾度）、右掌相對胸口
RIGID = {'Hit_Light': (12, 27, 24, (-.10, -.12, .37)), 'Hit_Heavy': (18, 27, 24, (-.10, -.17, .33)), 'Dodge_Left': (18, 30, 28, (-.11, -.15, .33)), 'Dodge_Backward': (18, 30, 28, (-.11, -.15, .33)),
         'Dodge_Forward': (24, 84, 24, (-.16, -.01, .36)), 'MH_KICK': (24, 74, 42, (-.23, .06, .23))}
WALK = {'Walking_Backwards': 24, 'Running_Strafe_Left': 16, 'Running_Strafe_Right': 16}


def bring(kit, F0, p1, d1):
    """從戰鬥架勢一路求解到 F0 這格的握點 p1、劍向 d1。手臂留在同一側，切換時劍才不會穿過手臂和臉"""
    if not hasattr(kit, 'ready'): kit.ready = kit.clips.frames('Sword_Idle', 16, True, True)[0], g.cycle(kit, 'Sword_Idle', kit.clips.frames('Sword_Idle', 16, True, True))[0]
    W0, I = kit.ready; q = I.q; p0, d0 = palm(I.W['RightHand'], 'R'), I.W['RightHand'][:3, 2]
    for f in np.linspace(.1, 1, 10):
        x = np.sin(np.pi * f); q, _ = g.fit(g.forward(mix(W0, F0, f), (32, 32)), q, p0 * (1 - f) + p1 * f + np.array((0, -.05, .07)) * x, nz(arc(d0, d1, f) - np.array((0, .25, 0)) * x), free=True, keep=.2, weight=42, align=.58, aim_weight=1.6)
    return q


def rigid(kit, clip, F):
    n, turn, up, at = RIGID[clip]; W = g.forward(F[0], (32, 32)); T = yaw(W['Spine2']); d = T @ g.direction(turn, up); p = W['Spine2'][:3, 3] + T @ np.array(at)
    q = bring(kit, F[0], p, d); q, e = g.fit(W, q, p, d, free=True, keep=.05, weight=60, align=.8, aim_weight=2.); w0 = put(W, q, kit.sex); inv = np.linalg.inv(w0['Spine2']); out = []
    if clip.startswith('Hit'):      # 彎腰時劍不跟著往下插，維持原本的仰角
        L = []
        for W in F: W = g.forward(W, (32, 32)); T = yaw(W['Spine2']); q, x = g.fit(W, q, W['Spine2'][:3, 3] + T @ np.array(at), T @ g.direction(turn, up), free=True, keep=.15, weight=50, align=.7, aim_weight=2.); L.append((W, {s: dict(q[s]) for s in 'LR'}))
        for s in 'LR': smooth(L, s, kit.sex, 1)
        return [g.paired(kit, W, q) for W, q in L], e
    for W in F:
        w = dict(W)
        for b in w0:
            if b.startswith(('LeftShoulder', 'RightShoulder', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm', 'LeftHand', 'RightHand')): w[b] = W['Spine2'] @ inv @ w0[b]
        out.append(Pose(w, q, {'trial-sword': ('R', kit.plan.HELD(kit, w, ''))}, (1, 1)))
    return out, e


def swing(kit, clip, F):
    F0 = F[0]; F = [g.forward(w, (32, 32)) for w in F]; prev = None; L = []; err = 0
    for W in F:
        T = yaw(W['Spine2']); C = W['Spine2'][:3, 3]; d = T.T @ W['RightHand'][:3, 2]; p = palm(W['RightHand'], 'R'); back = max(0., -d[2])
        d[2] = d[2] if d[2] > -.15 else -.15 + .25 * (d[2] + .15); d[0] = min(d[0], .75) if d[2] < .2 else d[0]; d[1] = max(d[1], 1.6 * back - .5); d = T @ nz(d)      # 劍不往背後收太深，不掃到自己的手臂與披肩
        k = .74 - .2 * back; p = p * (1 - k) + (C + T @ np.array((-.10, -.08 + .17 * (kit.sex == 'f' and clip.endswith('Chop')), .42 if clip.endswith('Stab') else .38))) * k; prev = prev or bring(kit, F0, p, d); prev, e = g.fit(W, prev, p, d, free=True, keep=.21, weight=42, align=.58, aim_weight=2.4); err = max(err, e); L.append((W, {s: dict(prev[s]) for s in 'LR'}))
    for s in 'LR': smooth(L, s, kit.sex, 2)
    for i, (W, q) in enumerate(L):      # 抹平後兩手再貼回同一根柄
        h = put(W, q, kit.sex)['RightHand']; r, e = g.fit(W, q, palm(h, 'R'), h[:3, 2], free=True, keep=.1, weight=60, align=.8, aim_weight=2.); L[i] = W, r
    for s in 'LR': smooth(L, s, kit.sex, 1)
    for _, q in L:
        for s in 'LR': q[s].update({k: float(np.clip(q[s][k], -19.5, 19.5)) for k in 'de'}); q[s]['b'] = max(3., q[s]['b'])
    return [g.paired(kit, W, q) for W, q in L], err


def block(kit):
    """格擋、擋下。從戰鬥架勢一路求解過去，手臂留在同一側（原本的解手肘交叉，換過去時劍會掃過臉）"""
    FB = kit.clips.frames('Sword_Block', 12, True, True); W = g.forward(FB[0], (32, 32)); T = yaw(W['Spine2']); q = bring(kit, FB[0], W['Spine2'][:3, 3] + T @ np.array((-.13, -.061, .414)), T @ g.direction(-58, 26))
    A = g.action(kit, 'Sword_Block', FB, q); return {'up:Sword_Block': A, 'up:Sword_BlockHit': g.action(kit, 'Sword_BlockHit', kit.clips.frames('Sword_BlockHit', 10, True, False), A[0].q)}


def make(kit, only=None):
    out = {}
    for c, n in {**SWING, **{k: v[0] for k, v in RIGID.items()}, **WALK}.items():
        if only and c not in only or c not in kit.clips.raw: continue
        F = kit.clips.frames(c, n, True, c in LOOP)
        if c in WALK: out['up:' + c] = g.cycle(kit, 'Sword_Idle', F); continue
        out['up:' + c], e = (rigid if c in RIGID else swing)(kit, c, F); print(c, '誤差', round(e, 2), flush=True)
    return out
