"""Blender 4.3 無視窗。從 capture 產物還原每隻的實際逆綁定矩陣與蒙皮。
用遊戲 Y 上、Z 前。編輯骨沿 Y 軸，所有骨的綁定旋轉為單位矩陣。
烘焙肌群的相對關鍵姿勢，保留遊戲的移動、每招原有相位與判定。
"""

import bpy, numpy as np, json, sys, base64, struct
from mathutils import Matrix, Vector, Quaternion, Euler
from pathlib import Path

args = sys.argv[sys.argv.index("--") + 1 :]
base, output = args[:2]
j = json.load(open(base + ".mesh"))
names = j["names"]
cat = "rearLegL_01" in names
sp = "lynx" if cat else "marsh"
bind = np.linalg.inv(np.array(j["inv"]).reshape(-1, 4, 4).transpose(0, 2, 1))
assert np.max(abs(bind[:, :3, :3] - np.eye(3))) < 1e-5
W = np.fromfile(base + ".bin", "f").reshape(-1, len(names), 4, 4).transpose(0, 1, 3, 2)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 60


def add(name, data):
    ob = bpy.data.objects.new(name, data)
    scene.collection.objects.link(ob)
    return ob


rig = add(sp, bpy.data.armatures.new(sp))
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
eb = rig.data.edit_bones
for k, name in enumerate(names):
    b = eb.new(name)
    b.head = Vector(bind[k, :3, 3])
    b.tail = b.head + Vector((0, 0.05, 0))
for k, parent in enumerate(j["parents"]):
    if parent >= 0:
        eb[names[k]].parent = eb[names[parent]]
bpy.ops.object.mode_set(mode="OBJECT")
geo = bpy.data.meshes.new("skin")
geo.from_pydata(j["position"], [], np.array(j["index"]).reshape(-1, 3).tolist())
geo.update()
body = add("Meshy", geo)
body.modifiers.new("蒙皮", "ARMATURE").object = rig
groups = [body.vertex_groups.new(name=n) for n in names]
w = np.zeros((len(geo.vertices), len(names)))
for i, (ids, weights) in enumerate(zip(j["skinIndex"], j["skinWeight"])):
    for k, t in zip(ids, weights):
        if t:
            groups[k].add([i], t, "REPLACE")
            w[i, k] += t
pb = rig.pose.bones


def source(frame):
    # 把逐格擷取的世界姿勢搬回未縮放的骨架。
    R = Matrix(W[frame, 0]).inverted()
    for k in sorted(
        range(len(names)), key=lambda k: len(pb[names[k]].parent_recursive)
    ):
        b = pb[names[k]]
        b.rotation_mode = "QUATERNION"
        p = j["parents"][k]
        if p >= 0:
            m = Matrix(W[frame, p]).inverted() @ Matrix(W[frame, k])
            b.rotation_quaternion = m.to_quaternion()
            b.location = m.translation - Vector(bind[k, :3, 3] - bind[p, :3, 3])
    bpy.context.view_layer.update()


def verts():
    mesh = body.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    x = np.empty(len(mesh.vertices) * 3, dtype="f")
    mesh.vertices.foreach_get("co", x)
    return x.reshape(-1, 3)


# 跨 UV 接縫刷權重，避免相同位置在法線縫兩邊分開。以問題姿勢的面邊延展決定筆刷位置。
pos = np.array(j["position"])
_, remap = np.unique(pos.round(5), axis=0, return_inverse=True)
remap = remap.flatten()
edges = np.array([e.vertices[:] for e in geo.edges])
a, b = edges.T
size = np.linalg.norm(pos[a] - pos[b], axis=1)
strain = np.zeros(len(pos))
samples = (
    [43, 148, 364, 571, 856, 962, 964, 965, 966, 967, 969, 1084, 1180]
    if cat
    else [32, 290, 474, 534, 671, 831, 935, 1172]
)
# 取遊戲實際低潮與出爪的骨架，在同一具 Blender 綁定上加刷肘肩相接處。
extra = "Co" if cat else "Bz"
extra_frames = (
    [1234, 1236, 1237, 1238, 1239, 1240]
    if cat
    else [54, 56, 75, 81, 87, 93, 95, 96, 101]
)
record = (
    np.fromfile(str(Path(base).with_name(extra + ".bin")), "f")
    .reshape(-1, len(names), 4, 4)
    .transpose(0, 1, 3, 2)
)
samples += list(range(len(W), len(W) + len(extra_frames)))
W = np.concatenate((W, record[extra_frames]))
for frame in samples:
    source(frame)
    p = verts()
    t = np.linalg.norm(p[a] - p[b], axis=1) / np.maximum(0.002, size)
    for idx in (a, b):
        np.maximum.at(strain, idx, t)
