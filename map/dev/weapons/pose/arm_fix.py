"""手臂自然度重解（雙手劍、雙刀，左右臂共用）：上臂翻到反面、肘往外翻、前臂折短的段，讓手繞握柄滾、肘換位置，把上臂扭、肩轉、肘向收回原生 Meshy 揮劍片段的範圍（test/hero/arm_natural.mjs 量的 1～99%）。
MODE：keep＝武器完全不動（只改肘；雙手劍左手可繞柄滾）；swing＝攻擊段，武器方向與握點幾乎不動，可小幅滾刃；move＝換邊、拔收、翻滾，刃可以滾、握點可移幾公分，頭尾兩格不動（move> 只釘尾、move< 只釘頭、move- 都不釘）。
用法：arm_fix.py 錄影目錄 gsm 原生標準目錄 段:L|R:模式[,…] [--dry]。原生標準目錄先跑 node dev/test/hero/arm_natural.mjs dump 目錄。模式後面加 @>段 或 @<段：這段的尾或頭要接上那一段的第一列。右臂改過的雙手劍段，左臂要接著再解一次（握點跟著右手走）。"""
import fcntl, gzip, hashlib, json, os, re, sys
from pathlib import Path
import numpy as np
from scipy.optimize import least_squares
from scipy.sparse import lil_matrix
from scipy.spatial.transform import Rotation
HERE = Path(__file__).resolve().parent; TRACKS = HERE.parents[1] / 'animation/weapon_tracks.mjs'; HEADER = 'export const tracks = '; N = lambda b: b.replace('mixamorig', ''); D2 = np.pi / 180
src, name, nat, jobs = sys.argv[1:5]; sex = name[2]; T = json.loads(TRACKS.read_text().split(HEADER)[1])[name]; file = HERE.parent / f'{name}.bin'; raw = np.frombuffer(file.read_bytes(), '<i2').astype(float).copy(); WIDE = 34 + 7 * len(T['gear'])
LOOP = re.compile(r'Idle$|WALK|RUN|Walking|Strafe'); C = json.load(gzip.open(f'{src}/clips{sex}.json.gz')); names = [N(b) for b in C['bones']]; IX = {b: i for i, b in enumerate(names)}; NAT = json.load(open(f'{nat}/native_{sex}.json')); NL = np.array([[float(v) for v in x[:7]] for x in NAT['list']]); NL = NL[NL[:, 6] >= 15][::2]
def frame(clip, u): c = C['clips'][clip]; F = C['clips'][c.get('same', clip)]['frames']; W = np.array(F[round(u * (len(F) - 1))]).reshape(-1, 4, 4).transpose(0, 2, 1); W[:, :3, :3] /= np.linalg.norm(W[:, :3, :3], axis=1, keepdims=True); return W
with gzip.open(f'{src}/{name}.json.gz') as f: skin = next(m for m in json.load(f)['meshes'] if m['name'] == 'Mesh_0')
W0 = frame('Idle', 0); link = lambda a, b: (np.linalg.inv(W0[IX[a]]) @ W0[IX[b]])[:3, 3]; bn = [N(b) for b in skin['bones']]; bind = lambda b: np.linalg.inv(np.array(skin['inv'][bn.index(b)]).reshape(4, 4).T)
def rot(m): return m[:3, :3] / np.linalg.norm(m[:3, :3], axis=0)
REST = rot(bind('LeftShoulder')).T @ rot(bind('LeftArm')); REST_F = rot(bind('LeftArm')).T @ rot(bind('LeftForeArm')); REST_H = rot(bind('LeftForeArm')).T @ rot(bind('LeftHand')); S = np.diag((-1., 1, 1)); PALM = np.array([.046, .084, -.017]); HOLD = np.array([-.046, .084, -.159])
LK = {s: [link('Spine2', s + 'Shoulder'), link(s + 'Shoulder', s + 'Arm'), link(s + 'Arm', s + 'ForeArm'), link(s + 'ForeArm', s + 'Hand')] for s in ('Left', 'Right')}; LK['Right'] = [v * (-1, 1, 1) for v in LK['Right']]      # 右臂全部鏡射成左臂來算
def R(q): return Rotation.from_quat(np.asarray(q).reshape(-1, 4)).as_matrix().reshape(np.shape(q)[:-1] + (3, 3))
Qof = lambda m: Rotation.from_matrix(m).as_quat(); nz = lambda v: v / np.maximum(1e-9, np.linalg.norm(v, axis=-1, keepdims=True)); dot = lambda a, b: (a * b).sum(-1); wrap = lambda a: (a + np.pi) % (2 * np.pi) - np.pi
def axis(k, a):
    c, s, o = np.cos(a), np.sin(a), np.zeros_like(a); i = o + 1; M = {'x': ((i, o, o), (o, c, -s), (o, s, c)), 'y': ((c, o, s), (o, i, o), (-s, o, c)), 'z': ((c, -s, o), (s, c, o), (o, o, i))}[k]; return np.stack([np.stack(r, -1) for r in M], -2)
