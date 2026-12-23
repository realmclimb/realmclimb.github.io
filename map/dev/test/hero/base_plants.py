"""Blender 反向運動學之後，聯立一整段翻滾的接地、手膝淨空與角速度約束。
python base_plants.py 回放目錄 hero_rework_keys.mjs （需 numpy、scipy、casadi）
"""

import casadi as c
import numpy as np
import sys, json
from pathlib import Path
from scipy.spatial.transform import Rotation
from scipy.optimize import minimize
from scipy.spatial import ConvexHull

data, output = map(Path, sys.argv[1:])
header, channels, *lines = output.read_text().splitlines()


def load(line):
    return json.loads(line.split(" = ")[1])


def add(name, d):
    return "export const " + name + " = " + json.dumps(d, separators=(",", ":"))


def solve(sex, armed, seed):
    m = json.loads((data / f"mesh{sex}.json").read_text())
    keys = json.loads((data / f"new{sex}.json").read_text())["keys"]
    j = next(i for i, k in enumerate(keys) if k[:3] == [armed, "roll", 0])
    A = (
        np.fromfile(data / f"new{sex}.raw", "f")
        .reshape(len(keys), -1, 4, 4)
        .transpose(0, 1, 3, 2)[j - 1 : j + 35]
        .astype(float)
    )
    I = [m["names"].index(n) for n in load(channels)]
    si = np.reshape(m["si"], (-1, 4))
    sw = np.reshape(m["sw"], (-1, 4))
    sw = sw / sw.sum(1, keepdims=True)
    inv = np.reshape(m["inv"], (-1, 4, 4)).transpose(0, 2, 1)
    xyz = np.reshape(m["xyz"], (-1, 3))

    def sole(b):
        mask = np.isin(si[np.arange(len(si)), sw.argmax(1)], [b, b + 1, b + 2])
        idx = si[mask]
        pt = (inv[idx] @ np.c_[xyz[mask], np.ones(sum(mask))][:, None, :, None]) * sw[
            mask, ..., None, None
        ]
        return (A[:, idx] @ pt).sum(2)[:, :, :3, 0]

    feet = [sole(i) for i in (58, 63)]
    # 各自踏地段。雙腳都要保留蹬地、換肩後右腳先承重、左腳補步。
    planted = [
        set(range(-1, 8 if armed else 6)) | {32, 33, 34},
        (set() if armed else set(range(-1, 4))) | set(range(28, 32)),
    ]
    # 四元數以 (x,y,z,1) 正規化。姿勢偏離、速度及加速度同時最小化。
    N = len(I) * 3
    init = np.array(seed) / 1e4
    qs = init[:, 1:].reshape(34, -1, 4)
    x0 = (qs[:, :, :3] / qs[:, :, 3:]).reshape(-1)
    X = c.SX.sym("offset", 34 * N)
    loss = 0
    prev = {}

    def smooth(k, x, w=1):
        nonlocal loss
        if k in prev:
            d = x - prev[k]
            loss += w * c.sumsqr(d)
            if (k, "v") in prev:
                loss += 4 * w * c.sumsqr(d - prev[k, "v"])
            prev[k, "v"] = d
        prev[k] = x

    def avoid(p, a, b, r):
        nonlocal loss
        u = b - a
        d = c.fmin(1, c.fmax(0, c.dot(p - a, u) / c.dot(u, u)))
        loss += 24000 * c.fmin(0, c.norm_2(p - a - d * u) - r) ** 2

    for i in range(-1, 35):
        a = A[i + 1]
        dy = init[i, 0] if 0 <= i < 34 else 0
        W = {}
        L = {}

        def loc(b):
            return W[b][:3, 3]

        for l, b in enumerate(I):
            p = m["p"][b]
            rel = np.linalg.inv(a[p]) @ a[b]
            v = X[i * N + l * 3 : i * N + l * 3 + 3] if 0 <= i < 34 else c.SX.zeros(3, 1)
            S = c.skew(v)
            q = c.SX.eye(3) + 2 * (S + S @ S) / (1 + c.dot(v, v))
            r = c.DM(rel[:3, :3]) @ q
            M = c.vertcat(c.horzcat(r, c.DM(rel[:3, 3])), c.DM([[0, 0, 0, 1]]))
            W[b] = W.get(p, c.DM(a[p])) @ M
            if p not in W:
                W[b][1, 3] += dy
            loss += c.sumsqr(v) * (1e6 if i == 33 else 8 if b == 9 else 17)
            smooth(b, v, 40)
            if b in L0:
                step = c.sumsqr(r - L0[b])
                loss += 650 * c.fmax(0, step - 4 * (1 - np.cos(0.346))) ** 2
            L0[b] = r
        for side, b in enumerate((58, 63)):
            v = feet[side][i + 1]
            F = W[b] @ c.DM(np.linalg.inv(a[b]))
            low = v[:, 1].min()
            # 以實際蒙皮最低點約束高度，掌心以同一批頂點的相鄰格位移約束。
            if low < 0.15 or i in planted[side]:
                hull = v[ConvexHull(v).vertices]
                fy = c.mmin(F[1, :3] @ c.DM(hull.T)) + F[1, 3]
                loss += 500000 * c.fmin(fy - 0.001, 0) ** 2
                if i in planted[side]:
                    loss += 70000 * (fy - 0.004) ** 2
                elif 23 <= i <= 32:
                    loss += 14000 * c.fmin(0, fy - 0.031) ** 2
            if i in planted[side] and i - 1 in planted[side]:
                now = v
                last = feet[side][i]
                select = (now[:, 1] + last[:, 1]) < low + last[:, 1].min() + 0.045
                if not select.any():
                    select = np.ones(len(v), bool)
                D = F @ c.DM([*now[select].mean(0), 1]) - prev[b, "F"] @ c.DM(
                    [*last[select].mean(0), 1]
                )
                loss += 88000 * (D[0] ** 2 + D[2] ** 2)
            prev[b, "F"] = F
        # 掌根、食中指及小指對兩側脛骨、股骨。
        for h in (11, 13, 25, 27, 29, 31):
            pt = (W[9] @ c.DM(np.linalg.inv(a[9]) @ a[h]))[:3, 3]
            for b in (56, 61):
                avoid(pt, loc(b), loc(b + 1), 0.137 if h == 11 else 0.121)
                avoid(pt, loc(b + 1), loc(b + 2), 0.115 if h == 11 else 0.103)
    fun = c.Function("fun", [X], [loss, c.gradient(loss, X)])

    def val(x):
        v, d = fun(x)
        return float(v), d.full().ravel()

    r = minimize(val, x0, jac=True, method="L-BFGS-B", options=dict(maxiter=900, ftol=1e-10))
    print(sex, armed, r.fun, r.nit, flush=True)
    q = (
        Rotation.from_quat(np.c_[r.x.reshape(-1, 3), np.ones(34 * len(I))])
        .as_quat()
        .reshape(34, -1)
    )
    return np.rint(np.c_[init[:, 0], q] * 10000).astype(int).tolist()


ret = [header, channels]
for sex, line in zip("mf", lines):
    solved = []
    for armed, seed in enumerate(load(line)):
        L0 = {}
        solved.append(solve(sex, armed, seed))
    ret.append(add("catch" + sex, solved))
output.write_text("\n".join(ret) + "\n")
