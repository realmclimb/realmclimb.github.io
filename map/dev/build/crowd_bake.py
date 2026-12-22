"""人群簡化模型：把 crowd_export.py 從遊戲匯出的完整模型減面、重新貼圖，寫成 cc/crowd.bin 與 cc/crowd.jpg。
用法：python3 map/dev/build/crowd_bake.py 匯出資料夾   （需 numpy、scipy、trimesh、xatlas、scikit-image、fast-simplification、Pillow）
身體、頭髮、劍、肩披全部來自遊戲現有模型，這裡不畫任何幾何；換底模或加髮型後重跑兩支程式即可。
座標一律是「綁定姿勢的世界座標」（公尺），執行時只要乘上骨頭的蒙皮矩陣。"""
import json, struct, sys
from pathlib import Path
import numpy as np
import fast_simplification, xatlas
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes

SRC = Path(sys.argv[1]); OUT = Path(__file__).resolve().parents[2] / 'cc'
MID = dict(body=2300, hair=900, sword=150, cloak=420)      # 中級（合計約 3,300 面）
FAR = dict(body=380, hair=130, sword=60, cloak=70)         # 遠級（合計約 540 面）
SIDES = ('Shoulder', 'Arm', 'ForeArm', 'Hand', 'UpLeg', 'Leg', 'Foot', 'ToeBase')
BONES = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head'] + ['Left' + s for s in SIDES] + ['Right' + s for s in SIDES]
HEAD = BONES.index('Head')
rng = np.random.default_rng(7)


def slot(name):
    n = name.replace('mixamorig', '')
    if n in BONES: return BONES.index(n)
    for s in ('Left', 'Right'):
        if n.startswith(s + 'Hand'): return BONES.index(s + 'Hand')      # 手指併進手掌（手形已先烘進頂點）
        if n.startswith(s + 'Toe'): return BONES.index(s + 'ToeBase')
    return HEAD if n.startswith('Head') else 0


mat = lambda e: np.array(e, float).reshape(4, 4).T
def xf(M, p, w=1.0): return p @ M[:3, :3].T + M[:3, 3] * w
def unit(v): return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def weld(p, f, eps=1e-5):
    _, first, inv = np.unique(np.round(p / eps).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    f = inv.reshape(-1)[f]
    f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    return p[first], f


def clean(p, f):
    keep = np.linalg.norm(np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]]), axis=1) > 1e-9
    f = np.unique(f[keep], axis=0) if len(f) else f
    used, inv = np.unique(f, return_inverse=True)
    return p[used], inv.reshape(-1, 3)


def reduce(p, f, target):
    p, f = weld(p, f)
    if len(f) <= target: return clean(p, f)
    # 零碎小片減不下去時，逐步加大焊接距離（1、2、4…毫米）讓它們連起來
    for eps in (0, .001, .002, .004, .008, .012):
        if eps: p, f = weld(p, f, eps)
        q, g = fast_simplification.simplify(p.astype(np.float32), f.astype(np.int32), target_count=int(target), agg=5)
        if len(g) <= target * 1.12: break
    return clean(q.astype(float), g)


def sample(p, f, n):
    a, b, c = p[f[:, 0]], p[f[:, 1]], p[f[:, 2]]
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
    t = rng.choice(len(f), n, p=area / area.sum())
    u, v = rng.random(n), rng.random(n); k = u + v > 1; u[k], v[k] = 1 - u[k], 1 - v[k]
    return t, np.stack([1 - u - v, u, v], 1)


def lerp(a, f, t, w): return (a[f[t]] * w[..., None]).sum(1)


def tex(img, uv):
    """雙線性取樣；img 為 H×W×C"""
    h, w = img.shape[:2]
    x, y = (uv[:, 0] % 1) * w - .5, (uv[:, 1] % 1) * h - .5
    x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int); fx, fy = (x - x0)[:, None], (y - y0)[:, None]
    g = lambda i, j: img[j % h, i % w].astype(float)
    return (g(x0, y0) * (1 - fx) + g(x0 + 1, y0) * fx) * (1 - fy) + (g(x0, y0 + 1) * (1 - fx) + g(x0 + 1, y0 + 1) * fx) * fy


