"""Blender 4.3.2 編輯重生、攀繩。-- 回放目錄 hero_getup_keys.mjs"""

import sys, math, bpy
from pathlib import Path
from mathutils import Matrix as M, Quaternion as Q, Vector as V

sys.path.insert(0, str(Path(__file__).parent))
from base_bake import data, out, build, export, parts
import json, numpy as np


def edit(sex, mesh, names, obj, skin, scene, rest, relative, solve, idle):
    raw = (
        np.fromfile(data / f"new{sex}.raw", "f")
        .reshape(-1, len(names) + 2, 4, 4)
        .transpose(0, 1, 3, 2)
    )
    keys = json.loads((data / f"new{sex}.json").read_text())["keys"]

    def frame(name, t):
        a = raw[next(i for i, k in enumerate(keys) if k[:3] == [0, name, t])]
        local = np.linalg.inv(a[-1]) @ a
        return {n: M(local[i].tolist()).normalized() for i, n in enumerate(names)}

    parent = {n: names[p] if p >= 0 else None for n, p in zip(names, mesh["p"])}
    k = idle["Hips"].translation.y / 0.727
    down = frame("down", 170)

    def rot(x=0, y=0, z=0):
        return (
            (Q((0, 1, 0), y) @ Q((1, 0, 0), x) @ Q((0, 0, 1), z)).to_matrix().to_4x4()
        )

    def reach(W, s, goal, pole, foot, orientation=None):
        a, b, c = [
            s + n
            for n in (("UpLeg", "Leg", "Foot") if foot else ("Arm", "ForeArm", "Hand"))
        ]
        solve(W, a, b, c, goal, pole)
        x = W[c].translation.copy()
        W[c] = orientation if orientation is not None else W[b] @ relative(idle, c)
        W[c].translation = x

    def stand(xyz, pitch, yaw, lean, neck, legs, hands):
        W = {}
        W["Hips"] = rot(pitch, yaw)
        W["Hips"].translation = V(xyz) * k
        for n in parts[1:]:
            m = relative(idle, n)
            if n.startswith("Spine"):
                m = m @ rot(lean / 3)
            if n == "Neck":
                m = m @ rot(neck)
            W[n] = W[parent[n]] @ m
        for i, (s, sign) in enumerate([("Left", 1), ("Right", -1)]):
            x, y, z, bend, twist = legs[i]
            reach(
                W,
                s,
                V((x, y, z)) * k,
                (sign * (0.5 if i else 0.62), 0.2, 1),
                True,
                rot(bend, twist) @ idle[s + "Foot"],
            )
            reach(W, s, V(hands[i]) * k, (sign * 0.62, -0.4, -1), False)
        return W

    # 翻向側坐，先屈左膝、右膝留地，再將重心移到左腳掌、踩回右腳。
    sit = stand(
        (-0.05, 0.19, -0.075),
        0.13,
        -0.36,
        0.22,
        0.17,
        [(0.32, 0.16, 0.09, 0.26, 0.6), (-0.19, 0.13, -0.41, 0.98, -0.35)],
        [(0.34, 0.33, 0.26), (-0.30, 0.18, 0.07)],
    )
    kneel = stand(
        (-0.038, 0.326, -0.075),
        0.36,
        -0.14,
        0.21,
        0.18,
        [(0.159, 0.16, 0.245, 0.0, 0.05), (-0.14, 0.145, -0.37, 1.18, -0.18)],
        [(0.266, 0.48, 0.25), (-0.3, 0.31, 0.195)],
    )
    press = stand(
        (0.012, 0.395, -0.005),
        0.5,
        0.02,
        0.14,
        0.08,
        [(0.159, 0.16, 0.245, 0.0, 0.05), (-0.14, 0.16, -0.36, 1.12, -0.16)],
        [(0.25, 0.505, 0.286), (-0.305, 0.423, 0.14)],
    )
    rise = stand(
        (0.043, 0.609, 0.046),
        0.235,
        0.02,
        0.13,
        0.04,
        [(0.159, 0.16, 0.245, 0.0, 0.05), (-0.13, 0.212, -0.207, 0.71, -0.16)],
        [(0.255, 0.596, 0.224), (-0.245, 0.626, 0.02)],
    )
    ready = stand(
        (0.01, 0.688, 0.018),
        0.07,
        0,
        0.075,
        0.05,
        [(0.15, 0.176, 0.147, 0.08, 0.06), (-0.118, 0.165, -0.042, 0.0, 0)],
        [(0.255, 0.645, 0.105), (-0.245, 0.665, 0.052)],
    )

    # 懸繩軸沿向上與向前的合成方向，掌心對握。換手時張開並繞外側。
    def climb(i, descending=False):
        t = i * math.tau / 80
        W = {"Hips": idle["Hips"].copy()}
        W["Hips"] = rot(0.002, 0, 0.29) @ W["Hips"]
        W["Hips"].translation = V((0, idle["Hips"].translation.y, 0))
        for n in parts[1:]:
            m = relative(idle, n)
            if n == "Spine":
                m = m @ rot(0, -0.038, 0.34)
            if n == "Spine2":
                m = m @ rot(0.03, 0.05 - 0.085 * math.cos(t), -0.52)
            if n == "Neck":
                m = m @ rot(-0.23, 0.01, -0.13)
            W[n] = W[parent[n]] @ m
        pitch = math.atan2(34.015, 60.612)
        for s, sign in [("Left", 1), ("Right", -1)]:
            p = sign * math.cos(t)
            # 握住時沿繩等速反向拉，交接時從外側繞回。每週沿繩移動 1.94 m。
            u = (i / 80 - (0.25 if sign > 0 else 0.75) + 0.5) % 1 - 0.5
            v = abs(u)
            hold = 0.069
            loose = min(1.0, max(0.0, (v - hold) / 0.14))
            free = loose * loose * (3 - 2 * loose)
            if v <= hold:
                reach_y = v
            else:
                # 脫手後延續切線，先卸力，往回探時手腕保持順勢。
                a = min(1.0, (v - hold) / 0.033)
                b = max(0.0, (v - hold - 0.033) / (0.5 - hold - 0.033))
                reach_y = (hold + 0.033 * (a - 0.5 * a * a)) * (
                    1 - b * b * (1.5 - 0.5 * b)
                )
            pull = -math.copysign(1.94 * reach_y, u)
            if descending:
                # 下降採交疊制動。兩掌貼住同一繩，在交替握緊後才讓卸力手繞到外側。
                # 大部分時間引繩滑降，中間 0.30 m 真正鎖住繩上的點。
                a = min(1.0, max(0.0, (v - 0.05) / 0.012))
                b = min(1.0, max(0.0, (v - 0.062) / 0.438))
                pull = -math.copysign(
                    3 * min(v, 0.05) + 0.036 * (a - 0.5 * a * a), u
                ) * (1 - b * b * (3 - 2 * b))
                release = min(1.0, max(0.0, (v - 0.28) / 0.22))
                free = 0.52 * release * release * (3 - 2 * release)
                p *= 0.48
            reach(
                W,
                s,
                V((sign * 0.164, 0.251 - 0.087 * p, 0.148 - 0.026 * p)) * k,
                (0.64 * sign, 0, 1),
                True,
            )
            y = (
                (1.04 if sex == "f" else 0.99) + (-0.036 if descending else 0)
            ) + pull * math.cos(pitch)
            z = (0.301 if sex == "f" else 0.318) + (
                y - ((1.04 if sex == "f" else 0.99) + (-0.036 if descending else 0))
            ) * math.tan(pitch)
            pad = (
                (0.1076 if sign > 0 else 0.1006)
                if sex == "m"
                else (0.1105 if sign > 0 else 0.1055)
            )
            # 放開的手先離胸，再繞到高握點。限制出繩後的最高伸程，避免手肘突然打直。
            low = max(0.0, min(1.0, (0.02 - pull) / 0.16))
            back = low * low * (3 - 2 * low)
            center = V(
                (
                    -0.209 + sign * (pad + 0.10 * free),
                    y,
                    z + 0.088 * back * free - 0.055 * free * (1 - back),
                )
            )
            forward = V((0, -math.sin(pitch), math.cos(pitch)))
            axis = V((0, math.cos(pitch), math.sin(pitch)))
            grip = M((forward.cross(axis), forward, axis)).transposed().to_4x4()
            a, b, c = [s + w for w in ("Arm", "ForeArm", "Hand")]
            for n in (a, b):
                old = W[n].translation.copy()
                q = W[n].to_quaternion()
                q = (q @ V((0, 1, 0))).rotation_difference(V((0, 0, 1))) @ q
                W[n] = q.to_matrix().to_4x4()
                W[n].translation = old
                W[b if n == a else c].translation = old + V(
                    (0, 0, relative(idle, b if n == a else c).translation.length)
                )
            wrist = center - forward * 0.098
            # 前探時鎖骨也要上旋與前送，避免肘關節鎖死。只旋轉，不加長骨頭。
            sh = W[s + "Shoulder"]
            pivot = sh.translation.copy()
            old = W[a].translation - pivot
            front = wrist - pivot
            swing = old.rotation_difference(front)
            factor = 0.5 + 0.49 * math.cos(math.tau * (u + 0.192))
            swing = Q().slerp(swing, 0.72 * factor * factor * (3 - 2 * factor))
            for n in (s + "Shoulder", a, b, c):
                m = W[n]
                q = swing.to_matrix().to_4x4() @ m
                q.translation = pivot + swing @ (m.translation - pivot)
                W[n] = q
            reach(W, s, wrist, (sign * 0.66, -1, -0.32), False, grip)
            if (W[c].translation - wrist).length > 0.0001:
                print(
                    "reach",
                    sex,
                    s,
                    i,
                    round((W[c].translation - wrist).length * 1000, 2),
                )
        return W

    def record(frames, length):
        obj.animation_data_clear()
        for i, W in frames:
            for n in parts:
                p = obj.pose.bones[n]
                q = p.rotation_quaternion.copy()
                p.matrix_basis = relative(rest, n).inverted() @ relative(W, n)
                if q.dot(p.rotation_quaternion) < 0:
                    p.rotation_quaternion.negate()
                p.keyframe_insert("rotation_quaternion", frame=i)
                if n == "Hips":
                    p.keyframe_insert("location", frame=i)
        for f in obj.animation_data.action.fcurves:
            for kf in f.keyframe_points:
                kf.handle_left_type = kf.handle_right_type = "AUTO_CLAMPED"
            f.update()
        rows = []
        for i in range(length):
            scene.frame_set(i)
            W = {n: obj.pose.bones[n].matrix.copy() for n in parts}
            row = list(W["Hips"].translation)
            for n in parts:
                q = relative(W, n).to_quaternion()
                row.extend((q.x, q.y, q.z, q.w))
            rows.append([round(x * 10000) for x in row])
        return rows

    if out.name == "hero_descent_keys.mjs":
        return None, record([(i, climb(i, True)) for i in range(80)], 80)
    return record(
        [
            (0, down),
            (16, sit),
            (27, kneel),
            (34, press),
            (45, rise),
            (52, ready),
            (60, idle),
        ],
        61,
    ), record([(i, climb(i)) for i in range(80)], 80)


with out.open("w") as f:
    f.write("// Blender 4.3，base_getup.py 生成，髖位置與關節旋轉以萬分之一為單位。\n")
    for sex in "mf":
        up, rope = build(sex, edit)
        if up is not None:
            export(f, "up" + sex, up)
            export(f, "grasp" + sex, rope)
        else:
            export(f, "brake" + sex, rope)
