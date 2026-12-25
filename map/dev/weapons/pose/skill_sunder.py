"""雙刀 裂甲 TW_SUNDER：0.50 秒，第 0.24 秒命中，不位移；之後 0.22 秒收回戰鬥站姿。
兩把刀交疊成窄窄的 X 一起往前刺進去（右刀在上），命中時兩個刀尖同時由內往外掃過正前方，再往兩側撕開。
底是原生 MH_A3 的反手外撥（手由胸前往外甩開），左手是鏡射；軀幹：右轉收身 → 左腳踏前、轉腰壓上去 → 撕開時胸口挺開"""
from skill_tw import *
END, HIT = .72, .24
# 刀尖方位（世界，右手往左為正、左手鏡射）：站姿 → 收在胸前、兩刀交疊朝前 → 命中過正前方 → 往外撕 → 收回；el＝仰角；on＝多緊
WAY = {'az': {'R': [(.095, 12), (.145, 28), (.188, 25), (.224, 0), (.272, -58), (.325, -92), (.39, -90), (.48, -82)], 'L': [(.095, 26), (.14, 30), (.19, 26), (.227, 0), (.278, -50), (.33, -80), (.39, -88), (.48, -60)]},
       'el': {'R': [(.09, 12), (.14, 3), (.197, -3), (.24, -3), (.30, -6), (.38, -8), (.48, -22)], 'L': [(.09, 8), (.14, 1), (.197, -3), (.24, -3), (.30, -6), (.38, -6), (.48, -3)]},
       'on': [(0, .2), (.04, .4), (.09, .8), (.20, 1), (.30, .9), (.38, .7), (.50, .4), (.62, .3)]}
# 手在胸口座標的位置（公分：往外、往上、往前）：收在胸前 → 一起刺出去 → 命中 → 往兩側撕開；GO＝多緊
HAND = {'R': [(0, (31, -29, -10)), (.05, (26, -20, 0)), (.10, (17, -8, 16)), (.15, (12, 0, 29)), (.20, (11, 6, 37)), (.24, (20, 3, 36)), (.29, (37, -2, 24)), (.34, (46, -7, 9)), (.42, (46, -13, 1)), (END, (31, -29, -10))],
        'L': [(0, (34, -30, 7)), (.05, (25, -23, 14)), (.10, (13, -14, 22)), (.145, (12, -6, 30)), (.197, (12, 1, 38)), (.24, (21, 1, 36)), (.29, (37, -3, 24)), (.34, (46, -9, 9)), (.42, (46, -14, 3)), (END, (34, -30, 7))]}
# 女角手臂短：右手低一點、少伸一點，不然撕開時手腕會翻到另一邊
HAND_F = {'R': [(0, (31, -29, -10)), (.05, (26, -21, 0)), (.10, (17, -12, 15)), (.15, (12, -5, 26)), (.20, (11, 1, 34)), (.24, (20, -2, 33)), (.29, (36, -6, 22)), (.34, (44, -9, 8)), (.42, (44, -14, 1)), (END, (31, -29, -10))],
          'L': [(0, (34, -30, 7)), (.05, (25, -24, 14)), (.10, (14, -17, 20)), (.145, (13, -11, 27)), (.197, (12, -6, 35)), (.24, (21, -7, 33)), (.29, (36, -8, 22)), (.34, (44, -10, 8)), (.42, (44, -14, 3)), (END, (34, -30, 7))]}
GO = [(0, 0), (.03, .4), (.08, 1), (.36, 1), (.44, .5), (.54, 0), (END, 0)]
FORE = [(0, -.2), (.06, -.14), (.12, -.02), (.24, .06), (.33, .0), (.42, -.08), (.55, -.2), (END, -.2)]      # 肘在胸口前後的下限（公尺）
REF = [(.145, .285), (.195, .30), (.24, .33), (.29, .37), (.35, .43), (.43, .49)]      # 我們的秒 → MH_A3 的秒


