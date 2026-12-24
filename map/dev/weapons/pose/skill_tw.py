"""雙刀技能的整身動作。交叉斬 TW_CROSS：0.5 秒，右刀 0.18 秒、左刀 0.32 秒命中；之後 0.22 秒收回戰鬥站姿。"""
from skill_pose import *
from skill_gs import euler, sheet
REACH = np.array((.1, .2, .3, .4, .5, .6))[:, None]


def cross(A):
    G = A.gear(A.W0); g0 = facing(A); one, wide = (1., 0) if A.sex == 'm' else (1.02, .045); P = lambda x, y, z: np.array((x, y * one, z))
    p = {s: E.palm(A.W0[E.SIDE[s][0] + 'Hand'], s) for s in 'LR'}; b = {s: euler(G['trial-right' if s == 'R' else 'trial-left'][:3, 2], -G['trial-right' if s == 'R' else 'trial-left'][:3, 0] * SPINE[s]) for s in 'LR'}
    return dict(end=.72, hits=(.18, .32), anchors=(0, .05, .1, .15, .18, .23, .28, .32, .37, .45, .55, .72), keys={
        'hip': [(0, (0, 0, 0)), (.07, (-.02, -.02, -.02)), (.18, (.01, -.05, .07)), (.24, (.01, -.045, .075)), (.32, (-.005, -.065, .12)), (.39, (-.01, -.065, .125)), (.55, (0, -.025, .04)), (.72, (0, 0, 0))],
        'hipRot': [(0, (0, 0, 0)), (.07, (-12, 0, 0)), (.17, (40, 7, 0)), (.22, (46, 8, 0)), (.31, (4, 9, 0)), (.37, (-8, 9, 0)), (.55, (-3, 3, 0)), (.72, (0, 0, 0))],
        'spine': [(0, (0, 0, 0)), (.08, (-22, -6, -6)), (.18, (26, 12, 4)), (.23, (34, 14, 5)), (.27, (24, 6, 6)), (.32, (-10, 13, -3)), (.38, (-24, 16, -5)), (.55, (-8, 5, 0)), (.72, (0, 0, 0))],
'gaze': [(0, g0), (.08, (-8, 2, 0)), (.18, (4, -6, 3)), (.24, (6, -7, 4)), (.32, (-4, -8, -3)), (.40, (-6, -8, -3)), (.55, g0 * .5), (.72, g0)],
        'footL': [(0, (0, 0, 0)), (.03, (0, 0, 0)), (.09, (.0, .05, .08)), (.14, (.01, .02, .147)), (.17, (.01, 0, .15)), (.46, (.01, 0, .15)), (.485, (.01, .018, .146)), (.56, (.0, .038, .06)), (.63, (0, .016, .004)), (.665, (0, 0, 0)), (.72, (0, 0, 0))],
        'ballL': [(0, (0, 0)), (.10, (0, -8)), (.165, (0, 0)), (.24, (14, 0)), (.38, (-4, 0)), (.55, (0, 12)), (.66, (0, 0)), (.72, (0, 0))],
        'footR': [(0, (0, 0, 0)), (.19, (0, 0, 0)), (.21, (.0, .02, .006)), (.25, (.01, .048, .09)), (.288, (.02, .02, .167)), (.315, (.02, 0, .17)), (.40, (.02, 0, .17)), (.425, (.02, .018, .166)), (.50, (.01, .042, .07)), (.57, (0, .016, .004)), (.605, (0, 0, 0)), (.72, (0, 0, 0))],
        'ballR': [(0, (0, 0)), (.10, (0, 0)), (.18, (-26, 28)), (.25, (-24, 14)), (.31, (-14, 6)), (.40, (-8, 10)), (.50, (0, 8)), (.60, (0, 0)), (.72, (0, 0))],
        'shrugR': [(0, (0, 0)), (.08, (-10, 14)), (.18, (18, 2)), (.24, (22, -4)), (.38, (4, 0)), (.72, (0, 0))],
        'shrugL': [(0, (0, 0)), (.12, (0, 8)), (.22, (-10, 14)), (.32, (18, 2)), (.38, (22, -4)), (.55, (6, 0)), (.72, (0, 0))],
        'palmR': {'soft': .007, 'keys': [(0, p['R']), (.05, P(-.44 - wide, .88, -.19)), (.10, P(-.39 - wide, 1.12, .02)), (.133, P(-.34, 1.08, .24)), (.165, P(-.17, .90, .46)), (.20, P(.02, .72, .48)), (.24, P(.11, .66, .47)), (.285, P(.05, .65, .41)), (.36, P(-.20, .62, .12)), (.44, P(-.26, .62, .0)), (.54, P(-.28, .61, -.14)), (.72, p['R'])]},
        'swordR': {'soft': .006, 'keys': [(0, b['R']), (.10, (124, 48, 0)), (.133, (88, 46, 0)), (.165, (22, 46, 0)), (.20, (-32, 45, 2)), (.24, (-52, 44, 4)), (.285, (-48, 44, 0)), (.36, (-28, 52, -12)), (.44, (-14, 70, -28)), (.54, tuple(np.array(b['R']) * .85 + np.array((-14, 70, -30)) * .15)), (.72, b['R'])]},
        'palmL': {'soft': .007, 'keys': [(0, p['L']), (.08, P(.02, .74, .42)), (.16, P(.30 + wide, .90, .24)), (.225, P(.37 + wide, 1.09, .08)), (.265, P(.32 + wide, 1.07, .28)), (.303, P(.14, .90, .50)), (.338, P(-.08, .70, .50)), (.385, P(-.17, .62, .46)), (.45, P(-.15, .62, .45)), (.58, P(-.08, .64, .42)), (.72, p['L'])]},
        'swordL': {'soft': .006, 'keys': [(0, b['L']), (.08, (55, -20, 0)), (.16, (100, -50, 0)), (.225, (130, -46, 0)), (.265, (90, -46, 0)), (.303, (22, -46, 0)), (.338, (-38, -46, 0)), (.385, (-56, -44, -4)), (.45, (-54, -42, -4)), (.58, (-10, -20, 0)), (.72, b['L'])]},
    })


