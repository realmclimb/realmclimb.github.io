"""Keep the approved study visible and mark views not present in it."""
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
from form import out,cache
art=Image.open(out/'ref.jpg')
stone=Image.open(out/'stone.jpg')
for key,study,box,title in [
    ('front',art,(0,0,834,466),'REFERENCE   /   FULL'),
    ('back',art,(0,0,834,466),'REFERENCE   /   FRONT ONLY'),
    ('left',art,(0,0,834,466),'REFERENCE   /   FULL'),
    ('right',art,(848,0,1536,465),'REFERENCE   /   SIDE'),
    ('empty',art,(0,510,835,966),'REFERENCE   /   MINED'),
    ('pickup',art,(1230,565,1500,798),'REFERENCE   /   ORE')]:
    ref=study.crop(box);view=Image.open(cache/f'{key}.jpg')
    w=round(710*ref.width/ref.height)
    im=Image.new('RGB',(w+1158,790),'#202428')
    d=ImageDraw.Draw(im)
    for x,img,label,width in [(9,ref,title,w),(w+21,view,('VN1p' if key=='pickup' else 'VN1')+'   /   '+('LEFT 45°' if key=='left' else key.upper()),1126)]:
        d.text((x+12,17),label,font=ImageFont.truetype('DejaVuSans.ttf',24),fill='#f2ecde')
        im.paste(img.resize((width,710),Image.Resampling.LANCZOS),(x,68))
    im.save(out/f'compare-{key}.jpg',quality=90,optimize=True)
Image.open(cache/'night.jpg').save(out/'night.jpg',quality=94)
Image.open(cache/'six.jpg').save(out/'six-metres.jpg',quality=95)
Image.open(cache/'close.jpg').save(out/'close.jpg',quality=95)
