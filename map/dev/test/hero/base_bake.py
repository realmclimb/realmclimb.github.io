"""Blender 4.3 無視窗烘焙。從同一個平地重播讀取兩套實際蒙皮、採集舉鎬與落鎬、翻身及站姿。
blender -b -t 2 --factory-startup --python-exit-code 1 -P base_bake.py -- 資料夾 輸出.mjs
"""

import sys, json, math, bpy, numpy as np
from pathlib import Path
from mathutils import Matrix as M, Vector as V, Quaternion as Q

data, out = map(Path, sys.argv[sys.argv.index("--") + 1 :])
parts = "Hips Spine Spine1 Spine2 Neck Head".split() + [
    s + b
    for s in ("Left", "Right")
    for b in ("Shoulder", "Arm", "ForeArm", "Hand", "UpLeg", "Leg", "Foot")
]


def curve(name, points):
    c = bpy.data.actions.new(name).fcurves.new("location", index=1)
    for x, y in points:
        c.keyframe_points.insert(x, y, options={"FAST"})
    for p in c.keyframe_points:
        p.handle_left_type = p.handle_right_type = "AUTO_CLAMPED"
    c.update()
    return c.evaluate


def unit(a):
    return M(a.tolist()).normalized()


def build(sex, edit=None):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    meta = json.loads((data / f"base{sex}.json").read_text())
    m = json.loads((data / f"mesh{sex}.json").read_text())
    names = m["names"]
    names[names.index("")] = "HeadEnd"
    parent = {n: names[i] if i >= 0 else None for n, i in zip(names, m["p"])}
    rest = {
        n: unit(np.linalg.inv(np.array(r).reshape(4, 4).T))
        for n, r in zip(names, m["inv"])
    }
    arm = bpy.data.armatures.new("CC")
    obj = bpy.data.objects.new("Hero", arm)
    scene = bpy.context.scene
    scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    for n in names:
        b = arm.edit_bones.new(n)
        b.tail = (0, 0.06, 0)
        b.matrix = rest[n]
        if parent[n]:
            b.parent = arm.edit_bones[parent[n]]
    bpy.ops.object.mode_set(mode="OBJECT")
    mesh = bpy.data.meshes.new("Mesh_0")
    mesh.from_pydata(
        np.reshape(m["xyz"], (-1, 3)).tolist(),
        [],
        np.reshape(m["idx"], (-1, 3)).tolist(),
    )
    skin = bpy.data.objects.new("Mesh_0", mesh)
    scene.collection.objects.link(skin)
    groups = [skin.vertex_groups.new(name=n) for n in names]
    for i, (indices, weights) in enumerate(
        zip(np.reshape(m["si"], (-1, 4)), np.reshape(m["sw"], (-1, 4)))
    ):
        for j, w in zip(indices, weights):
            if w:
                groups[j].add([i], float(w), "REPLACE")
    skin.modifiers.new("Skin", "ARMATURE").object = obj
    rows = (
        np.fromfile(data / f"base{sex}.raw", "f")
        .reshape(-1, len(names) + 2, 4, 4)
        .transpose(0, 1, 3, 2)
    )

    def frame(key, i):
        a = rows[next(j for j, k in enumerate(meta["keys"]) if k[:3] == [0, key, i])]
        x = np.linalg.inv(a[-1]) @ a
        return {n: unit(x[j]) for j, n in enumerate(names)}

    def relative(W, n):
        p = parent[n]
        return W[p].inverted() @ W[n] if p else W[n].copy()

    idle = frame("idle", 38)
    high = frame("gather", 16)
    low = frame("gather", 35)

    # 在角色空間解上下兩節，先指定肘膝向外的極點，保持骨長。末端的角度獨立控制。
    def solve(W, a, b, c, target, pole):
        x, y, z = [W[n].translation.copy() for n in (a, b, c)]
        L = (x - y).length
        R = (y - z).length
        u = target - x
        d = min(L + R - 0.004, max(abs(L - R) + 0.005, u.length))
        u.normalize()
        p = V(pole)
        v = (p - u * p.dot(u)).normalized()
        t = (L * L - R * R + d * d) / (2 * d)
        joint = x + t * u + math.sqrt(max(0, L * L - t * t)) * v
        end = x + u * d
        for k, before, after, origin in [
            (a, y - x, joint - x, x),
            (b, z - y, end - joint, joint),
        ]:
            rot = before.rotation_difference(after)
            W[k] = rot.to_matrix().to_4x4() @ W[k]
            W[k].translation = origin
        W[c].translation = end

    if edit:
        return edit(sex, m, names, obj, skin, scene, rest, relative, solve, idle)

    # 揮鎬在 0.45 秒落下，髖先降，右臂帶過鉤，左手張開平衡。雙腳固定於蓄力站位。
    drive = curve(
        "Swing",
        [
            (-10, 0.44),
            (0, 0.16),
            (10, 0),
            (17, 0.034),
            (22, 0.29),
            (27, 0.87),
            (32, 1),
            (39, 0.93),
            (50, 0.44),
            (60, 0.16),
            (70, 0),
        ],
    )
    k = rest["Hips"].translation.y / 0.732

    def swing(i):
        u = drive(i)
        w = drive(i + 2)
        W = {}
        for n in parts:
            a = relative(high, n)
            b = relative(low, n)
            q = a.to_quaternion().slerp(b.to_quaternion(), u)
            local = q.to_matrix().to_4x4()
            local.translation = a.translation
            if n == "Hips":
                local.translation.y -= 0.079 * w * k
                local.translation.z += 0.036 * w
            W[n] = W[parent[n]] @ local if parent[n] else local
        for s, sign in [("Left", 1), ("Right", -1)]:
            foot = s + "Foot"
            solve(
                W,
                s + "UpLeg",
                s + "Leg",
                foot,
                high[foot].translation,
                (0.31 * sign, 0, 1),
            )
            W[foot] = high[foot].copy()
        solve(
            W,
            "RightArm",
            "RightForeArm",
            "RightHand",
            V((-0.115 + 0.055 * u, 1.135 - 0.43 * u, 0.323 + 0.087 * u)) * k,
            (-1, -0.55, 0.16),
        )
        # 用自然下垂的手臂作解算起點，避免原片前臂翻面。
        for n in ("LeftArm", "LeftForeArm", "LeftHand"):
            W[n] = W[parent[n]] @ relative(idle, n)
        solve(
            W,
            "LeftArm",
            "LeftForeArm",
            "LeftHand",
            V((0.258 + 0.04 * u, 0.816 - 0.11 * u, 0.20 - 0.149 * u)) * k,
            (1, -0.2, -1),
        )
        W["LeftHand"] = W["LeftForeArm"] @ relative(idle, "LeftHand")
        return W

    # 交替提膝。抓緊時手腕貼近中線，換手時沿外弧收回，前臂以水平伸手為基準避免過頂翻肘。
    def climb(i):
        t = i * math.tau / 24
        W = {n: idle[n].copy() for n in parts}
        W["Hips"].translation.y -= k * (0.053 + 0.012 * math.cos(2 * t))
        for n in parts[1:]:
            local = relative(idle, n)
            if n == "Spine":
                local = local @ Q((1, 0, 0), 0.058).to_matrix().to_4x4()
            if n == "Spine2":
                local = local @ Q((0, 1, 0), -0.16 * math.cos(t)).to_matrix().to_4x4()
            if n == "Neck":
                local = local @ Q((1, 0, 0), -0.24).to_matrix().to_4x4()
            W[n] = W[parent[n]] @ local
        for s, sign in [("Left", 1), ("Right", -1)]:
            a, b, c = s + "Arm", s + "ForeArm", s + "Hand"
            v = sign * math.cos(t)
            arc = max(0, -sign * math.sin(t))
            W[b].translation = W[a].translation + V(
                (0, 0, relative(idle, b).translation.length)
            )
            W[c].translation = W[b].translation + V(
                (0, 0, relative(idle, c).translation.length)
            )
            # 掌心向前，保留左右臂各自的扭轉。
            for bone in [a, b]:
                local = idle[bone].to_quaternion()
                q = (local @ V((0, 1, 0))).rotation_difference(V((0, 0, 1)))
                pos = W[bone].translation.copy()
                W[bone] = (q @ local).to_matrix().to_4x4()
                W[bone].translation = pos
            solve(
                W,
                a,
                b,
                c,
                V(
                    (
                        sign * (0.066 + 0.064 * arc),
                        1.058 + 0.151 * v,
                        0.379 - 0.029 * arc,
                    )
                )
                * k,
                (sign * 0.66, -1, -0.3),
            )
            W[c] = W[b] @ relative(idle, c)
            solve(
                W,
                s + "UpLeg",
                s + "Leg",
                s + "Foot",
                V((sign * 0.115, 0.263 - 0.108 * v, 0.155 - 0.04 * v)) * k,
                (0.46 * sign, 0, 1),
            )
        return W

    result = {}
    for label, pose, N in [("mine", swing, 30), ("rope", climb, 24)]:
        rows2 = []
        for i in range(N):
            W = pose(i * 60 / N if label == "mine" else i)
            for n in parts:
                p = obj.pose.bones[n]
                p.matrix_basis = relative(rest, n).inverted() @ relative(W, n)
                p.keyframe_insert("rotation_quaternion", frame=i + 1)
                if n == "Hips":
                    p.keyframe_insert("location", frame=i + 1)
            scene.frame_set(i + 1)
            solved = {n: obj.pose.bones[n].matrix.copy() for n in parts}
            row = list(solved["Hips"].translation)
            for n in parts:
                q = relative(solved, n).to_quaternion()
                row.extend([q.x, q.y, q.z, q.w])
            rows2.append([int(round(10000 * x)) for x in row])
        result[label] = rows2
    return result


