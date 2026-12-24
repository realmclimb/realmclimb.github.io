"""手肘自然度：手（連同武器）完全不動，只讓手肘繞「肩—手腕」軸轉到自然的位置，上臂、前臂的自轉照手肘的彎曲面重算。武器軌跡與已經清掉的穿插都不變。
自然與否照原生 Meshy 揮劍片段：手在同一個位置時肘尖朝哪、上臂最多扭幾度（test/hero/arm_natural.mjs 量出來的範圍）。整段一起求（動態規劃），手肘不會中途翻到另一邊。
用法：elbow.py 原生資料目錄 stm [up:MH_A1 …|超標的全部] [--hand=R|L] [--dry]。原生資料：node test/hero/arm_natural.mjs dump 目錄。
改完重跑 stamp.py、weapon_joints.test.mjs、replay.mjs --tour＋verify.py。盾綁在前臂上，劍盾的左手不能這樣轉（會自動略過）。"""
import hashlib, json, re, sys
from pathlib import Path
import numpy as np
from scipy.spatial.transform import Rotation as R
from arm import BINDP, HINGE
HERE = Path(__file__).resolve().parent; TR = HERE.parents[1] / 'animation/weapon_tracks.mjs'; Y = np.array([0, 1., 0]); D = np.degrees; PALM = np.array([.046, .084, -.017]); WRIST = 15.5      # 握著武器時手掌和前臂的總夾角（側偏、彎折合起來）盡量不超過 20 度，解算時多留一點
nz = lambda v: v / np.maximum(1e-9, np.linalg.norm(v, axis=-1, keepdims=True)); dot = lambda a, b: (a * b).sum(-1); ang = lambda a, b: D(np.arccos(np.clip(dot(a, b), -1, 1)))
def basis(y, h, local):      # 多組一起：Y 軸＝y、局部方向 local 對到 h
    y = nz(y); h = nz(h - y * dot(h, y)[..., None]); A = np.column_stack((local, Y, np.cross(local, Y))); return R.from_matrix(np.stack((h, y, np.cross(h, y)), -1) @ A.T)
