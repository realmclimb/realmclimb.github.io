"""Blender：以兩套骨架和單手劍回放調整換邊節奏。指定 replay 資料夾、hero_turns.mjs。"""

import sys, json
from pathlib import Path
import numpy as np
from mathutils import Quaternion, Matrix

sys.path.insert(0, str(Path(__file__).parent))
from base_bake import data, out, build, curve, export

# 格號從切入動作的第一格 0 起算。以角色空間旋轉，保留不同起手的握點。
paths = {
    "first": ("one", "RightArm", (0, 1, 0), [(-1, 0), (4, -0.62), (8, -0.62), (12, 0)]),
    "second": ("two", "RightArm", (0, 1, 0), [(12, 0), (17, -0.1), (21, 0)]),
    "retain": ("hurt", "RightArm", (0, 1, 0), [(0, -0.82), (6, 0)]),
    "brace": ("hurt", "RightForeArm", (0, 1, 0), [(0, -0.52), (2, -0.52), (8, 0)]),
    "lift": ("vault", "RightHand", (0, 0, 1), [(-1, 0.5), (5, 0)]),
}


def bake(sex, mesh, names, obj, skin, scene, rest, relative, solve, idle):
    pre = data / ("preX" + sex)
    keys = json.loads(pre.with_suffix(".json").read_text())["keys"]
    poses = (
        np.fromfile(pre.with_suffix(".raw"), "f")
        .reshape(len(keys), -1, 4, 4)
        .transpose(0, 1, 3, 2)
    )
    result = {}
    for part, (name, bone, axis, points) in paths.items():
        start = next(i for i, k in enumerate(keys) if k[1] == name)
        path = curve(part, points)
        values = []
        for i in range(points[0][0], points[-1][0] + 1):
            f = start + i
            local = np.linalg.inv(poses[f, -1]) @ poses[f]
            angle = path(i)
            for j, n in enumerate(names):
                if n not in (
                    "Hips",
                    "Spine",
                    "Spine1",
                    "Spine2",
                    "RightShoulder",
                    "RightArm",
                    "RightForeArm",
                    "RightHand",
                ):
                    continue
                m = Matrix(local[j].tolist()).normalized()
                if n == bone:
                    # 施力點設在關節，不平移手腕。
                    pos = m.translation.copy()
                    m = Quaternion(axis, angle).to_matrix().to_4x4() @ m
                    m.translation = pos
                p = obj.pose.bones[n]
                p.matrix = m
                p.keyframe_insert("rotation_quaternion", frame=f)
                if n == bone:
                    break
            values.append(round(angle, 6))
        result[part] = values
    return result


table = build("m", bake)
assert table == build("f", bake)
with out.open("w") as f:
    f.write("// Blender 4.3 自動輸出。每格以弧度記錄相對於角色的轉角。\n")
    for name, row in table.items():
        export(f, name, row)