def short(y):
    y = nz(y); c = y[..., 1]; o = 0 * c; vx, vz = y[..., 2], -y[..., 0]; K = np.stack([np.stack(r, -1) for r in ((o, -vz, o), (vz, o, -vx), (o, vx, o))], -2); return np.eye(3) + K + K @ K / np.maximum(1e-3, 1 + c)[..., None, None]
def twist(P, Q_): r = np.swapaxes(P, -1, -2) @ Q_; z = np.swapaxes(short(r[..., :, 1]), -1, -2) @ r; return np.arctan2(z[..., 0, 2], z[..., 0, 0])
def qtwist(rel):      # 四元數的 y 扭轉（和 arm_natural.mjs 同一個定義）
    return 2 * np.arctan2(rel[..., 0, 2] - rel[..., 2, 0], 1 + rel[..., 0, 0] + rel[..., 1, 1] + rel[..., 2, 2])
def wrist(fore, hand):
    h = np.swapaxes(fore, -1, -2) @ hand; th = h[..., :, 2]; y = h[..., :, 1]; d = np.arcsin(np.clip(th[..., 1], -1, 1)); t = nz(np.stack((th[..., 0], 0 * d, th[..., 2]), -1)); ne = np.stack((0 * d, np.cos(d), 0 * d), -1) - t * np.sin(d)[..., None]; p = -np.cross(th, ne); return d, np.arctan2(dot(y, p), dot(y, ne))
def curb(fore, hand, most=19.6 * D2):
    """手腕超出一點點時收回上限（和播放器的 wristLimit 相同）"""
    d, e = wrist(fore, hand); bad = np.maximum(np.abs(d), np.abs(e)) > most; h = np.swapaxes(fore, -1, -2) @ hand; th = h[..., :, 2]; t = nz(np.stack((th[..., 0], 0 * d, th[..., 2]), -1)); Y = np.array((0, 1., 0)); d, e = np.clip(d, -most, most)[..., None], np.clip(e, -most, most)[..., None]; th = t * np.cos(d) + Y * np.sin(d); ne = Y * np.cos(d) - t * np.sin(d); p = -np.cross(th, ne); y = ne * np.cos(e) + p * np.sin(e); return np.where(bad[..., None, None], fore @ np.stack((np.cross(y, th), y, th), -1), hand)
def hinge():
    out = []
    for c in ('Idle', 'MH_RUN', 'MH_WALK', 'MH_A1', 'MH_A2', 'MH_A3'):
        for u in np.linspace(0, 1, 9): W = frame(c, u); U = W[IX['LeftArm']][:3, :3]; y = U.T @ (W[IX['LeftHand']][:3, 3] - W[IX['LeftForeArm']][:3, 3]); v = np.array((y[0], 0, y[2])); np.linalg.norm(v) > .06 and out.append(v / np.linalg.norm(v))
    v = nz(np.mean(out, 0)); return np.stack((np.cross((0, 1, 0), v), (0, 1, 0), v), -1)
BEND = hinge(); LIM = {k: (v['low'], v['high']) for k, v in NAT['range'].items()}
# 前臂加手腕合計擰幾度：雙手劍用原生雙手片段的範圍（左、右手不同），雙刀用單手範圍
TWO = {'L': (-68, 59), 'R': (-148, 19)} if name[0] == 'g' else None
# 每個變數的重量：肘角、滾、傾斜兩個、握點三個（公尺）
FREE = {'keep': (0, 40, 40, 40, 900, 900, 900), 'hold': (0, 0, .4, .4, 900, 900, 900), 'swing': (0, .9, 3, 3, 14, 14, 14), 'move': (0, .12, .8, .8, 7, 7, 7)}


