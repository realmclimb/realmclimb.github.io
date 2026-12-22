"""低水位先跨兩步，取同版未補步前已適配坡度的骨架與實際掌墊。"""

W = (
    np.fromfile(str(Path(base).with_name("B8.bin")), "f")
    .reshape(-1, len(names), 4, 4)
    .transpose(0, 1, 3, 2)
)
# (幀，相對掌心沿坡方向位移，離坡高度修正)，公分。
contacts = [
    [
        (64, 0, 0),
        (71, 0, 0),
        (77, 0, 2),
        (82, 5, -2),
        (84, 5, -3),
        (86, 0, -3),
        (87, -4, -2),
        (88, -8, 0),
        (89, -11, 7),
        (92, -5, 10),
        (94, 6, 9),
        (96, 10, 6),
        (98, 6, 0),
        (100, 0, -1),
        (102, -1, -1),
        (105, -5, 1),
        (108, -4, 6),
        (112, 2, 4),
        (115, 3, 0),
        (120, 0, 0),
    ],
    [
        (66, 0, 0),
        (77, -5, 2),
        (85, 5, 1),
        (87, 9, -8),
        (89, 7, -10),
        (91, 0, -6),
        (94, -8, -5),
        (96, -10, 0),
        (98, -4, 2),
        (100, 3, 3),
        (104, 10, -1),
        (107, 3, -1),
        (111, -1, -1),
        (116, -1, 0),
        (120, 0, 0),
    ],
    [
        (70, 0, 0),
        (82, 3, 4),
        (90, -4, 0),
        (96, 4, -4),
        (100, -4, -3),
        (106, 2, 4),
        (111, 7, 0),
        (115, 3, -1),
        (120, 0, 0),
    ],
    [
        (68, 0, 0),
        (80, -3, 7),
        (84, -4, 9),
        (88, -6, 7),
        (91, 1, 9),
        (93, 6, 6),
        (95, 1, 1),
        (97, -7, 3),
        (99, -8, 6),
        (103, 4, 4),
        (105, 3, 2),
        (107, 0, 0),
        (110, -4, 0),
        (115, 3, 1),
        (120, 0, 0),
    ],
]
shallow = {}
for leg, keys in enumerate(contacts):
    side = "LR"[leg % 2]
    prefix = "front" if leg < 2 else "rear"
    ns = [prefix + n + side for n in ("Upr", "Lwr", "Horselink")]
    if leg >= 2:
        ns.append(prefix + "Foot" + side)
    for n in ns:
        shallow[n] = []
    for frame, dx, dy in keys:
        source(frame)
        transform = W[frame, 0, :3, :3]
        surf = (verts()[paws[leg]] - bind[0, :3, 3]) @ transform.T + W[frame, 0, :3, 3]
        pivot = surf[np.argsort(surf[:, 1] - ground(surf))[:8]].mean(0)
        rise = float(
            ground(pivot[None] + [dx * 0.01, 0, 0])[0] - ground(pivot[None])[0]
        )
        point = np.linalg.solve(transform, pivot - W[frame, 0, :3, 3]) + bind[0, :3, 3]
        goal = point + np.linalg.solve(transform, [dx * 0.01, dy * 0.01 + rise, 0])
        ref = [pb[n].rotation_quaternion.copy() for n in ns]
        local = pb[ns[-1]].matrix.inverted() @ Vector(point)
        # 以掌心接觸點求局部關節角度，保留骨長和腳尖的方向。
        theta = np.zeros(len(ns))
        for k in range(7):
            foot = pb[ns[-1]].matrix @ local
            jac = np.array(
                [
                    (pb[n].matrix.to_quaternion() @ Vector((1, 0, 0))).cross(
                        foot - pb[n].head
                    )
                    for n in ns
                ]
            ).T
            reg = np.eye(len(ns)) * 0.006 + 0.012
            theta = np.clip(
                theta
                + np.linalg.solve(
                    jac.T @ jac + reg, jac.T @ (goal - np.array(foot)) - reg @ theta
                ),
                -0.21,
                0.21,
            )
            for n, r, v in zip(ns, ref, theta):
                pb[n].rotation_quaternion = r @ Quaternion((1, 0, 0), v)
            bpy.context.view_layer.update()
        for n, v in zip(ns, theta):
            shallow[n].append((frame, v))
for n, keys in shallow.items():
    fc = bpy.data.actions.new("步" + n).fcurves.new(data_path="angle")
    for f, v in keys:
        fc.keyframe_points.insert(f, v)
    for k in fc.keyframe_points:
        k.handle_left_type = k.handle_right_type = "AUTO_CLAMPED"
    s = np.array([fc.evaluate(i) for i in range(121)])
    shallow[n] = (
        np.convolve(s, [1 / 16, 4 / 16, 6 / 16, 4 / 16, 1 / 16], "same")
        .round(6)
        .tolist()
    )
    shallow[n][-1] = 0

