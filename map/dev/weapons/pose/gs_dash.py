"""雙手劍跑步中直接出第一刀（dash 段）：兩手拖在右後的劍，從持劍側掃到身前，正好接上第一刀命中那一格。一格＝1/60 秒，命中時刻不變。
以前是先換回身前再揮，0.18 秒內劍要多轉半圈，中途還穿過手臂與腿。兩臂的手形在拖劍與命中之間差很多，直接解會卡在一半，
所以改成找「中途姿勢」：現有資料裡每一格都試，路線是一條通過它附近的弧線（同播放器的 curve），先用膠囊粗篩，再用真正的身體表面挑不碰身體、每格轉得最少的。
用法（Blender 的 Python）：gs_dash.py 錄影目錄 m f（先有 bake_pair.py、gs_carry.py 的資料，可以重跑）"""
import bake, hashlib
from types import SimpleNamespace
from engine import *
from gs_contact import contact
from even import mul, rot, unit as nq, wrist
HIT_, UPS = 11, (4, 5, 6, 7)      # 第幾格命中；右臂四節
def slerp(a, b, t):      # 最後一軸是四元數；t 可以超過 1（延伸）
    d = (a * b).sum(-1, keepdims=True); b = np.where(d < 0, -b, b); d = np.clip(np.abs(d), 0, 1); w = np.arccos(d); s = np.sin(w); far = s > 1e-5; s_ = np.where(far, s, 1); return nq(np.where(far, np.sin((1 - t) * w) / s_ * a + np.sin(t * w) / s_ * b, a * (1 - t) + b * t))
def curve(a, m, b, f): k = slerp(slerp(a, b, .5), m, 1.6); return slerp(slerp(a, k, f), slerp(k, b, f), f)
def M3(q): x, y, z, w = np.moveaxis(q, -1, 0); return np.stack((np.stack((1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)), -1), np.stack((2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)), -1), np.stack((2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)), -1)), -2)
ang = lambda a, b: D(2 * np.arccos(np.clip(np.abs((a * b).sum(-1)), 0, 1)))


