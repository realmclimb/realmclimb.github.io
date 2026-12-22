"""雙刀。照製作人給的圖：站＝兩腳打開、身體略側，兩臂離身、手肘微彎，右刀在後左刀在前，刀尖朝外往下；
走＝手臂小幅前後擺、刀尖朝下外；跑＝手腳相反的大擺臂，往後的刀順著前臂拖、往前的刀尖朝前上，上身前傾。
握法全部是斜握（刀柄從食指根斜到掌根，SLANT 度），手腕只折一點，刀就能順著前臂往外延伸。戰鬥待機：右刀拖後、左刀在前護身。
三連擊：第一刀右手（遊戲原動作），第二刀左手（鏡射第一刀），第三刀雙手一起劈下。其他片段：右手照原動作，左手照原動作握刀。"""
from engine import *
GEAR = ('right', 'left')
HAND = {'trial-right': 'R', 'trial-left': 'L'}
EDGE = {'R': -90, 'L': 90}      # 揮砍沿指尖方向走，刀刃（弧外側）要朝指尖
HELD = lambda kit, W, n: kit.held(W, HAND[n], turn=rz(EDGE[HAND[n]]))
ROLL = {'trial-right': 180, 'trial-left': 180}      # 收起時翻一面，抽出後不用在手裡轉大半圈
UP = {'Idle': 12, 'Sword_Idle': 12, 'MH_WALK': 20, 'MH_RUN': 16, 'MH_A1': 24, 'MH_A2': 24, 'MH_A3': 30}
STATES = {'up:' + n: dict(clip=n, n=c, up=1) for n, c in UP.items()}
STATES |= {'dn:MH_WALK': dict(clip='MH_WALK', n=20), 'dn:MH_RUN': dict(clip='MH_RUN', n=16)}
STATES['draw'] = dict(clip='Idle', n=30, up=0)
STOW = {'trial-right': (0, .1, -.055), 'trial-left': (0, .1, -.05)}      # 往後移一點，跑步時才不會碰到大腿
HIT = {'MH_A1': .188, 'MH_A2': .26, 'MH_A3': .336}


def mirror(kit, src, dst, n):
    """另一隻手的出刀：拿右手那一刀的角度，依命中時刻對齊時間"""
    B = [angles(W, kit.sex)['R'] for W in kit.clips.frames(src, 30)]; h0, d0, h1, d1 = HIT[src], kit.clips.dur(src), HIT[dst], kit.clips.dur(dst); out = []
    for i in range(n + 1):
        t = i / n * d1; x = (t / h1 * h0 if t <= h1 else h0 + (t - h1) / (d1 - h1) * (d0 - h0)) / d0 * 30; j = min(29, int(x))
        out.append({k: B[j][k] + ((B[j + 1][k] - B[j][k] + 180) % 360 - 180) * (x - j) for k in KEYS})
    return out


SLANT = 30
STEP = {'feet': {'L': (.19, .15, 14), 'R': (-.2, -.15, 58)}, 'yaw': -20, 'twist': -8, 'fwd': 3}
#          φ    a   r   b    p   d   e    順序同 arm.KEYS
STAND = {'R': (-33, 32, 2, 20, 4, 18, 0), 'L': (0, 35, -2, 22, -34, 18, 0)}
# 走：右手的一圈（左手差半圈）。前擺到底、往回擺、後擺到底、往前擺
WALK = [(.25, (2, 25, 4, 21, -14, 16, 0)), (.5, (-11, 24, 2, 18, -14, 12, 0)), (.75, (-27, 25, 0, 13, -16, 18, 0)), (0, (-15, 24, 2, 17, -14, 18, 0))]
# 跑：前擺手肘彎、拳頭到胸前；後擺手臂往後伸、掌心轉向前下，刀順著前臂拖。往回擺時刀尖慢半拍
RUN = [(.10, (26, 42, -32, 86, -42, 15, 0)), (.34, (-14, 29, -8, 58, -32, 4, 0)), (.61, (-62, 33, -8, 15, -58, 18, 0)), (.86, (-24, 32, -6, 48, -40, 20, 0))]


