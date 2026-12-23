"""從專案根目錄執行，參數是擷取檔工作目錄。只讀取指定基準版本的動畫。"""

import csv
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import numpy as np

root = Path(__file__).resolve().parents[5]
lab = root / "map/dev/lab/boss_motion"
out = Path(sys.argv[1]).resolve()
out.mkdir(exist_ok=True, parents=True)
files = {"C": "lynx", "D": "marsh", "B": "marsh", "S": "marsh"}
if "--measure-only" not in sys.argv:
    base = out / "base"
    base.mkdir(exist_ok=True)
    archive = subprocess.check_output(["git", "archive", "178768ea", "map/dev/animation"], cwd=root)
    subprocess.run(["tar", "-x", "-C", base], input=archive, check=True)
    shutil.copy(root / "map/dev/test/perf/marsh_ground.json", out)
    for key, animal in files.items():
        entry = Path(__file__).with_name("steps.mjs") if key == "S" else lab / "capture.mjs"
        for suffix in ("0", "8"):
            name = key + suffix
            env = dict(
                os.environ,
                BOSS_BASE=str(base) if suffix == "0" else "",
                PACE="1",
                BANK="1" if key == "B" else "",
                PRESSURE="",
            )
            subprocess.run(["node", entry, out / name, animal], env=env, cwd=root, check=True)
            subprocess.run([sys.executable, lab / "geometry.py", name, key + "0"], cwd=out, check=True)

sys.path.insert(0, str(lab))
from geometry import Motion

results = {}
with (out / "metrics.csv").open("w", encoding="utf-8-sig") as f:
    w = csv.writer(f, lineterminator="\n")
    w.writerow(
        "場景,動作,版本,格數,接觸筆數,滑移中位mm,滑移P95mm,高度變化峰值mm,高度二階峰值mm,顯示根轉角峰值deg,局部轉角峰值deg,伸長P99,伸長峰值,最低點mm,單掌滑移峰值mm".split(
            ","
        )
    )
    for key in files:
        logic = (out / (key + "0.logic")).read_bytes()
        assert logic == (out / (key + "8.logic")).read_bytes(), key + " 戰鬥狀態、位移或時間有差異"
        if key in "CD":
            frames = np.where(np.diff([r[9] for r in json.loads(logic)]))[0] + 1
            assert list(frames) == ([1004, 1144, 1239] if key == "C" else [949, 1105, 1205])
        for suffix in ("0", "8"):
            name = key + suffix
            motion = Motion(str(out / name))
            data = np.load(out / (name + ".npz"))
            assert all(np.isfinite(data[x]).all() for x in data.files)
            yaw = np.unwrap(np.arctan2(motion.world[:, 0, 0, 2], motion.world[:, 0, 2, 2]))
            for label in dict.fromkeys(motion.labels):
                mask = motion.labels == label
                ids = np.flatnonzero(mask)
                slip = data["slip"]
                d = slip[np.isin(slip[:, 0], ids), 1]
                # 交接算入新動作，潮位之間沒有連續動作。
                start = ids[0] if key == "B" else 0
                one = ids[ids > start]
                two = ids[ids > start + 1]
                m, p = np.percentile(d, [50, 95]) if len(d) else ("", "")
                dy = abs(np.diff(data["z"])[one - 1]).max() * 1000
                ddy = abs(np.diff(data["z"], 2)[two - 2]).max() * 1000
                angle = np.degrees(abs(np.diff(yaw)[one - 1]).max())
                joint = data["speed"][one - 1].max() / 60
                p99, peak = data["ext"][ids, :2].max(0)
                row = [
                    len(ids),
                    len(d),
                    m,
                    p,
                    dy,
                    ddy,
                    angle,
                    joint,
                    p99,
                    peak,
                    data["h"][ids].min() * 1000,
                    d.max() if len(d) else "",
                ]
                w.writerow([key, label, "178768ea" if suffix == "0" else "boss-close", *row])
                results[name, label] = row
            if key == "B":
                at = data["slip"][data["slip"][:, 0] == 97, 1]
                print(name, "97", np.diff(data["z"])[96] * 1000, np.diff(data["z"], 2)[95] * 1000, at)
                if suffix == "8":
                    assert len(at) and max(at) < 10 and abs(np.diff(data["z"])[96]) < 0.03
for part in ("wind", "strike", "recover"):
    assert results["C8", "tiger_swipe_" + part][9] < 1.6
bank = results["B8", "bank0"]
assert bank[1] >= 81 and bank[3] < 12 and bank[4] < 31
for label in ("back", "pivot", "reverse", "escape"):
    row = results["S8", label]
    assert row[1] >= 80 and row[3] < 20 and row[7] < 9 and row[10] > -1 and row[11] < 30
assert results["S8", "escape"][6] < 1.6
assert results["C8", "fall"][4] < 85 and results["D8", "fall"][4] < 35
for key in "CD":
    for label in ("hit", "stagger", "fall"):
        row = results[key + "8", label]
        assert row[10] > -1 and row[7] <= 24
print("首領軌跡及逐格戰鬥比對通過")
