"""法杖（長 1.37 公尺，握點離杖尾 0.566、離杖頂 0.804）。
站、走：右手像手杖一樣拄著，杖身近乎直立、杖尾離地不插進去。跑：右手提在身側，杖頭朝前上、杖尾朝後下。
戰鬥待機、格擋：雙手握杖。出招：雙手把杖頭送到最前面，命中那一刻杖頭指著敵人；施法：杖頭舉起再往前指。"""
from aid import *
GEAR = ('staff',)
HAND = {'trial-staff': 'R'}
CALM = {'Idle': 12, 'MH_WALK': 20, 'MH_RUN': 16, 'Walking_Backwards': 20, 'Running_Strafe_Left': 12, 'Running_Strafe_Right': 12}
STRIKE = {'MH_A1': 24, 'MH_A2': 24, 'MH_A3': 32, 'MH_HV': 44, 'MH_THRUST': 28, 'MH_REAP': 30, 'MH_SPIN': 28, 'MH_TURN': 22, 'MH_JUDGE': 34, 'MH_JUMP': 30, '1H_Melee_Attack_Slice_Diagonal': 22, '1H_Melee_Attack_Slice_Horizontal': 22, '1H_Melee_Attack_Chop': 28, '1H_Melee_Attack_Stab': 26}
CAST = {'Spellcast_Shoot': 34, 'Spellcast_Raise': 36, 'Throw': 30, 'Cheer': 32}
KEEP = {'Sword_Idle': 12, 'Sword_Block': 12, 'Sword_BlockHit': 16, 'MH_KICK': 24, 'Unarmed_Melee_Attack_Kick': 24, 'Hit_Light': 16, 'Hit_Heavy': 20, 'Dodge_Forward': 30, 'Dodge_Left': 18, 'Dodge_Backward': 18, 'MH_JUMP_START': 12, 'MH_JUMP_AIR': 12, 'MH_JUMP_LAND': 24, 'Jump_Full_Short': 24, 'Death_A': 40}
STATES = {'dn:' + n: dict(clip=n, n=c) for n, c in (('Idle', 12), ('MH_WALK', 20), ('MH_RUN', 16))} | {'up:' + n: dict(clip=n, n=c) for n, c in (CALM | STRIKE | CAST | KEEP).items()} | {'draw': dict(clip='Idle', n=30)}
FOOT, TIP = -.566, .804
PR = PALM * (-1, 1, 1); TILT = 6
G = mat(rx(-TILT), PR)      # 杖相對右手骨：杖身 +Z 朝杖頭
def HELD(kit, W, n): return W['RightHand'] @ G
GAP = .25      # 左掌在杖上的位置（相對右掌，沿杖身）：雙手握時右手在後、左手在前，像拿長棍。反過來手臂不夠長
TOUCH = {'ST': ('handL',)}
def rod(a, b, r): p = [G[:3, :3] @ V3(0, 0, z) + G[:3, 3] for z in (a, b)]; return [*p[0], *p[1], r]
POLE = [rod(-.56, -.1, .024), rod(.1, .5, .024), rod(.5, .8, .062)]
ENDS = np.array([(0, 0, z) for z in (FOOT, -.4, .8)]) @ G[:3, :3].T + G[:3, 3]

WALK_ARM = {'Idle': dict(φ=14, a=20, r=14, b=62, p=4, d=6, e=0), 'MH_WALK': dict(φ=(12, .35), a=22, r=14, b=(60, .2), p=4, d=6, e=0), 'MH_RUN': dict(φ=(-6, .25), a=30, r=4, b=(52, .12), p=-4, d=12, e=0)}
RARM = [dict(φ=30, a=30, r=20, b=80, p=0, d=0, e=0), dict(φ=10, a=50, r=10, b=100, p=-20, d=0, e=0), dict(φ=70, a=20, r=20, b=60, p=0, d=0, e=0), dict(φ=60, a=80, r=-30, b=80, p=-20, d=0, e=0), dict(φ=-10, a=60, r=30, b=70, p=-30, d=0, e=0)]
LARM = [dict(φ=30, a=10, r=30, b=80, p=0, d=0, e=0), dict(φ=50, a=0, r=40, b=60, p=20, d=0, e=0), dict(φ=10, a=30, r=20, b=90, p=-30, d=0, e=0), dict(φ=60, a=-20, r=50, b=70, p=30, d=0, e=0), dict(φ=20, a=60, r=40, b=100, p=-20, d=0, e=0)]

