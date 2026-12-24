"""雙手劍左臂重擺：劍與右臂一動也不動，只改左手繞劍柄滾多少、肘落在哪裡，讓肘自然往下往外，不再高抬外翻、把前臂折短（製作人 12-24 指出的「手臂詭異彎曲」）。
左前臂根部幾乎不扭，扭轉留給手腕，和主角原生動作一樣（原生 1～99%：上臂自轉 -37～126 度、前臂 -22～17、腕 -111～54，肘尖朝上的分量 95% 在 0.24 以下）。
每一段整段一起解（先格點加動態規劃挑路線，再連續細修），左掌一定在柄上、腕角 ≤19.5 度。
用法：gs_elbow.py 錄影目錄 gsm [段,段…] [--dry]（不寫就全部 up: 段與 dash；原本就自然的段不動）"""
import fcntl, gzip, hashlib, json, sys
from pathlib import Path
import numpy as np
from scipy.optimize import least_squares
HERE = Path(__file__).resolve().parent; TRACKS = HERE.parents[1] / 'animation/weapon_tracks.mjs'; HEADER = 'export const tracks = '; N = lambda b: b.replace('mixamorig', '')
src, name = sys.argv[1:3]; sex = name[2]; T = json.loads(TRACKS.read_text().split(HEADER)[1])[name]; file = HERE.parent / f'{name}.bin'; raw = np.frombuffer(file.read_bytes(), '<i2').astype(float).copy(); WIDE = 41
LOOP = __import__('re').compile(r'Idle$|WALK|RUN|Walking|Strafe'); C = json.load(gzip.open(f'{src}/clips{sex}.json.gz')); names = [N(b) for b in C['bones']]; IX = {b: i for i, b in enumerate(names)}; SAME = lambda c: C['clips'][c].get('same', c)
def frame(clip, u): F = C['clips'][SAME(clip)]['frames']; W = np.array(F[round(u * (len(F) - 1))]).reshape(-1, 4, 4).transpose(0, 2, 1); W[:, :3, :3] /= np.linalg.norm(W[:, :3, :3], axis=1, keepdims=True); return W
W0 = frame('Idle', 0); link = lambda a, b: (np.linalg.inv(W0[IX[a]]) @ W0[IX[b]])[:3, 3]
L = {s: [link('Spine2', s + 'Shoulder'), link(s + 'Shoulder', s + 'Arm'), link(s + 'Arm', s + 'ForeArm'), link(s + 'ForeArm', s + 'Hand')] for s in ('Left', 'Right')}
PALM = np.array([.046, .084, -.017]); HOLD = np.array([-.046, .084, -.159])      # 左掌心；右手座標裡左掌該在的點
def R(q): x, y, z, w = np.moveaxis(q / np.linalg.norm(q, axis=-1, keepdims=True), -1, 0); return np.stack((np.stack((1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)), -1), np.stack((2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)), -1), np.stack((2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)), -1)), -2)
def Qof(m):
    from scipy.spatial.transform import Rotation; return Rotation.from_matrix(m).as_quat()
nz = lambda v: v / np.maximum(1e-9, np.linalg.norm(v, axis=-1, keepdims=True)); dot = lambda a, b: (a * b).sum(-1)
def short(y):
    """把 +Y 最短轉到 y 的旋轉（批次）"""
    y = nz(y); c = y[..., 1]; v = np.stack((y[..., 2], np.zeros_like(c), -y[..., 0]), -1); K = np.zeros(y.shape[:-1] + (3, 3)); K[..., 0, 1] = -v[..., 2]; K[..., 0, 2] = v[..., 1]; K[..., 1, 0] = v[..., 2]; K[..., 1, 2] = -v[..., 0]; K[..., 2, 0] = -v[..., 1]; K[..., 2, 1] = v[..., 0]; return np.eye(3) + K + K @ K / np.maximum(1e-3, 1 + c)[..., None, None]
