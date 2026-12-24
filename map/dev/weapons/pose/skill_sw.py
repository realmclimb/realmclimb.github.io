"""雙手劍 迴身橫掃 GS_SWEEP：0.75 秒、第 0.36 秒命中；之後 0.2 秒收回戰鬥站姿。
底是原生雙手轉身平掃 H_Skill_02（製作人 12-24 在 Meshy 產的）：腰先轉、劍後到，胸口一路領先劍約 100 度。
軀幹、頭、兩臂都照它走；片段播到哪一秒由劍的方位反推，所以劍掃過正前方那一格一定對得上命中時刻。
腳步另排：左腳前掌為軸，右腳繞一圈回到原位（片段的腳會滑，也不會停在我們左腳在前的站姿）。
12-24 定案的順序（後面幾步用 CLIP=GS_SWEEP skill_fix.py）：
  男：skill_sw.py m、sword 46 3 -.014 0 0、grip、elbow L 26.5 2 -12、skill_sw.py m 腳、grip
  女：skill_sw.py f、grip、skill_sw.py f 腳、elbow L 38 1.5 -5、sword 22.4 .8 0 0 2"""
from skill_gs import *
# 左手只限這招：前臂扭轉（L:p）與肘彎（L:b）超過這裡，皮膚就擰成一團、手肘截面塌掉，原生片段從不到那裡
LEFT = {'m': {'L:p': (-82, 24), 'L:b': (2, 73)}, 'f': {'L:p': (-59, 50), 'L:b': (2, 71)}}
TURN = -6      # 片段整個往右轉幾度，收尾時骨盆剛好回到站姿