class Guided(Native):
    """原生手臂的尺再加一條：手要走的路線。solve_tw 每一格都會問 penalty，順手把手位的誤差一起交回去，就不必改共用的求解"""
    def route(self, plan, dt=1 / 60):
        hand = HAND if self.A.sex == 'm' else HAND_F; C = Curves({**{'h' + s: hand[s] for s in 'LR'}, 'go': GO}, END, soft=.010); self.at_, self.way_ = {}, C; K = Curves(plan['keys'], END)
        for i in range(round(END / dt) + 1): self.at_[body(self.A, K, i * dt)['Spine2'].tobytes()] = i * dt
        return self
    def penalty(self, W, H, s, slack=12):
        p = super().penalty(W, H, s, slack); t = self.at_[W['Spine2'].tobytes()]; k = E.SIDE[s][1]; T = W['Spine2']; at = T[:3, 3] + T[:3, :3] @ (self.way_('h' + s, t) * (k, 1, 1) / 100); return np.append(p, (H[s][:3, 3] - at) * 2.2 * self.way_('go', t))


def way(A):
    ends = {}
    for s, g in (('R', 'trial-right'), ('L', 'trial-left')): z = (A.W0[E.SIDE[s][0] + 'Hand'] @ A.grip[g][1])[:3, 2]; ends[s] = (np.degrees(np.arctan2(z[0], z[2])) * (1 if s == 'R' else -1), np.degrees(np.arcsin(z[1])))
    full = lambda k, i, s: [(0, ends[s][i]), *WAY[k][s], (.60, ends[s][i]), (END, ends[s][i])]
    C = Curves({k + s: full(k, i, s) for i, k in enumerate(('az', 'el')) for s in 'LR'} | {'on': WAY['on']}, END, soft=.007)
    def go(s, t):
        k = 1 if s == 'R' else -1; a, e = np.radians((C('az' + s, t), C('el' + s, t))); a *= k; return np.array((np.cos(e) * np.sin(a), np.sin(e), np.cos(e) * np.cos(a))), -np.array((np.cos(a), 0, -np.sin(a))) * k, C('on', t)      # 刀刃朝撕開的方向
    return go


def sunder(A):
    g0 = facing(A); kl, kr = knee0(A, 'L'), knee0(A, 'R')
    return dict(end=END, hits=(HIT, HIT), keys={
        'hip': [(0, (0, 0, 0)), (.07, (-.02, -.045, -.045)), (.13, (-.01, -.06, .02)), (.19, (.01, -.085, .10)), (.24, (.015, -.095, .135)), (.33, (.015, -.085, .15)), (.43, (.012, -.075, .14)), (.58, (.0, -.03, .05)), (END, (0, 0, 0))],
        'hipRot': [(0, (0, 0, 0)), (.08, (-14, 3, 0)), (.13, (2, 7, 0)), (.19, (22, 12, 0)), (.24, (26, 13, 0)), (.33, (24, 8, 0)), (.43, (20, 6, 0)), (.58, (7, 2, 0)), (END, (0, 0, 0))],
        'spine': [(0, (0, 0, 0)), (.08, (-14, 13, 0)), (.13, (0, 20, 0)), (.19, (16, 26, 0)), (.24, (15, 14, 0)), (.32, (10, -8, 0)), (.42, (8, -8, 0)), (.58, (2, -1, 0)), (END, (0, 0, 0))],
        'gaze': [(0, g0), (.08, (0, -4, 0)), (.20, (0, -8, 0)), (.32, (0, 0, 0)), (.44, (0, 0, 0)), (.60, g0 * .5), (END, g0)],
        'footL': [(0, (0, 0, 0)), (.03, (0, 0, 0)), (.09, (.0, .055, .08)), (.14, (.0, .025, .160)), (.17, (.0, 0, .165)), (.46, (.0, 0, .165)), (.485, (.0, .018, .160)), (.56, (.0, .040, .065)), (.63, (0, .016, .004)), (.665, (0, 0, 0))],
        'ballL': [(0, (0, 0)), (.10, (0, -10)), (.165, (0, 0)), (.44, (0, 0)), (.55, (0, 12)), (.66, (0, 0)), (END, (0, 0))],
        'ballR': [(0, (0, 0)), (.09, (0, 0)), (.18, (-16, 24)), (.25, (-22, 32)), (.38, (-20, 28)), (.52, (-8, 10)), (.62, (0, 0)), (END, (0, 0))] if A.sex == 'm' else [(0, (0, 0)), (.06, (0, 0)), (.18, (-12, 22)), (.27, (-17, 29)), (.38, (-15, 26)), (.53, (-5, 9)), (.65, (0, 0)), (END, (0, 0))],
        'kneeL': [(0, kl), (.12, .2), (.20, .30), (.44, .30), (.62, kl), (END, kl)], 'kneeR': [(0, kr), (.12, .15), (.24, .2), (.44, .2), (.62, kr), (END, kr)],
    }, ref={s: [(0, None), *((t, ('MH_A3', u)) for t, u in REF), (.62, None), (END, None)] for s in 'LR'},
        aim={s: [(0, (0, 0)), (END, (0, 0))] for s in 'LR'}, way=way(A), edge=PchipInterpolator((0, .10, .20, .33, .42, END), (0, .1, .25, .22, 0, 0)), lim={'φ': (-95, 100), 'a': (-60, 178), 'r': (-112, 100), 'p': (-176, 98), **({'p': (-176, 15), 'e': (-19.5, 6)} if A.sex == 'f' else {})}, soft=2.0, hold=.35, flesh=.02, fore=PchipInterpolator(*zip(*FORE)))