def spin(a): c, s = np.cos(a), np.sin(a); o = np.zeros_like(c); return np.stack((np.stack((c, o, s), -1), np.stack((o, o + 1, o), -1), np.stack((-s, o, c), -1)), -2)
def twist(P, Q_): r = np.swapaxes(P, -1, -2) @ Q_; z = np.swapaxes(short(r[..., :, 1]), -1, -2) @ r; return np.arctan2(z[..., 0, 2], z[..., 0, 0])
wrap = lambda a: (a + np.pi) % (2 * np.pi) - np.pi; D2 = np.pi / 180
def wrist(fore, hand):
    """尺偏、掌屈（與 weapon_play.mjs 的 wristLimit 相同；繞前臂軸怎麼轉都不變）"""
    h = np.swapaxes(fore, -1, -2) @ hand; th = h[..., :, 2]; y = h[..., :, 1]; d = np.arcsin(np.clip(th[..., 1], -1, 1)); t = nz(np.stack((th[..., 0], 0 * d, th[..., 2]), -1)); ne = np.stack((0 * d, np.cos(d), 0 * d), -1) - t * np.sin(d)[..., None]; p = -np.cross(th, ne); return d, np.arctan2(dot(y, p), dot(y, ne))


class Arm:
    """一段裡每一格左臂的幾何。x＝(肘繞肩腕線的角, 手繞柄的角, 手離開柄軸兩個方向的傾斜)"""
    def __init__(s, rows, body):
        q = rows[:, :32].reshape(-1, 8, 4); M = R(q); r = M[:, 4]; p = L['Right'][0] + 0 * r[:, 0]
        for k in (1, 2, 3): p = p + r @ L['Right'][k]; r = r @ M[:, 4 + k]
        s.sword = r; s.at = p + r @ HOLD; s.col = M[:, 0]; s.S = L['Left'][0] + s.col @ L['Left'][1]; s.a = np.linalg.norm(L['Left'][2]); s.b = np.linalg.norm(L['Left'][3]); s.old = M; s.body = body
        h = s.col @ M[:, 1] @ M[:, 2] @ M[:, 3]; loc = np.swapaxes(r, -1, -2) @ h; s.roll0 = np.arctan2(loc[:, 1, 0], loc[:, 0, 0])
        E = s.S + s.col @ M[:, 1] @ L['Left'][2]; H = E + s.col @ M[:, 1] @ M[:, 2] @ L['Left'][3]; s.psi0 = s.pole(E, H)
    def base(s, H):
        n = nz(H - s.S if H.ndim == 2 else H - s.S[:, None]); down = np.array((.45, -.85, -.35)); u = nz(down - n * dot(down, n)[..., None]); return n, u, np.cross(n, u)
    def pole(s, E, H): n, u, v = s.base(H); e = E - s.S; return np.arctan2(dot(e, v), dot(e, u))
    def pose(s, x):      # x (F,4) 或 (F,K,4)
        many = x.ndim == 3; f = (lambda m: m[:, None]) if many else (lambda m: m); a, b = x[..., 2], x[..., 3]; c, d = np.cos(x[..., 1]), np.sin(x[..., 1]); o = 0 * c
        roll = np.stack((np.stack((c, -d, o), -1), np.stack((d, c, o), -1), np.stack((o, o, o + 1), -1)), -2); tx = np.stack((np.stack((o + 1, o, o), -1), np.stack((o, np.cos(a), -np.sin(a)), -1), np.stack((o, np.sin(a), np.cos(a)), -1)), -2); ty = np.stack((np.stack((np.cos(b), o, np.sin(b)), -1), np.stack((o, o + 1, o), -1), np.stack((-np.sin(b), o, np.cos(b)), -1)), -2)
        hand = f(s.sword) @ roll @ tx @ ty; H = f(s.at) - hand @ PALM; n, u, v = s.base(H); S = f(s.S); l = np.linalg.norm(H - S, axis=-1); far = l - (s.a + s.b) * .998; l = np.clip(l, abs(s.a - s.b) + 1e-3, (s.a + s.b) * .998); k = np.clip((s.a ** 2 + l * l - s.b ** 2) / (2 * s.a * l), -1, 1)
        w = u * np.cos(x[..., 0])[..., None] + v * np.sin(x[..., 0])[..., None]; E = S + (n * k[..., None] + w * np.sqrt(1 - k * k)[..., None]) * s.a; return hand, H, E, w, far
    def bones(s, x):
        """肘、手 → 上臂、前臂的旋轉。上臂的自轉由前臂彎的平面決定：彎曲軸沿用原本這一段的鉸鏈方向"""
        hand, H, E, w, far = s.pose(x); many = x.ndim == 3; col = s.col[:, None] if many else s.col
        # 主角的前臂在上臂座標裡往哪邊彎（鉸鏈）：綁定姿勢量出來，左臂肘彎時前臂往上臂的 BEND 方向倒
        uy = nz(E - (s.S[:, None] if many else s.S)); fy = nz(H - E); z = nz(fy - uy * dot(fy, uy)[..., None]); x_ = np.cross(uy, z); B = np.stack((x_, uy, z), -1); up = B @ BEND.T; fore0 = up @ short((np.swapaxes(up, -1, -2) @ fy[..., None])[..., 0]); return hand, H, E, w, far, col, up, fore0
    def parts(s, x):
        hand, H, E, w, far, col, up, fore = s.bones(x); d, e = wrist(fore, hand); tw = twist(fore, hand); ut = twist(col, up); return d, e, tw, ut, E, H, w, far, up, fore, hand
    def cost(s, x):
        """每格的扣分（平方和開根號前的各項）"""
        d, e, tw, ut, E, H, w, far, *_ = s.parts(x); lim = 18.3 * D2; over = lambda v, lo, hi: np.maximum(0, v - hi) - np.maximum(0, lo - v); U = s.up[:, None] if x.ndim == 3 else s.up; hi = dot(w, U); G = [over(d, -lim, lim) * 45, over(e, -lim, lim) * 45, over(tw, -85 * D2, 45 * D2) * 1.6, over(ut, -25 * D2, 95 * D2) * 2, np.maximum(0, hi + .05) * 2.2, np.maximum(0, far) * 60, np.maximum(0, np.linalg.norm(nz(H - E) + nz(E - (s.S[:, None] if x.ndim == 3 else s.S)), axis=-1) * -1 + 2 * np.cos(71 * D2)) * 60, x[..., 2] * .4, x[..., 3] * .4, np.maximum(0, np.hypot(x[..., 2], x[..., 3]) - 30 * D2) * 8]
        for (m, n, r) in s.caps:
            if x.ndim == 3: m, n = m[:, None], n[:, None]
            for p, q in ((E, .055), (E * .5 + H * .5, .05), (E * .25 + H * .75, .045)): v = n - m; t = np.clip(dot(p - m, v) / dot(v, v), 0, 1)[..., None]; G.append(np.maximum(0, r + q - np.linalg.norm(p - m - v * t, axis=-1)) * 14)
        return np.stack(G, -1)


