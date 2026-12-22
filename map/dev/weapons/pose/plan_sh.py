"""單手劍＋盾。
盾綁在左前臂上：前臂穿過盾背的皮帶、手握盾邊的把手，所以盾面永遠平行前臂，手腕一定是直的。站走時盾在左身側、跑步時收在左前胸、格擋時擋在正前方（上緣不高過嘴，看得到前面）。
右手：站走跑時手臂自然垂下、劍尖朝右前下方；出招沿用遊戲原動作的掌心路線與劍的方向，只把手腕打直。"""
from aid import *
GEAR = ('sword', 'shield')
HAND = {'trial-sword': 'R', 'trial-shield': 'L'}
MOVE = {'Idle': 12, 'MH_WALK': 20, 'MH_RUN': 16, 'Walking_Backwards': 20, 'Running_Strafe_Left': 12, 'Running_Strafe_Right': 12}
ACT = {'Sword_Idle': 12, 'MH_A1': 24, 'MH_A2': 24, 'MH_A3': 30, 'MH_HV': 40, 'MH_THRUST': 24, 'MH_JUDGE': 34, 'MH_REAP': 30, 'MH_SPIN': 28, 'MH_KICK': 24, 'MH_TURN': 20, 'MH_JUMP': 30,
       '1H_Melee_Attack_Slice_Diagonal': 18, '1H_Melee_Attack_Slice_Horizontal': 18, '1H_Melee_Attack_Chop': 22, '1H_Melee_Attack_Stab': 20,
       'Sword_Block': 12, 'Sword_BlockHit': 16, 'Hit_Light': 16, 'Hit_Heavy': 20, 'Dodge_Forward': 30, 'Dodge_Left': 18, 'Dodge_Backward': 18}
STATES = {'dn:' + n: dict(clip=n, n=c) for n, c in (('Idle', 12), ('MH_WALK', 20), ('MH_RUN', 16))} | {'up:' + n: dict(clip=n, n=c) for n, c in (MOVE | ACT).items()} | {'draw': dict(clip='Idle', n=30)}
TOUCH = {'shieldStrap': ('armL', 'handL')}      # 前臂本來就箍在皮帶裡
STOW = {'trial-shield': (-.02, .16, -.05), 'trial-sword': (-.01, .07, 0)}      # 盾往上移，跑步時腳跟才不會踢到；劍夾在背與盾之間

# ---------- 握法 ----------
GAP, BACK = .108, .10      # 把手離盾背、離盾心多遠（公尺）。與 weapon_strap.mjs、dress_sh.py 同一組數字
G = mat(np.column_stack(((0, -1, 0), (0, 0, 1), (-1, 0, 0))), PALM + V3(-1, 0, 0) * GAP + V3(0, -1, 0) * BACK)      # 盾相對左手骨：盾面＝手背方向，前臂沿著盾的橫徑
def shield(H): return H @ G
GRIP_AT, TILT = -.005, 8      # 右掌在劍柄的位置（沿劍身）；劍柄在掌心斜 8 度，自然握法
EDGE = {'1H_Melee_Attack_Slice_Diagonal': 15, '1H_Melee_Attack_Slice_Horizontal': 5, '1H_Melee_Attack_Chop': 10, '1H_Melee_Attack_Stab': 10}      # 劍繞自己轉幾度，讓刃口朝揮砍方向；這幾支原片段揮的方向差一個直角
def HOLD(clip='', tilt=TILT): m = mat(rx(-tilt) @ rz(EDGE.get(clip, 78)), PALM * (-1, 1, 1)); m[:3, 3] -= m[:3, 2] * GRIP_AT; return m      # 劍相對右手骨
def sword(kit, W, clip='', tilt=TILT): return W['RightHand'] @ HOLD(clip, tilt)
def HELD(kit, W, n): return shield(W['LeftHand']) if n == 'trial-shield' else sword(kit, W)