SPINE = {'L': 1, 'R': 1}      # 刀刃在刀身 x 軸的哪一側，main 裡量


def edges(A):
    for s, k in (('R', 'trial-right'), ('L', 'trial-left')): SPINE[s] = float(np.sign(-A.grip[k][1][1, 0]))


def solve_tw(A, plan, dt=1 / 60):
    C = Curves(plan['keys'], plan['end']); n = int(round(plan['end'] / dt)); Ws = [body(A, C, i * dt) for i in range(n + 1)]; GR = {'R': A.grip['trial-right'][1], 'L': A.grip['trial-left'][1]}
    def goal(i):
        t = i * dt; field = E.Body(Ws[i], .015); T = {s: (C('palm' + s, t), *blade(*C('sword' + s, t))) for s in 'LR'}
        edge = {s: .06 + .34 * np.exp(-((t - h) / .055) ** 2) for s, h in zip('RL', plan['hits'])}      # 只有砍的那一段在乎刀刃朝哪，舉刀時手腕怎麼順怎麼轉
        def want(H):
            r = []; seg = {}
            for s in 'LR':
                at, d, e = T[s]; M = H[s] @ GR[s]; p = E.palm(H[s], s); line = p + M[:3, 2] * REACH; seg[s] = (p, line[-1]); r += [(p - at) * 3, (M[:3, 2] - d) * 1.6, (-M[:3, 0] * SPINE[s] - e) * edge[s], field.push(line) * 5, field.push(np.array((H[s + 'e'], H[s][:3, 3]))) * 3]
            for s, o in ('LR', 'RL'): line = seg[s][0] + (seg[s][1] - seg[s][0]) * np.linspace(.1, 1, 6)[:, None]; r += [E.touch(line, H[o + 'e'], H[o][:3, 3], .075) * 5, E.touch(line, seg[o][0], seg[o][1], .05) * 5]
            return np.concatenate(r)
        return want
    G = [goal(i) for i in range(n + 1)]; Q = arm_path(A, Ws, G, [round(t / dt) for t in plan['anchors']], jump=4.); Q = anchor_ends(A, Ws, settle_arms(A, Ws, G, Q), dt); F = [E.put(W, q, A.sex) for W, q in zip(Ws, Q)]; err = []
    for i, w in enumerate(F):
        t = i * dt; row = []
        for s in 'RL': M = w[E.SIDE[s][0] + 'Hand'] @ GR[s]; d, _ = blade(*C('sword' + s, t)); row += [np.linalg.norm(E.palm(w[E.SIDE[s][0] + 'Hand'], s) - C('palm' + s, t)), np.degrees(np.arccos(np.clip(M[:3, 2] @ d, -1, 1)))]
        err.append(row)
    return F, Q, np.array(err)


if __name__ == '__main__':
    src, out = sys.argv[1:3]; sexes = sys.argv[3] if len(sys.argv) > 3 else 'm'
    for sex in sexes:
        A = Actor(src, 'tw', sex)
        edges(A)
        plan = cross(A); F, Q, err = solve_tw(A, plan); D = Depth(A); deep = [D(W) for W in F]
        print(sex, '誤差 右掌 右向 左掌 左向', err.max(0).round(2), (err.argmax(0) / 60).round(3)); print({k: (float(a), float(b)) for k, (a, b) in report(A, F, 1 / 60).items()}); print('穿插', ' '.join(f'{i}{k[6]}:{round(v[0] * 1000)}{v[1]}' for i, d in enumerate(deep) for k, v in d.items()))
        for k in ('trial-right', 'trial-left'): print(k, '刀尖', [(round(i / 60, 3), (A.gear(W)[k] @ (0, 0, .645, 1))[:3].round(2).tolist()) for i, W in enumerate(F) if 5 <= i <= 24])
        sheet(A, F, [.05, .1, .133, .167, .183, .217, .25, .283, .317, .333, .383, .5], ('右前', '前'), f'{out}/cross_{sex}.jpg', 6, at=(0, .75, .15), dist=4.6, size=(330, 330))
