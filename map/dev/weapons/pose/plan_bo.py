"""弓。左手握弓把，右手勾弦。
射：胸口轉側（左肩在前）、右手肘在箭的延長線上；命中前一刻放箭，弦彈回、右手往後鬆開，再到背後箭袋取下一枝。
原動作轉到右肩在前的幾招拉不了弓，改用弓臂揮擊。站走跑：弓斜在左身側，右手照原動作擺。"""
from aid import *
GEAR = ('bow', 'bag', 'arrow')
HAND = {'trial-bow': 'L', 'trial-bag': None, 'trial-arrow': None}      # 箭：收在箭袋；取出後由右手拿著
CALM = {'Idle': 12, 'MH_WALK': 20, 'MH_RUN': 16, 'Walking_Backwards': 20, 'Running_Strafe_Left': 12, 'Running_Strafe_Right': 12}
SHOT = {'MH_A1': 24, 'MH_A3': 34, 'MH_HV': 44, 'MH_THRUST': 30, '1H_Melee_Attack_Slice_Diagonal': 22, '1H_Melee_Attack_Slice_Horizontal': 22, '1H_Melee_Attack_Chop': 28, '1H_Melee_Attack_Stab': 26, 'Spellcast_Shoot': 34, 'Throw': 36}
SWAT = {'MH_A2': 24, 'MH_REAP': 30, 'MH_SPIN': 28, 'MH_TURN': 22, 'MH_JUDGE': 34, 'MH_JUMP': 30}
KEEP = {'Sword_Block': 12, 'Sword_BlockHit': 16, 'MH_KICK': 24, 'Unarmed_Melee_Attack_Kick': 24, 'Hit_Light': 16, 'Hit_Heavy': 20, 'Dodge_Forward': 30, 'Dodge_Left': 18, 'Dodge_Backward': 18, 'MH_JUMP_START': 12, 'MH_JUMP_AIR': 12, 'MH_JUMP_LAND': 24,
        'Jump_Full_Short': 24, 'Spellcast_Raise': 28, 'Cheer': 28, 'Death_A': 40}
STATES = {'dn:' + n: dict(clip=n, n=c) for n, c in (('Idle', 12), ('MH_WALK', 20), ('MH_RUN', 16))} | {'up:' + n: dict(clip=n, n=c) for n, c in (CALM | {'Sword_Idle': 12} | SHOT | SWAT | KEEP).items()} | {'draw': dict(clip='Idle', n=30)}
TOUCH = {'arrow': ('handR', 'handL'), 'trial-arrow': ('handR', 'handL')}

# ---------- 弓的形狀 ----------
TURN, BRACE, TIP = 12, .195, .531      # 弓面比前臂偏外 12 度，弦才不會刮到前臂；弦離握把；弓弦端點高度
LIFT, SIDE_X = .076, .038      # 箭搭在拳頭上緣、弓把側面
def ln(deg): a = R(deg); return np.column_stack(((-np.cos(a), -np.sin(a), 0), (0, 0, 1), (-np.sin(a), np.cos(a), 0)))
G = mat(ln(TURN), PALM)      # 弓相對左手骨（弓：Y＝上弓臂，Z＝射出方向）
HOOK = V3(-.046, .092, .004)      # 右手勾弦處（右手骨座標）：食指與中指之間
def HELD(kit, W, n): return W['LeftHand'] @ G if n == 'trial-bow' else kit.hang(W, n)
YS = np.linspace(-.55, .55, 9); LIMB = [((0, a, -.33 * a * a * 1.9), (0, b, -.33 * b * b * 1.9)) for a, b in zip(YS, YS[1:]) if max(abs(a), abs(b)) > .16]
def tubes(M, L, r): return [[*(M[:3, :3] @ V3(*a) + M[:3, 3]), *(M[:3, :3] @ V3(*b) + M[:3, 3]), r] for a, b in L]
WOOD = tubes(G, LIMB, .03); CORD = tubes(G, [((0, a, -BRACE), (0, b, -BRACE)) for a, b in ((-.53, -.25), (-.25, 0), (0, .25), (.25, .53))], .006)