RIM = np.array([(.29 * np.cos(t), .29 * np.sin(t), z) for t in np.linspace(0, 2 * np.pi, 13)[:-1] for z in (0, .035)] + [(0, 0, .1), (0, 0, 0)])
BLADE = np.linspace(.1, .76, 8)      # 劍身取樣（離掌心，公尺）
HILT = np.array([(0, 0, -.18), (0, 0, -.1), (0, 0, .06), (.1, 0, .055), (-.1, 0, .055)] + [(0, 0, z) for z in BLADE])      # 柄頭、護手兩端、劍身（劍的座標）

def seg(M, a, b, r): p = np.array((a, b), float) @ M[:3, :3].T + M[:3, 3]; return [*p[0], *p[1], r]
def STEEL(clip=''):      # 劍的實體（手骨座標的圓管）：劍身、護手、柄、柄頭
    M = HOLD(clip); return [seg(M, (0, 0, .09), (0, 0, .74), .026), seg(M, (-.1, 0, .055), (.1, 0, .055), .02), seg(M, (0, 0, -.185), (0, 0, -.14), .032), seg(M, (0, 0, -.14), (0, 0, .05), .02)]
FORE = [[0, -.15, 0, .02, .05, -.01, .06], [.046, .06, -.017, .046, .1, -.017, .055]]      # 左前臂連皮帶、左拳


# ---------- 站、走、跑 ----------
SIDE_ARM = {'Idle': dict(φ=-24, a=21, r=2, b=12, p=-38, d=20, e=0), 'MH_WALK': dict(φ=(-24, .4), a=21, r=2, b=(13, .2), p=-40, d=20, e=0), 'MH_RUN': dict(φ=(-34, .3), a=27, r=0, b=(16, .1), p=-48, d=20, e=0)}
SHIELD_ARM = {'Idle': dict(φ=-4, a=14, r=20, b=66, p=-12, d=0, e=0), 'MH_WALK': dict(φ=(-4, .3), a=14, r=24, b=72, p=-12, d=0, e=0), 'MH_RUN': dict(φ=(6, .12), a=16, r=42, b=96, p=-10, d=0, e=0)}


def crossing(F, turn):
    """每格右手有沒有橫過左胸前（0～1，前後抹平）：有的話左臂要帶著盾往側後方讓開"""
    x = []
    for W in F: T = turn(W['Spine2']); L = W['LeftArm'][:3, 3]; e = W['RightHand']; x.append(max(float((T.T @ (p - L))[0]) for p in (palm(e, 'R'), palm(e, 'R') + e[:3, 2] * .35 * max(0, float((T.T @ e[:3, 2])[2])))))
    f = np.array([ease((v + .2) / .16) for v in x]); g = np.array([f[max(0, i - 2):i + 3].max() for i in range(len(f))])
    for _ in range(4): g = np.convolve(np.pad(g, 1, 'edge'), (.25, .5, .25), 'valid')
    return g


def where(clip, W, T, u, f):
    """盾心位置、盾面方向（角色座標）"""
    L = W['LeftArm'][:3, 3]; h = W['Head'][:3, 3]; c = (L + W['RightArm'][:3, 3]) / 2
    if clip == 'Sword_Idle': return V3(L[0] - .02, h[1] - .29, L[2] + .27), V3(.3, .02, 1)
    if clip == 'Sword_Block': return V3(c[0] + .05, h[1] - .27, c[2] + .36), V3(.06, .03, 1)
    if clip == 'Sword_BlockHit': k = bump(u, 0, .12, .2, .6); return V3(c[0] + .05, h[1] - .27, c[2] + .36 - .05 * k), V3(.06, .03 + .12 * k, 1)
    if clip.startswith('Hit'): return L + T @ V3(.05, -.2, .2), T @ V3(.45, .02, .9)
    if clip in FLIP: f = max(f, .75)      # 身體蜷起來時膝蓋會頂到胸前，盾留在側邊
    return L + T @ (V3(.06, -.19, .2) * (1 - f) + V3(*{'MH_HV': (.16, -.3, .06), 'MH_JUDGE': (.2, -.14, 0), 'MH_JUMP': (.2, -.14, 0), 'Dodge_Forward': (.2, -.14, .02)}.get(clip, (.19, -.14, 0))) * f), T @ nz(V3(.6, 0, .8) * (1 - f) + V3(1, .02, .05) * f)


