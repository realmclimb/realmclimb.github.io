"""手肘自然度：手（連同武器）完全不動，只讓手肘繞「肩—手腕」軸轉到自然的位置，上臂、前臂的自轉照手肘的彎曲面重算。武器軌跡與已經清掉的穿插都不變。
自然與否照原生 Meshy 揮劍片段：手在同一個位置時肘尖朝哪、上臂最多扭幾度（test/hero/arm_natural.mjs 量出來的範圍）。整段一起求（動態規劃），手肘不會中途翻到另一邊。
用法：elbow.py 原生資料目錄 stm [up:MH_A1 …|超標的全部] [--hand=R|L] [--dry]。原生資料：node test/hero/arm_natural.mjs dump 目錄。
改完重跑 stamp.py、weapon_joints.test.mjs、replay.mjs --tour＋verify.py。盾綁在前臂上，劍盾的左手不能這樣轉（會自動略過）。"""
import hashlib, json, re, sys
from pathlib import Path
import numpy as np
from scipy.spatial.transform import Rotation as R
from arm import BINDP, HINGE
HERE = Path(__file__).resolve().parent; TR = HERE.parents[1] / 'animation/weapon_tracks.mjs'; Y = np.array([0, 1., 0]); D = np.degrees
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
    def turn(s, q, phi):
        """手肘轉 phi 度之後的四節與評分用的量"""
        c, S, E, W, H, up = s.fk(q); ax = nz(W - S); C = S + ax * dot(E - S, ax)[:, None]; e = R.from_rotvec(ax * np.radians(phi)[:, None]).apply(E - C); E2 = C + e; u = nz(E2 - S); f = nz(W - E2); b = ang(u, f); n = np.cross(u, f)
        old = R.from_rotvec(ax * np.radians(phi)[:, None]).apply(up.apply(s.h[0])); w = np.clip((b - 4) / 12, 0, 1)[:, None]; n = nz(nz(n) * w + nz(old) * (1 - w))      # 手臂快伸直時彎曲面不準，沿用原本的
        A = basis(u, n, s.h[0]); cr = np.cross(n, u); br = np.radians(b); t0 = nz(cr * np.cos(br)[:, None] - u * np.sin(br)[:, None]); med = n * s.k; th = H.apply([0, 0, 1.]); y2 = H.apply(Y); d = np.arcsin(np.clip(dot(th, f), -1, 1)); t = nz(th - f * np.sin(d)[:, None]); p = np.arctan2(dot(t, med), dot(t, t0))
        y = f * np.cos(d)[:, None] - t * np.sin(d)[:, None]; palm = -s.k * np.cross(th, y); bend = np.arctan2(dot(y2, palm), dot(y2, y)); tau = .5 * (p - np.radians(BINDP)); F = basis(f, np.cross(f, t0 * np.cos(tau)[:, None] + med * np.sin(tau)[:, None]), s.h[1])
        qa, qf, qh = c.inv() * A, A.inv() * F, F.inv() * H; return np.stack((q[:, 0], qa.as_quat(), qf.as_quat(), qh.as_quat()), 1), dict(E=E2, S=S, W=W, u=u, b=b, d=D(d), e=D(bend), p=D(p), qa=qa, qf=qf, qh=qh, A=A)
    def off(s, m):      # 肘尖和「手在差不多位置的原生姿勢」差幾度；離得遠的原生姿勢要扣分
        fl = np.array([s.k, 1, 1]); reach = np.linalg.norm(s.L[2]) + np.linalg.norm(s.L[3]); hp = (m['W'] - m['S']) / reach * fl; ax = nz(m['W'] - m['S']); e = m['E'] - m['S']; e = nz(e - ax * dot(e, ax)[:, None]) * fl; out = np.empty(len(hp))
        for i in range(0, len(hp), 2000): out[i:i + 2000] = (D(np.arccos(np.clip(e[i:i + 2000] @ s.dir.T, -1, 1))) + 260 * np.maximum(0, np.linalg.norm(hp[i:i + 2000, None] - s.pos[None], axis=2) - .12)).min(1)
        return np.where(m['b'] < 20, out * np.clip(m['b'] / 20, 0, 1), out)
    def cost(s, m, calm):
        g = s.rng; lo = lambda k: g[k]['low']; hi = lambda k: g[k]['high']; tw = twist(s.rest['Arm'], m['qa'], s.k); fw = twist(s.rest['ForeArm'], m['qf'], s.k) + twist(s.rest['Hand'], m['qh'], s.k); fw = (fw + 540) % 360 - 180; sh = D((s.rest['Arm'].inv() * m['qa']).magnitude()); off = s.off(m)
        x = m['E'] * [1, 0, 1] - [0, 0, -.01]; mid = (m['E'] * .6 + m['W'] * .4) * [1, 0, 1] - [0, 0, -.01]; body = np.maximum(0, .125 - np.linalg.norm(x, axis=1)) + np.maximum(0, .125 - np.linalg.norm(mid, axis=1)) * (m['E'][:, 1] < .12)
        return .12 * off + 1.6 * np.maximum(0, off - .8 * s.lim) + 1.2 * over(tw, lo('上臂扭') + 6, hi('上臂扭') - 4) + .8 * np.maximum(0, sh - hi('肩轉') + 5) + .3 * over(fw, lo('前腕扭') + 10, hi('前腕扭') - 10) + 6 * over(m['d'], -19 if calm else -27, 36 if calm else 44) + 6 * over(m['e'], -55, 55) + 400 * body, dict(off=off, tw=tw, sh=sh)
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
            C = np.empty((N, len(PH))); A = np.empty((N, len(PH), 3, 3))
            for j, ph in enumerate(PH): _, m = S.turn(q, np.full(N, ph)); C[:, j], _ = S.cost(m, calm); A[:, j] = m['A'].as_matrix()
            C += .02 * np.abs(PH)[None]
            if key == 'draw': C[0] += .8 * np.abs(PH); C[-1] += .8 * np.abs(PH)      # 兩端接著平時的姿勢，不能改
            step = [.012 * D(np.arccos(np.clip((np.einsum('aij,bij->ab', A[i], A[i + 1]) - 1) / 2, -1, 1))) ** 2 for i in range(N - 1)]
            def dp(first=None):
                T = C[0].copy() if first is None else np.where(np.arange(len(PH)) == first, C[0], 1e9); B = []
                for i in range(1, N): X = T[:, None] + step[i - 1]; B.append(X.argmin(0)); T = X.min(0) + C[i]
                j = int(T.argmin()) if first is None else first; P = [j]
                for b in B[::-1]: P.append(int(b[P[-1]]))
                return P[::-1], T[j]
            P, _ = dp()
            if loop: P, _ = min((dp(f) for f in sorted(set(np.argsort(C[0] + C[-1])[:10]))), key=lambda x: x[1])
            ph = np.unwrap(PH[P], period=360); s = ph.copy()
            for _ in range(2): z = np.r_[s[-2], s, s[1]] if loop else np.r_[s[0], s, s[-1]]; s = (z[:-2] + 2 * z[1:-1] + z[2:]) / 4
            if key == 'draw': s[0], s[-1] = ph[0], ph[-1]
            q2, m = S.turn(q, s); _, x = S.cost(m, calm); bad = ((x['off'] > S.lim) | (over(x['tw'], g['上臂扭']['low'], g['上臂扭']['high']) > 0) | (x['sh'] > g['肩轉']['high'])).sum()
            jt = D((R.from_matrix(m['A'].as_matrix()[:-1]).inv() * m['A'][1:]).magnitude()).max(); far = np.linalg.norm(S.fk(q2)[3] - ident['W'], axis=1).max() * 1000
            print(f"{name} {key} {hand} 超出 {bad0}→{bad}/{N} 列｜肘向差 {off0.max():.0f}→{x['off'].max():.0f}（上限 {S.lim:.0f}）上臂扭 {tw0.min():.0f}～{tw0.max():.0f}→{x['tw'].min():.0f}～{x['tw'].max():.0f} 肩轉 {sh0.max():.0f}→{x['sh'].max():.0f}｜腕 尺偏 {m['d'].min():.0f}～{m['d'].max():.0f} 掌屈 {m['e'].min():.0f}～{m['e'].max():.0f} 肘彎 {m['b'].max():.0f}｜手肘轉 {np.abs(s).max():.0f} 上臂每列最多 {jt:.0f} 度 手位移 {far:.2f} 公釐", flush=True)
            if '--dry' not in sys.argv and (bad < bad0 or want): q2 = q2 * np.where((q2 * q).sum(-1, keepdims=True) < 0, -1, 1); rows[:, o:o + 16] = np.round(q2.reshape(N, 16) * 16000)
    if '--dry' not in sys.argv: raw.tofile(F); TR.write_text(text[:at] + text[at:].replace(t['v'], hashlib.sha256(raw.tobytes()).hexdigest()[:10], 1))
if __name__ == '__main__': main()
