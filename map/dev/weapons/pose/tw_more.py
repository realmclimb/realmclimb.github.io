"""雙刀其餘動作：劍技、重擊、翻身、踢擊、受擊、翻滾、閃步、戰鬥中後退與側移、跳、倒地。原本沒有專門擺，手腕照原動作最多折到 79 度、刀會穿過身體與手臂。
出招＝右手照原動作（或 plan_sh.py 畫好的路線）走，手腕打直；左刀照三連擊的規則收在身側，HEAVY 幾招兩刀一起下。其餘＝維持戰鬥架勢，手臂只留原動作的一點起伏。
每格兩把刀先讓開身體，再互相讓開。用法：tw_more.py 錄影目錄 m f（接在已烘好的雙刀後面，可以重跑）"""
from aid import *
import plan_tw as tw, plan_sh as sh
HEAVY = {'MH_JUDGE', '1H_Melee_Attack_Chop', 'MH_REAP'}      # 兩刀一起劈
WIDE = {'MH_JUDGE': 35}      # 兩刀一起劈時左手多外展幾度，兩把刀才不會在頭上交叉
STRIKE = ('MH_HV', 'MH_THRUST', 'MH_JUDGE', 'MH_REAP', 'MH_SPIN', 'MH_TURN', 'MH_JUMP', 'MH_KICK', '1H_Melee_Attack_Slice_Diagonal', '1H_Melee_Attack_Slice_Horizontal', '1H_Melee_Attack_Chop', '1H_Melee_Attack_Stab', 'Unarmed_Melee_Attack_Kick')
FREE = ('Spellcast_Shoot', 'Spellcast_Raise', 'Throw', 'Cheer')      # 兩手都照原動作，只把手腕打直
KEEP = {'Hit_Light': .35, 'Hit_Heavy': .35, 'Dodge_Forward': 0, 'Dodge_Left': .3, 'Dodge_Backward': .3, 'Walking_Backwards': .5, 'Running_Strafe_Left': .5, 'Running_Strafe_Right': .5, 'MH_JUMP_START': .4, 'MH_JUMP_AIR': .4, 'MH_JUMP_LAND': .3, 'Jump_Full_Short': .4, 'Death_A': .5}      # 保留原動作起伏的幾成
WRIST = {'d': (-18, 19), 'e': (-17, 17)}; BEND = {'b': (10, 145)}      # 含格間內插的餘裕
# 躍斬自己畫：原片段的右手先從兩腿之間往左下收刀，刀會掃過自己的腿。改成從右側直接舉過頭再劈下
OWN = {**sh.OWN, 'MH_JUMP': ([(0, *sh.READY), (.2, (-.17, .16, .10), (-.12, .95, -.28)), (.33, (-.13, .12, .23), (-.02, .8, .6)), (.44, (-.08, -.15, .34), (.02, .12, 1)), (.54, (-.08, -.2, .34), (.02, -.02, 1)), (.8, (-.1, -.2, .33), (0, .06, 1)), (1, (-.18, -.2, .26), (-.12, .22, .95))], *sh.WHOLE)}
COUNT = {**sh.ACT, 'Walking_Backwards': 24, 'Running_Strafe_Left': 16, 'Running_Strafe_Right': 16}
TUCK = tw.arm(-14, 74, -30, 48, -50, 6, 0)      # 翻滾時兩手張在身側，刀尖朝外，不捲進身體與頭之間；上臂抬到 74 度、稍往外轉，頭下腳上時刀尖才不會插進地裡
def HOLD(s): m = mat(rx(-tw.TILT) @ rz(tw.EDGE[s]), PALM * (SIDE[s][1], 1, 1)); return m      # 刀相對手骨，同 plan_tw.HELD
def steel(s): m = HOLD(s); return [seg_(m, (0, 0, .13), (.03 * SIDE[s][1] * -1, 0, .565), .036), seg_(m, (-.046, 0, .118), (.046, 0, .118), .026), seg_(m, (0, 0, -.07), (0, 0, -.02), .023)]
def seg_(M, a, b, r): p = np.array((a, b), float) @ M[:3, :3].T + M[:3, 3]; return [*p[0], *p[1], r]
def edge(s): m = HOLD(s); return np.array([(0, 0, z) for z in (-.07, .1, .2, .3, .4, .49, .57)]) @ m[:3, :3].T + m[:3, 3]
def dots(H, s): m = H @ HOLD(s); return m[:3, 3] + np.linspace(-.07, .57, 18)[:, None] * m[:3, 2]