brush = np.array(
    [
        names[i].startswith(
            (
                "clavicle",
                "chest",
                "spine",
                "frontUpr",
                "hips",
                "pelvis",
                "rearUpr",
                "rearLeg",
                "neck",
            )
        )
        for i in w.argmax(1)
    ]
)
ix = remap.max() + 1


def join(values):
    out = np.zeros((ix, *values.shape[1:]))
    np.add.at(out, remap, values)
    return out / np.bincount(remap).reshape(-1, *([1] * (values.ndim - 1)))


# 僅在原本的四骨支撐內刷權重。逐邊投影過長的邊，避免第四與第五骨交替時裂開。
ids = np.array(j["skinIndex"])
sw = np.array(j["skinWeight"])
include = sw > 0
count = include.sum(1)
raw_edges = np.array([e.vertices[:] for e in geo.edges])
a, b = raw_edges.T
region = brush & (strain > 1.08)
fade = region.astype(float)
for k in range(4):
    np.maximum.at(fade, a, fade[b] * 0.6)
    np.maximum.at(fade, b, fade[a] * 0.6)
fade = join(fade)[remap]
edge_ids = np.flatnonzero(((fade[a] > 0) | (fade[b] > 0)) & (size > 0.00001))
a, b = a[edge_ids], b[edge_ids]
length = size[edge_ids]
targets = []
for frame in samples:
    source(frame)
    trans = np.array([np.array(pb[n].matrix) for n in names]) @ np.linalg.inv(bind)
    p = np.einsum("vijk,vk->vij", trans[ids, :, :], np.c_[pos, np.ones(len(pos))])[
        :, :, :3
    ]
    grad = (p - (p * sw[:, :, None]).sum(1)[:, None, :]) * include[:, :, None]
    grad -= include[:, :, None] * (grad.sum(1) / count[:, None])[:, None, :]
    targets.append((p, grad))
# 針對高伸長區，以相對休止長度加權。每個頂點的步長由全部鄰邊的梯度上界限制。
damp = np.zeros(len(sw))
for p, grad in targets:
    bound = (grad**2).sum((1, 2))
    for x in (a, b):
        np.add.at(damp, x, bound[x] / length**2)
damp = np.maximum(1, damp)
start = sw.copy()
for k in range(116 if cat else 64):
    delta = np.zeros_like(sw)
    for p, grad in targets:
        v = (p * sw[:, :, None]).sum(1)
        diff = v[a] - v[b]
        d = np.linalg.norm(diff, axis=1)
        idx = np.flatnonzero(d > 1.20 * length)
        x, y = a[idx], b[idx]
        u = diff[idx] / d[idx, None]
        gx = np.einsum("ijk,ik->ij", grad[x], u)
        gy = np.einsum("ijk,ik->ij", grad[y], u)
        step = 0.88 * (d[idx] - 1.20 * length[idx]) / length[idx] ** 2
        np.add.at(delta, x, -step[:, None] * gx)
        np.add.at(delta, y, step[:, None] * gy)
    sw = np.maximum(0, sw + delta / damp[:, None])
    sw /= sw.sum(1)[:, None]
    # 重合頂點用同一筆資料，分離 UV 接縫不應切破毛皮。
    F = np.zeros_like(w)
    np.add.at(F, (np.arange(len(sw))[:, None], ids), sw)
    F = join(F)[remap]
    sw = np.take_along_axis(F, ids, axis=1) * include
    sw /= sw.sum(1)[:, None]
