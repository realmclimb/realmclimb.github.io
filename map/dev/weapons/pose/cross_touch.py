"""劍盾、弓、法杖的交叉切換檢查：cross.mjs 的每一組切換（狀態 × 動作，切入後 24 格）逐格量武器插進身體幾公分、手單格轉幾度。
門檻：穿插超過 0.5 公分 0 格、手單格不超過 35 度。頭髮、披肩是薄片量不出深度，另外列出相交格數。
用法（Blender 的 Python）：cross_touch.py 錄影目錄 shm [--to=…] [--from=…] [--step=1] [--old=json]"""
import collections, os, subprocess, tempfile
from engine import *
O = lambda k, d=None: next((a.split('=', 1)[1] for a in sys.argv if a.startswith(f'--{k}=')), d)
src, name = sys.argv[1:3]; to, fr, step = O('to'), O('from'), int(O('step', 1)); tmp = O('json') or tempfile.mktemp('.json')
if not O('json') or not os.path.exists(tmp): subprocess.run(['node', str(Path(__file__).with_name('cross.mjs')), src, name, tmp], check=True, stdout=subprocess.DEVNULL)
D_ = json.load(open(tmp)); O('json') or os.unlink(tmp); d = load(f'{src}/{name}.json.gz'); C = Check(Rig(d)); names = D_['names']; ix = {b: i for i, b in enumerate(names)}; gear = D_['gear']
own = {'shield': {'armL', 'handL'}, 'sword': {'handR'}, 'staff': {'handR', 'handL'}, 'bow': {'handL', 'handR'}, 'bag': set(), 'arrow': {'handR', 'handL'}}
def skin(m):
    b = M4(m['bind']); v = np.array(m['pos'], float).reshape(-1, 3) @ b[:3, :3].T + b[:3, 3]; w = np.array(m['sw'], float).reshape(-1, 4); w /= np.maximum(1e-9, w.sum(1, keepdims=True)); return np.c_[v, np.ones(len(v))], np.array(m['si']).reshape(-1, 4), w, [ix[N(x)] for x in m['bones']], np.array([np.linalg.inv(unit(np.linalg.inv(M4(i)))) for i in m['inv']]), [tuple(t) for t in np.array(m['idx']).reshape(-1, 3).tolist()]
