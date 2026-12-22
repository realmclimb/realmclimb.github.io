"""60 Hz 骨架與實際蒙皮。全部位移使用公尺，不把穿地的點當作接觸。"""

import json, numpy as np, sys
from scipy.spatial.transform import Rotation as R
from pathlib import Path


class Motion:
    def __init__(self, base):
        self.raw = a = json.load(open(base + ".mesh"))
        self.names = n = a["names"]
        self.parents = np.array(a["parents"])
        self.rows = json.load(open(base + ".jsn"))
        self.labels = np.array([r[0] for r in self.rows])
        self.world = w = (
            np.fromfile(base + ".bin", "f")
            .reshape(-1, len(n), 4, 4)
            .transpose(0, 1, 3, 2)
        )
        self.scale = np.linalg.norm(w[:, 0, :3, 0], axis=-1)
        self.inv = np.array(a["inv"], dtype="f").reshape(-1, 4, 4).transpose(0, 2, 1)
        self.rest = np.linalg.inv(self.inv)
        self.skin = w @ self.inv
        self.pos = np.array(a["position"], "f")
        self.uv = np.array(a["uv"], "f")
        self.tri = np.array(a["index"], np.int32).reshape(-1, 3)
        self.si = np.array(a["skinIndex"], np.int32)
        self.sw = np.array(a["skinWeight"], "f")
        self.morph = np.array(a.get("morph", []), "f").reshape(-1, len(self.pos), 3)
        self.origin = np.array([r[1:4] for r in self.rows])
        self.bones = np.array(n)[self.si[np.arange(len(self.pos)), self.sw.argmax(1)]]

    def points(self, i):
        x = self.pos
        if len(self.morph):
            x = x + np.tensordot(np.array(self.rows[i][8], "f"), self.morph, axes=1)
        mats = np.einsum("ijkl,ij->ikl", self.skin[i, self.si, :3, :], self.sw)
        return np.einsum("ijk,ik->ij", mats[:, :, :3], x) + mats[:, :, 3]

    def rotation(self):
        w = self.world[:, :, :3, :3] / self.scale[:, None, None, None]
        local = w[:, self.parents].swapaxes(2, 3) @ w
        local[:, self.parents < 0] = np.eye(3)
        return R.from_matrix(local.reshape(-1, 3, 3)).as_quat().reshape(len(w), -1, 4)

    def check(self, base):
        if len(sys.argv) > 2:
            self.bones = Motion(sys.argv[2]).bones
        import re

        q = self.rotation()
        r = R.from_quat(q[1:].reshape(-1, 4)) * R.from_quat(q[:-1].reshape(-1, 4)).inv()
        dv = np.rad2deg(r.as_rotvec()).reshape(len(q) - 1, -1, 3)
        speed = np.linalg.norm(dv, axis=-1) * 60
        jump = np.linalg.norm(np.diff(dv, axis=0), axis=-1) * 60
        foot = [
            np.flatnonzero(
                [
                    bool(re.match("^" + end + "(Toe|Foot|Horselink).*" + side + "$", b))
                    for b in self.bones
                ]
            )
            for end in ["front", "rear"]
            for side in "LR"
        ]
        edges = np.unique(
            np.sort(
                np.concatenate([self.tri[:, [i, (i + 1) % 3]] for i in range(3)]),
                axis=1,
            ),
            axis=0,
        )
        u, v = edges.T
        rest = np.linalg.norm(self.pos[u] - self.pos[v], axis=1)
        torso = np.array(
            [
                bool(re.match("clavicle|frontUpr|spine|chest|neck|hips|pelvis", b))
                for b in self.bones
            ]
        )
        ok = (rest * self.scale[0] > 0.005) & (torso[u] | torso[v])
        u, v, rest = u[ok], v[ok], rest[ok]
        z = []
        slip = []
        ext = []
        height = []
        part = []
        old = None
        for i, tag in enumerate(self.labels):
            p = self.points(i)
            h = p[:, 1]
            if tag.startswith("bank"):
                h = h - bank(p[:, 0] + 600, 550 - p[:, 2])
            height.append(np.min(h))
            z.append(p[:, 1].mean(dtype="d"))
            ratio = np.linalg.norm(p[u] - p[v], axis=1) / (rest * self.scale[i])
            k = ratio.argmax()
            ext.append(
                [
                    np.partition(ratio, int(len(ratio) * 0.99))[int(len(ratio) * 0.99)],
                    ratio[k],
                    u[k],
                    v[k],
                ]
            )
            if i and not (tag.startswith("bank") and tag != self.labels[i - 1]):
                for ids in foot:
                    touched = ids[(abs(h[ids]) < 0.025) & (abs(prev[ids]) < 0.025)]
                    if len(touched) >= 3:
                        delta = (p[touched] - old[touched])[:, ::2]
                        slip.append([i, 1000 * np.linalg.norm(delta, axis=-1).mean()])
            old = p
            prev = h
        slip = np.array(slip)
        ext = np.array(ext)
        z = np.array(z)
        np.savez(
            base + ".npz", speed=speed, jump=jump, z=z, slip=slip, ext=ext, h=height
        )

        def continuous(mask, n):
            ok = mask[n:].copy()
            if self.labels[0].startswith("bank"):
                for t in range(1, n + 1):
                    ok &= self.labels[n:] == self.labels[n - t : len(mask) - t]
            return ok

        def report(key, mask):
            ids = np.flatnonzero(mask)
            if ids.size == 0:
                return
            s = slip[mask[slip[:, 0].astype(int)], 1]
            i, j = np.unravel_index(
                jump[continuous(mask, 2)].argmax(),
                (continuous(mask, 2).sum(), len(self.names)),
            )

            k = ids[ext[ids, 1].argmax()]

            def peak(v, n):
                idx = np.where(continuous(mask, n))[0]
                a = idx[v[idx].argmax()]
                return f"{v[a]:.1f}@{a + n}"

            print(
                key,
                *(np.round(np.percentile(s, [50, 95]), 2) if len(s) else ["-", "-"]),
                len(s),
                peak(speed.max(1), 1),
                peak(jump.max(1), 2),
                self.names[j],
                peak(abs(np.diff(z)) * 1000, 1),
                peak(abs(np.diff(z, 2)) * 1000, 2),
                round(ext[ids, 0].max(), 3),
                round(ext[k, 1], 2),
                k,
                *self.bones[ext[k, 2:].astype(int)],
                "minY",
                round(min(np.array(height)[ids]), 3),
            )

        report("ALL", np.ones(len(z), bool))
        for key in dict.fromkeys(self.labels):
            report(key, self.labels == key)


def bank(x, y):
    a = np.array(json.load(open("marsh_ground.json"))["banks"])
    i = (x - 665) / 2.5
    j = (y - 662.5) / 2.5
    u = i.astype(int)
    v = j.astype(int)
    s = i - u
    t = j - v
    return np.where(
        s + t <= 1,
        (1 - s - t) * a[v, u] + s * a[v, u + 1] + t * a[v + 1, u],
        (s + t - 1) * a[v + 1, u + 1] + (1 - t) * a[v, u + 1] + (1 - s) * a[v + 1, u],
    )


if __name__ == "__main__":
    Motion(sys.argv[1]).check(sys.argv[1])
