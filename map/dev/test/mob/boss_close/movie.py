"""以首領舞台擷取檔輸出同機位影片。工作目錄須含 draw.so、marsh_ground.json。"""

from pathlib import Path
import sys, subprocess

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "lab/boss_motion"))
from draw import View, np, Image, ImageFont, ImageDraw
from scipy.ndimage import gaussian_filter1d

target = Path(sys.argv[1])
fonts = [
    ImageFont.truetype("/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc", i, index=3) for i in (19, 23)
]
shots = {
    "lynx": [
        ("C", 1197, 1280, 1.24, 0.2, "夜鉤猱　轉爪"),
        ("C", 1206, 1274, -1.21, 0.42, "轉爪　肩背近景"),
        ("C", 1290, 1395, 1.43, 0.22, "夜鉤猱　受擊與失衡"),
        ("C", 1395, 1534, 1.87, 0.31, "夜鉤猱　倒下"),
    ],
    "marsh": [
        ("B", 0, 121, 0.31, 0.26, "沼背獸　低水位上岸"),
        ("B", 70, 121, -0.25, 0.11, "低潮　換掌近景"),
        ("S", 16, 161, 1.31, 0.22, "沼背獸　後退與停步"),
        ("S", 161, 369, 1.52, 0.55, "沼背獸　原地轉向與折返"),
        ("S", 369, 495, 1.49, 0.34, "沼背獸　解卡轉向"),
        ("D", 1260, 1365, 1.36, 0.20, "沼背獸　受擊與失衡"),
        ("D", 1365, 1502, 1.54, 0.26, "沼背獸　倒下"),
    ],
}
if "--handoffs" in sys.argv:
    shots = {
        "paws": [
            ("C", 1197, 1280, 1.28, 0.17, "夜鉤猱　轉爪"),
            ("C", 1222, 1257, -1.17, 0.16, "左前掌　接觸近景"),
            ("C", 1394, 1520, 1.83, 0.19, "夜鉤猱　側倒與翻身"),
            ("C", 1440, 1490, 1.5, 0.12, "右前掌　接觸近景"),
            ("X", 1675, 1828, 1.4, 0.28, "夜鉤猱　追擊、轉爪、中斷與再追擊"),
            ("D", 1360, 1505, 1.53, 0.19, "沼背獸　倒下"),
            ("Y", 1772, 1924, -1.25, 0.24, "沼背獸　追擊、後蹬、中斷與再追擊"),
        ],
        "bank": [
            ("B", 0, 121, 0.31, 0.26, "沼背獸　低潮上岸"),
            ("B", 65, 121, -0.25, 0.11, "低潮　換掌近景"),
            ("W", 0, 420, 0.38, 0.38, "沼背獸　下水、涉水與上岸"),
        ],
    }
for kind in (shots if "--handoffs" in sys.argv else sys.argv[2:]):
    if "--handoffs" in sys.argv and len(sys.argv) > 3 and kind not in sys.argv[3:]:
        continue
    out = subprocess.Popen(
        [
            "ffmpeg",
            "-loglevel",
            "error",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgb24",
            "-s",
            "1280x480",
            "-r",
            "30",
            "-i",
            "-",
            "-c:v",
            "libx264",
            "-threads",
            "3",
            "-crf",
            "17",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            str(target / (kind + ".mp4")),
        ],
        stdin=subprocess.PIPE,
    )
    for key, start, stop, yaw, pitch, title in shots[kind]:
        views = [View(key + j) for j in ["0", "1" if "--handoffs" in sys.argv else "8"]]
        line = views[0].origin[start:stop].copy()
        line[:, 1] = 1.39 if key in "CX" else 0.77
        if key in "BW":
            line[:, 1] = views[0].origin[start:stop, 1] + 0.6
        if "前掌" in title:
            joint = "frontHorselink" + ("L" if "左" in title else "R")
            line = views[0].world[start:stop, views[0].names.index(joint), :3, 3].copy()
            line[:, 1] = 0.48
        if "肩背" in title:
            line = views[0].world[start:stop, views[0].names.index("chest"), :3, 3].copy()
        line = gaussian_filter1d(line, 5, axis=0)
        scale = (
            245
            if "前掌" in title
            else 194 if "肩背" in title else 94 if key in "CX" else 210 if "近景" in title else 133
        )
        for j, i in enumerate(range(start, stop)):
            frame = Image.new("RGB", (1280, 480), "#10212b")
            g = ImageDraw.Draw(frame)
            g.text((18, 23), title, font=fonts[1], anchor="lm")
            g.text((1254, 23), f"第 {i:04} 格     /     60 Hz     /     半速", font=fonts[0], anchor="rm")
            for k, v in enumerate(views):
                x = k * 642
                frame.paste(v.draw(i, 638, 390, yaw, pitch, scale, focus=line[j]), (x, 47))
                g.text(
                    (x + 18, 457),
                    [
                        "修前     558145b8" if "--handoffs" in sys.argv else "修前     178768ea",
                        "修後     astra/boss-close",
                    ][k],
                    font=fonts[0],
                    anchor="lm",
                    fill=["#f0d5a3", "#8aead5"][k],
                )
            out.stdin.write(frame.tobytes())
    out.stdin.close()
    assert out.wait() == 0