bend_ = lambda s, W: (np.einsum('vkij,vj->vki', (W[s[3]] @ s[4])[s[1]], s[0])[..., :3] * s[2][..., None]).sum(1); part = lambda m: (np.c_[np.array(m['pos'], float).reshape(-1, 3), np.ones(len(m['pos']) // 3)] @ M4(m['local']).T, np.array(m['idx']).reshape(-1, 3))
body = skin(next(m for m in d['meshes'] if 'si' in m)); cloak = [skin(m) for m in d['cloak'] if 'si' in m]; head = [part(m) for m in d['meshes'] if 'Head' in (m.get('parent') or '')]
def dense(v, t):
    e = {tuple(sorted((a, b))) for f in t.tolist() for a, b in zip(f, (*f[1:], f[0]))}; out = [v]
    for a, b in e:
        k = int(np.linalg.norm(v[a] - v[b]) // .02)
        if k: u = np.arange(1, k + 1)[:, None] / (k + 1); out.append(v[a] * (1 - u) + v[b] * u)
    P = np.concatenate(out); _, i = np.unique((P[:, :3] / .008).round().astype(int), axis=0, return_index=True); return P[i]
solid = {}
for m in d['meshes']:
    if (m.get('parent') or '').startswith('trial-'): v, t = part(m); solid.setdefault((m['parent'][6:], m['name']), []).append((v, t))
dots = {k: np.concatenate([dense(v, t) for v, t in l]) for k, l in solid.items()}; RAYS = [Vector(v).normalized() for v in ((.31, .9, .2), (-.8, .1, .55), (.45, -.2, -.85))]
def inside(q, tree):
    n = 0
    for r in RAYS:
        o, c = Vector(q), 0
        while c < 24:
            h = tree.ray_cast(o, r)
            if h[0] is None: break
            c += 1; o = h[0] + r * 1e-4
        n += c % 2
    return n >= 2
def sink(P, tree):
    r = 0
    for q in P[:, :3].tolist():
        h = tree.find_nearest(q, .12)
        if h[0] is not None and h[3] > max(r, .004) and inside(q, tree): r = h[3]
    return r * 100
every = body[5]; bad = collections.OrderedDict(); soft = collections.OrderedDict(); fine = collections.OrderedDict(); spin = []; frames = 0; n_all = 0
for r in D_['res']:
    if to and r['to'] not in to.split(',') or fr and r['from'] not in fr.split(','): continue
    n_all += 1; last = None
    for i, f in enumerate(r['F']):
        W = np.array(f['W'], float).reshape(-1, 4, 4).transpose(0, 2, 1); C_ = W[ix['Spine2']][:3, :3] / np.linalg.norm(W[ix['Spine2']][:3, 0]); H = [C_.T @ (W[ix[s + 'Hand']][:3, :3] / np.linalg.norm(W[ix[s + 'Hand']][:3, 0])) for s in ('Left', 'Right')]
        if last: spin += [(float(D(np.arccos(np.clip((np.trace(a.T @ b) - 1) / 2, -1, 1)))), r['from'], r['to'], i, s) for a, b, s in zip(H, last, '左右')]
        last = H
        if i % step: continue
        frames += 1; b = bend_(body, W).tolist(); T = {k: BVHTree.FromPolygons(b, t) for k, t in C.tri.items()}; whole = None; thin = [('頭', BVHTree.FromPolygons((v @ W[ix['Head']].T)[:, :3].tolist(), t.tolist())) for v, t in head] + [('披肩', BVHTree.FromPolygons(bend_(c, W).tolist(), c[5])) for c in cloak]
        for (g, nm), l in solid.items():
            m = f['G'][gear.index(g)]
            if not m: continue
            m = np.array(m, float).reshape(4, 4).T; trees = [BVHTree.FromPolygons((v @ m.T)[:, :3].tolist(), t.tolist()) for v, t in l]
            for k, x in T.items():
                if k in own[g] or not any(t.overlap(x) for t in trees): continue
                whole = whole or BVHTree.FromPolygons(b, every); s = sink(dots[g, nm] @ m.T, whole)
                if s > .5 and nm == 'QV1' and k == 'handR':      # 伸手取箭：碰到的點全在袋口（箭袋座標 y > 0.24）才算正常
                    P = dots[g, nm]; hit = [p[1] for p in P if (lambda q: (lambda h: h[0] is not None and h[3] > .004 and inside(q, whole))(whole.find_nearest(q, .12)))((m @ p)[:3].tolist())]
                    if hit and min(hit) > .24: fine.setdefault((r['from'], r['to']), []).append((i, '右手在箭袋口', s)); continue
                if s > .5: bad.setdefault((r['from'], r['to']), []).append((i, f'{nm}×{k}', round(s, 1)))
            for k, x in thin:
                c = sum(len(t.overlap(x)) for t in trees)
                if c: soft.setdefault((r['from'], r['to']), []).append((i, f'{nm}×{k}', c))
def show(D__, unit_):
    for (a, b), l in D__.items():
        by = collections.OrderedDict(); [by.setdefault(k, []).append((i, v)) for i, k, v in l]; print(f'  {a}→{b}', '；'.join(f'{k} {len(v)} 格（{v[0][0]}～{v[-1][0]}）最多 {max(x for _, x in v)}{unit_}' for k, v in by.items()))
print('==', name, n_all, '組', frames, '格｜穿身體超過 0.5 公分：', sum(len({i for i, *_ in l}) for l in bad.values()), '格', len(bad), '組'); show(bad, ' 公分'); print(' 頭髮、披肩相交', sum(len({i for i, *_ in l}) for l in soft.values()), '格', len(soft), '組')
if '-v' in sys.argv: show(soft, ' 對')
if fine: print(' 正常接觸（右手伸進箭袋口取箭）', sum(len(l) for l in fine.values()), '格', len(fine), '組', '最多', max(round(x[2], 1) for l in fine.values() for x in l), '公分，例：', *list(fine)[0], list(fine.values())[0][0][0])
over_ = [s for s in spin if s[0] > 35]; print(' 手單格超過 35 度', len(over_), '格：', '、'.join(f'{a}→{b}@{i}{s}手{v:.0f}' for v, a, b, i, s in sorted(over_, reverse=True)[:14]) or '無')
