"""雙手劍技能的整身動作。崩山斬 GS_CRAG：0.95 秒、第 0.52 秒命中；之後 0.2 秒收回戰鬥站姿。
底是原生雙手重擊 H_Attack（製作人 12-24 在 Meshy 產的）：軀幹、兩臂都照它走，只改時間分配、轉回我們左腳在前的站姿，再求雙手握在同一根柄上"""
from skill_pose import *
GAP = -.142      # 左掌在劍柄上的位置（相對右掌，沿劍身）。片段裡兩掌相距 9～20 公分不等，一律收成這個固定距離：右手照片段，左手沿柄滑過去
ROD = np.array(((-.297, .05), (-.24, .045), (.17, .06), (.32, .06), (.5, .055), (.7, .055), (.9, .055), (1.1, .055), (1.35, .05)))


def euler(d, e):
    """劍的朝向 → (theta, tilt, yaw)，與 blade() 相反"""
    R_ = np.column_stack((np.cross(-e, d), -e, d)); y, z, x = Rotation.from_matrix(R_).as_euler('YZX', degrees=True); return -x, z, y


def crag(A):
    g0 = facing(A); m = A.sex == 'm'
    return dict(end=1.15, hit=.52, keys={
        # 我們的秒 → 片段的秒。0.43～0.52 是原速（下劈那一下不加快），前後的蓄力與收招才壓縮
        'u': [(0, .24), (.12, .36), (.24, .56), (.33, .74), (.40, .93), (.44, 1.015), (.52, 1.10), (.60, 1.18), (.72, 1.66), (.86, 1.92), (1.0, 2.10), (1.15, 2.16)],
        'k': {'soft': .012, 'keys': [(0, 0), (.04, .06), (.16, .85), (.22, 1), (.70, 1), (.86, .62), (1.0, .2), (1.10, .0), (1.15, 0)]},
        # 片段是右腳在前、劈完骨盆轉到左前 75 度；我們左腳在前，整個人往右轉回來
        'turn': [(0, -50), (.20, -46), (.36, -36), (.44, -44), (.52, -70), (.62, -78), (.80, -66), (1.15, -50)],
        'hip': [(0, (0, 0, 0)), (.12, (.0, -.03, -.03)), (.30, (.01, .03, -.09)), (.38, (.01, .035, -.075)), (.45, (.03, -.03, .05)), (.50, (.045, -.085, .10)), (.53, (.05, -.115, .115)), (.60, (.05, -.12, .115)), (.72, (.045, -.095, .09)), (.88, (.02, -.05, .03)), (1.02, (0, -.01, .005)), (1.15, (0, 0, 0))],
        # 片段手上沒有劍，劍的方向自己定：從右肩後上方沿直立的面往下劈，不從側面掃。wd、wp＝方向、握點要管多緊
        'sword': {'soft': .006, 'keys': [(0, (60, 40, -10)), (.14, (84, 30, -10)), (.24, (112, 24, -8)), (.34, (130, 22, -8)), (.395, (128, 20, -6)), (.43, (113, 15, -2)), (.452, (90, 11, 0)), (.472, (62, 8, 0)), (.49, (32, 4, 0)), (.506, (5, 1, 0)), (.52, (-16, 0, 0)), (.61, (-16, 0, 0)), (.70, (14, 10, -4)), (.84, (48, 34, -12)), (1.15, (60, 40, -10))]},
        'wd': [(0, 0), (.08, 0), (.18, .7), (.50, .9), (.64, .9), (.78, .35), (.92, 0), (1.15, 0)],
        'palm': [(0, (-.1, .8, .3)), (.24, (-.27, 1.36, .10)), (.37, (-.27, 1.38, .08)), (.40, (-.25, 1.34, .13)), (.44, (-.17, 1.14, .33)), (.48, (-.09, .77, .46)), (.505, (-.06, .52, .43)), (.52, (-.05, .43, .40)), (.61, (-.05, .43, .40)), (.74, (-.14, .66, .43)), (.88, (-.13, .79, .38)), (1.15, (-.1, .8, .3))],
        'wp': [(0, 0), (.10, 0), (.24, .9), (.40, .9), (.45, .5), (.50, 1.2), (.62, 1.8), (.78, .9), (.92, .5), (1.05, 0), (1.15, 0)],
        'gaze': [(0, g0), (.14, (-10, 2, -5)), (.33, (-6, 4, -8)), (.43, (-2, -2, -6)), (.52, (4, -20, 0)), (.62, (4, -26, 0)), (.76, (2, -22, 0)), (.95, (-12, -10, 0)), (1.15, g0)],
        'footL': [(0, (0, 0, 0)), (.16, (0, 0, 0)), (.30, (.015, .10, .0)), (.38, (.02, .135, .07)), (.455, (.06, .04, .222)), (.485, (.065, 0, .23)), (.74, (.065, 0, .23)), (.765, (.06, .02, .225)), (.85, (.03, .055, .11)), (.945, (0, .02, .004)), (.98, (0, 0, 0)), (1.15, (0, 0, 0))],
        'kneeL': [(0, .18), (.44, .18), (.50, .75), (.70, .75), (.9, .18), (1.15, .18)],
        'ballL': [(0, (0, 0)), (.18, (0, 0)), (.32, (0, 12)), (.44, (0, -10)), (.49, (0, 0)), (.72, (0, 0)), (.83, (0, 16)), (.97, (0, 0)), (1.15, (0, 0))],
        'ballR': [(0, (0, 0)), (.12, (0, 0)), (.32, (0, 10)), (.41, (0, 16)), (.52, (-30, 32)), (.60, (-34, 38)), (.72, (-30, 32)), (.97, (0, 0)), (1.15, (0, 0))],
    })


