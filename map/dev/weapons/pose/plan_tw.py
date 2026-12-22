"""雙刀。站、走、跑：兩臂自然垂在身側往後帶，刀尖朝下、略往後外。戰鬥待機：右刀拖後、左刀在前護身。
三連擊：第一刀右手（遊戲原動作），第二刀左手（鏡射第一刀），第三刀雙手一起劈下。其他片段：右手照原動作，左手照原動作握刀。"""
from engine import *
GEAR = ('right', 'left')
UP = {'Idle': 12, 'Sword_Idle': 12, 'MH_WALK': 20, 'MH_RUN': 16, 'MH_A1': 24, 'MH_A2': 24, 'MH_A3': 30}
STATES = {'up:' + n: dict(clip=n, n=c, up=1) for n, c in UP.items()}
STATES['draw'] = dict(clip='Idle', n=30, up=0)
HIT = {'MH_A1': .188, 'MH_A2': .26, 'MH_A3': .336}


def mirror(kit, src, dst, n):
    """另一隻手的出刀：拿右手那一刀的角度，依命中時刻對齊時間"""
    B = [angles(W, kit.sex)['R'] for W in kit.clips.frames(src, 30)]; h0, d0, h1, d1 = HIT[src], kit.clips.dur(src), HIT[dst], kit.clips.dur(dst); out = []
    for i in range(n + 1):
        t = i / n * d1; x = (t / h1 * h0 if t <= h1 else h0 + (t - h1) / (d1 - h1) * (d0 - h0)) / d0 * 30; j = min(29, int(x))
        out.append({k: B[j][k] + ((B[j + 1][k] - B[j][k] + 180) % 360 - 180) * (x - j) for k in KEYS})
    return out


def pose(kit, key, spec, F, base):
    n = spec['n']; clip = spec['clip']; out = []
    if key == 'draw': return draw(kit, F, base)
    mean = {s: {k: float(np.mean([b[s][k] for b in base[:-1]])) for k in KEYS} for s in 'LR'}
    left = mirror(kit, 'MH_A1', 'MH_A2', n) if clip == 'MH_A2' else mirror(kit, 'MH_A3', 'MH_A3', n) if clip == 'MH_A3' else None
    for i, W in enumerate(F):
        q = {s: dict(base[i][s]) for s in 'LR'}; tilt = {'L': 0, 'R': 0}
        for s in 'LR':
            sw = lambda k, bias, gain: bias + gain * (base[i][s][k] - mean[s][k])
            if clip == 'Idle': q[s].update({'φ': sw('φ', -9, 1), 'a': 21, 'r': 2, 'b': 20, 'p': -42, 'd': 32, 'e': 4}); tilt[s] = 26
            if clip == 'MH_WALK': q[s].update({'φ': sw('φ', -15, .55), 'a': 23, 'r': 4, 'b': sw('b', 22, .35), 'p': -44, 'd': 32, 'e': 4}); tilt[s] = 26
            if clip == 'MH_RUN': q[s].update({'φ': sw('φ', -45, .26), 'a': 24, 'r': 4, 'b': sw('b', 28, .25), 'p': -52, 'd': 33, 'e': 3}); tilt[s] = 28
        if clip == 'Sword_Idle': idle(q, base[i], mean, tilt)
        if left: q['L'] = left[i]
        if clip == 'MH_A3':      # 雙刀一起劈下時左刀往外讓，不從臉前劃過
            w = np.sin(np.pi * min(1, i / n / .8)); q['L']['p'] -= 34 * w; q['L']['r'] -= 16 * w
        w = put(W, q, kit.sex); out.append(Pose(w, q, {'trial-right': ('R', kit.held(w, 'R', tilt['R'])), 'trial-left': ('L', kit.held(w, 'L', tilt['L']))}, (1, 1)))
    return out


def idle(q, b, mean, tilt):
    d = lambda s, k: b[s][k] - mean[s][k]
    q['L'].update({'φ': 36 + d('L', 'φ'), 'a': 40, 'r': -4, 'b': 72 + d('L', 'b'), 'p': -30, 'd': 30, 'e': 4}); tilt['L'] = 10
    q['R'].update({'φ': -24 + d('R', 'φ'), 'a': 40, 'r': 6, 'b': 58 + d('R', 'b'), 'p': -26, 'd': 26, 'e': 2}); tilt['R'] = 14


def draw(kit, F, base):
    """收刀位置 → 兩手反手握住刀柄 → 抽出 → 站姿。進度 0～1 由遊戲推"""
    return None
