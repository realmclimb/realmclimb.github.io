"""手轉太快的段落抹平：某一段資料裡，手（相對胸口）在遊戲一格內轉超過 LIMIT 度的地方，前後幾列的手臂角度一起取平均，直到低於上限。
只動太快的那幾列（鐘形權重），其他列與命中時刻不變。evenly.py 管單列突轉，這支管連續幾列都太快。
用法：soften.py bom up:Cheer=每格走幾列 [段=列 …] [--limit=31] [--arm=R|L] [--rows=10-20 只看這幾列] [--joint=1 每個關節也要低於上限]；每格走幾列＝列數×(1/60 秒×播放倍率)/片段長度。之後要重跑 stamp.py、replay.mjs --tour、verify.py。"""
import hashlib, json, re, sys
from pathlib import Path
import numpy as np
from scipy.spatial.transform import Rotation as R
HERE = Path(__file__).resolve().parent; TR = HERE.parents[1] / 'animation/weapon_tracks.mjs'; name = sys.argv[1]; O = lambda k, d: next((a.split('=')[1] for a in sys.argv if a.startswith(f'--{k}=')), d); LIMIT, S = float(O('limit', 31)), 4 * (O('arm', 'R') == 'R'); JOINT = float(O('joint', 0)); LO, HI = map(int, O('rows', '0-999').split('-'))
text = TR.read_text(); at = text.index(f'"{name}":'); t = json.JSONDecoder().raw_decode(text[at + len(name) + 3:].lstrip())[0]; w = 34 + 7 * len(t['gear']); F = HERE.parent / f'{name}.bin'; b = np.fromfile(F, '<i2')
for arg in [a for a in sys.argv[2:] if a[0] != '-']:
    key, rate = arg.rsplit('=', 1); rate = float(rate); a, n = t['ranges'][key]; loop = bool(re.search(r'Idle$|WALK$|RUN$|Walking|Strafe|Sword_Block$', key)); Q = b[a * w:(a + n + 1) * w].reshape(-1, w)[:, 4 * S:4 * S + 16].reshape(-1, 4, 4) / 16000.; q0 = Q.copy()
    hand = lambda: np.array([R.from_quat(Q[r]) for r in range(n + 1)], object)
    def turn():      # 每列之間手轉幾度
        H = [R.from_quat(Q[r, 0]) * R.from_quat(Q[r, 1]) * R.from_quat(Q[r, 2]) * R.from_quat(Q[r, 3]) for r in range(n + 1)]; return np.array([max(np.degrees((H[r].inv() * H[r + 1]).magnitude()), JOINT * max(np.degrees((R.from_quat(Q[r, j]).inv() * R.from_quat(Q[r + 1, j])).magnitude()) for j in range(4))) for r in range(n)])
    first = turn() * rate
    if first[LO:HI + 1].max() <= LIMIT: continue
    for step in range(200):
        d = turn() * rate; hot = np.array([r for r in np.where(d > LIMIT)[0] if LO <= r <= HI])
        if not len(hot): break
        p = np.zeros(n + 1)
        for r in hot:
            for k in range(-3, 5):
                j = r + k
                if 0 < j < n: p[j] = max(p[j], 1 - abs(k - .5) / 4.5)
        for r in range(1, n):
            Q[r - 1:r + 2] *= np.where((Q[r - 1:r + 2] * Q[r]).sum(-1, keepdims=True) < 0, -1, 1)
        P = Q.copy(); P[1:-1] = Q[1:-1] + .5 * p[1:-1, None, None] * ((Q[:-2] + Q[2:]) / 2 - Q[1:-1]); Q[:] = P / np.linalg.norm(P, axis=-1, keepdims=True)
    away = max(np.degrees((R.from_quat(Q[r, j]).inv() * R.from_quat(q0[r, j])).magnitude()) for r in range(n + 1) for j in range(4)); c = slice(LO, HI + 1); print(name, key, f'最快 {first[c].max():.1f}@{LO + first[c].argmax()} → {turn()[c].max() * rate:.1f} 度／格，各關節最多改 {away:.1f} 度，{step} 輪')
    v = b[a * w:(a + n + 1) * w].reshape(-1, w); v[:, 4 * S:4 * S + 16] = np.round(Q.reshape(n + 1, 16) * 16000)
b.tofile(F); TR.write_text(text[:at] + text[at:].replace(t['v'], hashlib.sha256(b.tobytes()).hexdigest()[:10], 1))
