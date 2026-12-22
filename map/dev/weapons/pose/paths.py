"""軌跡檢查：手腕與武器尖端走的路線有沒有急折、停頓、抖動，出招收回待機順不順。用法（系統 Python）：paths.py 暫存目錄 shm 武器=尖端公尺 …（例 trial-sword=.76）
讀 solve.py 存的姿勢。路線換到骨盆位置（不轉），與原動作同一隻手比較。"""
import glob, os, pickle, sys, types
import numpy as np
sys.dont_write_bytecode = True
tmp, name, *arg = sys.argv[1:]; tips = {a.split('=')[0]: float(a.split('=')[1]) for a in arg}; fmt = lambda v: '、'.join(v) or '無'
DUR = dict(line.split('=') for line in open(f'{tmp}/{name}.dur').read().split())
def kinks(P, fps):
    """速度夠快卻在一格內急轉的地方；另回傳最大加速度（公尺／秒²）"""
    v = np.diff(P, axis=0) * fps; s = np.linalg.norm(v, axis=1); out = []
    for i in range(len(v) - 1):
        if min(s[i], s[i + 1]) > 1.2:
            a = np.degrees(np.arccos(np.clip(v[i] @ v[i + 1] / s[i] / s[i + 1], -1, 1)))
            if a > 55: out.append((i + 1, round(a)))
    acc = np.linalg.norm(np.diff(v, axis=0), axis=1) * fps; jit = 0
    for i in range(1, len(acc)): jit += (np.diff(v, axis=0)[i] @ np.diff(v, axis=0)[i - 1] < 0) and min(acc[i], acc[i - 1]) > 60      # 加速度來回翻轉＝抖動
    return out, float(acc.max()) if len(acc) else 0, int(jit)
bad = 0
for f in sorted(glob.glob(f'{tmp}/{name}_*')):
    key = os.path.basename(f)[4:]
    if key.startswith('dn'): continue
    L = pickle.load(open(f, 'rb')); fps = (len(L) - 1) / float(DUR[key]); out = []
    for g, tip in tips.items():
        for lab, d in (('手', 0), ('尖', tip)):
            P = np.array([p['gear'][g][1][:3, 3] + p['gear'][g][1][:3, 2] * d - p['W']['Hips'][:3, 3] for p in L if p['gear'].get(g)]); k, acc, jit = kinks(P, fps)
            side = next((p['gear'][g][0] for p in L if p['gear'][g][0]), 'R'); m = 1 if side == 'L' else -1
            O = np.array([p['orig'][side][:3, 3] + p['orig'][side][:3, :3] @ (np.array((.046 * m, .084, -.017)) + (0, 0, d)) - p['W']['Hips'][:3, 3] for p in L]); k0, acc0, jit0 = kinks(O, fps)
            if key != 'draw': k = [x for x in k if not any(abs(x[0] - y[0]) < 3 and x[1] < y[1] + 40 for y in k0)]      # 原動作本來就有的折返（蓄力轉出招）不算
            if k or jit > max(1, jit0): out.append(f'{g[6:]}{lab} 急折（格, 度）{k} 抖動 {jit} 次 最大加速度 {acc:.0f}（原 {acc0:.0f}）')
    bad += bool(out); print(key, '；'.join(out) or '平順')
print('有問題的段數', bad)
