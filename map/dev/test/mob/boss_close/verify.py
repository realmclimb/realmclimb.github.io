"""確認報表涵蓋每一種交接，匯出每根非根關節的單格轉角。"""

import csv, io, sys, zipfile
from pathlib import Path
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "lab/boss_motion"))
from geometry import Motion

out = Path(sys.argv[1])
with (out / "handoffs.csv").open(encoding="utf-8-sig") as f:
    rows = list(csv.reader(f))[1:]
for key in "XY":
    states = [r for r in rows if r[0] == key]
    expected = {
        ("roam", "chase"),
        ("chase", "roam"),
        ("roam", "wind"),
        ("chase", "wind"),
        ("wind", "strike"),
        ("strike", "recover"),
        ("recover", "chase"),
        ("stag", "chase"),
    } | {(s, "stag") for s in ("roam", "chase", "wind", "strike", "recover")}
    assert {(r[2], r[3]) for r in states} >= expected
    for move in Motion(str(out / (key + "0"))).raw["moves"]:
        for suffix in ["", "_direct"]:
            for phase in ["wind", "strike", "recover", "full"]:
                group = [r for r in states if r[1] == move + "_" + phase + suffix]
                assert group and any(
                    r[2:4] == (["recover", "chase"] if phase == "full" else [phase, "stag"]) for r in group
                )
                assert group[-1][3] == "chase"
    for r in states:
        assert float(r[7]) <= 35 and max(float(r[9] or 0), float(r[12])) <= 30, r
for r in rows:
    key, phase = r[0], r[3]
    if key == "D" and phase == "fall":
        assert float(r[14]) < 27.95 and int(r[11]) >= 102
    if key == "B" and phase == "bank0":
        assert float(r[7]) * 60 < 372.9 and int(r[11]) >= 87 and float(r[14]) <= 8.50
    if key == "C" and phase in ("tiger_swipe_strike", "fall"):
        assert int(r[11]) >= int(r[10]) and float(r[9]) <= 30
    if key in "SW" or key == "D" or key == "C" and phase != "intro":
        assert float(r[7]) <= 35 and float(r[9] or 0) <= 30, r
with zipfile.ZipFile(out / "joints.zip", "w", compression=zipfile.ZIP_DEFLATED) as z:
    for k in "XY":
        text = io.StringIO()
        writer = csv.writer(text, lineterminator="\n")
        base = Motion(str(out / (k + "0")))
        for version in "01":
            m = base if version == "0" else Motion(str(out / (k + "1")))
            if version == "0":
                writer.writerow(["格", "版", "段落", *m.names[1:]])
            q = m.rotation()[:, 1:]
            a = np.rad2deg(2 * np.arccos(np.clip(abs((q[1:] * q[:-1]).sum(2)), 0, 1)))
            assert np.isfinite(a).all()
            for i, angles in enumerate(a, 1):
                writer.writerow([i, version, m.labels[i], *angles.round(5)])
            print(k, version, len(q), a.max(), np.linalg.norm((m.origin - base.origin)[:, ::2], axis=1).max())
        meta = zipfile.ZipInfo(k + ".csv")
        z.writestr(meta, text.getvalue().encode("utf-8-sig"), compress_type=zipfile.ZIP_DEFLATED)