def twist(rest, q, k): x = (rest.inv() * q).as_quat(); a = 2 * D(np.arctan2(x[..., 1], x[..., 3])); return ((a + 180) % 360 - 180) * k
def over(v, lo, hi): return np.maximum(0, np.maximum(lo - v, v - hi))
class Side:
    def __init__(s, sex, k, L, rest, nat): s.k = k; s.L = [np.array(x) for x in L]; s.rest = rest; s.rng = nat['range']; s.lim = nat['elbow']; N = np.array(nat['list']); N = N[N[:, 6] >= 15]; s.pos, s.dir = N[:, :3], N[:, 3:6]; s.h = [nz(np.array(h) * [1, 1, k]) for h in HINGE[sex]]
    def fk(s, q):
        """q：四節 (n,4)。回傳鎖骨朝向、肩、肘、腕位置、手的朝向"""
        Q = [R.from_quat(q[:, j]) for j in range(4)]; p = np.repeat(s.L[0][None], len(q), 0); r = Q[0]; S = p + r.apply(s.L[1]); r1 = r * Q[1]; E = S + r1.apply(s.L[2]); r2 = r1 * Q[2]; W = E + r2.apply(s.L[3]); return r, S, E, W, r2 * Q[3], r1
    def turn(s, q, phi, rho=None, axis=None):
        """手肘轉 phi 度（法杖再加：手繞杖身轉 rho 度，掌心與杖的方向不變）之後的四節與評分用的量"""
        c, S, E, W, H, up = s.fk(q)
        if rho is not None:
            grip = W + H.apply(PALM * [s.k, 1, 1]); H = R.from_rotvec(axis * np.radians(rho)[:, None]) * H; W2 = grip - H.apply(PALM * [s.k, 1, 1]); l1, l2 = np.linalg.norm(s.L[2]), np.linalg.norm(s.L[3]); d = np.linalg.norm(W2 - S, axis=1); far = np.minimum(d, .998 * (l1 + l2)); W2 = S + nz(W2 - S) * far[:, None]
            n0 = nz(W2 - S); e0 = E - S; e0 = nz(e0 - n0 * dot(e0, n0)[:, None]); x = (l1 * l1 + far * far - l2 * l2) / (2 * far); E2_ = S + n0 * x[:, None] + e0 * np.sqrt(np.maximum(0, l1 * l1 - x * x))[:, None]; u0, u1 = nz(E - S), nz(E2_ - S); r = np.cross(u0, u1); a = np.arcsin(np.clip(np.linalg.norm(r, axis=1), 0, 1)); up = R.from_rotvec(nz(r) * a[:, None]) * up; E, W, miss = E2_, W2, d - far
        else: miss = np.zeros(len(q))
        ax = nz(W - S); C = S + ax * dot(E - S, ax)[:, None]; e = R.from_rotvec(ax * np.radians(phi)[:, None]).apply(E - C); E2 = C + e; u = nz(E2 - S); f = nz(W - E2); b = ang(u, f); n = np.cross(u, f)
        old = R.from_rotvec(ax * np.radians(phi)[:, None]).apply(up.apply(s.h[0])); w = np.clip((b - 4) / 12, 0, 1)[:, None]; n = nz(nz(n) * w + nz(old) * (1 - w))      # 手臂快伸直時彎曲面不準，沿用原本的
        A = basis(u, n, s.h[0]); cr = np.cross(n, u); br = np.radians(b); t0 = nz(cr * np.cos(br)[:, None] - u * np.sin(br)[:, None]); med = n * s.k; th = H.apply([0, 0, 1.]); y2 = H.apply(Y); d = np.arcsin(np.clip(dot(th, f), -1, 1)); t = nz(th - f * np.sin(d)[:, None]); p = np.arctan2(dot(t, med), dot(t, t0))
        y = f * np.cos(d)[:, None] - t * np.sin(d)[:, None]; palm = -s.k * np.cross(th, y); bend = np.arctan2(dot(y2, palm), dot(y2, y)); tau = .5 * (p - np.radians(BINDP)); F = basis(f, np.cross(f, t0 * np.cos(tau)[:, None] + med * np.sin(tau)[:, None]), s.h[1])
        qa, qf, qh = c.inv() * A, A.inv() * F, F.inv() * H; return np.stack((q[:, 0], qa.as_quat(), qf.as_quat(), qh.as_quat()), 1), dict(E=E2, S=S, W=W, u=u, b=b, d=D(d), e=D(bend), p=D(p), qa=qa, qf=qf, qh=qh, A=A, H=H, miss=miss)
    def off(s, m):      # 肘尖和「手在差不多位置的原生姿勢」差幾度；離得遠的原生姿勢要扣分
        fl = np.array([s.k, 1, 1]); reach = np.linalg.norm(s.L[2]) + np.linalg.norm(s.L[3]); hp = (m['W'] - m['S']) / reach * fl; ax = nz(m['W'] - m['S']); e = m['E'] - m['S']; e = nz(e - ax * dot(e, ax)[:, None]) * fl; out = np.empty(len(hp))
        for i in range(0, len(hp), 2000): out[i:i + 2000] = (D(np.arccos(np.clip(e[i:i + 2000] @ s.dir.T, -1, 1))) + 260 * np.maximum(0, np.linalg.norm(hp[i:i + 2000, None] - s.pos[None], axis=2) - .12)).min(1)
        return np.where(m['b'] < 20, out * np.clip(m['b'] / 20, 0, 1), out)
    def cost(s, m, calm, held):      # held：這一列手正握著武器，手腕要更直（weapon_joints.test.mjs 的 23 度）
        g = s.rng; lo = lambda k: g[k]['low']; hi = lambda k: g[k]['high']; tw = twist(s.rest['Arm'], m['qa'], s.k); fw = twist(s.rest['ForeArm'], m['qf'], s.k) + twist(s.rest['Hand'], m['qh'], s.k); fw = (fw + 540) % 360 - 180; sh = D((s.rest['Arm'].inv() * m['qa']).magnitude()); off = s.off(m)
        x = m['E'] * [1, 0, 1] - [0, 0, -.01]; mid = (m['E'] * .6 + m['W'] * .4) * [1, 0, 1] - [0, 0, -.01]; body = np.maximum(0, .125 - np.linalg.norm(x, axis=1)) + np.maximum(0, .125 - np.linalg.norm(mid, axis=1)) * (m['E'][:, 1] < .12)
        return .12 * off + 1.6 * np.maximum(0, off - .8 * s.lim) + 2.5 * over(tw, lo('上臂扭') + 6, hi('上臂扭') - 6) + .8 * np.maximum(0, sh - hi('肩轉') + 5) + .3 * over(fw, lo('前腕扭') + 10, hi('前腕扭') - 10) + 6 * over(m['d'], np.where(held, -20.5, -19 if calm else -27), np.where(held, 20.5, 36 if calm else 44)) + 6 * over(m['e'], -np.where(held, 20.5, 55), np.where(held, 20.5, 55)) + np.where(held, 5, 0) * np.maximum(0, D(np.arccos(np.clip(np.cos(np.radians(m['d'])) * np.cos(np.radians(m['e'])), -1, 1))) - WRIST) + 9000 * m['miss'] + 400 * body, dict(off=off, tw=tw, sh=sh)
