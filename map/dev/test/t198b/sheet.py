"""依瀏覽器合成畫面的時間戳挑四窗截圖，不調整畫面內容。"""

from pathlib import Path
import json, sys
from PIL import Image, ImageDraw, ImageFont

scene = Path(sys.argv[1])
out = Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
src = next(scene.glob("*.json"))
data = json.loads(src.read_text())
host = next(i for i, r in enumerate(data) if r.get("cut"))
r = data[host]
t = r["rejoin"]
font = ImageFont.truetype(
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc", 21, index=3
)
for label, target in [("before", t - 2000), ("rejoin", t), ("after", t + 2000)]:
    canvas = Image.new("RGB", (1920, 1160), "#101923")
    draw = ImageDraw.Draw(canvas)
    for i, c in enumerate(data):
        images = {int(p.stem.split("-")[1]): p for p in scene.glob(f"{i}-*.jpg")}
        ts = max(x for x in images if x <= target)
        image = Image.open(images[ts])
        assert image.size == (960, 540)
        x, y = 960 * (i % 2), 580 * (i // 2)
        canvas.paste(image, (x, y + 40))
        role = "原主控" if host == i else "觀察端"
        mark = "正常" if src.stem == "normal" else "弱網"
        draw.text(
            (x + 10, y + 3),
            f"{chr(65+i)}   {role}   ｜   {mark}   ｜   對照時刻 {target-t:+d} ms   ｜   最近畫面 {ts-t:+d} ms",
            font=font,
        )
        print(label, i, ts - t)
    canvas.save(out / f"{src.stem}-{label}.jpg", quality=94, subsampling=0)
