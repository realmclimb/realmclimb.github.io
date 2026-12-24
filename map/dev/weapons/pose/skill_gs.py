"""雙手劍技能的整身動作。崩山斬 GS_CRAG：0.95 秒、第 0.52 秒命中；之後 0.2 秒收回戰鬥站姿。
底是原生雙手重擊 H_Attack（製作人 12-24 在 Meshy 產的）：軀幹、兩臂都照它走，只改時間分配、轉回我們左腳在前的站姿，再求雙手握在同一根柄上"""
from skill_pose import *
# 停住那幾格（0.52～0.60 秒）在原生軀幹上加的小幅修正：讓兩臂伸直、劍尖落地，柄尾和護手離開兩腿。整身一起搜出來的
HOLD = {'m': {'hip': (-0.042, -0.099, 0.21), 'hr': (0.0, 35.8, -13.3), 'sp': (46.6, 3.1, -26.8), 'sR': (16.6, 18.5), 'sL': (11.3, 6.3), 'turn': -82.2, 'foot': 0.089, 'kL': 0.83, 'kR': 0.15, 'at': (-0.033, 0.273, 0.526), 'sw': (-11.1, 1.2), 'q': {'L': {'φ': -1.4, 'a': 6.1, 'r': 101.1, 'b': 21.7, 'p': -69.3, 'd': 6.2, 'e': -3.1}, 'R': {'φ': 10.3, 'a': -12.9, 'r': 65.7, 'b': 2.0, 'p': -90.4, 'd': 15.6, 'e': -18.4}}}, 'f': {'hip': (-0.079, -0.089, 0.254), 'hr': (0.0, 34.1, -14.9), 'sp': (45.9, -11.3, -18.3), 'sR': (-16.7, 19.4), 'sL': (4.3, -1.2), 'turn': -72.3, 'foot': 0.01, 'kL': 1.19, 'kR': 0.09, 'at': (-0.039, 0.302, 0.519), 'sw': (-12.3, 1.6), 'q': {'L': {'φ': -2.2, 'a': 4.5, 'r': 108.3, 'b': 14.3, 'p': -66.6, 'd': -1.7, 'e': -18.8}, 'R': {'φ': 14.0, 'a': -10.8, 'r': 54.4, 'b': 2.2, 'p': -90.4, 'd': 17.9, 'e': -19.5}}}}
GAP = -.142      # 左掌在劍柄上的位置（相對右掌，沿劍身）。片段裡兩掌相距 9～20 公分不等，一律收成這個固定距離：右手照片段，左手沿柄滑過去
ROD = np.array(((-.297, .05), (-.24, .045), (.17, .06), (.32, .06), (.5, .055), (.7, .055), (.9, .055), (1.1, .055), (1.35, .05)))

DEEP = -.060      # 停住時劍尖中線的高度。劍尖下緣再低 5.5 公分；遊戲會照腳底把人抬高約 4 公分，實際入土約 7.5 公分
EDGE = np.linspace(.15, 1.35, 13)[:, None]      # 劍身上的取樣點，用來離頭髮遠一點


def euler(d, e):
    """劍的朝向 → (theta, tilt, yaw)，與 blade() 相反"""
    R_ = np.column_stack((np.cross(-e, d), -e, d)); y, z, x = Rotation.from_matrix(R_).as_euler('YZX', degrees=True); return -x, z, y


def knee0(A, s):
    """戰鬥站姿的膝蓋朝外多少：頭尾要和站姿一樣，不然起手膝蓋會跳一下"""
    one = lambda v: [(0, v), (1, v)]; best = min(np.linspace(-1.2, 1.6, 57), key=lambda x: np.linalg.norm(body(A, Curves({'knee' + s: one(float(x))}, 1), 0)[E.SIDE[s][0] + 'Leg'][:3, 3] - A.W0[E.SIDE[s][0] + 'Leg'][:3, 3])); return float(best)