CUT = {'1H_Melee_Attack_Chop': dict(calm=1), '1H_Melee_Attack_Slice_Diagonal': dict(calm=1), '1H_Melee_Attack_Slice_Horizontal': dict(calm=1), '1H_Melee_Attack_Stab': dict(calm=1),
       'MH_TURN': dict(calm=1), 'MH_SPIN': dict(elbow=.4, calm=2), 'MH_REAP': dict(elbow=.4, calm=1), 'MH_THRUST': dict(calm=1), 'MH_A2': dict(calm=1)}      # 原動作要靠折手腕才做得到的幾招：位置放寬一點、動作要連續


# 自己畫的路線：原動作在這幾段把前臂擰過頭、手舉在臉前劍往下垂。改成劈下去手就跟著落到腰前。（時間, 掌心相對兩肩中點, 劍的方向）
OWN = {'1H_Melee_Attack_Stab': ([(.1, (-.2, -.34, -.1), (.04, .02, 1)), (.24, (-.2, -.36, -.13), (.04, .02, 1)), (.37, (-.1, -.27, .3), (.03, .05, 1)), (.6, (-.09, -.27, .31), (.03, .04, 1)), (.95, (-.16, -.32, .1), (0, .2, 1))], (.02, .16), (.7, .96)),
       '1H_Melee_Attack_Chop': ([(.2, (-.1, .2, .12), (0, .97, -.25)), (.3, (-.1, .12, .26), (0, .8, .6)), (.37, (-.07, -.21, .33), (.02, .12, 1)), (.46, (-.04, -.33, .24), (.06, -.4, .92)), (.65, (-.04, -.34, .23), (.06, -.4, .92)), (.95, (-.1, -.25, .22), (0, 0, 1))], (.18, .32), (.68, .96)),
       '1H_Melee_Attack_Slice_Diagonal': ([(.2, (-.16, .16, .12), (-.3, .9, -.2)), (.3, (-.17, .06, .24), (-.45, .5, .75)), (.37, (-.06, -.14, .34), (-.05, -.25, .97)), (.47, (.09, -.3, .24), (.62, -.55, .56)), (.62, (.1, -.3, .22), (.66, -.5, .56)), (.95, (-.05, -.25, .24), (0, 0, 1))], (.18, .32), (.66, .96)),
       'MH_HV': ([(0, (.1, -.1, .27), (.55, .35, -.35)), (.14, (.13, -.04, .24), (.52, .5, -.7)), (.42, (.13, -.03, .23), (.52, .5, -.7)), (.51, (.08, -.12, .32), (.75, .1, .55)), (.58, (-.03, -.18, .36), (0, .06, 1)), (.7, (-.2, -.2, .25), (-.9, 0, .4))], (-.1, .02), (.54, .68)),
       'MH_TURN': ([(.1, (-.3, -.2, -.1), (-.55, -.1, -.83)), (.24, (-.3, -.27, .1), (-.9, -.1, .4)), (.377, (-.1, -.24, .34), (-.12, -.08, 1)), (.5, (.1, -.2, .27), (.8, .05, .6)), (.66, (.12, -.12, .22), (.85, .45, .28)), (.95, (.08, -.02, .22), (.6, .8, -.1))], (.06, .2), (.62, .95))}


STARTS = [dict(φ=10, a=15, r=30, b=80, p=-10, d=0, e=0), dict(φ=45, a=15, r=60, b=80, p=0, d=0, e=0), dict(φ=-20, a=25, r=10, b=70, p=-20, d=0, e=0), dict(φ=20, a=60, r=40, b=80, p=-20, d=0, e=0)]


