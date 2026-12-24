"""穿插檢查（快）：重播檔每一格的武器與真實身體、頭髮、披肩、另一件武器的網格相交，量插進去幾公分。系統 Python＋gcc，不需要 Blender，一格約 0.03 秒。
用法：touch.py 蒙皮錄影目錄 重播前綴 shm [--step=1] [--from=格 --to=格] [--at=340-346,560-580 只看這幾段] [--min=0.5] [--json=檔] [--all 不到 --min 的也列]。
插進身體、頭髮、披肩、另一件武器超過 --min 公分（預設 0.5）就算不合格，有不合格時結束碼是 1。
手只豁免「真的握著」的掌心區（見 palm_zone）：掌心要在握柄軸線上、手指有握緊，而且只免掌心前後 7.5 公分，其餘照算。"""
import os; os.environ['OPENBLAS_NUM_THREADS'] = '1'
import collections, ctypes, gzip, json, os, subprocess, sys, tempfile
from concurrent.futures import ProcessPoolExecutor
from concurrent.futures.process import BrokenProcessPool
from pathlib import Path
import numpy as np
HERE = Path(__file__).resolve().parent; O = lambda k, d=None: next((a.split('=', 1)[1] for a in sys.argv if a.startswith(f'--{k}=')), d); M4 = lambda m: np.array(m, float).reshape(4, 4).T; N = lambda b: b.replace('mixamorig', ''); unit = lambda m: m / np.r_[np.linalg.norm(m[:3, :3], axis=0), 1]
so = Path(tempfile.gettempdir()) / f'touch_{os.getuid()}_{int((HERE / "touch.c").stat().st_mtime)}.so'
if not so.exists(): t = f'{so}.{os.getpid()}'; subprocess.run(['gcc', '-O3', '-march=native', '-ffast-math', '-shared', '-fPIC', str(HERE / 'touch.c'), '-o', t, '-lm'], check=True); os.replace(t, so)
LIB = ctypes.CDLL(str(so)); f32 = lambda a: np.ascontiguousarray(a, np.float32); i32 = lambda a: np.ascontiguousarray(a, np.int32); ptr = lambda a: a.ctypes.data_as(ctypes.c_void_p)
FOLD = 0.12; move = lambda v, M: (lambda v, A, o: (LIB.move(len(v), ptr(v), ptr(A), ptr(o)), o)[1])(f32(v), f32(M[:3]), np.empty((len(v), 3), np.float32)); PARTS = ['trunk', 'armL', 'armR', 'handL', 'handR', 'leg']
def hit(V, T, G, ng, gun, skip=()):
    c = np.zeros(ng, np.int32); d = np.zeros(ng, np.float32); tip = np.zeros((ng, 3), np.float32); P, Q, S = gun; sk = i32([k in skip for k in range(ng)]); V = f32(V); LIB.touch(len(V), ptr(V), len(T), ptr(T), ptr(G), ng, len(P), ptr(P), len(Q), ptr(Q), len(S), ptr(S), ptr(c), ptr(d), ptr(tip), ptr(sk)); return c, d, tip
