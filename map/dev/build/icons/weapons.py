"""用遊戲裡的武器模型（dev/weapons/m）畫圖示，放進 ui/items.png：雙手劍、雙刀、弓、法杖。
在儲存庫根目錄執行 python3 map/dev/build/icons/weapons.py [預覽圖]；加 --apply 才寫入，寫完要重蓋版本章（stamp.py）。
武器模型改了就重跑一次。"""

import base64
import io
import json
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

import pack

MODELS = pack.MAP / "dev/weapons/m"
TYPES = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
BIG = 768


def load(name):
    d = json.loads((MODELS / f"{name}.json").read_text())
    raw = np.frombuffer(base64.b64decode(d["buffers"][0]["uri"].split(",")[1]), np.uint8)

    def read(i):
        a, view = d["accessors"][i], d["bufferViews"][d["accessors"][i]["bufferView"]]
        t, n = np.dtype(TYPES[a["componentType"]]), {"SCALAR": 1, "VEC2": 2, "VEC3": 3}[a["type"]]
        start, step = view.get("byteOffset", 0) + a.get("byteOffset", 0), view.get("byteStride") or t.itemsize * n
        at = start + np.arange(a["count"])[:, None] * step + np.arange(t.itemsize * n)
        out = raw[at].copy().view(t).astype(float)
        return np.maximum(out / np.iinfo(t).max, -1) if a.get("normalized") else out

    p, node = d["meshes"][0]["primitives"][0], d["nodes"][0]
    pos = read(p["attributes"]["POSITION"]) * np.array(node.get("scale", [1, 1, 1])) + np.array(node.get("translation", [0, 0, 0]))
    skin = np.asarray(Image.open(MODELS / f"{name}_c.jpg").convert("RGB")) / 255
    return pos, read(p["attributes"]["NORMAL"]), read(p["attributes"]["TEXCOORD_0"]), read(p["indices"]).astype(int).reshape(-1, 3), skin


def turn(axis, angle):
    c, s = np.cos(angle), np.sin(angle)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]] if axis == "y" else [[c, -s, 0], [s, c, 0], [0, 0, 1]])


def straighten(pos, keep):
    # 12-23 製作人：雙刀圖示不要彎彎的，接近直刀。刀身中線往回拉，刀寬不變。
    y = pos[:, 1]
    fit = np.polyfit(y, pos[:, 0], 3)
    pos = pos.copy()
    pos[:, 0] -= np.polyval(fit, y) * (1 - keep)
    return pos