class Limb:
    def __init__(s, rows, side, mode, gs):
        s.side, s.mode = side, mode; o = 0 if side == 'L' else 16; M = R(rows[:, o:o + 16].reshape(-1, 4, 4)); m = side == 'R'; M = S @ M @ S if m else M; s.M = M; s.L = LK['Right' if m else 'Left']; s.col = M[:, 0]; s.S = s.L[0] + s.col @ s.L[1]; s.a, s.b = (np.linalg.norm(s.L[k]) for k in (2, 3)); up = s.col @ M[:, 1]; fo = up @ M[:, 2]; ha = fo @ M[:, 3]; s.oldE = s.S + up @ s.L[2]; s.oldH = s.oldE + fo @ s.L[3]
        g = T['gear'].index('sword') if gs else ('right' if m else 'left', ); gi = 0 if gs else T['hand'].index(side); s.held = None
        if side == 'L' and gs:      # 左手：掌心在柄上的點，繞劍軸滾
            r = R(rows[:, 16:32].reshape(-1, 4, 4)); p = LK['Right'][0] * (-1, 1, 1) + 0 * r[:, 0, 0]; q = r[:, 0]
            for k in (1, 2, 3): p = p + q @ (LK['Right'][k] * (-1, 1, 1)); q = q @ r[:, k]
            s.B = q; s.G = np.eye(3); s.p = p + q @ HOLD; s.pts = None; loc = np.swapaxes(q, -1, -2) @ ha; s.x0 = np.arctan2(loc[:, 1, 0], loc[:, 0, 0]); s.off = np.linalg.norm(s.oldH + ha @ PALM - s.p, axis=-1)
        else:
            gr = np.array(T['grip'][gi]); Gq = R(gr[3:]); Gq = S @ Gq @ S if m else Gq; s.G = Gq; s.B = ha @ Gq; s.p = s.oldH + ha @ PALM; s.x0 = np.zeros(len(rows)); s.off = 0 * s.x0; gp = gr[:3] * ((-1, 1, 1) if m else 1); s.gp = gp - PALM; s.pts = ((0, 0, -.28), (0, 0, -.2), (.16, 0, .16), (-.16, 0, .16), (0, 0, .32), (0, 0, .5), (0, 0, .7), (0, 0, .95), (0, 0, 1.2)) if gs else ((0, 0, -.09), (0, 0, .12), (0, 0, .25), (0, 0, .4), (0, 0, .55))
    def pose(s, x):
        many = x.ndim == 3; f = (lambda m: m[:, None]) if many else (lambda m: m); hand = f(s.B) @ axis('z', x[..., 1]) @ axis('x', x[..., 2]) @ axis('y', x[..., 3]) @ s.G.T; p = f(s.p) + x[..., 4:7]; H = p - hand @ PALM; O = f(s.S); n = nz(H - O); down = np.array((.45, -.85, -.35)); u = nz(down - n * dot(down, n)[..., None]); v = np.cross(n, u); l = np.linalg.norm(H - O, axis=-1); far = l - (s.a + s.b) * .998; l = np.clip(l, abs(s.a - s.b) + 1e-3, (s.a + s.b) * .998); k = np.clip((s.a ** 2 + l * l - s.b ** 2) / (2 * s.a * l), -1, 1); w = u * np.cos(x[..., 0])[..., None] + v * np.sin(x[..., 0])[..., None]; E = O + (n * k[..., None] + w * np.sqrt(1 - k * k)[..., None]) * s.a
        uy = nz(E - O); fy = nz(H - E); z = nz(fy - uy * dot(fy, uy)[..., None]); up = np.stack((np.cross(uy, z), uy, z), -1) @ BEND.T; fore = up @ short((np.swapaxes(up, -1, -2) @ fy[..., None])[..., 0]); t = twist(fore, hand); extra = np.maximum(0, t - 60 * D2) - np.maximum(0, -90 * D2 - t); return hand, H, E, w, far, up, fore @ axis('y', extra), p
    def cost(s, x):
        many = x.ndim == 3; f = (lambda m: m[:, None]) if many else (lambda m: m); hand, H, E, w, far, up, fore, p = s.pose(x); d, e = wrist(fore, hand); lim = 18.3 * D2; over = lambda v, lo, hi: np.maximum(0, v - hi) - np.maximum(0, lo - v); rel = REST.T @ (np.swapaxes(f(s.col), -1, -2) @ up); ut = wrap(qtwist(rel)); sh = np.arccos(np.clip((np.trace(rel, axis1=-2, axis2=-1) - 1) / 2, -.99999, .99999)); al = np.linalg.norm(H - E, axis=-1) * 0 + s.a + s.b; hp = (H - f(s.S)) / al[..., None]; far_ = far
        flat = lambda v: v.reshape(-1, 3); near = np.linalg.norm(flat(hp)[:, None] - NL[None, :, :3], axis=-1) if not many else None
        G = [over(d, -lim, lim) * 45, over(e, -lim, lim) * 45, over(ut, (LIM['上臂扭'][0] + 4) * D2, (LIM['上臂扭'][1] - 3) * D2) * 3, np.maximum(0, sh - (LIM['肩轉'][1] - 3) * D2) * 3, np.maximum(0, dot(w, f(s.up)) + .05) * float(os.environ.get('UPW', 2.4 if s.mode == 'hold' else .7)), np.maximum(0, far_) * 60, np.maximum(0, 2 * np.cos(69 * D2) - np.linalg.norm(nz(H - E) + nz(E - f(s.S)), axis=-1)) * 60]
        if TWO: tt = wrap(qtwist(REST_F.T @ (np.swapaxes(up, -1, -2) @ fore)) + qtwist(REST_H.T @ (np.swapaxes(fore, -1, -2) @ hand))); lo_, hi_ = TWO[s.side]; m_ = (lo_ + hi_) / 2 * D2; G.append(np.maximum(0, np.abs(wrap(tt - m_)) - (hi_ - lo_ - 8) / 2 * D2) * float(os.environ.get('TWW', 1.6)))
        if not many: ang = np.arccos(np.clip(flat(w) @ NL[:, 3:6].T, -1, 1)) + np.maximum(0, near - .13) * 12; G.append(np.maximum(0, ang.min(-1) - 48 * D2) * 3)
        else: G.append(0 * d)
        for (m, n, r) in s.caps:
            for q, rad in ((E, .055), (E * .5 + H * .5, .05), (E * .25 + H * .75, .045)): v = f(n - m); t = np.clip(dot(q - f(m), v) / dot(v, v), 0, 1)[..., None]; G.append(np.maximum(0, r + rad - np.linalg.norm(q - f(m) - v * t, axis=-1)) * 14)
        if s.pts:
            sw = hand @ s.G; o = p + hand @ s.gp
            for (m, n, r) in s.caps + s.legs:
                g = 0
                for q in s.pts: q = o + sw @ np.array(q); v = f(n - m); t = np.clip(dot(q - f(m), v) / dot(v, v), 0, 1)[..., None]; g = np.maximum(g, r + .03 - np.linalg.norm(q - f(m) - v * t, axis=-1))
                G.append(g * 9)
        if s.mode == 'hold': G.append(np.maximum(0, np.hypot(x[..., 2], x[..., 3]) - 30 * D2) * 8)
        G += [x[..., k] * FREE[s.mode][k] for k in range(1, 7) if FREE[s.mode][k]]; return np.stack(G, -1)


