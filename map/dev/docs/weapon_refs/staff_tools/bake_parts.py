# 用法：python3 -I hair_bake_hd.py 高模.glb 低模.glb 輸出前綴 [解析度=2048]
# 12-10：正規的「高模→低模」烘焙（取代 hair_detail.py 的最近頂點取色，那個會把髮絲線糊掉）
#  每個低模貼圖像素 → 低模表面點 → 高模表面「最近點」（限法線同側）→ 重心座標插值出高模 UV 與平滑法線
#  輸出：前綴_n.png  切線空間法線貼圖（含高模細溝槽，glTF 慣例）
#        前綴_c.png  高模顏色（雙線性取樣，保留手繪髮絲線）
#        前綴_d.jpg  明暗細節圖（亮度/中位數，中間值 0.8）
import sys, io, os; sys.path.insert(0, '/home/claude/tools')
import glbio, numpy as np, time
from PIL import Image
from scipy.spatial import cKDTree
from scipy import ndimage
hi, lo, pre = sys.argv[1:4]; R = int(sys.argv[4]) if len(sys.argv) > 4 else 2048
t0 = time.time()
j, acc, img = glbio.load(hi); pr = j['meshes'][0]['primitives'][0]
P = acc(pr['attributes']['POSITION']).astype(np.float64); UV = acc(pr['attributes']['TEXCOORD_0']).astype(np.float64)
IH = acc(pr['indices']).reshape(-1, 3).astype(np.int64)
ci = j['materials'][pr.get('material', 0)]['pbrMetallicRoughness']['baseColorTexture']['index']
tex = np.array(Image.open(io.BytesIO(img(j['textures'][ci]['source'])[0])).convert('RGB')).astype(np.float32); TH, TW = tex.shape[:2]
A, B, C = P[IH[:, 0]], P[IH[:, 1]], P[IH[:, 2]]
FN = np.cross(B - A, C - A); FN /= np.linalg.norm(FN, axis=1, keepdims=True) + 1e-15
VN = np.zeros_like(P)
fa = np.cross(B - A, C - A)
for k in range(3): np.add.at(VN, IH[:, k], fa)
VN /= np.linalg.norm(VN, axis=1, keepdims=True) + 1e-15
HT=np.load('/dev/shm/staff/hi_tag.npy');LT=np.load('/dev/shm/staff/lo_tag.npy');CEN=(A+B+C)/3;TREES={i:(np.where(HT==i)[0],cKDTree(CEN[HT==i])) for i in np.unique(LT)}
print('高模', len(P), '點', len(IH), '面', round(time.time() - t0, 1), 's', flush=True)

jl, accl, imgl = glbio.load(lo); pl = jl['meshes'][0]['primitives'][0]
PL = accl(pl['attributes']['POSITION']).astype(np.float64); UL = accl(pl['attributes']['TEXCOORD_0']).astype(np.float64)
IL = accl(pl['indices']).reshape(-1, 3).astype(np.int64)
NL = accl(pl['attributes']['NORMAL']).astype(np.float64) if 'NORMAL' in pl['attributes'] else None
if NL is None:
    NL = np.zeros_like(PL); fl = np.cross(PL[IL[:, 1]] - PL[IL[:, 0]], PL[IL[:, 2]] - PL[IL[:, 0]])
    for k in range(3): np.add.at(NL, IL[:, k], fl)
NL /= np.linalg.norm(NL, axis=1, keepdims=True) + 1e-15
# 每個低模面的 dP/du、dP/dv（three.js 用螢幕導數算的就是這個）
e1 = PL[IL[:, 1]] - PL[IL[:, 0]]; e2 = PL[IL[:, 2]] - PL[IL[:, 0]]
d1 = UL[IL[:, 1]] - UL[IL[:, 0]]; d2 = UL[IL[:, 2]] - UL[IL[:, 0]]
det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]; det[np.abs(det) < 1e-14] = 1e-14
TU = (e1 * d2[:, 1:2] - e2 * d1[:, 1:2]) / det[:, None]   # dP/du
TV = (e2 * d1[:, 0:1] - e1 * d2[:, 0:1]) / det[:, None]   # dP/dv

