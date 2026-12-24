"""只由 audit.py 透過 Blender 背景執行。至少四方向奇數次穿越才計入。"""

import numpy as np, json
from mathutils import Vector
from mathutils.bvhtree import BVHTree

dirs = [
    Vector(x).normalized()
    for x in [(1, 0.23, 0.11), (-0.28, 1, 0.33), (0.27, -0.51, 1), (-0.87, -0.4, 0.7), (-0.45, -0.12, -1)]
]


def inside(q, d):
    a = 0
    for _ in range(32):
        v, n, i, r = tree.ray_cast(q, d, 2.0)
        if i is None:
            break
        a += 1
        q = v + d * 0.000004
    return a % 2


with np.load("ray.npz", allow_pickle=False) as data:
    q, tri, ix, tag = [data[k] for k in ("q", "tri", "ix", "tag")]
tree = BVHTree.FromPolygons(q.tolist(), tri.tolist(), all_triangles=True)
best = {"互穿mm": 0}
for i in ix:
    x = Vector(q[i])
    v, n, t, d = tree.find_nearest(x, 0.13)
    if t is not None and d * 1000 > best["互穿mm"] and (x - v).dot(n) < 0:
        cnt = sum(inside(x, dr) for dr in dirs)
        if cnt >= 4:
            best = {"互穿mm": d * 1000, "骨": str(tag[tri[t, 0]]), "票": cnt, "頂點": int(i)}
best["互穿mm"] = round(best["互穿mm"], 2)
with open("ray.json", "w") as f:
    json.dump(best, f)
