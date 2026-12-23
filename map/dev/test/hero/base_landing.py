"""Blender 4.3。以第二版回放 base[fm] 求鞋底世界座標偏移。輸出為原修正鍵的增量合成。"""

import json, sys
from pathlib import Path
import numpy as np
from mathutils import Vector, Quaternion

sys.path.insert(0, str(Path(__file__).parent))
from base_bake import build, data, out, unit, curve


def bake(sex, mesh, names, obj, skin, scene, rest, relative, solve, idle):
    keys = json.loads((data / f"base{sex}.json").read_text())["keys"]
    a = (
        np.fromfile(data / f"base{sex}.raw", "f")
        .reshape(len(keys), -1, 4, 4)
        .transpose(0, 1, 3, 2)
        .astype(float)
    )
    si = np.reshape(mesh["si"], (-1, 4))
    weights = np.reshape(mesh["sw"], (-1, 4))
    weights /= weights.sum(1, keepdims=True)
    anchor = names.index("RightFoot")
    mask = np.isin(si[np.arange(len(si)), weights.argmax(1)], range(anchor, anchor + 3))
    idx = si[mask]
    inv = np.reshape(mesh["inv"], (-1, 4, 4)).transpose(0, 2, 1)
    point = np.c_[np.reshape(mesh["xyz"], (-1, 3))[mask], np.ones(mask.sum())]
    bind = (inv[idx] @ point[:, None, :, None]) * weights[mask, ..., None, None]

    def sole(j):
        return (a[j, idx] @ bind).sum(1)[:, :3, 0]

    chain = ["RightUpLeg", "RightLeg", "RightFoot"]
    for armed, track in enumerate(tracks):
        j = keys.index(next(k for k in keys if k[:3] == [armed, "roll", 0]))
        first, second = sole(j + 28), sole(j + 29)
        planted = (first[:, 1] < 0.02) & (second[:, 1] < 0.02)
        assert planted.sum() >= 4
        diff = (second - first)[planted].mean(0)
        diff[1] = 0
        # 提早帶回小腿，踏穩後保留原來的滾踵。用同一批頂點，不改垂直高度或觸地窗。
        ease = curve(
            "RightPlant",
            [(23, 0), (26, 0.32), (28, 0.79), (29, -0.15), (31, -0.15), (33, 0)],
        )
        for i in range(24, 33):
            pose = {n: unit(a[j + i, b]) for b, n in enumerate(names)}
            before = [relative(pose, n).to_quaternion() for n in chain]
            thigh, shin, ankle = [pose[n].translation.copy() for n in chain]
            solve(pose, *chain, ankle + Vector(diff) * ease(i), shin - thigh)
            for k, n in enumerate(chain):
                bone = obj.pose.bones[n]
                bone.matrix_basis = relative(rest, n).inverted() @ relative(pose, n)
                bone.keyframe_insert("rotation_quaternion", frame=i + armed * 40)
                offset = 17 + 4 * k
                x, y, z, w = track[i][offset : offset + 4]
                q = (
                    Quaternion((w, x, y, z)).normalized()
                    @ before[k].inverted()
                    @ relative(pose, n).to_quaternion()
                )
                if q.w < 0:
                    q.negate()
                track[i][offset : offset + 4] = [
                    round(v * 10000) for v in (q.x, q.y, q.z, q.w)
                ]


src = (data / "second.mjs").read_text().splitlines()
tracks = json.loads(src[-1].split(" = ")[1])
build("f", bake)
src[-1] = "export const catchf = " + json.dumps(tracks, separators=(",", ":"))
out.write_text("\n".join(src) + "\n")
