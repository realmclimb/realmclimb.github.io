"""所有新招交件前必過：兩手、兩前臂、兩上臂、兩把武器，有沒有哪一格在軀幹、頭、兩腿裡面。不分武器。
用法：skill_body.py 工作目錄/a [片段名…] [npy]     片段名不寫就是全部；預設讀 c/skill020.json（遊戲用的那一份），寫 npy 就讀工作目錄裡還沒匯出的
量法：身體去掉手臂後的皮膚當封閉外殼，從點往三個方向打射線，兩次以上穿過單數層就是在裡面；深度＝離表面最近距離。
頭髮是一片片的殼，不封閉，改看最近表面的法線。
上臂只列出、不判定：腋下皮膚本來就擠在一起，外殼在肩膀又是開口，連戰鬥站姿都量到 2 公分，只能拿來和已通過的招比。
其餘部位超過 1 公釐就是不合格，結束碼 1"""
import sys
from skill_pose import *
from scipy.spatial import cKDTree
RAYS = [np.array(v) / np.linalg.norm(v) for v in ((.31, .2, .93), (-.8, .33, .5), (.1, -.35, -.93))]


def odd(P, V):
    """每個點往三個方向穿過單數層的次數"""
    a = V[:, 0]; e1, e2 = V[:, 1] - a, V[:, 2] - a; vote = np.zeros(len(P), int)
    for d in RAYS:
        h = np.cross(d, e2); det = (e1 * h).sum(1); ok = np.abs(det) > 1e-13; k = np.where(ok, det, 1)
        for i in range(0, len(P), 64):
            s = P[i:i + 64, None] - a; u = (s * h).sum(2) / k; q = np.cross(s, e1); v = (q @ d) / k; r = (e2 * q).sum(2) / k; vote[i:i + 64] += (ok & (u >= 0) & (v >= 0) & (u + v <= 1) & (r > 1e-7)).sum(1) % 2
    return vote