FULL = dict(n=(-.152, -.14, .03), a=(0, -.03, 1), cant=-35, draw=.46)      # 滿弓：弦離兩肩中點、射向、弓頂往角色右邊斜幾度、拉距
READY = dict(n=(-.14, -.16, .095), a=(.02, -.18, .97), cant=-66, draw=.28)      # 待機：箭搭在弦上，斜指前下方
REACH = .405


def aimed(W, k, draw=None):
    """滿弓程度 k（0＝待機，1＝滿弓）→ 箭尾、射向、弓的矩陣（角色座標）"""
    m = lambda x: V3(*np.atleast_1d(READY[x])) * (1 - k) + V3(*np.atleast_1d(FULL[x])) * k; c = (W['LeftArm'][:3, 3] + W['RightArm'][:3, 3]) / 2; L = W['LeftArm'][:3, 3]; N0 = c + m('n'); A = nz(m('a')); t = R(float(m('cant')[0])); up = V3(np.sin(t), np.cos(t), 0); Y = nz(up - A * (up @ A)); X = np.cross(Y, A)
    M = ry(max(0., chest(W) + 40) * (1 - k)); N0 = c + M @ (N0 - c); A = M @ A; X = M @ X; Y = M @ Y      # 胸口還沒轉過來時，跟著胸口指向左邊，轉正了才對準前方
    v = L - N0; d0 = v @ A; far = d0 + np.sqrt(max(.01, REACH ** 2 - (v @ v - d0 * d0))); d = min(float(m('draw')[0]) if draw is None else draw, far); return N0, A, mat(np.column_stack((X, Y, A)), N0 + A * d - Y * LIFT - X * SIDE_X)


def left_goal(W, B, w=1, skin=None, pull=3):
    """左手：弓把與弓的方向照 B"""
    g = Goal(body(W, .02).c).at(PALM, B[:3, 3], pull * w).aim(G[:3, 2], B[:3, 2], .8 * w).aim(G[:3, 1], B[:3, 1], .5 * w).fore(3); return g


def hand_goal(W, N0, A, up, elbow=None, w=1):
    """右手：勾弦處在 N0、手指朝射向、手肘在箭的延長線上"""
    g = Goal(body(W, .02).c).at(HOOK, N0, 3.2).aim((0, 1, 0), A, .4 * w).aim((0, 0, 1), up, .25 * w).fore(2)
    if elbow is not None: g.elbow(elbow, 1.1 * w)
    return g


LARM = [dict(φ=60, a=10, r=20, b=30, p=0, d=0, e=0), dict(φ=30, a=30, r=20, b=60, p=-10, d=0, e=0), dict(φ=70, a=-20, r=40, b=40, p=0, d=0, e=0), dict(φ=0, a=50, r=10, b=50, p=-20, d=0, e=0), dict(φ=20, a=90, r=0, b=30, p=-30, d=0, e=0)]
RARM = [dict(φ=20, a=60, r=60, b=120, p=0, d=0, e=0), dict(φ=0, a=80, r=70, b=130, p=-20, d=0, e=0), dict(φ=-20, a=40, r=40, b=120, p=0, d=0, e=0), dict(φ=30, a=30, r=40, b=100, p=10, d=0, e=0), dict(φ=60, a=110, r=-60, b=125, p=20, d=0, e=0)]
LEFT = {'Idle': dict(φ=-3, a=25, r=4, b=16, p=-16, d=-14, e=0), 'MH_WALK': dict(φ=(-3, .5), a=26, r=4, b=(18, .3), p=-16, d=-14, e=0), 'MH_RUN': dict(φ=(-8, .3), a=30, r=6, b=(34, .15), p=-16, d=-12, e=0)}
TWIST = -65


