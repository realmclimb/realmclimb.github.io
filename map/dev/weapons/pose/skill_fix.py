"""崩山斬解完之後的小修與細查。整段重解會牽動每一格，剩一兩格不合格時用這裡的動作只動那幾格（前後平順遞減）。
用法：[CLIP=GS_SWEEP] skill_fix.py 工作目錄/a m|f 動作 參數…　　CLIP 不寫就是 GS_CRAG
  elbow R|L 中心格 寬 度        手不動，手肘繞「肩到手」轉
  knee L|R 中心格 寬 度         腳不動，膝蓋往外轉（讓開前臂）
  sword 中心格 寬 右移公尺 倒度 仰度   整把劍連兩手
  grip                         左掌貼回柄上（離柄超過 12.5 mm 的格）
  hand R|L 中心格 寬 右左 上下 前後   手和刀整個平移（公尺），朝向不變
  retime 秒 提前 秒 提前 …      只改時間：第「秒」改播原本早「提前」秒的姿勢（正值＝動作往後延），中間平順過渡，頭尾不動
  check                        劍對全身、前臂與手對軀幹和腿，1 mm 起報
12-24 定案的順序：skill_gs.py m、m 再修、elbow R 27 1.3 8、grip、sword 30 .35 0 0 -2、knee L 37 6 18；
                  skill_gs.py f、f 再修、sword 21.5 2.4 .03 6 0、sword 30 .35 0 0 -2、knee L 37 3 4、sword 24 1.6 0 -2 3"""
import os, sys
import skill_gs as G
from skill_pose import *
NAME = os.environ.get('CLIP', 'GS_CRAG')
WIDE = {**FREE, **{x: (-181, 181) for x in ('φ', 'a', 'r')}, 'p': (-108, 108)}


