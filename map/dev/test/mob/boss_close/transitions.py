"""從專案根目錄執行，產出同一批 60 Hz 的交接、接觸點與攻擊時鐘。"""

import csv, json, os, re, shutil, subprocess, sys
from pathlib import Path
import numpy as np

here = Path(__file__).resolve().parent
root = here.parents[4]
lab = root / "map/dev/lab/boss_motion"
sys.path.insert(0, str(lab))
from geometry import Motion, bank

out = Path(sys.argv[1]).resolve()
out.mkdir(exist_ok=True, parents=True)
os.chdir(out)
if "--measure" not in sys.argv:
    base = out / "base"
    base.mkdir(exist_ok=True)
    archive = subprocess.check_output(["git", "archive", "558145b8", "map/dev/animation"], cwd=root)
    subprocess.run(["tar", "-x", "-C", base], input=archive, check=True)
    shutil.copy(root / "map/dev/test/perf/marsh_ground.json", out)
    for key in "CDSBXYW":
        entry = (
            here / ("rounds.mjs" if key in "XY" else "water.mjs" if key == "W" else "steps.mjs")
            if key in "XYWS"
            else lab / "capture.mjs"
        )
        for version in "01":
            env = dict(
                os.environ,
                BOSS_BASE=str(base) if version == "0" else "",
                PACE="1",
                PRESSURE="",
                BANK="1" if key == "B" else "",
            )
            subprocess.run(
                ["node", entry, out / (key + version), "lynx" if key in "CX" else "marsh"],
                env=env,
                cwd=root,
                check=True,
            )


def groups(m):
    return [
        np.flatnonzero([bool(re.match("^" + a + "(Toe|Foot|Horselink).*" + s + "$", b)) for b in m.bones])
        for a in ["front", "rear"]
        for s in "LR"
    ]


def frames(k):
    m = Motion(k)
    logic = json.load(open(k + ".logic"))
    assert len(logic) == len(m.rows) and np.isfinite(m.world).all()
    feet = groups(m)
    q = m.rotation()
    ang = np.rad2deg(2 * np.arccos(np.clip(abs((q[1:] * q[:-1]).sum(2)), 0, 1)))
    prev = ""
    for i, label in enumerate(m.labels):
        tag = logic[i][-2] if k[0] == "W" else label
        p = m.points(i)
        h = p[:, 1]
        if label.startswith("bank"):
            h = h - bank(p[:, 0] + 600, 550 - p[:, 2])
        start = i == 0 or (k[0] == "B" and tag != prev)
        arm = "" if start else m.names[ang[i - 1].argmax()]
        a = 0 if start else ang[i - 1].max()
        z = 1000 * p[:, 1].mean(dtype="d")
        w = 1000 * logic[i][-1] if k[0] == "W" else water[int(label[-1])] * 1000 if k[0] == "B" else None
        t = abs(h) < 0.025
        mask = np.zeros_like(t) if start else (old & t)
        dist = np.zeros(len(h)) if start else np.linalg.norm((p - before)[:, ::2], axis=1) * 1000

        def slips(mask, dist):
            return [float(dist[f[mask[f]]].mean()) if mask[f].sum() >= 3 else None for f in feet]

        yield tag, arm, a, slips(mask, dist), mask, slips, dist, z, 0 if start else z - last, w, min(h) * 1000
        before = p
        old = t
        last = z
        prev = tag


def line(xs):
    return [round(float(x), 4) if isinstance(x, (float, np.floating)) else x for x in xs]


water = [v for _, v in json.load(open("marsh_ground.json"))["site"]]


def header(name, titles):
    f = open(name + ".csv", "w", encoding="utf-8-sig")
    w = csv.writer(f, lineterminator="\n")
    w.writerow(titles.split(","))
    return f, w


f, details = header(
    "frames",
    "場景,格,段落,版,最大轉角關節,度,左前mm,右前mm,左後mm,右後mm,平均高度mm,高度差mm,水位mm,相對水面mm,最低點mm,修前相同接觸頂點最大滑移mm",
)
g, summary = header(
    "handoffs",
    "場景,情境,前段,本段,首格,末格,修前角度峰值,修後角度峰值,修前滑移峰值mm,修後滑移峰值mm,修前足次,修後足次,修後固定樣本峰值mm,修前滑移P95mm,修後滑移P95mm,修前高度單格最大差mm,修後高度單格最大差mm",
)
for k in "XYCDSBW":
    assert Path(k + "0.logic").read_bytes() == Path(k + "1.logic").read_bytes(), k
    if k in "CD":
        assert list(np.flatnonzero(np.diff([v[9] for v in json.load(open(k + "1.logic"))])) + 1) == (
            [1004, 1144, 1239] if k == "C" else [949, 1105, 1205]
        )
    prev = ""
    prior = ""
    rows = []

    def emit():
        a, b, c, d, e, f0, f1 = zip(*rows)
        x = sum(c, [])
        y = sum(d, [])
        summary.writerow(
            line(
                [
                    k,
                    prev.split("|")[0] if "|" in prev else "",
                    prior.split("|")[-1],
                    prev.split("|")[-1],
                    i - len(rows),
                    i - 1,
                    max(a),
                    max(b),
                    max(x, default=None),
                    max(y, default=None),
                    len(x),
                    len(y),
                    max(e),
                    np.percentile(x, 95) if x else None,
                    np.percentile(y, 95) if y else None,
                    max(f0),
                    max(f1),
                ]
            )
        )

    for i, (old, new) in enumerate(zip(frames(k + "0"), frames(k + "1"), strict=True)):
        tag = old[0]
        assert tag == new[0]
        if prev != tag:
            if rows:
                emit()
            rows = []
            prior = prev
            prev = tag
        paired = max((v for v in new[5](old[4], new[6]) if v is not None), default=0)
        for v, (label, arm, a, s, mask, fn, dist, z, dz, w, h) in enumerate([old, new]):
            details.writerow(
                line(
                    [
                        k,
                        i,
                        label,
                        v,
                        arm,
                        a,
                        *s,
                        z,
                        dz,
                        w,
                        z - w if w is not None else None,
                        h,
                        paired if v else None,
                    ]
                )
            )
        x, y = ([v for v in r[3] if v is not None] for r in (old, new))
        rows.append((old[2], new[2], x, y, paired, abs(old[8]), abs(new[8])))
        if k in "XY":
            assert new[2] <= 35 and max(paired, max(y, default=0)) <= 30, (k, i, new[2], y)
    i += 1
    emit()
    print(k, i, flush=True)
f.close()
g.close()