def calm(kit, key, F, base, n):
    """站、走、跑"""
    out = []; clip = key[3:]; mean = {s: {k: float(np.mean([b[s][k] for b in base[:-1]])) for k in KEYS} for s in 'LR'}
    for i, W0 in enumerate(F):
        u = i / n; q = {}
        if clip == 'Idle': W = stance(kit, W0, **STEP)
        else: W = lean(kit, W0, *((18, 0) if clip == 'MH_RUN' else (3, 0)))
        for s, k in SIDE.items():
            if clip == 'Idle':      # 呼吸：手臂照原動作微動，刀尖再小幅晃，左右差四分之一拍，不會兩把一起動
                a = dict(zip(KEYS, STAND[s])); a['φ'] += base[i][s]['φ'] - mean[s]['φ']; a['b'] += base[i][s]['b'] - mean[s]['b']; t = 2 * np.pi * (u + (.27 if s == 'L' else 0)); a['d'] += 1.6 * np.sin(t) - 1.6; a['p'] += 2.2 * np.sin(t - .8); a['a'] += .8 * np.sin(t - 1.6)
            else: a = dict(zip(KEYS, map(float, cycle(WALK if clip == 'MH_WALK' else RUN, u + (.5 if s == 'L' else 0)))))
            if s == 'L' and clip != 'Idle': a['a'] += 3; a['p'] -= 5; a['b'] += 4      # 左右不要完全一樣
            q[s] = a
        w = put(W, q, kit.sex); out.append(Pose(w, q, hands(kit, w, SLANT), (1, 1), W0))
    return out


def hands(kit, w, tilt): return {n: (s, kit.held(w, s, tilt, turn=rz(EDGE[s]))) for n, s in HAND.items()}


def pose(kit, key, spec, F, base):
    n = spec['n']; clip = spec['clip']; out = []
    if key == 'draw': return draw(kit, F, base)
    if key in ('up:Idle', 'up:MH_WALK', 'up:MH_RUN'): return calm(kit, key, F, base, n)
    if key.startswith('dn:'):      # 收起：照原動作走，只是手少往後甩一點，不碰到腰後的刀
        for i, W in enumerate(F):
            q = {s: dict(base[i][s]) for s in 'LR'}
            for s in 'LR':
                if q[s]['φ'] < 0: q[s]['φ'] *= .55
                q[s]['a'] += 9
            w = put(W, q, kit.sex); out.append(Pose(w, q, {n: (None, kit.hang(w, n)) for n in kit.stow}, (.25, .25)))
        return out
    mean = {s: {k: float(np.mean([b[s][k] for b in base[:-1]])) for k in KEYS} for s in 'LR'}
    done = []; left = mirror(kit, 'MH_A1', 'MH_A2', n) if clip == 'MH_A2' else mirror(kit, 'MH_A3', 'MH_A3', n) if clip == 'MH_A3' else None
    wide = 5 if kit.sex == 'f' else 0      # 女角髖部較寬，刀往外一點
    for i, W in enumerate(F):
        q = {s: dict(base[i][s]) for s in 'LR'}; tilt = {'L': 0, 'R': 0}
        for s in 'LR':
            sw = lambda k, bias, gain: bias + gain * (base[i][s][k] - mean[s][k])
            if clip == 'Idle': q[s].update({'φ': sw('φ', -9, 1), 'a': 21 + wide, 'r': 2, 'b': 20, 'p': -42, 'd': 32, 'e': 4}); tilt[s] = 26
            if clip == 'MH_WALK': q[s].update({'φ': sw('φ', -15, .55), 'a': 23 + wide, 'r': 4, 'b': sw('b', 22, .35), 'p': -44, 'd': 32, 'e': 4}); tilt[s] = 26
            if clip == 'MH_RUN': q[s].update({'φ': sw('φ', -45, .26), 'a': 29, 'r': 4, 'b': sw('b', 28, .25), 'p': -52, 'd': 33, 'e': 3}); tilt[s] = 28
        if clip == 'Sword_Idle': idle(q, base[i], mean, tilt)
        if left: q['L'] = left[i]
        if clip == 'MH_A3':      # 舉刀時左手照原動作收在身前，劈下前才跟右手一起揮；左刀往外讓，不從臉前劃過
            w = np.sin(np.pi * min(1, i / n / .8)); q['L']['p'] -= 34 * w; q['L']['r'] -= 16 * w; q['L'] = blendarm(W, base[i]['L'], q['L'], ease((i / n - .2) / .22), 'L', kit.sex)
        if clip in HIT: q = dodge(kit, W, q, 'L', .5)      # 右手照原動作，左手讓路
        done.append((W, q, tilt))
    if clip in HIT: smooth(done, 'L', kit.sex)
    for W, q, tilt in done:
        w = put(W, q, kit.sex); out.append(Pose(w, q, {'trial-right': ('R', kit.held(w, 'R', tilt['R'], turn=rz(EDGE['R']))), 'trial-left': ('L', kit.held(w, 'L', tilt['L'], turn=rz(EDGE['L'])))}, (1, 1)))
    return out