def solve(A, key, n, pin):
    clip = {'pivot': 'Idle', 'lift': 'Idle', 'dash': 'MH_A1', 'draw': 'Idle', 'sling': 'Idle'}.get(key, re.sub('^..:', '', key).replace('alt:', '')); still = not key.startswith(('up:', 'dash')); F = [frame(clip, i / max(1, n - 1) * (.42 if key == 'dash' else 0 if still else 1)) for i in range(n)]; I = [np.linalg.inv(W[IX['Spine2']]) for W in F]; m = (-1, 1, 1) if A.side == 'R' else (1, 1, 1); P = lambda b, k=0: np.array([(i @ W[IX[b]] @ np.array((0, k, 0, 1)))[:3] * m for i, W in zip(I, F)]); A.up = np.array([i[:3, :3] @ np.array((0, 1, 0)) for i in I]) * m
    A.caps = [(P('Hips'), P('Spine1'), .11), (P('Spine1'), P('Neck'), .105), (P('Head', .1), P('Head', .26), .22)]; A.legs = [(P(s + 'UpLeg'), P(s + 'Leg'), .1) for s in ('Left', 'Right')]
    roll = {'hold': np.linspace(-np.pi, np.pi, 30, endpoint=False), 'swing': np.linspace(-.7, .7, 9), 'move': np.linspace(-2.8, 2.8, 25), 'keep': np.zeros(1)}[A.mode]; ps, rs = np.meshgrid(np.linspace(-np.pi, np.pi, 30, endpoint=False), roll, indexing='ij'); grid = np.column_stack((ps.ravel(), rs.ravel(), np.zeros((ps.size, 5)))); c = np.empty((n, len(grid)))
    for i in range(0, n, 8): sub = [getattr(A, k) for k in ('B', 'p', 'S', 'col', 'up', 'caps', 'legs')]; A.B, A.p, A.S, A.col, A.up = (v[i:i + 8] for v in sub[:5]); A.caps, A.legs = ([(a[i:i + 8], b[i:i + 8], r) for a, b, r in v] for v in sub[5:]); c[i:i + 8] = (A.cost(np.broadcast_to(grid, (len(A.B),) + grid.shape)) ** 2).sum(-1); [setattr(A, k, v) for k, v in zip(('B', 'p', 'S', 'col', 'up', 'caps', 'legs'), sub)]
    n_ = nz(A.oldH - A.S); down = np.array((.45, -.85, -.35)); u_ = nz(down - n_ * dot(down, n_)[:, None]); v_ = np.cross(n_, u_); e_ = A.oldE - A.S; psi = np.arctan2(dot(e_, v_), dot(e_, u_)); old = np.column_stack((psi, A.x0)); 
    for i in pin: c[i] = 400 * (wrap(grid[:, :2] - old[i]) ** 2).sum(-1)
    move = float(os.environ.get('MV', 1.5)) * (wrap(grid[:, None, :2] - grid[None, :, :2]) ** 2).sum(-1); E = c[0]; back = []
    for i in range(1, n): t = E[:, None] + move; back.append(t.argmin(0)); E = t.min(0) + c[i]
    k = int(E.argmin()); path = [k]
    for b in back[::-1]: k = b[k]; path.append(k)
    x = grid[path[::-1]].copy(); x[:, 0] = np.unwrap(x[:, 0]); x[:, 1] = np.unwrap(x[:, 1]) if A.mode == 'hold' else x[:, 1]; goal = {i: np.concatenate((old[i] + np.round((x[i, :2] - old[i]) / (2 * np.pi)) * 2 * np.pi, np.zeros(5))) for i in pin}; ring = 40. if LOOP.search(key) else 0; tw = np.zeros(7); tw[:2] = np.round((x[-1, :2] - x[0, :2]) / (2 * np.pi)) * 2 * np.pi; K = 7; Wd = np.array((1.2, 1.2, 2, 2, 25, 25, 25)); Wa = np.array((5, 5, 8, 8, 90, 90, 90))
    top = 2 * np.sin(np.radians(21 if key == 'dash' else 13) / 2)      # 武器（或左掌）單列最多轉幾度，免得播放時一格甩太快
    def fast(v): h = A.pose(v)[0]; return np.maximum(0, np.linalg.norm(np.diff(h, axis=0).reshape(n - 1, 9), axis=1) / 2 ** .5 - top) * (60 if A.mode != 'hold' else 0)
    def res(v): v = v.reshape(n, K); return np.concatenate((A.cost(v).ravel(), (np.diff(v, axis=0) * Wd).ravel(), (np.diff(v, 2, axis=0) * Wa).ravel(), fast(v), ring * (v[-1] - v[0] - tw), *[(v[i] - goal[i]) * (120, 120, 120, 120, 900, 900, 900) for i in pin]))
    g = A.cost(x).shape[1]; J = lil_matrix((n * g + (n - 1) * K + (n - 2) * K + (n - 1) + K + len(pin) * K, n * K), dtype=int); q = n * g
    for i in range(n): J[i * g:(i + 1) * g, i * K:(i + 1) * K] = 1
    for i in range(n - 1):
        for j in range(K): J[q + i * K + j, [i * K + j, (i + 1) * K + j]] = 1
    q += (n - 1) * K
    for i in range(n - 2):
        for j in range(K): J[q + i * K + j, [i * K + j, (i + 1) * K + j, (i + 2) * K + j]] = 1
    q += (n - 2) * K
    for i in range(n - 1): J[q + i, i * K:(i + 2) * K] = 1
    q += n - 1; J[q:q + K, :K] = 1; J[q:q + K, -K:] = 1; q += K
    for h, i in enumerate(pin): J[q + h * K:q + h * K + K, i * K:i * K + K] = 1
    return least_squares(res, x.ravel(), jac_sparsity=J, method='trf', max_nfev=80).x.reshape(n, K)


