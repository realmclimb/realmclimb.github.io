"""切換穿插的快速量測：cross.mjs 每一組切換逐格量武器插進身體幾毫米、武器與手單格轉幾度、左掌與劍柄差幾度。系統 Python＋gcc（touch.c），不需要 Blender，比 cross.py 快約五十倍。
用法：sink.py 錄影目錄 gsm [--to=動作,…] [--from=狀態,…] [--json=檔] [-v 每組都列] [--angle 只算角度，幾秒一招]。環境變數照傳給 cross.mjs（NODETOUR、FLAT、FRAMES、PHASES、FLOW、STOW、TAPS、HZ）。
手只豁免真的握著的那一段柄（掌心前後 7.5 公分；雙手劍是護手以下整段柄），其餘照算。超過 5 毫米算不合格。"""
import os; os.environ['OPENBLAS_NUM_THREADS'] = '1'
import collections, ctypes, gzip, json, subprocess, sys, tempfile
from pathlib import Path
import numpy as np
HERE = Path(__file__).resolve().parent; M4 = lambda m: np.array(m, float).reshape(4, 4).T; N = lambda b: b.replace('mixamorig', ''); unit = lambda m: m / np.r_[np.linalg.norm(m[:3, :3], axis=0), 1]
so = Path(tempfile.gettempdir()) / f'touch_{os.getuid()}_{int((HERE / "touch.c").stat().st_mtime)}.so'
if not so.exists(): t = f'{so}.{os.getpid()}'; subprocess.run(['gcc', '-O3', '-march=native', '-ffast-math', '-shared', '-fPIC', str(HERE / 'touch.c'), '-o', t, '-lm'], check=True); os.replace(t, so)
LIB = ctypes.CDLL(str(so)); f32 = lambda a: np.ascontiguousarray(a, np.float32); i32 = lambda a: np.ascontiguousarray(a, np.int32); ptr = lambda a: a.ctypes.data_as(ctypes.c_void_p)
PARTS = ['身體', '左臂', '右臂', '左掌', '右掌', '腿']; PALM = np.array([.046, .084, -.017, 1])
def move(v, M): v = f32(v); A = f32(M[:3]); o = np.empty((len(v), 3), np.float32); LIB.move(len(v), ptr(v), ptr(A), ptr(o)); return o
def hit(V, T, tag, n, gun, skip=()):      # 都在武器座標。回傳每個部位的相交對數、深度（公尺）、最深的點
    c = np.zeros(n, np.int32); d = np.zeros(n, np.float32); tip = np.zeros((n, 3), np.float32); P, Q, S = gun; sk = i32([k in skip for k in range(n)]); LIB.touch(len(V), ptr(V), len(T), ptr(T), ptr(tag), n, len(P), ptr(P), len(Q), ptr(Q), len(S), ptr(S), ptr(c), ptr(d), ptr(tip), ptr(sk)); return c, d, tip
