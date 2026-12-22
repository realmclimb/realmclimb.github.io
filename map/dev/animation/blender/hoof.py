"""Blender 4.3 無視窗。從 capture 產物還原每隻的實際逆綁定矩陣與蒙皮。
用遊戲 Y 上、Z 前。編輯骨沿 Y 軸，所有骨的綁定旋轉為單位矩陣。
烘焙肌群的相對關鍵姿勢，保留遊戲的移動、每招原有相位與判定。
"""

import bpy, numpy as np, json, sys, math
from mathutils import Matrix, Vector, Quaternion


args = sys.argv[sys.argv.index("--") + 1 :]
base, output = args[:2]
j = json.load(open(base + ".mesh"))
names = j["names"]
deer = "rearLegL_01" not in names
sp = "deer" if deer else "ibex"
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


# 由近景的預備姿勢解算，不以模型原點代替腳底。以固定骨長的三節鏈分攤屈曲。
source(68)
axes = Matrix.Diagonal((-1, 1, -1, 1))
ref = axes @ Matrix(W[68, 0])
ref.translation -= axes.to_3x3() @ Vector(json.load(open(base + ".jsn"))[68][1:4])
size = ref.to_scale().y
arm = ref @ Matrix.Translation(-Vector(bind[0, :3, 3]))


def point(b):
    return arm @ b.head


def orient(b):
    return arm.to_quaternion() @ b.matrix.to_quaternion()


centre = ref.translation.copy()
chain = []
for front in (True, False):
    for side in "LR":
        e = pb[("frontHorselink" if front else "rearFoot") + side]
        group = [e]
        while group[0].parent.name not in (
            "hips",
            "chest",
            "clavicleL" if not deer else "",
            "clavicleR" if not deer else "",
        ):
            group.insert(0, group[0].parent)
        d = [point(b) - point(a) for a, b in zip(group, group[1:])]
        # 前膝向前，後腿由膝蓋與跗關節分擔。岩羊比鹿多一段肩臂。
        angles = (
            ([0.48, -0.53] if deer else [-0.29, 0.62, -0.45])
            if front
            else [1.01, -0.82, 0.18]
        )
        assert len(d) == len(angles)
        group_ids = [
            i
            for i, n in enumerate(names)
            if n.startswith(
                ("front" if front else "rear") + ("Horselink" if front else "Foot")
            )
            and n.endswith(side)
        ]
        if not front:
            group_ids += [names.index("rearHorselink" + side)]
        group_ids += [names.index(("frontToe" if front else "rearToe") + side)]
        mask = np.isin(w.argmax(1), group_ids)
        pads = (verts()[mask] - bind[0, :3, 3]) @ np.array(ref)[:3, :3].T + np.array(
            centre
        )
        low = min(pads[:, 1])
        offsets = [v.copy() for v in d]
        chain.append(
            (
                group,
                offsets,
                [orient(b) for b in group],
                angles,
                point(e).y - low,
                point(group[0]),
                mask,
                point(e).x,
            )
        )
# 以 Blender 動畫曲線畫換蹄、伏身、抬胸。衝刺橫軸是實際路程。
action = bpy.data.actions.new("落蹄軌跡")


def curve(xs):
    fc = action.fcurves.new(data_path="location", index=len(action.fcurves))
    for f, val in xs:
        fc.keyframe_points.insert(f, val, options={"FAST"})
    for k in fc.keyframe_points:
        k.interpolation = "BEZIER"
        k.handle_left_type = k.handle_right_type = "AUTO_CLAMPED"
    fc.update()
    return fc.evaluate


L = 5.78 if deer else 5.55
contacts = [0.143 / L, -0.143 / L, 0.5 + 0.35 / L, 0.5 - 0.35 / L]
dz = curve(
    [
        (0.34, -0.34),
        (0.65, -0.429),
        (1.18, -0.405),
        (L * 0.5, -0.08),
        (L - 1.27, 0.398),
        (L - 0.66, 0.424),
        (L - 0.34, 0.34),
    ]
)
dy = curve(
    [
        (0.30, 0),
        (0.53, 0.067),
        (1, 0.09),
        (L * 0.51, 0.14),
        (L - 1.11, 0.116),
        (L - 0.55, 0.071),
        (L - 0.30, 0),
    ]
)
pi = math.pi
kneel = curve([(0, 0), (0.29, -0.032), (0.58, -0.01), (0.85, -0.078), (1, -0.052)])
kick = curve(
    [
        (0, 0),
        (0.27, -0.065),
        (0.43, -0.11),
        (0.55, 0.038),
        (0.64, 0.068),
        (0.84, -0.038),
        (1, 0),
    ]
)
hit = curve(
    [
        (0, 0),
        (0.24, 0.02),
        (0.39, -0.07),
        (0.49, -0.099),
        (0.58, -0.047),
        (0.7, -0.078),
        (0.86, -0.014),
        (1, 0),
    ]
)


