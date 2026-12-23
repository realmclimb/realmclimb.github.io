"""The approved four-view study and actual Three.js renders at comparable angles."""
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
out=Path(__file__).resolve().parents[2]/'docs/weapon_refs/fallen_log'
ref=Image.open(out/'ref.jpg')
panels=[]
for key,box in [('roots',(0,410,512,950)),('break',(1048,414,1536,955))]:
    art=ref.crop(box)
    model=Image.open(out/f'LOG1-{key}.jpg')
    frame=Image.new('RGB',(2450,1150),'#202425')
    draw=ImageDraw.Draw(frame)
    for x,img,label in [(10,art,'REFERENCE'),(1080,model,'LOG1    /    '+key.upper())]:
        draw.text((x+16,17),label,font=ImageFont.truetype('DejaVuSans.ttf',29),fill='#e6e3db')
        img=img.resize((round(img.width/img.height*1070),1070),Image.Resampling.LANCZOS)
        frame.paste(img,(x+(1050-img.width)//2 if x<100 else x,69))
    frame.save(out/f'pair-{key}.jpg',quality=94)
    panels.append(frame)
sheet=Image.new('RGB',(1800,1690))
for i,frame in enumerate(panels):sheet.paste(frame.resize((1800,845)),(0,i*845))
sheet.save(out/'comparison.jpg',quality=91)
