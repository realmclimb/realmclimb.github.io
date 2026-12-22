"""總檢查後執行 python3 map/dev/test/map/verify_fix.py <普查輸出資料夾>。"""
import ctypes as C
import json
import sys
from collections import Counter
from pathlib import Path

import numpy as np
from check import BUSH, TREE, Scene, ptr


def verify(folder):
    scene = Scene(folder / "main.dat")
    pairs = json.loads((folder / "main.json").read_text())["pairs"]
    access = json.loads((folder / "access.json").read_text())
    counts = Counter(row[0] for row in scene.rows)
    assert counts["A31"] == 4 and counts["HB1"] >= 3
    for key in TREE | BUSH | {"rock", "小屋", "BR1", "DK1", "WL1", "TW1", "LP1", "LB1"}:
        assert counts[key], f"沒有匯出 {key}"
    # 不依賴會隨版面改變的物件編號。林內樹對樹及石群內部不屬於本次排名。
    problem = []
    for i, j, a, b, *_ in pairs:
        if a == b == "rock" or (a in TREE and b in TREE):
            continue
        if {a, b} & (TREE | BUSH | {"rock", "A31", "小屋"}) or a == b == "HB1":
            problem.append((i, j, a, b))
    assert not problem, problem
    gate = scene.meta["gate"]
    assert not any(gate[k] for k in ("walk", "side", "under", "pier")) and gate["step"] < .2
    assert len(access["quests"]) == 45 and min(q[-1] for q in access["quests"]) > 0
    wanted = {("wolf", 200, 650), ("deer", 360, 460), ("porc", 480, 650)}
    zones = [row for row in access["zones"] if tuple(row[:3]) in wanted]
    assert len(zones) == 3 and all(z[5] == 0 and z[6] > .8*z[4] for z in zones), zones

    # 上捆最低處可能正對兩捆之間的空隙。分別沿垂線量到兩個支撐面。
    lib = C.CDLL(str((folder / "census.so").resolve()))
    def surface(i, samples, sign):
        v, t = scene.mesh(i)
        v = np.ascontiguousarray(v * [1, 1, sign], dtype="f")
        out = np.full(len(samples), -1e5, dtype="f")
        lib.top(ptr(v), ptr(t), len(t), ptr(samples), len(out), ptr(out))
        return out * sign

    stack = [i for i, (k, _, lo, hi) in enumerate(scene.rows)
             if k == "HB1" and np.linalg.norm((lo[:2]+hi[:2])/2 - [192.7, 420.5]) < 2]
    assert len(stack) == 3
    upper = max(stack, key=lambda i: scene.lo[i, 2])
    gaps = []
    for lower in stack:
        if lower == upper:
            continue
        x, y = np.maximum(scene.lo[upper], scene.lo[lower])[:2]
        a, b = np.minimum(scene.hi[upper], scene.hi[lower])[:2]
        X, Y = np.mgrid[x:a:.003, y:b:.003]
        samples = np.column_stack((X.ravel(), Y.ravel(), np.zeros(X.size))).astype("f")
        gap = float((surface(upper, samples, -1) - surface(lower, samples, 1)).min())
        assert 0 <= gap < .01, (lower, gap)
        gaps.append(round(1000*gap, 2))
    print("普查件數", len(scene.rows), "交線候選", len(pairs), "目標異常", len(problem))
    print("乾草兩處淨隙（毫米）", gaps, "水門最大步差", round(gate["step"], 4))
    print("領地", zones, "全圖剩餘窄點", len(access["cells"]))


if __name__ == "__main__":
    verify(Path(sys.argv[1]))