def pose(kit, key, spec, F, base):
    clip = spec['clip']; n = spec['n']; loop = clip in LOOP; setup(kit)
    if key == 'draw': return pull_out(kit, F, base)
    if key.startswith('dn:'): return stowed(kit, F, base)
    if clip in CALM: return calm(kit, clip, F, base)
    if clip in SHOT: return shoot(kit, key, clip, F, base)
    if clip == 'Sword_Idle': return finish(kit, F, *hook(kit, F, [0] * len(F), True), loop=True, key=key)
    return other(kit, key, clip, F, base)


def setup(kit):
    if getattr(kit, 'ready', 0): return
    kit.ready = 1; kit.flesh = Flesh(kit, .03, True); W = kit.clips.frames('Idle', 2, False, True)[0]; S = np.linalg.inv(W['Spine2']); c = W['Spine2'][:3, 3]
    kit.stow['trial-bag'] = S @ mat(around(V3(-.86, .5, -.12), V3(0, .15, 1)), c + V3(*QUIVER[kit.sex]))
    kit.stow['trial-bow'] = S @ mat(around(V3(-.62, .78, 0), V3(.12, .0, -1)), c + V3(*SLUNG[kit.sex])); kit.stow['trial-bag'] = shift(kit.stow['trial-bag'], *LAY[kit.sex][0]); kit.stow['trial-bow'] = shift(kit.stow['trial-bow'], *LAY[kit.sex][1]); b = W['Spine2'] @ kit.stow['trial-bag']; kit.stow['trial-arrow'] = S @ mat(b[:3, :3] @ rx(90), b[:3, 3] + b[:3, 1] * .27)      # 箭放在箭袋裡（箭頭朝下，看不見）
LAY = {'m': ((-.03, -.045, -.042, 6, 0), (0, 0, -.042)), 'f': ((-.06, -.06, -.052, 0, 0), (0, 0, -.06, -6, 0))}      # 箭袋、弓再挪一點：讓開披肩與女角的頭髮
QUIVER = {'m': (-.1, .0, -.24), 'f': (-.1, -.01, -.235)}
SLUNG = {'m': (.23, -.28, -.345), 'f': (.23, -.29, -.355)}


def calm(kit, clip, F, base):
    m = mean_of(base); spec = LEFT.get(clip, LEFT['MH_WALK']); out = []; L_ = nudge_left(kit, F, [carry(b, m, 'L', spec) for b in base], clip in LOOP)
    R_ = [{**b['R'], 'a': b['R']['a'] + 4, 'φ': b['R']['φ'] * (.7 if b['R']['φ'] < 0 else 1)} for b in base]
    if clip == 'MH_RUN': R_ = mind_bag(kit, F, R_, True)
    for W, r, l in zip(F, R_, L_): q = {'L': l, 'R': r}; w = put(W, q, kit.sex); out.append(done(kit, w, q, (1, .25)))
    return out


def nudge_left(kit, F, L_, loop, ground=True, times=2, **kw):
    skin = [kit.flesh.at(W, 'trunk', 'leg', 'head', 'cloak') for W in F]; tips = np.array([(0, y, z) for y, z in ((.576, -.2), (-.576, -.2), (.4, -.1), (-.4, -.1))]) @ G[:3, :3].T + G[:3, 3]
    return nudge(kit, F, 'L', L_, lambda i, g, H: g.tube(WOOD, close_to(skin[i], WOOD, H, .1), 10, .014).tube(CORD, close_to(skin[i], CORD, H, .06), 6, .012).above(tips, 5, .03), WRIST, loop=loop, wrist=WRIST, times=times, **{'keep': .05, **kw})


