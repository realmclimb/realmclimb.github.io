"""弓的背掛與拔收（製作人 12-24 退件：不可從跨下收）。弓掛在左肩胛、下端不低於骨盆；左手從身體左外側把弓帶起，收弓是同一條路倒著走。
弓身、弓弦、弓端全程避開頭髮、軀幹、箭袋、大腿與胯部禁區；手臂照原生範圍（揮劍＋弓片段）。
法杖（stm、stf）也能解：右手、只用揮劍標準、沒有箭袋。
用法：bowdraw.py 原生參考目錄 抓弓姿勢.json 錄影目錄 bom [--dry]。抓弓姿勢由 stow2（一起解背掛與左手）產生"""
import hashlib, json, sys
import numpy as np
from scipy.interpolate import CubicSpline
from scipy.optimize import least_squares
from scipy.spatial.transform import Rotation as R, Slerp
from elbow import Side, PALM, TR, HERE, nz, dot, ang, twist, over, D, Y
O = lambda k, d=None: next((a.split('=', 1)[1] for a in sys.argv if a.startswith(f'--{k}=')), d); PARTS = ('Shoulder', 'Arm', 'ForeArm', 'Hand')
HS = np.linspace(-.53, .53, 15); BOW = np.r_[np.c_[0 * HS, HS, -.66 * HS * HS], np.c_[0 * HS, HS, 0 * HS - .1945][1:-1:2]]      # 弓臂、弓弦取樣點
def seg(p, a, d, r): s = np.clip(((p - a) * d).sum(-1) / (d * d).sum(-1), 0, 1); return np.maximum(0, r - np.linalg.norm(p - a - d * s[..., None], axis=-1))
def main():
    ref, gf, rec, name = sys.argv[1:5]; sex = name[2]; g = json.load(open(gf)); text = TR.read_text(); at = text.index(f'"{name}":'); t = json.JSONDecoder().raw_decode(text[at + 6:].lstrip())[0]; F = HERE.parent / f'{name}.bin'; raw = np.fromfile(F, '<i2'); a, n = t['ranges']['draw']; N = n + 1; st = name[:2] == 'st'; wd = 34 + 7 * len(t['gear']); o0 = 16 if st else 0; sg = -1 if st else 1; PM = PALM * [sg, 1, 1]; rows = raw[a * wd:(a + N) * wd].reshape(N, wd); gi = t['hold']['draw'][0][0]
    B = json.load(open(f'{ref}/bow_{sex}.json')); nat = json.load(open(f'{ref}/native_{sex}.json')); BO = [] if st else [c for c in B if 'mage' not in c]; rg = {}
    for q, r in nat['range'].items(): v = np.concatenate([B[c]['q'][h][q] for c in BO for h in ('Left', 'Right')]) if q != '肘速' and BO else np.full(1, 1. if q in ('袖口', '肘上', '肘下', '前臂') else 0.); lo, hi = np.percentile(v, [1, 99]); rg[q] = dict(low=min(lo, r['low']) if r['low'] is not None else -1e9, high=max(hi, r['high']) if r['high'] is not None else 1e9)
    bones = json.load(open(HERE / 'bones.json')); S = Side(sex, sg, bones[sex + ('' if st else 'L')], {b: R.from_quat(bones['rest_' + sex + ('R' if st else 'L')][b]) for b in PARTS[1:]}, dict(range=rg, elbow=nat['elbow'], list=nat['list'] + [x for c in BO for h in 'LR' for x in B[c][h]]))
    # 背掛：照資料裡站著的掛法（先用 stow4、near4 定好）
    P0 = rows[0, 34:37] / 16000.; Q0 = R.from_quat(rows[0, 37:41] / 16000.); gq = [R.from_quat(q) for q in g['q']]
    # 身體：站姿實錄（胸口座標）
    J = json.load(open(f'{rec}/{name}.tour.json')); Z = np.load(f'{rec}/{name}.npz'); nm = [b.replace('mixamorig', '') for b in J['bones']]; I = [i for i, q in enumerate(J['tags']) if q[0] in ('背著站', '收回') and q[1] == 'Idle'][::25]
    def M(i, b): j = nm.index(b); m = np.eye(4); m[:3, :3] = (Z['q'][i][j] * Z['k']).T; m[:3, :3] /= np.linalg.norm(m[:3, :3], axis=0); m[:3, 3] = Z['t'][i][j]; return m
    P = lambda b, v=(0, 0, 0): np.mean([(np.linalg.inv(M(i, 'Spine2')) @ M(i, b) @ [*v, 1])[:3] for i in I], 0); h0, h1 = P('Head', (0, .13, -.01)), P('Head', (0, .3, -.02)); UL, UR, KL, KR = P('LeftUpLeg'), P('RightUpLeg'), P('LeftLeg'), P('RightLeg'); hip = (UL + UR) / 2; bq = R.identity() if st else R.from_quat(rows[0, 44:48] / 16000.); bp = np.array([0, 9., 0]) if st else rows[0, 41:44] / 16000.; bax = bq.apply(Y); half = abs(UL[0] - UR[0]) / 2 + .05
    old = rows[:, o0:o0 + 16] / 16000.; q4 = lambda r: [R.from_quat(r[4 * j:4 * j + 4]) for j in range(4)]; r = np.arange(0, n + .01, .5); ends = q4(old[0]), gq, q4(old[n]); base = [Slerp([0, gi, n], R.concatenate([e[j] for e in ends]))(r) for j in range(4)]
    G = t['grip'][0]; Gq, Gp = R.from_quat(G[3:]), np.array(G[:3]); _, _, _, Wg, Hg, _ = S.fk(np.stack([q.as_quat() for q in gq])[None]); rq = Hg[0].inv() * Q0; rp = Hg[0].inv().apply(P0 - Wg[0]); ease = lambda v: np.clip(v, 0, 1) ** 2 * (3 - 2 * np.clip(v, 0, 1)); m_ = ease((r - gi) / 13.); tan = lambda v: R.from_rotvec(0 * np.atleast_2d(np.stack((np.asarray(v), 0. * np.asarray(v), 0. * np.asarray(v)), -1))) if st else R.from_rotvec(np.atleast_2d(np.stack((np.arctan(-1.254 * np.asarray(v)), 0. * np.asarray(v), 0. * np.asarray(v)), -1))); sl = g['slide'] * (1 - m_); rel = Slerp([0, 1], R.concatenate([(rq * tan(g['slide']))[0], Gq]))(m_) * tan(sl).inv(); lim = lambda v: np.stack((0 * v, 0 * v, v), -1) if st else np.stack((0 * v, v, -.627 * v * v), -1); e0 = rp + rq.apply(lim(np.array(g['slide']))) - Gp; rpos = Gp + e0 * (1 - m_)[:, None] - rel.apply(lim(sl)); print(name, '抓住時弓在手裡偏', round(float(D((rq.inv() * Gq).magnitude())), 1), '度', np.round((rp - Gp) * 100, 1), 'cm')
    KN = np.unique(np.r_[0, 2, 4, 6, 8, 10, gi, 13, 15, 17, 19, 21, 24, 27, n]); K = len(KN); U = np.radians(14); pin = np.isin(KN, (0, gi, n)); free = np.where(~pin)[0]; held = r >= gi; w = np.where(held, 1., 0)
    BOW_, NB = (np.c_[0 * (hz := np.r_[np.linspace(-.62, .55, 16), .62, .69, .76]), 0 * hz, hz], 19) if st else (BOW, 15); fat = np.where(BOW_[:, 2] > .58, .075, .0) if st else np.zeros(len(BOW)); hb = np.linspace(-.62, .6, 41) if st else np.linspace(-.53, .53, 41); LB = np.c_[0 * hb, 0 * hb, hb] if st else np.c_[0 * hb, hb, -.627 * hb * hb]
    def full(x): v = np.zeros((K, 12)); v[free] = x.reshape(-1, 12); return CubicSpline(KN, v * U, bc_type='natural')(r)
    def res(x, say=False):
        v = full(x); Q = [base[j] * R.from_rotvec(v[:, 3 * j:3 * j + 3]) for j in range(4)]; c, sh, E, W, H, A = S.fk(np.stack([q.as_quat() for q in Q], 1)); hd = Q[3]; y2 = hd.apply(Y); tot = D(np.arccos(np.clip(y2[:, 1], -1, 1))); b = ang(nz(E - sh), nz(W - E)); tw = twist(S.rest['Arm'], Q[1], sg); shr = D((S.rest['Arm'].inv() * Q[1]).magnitude()); fw = (twist(S.rest['ForeArm'], Q[2], sg) + twist(S.rest['Hand'], Q[3], sg) + 540) % 360 - 180; off = S.off(dict(W=W, S=sh, E=E, b=b))
        bw = H * rel; bo = W + H.apply(rpos); BPt = np.stack([bo + bw.apply(p) for p in BOW_], 1); hd_ = seg(BPt, h0, h1 - h0, .262 + fat); bagc = seg(BPt, bp - .29 * bax, .6 * bax, .1); tor = np.maximum(0, .162 + fat - np.linalg.norm(BPt * [1, 0, 1.15], axis=2)) * (BPt[..., 1] < .1) * (BPt[..., 1] > hip[1]); leg = seg(BPt, UL, KL - UL, .135) + seg(BPt, UR, KR - UR, .115)
        d = BPt - hip; u = np.clip(-d[..., 1] / .28, 0, 1); km = (KL + KR) / 2 - hip; zone = np.maximum(0, np.minimum.reduce([half + .02 - abs(d[..., 0] - u * km[0]), -d[..., 1] + .05, .62 - abs(d[..., 2] - u * km[2])])); soft = lambda c: .35 * c.sum(1) + .65 * c.max(1); col = np.stack((soft(hd_), 1.3 * soft(bagc), soft(tor), soft(leg), 1.5 * soft(zone))) * w
        arm = 0
        for p, rd in ((E, .05), ((E + W) / 2, .042), (W, .04), (W + H.apply([0, .09, 0]), .045)): arm = arm + seg(p, bp - .28 * bax, .56 * bax, .078 + rd) + seg(p, h0, h1 - h0, .2 + rd) + np.maximum(0, .125 + rd * .6 - np.linalg.norm((p + [0, 0, .01]) * [1, 0, 1.15], axis=1)) * (p[:, 1] < .1)
        # 手指、前臂和弓：握點附近以外不可靠近
        near_ = np.linalg.norm(BPt[:, :NB] - (W + H.apply(PM))[:, None], axis=2) > .1; fa = (seg(BPt[:, :NB], E[:, None], (W - E)[:, None], .062) * near_ + seg(BPt[:, :NB], E[:, None], (sh - E)[:, None], .07)).max(1) * w; Bk = P0 + Q0.apply(LB); tipf = np.stack([W + H.apply(v) for v in OH[0]], 1); pre = (np.maximum(0, OH[1][None, :, None] + .024 - np.linalg.norm(tipf[:, :, None] - Bk[None, None], axis=3)).max(2) ** 2).sum(1) ** .5 * np.clip((gi - .4 - r) / 1.2, 0, 1) + np.maximum(0, .06 - np.linalg.norm(((E + W) / 2)[:, None] - Bk[None], axis=2)).max(1) * (r < gi)
        stand = 0 * r if st else seg(np.stack([W, W + H.apply([0, .09, 0]), (E + W) / 2], 1), P0 - .5 * Q0.apply(Y), Q0.apply(Y), .06).max(1) * (r < gi - 2)      # 伸手時先不撞到背上的弓
        es = 2 * np.linalg.norm(np.diff(E - sh, axis=0), axis=1) / (np.linalg.norm(S.L[2]) + np.linalg.norm(S.L[3])); el = 2 * D((bw[:-1].inv() * bw[1:]).magnitude()) * w[1:] * w[:-1]
        o = [.25 * v.ravel() / U / 3, .8 * np.diff(v, 2, axis=0).ravel() / U, .12 * over(tw, rg['上臂扭']['low'] + 4, rg['上臂扭']['high'] - 4), .12 * np.maximum(0, shr - rg['肩轉']['high'] + 3), .06 * np.maximum(0, abs(fw) - 105), .05 * np.maximum(0, abs(tw + 25) - 45), .2 * np.maximum(0, tot - np.where(held & (r > gi + 6), 20, 33)), .3 * over(b, 4, 138), .15 * np.maximum(0, off - .85 * S.lim), 40 * np.maximum(0, es - .11), .12 * np.maximum(0, el - 15), CW[0] * col, .8 * CW[0] * fa, .8 * CW[0] * pre, 80 * arm, 60 * stand, 9 * np.maximum(0, float(O('up', .25)) - bw.apply(Y)[:, 1]) * w, 4 * dot(Q[2].apply(Y), nz(S.h[1] - Y * S.h[1][1]))]
        if say: return Q, dict(tw=tw, sh=shr, tot=tot, off=off, b=b, es=es, el=el, 頭=hd_.max(1) * w, 袋=bagc.max(1) * w, 身=tor.max(1) * w, 腿=leg.max(1) * w, 前臂弓=fa, 伸手碰弓=pre, 胯=zone.max(1) * w, 臂=arm, 低=BPt[..., 1].min(1) - hip[1])
        return np.concatenate([np.ravel(q) for q in o])
    seeds = []
    if O('init'):      # 從另一個性別解好的路線出發
        n2, g2 = O('init').split(','); t2 = json.JSONDecoder().raw_decode(text[text.index(f'"{n2}":') + 6:].lstrip())[0]; r2 = np.fromfile(HERE.parent / f'{n2}.bin', '<i2')[t2['ranges']['draw'][0] * 55:][:N * 55].reshape(N, 55)[:, :16] / 16000.; e2 = q4(r2[0]), [R.from_quat(q) for q in json.load(open(g2))['q']], q4(r2[n]); vv = [(Slerp([0, gi, n], R.concatenate([e[j] for e in e2]))(KN).inv() * R.from_quat(r2[KN, 4 * j:4 * j + 4])).as_rotvec() / U for j in range(4)]; seeds.append(np.concatenate(vv, 1)[free].ravel())
    OH = json.load(open(f'{ref}/openhand_bo{sex}.json')); OH = np.array(OH['c']) * [sg, 1, 1], np.array(OH['r'])      # 張開的手（實際網格取的球）
    CW = [110.]; best = None; rng = np.random.default_rng(0)
    for k in range(int(O('tries', 2))):
        s = least_squares(res, seeds[k] if k < len(seeds) else rng.normal(0, .5 * (k > 0), len(free) * 12), max_nfev=int(O('nfev', 30))); print(' 試', k, round(s.cost, 1), flush=True); best = s if best is None or s.cost < best.cost else best
    CW[0] = 420.; best = least_squares(res, best.x, max_nfev=int(O('nfev2', 40))); print(' 第二階段', round(best.cost, 1), flush=True)      # 先找大方向，再把碰撞壓到零
    Q, m = res(best.x, True); f = lambda k, c=100: np.round(m[k] * c, 1 if c == 100 else 0).tolist(); print(name, 'draw 成本', round(best.cost, 1)); [print('  ', k, f(k)) for k in ('頭', '袋', '身', '腿', '胯', '臂', '前臂弓', '伸手碰弓', '低')]; [print('  ', k, np.round(m[k]).astype(int).tolist()) for k in ('tw', 'sh', 'tot', 'off', 'el')]; print('   肘速最大', m['es'].max().round(3))
    if '--dry' in sys.argv: return
    q = np.stack([v.as_quat() for v in Q], 1)[::2]; rpos, rel = rpos[::2], rel[::2]; q *= np.where((q * old.reshape(-1, 4, 4)).sum(-1, keepdims=True) < 0, -1, 1); rows[:, o0:o0 + 16] = np.round(q.reshape(N, 16) * 16000); sw = np.r_[P0, Q0.as_quat()]; rows[:gi, 34:41] = np.round(sw * 16000); rows[gi:, 34:37] = np.round(rpos[gi:] * 16000); rows[gi:, 37:41] = np.round(rel[gi:].as_quat() * 16000); i_ = np.arange(N); open_ = np.clip((i_ - gi) / 2., 0, 1) * np.clip((gi + 13 - i_) / 3., 0, 1); rows[gi:, 33 if st else 32] = 16000      # 沿弓臂滑的時候手指鬆開一點
    raw.tofile(F); TR.write_text(text[:at] + text[at:].replace(t['v'], hashlib.sha256(raw.tobytes()).hexdigest()[:10], 1))
if __name__ == '__main__': main()
