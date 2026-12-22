"""將同機位五視角逐段配對。灰字為原片，金字為修改後。"""
from PIL import Image,ImageDraw,ImageFont
import sys
from pathlib import Path
d=Path(sys.argv[1])
font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',13)
mode,*species=sys.argv[2:]
if not mode.startswith('--'):
    species.insert(0,mode)
    mode='default'
for sp in species:
    before,after=[Image.open(d/k/(sp+'.jpg')) for k in (('r2ref','r6') if sp in ('wolf','boar') and (d/'r6').exists() else ('base','post'))]
    assert before.size==after.size
    n=before.height//150
    ranges=[('rest',0,9),('attack',9,n-5),('impact',n-5,n)]
    if mode=='--beats':ranges=[('beats',0,n)]
    if mode=='--stride':ranges=[('stride',0,n)]
    for suffix,start,end in ranges:
        result=Image.new('RGB',(1090,(end-start)*304),'#12181e')
        pen=ImageDraw.Draw(result)
        for i in range(start,end):
            for j,im in enumerate([before,after]):
                y=(i-start)*304+j*150
                result.paste(im.crop((0,i*150,1050,i*150+150)),(40,y))
                pen.text((4,y+68),['OLD','NEW'][j],fill=['#bacacf','#ffcb66'][j],font=font)
        output=Path(__file__).parent/(sp+'-'+suffix+'.jpg')
        result.save(output,quality=83,optimize=True)
        assert output.stat().st_size<1000000
