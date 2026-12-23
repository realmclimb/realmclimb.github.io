from pathlib import Path
import sys, csv, gzip

sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
from base_measure import analyze, read

dest = Path(sys.argv[1])
with gzip.open(dest / "frames5.csv.gz", "wt", encoding="utf-8-sig") as output:
    w = csv.writer(output, lineterminator="\n")
    w.writerow(
        "版 身體 持劍 動作 格 左腳mm 右腳mm 左前臂度 右前臂度 最大角度 手身相交".split()
    )
    for s in "mf":
        for route in [("doneT", "okT"), ("dndone", "dnarc")]:
            for ver, p in enumerate(route, 4):
                a, m, k = read(p + s)
                if ver == 4:
                    ref = a[:, -1, :3, 3]
                assert np.array_equal(ref, a[:, -1, :3, 3])
                d, idx, _ = analyze(p + s)
                g = np.load(p + s + "-frame.npz")["g"]
                arms = [
                    list(idx).index(m["names"].index(j + "ForeArm"))
                    for j in ["Left", "Right"]
                ]
                if ver == 5 and p == "okT":
                    old = read("beforeT" + s)[2]
                    legacy = np.load("beforeT" + s + "-frame.npz")["g"]
                    for key in ["left", "right"]:
                        for arm in [0, 1]:
                            sel = [i for i, b in enumerate(k) if b[:2] == [arm, key]]
                            assert [k[i][:3] for i in sel] == [old[i][:3] for i in sel]
                            assert np.allclose(g[sel, :2], legacy[sel, :2], atol=0.001)
                    assert not any(g[i, 2] for i, b in enumerate(k) if b[1] == "halt")
                for i, (arm, key, f, *_) in enumerate(k):
                    if (route[0] == "dndone" and key != "rope") or key == "idle":
                        continue
                    w.writerow(
                        [
                            ver,
                            s,
                            arm,
                            key,
                            f,
                            *(["", ""] if key == "rope" else np.round(g[i, :2], 3)),
                            *np.round(d[i, arms], 3),
                            round(d[i].max(), 3),
                            int(g[i, 2]),
                        ]
                    )
                if p.startswith("dn"):
                    I = [i for i, b in enumerate(k) if b[1] == "rope"]
                    print(
                        p,
                        s,
                        "first/8/after/contact",
                        *(
                            round(j, 3)
                            for j in [
                                d[I[0], arms].max(),
                                d[I[:8]][:, arms].max(),
                                d[I[8:]].max(),
                            ]
                        ),
                        np.where(g[I, 2])[0][:9]
                    )
        a, m, k = read("okX" + s)
        b = read("doneX" + s)[0]
        assert np.array_equal(a[:, -1, :3, 3], b[:, -1, :3, 3])
        for key, i in zip(
            ["vault", "one", "two", "three", "heavy", "counter", "retry", "restart"],
            [19, 13, 11, 17, 14, 14, 13, 13],
        ):
            j = next(j for j, q in enumerate(k) if q[1:3] == [key, i])
            assert np.allclose(a[j, -2], b[j, -2])
