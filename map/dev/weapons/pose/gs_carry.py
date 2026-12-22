"""雙手劍另一案（乙）：走、跑時右手單手扛肩。劍面平貼右肩，劍身往後上方斜出去；左手照原動作擺。
站著仍是兩手握（甲案的站姿），起步時把劍從身前舉過右肩（lift 一段），停下時沿原路放回。男女共用。"""
from engine import *

LIM = {'d': (-17, 17), 'e': (-17, 17), 'φ': (-60, 110), 'a': (-25, 95), 'r': (-70, 100), 'p': (-90, 90), 'b': (20, 142)}
TIGHT = {'d': .8, 'e': 1.2, 'a': .35, 'φ': .3, 'b': .2, 'p': .25, 'r': .3}
WIDE = .085      # 劍身半寬
START = [dict(φ=25, a=30, r=10, b=115, p=-20, d=0, e=0), dict(φ=45, a=20, r=0, b=120, p=-50, d=0, e=0), dict(φ=10, a=40, r=30, b=120, p=20, d=0, e=0)]


def rest_on(W, top, pitch, out, fwd=.0):
    """劍平躺在右肩上：回傳劍軸（往後上 pitch 度、往外 out 度）與通過肩頂的點"""
    T = yaw(W['Spine2']); turn = np.arctan2(T[0, 2], T[2, 2]); S = ry(D(turn) * .35); p, o = R(pitch), R(out); d = S @ np.array((-np.sin(o) * np.cos(p), np.sin(p), -np.cos(o) * np.cos(p))); return d, W['RightArm'][:3, 3] + T @ np.array((-.005, top, fwd))


def hand(kit, W, field, d, spot, grip, prev, keep=.02, face=1.):
    """右手握在劍軸上、離肩頂 grip 公尺；劍面朝下貼肩（face），手與前臂不進身體"""
    at = spot - d * grip; down = nz(np.array((0, -1., 0)) - d * -d[1])
    def goal(H):
        h = H['R']; p, a = palm(h, 'R'), h[:3, 2]; el = H['Re']; wr = h[:3, 3]; pts = np.vstack((p, wr, (wr + el) / 2, el, p + a * np.array((.17, .3, .5, .7, .95, 1.2, 1.38))[:, None], p + a * .17 + h[:3, 1] * .16, p + a * .17 - h[:3, 1] * .16)); gap = np.array((.03, .03, .035, .035, .03, .012, .035, .035, .035, .035, .035, .02, .02))
        return np.concatenate(((p - at) * 5, (a - d) * 1.6, field.push(pts, gap) * 5))
    return best(W, kit.sex, ([prev] if prev else []) + [{'R': s} for s in START], 'R', goal, prev, keep=keep, tight=TIGHT, limit=LIM, rounds=60)


def blade(kit, w, spot, d):
    """劍面轉到貼著肩：繞劍軸轉，讓寬面朝下。握在右手，掌心固定"""
    m = kit.held(w, 'R', slide=-.009); a = m[:3, 2]; up = nz(np.array((0, 1., 0)) - a * a[1]); side = np.cross(up, a); return mat(np.column_stack((side, up, a)), m[:3, 3])      # 劍的 X 是寬面方向


SET = {'MH_WALK': dict(pitch=36, out=13, fwd=2, grip=.285, twist=-4, n=20), 'MH_RUN': dict(pitch=33, out=15, fwd=12, grip=.29, twist=-4, n=16)}


def carry(kit, clip, F, skin):
    c = SET[clip]; n = len(F) - 1; Ws = [lean(kit, W, c['fwd'], c['twist']) for W in F[:-1]]; fields = [Field(skin, W) for W in Ws]; hip = [W['Hips'][1, 3] for W in Ws]; late = lagged(hip, .1); prev = None; done = []
    for i in list(range(n)) * 2:
        W = Ws[i]; d, spot = rest_on(W, c.get('top', .115), c['pitch'] + 60 * late[i], c['out'] + 4 * (kit.sex == 'f')); q, e = hand(kit, W, fields[i], d, spot, c['grip'], prev); prev = q; done.append((W, {'R': dict(q['R']), 'L': None}, e, d))
    done = done[-n:]; print(clip, '最大誤差', round(max(x[2] for x in done), 3), flush=True); out = []; base = [angles(W, kit.sex) for W in F[:-1]]; mean = {k: np.mean([b['L'][k] for b in base]) for k in KEYS}
    ring = [(W, {'R': dict(q['R'])}) for W, q, *_ in done]; ring = ring[-3:] + ring + ring[:3]; smooth(ring, 'R', kit.sex, 2); ring = ring[3:-3]
    for i, (W, q) in enumerate(ring):
        l = dict(base[i]['L']); k = .62 if clip == 'MH_RUN' else .9; l['φ'] = mean['φ'] * k + (l['φ'] - mean['φ']) * k; l['a'] = min(32, max(14, mean['a'] * .6 + 6)); l['r'] = float(np.clip(l['r'], -20, 40)); l['b'] = float(np.clip(l['b'], 12, 95)); l['d'], l['e'] = float(np.clip(l['d'], -8, 10)), float(np.clip(l['e'], -8, 10)); q['L'] = l; w = put(W, q, kit.sex); out.append(Pose(w, q, {'trial-sword': ('R', blade(kit, w, None, None))}, (.35, 1), F[i]))
    return out + [out[0]]


