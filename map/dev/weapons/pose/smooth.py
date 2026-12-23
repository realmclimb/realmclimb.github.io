"""交接順不順（系統 Python）：讀 cross.mjs 的逐格輸出，量每隻手腕、前臂、上臂、刀在一格內轉多少，以及「單獨一格突然變快」的尖峰，另列手腕側偏與掌屈的極值。
用法：smooth.py 錄影目錄 twm [動作,動作…] [--from=站,走…] [--top=12] [--row=走>MH_RUN 逐格印出]。尖峰＝這格的角加速度比前後兩格平均多多少（度／格²）。"""
import json, os, subprocess, sys, tempfile
from pathlib import Path
import numpy as np
arg = [a for a in sys.argv[1:] if not a.startswith('--')]; O = lambda k, d=None: next((a.split('=', 1)[1] for a in sys.argv if a.startswith(f'--{k}=')), d)
src, name = arg[:2]; to = arg[2] if len(arg) > 2 else 'MH_WALK,MH_RUN,Idle,Sword_Idle,MH_A1,MH_A2,MH_A3,Sword_Block,Dodge_Forward,MH_HV,MH_JUMP_START'; LEAD = 6
with tempfile.TemporaryDirectory(dir='/dev/shm') as t: subprocess.run(['node', str(Path(__file__).with_name('cross.mjs')), src, name, t + '/x.json', '-', to], check=True, stdout=subprocess.DEVNULL, env={**os.environ, 'LEAD': str(LEAD), 'FRAMES': O('frames', '40')}); D = json.load(open(t + '/x.json'))
I = {b: i for i, b in enumerate(D['names'])}; deg = np.degrees
def rot(M): r = M[..., :3, :3].swapaxes(-1, -2).copy(); return r / np.linalg.norm(r, axis=-2, keepdims=True)
def step(R): r = R[:-1].swapaxes(1, 2) @ R[1:]; return deg(np.arccos(np.clip((np.trace(r, axis1=1, axis2=2) - 1) / 2, -1, 1)))
def omega(R):      # 每格轉動向量（度），看得出突然換方向
    r = R[1:] @ R[:-1].swapaxes(1, 2); a = np.arccos(np.clip((np.trace(r, axis1=1, axis2=2) - 1) / 2, -1, 1)); v = np.stack((r[:, 2, 1] - r[:, 1, 2], r[:, 0, 2] - r[:, 2, 0], r[:, 1, 0] - r[:, 0, 1]), 1); return deg(v * (np.where(a < 1e-6, .5, a / np.maximum(1e-9, 2 * np.sin(a))))[:, None])
out = []
for r in D['res']:
    if O('from') and r['from'] not in O('from').split(','): continue
    W = np.array([f['W'] for f in r['F']], float).reshape(len(r['F']), -1, 4, 4); G = np.array([[g or [0] * 16 for g in f['G']] for f in r['F']], float).reshape(len(r['F']), -1, 4, 4); L = lambda b: rot(W[:, I[b]]); rel = lambda a, b: L(a).swapaxes(1, 2) @ L(b); q = {}
    for s, k in (('Left', 1), ('Right', -1)):
        q[s[0] + '腕'], q[s[0] + '前臂'], q[s[0] + '上臂'] = rel(s + 'ForeArm', s + 'Hand'), rel(s + 'Arm', s + 'ForeArm'), rel('Spine2', s + 'Arm'); h = q[s[0] + '腕']; th, y = h[:, :, 2], h[:, :, 1]; d = np.arcsin(np.clip(th[:, 1], -1, 1)); t = th.copy(); t[:, 1] = 0; t /= np.linalg.norm(t, axis=1, keepdims=True); f = np.array((0, 1, 0.)); n = f * np.cos(d)[:, None] - t * np.sin(d)[:, None]; e = np.arctan2((y * (np.cross(th, n) * -k)).sum(1), (y * n).sum(1)); q[s[0] + '偏'], q[s[0] + '屈'] = deg(d), deg(e)
    for i, g in enumerate(D['gear'][:2]): q[g] = rel('Spine2', 'Spine2') if not G[0, i].any() else L('Spine2').swapaxes(1, 2) @ rot(G[:, i])
    for part, R in q.items():
        if R.ndim == 1: out.append((part, 'max', float(np.abs(R[LEAD:]).max()), int(np.abs(R[LEAD:]).argmax()), r['from'], r['to'])); continue
        v = omega(R); s = np.linalg.norm(v, axis=1); a = np.linalg.norm(np.diff(v, axis=0), axis=1); j = a[1:-1] - .5 * (a[:-2] + a[2:]); out += [(part, 'step', float(s[LEAD - 1:].max()), int(s[LEAD - 1:].argmax()), r['from'], r['to']), (part, 'spike', float(j[LEAD - 4:].max()), int(j[LEAD - 4:].argmax()) - 1, r['from'], r['to'])]
        if O('row') == f"{r['from']}>{r['to']}": print(part, '每格轉', ' '.join(f'{x:.0f}' for x in s))
    if O('row') == f"{r['from']}>{r['to']}": [print(k, ' '.join(f'{x:.0f}' for x in v)) for k, v in q.items() if v.ndim == 1]
top = int(O('top', 6))
for kind, title in (('step', '單格最大轉角'), ('spike', '單格尖峰'), ('max', '角度極值')):
    for part in dict.fromkeys(o[0] for o in out if o[1] == kind): L = sorted((o for o in out if o[0] == part and o[1] == kind), key=lambda o: -o[2])[:top]; print(name, title, part, '、'.join(f'{a}→{b} {v:.0f}@{i}' for _, _, v, i, a, b in L))
