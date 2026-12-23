"""雙手劍切換動作時的避讓：用真正的身體表面，算出每一種「從哪個狀態 → 哪個動作」切入後逐格要把劍往哪邊平移多少，才不碰頭、軀幹、手臂、腿。
結果寫進 weapon_tracks.mjs 的 detour（毫米，胸口座標，每 1/60 秒一組），播放器的 spare 照表挪動兩手。改了資料或切換路線之後要重算。
用法（Blender 的 Python）：detour.py 錄影目錄 gsm [動作,動作…]（不寫就全部；只寫幾個就只更新那幾個）"""
import os, subprocess, tempfile, bake
from engine import *
from gs_contact import shape
src, name = sys.argv[1:3]; kit = Kit(src, name[:2], name[2]); HERE_ = Path(__file__).parent; N_ = 40
head, text = bake.TRACKS.read_text().split('export const tracks = '); ALL = json.loads(text); acts = sys.argv[3].split(',') if len(sys.argv) > 3 else [k[3:] for k in ALL[name]['ranges'] if k.startswith('up:') and k != 'up:Death_A'] + ['MH_WALK']
DIRS = [nz(np.array(v, float)) for v in np.ndindex(3, 3, 3) if v != (1, 1, 1) for v in [np.array(v) - 1]]; MAGS = (.015, .03, .045, .06, .08, .1, .13); CAND = np.array([np.zeros(3)] + [d * m for d in DIRS for m in MAGS]); STEP = np.linalg.norm(CAND[:, None] - CAND[None], axis=2)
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
        arms.append((S, H, (np.linalg.norm(E - S) + np.linalg.norm(H - E)) * .985))
    return trees, S0 @ G[:3, :3].T + G[:3, 3], W['Spine2'][:3, :3], arms


def hits(fr, o):
    trees, V, C, arms = fr; d = C @ o
    if any(np.linalg.norm(H + d - S) > max(L, np.linalg.norm(H - S)) for S, H, L in arms): return 400
    if not trees: return 0
    t = BVHTree.FromPolygons((V + d).tolist(), tri, all_triangles=True); return sum(len(t.overlap(b)) * w for b, w in trees)


def solve(group):
    """同一個鍵的幾次切換（例如四個步相）一起算，找一條每一次都不碰、又最平順的平移"""
    n = len(group[0]); base = [max(hits(g[i], CAND[0]) for g in group) for i in range(n)]; bad = [i for i in range(1, n) if base[i] >= 2]
    if not bad: return None, 0, 0
    near = [i for i in range(n) if min(abs(i - b) for b in bad) <= 7]; H = np.zeros((n, len(CAND)))
    for i in range(n): H[i] = np.array([sum(hits(g[i], c) for g in group) if i in near or not k else 0 for k, c in enumerate(CAND)])
    size = np.linalg.norm(CAND, axis=1); cost = np.where(H >= 2, 6 + H / 25, 0) + 5 * size; move = 260 * STEP ** 2 + np.where(STEP > .05, 40 * (STEP - .05) / .05, 0); far = np.where(size > 0, 1e6, 0.); E = np.zeros((n, len(CAND))); back = np.zeros((n, len(CAND)), int); E[0] = cost[0] + far
    for i in range(1, n): t = E[i - 1][:, None] + move; back[i] = t.argmin(0); E[i] = t.min(0) + cost[i]
    k = int((E[-1] + far).argmin()); path = [k]
    for i in range(n - 1, 0, -1): k = back[i][k]; path.append(k)
    P = CAND[path[::-1]]; count = lambda P: sum(hits(g[i], P[i]) >= 2 for g in group for i in range(1, n))
    best = P; c0 = count(P)
    for _ in range(3):      # 抹平；碰到的格數不能變多
        Q = P.copy(); Q[1:-1] = (P[:-2] + 2 * P[1:-1] + P[2:]) / 4
        if count(Q) > c0: break
        best = P = Q
    return best, sum(b >= 2 for b in base[1:]), c0


table = dict(ALL[name].get('detour') or {})
for to in acts:
    with tempfile.TemporaryDirectory() as t: subprocess.run(['node', str(HERE_ / 'cross.mjs'), src, name, t + '/x.json', '-', to], check=True, stdout=subprocess.DEVNULL, env={**os.environ, 'NODETOUR': '1', 'FRAMES': str(N_)}); D_ = json.load(open(t + '/x.json'))
    groups = {}
    for r in D_['res']: groups.setdefault(r['F'][1]['E'], []).append(r)
    for k in [k for k in table if k.endswith('>' + to)]: del table[k]
    for key, rs in groups.items():
        if not key: continue
        P, was, now = solve([[frame(f, D_['names']) for f in r['F']] for r in rs])
        if P is None: continue
        mm = np.rint(P * 1000).astype(int); last = max((i for i in range(len(mm)) if mm[i].any()), default=-1)
        if last >= 0: table[key] = mm[:last + 1].ravel().tolist()
        print(name, key, '/'.join(r['from'] for r in rs), '原本', was, '格 → 算出來', now, '格，最多挪', round(float(np.linalg.norm(P, axis=1).max()) * 100, 1), '公分，單格', round(float(np.linalg.norm(np.diff(P, axis=0), axis=1).max()) * 100, 1), flush=True)
    T = json.loads(bake.TRACKS.read_text().split('export const tracks = ')[1]); T[name]['detour'] = table; bake.TRACKS.write_text(head + 'export const tracks = ' + json.dumps(T, ensure_ascii=False, separators=(',', ':')).replace('},"', '},\n"') + '\n')