def steel_points(kit, W, right, sw):
    """劍、右手、右前臂的取樣點（角色座標），給左手的盾避開"""
    H = put(W, {'L': ZERO, 'R': right}, kit.sex); h = H['RightHand']; return np.vstack((sw[:3, 3] + np.linspace(-.17, .76, 24)[:, None] * sw[:3, 2], sw[:3, 3] + sw[:3, 2] * .055 + sw[:3, 0] * .1, sw[:3, 3] + sw[:3, 2] * .055 - sw[:3, 0] * .1, palm(h, 'R'), np.linspace(h[:3, 3], H['RightForeArm'][:3, 3], 5)))


def brace(kit, W, right, sw, at, face):
    """左臂的條件：盾心到 at、盾面朝 face；盾緣不碰身體與地面，前臂不陷進身體，劍與右手不切過盾面"""
    edge = steel_points(kit, W, right, sw); rim = RIM @ G[:3, :3].T + G[:3, 3]
    return Goal(body(W).c).at(G[:3, 3], at, 2).aim(G[:3, 2], nz(face), .5).clear(rim, 5, .03).fore(5).above(rim, 5, .025).disc(G, edge, 6).tube(FORE, edge, 6, .035)
LOCK = {'d': (-6, 6), 'e': (-6, 6)}
ARM = dict(keep=.03, limit={**SHO, 'a': (-30, 100), 'φ': (-70, 120), 'r': (-60, 95), 'p': (-80, 80), 'd': (-6, 6), 'e': (-6, 6)}, tight={'d': 4, 'e': 4})


def pose(kit, key, spec, F, base):
    clip = spec['clip']; n = spec['n']; loop = clip in LOOP
    if key == 'draw': return draw(kit, F, base)
    if key.startswith('dn:'): return stowed(kit, F, base)
    m = mean_of(base); err = []; kit.flesh = getattr(kit, 'flesh', None) or Flesh(kit, .05)
    if clip in MOVE:
        name = clip if clip in SIDE_ARM else 'MH_WALK'; R_ = [carry(b, m, 'R', SIDE_ARM[name]) for b in base]; L_ = [carry(b, m, 'L', SHIELD_ARM[name]) for b in base]
    with Frame(clip) as turn:
        if clip in FLIP: base = [angles(W, kit.sex) for W in F]
        if clip == 'Sword_Block' or clip == 'Sword_BlockHit': R_ = [dict(φ=-10 + .3 * (b['R']['φ'] - m['R']['φ']), a=40, r=-8, b=88, p=-10, d=6, e=0) for b in base]
        elif clip not in MOVE:
            pts = HILT @ HOLD(clip)[:3, :3].T + HOLD(clip)[:3, 3]; R_, off = straight(kit, F, base, 'R', clip, pts, .01, loop=loop, **CUT.get(clip, {}), path=route(F, 'R', *OWN[clip]) if clip in OWN else None); R_ = flat(F, R_, 'R', kit.sex, 1, loop, WRIST); print(key, '劍的求解誤差', max(off))
        # 右手讓開身體 → 解盾 → 盾讓開身體、劍、右手
        skin = [kit.flesh.at(W, 'trunk', 'leg', 'head') for W in F]; tip = np.array([(0, 0, z) for z in (.3, .5, .74)]) @ HOLD(clip)[:3, :3].T + HOLD(clip)[:3, 3]
        near_ = lambda i, s_, r: skin[i][np.linalg.norm(skin[i] - F[i][SIDE[s_][0] + 'Arm'][:3, 3], axis=1) < r]
        R_ = nudge(kit, F, 'R', R_, lambda i, g: g.tube(STEEL(clip), near_(i, 'R', 1.25), 8, .012).above(tip, 4, .03), WRIST, loop=loop, wrist=WRIST, times=2)
        H = [put(W, {'L': ZERO, 'R': r}, kit.sex) for W, r in zip(F, R_)]; S = [sword(kit, h, clip) for h in H]; edge = [steel_points(kit, W, r, x) for W, r, x in zip(F, R_, S)]
        if clip not in MOVE:
            cr = crossing(H, turn); L_, err = trail(kit, F, 'L', lambda i: brace(kit, F[i], R_[i], S[i], *where(clip, F[i], turn(F[i]['Spine2']), i / n, cr[i])), STARTS, loop=loop, **ARM); L_ = flat(F, L_, 'L', kit.sex, 2, loop, LOCK)
        rim = RIM @ G[:3, :3].T + G[:3, 3]
        L_ = nudge(kit, F, 'L', L_, lambda i, g: g.disc(G, near_(i, 'L', .8), 6, .045).tube(FORE, near_(i, 'L', .8), 6, .008).disc(G, edge[i], 7, .085).tube(FORE, edge[i], 7, .035).above(rim, 5, .02), {**ARM['limit']}, loop=loop, wrist=LOCK, times=2)
        out = []
        for W, l, r in zip(F, L_, R_): q = {'L': l, 'R': r}; w = put(W, q, kit.sex); out.append(Pose(w, q, {'trial-sword': ('R', sword(kit, w, clip)), 'trial-shield': ('L', shield(w['LeftHand']))}, (1, 1)))
    if len(err): print(key, '盾的求解誤差', max(err))
    return out


