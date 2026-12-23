"""Same approved crop against the oblique and near-axial views."""
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
out=Path(__file__).resolve().parents[2]/'docs/weapon_refs/fallen_log'
art=Image.open(out/'ref.jpg').crop((1055,419,1536,950))
for key,label in [('angle','OBLIQUE'),('bore','CAVITY'),('side','PROFILE')]:
    view=Image.open(out/f'LOG1_tip-{key}.jpg')
    frame=Image.new('RGB',(2570,1148),'#212526')
    draw=ImageDraw.Draw(frame)
    for x,img,title in [(12,art,'REFERENCE'),(994,view,'LOG1    /    VI    '+label)]:
        draw.text((x+12,14),title,font=ImageFont.truetype('DejaVuSans.ttf',30),fill='#eeeae0')
        frame.paste(img.resize((round(1060*img.width/img.height),1060),Image.Resampling.LANCZOS),(x,70))
    frame.save(out/f'v6-{key}.jpg',quality=93)
