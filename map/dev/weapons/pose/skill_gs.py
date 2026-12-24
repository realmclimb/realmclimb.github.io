"""雙手劍技能的整身動作。崩山斬 GS_CRAG：0.95 秒、第 0.52 秒命中；之後 0.2 秒收回戰鬥站姿。"""
from skill_pose import *
GAP = -.142      # 左掌在劍柄上的位置（相對右掌，沿劍身）
ROD = np.array(((-.297, .05), (-.24, .045), (.17, .06), (.32, .06), (.5, .055), (.7, .055), (.9, .055), (1.1, .055), (1.35, .05)))


def euler(d, e):
    """劍的朝向 → (theta, tilt, yaw)，與 blade() 相反"""
    R_ = np.column_stack((np.cross(-e, d), -e, d)); y, z, x = Rotation.from_matrix(R_).as_euler('YZX', degrees=True); return -x, z, y


def crag(A):
    g0 = facing(A); m = A.sex == 'm'; out = 0 if m else .05; p0 = E.palm(A.W0['RightHand'], 'R'); H = A.W0['RightHand']; b = euler(H[:3, 2], H[:3, 1]); k = 1. if m else 1.03
    P = lambda x, y, z: np.array((x, y * k, z))
    return dict(end=1.15, hit=.52, anchors=(0, .1, .21, .31, .4, .45, .467, .483, .5, .52, .56, .72, .85, .95, 1.15), keys={
        'hip': [(0, (0, 0, 0)), (.11, (.0, -.035, -.02)), (.30, (.015, .05, -.09)), (.40, (.02, .065, -.10)), (.46, (.025, .01, .035)), (.50, (.02, -.07, .12)), (.53, (.01, -.14, .165)), (.58, (0, -.175, .185)), (.72, (0, -.165, .18)), (.93, (0, -.05, .07)), (1.15, (0, 0, 0))],
        'hipRot': [(0, (0, 0, 0)), (.10, (-6, 4, 0)), (.30, (-28, -7, -4)), (.39, (-34, -9, -5)), (.47, (2, -4, -3)), (.505, (22, 4, 0)), (.535, (28, 13, 0)), (.585, (30, 17, 0)), (.72, (28, 16, 0)), (.93, (10, 6, 0)), (1.15, (0, 0, 0))],
        'spine': [(0, (0, 0, 0)), (.12, (-4, 7, -5)), (.22, (-12, -2, -13)), (.31, (-28, -13, -16)), (.405, (-34, -18, -17)), (.45, (-20, -14, -18)), (.485, (0, -4, -15)), (.505, (7, 5, -9)), (.535, (14, 21, -2)), (.59, (17, 30, 0)), (.72, (16, 28, 0)), (.95, (5, 9, 0)), (1.15, (0, 0, 0))],
'gaze': [(0, g0), (.12, (-14, -4, -5)), (.31, (-6, 2, -16)), (.41, (-4, 3, -17)), (.45, (-4, 0, -15)), (.50, (2, -8, -9)), (.545, (4, -22, -2)), (.61, (4, -32, 0)), (.74, (4, -30, 0)), (.95, (-12, -14, 0)), (1.15, g0)],
        'footL': [(0, (0, 0, 0)), (.16, (0, 0, 0)), (.32, (.01, .12, .0)), (.41, (.01, .14, .08)), (.465, (.019, .035, .226)), (.495, (.02, 0, .23)), (.74, (.02, 0, .23)), (.765, (.02, .02, .225)), (.85, (.01, .055, .11)), (.945, (0, .02, .004)), (.98, (0, 0, 0)), (1.15, (0, 0, 0))],
        'ballL': [(0, (0, 0)), (.18, (0, 0)), (.32, (0, 12)), (.44, (0, -10)), (.50, (0, 0)), (.72, (0, 0)), (.83, (0, 16)), (.97, (0, 0)), (1.15, (0, 0))],
        'ballR': [(0, (0, 0)), (.12, (0, 0)), (.32, (0, 13)), (.41, (0, 16)), (.52, (-30, 30)), (.58, (-34, 38)), (.72, (-34, 36)), (.97, (0, 0)), (1.15, (0, 0))],
        'shrugR': [(0, (0, 0)), (.30, (-6, 20)), (.41, (-8, 24)), (.53, (14, -2)), (.72, (14, -2)), (1.15, (0, 0))],
        'shrugL': [(0, (0, 0)), (.30, (20, 18)), (.41, (24, 22)), (.53, (10, 0)), (.72, (10, 0)), (1.15, (0, 0))],
        'palm': {'soft': .007, 'keys': [(0, p0), (.10, p0 + (-.10, -.03 + out * .6, out * .8)), (.20, P(-.40, .98, .22)), (.30, P(-.42, 1.18, .17)), (.40, P(-.45, 1.21, .11)), (.435, P(-.43, 1.20, .20)), (.462, P(-.36, 1.02, .42)), (.485, P(-.27, .69, .52)), (.505, P(-.165, .405, .53 + out)), (.555, P(-.145, .38, .53 + out)), (.72, P(-.15, .41, .51 + out)), (.84, P(-.16, .60, .47)), (.95, P(-.13, .75, .38)), (1.15, p0)]},
        'sword': {'soft': .005, 'keys': [(0, b), (.10, (b[0] + 6, b[1], b[2])), (.21, (80, 40, -20)), (.31, (112, 32, -8)), (.395, (131, 30, -4)), (.43, (124, 26, -2)), (.458, (88, 18, 2)), (.483, (32, 8, 5)), (.501, (-16.5, 0, 6)), (.555, (-16.5, 0, 6)), (.72, (-16, 0, 6)), (.85, (2, 6, 0)), (.98, (b[0] * .9, b[1] * .7, b[2] * .8)), (1.15, b)]},
    })