def shell(p, f, target, cell, grow=.55):
    """髮束是一層層薄片，直接減到一百多面會破洞。遠級先取外形（點雲→體積→外殼）再減面，輪廓才像同一頂頭髮。"""
    t, w = sample(p, f, 150000); q = lerp(p, f, t, w)
    lo = q.min(0) - cell * 4; n = np.ceil((q.max(0) - lo) / cell).astype(int) + 5
    g = np.zeros(n, bool); g[tuple(((q - lo) / cell).astype(int).T)] = True
    d = gaussian_filter(np.where(g, 0., distance_transform_edt(~g)), .7)
    v, h, _, _ = marching_cubes(d, grow)
    return reduce(v * cell + lo + cell / 2, h, target)


def outward(p, f, cloud, normal):
    """面的朝向對齊原模型法線（減面、外殼之後可能翻面）"""
    c = p[f].mean(1); n = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])
    bad = (n * normal[cloud.query(c)[1]]).sum(1) < 0
    f = f.copy(); f[bad] = f[bad][:, ::-1]
    return f


def raster(uv, f, size):
    """每個貼圖格落在哪個三角形、重心座標"""
    own = np.full((size, size), -1); bc = np.zeros((size, size, 3))
    for i, tri in enumerate(f):
        a, b, c = uv[tri] * size
        x0, y0 = np.maximum(np.floor(np.minimum(np.minimum(a, b), c)).astype(int) - 1, 0)
        x1, y1 = np.minimum(np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 1, size - 1)
        X, Y = np.meshgrid(np.arange(x0, x1 + 1) + .5, np.arange(y0, y1 + 1) + .5)
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-9: continue
        u = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / den
        v = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / den
        w = 1 - u - v; m = np.minimum(np.minimum(u, v), w)
        hit = m >= -.02
        s = (slice(y0, y1 + 1), slice(x0, x1 + 1))
        own[s][hit] = i; bc[s][hit] = np.stack([u, v, w], -1)[hit]
    return own, bc


blocks, geoms = [], {}
def put(a):
    raw = a.tobytes(); raw += b'\0' * (-len(raw) % 4)
    at = sum(map(len, blocks)); blocks.append(raw); return at


def store(key, p, n, f, bi, bw, uv=None, col=None, shade=None):
    bw = np.round(bw / bw.sum(1, keepdims=True) * 255).astype(int); bw[:, 0] += 255 - bw.sum(1)
    q = np.zeros((len(p), 4), np.int16); q[:, :3] = np.round(p * 16000)
    m = np.zeros((len(p), 4), np.int8); m[:, :3] = np.round(unit(n) * 127)
    assert np.abs(p).max() < 2.04 and len(p) < 65536
    g = dict(n=len(p), i=f.size, pos=put(q), nor=put(m), bi=put(bi.astype(np.uint8)), bw=put(bw.astype(np.uint8)), idx=put(f.astype(np.uint16)))
    if uv is not None: g['uv'] = put(np.round(np.clip(uv, 0, 1) * 65535).astype(np.uint16))
    if col is not None: g['col'] = put(np.clip(np.round(col), 0, 255).astype(np.uint8)); g['shade'] = put(np.clip(np.round(shade * 255), 0, 255).astype(np.uint8))
    geoms[key] = g
    print(f'{key:14s} {len(f):5d} 面 {len(p):5d} 點', flush=True)


def top4(W):
    k = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, k, 1)
    k[w <= 0] = 0
    return k, w


