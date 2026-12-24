"""雙手劍技能的整身動作。崩山斬 GS_CRAG：0.95 秒、第 0.52 秒命中；之後 0.2 秒收回戰鬥站姿。"""
from skill_pose import *
GAP = -.142      # 左掌在劍柄上的位置（相對右掌，沿劍身）
ROD = np.array(((-.297, .05), (-.24, .045), (.17, .06), (.32, .06), (.5, .055), (.7, .055), (.9, .055), (1.1, .055), (1.35, .05)))


def euler(d, e):
    """劍的朝向 → (theta, tilt, yaw)，與 blade() 相反"""
    R_ = np.column_stack((np.cross(-e, d), -e, d)); y, z, x = Rotation.from_matrix(R_).as_euler('YZX', degrees=True); return -x, z, y


# 定格時兩臂的關節角度（求解的起點，省得卡在別的解）
HOLD = {'m': [{'L': {'φ': -28, 'a': -45, 'r': 103, 'b': 53, 'p': -93, 'd': -18, 'e': 16}, 'R': {'φ': 0, 'a': 112, 'r': 93, 'b': 113, 'p': -87, 'd': 16, 'e': 15}}], 'f': [{'L': {'φ': -21, 'a': -41, 'r': 86, 'b': 57, 'p': -83, 'd': -10, 'e': -7}, 'R': {'φ': 16, 'a': 88, 'r': 92, 'b': 77, 'p': -90, 'd': 19, 'e': 19}}]}


