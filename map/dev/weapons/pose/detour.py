"""雙手劍切換動作時的避讓：用真正的身體表面，算出每一種「從哪個狀態 → 哪個動作」切入後逐格要把劍往哪邊平移多少，才不碰頭、軀幹、手臂、腿。
結果寫進 weapon_tracks.mjs 的 detour（毫米，胸口座標的平移三個數，每 1/60 秒一組），播放器的 spare 照表挪動兩手。改了資料或切換路線之後要重算。
比的是碰到幾對三角面；沉進去幾毫米由 sink.py 驗收。都不需要 Blender。
殘留、挪太多或轉太快的，順便換一個中途點（via）再解。
用法：detour.py 錄影目錄 gsm [動作,動作…] [--dry]（不寫動作就全部；只寫幾個就只更新那幾個）"""
import fcntl, time
from sink import *
TRACKS = HERE.parents[1] / 'animation/weapon_tracks.mjs'; src, name = sys.argv[1:3]; HEADER = 'export const tracks = '; read = lambda: json.loads(TRACKS.read_text().split(HEADER)[1])
acts = sys.argv[3].split(',') if len(sys.argv) > 3 and sys.argv[3][0] != '-' else [k[3:] for k in read()[name]['ranges'] if k.startswith('up:') and k != 'up:Death_A'] + ['MH_WALK']; FR = int(os.environ.get('N', 40)); nz = lambda v: v / np.linalg.norm(v)
DIRS = [nz(np.array(v, float) - 1) for v in np.ndindex(3, 3, 3) if v != (1, 1, 1)]; MAGS = (.012, .025, .04, .06, .085, .115); CAND = np.array([np.zeros(3)] + [d * m for m in MAGS for d in DIRS]); SIZE = np.linalg.norm(CAND, axis=1); STEP = np.linalg.norm(CAND[:, None] - CAND[None], axis=2)
F = None


def turn_to(a, b):
    a = nz(a); b = nz(b); v = np.cross(a, b); c = a @ b; K = np.array(((0, -v[2], v[1]), (v[2], 0, -v[0]), (-v[1], v[0], 0))); return np.eye(3) + K + K @ K / (1 + c)


class Frame:
    def __init__(s, W, G):
        s.W = W; s.G = unit(G['sword']); s.inv = np.linalg.inv(s.G); s.C = W[F.at['Spine2']][:3, :3]; s.V = move(F.bend(F.body, W), s.inv); s.memo = {}
        s.soft = [(k, move(v, s.inv), t) for k, v, t in [('頭髮', move(v, W[F.H]), t) for v, t in F.head] + [('披肩', F.bend(e, W), e[5]) for e in F.cloak]]; lo, hi = F.gun['sword'][0].min(0) - .13, F.gun['sword'][0].max(0) + .13; s.soft = [(k, v, t[((v[t].max(1) > lo) & (v[t].min(1) < hi)).all(1)]) for k, v, t in s.soft]; s.soft = [(k, v, i32(t)) for k, v, t in s.soft if len(t)]
        T = F.body[5]; use = ((s.V[T].max(1) > lo) & (s.V[T].min(1) < hi)).all(1) & ~np.isin(F.tag, (3, 4)); s.T, s.tag = i32(T[use]), i32(F.tag[use])      # 只留劍附近的皮膚；手掌跟著劍走，不算
        s.root = [(k, (s.inv @ np.r_[W[F.at[h]][:3, 3], 1])[:3]) for k, h in ((1, 'LeftHand'), (2, 'RightHand'))]
        grip = (s.G @ np.array((0, 0, -.133, 1)))[:3]; s.arms = [('Right', 2)] + ([('Left', 1)] if np.linalg.norm((W[F.at['LeftHand']] @ PALM)[:3] - grip) < .03 else [])
        s.own = [(k, (s.inv @ W[F.at[h]] @ (PALM * [x, 1, 1, 1]))[:3]) for k, h, x in ((1, 'LeftHand', 1), (2, 'RightHand', -1))]
    def cost(s, n):
        """平移 CAND[n] 之後的代價：碰到幾對三角面（沉得越深碰越多面）；手掌跟著劍走，不算"""
        if n in s.memo: return s.memo[n]
        d = s.C @ CAND[n]; e = s.G[:3, :3].T @ d; P, Q, S = F.gun['sword']; V = s.V
        if n:
            W = s.W.copy(); V = V.copy()
            for side, _ in s.arms:
                ia, jf, ih = (F.at[side + b] for b in ('Arm', 'ForeArm', 'Hand')); S0, E, h = (s.W[k][:3, 3] for k in (ia, jf, ih)); a = np.linalg.norm(E - S0); b = np.linalg.norm(h - E); m = h + d - S0; l = np.linalg.norm(m); reach = (a + b) * .9995
                if l > max(reach, np.linalg.norm(h - S0)): s.memo[n] = 99.; return 99.
                l = min(max(l, abs(a - b) + 1e-4), reach); m = nz(m); x = E - S0; x = nz(x - m * (x @ m)); c = np.clip((a * a + l * l - b * b) / (2 * a * l), -1, 1); E2 = S0 + m * a * c + x * a * np.sqrt(1 - c * c); h2 = S0 + m * l; r1 = turn_to(E - S0, E2 - S0); r2 = turn_to(r1 @ (h - E), h2 - E2) @ r1
                for k, r, p in ((ia, r1, S0), (jf, r2, E2)): W[k, :3, :3] = r @ s.W[k][:3, :3]; W[k, :3, 3] = p
                for k in F.fingers[side]: W[k, :3, 3] += h2 - h
            V[F.limbs] = move(F.bend(F.limb, W), s.inv)
        gun = (f32(P + e), Q, f32(np.zeros((0, 3)))); r = 0.
        if len(s.T):
            c = hit(V, s.T, s.tag, 6, gun)[0]
            for k in (1, 2):      # 握把旁的腕根一定貼著柄：只算離手腕夠遠的
                if c[k] and len(s.arms) >= 3 - k: X = V[s.T[s.tag == k]].mean(1); t = s.T[s.tag == k][np.linalg.norm(X - s.root[k - 1][1] - (e if n else 0), axis=1) > .09]; c[k] = hit(V, i32(t), i32(np.full(len(t), k)), 6, gun)[0][k] if len(t) else 0
            r = sum(.6 + min(12, x / 6) for x in c if x)
        for k, v, t in s.soft:
            c, dp, _ = hit(v, t, i32(np.zeros(len(t))), 1, gun)
            if c[0]: r += min(8, .5 + c[0] / (12 if k == '頭髮' else 60))
        s.memo[n] = r; return r


