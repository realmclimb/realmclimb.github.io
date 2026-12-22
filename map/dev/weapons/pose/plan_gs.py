"""雙手劍。收起：手臂完全照遊戲原動作，只有走路時左手少往後擺（劍身在左後方）。
站、走、跑：右手把劍扛在右肩，左手自然擺動。戰鬥待機與出招：雙手握柄，劍的方向照原動作的右手，兩手一起往身體中線靠，左手才握得到。"""
from engine import *
GEAR = ('sword',)
HAND = {'trial-sword': 'R'}
ALSO = 'L'      # 雙手握柄時左手碰到劍柄是正常的
HELD = lambda kit, W, n: kit.held(W, 'R', slide=-.009, turn=rz(90))      # 揮砍是沿指尖方向走的，劍刃要朝指尖；扛在肩上才轉成劍面貼肩
CARRY = {'Idle': 12, 'MH_WALK': 20, 'MH_RUN': 16}
TWO = {'MH_A1': 24, 'MH_A2': 24, 'MH_A3': 30, 'MH_HV': 40, 'MH_THRUST': 24, 'MH_JUDGE': 34, 'MH_REAP': 30, 'MH_SPIN': 28, 'MH_KICK': 24, 'MH_TURN': 20,
       'Sword_Block': 12, 'Sword_BlockHit': 10, 'Hit_Light': 12, 'Hit_Heavy': 18, 'Dodge_Forward': 24, 'Dodge_Left': 18, 'Dodge_Backward': 18,
       '1H_Melee_Attack_Slice_Diagonal': 18, '1H_Melee_Attack_Slice_Horizontal': 18, '1H_Melee_Attack_Chop': 22, '1H_Melee_Attack_Stab': 20}
STATES = {'dn:MH_WALK': dict(clip='MH_WALK', n=20)} | {'up:' + n: dict(clip=n, n=c) for n, c in CARRY.items()} | {'up:Sword_Idle': dict(clip='Sword_Idle', n=12)} | {'up:' + n: dict(clip=n, n=c) for n, c in TWO.items()}
STATES['draw'] = dict(clip='Idle', n=30)
LEFT = -.148      # 左掌在劍柄上的位置（相對右掌，沿劍身方向，公尺）


def centre(W): return (W['LeftArm'][:3, 3] + W['RightArm'][:3, 3]) / 2


def grip(H):
    """左掌要落在劍柄上，而且兩手的拇指都朝劍尖"""
    a = H['R'][:3, 2]; return np.concatenate(((palm(H['L'], 'L') - palm(H['R'], 'R') - a * LEFT) * 6, aim(H['L'], a) * .5))


GW, BW = .17, .085


def guard(R_, wide=1):
    """護手兩端與劍身寬面的邊，相對右手掌。護手半寬 GW，方向：揮砍時沿指尖軸（1），扛肩時沿掌心軸（0）"""
    p = palm(R_, 'R'); a, w = R_[:3, 2], R_[:3, wide]; return np.array([p + a * z + w * x for z, x in ((.17, GW), (.17, -GW), (.35, BW), (.35, -BW), (.8, BW), (.8, -BW))])


def refine(kit, done):
    """時間上抹平兩手，再把左掌重新貼回劍柄"""
    for s in 'LR': smooth(done, s, kit.sex, 2)
    for W, q in done:
        R_ = limb(W, q['R'], 'R', kit.sex)[2]; r, e = solve(W, kit.sex, {'L': q['L']}, 'L', lambda H: grip({'R': R_, 'L': H['L']}), keep=.01, limit={'φ': (-90, 175), 'a': (-90, 175), 'r': (-110, 110), 'p': (-95, 95)}); q['L'] = r['L']


