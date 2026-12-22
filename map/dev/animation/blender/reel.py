"""野豬失衡（Blender 內執行）：重受擊後往後踉蹌一步、蹲低穩住、甩頭回神，再站回來。
原本借用豹的縮身片段，套在野豬身上後腳整排離地二、三十公分，硬直時像用前腳倒立。
時間照 show.mjs 的 cower()：0～0.3 挨打後仰、0.3～1.5 穩住、1.5～2 站回。四蹄各自釘在地上，只有踏步那幾格離地。
  node fall_export.mjs boar 匯出.json B_stand ；python reel.py -- 匯出.json 片段資料夾(map/c)
"""
import bpy, json, sys, math
from mathutils import Quaternion, Vector, Matrix
a = sys.argv[sys.argv.index('--') + 1:]; D = json.load(open(a[0])); B = D['bones']; NB = len(B); id = {b['n']: i for i, b in enumerate(B)}
Q = lambda v: Quaternion((v[3], v[0], v[1], v[2])).normalized()
base = Matrix([[D['base'][4 * c + r] for c in range(4)] for r in range(4)]); S = [Q(o['q']) for o in D['stand']]; P0 = [Vector(o['p']) for o in D['stand']]
depth = lambda i: 0 if B[i]['up'] < 0 else 1 + depth(B[i]['up'])
order = sorted(range(NB), key=depth); R = id['root']
def fk(q, root):
    M = [None] * NB
    for i in order: M[i] = (base if B[i]['up'] < 0 else M[B[i]['up']]) @ Matrix.LocRotScale(root if i == R else P0[i], q[i], None)
    return M
def curves(keys):
    ob = bpy.data.objects.new('c', None); bpy.context.scene.collection.objects.link(ob); act = bpy.data.actions.new('c'); ob.animation_data_create().action = act; out = {}
    for n, pts in keys.items():
        ob[n] = 0.0; fc = act.fcurve_ensure_for_datablock(ob, f'["{n}"]')
        for t, v in pts: fc.keyframe_points.insert(t * 60, v)
        for k in fc.keyframe_points: k.interpolation = 'BEZIER'; k.handle_left_type = k.handle_right_type = 'AUTO_CLAMPED'
        fc.update(); out[n] = fc
    return lambda n, t: out[n].evaluate(t * 60)
END = 2.0
C = curves({
    # 公尺、弧度。pitch 正＝前低後高
    'back': [(0, 0), (.3, -.13), (.55, -.17), (1.5, -.13), (1.95, 0), (END, 0)],
    'down': [(0, 0), (.16, -.02), (.42, -.15), (.8, -.11), (1.15, -.125), (1.5, -.085), (1.95, 0), (END, 0)],
    'side': [(0, 0), (.3, .035), (.6, .05), (.95, -.03), (1.3, .02), (1.6, 0), (END, 0)],
    'pitch': [(0, 0), (.18, -.19), (.42, -.05), (.7, .06), (1.4, .02), (1.9, 0), (END, 0)],
    'roll': [(0, 0), (.25, .11), (.6, .07), (.95, -.06), (1.3, .02), (1.65, 0), (END, 0)],
    'chest': [(0, 0), (.18, -.06), (.5, .05), (1.4, .03), (1.9, 0), (END, 0)],
    'neck': [(0, 0), (.17, -.42), (.48, .24), (.7, .34), (1.3, .18), (1.8, 0), (END, 0)],
    'yaw': [(0, 0), (.2, .24), (.55, -.08), (.76, -.36), (.92, .36), (1.08, -.28), (1.24, .16), (1.45, 0), (END, 0)],
    'tilt': [(0, 0), (.76, -.12), (.92, .13), (1.08, -.1), (1.24, .05), (1.45, 0), (END, 0)],
    'tail': [(0, 0), (.2, .35), (.5, -.25), (.8, .2), (1.1, -.15), (1.5, 0), (END, 0)]})