class Take:
    def __init__(self, src, sex): self.src, self.sex = src, sex; self.A = Actor(src, CLIPS[NAME][0], sex); self.F = [dict(zip(self.A.bones, w.astype(float))) for w in np.load(f'{src}/{NAME}_{sex}.npy')]
    def read(self, W): return {s: unread(W, s, self.sex) for s in 'LR'}
    def gap(self, W): return 0. if self.A.kind == 'tw' else float(np.linalg.norm(E.palm(W['LeftHand'], 'L') - E.palm(W['RightHand'], 'R') - W['RightHand'][:3, 2] * G.GAP))
    def save(self):
        A, F = self.A, self.F; np.save(f'{self.src}/{NAME}_{self.sex}.npy', np.array([[W[b] for b in A.bones] for W in F], np.float32))
        json.dump([[float(v) for s in ('Left', 'Right') for b in ('Shoulder', 'Arm', 'ForeArm', 'Hand') for v in r[s + b]] for r in (local(A, W)[0] for W in F)], open(f'{self.src}/rows_{NAME}_{self.sex}.json', 'w')); print('左掌離柄最多', round(max(map(self.gap, F)), 4), '手腕', *G.wrists([self.read(W) for W in F]))
    def elbow(self, s, c, wide, deg):
        n = E.SIDE[s][0]; o = 'L' if s == 'R' else 'R'
        for i, W in enumerate(self.F):
            a = float(deg) * np.exp(-((i - float(c)) / float(wide)) ** 2 / 2)
            if abs(a) < .3: continue
            q = self.read(W); S, e, H = W[n + 'Arm'][:3, 3], W[n + 'ForeArm'][:3, 3], W[n + 'Hand']; to = S + Rotation.from_rotvec(E.nz(H[:3, 3] - S) * np.radians(a)).apply(e - S)
            r = E.solve(W, self.sex, q, s, lambda X: np.concatenate(((X[s][:3, :3] - H[:3, :3]).ravel() * 4, (X[s][:3, 3] - H[:3, 3]) * 20, (X[s + 'e'] - to) * 12)), keep=.004, limit=WIDE, rounds=30)[0]; self.F[i] = E.put(W, {**r, o: q[o]}, self.sex)
    def knee(self, s, c, wide, deg):
        n, k = E.SIDE[s]
        for i, W in enumerate(self.F):
            a = float(deg) * np.exp(-(abs(i - float(c)) / float(wide)) ** 4)
            if a < .2: continue
            h, kn = W[n + 'UpLeg'][:3, 3].copy(), W[n + 'Leg'][:3, 3]; R_ = Rotation.from_rotvec(E.nz(W[n + 'Foot'][:3, 3] - h) * np.radians(a)).as_matrix()
            if (R_ @ (kn - h) - (kn - h))[0] * k < 0: R_ = R_.T
            M = E.mat(R_, h - R_ @ h); foot = E.under(self.A, W, n + 'Foot')
            for b in E.under(self.A, W, n + 'UpLeg'):
                if b not in foot: W[b] = M @ W[b]
    def sword(self, c, wide, move, tilt, pitch):
        for i, W in enumerate(self.F):
            k = float(np.exp(-((i - float(c)) / float(wide)) ** 2 / 2))
            if k < .05: continue
            q = self.read(W); R0 = W['RightHand']; turn = E.tip(float(pitch) * k) @ E.rz(float(tilt) * k); d = turn @ R0[:3, 2]; p = E.palm(R0, 'R') + np.array((-float(move) * k, 0, 0)); eR, eL = W['RightForeArm'][:3, 3], W['LeftForeArm'][:3, 3]; L0, RR = turn @ W['LeftHand'][:3, :3], turn @ R0[:3, :3]
            q = E.solve(W, self.sex, q, 'LR', lambda H: np.concatenate(((E.palm(H['R'], 'R') - p) * 8, (H['R'][:3, 2] - d) * 5, (H['R'][:3, :3] - RR).ravel() * .6, (E.palm(H['L'], 'L') - E.palm(H['R'], 'R') - H['R'][:3, 2] * G.GAP) * 20, (H['L'][:3, :3] - L0).ravel() * .6, (H['Re'] - eR) * 1.5, (H['Le'] - eL) * 1.5)), keep=.02, limit=WIDE, rounds=40)[0]; self.F[i] = E.put(W, q, self.sex)
    def grip(self):
        for i, W in enumerate(self.F):
            if self.gap(W) <= .0125: continue
            q = self.read(W); g = W['RightHand']; p = E.palm(g, 'R') + g[:3, 2] * G.GAP; L0 = W['LeftHand'][:3, :3]
            r = E.solve(W, self.sex, q, 'L', lambda H: np.concatenate(((E.palm(H['L'], 'L') - p) * 20, (H['L'][:3, :3] - L0).ravel() * .5)), keep=.05, limit=WIDE, rounds=20)[0]; self.F[i] = E.put(W, {**r, 'R': q['R']}, self.sex)
    def hand(self, s, c, wide, x, y, z):
        for i, W in enumerate(self.F):
            a = np.exp(-(abs(i - float(c)) / float(wide)) ** 4)
            if a < .02: continue
            q = self.read(W); n = E.SIDE[s][0]; H, e = W[n + 'Hand'], W[n + 'ForeArm'][:3, 3]; to = H[:3, 3] + np.array((float(x), float(y), float(z))) * a
            r = E.solve(W, self.sex, q, s, lambda X: np.concatenate(((X[s][:3, :3] - H[:3, :3]).ravel() * 4, (X[s][:3, 3] - to) * 25, (X[s + 'e'] - e) * 1.)), keep=.01, limit=WIDE, rounds=30)[0]; self.F[i] = E.put(W, {**q, s: r[s]}, self.sex)
    def retime(self, *arg):
        from scipy.interpolate import PchipInterpolator
        n = len(self.F); T = np.arange(n) / 60; p = [(0., 0.)] + sorted(zip(map(float, arg[::2]), map(float, arg[1::2]))) + [(T[-1], 0.)]; at = (T - PchipInterpolator(*zip(*p))(T)) * 60; L = [local(self.A, W) for W in self.F]; out = []
        for x in at:
            i = int(min(max(x, 0), n - 1.001)); f = x - i; (qa, ha), (qb, hb) = L[i], L[i + 1]; q = {}
            for b in qa: a = Rotation.from_quat(qa[b]); q[b] = (a * Rotation.from_rotvec((a.inv() * Rotation.from_quat(qb[b])).as_rotvec() * f)).as_quat()
            out.append(world(self.A, q, ha + (hb - ha) * f))
        self.F = out
    def check(self):
        from scipy.spatial import cKDTree
        m = self.A.model; p, _, t, si, sw, B, inv = m.skin[0]; part = np.array(B)[si[np.arange(len(si)), sw.argmax(1)]]; core = np.isin(part, ['Hips', 'Spine', 'Spine1', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'Head']); limb = np.array(['ForeArm' in x or 'Hand' in x for x in part]); arms = {par: q @ l[:3, :3].T + l[:3, 3] for q, _, _, par, l, _ in m.rigid if par.startswith('trial-')}; arms = {k: v[(v[:, 2] > .1) | (v[:, 2] < (-.2 if 'sword' in k else -9))] for k, v in arms.items()}; bad = {}
        for i, W in enumerate(self.F):
            M = np.array([ras.unit(W[b]) @ j for b, j in zip(B, inv)]); q = np.einsum('vkij,vj->vki', M[si][:, :, :3, :3], p) + M[si][:, :, :3, 3]; q = (q * sw[..., None]).sum(1) / np.maximum(1e-6, sw.sum(1))[:, None]; n = np.zeros_like(q); f = np.cross(q[t[:, 1]] - q[t[:, 0]], q[t[:, 2]] - q[t[:, 0]]); [np.add.at(n, t[:, j], f) for j in range(3)]; n /= np.maximum(1e-12, np.linalg.norm(n, axis=1))[:, None]; tree = cKDTree(q[core]); G_ = self.A.gear(W)
            for name, x in (('手臂', q[limb]), *((k, v @ G_[k][:3, :3].T + G_[k][:3, 3]) for k, v in arms.items())):
                d, j = tree.query(x, distance_upper_bound=.05); ok = np.isfinite(d)
                if ok.any() and (s := ((x[ok] - q[core][j[ok]]) * n[core][j[ok]]).sum(1)).min() < -.001: bad[i, name] = f'{-s.min() * 1000:.1f} mm {part[core][j[ok][s.argmin()]]}'
        print(self.sex, '穿進身體', bad or '0'); return not bad


if __name__ == '__main__':
    src, sex, act, *arg = sys.argv[1:]; T = Take(src, sex); ok = getattr(T, act)(*arg)
    if act == 'check': sys.exit(0 if ok else 1)
    T.save()
