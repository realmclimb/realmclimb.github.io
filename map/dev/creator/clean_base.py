#!/usr/bin/env python3
"""底模貼圖：把皮膚和衣服的交界整理乾淨。原圖交界是手繪的毛邊，衣服上散著膚色塊、皮膚上散著布料色，換成別的膚色就變成一圈鋸齒。
依貼圖格子在模型上的實際位置投票決定是皮膚還是布料，再各自補上附近乾淨的顏色。只動交界附近，其他格子不變。
用法（儲存庫根目錄）：python3 map/dev/creator/clean_base.py f|m [預覽.png]   需要 numpy、scipy、Pillow、node
直接改 map/cc/base_?.bin 裡的底色圖；長度不變，JSON 不用動，瀏覽器拿到舊的 bin 也不會壞。換新底模後重跑一次就好，重複跑結果一樣。"""
import io, json, subprocess, sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree
CC = Path(__file__).resolve().parents[2] / 'cc'
sex = sys.argv[1]; doc = json.loads((CC / f'base_{sex}.json').read_text()); raw = bytearray((CC / f'base_{sex}.bin').read_bytes())
NODE = '''const fs=require('fs'),D=require(process.argv[1]),d=JSON.parse(fs.readFileSync(process.argv[2])),b=fs.readFileSync(process.argv[3]);
D.ready.then(()=>{const p=d.meshes[0].primitives[0],o=[];for(const [a,t] of [[p.attributes.POSITION,Float32Array],[p.attributes.NORMAL,Float32Array],[p.attributes.TEXCOORD_0,0],[p.indices,0]]){const A=d.accessors[a],m=d.bufferViews[A.bufferView].extensions.EXT_meshopt_compression,u=new Uint8Array(m.count*m.byteStride);
D.decodeGltfBuffer(u,m.count,m.byteStride,b.subarray(m.byteOffset,m.byteOffset+m.byteLength),m.mode,m.filter);const T={5126:Float32Array,5123:Uint16Array,5122:Int16Array,5120:Int8Array,5125:Uint32Array}[A.componentType],n={SCALAR:1,VEC2:2,VEC3:3}[A.type],s=m.byteStride/T.BYTES_PER_ELEMENT,v=new T(u.buffer),k=A.normalized?{5123:65535,5122:32767,5120:127}[A.componentType]:1;
o.push(Array.from({length:A.count*n},(_,i)=>v[(i/n|0)*s+i%n]/k))}process.stdout.write(JSON.stringify(o))})'''
P, N, UV, I = (np.array(a) for a in json.loads(subprocess.run(['node', '-e', NODE, str(CC / 'meshopt_decoder.js'), str(CC / f'base_{sex}.json'), str(CC / f'base_{sex}.bin')], capture_output=True, check=True).stdout))
P, N, UV, I = P.reshape(-1, 3), N.reshape(-1, 3), UV.reshape(-1, 2), I.reshape(-1, 3).astype(int)
P = P * (1.7 / np.ptp(P[:, 1]))   # 換成公尺（全身約 1.7）
bv = doc['bufferViews'][doc['images'][doc['textures'][doc['materials'][0]['pbrMetallicRoughness']['baseColorTexture']['index']]['source']]['bufferView']]
at, room = bv['byteOffset'], bv['byteLength']; src = Image.open(io.BytesIO(bytes(raw[at:at + room]))); img = np.asarray(src.convert('RGB')).astype(np.float32); S = img.shape[0]
# 每一格貼圖在模型上的位置和朝向
own = np.full((S, S), -1, np.int32); pos = np.zeros((S, S, 3), np.float32); nor = np.zeros((S, S, 3), np.float32)
for t, (a, b, c) in enumerate(I):
    q = UV[[a, b, c]] * S; lo = np.maximum(0, np.floor(q.min(0)).astype(int) - 1); hi = np.minimum(S - 1, np.ceil(q.max(0)).astype(int) + 1)
    (ax, ay), (bx, by), (cx, cy) = q; den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
    if abs(den) < 1e-9: continue
    x, y = np.meshgrid(np.arange(lo[0], hi[0] + 1) + .5, np.arange(lo[1], hi[1] + 1) + .5)
    l1 = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / den; l2 = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / den; l3 = 1 - l1 - l2; tol = -1.5 / abs(den) ** .5
    m = (l1 >= tol) & (l2 >= tol) & (l3 >= tol); yy, xx = (y[m] - .5).astype(int), (x[m] - .5).astype(int); w = np.clip(np.stack([l1[m], l2[m], l3[m]], 1), 0, 1); w /= w.sum(1, keepdims=True)
    inside = (l1[m] >= 0) & (l2[m] >= 0) & (l3[m] >= 0); new = (own[yy, xx] < 0) | inside; yy, xx, w = yy[new], xx[new], w[new]
    own[yy, xx] = t; pos[yy, xx] = w @ P[[a, b, c]]; nor[yy, xx] = w @ N[[a, b, c]]
