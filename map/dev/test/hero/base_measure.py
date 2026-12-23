"""從 60 Hz 矩陣重算逐格指標。位移單位毫米，角度以度表示。"""

import json, numpy as np, re, sys


def read(pre):
    d = json.load(open(pre + ".json"))
    m = json.load(open("mesh" + pre[-1] + ".json"))
    names = d["names"]
    a = (
        np.fromfile(pre + ".raw", "f")
        .reshape(len(d["keys"]), -1, 4, 4)
        .transpose(0, 1, 3, 2)
    )
    assert names == m["names"] and np.isfinite(a).all()
    return a, m, d["keys"]


def analyze(pre):
    a, m, K = read(pre)
    names = m["names"]
    idx = np.array(
        [i for i, n in enumerate(names) if not re.search(r"Hand.|Toe|End", n)]
    )
    W = a[:, :, :3, :3].astype(float)
    W /= np.linalg.norm(W, axis=2, keepdims=True)
    loc = (
        W[:, [m["p"][i] if m["p"][i] >= 0 else -1 for i in idx]].transpose(0, 1, 3, 2)
        @ W[:, idx]
    )
    r = loc[1:] @ loc[:-1].transpose(0, 1, 3, 2)
    d = np.zeros((len(K), len(idx)))
    d[1:] = np.degrees(
        np.arccos(np.clip((np.trace(r, axis1=2, axis2=3) - 1) / 2, -1, 1))
    )
    h = a[:, names.index("Hips"), 1, 3] - a[:, -1, 1, 3]
    dh = np.abs(np.diff(h, prepend=h[0])) * 1000
    return d, idx, dh


import ctypes as c


def measure(pre):
    a, m, K = read(pre)
    d, idx, dh = analyze(pre)
    nb = len(m["p"])
    si = np.array(m["si"], "i").reshape(-1, 4)
    sw = np.array(m["sw"], "f").reshape(-1, 4)
    sw /= sw.sum(1)[:, None]

    def mask(n):
        if "Hand" in n:
            return 1 + int("Right" in n)
        if "Toe" in n or "Foot" in n:
            return 4 + int("Right" in n)
        return (
            3
            if ("Spine" in n or "Head" in n or "Leg" in n or n in ("Hips", "Neck"))
            else 0
        )

    group = np.array([mask(n) for n in m["names"]], "i")[
        si[np.arange(len(si)), sw.argmax(1)]
    ]
    tri = np.array(m["idx"], "i")
    skin = np.ascontiguousarray(
        a[:, :nb] @ np.array(m["inv"], "f").reshape(-1, 4, 4).transpose(0, 2, 1)
    )
    out = np.zeros((len(a), 3), "f")
    args = [
        skin,
        np.array(m["xyz"], "f"),
        si,
        sw,
        group,
        tri,
        np.array([k[4] for k in K], "f"),
        out,
    ]
    c.CDLL("./check.so").measure(
        len(a), len(si), len(tri) // 3, nb, *[c.c_void_p(x.ctypes.data) for x in args]
    )
    result = {}
    for key in dict.fromkeys(k[1] for k in K):
        for armed in sorted(set(k[0] for k in K)):
            ix = np.where(
                [
                    k[1] == key and k[0] == armed and not (k[1] == "idle" and k[2] < 15)
                    for k in K
                ]
            )[0]
            i, j = np.unravel_index(d[ix].argmax(), d[ix].shape)
            n = ix[i]
            z = out[ix, :2]
            z = (
                z[z >= 0]
                if key
                not in ["rope", "swim", "resume", "wade", "tread", "down", "revive"]
                else []
            )
            stat = [
                round(float(v), 2)
                for v in ([np.median(z), max(z), len(z)] if len(z) else [0, 0, 0])
                + [d[n, j], dh[ix].max(), out[ix, 2].sum()]
            ]
            print(pre, armed, key, *stat, m["names"][idx[j]], K[n][2])
            result[str(armed) + ":" + key] = stat + [m["names"][idx[j]], K[n][2]]
    json.dump(result, open(pre + ".metrics", "w"))
    np.savez_compressed(pre + "-frame", d=d, h=dh, g=out)


if __name__ == "__main__":
    for prefix in sys.argv[1:]:
        measure(prefix)