def idle(q, b, mean, tilt):
    d = lambda s, k: b[s][k] - mean[s][k]
    q['L'].update({'φ': 36 + d('L', 'φ'), 'a': 40, 'r': -4, 'b': 72 + d('L', 'b'), 'p': -30, 'd': 30, 'e': 4}); tilt['L'] = 10
    q['R'].update({'φ': -24 + d('R', 'φ'), 'a': 40, 'r': 6, 'b': 58 + d('R', 'b'), 'p': -26, 'd': 26, 'e': 2}); tilt['R'] = 14


GRAB, OUT = .36, .6


def draw(kit, F, base):
    """兩手往腰後握住刀柄（.36）→ 沿刀身方向抽出（.6）→ 垂到站姿。進度由遊戲推，收刀就是倒著播"""
    stand = pose(kit, 'up:Idle', dict(clip='Idle', n=12), kit.clips.frames('Idle', 12, True, True), [angles(W, kit.sex) for W in kit.clips.frames('Idle', 12, True, True)])[0].q
    W = F[0]; q0 = base[0]; side = {'R': 'trial-right', 'L': 'trial-left'}; hold, prev = [], None; body = Body(W, -.02)
    for f in np.linspace(0, 1, 7):      # 握住到抽出這一段：掌心與刀的方向都要貼著刀
        q = {}
        for s, n in side.items():
            g = kit.hang(W, n); d = g[:3, 2]; at = g[:3, 3] - d * .3 * ease(f) + np.array((0, 0, .06)) * ease(f); start = prev[s] if prev else dict(φ=-25, a=25, r=50, b=45, p=40, d=0, e=0)
            r, e = solve(W, kit.sex, {s: start}, s, lambda H: np.concatenate(((palm(H[s], s) - at) * 5, (H[s][:3, 2] - d) * .7)), keep=.02, limit={'φ': (-70, 100), 'r': (-60, 95)}); q[s] = r[s]
        hold.append(q); prev = q
    g0 = put(W, hold[0], kit.sex); roll = {s: kit.roll(g0, s, n) for s, n in side.items()}
    keys = [(0, q0), (GRAB, hold[0])] + [(GRAB + (OUT - GRAB) * i / 6, h) for i, h in enumerate(hold)][1:] + [(1, stand)]; out = []; n = len(F) - 1
    for i in range(n + 1):
        u = i / n; q = track([k for k in keys if k[0] <= GRAB] , u) if u <= GRAB else line(keys, u) if u <= OUT else blendq(hold[-1], stand, ease((u - OUT) / (1 - OUT)))
        if u > OUT:
            for s in 'LR': x = np.sin(np.pi * (u - OUT) / (1 - OUT)); q[s]['a'] += 28 * x; q[s]['p'] -= 46 * x      # 轉到站姿時往外繞，刀不從腿上劃過
        w = put(W, q, kit.sex); got = u >= GRAB - 1e-6; k = ease((u - GRAB) / .1) * .97 + .03; tilt = SLANT * ease((u - OUT) / (1 - OUT)); c = ease((u - GRAB + .1) / .1)
        g = {n: (s, kit.held(w, s, tilt, turn=rz(EDGE[s] + ((roll[s] - EDGE[s] + 180) % 360 - 180) * (1 - ease((u - GRAB) / .5))))) if got else (None, kit.hang(w, n)) for s, n in side.items()}; out.append(Pose(w, q, g, (max(.25, c),) * 2))
    return out


def line(keys, u):
    for (t0, a), (t1, b) in zip(keys, keys[1:]):
        if u <= t1: return blendq(a, b, (u - t0) / (t1 - t0))
