"""由 bake.py 在實際沼背獸的 Blender 場景內執行。60 鍵表示一整招。"""

action(
    "intro",
    32,
    {
        "neck1": x((7, 0.13), (20, -0.23), (34, -0.12), (48, 0.1)),
        "head": y((10, 0.12), (25, -0.21), (47, 0.08)),
        "tail1": y((16, 0.29), (32, -0.23), (52, 0.1)),
        "tail3": y((19, 0.17), (37, -0.14), (54, 0.07)),
    },
)
action(
    "alert",
    145,
    {
        "neck1": y((12, -0.19), (23, -0.14), (37, 0.20), (52, 0.04)),
        "head": [
            (11, (0.06, -0.12, -0.05)),
            (20, (-0.05, 0.02, 0.03)),
            (41, (-0.12, 0.1, 0.06)),
            (54, (0.025, 0.02, 0)),
        ],
        "tail2": y((13, 0.11), (29, -0.15), (52, 0.10)),
    },
)
action(
    "stride",
    399,
    {
        "neck1": x((13, 0.071), (26, -0.06), (44, 0.06), (56, -0.018)),
        "head": z((15, -0.04), (45, 0.04)),
        "tail1": y((11, 0.17), (39, -0.17)),
        "tail3": y((19, 0.12), (48, -0.12)),
    },
)
action(
    "pivot",
    522,
    {
        "neck1": y((27, -0.24), (57, -0.21)),
        "head": z((26, 0.07), (56, 0.08)),
        "tail1": y((24, 0.26), (54, 0.28)),
        "tail3": y((35, 0.14), (54, 0.2)),
    },
)
action(
    "brake",
    454,
    {
        "neck1": x((15, 0.14), (33, -0.13), (48, 0.025)),
        "tail2": x((22, 0.16), (43, -0.04)),
    },
)
# 前肩預壓，鼻端在撞擊後反彈，尾梢滯後。
action(
    "boar_charge",
    670,
    {
        "neck1": x(
            (8, -0.09),
            (15, 0.085),
            (20, 0.16),
            (26, -0.11),
            (31, 0.07),
            (37, -0.22),
            (50, 0.025),
        ),
        "head": x((14, 0.065), (22, -0.105), (30, 0.105), (40, -0.045)),
        "clavicleL": x((12, 0.095), (19, -0.125), (24, 0.12), (30, -0.08), (43, 0.04)),
        "clavicleR": x((15, 0.135), (21, -0.09), (26, 0.11), (34, -0.1)),
        "tail1": x((14, 0.12), (24, 0.19), (36, -0.03), (46, 0.10)),
        "tail3": y((14, 0.13), (25, -0.15), (32, 0.14), (46, -0.08)),
    },
)
# 甩尾第 27 鍵經過正後方。尾根先送，尖端拖後約兩鍵，收回時減速。
swing = {
    "neck1": y((17, 0.23), (27, -0.03), (33, -0.28), (46, 0.10)),
    "head": z((18, 0.075), (32, -0.085), (48, 0.02)),
}
for i, amp in enumerate([0.41, 0.26, 0.21, 0.14, 0.09, 0.05]):
    a = i * 0.72
    swing["tail" + str(i + 1)] = y(
        (9 + a, -amp * 0.32),
        (18 + a, -amp),
        (25.4 + a, 0),
        (32 + a, amp),
        (47 + a, -0.24 * amp),
        (55, 0.028),
    )
action("boar_spin", 833, swing)
kick = {
    "neck1": x((15, -0.039), (25, -0.065), (36, -0.03), (49, -0.012)),
    "tail1": x((16, 0.12), (26, 0.07), (38, -0.032), (48, 0.07)),
}
for sign, side in [(-1, "L"), (1, "R")]:
    # 前肘屈曲接住體重，回收時推直，避免鼻端接地撐起整個模型。
    kick["frontUpr" + side] = x(
        (16, 0), (23, 0.026), (27, 0.050), (30, 0.044), (34, -0.019), (42, 0)
    )
    kick["frontLwr" + side] = x(
        (16, 0), (23, -0.041), (27, -0.077), (30, -0.071), (34, 0.027), (42, 0)
    )
    kick["rearUpr" + side] = x(
        (12, 0.04),
        (20, -0.14),
        (26 + sign, 0.125),
        (31, 0.073),
        (39, -0.07),
        (49, 0.03),
    )
    kick["rearLwr" + side] = x(
        (17, -0.105), (26 + sign, 0.079), (35, 0.04), (46, -0.04)
    )
    kick["rearFoot" + side] = x((16, 0.05), (28, -0.185), (44, 0.09))