def mind_bag(kit, F, R_, loop=False):
    """右手照原動作擺動時，手肘往後不撞箭袋"""
    def clear(i, g, H): b = kit.hang(F[i], 'trial-bag'); g.caps = arr(np.vstack((g.caps, [[*(b[:3, 3] - b[:3, 1] * .28), *(b[:3, 3] + b[:3, 1] * .28), .066]]))); g.fore(8, .06, 8)
    return nudge(kit, F, 'R', R_, clear, {'d': (-45, 45), 'e': (-45, 45), 'φ': (-120, 180), 'a': (-60, 180), 'r': (-181, 181), 'p': (-120, 120)}, keep=.05, loop=loop)


def done(kit, w, q, close, arrow=None, nock=False, base=None, carried=False):
    """一格：箭 arrow＝角色座標的矩陣（None＝收在箭袋裡看不見）"""
    p = Pose(w, q, {'trial-bow': ('L', w['LeftHand'] @ G), 'trial-bag': (None, kit.hang(w, 'trial-bag')), 'trial-arrow': ('R' if carried else None, kit.hang(w, 'trial-arrow') if arrow is None else arrow)}, close, base); p.show = arrow is not None; p.nock = bool(nock); return p


def hook(kit, F, K, loop=False):
    """左右手照滿弓程度 K（每格一個數）擺好，右手一直勾著弦。回傳兩手角度"""
    T = [aimed(W, k) for W, k in zip(F, K)]
    L_, e = trail(kit, F, 'L', lambda i: left_goal(F[i], T[i][2]), LARM, limit={**SHO, **WRIST}, keep=.015, loop=loop); L_ = nudge_left(kit, F, flat(F, L_, 'L', kit.sex, 1, loop, WRIST), loop, times=1)
    R_, f = trail(kit, F, 'R', lambda i: hand_goal(F[i], T[i][0], T[i][1], T[i][2][:3, 1], T[i][0] - T[i][1] * .27 + V3(-.03, .0, 0)), RARM, limit={**SHO, **WRIST, 'p': (-86, 86)}, keep=.015, loop=loop); print('左手誤差', max(e), '右手誤差', max(f)); R_ = flat(F, R_, 'R', kit.sex, 1, loop, WRIST); return (close_loop(L_), close_loop(R_)) if loop else (L_, R_)


def nocked(w):
    """箭尾在右手勾弦處，箭身搭在弓把側面、拳頭上緣"""
    t = w['RightHand'][:3, :3] @ HOOK + w['RightHand'][:3, 3]; B = w['LeftHand'] @ G; rest = B[:3, 3] + B[:3, 1] * LIFT + B[:3, 0] * SIDE_X; return mat(around(B[:3, 1], rest - t), t)


def finish(kit, F, L_, R_, loop=False, key='', close=.86, base=None):
    out = []
    for i, (W, l, r) in enumerate(zip(F, L_, R_)): q = {'L': l, 'R': r}; w = put(W, q, kit.sex); out.append(done(kit, w, q, (1, close), nocked(w), True, base[i] if base else None))
    return out


DOWN = (-.35, -.86, .3)
def swing(b, k):
    """箭抽出箭袋後先垂在右手外側，再往前指到弦上，箭身不掃過背和肩"""
    c = nz(V3(*DOWN)); return arc(c, b, ease((k - .32) / .6))


