"""雙手劍切換動作時的避讓：用真正的身體表面，算出每一種「從哪個狀態 → 哪個動作」切入後逐格要把劍往哪邊平移多少，才不碰頭、軀幹、手臂、腿。
結果寫進 weapon_tracks.mjs 的 detour（毫米，胸口座標的平移三個數，每 1/60 秒一組），播放器的 spare 照表挪動兩手。改了資料或切換路線之後要重算。
求解時用劍的有號距離格查身體頂點，一次比完全部候選；沉進去幾毫米由 sink.py 用真正的三角面驗收。都不需要 Blender。
殘留、挪太多或轉太快的，順便換一個中途點（via）再解。
用法：detour.py 錄影目錄 gsm [動作,動作…] [--dry]（不寫動作就全部；只寫幾個就只更新那幾個）"""
import fcntl, time
from sink import *
TRACKS = HERE.parents[1] / 'animation/weapon_tracks.mjs'; src, name = sys.argv[1:3]; HEADER = 'export const tracks = '; read = lambda: json.loads(TRACKS.read_text().split(HEADER)[1])
acts = sys.argv[3].split(',') if len(sys.argv) > 3 and sys.argv[3][0] != '-' else [k[3:] for k in read()[name]['ranges'] if k.startswith('up:') and k != 'up:Death_A'] + ['MH_WALK']; FR = int(os.environ.get('N', 40)); nz = lambda v: v / np.linalg.norm(v)
DIRS = [nz(np.array(v, float) - 1) for v in np.ndindex(3, 3, 3) if v != (1, 1, 1)]; MAGS = (.012, .025, .04, .06, .085, .115); CAND = np.array([np.zeros(3)] + [d * m for m in MAGS for d in DIRS]); SIZE = np.linalg.norm(CAND, axis=1); STEP = np.linalg.norm(CAND[:, None] - CAND[None], axis=2)
F = None


CELL = .004; LO = np.array((-.2, -.08, -.34)); DIM = np.array((100, 40, 450))


def solid():
    """劍的有號距離格（劍座標，負＝裡面）：每 4 毫米一片橫切面取凸包。身體頂點直接查表，一次就能比完全部候選"""
    from scipy.spatial import ConvexHull
    v, t, _ = F.gun['sword']; a = v[t].astype(float); u = np.array([(i, j, 12 - i - j) for i in range(13) for j in range(13 - i)]) / 12; P = np.einsum('kc,tcd->tkd', u, a).reshape(-1, 3); k = np.floor((P[:, 2] - LO[2]) / CELL).astype(int); grid = np.full(DIM, .1, np.float32); xy = np.stack(np.meshgrid(*(LO[i] + (np.arange(DIM[i]) + .5) * CELL for i in (0, 1)), indexing='ij'), -1)
    for z in np.unique(k):
        p = P[(k >= z - 1) & (k <= z + 1)][:, :2]
        if 0 <= z < DIM[2] and len(p) > 3: e = ConvexHull(p, qhull_options='QJ').equations; grid[:, :, z] = (xy @ e[:, :2].T + e[:, 2]).max(-1)
    return grid


