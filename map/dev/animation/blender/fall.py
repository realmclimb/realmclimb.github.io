"""野鹿、岩羊、灰狼、野豬倒地（Blender 內執行）。
原本：岩羊挨了致命一刀還呆站 0.6 秒再直直沉下去；野鹿先跪下、又整隻彈起來才倒，躺平後上側的腿打直懸空。
重做：挨刀四腿一軟 → 重心垮下、往側邊倒 → 身側著地 → 頭最後甩落 → 微微回彈靜止。終點用製作人補的 Meshy 躺姿（四腿自然垂放）。
灰狼、野豬原本用的 Meshy 倒地是先整隻人立起來再往後摔，四腳野獸挨刀不會這樣；躺姿沿用動作實驗室那段的最後一格。
時間曲線用 Blender 貝茲曲線；每格以整張皮貼地，貼地的點不准滑。左右各一段（鏡射）。
  python fall.py -- 匯出.json 片段資料夾(map/c)
"""
import bpy, json, sys, math
import numpy as np
from mathutils import Quaternion, Vector, Matrix
a = sys.argv[sys.argv.index('--') + 1:]; D = json.load(open(a[0])); B = D['bones']; NB = len(B); id = {b['n']: i for i, b in enumerate(B)}
Q = lambda v: Quaternion((v[3], v[0], v[1], v[2])); M4 = lambda v: np.array(v).reshape(4, 4).T
base = Matrix(M4(D['base']).tolist()); S = [Q(o['q']).normalized() for o in D['stand']]; L = [Q(o['q']).normalized() for o in D['down']]
P0 = [Vector(o['p']) for o in D['stand']]; P1 = [Vector(o['p']) for o in D['down']]
inv = np.array([M4(b['inv']) for b in B]); X = np.c_[np.array(D['pos']).reshape(-1, 3), np.ones(len(D['pos']) // 3)]
IX = np.array(D['ix']).reshape(-1, 4); W = np.array(D['w'], float).reshape(-1, 4); W /= W.sum(1, keepdims=True)
order = []; [order.append(i) for i in sorted(range(NB), key=lambda i: (lambda f, i: f(f, i))(lambda f, i: 0 if B[i]['up'] < 0 else 1 + f(f, B[i]['up']), i))]
def curves(keys):
    ob = bpy.data.objects.new('c', None); bpy.context.scene.collection.objects.link(ob); act = bpy.data.actions.new('c'); ob.animation_data_create().action = act; out = {}
    for n, pts in keys.items():
        ob[n] = 0.0; fc = act.fcurve_ensure_for_datablock(ob, f'["{n}"]')
        for t, v in pts: fc.keyframe_points.insert(t * 60, v)
        for k in fc.keyframe_points: k.interpolation = 'BEZIER'; k.handle_left_type = k.handle_right_type = 'AUTO_CLAMPED'
        fc.update(); out[n] = fc
    return lambda n, t: out[n].evaluate(t * 60)
END = 1.25
C = curves({
    # 倒下：重力加速，身側 0.52 秒著地，回彈兩公分再靜止
    'roll': [(0, 0), (.1, .035), (.24, .2), (.38, .56), (.52, 1), (.6, .965), (.72, 1), (END, 1)],
    'sag': [(0, 0), (.09, .3), (.2, .62), (.33, .8), (.46, .5), (.6, 0), (END, 0)],       # 四腿發軟
    'arm': [(0, 0), (.2, .06), (.36, .45), (.56, .95), (.66, 1.03), (.8, 1), (END, 1)],     # 前腿垂到躺姿
    'leg': [(0, 0), (.24, .05), (.4, .4), (.6, .94), (.72, 1.03), (.88, 1), (END, 1)],
    'spine': [(0, 0), (.16, .02), (.42, .5), (.58, 1.02), (.75, 1), (END, 1)],
    'neck': [(0, 0), (.08, -.1), (.3, .1), (.52, .62), (.67, 1.04), (.78, .97), (.9, 1), (END, 1)],   # 頭慢半拍甩落
    'tail': [(0, 0), (.3, -.1), (.6, .7), (.8, 1.05), (1, 1), (END, 1)]})
def group(n): return 'arm' if n.startswith(('front', 'clavicle')) else 'leg' if n.startswith('rear') else 'neck' if n.startswith(('neck', 'head', 'jaw', 'ear')) else 'tail' if n.startswith('tail') else 'roll' if n in ('root', 'hips') else 'spine'
def fk(q, root):
    M = [None] * NB
    for i in order:
        l = Matrix.LocRotScale(root if B[i]['n'] == 'root' else P0[i], q[i], None); M[i] = (base if B[i]['up'] < 0 else M[B[i]['up']]) @ l
    return M
def buckle(q, M, side, front, keep):
    """把腿縮短成 keep 倍：沿原本的彎向折，蹄的朝向隨小腿"""
    e = id[('front' if front else 'rear') + 'Horselink' + side]; k = B[e]['up']; h = B[k]['up']
    H, K, E = (M[i].to_translation() for i in (h, k, e)); l, m = (K - H).length, (E - K).length; u = (E - H); d = u.length; u.normalize()
    pole = K - H; pole -= u * pole.dot(u); pole += Vector((0, 0, -.02 if front else .02)); pole -= u * pole.dot(u); pole.normalize()
    w = d * keep; x = (l * l - m * m + w * w) / (2 * w); K2 = H + u * x + pole * math.sqrt(max(0, l * l - x * x)); E2 = H + u * w
    wq = lambda i: M[i].to_quaternion()
    qh = (K - H).rotation_difference(K2 - H) @ wq(h); up = wq(B[h]['up']); qk = qh @ q[k]; E1 = K2 + (qh @ wq(h).inverted()) @ (E - K); qk = (E1 - K2).rotation_difference(E2 - K2) @ qk
    out = list(q); out[h] = up.inverted() @ qh; out[k] = qh.inverted() @ qk
    # 蹄跟著往後折一些，不是直挺挺往下戳
    out[e] = (qk.inverted() @ wq(e)).slerp(q[e], .55); return out
def skin(M):
    T = np.array([np.array(x) for x in M]) @ inv; Y = np.einsum('nij,nj->ni', (T[IX] * W[..., None, None]).sum(1), X); return Y[:, :3]
main = IX[np.arange(len(IX)), W.argmax(1)]; name = [b['n'] for b in B]
import re as _re
TRUNK = np.array([not _re.match('front|rear|clavicle|tail|ear|jaw|head', name[i]) for i in main])
LEGS = {f + s: np.array([bool(_re.match(f + '|clavicle' if f == 'front' else f, name[i])) and _re.sub(r'_\d+$', '', name[i]).endswith(s) for i in main]) for f in ('front', 'rear') for s in 'LR'}
bq = base.to_quaternion(); bind = [Matrix(np.linalg.inv(x).tolist()).to_quaternion() for x in inv]
import re
def mirror(q, p):
    """整副姿勢左右鏡射：左骨離開靜姿的轉動鏡射後套到右骨"""
    def twin(i):
        m = re.match(r'^(.*[a-z])([LR])(_\d+)?$', B[i]['n'])
        return i if not m else next((j for j, o in enumerate(B) if re.sub(r'_\d+$', '', o['n']) == m[1] + ('R' if m[2] == 'L' else 'L')), i)
    M = fk(q, p); G = []
    for i in range(NB):
        j = twin(i); d = M[j].to_quaternion() @ (bq @ bind[j]).inverted(); G.append(Quaternion((d.w, d.x, -d.y, -d.z)) @ (bq @ bind[i]))
    w = base @ p; w.x = 2 * (base @ P0[id['root']]).x - w.x
    return [(bq if B[i]['up'] < 0 else G[B[i]['up']]).inverted() @ G[i] for i in range(NB)], base.inverted() @ w
def relax(q, p):
    """躺平後上側的腿因重力垂下：繞髖肩往下轉到蹄離地十公分內，關節的彎度照原姿勢"""
    M = fk(q, p); Y = skin(M)[:, 1]; q = list(q); floor = Y.min()
    if D['sp'] in ('wolf', 'boar'):   # 原本下側的腳掌比身體還低，整隻被腳墊高懸空：以軀幹為地面，下側的腿放平
        body = Y[TRUNK].min(); print(D['sp'], '軀幹離地 %.1f 公分' % ((body - floor) * 100)); floor = body
        for side in 'LR':
            for f in ('front', 'rear'):
                e = id[f + 'Horselink' + side]; k = B[e]['up']; h = B[k]['up']; own = LEGS[f + side]
                for joint in (h, k, e):
                    for _ in range(3):
                        M = fk(q, p); y = skin(M)[own]; j = y[:, 1].argmin(); under = floor - y[j, 1]
                        if under <= .002: break
                        H = M[joint].to_translation(); d = Vector(y[j]) - H; r = d.length; want = min(.9 * r, d.y + under * (.7 if joint != e else 1)); flat = Vector((d.x, 0, d.z)).normalized() * math.sqrt(max(1e-6, r * r - want * want))
                        t = d.rotation_difference(flat + Vector((0, want, 0))); up = M[B[joint]['up']].to_quaternion(); q[joint] = up.inverted() @ t @ M[joint].to_quaternion()
    for side in 'LR':
        for f in ('front', 'rear'):
            e = id[f + 'Horselink' + side]; k = B[e]['up']; h = B[k]['up']; toe = next(i for i in range(NB) if B[i]['n'].startswith(f + 'Toe' + side))
            # 野豬胸圍粗、前腿短，上側前腿垂到底會穿進肚子，只放下一點靠在胸前
            for joint, part in (((h, .25), (k, .3)) if D['sp'] == 'boar' and f == 'front' else ((h, .45), (k, .9)) if D['sp'] == 'boar' else ((h, .7), (k, 1))):
                M = fk(q, p); H, E = M[joint].to_translation(), M[toe].to_translation(); d = E - H; over = E.y - floor - .06
                if over <= 0: continue
                r = d.length; want = max(-.96 * r, d.y - over * part); flat = Vector((d.x, 0, d.z)).normalized() * math.sqrt(r * r - want * want); t = d.rotation_difference(flat + Vector((0, want, 0)))
                up = M[B[joint]['up']].to_quaternion(); q[joint] = up.inverted() @ t @ M[joint].to_quaternion()
    return q
def bake(L, P):
    rows = []; last = None; shift = np.zeros(3); N = round(END * 60)
    for f in range(N + 1):
        t = f / 60; q = []
        for i, b in enumerate(B):
            g = C(group(b['n']), t); s, z = S[i], L[i].copy()
            if s.dot(z) < 0: z.negate()
            d = s.inverted() @ z; d.normalize(); ax, an = d.to_axis_angle(); q.append(s @ Quaternion(ax, an * g))
        r = P0[id['root']].lerp(P, min(1, C('roll', t))); sag = C('sag', t); M = fk(q, r)
        if sag > .001:
            for side in 'LR':
                for front in (True, False): q = buckle(q, M, side, front, 1 - sag * (.4 if front else .3))
            M = fk(q, r)
        Y = skin(M); low = Y[:, 1].min(); Y[:, 1] -= low
        if last is not None:   # 貼地的點不滑
            on = (Y[:, 1] < .02) & (last[:, 1] < .02)
            if on.sum() > 3: shift[[0, 2]] += (last[on] - Y[on] - shift).mean(0)[[0, 2]]
        Y += [shift[0], 0, shift[2]]; last = Y; rows.append([base @ r + Vector((shift[0], -low, shift[2])), q])
    # 側倒本來就會往旁邊移一個髖高；太多的在身體已經離腳、還沒著地的那段扣回來，屍體和掉落物留在原地附近
    far = math.hypot(shift[0], shift[2]); cut = max(0, 1 - {'wolf': .7, 'boar': .8}.get(D['sp'], .62) / max(far, 1e-6)); print(D['sp'], '水平位移 %.2f → %.2f 公尺' % (far, far * (1 - cut)))
    if D['sp'] in ('wolf', 'boar'):   # 大隻的往側邊倒，髖部自己就會移出一公尺，也算進去，最多 0.85
        hip = lambda o: fk(o[1], base.inverted() @ o[0])[id['hips']].to_translation(); d = hip(rows[-1]) - hip(rows[0]); far = math.hypot(d.x, d.z); cut = max(0, 1 - .85 / far); shift = np.array([d.x, 0, d.z]); print(D['sp'], '髖部移 %.2f' % far)
    for f, o in enumerate(rows):
        u = min(1, max(0, (f / 60 - .2) / .36)); u = u * u * (3 - 2 * u); o[0] = base.inverted() @ (o[0] - Vector((shift[0], 0, shift[2])) * cut * u)
    return rows
J = json.load(open(f"{a[1]}/{D['keep']}.json")); times = [round(f / 60, 4) for f in range(round(END * 60) + 1)]
Z = P1[id['root']]; LR, ZR = mirror(L, Z)
for side, R in (('L', bake(relax(L, Z), Z)), ('R', bake(relax(LR, ZR), ZR))):
    key = f"{D['sp']}_death{side}"; tr = [{'name': 'root.position', 'type': 'vector', 'times': times, 'values': [round(x, 5) for p, _ in R for x in p]}]
    for i, b in enumerate(B):
        v = [R[0][1][i]]
        for p, q in R[1:]: v.append(q[i] if v[-1].dot(q[i]) >= 0 else -q[i])
        if max(v[0].rotation_difference(x).angle for x in v) < 1e-4: v = v[:1]; tt = [0]
        else: tt = times
        tr.append({'name': b['n'] + '.quaternion', 'type': 'quaternion', 'times': tt, 'values': [round(x, 5) for o in v for x in (o.x, o.y, o.z, o.w)]})
    J[key] = {**J[key], 'duration': times[-1], 'tracks': tr}
json.dump(J, open(f"{a[1]}/{D['keep']}.json", 'w'), separators=(',', ':'), ensure_ascii=False)
