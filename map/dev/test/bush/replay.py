"""從地圖根目錄重播 SB，需先以 field.mjs 取得 field.json。"""

import os, shutil, sys, subprocess, tempfile
from io import BytesIO
import numpy as np
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright
import base64, json, http.server, threading

here = Path(__file__).resolve().parent
root = here.parents[2]
base = sys.argv[1] if len(sys.argv) > 1 else "new"
assert base in ("new", "old")
near = "near" in sys.argv[3:]
fields = {}
for tier in (["low", "mid", "high", "extreme"] if near else [""]):
    fields[tier] = json.loads(
        Path(tier + "-near.json" if tier else "field.json").read_text()
    )
ref = (
    "cdf9b5b6240b5bf8a1ae0ac52dff961a7b3a8a51"
    if near
    else "96954cacaebe1abae46c17ac834278cec1c08b25"
)


def original(name):
    return subprocess.check_output(["git", "show", ref + ":map/m/" + name], cwd=root)


if len(sys.argv) > 2:
    output = Path(sys.argv[2]).resolve()
    output.mkdir(exist_ok=True)
tmp = tempfile.TemporaryDirectory()
os.chdir(tmp.name)
for name in (
    "cc/meshopt_decoder.js",
    "dev/render/cover.png",
    "dev/render/surfaces.mjs",
    "dev/render/basis/worker.js",
    "dev/render/basis/basis_transcoder.js",
    "dev/render/basis/basis_transcoder.wasm",
    "dev/render/detail.mjs",
    "dev/render/visibility206.mjs",
    "dev/render/landscape.mjs",
    "index.html",
):
    dest = Path(name)
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root / name, dest)
three = Path("node_modules/three/build/three.js")
three.parent.mkdir(parents=True)
shutil.copyfile(
    subprocess.check_output(
        ["node", "-p", "require.resolve('three/build/three.js')"], cwd=root, text=True
    ).strip(),
    three,
)
Path(base, "hqx").mkdir(parents=True)
for f in (root / "m/hqx").glob("SBc*"):
    out = Path(base, "hqx", f.name)
    if base == "old" and f.suffix == ".jpg":
        out.write_bytes(original("hqx/" + f.name))
    else:
        out.symlink_to(f)
if near:
    Path(base, "hq").symlink_to(root / "m/hq")
    Path("ktx").symlink_to(root / "m/ktx")
    Path(base, "low").symlink_to(root / "m/low")
    packed = json.loads(
        original("ktx/index.json")
        if base == "old"
        else (root / "m/ktx/index.json").read_bytes()
    )
    half = json.loads(
        original("low/index.json")
        if base == "old"
        else (root / "m/low/index.json").read_bytes()
    )
    for tier, info in fields.items():
        info.update(tier=tier, packed=packed, half=half)
for name in ("SB", "SBf", "SBn", "SBc"):
    for ext in (".bin", ".json", "_0.jpg", "_1.jpg"):
        f = Path(name + ext)
        if base == "old":
            if not near and f.name == "SBf_1.jpg":
                continue
            (Path(base) / f).write_bytes(original(f.name))
        else:
            (Path(base) / f).symlink_to(root / "m" / f)
    for i in (0, 1):
        if base == "new" and name in ("SB", "SBf"):
            side = 1024 if name == "SB" else 512
            assert Image.open(Path(base) / f"{name}_{i}.jpg").size == (side, side)