class Audit:
    def __init__(self, A):
        self.A = A; m = A.model; self.p, _, self.t, self.si, self.sw, self.B, self.inv = m.skin[0]; part = np.array(self.B)[self.si[np.arange(len(self.si)), self.sw.argmax(1)]]; self.part = part
        arm = np.array(['Arm' in x or 'Hand' in x or 'Shoulder' in x for x in part]); self.shell = self.t[~arm[self.t].any(1)]; self.core = np.where(~arm)[0]
        self.limb = {s + n: np.where([x.startswith(e) and k(x[len(e):]) for x in part])[0] for s, e in (('右', 'Right'), ('左', 'Left')) for n, k in (('手', lambda x: x.startswith('Hand')), ('前臂', lambda x: x == 'ForeArm'), ('上臂', lambda x: x == 'Arm'))}
        self.gear = {g: v[(v[:, 2] > .1) | (v[:, 2] < (-.2 if 'sword' in g else -9))] for q, _, _, g, l, _ in m.rigid if g.startswith('trial-') for v in [q @ l[:3, :3].T + l[:3, 3]]}
        self.hair = [(q, t, ras.N(g), l) for q, _, t, g, l, _ in m.rigid if not g.startswith('trial-')]
    def frame(self, W):
        W = self.A.model.fist({k: v for k, v in W.items() if not k.startswith('_')}, (1, 1))      # 遊戲裡兩手都握著柄；片段不含手指
        M = np.array([ras.unit(W[b]) @ j for b, j in zip(self.B, self.inv)]); q = np.einsum('vkij,vj->vki', M[self.si][:, :, :3, :3], self.p) + M[self.si][:, :, :3, 3]; q = (q * self.sw[..., None]).sum(1) / np.maximum(1e-6, self.sw.sum(1))[:, None]
        V = q[self.shell]; fn = np.cross(V[:, 1] - V[:, 0], V[:, 2] - V[:, 0]); N_ = np.zeros_like(q); [np.add.at(N_, self.shell[:, j], fn) for j in range(3)]; N_ = N_[self.core] / np.maximum(1e-12, np.linalg.norm(N_[self.core], axis=1))[:, None]; tree = cKDTree(q[self.core]); out = {}; G = self.A.gear(W); pts = {k: q[i] for k, i in self.limb.items()}
        for s, e in (('右', 'Right'), ('左', 'Left')): pts[s + '上臂'] = pts[s + '上臂'][np.linalg.norm(pts[s + '上臂'] - W[e + 'Arm'][:3, 3], axis=1) > .09]
        for g, v in self.gear.items(): pts[{'trial-sword': '劍', 'trial-right': '右刀', 'trial-left': '左刀'}[g]] = v @ G[g][:3, :3].T + G[g][:3, 3]
        H = []
        for v, t, b, l in self.hair: w = ras.unit(W[b]) @ l; x = v @ w[:3, :3].T + w[:3, 3]; n = np.zeros_like(x); f = np.cross(x[t[:, 1]] - x[t[:, 0]], x[t[:, 2]] - x[t[:, 0]]); [np.add.at(n, t[:, j], f) for j in range(3)]; H.append((cKDTree(x), x, n / np.maximum(1e-12, np.linalg.norm(n, axis=1))[:, None]))
        for k, P in pts.items():
            d, j = tree.query(P); near = np.where((d < .12) & (d > .001) & (((P - q[self.core[j]]) * N_[j]).sum(1) < 0))[0]      # 先用最近表面的法線篩，再打射線確認
            if len(near):
                near = near[np.argsort(d[near])]; near = near[np.unique(np.linspace(0, len(near) - 1, 140).astype(int))]; hit = odd(P[near], V) >= 2
                if hit.any(): i = near[hit][d[near][hit].argmax()]; out[k] = (d[i] * 1000, self.part[self.core[j[i]]])
            for T, x, n in H:
                d, j = T.query(P, distance_upper_bound=.03); ok = np.isfinite(d)
                if ok.any() and (s := ((P[ok] - x[j[ok]]) * n[j[ok]]).sum(1)).min() < -.001 and -s.min() * 1000 > out.get(k, (0,))[0]: out[k] = (-s.min() * 1000, '頭髮')
        return out


def frames(A, src, name, npy):
    if npy: return [dict(zip(A.bones, w.astype(float))) for w in np.load(f'{src}/{name}_{A.sex}.npy')]
    J = json.loads((HERE.parents[2] / 'c/skill020.json').read_text()); C = J['clips'][name][A.sex]; R = np.array(C['rot'], float).reshape(len(J['parts']), -1, 4) * 1e-4; hips = np.array(C['hips'], float).reshape(-1, 3) * 1e-4; rest = local(A, A.W0)[0]; inv = np.linalg.inv(A.hipParent)
    return [world(A, {**rest, **{b: R[k, i] / np.linalg.norm(R[k, i]) for k, b in enumerate(J['parts'])}}, (inv @ np.append(hips[i], 1))[:3]) for i in range(len(hips))]


if __name__ == '__main__':
    src, *names = sys.argv[1:]; npy = 'npy' in names; names = [n for n in names if n != 'npy'] or [n for n in json.loads((HERE.parents[2] / 'c/skill020.json').read_text())['clips']]; bad = 0
    for n in names:
        for sex in 'mf':
            A = Actor(src, CLIPS[n][0], sex); T = Audit(A); L, up = [], {}
            for i, W in enumerate(frames(A, src, n, npy)):
                R = T.frame(W); up.update({i: max(d for k, (d, w) in R.items() if '上臂' in k)} if any('上臂' in k for k in R) else {}); R = {k: v for k, v in R.items() if '上臂' not in k}
                if R: L.append(f'{i}:' + '、'.join(f'{k}→{w} {d:.1f}' for k, (d, w) in R.items()))
            bad += len(L); print(n, sex, '在身體裡（公釐）', ' '.join(L) or '0', f'　（上臂貼胸側 {len(up)} 格，最多 {max(up.values()):.0f}，只供比較）' if up else '', flush=True)
    sys.exit(1 if bad else 0)