# 把出爪時腋下的短邊再做局部鬆弛。使用各頂點實際參與的約束數，
# 不讓無伸長的相鄰三角形主導步長。同步考慮倒下、待機，避免只修某一幀。
if cat:
    trust = sw.copy()
    # 只鬆弛胸腰交界同時受根與髖影響的毛皮，不擴散到已穩定的鎖骨。
    band = (w[:, names.index("root")] > 0) & (w[:, names.index("hips")] > 0)
    band = join(band.astype(float))[remap]
    for _ in range(68):
        delta = np.zeros_like(sw)
        stiffness = np.zeros(len(sw))
        for p, grad in targets:
            v = (p * sw[:, :, None]).sum(1)
            diff = v[a] - v[b]
            d = np.linalg.norm(diff, axis=1)
            take = np.flatnonzero(d > 1.28 * length)
            x, y = a[take], b[take]
            u = diff[take] / d[take, None]
            for node, sign in ((x, -1), (y, 1)):
                g = np.einsum("ijk,ik->ij", grad[node], u)
                np.add.at(
                    delta,
                    node,
                    sign
                    * g
                    * ((d[take] - 1.28 * length[take]) / length[take] ** 2)[:, None],
                )
                np.add.at(stiffness, node, (g * g).sum(1) / length[take] ** 2)
        sw = np.maximum(
            0,
            trust
            + np.clip(
                sw
                - trust
                + 0.24
                * band[:, None]
                * delta
                / np.maximum(0.03 * damp, stiffness)[:, None],
                -0.075,
                0.075,
            ),
        )
        sw /= sw.sum(1)[:, None]
        F.fill(0)
        np.add.at(F, (np.arange(len(sw))[:, None], ids), sw)
        F = join(F)[remap]
        sw = np.take_along_axis(F, ids, axis=1) * include
        sw /= sw.sum(1)[:, None]
new = w + np.minimum(
    fade, (0.29 if cat else 0.16) / np.maximum(abs(F - w).max(1), 1e-6)
)[:, None] * (F - w)
patch = bytearray()
for i in np.flatnonzero(abs(new - w).sum(1) > 0.001):
    ids = np.argsort(-new[i], kind="stable")[:4]
    weights = new[i, ids]
    weights = weights / weights.sum()
    q = np.rint(weights * 65535).astype(int)
    q[0] += 65535 - q.sum()
    patch += struct.pack("<H4B4H", i, *ids, *q)
    for k in np.nonzero(w[i])[0]:
        groups[k].remove([int(i)])
    for k, t in zip(ids, q):
        if t:
            groups[k].add([int(i)], t / 65535, "REPLACE")
# 相對姿勢曲線，左右腳分開處理。採樣攻擊、受擊及死亡的連續鍵。
clips = {}


def action(label, frame, curves):
    rig.animation_data_clear()
    source(frame)
    ref = {n: pb[n].rotation_quaternion.copy() for n in curves}
    for n, keys in curves.items():
        bone = pb[n]
        for f, rot in [(0, (0, 0, 0)), *keys, (60, (0, 0, 0))]:
            bone.rotation_quaternion = ref[n] @ Euler(rot, "XYZ").to_quaternion()
            bone.keyframe_insert("rotation_quaternion", frame=f)
    for fc in rig.animation_data.action.fcurves:
        for k in fc.keyframe_points:
            k.handle_left_type = k.handle_right_type = "AUTO_CLAMPED"
    clips[label] = {n: [] for n in curves}
    for i in range(0, 61, 1 if label == "emerge" else 3):
        scene.frame_set(i)
        for n in curves:
            q = ref[n].inverted() @ pb[n].rotation_quaternion.normalized()
            if q.w < 0:
                q.negate()
            clips[label][n].extend(round(a, 5) for a in (q.x, q.y, q.z, q.w))
        if i == 30:
            assert np.isfinite(verts()).all()


def ax(d, *keys):
    return [(t, tuple(v if k == d else 0 for k in range(3))) for t, v in keys]


def x(*a):
    return ax(0, *a)


def y(*a):
    return ax(1, *a)


def z(*a):
    return ax(2, *a)


