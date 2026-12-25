"""雙刀技能的整身動作。交叉斬 TW_CROSS：0.5 秒，右刀 0.18 秒、左刀 0.32 秒命中；之後 0.22 秒收回戰鬥站姿。"""
from skill_pose import *
from skill_gs import euler, sheet, wrists, knee0
REACH = np.array((.1, .2, .3, .4, .5, .6))[:, None]


def cross(A):
    """兩刀都以原生 MH_A2（右上斜劈到左下，轉軀幹、送肩、手臂跟著）為底，左手那一刀是它的鏡射。手臂本身不另外編，只在命中前後把刀的方向轉到要的斜角"""
    g0 = facing(A); up, cut, low = ('MH_A2', .075), ('MH_A2', .255), ('MH_A2', .305)
    return dict(end=.72, hits=(.18, .32), keys={
        'hip': [(0, (0, 0, 0)), (.07, (-.02, -.015, -.03)), (.18, (.01, -.05, .07)), (.235, (.012, -.05, .08)), (.32, (-.005, -.07, .13)), (.44, (-.008, -.072, .135)), (.58, (0, -.03, .05)), (.72, (0, 0, 0))],
        'hipRot': [(0, (0, 0, 0)), (.075, (-14, 0, 0)), (.175, (42, 7, 0)), (.235, (48, 8, 0)), (.315, (-2, 9, 0)), (.37, (-14, 9, 0)), (.45, (-14, 9, 0)), (.59, (-5, 3, 0)), (.72, (0, 0, 0))],
        'spine': [(0, (0, 0, 0)), (.08, (-24, -8, -5)), (.18, (32, 13, 4)), (.24, (40, 15, 5)), (.32, (-16, 14, -4)), (.375, (-28, 17, -6)), (.45, (-28, 17, -6)), (.59, (-9, 6, 0)), (.72, (0, 0, 0))],
        'gaze': [(0, g0), (.08, (-8, 3, 0)), (.18, (4, -6, 3)), (.24, (6, -7, 4)), (.32, (-4, -8, -3)), (.45, (-6, -9, -3)), (.59, g0 * .5), (.72, g0)],
        'footL': [(0, (0, 0, 0)), (.03, (0, 0, 0)), (.09, (.0, .05, .08)), (.14, (.01, .02, .147)), (.17, (.01, 0, .15)), (.47, (.01, 0, .15)), (.495, (.01, .018, .146)), (.57, (.0, .038, .06)), (.635, (0, .016, .004)), (.67, (0, 0, 0))],
        'ballL': [(0, (0, 0)), (.10, (0, -8)), (.165, (0, 0)), (.24, (14, 0)), (.38, (-4, 0)), (.55, (0, 12)), (.66, (0, 0)), (.72, (0, 0))],
        'footR': [(0, (0, 0, 0)), (.19, (0, 0, 0)), (.21, (.0, .02, .006)), (.25, (.01, .048, .09)), (.288, (.02, .02, .167)), (.315, (.02, 0, .17)), (.45, (.02, 0, .17)), (.475, (.02, .018, .166)), (.545, (.01, .042, .07)), (.61, (0, .016, .004)), (.645, (0, 0, 0))],
        'ballR': [(0, (0, 0)), (.10, (0, 0)), (.18, (-26, 28)), (.25, (-24, 14)), (.31, (-14, 6)), (.42, (-8, 10)), (.54, (0, 8)), (.64, (0, 0)), (.72, (0, 0))],
    }, ref={ # (秒, 原生片段的哪一格；None＝戰鬥站姿的手臂)
        'R': [(0, None), (.088, up), (.18, cut), (.225, low), (.255, low), (.40, None), (.72, None)],
        'L': [(0, None), (.06, None), (.20, up), (.222, up), (.32, cut), (.365, low), (.45, low), (.62, None), (.72, None)],
    }, aim={ # 命中那一刀：刀的仰角, 揮砍面倒向哪一邊。只在命中前後算數
        'R': [(.105, (88, 46)), (.147, (50, 46)), (.18, (-4, 46)), (.21, (-40, 46))], 'L': [(.255, (85, -46)), (.29, (48, -46)), (.32, (-4, -46)), (.35, (-40, -46))]})


