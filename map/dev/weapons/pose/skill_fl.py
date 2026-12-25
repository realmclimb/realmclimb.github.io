"""雙刀 流影步 TW_FLOW：0.42 秒、前 0.28 秒由程式往前帶 4 公尺；之後 0.2 秒收回戰鬥站姿。
兩臂照原生片段走：MH_SPIN（刀低低拖在身後）→ MH_TURN（由後往外帶開），左手是鏡射。
腳用世界座標排：右腳蹬地時留在原地，身體先走；騰空貼地掠過；左腳落地後踩死，等身體過來才停。片段裡的腳＝世界位置減掉程式的位移"""
from skill_tw import *
DIST, MOVE = 4., .28
YAW = 0      # 命中時腰再轉幾度：0＝胸口對正前方


def gone(t): u = np.clip(t / MOVE, 0, 1); return DIST * u * u * (3 - 2 * u)      # 和 skill_rules.mjs 的 ease 相同


# 刀尖方位（往角色左邊為正）與仰角、多緊：站姿（各自量，見 way）→ 低低拖在身後 → 命中時正好指向外側 → 往前掃開 → 收回
WAY = {'az': {'R': [(.05, -122), (.10, -148), (.19, -156), (.235, -136), (.28, -92), (.325, -54), (.37, -44), (.46, -56)], 'L': [(.03, 14), (.06, 40), (.10, 88), (.14, 128), (.18, 146), (.235, 136), (.28, 92), (.325, 54), (.37, 40), (.46, 22)]},
       'el': {'R': [(.05, -22), (.10, -10), (.20, -10), (.28, -4), (.33, 4), (.42, 0), (.50, -24)], 'L': [(.05, -12), (.10, -12), (.20, -10), (.28, -4), (.33, 4), (.45, 2)]}, 'on': [(0, .3), (.04, .5), (.10, .6), (.20, .6), (.25, .9), (.32, .9), (.40, .7), (.52, .5), (.62, .3)]}
# 肘在胸口前後的下限（公尺，負＝可以在肩後）：滑行時手拖在身後；揮出去之前先把肘帶到肩前，命中時胸口朝正前，肩和腋下的皮才不會被擠凹
FORE = [(0, -.2), (.18, -.2), (.245, .03), (.285, .06), (.36, .05), (.46, -.02), (.62, -.2)]


def way(A):
    ends = {}
    for s, g in (('R', 'trial-right'), ('L', 'trial-left')): z = (A.W0[E.SIDE[s][0] + 'Hand'] @ A.grip[g][1])[:3, 2]; ends[s] = np.degrees((np.arctan2(z[0], z[2]), np.arcsin(z[1])))
    full = lambda k, i, s: [(0, ends[s][i]), *WAY[k][s], (.60, ends[s][i]), (.62, ends[s][i])]
    C = Curves({'azR': full('az', 0, 'R'), 'azL': full('az', 0, 'L'), 'elR': full('el', 1, 'R'), 'elL': full('el', 1, 'L'), 'on': [(t, v + (.15 if A.sex == 'f' and .15 < t < .22 else 0)) for t, v in WAY['on']]}, .62, soft=.010)
    def go(s, t):
        a, e = np.radians((C('az' + s, t), C('el' + s, t))); k = 1 if s == 'R' else -1; return np.array((np.cos(e) * np.sin(a), np.sin(e), np.cos(e) * np.cos(a))), np.array((np.cos(a), 0, -np.sin(a))) * k, C('on', t)
    return go