class Spin(Clip):
    """整副骨架擺出來量一次：每格劍（右手掌軸）的方位，解開繞圈"""
    def __init__(self, A, path, name='H_Skill_02'):
        super().__init__(A, path, name); az = []
        for f in self.F:
            R = self.P.copy()
            for b in ('Hips', 'Spine', 'Spine1', 'Spine2', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand'): R = R @ Rotation.from_quat(f[b]).as_matrix()
            az.append(np.degrees(np.arctan2(R[0, 2], R[2, 2])))
        self.az = np.degrees(np.unwrap(np.radians(az))) + TURN
    def when(self, az): return float(np.interp(az, self.az, np.arange(len(self.az)) / 60))


def sweep(A, clip):
    kl, kr = knee0(A, 'L'), knee0(A, 'R'); end = .95; near, wide = (.58, .95) if A.sex == 'm' else (.48, .76)      # 女角腿較短，跨小一點
    # 劍的方位（0＝正前方，正值往左）：站姿 −51 → 拉到右後 −150 → 0.36 秒過正前方 → 再繞一圈回到站姿
    az = [(0, -51), (.04, -58), (.10, -112), (.15, -146), (.18, -149), (.24, -124), (.30, -72), (.36, 0), (.42, 92), (.48, 182), (.54, 250), (.60, 292), (.66, 312), (.74, 317), (.86, 311), (.95, 309)]
    c = Curves({'az': az}, end, soft=.010); T = np.linspace(0, end, 116); u = [(float(t), clip.when(c('az', t)) if .17 < t < .56 else None) for t in T]
    first, last = clip.when(c('az', .17)), clip.when(c('az', .56)); u = [(t, v if v is not None else first * t / .17 if t < .3 else last + .035 * (1 - np.exp(-(t - .56) / .05))) for t, v in u]
    return dict(end=end, hit=.36, keys={
        'az': az, 'u': {'soft': .008, 'keys': u},
        'k': {'soft': .012, 'keys': [(0, 0), (.03, .05), (.14, .9), (.18, 1), (.54, 1), (.64, .62), (.74, .22), (.84, .03), (.90, 0), (.95, 0)]},
        # 劍身仰角：站姿 26 度 → 橫掃時放平、略往前壓 → 收回
        'el': [(0, 26), (.06, 20), (.15, 5), (.24, 2), (.48, 0), (.58, 4), (.70, 18), (.82, 26), (.95, 26)],
        'wd': [(0, 0), (.06, .3), (.15, 1), (.60, 1), (.74, .5), (.86, 0), (.95, 0)],
        'hip': [(0, (0, 0, 0)), (.10, (-.01, -.06, -.03)), (.18, (.02, -.085, .05)), (.25, (.075, -.075, .17)), (.30, (.13, -.09, .18)), (.36, (.19, -.115, .15)), (.46, (.20, -.12, .12)), (.56, (.10, -.07, .06)), (.68, (.02, -.035, .015)), (.82, (0, -.01, 0)), (.95, (0, 0, 0))],
        # 右腳前掌繞著左腳前掌走：（方位, 距離, 離地）；方位 −145＝站姿的右後
        'goR': [(0, (0, 1, 0)), (.13, (0, 1, 0)), (.17, (.07, .88, .04)), (.25, (.42, near, .08)), (.31, (.68, wide * .86, .05)), (.345, (.745, wide, 0)), (.505, (.745, wide, 0)), (.56, (.87, .5 + wide / 2, .05)), (.62, (1, 1, 0)), (.95, (1, 1, 0))],
        'turnR': [(0, 0), (.12, 0), (.25, 130), (.36, 238), (.49, 262), (.62, 360), (.95, 360)],
        'heelR': [(0, 0), (.10, 14), (.17, 26), (.28, 12), (.36, 6), (.46, 22), (.55, 20), (.64, 0), (.95, 0)],
        'turnL': [(0, 0), (.10, 6), (.18, 42), (.27, 130), (.36, 222), (.46, 285), (.56, 330), (.68, 360), (.95, 360)],
        'heelL': [(0, 0), (.12, 6), (.22, 16), (.46, 16), (.58, 8), (.68, 0), (.95, 0)],
        'kneeL': [(0, kl), (.10, kl), (.24, .18), (.52, .18), (.70, kl), (.95, kl)], 'kneeR': [(0, kr), (.10, kr), (.24, .18), (.52, .18), (.70, kr), (.95, kr)],
    })


def legs(A, W, C, t):
    toe0 = {s: A.W0[E.SIDE[s][0] + 'ToeBase'][:3, 3] * (1, 0, 1) for s in 'LR'}; v = toe0['R'] - toe0['L']; a0, r0 = np.degrees(np.arctan2(v[0], v[2])), np.hypot(v[0], v[2]); w, r, up = C('goR', t); a = np.radians(a0 + 360 * w)
    at = {'L': toe0['L'], 'R': toe0['L'] + np.array((np.sin(a) * r * r0, up, np.cos(a) * r * r0))}
    for s in 'LR':
        n, k = E.SIDE[s]; F0 = A.W0[n + 'Foot']; rot = E.ry(C('turn' + s, t)); fwd = rot @ E.nz((A.W0[n + 'ToeBase'][:3, 3] - F0[:3, 3]) * (1, 0, 1)); tip = Rotation.from_rotvec(np.cross((0, 1, 0), fwd) * np.radians(C('heel' + s, t))).as_matrix()
        ankle = at[s] + tip @ rot @ (F0[:3, 3] - toe0[s]); kn = E.nz(fwd + rot @ np.array((k * C('knee' + s, t), 0, 0))); W['_bend' + s] = E.leg(A, W, s, ankle, kn, tip @ rot @ F0[:3, :3]); W['_reach' + s] = np.linalg.norm(W[n + 'Foot'][:3, 3] - ankle)


def aim(az, el):
    """（劍尖方向, 刀刃往左掃時朝的方向）"""
    a, e = np.radians((az, el)); return np.array((np.cos(e) * np.sin(a), np.sin(e), np.cos(e) * np.cos(a))), np.array((np.cos(a), 0, -np.sin(a)))


def solve_sw(A, plan, clip, dt=1 / 60, N=None, Q0=None, only=None):
    FREE.update(LEFT[A.sex]); C = Curves(plan['keys'], plan['end']); n = int(round(plan['end'] / dt)); T = [i * dt for i in range(n + 1)]; k = lambda t: float(np.clip(C('k', t), 0, 1))
    Ws = [body(A, C, t, clip.torso(C('u', t), k(t), TURN), legs) for t in T]; refs = []
    for t, W in zip(T, Ws):
        q = {}
        for s in 'LR':
            m = E.SIDE[s][0]; up = 'Spine2'
            for b, r in zip(('Shoulder', 'Arm', 'ForeArm', 'Hand'), clip.arm(s, C('u', t), k(t))):
                b = m + b; w = W[up] @ E.mat(r.as_matrix(), (np.linalg.inv(A.W0[up]) @ A.W0[b])[:3, 3]); mv = w @ np.linalg.inv(W[b])
                for x in E.under(A, W, b): W[x] = mv @ W[x]
                up = b
            q[s] = unread(W, s, A.sex)
        refs.append(q)
    if only == 'body': return Ws, refs, T
    def goal(i):
        W = Ws[i]; t = T[i]; d, e = aim(C('az', t), C('el', t)); wd = C('wd', t); field = E.Body(W, .02); q0 = {s: E.put(W, refs[i], A.sex)[E.SIDE[s][0] + 'Hand'] for s in 'LR'}; mid = (E.palm(q0['R'], 'R') + E.palm(q0['L'], 'L')) / 2; sig = np.sign(q0['R'][:3, 1] @ e) or 1
        def want(H):
            R_, L = H['R'], H['L']; pr, pl = E.palm(R_, 'R'), E.palm(L, 'L'); a = R_[:3, 2]; off = L[:3, 2] - a; slack = np.linalg.norm(off); line = pr + a * ROD[:, :1]
            return np.concatenate(((pl - pr - a * GAP) * 10, off * max(0, 1 - .30 / max(slack, 1e-6)) * 2, field.push(line) * 5, (a - d) * 1.6 * wd, (R_[:3, 1] - e * sig) * .35 * wd, ((pr + pl) / 2 - mid) * 1.5, field.push(np.array((H['Re'], H['Le'], R_[:3, 3], L[:3, 3]))) * 3, N.penalty(W, H, 'R') * 1.1, N.penalty(W, H, 'L') * 1.1))
        return want
    G = [goal(i) for i in range(n + 1)]; lim = {**FREE, **{x: (-181, 181) for x in ('φ', 'a', 'r', 'p')}}
    Q = Q0 or [E.solve(Ws[i], A.sex, refs[i], 'LR', G[i], keep=.05, limit=lim, rounds=40, tight={'d': .3, 'e': .3, 'p': .6})[0] for i in range(n + 1)]
    cap = dict(cap={s: N.range[s]['肘速']['high'] * .93 for s in 'LR'}, firm=[float(np.exp(-((t - .36) / .12) ** 4)) for t in T])
    if Q0: Q = calm_elbows(A, Ws, G, settle_arms(A, Ws, G, Q, sigma=.9, keep=.2), sigma=.7, passes=2, **cap)
    else: Q = settle_arms(A, Ws, G, calm_elbows(A, Ws, G, settle_arms(A, Ws, G, Q, sigma=1.1), sigma=2.2, passes=3, **cap), sigma=1., keep=.10)
    Q = anchor_ends(A, Ws, Q, dt, lead=.05, tail=.08); F = [E.put(W, q, A.sex) for W, q in zip(Ws, Q)]
    return F, Q, np.array([np.linalg.norm(E.palm(w['LeftHand'], 'L') - E.palm(w['RightHand'], 'R') - w['RightHand'][:3, 2] * GAP) for w in F])


def load(src, clips, sex, N=True):
    A = Actor(src, 'gs', sex); A.stance(np.array(json.loads(Path(f'{src}/stance_gs{sex}.json').read_text()))); N = Native(A, src, clips, two=True); ready(A, N, **(dict(bend=72, way=(.06, 0, .07), turn=40, twist=12) if sex == 'f' else {})); return A, N, Spin(A, f'{src}/../H_{sex}.json')


if __name__ == '__main__':      # 先跑 skill_src.mjs。skill_sw.py 工作目錄/a 出圖目錄 capture目錄 m|f [再修|身體|腳]：身體＝只排軀幹與腳步出圖，很快；腳＝手臂不動，只重擺兩腿
    src, out, clips = sys.argv[1:4]; sexes = sys.argv[4] if len(sys.argv) > 4 else 'm'
    for sex in sexes:
        A, N, clip = load(src, clips, sex); plan = sweep(A, clip); times = [0, .10, .17, .25, .30, .333, .367, .417, .467, .533, .60, .70, .82, .95]
        if '腳' in sys.argv:      # 手臂已經解好，只換兩腿
            F = [dict(zip(A.bones, w.astype(float))) for w in np.load(f'{src}/GS_SWEEP_{sex}.npy')]; Ws = solve_sw(A, plan, clip, N=N, only='body')[0]
            for W, X in zip(F, Ws): W.update({b: X[b] for b in A.bones if 'Leg' in b or 'Foot' in b or 'Toe' in b})
            np.save(f'{src}/GS_SWEEP_{sex}.npy', np.array([[W[b] for b in A.bones] for W in F], np.float32))
        elif '身體' in sys.argv:
            F, _, T = solve_sw(A, plan, clip, N=N, only='body'); print(sex, '腳構不到（公分）', ' '.join(f"{s}{i}:{W['_reach' + s] * 100:.1f}" for i, W in enumerate(F) for s in 'LR' if W['_reach' + s] > .003))
        else:
            Q0 = [{s: unread(W, s, sex) for s in 'LR'} for W in ([dict(zip(A.bones, w.astype(float))) for w in np.load(f'{src}/GS_SWEEP_{sex}.npy')] if '再修' in sys.argv else [])]
            F, Q, err = solve_sw(A, plan, clip, N=N, Q0=Q0); D = Depth(A); deep = [D(W) for W in F]; C = Curves(plan['keys'], plan['end'])
            print(sex, '手腕最大', *wrists(Q), '左掌離柄最多', err.max().round(3)); print('劍方位 目標／實際／仰角', ' '.join(f"{i}:{C('az', i / 60):.0f}/{np.degrees(np.arctan2(W['RightHand'][0, 2], W['RightHand'][2, 2])):.0f}/{np.degrees(np.arcsin(W['RightHand'][1, 2])):.0f}" for i, W in enumerate(F) if i % 3 == 0 or 19 < i < 25))
            print({k: (float(a), float(b)) for k, (a, b) in report(A, F, 1 / 60).items()}); print('穿插', ' '.join(f'{i}:{round(v[0] * 1000)}{v[1]}' for i, d in enumerate(deep) for v in d.values())); print('腳構不到（公分）', ' '.join(f"{s}{i}:{W['_reach' + s] * 100:.1f}" for i, W in enumerate(F) for s in 'LR' if W.get('_reach' + s, 0) > .003))
            np.save(f'{src}/GS_SWEEP_{sex}.npy', np.array([[W[b] for b in A.bones] for W in F], np.float32)); json.dump([[float(v) for s in ('Left', 'Right') for b in ('Shoulder', 'Arm', 'ForeArm', 'Hand') for v in r[s + b]] for r in (local(A, W)[0] for W in F)], open(f'{src}/rows_GS_SWEEP_{sex}.json', 'w'))
        sheet(A, F, times, ('右前', '左', '後', '上'), f'{out}/sweep_{sex}.jpg', len(times), at=(0, .8, .1), dist=5.2, size=(190, 215))
