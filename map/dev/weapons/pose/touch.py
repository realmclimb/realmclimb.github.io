"""穿插檢查（快）：重播檔每一格的武器與真實身體、頭髮、披肩、另一件武器的網格相交，量插進去幾公分。系統 Python＋gcc，不需要 Blender，一格約 0.05 秒。
用法：touch.py 蒙皮錄影目錄 重播前綴 shm [--step=1] [--from=格 --to=格] [--at=340-346,560-580 只看這幾段] [--min=0.5] [--json=檔]。身體不到 --min 公分不列；頭髮、披肩、武器互碰只要相交就列（附深度）。"""
import os; os.environ['OPENBLAS_NUM_THREADS'] = '1'
import collections, ctypes, gzip, json, os, subprocess, sys, tempfile
from multiprocessing import Pool
from pathlib import Path
import numpy as np
HERE = Path(__file__).resolve().parent; O = lambda k, d=None: next((a.split('=', 1)[1] for a in sys.argv if a.startswith(f'--{k}=')), d); M4 = lambda m: np.array(m, float).reshape(4, 4).T; N = lambda b: b.replace('mixamorig', ''); unit = lambda m: m / np.r_[np.linalg.norm(m[:3, :3], axis=0), 1]
so = Path(tempfile.gettempdir()) / f'touch_{os.getuid()}_{int((HERE / "touch.c").stat().st_mtime)}.so'
if not so.exists(): t = f'{so}.{os.getpid()}'; subprocess.run(['gcc', '-O3', '-march=native', '-ffast-math', '-shared', '-fPIC', str(HERE / 'touch.c'), '-o', t, '-lm'], check=True); os.replace(t, so)
LIB = ctypes.CDLL(str(so)); f32 = lambda a: np.ascontiguousarray(a, np.float32); i32 = lambda a: np.ascontiguousarray(a, np.int32); ptr = lambda a: a.ctypes.data_as(ctypes.c_void_p)
FOLD = 0.12; PARTS = ['trunk', 'armL', 'armR', 'handL', 'handR', 'leg']
def hit(V, T, G, ng, gun, skip=()):
    c = np.zeros(ng, np.int32); d = np.zeros(ng, np.float32); tip = np.zeros((ng, 3), np.float32); P, Q, S = gun; sk = i32([k in skip for k in range(ng)]); V = f32(V); LIB.touch(len(V), ptr(V), len(T), ptr(T), ptr(G), ng, len(P), ptr(P), len(Q), ptr(Q), len(S), ptr(S), ptr(c), ptr(d), ptr(tip), ptr(sk)); return c, d, tip
