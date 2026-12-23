"""逐幀量真實蒙皮。輸入同一場重播的前綴，例如 python3 measure.py P V J。"""

from geometry import Motion, R
import json, numpy as np, sys
import itertools
import csv

# 格號與影片一致。沒有連續接地的樣本留空，不能算成滑移零。
writer = csv.writer(sys.stdout, lineterminator="\n")
writer.writerow(
    "組別 物種 格 片段 左前高mm 右前高mm 左後高mm 右後高mm 連續接地樣本 最大滑移mm 最大角速度度每秒 角速度突變度每秒 重心高mm 重心高差mm 邊長比P99 邊長比峰值 命中".split()
)

for prefix in sys.argv[1:]:
    for sp in ("deer", "ibex"):
        base = prefix + sp
        b = Motion(base)
        s = json.load(open(base + ".slip"))
        q = b.rotation()
        dq = (
            R.from_quat(q[1:].reshape(-1, 4)) * R.from_quat(q[:-1].reshape(-1, 4)).inv()
        )
        dv = np.rad2deg(dq.as_rotvec()).reshape(len(q) - 1, -1, 3)
        vel = np.r_[0, np.linalg.norm(dv, axis=-1).max(1)]
        jump = np.r_[0, 0, np.linalg.norm(np.diff(dv, axis=0), axis=-1).max(1)]
        e = np.unique(
            np.sort(
                np.concatenate([b.tri[:, [i, (i + 1) % 3]] for i in range(3)]), axis=1
            ),
            axis=0,
        )
        u, v = e.T
        rest = np.linalg.norm(b.pos[u] - b.pos[v], axis=1) * b.scale[0]
        mask = rest > 0.005
        u, v, rest = u[mask], v[mask], rest[mask]
        height = []
        ratio = []
        for i in range(len(s)):
            pts = b.points(i)
            height.append(pts[:, 1].mean() - b.origin[i, 1])
            strain = np.linalg.norm(pts[u] - pts[v], axis=1) / rest
            ratio.append([np.percentile(strain, 99), strain.max()])
        move = np.r_[0, np.abs(np.diff(height)) * 1000]
        logic = json.load(open(base + ".logic"))
        for i, (label, displacements, feet) in enumerate(s):
            hit = int(i > 0 and logic[i][8] != logic[i - 1][8])
            writer.writerow(
                [
                    prefix,
                    sp,
                    i,
                    label,
                    *np.round(np.array(feet) * 1000, 2),
                    len(displacements),
                    round(max(displacements), 3) if displacements else "",
                    *np.round(
                        [
                            vel[i] * 60,
                            jump[i] * 60,
                            height[i] * 1000,
                            move[i],
                            *ratio[i],
                        ],
                        3,
                    ),
                    hit,
                ]
            )
        for key in b.raw["moves"]:
            use = np.array(
                [
                    label in [key + "_" + n for n in ["wind", "strike", "recover"]]
                    for label in b.labels
                ]
            )
            slide = np.array([x for i in np.where(use)[0] for x in s[i][1]])
            flight = [min(s[i][2]) > 0.025 for i in np.where(use)[0]]

            air = max([len(list(g)) for f, g in itertools.groupby(flight) if f] + [0])
            print(
                prefix,
                key,
                len(slide),
                *np.round(
                    [
                        np.percentile(slide, 95),
                        slide.max(),
                        vel[use].max(),
                        jump[use].max(),
                        move[use].max(),
                        *np.array(ratio)[use].max(0),
                    ],
                    2,
                ),
                air,
                file=sys.stderr,
                flush=True,
            )