def even(A, F, N, top=.93, wide=1.0, hand=9., turn=2.2, rounds=2, bend=None):
    """解完之後把肘尖的單格高速分給前後格：肘照原來的路走，只改哪一格走到哪；手的位置稍微跟著讓，刀向照舊。肘彎不超過 bend 度，肘窩的皮才不會被擠凹"""
    bend = bend or (70 if A.sex == 'm' else 64); WIDE = {**FREE, **{x: (-181, 181) for x in ('φ', 'a', 'r')}, 'p': (-176, 176)}
    for _ in range(rounds):
        T = [np.linalg.inv(W['Spine2']) for W in F]; at = {}
        for s in 'LR':
            n = E.SIDE[s][0]; g = lambda b: np.array([(t @ W[n + b][:, 3])[:3] for t, W in zip(T, F)]); root, e, h = g('Arm'), g('ForeArm'), g('Hand'); L = np.linalg.norm(e[0] - root[0]) + np.linalg.norm(h[0] - e[0]); cap = N.range[s]['肘速']['high'] * top * L; p = gaussian_filter1d(e - root, wide, axis=0, mode='nearest'); p[0], p[-1] = (e - root)[0], (e - root)[-1]
            for _ in range(400):
                d = np.diff(p, axis=0); v = np.linalg.norm(d, axis=1); x = np.maximum(0, v - cap) / np.maximum(v, 1e-9)
                if x.max() < 1e-3: break
                m = d * x[:, None] * .5; m0, m1 = m.copy(), m.copy(); m0[0] = 0; m1[-1] = 0; p[:-1] += m0; p[1:] -= m1
            at[s] = p + root
        out = []
        for i, W in enumerate(F):
            q = {s: unread(W, s, A.sex) for s in 'LR'}; H0 = {s: W[E.SIDE[s][0] + 'Hand'].copy() for s in 'LR'}; to = {s: (W['Spine2'] @ np.append(at[s][i], 1))[:3] for s in 'LR'}
            if i in (0, len(F) - 1): out.append(W); continue
            r = E.solve(W, A.sex, q, 'LR', lambda X: np.concatenate([v for s in 'LR' for v in ((X[s][:3, :3] - H0[s][:3, :3]).ravel() * turn, (X[s][:3, 3] - H0[s][:3, 3]) * hand, (X[s + 'e'] - to[s]) * 14, [max(0, np.cos(np.radians(bend)) - E.nz(X[s + 'e'] - W[E.SIDE[s][0] + 'Arm'][:3, 3]) @ E.nz(X[s][:3, 3] - X[s + 'e'])) * 5], N.penalty(W, X, s)[:4] * 1.5)]), keep=.01, limit=WIDE, rounds=30)[0]; w = E.put(W, r, A.sex); out.append({**W, **w})
        F = out
    return F