SPINE = {'L': 1, 'R': 1}      # 刀刃在刀身 x 軸的哪一側，main 裡量


def edges(A):
    for s, k in (('R', 'trial-right'), ('L', 'trial-left')): SPINE[s] = float(np.sign(-A.grip[k][1][1, 0]))


def solve_tw(A, plan, dt=1 / 60, N=None):
    C = Curves(plan['keys'], plan['end']); n = int(round(plan['end'] / dt)); Ws = [body(A, C, i * dt) for i in range(n + 1)]; GR = {'R': A.grip['trial-right'][1], 'L': A.grip['trial-left'][1]}; ease = lambda x: x * x * (3 - 2 * x)
    # 原生手臂沿時間混過去：四節骨頭各走最短弧，再抹平折點
    track = {}
    for s in 'LR':
        K = [(t, N.stance(s) if r is None else N.local(r[0], r[1], s, 'R')) for t, r in plan['ref'][s]]; clip = plan['ref'][s]; row = []
        for i in range(n + 1):
            t = min(i * dt, plan['end']); j = max(k for k in range(len(K) - 1) if K[k][0] <= t + 1e-9); f = min(1, (t - K[j][0]) / (K[j + 1][0] - K[j][0])); a, b = clip[j][1], clip[j + 1][1]
            if a and b and a != b: q = N.local(a[0], a[1] + (b[1] - a[1]) * f, s, 'R')      # 兩頭都是同一段原生動作：照它自己的路走
            else:
                q = []
                for x, y in zip(K[j][1], K[j + 1][1]): x, y = Rotation.from_quat(x), Rotation.from_quat(y); q.append((x * Rotation.from_rotvec((x.inv() * y).as_rotvec() * ease(f))).as_quat())
            row.append(q)
        track[s] = [smooth_quats([r[k] for r in row], 1.1) for k in range(4)]
    refs = []
    for i, W in enumerate(Ws):
        q = {}
        for s in 'LR':
            m = E.SIDE[s][0]; bones = (m + 'Shoulder', m + 'Arm', m + 'ForeArm', m + 'Hand'); up = 'Spine2'; w = dict(W)
            for k, b in enumerate(bones): off = (np.linalg.inv(A.W0[up]) @ A.W0[b])[:3, 3]; w[b] = w[up] @ E.mat(Rotation.from_quat(track[s][k][i]).as_matrix(), off); up = b
            for b in E.under(A, W, m + 'Shoulder'): W[b] = w[b] if b in w and b in bones else W[b]
            q[s] = unread(W, s, A.sex)
        refs.append(q)
    AIM = {s: PchipInterpolator([k[0] for k in v], [k[1] for k in v]) for s, v in plan['aim'].items()}
    def goal(i):
        t = i * dt; W = Ws[i]; field = E.Body(W, .015); flesh = E.Body(W, plan['flesh'](t) if callable(plan.get('flesh')) else plan.get('flesh', 0.)); on = {s: float(np.exp(-(max(0, abs(t - h) - .02) / .03) ** 2)) for s, h in zip('RL', plan['hits'])}; D = {}
        for s in 'LR': th, tilt = AIM[s](np.clip(t, plan['aim'][s][0][0], plan['aim'][s][-1][0])); D[s] = blade(th, tilt)
        if 'way' in plan:      # 整段刀路另外給：way(左右, 秒) → 刀尖方向、刀刃方向、多緊
            for s in 'LR': *D[s], on[s] = plan['way'](s, t)
        def want(H):
            r = []; seg = {}
            for s in 'LR':
                d, e = D[s]; M = H[s] @ GR[s]; p = E.palm(H[s], s); line = p + M[:3, 2] * REACH; seg[s] = (p, line[-1]); r += [(M[:3, 2] - d) * .55 * on[s], (-M[:3, 0] * SPINE[s] - e) * (plan['edge'](t) if callable(plan.get('edge')) else plan.get('edge', .10)) * on[s], field.push(line) * 6, field.push(np.array((H[s + 'e'], H[s][:3, 3]))) * 3, N.penalty(W, H, s) * 1.2]
                if 'fore' in plan: r += [np.atleast_1d(max(0, float(plan['fore'](t)) - (H[s + 'e'] - W[E.SIDE[s][0] + 'Arm'][:3, 3]) @ W['Spine2'][:3, 2]) * 8)]      # 肘不落到肩後
                if 'flesh' in plan: r += [flesh.push(H[s + 'e'] + (H[s] @ (0, .11, 0, 1) - np.append(H[s + 'e'], 1))[:3] * np.array((.25, .5, .75, 1.))[:, None]) * 8]      # 前臂到指節四點都離開身體
            for s, o in ('LR', 'RL'): line = seg[s][0] + (seg[s][1] - seg[s][0]) * np.linspace(.1, 1, 6)[:, None]; r += [E.touch(line, H[o + 'e'], H[o][:3, 3], .085) * 6, E.touch(line, seg[o][0], seg[o][1], .075) * 6]
            return np.concatenate(r)
        return want
    lim = {**FREE, **{k: (-181, 181) for k in ('φ', 'a', 'r', 'p')}, **plan.get('lim', {})}; Q = [E.solve(W, A.sex, q, 'LR', goal(i), keep=.10, limit=lim, rounds=40, tight={'d': .4, 'e': .4, 'p': .5})[0] for i, (W, q) in enumerate(zip(Ws, refs))]
    G = [goal(i) for i in range(n + 1)]; Q = anchor_ends(A, Ws, settle_arms(A, Ws, G, calm_elbows(A, Ws, G, settle_arms(A, Ws, G, Q, sigma=plan.get('soft', 1.2), keep=plan.get('hold', .16), lim=plan.get('lim')), sigma=1.7, passes=3, lim=plan.get('lim'), **({'cap': {s: N.range[s]['肘速']['high'] * .9 for s in 'LR'}} if 'way' in plan else {})), sigma=plan.get('soft', 1.3), keep=plan.get('hold', .3), lim=plan.get('lim')), dt, lead=.05, tail=.12); F = [E.put(W, q, A.sex) for W, q in zip(Ws, Q)]; err = []
    for i, w in enumerate(F):
        row = []
        for s in 'RL': M = w[E.SIDE[s][0] + 'Hand'] @ GR[s]; th, tilt = AIM[s](np.clip(i * dt, plan['aim'][s][0][0], plan['aim'][s][-1][0])); row.append(np.degrees(np.arccos(np.clip(M[:3, 2] @ blade(th, tilt)[0], -1, 1))))
        err.append(row)
    return F, Q, np.array(err)