def crag(A):
    kl, kr = knee0(A, 'L'), knee0(A, 'R')
    wide, look = (0, 0) if A.sex == 'm' else (15, 14)      # 女角頭髮較寬：劍再往外倒一點、頭多轉開一點
    g0 = facing(A); Z = {k: np.array(v, float) if isinstance(v, tuple) else v for k, v in HOLD[A.sex].items() if k != 'q'}; hx, hy, hz = Z['hip']; fx = Z['foot']; rise = lambda v: [(0, (0,) * len(v)), (.42, (0,) * len(v)), (.525, v), (.60, v), (.74, v * .6), (.95, v * .1), (1.12, (0,) * len(v))]
    return dict(end=1.15, hit=.52, roll=20 if A.sex == 'm' else 26, q=HOLD[A.sex]['q'], keys={
        # 我們的秒 → 片段的秒。0.43～0.52 是原速（下劈那一下不加快），前後的蓄力與收招才壓縮
        'u': [(0, .24), (.12, .36), (.24, .56), (.33, .74), (.40, .93), (.44, 1.015), (.52, 1.10), (.60, 1.18), (.72, 1.66), (.86, 1.92), (1.0, 2.10), (1.15, 2.16)],
        'k': {'soft': .012, 'keys': [(0, 0), (.04, .06), (.16, .85), (.22, 1), (.78, 1), (.92, .6), (1.03, .2), (1.10, .0), (1.15, 0)]},
        # 片段是右腳在前、劈完骨盆轉到左前 75 度；我們左腳在前，整個人往右轉回來
        'turn': [(0, -50), (.20, -46), (.36, -36), (.44, -44), (.52, Z['turn']), (.62, Z['turn']), (.80, Z['turn'] * .5 - 27), (1.15, -50)],
        'hip': [(0, (0, 0, 0)), (.12, (.0, -.03, -.03)), (.30, (.01, .03, -.09)), (.38, (.01, .035, -.075)), (.45, (hx * .35, hy * .2, hz * .45)), (.50, (hx * .8, hy * .7, hz * .85)), (.53, (hx, hy, hz)), (.60, (hx, hy - .004, hz)), (.72, (hx * .8, hy * .8, hz * .8)), (.88, (hx * .3, hy * .4, hz * .28)), (1.02, (0, -.01, .005)), (1.15, (0, 0, 0))],
        # 片段手上沒有劍，劍的方向自己定：從右肩後上方沿直立的面往下劈，不從側面掃。wd、wp＝方向、握點要管多緊
        'sword': {'soft': .006, 'keys': [(0, (60, 40, -10)), (.14, (84, 30, -10)), (.24, (110, 30 + wide, -9)), (.34, (128, 29 + wide, -10)), (.395, (126, 27 + wide, -8)), (.43, (112, 27 + wide, -5)), (.452, (90, 23 + wide, -4)), (.472, (62, 15, -3)), (.49, (32, 6, -1)), (.503, (9, 1, 0)), (.52, (Z['sw'][0], 0, Z['sw'][1])), (.61, (Z['sw'][0], 0, Z['sw'][1])), (.70, (14, 9, -4)), (.80, (34, 24, -10)), (.90, (52, 36, -12)), (1.15, (60, 40, -10))]},
        'wd': [(0, 0), (.08, 0), (.18, .7), (.50, .9), (.64, .9), (.78, .35), (.92, 0), (1.15, 0)],
        'palm': [(0, (-.1, .8, .3)), (.24, (-.28, 1.38, .10)), (.37, (-.28, 1.40, .09)), (.40, (-.26, 1.38, .18)), (.44, (-.25, 1.15, .43)), (.48, (-.11, .76, .56)), (.505, Z['at'] + (0, .10, .03)), (.52, Z['at']), (.61, Z['at']), (.70, (-.09, .57, .54)), (.78, (-.13, .72, .52)), (.90, (-.15, .79, .45)), (1.15, (-.1, .8, .3))],
        'wp': [(0, 0), (.10, 0), (.24, .9), (.40, .9), (.45, .8), (.50, 1.2), (.62, 1.8), (.82, 1.2), (.94, .5), (1.05, 0), (1.15, 0)],
        'gaze': [(0, g0), (.14, (-10, 2, -5)), (.33, (-6 + look, 4, -8)), (.43, (-2 + look * .6, -2, -6)), (.52, (4, -20, 0)), (.62, (4, -26, 0)), (.76, (2, -22, 0)), (.95, (-12, -10, 0)), (1.15, g0)],
        'footL': [(0, (0, 0, 0)), (.16, (0, 0, 0)), (.30, (.015, .10, .0)), (.38, (.02, .135, .07)), (.455, (fx, .04, .222)), (.485, (fx, 0, .23)), (.74, (fx, 0, .23)), (.765, (fx * .95, .02, .225)), (.85, (fx * .5, .055, .11)), (.945, (0, .02, .004)), (.98, (0, 0, 0)), (1.15, (0, 0, 0))],
        'kneeL': [(0, kl), (.12, kl), (.42, .18), (.505, Z['kL']), (.68, Z['kL']), (.9, .18), (1.08, kl), (1.15, kl)],
        'kneeR': [(0, kr), (.12, kr), (.42, .18), (.505, Z['kR']), (.68, Z['kR']), (.9, .18), (1.08, kr), (1.15, kr)],
        'hipRot': rise(Z['hr']), 'spine': rise(Z['sp']), 'shrugR': rise(Z['sR']), 'shrugL': rise(Z['sL']),
        'ballL': [(0, (0, 0)), (.18, (0, 0)), (.32, (0, 12)), (.44, (0, -10)), (.49, (0, 0)), (.72, (0, 0)), (.83, (0, 16)), (.97, (0, 0)), (1.15, (0, 0))],
        'ballR': [(0, (0, 0)), (.12, (0, 0)), (.32, (0, 10)), (.41, (0, 16)), (.52, (-30, 32)), (.60, (-34, 38)), (.72, (-30, 32)), (.97, (0, 0)), (1.15, (0, 0))],
    })