class Flesh:
    def __init__(s, src, name, names):
        ix = {b: i for i, b in enumerate(names)}; d = json.load(gzip.open(f'{src}/{name}.json.gz')); s.soft = []
        for m in d['meshes'] + d['cloak']:
            if 'si' not in m: continue
            b = M4(m['bind']); v = np.array(m['pos'], float).reshape(-1, 3) @ b[:3, :3].T + b[:3, 3]; w = np.array(m['sw'], float).reshape(-1, 4); w /= np.maximum(1e-9, w.sum(1, keepdims=True)); si = np.array(m['si']).reshape(-1, 4)
            e = (np.c_[v, np.ones(len(v))].astype(np.float32), si, w.astype(np.float32), [ix[N(x)] for x in m['bones']], np.array([np.linalg.inv(unit(np.linalg.inv(M4(i)))) for i in m['inv']]), i32(np.array(m['idx']).reshape(-1, 3)))
            if m['name'] == 'Mesh_0':
                nm = [N(x) for x in m['bones']]; top = [nm[k] for k in si[np.arange(len(si)), w.argmax(1)]]; tag = np.array([PARTS.index('hand' + n[0] if 'Hand' in n else 'arm' + n[0] if n.endswith('Arm') else 'leg' if any(x in n for x in ('Leg', 'Foot', 'Toe')) else 'trunk') for n in top]); t = tag[e[5]]
                s.tag = i32(np.where(t[:, 1] == t[:, 2], t[:, 1], t[:, 0])); s.body = e
            else: s.soft.append(('披肩', e))
        part = lambda m: ((np.c_[np.array(m['pos'], float).reshape(-1, 3), np.ones(len(m['pos']) // 3)] @ M4(m['local']).T)[:, :3], np.array(m['idx']).reshape(-1, 3)); s.head = [part(m) for m in d['meshes'] if 'Head' in (m.get('parent') or '')]; s.gun = {}
        for m in d['meshes']:
            if (m.get('parent') or '').startswith('trial-'): v, t = part(m); k = (m['parent'][6:], m['name']); a = s.gun.setdefault(k, [np.zeros((0, 3)), np.zeros((0, 3), int)]); s.gun[k] = [np.r_[a[0], v], np.r_[a[1], t + len(a[0])]]
        for k, (v, t) in s.gun.items():      # 表面取樣點：頂點＋長邊每 2 公分一點，8 毫米一格去重
            e = np.unique(np.sort(np.r_[t[:, :2], t[:, 1:], t[:, ::2]], 1), axis=0); out = [v]; L = np.linalg.norm(v[e[:, 0]] - v[e[:, 1]], axis=1)
            for (a, b), l in zip(e[L > .02], L[L > .02]): u = np.linspace(0, 1, int(l // .02) + 2)[1:-1, None]; out.append(v[a] * (1 - u) + v[b] * u)
            p = np.concatenate(out); _, i = np.unique((p / .008).round().astype(int), axis=0, return_index=True); s.gun[k] = (f32(v), i32(t), f32(p[i]))
        g = s.gun.get(('shield', 'shieldStrap')); s.flat = g and (f32(g[0] * [1, 1, FOLD]), g[1], f32(g[2] * [1, 1, FOLD]))
    def bend(s, e, W): A = (W[e[3]] @ e[4])[:, :3].astype(np.float32).reshape(-1, 12); m = sum(A[e[1][:, k]] * e[2][:, k:k + 1] for k in range(4)); v = e[0]; return np.stack([m[:, 4 * r] * v[:, 0] + m[:, 4 * r + 1] * v[:, 1] + m[:, 4 * r + 2] * v[:, 2] + m[:, 4 * r + 3] for r in range(3)], 1)
OK = {'shieldStrap': {'armL', 'handL'}, 'arrow': {'handR', 'handL'}, **{k: {'handL'} for k in ('ST1', 'STA', 'ST2', 'ST3')}}
def frame(i):
    W = R[i, :nb * 16].reshape(-1, 4, 4).transpose(0, 2, 1).astype(float); K = R[i, nb * 16:(nb + ng) * 16].reshape(-1, 4, 4).transpose(0, 2, 1).astype(float); vis = R[i, -2]; up = tags[i][3]; out = []; B = F.bend(F.body, W); soft = [('頭', v @ W[H][:3, :3].T + W[H][:3, 3], i32(t)) for v, t in F.head] + [(k, F.bend(e, W), e[5]) for k, e in F.soft]
    for (g, nm), gun in F.gun.items():
        if nm == 'shieldStrap' and up < 1: gun = F.flat      # 掛著、拔收時皮件壓平（weapon_strap.mjs 的 FOLD）
        j = gear.index(g); m = K[j]; inv = np.linalg.inv(m)
        if g == 'arrow' and not vis: continue
        loc = lambda v: v @ inv[:3, :3].T + inv[:3, 3]; held = hand[j]
        c, d, tip = hit(loc(B), F.body[5], F.tag, 6, gun, [k for k, p in enumerate(PARTS) if p in OK.get(nm, ()) or (held and p == 'hand' + held and up > .3) or (g == 'arrow' and p[:4] == 'hand')])
        for k, p in enumerate(PARTS):
            if not c[k] or d[k] * 100 < MIN or p in OK.get(nm, ()) or (held and p == 'hand' + held and up > .3) or (g == 'arrow' and p[:4] == 'hand'): continue
            if nm == 'QV1' and p == 'handR' and tip[k][1] > .24: continue      # 伸進箭袋口取箭
            if held and p == 'arm' + held and np.linalg.norm(tip[k] - [0, 0, 0]) < .13: continue      # 握把旁的腕根，屬於握著的那隻手
            out.append((i, f'{nm}×{p}', round(float(d[k]) * 100, 1), int(c[k])))
        for k, v, t in soft:
            c, d, _ = hit(loc(v), t, i32(np.zeros(len(t))), 1, gun)
            if c[0]: out.append((i, f'{nm}×{k}', round(float(d[0]) * 100, 1), int(c[0])))
        for (g2, n2), (v, t, _) in F.gun.items():
            if n2 == 'shieldStrap' and up < 1: v = F.flat[0]
            if g2 == g or (g2, n2) < (g, nm) or (g2 == 'arrow' and not vis) or {g, g2} in ({'arrow', 'bag'}, {'arrow', 'bow'}): continue
            q = K[gear.index(g2)]; c, d, _ = hit(loc(v @ q[:3, :3].T + q[:3, 3]), t, i32(np.zeros(len(t))), 1, gun)
            if c[0]: out.append((i, f'{nm}×{n2}', round(float(d[0]) * 100, 1), int(c[0])))
    return out
if __name__ == '__main__':
    src, pre, name = sys.argv[1:4]; MIN = float(O('min', .5)); info = json.load(open(pre + '.json')); names, gear, tags = info['names'], info['gear'], info['tags']; nb, ng = len(names), len(gear); H = names.index('Head'); hand = {'sh': ['R', 'L'], 'st': ['R'], 'bo': ['L', None, 'R'], 'tw': ['R', 'L'], 'gs': ['R']}[name[:2]]
    R = np.memmap(pre + '.bin', np.float32, 'r').reshape(-1, info['per']); F = Flesh(src, name, names); L = [i for i in range(int(O('from', 0)), min(len(R), int(O('to', 1e9)) + 1), int(O('step', 1))) if tags[i][0][0] != '~' and (not O('at') or any(int(r.split('-')[0]) <= i <= int(r.split('-')[-1]) for r in O('at').split(',')))]
    with Pool(2) as p: res = [x for l in p.imap(frame, L, 16) for x in l]
    by = collections.OrderedDict(); [by.setdefault((tags[i][0], tags[i][1], k), []).append((i, d, c)) for i, k, d, c in res]
    print('==', name, '查', len(L), '格｜有穿插', len({x[0] for x in res}), '格（身體', len({x[0] for x in res if x[1].split('×')[1] in PARTS}), '、頭髮', len({x[0] for x in res if x[1].endswith('頭')}), '、披肩', len({x[0] for x in res if x[1].endswith('披肩')}), '、武器互碰', len({x[0] for x in res if x[1].split('×')[1] not in PARTS + ['頭', '披肩']}), '）')
    for (a, b, k), l in by.items(): w = max(l, key=lambda x: (x[1], x[2])); print(f'  {a}/{b} {k} {len(l)} 格（{l[0][0]}～{l[-1][0]}）最深 {w[1]} 公分、{w[2]} 對 @{w[0]}')
    if O('json'): json.dump(res, open(O('json'), 'w'))