if __name__ == '__main__':
    src, out, clips = sys.argv[1:4]; sexes = sys.argv[4] if len(sys.argv) > 4 else 'm'
    for sex in sexes:
        A = Actor(src, 'tw', sex); edges(A); N = Native(A, src, clips); plan = cross(A); F, Q, err = solve_tw(A, plan, N=N); D = Depth(A); deep = [D(W) for W in F]
        print(sex, '手腕最大（左尺偏 左掌屈 右尺偏 右掌屈）', *wrists(Q), '命中時刀向差（右 左）', err[11].round()[0], err[19].round()[1]); print({k: (float(a), float(b)) for k, (a, b) in report(A, F, 1 / 60).items()}); print('穿插', ' '.join(f'{i}{k[6]}:{round(v[0] * 1000)}{v[1]}' for i, d in enumerate(deep) for k, v in d.items()))
        np.save(f'{src}/TW_CROSS_{sex}.npy', np.array([[W[b] for b in A.bones] for W in F], np.float32)); rows = [local(A, W)[0] for W in F]; json.dump([[float(v) for s in ('Left', 'Right') for b in ('Shoulder', 'Arm', 'ForeArm', 'Hand') for v in r[s + b]] for r in rows], open(f'{src}/rows_TW_CROSS_{sex}.json', 'w'))
        sheet(A, F, [.05, .083, .117, .15, .183, .217, .25, .283, .317, .35, .4, .5], ('右前', '左', '後', '上'), f'{out}/cross_{sex}.jpg', 12, at=(0, .8, .1), dist=3.9, size=(215, 235))