class Frame:
    """一格：劍座標裡，劍附近的身體、頭髮、披肩頂點"""
    def __init__(s, W, G):
        global GRID
        if GRID is None: GRID = solid()
        s.G = unit(G['sword']); inv = np.linalg.inv(s.G); s.inv = inv; s.C = W[F.at['Spine2']][:3, :3]; V = move(F.bend(F.body, W), inv); lo, hi = LO - .125, LO + DIM * CELL + .125; near = lambda v: v[((v > lo) & (v < hi)).all(1)]; s.memo = {}
        s.still = [near(V[F.tagv == k]) for k in (0, 5)]; s.thin = [near(move(v, inv @ W[F.H])) for v, _ in F.head] + [near(move(F.bend(e, W), inv)) for e in F.cloak]; s.arms = []; grip = (s.G @ np.array((0, 0, -.133, 1)))[:3]; keep = np.linalg.norm((W[F.at['LeftHand']] @ PALM)[:3] - grip) < .03
        for side, tag, on in (('Right', 2, True), ('Left', 1, keep)):
            S, E, H = (W[F.at[side + b]][:3, 3] for b in ('Arm', 'ForeArm', 'Hand')); w = (inv @ np.r_[H, 1])[:3]; parts = [V[F.top == F.at[side + b]] for b in ('Arm', 'ForeArm')]; s.arms.append((on, S, E, H, [p[np.linalg.norm(p - w, axis=1) > .09] for p in parts]))
    def look(s, V, A):      # A（K,3,4）：每個候選把頂點移到劍座標的轉換。回傳有幾個頂點在劍裡、最深多少
        c, d = np.zeros((2, len(A)), np.float32)
        if len(V): V, A = f32(V), f32(A); DLL.probe(len(A), ptr(A), len(V), ptr(V), ptr(GRID), ptr(i32(DIM)), ptr(f32(LO)), ctypes.c_float(CELL), ptr(c), ptr(d))
        return c, d
    def costs(s, O):
        """平移 O（K,3，胸口座標公尺）之後各自的代價：碰到幾個頂點、多深。手掌跟著劍走，不算"""
        O = np.asarray(O, float); K = len(O); d = O @ s.C.T; R_, g = s.G[:3, :3], s.G[:3, 3]; e = d @ R_; r = np.zeros(K); add = lambda n, m, a=1.: np.where(n > 0, a * (.6 + np.minimum(14, n / 4 + m * 250)), 0); I = np.zeros((K, 3, 4)); I[:, :, :3] = np.eye(3); I[:, :, 3] = -e
        for V in s.still: r += add(*s.look(V, I))
        for V in s.thin: r += add(*s.look(V, I), .5)
        for on, S, E, H, parts in s.arms:
            if not any(len(p) for p in parts) and not on: continue
            if on:
                a, b = np.linalg.norm(E - S), np.linalg.norm(H - E); n = H + d - S; l = np.linalg.norm(n, axis=1); most = max((a + b) * .9995, np.linalg.norm(H - S)); r[l > most] += 99; l = np.clip(l, abs(a - b) + 1e-4, (a + b) * .9995); n /= np.linalg.norm(n, axis=1, keepdims=True); x = (E - S) - n * ((E - S) @ n.T)[:, None]; x /= np.maximum(1e-9, np.linalg.norm(x, axis=1, keepdims=True)); c = np.clip((a * a + l * l - b * b) / (2 * a * l), -1, 1)[:, None]; E2 = S + n * a * c + x * a * np.sqrt(1 - c * c); H2 = S + n * l[:, None]
                for V, p0, v0, q0, v1 in ((parts[0], S, E - S, np.broadcast_to(S, E2.shape), E2 - S), (parts[1], E, H - E, E2, H2 - E2)):
                    if not len(V): continue
                    # 骨頭從 v0 轉到 v1：最短旋轉（Rodrigues），再換回劍座標
                    u = v0 / np.linalg.norm(v0); w = v1 / np.linalg.norm(v1, axis=1, keepdims=True); k = np.stack((u[1] * w[:, 2] - u[2] * w[:, 1], u[2] * w[:, 0] - u[0] * w[:, 2], u[0] * w[:, 1] - u[1] * w[:, 0]), 1); X = np.zeros((K, 3, 3)); X[:, 0, 1] = -k[:, 2]; X[:, 0, 2] = k[:, 1]; X[:, 1, 0] = k[:, 2]; X[:, 1, 2] = -k[:, 0]; X[:, 2, 0] = -k[:, 1]; X[:, 2, 1] = k[:, 0]; Q = np.eye(3) + X + X @ X / (1 + w @ u)[:, None, None]; A = np.empty((K, 3, 4)); A[:, :, :3] = R_.T @ Q @ R_; A[:, :, 3] = (Q @ (g - p0) + q0 - g) @ R_ - e; r += add(*s.look(V, A))
            else:
                for V in parts: r += add(*s.look(V, I))
        return r
    def cost(s, n):      # 只問不挪的時候不必算全部候選
        if n == 0 and not len(s.memo): s.zero = s.zero if hasattr(s, 'zero') else s.costs(CAND[:1])[0]; return s.zero
        return s.all()[n]
    def all(s):
        if not len(s.memo): s.memo = s.costs(CAND)
        return s.memo