class Flesh:
    def __init__(s, src, name, names):
        global LONG; LONG = name[0] == 'g'
        ix = {b: i for i, b in enumerate(names)}; d = json.load(gzip.open(f'{src}/{name}.json.gz')); s.names = names; s.cloak = []; s.head = []; s.gun = {}; s.H = ix['Head']
        for m in d['meshes'] + d['cloak']:
            f = i32(np.array(m['idx']).reshape(-1, 3))
            if 'si' in m:
                b = M4(m['bind']); v = np.array(m['pos'], float).reshape(-1, 3) @ b[:3, :3].T + b[:3, 3]; w = np.array(m['sw'], float).reshape(-1, 4); w /= np.maximum(1e-9, w.sum(1, keepdims=True)); si = np.array(m['si']).reshape(-1, 4); nm = [N(x) for x in m['bones']]
                e = (np.c_[v, np.ones(len(v))].astype(np.float32), i32(si), w.astype(np.float32), [ix[x] for x in nm], np.array([np.linalg.inv(unit(np.linalg.inv(M4(i)))) for i in m['inv']]), f)
                if m['name'] != 'Mesh_0': s.cloak.append(e); continue
                part = lambda n: 3 if 'LeftHand' in n else 4 if 'RightHand' in n else 5 if any(k in n for k in ('Leg', 'Foot', 'Toe')) else 1 if n in ('LeftArm', 'LeftForeArm') else 2 if n in ('RightArm', 'RightForeArm') else 0
                t = np.array([part(n) for n in nm])[si[np.arange(len(si)), w.argmax(1)]][f]; s.tag = i32(np.where(t[:, 1] == t[:, 2], t[:, 1], t[:, 0])); s.body = e
            else:
                l = M4(m['local']); v = np.array(m['pos'], float).reshape(-1, 3) @ l[:3, :3].T + l[:3, 3]
                if 'Head' in (m.get('parent') or ''): s.head.append((v, f))
                elif (m.get('parent') or '').startswith('trial-') and m['name'] != 'shieldStrap': a = s.gun.setdefault(m['parent'][6:], [np.zeros((0, 3)), np.zeros((0, 3), int)]); s.gun[m['parent'][6:]] = [np.r_[a[0], v], np.r_[a[1], f + len(a[0])]]
        for k, (v, t) in s.gun.items():      # 表面取樣點：頂點＋長邊每 2 公分一點，8 毫米一格去重
            e = np.unique(np.sort(np.r_[t[:, :2], t[:, 1:], t[:, ::2]], 1), axis=0); out = [v]; L = np.linalg.norm(v[e[:, 0]] - v[e[:, 1]], axis=1)
            for (a, b), l in zip(e[L > .02], L[L > .02]): u = np.linspace(0, 1, int(l // .02) + 2)[1:-1, None]; out.append(v[a] * (1 - u) + v[b] * u)
            p = np.concatenate(out); _, i = np.unique((p / .008).round().astype(int), axis=0, return_index=True); s.gun[k] = (f32(v), i32(t), f32(p[i]))
    def bend(s, e, W): A = f32((W[e[3]] @ e[4])[:, :3].reshape(-1, 12)); o = np.empty((len(e[0]), 3), np.float32); LIB.skin(len(o), ptr(e[0]), ptr(e[1]), ptr(e[2]), ptr(A), ptr(o)); return o
    def grips(s, W, inv, S):      # 真的握在柄上的手 → 那一段柄的取樣點
        out = {}
        for k, h, x in ((3, 'LeftHand', 1), (4, 'RightHand', -1)):
            p = (inv @ W[s.names.index(h)] @ (PALM * [x, 1, 1, 1]))[:3]
            if np.linalg.norm(p[:2]) < .05 and p[2] < .06 and p[2] > -.3: out[k] = ((np.abs(S[:, 2] - p[2]) < .075) | (LONG & (S[:, 2] < .11))) & (np.linalg.norm(S[:, :2], axis=1) < .062), p
        return out
    def measure(s, W, G, hair=True):
        """W 每根骨頭（nb,4,4）、G {武器: 矩陣} → {(武器, 部位): (毫米, 對數)}"""
        out = {}; B = s.bend(s.body, W); soft = ([('頭髮', move(v, W[s.H]), t) for v, t in s.head] + [('披肩', s.bend(e, W), e[5]) for e in s.cloak]) if hair else []
        for g, gun in s.gun.items():
            if G.get(g) is None: continue
            inv = np.linalg.inv(G[g]); V = move(B, inv); own = s.grips(W, inv, gun[2]); c, d, tip = hit(V, s.body[5], s.tag, 6, gun, tuple(own))
            for k in own:      # 握著的手：先看握柄區以外的皮膚有沒有碰到武器，有才細量（每格都量射線太慢）
                T = s.body[5][s.tag == k]; X = V[T]; p = own[k][1]; T = i32(T[((np.abs(X[..., 2] - p[2]) > .075) & ~(LONG & (X[..., 2] < .11)) | (np.linalg.norm(X[..., :2], axis=2) > .062)).any(1)])
                if len(T) and hit(V, T, i32(np.full(len(T), k)), 6, (gun[0], gun[1], f32(np.zeros((0, 3)))))[0][k]: c[k] = 1
            for k in range(6):
                if not c[k]: continue
                if k in own: _, d_, t_ = hit(V, s.body[5], s.tag, 6, (gun[0], gun[1], f32(gun[2][~own[k][0]])), [q != k for q in range(6)]); d[k] = d_[k]; tip[k] = t_[k]
                if k in (1, 2) and k + 2 in own and np.linalg.norm(tip[k] - own[k + 2][1]) < .13: continue      # 握把旁的腕根
                if d[k] > 0: out[g, PARTS[k]] = float(d[k]) * 1000, int(c[k])
            for k, v, t in soft:
                c, d, _ = hit(move(v, inv), t, i32(np.zeros(len(t))), 1, gun)
                if c[0]: a = out.get((g, k), (0, 0)); out[g, k] = max(a[0], float(d[0]) * 1000), a[1] + int(c[0])
            for h, (v, t, _) in s.gun.items():
                if h > g and G.get(h) is not None:
                    c, d, _ = hit(move(v, inv @ G[h]), t, i32(np.zeros(len(t))), 1, gun)
                    if c[0]: out[g, '另一把'] = float(d[0]) * 1000, int(c[0])
        return out
def run(src, name, to=None, env={}):
    with tempfile.TemporaryDirectory(dir='/dev/shm') as t: subprocess.run(['node', str(HERE / 'cross.mjs'), src, name, t + '/x.json', '-'] + ([to] if to else []), check=True, stdout=subprocess.DEVNULL, env={**os.environ, **env}); return json.load(open(t + '/x.json'))
mats = lambda D, f: (np.array(f['W'], float).reshape(-1, 4, 4).transpose(0, 2, 1), {g: (M4(m) if m else None) for g, m in zip(D['gear'], f['G'])})
def norm(W): W = W.copy(); W[:, :3, :3] /= np.linalg.norm(W[:, :3, :3], axis=1, keepdims=True); return W
angle = lambda a, b: float(np.degrees(np.arccos(np.clip((np.trace(a.T @ b) - 1) / 2, -1, 1))))
if __name__ == '__main__':
    O = lambda k, d=None: next((a.split('=', 1)[1] for a in sys.argv if a.startswith(f'--{k}=')), d); src, name = sys.argv[1:3]; F = None; rows = []; env = {'FROM': O('from')} if O('from') else {}
    for to in (O('to') or 'Sword_Block,MH_A1,MH_HV,1H_Melee_Attack_Chop,1H_Melee_Attack_Stab,Dodge_Forward,Hit_Light,Idle,MH_WALK,Sword_Idle,MH_RUN,MH_JUMP,MH_SPIN,MH_TURN,MH_JUMP_START').split(',') if not os.environ.get('FLOW') else [None]:
        D = run(src, name, to, env); F = F or Flesh(src, name, D['names']); C = D['names'].index('Spine2'); HAND = [D['names'].index(s + 'Hand') for s in ('Left', 'Right')]
        for r in D['res']:
            row = {'from': r['from'], 'to': r['to'], 'deep': {}, 'gear': 0, 'hand': 0, 'slip': 0}; last = None
            for i, f in enumerate(r['F']):
                W, G = mats(D, f); W = norm(W); ch = W[C][:3, :3]; now = [ch.T @ unit(m)[:3, :3] for m in G.values() if m is not None], [ch.T @ W[h][:3, :3] for h in HAND]
                if last:
                    for k, a, b in (('gear', now[0], last[0]), ('hand', now[1], last[1])): v = max((angle(x, y), i) for x, y in zip(a, b)) if a else (0, 0); row[k] = max(row[k] or (0, 0), v)
                last = now
                for (g, k), (d, c) in ({} if '--angle' in sys.argv else F.measure(W, G)).items(): row['deep'].setdefault(k, []).append((round(d, 1), c, i))
                if name[0] == 'g' and i > 11: a = W[HAND[0]][:3, 2] @ unit(G['sword'])[:3, 2]; row['slip'] = max(row['slip'], float(np.degrees(np.arccos(np.clip(a, -1, 1)))))
            rows.append(row)
    if O('json'): json.dump(rows, open(O('json'), 'w'), ensure_ascii=False)
    hard = lambda r: {k: v for k, v in r['deep'].items() if k not in ('頭髮', '披肩') and max(v)[0] > 5}; bad = 0
    for r in sorted(rows, key=lambda r: -max([max(v)[0] for v in hard(r).values()] or [0])):
        h = hard(r); n = {i for v in h.values() for d, _, i in v if d > 5}; bad += len(n); r['n'] = len(n)
        if h or '-v' in sys.argv: print(' ', r['from'], '→', r['to'], '；'.join(f'{k} {sum(d > 5 for d, *_ in v)} 格最深 {max(v)[0]:.0f}@{max(v)[2]}' for k, v in h.items()), f"｜武器 {r['gear'][0]:.0f}°@{r['gear'][1]} 手 {r['hand'][0]:.0f}°")
    s = lambda k: f"{sum(len(r['deep'].get(k, [])) for r in rows)} 格（最深 {max([max(r['deep'][k])[0] for r in rows if k in r['deep']] or [0]):.0f} 毫米、最多 {max([max(x[1] for x in r['deep'][k]) for r in rows if k in r['deep']] or [0])} 對）"
    print(name, len(rows), '組｜超過 5 毫米', bad, '格、', sum(r['n'] > 0 for r in rows), '組｜頭髮', s('頭髮'), '｜披肩', s('披肩')); t = sorted(rows, key=lambda r: -r['gear'][0])[:6]; print('  武器單格最大', '、'.join(f"{r['from']}→{r['to']} {r['gear'][0]:.0f}°@{r['gear'][1]}" for r in t), '｜超過 35 度', sum(r['gear'][0] > 35 for r in rows), '組'); t = sorted(rows, key=lambda r: -r['hand'][0])[:4]; print('  手單格最大', '、'.join(f"{r['from']}→{r['to']} {r['hand'][0]:.0f}°@{r['hand'][1]}" for r in t), '｜左掌與柄最大差', round(max(r['slip'] for r in rows)), '度')
    sys.exit(bad > 0)