def ready(A, N, bend=76, way=(.01, .05, .11), turn=0, twist=0):
    """頭尾兩格的預備姿勢：身體就是戰鬥站姿，只把劍往前送一點，左肘打開到 bend 度以內。
    站姿的左肘折到 120 度，袖口和手肘截面本來就低於原生雙手動作；片段從這個姿勢起手、收到這個姿勢，和站姿之間交給播放器淡入"""
    W = A.W0; R0, L0 = W['RightHand'].copy(), W['LeftHand'].copy(); p0 = E.palm(R0, 'R'); root = W['LeftArm'][:3, 3]; way = np.array(way); field = E.Body(W, .035)
    def want(H):
        R_, L = H['R'], H['L']; pr, pl = E.palm(R_, 'R'), E.palm(L, 'L'); a = R_[:3, 2]; off = L[:3, 2] - a; u = E.nz(H['Le'] - root); f = E.nz(L[:3, 3] - H['Le']); line = pr + a * ROD[:, :1]
        return np.concatenate(((pr - p0 - way) * 2, (a - R0[:3, 2]) * 1.2, (R_[:3, 1] - R0[:3, 1]) * .3, (pl - pr - a * GAP) * 10, off * max(0, 1 - .30 / max(np.linalg.norm(off), 1e-6)) * 2, [max(0, np.cos(np.radians(bend - 4)) - u @ f) * 4], field.push(line) * 5, field.push(np.array((H['Re'], H['Le'], R_[:3, 3], L[:3, 3]))) * 3, N.penalty(W, H, 'R') * 1.1, N.penalty(W, H, 'L') * 1.1))
    q0 = {**A.q0, 'L': {**A.q0['L'], 'p': A.q0['L']['p'] + turn}}; q = E.solve(W, A.sex, q0, 'LR', want, keep=.02, limit=FREE, rounds=80)[0]
    if twist: q = roll(A, [W], [q], 'L', [twist])[0]
    w = E.put(W, q, A.sex)
    for b in W:
        if b.startswith(('LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand')): W[b] = w[b]
    A.q0 = E.angles(W, A.sex); return q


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
        W = Ws[i]; h = hold(T[i]); floor = DEEP if plan['hit'] - .006 < T[i] < .605 else .075; long = float(np.exp(-(max(0, .39 - T[i], T[i] - .98) / .03) ** 2)); head = (W['Head'] @ (0, .17, 0, 1))[:3]; hair = .39 if A.sex == 'm' else .475; d, e = blade(*C('sword', T[i])); wd, at, wp = C('wd', T[i]), C('palm', T[i]), C('wp', T[i]); field = E.Body(W, .012 + .012 * (1 - h))
        def want(H):
            R_, L = H['R'], H['L']; pr, pl = E.palm(R_, 'R'), E.palm(L, 'L'); a = R_[:3, 2]; off = L[:3, 2] - a; slack = np.linalg.norm(off); line = pr + a * ROD[:, :1]; p = R_[:3, :3] @ tip[:3] + R_[:3, 3]; st = []
            # 停住時兩臂幾乎打直；下劈與收招途中手肘也不縮成銳角
            for s, m in (('R', 'Right'), ('L', 'Left')): u = E.nz(H[s + 'e'] - W[m + 'Arm'][:3, 3]); f = E.nz(H[s][:3, 3] - H[s + 'e']); st += [max(0, np.cos(np.radians(26)) - u @ f) * 2.4 * h, max(0, np.cos(np.radians(66)) - u @ f) * 1.6 * long]
            return np.concatenate(((pl - pr - a * GAP) * 10, off * max(0, 1 - .30 / max(slack, 1e-6)) * 2, field.push(line) * 5, np.maximum(0, hair - np.linalg.norm(pr + a * EDGE - head, axis=1)) * 5, [min(0, p[1] - floor) * 9, (p[1] - DEEP) * 7 * h, (p[0] - .02) * .8 * h], (a - d) * wd, (R_[:3, 1] - e) * .25 * wd, (pr - at) * wp, st, field.push(np.array((H['Re'], H['Le'], R_[:3, 3], L[:3, 3]))) * 3, N.penalty(W, H, 'R') * 1.1, N.penalty(W, H, 'L') * 1.1))
        return want
    G = [goal(i) for i in range(n + 1)]; lim = {**FREE, **{x: (-181, 181) for x in ('φ', 'a', 'r', 'p')}}
    def first(i):      # 停住那幾格另外從搜好的手臂角度出發，取誤差小的
        go = lambda q, keep: E.solve(Ws[i], A.sex, q, 'LR', G[i], keep=keep, limit=lim, rounds=40, tight={'d': .3, 'e': .3, 'p': .6}); return min([go(refs[i], .05)] + ([go(plan['q'], .02)] if hold(T[i]) > .3 else []), key=lambda x: x[1])[0]
    Q = Q0 or [first(i) for i in range(n + 1)]
    cap = dict(cap={s: N.range[s]['肘速']['high'] * .93 for s in 'LR'}, firm=[float(np.exp(-((t - .47) / .07) ** 4)) for t in T])
    if Q0: Q = calm_elbows(A, Ws, G, settle_arms(A, Ws, G, Q, sigma=.9, keep=.2), sigma=.7, passes=2, **cap)      # 再修：只輕輕抹，不重找姿勢
    else: Q = settle_arms(A, Ws, G, calm_elbows(A, Ws, G, settle_arms(A, Ws, G, Q, sigma=1.1), sigma=2.2, passes=3, **cap), sigma=1., keep=.10)
    Q = anchor_ends(A, Ws, Q, dt, lead=.05, tail=.08)
    Q = roll(A, Ws, Q, 'L', [plan['roll'] * float(np.exp(-(max(0, .50 - t, t - .585) / .035) ** 2)) for t in T]); F = [E.put(W, q, A.sex) for W, q in zip(Ws, Q)]
    return F, Q, np.array([np.linalg.norm(E.palm(w['LeftHand'], 'L') - E.palm(w['RightHand'], 'R') - w['RightHand'][:3, 2] * GAP) for w in F])