def hinge():
    """從原生動作量：上臂座標裡，前臂往哪個方向彎"""
    out = []
    for c in ('Idle', 'MH_RUN', 'MH_WALK', 'MH_A1', 'MH_A2', 'MH_A3'):
        for u in np.linspace(0, 1, 9): W = frame(c, u); U = W[IX['LeftArm']][:3, :3]; y = U.T @ (W[IX['LeftHand']][:3, 3] - W[IX['LeftForeArm']][:3, 3]); v = np.array((y[0], 0, y[2])); np.linalg.norm(v) > .06 and out.append(v / np.linalg.norm(v))
    v = nz(np.mean(out, 0)); return v, len(out)


def solve(key, rows):
    n = len(rows); clip = {'pivot': 'Idle', 'lift': 'Idle', 'dash': 'MH_A1', 'draw': 'Idle'}.get(key, key[3:]); A = Arm(rows, None); F = [frame(clip, i / max(1, n - 1) * (.42 if key == 'dash' else 1 if key[:3] == 'up:' else 0)) for i in range(n)]
    I = [np.linalg.inv(W[IX['Spine2']]) for W in F]; P = lambda b, k=0: np.array([(i @ W[IX[b]] @ np.array((0, k, 0, 1)))[:3] for i, W in zip(I, F)]); A.up = np.array([i[:3, :3] @ np.array((0, 1, 0)) for i in I]); A.caps = [(P('Hips'), P('Spine1'), .11), (P('Spine1'), P('Neck'), .105), (P('Head', .1), P('Head', .26), .2)]
    ps, rs = np.meshgrid(np.linspace(-np.pi, np.pi, 30, endpoint=False), np.linspace(-np.pi, np.pi, 30, endpoint=False), indexing='ij'); grid = np.stack((ps.ravel(), rs.ravel(), 0 * ps.ravel(), 0 * ps.ravel()), -1); X = np.broadcast_to(grid, (n,) + grid.shape); c = (A.cost(X) ** 2).sum(-1); gap = wrap(grid[:, None, :2] - grid[None, :, :2]); move = 1.2 * (gap ** 2).sum(-1); E = c[0]; back = []
    for i in range(1, n): t = E[:, None] + move; back.append(t.argmin(0)); E = t.min(0) + c[i]
    k = int(E.argmin()); path = [k]
    for b in back[::-1]: k = b[k]; path.append(k)
    x = grid[path[::-1]].copy(); x[:, :2] = np.unwrap(x[:, :2], axis=0)
    from scipy.sparse import lil_matrix
    ring = 1. if LOOP.search(key) else 0.; turnx = np.round((x[-1, :2] - x[0, :2]) / (2 * np.pi)) * 2 * np.pi      # 循環動作頭尾要一樣
    def res(v): v = v.reshape(n, 4); return np.concatenate((A.cost(v).ravel(), (np.diff(v, axis=0) * 1.2).ravel(), (np.diff(v, 2, axis=0) * 5).ravel(), ring * 40 * (v[-1] - v[0] - np.append(turnx, (0, 0)))))
    g = A.cost(x).shape[1]; J = lil_matrix((n * g + (n - 1) * 4 + max(0, n - 2) * 4 + 4, n * 4), dtype=int)
    for i in range(n): J[i * g:(i + 1) * g, i * 4:(i + 1) * 4] = 1
    for i in range(n - 1):
        for j in range(4): J[n * g + i * 4 + j, [i * 4 + j, (i + 1) * 4 + j]] = 1
    for i in range(n - 2):
        for j in range(4): J[n * g + (n - 1) * 4 + i * 4 + j, [i * 4 + j, (i + 1) * 4 + j, (i + 2) * 4 + j]] = 1
    J[-4:, :4] = 1; J[-4:, -4:] = 1
    s = least_squares(res, x.ravel(), jac_sparsity=J, method='trf', max_nfev=120); return A, s.x.reshape(n, 4)