def solve_gs(A, plan, clip, dt=1 / 60, N=None, Q0=None):
    C = Curves(plan['keys'], plan['end']); n = int(round(plan['end'] / dt)); T = [i * dt for i in range(n + 1)]; k = lambda t: float(np.clip(C('k', t), 0, 1))
    Ws = [body(A, C, t, clip.torso(C('u', t), k(t), C('turn', t))) for t in T]; refs = []; tip = A.grip['trial-sword'][1] @ (0, 0, 1.4, 1)
    for t, W in zip(T, Ws):      # 兩臂先照片段擺上去，讀成關節角度當起點
        q = {}
        for s in 'LR':
            m = E.SIDE[s][0]; up = 'Spine2'
            for b, r in zip(('Shoulder', 'Arm', 'ForeArm', 'Hand'), clip.arm(s, C('u', t), k(t))):
                b = m + b; w = W[up] @ E.mat(r.as_matrix(), (np.linalg.inv(A.W0[up]) @ A.W0[b])[:3, 3]); mv = w @ np.linalg.inv(W[b])
                for x in E.under(A, W, b): W[x] = mv @ W[x]
                up = b
            q[s] = unread(W, s, A.sex)
        refs.append(q)
    hold = lambda t: float(np.exp(-(max(0, plan['hit'] - t, t - .60) / .022) ** 2))      # 劈到底、停住的那幾格
    def goal(i):
        W = Ws[i]; h = hold(T[i]); d, e = blade(*C('sword', T[i])); wd, at, wp = C('wd', T[i]), C('palm', T[i]), C('wp', T[i]); field = E.Body(W, .012)
        def want(H):
            R_, L = H['R'], H['L']; pr, pl = E.palm(R_, 'R'), E.palm(L, 'L'); a = R_[:3, 2]; off = L[:3, 2] - a; slack = np.linalg.norm(off); line = pr + a * ROD[:, :1]; p = R_[:3, :3] @ tip[:3] + R_[:3, 3]; st = []
            for s, m in (('R', 'Right'), ('L', 'Left')): u = E.nz(H[s + 'e'] - W[m + 'Arm'][:3, 3]); f = E.nz(H[s][:3, 3] - H[s + 'e']); st.append(max(0, np.cos(np.radians(44)) - u @ f) * 1.6 * h)
            return np.concatenate(((pl - pr - a * GAP) * 10, off * max(0, 1 - .30 / max(slack, 1e-6)) * 2, field.push(line) * 5, [min(0, p[1] - .006) * 9, (p[1] - .006) * 6 * h, (p[0] - .02) * .8 * h], (a - d) * wd, (R_[:3, 1] - e) * .25 * wd, (pr - at) * wp, st, field.push(np.array((H['Re'], H['Le'], R_[:3, 3], L[:3, 3]))) * 3, N.penalty(W, H, 'R') * 1.1, N.penalty(W, H, 'L') * 1.1))
        return want
    G = [goal(i) for i in range(n + 1)]; lim = {**FREE, **{x: (-181, 181) for x in ('φ', 'a', 'r', 'p')}}
    Q = Q0 or [E.solve(W, A.sex, q, 'LR', g, keep=.05, limit=lim, rounds=40, tight={'d': .3, 'e': .3, 'p': .6})[0] for W, q, g in zip(Ws, refs, G)]
    Q = anchor_ends(A, Ws, settle_arms(A, Ws, G, calm_elbows(A, Ws, G, settle_arms(A, Ws, G, Q, sigma=1.1), sigma=2., passes=3), sigma=1., keep=.17), dt, lead=.05, tail=.08); F = [E.put(W, q, A.sex) for W, q in zip(Ws, Q)]
    return F, Q, np.array([np.linalg.norm(E.palm(w['LeftHand'], 'L') - E.palm(w['RightHand'], 'R') - w['RightHand'][:3, 2] * GAP) for w in F])


