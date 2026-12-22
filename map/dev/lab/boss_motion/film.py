"""實際每格骨架與貼圖的同鏡位投影。兩側共用根節點軌跡，不各自裁剪或調速。"""

from draw import *
from scipy.ndimage import gaussian_filter1d
import subprocess
from functools import lru_cache

base, after, directory = sys.argv[1:4]
cat = base.startswith("C")
views = [View(base), View(after)]
v = views[0]
tag = "lynx" if cat else "marsh"
name = "夜鉤猞" if cat else "沼背獸"
path = Path(directory) / tag


@lru_cache(None)
def font(size):
    return ImageFont.truetype(
        "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc", size, index=3
    )


gold = "#f5cc84"
ink = "#132334"


def caption(im, x, y, s, c="#faf7ee", size=22, anchor="lm"):
    ImageDraw.Draw(im).text((x, y), s, font=font(size), fill=c, anchor=anchor)


def section(a, b, label, yaw, scale, frames):
    indices = np.arange(a, b)
    centers = v.world[a:b, :, :3, 3][:, [1, v.names.index("chest")]].mean(1)
    centers = gaussian_filter1d(centers, 3, axis=0, mode="nearest")
    centers[:, 1] = gaussian_filter1d(centers[:, 1], 6)
    centers[:, 1] = np.maximum(centers[:, 1] - 0.11, 1.36 if cat else 0.82)
    for f, c in zip(indices, centers):
        yield int(f), label, yaw, scale, c, f in frames


segments = (
    [
        (0, 92, "躍下落地　看前掌承重與肩背", 1.25, 83, [35]),
        (1080, 1182, "飛撲　看前腿伸展與後腳收回", 1.53, 85, [1131]),
        (1207, 1274, "轉身揮爪　看肩膀帶動背部", 2.03, 96, [1236]),
        (1299, 1380, "受擊與失衡　看頭頸回彈", 2.27, 93, [1352]),
    ]
    if cat
    else [
        (895, 1041, "衝撞　看起跑收掌與落地煞停", 1.45, 122, [945]),
        (1066, 1151, "向後甩尾　看尾根與尾梢的先後", 0.57, 117, [1111]),
        (1176, 1245, "後蹬　看後腿收起再蹬出", 1.31, 131, [1205]),
        (1308, 1373, "失衡　看身體側傾與回穩", 2.21, 139, []),
    ]
)
shots = [x for seq in segments for x in section(*seq)]
if not cat:
    shore = [View("B0"), View(sys.argv[4])]
    bank0 = shore[0]
    centers = gaussian_filter1d(
        bank0.world[155:242, :, :3, 3][:, [1, 10]].mean(1), 4, axis=0
    )
    shots = [
        (155 + j, "攀上斜岸　看左右掌交替撐地", 0.035, 115, c, j == 57)
        for j, c in enumerate(centers)
    ] + shots
w, h = 640, 368


def frame(f, label, yaw, scale, c, still):
    row = Image.new("RGB", (2 * w, h + 86), ink)
    bankshot = not cat and f < 300
    for j, m in enumerate(shore if bankshot else views):
        a = m.draw(
            f,
            w * 2,
            h * 2,
            yaw,
            0.38 if bankshot else (0.47 if not cat and 1066 <= f < 1151 else 0.215),
            scale * 2,
            c,
        ).resize((w - 2, h), Image.Resampling.LANCZOS)
        row.paste(a, (w * j + 1, 44))
        caption(
            row, w * j + 24, 21, "修後" if j else "修前", gold if j else "#ffffff", 24
        )
        caption(row, w * j + w - 24, 21, name, "#c6d6dc", 19, "rm")
    caption(row, 24, h + 64, label, gold, 21)
    caption(row, w * 2 - 24, h + 64, "第 %04d 格   /   60 Hz" % f, "#adc0cb", 18, "rm")
    return row


stills = Image.new("RGB", (w * 2, (h + 86) * 4), ink)
preview = "--preview" in sys.argv
if not preview:
    ff = subprocess.Popen(
        [
            "ffmpeg",
            "-loglevel",
            "error",
            "-y",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgb24",
            "-r",
            "60",
            "-s",
            "1280x454",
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
        ],
        stdin=subprocess.PIPE,
    )
j = 0
for shot in shots:
    if preview and not shot[-1]:
        continue
    im = frame(*shot)
    if shot[-1]:
        stills.paste(im, (0, (h + 86) * j))
        j += 1
    if not preview:
        ff.stdin.write(im.tobytes())
stills.save(str(path) + ".jpg", quality=92)
stills.resize((800, 1135)).save(tag + "-proof.jpg", quality=90)
if not preview:
    ff.stdin.close()
    assert ff.wait() == 0