def solve_gs(A, plan, dt=1 / 60, settle=1.):
    C = Curves(plan['keys'], plan['end']); n = int(round(plan['end'] / dt)); Ws = [body(A, C, i * dt) for i in range(n + 1)]
    def goal(i, exact=1.):
        t = i * dt; W = Ws[i]; at = C('palm', t); d, e = blade(*C('sword', t)); field = E.Body(W, .0)
        def want(H):
            R_, L = H['R'], H['L']; pr, pl = E.palm(R_, 'R'), E.palm(L, 'L'); a = R_[:3, 2]; off = L[:3, 2] - a; slack = np.linalg.norm(off); line = pr + a * ROD[:, :1]
            return np.concatenate(((pr - at) * 3, (a - d) * 2.4, (R_[:3, 1] - e) * .5, (pl - pr - a * GAP) * 10, off * max(0, 1 - .30 / max(slack, 1e-6)) * 2, field.push(line) * 5, field.push(np.array((H['Re'], H['Le'], R_[:3, 3], L[:3, 3]))) * 3))
        return want
    G = [goal(i) for i in range(n + 1)]; Q = arm_path(A, Ws, G, [round(t / dt) for t in plan['anchors']], jump=2.5); Q = settle_arms(A, Ws, G, Q); F = [E.put(W, q, A.sex) for W, q in zip(Ws, Q)]; err = []
    for i, w in enumerate(F): t = i * dt; d, _ = blade(*C('sword', t)); pr = E.palm(w['RightHand'], 'R'); err.append((np.linalg.norm(pr - C('palm', t)), np.degrees(np.arccos(np.clip(w['RightHand'][:3, 2] @ d, -1, 1))), np.linalg.norm(E.palm(w['LeftHand'], 'L') - pr - w['RightHand'][:3, 2] * GAP)))
    return F, Q, np.array(err)


def sheet(A, F, times, views, out, cols, **kw):
    cells = [picture(A, F[min(len(F) - 1, round(t * 60))], v, text=f'{t:.2f} {v}', **kw) for v in views for t in times]; ras.grid(cells, cols).save(out, quality=88)


if __name__ == '__main__':
    src, out = sys.argv[1:3]; sexes = sys.argv[3] if len(sys.argv) > 3 else 'm'
    for sex in sexes:
        A = Actor(src, 'gs', sex); plan = crag(A); F, Q, err = solve_gs(A, plan); D = Depth(A); deep = [D(W) for W in F]
        print(sex, '掌位誤差最大(m)', err[:, 0].max().round(3), '於', round(err[:, 0].argmax() / 60, 3), '劍向', err[:, 1].max().round(1), round(err[:, 1].argmax() / 60, 3), '左掌離柄', err[:, 2].max().round(3))
        print({k: (float(a), float(b)) for k, (a, b) in report(A, F, 1 / 60).items()}); print('穿插', ' '.join(f'{i}:{round(v[0] * 1000)}{v[1]}' for i, d in enumerate(deep) for v in d.values()))
        tip = [(A.gear(W)['trial-sword'] @ (0, 0, 1.4, 1))[:3].round(2).tolist() for W in F]; print('劍尖', [(round(i / 60, 2), tip[i]) for i in range(24, 40)])
        sheet(A, F, [.1, .2, .3, .4, .433, .467, .483, .5, .517, .55, .62, .8], ('右前', '前'), f'{out}/crag_{sex}.jpg', 6, at=(0, .8, .15), dist=5.4, size=(330, 330))