# 低模 UV 點陣化
fid = -np.ones((R, R), np.int64); bar = np.zeros((R, R, 3), np.float32)
uvp = UL * R
for f, t in enumerate(IL):
    a, b, c = uvp[t]
    x0 = int(max(0, np.floor(min(a[0], b[0], c[0])))); x1 = int(min(R - 1, np.ceil(max(a[0], b[0], c[0]))))
    y0 = int(max(0, np.floor(min(a[1], b[1], c[1])))); y1 = int(min(R - 1, np.ceil(max(a[1], b[1], c[1]))))
    if x1 < x0 or y1 < y0: continue
    xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
    v0 = b - a; v1 = c - a; d = v0[0] * v1[1] - v1[0] * v0[1]
    if abs(d) < 1e-12: continue
    px = xs - a[0]; py = ys - a[1]; l1 = (px * v1[1] - v1[0] * py) / d; l2 = (v0[0] * py - px * v0[1]) / d; l0 = 1 - l1 - l2
    ins = (l0 >= -0.01) & (l1 >= -0.01) & (l2 >= -0.01)
    if not ins.any(): continue
    yy = (ys[ins] - .5).astype(int); xx = (xs[ins] - .5).astype(int)
    fid[yy, xx] = f; bar[yy, xx] = np.stack([l0[ins], l1[ins], l2[ins]], 1)
mask = fid >= 0; my, mx = np.nonzero(mask); F = fid[mask]; W = bar[mask].astype(np.float64)
Q = (W[:, :, None] * PL[IL[F]]).sum(1); NQ = (W[:, :, None] * NL[IL[F]]).sum(1); NQ /= np.linalg.norm(NQ, axis=1, keepdims=True) + 1e-15
print('低模像素', len(F), round(time.time() - t0, 1), 's', flush=True)

def closest(p, a, b, c):
    # Ericson：點到三角形最近點，回傳重心座標 (u,v,w) 對應 a,b,c
    ab = b - a; ac = c - a; ap = p - a
    d1 = (ab * ap).sum(-1); d2 = (ac * ap).sum(-1)
    bp = p - b; d3 = (ab * bp).sum(-1); d4 = (ac * bp).sum(-1)
    cp = p - c; d5 = (ab * cp).sum(-1); d6 = (ac * cp).sum(-1)
    va = d3 * d6 - d5 * d4; vb = d5 * d2 - d1 * d6; vc = d1 * d4 - d3 * d2
    den = va + vb + vc; den = np.where(np.abs(den) < 1e-30, 1e-30, den)
    v = vb / den; w = vc / den; u = 1 - v - w
    out = np.stack([u, v, w], -1)
    def put(m, uu, vv, ww):
        out[m] = np.stack([uu, vv, ww], -1)[m]
    z = np.zeros_like(d1); o = np.ones_like(d1)
    # 邊與頂點區域（由後往前覆蓋，優先度與 Ericson 順序相同）
    sbc = (va <= 0) & ((d4 - d3) >= 0) & ((d5 - d6) >= 0)
    tb = (d4 - d3) / np.where((d4 - d3) + (d5 - d6) == 0, 1e-30, (d4 - d3) + (d5 - d6)); put(sbc, z, 1 - tb, tb)
    sac = (vb <= 0) & (d2 >= 0) & (d6 <= 0)
    ta = d2 / np.where(d2 - d6 == 0, 1e-30, d2 - d6); put(sac, 1 - ta, z, ta)
    sab = (vc <= 0) & (d1 >= 0) & (d3 <= 0)
    tt = d1 / np.where(d1 - d3 == 0, 1e-30, d1 - d3); put(sab, 1 - tt, tt, z)
    put((d6 >= 0) & (d5 <= d6), z, z, o)
    put((d3 >= 0) & (d4 <= d3), z, o, z)
    put((d1 <= 0) & (d2 <= 0), o, z, z)
    return out

K = int(__import__("os").environ.get("BAKE_K", "16")); N = len(F); best_f = np.zeros(N, np.int64); best_b = np.zeros((N, 3)); best_d = np.full(N, np.inf)
for part in np.unique(LT):
    w=np.where(LT[F]==part)[0];ids,tr=TREES[part]
    for s_ in range(0,len(w),60000):
        g_=w[s_:s_+60000];q=Q[g_];nq=NQ[g_];kk=min(K,len(ids));_,nb=tr.query(q,k=kk);nb=ids[nb.reshape(len(q),kk)]
        a=A[nb];b=B[nb];c=C[nb];bc=closest(q[:,None,:],a,b,c);cp=bc[...,0:1]*a+bc[...,1:2]*b+bc[...,2:3]*c;dist=np.linalg.norm(cp-q[:,None,:],axis=-1)
        dist=np.where((FN[nb]*nq[:,None,:]).sum(-1)>0,dist,dist+1.);k=dist.argmin(1);r=np.arange(len(q));best_f[g_]=nb[r,k];best_b[g_]=bc[r,k];best_d[g_]=dist[r,k]
far = best_d > 1.0
print('距離 中位 %.2f mm  95%% %.2f mm  背面 %.2f%%' % (np.median(best_d[~far]) * 1000, np.percentile(best_d[~far], 95) * 1000, far.mean() * 100), flush=True)

