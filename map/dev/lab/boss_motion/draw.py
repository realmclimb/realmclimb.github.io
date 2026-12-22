from geometry import *
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from ctypes import CDLL, c_void_p

lib = CDLL("./draw.so")


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


class View(Motion):
    def __init__(self, base):
        super().__init__(base)
        self.t = np.array(Image.open(base + ".tex").convert("RGB"))
        self.groups = np.unique(np.round(self.pos, 4), axis=0, return_inverse=True)[
            1
        ].reshape(-1)
        self.idx = self.groups[self.tri].flatten()

    def draw(
        self, i, w=420, h=300, yaw=1.17, el=0.22, scale=68, focus=None, texture=True
    ):
        p = self.points(i).astype("f")
        if focus is None:
            focus = np.array(
                [
                    (p[:, 0].min() + p[:, 0].max()) * 0.5,
                    (p[:, 1].min() + p[:, 1].max()) * 0.5,
                    (p[:, 2].min() + p[:, 2].max()) * 0.5,
                ]
            )
        cam = np.array([np.sin(yaw) * np.cos(el), np.sin(el), np.cos(yaw) * np.cos(el)])
        side = np.array([np.cos(yaw), 0, -np.sin(yaw)])
        rot = np.stack([side, np.cross(side, cam), cam], axis=1)
        q = (p - focus) @ rot * scale + [w / 2, h / 2, 0]
        a, b, c = p[self.tri].transpose(1, 0, 2)
        normal = np.cross(b - a, c - a)
        N = unit(
            np.stack(
                [np.bincount(self.idx, weights=np.repeat(d, 3)) for d in normal.T],
                axis=1,
            )[self.groups]
        )
        light = unit(0.53 * cam - 0.64 * side + np.array([0, 1, 0]))
        tint = (0.72 + 0.60 * np.maximum(N @ light, 0) + 0.15 * N[:, 1])[
            :, None
        ] + np.maximum(0, -N @ cam + 0.35)[:, None] * [0.12, 0.2, 0.28]
        bg = np.zeros((h, w, 3), "uint8")
        bg[:] = np.linspace([137, 165, 178], [218, 209, 181], h)[:, None, :]
        if el > 0.04 and el < 1.3 and not self.labels[i].startswith("bank"):
            # 世界座標一公尺參考線。用同一地坪看接掌、騰空與轉向。
            mask = Image.new("L", (w, h))
            draw = ImageDraw.Draw(mask)
            center = np.array([focus[0], 0, focus[2]])

            def project(point):
                return tuple(((point - focus) @ rot * scale + [w / 2, h / 2, 0])[:2])

            for u in range(-17, 18):
                x, z = round(center[0]) + u, round(center[2]) + u
                draw.line(
                    [project([x, 0, center[2] - 20]), project([x, 0, center[2] + 20])],
                    19,
                    width=1,
                )
                draw.line(
                    [project([center[0] - 20, 0, z]), project([center[0] + 20, 0, z])],
                    19,
                    width=1,
                )
            mask = np.array(mask)
            bg[:] = (bg.astype("f") * (1 - mask[:, :, None] / 255)).astype("uint8")
            s = Image.new("L", (w, h))
            d = ImageDraw.Draw(s)
            for j, name in enumerate(self.names):
                if not name.startswith(
                    (
                        "hips",
                        "chest",
                        "frontHorselink",
                        "rearHorselink",
                        "head",
                        "tail2",
                    )
                ):
                    continue
                pos = self.world[i, j, :3, 3].copy()
                y = max(0, pos[1])
                pos[1] = 0
                x, z = project(pos)
                rad = (0.38 if "link" in name else 0.86) * scale
                d.ellipse(
                    (x - rad, z - rad * 0.31, x + rad, z + rad * 0.31),
                    int(94 / (1 + y * y)),
                )
            bg[:] = (
                bg.astype("f")
                * (
                    1
                    - np.array(s.filter(ImageFilter.GaussianBlur(scale * 0.16)))[
                        :, :, None
                    ]
                    / 255
                )
            ).astype("uint8")

        def ptr(a):
            return c_void_p(a.ctypes.data)

        rgb = self.t if texture else np.full((1, 1, 3), 165, "uint8")
        dep = np.full((h, w), -1e6, "f")
        q = np.ascontiguousarray(q, "f")
        tint = np.ascontiguousarray(tint, "f")
        lib.paint(
            w,
            h,
            len(self.tri),
            ptr(self.tri),
            ptr(q),
            ptr(tint),
            ptr(self.uv),
            rgb.shape[1],
            rgb.shape[0],
            ptr(rgb),
            ptr(bg),
            ptr(dep),
        )
        return Image.fromarray(bg)


if __name__ == "__main__":
    v = View(sys.argv[1])
    f = list(map(int, sys.argv[2:]))
    out = Image.new("RGB", (4 * 300, 200 * ((len(f) + 3) // 4)))
    for j, i in enumerate(f):
        a = v.draw(i, 300, 200, -v.rows[i][4] + 1.62, 0.17, 52, texture=True)
        ImageDraw.Draw(a).text((6, 5), str(i), "black")
        out.paste(a, (j % 4 * 300, j // 4 * 200))
    out.save(sys.argv[1] + "-pose.jpg", quality=91)
