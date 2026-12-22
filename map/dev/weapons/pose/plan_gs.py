"""雙手劍。收起：手臂完全照遊戲原動作，只有走路時左手少往後擺（劍身在左後方）。
站、走、跑：右手把劍扛在右肩，左手自然擺動。戰鬥待機與出招：雙手握柄，劍的方向照原動作的右手，兩手一起往身體中線靠，左手才握得到。"""
from engine import *
GEAR = ('sword',)
CARRY = {'Idle': 12, 'MH_WALK': 20, 'MH_RUN': 16}
TWO = {'MH_A1': 24, 'MH_A2': 24, 'MH_A3': 30, 'MH_HV': 40, 'MH_THRUST': 24, 'MH_JUDGE': 34, 'MH_REAP': 30, 'MH_SPIN': 28, 'MH_KICK': 24, 'MH_TURN': 20,
       'Sword_Block': 12, 'Sword_BlockHit': 10, 'Hit_Light': 12, 'Hit_Heavy': 18, 'Dodge_Forward': 24, 'Dodge_Left': 18, 'Dodge_Backward': 18,
       '1H_Melee_Attack_Slice_Diagonal': 18, '1H_Melee_Attack_Slice_Horizontal': 18, '1H_Melee_Attack_Chop': 22, '1H_Melee_Attack_Stab': 20}
STATES = {'dn:MH_WALK': dict(clip='MH_WALK', n=20)} | {'up:' + n: dict(clip=n, n=c) for n, c in CARRY.items()} | {'up:Sword_Idle': dict(clip='Sword_Idle', n=12)} | {'up:' + n: dict(clip=n, n=c) for n, c in TWO.items()}
LEFT = -.148      # 左掌在劍柄上的位置（相對右掌，沿劍身方向，公尺）


def centre(W): return (W['LeftArm'][:3, 3] + W['RightArm'][:3, 3]) / 2


def grip(H):
    """左掌要落在劍柄上，而且兩手的拇指都朝劍尖"""
    a = H['R'][:3, 2]; return np.concatenate(((palm(H['L'], 'L') - palm(H['R'], 'R') - a * LEFT) * 6, aim(H['L'], a) * .5))


def pose(kit, key, spec, F, base):
    clip = spec['clip']; out = []; prev = None; n = spec['n']
    for i, W in enumerate(F):
        T = yaw(W['Spine2']); q = {s: dict(base[i][s]) for s in 'LR'}; two = clip not in CARRY
        if key.startswith('dn:'):      # 收起：大劍的劍身在左後方，左手少往後擺一點
            if q['L']['φ'] < 0: q['L']['φ'] *= .55
            w = put(W, q, kit.sex); out.append(Pose(w, q, {'trial-sword': (None, kit.hang(w, 'trial-sword'))}, (.25, .25))); continue
        if clip in CARRY:
            A = W['RightArm'][:3, 3]; run = clip == 'MH_RUN'; bob = .012 * np.sin(4 * np.pi * i / n) * (clip != 'Idle')
            at = A + T @ np.array((-.03, .035 + bob, .185)); d = T @ nz(np.array((-.3, .1, -1.)))
            q0 = dict(q); q0['R'] = dict(φ=35, a=15, r=10, b=118, p=0, d=-12, e=0) if prev is None else prev['R']
            goal = lambda H: np.concatenate(((palm(H['R'], 'R') - at) * 3, aim(H['R'], d) * .8)); q, err = solve(W, kit.sex, q0, 'R', goal, keep=.03)
        elif clip == 'Sword_Idle':
            c = centre(W); at = c + T @ np.array((-.07, -.2, .24)); d = nz(np.array((.1, .5, .86)))
            q0 = prev or {'R': dict(φ=30, a=10, r=20, b=70, p=0, d=10, e=0), 'L': dict(φ=40, a=5, r=30, b=75, p=0, d=10, e=0)}
            goal = lambda H: np.concatenate((grip(H), (palm(H['R'], 'R') - at) * 1.5, aim(H['R'], d) * .8)); q, err = solve(W, kit.sex, q0, 'LR', goal, keep=.03)
        else:
            B = W['RightHand']; c = centre(W); d = B[:3, 2]; at = palm(B, 'R'); front = c + T @ np.array((-.05, -.13, .27)); back = max(0., float(-(T.T @ d)[2]))
            pull = .5 - .3 * back; at = at * (1 - pull) + front * pull; body = Body(W); along = np.linspace(.12, 1.35, 9)[:, None]      # 劍往後舉時兩手留在右側，不拉到身前，劍身才不會穿過身體
            goal = lambda H: np.concatenate((grip(H), (palm(H['R'], 'R') - at) * 1.2, aim(H['R'], d) * 1.2, body.push(palm(H['R'], 'R') + H['R'][:3, 2] * along) * 5))
            free = {'φ': (-70, 150), 'a': (-60, 170), 'r': (-90, 100), 'p': (-90, 90)}; L0 = dict(φ=45, a=0, r=35, b=60, p=0, d=0, e=0); fix = {k: float(np.clip(v, *({**LIMIT, **free}[k]))) for k, v in base[i]['R'].items()}
            starts = [{'R': fix, 'L': L0}, {'R': dict(φ=30, a=20, r=20, b=90, p=0, d=0, e=0), 'L': L0}] + ([prev] if prev else [])
            q, err = best(W, kit.sex, starts, 'LR', goal, prev, keep=.02, limit=free); spec.setdefault('err', []).append(round(err, 2))
        prev = {s: dict(q[s]) for s in 'LR'}; w = put(W, q, kit.sex); out.append(Pose(w, q, {'trial-sword': ('R', kit.held(w, 'R', slide=-.009))}, (1 if two else .25, 1)))
    if spec.get('err'): print(key, '求解誤差', spec['err'])
    return out