for sex in [a for a in sys.argv[2:] if a in 'mf'] or 'mf':
    kit = Kit(sys.argv[1], 'gs', sex); chk = contact(kit); name = 'gs' + sex; head, text = bake.TRACKS.read_text().split('export const tracks = '); T_ = json.loads(text); t = T_[name]; f = bake.HERE.parent / f'{name}.bin'; raw = np.frombuffer(f.read_bytes(), '<i2'); size = max(sum(v) + 1 for v in t['ranges'].values()); table, tail = raw[:size * 41].reshape(-1, 41), raw[size * 41:]
    quats = lambda r: nq((r[..., :32] / 16000).reshape(*r.shape[:-1], 8, 4)); dur = kit.clips.dur('MH_A1'); x = HIT_ / 60 / dur * t['ranges']['up:MH_A1'][1]; at, i = t['ranges']['up:MH_A1'][0], int(x); B = slerp(quats(table[at + i]), quats(table[at + i + 1]), x - i); grip = table[at + i, 34:41] / 16000; run = kit.clips.frames('MH_RUN', 16, True, True); hit = kit.clips.frames('MH_A1', 240, True, False)
    mids = np.array([r for k, (a, n) in t['ranges'].items() if k not in ('draw', 'dash') and not k.startswith('up:Death') for r in table[a:a + n + 1] if r[32] > 15000]); Mid = quats(mids); phases = (0, 5, 11); bodies = [[mix(run[(k + round(i * .95)) % 16], hit[round(i / 60 / dur * 240)], ease(i / 5)) for i in range(HIT_ + 1)] for k in phases]; W0 = run[0]; off = [(lambda u, n: (np.linalg.inv(W0[u]) @ W0[n])[:3, 3])(u, n) for s in ('Left', 'Right') for u, n in (('Spine2', s + 'Shoulder'), (s + 'Shoulder', s + 'Arm'), (s + 'Arm', s + 'ForeArm'), (s + 'ForeArm', s + 'Hand'))]
    Z = np.array([-.28, -.2, .17, .3, .42, .54, .66, .8, .95, 1.1, 1.25, 1.38]); res = []
    def path(p, m, bend): A = quats(table[t['ranges']['up:MH_RUN'][0] + phases[p]]); u = np.arange(HIT_ + 1) / HIT_; v = (bend * u + (1 - bend) * u * u)[:, None, None]; return curve(A[None], Mid[m][None], B[None], v)
    def fk(Q, W):      # Q：(格, 8, 4)。回傳各節位置與劍，都在胸口座標
        J = []
        for a in (0, 4):
            R_, p = np.tile(np.eye(3), (len(Q), 1, 1)), np.zeros((len(Q), 3))
            for j in range(4): p = p + R_ @ off[a + j]; R_ = R_ @ M3(Q[:, a + j]); J.append(p)
            J.append(R_)
        return J[:4], J[4], J[5:9], J[9]
    caps = [[(lambda W, I: [((I @ np.append(W[a][:3, 3], 1))[:3], (I @ np.append(W[b] @ np.array((0, u, 0, 1)), 1)[:4])[:3] if False else (I @ (W[b] @ np.array((0, u, 0, 1.))))[:3], r) for a, b, u, r in (('Hips', 'Neck', 0, .15), ('Head', 'Head', .22, .24), ('LeftUpLeg', 'LeftLeg', 0, .1), ('RightUpLeg', 'RightLeg', 0, .1), ('LeftLeg', 'LeftFoot', 0, .085), ('RightLeg', 'RightFoot', 0, .085))])(W, np.linalg.inv(W['Spine2'])) for W in body] for body in bodies]
    for m in range(len(Mid)):
        for bend in (.5, .8):
            Q = path(0, m, bend); st = ang(Q[1:], Q[:-1]).max()
            if st > 42: continue
            L, RL, Rr, RR = fk(Q, None); G = RR @ M3(nq(grip[3:])[None])[0]; o = Rr[3] + RR @ grip[:3]; sw = D(np.arccos(np.clip((G[1:, :, 2] * G[:-1, :, 2]).sum(-1), -1, 1))).max(); gap = np.linalg.norm(L[3] + RL @ PALM - (o - .133 * G[:, :, 2]), axis=1).max(); pts = o[:, None] + G[:, None, :, 2] * Z[None, :, None]; deep = 0
            for i in range(1, HIT_):
                for a, b, r in caps[0][i]: v = pts[i] - a; w = b - a; deep += np.maximum(0, r + .03 - np.linalg.norm(v - np.outer(np.clip(v @ w / (w @ w), 0, 1), w), axis=1)).sum()
                for a, b in ((L[1][i], L[2][i]), (L[2][i], L[3][i]), (Rr[1][i], Rr[2][i]), (Rr[2][i], Rr[3][i])): v = pts[i][3:] - a; w = b - a; deep += np.maximum(0, .07 - np.linalg.norm(v - np.outer(np.clip(v @ w / (w @ w), 0, 1), w), axis=1)).sum()
            res.append((st + 1.3 * sw + 220 * max(0, gap - .04) + 25 * deep, m, bend, st, sw, gap, deep))
    res.sort(); [print("   ", [round(float(v), 2) for v in r]) for r in res[:4]]; print(name, len(Mid), '個中途姿勢，粗篩留', len(res), '；最好', [round(float(v), 2) for v in res[0]] if res else '無', flush=True); top = None
    def fill(Q, W): # 列 → 骨架
        W = dict(W)
        for s, a in (('Left', 0), ('Right', 4)):
            up = 'Spine2'
            for j, b in enumerate(('Shoulder', 'Arm', 'ForeArm', 'Hand')): W[s + b] = W[up] @ mat(M3(Q[a + j]), off[a + j]); up = s + b
        return W, W['RightHand'] @ mat(M3(nq(grip[3:])), grip[:3])
    for c in res[:36]:
        bad = 0; where = {}
        for p, body in enumerate(bodies):
            Q = path(p, *c[1:3])
            for i in range(1, HIT_):
                W, G = fill(Q[i], body[i]); h = chk(SimpleNamespace(W=W, gear={'trial-sword': ('R', G)})); bad += sum(h.values())
                if h: where[(p, i)] = h
        s = c[0] + min(200, bad / 2)
        if top is None or s < top[0]: top = s, c, bad, where
        if not bad and s < top[0] + 1e-6: break
    s, c, bad, where = top; m = c[1]; key = next(k for k, (a, n) in t['ranges'].items() if any((table[a + i] == mids[m]).all() for i in range(n + 1))); print(name, f'中途用 {key}；關節每格最多 {c[3]:.0f} 度、劍 {c[4]:.0f} 度、左掌離柄 {c[5] * 100:.0f} 公分、碰到', where, flush=True)
    Q = path(0, m, c[2]); a = np.zeros((HIT_ + 1, 41)); a[:, :32] = np.array([[wrist(q, {3: 1, 7: -1}[j]) if j in (3, 7) else q for j, q in enumerate(r)] for r in Q]).reshape(-1, 32); a[:, 32:34] = 1; a[:, 34:] = grip
    for j in range(0, 32, 4):
        for i in range(1, len(a)):
            if a[i, j:j + 4] @ a[i - 1, j:j + 4] < 0: a[i, j:j + 4] *= -1
    new = np.rint(a * 16000).clip(-32768, 32767).astype('<i2')
    if 'dash' in t['ranges']: at, n = t['ranges']['dash']; assert n == HIT_; table = table.copy(); table[at:at + n + 1] = new
    else: t['ranges']['dash'] = [size, HIT_]; t['hold']['dash'] = [[0, 'R']]; t['extra'].append('dash'); table = np.vstack((table, new))
    raw = table.astype('<i2').tobytes() + tail.tobytes(); f.write_bytes(raw); t['v'] = hashlib.sha256(raw).hexdigest()[:10]; head, text = bake.TRACKS.read_text().split('export const tracks = '); T_ = {**json.loads(text), name: t}; bake.TRACKS.write_text(head + 'export const tracks = ' + json.dumps(T_, ensure_ascii=False, separators=(',', ':')).replace('},"', '},\n"') + '\n')