def ease(t):
    a = max(0, min(1, t))
    return a * a * (3 - 2 * a)


def pulse(t, a, b, c):
    return ease((t - a) / (b - a)) * ease((c - t) / (c - b))


def pose(key, t):
    y = z = pitch = flex = 0
    feet = []
    if key == "run":
        y = -0.035 - 0.008 * math.cos(4 * pi * t)
        pitch = 0.026 + 0.049 * math.cos(2 * pi * t)
        flex = 0.041 * math.sin(4 * pi * t + 0.8)
    if key == "load":
        y = kneel(t)
        z = -0.048 * pulse(t, 0.13, 0.78, 1)
        pitch = 0.052 * ease(t)
        flex = -0.06 * pulse(t, 0, 0.76, 1)
    if key == "brake":
        y = -0.09 * pulse(t, -0.28, 0.19, 0.64) + 0.012 * pulse(t, 0.52, 0.72, 1)
        z = 0.09 * pulse(t, -0.08, 0.22, 0.88)
        pitch = 0.11 * pulse(t, -0.28, 0.18, 0.54) - 0.065 * pulse(t, 0.33, 0.62, 1)
        flex = 0.09 * pulse(t, -0.1, 0.25, 0.63)
    if key == "kick":
        f = pulse(t, 0.39, 0.588, 0.79)
        y = kick(t)
        pitch = 0.38 * f
        z = -0.074 * f - 0.043 * pulse(t, 0.12, 0.38, 0.5)
        flex = 0.095 * f
    if key == "butt":
        y = hit(t)
        z = -0.103 * pulse(t, 0.14, 0.37, 0.54) + 0.245 * pulse(t, 0.371, 0.58, 0.91)
        pitch = 0.16 * pulse(t, 0.31, 0.51, 0.73) - 0.059 * pulse(t, 0.56, 0.72, 1)
        flex = 0.09 * pulse(t, 0.26, 0.48, 0.58)
    for i, (group, d, q0, angs, h, start, mask, x) in enumerate(chain):
        side = -1 if i % 2 == 0 else 1
        front = i < 2
        a = b = roll = 0
        bias = side * 0.049
        if key == "run":
            s = ((t - contacts[i]) * L) % L
            bias = 0
            if s <= 0.34 or s >= L - 0.34:
                a = -s if s <= 0.34 else L - s
            else:
                a = dz(s)
                b = dy(s)
                roll = (0.17 if front else 0.16) * pulse(s, 0.36, L * 0.34, L - 0.66)
        if key == "load":
            b = (
                0.112 * pulse(t, 0.12, 0.36, 0.59)
                if i == 1
                else 0.054 * pulse(t, 0.36, 0.51, 0.68)
                if i == 2
                else 0
            )
            if i == 1:
                a = 0.085 * pulse(t, 0.12, 0.36, 0.59)
        if key == "kick" and not front:
            u = t + 0.009 * side
            a = -0.714 * pulse(u, 0.441, 0.59, 0.796) + 0.061 * pulse(
                u, 0.302, 0.436, 0.51
            )
            b = 0.57 * pulse(u, 0.393, 0.593, 0.83)
            roll = 0.84 * pulse(u, 0.415, 0.593, 0.817)
        if key == "butt" and front:
            u = t + side * 0.027
            a = 0.30 * pulse(u, 0.385, 0.57, 0.94)
            b = 0.143 * pulse(u, 0.365, 0.477, 0.59) + 0.071 * pulse(
                u, 0.675, 0.82, 0.962
            )
        feet.append((a + bias, b, roll))
    if key != "run":
        y += 0.044 if deer else 0.014
        if key == "load":
            y -= 0.034 * ease((t - 0.72) / 0.28)
    return y, z, pitch, flex, feet


def rx(a):
    return Quaternion((1, 0, 0), a)


def solve(group, d, q0, angs, G, roll):
    # 把原骨長投到骨盆朝向的矢狀面，再整組對準足底目標，保持蹄底朝向。
    start = point(group[0])
    delta = G - start
    lengths = [v.length for v in d]

    def shape(k):
        vec = [
            Vector((0, -l * math.cos(k * a), l * math.sin(k * a)))
            for l, a in zip(lengths, angs)
        ]
        return vec, sum(vec, Vector())

    lo, hi = 0.23, 2.25
    for _ in range(14):
        k = (lo + hi) * 0.5
        if shape(k)[1].length > delta.length:
            lo = k
        else:
            hi = k
    V, U = shape((lo + hi) * 0.5)
    align = U.rotation_difference(delta)
    rot = orient(group[0].parent)
    for joint, basevec, v, q in zip(group, d, V, q0):
        new = basevec.rotation_difference(align @ v) @ q
        joint.rotation_quaternion = rot.inverted() @ new
        rot = new
    group[-1].rotation_quaternion = rot.inverted() @ rx(roll) @ q0[-1]
    return (delta - U.length * delta.normalized()).length


