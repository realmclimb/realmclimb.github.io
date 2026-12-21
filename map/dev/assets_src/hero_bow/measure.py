# 弓箭片段量測：直接讀 GLB（或 bake 後的 c/hero_bow.json 套男身），自己算正向運動學與線性蒙皮，單位換成遊戲公尺（×1.7）。
# 用法：
#   python3 -I measure.py 來源.glb [片段名 ...]              量原片（不給片段名＝全部）
#   python3 -I measure.py 來源.glb --baked c/hero_bow.json    量烘焙後的段（男身；髖部用烘焙值，其他骨用烘焙旋轉）
#   加 --frames 另外逐格列出射向、拉距、錨點距、鞋底、手進頭比例
# 量的東西（同 12-21 評估的定義）：
#   射向＝搭箭點（右手食指2＋中指2 中點）→ 箭台（左手食指1＋拇指2 中點）的水平角，0＝+Z 正前方，正＝偏 +X（角色左手邊）
#   拉距＝握把（左手骨＋左手中指1 中點）到搭箭點；錨點距＝搭箭點到 headfront；拉滿＝拉距>0.35 且錨點距<0.25
#   鞋底＝足部主權重頂點的最低高度；根位移＝髖部水平離第 0 格最遠距離與首尾淨位移
#   腳滑＝腳尖／腳踝著地（離該段最低點 2.5 cm 內）期間的水平滑動；原地走路先扣掉擬合的等速後退
#   手進頭＝右手頂點落在頭部橢球內的比例與最深深度（頭照遊戲縮放：男 0.921）；這是粗估，跟評估用的射線法差 1–2 cm
#   首尾差＝19 個主要關節相對髖部的平均位置差（判斷能不能循環）
import json, math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from g2c import read_glb, accessor

K = 1.7
HEAD_SCALE = 0.921
MAIN = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm',
        'RightHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 'RightUpLeg', 'RightLeg', 'RightFoot']