def roll(A, Ws, Q, s, move):
    """手心繞著劍柄滾幾度：握的位置、劍的方向都不變，把前臂超出原生範圍的扭轉放掉（move＝每格前臂要少扭幾度，正負是方向）"""
    out = []; other = 'R' if s == 'L' else 'L'; n = E.SIDE[s][0]
    for W, q, d in zip(Ws, Q, move):
        if abs(d) < .5: out.append(q); continue
        w = E.put(W, q, A.sex); H0, e0 = w[n + 'Hand'], w[n + 'ForeArm'][:3, 3]; g = w[E.SIDE[other][0] + 'Hand']; p0 = E.palm(g, other) + g[:3, 2] * (GAP if s == 'L' else -GAP); q0 = {**q, s: {**q[s], 'p': q[s]['p'] + d}}
        r = E.solve(W, A.sex, q0, s, lambda H: np.concatenate(((H[s][:3, 2] - H0[:3, 2]) * 4, (E.palm(H[s], s) - p0) * 30, (H[s + 'e'] - e0) * 1.5)), keep=.02, tight={'p': 18}, limit={**FREE, **{x: (-181, 181) for x in ('φ', 'a', 'r')}, 'p': (-108, 108)}, rounds=25)[0]; out.append({**r, other: q[other]})
    return out


