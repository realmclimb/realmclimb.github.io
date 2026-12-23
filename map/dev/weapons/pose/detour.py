"""雙手劍切換動作時的避讓：用真正的身體表面，算出每一種「從哪個狀態 → 哪個動作」切入後逐格要把劍往哪邊平移多少、在手裡往前滑多少，才不碰頭、軀幹、手臂、腿。
結果寫進 weapon_tracks.mjs 的 detour（毫米，胸口座標的平移三個數加上沿劍軸滑動，每 1/60 秒一組），播放器的 spare 照表挪動兩手。改了資料或切換路線之後要重算。
用法（Blender 的 Python）：detour.py 錄影目錄 gsm [動作,動作…]（不寫就全部；只寫幾個就只更新那幾個）"""
import os, subprocess, tempfile, bake
from engine import *
from gs_contact import shape
src, name = sys.argv[1:3]; kit = Kit(src, name[:2], name[2]); HERE_ = Path(__file__).parent; N_ = 40
head, text = bake.TRACKS.read_text().split('export const tracks = '); ALL = json.loads(text); acts = sys.argv[3].split(',') if len(sys.argv) > 3 else [k[3:] for k in ALL[name]['ranges'] if k.startswith('up:') and k != 'up:Death_A'] + ['MH_WALK']
DIRS = [nz(np.array(v, float)) for v in np.ndindex(3, 3, 3) if v != (1, 1, 1) for v in [np.array(v) - 1]]; MAGS = (.015, .03, .045, .06, .085, .115); SLIDE = (0,); CAND = np.array([[*o, k] for k in SLIDE for o in [np.zeros(3)] + [d * m for d in DIRS for m in MAGS]]); STEP = np.linalg.norm(CAND[:, None] - CAND[None], axis=2)
parts = []
for m in kit.d['meshes'] + kit.d['cloak']:
    if m.get('parent') == 'trial-sword': blade, tri = shape(m); tri = tri.tolist()
    elif m['name'] == 'Mesh_0':
        p, f = shape(m); names = [N(s) for s in m['bones']]; ids = np.array(m['si']).reshape(-1, 4); top = ids[np.arange(len(ids)), np.argmax(np.array(m['sw']).reshape(-1, 4), 1)]; hand = np.array(['Hand' in n for n in names])[top]; parts.append((p, f[hand[f].sum(1) < 2], 1.))
    elif m.get('parent') == 'mixamorigHead': parts.append((*shape(m), 1.))
    elif 'cloak' in m['name']: parts.append((*shape(m), .3))
S0 = blade({'trial-sword': np.eye(4)})      # 劍的頂點（劍座標）


def frame(f, names):
    """一格的資料：身體的樹（只留劍附近的）、劍的頂點、胸口朝向、兩臂還能伸多遠"""
    W = {k: unit(M4(m)) for k, m in zip(names, f['W'])}; G = unit(M4(f['G'][0])); g = np.linalg.inv(G); trees = []; memo = {}
    for p, fc, w in parts:
        v = memo.setdefault(p, None)
        if v is None: v = memo[p] = p(W)
        t = v @ g[:3, :3].T + g[:3, 3]; near = (np.abs(t[:, 0]) < .34) & (np.abs(t[:, 1]) < .21) & (t[:, 2] > -.52) & (t[:, 2] < 1.6); use = fc[near[fc].any(1)]
        if len(use): i, ix = np.unique(use, return_inverse=True); trees.append((BVHTree.FromPolygons(v[i].tolist(), ix.reshape(-1, 3).tolist(), all_triangles=True), w))
    arms = []; grip = (G @ np.array((0, 0, -.133, 1)))[:3]
    for s, k in (('Right', -1), ('Left', 1)):
        S, E, H = (W[s + b][:3, 3] for b in ('Arm', 'ForeArm', 'Hand'))
        if s == 'Left' and np.linalg.norm((W['LeftHand'] @ np.append(PALM, 1))[:3] - grip) > .03: continue      # 左手沒握著，不限制
        arms.append((S, H, (np.linalg.norm(E - S) + np.linalg.norm(H - E)) * .995))
    return trees, S0 @ G[:3, :3].T + G[:3, 3], W['Spine2'][:3, :3], arms, G[:3, 2]


