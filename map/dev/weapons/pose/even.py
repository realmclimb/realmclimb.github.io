"""雙手劍出招的兩臂抹平（系統 Python）：逐格求解時手腕在上下限之間跳，單獨一格折三、四十度。直接改匯出的資料：
哪一格突然轉快就把前後幾格的兩臂抹平，命中前後一格只動一點，手腕留在 20 度內；格數、命中時刻、頭尾不變。左掌離柄的殘差由播放器的 gripClosure 收掉。
用法：even.py gsm,gsf [MH_A1,MH_A2,…]。可以重跑。"""
import hashlib, json, sys
from pathlib import Path
import numpy as np
HERE = Path(__file__).resolve().parent; TRACKS = HERE.parents[1] / 'animation/weapon_tracks.mjs'
HIT = {'MH_A1': .188 / .5, 'MH_A2': .26 / .4667, 'MH_A3': .336 / .7333, 'MH_HV': .657 / 1.1333}
unit = lambda q: q / np.linalg.norm(q, axis=-1, keepdims=True)
def mul(a, b): (x1, y1, z1, w1), (x2, y2, z2, w2) = np.moveaxis(a, -1, 0), np.moveaxis(b, -1, 0); return np.stack((w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2, w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2, w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2, w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2), -1)
def rot(q, v): u, w = q[..., :3], q[..., 3:]; return v + 2 * np.cross(u, np.cross(u, v) + w * v)
def step(q): return np.degrees(2 * np.arccos(np.clip(np.abs((q[1:] * q[:-1]).sum(-1)), 0, 1)))
def quat(m): w = np.sqrt(max(1e-12, 1 + m[0, 0] + m[1, 1] + m[2, 2])) / 2; return np.array((m[2, 1] - m[1, 2], m[0, 2] - m[2, 0], m[1, 0] - m[0, 1], 4 * w * w)) / (4 * w)
def wrist(q, k, lim=np.radians(19.3)):
    """同 weapon_play.mjs 的 wristLimit：尺偏與掌屈夾在上限內"""
    th, y, ax = rot(q, np.array((0, 0, 1.))), rot(q, np.array((0, 1., 0))), np.array((0, 1., 0)); d = np.arcsin(np.clip(th[1], -1, 1)); t = unit(np.array((th[0], 0, th[2]))); n = ax * np.cos(d) - t * np.sin(d); p = np.cross(th, n) * -k; e = np.arctan2(y @ p, y @ n)
    if max(abs(d), abs(e)) <= lim: return q
    d, e = np.clip(d, -lim, lim), np.clip(e, -lim, lim); th = t * np.cos(d) + ax * np.sin(d); n = ax * np.cos(d) - t * np.sin(d); p = np.cross(th, n) * -k; y = n * np.cos(e) + p * np.sin(e); r = quat(np.column_stack((np.cross(y, th), y, th))); return r if r @ q > 0 else -r


def even(R, hit, limit=15, rounds=400):
    n = len(R); Q = unit(R[:, :32].reshape(n, 8, 4))
    for j in range(8):
        for i in range(1, n):
            if Q[i, j] @ Q[i - 1, j] < 0: Q[i, j] *= -1
    for _ in range(rounds):
        s = step(Q).max(1); mean = np.convolve(np.pad(s, 2, mode='edge'), [.25, .25, 0, .25, .25], 'valid'); over = s - mean; over[s < limit] = 0; i = int(over.argmax())
        if over[i] < 4: break
        P = Q.copy()
        for r in (i - 1, i, i + 1, i + 2):
            if not 0 < r < n - 1: continue
            m = (.5 if r in (i, i + 1) else .3) * (.35 if abs(r - hit) < 1 else 1); Q[r] = unit(P[r] * (1 - m) + (P[r - 1] + P[r + 1]) / 2 * m)
            for j, k in ((3, 1), (7, -1)): Q[r, j] = wrist(Q[r, j], k)
    return Q


if __name__ == '__main__':
    head, text = TRACKS.read_text().split('export const tracks = '); T = json.loads(text)
    for name in sys.argv[1].split(','):
        t = T[name]; f = HERE.parent / f'{name}.bin'; old = np.frombuffer(f.read_bytes(), '<i2').copy(); S = lambda Q, g: mul(mul(mul(mul(Q[:, 4], Q[:, 5]), Q[:, 6]), Q[:, 7]), g)
        for c in sys.argv[2].split(',') if len(sys.argv) > 2 else HIT:
            at, n = t['ranges']['up:' + c]; rows = old[at * 41:(at + n + 1) * 41].reshape(-1, 41); R = rows / 16000; Q0 = unit(R[:, :32].reshape(n + 1, 8, 4)); u = HIT.get(c, -9) * n; Q = even(R, u); g = unit(R[:, 37:41]); ax = [rot(S(q, g), np.tile((0, 0, 1.), (n + 1, 1))) for q in (Q0, Q)]; off = np.degrees(np.arccos(np.clip((ax[0] * ax[1]).sum(1), -1, 1))); near = [i for i in range(n + 1) if abs(i - u) <= 1]
            print(name, c, f'單格最大 {step(Q0).max():.0f} → {step(Q).max():.0f} 度；劍向最多差 {off.max():.1f}', f'、命中前後 {off[near].max():.1f} 度' if near else ''); rows[:, :32] = np.rint(Q.reshape(n + 1, 32) * 16000)
        f.write_bytes(old.tobytes()); t['v'] = hashlib.sha256(old.tobytes()).hexdigest()[:10]
    TRACKS.write_text(head + 'export const tracks = ' + json.dumps(T, ensure_ascii=False, separators=(',', ':')).replace('},"', '},\n"') + '\n')
