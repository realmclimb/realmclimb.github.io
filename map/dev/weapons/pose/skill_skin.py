"""肩、腋下、肘、腕的皮膚有沒有凹下去（製作人 12-24 在雙手劍上指出）。arm_natural 只量手臂四段的平均粗細，肩、腋下、手腕不在裡面，也看不到局部的坑。
用法：skill_skin.py 工作目錄/a capture目錄 片段名… [npy]　　預設讀 c/skill020.json，寫 npy 讀工作目錄裡還沒匯出的
量三件事，標準都由原生 Meshy 揮劍片段（同一個身體）量出來，不寫死：
  凹　每個皮膚點比四周（約 3 公分內）低多少公釐，扣掉靜止時本來的樣子；取該部位最凹的 2%
  扁　該部位皮膚離骨頭的距離 ÷ 靜止時，取最扁的 5%
  肘　命中前後兩格，肘在肩前後多少（胸口座標，÷上臂長）；命中時不可落到肩後
原生每一格都量，取第 99（扁取第 1）百分位當上限；結束碼 1＝有超出"""
import os, sys
from skill_pose import *
from scipy.spatial import cKDTree
HIT = {'GS_CRAG': (.52, .52), 'GS_SWEEP': (.36, .36), 'TW_CROSS': (.18, .32), 'TW_FLOW': (.28, .28)}      # 右手、左手各自的命中秒數
SWING = ('MH_A1', 'MH_A2', 'MH_A3', 'MH_HV', 'MH_THRUST', 'MH_JUDGE', 'MH_REAP', 'MH_SPIN', 'MH_TURN', 'MH_B1', 'MH_B2', 'MH_C1', 'MH_C2')


