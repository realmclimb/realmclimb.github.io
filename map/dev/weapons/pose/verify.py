"""檢查 replay.mjs 的輸出（遊戲實際載入的檔案、每秒 60 格、含交接）：穿插、武器與手的瞬間翻轉、弓弦與箭、左手離杖、杖尾落點。
用法（Blender 的 Python）：verify.py 錄影目錄 輸出前綴 shm [--step=2 每幾格查一次穿插] [--cloak]"""
import collections, json
from engine import *
src, pre, name = sys.argv[1:4]; step = int(next((a[7:] for a in sys.argv if a.startswith('--step=')), 1)); info = json.load(open(pre + '.json')); names, gear, per, tags = info['names'], info['gear'], info['per'], info['tags']; raw = np.fromfile(pre + '.bin', np.float32).reshape(-1, per).astype(float); n = len(raw); nb = len(names)
M = raw[:, :(nb + len(gear)) * 16].reshape(n, -1, 4, 4).transpose(0, 1, 3, 2); rest = raw[:, (nb + len(gear)) * 16:]; idx = {b: i for i, b in enumerate(names)}; d = load(f'{src}/{name}.json.gz'); H = {s: M[:, idx[SIDE[s][0] + 'Hand']] for s in 'LR'}; C = M[:, idx['Spine2']]
def runs(L, fmt=lambda v: f'{v:.0f}'):
    """[(格, 值)] → 依動作整理"""
    by = collections.OrderedDict()
    for i, v in L: by.setdefault((tags[i][0], tags[i][1]), []).append((i, v))
    return '；'.join(f'{a}/{b} {len(v)} 格（{v[0][0]}～{v[-1][0]}）最多 {fmt(max(x[1] for x in v))}@{max(v, key=lambda x: x[1])[0]}' for (a, b), v in by.items()) or '無'
new = {i for i in range(1, n) if (tags[i][0] == '~~' if tags[0][0] == '~~' else tags[i][0] != tags[i - 1][0])}      # 錄影接點，身體本來就不連續
ang = lambda A, B: np.degrees(np.arccos(np.clip((np.einsum('nij,nij->n', A[:, :3, :3], B[:, :3, :3]) - 1) / 2, -1, 1)))
loc = lambda X: np.linalg.inv(C) @ X
print('==', name, n, '格')
for k, X in [('左手', H['L']), ('右手', H['R'])] + [(g, M[:, nb + i]) for i, g in enumerate(gear) if g != 'arrow']:
    L = loc(X); a = ang(L[1:], L[:-1]); mv = np.linalg.norm(L[1:, :3, 3] - L[:-1, :3, 3], axis=1) * 100; print(f'{k} 單格轉動超過 45 度：', runs([(i + 1, a[i]) for i in range(n - 1) if a[i] > 45 and i + 1 not in new]), '｜單格移動超過 18 公分：', runs([(i + 1, mv[i]) for i in range(n - 1) if mv[i] > 18 and i + 1 not in new]))
grip, mid, hook, vis, nock = rest[:, :2], rest[:, 2:5], rest[:, 5:8], rest[:, 8], rest[:, 9]
if 'arrow' in gear:
    tail = M[:, nb + 2][:, :3, 3]; B = M[:, nb]; home = B[:, :3, 3] + np.einsum('nij,j->ni', B[:, :3, :3], (0, 0, -.1945)); pulled = np.linalg.norm(mid - home, axis=1) > .015; dt = np.linalg.norm(tail - mid, axis=1) * 100; dh = np.linalg.norm(hook - mid, axis=1) * 100; on = pulled & (nock > 0)
    print(f'弦被拉開 {on.sum()} 格：箭尾離弦最多 {dt[on].max():.2f} 公分、勾弦的手指離弦最多 {dh[on].max():.2f} 公分；', '放箭後仍顫動的格', int((pulled & (nock == 0)).sum()), '；搭著箭但弦在原位', int((~pulled & (nock > 0) & (vis > 0)).sum()), '格，箭尾離弦最多', f'{dt[~pulled & (nock > 0) & (vis > 0)].max(initial=0):.1f}'); j = np.linalg.norm(np.diff(np.einsum('nji,nj->ni', B[:, :3, :3], mid - B[:, :3, 3]), axis=0), axis=1) * 100; print('弦中點單格移動超過 12 公分：', runs([(i + 1, j[i]) for i in range(n - 1) if j[i] > 12 and i + 1 not in new]))
