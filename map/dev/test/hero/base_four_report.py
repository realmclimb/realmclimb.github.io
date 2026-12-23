"""60 Hz A/B，逐格保留同接地點、最低點、骨角與實際掌面，第三版到本版。"""

from pathlib import Path
import numpy as np
import csv, gzip, sys
from base_measure import read, analyze

dest = Path(sys.argv[1])
prefix = sys.argv[2] if len(sys.argv) > 2 else "four"


def mm(x):
    return round(float(x), 3)


def verts(m, a, prefix):
    si = np.reshape(m["si"], (-1, 4))
    sw = np.reshape(m["sw"], (-1, 4))
    sw /= sw.sum(1, keepdims=True)
    ix = np.array(
        [m["names"][i].startswith(prefix) for i in si[np.arange(len(si)), sw.argmax(1)]]
    )
    weights = sw[ix]
    inv = np.reshape(m["inv"], (-1, 4, 4)).transpose(0, 2, 1)
    pt = np.c_[np.reshape(m["xyz"], (-1, 3))[ix], np.ones(ix.sum())]
    bind = (inv[si[ix]] @ pt[:, None, :, None]) * weights[..., None, None]
    for i in range(0, len(a), 48):
        yield (a[i : i + 48, si[ix]] @ bind).sum(2)[:, :, :3, 0]


def footprints(m, a, k, ref):
    result = []
    for side in ("Left", "Right"):
        pos = np.concatenate(list(verts(m, a, (side + "Foot", side + "Toe"))))
        y = (
            pos[:, :, 1] - np.array([0 if b[1] == "jump" else b[4] for b in k])[:, None]
        ) * 1000
        low = y.min(1)
        meet = (y[1:] <= 20) & (y[:-1] <= 20)

        def at(mask):
            n = mask.sum(1)
            drift = (mask[:, :, None] * np.diff(pos, axis=0)).sum(1)
            return np.r_[
                -1,
                np.where(
                    n >= 4,
                    np.linalg.norm(drift[:, [0, 2]], axis=1) * 1000 / np.maximum(1, n),
                    -1,
                ),
            ]

        if side not in ref:
            ref[side] = meet
        result.append(np.stack([low, at(meet), at(ref[side])], axis=1))
    return np.stack(result, axis=1)


def rope(pre, version, sex, w):
    a, m, k = read(pre)
    I = [i for i, b in enumerate(k) if b[1] == "rope"]
    a = a[I].astype(float)
    d, idx, _ = analyze(pre)
    h = 75.01841430664062 - 15.406630401611356
    dur = h / 6 + 0.6
    assert len(a) == int(dur * 60)
    t = np.arange(1, len(a) + 1) / 60
    axis = np.array([1, h + 1, -34])
    length = np.linalg.norm(axis)
    axis /= length
    x = np.cross([0, 1, 0], axis)
    x /= np.linalg.norm(x)
    uv = np.stack([x, np.cross(axis, x)], axis=1)
    angle = np.arange(6) * np.pi / 3
    normals = np.stack([np.cos(angle), np.sin(angle)])
    phase = -t * length * h / (h + 1) / dur / (3 if version else 1.94)
    z = abs((phase[:, None] - [0.25, 0.75] + 0.5) % 1 - 0.5)
    commanded = z <= (0.28 if version else 0.076)
    if not version:
        commanded &= ((t >= 0.46) & (t <= dur - 0.48))[:, None]
    stops = (z <= 0.05) & commanded if version else commanded
    g = []
    for side in ["Left", "Right"]:
        palm = np.concatenate(list(verts(m, a, side + "Hand")))
        palm -= a[:, None, -1, :3, 3]
        palm[:, :, 1] -= (1 - t / dur)[:, None]
        p = (palm @ uv) * 1000
        support = (p @ normals).max(2)
        gap = support - 60 * np.cos(np.pi / 6)
        tan = np.sqrt(np.maximum(0, (p * p).sum(2) - support**2))
        g.append(np.where(tan > 30, np.hypot(gap, tan - 30), gap).min(1))
    g = np.array(g).T
    # 以實際曲指骨四元數和手掌蒙皮交叉檢查，不能只相信動畫的閉指旗標。
    bends = []
    for side in ["Left", "Right"]:
        indices = [
            i
            for i, n in enumerate(m["names"])
            if n.startswith(side + "Hand") and n[-1:] in ("1", "2", "3")
        ]
        rel = np.linalg.inv(a[:, np.array(m["p"])[indices]]) @ a[:, indices]
        j = int(side == "Right")
        ref = rel[np.argmin(np.where(commanded[:, j], z[:, j], 1)), :, :3, :3]
        delta = rel[:, :, :3, :3] @ np.linalg.inv(ref)
        bends.append(
            np.degrees(
                np.arccos(np.clip((np.trace(delta, axis1=2, axis2=3) - 1) * 0.5, -1, 1))
            ).max(1)
        )
    bends = np.array(bends).T
    grip = commanded & (g >= -1) & (g <= 6) & (bends < 0.2)
    pos = (
        a[:, [m["names"].index(s + "Hand") for s in ["Left", "Right"]]]
        @ np.array([0, 0.098, 0, 1])
    )[:, :, :3]
    move = abs(np.diff(pos, axis=0) @ axis) * 1000
    anchor = stops[1:] & stops[:-1]
    both = grip[1:] & grip[:-1]
    for i in range(len(t)):
        w.writerow(
            [
                version,
                sex,
                i,
                *grip[i].astype(int),
                *np.round(g[i], 3),
                *np.round(bends[i], 3),
                *stops[i].astype(int),
                *(["", ""] if not i else np.round(move[i - 1], 3)),
                mm(d[I[i]].max()),
            ]
        )
    print(
        pre,
        "gap",
        (grip.sum(1) == 0).sum(),
        "both",
        (grip.sum(1) == 2).sum(),
        "surface",
        np.round([g[commanded].min(), g[commanded].max()], 3),
        "fixed",
        anchor.sum(),
        mm(move[anchor].max()),
        "brake",
        mm(move[both].max()) if both.any() else "-",
        "joint",
        mm(d[I[1:]].max()),
        "start",
        mm(d[I[0]].max()),
        "exit",
        mm(d[I[-1] + 1].max()),
        flush=True,
    )