def shoot(kit, key, clip, F0, base):
    """拉弓 → 放箭（命中前 0.035 秒）→ 右手往後鬆開 → 到箭袋取箭 → 回到弦上"""
    n = len(F0) - 1; dur = kit.clips.dur(clip); hit = HIT[clip]; sec = [i / n * dur for i in range(n + 1)]; rel = hit - .035; pullt = max(.02, rel - .17)
    F = [square(kit, W, TWIST) if 1 else W for W in F0]; F = [blend_body(kit, a, b, ease(t / max(.05, min(.12, rel * .6))) * (1 - ease((t - max(rel + .22, dur * .62)) / max(.05, dur * .38)))) for a, b, t in zip(F0, F, sec)]
    K = [ease((t - pullt) / max(.05, rel - .03 - pullt)) * (1 - ease((t - rel - .14) / .26)) for t in sec]; T = [aimed(W, k) for W, k in zip(F, K)]
    L_, e = trail(kit, F, 'L', lambda i: left_goal(F[i], T[i][2]), LARM, limit={**SHO, **WRIST}, keep=.015); L_ = flat(F, nudge_left(kit, F, flat(F, L_, 'L', kit.sex, 9, False, WRIST), False, times=1), 'L', kit.sex, 2, False, WRIST)
    # 右手路線
    L_ = [{**q, 'b': max(q['b'], 4.)} for q in L_]      # 手肘不反折
    ir = next(i for i, t in enumerate(sec) if t >= rel); Nr, Ar = T[ir][0], T[ir][1]; grab, back = rel + .24, rel + .46; bag = lambda W: (lambda b: b[:3, 3] + b[:3, 1] * .42)(kit.hang(W, 'trial-bag'))
    def spot(i):
        t = sec[i]; N0, A, B = T[i]
        if t <= rel + 1e-6: return N0, A, B[:3, 1], 1, N0 - A * .27 + V3(-.03, 0, 0)
        p = way([(rel, Nr), (rel + .07, Nr - Ar * .1 + V3(-.05, .01, 0)), (grab, bag(F[i])), (back, N0)], t); w = bump(t, grab, back, 9, 10); return p, A, B[:3, 1], (1 - ease((t - rel) / .08)) * .6 + w * .8, None
    def right(i):
        p, A, up, w, e_ = spot(i); g = hand_goal(F[i], p, A, up, e_, max(.05, w))
        if sec[i] > rel: b = kit.hang(F[i], 'trial-bag'); g.caps = arr(np.vstack((g.caps, [[*(b[:3, 3] - b[:3, 1] * .28), *(b[:3, 3] + b[:3, 1] * .24), .075]]))); g.fore(6, .045, 7)      # 前臂不穿過箭袋
        return g
    R_, f = trail(kit, F, 'R', right, RARM, limit={**SHO, **WRIST}, keep=.015); R_ = flat(F, R_, 'R', kit.sex, 9, False, WRIST); free = [bump(t, rel + .04, rel + .12, back - .08, back) for t in sec]; M_ = mind_bag(kit, F, R_); R_ = flat(F, [blendarm(W, a_, b_, f_, 'R', kit.sex) if f_ > 0 else a_ for W, a_, b_, f_ in zip(F, R_, M_, free)], 'R', kit.sex, 2, False, WRIST)      # 前臂再讓開箭袋一次
    print(key, '左手誤差', max(e), '右手誤差', max(f), '拉距', round(float(np.linalg.norm(T[ir][2][:3, 3] - Nr)), 2)); out = []
    fly = None
    for i, W in enumerate(F):
        t = sec[i]; q = {'L': L_[i], 'R': R_[i]}; w = put(W, q, kit.sex); a = None; on = False; c = .86
        if t < rel - 1e-6: a = nocked(w); on = True; fly = a
        elif (t - rel) * 24 < 2.4: a = fly.copy(); a[:3, 3] += a[:3, 2] * (.12 + (t - rel) * 24) + (w['LeftHand'] @ G)[:3, 1] * .03; c = .86 - .6 * ease((t - rel) / .05)
        elif t >= grab + .16 * (back - grab):      # 手離開箭袋口才看得到箭
            H = w['RightHand']; tail = H[:3, :3] @ HOOK + H[:3, 3]; b = kit.hang(w, 'trial-bag'); B = w['LeftHand'] @ G; k = ease((t - grab) / (back - grab)); goal = nocked(w); a = mat(around(B[:3, 1], swing(goal[:3, 2], k)), tail); on = t >= back - 1e-6
        if t > rel + .05: c = .26 + .6 * ease((t - grab + .1) / .1)
        out.append(done(kit, w, q, (1, c), a, on, F0[i], a is not None and t >= grab - 1e-6))
    return out


