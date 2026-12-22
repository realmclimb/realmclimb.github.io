"""把多張小圖拼成一張對照圖。Blender 的 Python 沒有 Pillow，所以分開跑：sheet.py 清單.json 輸出.jpg 欄數 寬 高"""
import json, sys
from PIL import Image, ImageDraw, ImageFont
FONT = '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'


def sheet(cells, path, cols, w, h, size=16):
    f = ImageFont.truetype(FONT, size); s = Image.new('RGB', (cols * w, ((len(cells) + cols - 1) // cols) * h), (158, 173, 194))
    for i, (p, t) in enumerate(cells):
        im = Image.open(p).convert('RGB').resize((w, h)); d = ImageDraw.Draw(im); d.text((6, 4), t, fill=(255, 255, 255), font=f, stroke_width=2, stroke_fill=(30, 30, 30)); s.paste(im, (i % cols * w, i // cols * h))
    s.save(path, quality=90)


if __name__ == '__main__': sheet(json.load(open(sys.argv[1])), sys.argv[2], *map(int, sys.argv[3:6]))