def sheet(A, F, times, views, out, cols, **kw):
    cells = [picture(A, F[min(len(F) - 1, round(t * 60))], v, text=f'{t:.2f} {v}', **kw) for v in views for t in times]; ras.grid(cells, cols).save(out, quality=88)


def wrists(Q):
    """兩手最大的尺偏、掌屈，和超過 20 度的格"""
    v = np.array([[abs(q[s][k]) for s in 'LR' for k in 'de'] for q in Q]); return v.max(0).round(1), [i for i in range(len(v)) if v[i].max() > 20]


def bends(W): return [round(180 - float(np.degrees(np.arccos(np.clip(E.nz(W[n + 'ForeArm'][:3, 3] - W[n + 'Arm'][:3, 3]) @ E.nz(W[n + 'Hand'][:3, 3] - W[n + 'ForeArm'][:3, 3]), -1, 1))))) for n in ('Left', 'Right')]


if __name__ == '__main__':      # 先跑 skill_src.mjs。skill_gs.py 工作目錄/a 出圖目錄 capture目錄 m|f [再修]：再修＝從上次的結果接著走
    src, out, clips = sys.argv[1:4]; sexes = sys.argv[4] if len(sys.argv) > 4 else 'm'
    for sex in sexes:
        A = Actor(src, 'gs', sex); A.stance(np.array(json.loads(Path(f'{src}/stance_gs{sex}.json').read_text()))); N = Native(A, src, clips, two=True); ready(A, N, **(dict(bend=72, way=(.06, 0, .07), turn=40, twist=12) if sex == 'f' else {})); clip = Clip(A, f'{src}/../H_{sex}.json', 'H_Attack')
        Q0 = [{s: unread(W, s, sex) for s in 'LR'} for W in ([dict(zip(A.bones, w.astype(float))) for w in np.load(f'{src}/GS_CRAG_{sex}.npy')] if '再修' in sys.argv else [])]
        F, Q, err = solve_gs(A, crag(A), clip, N=N, Q0=Q0); D = Depth(A); deep = [D(W) for W in F]; tips = [(A.gear(W)['trial-sword'] @ (0, 0, 1.4, 1))[:3] for W in F]
        print(sex, '手腕最大（左尺偏 左掌屈 右尺偏 右掌屈）', *wrists(Q), '左掌離柄最多', err.max().round(3)); print('預備姿勢肘角', bends(A.W0)); print('肘角（左右）', {i: bends(F[i]) for i in (18, 22, 26, 29, 31, 33, 36)}, '劍尖高', {i: round(float(tips[i][1]) * 100, 1) for i in range(28, 40)}, '右掌', {i: E.palm(F[i]['RightHand'], 'R').round(2).tolist() for i in (22, 31, 35)})
        print({k: (float(a), float(b)) for k, (a, b) in report(A, F, 1 / 60).items()}); print('穿插', ' '.join(f'{i}:{round(v[0] * 1000)}{v[1]}' for i, d in enumerate(deep) for v in d.values()))
        np.save(f'{src}/GS_CRAG_{sex}.npy', np.array([[W[b] for b in A.bones] for W in F], np.float32)); rows = [local(A, W)[0] for W in F]; json.dump([[float(v) for s in ('Left', 'Right') for b in ('Shoulder', 'Arm', 'ForeArm', 'Hand') for v in r[s + b]] for r in rows], open(f'{src}/rows_GS_CRAG_{sex}.json', 'w'))
        sheet(A, F, [.1, .2, .3, .38, .43, .467, .483, .5, .517, .583, .75, .95], ('右前', '左', '後', '上'), f'{out}/crag_{sex}.jpg', 12, at=(0, .8, .15), dist=4.6, size=(215, 235))
