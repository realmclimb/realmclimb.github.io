"""雙手劍另一案（乙）：走、跑時右手單手扛肩。劍面平貼右肩，劍身往後上方斜出去；左手照原動作擺。
站著仍是兩手握（甲案的站姿），起步時把劍從身前舉過右肩（lift 一段），停下時沿原路放回。男女共用。"""
from engine import *
from gs_contact import contact
from types import SimpleNamespace

LIM = {'d': (-19, 19), 'e': (-19, 19), 'φ': (-60, 110), 'a': (-32, 95), 'r': (-70, 100), 'p': (-90, 90), 'b': (20, 142)}
TIGHT = {'d': .8, 'e': 1.2, 'a': .35, 'φ': .3, 'b': .2, 'p': .25, 'r': .3}
WIDE = .085      # 劍身半寬
START = [dict(φ=25, a=30, r=10, b=115, p=-20, d=0, e=0), dict(φ=45, a=20, r=0, b=120, p=-50, d=0, e=0), dict(φ=10, a=40, r=30, b=120, p=20, d=0, e=0)]


def rest_on(W, x):
    """劍平躺在右肩上。x＝(上仰, 往外, 肩頂往上, 往外移, 往前移, 滾轉, 握點離肩頂)，度與公尺。回傳武器矩陣（原點在握點）"""
    T = yaw(W['Spine2']); turn = np.arctan2(T[0, 2], T[2, 2]); S = ry(D(turn)); p, o = R(x[0]), R(x[1]); d = S @ np.array((-np.sin(o) * np.cos(p), np.sin(p), -np.cos(o) * np.cos(p)))
    up = nz(np.array((0, 1., 0)) - d * d[1]); return mat(np.column_stack((np.cross(up, d), up, d)) @ rz(x[5]), W['RightArm'][:3, 3] + T @ np.array((x[3], x[2], x[4])) - d * x[6])


NEAR = np.array((33, 32, .16, -.10, .05, 0, .38)); SPAN = np.array((5, 7, .025, .03, .03, 9, .03))      # 偏好的擺法，與每一項大約可以挪多少