def hits(fr, o):
    trees, V, C, arms, _ = fr; d = C @ o[:3]
    if any(np.linalg.norm(H + d - S) > max(L, np.linalg.norm(H - S)) for S, H, L in arms): return 400
    if not trees: return 0
    t = BVHTree.FromPolygons((V + d + fr[4] * o[3]).tolist(), tri, all_triangles=True); return sum(len(t.overlap(b)) * w for b, w in trees)


def solve(group):
    """同一個鍵的幾次切換（例如跑步同一段步相）一起算，找一條每一次都不碰、又最平順的平移。先試小幅的，不夠才放大"""
    n = len(group[0]); base = [max(hits(g[i], CAND[0]) for g in group) for i in range(n)]; bad = [i for i in range(1, n) if base[i] >= 1]
    if not bad: return None, 0, 0
    near = [i for i in range(n) if min(abs(i - b) for b in bad) <= 6]; H = np.zeros((n, len(CAND))); size = np.linalg.norm(CAND[:, :3], axis=1) + CAND[:, 3] * .7; slid = CAND[:, 3]; done = np.zeros(len(CAND), bool); best = None; count = lambda P: sum(hits(g[i], P[i]) >= 1 for g in group for i in range(1, n))
    for top, far_ in ((.046, 0), (.103, .1), (.3, .1)):      # 小幅平移 → 平移加上劍在兩手裡往前滑幾公分（柄尾縮短）→ 全部
        new = [k for k in range(len(CAND)) if size[k] <= top and slid[k] <= far_ and not done[k]]; done[new] = True; use = np.nonzero(done)[0]
        for i in near:
            for k in new: H[i, k] = sum(hits(g[i], CAND[k]) for g in group)
        h = H[:, use]; m = size[use]; d = STEP[np.ix_(use, use)]; cost = np.where(h >= 1, 6 + h / 25, 0) + 5 * m; move = 260 * d ** 2 + np.where(d > .031, 60 * (d - .031) / .03, 0); far = np.where(m > 0, 1e6, 0.); E = cost[0] + far; back = []
        for i in range(1, n): t = E[:, None] + move; back.append(t.argmin(0)); E = t.min(0) + cost[i]
        k = int((E + far).argmin()); path = [k]
        for b in back[::-1]: k = b[k]; path.append(k)
        P = CAND[use[path[::-1]]]; c0 = count(P)
        if best is None or c0 < best[1]: best = P, c0
        if not c0: break
    P, c0 = best
    for _ in range(4):      # 抹平；碰到的格數不能變多
        Q = P.copy(); Q[1:-1] = (P[:-2] + 2 * P[1:-1] + P[2:]) / 4
        if count(Q) > c0: break
        P = Q
    return P, sum(hits(g[i], CAND[0]) >= 1 for g in group for i in range(1, n)), c0


table = dict(ALL[name].get('detour') or {})
for to in acts:
    with tempfile.TemporaryDirectory() as t: subprocess.run(['node', str(HERE_ / 'cross.mjs'), src, name, t + '/x.json', '-', to], check=True, stdout=subprocess.DEVNULL, env={**os.environ, 'NODETOUR': '1', 'PHASES': '1', 'FRAMES': str(N_)}); D_ = json.load(open(t + '/x.json'))
    groups = {}
    for r in D_['res']: groups.setdefault(r['F'][1]['E'], []).append(r)
    for k in [k for k in table if k.endswith('>' + to)]: del table[k]
    for key, rs in groups.items():
        if not key: continue
        P, was, now = solve([[frame(f, D_['names']) for f in r['F']] for r in rs])
        if P is None: continue
        mm = np.rint(P[:, :3] * 1000).astype(int); last = max((i for i in range(len(mm)) if mm[i].any()), default=-1)
        if last >= 0: table[key] = mm[:last + 1].ravel().tolist()
        print(name, key, '/'.join(r['from'] for r in rs), '原本', was, '格 → 算出來', now, '格，最多挪', round(float(np.linalg.norm(P[:, :3], axis=1).max()) * 100, 1), '公分、滑', round(float(P[:, 3].max()) * 100, 1), '公分，單格', round(float(np.linalg.norm(np.diff(P, axis=0), axis=1).max()) * 100, 1), flush=True)
    T = json.loads(bake.TRACKS.read_text().split('export const tracks = ')[1]); T[name]['detour'] = table; bake.TRACKS.write_text(head + 'export const tracks = ' + json.dumps(T, ensure_ascii=False, separators=(',', ':')).replace('},"', '},\n"') + '\n')