action("boar_kick", 934, kick)
action(
    "hit",
    1006,
    {"neck1": x((22, -0.23), (42, 0.084)), "head": z((26, -0.1), (48, 0.03))},
)
action(
    "stagger",
    1052,
    {
        "neck1": [
            (14, (-0.24, -0.14, -0.13)),
            (32, (0.16, 0.23, 0.06)),
            (48, (-0.09, 0.04, 0.03)),
        ],
        "tail1": y((19, 0.29), (42, -0.22)),
        "tail4": y((26, 0.12), (46, -0.14)),
    },
)
action(
    "fall",
    1167,
    {
        "head": x((12, 0.09), (33, -0.13), (45, 0.07)),
        "tail1": y((16, 0.19), (31, -0.28), (49, 0.07)),
        "tail3": x((22, 0.17), (38, -0.12), (52, 0.04)),
    },
)


# 以原膝彎曲面當極點，兩節 IK 到踝，再反向旋回踝關節維持掌面。輸入為公尺。
def plant(chain, frame, offsets):
    rig.animation_data_clear()
    source(frame)
    upper, lower, end = [pb[n] for n in chain]
    a, b, c = [p.head.copy() for p in (upper, lower, end)]
    ref = [p.matrix.to_quaternion() for p in (upper, lower, end)]
    u, v = b - a, c - b
    world = Matrix(W[frame, 0]).to_3x3().inverted()
    keys = {n: [] for n in chain}
    for t, offset in offsets:
        reach = c - a + world @ Vector(offset)
        axis = reach.normalized()
        radius = min(reach.length, (u.length + v.length) * 0.994)
        radius = max(radius, abs(u.length - v.length) + 0.002)
        pole = (u - axis * u.dot(axis)).normalized()
        d = (u.length_squared - v.length_squared + radius**2) / (2 * radius)
        elbow = axis * d + pole * max(0, u.length_squared - d * d) ** 0.5
        p = u.rotation_difference(elbow)
        q = v.rotation_difference(axis * radius - elbow)
        for bone, rest, delta in zip(chain, ref, (p, p.inverted() @ q, q.inverted())):
            y = (rest.inverted() @ delta @ rest).to_euler("XYZ")
            keys[bone].append((t, tuple(y)))
    return keys


tuck = {}
for leg in ("front", "rear"):
    for side in ("L", "R"):
        chain = [leg + n + side for n in ("Upr", "Lwr", "Horselink")]
        dz = -0.083 if leg == "front" else 0.064
        tuck.update(
            plant(
                chain,
                675,
                [
                    (16, (0, 0.072, dz * 0.45)),
                    (30, (0, 0.117, dz)),
                    (44, (0, 0.093, dz * 0.6)),
                ],
            )
        )
action("tuck", 675, tuck)

# 上岸有獨立的演出骨架。保留原片首末姿勢與地形貼合。
W = (
    np.fromfile(str(Path(base).with_name("B0.bin")), "f")
    .reshape(-1, len(names), 4, 4)
    .transpose(0, 1, 3, 2)
)
bank_curves = {
    "neck1": x((12, -0.15), (23, -0.195), (35, 0.14), (42, 0.04), (54, -0.09)),
    "head": y((12, 0.1), (28, -0.085), (48, 0.05)),
    "tail1": y((16, 0.17), (31, -0.18), (50, 0.11)),
    "tail3": y((20, 0.18), (35, -0.2), (52, 0.08)),
}
# 先左掌抓坡，再由右掌接力。負偏移為身體前移時，著地的掌在局部空間後收。
for side, phase in [("L", 0), ("R", 4.5)]:
    chain = ["front" + n + side for n in ("Upr", "Lwr", "Horselink")]
    bank_curves.update(
        plant(
            chain,
            214,
            [
                (22, (0, 0, 0)),
                (28 + phase, (0.033, 0.062, 0)),
                (34 + phase, (-0.05, 0.026, 0)),
                (37 + phase, (0.018, 0.072, 0)),
                (40 + phase, (0.076, 0.055, 0)),
                (44 + phase, (-0.081, -0.052, 0)),
                (47 + phase, (0.015, 0.097, 0)),
                (50 + phase, (0.078, 0.048, 0)),
                (54 + phase, (-0.026, -0.013, 0)),
            ],
        )
    )
action("emerge", 214, bank_curves)
exec(Path(__file__).with_name("shore.py").read_text())
