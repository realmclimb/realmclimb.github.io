"""對 Blender 站起動作的膝、足與肩肘做全段連續求解。參數同 base_getup.py。"""

from pathlib import Path
import numpy as np
import casadi as c
from scipy.spatial.transform import Rotation
from scipy.optimize import minimize
from scipy.spatial import ConvexHull
import sys, json

data, out = map(Path, sys.argv[1:])
parts = "Hips Spine Spine1 Spine2 Neck Head".split() + [
    s + t for s in ["Left", "Right"] for t in "Shoulder Arm ForeArm Hand UpLeg Leg Foot".split()
]


def fit(sex, seed):
    m = json.loads((data / f"mesh{sex}.json").read_text())
    ids = [m["names"].index(n) for n in parts]
    raw = (
        np.fromfile(data / f"new{sex}.raw", "f")
        .reshape(-1, len(m["names"]) + 2, 4, 4)
        .transpose(0, 1, 3, 2)
    )
    A = np.linalg.inv(raw[38, -1]) @ raw[38]
    R = np.linalg.inv(A[np.array(m["p"])]) @ A[: len(m["names"])]
    inv = np.reshape(m["inv"], (-1, 4, 4)).transpose(0, 2, 1)
    si = np.reshape(m["si"], (-1, 4))
    sw = np.reshape(m["sw"], (-1, 4))
    sw = sw / sw.sum(1, keepdims=True)
    xyz = np.reshape(m["xyz"], (-1, 3))
    top = si[np.arange(len(si)), sw.argmax(1)]
    hull = {}
    for b in [58, 63]:
        ix = np.isin(top, [b, b + 1, b + 2])
        q = si[ix]
        p = (
            (A[q] @ inv[q] @ np.c_[xyz[ix], np.ones(sum(ix))][:, None, :, None])
            * sw[ix, ..., None, None]
        ).sum(1)[:, :, 0]
        v = (p @ np.linalg.inv(A[b]).T)[:, :3]
        hull[b] = c.DM(v[ConvexHull(v).vertices].T)
    N = len(seed)
    inp = np.array(seed) / 1e4
    ref = Rotation.from_quat(inp[:, 3:].reshape(-1, 4)).as_matrix().reshape(N, -1, 3, 3)
    dim = 3 * len(ids) + 3
    X = c.SX.sym("d", dim * N)
    loss = 0
    history = {}

    def temporal(key, v, w, limit=0):
        nonlocal loss
        if key in history:
            d = v - history[key]
            loss += w * c.sumsqr(d)
            if limit:
                loss += 1.5e5 * c.fmax(0, c.sumsqr(d) - 4 * (1 - np.cos(limit))) ** 2
            if (key, "v") in history:
                loss += w * 9 * c.sumsqr(d - history[key, "v"])
            history[key, "v"] = d
        history[key] = v

    def outside(pt, x, y, r):
        nonlocal loss
        u = y - x
        d = c.fmin(1, c.fmax(0, c.dot(pt - x, u) / c.dot(u, u)))
        loss += 35000 * c.fmin(0, c.norm_2(pt - x - d * u) - r) ** 2

    for j in range(N):
        step = X[j * dim : (j + 1) * dim]
        if j == 0 or j == N - 1:
            step = c.DM.zeros(dim)
        W = {}
        h = c.DM(inp[j, :3]) + step[:3] * 0.15
        loss += 25 * c.sumsqr(step[:3])
        temporal("h", h, 1200)
        for n, b in enumerate(ids):
            delta = step[3 + 3 * n : 6 + 3 * n]
            S = c.skew(delta)
            rotation = c.DM(ref[j, n]) @ (c.SX.eye(3) + 2 * (S + S @ S) / (1 + c.dot(delta, delta)))
            t = h if b == 0 else c.DM(R[b, :3, 3])
            mat = c.vertcat(c.horzcat(rotation, t), c.DM([[0, 0, 0, 1]]))
            W[b] = mat if b == 0 else W[m["p"][b]] @ mat
            temporal(b, rotation, 17, 0.115)
            loss += c.sumsqr(delta) * (48 if b < 6 else 15)

        def at(b):
            return W[b][:3, 3]

        for foot in [58, 63]:
            y = c.mmin(W[foot][1, :3] @ hull[foot]) + W[foot][1, 3]
            loss += 1e5 * c.fmin(0, y - 0.005) ** 2
            held = 16 <= j <= 45 if foot == 58 else 8 <= j <= 35
            if held or j >= 52:
                loss += 12000 * (y - 0.006) ** 2
                temporal(("hold", foot, held), at(foot), 8000)
            knee = at(foot - 1)
            loss += 75000 * c.fmin(0, knee[1] - 0.069) ** 2
            if 21 <= j <= 29 and foot == 63:
                loss += 5500 * (knee[1] - 0.079) ** 2
            temporal(("k", foot), knee, 260)
            temporal(("f", foot), at(foot), 500)
        for arm in (11, 35):
            for local, radius in [
                ([0, 0, 0, 1], 0.134),
                ([0, 0.084, 0, 1], 0.143),
                ([0, 0.157, 0, 1], 0.12),
            ]:
                p = (W[arm] @ c.DM(local))[:3]
                outside(p, at(0), at(3), radius + 0.035)
                for b in (56, 61):
                    outside(p, at(b), at(b + 1), radius)
                    outside(p, at(b + 1), at(b + 2), radius - 0.012)
                loss += 11000 * c.fmin(0, p[1] - 0.044) ** 2
            temporal(("w", arm), at(arm), 280)
    fun = c.Function("up", [X], [loss, c.gradient(loss, X)])

    def obj(x):
        v, d = fun(x)
        return float(v), d.full().ravel()

    result = minimize(
        obj, np.zeros(dim * N), jac=True, method="L-BFGS-B", options={"ftol": 1e-9, "maxiter": 1000}
    )
    print(sex, result.fun, result.nit, flush=True)
    off = result.x.reshape(N, dim)
    delta = Rotation.from_quat(np.c_[off[:, 3:].reshape(-1, 3), np.ones(N * len(ids))])
    q = (Rotation.from_matrix(ref.reshape(-1, 3, 3)) * delta).as_quat().reshape(N, -1)
    return np.rint(np.c_[inp[:, :3] + off[:, :3] * 0.15, q] * 1e4).astype(int).tolist()


lines = out.read_text().splitlines()
for i, sex in [(1, "m"), (3, "f")]:
    head, s = lines[i].split(" = ")
    lines[i] = head + " = " + json.dumps(fit(sex, json.loads(s)), separators=(",", ":"))
out.write_text("\n".join(lines) + "\n")