def crag(A):
    g0 = facing(A); m = A.sex == 'm'; out = 0 if m else .05; p0 = E.palm(A.W0['RightHand'], 'R'); H = A.W0['RightHand']; b = euler(H[:3, 2], H[:3, 1]); k = 1. if m else 1.03
    P = lambda x, y, z: np.array((x, y * k, z))
    # 收招先把劍抬到右前方再收回胸前，柄尾才不會從兩腿中間掃過。劈到底的定格（.555～.72）：手腕只能折 20 度，所以手臂要幾乎垂直往下壓，人深蹲、上身壓到劍上方，柄尾從右腿外側過。數字是整身一起搜出來的
    Z = dict(hip=(0, -.223, .149), hr=(17, 18, 0), sp=(17, 43.5, 0), sR=(12.5, -2), sL=(12, 0), at=(-.237, .470, .344), sw=(-18.4, 4.7, 15.8)) if m else dict(hip=(.05, -.196, .131), hr=(15.6, 13, 0), sp=(8, 48, -3), sR=(24, -2), sL=(16, 0), at=(-.242, .465, .322), sw=(-19.6, 8, 7.2))
    N = {k: np.array(v, float) for k, v in Z.items()}; near = lambda k, f, frm: N[k] * f + np.array(frm, float) * (1 - f)
    return dict(end=1.15, hit=.52, seeds=HOLD[A.sex], anchors=(0, .1, .21, .31, .4, .45, .467, .483, .5, .52, .56, .72, .85, .95, 1.15), keys={
        'hip': [(0, (0, 0, 0)), (.11, (.0, -.035, -.02)), (.30, (.015, .05, -.09)), (.40, (.02, .065, -.10)), (.455, (.025, .0, .03)), (.485, near('hip', .5, (.02, 0, .03))), (.515, near('hip', .86, (.02, 0, .08))), (.555, N['hip']), (.72, N['hip'] * (1, .97, 1)), (.84, near('hip', .52, (0, 0, .02))), (.96, near('hip', .16, (0, 0, .01))), (1.15, (0, 0, 0))],
        'hipRot': [(0, (0, 0, 0)), (.10, (-6, 4, 0)), (.30, (-28, -7, -4)), (.39, (-34, -9, -5)), (.465, (0, -4, -3)), (.50, (16, 6, 0)), (.535, near('hr', .9, (24, 8, 0))), (.58, N['hr']), (.72, N['hr']), (.93, near('hr', .3, (3, 0, 0))), (1.15, (0, 0, 0))],
        'spine': [(0, (0, 0, 0)), (.12, (-4, 7, -5)), (.22, (-12, -2, -13)), (.31, (-28, -13, -16)), (.405, (-34, -18, -17)), (.45, (-20, -12, -18)), (.48, (0, 4, -14)), (.505, near('sp', .7, (0, 6, -14))), (.535, near('sp', .94, (6, 10, -4))), (.58, N['sp']), (.72, N['sp'] * (1, .98, 1)), (.84, near('sp', .55, (0, 2, 0))), (.96, near('sp', .16, (0, 0, 0))), (1.15, (0, 0, 0))],
'gaze': [(0, g0), (.12, (-14, -4, -5)), (.31, (-6, 2, -16)), (.41, (-4, 3, -17)), (.45, (-4, 0, -15)), (.50, (2, -8, -9)), (.545, (4, -22, -2)), (.61, (4, -32, 0)), (.74, (4, -30, 0)), (.95, (-12, -14, 0)), (1.15, g0)],
        'footL': [(0, (0, 0, 0)), (.16, (0, 0, 0)), (.32, (.01, .12, .0)), (.41, (.01, .14, .08)), (.465, (.019, .035, .226)), (.495, (.02, 0, .23)), (.74, (.02, 0, .23)), (.765, (.02, .02, .225)), (.85, (.01, .055, .11)), (.945, (0, .02, .004)), (.98, (0, 0, 0)), (1.15, (0, 0, 0))],
        'ballL': [(0, (0, 0)), (.18, (0, 0)), (.32, (0, 12)), (.44, (0, -10)), (.50, (0, 0)), (.72, (0, 0)), (.83, (0, 16)), (.97, (0, 0)), (1.15, (0, 0))],
        'ballR': [(0, (0, 0)), (.12, (0, 0)), (.32, (0, 13)), (.41, (0, 16)), (.52, (-30, 30)), (.58, (-34, 38)), (.72, (-34, 36)), (.97, (0, 0)), (1.15, (0, 0))],
        'shrugR': [(0, (0, 0)), (.30, (-6, 20)), (.41, (-8, 24)), (.52, N['sR']), (.72, N['sR']), (1.15, (0, 0))],
        'shrugL': [(0, (0, 0)), (.30, (20, 18)), (.41, (24, 22)), (.52, N['sL']), (.72, N['sL']), (1.15, (0, 0))],
        'palm': {'soft': .007, 'keys': [(0, p0), (.10, p0 + (-.10, -.03 + out * .6, out * .8)), (.20, P(-.40, .97, .22)), (.30, P(-.42, 1.15, .18)), (.395, P(-.45, 1.18, .12)), (.427, P(-.43, 1.16, .21)), (.456, P(-.37, .98, .37)), (.484, near('at', .58, (-.34, .96, .46))), (.505, N['at'] + (0, .03, .02)), (.555, N['at']), (.72, N['at'] + (0, .01, 0)), (.84, (N['at'] + p0) / 2 + ((-.085, .11, .16) if m else (-.105, .13, .18))), (.94, p0 + (-.04, .03, .05)), (1.15, p0)]},
        'sword': {'soft': .005, 'keys': [(0, b), (.10, (b[0] + 6, b[1], b[2])), (.21, (80, 40, -20)), (.31, (112, 32, -8)), (.385, (131, 30, -4)), (.42, (122, 26, -2)), (.45, (88, 18, 4)), (.48, (33, 10, 9)), (.503, N['sw'] + (3, 0, 0)), (.555, N['sw']), (.72, N['sw'] + (.6, 0, 0)), (.84, N['sw'] * .4 + np.array(b) * .6 + (15, 0, 0)), (.95, np.array(b) * .95 + (5, 0, 0)), (1.15, b)]},
    })