# 每隻蹄的步：(離地, 著地, 前後公尺, 左右公尺)。對角先後踏，永遠至少兩隻蹄在地上
STEPS = {'rearL': [(.02, .2, -.16, .03), (1.52, 1.72, 0, 0)], 'frontR': [(.06, .26, -.13, -.05), (1.56, 1.76, 0, 0)], 'rearR': [(.2, .42, -.14, -.03), (1.72, 1.92, 0, 0)], 'frontL': [(.26, .48, -.12, .05), (1.76, 1.96, 0, 0)]}
def foot(k, t):
    z = x = y = 0
    for t0, t1, zz, xx in STEPS[k]:
        u = min(1, max(0, (t - t0) / (t1 - t0))); e = u * u * (3 - 2 * u); z += (zz - z) * e; x += (xx - x) * e; y += .075 * math.sin(math.pi * u) ** 2
    return Vector((x, y, z))
M0 = fk(S, P0[R]); wq = lambda M, i: M[i].to_quaternion(); X, Y, Zz = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
def spin(q, M, i, axis, ang): up = wq(M, B[i]['up']); q[i] = up.inverted() @ Quaternion(axis, ang) @ up @ q[i]
hips0 = M0[id['hips']].to_translation(); rows = []; short = 0
for f in range(round(END * 60) + 1):
    t = f / 60; q = list(S)
    turn = Quaternion(X, C('pitch', t)) @ Quaternion(Zz, C('roll', t)); r0 = M0[R].to_translation(); mid = Vector((0, hips0.y * .8, 0))
    q[R] = base.to_quaternion().inverted() @ turn @ base.to_quaternion() @ S[R]
    root = base.inverted() @ (mid + turn @ (r0 - mid) + Vector((C('side', t), C('down', t), C('back', t))))
    M = fk(q, root); spin(q, M, id['chest'], X, C('chest', t)); M = fk(q, root)
    for n, w in (('neck_01', .5), ('neck1', .3), ('head', .2)): spin(q, M, id[n], X, C('neck', t) * w); M = fk(q, root); spin(q, M, id[n], Y, C('yaw', t) * w * 1.2); M = fk(q, root); spin(q, M, id[n], Zz, C('tilt', t) * w); M = fk(q, root)
    if 'tail1' in id: spin(q, M, id['tail1'], Y, C('tail', t)); M = fk(q, root)
    for leg in STEPS:
        e = id[leg[:-1] + 'Horselink' + leg[-1]]; k = B[e]['up']; h = B[k]['up']; H, K, E = (M[i].to_translation() for i in (h, k, e)); l, m = (K - H).length, (E - K).length
        G = M0[e].to_translation() + foot(leg, t); d = G - H; w = min(d.length, .995 * (l + m)); short += w < d.length - .002; u = d.normalized()
        pole = (K - H) - (E - H).normalized() * (K - H).dot((E - H).normalized()); pole -= u * pole.dot(u); pole.normalize()
        x = (l * l - m * m + w * w) / (2 * w); K2 = H + u * x + pole * math.sqrt(max(0, l * l - x * x)); E2 = H + u * w
        nh = (K - H).rotation_difference(K2 - H) @ wq(M, h); nk = nh @ q[k]; E1 = K2 + nk @ (wq(M, k).inverted() @ (E - K)); nk = (E1 - K2).rotation_difference(E2 - K2) @ nk
        q[h] = wq(M, B[h]['up']).inverted() @ nh; q[k] = nh.inverted() @ nk; q[e] = nk.inverted() @ Quaternion(X, 2.5 * foot(leg, t).y) @ wq(M0, e)
    rows.append((root, q))
print('搆不到地', short, '次'); times = [round(f / 60, 4) for f in range(len(rows))]
tr = [{'name': 'root.position', 'type': 'vector', 'times': times, 'values': [round(x, 5) for p, _ in rows for x in p]}]
for i, b in enumerate(B):
    v = [rows[0][1][i]]
    for _, q in rows[1:]: v.append(q[i] if v[-1].dot(q[i]) >= 0 else -q[i])
    tr.append({'name': b['n'] + '.quaternion', 'type': 'quaternion', 'times': times, 'values': [round(x, 5) for o in v for x in (o.x, o.y, o.z, o.w)]})
p = f"{a[1]}/boar_meshy.json"; J = json.load(open(p)); J['B_reel'] = {'name': 'B_reel', 'uuid': 'boar-B_reel', 'duration': END, 'tracks': tr}
json.dump(J, open(p, 'w'), separators=(',', ':'), ensure_ascii=False)