def tips(A, F):
    """正式掛點上的刀尖：每格方位（度，往左為正）、高、離身體中線；過正前方的秒數（要在命中的半格內）"""
    out = {}
    for s, g in (('R', 'trial-right'), ('L', 'trial-left')):
        P = np.array([(W[E.SIDE[s][0] + 'Hand'] @ A.grip[g][1] @ np.array((0, 0, .75, 1)))[:3] for W in F]); D = np.array([(W[E.SIDE[s][0] + 'Hand'] @ A.grip[g][1])[:3, 2] for W in F]); k = 1 if s == 'R' else -1; az = np.degrees(np.arctan2(D[:, 0], D[:, 2])) * k; c = [i + az[i] / (az[i] - az[i + 1]) for i in range(9, 20) if az[i] > 0 >= az[i + 1]]; out[s] = (az, np.degrees(np.arcsin(D[:, 1])), P, [x / 60 for x in c])
    return out


def late(A, F, G=None):
    """右臂起手慢兩格（命中前追上）：跳斬收招中切進來時，右刀才會從頭的前面放下來，不會往後繞過頭"""
    G = G or (((0, 0), (3, 1.0), (6, 3.7), (10, 8.0), (15, 15)) if A.sex == 'm' else ((0, 0), (3, 1.4), (6, 4.5), (9, 7.4), (13, 13)))
    g = PchipInterpolator(*zip(*G)); arms = ['Right' + x for x in ('Shoulder', 'Arm', 'ForeArm', 'Hand')]; R = [local(A, w) for w in F]; out = list(F)
    for i in range(1, int(G[-1][0])):
        u = float(g(i)); j = int(u); q = dict(R[i][0])
        for b in arms: x, y = Rotation.from_quat(R[j][0][b]), Rotation.from_quat(R[j + 1][0][b]); q[b] = (x * Rotation.from_rotvec((x.inv() * y).as_rotvec() * (u - j))).as_quat()
        w = world(A, q, R[i][1]); out[i] = {**F[i], **{b: w[b] for b in E.under(A, F[i], 'RightShoulder')}}
    return out


def ground(A, F, keys):
    """踩著的那隻腳，腳底最低點貼回站姿的地面高度（踮起後腳時整隻腳會浮起來一點）。只動腿"""
    p, _, _, si, sw, B, inv = A.model.skin[0]; main = np.array(B)[si[np.arange(len(si)), sw.argmax(1)]]; C = Curves(keys, END); out = [dict(W) for W in F]
    for s in 'LR':
        n = E.SIDE[s][0]; v = np.flatnonzero(np.isin(main, (n + 'Foot', n + 'ToeBase')))
        def low(W): M = np.array([ras.unit(W[b]) @ i for b, i in zip(B, inv)]); return ((np.einsum('vkij,vj->vki', M[si[v]][:, :, :3, :3], p[v]) + M[si[v]][:, :, :3, 3]) * sw[v][..., None]).sum(1)[:, 1].min()
        base = low(F[0])
        for i, W in enumerate(out):
            w = np.clip(1 - C('foot' + s, i / 60, np.zeros(3))[1] / .012, 0, 1)
            for _ in range(3): d = (base - low(W)) * w; hip, kn, an = [W[n + b][:3, 3] for b in ('UpLeg', 'Leg', 'Foot')]; E.leg(A, W, s, an + (0, d, 0), E.nz(kn - (hip + an) / 2), W[n + 'Foot'][:3, :3].copy())
    return out


