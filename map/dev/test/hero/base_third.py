"""從 60 Hz 量測輸出第三版的逐格、逐段和握繩對照。用法見 third.md。"""

import csv, gzip, sys
from pathlib import Path
import numpy as np
from base_measure import read, analyze
from base_cable import contacts
from base_lock import measure

dest = Path(sys.argv[1])
water = {"swim", "tread", "resume", "wade", "shore", "beach"}
hits = dict(
    vault=0.32,
    one=0.22,
    two=0.20,
    three=0.30,
    heavy=0.24,
    restart=0.22,
    retry=0.22,
    counter=0.24,
)
versions = ("229604cf", "51ff4cb9d", "第三版")
with gzip.open(
    dest / "frames3.csv.gz", "wt", encoding="utf-8-sig", newline=""
) as allfile, (dest / "metrics3.csv").open(
    "w", encoding="utf-8-sig", newline=""
) as summary:
    rows, stats = [csv.writer(h, lineterminator="\n") for h in [allfile, summary]]
    columns = "版本 路線 身體 持劍起始 動作".split()
    rows.writerow(
        columns
        + " 格 左腳mm 右腳mm 最大轉角° 骨 右腕° 左腕° 髖高變化mm 手身交 劍身交 命中".split()
    )
    stats.writerow(
        columns
        + " 格數 腳中位mm 腳峰值mm 腳樣本 轉角峰值° 骨 格 右腕峰值° 左腕峰值° 髖高峰值mm 手身交格數 劍身交格數".split()
    )

    def num(x):
        return round(float(x), 3)

    for sex in "mf":
        for route, prefixes in [
            ("基本", ("old", "base", "third")),
            ("接招", ("oldX", "preX", "thirdX")),
        ]:
            for version, pre in zip(versions, prefixes):
                p = pre + sex
                a, m, k = read(p)
                if pre == "preX":
                    initial = a
                if pre == "thirdX":
                    assert np.array_equal(initial[:, -1], a[:, -1])
                frame = np.load(p + "-frame.npz")
                d, h, g = [frame[n] for n in ("d", "h", "g")]
                joints = [m["names"][i] for i in analyze(p)[1]]
                right, left = [
                    d[:, joints.index(n + "Hand")] for n in ("Right", "Left")
                ]
                blade = (
                    np.load(p + "-blade.npy")[:, 1:].sum((1, 2)) > 0
                    if route == "接招"
                    else None
                )
                for armed, key in dict.fromkeys((e[0], e[1]) for e in k):
                    idx = np.array(
                        [
                            i
                            for i, e in enumerate(k)
                            if e[:2] == [armed, key] and (key != "idle" or e[2] >= 15)
                        ]
                    )
                    head = [version, route, sex, armed, key]
                    tested = blade is not None and key not in water
                    feet = key not in (
                        "down",
                        "revive",
                        "rope",
                        "swim",
                        "resume",
                        "wade",
                        "tread",
                    )
                    for i in idx:
                        j = int(d[i].argmax())
                        hit = (
                            route == "接招"
                            and key in hits
                            and k[i][2] == int(np.ceil(hits[key] * 60)) - 1
                        )
                        if hit and pre == "thirdX":
                            assert np.allclose(
                                a[i, -2], initial[i, -2], rtol=0, atol=1e-5
                            ), (key, sex)
                        rows.writerow(
                            head
                            + [
                                k[i][2],
                                *[num(x) if feet and x >= 0 else "" for x in g[i, :2]],
                                num(d[i, j]),
                                joints[j],
                                num(right[i]),
                                num(left[i]),
                                num(h[i]),
                                int(g[i, 2]),
                                int(blade[i]) if tested else "",
                                int(hit),
                            ]
                        )
                    z = g[idx, :2]
                    z = z[z >= 0] if feet else []
                    i, j = np.unravel_index(d[idx].argmax(), d[idx].shape)
                    stats.writerow(
                        head
                        + [
                            len(idx),
                            num(np.median(z)) if len(z) else "",
                            num(max(z)) if len(z) else "",
                            len(z),
                            num(d[idx[i], j]),
                            joints[j],
                            k[idx[i]][2],
                            num(max(right[idx])),
                            num(max(left[idx])),
                            num(max(h[idx])),
                            int(g[idx, 2].sum()),
                            int(blade[idx].sum()) if tested else "",
                        ]
                    )
with (dest / "cable3.csv").open("w", encoding="utf-8-sig", newline="") as f:
    w = csv.writer(f, lineterminator="\n")
    w.writerow(
        "路線 手 握持格數 外圓最小mm 外圓中位mm 外圓最大mm 六角最小mm 六角中位mm 六角最大mm".split()
    )
    for mode in ["0", "3"]:
        for direction in ["up", "dn"]:
            for sex in "mf":
                contacts(direction + mode + sex, w, locked=mode == "3")

with (dest / "lock3.csv").open("w", encoding="utf-8-sig", newline="") as f:
    w = csv.writer(f, lineterminator="\n")
    w.writerow(
        "路線 手 扣緊格 連續對數 沿繩中位mm 沿繩P95mm 沿繩最大mm 三維最大mm 沿繩最差格".split()
    )
    for mode in ("0", "3"):
        for direction in ("up", "dn"):
            for sex in "mf":
                w.writerows(measure(direction + mode + sex))
