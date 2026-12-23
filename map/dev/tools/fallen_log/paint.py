"""LOG1 colour, and linear normals with an inset sRGB cutout."""
from pathlib import Path
import numpy as np
from scipy.ndimage import map_coordinates,gaussian_filter,zoom
from scipy.spatial import cKDTree
from PIL import Image,ImageDraw
out=Path(__file__).resolve().parents[2]/'docs/weapon_refs/fallen_log'
ref=np.array(Image.open(out/'ref.jpg').resize((1150,767))).astype(float)
r=np.random.default_rng(132)
rgb=np.zeros((1024,1024,3))
h=np.zeros((1024,1024))
def patch(start,end,style):
    H=end-start
    y,x=np.indices((H,1024),float)
    def noise(w,l):
        a=r.standard_normal((l,w))
        return zoom(a,(H/l,1024/w))
    fine=noise(680,H//2)
    v=y+noise(13,6)*5+noise(49,12)*1.3+fine*.35
    u=x+noise(23,6)*9+noise(107,12)*1.7
    grain=noise(44,H)*6+noise(11,H//2)*6+fine*3
    def sample(ax,ay):
        return np.stack([map_coordinates(c,[ay,ax],order=1) for c in ref.transpose(2,0,1)],2)
    if style=='bark':
        cells=r.random((750,2))*[190, H+50]-[10,25]
        D,I=cKDTree(cells).query(np.stack([u/6,v],2),2)
        edge=D[:,:,1]-D[:,:,0]
        a=(v-cells[I[:,:,0],1])
        col=np.array([92,54,37])+r.normal(0,9,len(cells))[I[:,:,0],None]
        patina=noise(7,8)+noise(22,15)*.4+noise(79,37)*.2+grain*.008
        for px,py,sx,sy in [(186,112,65,26),(594,85,52,23),(835,146,43,23),(352,333,54,18)]:
            patch=2.2-((u-px)/sx)**2-((v-py)/sy)**2
            patina=np.maximum(patina,patch+grain*.014)
        peel=np.clip((patina-.93)*6,0,1)
        col+=peel[:,:,None]*[50,66,66]
        light=grain+noise(10,12)*6-a*2-37*np.exp(-edge*.95)+14*np.exp(-abs(edge-2))*(a<0)
        ht=9*np.tanh(edge*.5)-a*.2+grain*.07-peel*3
    elif style=='trail':
        # Sample the worn wood of the three-quarter study along its grain.
        t=.5+.45*np.sin(u/109)
        s=np.clip((v/H-.5)*.75+.5,.05,.95)
        col=sample(432+202*t+61*s,524-113*t-9*s)*[.75,.78,.83]
        v=y+noise(8,4)*3+noise(36,10)*.43
        for k in range(6):
            rr=np.hypot((x-r.uniform(0,1024))/3.9,y-r.uniform(0,H))
            v+=np.exp(-rr*.12)*14
        joints=abs(np.sin(v*.178+noise(6,6)*.22))
        light=grain*.79-62*np.exp(-joints*12)+13*np.sin(v*.92)+7*np.cos(v*.43)+noise(9,5)*8
        for k in range(29):
            sx,sy=r.uniform(0,1024),r.uniform(0,H)
            length=r.uniform(41,226)
            along=(x-sx)/length
            dist=abs(v-sy-3*np.sin(along*7)-3*along)
            light-=np.clip(1-abs(along),0,1)**.36*68*np.exp(-dist*1.6)
            light+=np.clip(1-abs(along),0,1)**.36*21*np.exp(-abs(dist-1.6)*2)
        light-=32*np.exp(-np.minimum(y,H-y)/19)
        ht=grain*.12-4*np.exp(-joints*12)
    elif style=='moss':
        g=noise(31,7)*12+noise(145,21)*8+noise(367,56)*7+fine*6
        col=np.array([93,102,23])
        light=g+13*np.cos(y/H*3.14)-28*(y/H)**3
        light+=7*np.sin(x*.19+y*.061+noise(29,12))
        ht=g*.22
    elif style=='rings':
        rad=np.hypot((x%256-128)+4*noise(22,4),y-120)
        col=np.array([145,82,43])+np.clip((rad-83)/11,0,1)[:,:,None]*[81,100,88]
        light=11*np.sin(rad*.51)+5*fine+10*noise(24,8)
        ht=light*.12
    else:
        col=np.array([174,129,88]) if style=='cut' else np.array([113,73,51])
        lines=np.sin(v*.31+noise(18,12))
        light=grain+lines*10+noise(12,5)*12-34*np.exp(-abs(lines)*14)
        if style=='cut':
            light-=47*np.exp(-x/127)
            light+=8*np.sin(v*.58+u*.01)
        ht=light*.12
    rgb[start:end]=col+light[:,:,None]
    h[start:end]=ht
for a,b,k in [(0,448,'bark'),(448,608,'trail'),(608,736,'moss'),(736,852,'cut'),(852,1024,'root'),(852,1024,'rings')]:
    if k=='rings':old=rgb.copy();z=h.copy()
    patch(a,b,k)
rgb[:,:768]=old[:,:768];h[:,:768]=z[:,:768]
rgb[852:,654:768]*=.28
# A warm ochre cap, rolled cream edge, shaded gills.
y,x=np.indices((172,256))
radii=np.hypot((x-128)/116,(y-146)/126)
tone=10*np.sin(radii*26)+6*np.cos(43*radii)+r.standard_normal(x.shape)*4
rgb[852:,768:]=[104,59,32]+tone[:,:,None]+np.clip((radii-.72)*6,0,1)[:,:,None]*[88,89,74]
rgb[792:846]*=np.linspace(.30,1.02,1024)[None,:,None]
rgb[741:792]*=np.linspace(.67,1.15,1024)[None,:,None]
albedo=Image.fromarray(np.uint8(rgb.clip(8,250)))
dy,dx=np.gradient(gaussian_filter(h,.83))
n=np.stack([-dx,dy,0*dx+4],2)
normal=Image.fromarray(np.uint8(127.5+127*n/np.linalg.norm(n,axis=2,keepdims=True))).convert('RGBA')
# one arching fan per card, with pinnae, rachis and fine tips
p=Image.new('RGBA',(1024,600),(72,103,31,0));d=ImageDraw.Draw(p)
for a in [-1,1,-.69,.67,-.37,.34,.02]:
    def stem(t):return np.array([512+460*a*t,570-(520-240*abs(a))*t-460*abs(a)*t*(1-t)])
    for t in np.linspace(.13,.97,17):
        c=stem(t);e=stem(t+.02)-c;e/=np.linalg.norm(e)
        for side in [-1,1]:
            w=np.array([-e[1],e[0]])*side
            tip=c+(e*.72+w*.87)*(69*(1-t)**.53+7)
            m=(tip+c)/2
            color=np.array([55,87,19])+int(64*t+r.uniform(-16,12))
            for s in [-1,1]:
                d.polygon([tuple(c),tuple(m+w*9*s),tuple(tip)],tuple(color+s*9)+(255,))

    d.line([tuple(stem(t)) for t in np.linspace(0,1,50)],(137,157,52,255),5)

leaves=Image.new('RGBA',(512,512),(82,91,25,0))
leaves.paste(p.resize((512,224),Image.Resampling.LANCZOS),(0,0))
d=ImageDraw.Draw(leaves)
for i in range(530):
    x=r.uniform(6,506)
    y=240+r.uniform(-2,32)
    L=(62+141*np.exp(-((x-255)/124)**2)+27*np.cos(x/22))*r.uniform(.24,1)
    bend=r.uniform(-14,14)
    color=np.array([76,91,23])+int(r.uniform(-25,18))
    for f in np.linspace(0,1,16):
        a=x+bend*f+4*np.sin(f*6+x);b=y+f*L
        w=(1-f)*4+1
        d.ellipse((a-w,b-w*2,a+w,b+w*2),tuple(color+int(f*8))+(255,))
leaves.save(out/'LOG1_1.png')
from crown import tmp
for k,(src,base,quality) in enumerate([('albedo',albedo,90),('normal',normal,84)]):
    atlas=Image.new('RGB',(2048,2048))
    atlas.paste(base,(0,0))
    for i,pos in enumerate([(0,1024),(1024,1024),(1024,0)]):
        atlas.paste(Image.open(tmp/f'{src}{i}.png'),pos)
    atlas.save(out/('LOG1_0.jpg' if not k else 'LOG1_n.jpg'),quality=quality,optimize=True)