def steady(kit, clip, F, base):
    """架勢＋原動作的一點起伏"""
    n = len(F) - 1; m = mean_of(base); g = KEEP[clip]; out = {'L': [], 'R': []}
    for i in range(n + 1):
        r = tw.rest(i / n if clip in LOOP else 0, True); k = bump(i / n, .02, .22, .62, .92) if clip == 'Dodge_Forward' else 0
        for s in 'LR':
            q = dict(r[s]); v = {j: float(np.clip((base[i][s][j] - m[s][j] + 180) % 360 - 180, -40, 40)) for j in ('φ', 'a', 'b')}
            for j in v: q[j] += g * v[j]
            q['b'] = max(8., q['b']); out[s].append({j: q[j] * (1 - k) + TUCK[j] * k for j in q})
    return out


def make(kit, clip):
    n = COUNT[clip]; loop = clip in LOOP; F = kit.clips.frames(clip, n, True, loop); kit.flesh = getattr(kit, 'flesh', None) or Flesh(kit, .04, True); err = 0
    with Frame(clip):
        base = [angles(W, kit.sex) for W in F]
        if clip in KEEP: Q = steady(kit, clip, F, base)
        else:
            Q = {}
            for s in 'LR' if clip in FREE else 'R':
                Q[s], e = straight(kit, F, base, s, clip, edge(s), .01, loop=loop, **sh.CUT.get(clip, {}), path=route(F, s, *OWN[clip]) if clip in OWN else sh.ends(F) if clip in FREE and s == 'R' else None); err = max(err, *e)
                Q[s] = flat(F, Q[s], s, kit.sex, 1, loop, WRIST)
            if 'L' not in Q:
                w = tw.rest(0, True)['L']; off = tw.arm(-8, 72, -9, 56, -52, 16, 0) if clip == 'MH_JUMP' else tw.arm(-25, 52, -9, 28, -52, 16, 0)      # 躍斬落地蹲得低，左手抬高，柄尾才不碰小腿
                L = []
                for i in range(n + 1):
                    k = bump(i / n, .02, .24, .62, .96); q = {j: w[j] * (1 - k) + off[j] * k for j in KEYS}
                    if clip in HEAVY: r = near(Q['R'][max(0, i - 1)]); f = bump(i / n, .04, .22, .66, .92); q = blendarm(F[i], q, {**r, 'a': r['a'] + WIDE.get(clip, 8), 'd': min(r['d'], 19)}, f, 'L', kit.sex)
                    L.append(q)
                Q['L'] = flat(F, L, 'L', kit.sex, 2, loop, WRIST)
        skin = [kit.flesh.at(W, 'trunk', 'leg', 'head', 'cloak') for W in F]
        for turn in range(2):
            for s, o in (('R', 'L'), ('L', 'R')):
                W2 = [put(W, {s: ZERO, o: q}, kit.sex) for W, q in zip(F, Q[o])]; other = [np.vstack((dots(w[SIDE[o][0] + 'Hand'], o), kit.flesh.at(w, 'arm' + o, 'hand' + o))) for w in W2]; b, e = steel(s), edge(s)
                Q[s] = nudge(kit, F, s, Q[s], lambda i, g, H: g.tube(b, close_to(np.vstack((skin[i], other[i])), b, H), 10, .014).above(e, 4, .03).fore(3), WRIST, loop=loop, wrist=WRIST, times=1, keep=.05); Q[s] = flat(F, Q[s], s, kit.sex, 1, loop, {**WRIST, **BEND})
        out = []
        for W, l, r in zip(F, Q['L'], Q['R']): q = {'L': l, 'R': r}; w = put(W, q, kit.sex); out.append(Pose(w, q, {n_: (s, tw.HELD(kit, w, n_)) for n_, s in tw.HAND.items()}, (1, 1)))
    return out, err


