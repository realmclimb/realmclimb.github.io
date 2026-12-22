"""用實際蒙皮頂點建立 Blender BVH，檢驗握柄以外的穿插。"""

from engine import *


def shape(m):
    p = np.array(m["pos"]).reshape(-1, 3)
    if "si" not in m:

        def points(w):
            transform = w[N(m["parent"])] @ M4(m["local"])
            return p @ transform[:3, :3].T + transform[:3, 3]

    else:
        indices = np.asarray(m["si"]).reshape(-1, 4)
        weights = np.asarray(m["sw"]).reshape(-1, 4)
        names = list(map(N, m["bones"]))
        inv = np.array([unit(np.linalg.inv(M4(b))) for b in m["inv"]])
        inv = np.linalg.inv(inv)
        b = M4(m["bind"])
        loc = p @ b[:3, :3].T + b[:3, 3]
        xyz = np.ones((len(loc), 4))
        xyz[:, :3] = loc
        terms = []
        for j in range(4):
            ind = indices[:, j]
            local = np.einsum("nij,nj->ni", inv[ind], xyz) * weights[:, j, None]
            terms.append((ind, local))

        def points(w):
            t = np.array([w[n][:3, :] for n in names])
            return sum(np.einsum("nij,nj->ni", t[idx], x) for idx, x in terms)

    return points, np.array(m["idx"]).reshape(-1, 3)


def contact(kit):
    meshes = kit.d["meshes"] + kit.d["cloak"]
    parts = {}
    for m in meshes:
        if m.get("parent") == "trial-sword":
            blade, tri = shape(m)
        elif m["name"] == "Mesh_0":
            pts, faces = shape(m)
            names = [N(s) for s in m["bones"]]
            tags = np.array(
                [
                    (
                        "掌"
                        if "Hand" in n
                        else (
                            "腿"
                            if any(k in n for k in ("Leg", "Toe", "Foot"))
                            else "手臂" if "Arm" in n else "身體"
                        )
                    )
                    for n in names
                ]
            )
            ids = np.array(m["si"]).reshape(-1, 4)
            tag = tags[ids[np.arange(len(ids)), np.argmax(np.array(m["sw"]).reshape(-1, 4), 1)]]
            for k in ("腿", "手臂", "身體"):
                parts[k] = pts, faces[((tag[faces] == k).sum(1) >= 2)]
        elif m.get("parent") == "mixamorigHead" or "cloak" in m["name"]:
            parts[m["name"]] = shape(m)

    def check(f):
        sword = blade({"trial-sword": f.gear["trial-sword"][1]})
        tree = BVHTree.FromPolygons(sword.tolist(), tri.tolist(), all_triangles=True)
        g = np.linalg.inv(f.gear["trial-sword"][1])
        memo = {}
        out = {}
        for key, (pts, faces) in parts.items():
            if pts not in memo:
                v = pts(f.W)
                # 劍軸局部座標，先剔除完全不重疊的三角形。
                t = v @ g[:3, :3].T + g[:3, 3]
                memo[pts] = (
                    v,
                    (np.abs(t[:, 0]) < 0.285)
                    & (np.abs(t[:, 1]) < 0.16)
                    & (t[:, 2] > -0.42)
                    & (t[:, 2] < 1.51),
                )
            v, near = memo[pts]
            use = faces[near[faces].any(1)]
            if not len(use):
                continue
            ids, ix = np.unique(use, return_inverse=True)
            n = len(
                tree.overlap(
                    BVHTree.FromPolygons(v[ids].tolist(), ix.reshape(-1, 3).tolist(), all_triangles=True)
                )
            )
            if n:
                out[key] = n
        return out

    return check
