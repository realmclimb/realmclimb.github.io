"""實際每格骨架與貼圖的同鏡位投影。兩側共用鏡位，不各自裁剪或調速。互推段保留各自實際位移。"""

from draw import *
from scipy.ndimage import gaussian_filter1d
import subprocess
from functools import lru_cache

base, after, directory = sys.argv[1:4]
cat = base.startswith("C")
production = base == ("CP" if cat else "DP")
if not production:
    raise ValueError("請使用正式站 CP 或 v0.19 候選 DP")
title = "修前　正式站 229604cf" if cat else "修前　v0.19 候選 10413e0e"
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


def section(pair, a, b, label, yaw, scale, frames):
    v = pair[0]
    indices = np.arange(a, b)
    centers = v.world[a:b, :, :3, 3][:, [1, v.names.index("chest")]].mean(1)
    centers = gaussian_filter1d(centers, 3, axis=0, mode="nearest")
    centers[:, 1] = gaussian_filter1d(centers[:, 1], 6)
    if not cat and b <= 121:
        if scale > 140:
            centers[:, 0] += 0.53
        centers[:, 1] -= 0.08
    else:
        centers[:, 1] = np.maximum(centers[:, 1] - 0.11, 1.36 if cat else 0.82)
    if cat and pair is push:
        centers[:] = [0, 1.37, -1.4]
    for f, c in zip(indices, centers):
        yield int(f), label, yaw, scale, c, pair, f in frames


def compare(a, b):
    assert Path(a + ".logic").read_bytes() == Path(b + ".logic").read_bytes()
    return [View(a), View(b)]


if cat:
    near = compare(*sys.argv[4:6])
    push = [View(k) for k in sys.argv[6:8]]
    logs = [json.load(open(k + ".logic")) for k in sys.argv[6:8]]
    assert logs[0][:25] == logs[1][:25]
    assert max(row[12] - row[15] for row in logs[1][25:48]) < 1e-5
    segments = [
        (push, 12, 95, "近身互推　腳下黃圈是玩家位置，留意誰在退讓", 1.42, 86, [38]),
        (views, 1084, 1181, "飛撲　看後掌落地後有沒有往後拖", 1.53, 85, [1150]),
        (near, 850, 905, "近身飛撲　落地被擠退時補一步", -0.92, 85, [878]),
        (views, 1203, 1272, "轉身揮爪　看右肩和胸側毛皮", 2.03, 99, [1236]),
    ]
else:
    shore = compare(*sys.argv[4:6])
    segments = [
        (shore, 18, 121, "低水位上岸　看前掌換步、後腳蹬岸", 0.035, 121, [92]),
        (shore, 66, 121, "近看換掌　坡面參考格每格二十五公分", -0.53, 182, [87]),
        (views, 1167, 1251, "後蹬　看前肘接重與鼻端離地", 1.31, 139, [1204]),
        (views, 1177, 1246, "後蹬側面　看背脊起伏與回落", 4.46, 136, [1209]),
    ]
# 影片的每一格都要在同一位置、同一招式拍點。沼背獸死亡時的左右抽選不入鏡。
for pair, a, b, *_ in segments:
    if pair is views:
        left, right = [json.load(open(n + ".logic")) for n in (base, after)]
        assert left[a:b] == right[a:b]
shots = [x for seq in segments for x in section(*seq)]
w, h = 640, 368


def frame(f, label, yaw, scale, c, pair, still):
    row = Image.new("RGB", (2 * w, h + 86), ink)
    bankshot = not cat and f < 300
    for j, m in enumerate(pair):
        a = m.draw(
            f,
            w * 3 // 2,
            h * 3 // 2,
            yaw,
            (0.19 if scale > 140 else 0.38)
            if bankshot
            else (0.47 if not cat and 1066 <= f < 1151 else 0.215),
            scale * 1.5,
            c,
        ).resize((w - 2, h), Image.Resampling.LANCZOS)
        if cat and pair is push and f >= 25:
            # 同一正交基底，投影本端的角色膠囊足跡。
            x, y = logs[j][f][-2:]
            side = np.array([np.cos(yaw), 0, -np.sin(yaw)])
            cam = np.array(
                [
                    np.sin(yaw) * np.cos(0.215),
                    np.sin(0.215),
                    np.cos(yaw) * np.cos(0.215),
                ]
            )
            angles = np.linspace(0, 2 * np.pi, 60)
            xyz = np.stack(
                [
                    x - 600 + 0.36 * np.cos(angles),
                    np.zeros_like(angles),
                    550 - y + 0.36 * np.sin(angles),
                ],
                axis=1,
            )
            plane = (xyz - c) @ np.stack(
                [side, np.cross(side, cam)], axis=1
            ) * scale + [w / 2, h / 2]
            ring = [tuple(point) for point in plane]
            draw = ImageDraw.Draw(a)
            draw.line(ring, fill="#51432b", width=5)
            draw.line(ring, fill="#ffdc7b", width=3)
        row.paste(a, (w * j + 1, 44))
        caption(
            row,
            w * j + 24,
            21,
            "修後　首領動作第三版" if j else title,
            gold if j else "#ffffff",
            24,
        )
        caption(row, w * j + w - 24, 21, name, "#c6d6dc", 19, "rm")
    caption(row, 24, h + 64, label, gold, 21)
    caption(row, w * 2 - 24, h + 64, "第 %04d 格   /   60 Hz" % f, "#adc0cb", 18, "rm")
    return row


rows = sum(int(x[-1]) for x in shots)
stills = Image.new("RGB", (w * 2, (h + 86) * rows), ink)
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
stills.resize((800, 284 * rows)).save(tag + "-proof.jpg", quality=90)
if not preview:
    ff.stdin.close()
    assert ff.wait() == 0
