"""弓「拉弓放箭」：以 Meshy 原生弓片段的手臂為底，整段重做。左臂＝瞄準走路；右臂＝瞄準走路（滿弓）→ 取箭放箭_1（越肩取箭）。
放箭的列、箭的方向（正前方）不變；上身前傾另由腰腿軌抬起。每列的胸口、頭、腿取自實錄。
用法：bowshot.py 原生參考目錄 重播前綴 bom up:MH_A1 起格-迄格 --hit=8 [--lift] [--dry]。--lift：先改腰腿軌（改完要重播一次再解手臂）"""
import hashlib, json, sys
from pathlib import Path
import numpy as np
from scipy.interpolate import CubicSpline
from scipy.optimize import least_squares
from scipy.spatial.transform import Rotation as R, Slerp
from elbow import Side, PALM, TR, HERE, nz, dot, ang, twist, over, D, Y
O = lambda k, d=None: next((a.split('=', 1)[1] for a in sys.argv if a.startswith(f'--{k}=')), d)
HOOK = np.array([-.046, .092, .004]); LIFT, SIDE_X = .076, .038; PARTS = ('Shoulder', 'Arm', 'ForeArm', 'Hand'); BW = 3 + 4 * 12
def wrap(v): return (v + 540) % 360 - 180
def main():
    ref, pre, name, key, win = sys.argv[1:6]; sex = name[2]; f0, f1 = map(int, win.split('-')); text = TR.read_text(); at = text.index(f'"{name}":'); t = json.JSONDecoder().raw_decode(text[at + 6:].lstrip())[0]; F = HERE.parent / f'{name}.bin'; raw = np.fromfile(F, '<i2'); a, n = t['ranges'][key]; N = n + 1; rows = raw[a * 55:(a + N) * 55].reshape(N, 55); hit = int(O('hit', 8))
    def save(): raw.tofile(F); TR.write_text(text[:at] + text[at:].replace(t['v'], hashlib.sha256(raw.tobytes()).hexdigest()[:10], 1))
    I = json.load(open(pre + '.json')); X = np.fromfile(pre + '.bin', 'f4').reshape(-1, I['per']); nm = I['names']; J = [i for i, z in enumerate(I['tags']) if z[0][0] != '~' and f0 <= int(z[0].split(':')[0]) <= f1 and 'up:' + z[1] == key]; u = np.array([I['tags'][i][2] for i in J]); pick = [J[int(np.argmin(abs(u - r / n)))] for r in range(N)]
    def mats(b): m = X[pick, nm.index(b) * 16:nm.index(b) * 16 + 16].reshape(-1, 4, 4).transpose(0, 2, 1).astype(float); m[:, :3, :3] /= np.linalg.norm(m[:, :3, :3], axis=1, keepdims=True); return m
    C = mats('Spine2'); CR = R.from_matrix(C[:, :3, :3])
    if '--lift' in sys.argv:      # 上身抬起：胸口俯仰拉到 want，脊椎兩節平分，脖子與頭反向補回
        size = max(x + y + 1 for x, y in t['ranges'].values()) * 55; b0, bn = t['body'][key]; T = raw[size + b0 * BW:size + (b0 + bn + 1) * BW].reshape(-1, BW); z = CR.apply([0, 0, 1.]); el = D(np.arcsin(z[:, 1])); s = np.clip(np.arange(N) / 5., 0, 1) * np.clip((n - np.arange(N)) / 4., 0, 1); s = s * s * (3 - 2 * s); add = np.maximum(0, float(O('want', -12)) - el) * s; ax = nz(np.cross(z, [0, 1., 0])); add = np.convolve(np.pad(add, 1, 'edge'), [.25, .5, .25], 'valid')
        hz = R.from_matrix(mats('Head')[:, :3, :3]).apply([0, 0, 1.]); he = D(np.arcsin(hz[:, 1])); look = np.clip(float(O('look', -4)) - (he + add), -18, 26) * s; look = np.convolve(np.pad(look, 1, 'edge'), [.25, .5, .25], 'valid'); hx = nz(np.cross(hz, [0, 1., 0])); print(name, '頭仰角', np.round(he).astype(int).tolist(), '→', np.round(he + add + look).astype(int).tolist())
        for bone, f in (('Spine', .5), ('Spine1', .5), ('Neck', .5), ('Head', .5)):
            j = ('Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head').index(bone); W = R.from_matrix(mats(bone)[:, :3, :3]); q = R.from_quat(T[:, 3 + 4 * j:7 + 4 * j] / 16000.) * (W.inv() * R.from_rotvec((ax * add[:, None] if 'Spine' in bone else hx * look[:, None]) * f * np.pi / 180) * W); q = q.as_quat(); q *= np.sign(q[:, 3:]); T[:, 3 + 4 * j:7 + 4 * j] = np.round(q * 16000)
        print(name, '上身抬起', np.round(add).astype(int).tolist()); save(); return
    # 原生參考：揮劍＋弓片段合在一起的範圍；手臂底姿
    B = json.load(open(f'{ref}/bow_{sex}.json')); nat = json.load(open(f'{ref}/native_{sex}.json')); BO = ('H_Draw_and_Shoot_from_Back_1', 'H_Draw_and_Shoot_from_Back_2', 'H_Walk_Forward_with_Bow_Aimed'); bones = json.load(open(HERE / 'bones.json')); AIM = B[BO[2]]['rows'][0]; REACH = B[BO[0]]['rows']; sides = []
    for k, h, o in ((1, 'L', 0), (-1, 'R', 16)):
        g = {}
        for q, r in nat['range'].items():
            v = np.concatenate([B[c]['q']['Left' if k > 0 else 'Right'][q] for c in BO]) if q != '肘速' else np.zeros(1); lo, hi = np.percentile(v, [1, 99]); g[q] = dict(low=min(lo, r['low']) if r['low'] is not None else -1e9, high=max(hi, r['high']) if r['high'] is not None else 1e9)
        sides.append(Side(sex, k, bones[sex + ('L' if k > 0 else '')], {b: R.from_quat(bones['rest_' + sex + h][b]) for b in PARTS[1:]}, dict(range=g, elbow=nat['elbow'], list=nat['list'] + [x for c in BO for x in B[c]['L' if k > 0 else 'R']])))
    q4 = lambda r, o: R.from_quat(np.array(r, float)[o:o + 16].reshape(4, 4)); old = rows[:, :32] / 16000.; ready = t['ranges']['up:Sword_Idle'][0]; idle = raw[ready * 55:ready * 55 + 32] / 16000.
    def track(o, ks): kr = [x for x, _ in ks]; return [Slerp(kr, R.concatenate([q4(p, o)[j] for _, p in ks]))(np.arange(N)) for j in range(4)]
    still = key.endswith('Sword_Idle'); gi = min(int(O('grab', 18)), n)
    base = None if still else [track(0, [(0, idle), (hit - 4, AIM), (hit + 5, AIM), (n, idle)]), track(16, [(0, old[0]), (hit - 4, AIM), (hit, AIM), (hit + 4, REACH[22]), (gi - 1, REACH[60]), (gi, REACH[66]), (n, REACH[80])])]
    # 待機：搭著箭的低姿準備，底是取箭放箭_1 的第 2.7～3.6 秒；整段同一個姿勢，呼吸由身體帶
    if still: gf = int(O('pose', 180)); base = [track(o, [(0, REACH[gf]), (n, REACH[gf])]) for o in (0, 16)]
    G = t['grip'][0]; Gq, Gp = R.from_quat(G[3:]), np.array(G[:3]); r = np.arange(N); ease = lambda x: np.clip(x, 0, 1) ** 2 * (3 - 2 * np.clip(x, 0, 1)); up = ease(r / (hit - 3.)); down = ease((r - hit - 4) / (n - hit - 4.)); fwd = np.array([0, 0, 1.])
    S0 = [s.fk(np.array(old)[:, o:o + 16].reshape(-1, 4, 4)) for s, o in zip(sides, (0, 16))]; bow0 = CR * S0[0][4] * Gq; z0 = bow0.apply(fwd); bi = CR[-1] * sides[0].fk(idle[None, :16].reshape(1, 4, 4))[4] * Gq
    aim = nz(z0[:1] * (1 - up)[:, None] + fwd * up[:, None]); aim = nz(aim * (1 - down)[:, None] + bi.apply(fwd) * down[:, None]); cant = np.radians(-30 - 25 * (1 - up) - 25 * down); uw = np.stack((np.sin(cant), np.cos(cant), 0 * cant), 1)
    draw = .28 + (0 if still else 1) * (.47 - .28) * ease(r / (hit - 2.)); nock = r <= (n if still else hit - 1); grab = rows[gi, 48:55] / 16000.; H21 = S0[1][4][gi]; P21 = S0[1][3][gi] + H21.apply(HOOK); bz = rows[gi, 41:48] / 16000.; bax = R.from_quat(bz[3:]).apply(Y); bax = bax * np.sign(bax[1]) if abs(bax[1]) > .2 else bax
    # 取箭：握住的那一列手要在箭上（位置照原本），之後沿箭袋軸往上抽
    pull = np.clip((r - gi) / 5., 0, 1); st0 = np.array(t['grip'][2]); tl = R.from_quat(st0[3:]).apply([0, 0, 1.]); HP = np.repeat(st0[None, :3] - .02 * tl, N, 0); wG = np.where(r == gi, 1., np.where(abs(r - gi) == 1, .3, 0.)); headm = np.linalg.inv(C) @ mats('Head'); hc = [(headm @ np.array([0, y, .01, 1]))[:, :3] for y in (.13, .3)]; legs = [[(np.linalg.inv(C) @ mats(y))[:, :3, 3] for y in z] for z in (('LeftUpLeg', 'LeftLeg'), ('RightUpLeg', 'RightLeg'), ('LeftLeg', 'LeftFoot'))]; bag = (bz[:3] - .28 * bax, .56 * bax)
    if still: aim = np.repeat(nz(np.array([[0, float(O('dip', -.35)), 1.]])), N, 0); wG = wG * 0; cant = np.full(N, np.radians(-50)); uw = np.stack((np.sin(cant), np.cos(cant), 0 * cant), 1)
    KN = np.unique(np.r_[0:n + 1:2, 1, hit - 1, gi, n]); K = len(KN); U = np.radians(12)
    def seg(p, a0, d, rad): s = np.clip(((p - a0) * d).sum(-1) / (d * d).sum(-1), 0, 1); return np.maximum(0, rad - np.linalg.norm(p - a0 - d * s[..., None], axis=-1))
    if still: K = 1
    def build(x): v = np.repeat(x.reshape(1, 24) * U, N, 0) if still else CubicSpline(KN, x.reshape(K, 24) * U, bc_type='natural')(r); return [[base[s][j] * R.from_rotvec(v[:, 12 * s + 3 * j:12 * s + 3 * j + 3]) for j in range(4)] for s in (0, 1)], v
    def meas(s, q):
        S = sides[s]; c, sh, E, W, H, A = S.fk(np.stack([x.as_quat() for x in q], 1)); th = H.apply([0, 0, 1.]); f = nz(W - E); b = ang(nz(E - sh), f); hd = q[3]; th = hd.apply([0, 0, 1.]); y2 = hd.apply(Y); dv = np.arcsin(np.clip(th[:, 1], -1, 1)); tt = nz(th - Y * th[:, 1:2]); ny = Y * np.cos(dv)[:, None] - tt * np.sin(dv)[:, None]; palm = -S.k * np.cross(th, ny); bend = np.arctan2(dot(y2, palm), dot(y2, ny))
        return dict(S=sh, E=E, W=W, H=H, b=b, d=D(dv), e=D(bend), tot=D(np.arccos(np.clip(y2[:, 1], -1, 1))), tw=twist(S.rest['Arm'], q[1], S.k), sh=D((S.rest['Arm'].inv() * q[1]).magnitude()), fw=wrap(twist(S.rest['ForeArm'], q[2], S.k) + twist(S.rest['Hand'], q[3], S.k)))
    HX = [np.array(h) for h in ((sides[0].h[1]), (sides[1].h[1]))]
    def res(x, say=False):
        Q, v = build(x); m = [meas(s, Q[s]) for s in (0, 1)]; L, Rr = m; bw = CR * L['H'] * Gq; bo = L['W'] + L['H'].apply(Gp); A = bw.apply(fwd); Ac = CR.inv().apply(A); Yc, Xc = (L['H'] * Gq).apply(Y), (L['H'] * Gq).apply([1., 0, 0]); hk = Rr['W'] + Rr['H'].apply(HOOK); tail = bo + Xc * SIDE_X + Yc * LIFT - Ac * draw[:, None]; o = [.35 * v.ravel() / U / 3, .5 * np.diff(v, 2, axis=0).ravel() / U, 26 * np.diff(nz(bw.apply(Y)), 2, axis=0).ravel()]
        wa = np.where(abs(r - hit + .5) <= 1.6, 60, np.where(r <= hit + 3, 22, 5)) if not still else np.full(N, 4.); o += [((A - aim) * wa[:, None]).ravel(), (over(dot(bw.apply(Y), nz(uw - A * dot(uw, A)[:, None])), .9, 1) * 4), ((hk - tail) * np.where(nock, 260, 0)[:, None]).ravel(), ((hk - HP) * (150 * wG)[:, None]).ravel(), .8 * (1 - dot(Rr['H'].apply(Y), Ac)) * nock]
        for s, y in enumerate(m):
            g = sides[s].rng; o += [.12 * over(y['tw'], g['上臂扭']['low'] + 5, g['上臂扭']['high'] - 5), .12 * np.maximum(0, y['sh'] - g['肩轉']['high'] + 4), .08 * over(y['fw'], g['前腕扭']['low'] + 8, g['前腕扭']['high'] - 8), .25 * np.maximum(0, y['tot'] - (15 if s == 0 else 20)), .3 * over(y['b'], 4, 138), .2 * np.maximum(0, sides[s].off(y) - .8 * sides[s].lim)]
            es = np.linalg.norm(np.diff(y['E'] - y['S'], axis=0), axis=1) / (np.linalg.norm(sides[s].L[2]) + np.linalg.norm(sides[s].L[3])); o += [40 * np.maximum(0, es - .12)]
            hg = Q[s][2].apply(Y); ax2 = HX[s] * 1.; o += [4 * dot(hg, nz(ax2 - Y * ax2[1]))]      # 前臂只能繞肘軸彎
        pts = [Rr['W'], Rr['W'] + Rr['H'].apply([0, .1, 0]), (Rr['W'] + Rr['E']) / 2, Rr['E']]; col = 0
        for p, rd in zip(pts, (.045, .05, .045, .05)): col = col + seg(p, hc[0], hc[1] - hc[0], .2 + rd) + (seg(p, bag[0], bag[1], .062 + rd) if rd != .05 or p is pts[3] else 0) + np.maximum(0, .15 - np.linalg.norm((p + [0, 0, .01]) * [1, 0, 1.1], axis=1)) * (p[:, 1] < .14)
        for h_ in (.24, .36, .47, .53): q_ = bo + Yc * h_ - Ac * (.66 * h_ * h_); col = col + seg(q_, hc[0], hc[1] - hc[0], .27)      # 上弓臂離頭髮
        for h_ in (.0, .05, .1): q_ = tail + Ac * h_; col = col + np.where(nock, np.maximum(0, .185 - np.linalg.norm((q_ + [0, 0, .01]) * [1, 0, 1.1], axis=1)) * (q_[:, 1] > -.12), 0) * .6      # 箭尾離披肩
        for h_ in (.08, .2, .32, draw): col = col + nock * seg(tail + Ac * np.reshape(h_, (-1, 1)), L['E'], L['W'] - L['E'], np.where(r < 4, .075, .055) if not still else .052)      # 箭離左前臂
        for la, lb in legs:
            for h_ in (-.24, -.36, -.47, -.53, .36, .5): col = col + seg(bo + Yc * h_ - Ac * (.66 * h_ * h_), la, lb - la, .135)      # 弓臂離大腿、小腿
        o += [120 * col]
        if say: return Q, m, A, D(np.arccos(np.clip(dot(A, aim), -1, 1))), np.linalg.norm(hk - tail, axis=1) * 100, np.linalg.norm(hk - HP, axis=1) * 100, col, bo
        return np.concatenate([np.ravel(z) for z in o])
    s = least_squares(res, np.zeros(K * 24), method='trf', x_scale=1., max_nfev=int(O('nfev', 25)), jac_sparsity=None); Q, m, A, da, hd_, gd, col, bo = res(s.x, True)
    print(name, key, '成本', round(s.cost, 1)); print(' 箭向差', np.round(da).astype(int).tolist()); print(' 勾弦差cm', np.round(hd_[nock], 1).tolist(), ' 取箭差cm', np.round(gd[gi:], 1).tolist(), ' 碰', np.round(col * 100, 1).tolist())
    for q, y in zip('左右', m): S = sides[q == '右']; print(' ', q, '腕總角', np.round(y['tot']).astype(int).tolist(), '\n    上臂扭', np.round(y['tw']).astype(int).tolist(), '\n    肘彎', np.round(y['b']).astype(int).tolist(), '\n    肘向差', np.round(S.off(y)).astype(int).tolist())
    if '--dry' in sys.argv: return
    for sd, o in ((0, 0), (1, 16)):
        q = np.stack([x.as_quat() for x in Q[sd]], 1); q *= np.where((q * old[:, o:o + 16].reshape(-1, 4, 4)).sum(-1, keepdims=True) < 0, -1, 1); rows[:, o:o + 16] = np.round(q.reshape(N, 16) * 16000)
    if still: save(); return
    # 箭：放箭後從弦上沿射向飛出去；取箭那一列起就在右手上，先順著箭袋方向抽出來，再慢慢轉成拿著走的角度
    H, Wr = m[1]['H'], m[1]['W']; tailW = np.einsum('nij,nj->ni', C[:, :3, :3], Wr + H.apply(HOOK)) + C[:, :3, 3]; T0, A0 = tailW[hit - 1], A[hit - 1]; fly = t['show'][key][0][1]
    lay = lambda i, p_, q_: rows.__setitem__((i, slice(48, 55)), np.round(np.r_[p_, q_.as_quat() * (np.sign((q_.as_quat() * rows[i, 51:55]).sum()) or 1)] * 16000))
    for i in range(hit, fly + 1): z = nz(A0); xq = R.align_vectors([z], [[0, 0, 1.]])[0]; lay(i, CR[i].inv().apply(T0 + z * (.4 + .46 * (i - hit)) - C[i, :3, 3]), CR[i].inv() * xq)
    q_out = R.from_quat(st0[3:]); a0, g0 = q_out.apply([0, 0, 1.]), np.array([-.15, -.35, -.92])      # 抓到之後箭頭先從箭袋往背後外側翻，再由 weapon_hold.mjs 帶到前面
    for i in range(gi, n + 1):
        d_ = nz(a0 * (1 - min(1, (i - gi) / 4.)) + nz(g0) * min(1, (i - gi) / 4.)); c_ = np.cross(a0, d_); s_ = np.linalg.norm(c_); lay(i, HOOK, (H[i].inv() * (R.from_rotvec(c_ / s_ * np.arctan2(s_, a0 @ d_)) if s_ > 1e-6 else R.identity()) * q_out))
    for i in range(fly + 1, gi): rows[i, 48:55] = np.round(st0 * 16000)
    print(' 抓箭尾差cm', round(float(gd[gi]), 1), '飛箭起點高', np.round(T0[1], 2), '射向仰角', round(float(D(np.arcsin(A0[1]))), 1)); save(); text2 = TR.read_text(); at2 = text2.index(f'"{name}":'); head, body_ = text2[:at2], text2[at2:]
    for f_, new in (('hold', [t['hold'][key][0], None, [gi, 'R']]), ('show', [t['show'][key][0], [gi, n]])): k0 = body_.index(f'"{f_}":'); k1 = body_.index(f'"{key}":', k0) + len(key) + 3; _, e_ = json.JSONDecoder().raw_decode(body_[k1:]); body_ = body_[:k1] + json.dumps(new, separators=(',', ':')) + body_[k1 + e_:]
    TR.write_text(head + body_)
if __name__ == '__main__': main()