def q2m(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def slerp(a, b, u):
    d = float(np.dot(a, b))
    if d < 0: b, d = -b, -d
    if d > .9995: r = a + (b - a) * u
    else:
        th = math.acos(d); r = (math.sin((1 - u) * th) * a + math.sin(u * th) * b) / math.sin(th)
    return r / np.linalg.norm(r)


def sample(times, vals, t, quat):
    if t <= times[0]: return vals[0]
    if t >= times[-1]: return vals[-1]
    i = int(np.searchsorted(times, t, side='right')) - 1
    u = (t - times[i]) / (times[i + 1] - times[i])
    return slerp(vals[i], vals[i + 1], u) if quat else vals[i] + (vals[i + 1] - vals[i]) * u


class Rig:
    def __init__(self, doc, binc):
        self.doc, self.binc = doc, binc
        N = doc['nodes']
        self.names = [n['name'].replace(':', '') for n in N]
        self.idx = {n: i for i, n in enumerate(self.names)}
        self.parent = [-1] * len(N)
        for i, n in enumerate(N):
            for c in n.get('children', []): self.parent[c] = i
        self.order, seen = [], set()
        def visit(i):
            self.order.append(i)
            for c in N[i].get('children', []): visit(c)
        for r in doc['scenes'][doc.get('scene', 0)]['nodes']: visit(r)
        self.rest_t = [np.array(n.get('translation', [0, 0, 0]), float) for n in N]
        self.rest_q = [np.array(n.get('rotation', [0, 0, 0, 1]), float) for n in N]
        self.rest_s = [np.array(n.get('scale', [1, 1, 1]), float) for n in N]
        mesh_node = next(i for i, n in enumerate(N) if 'skin' in n)
        skin = doc['skins'][N[mesh_node]['skin']]
        self.joints = skin['joints']
        self.ibm = accessor(doc, binc, skin['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
        prim = doc['meshes'][N[mesh_node]['mesh']]['primitives'][0]
        self.pos = accessor(doc, binc, prim['attributes']['POSITION'])
        self.ji = accessor(doc, binc, prim['attributes']['JOINTS_0']).astype(int)
        self.jw = accessor(doc, binc, prim['attributes']['WEIGHTS_0'])
        main = self.ji[np.arange(len(self.ji)), self.jw.argmax(1)]
        jn = [self.names[j] for j in self.joints]
        pick = lambda f: np.array([i for i, m in enumerate(main) if f(jn[m])])
        self.feet = pick(lambda n: 'Foot' in n or 'Toe' in n)
        self.rhand = pick(lambda n: n.startswith('mixamorigRightHand'))
        self.headv = pick(lambda n: n in ('mixamorigHead', 'mixamorigHeadTop_End', 'headfront'))
        # 頭部橢球：靜止時頭部頂點在頭骨座標的外框（去掉最外 1% 的耳鼻尖）
        W = self.world({})
        hinv = np.linalg.inv(W[self.idx['mixamorigHead']])
        hp = (hinv[:3, :3] @ self.pos[self.headv].T).T + hinv[:3, 3]
        lo, hi = np.percentile(hp, 1, 0), np.percentile(hp, 99, 0)
        self.hc, self.hr = (lo + hi) / 2, (hi - lo) / 2

    def world(self, local, head=1.0):
        W = [None] * len(self.names)
        for i in self.order:
            t, q = local.get(i, (self.rest_t[i], self.rest_q[i]))
            M = np.eye(4); M[:3, :3] = q2m(q) * self.rest_s[i]; M[:3, 3] = t
            if self.names[i] == 'mixamorigHead': M[:3, :3] *= head
            W[i] = M if self.parent[i] < 0 else W[self.parent[i]] @ M
        return W

    def skin(self, W, verts):
        S = np.stack([W[j] @ self.ibm[k] for k, j in enumerate(self.joints)])
        ji, jw, p = self.ji[verts], self.jw[verts], np.c_[self.pos[verts], np.ones(len(verts))]
        out = np.zeros((len(verts), 3))
        for c in range(4):
            out += jw[:, c:c + 1] * np.einsum('nij,nj->ni', S[ji[:, c]], p)[:, :3]
        return out


def glb_frames(rig, anim):
    chans, tmax = [], 0
    for ch in anim['channels']:
        path = ch['target']['path']
        if path not in ('translation', 'rotation'): continue
        s = anim['samplers'][ch['sampler']]
        t = accessor(rig.doc, rig.binc, s['input'])[:, 0]; v = accessor(rig.doc, rig.binc, s['output'])
        chans.append((ch['target']['node'], path, t, v)); tmax = max(tmax, t[-1])
    n = int(round(tmax * 30))
    frames = []
    for f in range(n + 1):
        loc = {}
        for node, path, t, v in chans:
            cur = loc.get(node, [rig.rest_t[node], rig.rest_q[node]])
            if path == 'translation': cur = [sample(t, v, f / 30, False), cur[1]]
            else: cur = [cur[0], sample(t, v, f / 30, True)]
            loc[node] = cur
        # seg.py 只留髖部位置，其他骨用靜止長度（原片非髖位置軌與靜止值差 ≤3 mm）
        frames.append({k: (val[0] if rig.names[k] == 'mixamorigHips' else rig.rest_t[k], val[1]) for k, val in loc.items()})
    return frames


def baked_frames(rig, clip):
    tr = {t['name']: t for t in clip['tracks']}
    n = int(round(clip['duration'] * 30))
    frames = []
    for f in range(n + 1):
        loc = {}
        for name, t in tr.items():
            bone, prop = name.rsplit('.', 1); i = rig.idx[bone]
            k = min(f, len(t['times']) - 1)
            if prop == 'quaternion':
                q = np.array(t['values'][k * 4:k * 4 + 4]); loc[i] = (loc.get(i, (rig.rest_t[i], None))[0], q / np.linalg.norm(q))
            else:
                loc[i] = (np.array(t['values'][k * 3:k * 3 + 3]), loc.get(i, (None, rig.rest_q[i]))[1])
        for i, (tt, q) in list(loc.items()):
            loc[i] = (rig.rest_t[i] if tt is None else tt, rig.rest_q[i] if q is None else q)
        frames.append(loc)
    return frames


def analyze(rig, frames, walk=False):
    P = lambda W, n: W[rig.idx['mixamorig' + n]][:3, 3] * K if n != 'headfront' else W[rig.idx['headfront']][:3, 3] * K
    rows = []
    for loc in frames:
        W = rig.world(loc, HEAD_SCALE)
        nock = (P(W, 'RightHandIndex2') + P(W, 'RightHandMiddle2')) / 2
        rest = (P(W, 'LeftHandIndex1') + P(W, 'LeftHandThumb2')) / 2
        grip = (P(W, 'LeftHand') + P(W, 'LeftHandMiddle1')) / 2
        d = rest - nock
        hips = W[rig.idx['mixamorigHips']]
        fwd = hips[:3, :3] @ np.array([0, 0, 1.0])
        sole = rig.skin(W, rig.feet)[:, 1].min() * K
        # 手進頭：右手頂點換到頭骨座標，落在橢球內的比例；深度＝(1−r)×最短半徑
        hv = rig.skin(W, rig.rhand)
        Hm = W[rig.idx['mixamorigHead']]; inv = np.linalg.inv(Hm)
        hp = (inv[:3, :3] @ hv.T).T + inv[:3, 3]
        r = np.sqrt((((hp - rig.hc) / rig.hr) ** 2).sum(1))
        inside = r < 1
        depth = float(((1 - r[inside]).max() * rig.hr.min() * HEAD_SCALE * K)) if inside.any() else 0.0
        rel = np.array([P(W, n) - P(W, 'Hips') for n in MAIN[1:]])
        rows.append(dict(
            yaw=math.degrees(math.atan2(d[0], d[2])), pitch=math.degrees(math.atan2(d[1], math.hypot(d[0], d[2]))),
            pull=float(np.linalg.norm(grip - nock)), anchor=float(np.linalg.norm(nock - P(W, 'headfront'))),
            hip=P(W, 'Hips'), hipyaw=math.degrees(math.atan2(fwd[0], fwd[2])), sole=float(sole),
            inhead=float(inside.mean()), depth=depth, rel=rel,
            toes=[P(W, 'LeftToeBase'), P(W, 'RightToeBase'), P(W, 'LeftFoot'), P(W, 'RightFoot')],
            fist=float(np.linalg.norm(P(W, 'LeftHandMiddle3') - P(W, 'LeftHand')))))
    return rows


def summary(name, rows):
    n = len(rows)
    hip0 = rows[0]['hip']
    dev = max(math.hypot(r['hip'][0] - hip0[0], r['hip'][2] - hip0[2]) for r in rows)
    net = rows[-1]['hip'] - hip0
    drawn = [i for i, r in enumerate(rows) if r['pull'] > .35 and r['anchor'] < .25]
    seam = np.linalg.norm(rows[0]['rel'] - rows[-1]['rel'], axis=1)
    # 腳滑：每個腳點在著地格（離最低點 2.5 cm 內）的水平移動；先扣掉等速後退（原地走路）
    slides = []
    for k in range(4):
        pts = np.array([r['toes'][k] for r in rows]); low = pts[:, 1].min()
        on = pts[:, 1] <= low + .025
        v = np.diff(pts[:, [0, 2]], axis=0) * 30
        both = on[1:] & on[:-1]
        vel = np.median(v[both], 0) if both.any() else np.zeros(2)
        worst = 0; run = None
        for i in range(n):
            if on[i]:
                run = i if run is None else run
                drift = (pts[i, [0, 2]] - pts[run, [0, 2]]) - vel * (i - run) / 30
                worst = max(worst, float(np.linalg.norm(drift)))
            else: run = None
        slides.append((worst, float(np.linalg.norm(vel))))
    pen = [i for i, r in enumerate(rows) if r['inhead'] > 0]
    out = {
        'name': name, 'frames': n, 'sec': round((n - 1) / 30, 3),
        '根位移_最遠cm': round(dev * 100, 1), '根位移_首尾cm': round(math.hypot(net[0], net[2]) * 100, 1),
        '髖朝向°': [round(min(r['hipyaw'] for r in rows), 1), round(max(r['hipyaw'] for r in rows), 1)],
        '射向°_全段': [round(min(r['yaw'] for r in rows), 1), round(max(r['yaw'] for r in rows), 1)],
        '拉滿格': [drawn[0], drawn[-1]] if drawn else None, '拉滿格數': len(drawn),
        '射向°_拉滿': [round(min(rows[i]['yaw'] for i in drawn), 1), round(max(rows[i]['yaw'] for i in drawn), 1)] if drawn else None,
        '仰角°_拉滿': [round(min(rows[i]['pitch'] for i in drawn), 1), round(max(rows[i]['pitch'] for i in drawn), 1)] if drawn else None,
        '拉距m': [round(min(r['pull'] for r in rows), 2), round(max(r['pull'] for r in rows), 2)],
        '錨點距m_最小': round(min(r['anchor'] for r in rows), 3),
        '鞋底cm': [round(min(r['sole'] for r in rows) * 100, 1), round(max(r['sole'] for r in rows) * 100, 1)],
        '首尾差cm_平均': round(float(seam.mean()) * 100, 2), '首尾差cm_最大': round(float(seam.max()) * 100, 2),
        '腳滑cm_左尖右尖左踝右踝': [round(s[0] * 100, 1) for s in slides],
        '著地後退速m/s': round(max(s[1] for s in slides), 2),
        '手進頭格': [pen[0], pen[-1]] if pen else None, '手進頭最深cm': round(max(r['depth'] for r in rows) * 100, 1),
        '手進頭最大比例': round(max(r['inhead'] for r in rows), 2),
        '持弓手握拳(中指3到手骨m)': [round(min(r['fist'] for r in rows), 3), round(max(r['fist'] for r in rows), 3)],
    }
    return out


def main():
    a = sys.argv[1:]
    if not a: raise SystemExit('用法：python3 -I measure.py 來源.glb [片段名 ...] [--baked c/hero_bow.json] [--frames]')
    doc, binc = read_glb(a[0])
    rig = Rig(doc, binc)
    per = '--frames' in a
    a = [x for x in a[1:] if x != '--frames']
    if '--baked' in a:
        J = json.load(open(a[a.index('--baked') + 1]))
        items = [(k, baked_frames(rig, c)) for k, c in J.items()]
    else:
        anims = {x['name']: x for x in doc['animations']}
        items = [(k, glb_frames(rig, anims[k])) for k in (a or anims)]
    for name, frames in items:
        rows = analyze(rig, frames)
        print(json.dumps(summary(name, rows), ensure_ascii=False))
        if per:
            for i, r in enumerate(rows):
                print(f'  f{i:3d} 射向 {r["yaw"]:7.1f} 仰角 {r["pitch"]:6.1f} 拉距 {r["pull"]:.2f} 錨點 {r["anchor"]:.3f} '
                      f'鞋底 {r["sole"]*100:5.1f} 手進頭 {r["inhead"]:.2f}/{r["depth"]*100:4.1f}cm 髖朝向 {r["hipyaw"]:6.1f}')


if __name__ == '__main__':
    main()