def stowed(kit, F, base):
    """收起：照原動作走，手往後甩時少甩一點、離身側遠一點，不碰到背後的盾緣"""
    out = []
    for W, b in zip(F, base):
        q = {s: dict(b[s]) for s in 'LR'}
        for s in 'LR':
            if q[s]['φ'] < 0: q[s]['φ'] *= .6
            q[s]['a'] += 5
        w = put(W, q, kit.sex); out.append(Pose(w, q, {g: (None, kit.hang(w, g)) for g in kit.stow}, (.25, .25)))
    return out


GRAB, OPEN = .34, .6      # 握住；劍離開背後，之後手臂直接放下來


def reach_back(q0, q1, f):
    """右手從身側往外抬到肩後：中途手肘先打開"""
    m = dict(φ=14, a=72, r=-75, b=100, p=-10, d=0, e=0); g = blendq(q0, q1, ease(f)); g['R'] = blendq(blendq(q0, {**q0, 'R': m}, ease(f / .55)), q1, ease((f - .3) / .7))['R']; return g


def draw(kit, F, base):
    """右手到右肩後握劍柄、左手到身後抓盾緣（.34）→ 劍往上抽離背、盾從左側繞到身旁 → 手滑到把手、劍垂到身側。收起就是倒著播"""
    C = kit.clips.frames('Idle', 12, True, True); end = pose(kit, 'up:Idle', dict(clip='Idle', n=12), C, [angles(W, kit.sex) for W in C])[0]
    W = F[0]; hull = Body(W, -.01); n = len(F) - 1; ch = W['Spine2'][:3, 3]; E = put(W, end.q, kit.sex); nodes = np.linspace(GRAB, 1, 18)
    # 劍
    g = kit.hang(W, 'trial-sword'); ES = sword(kit, E)
    rot = [(GRAB, g[:3, 2]), (.5, nz(V3(.42, -.86, -.3))), (.62, nz(V3(-.4, -.88, -.12))), (1, ES[:3, 2])]
    pos = [(GRAB, g[:3, 3] + g[:3, 2] * GRIP_AT), (.52, ch + V3(-.34, .3, -.1)), (.7, ch + V3(-.42, -.02, .04)), (1, palm(E['RightHand'], 'R'))]
    def aim_at(u):
        for (a, x), (b, y) in zip(rot, rot[1:]):
            if u <= b + 1e-9: return arc(x, y, ease((u - a) / (b - a)))
    elbow = lambda u: way([(GRAB, (-.31, .1, .02)), (.52, (-.33, .12, .04)), (.7, (-.27, -.1, -.02)), (1, E['RightForeArm'][:3, 3] - ch)], u)      # 手肘往外側抬，不從臉前過
    tip = lambda t: np.column_stack((np.zeros((len(BLADE), 2)), BLADE)) + PALM * (-1, 1, 1)
    def blade(u): at, d = way(pos, u), aim_at(u); return Goal(hull.c).at(PALM * (-1, 1, 1), at, 6 if u < GRAB + .02 else 3).aim((0, 0, 1), d, .6).clear(tip(u), 3).elbow(ch + elbow(u), .8)
    R_ = chase(kit, W, 'R', nodes, blade, [dict(φ=a, a=b, r=c, b=120, p=e, d=0, e=0) for a, b, c, e in ((90, 40, -30, 0), (60, 90, -40, 40), (100, 20, 20, -40), (40, 120, -30, 0))], limit={**SHO, 'd': (-20, 28), 'e': (-30, 30)})
    # 盾：先抓左緣，繞到身側後手滑到把手
    s0, s1 = kit.hang(W, 'trial-shield'), shield(E['LeftHand']); rs = [(GRAB, s0[:3, :3]), (.62, around(V3(0, 1, 0), nz(V3(.8, 0, -.6)))), (.95, s1[:3, :3]), (1, s1[:3, :3])]
    ps = [(GRAB, s0[:3, 3]), (.42, s0[:3, 3] + V3(.07, -.01, -.06)), (.51, ch + V3(.24, -.26, -.17)), (.68, ch + V3(.33, -.3, .0)), (.95, s1[:3, 3]), (1, s1[:3, 3])]; inv = np.linalg.inv(G); edge = V3(-.27, 0, -.03); bar = inv[:3, :3] @ PALM + inv[:3, 3]
    disc = lambda u: mat(turnway(rs, u), way(ps, u))
    def hand(u):
        S = disc(u); f = ease((u - .4) / .48); at = S[:3, 3] + S[:3, :3] @ (edge * (1 - f) + bar * f); full = (S @ inv)[:3, :3]; g = Goal(hull.c).at(PALM, at, 5).under((-1, 0, 0), -S[:3, 2], 1, .3).fore(3)
        for j in range(3): g.aim(np.eye(3)[j], full[:, j], .35 * f)
        return g
    L_ = chase(kit, W, 'L', nodes, hand, [dict(φ=-30, a=25, r=20, b=40, p=30, d=0, e=0), dict(φ=-20, a=40, r=50, b=60, p=0, d=0, e=0)], limit={**SHO, 'd': (-25, 30), 'e': (-40, 40)}); print('拔劍誤差', max(x[2] for x in R_), '取盾誤差', max(x[2] for x in L_)); out = []
    for i in range(n + 1):
        u = i / n; got = u >= GRAB - 1e-6
        q = {'L': at_time(L_, u), 'R': at_time(R_, u) if u <= OPEN else blendarm(W, at_time(R_, OPEN), end.q['R'], ease((u - OPEN) / (.97 - OPEN)), 'R', kit.sex)} if got else reach_back(base[0], {'L': L_[0][1], 'R': R_[0][1]}, u / GRAB); q = blendq(q, end.q, ease((u - .9) / .1)); w = put(W, q, kit.sex); c = max(.25, ease((u - GRAB + .1) / .1))
        f = ease((u - .9) / .1); S = disc(u); A = shield(w['LeftHand']); S = mix({'a': S}, {'a': A}, f)['a']
        out.append(Pose(w, q, {'trial-sword': ('R', kit.held(w, 'R', TILT * ease((u - .6) / .4), slide=-GRIP_AT, turn=rz(78 * ease((u - GRAB) / .4)))) if got else (None, kit.hang(w, 'trial-sword')), 'trial-shield': ('L', S) if got else (None, kit.hang(w, 'trial-shield'))}, (c, c)))
    return out
