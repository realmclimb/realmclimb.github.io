"""交叉切換測試（二）：每一組切換切入後 24 格（0.4 秒），逐格查武器與頭、軀幹、雙臂、腿、披肩的穿插，並列刀尖單格最大轉角。
用法（Blender 的 Python）：cross.py 錄影目錄 gsm [carry] [--to=Sword_Block,…]。頭、軀幹、手臂有穿插就回傳 1。腿會被遊戲的瞄準扭腰改變，這裡只列出供參考。"""
import subprocess, tempfile
from types import SimpleNamespace
from engine import *
src, name = sys.argv[1:3]; to = next((a[5:].split(',') for a in sys.argv if a.startswith('--to=')), None); kit = Kit(src, name[:2], name[2]); R0 = R(1)
with tempfile.TemporaryDirectory() as t: subprocess.run(['node', str(Path(__file__).with_name('cross.mjs')), src, name, t + '/x.json'] + (['carry'] if 'carry' in sys.argv else []), check=True); D_ = json.load(open(t + '/x.json'))
if name[0] == 'g': from gs_contact import contact; chk = contact(kit); hit = lambda W, G: chk(SimpleNamespace(W=W, gear={k: ('R', m) for k, m in G.items()}))
else: rig = Rig(kit.d); C = Check(rig); PART = {'head': 'mixamorigHead', 'trunk': '身體', 'armL': '手臂', 'armR': '手臂', 'leg': '腿'}; hit = lambda W, G: (rig.pose(W, G), {PART[k]: c for x in C.hits().values() for k, c in x.items() if k in PART})[1]
bad = 0; legs = []; turn = []
for r in D_['res']:
    if to and r['to'] not in to: continue
    seen = {}; q0 = None; top = 0
    for i, f in enumerate(r['F']):
        W = {k: unit(M4(m)) for k, m in zip(D_['names'], f['W'])}; G = {'trial-' + g: unit(M4(m)) for g, m in zip(D_['gear'], f['G'])}; q = [(np.linalg.inv(W['Spine2']) @ m)[:3, 2] for m in G.values()]
        if q0: top = max(top, *(float(D(np.arccos(np.clip(a @ b, -1, 1)))) for a, b in zip(q, q0)))
        q0 = q
        for k, v in hit(W, G).items(): seen.setdefault(k, []).append((i, v))
    turn.append((top, r['from'], r['to'])); core = {k: v for k, v in seen.items() if k in ('mixamorigHead', '身體', '手臂')}; bad += bool(core)
    if seen.get('腿'): legs.append(f"{r['from']}→{r['to']}（{len(seen['腿'])}）")
    if core or any('cloak' in k for k in seen): print(r['from'], '→', r['to'], {k: v if len(v) < 5 else [*v[:2], '…', v[-1], f'共 {len(v)} 格'] for k, v in seen.items() if k != '腿'}, flush=True)
print(name, 'carry' if 'carry' in sys.argv else '', f'{len(turn)} 組切換，頭／軀幹／手臂有穿插 {bad} 組'); print('  碰腿（參考）：', '、'.join(legs) or '無'); print('  單格轉角最大：', '、'.join(f'{a}→{b} {t:.0f}°' for t, a, b in sorted(turn, reverse=True)[:6])); sys.exit(bad > 0)