# 路線：時間（以命中＝1、片尾＝2）、右掌相對兩肩中點、杖頭方向（角色座標，＋X＝角色左邊）
R0 = ((-.2, -.24, .06), (.32, .42, .85))      # 戰鬥待機：右手在後收在腰旁、左手在前，杖頭朝前上方
AIM = {
    '掃右': [(0, *R0), (.55, (-.22, -.13, .0), (-.02, .8, .6)), (1, (-.12, -.2, .18), (.05, .05, 1)), (1.25, (-.06, -.24, .16), (.6, -.1, .8)), (2, *R0)],
    '掃左': [(0, *R0), (.55, (-.1, -.17, .12), (.75, .4, .5)), (1, (-.12, -.2, .18), (.02, .04, 1)), (1.25, (-.16, -.1, .18), (-.25, .2, .95)), (1.6, (-.21, -.09, .14), (.1, .42, .9)), (2, *R0)],
    '劈': [(0, *R0), (.6, (-.2, -.06, .05), (.06, .93, .35)), (1, (-.1, -.2, .19), (.03, .03, 1)), (1.22, (-.1, -.25, .17), (.03, -.32, .94)), (2, *R0)],
    '刺': [(0, *R0), (.55, (-.24, -.23, -.12), (.16, .1, 1)), (1, (-.1, -.18, .24), (.03, .05, 1)), (1.25, (-.11, -.19, .21), (.03, .05, 1)), (2, *R0)],
    '施法': [(0, *R0), (.6, (-.18, -.13, .13), (.05, .97, .2)), (1, (-.12, -.16, .22), (.04, .12, 1)), (1.4, (-.12, -.17, .21), (.04, .12, 1)), (2, *R0)],
    '舉杖': [(0, *R0), (.55, (-.15, -.16, .2), (.12, .98, .1)), (1, (-.1, -.03, .22), (.1, 1, .05)), (1.45, (-.1, -.05, .22), (.1, 1, .06)), (2, *R0)],
}
KIND = {'MH_A1': '掃右', 'MH_A2': '掃左', 'MH_A3': '劈', 'MH_HV': '劈', 'MH_THRUST': '刺', 'MH_REAP': '掃左', 'MH_SPIN': '掃右', 'MH_TURN': '掃左', 'MH_JUDGE': '劈', 'MH_JUMP': '劈', '1H_Melee_Attack_Slice_Diagonal': '掃右', '1H_Melee_Attack_Slice_Horizontal': '掃左',
        '1H_Melee_Attack_Chop': '劈', '1H_Melee_Attack_Stab': '刺', 'Spellcast_Shoot': '施法', 'Throw': '施法', 'Spellcast_Raise': '舉杖', 'Cheer': '舉杖'}
TURN_TO = {'掃右': -35, '掃左': -25, '劈': -30, '刺': -40, '施法': -40, '舉杖': None}


def setup(kit):
    if getattr(kit, 'ready', 0): return
    kit.ready = 1; kit.flesh = Flesh(kit, .03, True); W = kit.clips.frames('Idle', 2, False, True)[0]; c = W['Spine2'][:3, 3]; d = nz(V3(-.62, .78, -.06)); kit.stow['trial-staff'] = np.linalg.inv(W['Spine2']) @ mat(around(V3(0, 0, 1), d), c + V3(*SLUNG[kit.sex])); kit.stow['trial-staff'] = shift(kit.stow['trial-staff'], *LAY[kit.sex])
SLUNG = {'m': (-.13, .04, -.215), 'f': (-.13, .03, -.212)}


def pose(kit, key, spec, F, base):
    clip = spec['clip']; loop = clip in LOOP; setup(kit)
    if key == 'draw': return pull_out(kit, F, base)
    if key.startswith('dn:'): return stowed(kit, F, base)
    if clip in CALM: return calm(kit, clip, F, base)
    if clip in KIND: return strike(kit, key, clip, F, base)
    return other(kit, key, clip, F, base)


def done(kit, w, q, close, base=None): p = Pose(w, q, {'trial-staff': ('R', w['RightHand'] @ G)}, close, base); p.both = min(close) > .9; return p      # both＝左手也握著，遊戲裡交接後會再貼回杖身
def both(H): B = H @ G; return B[:3, 3] + B[:3, 2] * GAP, B[:3, 2]