def skin_weights(si, sw, names, count):
    remap = np.array([slot(str(n)) for n in names]); W = np.zeros((count, len(BONES)))
    np.add.at(W, (np.repeat(np.arange(count), 4), remap[si.astype(int)].reshape(-1)), sw.reshape(-1))
    return W


ATLAS = np.zeros((768, 1024, 4), np.uint8)
meta = {'bones': BONES, 'body': {}}
bodies = {}
for col, sex in enumerate('mf'):
    d = np.load(SRC / f'body_{sex}.npz'); f = d['idx'].reshape(-1, 3).astype(int)
    X = xf(mat(d['bind']), d['pos'].reshape(-1, 3).astype(float)); si, sw = d['si'].reshape(-1, 4), d['sw'].reshape(-1, 4)
    sw = sw / np.maximum(sw.sum(1, keepdims=True), 1e-9)
    F = np.stack([mat(m) for m in d['fing']]); own = F[si.astype(int)]
    P = (np.einsum('nkij,nj->nki', own[..., :3, :3], X) + own[..., :3, 3]); P = (P * sw[..., None]).sum(1)
    H = json.loads(str(d['H'])); W = skin_weights(si, sw, d['bones'], len(X))
    head = [str(b) for b in d['bones']].index('mixamorigHead'); pivot = np.linalg.inv(mat(d['inv'][head]))[:3, 3]
    meta['body'][sex] = dict(cx=H['cx'], noseY=H['noseY'], r=H['r'], chin=H['chin'], pivot=pivot.round(5).tolist(), ref=d['ref'].tolist())
    img = d['tex'].reshape(1024, 1024, 4); uv = d['uv'].reshape(-1, 2)
    fn = np.cross(P[f[:, 1]] - P[f[:, 0]], P[f[:, 2]] - P[f[:, 0]]); vn = np.zeros_like(P)
    for k in range(3): np.add.at(vn, f[:, k], fn)
    # 同位置的頂點法線相加，貼圖接縫不會留折線
    _, wi = np.unique(np.round(P / 1e-5).astype(np.int64), axis=0, return_inverse=True); wi = wi.reshape(-1)
    acc = np.zeros((wi.max() + 1, 3)); np.add.at(acc, wi, vn); vn = unit(acc[wi])
    t, w = sample(P, f, 600000); cp, cn = lerp(P, f, t, w), unit(lerp(vn, f, t, w))
    cc = tex(img, lerp(uv, f, t, w)); vt = cKDTree(P); pt = cKDTree(cp); near = cKDTree(np.hstack([cp, cn * .03]))
    bodies[sex] = dict(P=P, f=f, n=vn, W=W, H=H, sc=(d['scP'].reshape(-1, 3).astype(float)))
    for lod, target, size, at in ((1, MID['body'], 512, (0, col * 512)), (2, FAR['body'], 256, (512, col * 256))):
        p, g = reduce(P, f, target); g = outward(p, g, pt, cn)
        vm, idx, u = xatlas.parametrize(p.astype(np.float32), g.astype(np.uint32)); idx = idx.astype(int)
        # 圖塊之間留邊，縮圖後不滲色
        chart = xatlas.Atlas(); chart.add_mesh(p.astype(np.float32), g.astype(np.uint32)); po = xatlas.PackOptions(); po.resolution = size; po.padding = 3
        chart.generate(pack_options=po); vm, idx, u = chart[0]; idx = idx.astype(int)
        u = u * np.array([chart.width, chart.height]) / max(chart.width, chart.height)
        q = p[vm]; own_t, bc = raster(u, idx, size); hit = own_t >= 0
        tri = idx[own_t[hit]]; b3 = bc[hit]
        gn = np.cross(p[g[:, 1]] - p[g[:, 0]], p[g[:, 2]] - p[g[:, 0]]); an = np.zeros_like(p)
        for k in range(3): np.add.at(an, g[:, k], gn)
        an = unit(an)[vm]
        tp = (q[tri] * b3[..., None]).sum(1); tn = unit((an[tri] * b3[..., None]).sum(1))
        dist, j = near.query(np.hstack([tp, tn * .03]), k=6 if lod == 1 else 24)
        c = cc[j].mean(1); tile = np.zeros((size, size, 4)); tile[hit] = c
        _, (iy, ix) = distance_transform_edt(~hit, return_indices=True); tile = tile[iy, ix]
        y, x = at; ATLAS[y:y + size, x:x + size] = np.clip(np.round(tile), 0, 255)
        dd, jj = vt.query(q, k=4); ww = 1 / (dd + 1e-3); ww /= ww.sum(1, keepdims=True)
        n = unit((vn[jj] * ww[..., None]).sum(1)); bi, bw = top4((W[jj] * ww[..., None]).sum(1))
        store(f'body_{sex}{lod}', q, n, idx, bi, bw, uv=(u * size + [x, y]) / [1024, 768])


