"""Render reference / be3d1019f / current. Only old runtime assets need extraction."""
import subprocess,os,sys
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
out=Path(__file__).resolve().parents[2]/'docs/weapon_refs/fallen_log'
old=Path(os.environ.get('LOGTHIRD','/tmp/logthird'))
if '--render' in sys.argv:
    old.mkdir(exist_ok=True,parents=True)
    for suffix in ['.bin','.json','_0.jpg','_n.jpg','_1.png']:
        name='LOG1'+suffix
        (old/name).write_bytes(subprocess.check_output(['git','show','be3d1019f:map/dev/docs/weapon_refs/fallen_log/'+name]))
    subprocess.run(['node','views.cjs','LOG1','LOG1_detail'],env=dict(os.environ,LOGASSET=str(old)),check=True)
ref=Image.open(out/'ref.jpg')
for key,box,source in [('break',(1055,419,1536,950),'-break'),
                       ('terminus',(1077,493,1528,815),'_detail-terminus'),
                       ('side',(625,143,1013,302),'_detail-side')]:
    model=Image.open(out/f'LOG1{source}.jpg')
    third=Image.open(old/f'LOG1{source}.jpg')
    art=ref.crop(box)
    w=1160
    h=round(model.height/model.width*w)
    aw=round(art.width/ art.height*h)
    frame=Image.new('RGB',(aw+2*w+40,h+78),'#202425')
    draw=ImageDraw.Draw(frame)
    x=10
    for title,im,width in [('REFERENCE',art,aw),('LOG1   /   III',third,w),('LOG1   /   IV',model,w)]:
        draw.text((x+8,16),title,font=ImageFont.truetype('DejaVuSans.ttf',29),fill='#eeece7')
        frame.paste(im.resize((width,h),Image.Resampling.LANCZOS),(x,68))
        x+=width+10
    frame.save(out/f'compare-{key}.jpg',quality=93)
