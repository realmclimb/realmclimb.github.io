"""Two matching camera sets. The first argument is the rendered baseline."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import sys
out=Path(__file__).resolve().parents[2]/'docs/weapon_refs/fallen_log'
old=Path(sys.argv[1])
img=Image.new('RGB',(2620,2070),'#182022')
draw=ImageDraw.Draw(img)
font=ImageFont.truetype('DejaVuSans.ttf',32)
for i,(root,title) in enumerate([(old,'02    /    a40ebcdfb'),(out,'03    /    GEOMETRY     •     SAME TEXTURES')]):
    x=16+i*1302
    draw.text((x+4,16),title,font=font,fill='#f6f3e8')
    y=78
    for shot in ['shoulder','lip','end']:
        src=Image.open(root/f'LOG1_detail-{shot}.jpg')
        h=round(src.height*1285/src.width)
        img.paste(src.resize((1285,h),Image.Resampling.LANCZOS),(x,y))
        y+=h+15
img=img.crop((0,0,2620,y))
img.save(out/'geometry.jpg',quality=94)