def add(src, sex, only=None):
    import bake, hashlib
    kit = Kit(src, 'tw', sex); name = 'tw' + sex; head, text = bake.TRACKS.read_text().split('export const tracks = '); T = json.loads(text); t = T[name]; f = bake.HERE.parent / f'{name}.bin'; W = 48 * 2
    size = max(sum(v) + 1 for v in t['ranges'].values()); raw = f.read_bytes(); legs = raw[size * W:]; old = [k for k in t['ranges'] if k not in t.get('extra', [])]; end = max(sum(t['ranges'][k]) + 1 for k in old); raw = bytearray(raw[:end * W]); new = {}; kit.poses = {}
    if only:      # 只重算幾段：格數不變，直接換掉原來的列，其餘不動。plan_tw.py 的段（站走跑、背著走跑、三連…）連腰腿一起換
        rows = bytearray(f.read_bytes()); put_ = lambda at, a: rows.__setitem__(slice(at, at + a.size * 2), np.rint(a * 16000).clip(-32768, 32767).astype('<i2').tobytes())
        for c in only:
            key = c if ':' in c or c == 'draw' else 'up:' + c; e = 0
            if key in tw.STATES: spec = tw.STATES[key]; F = kit.clips.frames(spec['clip'], spec['n'], not key.startswith('dn:') and key != 'draw', spec['clip'] in LOOP); kit.poses[key] = tw.pose(kit, key, spec, F, [angles(w, sex) for w in F])
            else: kit.poses[key], e = make(kit, c)
            a = bake.rows(kit, key, ['trial-right', 'trial-left'])[0]; at, n = t['ranges'][key]; assert len(a) == n + 1; put_(at * W, a); g = bake.torso(kit, key)
            if g is not None: at, n = t['body'][key]; assert len(g) == n + 1; put_(size * W + at * g.shape[1] * 2, g)
            print(name, key, kit.clips.note.get(key.split(':')[-1], ''), '誤差', round(float(e), 3), flush=True)
        import gs_carry; t['torso'] = gs_carry.torso_of(kit, t['ranges']); f.write_bytes(rows); t['v'] = hashlib.sha256(rows).hexdigest()[:10]; T = {**json.loads(bake.TRACKS.read_text().split('export const tracks = ')[1]), name: t}; bake.TRACKS.write_text(head + 'export const tracks = ' + json.dumps(T, ensure_ascii=False, separators=(',', ':')).replace('},"', '},\n"') + '\n'); return
    for c in [*STRIKE, *FREE, *KEEP]:
        if c not in kit.clips.raw: print('沒有', c); continue
        kit.poses['up:' + c], e = make(kit, c); a, h = bake.rows(kit, 'up:' + c, ['trial-right', 'trial-left']); new['up:' + c] = [end, len(a) - 1]; end += len(a); raw += np.rint(a * 16000).clip(-32768, 32767).astype('<i2').tobytes(); print(name, c, '誤差', round(float(e), 3), flush=True)
    t['ranges'] = {**{k: t['ranges'][k] for k in old}, **new}; t['hold'] = {**{k: t['hold'][k] for k in old}, **{k: [[0, 'R'], [0, 'L']] for k in new}}; t['extra'] = list(new); import gs_carry; t['torso'] = gs_carry.torso_of(kit, t['ranges']); t['head'] = {'m': .31, 'f': .35}[sex]; raw = bytes(raw) + legs; f.write_bytes(raw); t['v'] = hashlib.sha256(raw).hexdigest()[:10]
    bake.TRACKS.write_text(head + 'export const tracks = ' + json.dumps(T, ensure_ascii=False, separators=(',', ':')).replace('},"', '},\n"') + '\n')


if __name__ == '__main__':
    only = next((a[7:].split(',') for a in sys.argv if a.startswith('--only=')), None)
    for s in [a for a in sys.argv[2:] if a in 'mf'] or 'm': add(sys.argv[1], s, only)