with (dest / "descent4.csv").open("w", encoding="utf-8-sig", newline="") as output:
    w = csv.writer(output, lineterminator="\n")
    w.writerow(
        "版本 性別 格 左扣緊 右扣緊 左表面mm 右表面mm 左指偏差度 右指偏差度 左鎖定 右鎖定 左沿繩mm 右沿繩mm 峰角度".split()
    )
    for s in "mf":
        for v, p in enumerate(["dn3", "dn" + prefix]):
            rope(p + s, v, s, w)


def ground(pre, version, sex, track, ref, w, summary):
    a, m, k = read(pre)
    d, idx, h = analyze(pre)
    # 需要比較的每段都額外帶入前一格，跨段首格也必須量。
    active = (
        ["jump", "roll", "down", "sprint", "curve", "pivot"]
        if track == "base"
        else ["left", "right", "walk", "run", "reverse", "jog", "again", "halt"]
    )
    take = np.array([b[1] in active for b in k])
    ids = np.where(take | np.roll(take, -1))[0]
    data = np.zeros((len(k), 2, 3))
    data[ids] = footprints(m, a[ids], [k[i] for i in ids], ref)
    hand = np.load(pre + "-frame.npz")["g"][:, 2]
    blade = np.load(pre + "-blade.npy")
    if not version:
        ref["world"] = a[:, -1, :3, 3].copy()
        ref["keys"] = k
    assert np.allclose(ref["world"], a[:, -1, :3, 3], rtol=0, atol=0.00001)
    assert [b[:3] for b in k] == [b[:3] for b in ref["keys"]]
    for arm in [0, 1]:
        for key in active:
            sel = np.array([i for i, b in enumerate(k) if b[:2] == [arm, key]])
            j, c = np.unravel_index(d[sel].argmax(), d[sel].shape)
            low, slip, fixed = data[sel].transpose(2, 0, 1)

            def stats(v):
                valid = v[v >= 0]
                return (
                    [len(valid), mm(np.median(valid)), mm(valid.max())]
                    if len(valid)
                    else [0, "", ""]
                )

            sword = blade[sel, 1:, :].sum((1, 2)) > 0
            summary.writerow(
                [
                    version,
                    sex,
                    arm,
                    key,
                    len(sel),
                    *stats(slip),
                    *stats(fixed),
                    mm(d[sel[j], c]),
                    m["names"][idx[c]],
                    j,
                    mm(h[sel].max()),
                    int(hand[sel].sum()),
                    int(sword.sum()) if arm else "",
                ]
            )
            for n, i in enumerate(sel):
                col = d[i].argmax()
                w.writerow(
                    [
                        version,
                        sex,
                        arm,
                        key,
                        k[i][2],
                        k[i][3],
                        *np.round(data[i].flatten(), 3),
                        m["names"][idx[col]],
                        mm(d[i, col]),
                        mm(d[i, list(idx).index(m["names"].index("LeftUpLeg"))]),
                        mm(h[i]),
                        int(hand[i]),
                        int(blade[i, 2, 0] > 0) if arm else "",
                        int(sword[n]) if arm else "",
                    ]
                )


with gzip.open(dest / "frames4.csv.gz", "wt", encoding="utf-8-sig", newline="") as f, (
    dest / "metrics4.csv"
).open("w", encoding="utf-8-sig", newline="") as o:
    writer = csv.writer(f, lineterminator="\n")
    summary = csv.writer(o, lineterminator="\n")
    writer.writerow(
        "版本 性別 持劍 段 格 片段 左低mm 左滑mm 左同點mm 右低mm 右滑mm 右同點mm 峰關節 單格度 左大腿度 髖高變化mm 手碰身 護手碰右臂 劍碰身".split()
    )
    summary.writerow(
        "版本 性別 持劍 段 格數 接地對 滑移中位mm 滑移峰mm 同點對 同點中位mm 同點峰mm 峰度 關節 格 髖高變化峰mm 手碰身格 劍碰身格".split()
    )
    for sex in "mf":
        for track, before, after in [
            ("base", "third", prefix),
            ("turn", "beforeT", prefix + "T"),
        ]:
            ref = {}
            for v, p in enumerate([before, after]):
                ground(p + sex, v, sex, track, ref, writer, summary)
