"""手臂姿勢整段重調：手肘轉了還是不自然的段落用。先動肩帶，再動手的位置與掌位（武器跟著手走），命中前後幾列的武器尖端位置與方向鎖住。
條件：原生 Meshy 片段量出的手臂自然範圍（elbow.py 同一套）、握武器的手腕 23 度、武器不進身體（用實錄身體量的膠囊）、每列轉角不變快。
用法：armfit.py 原生資料目錄 實錄目錄 stm up:MH_A1 --hit=8-10 --tag=第1刀 [--hand=R] [--free=1 命中列以外允許偏離的倍率] [--dry]"""
import hashlib, json, sys
from pathlib import Path
import numpy as np
from scipy.interpolate import CubicSpline
from scipy.optimize import minimize
from scipy.spatial.transform import Rotation as R
from elbow import Side, PALM, TR, HERE, nz, dot, ang, twist, over, basis, D, Y
O = lambda k, d=None: next((a.split('=', 1)[1] for a in sys.argv if a.startswith(f'--{k}=')), d)
CAP = [('LeftUpLeg', 'LeftLeg', .098), ('LeftLeg', 'LeftFoot', .09), ('RightUpLeg', 'RightLeg', .098), ('RightLeg', 'RightFoot', .09), ('Hips', 'Spine1', .125), ('Spine1', 'Neck', .13), ('Head', 'top', .235), ('RightArm', 'RightForeArm', .05), ('RightForeArm', 'RightHand', .05)]
SHAPE = {'st': [(z, .026) for z in np.linspace(-.55, .5, 15)] + [(.6, .09), (.7, .1), (.77, .08)], 'sh': [(z, .03) for z in np.linspace(.1, .74, 9)] + [(-.15, .045)], 'bo': [(z, .035) for z in (-.56, -.5, -.42, -.32, -.22, .22, .32, .42, .5, .56)]}
def main():
    folder, rec, name, key = sys.argv[1:5]; sex = name[2]; hand = O('hand', 'R'); k = 1 if hand == 'L' else -1; o = 0 if k > 0 else 16; nat = json.loads(Path(folder, f'native_{sex}.json').read_text()); nat['range'] = {n: {a: (v if v is not None else (-1e9 if a == 'low' else 1e9)) for a, v in r.items()} for n, r in nat['range'].items()}
    text = TR.read_text(); at = text.index(f'"{name}":'); t = json.JSONDecoder().raw_decode(text[at + len(name) + 3:].lstrip())[0]; w = 34 + 7 * len(t['gear']); F = HERE.parent / f'{name}.bin'; raw = np.fromfile(F, '<i2'); a, n = t['ranges'][key]; rows = raw[a * w:(a + n + 1) * w].reshape(-1, w); N = n + 1; bones = json.loads((HERE / 'bones.json').read_text())
    S = Side(sex, k, bones[sex + ('L' if k > 0 else '')], {b: R.from_quat(bones['rest_' + sex + hand][b]) for b in ('Arm', 'ForeArm', 'Hand')}, nat); q = rows[:, o:o + 16].reshape(-1, 4, 4) / 16000.; q /= np.linalg.norm(q, axis=-1, keepdims=True); second = '--second' in sys.argv; g = 0 if second else t['hand'].index(hand); wp, wq = rows[:, 34 + 7 * g:37 + 7 * g] / 16000., R.from_quat(rows[:, 37 + 7 * g:41 + 7 * g] / 16000.); ax_ = np.array([0, 1., 0]) if name[:2] == 'bo' else np.array([0, 0, 1.])
    c0, S0, E0, W0, H0, _ = S.fk(q)
    if second:      # 杖的副手（左手）：杖由右手決定、完全不動；左手只能沿杖滑、繞杖轉，再配手肘與肩帶
        SR = Side(sex, -1, bones[sex], {b: R.from_quat(bones['rest_' + sex + 'R'][b]) for b in ('Arm', 'ForeArm', 'Hand')}, nat); qr = rows[:, 16:32].reshape(-1, 4, 4) / 16000.; _, _, _, WR, HR, _ = SR.fk(qr / np.linalg.norm(qr, axis=-1, keepdims=True)); so, sq = WR + HR.apply(wp), HR * wq; aim = sq.apply([0, 0, 1.]); th = H0.apply([0, 0, 1.]); cr = np.cross(th, aim); H0 = R.from_rotvec(nz(cr) * np.radians(ang(th, aim))[:, None]) * H0
        mine = dot(WR + HR.apply(PALM * [-1, 1, 1]) - so, aim); tlo, thi = mine + .105, np.maximum(mine + .11, .185); tt0 = np.clip(dot(W0 + H0.apply(PALM) - so, aim), tlo, thi); W0 = so + aim * tt0[:, None] - H0.apply(PALM); wp, wq = H0.inv().apply(so - W0), H0.inv() * sq
    G0 = W0 + H0.apply(PALM * [k, 1, 1]); wdir = (H0 * wq).apply(ax_); Wo = W0 + H0.apply(wp); slide = dot(G0 - Wo, wdir); lo, hi = map(int, O('hit', '-1--1').split('-')) if O('hit') else (-1, -1); l1, l2 = np.linalg.norm(S.L[2]), np.linalg.norm(S.L[3])
    # 實錄身體（同一招）：換到胸口座標的膠囊
    J = json.load(open(f'{rec}/{name}.tour.json')); Z = np.load(f'{rec}/{name}.npz'); nm = [b.replace('mixamorig', '') for b in J['bones']]; gl = len(J['gear']) * 16; draw = key == 'draw'; I = [i for i, x in enumerate(J['tags']) if x[0] == O('tag', '') and ('up:' + x[1] == key or draw and 0 < Z['rest'][i, gl + 17] < 1)]; u = Z['rest'][I, gl + 17] if draw else Z['rest'][I, gl + 18] / Z['rest'][I, gl + 19]; first = (t['hold'][key][g] or [0])[0]; body_on = np.arange(N) > first if draw else np.ones(N, bool); caps = []
    for r in range(N):
        i = I[int(np.argmin(abs(u - r / n)))]; M = np.zeros((len(nm), 4, 4)); M[:, :3, :3] = (Z['q'][i] * Z['k']).transpose(0, 2, 1); M[:, :3, 3] = Z['t'][i]; M[:, 3, 3] = 1; C = np.linalg.inv(M[nm.index('Spine2')]); P = lambda b: (C @ M[nm.index(b)])[:3, 3]; h = C @ M[nm.index('Head')]; caps.append([[h[:3, 3] + h[:3, :3] @ [0, .13, .02], h[:3, 3] + h[:3, :3] @ [0, .3, .02]] if y == 'top' else [P(x), P(y)] for x, y, _ in CAP])
    caps = np.array(caps); rad = np.array([c[2] for c in CAP]); pts = np.array(SHAPE[name[:2]]) if SHAPE[name[:2]] else np.zeros((0, 2))
    BK = [None]
    def deep(o_, d):      # 武器取樣點插進膠囊多深（公尺），每列加總
        if not len(pts): return np.zeros(N)
        X = o_[:, None] + d[:, None] * pts[None, :, :1] + (BK[0][:, None] * -.19 * np.clip((abs(pts[None, :, :1]) - .2) / .35, 0, 1) if BK[0] is not None else 0); A, B = caps[:, :, 0], caps[:, :, 1] - caps[:, :, 0]; v = X[:, :, None] - A[:, None]; s = np.clip((v * B[:, None]).sum(-1) / np.maximum(1e-9, (B * B).sum(-1))[:, None], 0, 1); return np.maximum(0, rad + pts[None, :, 1, None] + .004 - np.linalg.norm(v - B[:, None] * s[..., None], axis=-1)).sum((1, 2)) * body_on
    bow = name[:2] == 'bo'; back0 = (H0 * wq).apply([0, 0, 1.]); BK[0] = back0 if bow else None; base = deep(Wo, wdir) * (0 if draw else 1); bag = None
    if bow: z = rows[:, 34 + 7:41 + 7] / 16000.; ba = R.from_quat(z[:, 3:]).apply(Y); bag = (z[:, :3] - .28 * ba, .56 * ba)
    seg = lambda p, r: np.maximum(0, .068 + r - np.linalg.norm(p - bag[0] - bag[1] * np.clip(dot(p - bag[0], bag[1]) / dot(bag[1], bag[1]), 0, 1)[:, None], axis=1))
    keys = np.unique(np.r_[0, np.round(np.linspace(0, n, int(O('keys', 6)))).astype(int), [x for x in (lo, hi) if x >= 0], *([first] if draw else []), n]); still = '--still' in sys.argv; keys = np.array([0]) if still else keys; K = len(keys); V = 12; free = float(O('free', 1)); UN = np.r_[[np.radians(14)] * 3, [.07] * 3, [np.radians(18)] * 3, np.radians(35), np.radians(35), .035 if name[:2] == 'st' else 1e-9]
    if second: UN[3:9] = 1e-9
    hit = np.array([lo <= r <= hi for r in range(N)]); near = np.array([max(0, 1 - min(abs(r - lo), abs(r - hi)) / 3.) if lo >= 0 and not lo <= r <= hi else 0 for r in range(N)]); rate0 = ang(wdir[1:], wdir[:-1])
    def make(x):
        v = np.repeat(x.reshape(1, V) * UN, N, 0) if still else CubicSpline(keys, x.reshape(K, V) * UN, bc_type='natural')(np.arange(N)); c = c0 * R.from_rotvec(v[:, :3]); dr = R.from_rotvec(v[:, 6:9]); d = dr.apply(wdir); H = R.from_rotvec(d * v[:, 9:10]) * dr * H0; grip = G0 + v[:, 3:6] + (d * v[:, 11:12] if second else 0); wr = grip - H.apply(PALM * [k, 1, 1]); sh = np.repeat(S.L[0][None], N, 0) + c.apply(S.L[1]); dist = np.linalg.norm(wr - sh, axis=1); miss = np.maximum(0, dist - .995 * (l1 + l2)); wr = sh + (wr - sh) * np.minimum(1, .995 * (l1 + l2) / dist)[:, None]
        n0 = nz(wr - sh); e0 = E0 - S0; e0 = nz(e0 - n0 * dot(e0, n0)[:, None]); f = np.linalg.norm(wr - sh, axis=1); xx = (l1 * l1 + f * f - l2 * l2) / (2 * f); E = sh + n0 * xx[:, None] + e0 * np.sqrt(np.maximum(1e-9, l1 * l1 - xx * xx))[:, None]
        return pose(c, sh, E, wr, H, v[:, 10]), d, grip - d * (slide + v[:, 11])[:, None], miss, v
    up0 = c0 * R.from_quat(q[:, 1])
    def pose(c, sh, E, wr, H, phi):
        ax = nz(wr - sh); C = sh + ax * dot(E - sh, ax)[:, None]; E2 = C + R.from_rotvec(ax * phi[:, None]).apply(E - C); u_ = nz(E2 - sh); f = nz(wr - E2); b = ang(u_, f); old = up0.apply(S.h[0]); ww = np.clip((b - 4) / 12, 0, 1)[:, None]; nn = nz(nz(np.cross(u_, f)) * ww + nz(old) * (1 - ww)); A = basis(u_, nn, S.h[0]); cr = np.cross(nn, u_); br = np.radians(b); t0 = nz(cr * np.cos(br)[:, None] - u_ * np.sin(br)[:, None]); med = nn * k
        th = H.apply([0, 0, 1.]); y2 = H.apply(Y); d = np.arcsin(np.clip(dot(th, f), -1, 1)); tt = nz(th - f * np.sin(d)[:, None]); p = np.arctan2(dot(tt, med), dot(tt, t0)); y = f * np.cos(d)[:, None] - tt * np.sin(d)[:, None]; palm = -k * np.cross(th, y); e = np.arctan2(dot(y2, palm), dot(y2, y)); tau = .5 * (p + np.radians(27)); Fo = basis(f, np.cross(f, t0 * np.cos(tau)[:, None] + med * np.sin(tau)[:, None]), S.h[1])
        qa, qf, qh = c.inv() * A, A.inv() * Fo, Fo.inv() * H; return dict(E=E2, S=sh, W=wr, b=b, d=D(d), e=D(e), p=D(p), qa=qa, qf=qf, qh=qh, A=A, H=H, c=c, miss=np.zeros(N))
    held = np.zeros(N, bool) if draw else np.ones(N, bool); pin = np.array([r in (0, n, first) if draw else False for r in range(N)])
    def cost(x, say=False):
        m, d, org, miss, v = make(x); BK[0] = R.from_rotvec(v[:, 6:9]).apply(back0) if bow else None; c, info = S.cost(m, False, held); tip = float(O('tip', .75)); dp = np.linalg.norm(org + d * tip - Wo - wdir * tip, axis=1); da = ang(d, wdir); dg = deep(org, d); rt = ang(d[1:], d[:-1]); el = D((m['A'][:-1].inv() * m['A'][1:]).magnitude()); er = np.maximum(0, D((m['H'][:-1].inv() * m['H'][1:]).magnitude()) - 28)
        parts = dict(自然=c.sum(), 命中=(hit * (dp * 3000 + da * 4)).sum(), 貼近=(near * (dp * 60 + da * .3)).sum() + (dp * 5 + da * .06).sum() / free, 身體=3500 * np.maximum(0, dg - base * .5).sum(), 快=.6 * np.maximum(0, rt - rate0 * 1.15 - 1).sum() + .04 * (el ** 2).sum() / 10 + er.sum(), 搆=4000 * miss.sum(), 量=.6 * (x.reshape(K, V)[:, :3] ** 2).sum() + .25 * (x ** 2).sum() + .5 * (np.diff(x.reshape(K, V), axis=0) ** 2).sum())
        es = np.linalg.norm(np.diff(m['E'] - m['S'], axis=0), axis=1) / (l1 + l2); parts['肘速'] = 900 * np.maximum(0, es - float(O('es', .13))).sum()
        if second: tt = tt0 + v[:, 11]; parts['握點'] = 4000 * over(tt, tlo, thi).sum() + 25 * np.maximum(0, abs(np.diff(tt)) - .012).sum() * 100
        if draw: parts['釘住'] = 4000 * (np.linalg.norm(v[:, 3:6], axis=1) * pin).sum() + 60 * D((np.linalg.norm(v[:, 6:9], axis=1) + abs(v[:, 9]) + np.linalg.norm(v[:, :3], axis=1)) * pin).sum() + 60 * D(abs(v[:, 10]) * pin * (np.arange(N) != first)).sum()
        if bow and hand == 'L': parts['箭袋'] = 3500 * sum(seg(p, r) for p, r in ((m['E'], .055), (m['E'] * .5 + m['W'] * .5, .045), (m['W'], .045), (m['W'] + m['H'].apply([0, .09, 0]), .045), (m['E'] * .6 + m['S'] * .4, .05))).sum()
        if bow: parts['弓面'] = .5 * D(abs(v[:, 9])).sum()
        if say: return parts, info, m, dp, da, dg, v
        return sum(parts.values())
    x = np.zeros(K * V); print('開始', round(cost(x), 1)); rng = np.random.default_rng(0); best = (cost(x), x)
    for trial in range(int(O('tries', 4))):
        x0 = best[1] + (rng.normal(0, .5, x.size) if trial else 0); r = minimize(cost, x0, method='L-BFGS-B', bounds=[(-2.2, 2.2)] * x.size, options=dict(maxiter=60, maxfun=9000)); print('  第', trial, round(r.fun, 1), flush=True)
        if r.fun < best[0]: best = (r.fun, r.x)
    parts, info, m, dp, da, dg, v = cost(best[1], True); gr = S.rng; print({a_: round(float(b_), 1) for a_, b_ in parts.items()}); bad = (info['off'] > S.lim) | (over(info['tw'], gr['上臂扭']['low'], gr['上臂扭']['high']) > 0) | (info['sh'] > gr['肩轉']['high'])
    print(f"{name} {key} 超出 {bad.sum()}/{N} 列；肘向差最多 {info['off'].max():.0f} 上臂扭 {info['tw'].min():.0f}～{info['tw'].max():.0f} 肩轉 {info['sh'].max():.0f} 腕 {m['d'].min():.0f}～{m['d'].max():.0f}／{m['e'].min():.0f}～{m['e'].max():.0f}；肩帶轉 {D(np.linalg.norm(v[:, :3], axis=1)).max():.0f} 度 握點滑 {v[:, 11].min() * 100:.1f}～{v[:, 11].max() * 100:.1f} 公分 腕總角最多 {D(np.arccos(np.cos(np.radians(m['d'])) * np.cos(np.radians(m['e'])))).max():.0f} 手移 {np.linalg.norm(v[:, 3:6], axis=1).max() * 100:.1f} 公分；命中列尖端差 {dp[hit].max() * 100 if hit.any() else 0:.2f} 公分 {da[hit].max() if hit.any() else 0:.1f} 度，全段最多 {dp.max() * 100:.0f} 公分；進身體 {base.sum() * 100:.1f}→{dg.sum() * 100:.1f}")
    if '--dry' in sys.argv: return
    Q = np.stack((m['c'].as_quat(), m['qa'].as_quat(), m['qf'].as_quat(), m['qh'].as_quat()), 1); Q *= np.where((Q * q).sum(-1, keepdims=True) < 0, -1, 1); rows[:, o:o + 16] = np.round(Q.reshape(N, 16) * 16000)
    if second: raw.tofile(F); TR.write_text(text[:at] + text[at:].replace(t['v'], hashlib.sha256(raw.tobytes()).hexdigest()[:10], 1)); return
    # 掌位：手繞武器轉了，武器自己不跟著轉（模型朝向不變）
    d = m['H'].inv().apply(nz(R.from_rotvec(v[:, 6:9]).apply(wdir))); qn = m['H'].inv() * R.from_rotvec(v[:, 6:9]) * H0 * wq; pn = PALM * [k, 1, 1] - d * (slide + v[:, 11])[:, None]; X = qn.as_quat(); X *= np.where((X * wq.as_quat()).sum(-1, keepdims=True) < 0, -1, 1); rows[:, 34 + 7 * g:37 + 7 * g] = np.round(pn * 16000); rows[:, 37 + 7 * g:41 + 7 * g] = np.round(X * 16000)
    raw.tofile(F); TR.write_text(text[:at] + text[at:].replace(t['v'], hashlib.sha256(raw.tobytes()).hexdigest()[:10], 1))
if __name__ == '__main__': main()