def pose(kit, key, spec, F, base):
    clip = spec['clip']; out = []; done = []; two = False; prev = None; n = spec['n']
    if key == 'draw': return draw(kit, F, base)
    ring = clip in LOOP and not key.startswith('dn:')      # 循環動作連算兩圈取第二圈，頭尾才接得起來
    for i, W in enumerate(F[:-1] * 2 if ring else F):
        i %= n if ring else n + 1; T = yaw(W['Spine2']); q = {s: dict(base[i][s]) for s in 'LR'}; two = clip not in CARRY
        if key.startswith('dn:'):      # 收起：大劍的劍身在左後方，左手少往後擺一點
            if q['L']['φ'] < 0: q['L']['φ'] *= .55
            w = put(W, q, kit.sex); out.append(Pose(w, q, {'trial-sword': (None, kit.hang(w, 'trial-sword'))}, (.25, .25))); continue
        if clip in CARRY:
            A = W['RightArm'][:3, 3]; run = clip == 'MH_RUN'; bob = .012 * np.sin(4 * np.pi * i / n) * (clip != 'Idle')
            at = A + T @ np.array((-.045, .07 + bob, .22)); d = T @ nz(np.array((-.3, .1, -1.)))
            q0 = dict(q); q0['R'] = dict(φ=35, a=15, r=10, b=118, p=0, d=-12, e=0) if prev is None else prev['R']
            body = Body(W, .01); goal = lambda H: np.concatenate(((palm(H['R'], 'R') - at) * 3, aim(H['R'], d) * .8, body.push(guard(H['R'], 0)) * 6)); q, err = solve(W, kit.sex, q0, 'R', goal, keep=.03)
        elif clip == 'Sword_Idle':
            c = centre(W); at = c + T @ np.array((-.07, -.2, .24)); d = nz(np.array((.1, .5, .86)))
            q0 = prev or {'R': dict(φ=30, a=10, r=20, b=70, p=0, d=10, e=0), 'L': dict(φ=40, a=5, r=30, b=75, p=0, d=10, e=0)}
            body = Body(W, .01); goal = lambda H: np.concatenate((grip(H), (palm(H['R'], 'R') - at) * 1.5, aim(H['R'], d) * .8, body.push(guard(H['R'])) * 5)); q, err = solve(W, kit.sex, q0, 'LR', goal, keep=.03)
        else:
            B = W['RightHand']; c = centre(W); d = B[:3, 2]; at = palm(B, 'R'); front = c + T @ np.array((-.05, -.13, .27)); back = max(0., float(-(T.T @ d)[2]))
            pull = .5 - .3 * back; at = at * (1 - pull) + front * pull; body = Body(W, .035); along = np.concatenate((np.linspace(-.27, -.2, 2), np.linspace(.1, 1.35, 10)))[:, None]      # 劍往後舉時兩手留在右側，不拉到身前，劍身才不會穿過身體
            def goal(H):
                p = palm(H['R'], 'R'); line = p + H['R'][:3, 2] * along; far = line[3:]      # 柄尾、劍身都不能碰到身體；劍身也不能碰到自己的手臂
                arms = [touch(far, W[SIDE[s][0] + 'Arm'][:3, 3], H[s + 'e'], .075) for s in 'LR'] + [touch(far, H[s + 'e'], H[s][:3, 3], .065) for s in 'LR']
                return np.concatenate((grip(H), (p - at) * 1.2, aim(H['R'], d) * 1.2, body.push(line) * 7, body.push(guard(H['R'])) * 5, np.max(arms, 0) * 5))
            free = {'φ': (-70, 150), 'a': (-60, 170), 'r': (-90, 100), 'p': (-90, 90)}; L0 = dict(φ=45, a=0, r=35, b=60, p=0, d=0, e=0); fix = {k: float(np.clip(v, *({**LIMIT, **free}[k]))) for k, v in base[i]['R'].items()}
            starts = [{'R': fix, 'L': L0}, {'R': dict(φ=30, a=20, r=20, b=90, p=0, d=0, e=0), 'L': L0}] + ([prev] if prev else [])
            q, err = best(W, kit.sex, starts, 'LR', goal, prev, keep=.02, limit=free); spec.setdefault('err', []).append(round(err, 2))
        prev = {s: dict(q[s]) for s in 'LR'}; done.append((W, q))
    if ring: done = done[n:] + [(F[-1], {s: dict(done[n][1][s]) for s in 'LR'})]
    if two: refine(kit, done)
    for W, q in done: w = put(W, q, kit.sex); out.append(Pose(w, q, {'trial-sword': ('R', kit.held(w, 'R', slide=-.009) if clip in CARRY else HELD(kit, w, ''))}, (1 if two else .25, 1)))
    if spec.get('err'): print(key, '求解誤差', spec['err'])
    return out


GRAB = .36


def draw(kit, F, base):
    """右手往肩後握住劍柄（.36）→ 劍身從背後甩起 → 扛上右肩。收起就是倒著播"""
    C = kit.clips.frames('Idle', 12, True, True); end = pose(kit, 'up:Idle', dict(clip='Idle', n=12), C, [angles(W, kit.sex) for W in C])[0]; W = F[0]; body = Body(W, -.02)
    g = kit.hang(W, 'trial-sword'); d0, p0 = g[:3, 2], g[:3, 3] + g[:3, 2] * .009; E = put(W, end.q, kit.sex)['RightHand']; d1, p1 = E[:3, 2], palm(E, 'R'); along = np.linspace(.2, 1.35, 8)[:, None]; path = []; prev = None
    for f in np.linspace(0, 1, 13):
        k = ease(f); d = arc(d0, d1, k); at = p0 * (1 - k) + p1 * k + np.array((-.05, .1, .02)) * np.sin(np.pi * k)
        starts = [prev] if prev else [{'R': dict(φ=a, a=b, r=c, b=120, p=e, d=0, e=0), 'L': base[0]['L']} for a, b, c, e in ((90, 40, -30, 0), (60, 90, -40, 40), (100, 20, 20, -40))]
        q, e = best(W, kit.sex, starts, 'R', lambda H: np.concatenate(((palm(H['R'], 'R') - at) * 4, (H['R'][:3, 2] - d) * .6, body.push(at + H['R'][:3, 2] * along) * 3)), prev, keep=.015, limit={'φ': (-60, 170), 'a': (-60, 170), 'r': (-90, 100)})
        path.append(q); prev = q
    out = []; n = len(F) - 1; a0 = (kit.roll(put(W, path[0], kit.sex), 'R', 'trial-sword') + 90) % 180 - 90      # 劍兩面相同，轉到最近的一面
    for i in range(n + 1):
        u = i / n; got = u >= GRAB - 1e-6
        if not got: q = blendq({'R': base[0]['R'], 'L': base[0]['L']}, path[0], ease(u / GRAB))
        else: x = (u - GRAB) / (1 - GRAB) * 12; j = min(11, int(x)); q = blendq(path[j], path[j + 1], x - j)
        q['L'] = blendq({'L': base[0]['L']}, {'L': end.q['L']}, ease(u))['L']; w = put(W, q, kit.sex); c = max(.25, ease((u - GRAB + .1) / .1))
        out.append(Pose(w, q, {'trial-sword': ('R', kit.held(w, 'R', slide=-.009, turn=rz(a0 * (1 - ease((u - GRAB) / .5))))) if got else (None, kit.hang(w, 'trial-sword'))}, (.25, c)))
    return out
