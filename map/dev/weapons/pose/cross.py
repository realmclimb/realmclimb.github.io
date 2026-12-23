"""交叉切換測試（二）：每一組切換切入後 24 格（0.4 秒），逐格查武器與頭、軀幹、雙臂、腿、披肩的穿插，並列刀尖單格最大轉角。
用法（Blender 的 Python）：cross.py 錄影目錄 gsm [carry] [--to=Sword_Block,…]（--to 可以指定任何片段；FRAMES=60 看久一點；不寫就跑預設的十種）。頭、軀幹、手臂有穿插就回傳 1。腿會被遊戲的瞄準扭腰改變，這裡只列出供參考。
--mm：有穿插的格再量武器表面沉進身體幾毫米（握柄的手掌不算），列出每一組最深的格。"""
import subprocess, tempfile
from types import SimpleNamespace
from engine import *
src, name = sys.argv[1:3]; to = next((a[5:].split(',') for a in sys.argv if a.startswith('--to=')), None); kit = Kit(src, name[:2], name[2]); R0 = R(1)
with tempfile.TemporaryDirectory() as t: subprocess.run(['node', str(Path(__file__).with_name('cross.mjs')), src, name, t + '/x.json'] + ['carry' if 'carry' in sys.argv else '-', *([','.join(to)] if to else [])], check=True); D_ = json.load(open(t + '/x.json'))
if name[0] == 'g': from gs_contact import contact; chk = contact(kit); hit = lambda W, G: chk(SimpleNamespace(W=W, gear={k: ('R', m) for k, m in G.items()}))
else:      # 其餘武器：用蒙皮資料直接算出每格的身體，再查武器與各部位的三角面相交
    d = kit.d; names = D_['names']; C = Check(Rig(d)); own = {'trial-shield': 'armL'}      # 盾本來就箍在左前臂上
    PART = {'head': 'mixamorigHead', 'trunk': '身體', 'armL': '手臂', 'armR': '手臂', 'leg': '腿'}; m = next(m for m in d['meshes'] if 'si' in m); at = lambda m, X: np.c_[np.array(m['pos'], float).reshape(-1, 3), np.ones(len(m['pos']) // 3)] @ X.T; tri = lambda m: np.array(m['idx']).reshape(-1, 3).tolist()
    V0 = at(m, M4(m['bind'])); si = np.array(m['si']).reshape(-1, 4); sw = np.array(m['sw'], float).reshape(-1, 4); sw /= np.maximum(1e-9, sw.sum(1, keepdims=True)); inv = np.array([np.linalg.inv(unit(np.linalg.inv(M4(i)))) for i in m['inv']]); bare = [N(b) for b in m['bones']]
    face = [(at(x, M4(x['local'])), tri(x)) for x in d['meshes'] if 'Head' in (x.get('parent') or '')]; parts = [(x['parent'], at(x, M4(x['local'])), tri(x)) for x in d['meshes'] if (x.get('parent') or '').startswith('trial-') and x['name'] != 'shieldStrap']
    SKIN = [(np.array(t), PART.get(k, '另一手' if k.startswith('hand') else k), k) for k, t in C.tri.items()]; cloth = []
    if name[0] == 't': from gs_contact import shape; cloth = [shape(x) for x in d['cloak'] if 'cloak' in x['name']]      # 雙刀另查披肩、另一隻手、另一把刀
    rest = [(p, v, np.array(t), v[:, :3].min(0) - .012, v[:, :3].max(0) + .012) for p, v, t in parts]
    def tree(b, tri_, m, lo, hi):      # 只留武器附近的三角面，快十幾倍
        g = np.linalg.inv(m); q = b @ g[:3, :3].T + g[:3, 3]; f = tri_[(q[tri_].max(1) > lo).all(1) & (q[tri_].min(1) < hi).all(1)]
        if not len(f): return None
        i, x = np.unique(f, return_inverse=True); return BVHTree.FromPolygons(b[i].tolist(), x.reshape(-1, 3).tolist(), all_triangles=True)
    def hit(W, G):
        b = (np.einsum('vkij,vj->vki', (np.array([W[k] for k in bare]) @ inv)[si], V0)[..., :3] * sw[..., None]).sum(1); out = {}; blades = {}
        L = [(b, t, p, k) for t, p, k in SKIN if k in PART or name[0] == 't'] + [((v @ W['Head'].T)[:, :3], np.array(t), PART['head'], 'head') for v, t in face] + [(f(W), t, 'cloak_wolf', 'cloak') for f, t in cloth]
        for n, v, t, lo, hi in rest:
            if n not in G: continue
            g = BVHTree.FromPolygons((v @ G[n].T)[:, :3].tolist(), t.tolist(), all_triangles=True); mine = {'trial-right': 'handR', 'trial-left': 'handL'}.get(n)
            for V, T_, p, k in L:
                if own.get(n) == k or k == mine: continue
                x = tree(V, T_, G[n], lo, hi); c = len(g.overlap(x)) if x else 0
                if c: out[p] = out.get(p, 0) + c
            for o, x in blades.items():
                c = len(g.overlap(x)) if name[0] == 't' and o != n else 0
                if c: out['另一把刀'] = out.get('另一把刀', 0) + c
            blades.setdefault(n, g)
        return out
MM = '--mm' in sys.argv; deepest = []
if MM:
    from gs_contact import shape; ms = kit.d['meshes']; skin = next(m for m in ms if m['name'] == 'Mesh_0'); flesh, ff = shape(skin); bn = [N(b) for b in skin['bones']]; ids = np.array(skin['si']).reshape(-1, 4); top_ = ids[np.arange(len(ids)), np.argmax(np.array(skin['sw']).reshape(-1, 4), 1)]
    label = np.array(['左掌' if 'LeftHand' in n else '右掌' if 'RightHand' in n else '腿' if any(k in n for k in ('Leg', 'Toe', 'Foot')) else '手臂' if 'Arm' in n else '頭' if 'Head' in n else '身體' for n in bn])[top_][ff[:, 0]]; OWN_ = {'trial-right': ('右掌',), 'trial-left': ('左掌',)}; RAY = [Vector(v).normalized() for v in ((.31, .9, .2), (-.8, .1, .55), (.45, -.2, -.85))]
    def dense(m):      # 頂點＋長邊上每 2 公分一點
        l = M4(m['local']); v = np.array(m['pos'], float).reshape(-1, 3) @ l[:3, :3].T + l[:3, 3]; e = {tuple(sorted(p)) for f in np.array(m['idx']).reshape(-1, 3).tolist() for p in zip(f, (*f[1:], f[0]))}; o = [v]
        for a, b in e:
            k = int(np.linalg.norm(v[a] - v[b]) // .02)
            if k: u = np.arange(1, k + 1)[:, None] / (k + 1); o.append(v[a] * (1 - u) + v[b] * u)
        return np.unique(np.concatenate(o).round(4), axis=0)
    DOTS = {}; [DOTS.setdefault(m['parent'], []).append(dense(m)) for m in ms if (m.get('parent') or '').startswith('trial-') and m['name'] != 'shieldStrap']; DOTS = {k: np.concatenate(v) for k, v in DOTS.items()}
    def within(p, t):      # 射線奇偶，三個方向有兩個說在裡面才算
        n = 0
        for d in RAY:
            o, c = Vector(p), 0
            while c < 24:
                h = t.ray_cast(o, d)
                if h[0] is None: break
                c += 1; o = h[0] + d * 1e-4
            n += c % 2
        return n >= 2
    def sink(W, G):      # 各部位最深幾毫米
        v = flesh(W); t = BVHTree.FromPolygons(v.tolist(), ff.tolist(), all_triangles=True); out = {}
        for g, P in DOTS.items():
            if g not in G: continue
            for p in (P @ G[g][:3, :3].T + G[g][:3, 3]).tolist():
                h = t.find_nearest(p, .15)
                if h[0] is None: continue
                k = label[h[2]]
                if k in OWN_.get(g, ('左掌', '右掌')) or h[3] <= max(.001, out.get(k, 0)) or not within(p, t): continue
                out[k] = h[3]
        return {k: round(x * 1000) for k, x in out.items()}
bad = 0; legs = []; turn = []; loose = []; grip = np.array((0, 0, -.133, 1)); hand = np.array((*PALM, 1))
for r in D_['res']:
    seen = {}; q0 = None; top = 0; peak = 0; off = 0; jump = 0; p0 = None
    for i, f in enumerate(r['F']):
        W = {k: unit(M4(m)) for k, m in zip(D_['names'], f['W'])}; G = {'trial-' + g: unit(M4(m)) for g, m in zip(D_['gear'], f['G']) if m and g != 'bag'}; q = [(np.linalg.inv(W['Spine2']) @ m)[:3, 2] for k, m in G.items() if k != 'trial-arrow']
        if q0: v = max(float(D(np.arccos(np.clip(a @ b, -1, 1)))) for a, b in zip(q, q0)); peak = i if v > top else peak; top = max(top, v)
        q0 = q
        if name[0] == 'g':      # 左掌離柄多遠、相對胸口單格移動多少
            p = W['LeftHand'] @ hand; off = max(off, float(np.linalg.norm((G['trial-sword'] @ grip - p)[:3])) if i > 11 else 0); p = np.linalg.inv(W['Spine2']) @ p; jump = max(jump, float(np.linalg.norm((p - p0)[:3])) if p0 is not None else 0); p0 = p
        now = hit(W, G)
        for k, v in now.items(): seen.setdefault(k, []).append((i, v))
        if MM and any('cloak' not in k for k in now): deepest += [(x, k, r['from'], r['to'], i) for k, x in sink(W, G).items()]
    loose.append((off, jump, r['from'], r['to']))
    turn.append((top, r['from'], f"{r['to']} 第 {peak} 格")); core = {k: v for k, v in seen.items() if k in ('mixamorigHead', '身體', '手臂', '另一手', '另一把刀')}; bad += bool(core)
    if '--legs' in sys.argv and seen.get('腿'): print('  腿', r['from'], '→', r['to'], seen['腿'][:3], '…', seen['腿'][-1], len(seen['腿']), flush=True)
    if seen.get('腿'): legs.append(f"{r['from']}→{r['to']}（{len(seen['腿'])}）")
    if core or any('cloak' in k for k in seen): print(r['from'], '→', r['to'], {k: v if len(v) < 5 else [*v[:2], '…', v[-1], f'共 {len(v)} 格'] for k, v in seen.items() if k != '腿'}, flush=True)
print(name, 'carry' if 'carry' in sys.argv else '', f'{len(turn)} 組切換，頭／軀幹／手臂有穿插 {bad} 組'); print('  碰腿（參考）：', '、'.join(legs) or '無'); print('  單格轉角最大：', '、'.join(f'{a}→{b} {t:.0f}°' for t, a, b in sorted(turn, reverse=True)[:12]))
if name[0] == 'g': print(f'  左掌離柄（切入 0.2 秒後）最遠 {max(x[0] for x in loose) * 100:.1f} 公分', *max(loose)[2:], '；左掌單格最大：', '、'.join(f'{a}→{b} {j * 100:.0f} 公分' for o, j, a, b in sorted(loose, key=lambda x: -x[1])[:5]))
if MM:
    by = {}; [by.setdefault((a, b, k), []).append((x, i)) for x, k, a, b, i in deepest]; print('  深度（毫米）：', '、'.join(f'{a}→{b} {k} {max(v)[0]}@{max(v)[1]}（{len(v)} 格）' for (a, b, k), v in sorted(by.items(), key=lambda x: -max(x[1])[0])) or '無')
sys.exit(bad > 0)