def lift(kit, idle, top, skin, n=24):
    """從兩手握在身前，舉過右肩到扛好。idle、top 是頭尾兩格。左手一開始就放開柄尾。這裡等速，起停的緩急由播放器管"""
    out = []; a0, a1 = idle.gear['trial-sword'][1], top.gear['trial-sword'][1]; q0 = Matrix(a0[:3, :3].tolist()).to_quaternion(); q1 = Matrix(a1[:3, :3].tolist()).to_quaternion(); p0, p1 = a0[:3, 3], a1[:3, 3]; d0, d1 = a0[:3, 2], a1[:3, 2]; mid = nz(np.array((-.62, .78, .1))); prev = {'R': dict(idle.q['R'])}
    for i in range(n + 1):
        u = i / n; f = u; W = mix(idle.W, top.W, f); d = arc(arc(d0, mid, min(1, 2 * f)), arc(mid, d1, max(0, 2 * f - 1)), f); at = p0 * (1 - f) + p1 * f + np.array((-.10, .02, .08)) * np.sin(np.pi * f); field = Field(skin, W)
        if 0 < i < n:
            goal = lambda H: np.concatenate(((palm(H['R'], 'R') - at) * 4, (H['R'][:3, 2] - d) * 1.2, field.push(palm(H['R'], 'R') + d * np.array((.2, .45, .8, 1.3))[:, None], .06) * 5, field.push(np.vstack((H['R'][:3, 3], (H['R'][:3, 3] + H['Re']) / 2)), .035) * 4)); q, e = best(W, kit.sex, [prev], 'R', goal, prev, keep=.03, tight=TIGHT, limit={**LIM, 'b': (3, 142), 'a': (-35, 95), 'r': (-90, 100)}); prev = q
            r = q['R']
        else: r = (idle if i == 0 else top).q['R']
        out.append([W, {'R': dict(r), 'L': None}, f])
    smooth(out, 'R', kit.sex, 2); done = []
    for W, q, f in out:
        k = ease((f - .06) / .8); q['L'] = blendarm(W, idle.q['L'], top.q['L'], k, 'L', kit.sex); q['L'].update({j: float(np.clip(q['L'][j], -19, 19)) for j in 'de'}); w = put(W, q, kit.sex); g0, g1 = kit.held(w, 'R', slide=-.009, turn=rz(90)), blade(kit, w, None, None); x = float(D(np.arctan2(*( (np.linalg.inv(g0) @ g1)[[1, 0], [0, 0]])))); x = (x + 90) % 180 - 90 if f < .5 else x
        done.append(Pose(w, q, {'trial-sword': ('R', None)}, (1 - .65 * ease(f / .12), 1), idle.base)); done[-1].k = f
    # 刀面在途中慢慢轉到貼肩：頭尾的滾轉角之間平滑過去（劍兩面相同，走近的一邊）
    H = lambda p: np.linalg.inv(p.W['RightHand']); r0 = Matrix((H(done[0]) @ a0)[:3, :3].tolist()).to_quaternion(); g = (H(done[-1]) @ a1)[:3, :3]; r1 = min((Matrix((g @ rz(t)).tolist()).to_quaternion() for t in (0, 180)), key=lambda q: r0.rotation_difference(q).angle)
    for p in done: m = p.W['RightHand'] @ mat(np.array(r0.slerp(r1, ease(p.k)).to_matrix()), np.zeros(3)); m[:3, 3] = kit.held(p.W, 'R', slide=-.009)[:3, 3]; p.gear['trial-sword'] = ('R', m)
    return done


def add(src, sex):
    """把扛肩（alt:MH_WALK、alt:MH_RUN、lift）與 gs_more.py 的其餘招式接到已烘好的雙手劍資料後面（甲案由 bake_pair.py 產生，先跑它）"""
    import bake, hashlib, gs_pair, gs_more
    kit = Kit(src, 'gs', sex); skin = Skin(kit.d); name = 'gs' + sex; head, text = bake.TRACKS.read_text().split('export const tracks = '); T = json.loads(text); t = T[name]; f = bake.HERE.parent / f'{name}.bin'
    old = [k for k in t['ranges'] if k not in t.get('extra', NEW)]; end = max(sum(t['ranges'][k]) + 1 for k in old); raw = f.read_bytes()[:end * 41 * 2]; new = {}
    for c, v in SET.items(): new['alt:' + c] = carry(kit, c, kit.clips.frames(c, v['n'], True, True), skin)
    new['lift'] = lift(kit, gs_pair.cycle(kit, 'Idle', kit.clips.frames('Idle', 16, True, True))[0], new['alt:MH_WALK'][0], skin); new = {**gs_more.make(kit), **new}; new = {k: v for k, v in new.items() if k not in old}; kit.poses = new; legs = []; t['body'] = {}; t['extra'] = list(new); t['ranges'] = {k: t['ranges'][k] for k in old}; t['hold'] = {k: t['hold'][k] for k in old}
    for k in new:
        a, h = bake.rows(kit, k, ['trial-sword']); t['ranges'][k] = [end, len(a) - 1]; t['hold'][k] = [[0, 'R']]; end += len(a); raw += np.rint(a * 16000).clip(-32768, 32767).astype('<i2').tobytes()
        if k.startswith('alt:'): b = bake.torso(kit, k); t['body'][k] = [len(legs), len(b) - 1]; legs += b.tolist()
    raw += np.rint(np.array(legs) * 16000).astype('<i2').tobytes(); f.write_bytes(raw); t['v'] = hashlib.sha256(raw).hexdigest()[:10]; bake.TRACKS.write_text(head + 'export const tracks = ' + json.dumps(T, ensure_ascii=False, separators=(',', ':')).replace('},"', '},\n"') + '\n'); print(name, '已加上扛肩與其餘招式', {k: t['ranges'][k] for k in new})


NEW = ('alt:MH_WALK', 'alt:MH_RUN', 'lift')
if __name__ == '__main__':
    for s in sys.argv[2:] or 'm': add(sys.argv[1], s)      # gs_carry.py 錄影目錄 m f
