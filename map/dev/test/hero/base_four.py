"""Blender 4.3.2。第三版同機位矩陣、實際蒙皮與原有翻滾鍵。見 fourth.md。"""

from pathlib import Path
import json, sys
from mathutils import Vector, Quaternion
import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from base_bake import data, out, build, unit, curve, export


def take(sex):
    p = data / ("third" + sex)
    k = json.loads(p.with_suffix(".json").read_text())["keys"]
    a = (
        np.fromfile(p.with_suffix(".raw"), "f")
        .reshape(len(k), -1, 4, 4)
        .transpose(0, 1, 3, 2)
    )
    return k, a.astype(float)


def edit(sex, mesh, names, obj, skin, scene, rest, relative, solve, idle):
    keys, raw = take(sex)

    def frame(key, armed):
        return next(j for j, k in enumerate(keys) if k[:3] == [armed, key, 0])

    def setkey(n, q, i):
        p = obj.pose.bones[n]
        p.rotation_quaternion = relative(rest, n).to_quaternion().inverted() @ q
        p.keyframe_insert("rotation_quaternion", frame=i)

    # 騰空原先第 14→15 格直接切換左右腿。連續曲線在正常短跳與落差大的長跳共用。
    j = frame("jump", 1)
    for i in range(12, 23):
        W = {n: unit(raw[j + i, b]) for b, n in enumerate(names)}
        takeoff = {n: unit(raw[j + 14, b]) for b, n in enumerate(names)}
        for s in ["Left", "Right"]:
            for b in ["UpLeg", "Leg", "Foot"]:
                n = s + b
                q = relative(W, n).to_quaternion()
                if i > 14:
                    q = relative(takeoff, n).to_quaternion().slerp(q, blend(i - 14))
                setkey(n, q, i)
    if sex == "m":
        return
    # 護手擦到右前臂，改腕部的局部屈伸，手與劍保持在同一父骨。
    j = frame("down", 1)
    for i in range(17):
        q = (
            unit(raw[j + i, 34]).to_quaternion().inverted()
            @ unit(raw[j + i, 35]).to_quaternion()
        )
        setkey("RightHand", q @ Quaternion((1, 0, 0), fall(i)), 30 + i)
    si = np.reshape(mesh["si"], (-1, 4))
    w = np.reshape(mesh["sw"], (-1, 4))
    w /= w.sum(1, keepdims=True)
    primary = si[np.arange(len(si)), w.argmax(1)]
    inv = np.reshape(mesh["inv"], (-1, 4, 4)).transpose(0, 2, 1)
    for side, off in [("Left", 5), ("Right", 17)]:
        chain = [side + x for x in ("UpLeg", "Leg", "Foot")]
        keep = np.array(
            [names[n].startswith((side + "Foot", side + "Toe")) for n in primary]
        )
        ix = si[keep]
        p = np.c_[np.reshape(mesh["xyz"], (-1, 3))[keep], np.ones(keep.sum())]
        bind = (inv[ix] @ p[:, None, :, None]) * w[keep, ..., None, None]
        for armed, track in enumerate(tracks):
            j = frame("roll", armed)
            soles = (raw[j - 1 : j + 34, ix] @ bind).sum(2)[:, :, :3, 0]
            offset = np.zeros((34, 3))
            for i in range(33):
                plant = (soles[i, :, 1] <= 0.02) & (soles[i + 1, :, 1] <= 0.02)
                if plant.sum() < 4:
                    continue
                travel = (soles[i + 1] - soles[i])[plant].mean(0)
                travel[1] = 0
                offset[i] = offset[i - 1] - 0.93 * travel
            # 接地前逐步移入，離地後才釋放。全程 y 分量為零。
            for i in range(30, 26, -1):
                if not offset[i - 1].any():
                    offset[i - 1] = offset[i] * 0.56
            for i in range(1, 14):
                if not offset[i].any():
                    offset[i] = offset[i - 1] * 0.55
            offset[32] = offset[31] * 0.5
            for i, shift in enumerate(offset):
                if not shift.any():
                    continue
                W = {n: unit(raw[j + i, b]) for b, n in enumerate(names)}
                before = [relative(W, n).to_quaternion() for n in chain]
                x, y, z = [W[n].translation.copy() for n in chain]
                solve(W, *chain, z + Vector(shift), y - x)
                for k, n in enumerate(chain):
                    q = relative(W, n).to_quaternion()
                    setkey(n, q, 60 + i + armed * 40)
                    pos = off + k * 4
                    x, y, z, w0 = track[i][pos : pos + 4]
                    patch = (
                        Quaternion((w0, x, y, z)).normalized()
                        @ before[k].inverted()
                        @ q
                    )
                    patch.normalize()
                    if patch.w < 0:
                        patch.negate()
                    track[i][pos : pos + 4] = [
                        round(v * 10000) for v in (patch.x, patch.y, patch.z, patch.w)
                    ]


def blend(i):
    return jump[i]


def fall(i):
    return wrist[i]


def path(n, points):
    c = curve(n, points)
    return [round(c(i), 6) for i in range(points[-1][0] + 1)]


src = (data / "v4/third.mjs").read_text().splitlines()
tracks = json.loads(src[-1].split(" = ")[1])
# build 會重建場景，先將曲線取樣到數組。
jump = path("Apex", [(0, 0), (2, 0.25), (5, 0.84), (8, 1)])
wrist = path("Guard", [(0, 0), (2, 0), (7, 0.15), (8, 0.15), (16, 0)])
pivot = path("Pivot", [(0, 0), (3, 0.17), (7, 0.77), (10, 1)])
for sex in "mf":
    build(sex, edit)
src[-1] = "export const catchf = " + json.dumps(tracks, separators=(",", ":"))
(out.parent / "hero_rework_keys.mjs").write_text("\n".join(src) + "\n")
with out.open("w") as f:
    f.write("// Blender 4.3，base_four.py 匯出。60 Hz，腕角單位為弧度。\n")
    for name, values in [("apex", jump), ("unwind", wrist), ("pivot", pivot)]:
        export(f, name, values)