def shy(kit, F, R_, loop=False, times=2, keep=.05):
    """右手讓開：杖不碰身體、頭、腿，杖尾不進地面"""
    skin = [kit.flesh.at(W, 'trunk', 'leg', 'head', 'cloak') for W in F]; return nudge(kit, F, 'R', R_, lambda i, g, H: g.tube(POLE, close_to(skin[i], POLE, H, .1), 10, .014).above(ENDS, 6, .035), WRIST, loop=loop, wrist=WRIST, times=times, keep=keep)


NEAR, FAR, ARM_ = .13, .28, .385      # 左手可沿杖身滑動的範圍；左臂搆得到的距離
def slide(W, p, d):
    """右掌在 p、杖頭朝 d 時，左掌放在杖上哪裡最順手。回傳（離右掌多遠, 還差幾公尺搆不到, 往哪邊帶）"""
    L = W['LeftArm'][:3, 3]; g = np.linspace(NEAR, FAR, 16); far = np.linalg.norm(p + d * g[:, None] - L, axis=1); cost = np.maximum(0, far - ARM_) * 10 + np.maximum(0, .2 - far) * 4 + abs(g - GAP); i = int(np.argmin(cost)); return float(g[i]), max(0., float(far[i]) - ARM_), nz(L - p - d * g[i])


def lower(kit, F, R_, loop=False):
    """左手握在杖上（可滑動），回傳（每格角度, 掌心離杖最遠幾公尺）"""
    B = [limb(W, r, 'R', kit.sex)[2] @ G for W, r in zip(F, R_)]; n = len(F); g = np.array([slide(W, b[:3, 3], b[:3, 2])[0] for W, b in zip(F, B)])
    for _ in range(3): e = np.r_[g[-2] if loop else g[0], g, g[1] if loop else g[-1]]; g = e[:-2] * .25 + e[1:-1] * .5 + e[2:] * .25
    T = [(b[:3, 3] + b[:3, 2] * x, b[:3, 2]) for b, x in zip(B, g)]; L_, e = trail(kit, F, 'L', lambda i: Goal(body(F[i], .02).c).at(PALM, T[i][0], 5).aim((0, 0, 1), T[i][1], .8).fore(4), LARM, limit={**SHO, **WRIST}, keep=.012, loop=loop); L_ = flat(F, L_, 'L', kit.sex, 2, loop, WRIST)
    for k in (8, 14): M = L_; L_ = trail(kit, F, 'L', lambda i: Goal(body(F[i], .0).c).at(PALM, T[i][0], k).aim((0, 0, 1), T[i][1], 1.2).fore(3), [], prefer=lambda i: M[i], limit={**SHO, **WRIST}, keep=.02, loop=loop, lam=.1)[0]
    off = lambda p, t: np.linalg.norm(np.cross(p - t[0], t[1])); return L_, max(off(palm(limb(W, l, 'L', kit.sex)[2], 'L'), t) for W, l, t in zip(F, L_, T))


HIGH = .23      # 拄杖時往杖頭方向多握這麼多：前臂近乎水平，杖才能直立
GC = G @ mat(np.eye(3), V3(0, 0, -HIGH))
LONG = -FOOT + HIGH      # 掌心到杖尾
GROUND = 1.6      # 走路片段原速時，腳掌貼地往後退的速度（公尺／秒）