GRID = None
_so = Path(tempfile.gettempdir()) / f'detour_{os.getuid()}_{int((HERE / "detour.c").stat().st_mtime)}.so'
if not _so.exists(): t_ = f'{_so}.{os.getpid()}'; subprocess.run(['gcc', '-O3', '-march=native', '-ffast-math', '-shared', '-fPIC', str(HERE / 'detour.c'), '-o', t_, '-lm'], check=True); os.replace(t_, _so)
DLL = ctypes.CDLL(str(_so))


def solve(group):
    """同一個鍵的幾次切換（例如跑步同一段步相）一起算，找一條每一次都不碰、又最平順的平移。先試小幅的，不夠才放大"""
    n = len(group[0]); base = [max(g[i].cost(0) for g in group) for i in range(n)]; bad = [i for i in range(1, n) if base[i] >= .6]
    if not bad: return None, 0, 0
    near = [i for i in range(n) if min(abs(i - b) for b in bad) <= 6]; total = lambda P: sum(max(g[i].cost(k) for g in group) for i, k in enumerate(P)); best = None
    for top in (.045, .09, .2):
        use = np.nonzero(SIZE <= top)[0]; h = np.zeros((n, len(use)))
        for i in near: h[i] = np.max([g[i].all()[use] for g in group], axis=0)
        m = SIZE[use]; d = STEP[np.ix_(use, use)]; cost = h + 5 * m; far = np.where(m > 0, 1e6, 0.); swing = 330 * d ** 2 + np.where(d > .025, 60 * (d - .025) / .03, 0); E = cost[0] + far; back = []
        for i in range(1, n): t = E[:, None] + swing; back.append(t.argmin(0)); E = t.min(0) + cost[i]
        k = int((E + far).argmin()); path = [k]
        for b in back[::-1]: k = b[k]; path.append(k)
        path = use[path[::-1]]; c = total(path)
        if best is None or c < best[1] - .3: best = path, c
        if c < 1: break
    return CAND[best[0]], sum(base), best[1]


def soften(group, P):
    """抹平（三點加權，頭尾固定）；每抹一次就實際再量一次，變深就停"""
    deep = lambda P: sum(max(g[i].costs(p[None])[0] for g in group) for i, p in enumerate(P)); c0 = deep(P)
    for _ in range(6):
        Q = P.copy(); Q[1:-1] = (P[:-2] + 2 * P[1:-1] + P[2:]) / 4; c = deep(Q)
        if c > c0 + .4: break
        P, c0 = Q, min(c, c0)
    return P, c0


def load(D):
    global F
    if F is not None: return
    F = Flesh(src, name, D['names']); F.at = {b: i for i, b in enumerate(D['names'])}; v, si, w, b, inv, f = F.body; top = np.array(b)[si[np.arange(len(si)), w.argmax(1)]]; F.top = top; F.tagv = np.array([3 if 'Hand' in x else 5 if any(k in x for k in ('Leg', 'Foot', 'Toe')) else 1 if 'Arm' in x else 0 for x in D['names']])[top]


