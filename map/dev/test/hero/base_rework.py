"""Blender 4.3.2。-- 後依次指定含 base、new、mesh 的回放目錄，以及 hero_rework_keys.mjs。"""

import sys, json, math, bpy, numpy as np
from pathlib import Path
from mathutils import Vector as V, Quaternion as Q

sys.path.insert(0, str(Path(__file__).parent))
from base_bake import data, out, build, unit, curve, export

channels = ["LeftArm", "LeftUpLeg", "LeftLeg", "LeftFoot", "RightUpLeg", "RightLeg", "RightFoot"]


def bake(sex, mesh, names, obj, skin, scene, rest, relative, solve, idle):
    keys = json.loads((data / f"new{sex}.json").read_text())["keys"]
    raw = (
        np.fromfile(data / f"new{sex}.raw", "f")
        .reshape(-1, len(names) + 2, 4, 4)
        .transpose(0, 1, 3, 2)
    )
    local = np.linalg.inv(raw[:, -1:]) @ raw
    female = sex == "f"

    def pose(j):
        return {n: unit(local[j, i]) for i, n in enumerate(names)}

    def smooth(a, b, x):
        u = min(1, max(0, (x - a) / (b - a)))
        return (3 - 2 * u) * u * u

    def roll(armed):
        start = keys.index(next(k for k in keys if k[:3] == [armed, "roll", 0]))

        def pos(i):
            return pose(start + i)

        progress = raw[start : start + 34, -1, 2, 3]
        H = pos(33)["Hips"].translation.y
        # 過肩以後先讓腳收進來再伸膝。保持原片最低點及結尾站高。
        rise = curve("Catch", [(23, 0.23), (25, 0.37), (28, 0.65), (31, 0.887), (33, 1)])
        spread = curve(
            "Clear shin",
            [
                (0, 0),
                (2, 0.055),
                (5, 0.32),
                (9, 0.39),
                (14, 0.31),
                (19, 0.36),
                (24, 0.56),
                (27, 0.4),
                (31, 0.055),
                (33, 0),
            ],
        )
        results = []
        for i in range(34):
            base = pos(i)
            W = pos(i)
            hip = W["Hips"].translation
            dy = 0
            if i >= 24:
                dy = H * rise(i) - hip.y
                for n in names:
                    W[n].translation.y += dy
            if not female:
                # 讓左手沿小腿外側收進來，繞上臂根轉動，手腕不單獨扭轉。
                a = W["LeftArm"].translation
                axis = (a - W["RightArm"].translation).normalized()
                v = W["LeftHand"].translation - a
                q = Q(v.cross(axis).normalized(), spread(i))
                W["LeftArm"] = q.to_matrix().to_4x4() @ W["LeftArm"]
            for side, s in [("Left", 1), ("Right", -1)]:
                a, b, c = [side + n for n in ("UpLeg", "Leg", "Foot")]
                x, y, z = [W[n].translation.copy() for n in (a, b, c)]
                pole = y - x
                target = z.copy()
                if i <= 10 and s == 1:
                    u = smooth(0, 3, i) * (1 - smooth(6, 11, i))
                    target.z = (1 - u) * z.z + u * (
                        pos(0)[c].translation.z + float(progress[i] - progress[0])
                    )
                    target.x = (1 - u) * z.x + u * pos(0)[c].translation.x
                elif i >= 23 and s == -1:
                    u = smooth(23, 29, i) * (1 - smooth(31, 33, i))
                    end = pos(33)[c].translation
                    plant = V((end.x, end.y, end.z + float(progress[i] - progress[-1])))
                    target = z.lerp(plant, u)
                    target.y = base[c].translation.y
                    pole = pole.lerp(V((-0.28, 0.08, 1)), u * 0.5)
                elif i >= 24:
                    target.y = base[c].translation.y
                else:
                    continue
                solve(W, a, b, c, target, pole)
            row = [dy]
            for n in channels:
                p = obj.pose.bones[n]
                p.matrix_basis = relative(rest, n).inverted() @ relative(W, n)
                p.keyframe_insert("rotation_quaternion", frame=i + 1)
                q = (
                    relative(base, n)
                    .to_quaternion()
                    .rotation_difference(relative(W, n).to_quaternion())
                )
                if q.w < 0:
                    q.negate()
                row.extend([q.x, q.y, q.z, q.w])
            results.append([round(x * 10000) for x in row])
        return results

    return [roll(i) for i in range(2)]


with out.open("w") as f:
    f.write("// Blender 4.3，base_rework.py 生成。首項是髖高差，接續各關節的局部旋轉差。\n")
    export(f, "channels", channels)
    for sex in "mf":
        export(f, "catch" + sex, build(sex, bake))
