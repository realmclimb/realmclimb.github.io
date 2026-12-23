"""在回放目錄執行。惠斯崖測試用實際 6 邊繩面與半徑 60 mm 包絡做兩種檢驗。"""

from pathlib import Path
import numpy as np, json, csv


def contacts(pre, w, locked=False):
    keys = json.loads(Path(pre + ".json").read_text())["keys"]
    m = json.loads(Path("mesh" + pre[-1] + ".json").read_text())
    frames = (
        np.fromfile(pre + ".raw", "f")
        .reshape(len(keys), -1, 4, 4)
        .transpose(0, 1, 3, 2)
    )
    ids = [i for i, k in enumerate(keys) if k[1] == "rope"]
    a = frames[ids].astype(float)
    a[:, :, :3, 3] -= a[:, -1:, :3, 3]
    low, high = 15.406630401611356, 75.01841430664062
    up = pre.startswith("up")
    dur = (high - low) / (4 if up else 6) + 0.6
    assert len(ids) == int(dur * 60)
    t = np.arange(1, len(ids) + 1) / 60
    axis = np.array([1, high - low + 1, -34])
    axis /= np.linalg.norm(axis)
    x = np.cross([0.0, 1.0, 0.0], axis)
    x /= np.linalg.norm(x)
    y = np.cross(axis, x)
    uv = np.stack((x, y), axis=1)
    angle = np.arange(6) * np.pi / 3
    normals = np.stack((np.cos(angle), np.sin(angle)))
    si = np.reshape(m["si"], (-1, 4))
    sw = np.reshape(m["sw"], (-1, 4))
    sw = sw / sw.sum(1, keepdims=True)
    xyz = np.reshape(m["xyz"], (-1, 3))
    bone = si[np.arange(len(si)), sw.argmax(1)]
    inv = np.reshape(m["inv"], (-1, 4, 4)).transpose(0, 2, 1)
    # 舊版以正弦半週換手，第三版只在完全扣指的等速段判斷。
    rate = (
        np.linalg.norm([1, high - low + 1, -34])
        * (high - low)
        / (high - low + 1)
        / (1.94 * dur)
    )
    phase = t * ((1 if up else -1) * rate if locked else (1.45 if up else -1.6))
    for sign, side in [(1, "Left"), (-1, "Right")]:
        ix = np.array([m["names"][b].startswith(side + "Hand") for b in bone])
        I = si[ix]
        pt = (inv[I] @ np.c_[xyz[ix], np.ones(sum(ix))][:, None, :, None]) * sw[
            ix, ..., None, None
        ]
        gaps = []
        for i, s in enumerate(t):
            offset = (phase[i] - (0.25 if sign == 1 else 0.75) + 0.5) % 1 - 0.5
            if s <= 0.5 or s >= dur - 0.5 or abs(offset) > (0.076 if locked else 0.25):
                continue
            v = (a[i, I] @ pt).sum(1)[:, :3, 0]
            v[:, 1] -= s / dur if up else 1 - s / dur
            p = (v @ uv) * 1000
            envelope = np.linalg.norm(p, axis=1) - 60
            # 六邊形外側最近平面距離。落在頂點外的點須改取最近頂點。
            support = (p @ normals).max(axis=1)
            gap = support - 60 * np.cos(np.pi / 6)
            tangent = np.sqrt(np.maximum(0, (p * p).sum(axis=1) - support**2))
            corners = tangent > 30
            gap[corners] = np.hypot(gap[corners], tangent[corners] - 30)
            gaps.append([envelope.min(), gap.min()])
        limits = np.percentile(gaps, [0, 50, 100], axis=0).T
        w.writerow([pre, side, len(gaps), *np.round(limits.flatten(), 3)])


if __name__ == "__main__":
    with open("cable.csv", "w", encoding="utf-8-sig") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(
            "方向與身體 手 握持格數 外圓最小mm 外圓中位mm 外圓最大mm 六角最小mm 六角中位mm 六角最大mm".split()
        )
        for prefix in ("upm", "upf", "dnm", "dnf"):
            contacts(prefix, w)
