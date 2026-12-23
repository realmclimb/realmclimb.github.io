"""匯出姿勢資料。用法（Blender 的 Python）：bake.py 錄影目錄 gs tw …（或 gsm 只做男生）[--check 多檢查穿插] [--only=up:MH_A1,draw 只重算這幾個，其餘沿用上次]
輸出 ../<武器><體型>.bin 與 ../../animation/weapon_tracks.mjs；檢查結果寫在 錄影目錄/check_<武器體型>.csv。
一列＝兩臂八根骨頭的局部旋轉、兩手握緊程度、每件武器 7 個數（位置＋旋轉）。武器握著時相對手骨，掛著時相對胸骨。整數 ÷16000。
弓另有 show／nock：箭看得見的格、箭搭在弦上的格；法杖另有 both：左手也握著的格（都是起迄）。有改腰腿的狀態（Pose 給了 base）另接在檔尾：一列＝骨盆位移 3 個數、engine.BODY 每根骨頭相對原動作的局部旋轉差。"""
import csv, hashlib, struct
from engine import *
HERE = Path(__file__).resolve().parent; TRACKS = HERE.parents[1] / 'animation/weapon_tracks.mjs'
BONES = [a + b for a in ('Left', 'Right') for b in ('Shoulder', 'Arm', 'ForeArm', 'Hand')]
quat = lambda m: (lambda q: [q.x, q.y, q.z, q.w])(Matrix(m[:3, :3].tolist()).to_quaternion())


def rel(a, b): return np.linalg.inv(a) @ b


def rows(kit, key, names):
    out, hold = [], []
    for p in kit.poses[key]:
        r = []
        for i, b in enumerate(BONES): r += quat(rel(p.W[BONES[i - 1]] if i % 4 else p.W['Spine2'], p.W[b]))
        r += [float(np.clip(c, 0, 1)) for c in p.close]; h = []
        for n in names: s, m = p.gear[n]; g = rel(p.W[SIDE[s][0] + 'Hand'] if s else p.W['Spine2'], m); r += [*g[:3, 3], *quat(g)]; h.append(s or '')
        out.append(r); hold.append(h)
    a = np.array(out)      # 相鄰兩格的四元數取同一半球，內插才不會繞遠路
    for c in list(range(0, 32, 4)) + [34 + 7 * i + 3 for i in range(len(names))]:
        for i in range(1, len(a)):
            if a[i, c:c + 4] @ a[i - 1, c:c + 4] < 0: a[i, c:c + 4] *= -1
    return a, hold


def torso(kit, key):
    """腰腿相對原動作的差值。沒改身體的狀態回傳 None"""
    L = kit.poses[key]
    if L[0].base is None: return None
    a = []
    for p in L:
        loc = lambda W, b: rel(W[kit.clips.parent[b]], W[b]) if b != 'Hips' else W[b]
        a.append([*(p.W['Hips'][:3, 3] - p.base['Hips'][:3, 3])] + [x for b in BODY for x in quat(rel(loc(p.base, b), loc(p.W, b)))])
    a = np.array(a); a[:, 3:] *= np.repeat(np.where(a[:, 6::4] < 0, -1, 1), 4, axis=1); return a      # 差值都取小角度那一邊


def spans(flags):
    """[假,真,真,假…] → [[起格, 迄格]…]"""
    out = []
    for i, v in enumerate(flags):
        if v and out and out[-1][1] == i - 1: out[-1][1] = i
        elif v: out.append([i, i])
    return out


def grip_of(kit, names):
    """沒有專門擺的動作：手臂照遊戲原動作，武器就用這組握法／掛法"""
    W = kit.clips.frames('Idle', 2, True, True)[0]; held = getattr(kit.plan, 'HELD', None); out = []
    for n in names:
        s = kit.plan.HAND[n]; g = rel(W[SIDE[s][0] + 'Hand'], held(kit, W, n)) if s and held else rel(W[SIDE[s][0] + 'Hand'], kit.held(W, s)) if s else kit.stow[n]
        out.append([round(float(x), 6) for x in (*g[:3, 3], *quat(g))])
    return out