def main():
    folder, name = sys.argv[1:3]; sex = name[2]; O = lambda k, d=None: next((a.split('=', 1)[1] for a in sys.argv if a.startswith(f'--{k}=')), d); want = [a for a in sys.argv[3:] if a[0] != '-']; nat = json.loads(Path(folder, f'native_{sex}.json').read_text())
    nat['range'] = {k: {a: (v if v is not None else (-1e9 if a == 'low' else 1e9)) for a, v in r.items()} for k, r in nat['range'].items()}
    text = TR.read_text(); at = text.index(f'"{name}":'); t = json.JSONDecoder().raw_decode(text[at + len(name) + 3:].lstrip())[0]; w = 34 + 7 * len(t['gear']); F = HERE.parent / f'{name}.bin'; raw = np.fromfile(F, '<i2'); bones = json.loads((HERE / 'bones.json').read_text()); PH = np.arange(-180, 180, 6.)
    for key, (a, n) in t['ranges'].items():
        if (want and key not in want) or (not want and key[:3] == 'dn:'): continue
        loop = bool(re.search(r'Idle$|WALK$|RUN$|Walking|Strafe|Sword_Block$', key)); calm = bool(re.search(r':(Idle|Sword_Idle|MH_WALK|MH_RUN)$', key)); rows = raw[a * w:(a + n + 1) * w].reshape(-1, w)
        for hand, k, o in (('L', 1, 0), ('R', -1, 16)):
            if (name[:2] == 'sh' and hand == 'L') or O('hand', hand) != hand: continue
            S = Side(sex, k, bones[sex + ('L' if k > 0 else '')], {b: R.from_quat(bones['rest_' + sex + hand][b]) for b in ('Arm', 'ForeArm', 'Hand')}, nat); q = rows[:, o:o + 16].reshape(-1, 4, 4) / 16000.; q /= np.linalg.norm(q, axis=-1, keepdims=True); N = len(q)
            ident = dict(zip(('r', 'S', 'E', 'W', 'H', 'A'), S.fk(q))); m0 = dict(S=ident['S'], E=ident['E'], W=ident['W'], b=ang(ident['E'] - ident['S'] and nz(ident['E'] - ident['S']), nz(ident['W'] - ident['E'])) if False else ang(nz(ident['E'] - ident['S']), nz(ident['W'] - ident['E'])))
            off0 = S.off(m0); tw0 = twist(S.rest['Arm'], R.from_quat(q[:, 1]), k); sh0 = D((S.rest['Arm'].inv() * R.from_quat(q[:, 1])).magnitude()); g = S.rng; bad0 = ((off0 > S.lim) | (over(tw0, g['上臂扭']['low'], g['上臂扭']['high']) > 0) | (sh0 > g['肩轉']['high'])).sum()
            if not bad0 and not want: continue
            G = [i for i, h in enumerate(t['hand']) if h == hand and t['gear'][i] != 'arrow']; held = np.zeros(N, bool)
            for i in G:
                h = t['hold'][key][i]
                if h: held[h[0]:] = True
            for x, y in (t.get('both') or {}).get(key, []) if hand == 'L' else []: held[x:y + 1] = True
            RH = np.arange(-120, 121, 15.) if name[:2] == 'st' and key != 'draw' and held.any() else np.zeros(1); axis = None
            if len(RH) > 1:      # 杖身在胸口座標的方向（右手帶著杖）
                r = rows[:, 16:].astype(float) / 16000; axis = (R.from_quat(r[:, 0:4]) * R.from_quat(r[:, 4:8]) * R.from_quat(r[:, 8:12]) * R.from_quat(r[:, 12:16]) * R.from_quat(r[:, 21:25])).apply([0, 0, 1.])
            K = [(ph, rh) for rh in RH for ph in PH]; go = lambda a, b: S.turn(q, a, b, axis) if len(RH) > 1 else S.turn(q, a); C = np.empty((N, len(K))); A = np.empty((N, len(K), 3, 3)); HH = np.empty((N, len(K), 3, 3))
            for j, (ph, rh) in enumerate(K): _, m = go(np.full(N, ph), np.full(N, rh)); C[:, j], _ = S.cost(m, calm, held); A[:, j] = m['A'].as_matrix(); HH[:, j] = m['H'].as_matrix()
            PP, RR = np.array(K).T; C += .02 * np.abs(PP) + .03 * np.abs(RR)
            if key == 'draw': C[0] += .8 * np.abs(PP); C[-1] += .8 * np.abs(PP)      # 兩端接著平時的姿勢，不能改
            keep = [np.sort(np.argsort(C[i])[:260]) for i in range(N)]      # 每列只留最好的一批，不然法杖的組合太多
            dif = lambda X, Y_: D(np.arccos(np.clip((np.einsum('aij,bij->ab', X, Y_) - 1) / 2, -1, 1))) ** 2
            def dp(first=None):
                k0 = keep[0] if first is None else np.array([first]); T = C[0][k0].copy(); B = []; ks = [k0]
                for i in range(1, N):
                    k1 = keep[i] if first is None or i < N - 1 else np.array([first]); X = T[:, None] + .012 * dif(A[i - 1][ks[-1]], A[i][k1]) + .012 * dif(HH[i - 1][ks[-1]], HH[i][k1]); B.append(X.argmin(0)); T = X.min(0) + C[i][k1]; ks.append(k1)
                j = int(T.argmin()); P = [j]
                for b in B[::-1]: P.append(int(b[P[-1]]))
                return [int(ks[i][x]) for i, x in enumerate(P[::-1])], T[j]
            P, _ = dp()
            if loop: P, _ = min((dp(int(f)) for f in np.argsort(C[0] + C[-1])[:12]), key=lambda x: x[1])
            def smooth(v):
                z0 = np.unwrap(v, period=360); s_ = z0.copy()
                for _ in range(2): z = np.r_[s_[-2], s_, s_[1]] if loop else np.r_[s_[0], s_, s_[-1]]; s_ = (z[:-2] + 2 * z[1:-1] + z[2:]) / 4
                if key == 'draw': s_[0], s_[-1] = z0[0], z0[-1]
                return s_
            s, rh = smooth(PP[P]), smooth(RR[P]); q2, m = go(s, rh); _, x = S.cost(m, calm, held); bad = ((x['off'] > S.lim) | (over(x['tw'], g['上臂扭']['low'], g['上臂扭']['high']) > 0) | (x['sh'] > g['肩轉']['high'])).sum()
            jt = D((m['A'][:-1].inv() * m['A'][1:]).magnitude()).max(); far = np.linalg.norm(S.fk(q2)[3] - ident['W'], axis=1).max() * 1000
            print(f"{name} {key} {hand} 超出 {bad0}→{bad}/{N} 列｜肘向差 {off0.max():.0f}→{x['off'].max():.0f}（上限 {S.lim:.0f}）上臂扭 {tw0.min():.0f}～{tw0.max():.0f}→{x['tw'].min():.0f}～{x['tw'].max():.0f} 肩轉 {sh0.max():.0f}→{x['sh'].max():.0f}｜腕 尺偏 {m['d'].min():.0f}～{m['d'].max():.0f} 掌屈 {m['e'].min():.0f}～{m['e'].max():.0f} 肘彎 {m['b'].max():.0f}｜手肘轉 {np.abs(s).max():.0f} 手繞杖 {np.abs(rh).max():.0f} 上臂每列最多 {jt:.0f} 度 手位移 {far:.2f} 公釐", flush=True)
            # 手腕：握著武器要在 23 度內，沒握著照人體範圍；原本就更糟的列不算退步
            wrist = lambda m: np.where(held & (key != 'draw'), np.maximum(abs(m['d']), abs(m['e'])) - 22.6, np.maximum(over(m['d'], -21.5 if calm else -30, 39 if calm else 48), over(m['e'], -61, 61)) - .01); _, was = S.turn(q, np.zeros(N)); fail = ((wrist(m) > 0) & (wrist(m) > wrist(was))).sum()
            if fail: print('   手腕超出', fail, '列，不採用', flush=True); continue
            if '--dry' not in sys.argv and (bad < bad0 or want): q2 = q2 * np.where((q2 * q).sum(-1, keepdims=True) < 0, -1, 1); rows[:, o:o + 16] = np.round(q2.reshape(N, 16) * 16000)
    if '--dry' not in sys.argv: raw.tofile(F); TR.write_text(text[:at] + text[at:].replace(t['v'], hashlib.sha256(raw.tobytes()).hexdigest()[:10], 1))
if __name__ == '__main__': main()