OUT = {'m': .338, 'f': .345}      # 手離身體中線多遠，杖頭不碰耳朵、頭髮
def planted(kit, clip, W, u, dur):
    """拄杖：回傳（掌心, 杖頭方向）。站著時杖尾釘在右腳外側；走路時杖尾著地段跟地面同速往後退（＝釘在地上），再提起來往前送"""
    c = (W['LeftArm'][:3, 3] + W['RightArm'][:3, 3]) / 2
    if clip == 'Idle': h = V3(c[0] - OUT[kit.sex], 0, c[2] + .2); t = V3(h[0] + .03, .006, .2); d = t - h; h[1] = np.sqrt(LONG ** 2 - d[0] ** 2 - d[2] ** 2) + t[1]; return h, nz(h - t)
    if clip != 'MH_WALK': h = V3(c[0] - OUT[kit.sex] - .04 * ('Strafe' in clip), .84, c[2] + .17); return h, nz(V3(-.05, 1, .12))      # 後退、側移：杖提離地面
    on, off = .23, .6; z0 = .31; rate = GROUND * dur; swing = 1 - (off - on); hx = c[0] - OUT[kit.sex]; hz = c[2] + .16 + .07 * np.cos(2 * np.pi * (u - on + .04)); tx = hx + .03
    def tip_at(u): return V3(tx, .006, z0 - rate * (u - on))
    if on <= u <= off: t = tip_at(u); h = V3(hx, 0, hz); h[1] = t[1] + np.sqrt(LONG ** 2 - (hx - tx) ** 2 - (hz - t[2]) ** 2); return h, nz(h - t)
    f = ((u - off) % 1) / swing; a, b = tip_at(off), tip_at(on); v = -rate * swing; g = 2 * f ** 3 - 3 * f ** 2; z = (g + 1) * a[2] + (f ** 3 - 2 * f ** 2 + f) * v - g * b[2] + (f ** 3 - f ** 2) * v      # 離地、落地的瞬間都跟地面同速，不拖不頓
    t = V3(tx, .006 + .09 * np.sin(np.pi * f) ** 1.5, z); h = V3(hx, 0, hz); h[1] = t[1] + np.sqrt(LONG ** 2 - (hx - tx) ** 2 - (hz - t[2]) ** 2); return h, nz(h - t)


def arc_turn(a, b):
    """把方向 a 轉到 b 的最小旋轉"""
    v = np.cross(a, b); c = float(a @ b); K = np.array(((0, -v[2], v[1]), (v[2], 0, -v[0]), (-v[1], v[0], 0))); return np.eye(3) + K + K @ K / (1 + c)


def calm(kit, clip, F, base):
    """站、走、後退、側移拄著杖；跑步提在身側"""
    m = mean_of(base); out = []; n = len(F) - 1
    if clip == 'MH_RUN': R_ = shy(kit, F, [carry(b, m, 'R', WALK_ARM[clip]) for b in base], True); g = G
    else:
        T = [planted(kit, clip, W, i / n % 1, kit.clips.dur(clip)) for i, W in enumerate(F)]; g = GC
        near_ = dict(φ=5, a=25, r=20, b=75, p=0, d=-8, e=0)
        if clip == 'Idle': t = np.mean([h - d * LONG for h, d in T], axis=0); T = [(t + nz(h - t) * LONG, nz(h - t)) for h, d in T]      # 站著：身體呼吸搖晃，杖尾不動
        R_, e = trail(kit, F, 'R', lambda i: Goal(body(F[i], .01).c).at(PR, T[i][0], 6).aim(G[:3, 2], T[i][1], 3).fore(3), [near_] + RARM, prefer=lambda i: near_, limit={**SHO, **WRIST}, keep=.012, loop=True); R_ = close_loop(flat(F, R_, 'R', kit.sex, 2, True, WRIST)); print('拄杖誤差', max(e))
    for i, (W, b, r) in enumerate(zip(F, base, R_)):
        q = {'L': dict(b['L']), 'R': r}; w = put(W, q, kit.sex); p = done(kit, w, q, (.25, 1)); B = w['RightHand'] @ g
        if clip != 'MH_RUN':      # 杖尾釘死在落點，杖身穿過掌心：手腕到極限時差的幾公分由手在杖上滑動、杖在掌心裡斜一點補足
            t = T[i][0] - T[i][1] * LONG; d = nz(B[:3, 3] + B[:3, 2] * HIGH - t); B = mat(arc_turn(B[:3, 2], d) @ B[:3, :3], t - d * FOOT)
        p.gear['trial-staff'] = ('R', B); out.append(p)
    return out


def grab_goal(W, at, d, w=1, elbow=None):
    g = Goal(body(W, .03).c).at(PR, at, 3 * w).aim(G[:3, 2], d, .9 * w).fore(4).clear(np.array([(0, 0, z) for z in (-.5, -.35, .3, .5, .7, .8)]) @ G[:3, :3].T + G[:3, 3], 4, .03).above(ENDS, 4, .04); return g