if cat:
    action(
        "stride",
        501,
        {
            "tail1": y((15, 0.13), (45, -0.13)),
            "tail3": y((8, -0.11), (24, 0.15), (47, -0.045)),
            "head": x((12, -0.048), (26, 0.021), (42, -0.04), (53, 0.022)),
        },
    )
    action(
        "pivot",
        580,
        {
            "neck1": y((13, -0.08), (36, -0.15), (57, -0.14)),
            "head": z((16, 0.07), (39, 0.11), (57, 0.10)),
            "tail1": y((16, 0.09), (44, 0.23), (57, 0.21)),
        },
    )
    action(
        "brake",
        531,
        {
            "neck1": x((15, 0.19), (31, 0.055), (44, -0.08)),
            "tail1": x((16, -0.18), (34, 0.095), (49, -0.02)),
        },
    )
    action(
        "intro",
        148,
        {
            "chest": x((10, -0.105), (16, 0.125), (24, 0), (43, -0.065)),
            "neck1": x((12, 0.28), (16, 0.12), (22, -0.135), (37, -0.09), (52, 0.06)),
            "head": y((15, -0.06), (28, 0.10), (48, -0.16)),
            "frontUprL": x((9, -0.25), (14, -0.15), (20, 0.085), (26, 0)),
            "frontUprR": x((9, -0.17), (14, 0.065), (19, -0.08), (25, 0)),
            "clavicleR": x((24, 0.09), (35, 0.19), (48, 0.28), (55, 0.08)),
            "tail1": y((17, -0.18), (35, 0.24), (54, -0.12)),
        },
    )
    action(
        "alert",
        210,
        {
            "neck1": y((12, -0.21), (21, -0.22), (36, 0.16), (47, 0.12)),
            "head": [
                (10, (-0.06, -0.14, 0.08)),
                (23, (0.02, -0.1, -0.04)),
                (35, (-0.04, 0.1, -0.07)),
                (48, (0.03, 0.03, 0.04)),
            ],
            "earL": z((9, 0.23), (14, -0.08), (22, 0)),
            "earR": z((30, -0.24), (38, 0.08), (52, 0)),
            "tail2": y((18, 0.17), (43, -0.29)),
        },
    )
    for name, f, power in [("tiger_pounce", 857, 1.0), ("tiger_lunge", 739, 0.76)]:
        # 收掌、伸肩、右掌先落，左掌隨後接重。腕部轉回掌墊朝下，收起後腿。
        c = {
            "chest": x((12, 0.075), (22, -0.09), (34, 0.04), (40, 0.105), (49, -0.025)),
            "neck1": x((12, -0.12), (23, 0.12), (32, -0.09), (40, -0.12), (52, 0.045)),
            "tail1": x((20, 0.13), (30, -0.29), (44, 0.21)),
        }
        for side, o in [("R", -1), ("L", 1)]:
            c["frontUpr" + side] = x(
                (15, 0.08),
                (24 + o, -0.20 * power),
                (33 + o, -0.17 * power),
                (39 + o, 0.1),
                (49, 0),
            )
            c["frontLegR_03" if side == "R" else "frontLwrL"] = x(
                (20, 0), (28 + o, 0.32), (38 + o, 0.085), (43, 0)
            )
            c["frontHorselink" + side] = x(
                (19, 0), (27 + o, 0.72 * power), (32 + o, 0.76 * power), (39, 0)
            )
            c["rearLeg" + side + "_01"] = x(
                (18, -0.1), (28, 0.33), (36, -0.20), (44, 0)
            )
        action(name, f, c)
    action(
        "tiger_swipe",
        966,
        {
            "spine2": y(
                (14, -0.09), (22, -0.13), (32, 0.14), (39, 0.135), (54, -0.026)
            ),
            "chest": z((19, 0.06), (29, -0.13), (38, -0.08), (54, 0.02)),
            "neck1": y((13, 0.13), (23, 0.22), (34, -0.14), (48, 0.04)),
            "clavicleR": x((17, 0.12), (27, 0.065), (33, 0.12), (42, 0.09)),
            "frontHorselinkR": x((18, 0.10), (28, 0.34), (35, 0.29), (46, 0)),
            "tail1": y((24, 0.23), (38, -0.29), (53, 0.06)),
        },
    )
    action(
        "hit",
        1034,
        {
            "neck1": x((19, -0.21), (43, 0.06)),
            "head": z((25, -0.115), (49, 0.04)),
            "earL": x((14, -0.31), (42, -0.12)),
        },
    )
    action(
        "stagger",
        1084,
        {
            "chest": z((18, 0.09), (40, -0.1)),
            "neck1": x((16, -0.23), (35, 0.29), (49, -0.08)),
            "head": z((21, -0.19), (42, 0.12)),
        },
    )
    action(
        "fall",
        1180,
        {
            "neck1": x((19, 0.07), (34, -0.14), (49, 0.12)),
            "tail1": y((12, -0.13), (32, 0.26), (51, -0.14)),
            "earR": x((28, -0.28), (54, 0.14)),
        },
    )
if not cat:
    exec(Path(__file__).with_name("marsh_keys.py").read_text())
payload = {
    "pads": json.load(open(base + ".pads")),
    "names": names,
    "count": len(pos),
    "patch": base64.b64encode(patch).decode(),
    "clips": clips,
}
if cat:
    exec(Path(__file__).with_name("retreat.py").read_text())
    payload["retreat"] = retreat
if not cat:
    payload["shore"] = shore
    exec(Path(__file__).with_name("shallows.py").read_text())
    payload["shallow"] = shallow
Path(output).write_text(
    "// Blender 4.3，dev/lab/boss_motion/bake.py 匯出。\nexport default "
    + json.dumps(payload, separators=(",", ":"))
    + "\n"
)
print(sp, len(patch) // 14, "vertices", len(clips), "clips")