def solve(group):
    """同一個鍵的幾次切換（例如跑步同一段步相）一起算，找一條每一次都不碰、又最平順的平移。先試小幅的，不夠才放大"""
    n = len(group[0]); base = [max(g[i].cost(0) for g in group) for i in range(n)]; bad = [i for i in range(1, n) if base[i] >= .6]
    if not bad: return None, 0, 0
    near = [i for i in range(n) if min(abs(i - b) for b in bad) <= 6]; total = lambda P: sum(max(g[i].cost(k) for g in group) for i, k in enumerate(P)); best = None
    for top in (.045, .09, .2):
        use = np.nonzero(SIZE <= top)[0]; h = np.zeros((n, len(use)))
        for i in near: h[i] = [max(g[i].cost(k) for g in group) for k in use]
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
    def deep(P): return [max(g[i].cost(k) for g in group) for i, k in enumerate(P)]
    def add(P):
        ids = []
        for p in P: CAND_.append(p); ids.append(len(CAND_) - 1)
        return ids
    global CAND; CAND_ = list(CAND); c0 = None
    for _ in range(6):
        Q = P.copy(); Q[1:-1] = (P[:-2] + 2 * P[1:-1] + P[2:]) / 4
        if c0 is None: ids = add(P); CAND = np.array(CAND_); c0 = sum(deep(ids))
        ids = add(Q); CAND = np.array(CAND_); c = sum(deep(ids))
        if c > c0 + .4: break
        P, c0 = Q, min(c, c0)
    CAND = CAND[:len(SIZE)]
    for g in group:
        for f in g: f.memo = {k: v for k, v in f.memo.items() if k < len(SIZE)}
    return P, c0


if __name__ == '__main__':
    def load(D):
        global F
        if F is not None: return
        F = Flesh(src, name, D['names']); F.at = {b: i for i, b in enumerate(D['names'])}; v, si, w, b, inv, f = F.body; mine = np.isin(F.tag, (1, 2, 3, 4)); F.limbs = np.unique(f[mine]); F.limb = (np.ascontiguousarray(v[F.limbs]), i32(si[F.limbs]), np.ascontiguousarray(w[F.limbs]), b, inv, f); F.fingers = {s: [i for i, x in enumerate(D['names']) if x.startswith(s + 'Hand')] for s in ('Left', 'Right')}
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
            if best[0] > 1.5 and TOP and to not in ('MH_RUN', 'Idle', 'MH_WALK'):      # 殘留、挪太多或轉太快：換中途點（從姿勢庫評分前幾名裡，用真正的身體再比一次）
                if library is None:
                    with tempfile.TemporaryDirectory(dir='/dev/shm') as t: subprocess.run(['node', str(HERE / 'cross.mjs'), src, name, t + '/l.json', '-', to], check=True, stdout=subprocess.DEVNULL, env={**os.environ, 'LIB': '1', 'FRAMES': '4', 'PHASES': '1'}); library = json.load(open(t + '/l.json'))
                L = library['library']; c = library['seen'].get(key, {'costs': []})['costs']; picks = []
                for i in sorted(range(len(c)), key=lambda i: c[i][0]):
                    if len(picks) < TOP and not any((L[i] is None) == (q is None) and (q is None or q[0] == L[i][0] and abs(q[1] - L[i][1]) < .12) for q in picks): picks.append(L[i])
                for q in picks:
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
            with open('/tmp/rc_tracks.lock', 'w') as lock: fcntl.flock(lock, fcntl.LOCK_EX); head = TRACKS.read_text().split(HEADER)[0]; T = read(); table = {k: v for k, v in (T[name].get('detour') or {}).items() if not k.endswith('>' + to)}; T[name]['detour'] = {**table, **new}; T[name]['via'] = {**T[name]['via'], **via}; TRACKS.write_text(head + HEADER + json.dumps(T, ensure_ascii=False, separators=(',', ':')).replace('},"', '},\n"') + '\n')
        print(*log, f"== {name} {to} {time.strftime('%H:%M:%S')} {time.time() - t0:.0f} 秒", sep='\n', flush=True)