def export_one(src, out, sexes):
    """只把裂甲寫成獨立的 json（格式同 c/skill020.json），由主線合併；不碰別招的檔"""
    parts = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head'] + [s + b for s in ('Left', 'Right') for b in ('Shoulder', 'Arm', 'ForeArm', 'Hand', 'UpLeg', 'Leg', 'Foot')]; data = {'fps': FPS, 'parts': parts, 'clips': {'TW_SUNDER': {}}}
    for sex in sexes:
        A = Actor(src, 'tw', sex); F = [dict(zip(A.bones, W.astype(float))) for W in np.load(f'{src}/TW_SUNDER_{sex}.npy')]; assert len(F) == round(END * FPS) + 1; R = [local(A, W)[0] for W in F]; hips = np.array([W['Hips'][:3, 3] for W in F])
        data['clips']['TW_SUNDER'][sex] = {'dur': END, 'hips': (hips * 1e4).round().astype(int).ravel().tolist(), 'rot': [(smooth_quats([r[b] for r in R], 0) * 1e4).round().astype(int).ravel().tolist() for b in parts]}
    Path(out).write_text(json.dumps(data, separators=(',', ':')))


if __name__ == '__main__':      # skill_sunder.py 工作目錄/a 出圖目錄 capture目錄 m|f [身體]
    if sys.argv[1] == '匯出': export_one(*sys.argv[2:5]); sys.exit()      # 匯出 工作目錄/a 輸出.json m|f|mf
    src, out, clips = sys.argv[1:4]; sexes = sys.argv[4] if len(sys.argv) > 4 else 'm'; times = [0, .05, .083, .117, .15, .183, .217, .24, .267, .30, .35, .417, .50, .60]
    for sex in sexes:
        A = Actor(src, 'tw', sex); edges(A); plan = sunder(A); N = Guided(A, src, clips).route(plan)
        if '身體' in sys.argv: C = Curves(plan['keys'], plan['end']); F = [body(A, C, i / 60) for i in range(round(END * 60) + 1)]
        else:
            F, Q, err = solve_tw(A, plan, N=N); np.save(f'{src}/raw_{sex}.npy', np.array([[W[b] for b in A.bones] for W in F], np.float32)); F = ground(A, late(A, even(A, F, N)), plan['keys']); Q = [{s: unread(W, s, sex) for s in 'LR'} for W in F]; D = Depth(A); deep = [D(W) for W in F]; print(sex, '手腕最大', *wrists(Q)); print({k: (float(a), float(b)) for k, (a, b) in report(A, F, 1 / 60).items()})
            for s, (az, el, P, c) in tips(A, F).items(): print(s, '過正前方', [round(x, 4) for x in c], '方位/仰', ' '.join(f'{i}:{a:.0f}/{e:.0f}' for i, (a, e) in enumerate(zip(az, el)) if i % 2 == 0 or 10 < i < 22), '\n  手(公分)', ' '.join(f"{i}:{(W[E.SIDE[s][0] + 'Hand'][:3, 3] * 100).round().astype(int).tolist()}" for i, W in enumerate(F) if i in (0, 5, 8, 11, 14, 17, 20, 25)))
            print('穿插', ' '.join(f'{i}{k[6]}:{round(v[0] * 1000)}{v[1]}' for i, d in enumerate(deep) for k, v in d.items()))
            np.save(f'{src}/TW_SUNDER_{sex}.npy', np.array([[W[b] for b in A.bones] for W in F], np.float32)); json.dump([[float(v) for s in ('Left', 'Right') for b in ('Shoulder', 'Arm', 'ForeArm', 'Hand') for v in r[s + b]] for r in (local(A, W)[0] for W in F)], open(f'{src}/rows_TW_SUNDER_{sex}.json', 'w'))
        print(sex, '腳構不到', ' '.join(f"{s}{i}:{W['_reach' + s] * 100:.1f}" for i, W in enumerate(F) for s in 'LR' if W.get('_reach' + s, 0) > .003))
        sheet(A, F, times, ('右前', '左', '後', '上'), f'{out}/sunder_{sex}.jpg', len(times), at=(0, .75, .1), dist=4.2, size=(190, 215))
