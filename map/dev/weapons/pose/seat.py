"""握著的武器要真的穿過掌心：拔收段裡，柄和手對不齊的列（斜二、三十度、離掌三、四公分，看起來斜插在拳頭裡）改成貼合。
背著的武器在伸手去握的最後幾列先轉到手會抓到的角度，握住的那一刻就對齊；收回時反過來，放手後才擺回背上。柄在手裡前後滑的量照舊。
用法：seat.py stm stf shm shf [--key=draw] [--lead=7 提早幾列]；之後跑 stamp.py、replay.mjs --tour、verify.py。只處理右手的第一件武器。"""
import hashlib, json, sys
from pathlib import Path
import numpy as np
from scipy.spatial.transform import Rotation as R, Slerp
HERE = Path(__file__).resolve().parent; TR = HERE.parents[1] / 'animation/weapon_tracks.mjs'; PALM = np.array([-.046, .084, -.017]); Z = np.array([0, 0, 1.]); LEAD = float(next((a[7:] for a in sys.argv if a.startswith('--lead=')), 1.5 if any(a[:2] == 'bo' for a in sys.argv[1:]) else 7))
key = next((a[6:] for a in sys.argv if a.startswith('--key=')), 'draw')
SHOULDER = json.loads((HERE / 'bones.json').read_text()) if (HERE / 'bones.json').exists() else {}
for name in [a for a in sys.argv[1:] if a[0] != '-']:
    text = TR.read_text(); at = text.index(f'"{name}":'); t = json.JSONDecoder().raw_decode(text[at + len(name) + 3:].lstrip())[0]; w = 34 + 7 * len(t['gear']); F = HERE.parent / f'{name}.bin'; raw = np.fromfile(F, '<i2'); a, n = t['ranges'][key]; D = raw[a * w:(a + n + 1) * w].reshape(-1, w) / 16000.; hold = t['hold'][key][0]; first = hold[0]; G = t['grip'][0]; d0 = R.from_quat(G[3:]).apply(Z); left = t['hand'][0] == 'L'; L = [np.array(x) for x in SHOULDER[name[2] + 'L' * left]]; far = [0, 0]; o = 0 if left else 16; pal = PALM * ([-1, 1, 1] if left else 1); ax0 = np.array([0, 1., 0]) if left else Z; d0 = R.from_quat(G[3:]).apply(ax0); roll = []
    def hand(r):      # 右手相對胸口：四節骨頭接起來
        q, p = R.identity(), np.zeros(3)
        for k in range(4): p = p + q.apply(L[k]); q = q * R.from_quat(D[r, o + 4 * k:o + 4 + 4 * k])
        return q, p
    for r in range(first, n + 1):
        p, q = D[r, 34:37], R.from_quat(D[r, 37:41]); d = q.apply(ax0); far = [max(far[0], np.linalg.norm(np.cross(pal - p, d)) * 100), max(far[1], np.degrees(np.arccos(np.clip(d @ d0, -1, 1))))]; slide = (pal - p) @ d; ax = np.cross(d, d0); s = np.linalg.norm(ax); q = (R.from_rotvec(ax / s * np.arcsin(min(1, s))) if s > 1e-9 else R.identity()) * q; D[r, 34:37] = pal - d0 * slide; D[r, 37:41] = q.as_quat()
        if left:      # 弓繞自己的長軸：握住時的角度在八列內轉回正常握法，不在手裡亂轉
            if r == first: v = (R.from_quat(G[3:]).inv() * q).as_rotvec(); turn0 = v @ ax0
            k = np.clip((r - first) / 8, 0, 1); D[r, 37:41] = (R.from_quat(G[3:]) * R.from_rotvec(ax0 * turn0 * (1 - k * k * (3 - 2 * k)))).as_quat()
    if first:
        q, p = hand(first); P1, Q1 = p + q.apply(D[first, 34:37]), q * R.from_quat(D[first, 37:41]); P0, Q0 = D[0, 34:37].copy(), R.from_quat(D[0, 37:41]); S = Slerp([0, 1], R.concatenate([Q0, Q1])); print(name, key, f'原本離掌最多 {far[0]:.1f} 公分、斜 {far[1]:.0f} 度；背上先轉 {np.degrees((Q0.inv() * Q1).magnitude()):.0f} 度、移 {np.linalg.norm(P1 - P0) * 100:.1f} 公分')
        for r in range(first): k = np.clip((r - first + LEAD) / LEAD, 0, 1); k = k * k * (3 - 2 * k); D[r, 34:37] = P0 + (P1 - P0) * k; D[r, 37:41] = S(k).as_quat()
    else: print(name, key, f'原本離掌最多 {far[0]:.1f} 公分、斜 {far[1]:.0f} 度')
    raw[a * w:(a + n + 1) * w] = np.round(D * 16000).astype('<i2').ravel(); raw.tofile(F); TR.write_text(text[:at] + text[at:].replace(t['v'], hashlib.sha256(raw.tobytes()).hexdigest()[:10], 1))