class Flesh:
    def __init__(s, src, name, names):
        ix = {b: i for i, b in enumerate(names)}; d = json.load(gzip.open(f'{src}/{name}.json.gz')); s.soft = []
        for m in d['meshes'] + d['cloak']:
            if 'si' not in m: continue
            b = M4(m['bind']); v = np.array(m['pos'], float).reshape(-1, 3) @ b[:3, :3].T + b[:3, 3]; w = np.array(m['sw'], float).reshape(-1, 4); w /= np.maximum(1e-9, w.sum(1, keepdims=True)); si = np.array(m['si']).reshape(-1, 4)
            e = (np.c_[v, np.ones(len(v))].astype(np.float32), i32(si), w.astype(np.float32), [ix[N(x)] for x in m['bones']], np.array([np.linalg.inv(unit(np.linalg.inv(M4(i)))) for i in m['inv']]), i32(np.array(m['idx']).reshape(-1, 3)))
            if m['name'] == 'Mesh_0':
                nm = [N(x) for x in m['bones']]; top = [nm[k] for k in si[np.arange(len(si)), w.argmax(1)]]; tag = np.array([PARTS.index('hand' + n[0] if 'Hand' in n else 'arm' + n[0] if n.endswith('Arm') else 'leg' if any(x in n for x in ('Leg', 'Foot', 'Toe')) else 'trunk') for n in top]); t = tag[e[5]]
                s.tag = i32(np.where(t[:, 1] == t[:, 2], t[:, 1], t[:, 0])); s.body = e
                if 'open' not in m: raise SystemExit('錄影檔還沒有真正的手，先跑 node palms.mjs ' + f'{src}/{name}.json.gz')
                o = np.array(m['open'], float).reshape(-1, 3) @ b[:3, :3].T + b[:3, 3]; h = np.array(m['hand']); s.hands = [(j, (o[j] - v[j]).astype(np.float32)) for j in (np.where(h == 1)[0], np.where(h == 2)[0])]; s.bind = {x: unit(np.linalg.inv(M4(i))) for x, i in zip(nm, m['inv'])}
            else: s.soft.append(('披肩', e))
        part = lambda m: ((np.c_[np.array(m['pos'], float).reshape(-1, 3), np.ones(len(m['pos']) // 3)] @ M4(m['local']).T)[:, :3], i32(np.array(m['idx']).reshape(-1, 3))); s.head = [part(m) for m in d['meshes'] if 'Head' in (m.get('parent') or '')]; s.gun = {}
        for m in d['meshes']:
            if (m.get('parent') or '').startswith('trial-'): v, t = part(m); k = (m['parent'][6:], m['name']); a = s.gun.setdefault(k, [np.zeros((0, 3)), np.zeros((0, 3), int)]); s.gun[k] = [np.r_[a[0], v], np.r_[a[1], t + len(a[0])]]
        for k, (v, t) in s.gun.items():      # 表面取樣點：頂點＋長邊每 2 公分一點，8 毫米一格去重
            e = np.unique(np.sort(np.r_[t[:, :2], t[:, 1:], t[:, ::2]], 1), axis=0); out = [v]; L = np.linalg.norm(v[e[:, 0]] - v[e[:, 1]], axis=1)
            for (a, b), l in zip(e[L > .02], L[L > .02]): u = np.linspace(0, 1, int(l // .02) + 2)[1:-1, None]; out.append(v[a] * (1 - u) + v[b] * u)
            p = np.concatenate(out); _, i = np.unique((p / .008).round().astype(int), axis=0, return_index=True); s.gun[k] = (f32(v), i32(t), f32(p[i]))
        g = s.gun.get(('shield', 'shieldStrap')); s.flat = g and (f32(g[0] * [1, 1, FOLD]), g[1], f32(g[2] * [1, 1, FOLD]))
    def bend(s, e, W): A = f32((W[e[3]] @ e[4])[:, :3].reshape(-1, 12)); o = np.empty((len(e[0]), 3), np.float32); LIB.skin(len(o), ptr(e[0]), ptr(e[1]), ptr(e[2]), ptr(A), ptr(o)); return o
    def fist(s, W, close):
        """這一格真正的手：指骨照握緊程度彎、頂點在張開與握緊之間（weapon_trial.mjs 的 hands、weapon_grip.mjs 的 articulate 同一套算式）"""
        W = W.copy(); at = {b: i for i, b in enumerate(names)}; v = s.body[0].copy()
        for side, sg, c, (j, d) in (('Left', 1, close[0], s.hands[0]), ('Right', -1, close[1], s.hands[1])):
            v[j, :3] += (1 - c) * d; z = s.bind[side + 'Hand'][:3, 2]; W[at[side + 'Hand']] = unit(W[at[side + 'Hand']])
            for f in ('Index', 'Middle', 'Ring', 'Pinky', 'Thumb'):
                up = side + 'Hand'
                for k in range(3):
                    n = f'{side}Hand{f}{k + 1}'; ax = np.linalg.inv(s.bind[n])[:3, :3] @ z * -sg; ax /= np.linalg.norm(ax); a = c * (.33 if f == 'Thumb' else (.88, 1.02, .77)[k]); K = np.array(((0, -ax[2], ax[1]), (ax[2], 0, -ax[0]), (-ax[1], ax[0], 0))); r = np.eye(4); r[:3, :3] = np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K
                    W[at[n]] = W[at[up]] @ np.linalg.inv(s.bind[up]) @ s.bind[n] @ r; up = n
        return W, (v, *s.body[1:])
OK = {'shieldStrap': {'armL', 'handL'}}      # 前臂本來就穿過盾帶
PALM = np.array([.046, .084, -.017]); AXIS = {'bow': 1}; REACH = .075; THICK = .062
def palm_zone(i, g, nm, m, W, S, grab):
    """這一格哪隻手真的握著這件武器、武器表面哪些取樣點屬於握柄。回傳 {部位: 取樣點遮罩}"""
    out = {}; close = R[i, (nb + ng) * 16:][:2]; prog = tags[i][3]; inv = np.linalg.inv(m)
    for side, h, sign in (('L', 'LeftHand', 1), ('R', 'RightHand', -1)):
        H_ = W[names.index(h)]; H_ = H_ / np.r_[np.linalg.norm(H_[:3, :3], axis=0), 1]; p = (inv @ H_ @ np.r_[PALM * [sign, 1, 1], 1])[:3]; tight = close['LR'.index(side)]
        if g == 'shield':
            if side == 'L' and (tight > .5 or grab): out['handL'] = np.linalg.norm(S - p, axis=1) < .13
            continue
        if g == 'arrow':      # 勾弦的手指只碰箭尾，持弓的手只碰箭身靠在弓柄的那一段
            if side == 'R': out['handR'] = S[:, 2] < .12
            else: out['handL'] = np.linalg.norm(S - p, axis=1) < .12
            continue
        a = AXIS.get(g, 2); off = np.linalg.norm(np.delete(p, a)); holds = off < .04 and tight > .5 or grab and off < .06
        if g == 'staff' and side == 'L': holds = holds and any(x <= row(i) <= y for x, y in (info.get('both') or {}).get(key(i), [])) or off < .04 and tight > .8      # 雙手握的段落才算；換動作途中要真的握緊
        if holds: q = np.delete(S, a, 1); out['hand' + side] = (np.abs(S[:, a] - p[a]) < REACH) & (np.linalg.norm(q, axis=1) < THICK)
    return out
SAME = {'U_Block': 'Sword_Block', 'MH_IDLE': 'Sword_Idle', 'MH_IDLE0': 'Idle', 'MH_ROLL': 'Dodge_Forward', 'MH_BACK': 'Dodge_Backward', 'MH_BLOCK': 'Sword_Block', 'MH_BLOCKHIT': 'Sword_BlockHit', 'MH_HITL': 'Hit_Light', 'MH_HITH': 'Hit_Heavy', 'MH_DEAD': 'Death_A', 'MH_STEP': 'Dodge_Left', 'Dodge_Right': 'Dodge_Left'}
key = lambda i: 'draw' if 0 < tags[i][3] < 1 else ('up:' if tags[i][3] else 'dn:') + SAME.get(tags[i][1], tags[i][1])
row = lambda i: int((info.get('rows') or {}).get(key(i), 0) * (tags[i][3] if key(i) == 'draw' else min(1, tags[i][2])))
def frame(i):
    W = R[i, :nb * 16].reshape(-1, 4, 4).transpose(0, 2, 1).astype(float); K = R[i, nb * 16:(nb + ng) * 16].reshape(-1, 4, 4).transpose(0, 2, 1).astype(float); vis = R[i, -2]; up = tags[i][3]; out = []; W, flesh = F.fist(W, R[i, (nb + ng) * 16:][:2]); B = F.bend(flesh, W); soft = [('頭', move(v, W[H]), t) for v, t in F.head] + [(k, F.bend(e, W), e[5]) for k, e in F.soft]
    for (g, nm), gun in F.gun.items():
        if nm == 'shieldStrap' and up < 1: gun = F.flat      # 掛著、拔收時皮件壓平（weapon_strap.mjs 的 FOLD）
        j = gear.index(g); m = K[j]; grab = hand[j] and 0 < up < 1 and abs(up - 11 / 30) < .12; zone = palm_zone(i, g, nm, m, W, gun[2], grab); inv = np.linalg.inv(m)
        if g == 'arrow' and not vis: continue
        loc = lambda v: move(v, inv); held = hand[j]
        body = loc(B); c, d, tip = hit(body, F.body[5], F.tag, 6, gun, [p in OK.get(nm, ()) for p in PARTS])
        for k, p in enumerate(PARTS):
            if p in OK.get(nm, ()) or not c[k]: continue
            if p in zone:      # 掌心區的取樣點拿掉，其餘的重量一次
                left = f32(gun[2][~zone[p]]); d_ = hit(body, F.body[5], F.tag, 6, (gun[0], gun[1], left), [q != p for q in PARTS]) if len(left) else None; d[k] = d_[1][k] if d_ else 0; tip[k] = d_[2][k] if d_ else 0
            if d[k] * 100 < MIN: continue
            if nm == 'QV1' and p == 'handR' and tip[k][1] > .24: continue      # 伸進箭袋口取箭
            if held and p == 'arm' + held and np.linalg.norm(tip[k]) < .13: continue      # 握把旁的腕根，屬於握著的那隻手
            out.append((i, f'{nm}×{p}', round(float(d[k]) * 100, 1), int(c[k])))
        for k, v, t in soft:
            c, d, _ = hit(loc(v), t, i32(np.zeros(len(t))), 1, gun)
            if c[0] and (d[0] * 100 >= MIN or ALL): out.append((i, f'{nm}×{k}', round(float(d[0]) * 100, 1), int(c[0])))
        for (g2, n2), (v, t, _) in F.gun.items():
            if n2 == 'shieldStrap' and up < 1: v = F.flat[0]
            if g2 == g or (g2, n2) < (g, nm) or (g2 == 'arrow' and not vis) or {g, g2} in ({'arrow', 'bag'}, {'arrow', 'bow'}): continue
            q = K[gear.index(g2)]; c, d, _ = hit(move(v, inv @ q), t, i32(np.zeros(len(t))), 1, gun)
            if c[0] and (d[0] * 100 >= MIN or ALL): out.append((i, f'{nm}×{n2}', round(float(d[0]) * 100, 1), int(c[0])))
    return out
def batch(t): return [x for i in t for x in frame(i)]
if __name__ == '__main__':
    src, pre, name = sys.argv[1:4]; MIN = float(O('min', .5)); ALL = '--all' in sys.argv; info = json.load(open(pre + '.json')); names, gear, tags = info['names'], info['gear'], info['tags']; nb, ng = len(names), len(gear); H = names.index('Head'); hand = {'sh': ['R', 'L'], 'st': ['R'], 'bo': ['L', None, 'R'], 'tw': ['R', 'L'], 'gs': ['R']}[name[:2]]
    R = np.memmap(pre + '.bin', np.float32, 'r').reshape(-1, info['per']); F = Flesh(src, name, names); L = [i for i in range(int(O('from', 0)), min(len(R), int(O('to', 1e9)) + 1), int(O('step', 1))) if tags[i][0][0] != '~' and (not O('at') or any(int(r.split('-')[0]) <= i <= int(r.split('-')[-1]) for r in O('at').split(',')))]
    # 子程序被系統殺掉（記憶體不足）時 Pool 會永遠等下去，改用會回報的執行器；沒算完的由自己補算
    todo = [L[k:k + 16] for k in range(0, len(L), 16)]; got = {}
    try:
        with ProcessPoolExecutor(int(os.environ.get('JOBS', 2))) as p:
            for k, r in enumerate(p.map(batch, todo)): got[k] = r
    except BrokenProcessPool: print('子程序被中斷，剩下的改用單一程序算', file=sys.stderr)
    res = [x for k, t in enumerate(todo) for x in (got[k] if k in got else batch(t))]
    by = collections.OrderedDict(); [by.setdefault((tags[i][0], tags[i][1], k), []).append((i, d, c)) for i, k, d, c in res]
    print('==', name, '查', len(L), '格｜有穿插', len({x[0] for x in res}), '格（身體', len({x[0] for x in res if x[1].split('×')[1] in PARTS}), '、頭髮', len({x[0] for x in res if x[1].endswith('頭')}), '、披肩', len({x[0] for x in res if x[1].endswith('披肩')}), '、武器互碰', len({x[0] for x in res if x[1].split('×')[1] not in PARTS + ['頭', '披肩']}), '）')
    for (a, b, k), l in by.items():
        w = max(l, key=lambda x: (x[1], x[2])); f = sorted({x[0] for x in l}); run = best = 1
        for x, y in zip(f, f[1:]): run = run + 1 if y - x <= max(1, int(O('step', 1))) else 1; best = max(best, run)
        print(f'  {a}/{b} {k} {len(l)} 格（{l[0][0]}～{l[-1][0]}，最長連續 {best} 格）最深 {w[1]} 公分、{w[2]} 對 @{w[0]}（動作進度 {tags[w[0]][2]:.2f}）')
    if O('json'): json.dump(res, open(O('json'), 'w'))
    sys.exit(1 if any(x[2] >= MIN for x in res) else 0)