def export(f, name, x):
    f.write(
        "export const " + name + " = " + json.dumps(x, separators=(",", ":")) + "\n"
    )


if __name__ == "__main__":
    f = out.open("w")
    f.write("// Blender 4.3，base_bake.py 生成。根位置與局部四元數以萬分之一為單位。\n")
    export(f, "parts", parts)
    for sex in "mf":
        for label, rows in build(sex).items():
            export(f, label + sex, rows)
    # 滾翻改掉跨兩格升高的髖點，使用平滑後的等比例髖高軌，維持蹬地、最低點和結尾。
    arc = curve(
        "Roll",
        [
            (0, 0.348),
            (2, 0.348),
            (6, 0.394),
            (9, 0.413),
            (12, 0.462),
            (14, 0.426),
            (17, 0.269),
            (20, 0.13),
            (23, 0.081),
            (25, 0.126),
            (28, 0.244),
            (31, 0.368),
            (33, 0.39),
            (34, 0.392),
        ],
    )
    # 翻到頭頂時，依各自模型的頭髮包絡留下空間。
    for sex, points in [
        (
            "m",
            [
                (5, 0),
                (8, 0.005),
                (10, 0.058),
                (12, 0.054),
                (14, 0.049),
                (16, 0.022),
                (18, 0.007),
                (20, 0),
            ],
        ),
        ("f", [(9, 0), (13, 0.012), (16, 0.013), (18, 0.016), (21, 0)]),
    ]:
        gap = curve("Clearance", points)
        export(f, "roll" + sex, [round(arc(i) + gap(i), 5) for i in range(35)])
    f.close()