if name[:2] == 'st':
    S = M[:, nb]; L = palm; pl = H['L'][:, :3, 3] + np.einsum('nij,j->ni', H['L'][:, :3, :3], PALM); v = pl - S[:, :3, 3]; ax = S[:, :3, 2]; off = np.linalg.norm(np.cross(v, ax), axis=1) * 100; tight = grip[:, 0] > .9; print(f'左手握緊 {tight.sum()} 格，掌心離杖軸超過 3 公分：', runs([(i, off[i]) for i in range(n) if tight[i] and off[i] > 3], lambda v: f'{v:.1f}'))
    foot = S[:, :3, 3] - ax * .566; base = np.minimum(M[:, idx['LeftToeBase']][:, 1, 3], M[:, idx['RightToeBase']][:, 1, 3]); lean = np.degrees(np.arccos(np.clip(ax[:, 1], -1, 1)))
    for a in ('Idle', 'MH_WALK'):
        k = [i for i in range(24, n) if tags[i][1] == a and '持械' in tags[i][0] and tags[i - 24][:2] == tags[i][:2]]; print(a, f'杖身偏離鉛直 {lean[k].min():.0f}～{lean[k].max():.0f} 度，杖尾高度 {foot[k, 1].min() * 100:.1f}～{foot[k, 1].max() * 100:.1f} 公分')
    print('杖尾低於地面最深', f'{-100 * foot[:, 1].min():.1f} 公分@{foot[:, 1].argmin()}')