trunk = ["spine_03" if deer else "spine2", "chest"]
trunkQ = [pb[n].rotation_quaternion.copy() for n in trunk]
bones = [
    b
    for b in pb
    if b.name not in ["root"]
    and not b.name.startswith(("neck", "ear", "head", "jaw", "tail"))
]


def q4(q):
    return [q.x, q.y, q.z, q.w]


out = {"contacts": contacts, "length": L, "bones": [b.name for b in bones], "pads": []}
for i, (group, d, q0, angs, h, start, mask, x) in enumerate(chain):
    ps = (verts() - bind[0, :3, 3]) @ np.array(ref)[:3, :3].T + np.array(centre)
    # 在蹄子前翻、後捲時也要測到蹄緣。保留各方向的最外點，不在每幀掃全模型。
    dirs = np.array(
        [
            (x, math.cos(a), math.sin(a))
            for a in np.linspace(-2.4, 2.4, 51)
            for x in [-0.5, 0, 0.5]
        ]
    )
    ids = np.flatnonzero(mask)[np.unique(np.argmin(ps[mask] @ dirs.T, axis=0))]
    out["pads"].append([group[0].name, group[-1].name, ids.tolist()])
for key, N in [
    ("load", 28),
    ("run", 96),
    ("brake", 30),
    ("kick", 44) if deer else ("butt", 44),
]:
    samples = []
    worst = 0
    for frame in range(N + 1):
        y, z, pitch, flex, goals = pose(key, frame / N)
        # 施力自後軀傳到胸口。頸頭沿用遊戲的命中上挑。
        root = centre + Vector((0, y, z))
        arm = (
            Matrix.Translation(root)
            @ rx(pitch).to_matrix().to_4x4()
            @ Matrix.Translation(-centre)
            @ ref
            @ Matrix.Translation(-Vector(bind[0, :3, 3]))
        )
        for n, r in zip(trunk, trunkQ):
            parent = orient(pb[n].parent).inverted()
            pb[n].rotation_quaternion = parent @ rx(flex * 0.5) @ parent.inverted() @ r
        bpy.context.view_layer.update()
        for i, (group, d, q0, angs, h, start, mask, x) in enumerate(chain):
            a, b, roll = goals[i]
            dest = Vector(
                (x, h + b + 0.004, start.z + a + (0.018 if i < 2 else -0.022))
            )
            err = solve(group, d, q0, angs, dest, roll)
            if b < 0.01:
                worst = max(worst, err)
        bpy.context.view_layer.update()
        p = (verts() - bind[0, :3, 3]) @ np.array(arm)[:3, :3].T + np.array(root)
        lows = [p[c[6], 1].min() for c in chain]
        row = [*root, *q4(arm.to_quaternion())]
        for bone in bones:
            row.extend(q4(bone.rotation_quaternion))
        row.extend(map(float, lows))
        samples.append([round(v, 5) for v in row])
    print(
        key,
        "接地時超出骨長",
        round(worst, 4),
        "蹄高範圍",
        np.round(
            [np.min(np.array(samples)[:, -4:]), np.max(np.array(samples)[:, -4:])], 3
        ),
    )
    if key == "run":
        # 封閉循環，前後對稱取樣。避免膝蓋從接近伸直直接切至最大屈曲。
        arr = np.array(samples)
        for i in range(N + 1):
            for k in range(7, len(arr[i]) - 4, 4):
                q = arr[(np.arange(-8, 9) + i) % N, k : k + 4]
                sign = np.where(q @ q[8] < 0, -1, 1)
                v = (np.exp(-0.5 * (np.arange(-8, 9) / 2.4) ** 2) * sign) @ q
                # 承重的 68 cm 保留精確的反向直線速度，兩側平順接到回擺弧線。
                name = bones[(k - 7) // 4].name
                idx = next(
                    (j for j, c in enumerate(chain) if name in [b.name for b in c[0]]),
                    None,
                )
                if idx is None:
                    continue
                phase = ((i / N - contacts[idx]) * L + L / 2) % L - L / 2
                blend = ease((abs(phase) - 0.30) / 0.34)
                v = arr[i, k : k + 4] * (1 - blend) + blend * v / np.linalg.norm(v)
                samples[i][k : k + 4] = np.round(v / np.linalg.norm(v), 5).tolist()
    out[key] = samples
json.dump(out, open(output, "w"), separators=(",", ":"))