def split(col, up, fore, hand, low=-85 * D2, high=45 * D2):
    """前臂不扭，扭轉留給手腕；手腕超出範圍的部分才還給前臂"""
    t = twist(fore, hand); extra = np.maximum(0, t - high) - np.maximum(0, low - t); return fore @ spin(extra)


if __name__ == '__main__':
    BEND3, cnt = hinge(); x_ = np.cross((0, 1, 0), BEND3); BEND = np.stack((x_, (0, 1, 0), BEND3), -1); print(name, '鉸鏈方向', BEND3.round(2), cnt)
    keys = sys.argv[3].split(',') if len(sys.argv) > 3 and sys.argv[3][0] != '-' else [k for k in T['ranges'] if k[:3] == 'up:'] + ['dash']
    for key in keys:
        at, n = T['ranges'][key]; rows = raw[at * WIDE:(at + n + 1) * WIDE].reshape(-1, WIDE); full = rows.copy(); A = Arm(rows / 16000, None); M = A.old; h = A.col @ M[:, 1] @ M[:, 2] @ M[:, 3]; H = A.S + A.col @ M[:, 1] @ L['Left'][2] + A.col @ M[:, 1] @ M[:, 2] @ L['Left'][3]; on = np.linalg.norm(H + h @ PALM - A.at, axis=-1) < (.09 if key[:3] == 'up:' or key == 'dash' else .012)
        if on.sum() < 3: print(name, key, '左手沒握，略過'); continue
        runs = np.flatnonzero(on); a, b = runs[0], runs[-1] + 1
        if not on[a:b].all(): print(name, key, '握柄不連續', on.astype(int)); b = a + int(np.argmin(np.append(on[a:], False)))
        A, x = solve(key, rows[a:b] / 16000); d, e, tw, ut, E, H, w, far, up, fore, hand = A.parts(x); fore = split(A.col, up, fore, hand); old = A.old; o_fore = A.col @ old[:, 1] @ old[:, 2]; oE = A.S + A.col @ old[:, 1] @ L['Left'][2]; oH = oE + o_fore @ L['Left'][3]; n_, u_, v_ = A.base(oH); ow = nz(oE - A.S - n_ * dot(oE - A.S, n_)[:, None])
        loc = [np.swapaxes(A.col, -1, -2) @ up, np.swapaxes(up, -1, -2) @ fore, np.swapaxes(fore, -1, -2) @ hand]; qs = np.stack([Qof(m) for m in loc], 1)
        for j in range(3):
            for i in range(len(qs)):
                ref = qs[i - 1, j] if i else rows[a, 4 + 4 * j:8 + 4 * j]
                if qs[i, j] @ ref < 0: qs[i, j] *= -1
        turn = lambda m: np.degrees(np.arccos(np.clip((np.trace(np.swapaxes(m[1:], -1, -2) @ m[:-1], axis1=1, axis2=2) - 1) / 2, -1, 1))).max() if len(m) > 1 else 0
        print(name, key, f'{a}-{b - 1}/{n}｜肘尖朝上 {dot(ow, A.up).max():.2f} → {dot(w, A.up).max():.2f}｜上臂自轉 {np.degrees(np.abs(twist(A.col, A.col @ old[:, 1]))).max():.0f} → {np.degrees(np.abs(ut)).max():.0f}｜腕自轉 {np.degrees(tw).min():.0f}～{np.degrees(tw).max():.0f}｜腕角 {np.degrees(np.abs(d)).max():.0f}/{np.degrees(np.abs(e)).max():.0f}｜離柄軸 {np.degrees(np.abs(x[:, 2:])).max():.0f}｜搆不到 {max(0, far.max()) * 1000:.0f} 毫米｜上臂單格 {turn(up):.0f}°', flush=True)
        ill = lambda up_, tw_: 100 * np.maximum(0, up_ - .1).mean() + .5 * np.maximum(0, np.degrees(np.abs(tw_)) - 100).mean(); was, now = ill(dot(ow, A.up), twist(A.col, A.col @ old[:, 1])), ill(dot(w, A.up), ut); print(f'   整段平均不自然度 {was:.1f} → {now:.1f}', flush=True)
        if was < now + 2 and '--force' not in sys.argv: print('   原本就好，不改', flush=True); continue
        if LOOP.search(key): qs[-1] = qs[0]
        full[a:b, 4:16] = np.rint(qs.reshape(-1, 12) * 16000)
        for i in list(range(b, min(n + 1, b + 6))) + list(range(max(0, a - 6), a)):      # 左手離開柄的頭幾格漸漸回到原本
            k = (i - b + 1 if i >= b else a - i) / 7; src_ = full[b - 1] if i >= b else full[a]; base = rows[b - 1] if i >= b else rows[a]
            for j in (4, 8, 12): dq = Qof(R(base[j:j + 4]).T @ R(src_[j:j + 4])); dq *= np.sign(dq[3]) or 1; ang = 2 * np.arccos(np.clip(dq[3], -1, 1)); ax = nz(dq[:3]); f = (1 - k) ** 2 * (1 + 2 * k); r_ = R(rows[i, j:j + 4]) @ R(np.append(ax * np.sin(ang * f / 2), np.cos(ang * f / 2))); v = Qof(r_); full[i, j:j + 4] = np.rint((v if v @ rows[i, j:j + 4] >= 0 else -v) * 16000)
        raw[at * WIDE:(at + n + 1) * WIDE] = full.ravel()
    if '--dry' not in sys.argv:
        with open('/tmp/rc_tracks.lock', 'w') as lock: fcntl.flock(lock, fcntl.LOCK_EX); blob = raw.astype('<i2').tobytes(); file.write_bytes(blob); s = TRACKS.read_text(); v = hashlib.sha256(blob).hexdigest()[:10]; TRACKS.write_text(s.replace(f'"v":"{T["v"]}"', f'"v":"{v}"')); print(name, T['v'], '→', v)
