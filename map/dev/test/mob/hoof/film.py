"""渲染遊戲回放，左右同步、正交鏡頭和地坪鎖在同一個座標系。"""

import subprocess, sys
from functools import lru_cache
from art import View, Image, ImageFont, ImageDraw
from pathlib import Path
from scipy.ndimage import gaussian_filter1d

before, after, directory = sys.argv[1:4]


@lru_cache(None)
def font(sz):
    return ImageFont.truetype(
        "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc", sz, index=3
    )


def text(im, x, y, label, sz=21, col="#f1f3f3", align="lm"):
    ImageDraw.Draw(im).text((x, y), label, font=font(sz), fill=col, anchor=align)


for sp, name, skills, still in [
    ("deer", "野鹿", ["後蹬", "角頂"], [82, 225, 235, 253]),
    ("ibex", "岩羊", ["連頂", "下坡衝撞"], [91, 254, 264, 294]),
]:
    if len(sys.argv) > 4 and sp != sys.argv[4]:
        continue
    pair = [View(x + sp) for x in [before, after]]
    v = pair[1]
    assert (v.labels == pair[0].labels).all()
    path = Path(directory) / sp
    focus = gaussian_filter1d(v.origin, 1.05, axis=0)
    focus[:, 1] = 1.04 if sp == "deer" else 0.87
    ink = "#11202d"
    gold = "#ffcf81"
    sheet = Image.new("RGB", (1280, 4 * 400 + 60), ink)
    args = [
        "ffmpeg",
        "-v",
        "error",
        "-y",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "-s",
        "1280x492",
        "-r",
        "60",
        "-i",
        "-",
        "-an",
        "-c:v",
        "libx264",
        "-preset",
        "fast",
        "-threads",
        "3",
        "-crf",
        "16",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        str(path) + ".mp4",
    ]
    with subprocess.Popen(args, stdin=subprocess.PIPE) as enc:
        for i, row in enumerate(v.rows):
            k = row[0]
            move = skills[int(i >= (153 if sp == "deer" else 168))]
            tag = {
                "stand": "待機",
                "ready": "準備",
                "wind": "蓄力",
                "strike": "出手",
                "recover": "收勢",
                "exit": "接回追擊",
                "chase": "銜接",
            }[k.split("_")[-1]]
            im = Image.new("RGB", (1280, 492), ink)
            text(im, 22, 27, "修前　正式站 229604cf", 23)
            text(im, 663, 27, "修後　" + name + " ‧ 依實際位移換蹄", 23, gold)
            for n, b in enumerate(pair):
                p = b.draw(
                    i, 638, 380, -1.38, 0.118, 155 if sp == "deer" else 184, focus[i]
                )
                im.paste(p, (n * 642, 55))
            text(im, 22, 461, move + "　" + tag, 22, gold)
            text(im, 640, 461, "對照蹄尖與地面格線", 20, "#c5d4db", "mm")
            text(im, 1259, 461, f"60 Hz    /    第 {i:03} 格", 20, "#c5d4db", "rm")
            enc.stdin.write(im.tobytes())
            if i in still:
                y = still.index(i) * 400 + 60
                if i == still[0]:
                    sheet.paste(im.crop((0, 0, 1280, 54)), (0, 0))
                sheet.paste(im.crop((0, 55, 1280, 435)), (0, y))
                ImageDraw.Draw(sheet).rounded_rectangle(
                    (12, y + 10, 204, y + 48), 6, ink
                )
                text(sheet, 24, y + 28, f"{move}　{tag}  {i:03}", 17, gold)
        enc.stdin.close()
        if enc.wait():
            raise RuntimeError(sp)
    sheet.save(str(path) + ".jpg", quality=91)