s = http.server.ThreadingHTTPServer(
    ("127.0.0.1", 0), http.server.SimpleHTTPRequestHandler
)
threading.Thread(target=s.serve_forever, daemon=True).start()
with sync_playwright() as pw:
    b = pw.chromium.launch(
        executable_path="/usr/bin/chromium",
        args=["--enable-unsafe-swiftshader"],
    )
    p = b.new_page()
    p.on("console", lambda m: print(m.text[:500]) if m.type == "error" else None)
    Path("base.html").write_text(
        '<link rel=icon href=data:,><script src="node_modules/three/build/three.js"></script><script src="cc/meshopt_decoder.js"></script>'
    )
    p.goto("http://127.0.0.1:%d/base.html" % s.server_port)
    html = Path("index.html").read_text()
    src = (
        html[html.index("function s1Geo(") : html.index("// 樹木近身維持")]
        + html[html.index("function cvMat(") : html.index("// 12-15 出生點")]
        + html[html.index("function coverSize(") : html.index("function placeCover(")]
    )
    land = Path("dev/render/landscape.mjs").read_text()
    src += land[: land.index("// 平原遠端")].replace(
        "import.meta.url", 'new URL("dev/render/landscape.mjs",location.href)'
    )
    js = (here / "view.js").read_text().replace("/*src*/", src)

    def save(k, a, d, angle, zoom, w, h, el=0):
        code = p.evaluate("a=>shot(...a)", [a, d, angle, zoom, w, h, el])
        out = Path(base + k + ".png")
        out.write_bytes(base64.b64decode(code.split(",")[1]))
        if len(sys.argv) > 2:
            shutil.copyfile(out, output / out.name)

    if near:
        for tier, info in fields.items():
            p.reload()
            p.evaluate(js, [info, base])
            for i, (d, stats) in enumerate(info["views"]):
                layers = stats["draw" if base == "new" else "oldDraw"]
                assert layers
                save(tier + str(i), layers, d, 0, 1, 1920, 1080)
                im = Image.open(base + tier + str(i) + ".png")
                assert im.getchannel("A").getbbox()
            if tier == "mid":
                save("macro", [[2, 1]], 6, 0, 4, 1050, 830)
                for back in [False, True]:
                    vals = []
                    for active in [False, True]:
                        p.reload()
                        p.evaluate(js, [dict(info, leaf_on=active), base])
                        pic = p.evaluate(
                            "a=>shot(...a)", [[[2, 1]], 6, 0, 1, 440, 380, 0, back]
                        )

                        px = np.array(
                            Image.open(BytesIO(base64.b64decode(pic.split(",")[1])))
                        )
                        vals.append(px[px[:, :, 3] > 127, :3].astype(float))
                    delta = vals[1] - vals[0]
                    print("逆光" if back else "順光", delta.mean(), delta.max())
                    if base == "new":
                        assert 0 < delta.mean() < 6 and delta.max() <= 13
    else:
        info = fields[""]
        p.evaluate(js, [info, base])
        if len(sys.argv) > 2:
            for i, (d, *g, c) in enumerate(info["views"]):
                layers = []
                height = info["heights"][i]
                scale = info["target"]["s"]
                dist = (d * d + max(0, height - scale) ** 2) ** 0.5
                for j, edge in enumerate(g):
                    w = min(7, 0.115 * edge)
                    if dist >= edge + w:
                        continue
                    if dist <= edge - w:
                        layers = [[j, 1]]
                    else:
                        q = (dist - edge + w) / (w * 2)
                        layers = [[j, -q], [j + 1, q]]
                    break
                if not layers:
                    layers = [[4, 1]]
                print(d, layers, flush=True)
                save(str(i), layers, d, 0, 1, 1920, 1080)
            for i in [2, 3, 4]:
                save("z" + str(i), [[i, 1]], 40, 0, 27, 940, 720)
        for i, d in [(2, 78), (3, 105)]:
            for j in range(11):
                a = (
                    [[i, 1]]
                    if j == 0
                    else [[i + 1, 1]] if j == 10 else [[i, -j / 10], [i + 1, j / 10]]
                )
                save("blend%d_%d" % (i, j), a, d, 0, d * 0.15, 320, 320)
        for j in range(24):
            for i in [2, 3, 4]:
                save(
                    "t%d_%d" % (j, i),
                    [[i, 1]],
                    70,
                    j % 12 * 30,
                    17,
                    384,
                    384,
                    8 if j < 12 else 25,
                )

s.shutdown()
s.server_close()
if near:
    os.chdir(here)
    tmp.cleanup()
    sys.exit(0)


# 兩種獨立的剪影檢查。投影總量和外輪廓都要通過，另輸出含葉間孔隙的逐像素差。
def polar(mask):
    y, x = np.where(mask)
    x = x + 0.5 - mask.shape[1] / 2
    y = y + 0.5 - mask.shape[0] / 2
    bins = np.floor(np.degrees(np.arctan2(y, x)) + 180).astype(int) % 360
    r = np.zeros(360)
    np.maximum.at(r, bins, np.hypot(x, y))
    return r


def sample(file):
    a = np.array(Image.open(file))
    mask = a[:, :, 3] > 127
    assert mask.sum() > 600 and not (mask[[0, -1], :].any() or mask[:, [0, -1]].any())
    return mask, a[mask, :3].mean(0)


for i in [2, 3]:
    rows = []
    for j in range(24):
        (x, c), (y, d) = [sample(f"{base}t{j}_{k}.png") for k in [i, i + 1]]
        rows.append(
            [
                100 * abs(x.sum() - y.sum()) / x.sum(),
                100 * abs(polar(x) - polar(y)).sum() / polar(x).sum(),
                abs(c - d).mean(),
                100 * (x ^ y).sum() / (x | y).sum(),
            ]
        )
    peak = np.max(rows, 0)
    print(
        "投影面積差%、外輪廓差%、平均色差、含孔隙不重合% ",
        i,
        "平均",
        np.mean(rows, 0),
        "最大",
        peak,
    )
    colors = np.array([sample(f"{base}blend{i}_{j}.png")[1] for j in range(11)])
    step = abs(np.diff(colors, axis=0)).mean(1).max()
    print("交疊相鄰色差", step)
    if base == "new":
        assert peak[0] <= 3 and peak[1] <= 3 and peak[2] <= 4 and step <= 4
        assert np.mean(rows, 0)[3] <= 3

os.chdir(here)
tmp.cleanup()