ys, xs = np.nonzero(own >= 0); X = pos[ys, xs]; V = nor[ys, xs]; V /= np.linalg.norm(V, axis=1, keepdims=True) + 1e-9; C = img[ys, xs]
head = X[:, 1] > np.quantile(X[:, 1], 1) - .45; ref = np.median(C[(X[:, 1] > X[:, 1].max() - .42) & (V[:, 2] > .5)], 0); dev = np.linalg.norm(C - ref, axis=1) / 255
# 布料基準：上衣的顏色。介於兩者之間的照比例分邊
top = X[:, 1].max(); chest = (np.abs(X[:, 0]) < .06) & (X[:, 1] < top - .75) & (X[:, 1] > top - .85) & (V[:, 2] > .5); shirt = np.median(C[chest], 0); print('膚色', ref, '上衣', shirt)
lab = np.linalg.norm(C - ref, axis=1) < np.linalg.norm(C - shirt, axis=1)   # True＝皮膚。深色褲子、靴子一定離上衣比較近
lab &= dev < .3
low = X[:, 1] < top - .46   # 臉和頭不動（五官另外畫）
rng = np.random.default_rng(0); every = np.flatnonzero(low); first = lab.copy()
def near_other(ids, r, k=48):   # 鄰近 r 公尺內另一類占多少
    out = np.empty(len(ids), np.float32)
    for s in range(0, len(ids), 200000):
        i = ids[s:s + 200000]; d, j = tree.query(X[i], k=k, distance_upper_bound=r, workers=-1); ok = np.isfinite(d); j[~ok] = 0; out[s:s + len(i)] = ((half[j] != lab[i][:, None]) & ok).sum(1) / np.maximum(ok.sum(1), 1)
    return out