def strike(kit, key, clip, F0, base):
    n = len(F0) - 1; dur = kit.clips.dur(clip); h = HIT[clip] / dur; name = KIND[clip]; keys = [(k[0] * h if k[0] <= 1 else h + (k[0] - 1) * (1 - h), *k[1:]) for k in AIM[name]]; us = [i / n for i in range(n + 1)]; want = TURN_TO[name]; F = F0; flip = clip in FLIP
    if want is not None and not flip: F = [blend_body(kit, W, square(kit, W, want + .25 * (chest(W) - want)), bump(u, 0, h * .7, h + (1 - h) * .35, 1)) for W, u in zip(F0, us)]
    with Frame(clip) as turn:
        def aim_at(i):
            W = F[i]; u = us[i]; T = turn(W['Spine2']); c = (W['LeftArm'][:3, 3] + W['RightArm'][:3, 3]) / 2; y = R(chest(W)); near_ = bump(u, h * .45, h * .85, h + (1 - h) * .25, h + (1 - h) * .7); M = T if flip and u < h * .8 else ry(D(y) * (1 - near_) * .85 + D(y) * .12 * near_)
            return c + M @ way([(k[0], k[1]) for k in keys], u), M @ nz(way([(k[0], k[2]) for k in keys], u))
        A = [aim_at(i) for i in range(n + 1)]; tug = []
        for (p, d), W in zip(A, F): x, miss, to = slide(W, p, d); tug.append(to * miss * 1.15)
        for _ in range(6): tug = [tug[0]] + [(a_ + 2 * b_ + c_) / 4 for a_, b_, c_ in zip(tug, tug[1:], tug[2:])] + [tug[-1]]
        A = [(p + t * 1.1, d) for (p, d), t in zip(A, tug)]; R_, e = trail(kit, F, 'R', lambda i: grab_goal(F[i], *A[i], 1 + .6 * bump(us[i], h - .16, h - .05, h + .05, h + .16)), RARM, limit={**SHO, **WRIST}, keep=.015); R_ = shy(kit, F, flat(F, R_, 'R', kit.sex, 7, False, WRIST), times=2); R_ = flat(F, R_, 'R', kit.sex, 1, False, WRIST)
        L_, miss = lower(kit, F, R_); out = []
        for i, W in enumerate(F): q = {'L': L_[i], 'R': R_[i]}; w = put(W, q, kit.sex); out.append(done(kit, w, q, (1, 1), F0[i]))
    print(key, name, '右手誤差', max(e), '左掌離杖', round(miss * 100, 1), '公分'); return out


READY = [(0, *R0), (1, *R0)]
GUARD = [(0, (-.17, -.12, .3), (.8, .6, .05)), (1, (-.17, -.12, .3), (.8, .6, .05))]
SIDE_ = [(0, (-.31, -.2, .12), (-.12, .8, .55)), (1, (-.31, -.2, .12), (-.12, .8, .55))]
TUCK = [SIDE_[0], (.13, (-.12, .08, .32), (.9, .2, .35)), (.72, (-.12, .08, .32), (.9, .2, .35)), SIDE_[1]]
TWO = {'Sword_Idle', 'Sword_Block', 'Sword_BlockHit', 'Hit_Light', 'Hit_Heavy', 'Dodge_Backward'}


def other(kit, key, clip, F, base):
    n = len(F) - 1; loop = clip in LOOP; keys = GUARD if 'Block' in clip else TUCK if clip == 'Dodge_Forward' else READY if clip in TWO else SIDE_
    with Frame(clip) as turn:
        base = [angles(W, kit.sex) for W in F]
        def aim_at(i):
            W = F[i]; T = turn(W['Spine2']); u = i / n; M = ry(chest(W) * .35) if clip == 'Sword_Idle' or 'Block' in clip else T; c = (W['LeftArm'][:3, 3] + W['RightArm'][:3, 3]) / 2; kick = V3(0, .02, -.05) * bump(u, 0, .12, .2, .6) * (clip == 'Sword_BlockHit')
            return c + M @ (way([(k[0], k[1]) for k in keys], u) + kick), M @ nz(way([(k[0], k[2]) for k in keys], u))
        A = [aim_at(i) for i in range(n + 1)]; R_, e = trail(kit, F, 'R', lambda i: grab_goal(F[i], *A[i], .8), RARM, limit={**SHO, **WRIST}, keep=.02, loop=loop); R_ = shy(kit, F, flat(F, R_, 'R', kit.sex, 3, loop, WRIST), loop); miss = 0
        if clip in TWO: L_, miss = lower(kit, F, R_, loop)
        else: L_ = flat(F, straight(kit, F, base, 'L', clip, keep=.03)[0], 'L', kit.sex, 1, loop, WRIST)
        out = []
        for W, l, r in zip(F, L_, R_): q = {'L': l, 'R': r}; w = put(W, q, kit.sex); out.append(done(kit, w, q, (1 if clip in TWO else .3, 1)))
    print(key, '右手誤差', max(e), '左掌離杖', round(miss * 100, 1), '公分'); return out