# 弓臂揮擊與持弓：左手相對兩肩中點、上弓臂方向、弓面方向（胸口座標）
HIT_AT = {k: HIT[k] for k in SWAT}
SWAT_KEYS = lambda h: [(0, (.06, -.2, .3), (-.3, .75, .55), (.3, -.2, 1)), (h * .38, (-.08, -.12, .3), (-.68, .42, .52), (.55, 0, .83)), (h, (.16, -.1, .4), (.1, .35, .93), (1, 0, -.1)), (min(.9, h + .14), (.3, -.12, .28), (.6, .5, .62), (.75, -.1, -.3)), (1, (.1, -.17, .36), (-.35, .72, .6), (.2, -.3, .93))]
RECOIL = [(u, (x, -.1 - (x - .04) * .55, z), (-.75, .64, .06), (.05, 0, 1)) for u, x, z in ((0, .04, .41), (.12, .16, .33), (.7, .16, .33), (1, .06, .41))]      # 格擋受擊：往後仰時弓往左外側讓，不壓到臉和肩
GUARD = [(0, (.04, -.09, .41), (-.75, .64, .06), (.05, 0, 1)), (1, (.04, -.09, .41), (-.75, .64, .06), (.05, 0, 1))]
HOLD_ = [(0, (.27, -.28, .16), (-.1, .72, .68), (.15, -.65, .72)), (1, (.27, -.28, .16), (-.1, .72, .68), (.15, -.65, .72))]
HURT = [(u, (.35, -.27, .2), (.45, .56, .7), (.1, -.7, .7)) for u in (0, 1)]      # 受擊彎腰時弓離身體遠一點
TUCK = [HOLD_[0], (.13, (.16, .1, .33), (-.95, .0, .3), (.3, -.15, .94)), (.72, (.16, .1, .33), (-.95, .05, .3), (.3, -.15, .94)), (1, (.13, .02, .36), (-.91, .36, .2), (.17, -.12, .98))]      # 起身時腿還彎著，弓留在身前，等接到下一個動作才放下。翻滾：弓橫抱在臉前，整圈不碰地、不碰膝蓋


def other(kit, key, clip, F, base):
    n = len(F) - 1; loop = clip in LOOP; h = HIT.get(clip, 0) / kit.clips.dur(clip); keys = SWAT_KEYS(h) if clip in SWAT else RECOIL if clip == 'Sword_BlockHit' else GUARD if 'Block' in clip else TUCK if clip == 'Dodge_Forward' else HURT if 'Hit' in clip else HOLD_
    with Frame(clip) as turn:
        base = [angles(W, kit.sex) for W in F]
        def frame(i):
            W = F[i]; u = i / n; T = np.eye(3) if 'Block' in clip else turn(W['Spine2']); c = (W['LeftArm'][:3, 3] + W['RightArm'][:3, 3]) / 2; f = lambda j: way([(k[0], k[j]) for k in keys], u); return mat(T @ around(f(2), f(3)), c + T @ f(1))
        B = [frame(i) for i in range(n + 1)]; LOW = {'a': (-45, 80), 'p': (-15, 95)} if clip == 'Dodge_Forward' else {}      # 翻滾時手肘朝下，和待機同一種擺法，起身時弓不會繞一大圈
        L_, e = trail(kit, F, 'L', lambda i: Goal(body(F[i], .02).c).at(PALM, B[i][:3, 3], 2.5).aim(G[:3, 1], B[i][:3, 1], .5).aim(G[:3, 2], B[i][:3, 2], .25).fore(4), LARM, limit={**SHO, **WRIST, **LOW}, keep=.02, loop=loop); L_ = nudge_left(kit, F, flat(F, L_, 'L', kit.sex, 3, loop, WRIST), loop); L_ = flat(F, L_, 'L', kit.sex, 4, False, WRIST) if clip in SWAT else L_
        near_side = clip in SWAT or clip in ('Sword_Block', 'Sword_BlockHit')
        fold = clip == 'Dodge_Forward'      # 翻滾：右手也收在右肋前，不和弓打結
        if near_side or fold:      # 右手握著一枝箭收在右肋旁
            def rest(i): W = F[i]; T = np.eye(3) if 'Block' in clip else turn(W['Spine2']); c = (W['LeftArm'][:3, 3] + W['RightArm'][:3, 3]) / 2; return Goal(body(W, .03).c).at(HOOK, c + T @ (V3(-.12, -.22, .2) if 'Block' in clip else V3(-.13, -.2, .17) if fold else V3(-.22, -.2, .14)), 2.5).aim((0, 1, 0), T @ nz(V3(.4, .12, .9)), .3).aim((0, 0, 1), T @ nz(V3(-.2, .9, .3)), .2).fore(4)
            R_, f = trail(kit, F, 'R', rest, RARM, limit={**SHO, **WRIST}, keep=.02, loop=loop); R_ = flat(F, R_, 'R', kit.sex, 2, loop, WRIST)
        else:
            lim = {**SHO, **WRIST}; R_ = flat(F, mind_bag(kit, F, straight(kit, F, base, 'R', clip, keep=.03)[0], loop), 'R', kit.sex, 1, loop, WRIST)
        out = []
        for i, W in enumerate(F):
            q = {'L': L_[i], 'R': R_[i]}; w = put(W, q, kit.sex); a = None
            if near_side: H = w['RightHand']; d = nz(H[:3, 1] * .8 - H[:3, 2] * .55); a = mat(around(H[:3, 2], d), H[:3, :3] @ HOOK + H[:3, 3] - d * .1)
            out.append(done(kit, w, q, (1, .8 if near_side else .4), a, carried=near_side))
    print(key, '左手誤差', max(e)); return out