def solve_gs(A, plan, dt=1 / 60, N=None, Q0=None):
    C = Curves(plan['keys'], plan['end']); n = int(round(plan['end'] / dt)); Ws = [body(A, C, i * dt) for i in range(n + 1)]
    tip = A.grip['trial-sword'][1] @ (0, 0, 1.4, 1)
    def goal(i):
        t = i * dt; W = Ws[i]; at = C('palm', t); d, e = blade(*C('sword', t)); field = E.Body(W, .0)
        def want(H):
            R_, L = H['R'], H['L']; pr, pl = E.palm(R_, 'R'), E.palm(L, 'L'); a = R_[:3, 2]; off = L[:3, 2] - a; slack = np.linalg.norm(off); line = pr + a * ROD[:, :1]
            return np.concatenate(((pr - at) * 3, (a - d) * 2.4, (R_[:3, 1] - e) * .5, (pl - pr - a * GAP) * 10, off * max(0, 1 - .30 / max(slack, 1e-6)) * 2, field.push(line) * 5, [min(0, (R_[:3, :3] @ tip[:3] + R_[:3, 3])[1] - .012) * 9], field.push(np.array((H['Re'], H['Le'], R_[:3, 3], L[:3, 3]))) * 3, N.penalty(W, H, 'R') * 1.1, N.penalty(W, H, 'L') * 1.1))
        return want
    G = [goal(i) for i in range(n + 1)]; Q = Q0 or settle_arms(A, Ws, G, arm_path(A, Ws, G, [round(t / dt) for t in plan['anchors']], jump=2.5, seeds=plan.get('seeds', ())), sigma=1.1); Q = anchor_ends(A, Ws, settle_arms(A, Ws, G, calm_elbows(A, Ws, G, Q, sigma=2.2, passes=3), sigma=1., keep=.17), dt, lead=.05, tail=.08); F = [E.put(W, q, A.sex) for W, q in zip(Ws, Q)]; err = []
    for i, w in enumerate(F): t = i * dt; d, _ = blade(*C('sword', t)); pr = E.palm(w['RightHand'], 'R'); err.append((np.linalg.norm(pr - C('palm', t)), np.degrees(np.arccos(np.clip(w['RightHand'][:3, 2] @ d, -1, 1))), np.linalg.norm(E.palm(w['LeftHand'], 'L') - pr - w['RightHand'][:3, 2] * GAP)))
    return F, Q, np.array(err)


def sheet(A, F, times, views, out, cols, **kw):
    cells = [picture(A, F[min(len(F) - 1, round(t * 60))], v, text=f'{t:.2f} {v}', **kw) for v in views for t in times]; ras.grid(cells, cols).save(out, quality=88)


def wrists(Q):
    """兩手最大的尺偏、掌屈，和超過 20 度的格"""
    v = np.array([[abs(q[s][k]) for s in 'LR' for k in 'de'] for q in Q]); return v.max(0).round(1), [i for i in range(len(v)) if v[i].max() > 20]


if __name__ == '__main__':
    src, out, clips = sys.argv[1:4]; sexes = sys.argv[4] if len(sys.argv) > 4 else 'm'
    for sex in sexes:
        # 最後一個參數寫「再修」：從上次的結果接著走，一分鐘左右
        A = Actor(src, 'gs', sex); N = Native(A, src, clips); plan = crag(A); Q0 = [{s: unread(W, s, sex) for s in 'LR'} for W in ([dict(zip(A.bones, w.astype(float))) for w in np.load(f'{src}/GS_CRAG_{sex}.npy')] if '再修' in sys.argv else [])]; F, Q, err = solve_gs(A, plan, N=N, Q0=Q0); D = Depth(A); deep = [D(W) for W in F]
        print(sex, '手腕最大（左尺偏 左掌屈 右尺偏 右掌屈）', *wrists(Q), '左掌離柄', err[:, 2].max().round(3), '劍尖最低', min((A.gear(W)['trial-sword'] @ (0, 0, 1.4, 1))[1] for W in F).round(3), '命中格劍尖', (A.gear(F[31])['trial-sword'] @ (0, 0, 1.4, 1))[:3].round(2))
        print({k: (float(a), float(b)) for k, (a, b) in report(A, F, 1 / 60).items()}); print('劍尖低於地面', {i: round(float(y) * 1000) for i, y in enumerate((A.gear(W)['trial-sword'] @ (0, 0, 1.4, 1))[1] for W in F) if y < 0}); print('穿插', ' '.join(f'{i}:{round(v[0] * 1000)}{v[1]}' for i, d in enumerate(deep) for v in d.values()))
        np.save(f'{src}/GS_CRAG_{sex}.npy', np.array([[W[b] for b in A.bones] for W in F], np.float32)); rows = [local(A, W)[0] for W in F]; json.dump([[float(v) for s in ('Left', 'Right') for b in ('Shoulder', 'Arm', 'ForeArm', 'Hand') for v in r[s + b]] for r in rows], open(f'{src}/rows_GS_CRAG_{sex}.json', 'w'))
        sheet(A, F, [.1, .2, .3, .4, .45, .483, .5, .517, .6, .75, .85, .95], ('右前', '左', '後', '上'), f'{out}/crag_{sex}.jpg', 12, at=(0, .8, .15), dist=4.6, size=(215, 235))