def flow(A):
    end = .62; g0 = facing(A); kl, kr = knee0(A, 'L'), knee0(A, 'R'); f = A.sex == 'f'; off, land, home = .040, .232, .40; T = np.linspace(0, end, 373)
    # 每隻腳：(左右, 離地, 前後)。踩住的時段前後＝扣掉程式位移，留在世界同一點；騰空時離地只有幾公分，貼著草面掠過
    def right(t):
        if t <= off: return (0, 0, -gone(t))
        a, reach = -gone(off), -.22 if f else -.24; air = PchipInterpolator([off, .09, .20, .27, .33, home], [a, reach, reach + .02, -.17, -.05, 0])(min(t, home)); up = PchipInterpolator([off, .052, .09, .16, .24, .31, .365, home], [.004, .022, .048, .052, .042, .030, .012, 0])(min(t, home)); return (.0, float(up), float(air))
    def left(t):
        lift = .022
        if t <= lift: return (0, 0, -gone(t))
        if t >= land: return (0, 0, DIST - gone(t))
        a, b = -gone(lift), DIST - gone(land); z = PchipInterpolator([lift, .055, .10, .16, land], [a, a - .06, .15, b * .84, b])(t); up = PchipInterpolator([lift, .055, .11, .17, .215, land], [0, .035, .055, .040, .014, 0])(t); return (.0, float(up), float(z))
    return dict(end=end, hits=(9, 9), keys={
        'footR': {'soft': 0, 'keys': [(t, right(t)) for t in T]}, 'footL': {'soft': 0, 'keys': [(t, left(t)) for t in T]},
        'ballR': [(0, (0, 0)), (.03, (-14, 26)), (off, (-20, 44)), (.12, (-34, 58)), (.22, (-28, 50)), (.31, (-10, 28)), (.40, (0, 4)), (.46, (0, 0)), (end, (0, 0))],
        'ballL': [(0, (0, 0)), (.02, (0, 14)), (.055, (0, 34)), (.12, (0, 4)), (.20, (0, -12)), (.226, (0, -8)), (.25, (0, 0)), (end, (0, 0))],
        'hip': [(0, (0, 0, 0)), (.03, (0, -.085, -.03)), (.06, (0, -.125, .0)), (.13, (.0, -.165, .04)), (.20, (.0, -.175, .03)), (.225, (.0, -.185 if f else -.175, .05 if f else .03)), (.27, (0, -.170, .03)), (.32, (0, -.160, .045)), (.40, (0, -.095, .03)), (.50, (0, -.035, .01)), (end, (0, 0, 0))],
        'hipRot': [(0, (0, 0, 0)), (.05, (-4, 16, 0)), (.12, (-8, 28, 0)), (.20, (-6, 26, 0)), (.27, (0, 12, 0)), (.33, (2, 10, 0)), (.44, (1, 5, 0)), (end, (0, 0, 0))],
        'spine': [(0, (0, 0, 0)), (.05, (12, 14, 0)), (.12, (18, 26, 0)), (.20, (14, 25, 0)), (.28, (YAW, 10, 0)), (.34, (YAW, 10, 0)), (.45, (3, 5, 0)), (end, (0, 0, 0))],
        'gaze': [(0, g0), (.06, (0, -4, 0)), (.24, (0, -4, 0)), (.36, (-2, -6, 0)), (end, g0)],
        'kneeL': [(0, kl), (.05, .15), (.30, .30), (.50, kl), (end, kl)], 'kneeR': [(0, kr), (.06, .10), (.28, .25), (.44, kr), (end, kr)],
    }, ref={s: [(0, None), (.085 if s == 'R' else .12, ('MH_SPIN', .23)), (.125 if s == 'R' else .155, ('MH_SPIN', .24)), (.242, ('MH_A2', .22)), (.28, ('MH_A2', .255)), (.335, ('MH_A2', .272)), (.56, None), (end, None)] for s in 'LR'},
        aim={s: [(0, (0, 0)), (end, (0, 0))] for s in 'LR'}, way=way(A), edge=PchipInterpolator((0, .15, .25, .34, .42, .62), (0, 0, .06, .06, 0, 0)), lim={'e': (-15, -4), 'φ': (-95, 100), 'a': (-20, 112), 'r': (-112, 62), 'p': (-176, 60)}, soft=4. if f else 3.2, hold=.4, flesh=PchipInterpolator((0, .03, .09, .14, .62), (.03, .06, .06, .03, .03)), fore=PchipInterpolator(*zip(*FORE)))


def world_feet(A, F):
    """扣回程式位移之後，兩隻前腳掌每格真的移動多少（公釐）、離地多高（公分）"""
    out = {}
    for s in ('Left', 'Right'): p = np.array([W[s + 'ToeBase'][:3, 3] + (0, 0, gone(i / 60)) for i, W in enumerate(F)]); out[s] = ((np.linalg.norm(np.diff(p[:, [0, 2]], axis=0), axis=1) * 1000).round().astype(int).tolist(), ((p[:, 1] - A.W0[s + 'ToeBase'][1, 3]) * 100).round(1).tolist())
    return out


if __name__ == '__main__':      # skill_fl.py 工作目錄/a 出圖目錄 capture目錄 m|f [身體]
    src, out, clips = sys.argv[1:4]; sexes = sys.argv[4] if len(sys.argv) > 4 else 'm'; times = [0, .033, .05, .083, .133, .183, .217, .25, .283, .317, .367, .433, .50, .617]
    for sex in sexes:
        A = Actor(src, 'tw', sex); edges(A); N = Native(A, src, clips); plan = flow(A)
        if '身體' in sys.argv: C = Curves(plan['keys'], plan['end']); F = [body(A, C, i / 60) for i in range(round(plan['end'] * 60) + 1)]
        else:
            F, Q, err = solve_tw(A, plan, N=N); D = Depth(A); deep = [D(W) for W in F]; print(sex, '手腕最大', *wrists(Q)); print({k: (float(a), float(b)) for k, (a, b) in report(A, F, 1 / 60).items()}); [print(s, '刀方位', ' '.join(f"{i}:{np.degrees(np.arctan2(M[0, 2], M[2, 2])):.0f}/{np.degrees(np.arcsin(M[1, 2])):.0f}" for i, W in enumerate(F) if i % 2 == 0 or 14 < i < 20 for M in [W[E.SIDE[s][0] + 'Hand'] @ A.grip[g][1]])) for s, g in (('R', 'trial-right'), ('L', 'trial-left'))]; print('穿插', ' '.join(f'{i}{k[6]}:{round(v[0] * 1000)}{v[1]}' for i, d in enumerate(deep) for k, v in d.items()))
            np.save(f'{src}/TW_FLOW_{sex}.npy', np.array([[W[b] for b in A.bones] for W in F], np.float32)); json.dump([[float(v) for s in ('Left', 'Right') for b in ('Shoulder', 'Arm', 'ForeArm', 'Hand') for v in r[s + b]] for r in (local(A, W)[0] for W in F)], open(f'{src}/rows_TW_FLOW_{sex}.json', 'w'))
        print(sex, '腳構不到', ' '.join(f"{s}{i}:{W['_reach' + s] * 100:.1f}" for i, W in enumerate(F) for s in 'LR' if W.get('_reach' + s, 0) > .003)); [print(s, '世界位移 mm', a, '\n   離地 cm', b) for s, (a, b) in world_feet(A, F).items()]
        sheet(A, F, times, ('右前', '左', '後', '上'), f'{out}/flow_{sex}.jpg', len(times), at=(0, .7, .0), dist=4.4, size=(190, 215))