def bake(src, name, check, only):
    kit = Kit(src, name[:2], name[2]); P = kit.plan; names = ['trial-' + g for g in P.GEAR]; memo = Path(src) / f'bake_{name}.npz'; old = {}
    if only and memo.exists(): old = np.load(memo, allow_pickle=True)['data'].item()
    kit.make(only or None); data = {k: v for k, v in old.items() if k in P.STATES}; data |= {k: (*rows(kit, k, names), torso(kit, k), [spans([getattr(p, f, 0) for p in kit.poses[k]]) for f in ('show', 'nock', 'both')]) for k in kit.poses}
    miss = [k for k in P.STATES if k not in data]
    if miss: raise SystemExit(f'{name} 還缺 {miss}，先完整跑一次')
    np.savez(memo, data=np.array(data, dtype=object)); log = [('狀態', '格', '超出人體範圍', '相交')]
    if check:
        rig = Rig(kit.d); chk = Check(rig)
        for k, l in kit.poses.items():
            for i, p in enumerate(l):
                rig.pose(p.W, {n: g[1] for n, g in p.gear.items()}); own = {g[0] for g in p.gear.values() if g[0]} | set(getattr(P, 'ALSO', '') if min(p.close) > .9 else ''); h = {n: {a: c for a, c in v.items() if a not in {'hand' + s for s in own}} for n, v in chk.hits().items()}; h = {n: v for n, v in h.items() if v}
                log.append((k, i, ' '.join(over(p.q, FREE if k == 'draw' else bound(P.STATES[k]['clip']))), json.dumps(h, ensure_ascii=False) if h else ''))
        with open(f'{src}/check_{name}.csv', 'w') as f: csv.writer(f).writerows(log)
        for k in kit.poses: L = [r for r in log if r[0] == k]; print(name, k, kit.clips.note.get(P.STATES[k]['clip'], ''), f"{len(L)} 格，超出 {sum(bool(r[2]) for r in L)}，武器碰到身體 {sum(bool(r[3]) for r in L)}", flush=True)
    frames, ranges, hold, legs, trunk = [], {}, {}, [], {}
    for k in P.STATES:
        a, h, *b = data[k]; ranges[k] = [len(frames), len(a) - 1]; frames += a.tolist()
        if b and b[0] is not None: trunk[k] = [len(legs), len(b[0]) - 1]; legs += b[0].tolist()
        # 每件武器從第幾格起握在哪隻手：''＝整段掛著；整段握著＝[0,側]；拔收＝[格,側]
        hold[k] = [next(([i, x[g]] for i, x in enumerate(h) if x[g]), None) for g in range(len(names))]
    pay = b''.join(struct.pack(f'<{len(r)}h', *[int(np.clip(round(x * 16000), -32768, 32767)) for x in r]) for r in frames + legs); (HERE.parent / f'{name}.bin').write_bytes(pay)
    return dict(pose=2, gear=list(P.GEAR), hand=[P.HAND[n] for n in names], grip=grip_of(kit, names), stow=[[round(float(x), 6) for x in (*kit.stow[n][:3, 3], *quat(kit.stow[n]))] for n in names], ranges=ranges, **({'body': trunk} if trunk else {}), hold=hold, **({f: {k: d[3][i] for k, d in data.items() if len(d) > 3 and d[3][i]} for i, f in enumerate(('show', 'nock', 'both')) if any(len(d) > 3 and d[3][i] for d in data.values())}), v=hashlib.sha256(pay).hexdigest()[:10])


if __name__ == '__main__':
    src = sys.argv[1]; opt = [a for a in sys.argv[2:] if a.startswith('--')]; want = [n for a in sys.argv[2:] if not a.startswith('--') for n in ([a] if len(a) == 3 else [a + 'm', a + 'f'])]
    only = next((set(a[7:].split(',')) for a in opt if a.startswith('--only=')), None)
    for n in want:
        info = bake(src, n, '--check' in opt, only); text = TRACKS.read_text(); head, body = text.split('export const tracks = ', 1); table = json.loads(body); table[n] = info      # 每做完一組就寫回，只動自己那一格，分工時不會互蓋
        TRACKS.write_text(head + 'export const tracks = ' + json.dumps(table, ensure_ascii=False, separators=(',', ':')).replace('},"', '},\n"') + '\n'); print(n, '已匯出', len(info['ranges']), '段', info['v'], flush=True)