def stowed(kit, F, base):
    """收起：照原動作走，手往後甩時少甩一點，不碰到背後的弓"""
    out = []
    for W, b in zip(F, base):
        q = {s: dict(b[s]) for s in 'LR'}
        for s in 'LR':
            if q[s]['φ'] < 0: q[s]['φ'] *= .6
            q[s]['a'] += 5
        w = put(W, q, kit.sex); p = done(kit, w, q, (.25, .25)); p.gear['trial-bow'] = (None, kit.hang(w, 'trial-bow')); out.append(p)
    return out


GRAB = .36


def clear_out(kit, F, L, bow):
    """抽弓途中：弓臂不穿過腿、軀幹、頭髮，前臂不穿過箭袋（頭兩格手剛握住，不動）。bow(i, 手骨)＝那一格弓的位置"""
    skin = kit.flesh.at(F[0], 'trunk', 'leg', 'head', 'cloak'); b = kit.hang(F[0], 'trial-bag'); box = [*(b[:3, 3] - b[:3, 1] * .3), *(b[:3, 3] + b[:3, 1] * .3), .062]
    def clear(i, g, H): f = ease((i - .5) / 4); wood = tubes(np.linalg.inv(H) @ bow(i, H), LIMB, .03); g.tube(wood, close_to(skin, wood, H, .12), 9 * f, .025); g.caps = arr(np.vstack((g.caps, [box]))); g.fore(6, .05, 7)
    return flat(F, nudge(kit, F, 'L', L, clear, {'d': (-30, 36), 'e': (-45, 45)}, keep=.05, times=4), 'L', kit.sex, 2)


