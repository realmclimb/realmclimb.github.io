"""單格跳動檢查（手與武器兩端在角色座標，公分／格）：
跳＝這一格的位移比前、後兩格都大出很多（揮砍是連著好幾格快，不算；頓格前後不算）。抖＝連著兩次折返（左、右、左）；只折返一次是揮到底回頭，不算。原動作的手也這樣就扣掉。
用法：jerk.py 錄影目錄 shm 重播前綴 [門檻手=4] [門檻武器=9] [--all]"""
import json, sys, collections, numpy as np
src, name, pre = sys.argv[1:4]; A = [a for a in sys.argv[4:] if a[0] != '-']; th, tw = float(A[0]) if A else 4, float(A[1]) if len(A) > 1 else 9
J = json.load(open(f'{src}/{name}.tour.json')); R = json.load(open(pre + '.json')); b = np.fromfile(pre + '.bin', 'f4').reshape(-1, R['per']); a = np.memmap(f'{src}/{name}.tour.bin', 'f4', 'r').reshape(-1, J['per'])
nb = len(R['names']); nm = R['names']; tags = R['tags']; n = len(b); dt = a[:, nb * 32 + len(J['gear']) * 16 + 16]
mat = lambda X, k: X[:, k * 16:k * 16 + 16].reshape(-1, 4, 4).transpose(0, 2, 1)
ENDS = {'sword': [(0, 0, .76), (0, 0, -.16)], 'shield': [(.28, 0, .02), (-.28, 0, .02), (0, .28, .02)], 'staff': [(0, 0, .78), (0, 0, -.566)], 'bow': [(0, .57, -.19), (0, -.57, -.19)]}
pts = {'左手': mat(b, nm.index('LeftHand'))[:, :3, 3], '右手': mat(b, nm.index('RightHand'))[:, :3, 3]}; base = {'左手': mat(a, nm.index('LeftHand'))[:, :3, 3], '右手': mat(a, nm.index('RightHand'))[:, :3, 3]}
for i, g in enumerate(R['gear']):
    for k, e in enumerate(ENDS.get(g, [])): M = mat(b, nb + i); pts[f'{g}{k}'] = M[:, :3, 3] + M[:, :3, :3] @ np.array(e)
def spike(P):
    v = np.zeros((n, 3)); v[1:] = np.diff(P, axis=0) * 100; m = np.linalg.norm(v, axis=1); still = dt < .012; pop = np.zeros(n); shake = np.zeros(n)
    pre, nxt = np.r_[0, m[:-1]], np.r_[m[1:], 0]; pop = m - np.maximum(pre, nxt) * 1.25; pop[np.r_[False, still[:-1]] | still | np.r_[still[1:], False]] = 0      # 頓格不算
    dot = np.r_[0, (v[1:] * v[:-1]).sum(1)]; back = dot < -.3 * m * pre; zig = back & np.r_[back[1:], False]; shake[zig] = np.minimum(np.minimum(pre, m), nxt)[zig] * 1.3; return np.maximum(pop, shake), m
B = {k: spike(v)[0] for k, v in base.items()}; ref = np.maximum(B['左手'], B['右手']); out = collections.OrderedDict(); warm = np.array([t[0][0] == '~' for t in tags]); cut = np.zeros(n, bool)
for i, t in enumerate(tags):
    if t[0] == '~~': cut[max(0, i - 2):i + 3] = 1
for k, P in pts.items():
    j, s = spike(P); lim = th if '手' in k else tw
    for i in np.where((j - ref * (1 if '手' in k else 1.6) > lim) & ~warm & ~cut)[0]: out.setdefault((tags[i][0], tags[i - 1][1] + '>' + tags[i][1] if tags[i][1] != tags[i - 1][1] else tags[i][1]), []).append((i, k, j[i], s[i], ref[i]))
print('==', name, '跳動', len({x[0] for l in out.values() for x in l}), '格', len(out), '處')
for (t, m), l in out.items(): w = max(l, key=lambda x: x[2]); print(f'  {t} {m}：{len({x[0] for x in l})} 格（{l[0][0]}～{l[-1][0]}）最大 {w[1]}@{w[0]} 突跳 {w[2]:.0f} 速度 {w[3]:.0f} 原動作 {w[4]:.0f}')