pick = rng.permutation(len(X))[:len(X) // 30]; tree = cKDTree(X[pick]); half = lab[pick]
zone = every[near_other(every, .024) > 0]
# 交界帶裡取點連成網，用最小割決定分界：順著領口、袖口的凹縫切最便宜，橫過平坦的布面或皮膚最貴，散落的小色塊自然併回去
node = rng.permutation(zone)[:260000]; T = cKDTree(np.hstack([X[node], V[node] * .004])); _, J = T.query(np.hstack([X[node], V[node] * .004]), k=9, workers=-1); a = np.repeat(np.arange(len(node)), 8); b = J[:, 1:].ravel()
keep = a < b; a, b = a[keep], b[keep]; dp = X[node[a]] - X[node[b]]; L = np.linalg.norm(dp, axis=1) + 1e-6; bend = -((V[node[a]] - V[node[b]]) * dp).sum(1) / L   # 正的＝凹
cap = np.maximum(2, 100 * np.exp(-np.maximum(bend, 0) / .05)).astype(np.int32)
ds, dr = np.linalg.norm(C[node] - shirt, axis=1), np.linalg.norm(C[node] - ref, axis=1); un = (14 * (ds - dr) / (ds + dr + 1)); un[C[node].sum(1) < 330] = -14   # 正的＝像皮膚
rim = near_other(node, .016) == 0; un[rim] = np.where(first[node][rim], 5000, -5000)
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import breadth_first_order, maximum_flow
n = len(node); A, Z = n, n + 1; me = np.arange(n); un = np.round(un).astype(np.int32); po, ne = un > 0, un < 0
g = coo_matrix((np.concatenate([cap, cap, un[po], -un[ne]]), (np.concatenate([a, b, np.full(po.sum(), A), me[ne]]), np.concatenate([b, a, me[po], np.full(ne.sum(), Z)]))), shape=(n + 2, n + 2)).tocsr(); g.sum_duplicates()
flow = maximum_flow(g, A, Z).flow; rest = g - flow; rest.data[rest.data < 0] = 0; rest.eliminate_zeros(); got = breadth_first_order(rest, A, return_predecessors=False); skin = np.zeros(n + 2, bool); skin[got] = True; skin = skin[:n]
_, J = T.query(np.hstack([X[zone], V[zone] * .004]), k=5, workers=-1); lab[zone] = skin[J].mean(1) > .5
def vote(ids, r, k=64):
    out = np.empty(len(ids), np.float32)
    for s in range(0, len(ids), 200000):
        i = ids[s:s + 200000]; d, j = tree.query(X[i], k=k, distance_upper_bound=r, workers=-1); ok = np.isfinite(d); j[~ok] = 0; out[s:s + len(i)] = (half[j] * ok).sum(1) / np.maximum(ok.sum(1), 1)
    return out
# 交界 14 公釐內重新上色：各自取附近同類、離交界夠遠、顏色正常的格子平均
pick = rng.permutation(len(X))[:len(X) // 10]; tree = cKDTree(X[pick]); half = lab[pick].astype(np.float32); f = vote(every, .014)
band = every[(f > .001) & (f < .999) | (lab[every] != first[every])]; out = C.copy()
for want in (True, False):
    ids = band[lab[band] == want]; c0 = every[(lab[every] == want) & (first[every] == want)]; b = np.zeros(len(X), bool); b[band] = True; c0 = c0[~b[c0]]
    good = c0[dev[c0] < .08] if want else c0
    good = rng.permutation(good)[:400000]; g = cKDTree(np.hstack([X[good], V[good] * .02])); d, j = g.query(np.hstack([X[ids], V[ids] * .02]), k=24, workers=-1); w = 1 / (d + .004); out[ids] = (C[good][j] * w[..., None]).sum(1) / w.sum(1, keepdims=True)
print('格子', len(X), '交界重上色', len(band), '改判', int((lab != first)[low].sum()))
new = img.copy(); new[ys, xs] = out
# 沒用到的空白處往外擴幾格，取樣才不會混到舊顏色
used = own >= 0; touched = np.zeros((S, S), bool); touched[ys[band], xs[band]] = True
for _ in range(4):
    acc = np.zeros_like(new); n = np.zeros((S, S, 1), np.float32)
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)): m = np.roll(touched, (dy, dx), (0, 1))[..., None]; acc += np.roll(new, (dy, dx), (0, 1)) * m; n += m
    g = (~used) & (~touched) & (n[..., 0] > 0); new[g] = (acc / np.maximum(n, 1))[g]; touched |= g
pic = Image.fromarray(np.clip(new + .5, 0, 255).astype(np.uint8)); from PIL import JpegImagePlugin as J
for scale in (1, 1.1, 1.2, 1.35, 1.5):
    b = io.BytesIO(); pic.save(b, 'JPEG', qtables={k: [min(255, round(v * scale)) for v in t] for k, t in src.quantization.items()}, subsampling=J.get_sampling(src), optimize=True)
    if b.tell() <= room: break
else: sys.exit('放不進原本的長度')
print('原圖', room, '新圖', b.tell(), '量化', scale); raw[at:at + room] = b.getvalue() + bytes(room - b.tell()); (CC / f'base_{sex}.bin').write_bytes(raw)
if len(sys.argv) > 2: pic.save(sys.argv[2])
