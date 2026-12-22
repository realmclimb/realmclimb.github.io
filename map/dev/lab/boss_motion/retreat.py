"""在 Blender 的站姿上，用對角換步接住強制後退。輸出絕對局部姿勢及肩帶穩定基準。"""

rig.animation_data_clear()
frame = 220
source(frame)
to_world = Matrix(W[frame, 0]).to_3x3()
to_arm = to_world.inverted()
reference = {b.name: b.rotation_quaternion.copy() for b in pb}


def export(q):
    return [round(v, 6) for v in (q.x, q.y, q.z, q.w)]


# 以遊戲世界朝向為零的姿勢對準臀部，消除舊跑步動畫帶來的反向踏步。
retreat = {"hips": export(to_world.to_quaternion() @ reference["hips"])}
for n in ("chest", "spine2", "spine_03", "clavicleL", "clavicleR"):
    retreat[n] = export(reference[n])
for front in [True, False]:
    for side in "LR":
        source(frame)
        chain = (
            [
                "frontUpr" + side,
                "frontLwrL" if side == "L" else "frontLegR_03",
                "frontHorselink" + side,
            ]
            if front
            else ["rearLeg" + side + "_01", "rearLwr" + side, "rearHorselink" + side]
        )
        names2 = chain + (
            [("frontToe" + side)] if front else ["rearFoot" + side, "rearToe" + side]
        )
        for n in names2:
            retreat[n] = []
        upper, lower, pad = [pb[n] for n in chain]
        a, b, c = [p.head.copy() for p in (upper, lower, pad)]
        u, v = b - a, c - b
        pole = to_arm @ Vector((0, 0, 1 if front else -1))
        ref = [p.matrix.to_quaternion() for p in (upper, lower, pad)]
        for i in range(73):
            # 負載期向前掃過身下，離地後才往後收腿，到新位置再伸展。每半圈由另一對腳掌接重。
            t = (i / 72 + 0.5) % 1 - 0.5
            d = 2 * np.pi * t
            s = np.sin(d)
            dz = -0.74 * s * (1 + 0.16 * s * s) * np.exp(-9 * (1 - np.cos(d)) ** 2) - (
                0.073 if front else 0.315
            )
            lift = (
                0.216 * np.sin(np.pi * np.clip((abs(t) - 0.059) / 0.882, 0, 0.5)) ** 2
            )
            # 折肘與屈膝，落地時前掌低於肩帶，抬起時往腹下回收。
            lift += (0.095 if front else 0.042) + (
                -0.001 if front and side == "L" else (-0.013 if side == "L" else 0)
            )
            reach = c - a + to_arm @ Vector((0, lift, dz))
            axis = reach.normalized()
            radius = min(reach.length, (u.length + v.length) * 0.997)
            e = (u.length_squared - v.length_squared + radius**2) / (2 * radius)
            elbow = (
                axis * e
                + (pole - axis * pole.dot(axis)).normalized()
                * max(0, u.length_squared - e**2) ** 0.5
            )
            p = u.rotation_difference(elbow)
            q = v.rotation_difference(axis * radius - elbow)
            for n, r, delta in zip(chain, ref, (p, p.inverted() @ q, q.inverted())):
                pb[n].rotation_quaternion = reference[n] @ r.inverted() @ delta @ r
            if front:
                pb[chain[-1]].rotation_quaternion @= Quaternion((1, 0, 0), 0.138)
            for n in names2:
                pb[n].keyframe_insert(data_path="rotation_quaternion", frame=i)
                retreat[n] += export(pb[n].rotation_quaternion)
        rig.animation_data_clear()