tri = IH[best_f]
huv = (best_b[:, :, None] * UV[tri]).sum(1)
hn = (best_b[:, :, None] * VN[tri]).sum(1); hn /= np.linalg.norm(hn, axis=1, keepdims=True) + 1e-15
# 雙線性取樣高模顏色
x = (huv[:, 0] % 1) * TW - .5; y = (huv[:, 1] % 1) * TH - .5
x0 = np.floor(x).astype(int); y0 = np.floor(y).astype(int); fx = (x - x0)[:, None]; fy = (y - y0)[:, None]
g = lambda yy, xx: tex[np.clip(yy, 0, TH - 1), np.clip(xx, 0, TW - 1)]
col = (g(y0, x0) * (1 - fx) * (1 - fy) + g(y0, x0 + 1) * fx * (1 - fy) + g(y0 + 1, x0) * (1 - fx) * fy + g(y0 + 1, x0 + 1) * fx * fy)
if os.path.exists('/dev/shm/staff/side.npz') and 'highA' in hi:
    z=np.load('/dev/shm/staff/side.npz');_,q=cKDTree(z['V']).query(P,k=1,distance_upper_bound=2e-3);okv=q<len(z['V']);q=np.where(okv,q,0)
    vc=z['sc'][q].astype(np.float32);vw=np.where(okv,z['sw'][q],0);c2=(best_b[:,:,None]*vc[tri]).sum(1);w2=(best_b*vw[tri]).sum(1)[:,None]
    wp=(HT[best_f]==np.argmax(np.bincount(HT)))[:,None];col=np.where(wp,col*(1-w2)+c2*w2,col)
# 切線空間：照 three.js r128 perturbNormal2Arb 的算法（T、B 各自投影到法線平面、用同一個比例縮放，不各自單位化）
# glTF 載入時 normalScale.y=-1 → 貼圖 y 對應 -dP/dv。解 [T B N]·c = 高模法線，c 單位化後存檔
T3 = TU[F] - NQ * (TU[F] * NQ).sum(1, keepdims=True); B3 = -(TV[F] - NQ * (TV[F] * NQ).sum(1, keepdims=True))
sc = 1 / np.sqrt(np.maximum((T3 * T3).sum(1), (B3 * B3).sum(1)) + 1e-30); T3 *= sc[:, None]; B3 *= sc[:, None]
M = np.stack([T3, B3, NQ], 2)   # 欄＝T、B、N
ok = np.abs(np.linalg.det(M)) > 1e-6
nt = np.tile(np.array([0, 0, 1.]), (len(F), 1)); nt[ok] = np.linalg.solve(M[ok], hn[ok][:, :, None])[:, :, 0]
nt[:, 2] = np.maximum(nt[:, 2], .05); nt /= np.linalg.norm(nt, axis=1, keepdims=True)
nt[:, :2] = np.clip(nt[:, :2], -1, 1)

# 12-12 灌木：BAKE_GAP（公尺）＝低模蓋過葉縫、離高模太遠的像素，不取深處的暗色，改用最近的正常像素補（避免葉面出現黑斑）
GAP = float(__import__("os").environ.get("BAKE_GAP", "0"))
BADP = (best_d > GAP) if GAP > 0 else np.zeros(len(F), bool)
if GAP > 0: print('葉縫補色像素 %.1f%%' % (BADP.mean() * 100), flush=True)
def save(vals, name, fill_default, jpg=False):
    out = np.zeros((R, R, vals.shape[1]), np.float32); out[:] = fill_default; out[my, mx] = vals
    if BADP.any():
        G = mask.copy(); G[my[BADP], mx[BADP]] = False
        _, (gy, gx) = ndimage.distance_transform_edt(~G, return_indices=True); bi = mask & ~G; out[bi] = out[gy[bi], gx[bi]]
    dist, (iy, ix) = ndimage.distance_transform_edt(~mask, return_indices=True)
    m = (dist <= 8) & ~mask; out[m] = out[iy[m], ix[m]]
    im = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8).squeeze())
    im.save(name, quality=92) if jpg else im.save(name, optimize=True); return out

save((nt * .5 + .5) * 255, pre + '_n.png', (128, 128, 255))
save(col, pre + '_c.png', (0, 0, 0))
L = col @ np.array([.2126, .7152, .0722], np.float32)
hair = ~(((col[:, 2] - col[:, 0]) > 12) & (col.mean(1) > 140))   # 排除藍色假人皮膚
med = np.median(L[hair]); D = np.where(hair, np.clip(L / med, .45, 1.25), 1.0) * .8
save((D * 255)[:, None], pre + '_d.jpg', 204, jpg=True)
print('完成', pre, '中位亮度 %.1f' % med, '細節範圍', np.percentile(D[hair], [5, 50, 95]).round(2).tolist(), round(time.time() - t0, 1), 's')
