"""Blender 4.3，使用第四版下行回放的首段校正接繩時序。"""

import sys, json
from pathlib import Path
import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from base_bake import data, out, build, unit, curve, export


def bake(sex, mesh, names, obj, skin, scene, rest, relative, solve, idle):
    keys = json.loads((data / f"dndone{sex}.json").read_text())["keys"]
    j = next(i for i, k in enumerate(keys) if k[1] == "rope")
    src = (
        np.fromfile(data / f"dndone{sex}.raw", "f")
        .reshape(len(keys), -1, 4, 4)
        .transpose(0, 1, 3, 2)
    )
    reach = curve("Reach", [(0, 0), (2, 0.19), (5, 0.74), (8, 1)])
    catch = curve("Catch", [(0, 0), (3, 0.09), (6, 0.75), (8, 1)])
    arc = curve(
        "Approach", [(0, 0), (3, -0.075), (5, -0.175), (6, -0.20), (7, -0.105), (8, 0)]
    )
    restep = curve("Stop", [(0, 0), (5, 0.085), (8, 0.105), (16, 0)])
    for i in range(9):
        W = {n: unit(src[j - 1 + i, b]) for b, n in enumerate(names)}
        for side in ("Left", "Right"):
            for bone in ("Arm", "ForeArm", "Hand"):
                n = side + bone
                q = relative(W, n).to_quaternion()
                start = relative(first, n).to_quaternion() if i else q
                pose = obj.pose.bones[n]
                pose.rotation_quaternion = relative(
                    rest, n
                ).to_quaternion().inverted() @ start.slerp(q, reach(i))
                pose.keyframe_insert("rotation_quaternion", frame=i)
        if not i:
            first = W
    return [
        [round(c(i), 6) for i in range(size)]
        for c, size in [(reach, 9), (catch, 9), (restep, 17), (arc, 9)]
    ]


with out.open("w") as f:
    m = build("m", bake)
    assert m == build("f", bake)
    for n, k in zip(("reach", "closeGrip", "stopArm", "approach"), m):
        export(f, n, k)
