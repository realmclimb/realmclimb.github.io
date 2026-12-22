"""60 Hz 真實骨架和蒙皮回放。"""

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