def vcol(key, p, f, n, cols, shades, W, targets, cells=(None, None), grow=.55, cap=0):
    """頂點顏色的零件（頭髮、劍、肩披）。cols 為 RGB（固定色）＋染色比例，shades 為明暗、漸層位置"""
    t, w = sample(p, f, 200000); cp, cn = lerp(p, f, t, w), unit(lerp(n, f, t, w)); tree = cKDTree(cp)
    cc, cs = lerp(cols, f, t, w), lerp(shades, f, t, w); vt = cKDTree(p)
    for lod, target in ((1, targets[0]), (2, targets[1])):
        cell = cells[lod - 1]
        q, g = shell(p, f, target, cell, grow) if cell else reduce(p, f[:len(f) - cap], target - (200 if cap else 0))
        if cap and not cell:      # 頭皮單獨減面：和頭髮一起減會被併掉，髮縫就露出膚色
            a, b = reduce(p, f[-cap:], 200); g = np.vstack([g, b + len(q)]); q = np.vstack([q, a])
        g = outward(q, g, tree, cn)
        _, j = tree.query(q, k=24 if lod == 1 else 160)
        if cell:
            fn = np.cross(q[g[:, 1]] - q[g[:, 0]], q[g[:, 2]] - q[g[:, 0]]); m = np.zeros_like(q)
            for k in range(3): np.add.at(m, g[:, k], fn)
        else:
            m = cn[j].mean(1)
        dd, jj = vt.query(q, k=4); ww = 1 / (dd + 1e-3); ww /= ww.sum(1, keepdims=True)
        bi, bw = top4((W[jj] * ww[..., None]).sum(1)) if W is not None else (np.full((len(q), 4), HEAD), np.tile([1., 0, 0, 0], (len(q), 1)))
        store(f'{key}{lod}', q, m, g, bi, bw, col=cc[j].mean(1), shade=np.hstack([cs[j].mean(1), np.zeros((len(q), 2))]))