def draw(parts, wide, bend=1, string=False):
    """parts：[(模型, 平面角, 自轉角)]，後面的疊在上面。wide：小圖看得清楚，寬度放大一點。"""
    made = []
    for name, angle, spin in parts:
        pos, normal, uv, faces, skin = load(name)
        if bend < 1:
            pos = straighten(pos, bend)
        m = turn("z", angle) @ turn("y", spin)
        made.append((pos * [wide, 1, wide] @ m.T, normal @ m.T, uv, faces, skin))
    every = np.vstack([o[0] for o in made])
    lo, hi = every.min(0), every.max(0)
    scale, mid = BIG * 0.93 / max(hi[0] - lo[0], hi[1] - lo[1]), (lo + hi) / 2
    depth = np.full((BIG, BIG), -1e9)
    color, normals = np.zeros((BIG, BIG, 3)), np.zeros((BIG, BIG, 3))
    hit, layer = np.zeros((BIG, BIG), bool), np.zeros((BIG, BIG), int)
    for q, (pos, normal, uv, faces, skin) in enumerate(made):
        X, Y, Z = (pos[:, 0] - mid[0]) * scale + BIG / 2, BIG / 2 - (pos[:, 1] - mid[1]) * scale, pos[:, 2] + q * 0.2
        for f in faces:
            x, y, z = X[f], Y[f], Z[f]
            d = (y[1] - y[2]) * (x[0] - x[2]) + (x[2] - x[1]) * (y[0] - y[2])
            box = np.s_[max(int(y.min()), 0) : int(y.max()) + 2, max(int(x.min()), 0) : int(x.max()) + 2]
            if abs(d) < 1e-9 or not hit[box].size:
                continue
            h, w = hit[box].shape
            gy, gx = np.mgrid[0:h, 0:w] + 0.5
            gy, gx = gy + box[0].start, gx + box[1].start
            a = ((y[1] - y[2]) * (gx - x[2]) + (x[2] - x[1]) * (gy - y[2])) / d
            b = ((y[2] - y[0]) * (gx - x[2]) + (x[0] - x[2]) * (gy - y[2])) / d
            c = 1 - a - b
            zz = a * z[0] + b * z[1] + c * z[2]
            m = (np.minimum(np.minimum(a, b), c) >= -1e-6) & (zz > depth[box])
            if not m.any():
                continue
            mix = np.stack([a[m], b[m], c[m]], 1)
            at = np.clip((mix @ uv[f] * skin.shape[0]).astype(int), 0, skin.shape[0] - 1)
            for grid, value in ((depth, zz[m]), (color, skin[at[:, 1], at[:, 0]]), (normals, mix @ normal[f]), (hit, True), (layer, q)):
                grid[box][m] = value
    normals /= np.linalg.norm(normals, axis=2, keepdims=True) + 1e-9
    light = lambda *d: np.clip(normals @ (np.array(d) / np.linalg.norm(d)), 0, 1)[..., None]
    gray = color.mean(2, keepdims=True)
    base = np.clip(gray + (color - gray) * 1.35, 0, 1) ** 0.78
    lit = base * (0.42 + 0.95 * light(-0.55, 0.65, 0.6)) + base * light(0.8, -0.3, 0.35) * [0.45, 0.35, 0.22]
    lit = lit + light(-0.35, 0.45, 0.85) ** 22 * 0.38 * np.array([1, 0.97, 0.88]) * np.clip(gray * 2.2, 0, 1)
    if len(made) > 1:  # 上面那把在下面那把留一圈影子
        top = Image.fromarray(((hit & (layer == 1)) * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(13)).filter(ImageFilter.GaussianBlur(5))
        lit = np.where((hit & (layer == 0))[..., None], lit * (1 - 0.6 * np.asarray(top)[..., None] / 255), lit)
    img = Image.fromarray((np.dstack([np.clip(lit, 0, 1), hit]) * 255).astype(np.uint8), "RGBA")
    if string:  # 弓弦：遊戲裡弦是另外畫的，圖示補一條
        ends = [((t[0] - mid[0]) * scale + BIG / 2, BIG / 2 - (t[1] - mid[1]) * scale) for t in (every[(every[:, 0] + every[:, 1]).argmax()], every[(every[:, 0] + every[:, 1]).argmin()])]
        under = Image.new("RGBA", img.size)
        ImageDraw.Draw(under).line(ends, fill=(238, 228, 204, 255), width=9)
        under.alpha_composite(img)
        img = under
    # 深色細邊：放在任何底色上都看得出外形
    edge = Image.new("RGBA", img.size, (24, 18, 16, 0))
    edge.putalpha(img.getchannel("A").filter(ImageFilter.MaxFilter(9)))
    edge.alpha_composite(img)
    return edge.resize((pack.SIZE,) * 2, Image.LANCZOS)


Q = np.pi / 4
ICONS = {
    "w:great": lambda: draw([("GS1", 3 * Q, 0)], 1.35),
    "w:twin": lambda: draw([("TW1", Q * 0.95, 0), ("TW1", -Q * 0.95, 0)], 1.45, bend=0.4),
    "w:bow": lambda: draw([("BOW1", -Q, 0)], 1.4, string=True),
    "w:staff": lambda: draw([("ST1", -Q, 0.3)], 1.5),
}

if __name__ == "__main__":
    module, atlas = pack.MAP / "dev/game/item_icons.mjs", pack.MAP / "ui/items.png"
    slots, sheet = pack.previous(module.read_text(encoding="utf-8"), atlas)
    row = Image.new("RGB", (5 * 200, 200), "#34404f")
    for i, (key, make) in enumerate(ICONS.items()):
        tile = make()
        n = slots.setdefault(key, len(slots))
        if n >= pack.SIDE**2:
            raise SystemExit("圖集已滿")
        sheet.paste(tile, pack.position(n))
        for j, side in enumerate((110, 44)):
            small = tile.resize((side, side), Image.LANCZOS)
            row.paste(small, (i * 200 + j * 120 + 6, 20), small)
    old = sheet.crop((0, 0, 96, 96)).resize((110, 110), Image.LANCZOS)
    row.paste(old, (806, 20), old)
    for a in sys.argv[1:]:
        if a != "--apply":
            row.save(a)
    if "--apply" in sys.argv:
        out = io.BytesIO()
        sheet.save(out, format="PNG", optimize=True)
        code = pack.connect(module.read_text(encoding="utf-8"), slots, out.getvalue()).encode()
        pack.write(atlas, out.getvalue())
        pack.write(module, code)