def settle(kit, Ws, chk, name):
    """劍跟著胸口整塊走，所以整圈只要找一個擺法：用三角面相交數直接搜尋，不陷進肩、頸、頭髮、披肩，右手也搆得到"""
    memo = Path(__file__).with_name('gs_rest.json'); table = json.loads(memo.read_text()) if memo.exists() else {}      # 搜尋結果存檔，重烘不必再找；改了 NEAR 就把檔案刪掉
    if name in table: x = np.array(table[name]); return x, 0, np.linalg.inv(Ws[0]['Spine2']) @ rest_on(Ws[0], x)
    W0 = Ws[0]; inv = np.linalg.inv(W0['Spine2']); T = yaw(W0['Spine2']); some = Ws[::max(1, len(Ws) // 6)]; rng = np.random.default_rng(7)
    lo, hi = np.array((24, 12, .10, -.25, -.05, -35, .31)), np.array((50, 56, .28, .02, .13, 35, .47))
    def cost(x, cap=1e9):
        M = rest_on(W0, x); at = T.T @ (M[:3, 3] - W0['RightArm'][:3, 3]); c = 14 * float((((x - NEAR) / SPAN) ** 2).mean()) + 2500 * max(0, at[0] - .05) + 3000 * max(0, np.linalg.norm(at) - .285); L = inv @ M
        for W in some:
            if c > cap: break
            h = chk(SimpleNamespace(W=W, gear={'trial-sword': ('R', W['Spine2'] @ L)})); c += h.get('身體', 0) + h.get('mixamorigHead', 0) + .5 * sum(v for k, v in h.items() if 'cloak' in k)
        return c
    best_, c = NEAR.copy(), cost(NEAR); size = 1.
    for i in range(900):
        x = np.clip(best_ + rng.normal(size=7) * SPAN * size * (rng.random(7) < .55), lo, hi); d = cost(x, c)
        if d < c: best_, c = x, d
        elif i % 90 == 89: size *= .75
    table[name] = best_.round(5).tolist(); memo.write_text(json.dumps(table, indent=1)); return best_, c, inv @ rest_on(W0, best_)


def hand(kit, W, field, d, at, prev, keep=.02):
    """右手握在 at、拇指朝劍尖 d；手與前臂不進身體"""
    def goal(H):
        h = H['R']; p, a = palm(h, 'R'), h[:3, 2]; el = H['Re']; wr = h[:3, 3]; pts = np.vstack((p, wr, (wr + el) / 2, el)); gap = np.array((.03, .03, .035, .035))
        return np.concatenate(((p - at) * 8, (a - d) * 2.4, field.push(pts, gap) * 5))
    return best(W, kit.sex, ([prev] if prev else []) + [{'R': s} for s in START], 'R', goal, prev, keep=keep, tight=TIGHT, limit=LIM, rounds=60)


def blade(kit, w, M):
    """劍放在 settle 算好的朝向，握點落在掌心"""
    m = kit.held(w, 'R', slide=-.009); return mat(M[:3, :3], m[:3, 3])


SET = {'MH_WALK': dict(fwd=2, twist=-2, n=20), 'MH_RUN': dict(fwd=12, twist=-2, n=16)}


def carry(kit, clip, F, skin):
    c = SET[clip]; Ws = [lean(kit, W, c['fwd'], c['twist']) for W in F[:-1]]; x, left_, L = settle(kit, Ws, contact(kit), kit.sex + clip); print(clip, '擺法', x.round(2), '相交分數', round(left_, 1), flush=True)
    W0 = Ws[0]; M = W0['Spine2'] @ L; q0, e = hand(kit, W0, Field(skin, W0), M[:3, 2], M[:3, 3], None); w0 = put(W0, q0 | {'L': angles(W0, kit.sex)['L']}, kit.sex); inv = np.linalg.inv(W0['Spine2']); print(clip, '右手誤差', round(e, 3), {k: round(v) for k, v in q0['R'].items()}, flush=True)
    base = [angles(W, kit.sex) for W in F[:-1]]; mean = {k: np.mean([b['L'][k] for b in base]) for k in KEYS}; out = []
    for i, W in enumerate(Ws):      # 右手、劍、胸口是一整塊；左手照原動作擺，幅度收小
        l = dict(base[i]['L']); k = .62 if clip == 'MH_RUN' else .9; l['φ'] = mean['φ'] * k + (l['φ'] - mean['φ']) * k; l['a'] = min(32, max(14, mean['a'] * .6 + 6)); l['r'] = float(np.clip(l['r'], -20, 40)); l['b'] = float(np.clip(l['b'], 12, 95)); l['d'], l['e'] = float(np.clip(l['d'], -8, 10)), float(np.clip(l['e'], -8, 10))
        w = put(W, {'L': l, 'R': base[i]['R']}, kit.sex)
        for b in w0:
            if b.startswith(('RightShoulder', 'RightArm', 'RightForeArm', 'RightHand')): w[b] = W['Spine2'] @ inv @ w0[b]
        out.append(Pose(w, {'R': dict(q0['R']), 'L': l}, {'trial-sword': ('R', blade(kit, w, W['Spine2'] @ L))}, (.35, 1), F[i]))
    return out + [out[0]]


ARC = {'m': (-.62, .78, .1, -.10, .02, .08, 0, 0, 0), 'f': (-.672, .758, .077, -.091, .026, .08, -.007, 0, -.013)}      # 劍舉到一半的朝向、途中往外挪、靠近肩時再讓開。已對走跑各相位的頭、頸、披肩查過


def route(x, A, B):
    """胸口座標裡從 A（身前）舉到 B（肩上）的劍：f 0～1 → 矩陣。刀面走近的一邊慢慢轉"""
    mid = nz(np.array(x[:3])); q0 = Matrix(A[:3, :3].tolist()).to_quaternion(); q1 = min((Matrix((B[:3, :3] @ rz(t)).tolist()).to_quaternion() for t in (0, 180)), key=lambda q: q0.rotation_difference(q).angle)
    def at(f):
        d = arc(arc(A[:3, 2], mid, min(1, 2 * f)), arc(mid, B[:3, 2], max(0, 2 * f - 1)), f); h = np.sin(np.pi * f); p = A[:3, 3] * (1 - f) + B[:3, 3] * f + np.array(x[3:6]) * h + np.array(x[6:]) * h * h * f * 1.5; r = np.array(q0.slerp(q1, ease(f)).to_matrix())
        return mat(np.array(Vector(r[:, 2]).rotation_difference(Vector(d)).to_matrix()) @ r, p)
    return at


def lift(kit, idle, top, skin, n=24):
    """從兩手握在身前，舉過右肩到扛好。右手精準跟著 route，左手放開柄尾。這裡等速，起停的緩急由播放器管"""
    chest = lambda p: np.linalg.inv(p.W['Spine2']) @ p.gear['trial-sword'][1]; at = route(ARC[kit.sex], chest(idle), chest(top)); prev = {'R': dict(idle.q['R'])}; L = []; worst = 0
    for i in range(n + 1):
        f = i / n; W = mix(idle.W, top.W, f)
        if 0 < i < n: M = W['Spine2'] @ at(f); prev, e = hand(kit, W, Field(skin, W), M[:3, 2], M[:3, 3] + M[:3, 2] * .009, prev, keep=.012); worst = max(worst, e)
        L.append((W, {'R': dict(prev['R'] if 0 < i < n else (idle if i == 0 else top).q['R'])}))
    smooth(L, 'R', kit.sex, 1); print('舉劍 右手誤差', round(worst, 3), flush=True); done = []
    for i, (W, q) in enumerate(L):
        f = i / n; q['L'] = blendarm(W, idle.q['L'], top.q['L'], ease((f - .06) / .8), 'L', kit.sex)
        for s in 'LR': q[s].update({j: float(np.clip(q[s][j], -19, 19)) for j in 'de'})
        w = put(W, q, kit.sex); M = W['Spine2'] @ at(f); done.append(Pose(w, q, {'trial-sword': ('R', mat(M[:3, :3], kit.held(w, 'R', slide=-.009)[:3, 3]))}, (1 - .65 * ease(f / .12), 1), idle.base))
    return done


def add(src, sex):
    """把扛肩（alt:MH_WALK、alt:MH_RUN、lift）與 gs_more.py 的其餘招式接到已烘好的雙手劍資料後面（甲案由 bake_pair.py 產生，先跑它）"""
    import bake, hashlib, gs_pair, gs_more
    kit = Kit(src, 'gs', sex); skin = Skin(kit.d); name = 'gs' + sex; head, text = bake.TRACKS.read_text().split('export const tracks = '); T = json.loads(text); t = T[name]; f = bake.HERE.parent / f'{name}.bin'
    old = [k for k in t['ranges'] if k not in t.get('extra', NEW)]; end = max(sum(t['ranges'][k]) + 1 for k in old); raw = bytearray(f.read_bytes()[:end * 41 * 2]); new = {}
    swap = gs_more.block(kit); kit.poses = swap
    for k in swap:      # 格擋換成手肘不交叉的版本，格數不變，直接換掉原來的列
        a, _ = bake.rows(kit, k, ['trial-sword']); at, n = t['ranges'][k]; assert len(a) == n + 1; raw[at * 82:(at + n + 1) * 82] = np.rint(a * 16000).clip(-32768, 32767).astype('<i2').tobytes()
    for c, v in SET.items(): new['alt:' + c] = carry(kit, c, kit.clips.frames(c, v['n'], True, True), skin)
    new['lift'] = lift(kit, gs_pair.cycle(kit, 'Idle', kit.clips.frames('Idle', 16, True, True))[0], new['alt:MH_WALK'][0], skin); new = {**gs_more.make(kit), **new}; new = {k: v for k, v in new.items() if k not in old}; kit.poses = new; legs = []; t['body'] = {}; t['extra'] = list(new); t['ranges'] = {k: t['ranges'][k] for k in old}; t['hold'] = {k: t['hold'][k] for k in old}
    for k in new:
        a, h = bake.rows(kit, k, ['trial-sword']); t['ranges'][k] = [end, len(a) - 1]; t['hold'][k] = [[0, 'R']]; end += len(a); raw += np.rint(a * 16000).clip(-32768, 32767).astype('<i2').tobytes()
        if k.startswith('alt:'): b = bake.torso(kit, k); t['body'][k] = [len(legs), len(b) - 1]; legs += b.tolist()
    raw += np.rint(np.array(legs) * 16000).astype('<i2').tobytes(); f.write_bytes(raw); t['torso'] = torso_of(kit, t['ranges']); t['head'] = HEAD[sex]; t['v'] = hashlib.sha256(raw).hexdigest()[:10]; bake.TRACKS.write_text(head + 'export const tracks = ' + json.dumps(T, ensure_ascii=False, separators=(',', ':')).replace('},"', '},\n"') + '\n'); print(name, '已加上扛肩與其餘招式', {k: t['ranges'][k] for k in new})


def extend(src, sex, clips):
    """只補（或重烘）指定的招式，其餘的列原封不動"""
    import bake, hashlib, gs_more
    kit = Kit(src, 'gs', sex); name = 'gs' + sex; head, text = bake.TRACKS.read_text().split('export const tracks = '); T = json.loads(text); t = T[name]; f = bake.HERE.parent / f'{name}.bin'; W = 82; raw = f.read_bytes()
    size = max(sum(v) + 1 for v in t['ranges'].values()); legs = raw[size * W:]; raw = bytearray(raw[:size * W]); kit.poses = gs_more.make(kit, clips)
    for k in kit.poses:
        a, _ = bake.rows(kit, k, ['trial-sword']); x = np.rint(a * 16000).clip(-32768, 32767).astype('<i2').tobytes()
        if k in t['ranges']: at, n = t['ranges'][k]; assert len(a) == n + 1; raw[at * W:(at + n + 1) * W] = x
        else: t['ranges'][k] = [len(raw) // W, len(a) - 1]; t['hold'][k] = [[0, 'R']]; t['extra'].append(k); raw += x
    raw = bytes(raw) + legs; f.write_bytes(raw); t['torso'] = torso_of(kit, t['ranges']); t['head'] = HEAD[sex]; t['v'] = hashlib.sha256(raw).hexdigest()[:10]; bake.TRACKS.write_text(head + 'export const tracks = ' + json.dumps(T, ensure_ascii=False, separators=(',', ':')).replace('},"', '},\n"') + '\n')


HEAD = {'m': .3, 'f': .375}      # 頭（含頭髮）離頸椎軸多寬，扛肩時劍要離這麼遠
def torso_of(kit, table):
    """每個動作切入後約 0.13 秒時，骨盆、腰、頸、頭（兩點）在胸口座標的位置。播放器規劃交接路線時，用來避開轉到新位置的頭"""
    out = {}
    for k in table:
        if not k.startswith('up:'): continue
        c = k[3:]; W = kit.clips.frames(c, 24, True, c in LOOP)[min(23, round(24 * .13 / kit.clips.dur(c)))]; I = np.linalg.inv(W['Spine2']); up = W['Head'][:3, 1]; h = W['Head'][:3, 3]
        out[k] = [round(float(v), 3) for p in (W['Hips'][:3, 3], W['Spine1'][:3, 3], W['Neck'][:3, 3], h + up * .12, h + up * .26) for v in (I @ np.append(p, 1))[:3]]
    return out


NEW = ('alt:MH_WALK', 'alt:MH_RUN', 'lift')
if __name__ == '__main__' and '--torso' in sys.argv:      # 只補軀幹位置，不重烘（雙手劍、劍盾、弓、法杖的路線試算都要用）
    import bake
    head, text = bake.TRACKS.read_text().split('export const tracks = '); T = json.loads(text)
    for w in ('gs', 'sh', 'bo', 'st'):
        for x in 'mf': T[w + x]['torso'] = torso_of(Kit(sys.argv[1], w, x), T[w + x]['ranges'])
    bake.TRACKS.write_text(head + 'export const tracks = ' + json.dumps(T, ensure_ascii=False, separators=(',', ':')).replace('},"', '},\n"') + '\n')
elif __name__ == '__main__' and any(a.startswith('--add=') for a in sys.argv):      # gs_carry.py 錄影目錄 m f --add=MH_JUMP,…
    for s in 'mf': extend(sys.argv[1], s, next(a[6:] for a in sys.argv if a.startswith('--add=')).split(','))
elif __name__ == '__main__':
    for s in sys.argv[2:] or 'm': add(sys.argv[1], s)      # gs_carry.py 錄影目錄 m f