for path in sorted(SRC.glob('hair_*.npz')):
    d = np.load(path); name = path.stem[5:]; sex = name[0]; B = bodies[sex]; mw = mat(np.load(SRC / f'body_{sex}.npz')['mw'])
    p = xf(mw, d['pos'].reshape(-1, 3).astype(float)); f = d['idx'].reshape(-1, 3).astype(int); f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2])]
    n = unit(d['nor'].reshape(-1, 3) @ np.linalg.inv(mw[:3, :3])); c = len(p)
    det = tex(d['det'].reshape(512, 512, 4), d['uv'].reshape(-1, 2)) / 255 if d['det'].size else np.tile([.8, 1, 1, 1], (c, 1))
    fao = d['aux'].reshape(-1, 4)[:, 3] if 'aux' in d else np.zeros(c)
    # 與近景髮色著色器同一套：外亮內暗 × 髮絲明暗 × 髮縫
    kd = (det[:, 0] * 1.25) ** 2.2 * np.maximum(det[:, 1], 0) ** 1.8 * np.maximum(1 - fao, 0) ** 1.8
    dep = d['dep'] if 'dep' in d else np.ones(c)
    shade = (.6 + .4 * dep) * (1 - .6 * np.clip(1 - kd, 0, 1)) * (1 + .18 * np.clip(kd - 1, 0, 1))
    acc = d['acc'].reshape(-1, 4) if 'acc' in d else np.zeros((c, 4))
    cols = np.hstack([acc[:, :3] * 255, (1 - acc[:, 3:]) * 255]); gt = d['gt'] if 'gt' in d else np.zeros(c)
    # 髮下頭皮：遊戲把髮色畫在頭皮上。這裡把那片頭皮（底模自己的三角形）併進頭髮，縫隙不會露出膚色
    cap = np.zeros(len(B['P']))
    on = B['W'][:, HEAD] > .5; dd, j = cKDTree(B['sc']).query(B['P'][on]); cap[on] = np.where(dd < .02, d['w'][j], 0)
    s = B['f'][cap[B['f']].mean(1) > .25]
    if len(s):
        used, inv = np.unique(s, return_inverse=True); v = B['P'][used] + B['n'][used] * .004; m = len(used)
        p, n = np.vstack([p, v]), np.vstack([n, B['n'][used]]); f = np.vstack([f, inv.reshape(-1, 3) + c])
        cols = np.vstack([cols, np.tile([0, 0, 0, 255], (m, 1))]); shade = np.append(shade, np.full(m, .5)); gt = np.append(gt, np.full(m, .1))
    vcol('hair_' + name + '_', p, f, n, cols, np.stack([shade, gt], 1), None, (MID['hair'], FAR['hair']), (None, .014), 1., len(s))   # 遠級外擴半公分，頭皮不會從髮殼穿出來

for path in sorted(SRC.glob('part_*.npz')):
    d = np.load(path); name = path.stem[5:]; p = d['pos'].reshape(-1, 3).astype(float); f = d['idx'].reshape(-1, 3).astype(int); n = d['nor'].reshape(-1, 3).astype(float); W = None
    cloak = name.startswith('cloak')
    if cloak:
        p = xf(mat(d['bind']), p); n = unit(n @ np.linalg.inv(mat(d['bind'])[:3, :3])); sw = d['sw'].reshape(-1, 4)
        W = skin_weights(d['si'].reshape(-1, 4), sw / sw.sum(1, keepdims=True), d['bones'], len(p))
    else:
        M = mat(d['m']); p = xf(M, p); n = unit(n @ np.linalg.inv(M[:3, :3]))
    c = tex(d['tex'].reshape(512, 512, 4), d['uv'].reshape(-1, 2))[:, :3]
    kind = 'cloak' if cloak else 'sword'
    vcol(name + '_', p, f, n, np.hstack([c, np.full((len(p), 1), 0. if cloak or name != 'SW1' else 255.)]), np.tile([1., 0.], (len(p), 1)), W if cloak else None, (MID[kind], FAR[kind]), (.011, .018) if cloak else (None, None))   # 肩披是一片片毛束，兩級都取外形

meta['sword'] = json.loads((SRC / 'sword_mat.json').read_text()); meta['geoms'] = geoms
head = json.dumps(meta, separators=(',', ':')).encode(); head += b' ' * (-(len(head)) % 4)
(OUT / 'crowd.bin').write_bytes(struct.pack('<II', 0x44575243, len(head)) + head + b''.join(blocks))
# 上半部顏色、下半部膚色遮罩：一張 JPG 就能帶四個通道
Image.fromarray(np.vstack([ATLAS[..., :3], np.repeat(ATLAS[..., 3:], 3, 2)])).save(OUT / 'crowd.jpg', quality=88, subsampling=0)
print('crowd.bin', (OUT / 'crowd.bin').stat().st_size, 'crowd.jpg', (OUT / 'crowd.jpg').stat().st_size)
