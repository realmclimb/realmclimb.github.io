"""用 Blender 評估實際四足蒙皮。以小角度分別求三個潮位的坡面支撐。"""

import re

terrain = json.load(open("marsh_ground.json"))
slope = np.array(terrain["banks"])


def ground(p):
    x, y = (p[:, 0] + 600 - 665) / 2.5, (550 - p[:, 2] - 662.5) / 2.5
    i = x.astype(int)
    k = y.astype(int)
    u = x - i
    v = y - k
    return np.where(
        u + v <= 1,
        (1 - u - v) * slope[k, i] + u * slope[k, i + 1] + v * slope[k + 1, i],
        (u + v - 1) * slope[k + 1, i + 1]
        + (1 - u) * slope[k + 1, i]
        + (1 - v) * slope[k, i + 1],
    )


paws = [
    np.flatnonzero(
        [
            re.match("^" + end + "(Toe|Foot|Horselink).*" + side + "$", names[i])
            is not None
            for i in w.argmax(1)
        ]
    )
    for end in ["front", "rear"]
    for side in "LR"
]
# 中軀俯仰與四肢分配，由近端骨帶動，掌骨保持原扭轉。
dofs = [("hips", 0), ("hips", 2)] + [
    (n + side, axis)
    for n in ["frontUpr", "rearUpr", "rearLwr", "frontLwr"]
    for side in "LR"
    for axis in (0, 2)
]
bones = sorted({n for n, _ in dofs})
rig.animation_data_clear()
shore = []
for k, (x, water) in enumerate(terrain["site"]):
    frame = k * 121 + 120
    source(frame)
    reference = {n: pb[n].rotation_quaternion.copy() for n in bones}

    def evaluate(delta):
        e = {n: Vector((0, 0, 0)) for n in bones}
        for (n, axis), amount in zip(dofs, delta):
            e[n][axis] = amount
        rot = {n: Euler(e[n], "XYZ").to_quaternion() for n in bones}
        for n in bones:
            pb[n].rotation_quaternion = reference[n] @ rot[n]
        bpy.context.view_layer.update()
        p = (verts() - bind[0, :3, 3]) @ W[frame, 0, :3, :3].T + W[frame, 0, :3, 3]
        clearance = p[:, 1] - ground(p)
        gaps = np.array([clearance[ids].min() for ids in paws]) - clearance.min()
        return gaps, rot

    a = np.zeros(len(dofs))
    for n in range(13):
        v, _ = evaluate(a)
        if n >= 6 and max(v) < 0.0005:
            break
        jac = np.stack(
            [(evaluate(a + r * 0.003)[0] - v) / 0.003 for r in np.eye(len(dofs))],
            axis=1,
        )
        # 座落只取最低點，所以目標是四肢相對距離，不改世界位置。
        jac -= jac.mean(axis=0)
        reg = np.diag([0.65, 0.85] + [1.0] * 16) * 0.0004
        step = np.linalg.solve(jac.T @ jac + reg, jac.T @ (v - v.mean()) + reg @ a)
        a = np.clip(a - (0.8 if n < 6 else 0.32) * step, -0.16, 0.16)
    v, rot = evaluate(a)
    print("bank", water, v.round(4))
    shore.append(
        [
            water,
            {n: [round(w, 6) for w in (q.x, q.y, q.z, q.w)] for n, q in rot.items()},
        ]
    )