def stats(A, up, E, H, col):
    rel = REST.T @ (np.swapaxes(col, -1, -2) @ up); ut = np.degrees(wrap(qtwist(rel))); sh = np.degrees(np.arccos(np.clip((np.trace(rel, axis1=-2, axis2=-1) - 1) / 2, -1, 1))); n = nz(H - A.S); e = E - A.S; w = nz(e - n * dot(e, n)[:, None]); hp = (H - A.S) / (A.a + A.b); near = np.linalg.norm(hp[:, None] - NL[None, :, :3], axis=-1) < .16; ang = np.where(near, np.degrees(np.arccos(np.clip(w @ NL[:, 3:6].T, -1, 1))), 999).min(-1); lo, hi = LIM['上臂扭']; bad = [int((np.maximum(lo - ut, ut - hi) > 0).sum()), int((sh > LIM['肩轉'][1]).sum()), int(((ang > NAT['elbow']) & (ang < 999)).sum())]; lift_ = np.maximum(0, dot(w, A.up) - .15) if hasattr(A, 'up') else np.zeros(1); return f'肘朝上最大 {(dot(w, A.up) if hasattr(A, "up") else np.zeros(1)).max():.2f} 上臂扭 {ut.min():.0f}～{ut.max():.0f}（超 {bad[0]} 格）肩轉 {sh.max():.0f}（{bad[1]}）肘向（{bad[2]}）', bad + [round(float(lift_.sum() * 3), 1)]