def pull_out(kit, F, base):
    """左手到背後腰側握住弓把（.36）→ 弓從左側繞出來 → 垂到身側。收起就是倒著播"""
    C = kit.clips.frames('Idle', 12, True, True); end = pose(kit, 'up:Idle', dict(clip='Idle', n=12), C, [angles(W, kit.sex) for W in C])[0].q; W = F[0]; n = len(F) - 1; hull = Body(W, -.01); c = W['Spine2'][:3, 3]; b0 = kit.hang(W, 'trial-bow'); E = put(W, end, kit.sex); b1 = E['LeftHand'] @ G; nodes = np.linspace(GRAB, 1, 18)
    ASK = .09 if kit.sex == 'f' else .08      # 試算過多條路線，這條全程不碰頭髮、披肩、手臂、箭袋
    OUT = .1 if kit.sex == 'f' else .08      # 女角頭髮較蓬，弓離身體遠一點繞出來
    path = settle(lambda u: mat(turnway([(GRAB, b0[:3, :3]), (.58, around(V3(.05 + OUT * 3 + (.12 if kit.sex == 'f' else 0), .97, -.12), V3(.4, -.05, -.9))), (1, b1[:3, :3])], u), way([(GRAB, b0[:3, 3]), (.5, c + V3(.36 + OUT + ASK, -.28, -.3)), (.62, c + V3(.44 + OUT + ASK, -.24, -.17)), (.78, c + V3(.44 + ASK * .5, -.2, -.0)), (1, b1[:3, 3])], u)), GRAB, 1)
    b = kit.hang(W, 'trial-bag'); box = [*(b[:3, 3] - b[:3, 1] * .3), *(b[:3, 3] + b[:3, 1] * .3), .062]
    def grab(u): g = Goal(hull.c).at(PALM, path(u)[:3, 3], 5).aim(G[:3, 1], path(u)[:3, 1], .45).aim(G[:3, 2], path(u)[:3, 2], .35); g.caps = arr(np.vstack((g.caps, [box]))); return g.fore(6, .05, 7)      # 前臂不穿過箭袋
    L_ = chase(kit, W, 'L', nodes, grab, [dict(φ=-35, a=30, r=50, b=60, p=20, d=0, e=0), dict(φ=-45, a=20, r=70, b=80, p=40, d=0, e=0), dict(φ=-20, a=40, r=30, b=40, p=0, d=0, e=0)], limit={**SHO, 'd': (-30, 36), 'e': (-45, 45)}); print('取弓誤差', max(x[2] for x in L_)); Q = []; out = []
    for i in range(n + 1): u = i / n; l = at_time(L_, u) if u >= GRAB else blendarm(W, base[0]['L'], L_[0][1], ease(u / GRAB), 'L', kit.sex); Q.append(blendarm(W, l, end['L'], ease((u - .85) / .15), 'L', kit.sex) if u > .85 else l)
    g0 = int(np.ceil(GRAB * n - 1e-6)); Q = flat(F[:g0 + 1], Q[:g0 + 1], 'L', kit.sex, 3)[:-1] + flat(F[g0:], Q[g0:], 'L', kit.sex, 14); w0 = put(W, {'L': Q[g0], 'R': base[0]['R']}, kit.sex); [Q[i].update(a=Q[i]['a'] + 12 * bump(i / n, .6, .78, .88, 1)) for i in range(n + 1)]
    def bow(u, H): P_ = path(u); P_[:3, 3] = palm(H, 'L') + (b0[:3, 3] - palm(w0['LeftHand'], 'L')) * (1 - ease((u - GRAB) / .2)); return mix({0: P_}, {0: H @ G}, ease((u - .66) / .34))[0]      # 弓照安全的路線轉出來（弓把是圓的，可在掌心裡轉一點），快放下時才完全照手的方向
    Q = Q[:g0] + clear_out(kit, F[g0:], Q[g0:], lambda i, H: bow((g0 + i) / n, H))
    for i in range(n + 1):
        u = i / n; q = {'L': Q[i], 'R': blendq({'R': base[0]['R']}, {'R': end['R']}, ease(u))['R']}; w = put(W, q, kit.sex); c_ = max(.25, ease((u - GRAB + .1) / .1)); p = done(kit, w, q, (c_, .25))
        p.gear['trial-bow'] = ('L', bow(u, w['LeftHand'])) if i >= g0 else (None, kit.hang(w, 'trial-bow')); out.append(p)
    return out