# 穿插
rig = Rig(d); body = next(o for o in rig.objs if o.name.startswith('Mesh_0')); chk = Check(rig); plan = importlib.import_module('plan_' + name[:2]); ok = getattr(plan, 'TOUCH', {}); skin = [m for m in d['meshes'] + d['cloak'] if 'si' in m]
def prep(m): b = M4(m['bind']); v = np.array(m['pos'], float).reshape(-1, 3) @ b[:3, :3].T + b[:3, 3]; w = np.array(m['sw'], float).reshape(-1, 4); return np.c_[v, np.ones(len(v))], np.array(m['si']).reshape(-1, 4), w / np.maximum(1e-9, w.sum(1, keepdims=True)), [idx[N(b)] for b in m['bones']], np.array([np.linalg.inv(unit(np.linalg.inv(M4(i)))) for i in m['inv']]), [tuple(t) for t in np.array(m['idx']).reshape(-1, 3).tolist()]
S0, S1 = prep(skin[0]), prep(skin[1]) if len(skin) > 1 else None; bend_ = lambda s, W: (np.einsum('vkij,vj->vki', (W[s[3]] @ s[4])[s[1]], s[0])[..., :3] * s[2][..., None]).sum(1)
head = [(np.c_[np.array(m['pos'], float).reshape(-1, 3), np.ones(len(m['pos']) // 3)] @ M4(m['local']).T, np.array(m['idx']).reshape(-1, 3).tolist()) for m in d['meshes'] if 'Head' in (m.get('parent') or '')]
hard = [(m['name'], gear.index(m['parent'][6:]), np.c_[np.array(m['pos'], float).reshape(-1, 3), np.ones(len(m['pos']) // 3)] @ M4(m['local']).T, np.array(m['idx']).reshape(-1, 3).tolist()) for m in d['meshes'] if (m.get('parent') or '').startswith('trial-')]; found = collections.OrderedDict(); hand = getattr(plan, 'HAND', {}); parts = {}
for nm, g, v, t in hard: parts.setdefault((nm, g), []).append((v, t))      # 同名零件併成一件
def dense(v, t):
    """頂點＋長邊上每 2 公分一點：量武器插進身體多深用"""
    e = {tuple(sorted((a, b))) for f in t for a, b in zip(f, (*f[1:], f[0]))}; out = [v]
    for a, b in e:
        k = int(np.linalg.norm(v[a] - v[b]) // .02)
        if k: u = np.arange(1, k + 1)[:, None] / (k + 1); out.append(v[a] * (1 - u) + v[b] * u)
    return np.concatenate(out)
dots = {k: np.concatenate([dense(v, t) for v, t in l]) for k, l in parts.items()}; memo = {}; every = [f for t in chk.tri.values() for f in t]; deep = {}
RAYS = [Vector(v).normalized() for v in ((.31, .9, .2), (-.8, .1, .55), (.45, -.2, -.85))]
def inside(q, whole):
    """射線奇偶：三個方向有兩個說在裡面才算（只看最近面的朝向，邊緣會誤判）"""
    n = 0
    for d in RAYS:
        o, c = Vector(q), 0
        while c < 24:
            h = whole.ray_cast(o, d)
            if h[0] is None: break
            c += 1; o = h[0] + d * 1e-4
        n += c % 2
    return n >= 2
def sink(P, whole):
    """武器表面的點在身體表面以下最深幾公分"""
    r = 0
    for q in P[:, :3].tolist():
        h = whole.find_nearest(q, .12)
        if h[0] is not None and h[3] > r and h[3] > .003 and inside(q, whole): r = max(r, h[3])
    return r * 100
for i in range(0, n, step):
    if tags[i][0][0] == '~': continue      # 熱身格，不算
    W = M[i]; b = bend_(S0, W); T = {k: BVHTree.FromPolygons(b.tolist(), t) for k, t in chk.tri.items()}
    for v, t in head: T['head'] = BVHTree.FromPolygons((v @ W[idx['Head']].T)[:, :3].tolist(), t)
    if S1: T['披肩'] = BVHTree.FromPolygons(bend_(S1, W).tolist(), S1[5])
    up = tags[i][3]; mesh = []; whole = BVHTree.FromPolygons(b.tolist(), every)
    for (nm, g), l in parts.items():
        if gear[g] == 'arrow' and not vis[i] or nm == 'shieldStrap' and up < 1: continue
        for v, t in l: mesh.append((nm, g, BVHTree.FromPolygons((v @ W[nb + g].T)[:, :3].tolist(), t)))
    for a, (nm, g, t) in enumerate(mesh):
        s = hand.get('trial-' + gear[g])
        for k, b in T.items():
            if s and k == 'hand' + s and up > .3 or k in ok.get(nm, ()) or name[:2] == 'st' and k == 'handL': continue
            c = len(t.overlap(b))
            if c and k in ('head', '披肩'): found.setdefault(f'{nm}×{k}', []).append((i, c))
            elif c: found.setdefault(f'{nm}×{k}', []).append((i, c)); deep.setdefault(f'{nm}×{k}', {})[i] = sink(dots[nm, g] @ W[nb + g].T, whole) if (nm, g, i) not in memo else memo[nm, g, i]; memo[nm, g, i] = deep[f'{nm}×{k}'][i]
        for nm2, g2, t2 in mesh[a + 1:]:
            if g2 != g and not (nm2 == 'arrow' and nm == 'QV1') and not (nm == 'BOW1' and nm2 == 'arrow'):
                c = len(t.overlap(t2))
                if c: found.setdefault(f'{nm}×{nm2}', []).append((i, c))
print('穿插（每', step, '格查一次；有深度的照公分列，0.5 公分以內不列）')
for k, v in found.items():
    if k in deep: v = [(i, deep[k][i]) for i, _ in dict(v).items() if deep[k][i] > .5]
    if v: print('  ', k, runs(v, lambda v: f'{v:.1f} 公分') if k in deep else runs(v, lambda v: f'{v:.0f} 對面'))