if __name__ == '__main__':
    def rough(D, r, upto=22):
        """武器與兩掌單格最多轉幾度（胸口座標）"""
        C = F.at['Spine2']; top = 0; last = None
        for f in r['F'][:upto]:
            W, G = mats(D, f); W = norm(W); c = W[C][:3, :3].T; now = [c @ unit(G['sword'])[:3, :3]] + [c @ W[F.at[s + 'Hand']][:3, :3] * 1. for s in ('Left',)]
            if last: top = max(top, angle(now[0], last[0]), .8 * angle(now[1], last[1]))
            last = now
        return top
    def one(D, rs):
        """一個鍵：避讓路線、殘留、最大單格轉角 → 分數（越低越好）"""
        g = [[Frame(norm(W), G) for W, G in (mats(D, f) for f in r['F'])] for r in rs]; P, was, now = solve(g); spin = max(rough(D, r) for r in rs)
        if P is not None: P, now = soften(g, P)
        far = 0 if P is None else np.linalg.norm(P, axis=1).max(); jump = 0 if P is None else np.linalg.norm(np.diff(P, axis=0), axis=1).max()
        return now + 25 * max(0, far - .04) + .5 * max(0, spin - 30), P, was, now, far, jump, spin
    sim = lambda to, **e: run(src, name, to, {'NODETOUR': '1', 'PHASES': '1', 'FRAMES': str(FR), **e})
    TOP = int(os.environ.get('TOP', 8))
    for to in acts:
        t0 = time.time(); D = sim(to); load(D); groups = {}; new = {}; via = {}; library = None; log = []
        for r in D['res']: groups.setdefault(r['F'][1]['E'], []).append(r)
        for key, rs in groups.items():
            if not key: continue
            best = one(D, rs); way = 'same'; first = best[0]
            if best[0] > 2.5 and TOP and to not in ('MH_RUN', 'Idle', 'MH_WALK'):      # 殘留、挪太多或轉太快：換中途點（從姿勢庫評分前幾名裡，用真正的身體再比一次）
                if library is None:
                    with tempfile.TemporaryDirectory(dir='/dev/shm') as t: subprocess.run(['node', str(HERE / 'cross.mjs'), src, name, t + '/l.json', '-', to], check=True, stdout=subprocess.DEVNULL, env={**os.environ, 'LIB': '1', 'FRAMES': '4', 'PHASES': '1'}); library = json.load(open(t + '/l.json'))
                L = library['library']; c = library['seen'].get(key, {'costs': []})['costs']; picks = []
                for i in sorted(range(len(c)), key=lambda i: c[i][0]):
                    if len(picks) < TOP and not any((L[i] is None) == (q is None) and (q is None or q[0] == L[i][0] and abs(q[1] - L[i][1]) < .12) for q in picks): picks.append(L[i])
                trial = []      # 先只看沒挪之前碰多少、轉多快，前兩名才完整求解
                for q in picks:
                    E = sim(to, VIA=json.dumps({key: q}), FROM=','.join(r['from'] for r in rs), FRAMES='22'); k = sum(max(c) for c in zip(*[[Frame(norm(W), G).cost(0) for W, G in (mats(D, f) for f in r['F'])] for r in E['res']])); trial.append((k + 3 * max(0, max(rough(D, r) for r in E['res']) - 30), len(trial), q))
                for _, _, q in sorted(trial)[:2]:
                    E = sim(to, VIA=json.dumps({key: q}), FROM=','.join(r['from'] for r in rs)); b = one(E, E['res'])
                    if b[0] < best[0] - .3: best = b; way = q
                    if best[0] < 1: break
            sc, P, was, now, far, jump, spin = best
            if way != 'same': via[key] = way
            if P is not None:
                mm = np.rint(P * 1000).astype(int); last = max((i for i in range(len(mm)) if mm[i].any()), default=-1)
                if last >= 0: new[key] = mm[:last + 1].ravel().tolist()
            if P is not None or way != 'same': log.append(f"{name} {key} {'/'.join(r['from'] for r in rs)} 碰撞 {was:.0f} → {now:.0f}，分數 {first:.1f} → {sc:.1f}，最多挪 {far * 100:.1f} 公分（單格 {jump * 100:.1f}），轉 {spin:.0f}°，中途 {way}")
        if '--dry' not in sys.argv:
            with open('/tmp/rc_tracks.lock', 'w') as lock: fcntl.flock(lock, fcntl.LOCK_EX); head = TRACKS.read_text().split(HEADER)[0]; T = read(); table = {k: v for k, v in (T[name].get('detour') or {}).items() if k not in groups}; T[name]['detour'] = {**table, **new}; T[name]['via'] = {**T[name]['via'], **via}; TRACKS.write_text(head + HEADER + json.dumps(T, ensure_ascii=False, separators=(',', ':')).replace('},"', '},\n"') + '\n')
        print(*log, f"== {name} {to} {time.strftime('%H:%M:%S')} {time.time() - t0:.0f} 秒", sep='\n', flush=True)
