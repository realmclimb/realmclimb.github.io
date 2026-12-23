"""在重播資料夾用實際蒙皮逐三角面查劍身。先編譯 base_blade.cpp 為 blade.so。"""

from base_measure import read
import sys, ctypes as c, numpy as np


def intersections(pre):
    a, m, K = read(pre)
    ids = [
        i
        for i, k in enumerate(K)
        if k[0] == 1
        and k[1] not in ("swim", "tread", "resume", "shore", "wade", "beach")
    ]
    a = a[ids]
    sw = m["sword"][0]
    verts = np.array(m["xyz"]).reshape(-1, 3)
    skin = np.array(m["si"]).reshape(-1, 4)
    wt = np.array(m["sw"]).reshape(-1, 4)
    wt /= wt.sum(1, keepdims=True)
    body = np.array(m["idx"]).reshape(-1, 3)
    mat = a[:, : len(m["names"])] @ np.array(m["inv"]).reshape(-1, 4, 4).transpose(
        0, 2, 1
    )

    def group(n):
        if n.startswith("RightHand"):
            return 0
        if "Arm" in n or "Hand" in n:
            return 1 if n.startswith("Left") else 2
        if "Leg" in n or "Foot" in n or "Toe" in n:
            return 3 if n.startswith("Left") else 4
        return 5 if "Head" in n or "Neck" in n else 6

    g = np.array([group(n) for n in m["names"]])[
        skin[np.arange(len(skin)), wt.argmax(1)]
    ][body]
    g = np.where(g[:, 1] == g[:, 2], g[:, 1], g[:, 0])
    xyz = np.array(sw["xyz"]).reshape(-1, 4)
    xyz[:, 3] = 1
    sword = (xyz @ np.array(sw["mat"]).reshape(4, 4))[:, :3]
    faces = np.array(sw["idx"]).reshape(-1, 3)
    typ = (sword[faces, 1].mean(1) > 0.16).astype(int)
    out = np.zeros((len(a), 32, 32), "i")
    keep = []

    def ptr(x, d="i"):
        r = np.ascontiguousarray(x, d)
        keep.append(r)
        return c.c_void_p(r.ctypes.data)

    c.CDLL("./blade.so").run(
        len(a),
        len(verts) + len(sword),
        len(body),
        mat.shape[1] + 1,
        ptr(np.concatenate((mat, a[:, -2:-1]), axis=1), "f"),
        ptr(np.vstack((verts, sword)), "f"),
        ptr(np.vstack((skin, np.full((len(sword), 4), mat.shape[1])))),
        ptr(np.vstack((wt, np.tile([1, 0, 0, 0], (len(sword), 1)))), "f"),
        ptr(g),
        ptr(body),
        len(sword),
        len(faces),
        ptr(typ),
        ptr(faces),
        ptr(out),
    )
    full = np.zeros((len(K), 7, 2), "i")
    full[ids] = out[:, :7, :2]
    np.save(pre + "-blade", full)
    for g in range(1, 7):
        for part in range(2):
            marks = np.where(full[:, g, part] > 0)[0]
            if len(marks):
                print(
                    pre,
                    g,
                    part,
                    len(marks),
                    " ".join(K[i][1] + str(K[i][2]) for i in marks[:16]),
                    flush=True,
                )


if __name__ == "__main__":
    for p in sys.argv[1:]:
        intersections(p)