# 低潮先用尾根卸力，換掌時前肘有一小段屈伸吸震，角度單位為弧度。
ease = {
    "tail1": [
        (65, 0),
        (70, -0.026),
        (71, -0.032),
        (72, -0.020),
        (73, -0.008),
        (75, 0),
        (81, 0.007),
        (83, -0.004),
        (86, 0),
    ],
    "frontLwrL": [
        (79, 0),
        (83, 0.016),
        (84, 0.011),
        (86, -0.009),
        (87, -0.013),
        (88, 0.008),
        (90, 0.006),
        (93, 0),
        (96, 0.008),
        (98, -0.018),
        (100, -0.024),
        (103, -0.016),
        (105, 0.003),
        (107, 0),
    ],
    "frontLwrR": [
        (84, 0),
        (87, -0.002),
        (89, 0.010),
        (91, -0.006),
        (93, -0.008),
        (95, 0.024),
        (96, 0.025),
        (99, 0),
        (104, 0.008),
        (106, 0.018),
        (108, -0.004),
        (111, 0),
    ],
}
for n, keys in ease.items():
    fc = bpy.data.actions.new("承重" + n).fcurves.new(data_path="angle")
    for f, v in keys:
        fc.keyframe_points.insert(f, v)
    for k in fc.keyframe_points:
        k.handle_left_type = k.handle_right_type = "AUTO_CLAMPED"
    shallow[n] = [
        round(v + fc.evaluate(i), 6) for i, v in enumerate(shallow.get(n, [0] * 121))
    ]

# 逐格量到的沿坡剩餘前移，用接觸段兩端各分擔一半，離坡後解除。
# 以 mm 指定，沿真實三角坡面求解，不影響潮位混接或收尾四足。
rolls = [
    [
        (79, 0),
        (83, 22),
        (84, 13),
        (85, 3),
        (88, -14),
        (91, 0),
        (95, 30),
        (96, 21),
        (97, 5),
        (98, -3),
        (101, -8),
        (106, -29),
        (111, 0),
    ],
    [
        (83, 0),
        (87, 33),
        (88, 29),
        (89, 15),
        (90, 13),
        (93, -4),
        (94, -8),
        (95, -15),
        (96, -22),
        (100, 0),
        (105, 37),
        (106, 19),
        (108, 3),
        (111, -6),
        (117, 0),
    ],
    [(107, 0), (111, 10), (113, 0)],
    [
        (88, 0),
        (91, 11),
        (92, 6),
        (93, -10),
        (94, -16),
        (96, -9),
        (101, 0),
        (103, 8),
        (104, 5),
        (107, -5),
        (110, 0),
        (112, 12),
        (113, 17),
        (114, 8),
        (115, 6),
        (118, -3),
        (120, 0),
    ],
]

for leg, points in enumerate(rolls):
    ns = [
        ("front" if leg < 2 else "rear") + n + "LR"[leg % 2]
        for n in ("Upr", "Lwr", "Horselink")
    ]
    if leg >= 2:
        ns.append("rearFoot" + "LR"[leg % 2])
    corrections = np.zeros((121, len(ns)))
    for frame, mm in points:
        if not mm:
            continue
        source(frame)
        for n, a in shallow.items():
            pb[n].rotation_quaternion @= Quaternion((1, 0, 0), a[frame])
        bpy.context.view_layer.update()
        mat = W[frame, 0, :3, :3]
        mesh = verts()[paws[leg]]
        world = (mesh - bind[0, :3, 3]) @ mat.T + W[frame, 0, :3, 3]
        i = np.argsort(world[:, 1] - ground(world))[:6]
        p = mesh[i].mean(0)
        v = world[i].mean(0)
        jac = (
            mat
            @ np.array(
                [
                    (pb[n].matrix.to_quaternion() @ Vector((1, 0, 0))).cross(
                        Vector(p) - pb[n].head
                    )
                    for n in ns
                ]
            ).T
        )
        rise = (ground(v[None] + [mm * 0.001, 0, 0]) - ground(v[None]))[0]
        corrections[frame] = np.clip(
            np.linalg.solve(
                jac.T @ jac + 0.007 * np.eye(len(ns)) + 0.007,
                jac.T @ [mm * 0.001, rise, 0],
            ),
            -0.11,
            0.11,
        )
    for k, n in enumerate(ns):
        fc = bpy.data.actions.new("落點" + n).fcurves.new(data_path="angle")
        for f, _ in points:
            fc.keyframe_points.insert(f, corrections[f, k])
        for key in fc.keyframe_points:
            key.handle_left_type = key.handle_right_type = "AUTO_CLAMPED"
        shallow[n] = [round(v + fc.evaluate(f), 6) for f, v in enumerate(shallow[n])]

# 在 60 Hz 旋轉曲線上限制局部加速度，不推遲接觸相位。端點延伸為零。
for name, values in shallow.items():
    vals = np.array(values)
    for _ in range(3):
        vals = np.convolve(vals, [1, 4, 6, 4, 1], "same") / 16
    vals[-1] = 0
    shallow[name] = vals.round(6).tolist()