LAY = {'m': (0, 0, -.01), 'f': (0, -.04, 0, 0, 8)}      # 女角頭髮較蓬，杖背低一點、斜一點


def stowed(kit, F, base):
    out = []
    for W, b in zip(F, base):
        q = {s: dict(b[s]) for s in 'LR'}
        for s in 'LR':
            if q[s]['φ'] < 0: q[s]['φ'] *= .6
            q[s]['a'] += 5
        w = put(W, q, kit.sex); out.append(Pose(w, q, {'trial-staff': (None, kit.hang(w, 'trial-staff'))}, (.25, .25)))
    return out


GRAB = .36


def pull_out(kit, F, base):
    """右手到右肩後握住杖身（.36）→ 杖從肩上抽出、繞到身側 → 拄在身旁。收起就是倒著播"""
    C = kit.clips.frames('Idle', 12, True, True); end = pose(kit, 'up:Idle', dict(clip='Idle', n=12), C, [angles(W, kit.sex) for W in C])[0]; GE = np.linalg.inv(end.W['RightHand']) @ end.gear['trial-staff'][1]; end = end.q; W = F[0]; n = len(F) - 1; hull = Body(W, -.01); c = W['Spine2'][:3, 3]; b0 = kit.hang(W, 'trial-staff'); b0 = b0 @ mat(np.eye(3), V3(0, 0, SLIDE)); E = put(W, end, kit.sex)['RightHand'] @ GE; nodes = np.linspace(GRAB, 1, 18)
    ax = lambda B: B[:3, 2]; path = settle(lambda u: mat(around(V3(0, 0, 1), arc(ax(b0), ax(E), ease((u - GRAB) / (.92 - GRAB)))), way([(GRAB, b0[:3, 3]), (.55, c + V3(-.36, .2, -.12)), (.76, c + V3(-.38, -.08, .1)), (1, E[:3, 3])], u)), GRAB, 1)
    R_ = chase(kit, W, 'R', nodes, lambda u: Goal(hull.c).at(PR, path(u)[:3, 3] + ax(path(u)) * HIGH * ease((u - GRAB) / (1 - GRAB)), 5).aim(G[:3, 2], ax(path(u)), .7).fore(3), [dict(φ=a, a=b, r=c_, b=120, p=e, d=0, e=0) for a, b, c_, e in ((90, 40, -30, 0), (60, 90, -40, 40), (100, 20, 20, -40), (40, 120, -30, 0))], limit={**SHO, 'd': (-24, 30), 'e': (-30, 30)}); print('取杖誤差', max(x[2] for x in R_)); Q = []; out = []
    m = dict(φ=14, a=72, r=-75, b=100, p=-10, d=0, e=0)
    for i in range(n + 1):
        u = i / n
        if u >= GRAB: r = at_time(R_, u)
        else: f = u / GRAB; r = blendarm(W, blendarm(W, base[0]['R'], m, ease(f / .55), 'R', kit.sex), R_[0][1], ease((f - .3) / .7), 'R', kit.sex)
        Q.append(blendarm(W, r, end['R'], ease((u - .85) / .15), 'R', kit.sex) if u > .85 else r)
    g0 = int(np.ceil(GRAB * n - 1e-6)); Q = flat(F[:g0 + 1], Q[:g0 + 1], 'R', kit.sex, 3)[:-1] + flat(F[g0:], Q[g0:], 'R', kit.sex, 10); r0 = np.linalg.inv(put(W, {'L': base[0]['L'], 'R': Q[g0]}, kit.sex)['RightHand']) @ kit.hang(W, 'trial-staff')
    for i in range(n + 1):
        u = i / n; q = {'R': Q[i], 'L': blendq({'L': base[0]['L']}, {'L': end['L']}, ease(u))['L']}; w = put(W, q, kit.sex); c_ = max(.25, ease((u - GRAB + .1) / .1)); p = done(kit, w, q, (.25, c_))
        p.gear['trial-staff'] = ('R', w['RightHand'] @ mix({0: r0}, {0: GE}, ease((u - GRAB) / .6))[0]) if i >= g0 else (None, kit.hang(w, 'trial-staff')); out.append(p)
    return out
SLIDE = .16      # 背著時從握點往杖頭這一側握（公尺）