class Skin:
    def __init__(self, A):
        self.A = A; m = A.model; p, _, tri, si, sw, B, inv = m.skin[0]; key, at, back = np.unique(p.round(5), axis=0, return_index=True, return_inverse=True); back = back.ravel(); self.p, self.si, self.sw, self.B, self.inv = p[at], si[at], sw[at], B, inv; self.sw = self.sw / np.maximum(1e-6, self.sw.sum(1))[:, None]
        bind = {b: np.linalg.inv(i) for b, i in zip(B, inv)}; self.rest = self.pose(bind); n = len(self.p); tri = back[tri]; near = [set() for _ in range(n)]
        for a, b, c in tri: near[a] |= {b, c}; near[b] |= {a, c}; near[c] |= {a, b}
        self.tri = tri; self.zone = {}; J = lambda s, b: bind[s + b][:3, 3]
        for s, side in (('Right', '右'), ('Left', '左')):
            S, F, H = J(s, 'Arm'), J(s, 'ForeArm'), J(s, 'Hand'); u = nz(F - S); own = np.array([x.startswith(s) and ('Arm' in x or 'Hand' in x or 'Shoulder' in x) or x == 'Spine2' for x in B])[self.si[np.arange(n), self.sw.argmax(1)]]
            d = np.linalg.norm(self.rest - S, axis=1); under = (self.rest - S) @ (0, 1, 0) < -.02      # 靜止是平舉或斜垂，肩關節下方就是腋下
            self.zone.update({side + '肩': np.where(own & (d < .10) & ~under)[0], side + '腋下': np.where(own & (d < .11) & under)[0], side + '肘': np.where(own & (np.linalg.norm(self.rest - F, axis=1) < .07))[0], side + '腕': np.where(own & (np.linalg.norm(self.rest - H, axis=1) < .05))[0]})
        digit = np.array([x.startswith(('LeftHand', 'RightHand')) and not x.endswith('Hand') for x in B]); digit = (self.sw * digit[self.si]).sum(1) > .1      # 指根跟著握拳轉，不是手腕的事
        fore = (self.sw * np.array([x.endswith('ForeArm') for x in B])[self.si]).sum(1)      # 腕＝同時跟著前臂與手掌的那一圈；純粹跟手掌的是掌心，握柄時本來就凹
        for side in '右左': k = side + '腕'; self.zone[k] = self.zone[k][fore[self.zone[k]] > .05]
        # 四周＝三圈鄰點裡離 1～3.5 公分的
        self.ring = {}
        for k in np.unique(np.concatenate(list(self.zone.values()))):
            R = {k}
            for _ in range(3): R |= set().union(*(near[i] for i in R))
            R = np.array(sorted(R - {k})); d = np.linalg.norm(self.rest[R] - self.rest[k], axis=1); R = R[(d > .008) & (d < .035)]
            if len(R) >= 5 and not digit[k] and digit[R].mean() < .1: self.ring[k] = R
        self.zone = {z: np.array([k for k in v if k in self.ring]) for z, v in self.zone.items()}; self.bones = {side + z: [s + b for b in L] for s, side in (('Right', '右'), ('Left', '左')) for z, L in (('肩', ('Shoulder', 'Arm', 'ForeArm')), ('腋下', ('Shoulder', 'Arm', 'ForeArm')), ('肘', ('Arm', 'ForeArm', 'Hand')), ('腕', ('ForeArm', 'Hand')))}
        self.bind = bind; self.base = {z: self.shape(z, self.rest, self.normal(self.rest), bind) for z in self.zone}
    def pose(self, W): M = np.array([ras.unit(W[b]) @ i for b, i in zip(self.B, self.inv)]); q = np.einsum('vkij,vj->vki', M[self.si][:, :, :3, :3], self.p) + M[self.si][:, :, :3, 3]; return (q * self.sw[..., None]).sum(1)
    def normal(self, q):
        n = np.zeros_like(q); f = np.cross(q[self.tri[:, 1]] - q[self.tri[:, 0]], q[self.tri[:, 2]] - q[self.tri[:, 0]]); [np.add.at(n, self.tri[:, j], f) for j in range(3)]; return n / np.maximum(1e-12, np.linalg.norm(n, axis=1))[:, None]
    def shape(self, z, q, n, W):
        v = self.zone[z]; low = np.array([(q[self.ring[k]].mean(0) - q[k]) @ n[k] for k in v]) * 1000; P = [W[b][:3, 3] for b in self.bones[z]]; d = np.full(len(v), 9.)
        for a, b in zip(P, P[1:]): t = np.clip((q[v] - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)[:, None]; d = np.minimum(d, np.linalg.norm(q[v] - a - (b - a) * t, axis=1))
        return low, d
    def frame(self, W):
        W = {k: v for k, v in W.items() if not k.startswith('_')}; q = self.pose(W); n = self.normal(q); out = {}
        for z in self.zone: low, d = self.shape(z, q, n, W); b = self.base[z]; out[z + '凹'] = float(np.percentile(low - np.maximum(0, b[0]), 98)); out[z + '扁'] = float(np.percentile(d / np.maximum(.004, b[1]), 5))
        for s, side in (('Right', '右'), ('Left', '左')): e = W[s + 'ForeArm'][:3, 3] - W[s + 'Arm'][:3, 3]; out[side + '肘'] = float(e @ W['Spine2'][:3, 2] / np.linalg.norm(e))
        return out


def native(K, N):
    """原生揮劍片段逐格量；左右手合在一起當標準"""
    L = []
    for c in SWING:
        if c in N.clips and 'frames' in N.clips[c]: L += [K.frame({**K.A.W0, **{b: ras.unit(ras.M4(m)) for b, m in zip(N.names, f)}}) for f in N.clips[c]['frames'][::2]]
    top = {}
    for z in ('肩', '腋下', '肘', '腕'):
        for k, p in (('凹', 99), ('扁', 1)): top[z + k] = float(np.percentile([r[s + z + k] for r in L for s in '右左'], p))
    return top, len(L)


if __name__ == '__main__':
    from skill_body import frames
    src, clips, *names = sys.argv[1:]; npy = 'npy' in names; names = [n for n in names if n != 'npy']; bad = 0
    for sex in (os.environ.get('SEX') or 'mf'):
        ready = {}
        for name in names:
            kind = CLIPS[name][0]
            if kind not in ready: A = Actor(src, kind, sex); K = Skin(A); ready[kind] = (A, K, *native(K, Native(A, src, clips)))
            A, K, top, n = ready[kind]; R = [K.frame(W) for W in frames(A, src, name, npy)]; say = []
            for z in ('肩', '腋下', '肘', '腕'):
                for k in '凹扁':
                    for s in '右左':
                        v = np.array([r[s + z + k] for r in R]); over = np.where(v > top[z + k] if k == '凹' else v < top[z + k])[0]; w = v.max() if k == '凹' else v.min(); bad += len(over); say.append(f'{"✗" if len(over) else "✓"}{s}{z}{k} {w:.2f}/{top[z + k]:.2f}' + (f'（{len(over)} 格：{",".join(map(str, over[:12]))}）' if len(over) else ''))
            for s, h in zip('右左', HIT[name]): i = round(h * 60); v = min(R[j][s + '肘'] for j in range(i - 1, i + 2)); bad += v < 0; say.append(f'{"✗" if v < 0 else "✓"}{s}肘命中時在肩前 {v:.2f}')
            print(name, sex, f'（原生 {n} 格）', '　'.join(say), flush=True)
    sys.exit(1 if bad else 0)