def sheet(A, F, times, views, out, cols, **kw):
    cells = [picture(A, F[min(len(F) - 1, round(t * 60))], v, text=f'{t:.2f} {v}', **kw) for v in views for t in times]; ras.grid(cells, cols).save(out, quality=88)


def wrists(Q):
    """兩手最大的尺偏、掌屈，和超過 20 度的格"""
    v = np.array([[abs(q[s][k]) for s in 'LR' for k in 'de'] for q in Q]); return v.max(0).round(1), [i for i in range(len(v)) if v[i].max() > 20]


def bends(W): return [round(180 - float(np.degrees(np.arccos(np.clip(E.nz(W[n + 'ForeArm'][:3, 3] - W[n + 'Arm'][:3, 3]) @ E.nz(W[n + 'Hand'][:3, 3] - W[n + 'ForeArm'][:3, 3]), -1, 1))))) for n in ('Left', 'Right')]


if __name__ == '__main__':      # skill_gs.py 工作目錄 出圖目錄 capture目錄 m|f [再修]：再修＝從上次的結果接著走
    src, out, clips = sys.argv[1:4]; sexes = sys.argv[4] if len(sys.argv) > 4 else 'm'
    for sex in sexes:
        A = Actor(src, 'gs', sex); A.stance(np.load(f'{src}/stance_gs{sex}.npy')); N = Native(A, src, clips, two=True); clip = Clip(A, f'{src}/../H_{sex}.json', 'H_Attack')
        Q0 = [{s: unread(W, s, sex) for s in 'LR'} for W in ([dict(zip(A.bones, w.astype(float))) for w in np.load(f'{src}/GS_CRAG_{sex}.npy')] if '再修' in sys.argv else [])]
        F, Q, err = solve_gs(A, crag(A), clip, N=N, Q0=Q0); D = Depth(A); deep = [D(W) for W in F]; tips = [(A.gear(W)['trial-sword'] @ (0, 0, 1.4, 1))[:3] for W in F]
        print(sex, '手腕最大（左尺偏 左掌屈 右尺偏 右掌屈）', *wrists(Q), '左掌離柄最多', err.max().round(3)); print('肘角（左右）', {i: bends(F[i]) for i in (18, 22, 26, 29, 31, 33, 36)}, '劍尖高', {i: round(float(tips[i][1]) * 100, 1) for i in range(28, 40)}, '右掌', {i: E.palm(F[i]['RightHand'], 'R').round(2).tolist() for i in (22, 31, 35)})
        print({k: (float(a), float(b)) for k, (a, b) in report(A, F, 1 / 60).items()}); print('穿插', ' '.join(f'{i}:{round(v[0] * 1000)}{v[1]}' for i, d in enumerate(deep) for v in d.values()))
        np.save(f'{src}/GS_CRAG_{sex}.npy', np.array([[W[b] for b in A.bones] for W in F], np.float32)); rows = [local(A, W)[0] for W in F]; json.dump([[float(v) for s in ('Left', 'Right') for b in ('Shoulder', 'Arm', 'ForeArm', 'Hand') for v in r[s + b]] for r in rows], open(f'{src}/rows_GS_CRAG_{sex}.json', 'w'))
        sheet(A, F, [.1, .2, .3, .38, .43, .467, .483, .5, .517, .583, .75, .95], ('右前', '左', '後', '上'), f'{out}/crag_{sex}.jpg', 12, at=(0, .8, .15), dist=4.6, size=(215, 235))
