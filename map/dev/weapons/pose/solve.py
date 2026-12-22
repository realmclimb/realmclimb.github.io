"""求解並存檔，給 quick.py 畫圖。用法（Blender 的 Python）：solve.py 錄影目錄 暫存目錄 shm [狀態…] [-n 不查穿插]
每段印出：手腕角度範圍、超出人體範圍的關節、骨頭轉速（新／原動作）、武器與身體相交的格數。"""
import os, pickle, time
from engine import *
arg = [a for a in sys.argv[1:] if a != '-n']; src, tmp, name = arg[:3]; quiet = '-n' in sys.argv; os.makedirs(tmp, exist_ok=True); kit = Kit(src, name[:2], name[2]); rig = None
open(f'{tmp}/{name}.dur', 'w').write('\n'.join(f'{k.replace(":", "_")}={.46 if k == "draw" else kit.clips.dur(v["clip"])}' for k, v in kit.plan.STATES.items()))
BONE = ('LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand')


def spins(Ws, b):
    """相鄰兩格，骨頭相對胸腔轉了幾度"""
    M = [unit(np.linalg.inv(W['Spine2']) @ W[b])[:3, :3] for W in Ws]; return [float(D(np.arccos(np.clip((np.trace(a.T @ c) - 1) / 2, -1, 1)))) for a, c in zip(M, M[1:])]


def hits(p):
    """每個零件 × 身體部位、武器 × 武器的相交對數。正常的接觸（握柄的手、箍在皮帶裡的前臂）不列"""
    T = chk.body_trees(); out = {}; T.update({'head': chk.world(o) for o in rig.parts.get('mixamorigHead', [])})      # 頭（含頭髮）：engine.Check 用的名字對不上錄影，沒查到頭
    for o in rig.objs:      # 披肩（CLOAK=1）
        if 'cloak' in o.name.lower(): m = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); T['披肩'] = BVHTree.FromPolygons([tuple(v.co) for v in m.vertices], [tuple(p.vertices) for p in m.polygons])
    ok = getattr(kit.plan, 'TOUCH', {}); mesh = []
    for n, l in rig.parts.items():
        if not n.startswith('trial') or p.gear.get(n) is None: continue
        if n == 'trial-arrow' and not getattr(p, 'show', 1): continue
        s = p.gear[n][0]
        for part in l:
            name = part[0].name.rstrip('0123456789.')
            if name == 'shieldStrap' and not s: continue      # 收起時皮件壓平
            t = chk.world(part); mesh.append((n, name, t))
            for a, b in T.items():
                c = 0 if s and a == 'hand' + s or a in ok.get(name, ()) else len(t.overlap(b))
                if c: out[f'{name}×{a}'] = out.get(f'{name}×{a}', 0) + c
    for i, (n, a, t) in enumerate(mesh):
        for m, b, u in mesh[i + 1:]:
            if m != n: c = len(t.overlap(u)); out.update({f'{a}×{b}': out.get(f'{a}×{b}', 0) + c} if c else {})
    return out


for k in arg[3:] or kit.plan.STATES:
    t = time.time(); spec = kit.plan.STATES[k]; kit.make({k}); L = kit.poses[k]; b = FREE if k == 'draw' else bound(spec['clip'])
    F = kit.clips.frames(spec['clip'], len(L) - 1, not k.startswith('dn:') and k != 'draw', spec['clip'] in LOOP)
    pickle.dump([dict(W=p.W, q=p.q, gear=p.gear, close=p.close, nock=getattr(p, 'nock', None), show=getattr(p, 'show', None), orig={s: W[n + 'Hand'] for s, (n, _) in SIDE.items()}) for p, W in zip(L, F)], open(f'{tmp}/{name}_{k.replace(":", "_")}', 'wb'))
    r = lambda s, x: '%.0f~%.0f' % (min(p.q[s][x] for p in L), max(p.q[s][x] for p in L)); bad = sorted({x for p in L for x in over(p.q, b)})
    print(f'{name} {k} {kit.clips.note.get(spec["clip"], "")} {time.time() - t:.1f} 秒｜左 尺偏{r("L", "d")} 掌屈{r("L", "e")} 肘{r("L", "b")}｜右 尺偏{r("R", "d")} 掌屈{r("R", "e")} 肘{r("R", "b")}' + (f'｜超出 {bad}' if bad else ''), flush=True)
    fps = (len(L) - 1) / (.46 if k == 'draw' else kit.clips.dur(spec['clip'])); S = []
    for x in BONE: n, o = spins([p.W for p in L], x), spins(F, x); i = int(np.argmax(n)); S.append(f'{x[0]}{x[-4:]} {n[i] * fps:.0f}@{i}/{max(o) * fps:.0f}')
    print('   每秒轉幾度（新@格／原）', '，'.join(S), flush=True)
    if quiet: continue
    if rig is None: rig = Rig(kit.d, os.environ.get('CLOAK') == '1'); chk = Check(rig)
    tot = {}
    for i, p in enumerate(L):
        rig.pose(p.W, {n: g[1] for n, g in p.gear.items()})
        for x, c in hits(p).items(): tot.setdefault(x, []).append((i, c))
    print('   相交（格, 對數）', {k: v if len(v) < 9 else f'{len(v)} 格，最多 {max(x[1] for x in v)}' for k, v in tot.items()} or '無', flush=True)