if __name__ == '__main__':
    gs = name[0] == 'g'
    for job in jobs.split(','):
        job, _, joint = job.partition('@'); key, side, mode = job.rsplit('/', 2); ends = mode[4:]; mode = mode if mode in FREE else mode[:4]; at, n = T['ranges'][key]; rows = raw[at * WIDE:(at + n + 1) * WIDE].reshape(-1, WIDE).copy(); A = Limb(rows / 16000, side, mode, gs); N_ = n + 1; pin = [] if mode != 'move' else ([] if ends in ('>', '-') else [0, 1]) + ([] if ends in ('<', '-') else [n - 1, n])
        if key == 'draw': h = next(v[0] for v in T['hold']['draw'] if v and v[1] == (side if not gs else 'R')); pin = sorted({0, 1, n - 1, n} | ({h - 1, h, h + 1, h + 2} if mode == 'move' else set()))
        on = np.ones(N_, bool)
        if mode == 'hold':
            on = A.off < (.3 if key[:3] == 'up:' or key == 'dash' else .06); r = np.flatnonzero(on)
            if len(r) < 4: print(name, job, '沒握著，略過'); continue
            a, b = r[0], r[-1] + 1
            if a or b < N_ or not on[a:b].all():      # 只解握著的那一整串
                b = a + int(np.argmin(np.append(on[a:], False)));
                if b - a < 4: print(name, job, '握著的格太少'); continue
            A = Limb(rows[a:b] / 16000, side, mode, gs); pin = []
        else: a, b = 0, N_
        if joint:      # 接頭改過（例如跑步姿勢）：這一端的手和武器改成接上那一段的第一列，其餘列漸漸帶過去
            head = joint[0] == '<'; k0 = joint.lstrip('<>'); r0 = raw[T['ranges'][k0][0] * WIDE:][:WIDE][None] / 16000; Z = Limb(r0, side, mode, gs); e_ = 0 if head else -1; m_ = b - a; t_ = np.arange(m_) / (m_ - 1); t_ = 1 - t_ if head else t_; t_ = np.clip(t_ * m_ / (m_ - 1.), 0, 1); w_ = t_ * t_ * (3 - 2 * t_); turn_ = Rotation.from_matrix(A.B[e_].T @ Z.B[0]).as_rotvec(); dp = Z.p[0] - A.p[e_]; A.B = A.B @ Rotation.from_rotvec(turn_ * w_[:, None]).as_matrix(); A.p = A.p + dp * w_[:, None]; ii = [0] if head else [-2, -1]; pin = [i for i in pin if not (head and i == 1)]; A.oldE[ii] = Z.oldE[0]; A.oldH[ii] = Z.oldH[0]; A.B[ii] = Z.B[0]; A.p[ii] = Z.p[0]
        A.up = np.array([np.linalg.inv(frame({'pivot': 'Idle', 'dash': 'MH_A1', 'draw': 'Idle', 'lift': 'Idle', 'sling': 'Idle'}.get(key, re.sub('^..:|alt:', '', key)), 0 if key[:3] != 'up:' else (a + i) / n)[IX['Spine2']])[:3, :3] @ np.array((0, 1, 0)) for i in range(b - a)]) * ((-1, 1, 1) if side == 'R' else (1, 1, 1)); old_ = stats(A, A.col @ A.M[:, 1], A.oldE, A.oldH, A.col); x = solve(A, key, b - a, pin); hand, H, E, w, far, up, fore, p = A.pose(x); hand = curb(fore, hand); new = stats(A, up, E, H, A.col); d, e = wrist(fore, hand); q = [np.swapaxes(A.col, -1, -2) @ up, np.swapaxes(up, -1, -2) @ fore, np.swapaxes(fore, -1, -2) @ hand]; q = [S @ m @ S if side == 'R' else m for m in q]; qs = np.stack([Qof(m) for m in q], 1); o = 0 if side == 'L' else 16; full = rows.copy(); axisnew, axisold = (hand @ A.G)[:, :, 2], A.B[:, :, 2]
        print(name, job, f'{a}-{b - 1}', old_[0], '→', new[0], f'｜腕角 {np.degrees(np.abs(d)).max():.0f}/{np.degrees(np.abs(e)).max():.0f} 劍向改 {np.degrees(np.arccos(np.clip(dot(axisnew, axisold), -1, 1))).max():.0f}° 滾 {np.degrees(np.abs(x[:, 1])).max():.0f}° 握點 {np.linalg.norm(x[:, 4:], axis=1).max() * 100:.1f} 公分', flush=True)
        if sum(new[1]) >= sum(old_[1]) and '--force' not in sys.argv: print('   沒變好，不改'); continue
        for j in range(3):
            for i in range(len(qs)):
                ref = qs[i - 1, j] if i else rows[a, o + 4 + 4 * j:o + 8 + 4 * j]
                if qs[i, j] @ ref < 0: qs[i, j] *= -1
        if LOOP.search(key): qs[-1] = qs[0]
        full[a:b, o + 4:o + 16] = np.rint(qs.reshape(-1, 12) * 16000)
        for i in list(range(b, min(N_, b + 6))) + list(range(max(0, a - 6), a)):      # 沒解的相鄰幾格漸漸接回
            k = (i - b + 1 if i >= b else a - i) / 7; f_ = (1 - k) ** 2 * (1 + 2 * k); e_ = b - 1 if i >= b else a
            for j in range(o + 4, o + 16, 4): dq = Rotation.from_quat(rows[e_, j:j + 4]).inv() * Rotation.from_quat(full[e_, j:j + 4]); v = (Rotation.from_quat(rows[i, j:j + 4]) * Rotation.from_rotvec(dq.as_rotvec() * f_)).as_quat(); full[i, j:j + 4] = np.rint((v if v @ rows[i, j:j + 4] >= 0 else -v) * 16000)
        raw[at * WIDE:(at + N_) * WIDE] = full.ravel()
    if '--dry' not in sys.argv:
        with open('/tmp/rc_tracks.lock', 'w') as lock: fcntl.flock(lock, fcntl.LOCK_EX); blob = raw.astype('<i2').tobytes(); file.write_bytes(blob); s = TRACKS.read_text(); v = hashlib.sha256(blob).hexdigest()[:10]; TRACKS.write_text(s.replace(f'"v":"{T["v"]}"', f'"v":"{v}"')); print(name, T['v'], '→', v)
