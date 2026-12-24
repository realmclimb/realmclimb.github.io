"""地圖屋外梯共用色圖。四塊乾木、石頭、鍛鐵。縱向循環 3.2 m。"""
from PIL import Image, ImageDraw, ImageFilter
import numpy as np
import random, math


def paint(path):
    rng=random.Random(28)
    noise=np.random.default_rng(28)
    w,h=1024,2048
    y,x=np.mgrid[:h,:w]
    a=np.zeros((h,w,3))
    def field(sx,sy):
        small=noise.normal(0,1,(sy,sx)).astype('f')
        return np.asarray(Image.fromarray(np.tile(small,(3,1))).resize((w,h*3),Image.Resampling.BICUBIC))[h:h*2]
    # 層層長筆觸沿木節繞開，主色參照 P28 曬乾的栗色梯板。
    u=x+field(14,6)*5+field(40,14)*1.6
    knots=[]
    for k in range(4):
        for j in range(3):
            cx,cy=k*192+rng.randrange(46,146),j*645+rng.randrange(145,482)
            r=rng.uniform(.7,1.22)
            d=np.hypot((x-cx)/(22*r),(y-cy)/(56*r))
            u-=.87*(x-cx)*np.exp(-d*d*.43)
            knots.append((cx,cy,r))
    grain=field(32,8)*10+field(75,4)*5+field(320,14)*4+field(68,56)*2
    grain=grain[y,np.clip(u.astype(int),0,w-1)]
    grain+=np.sin(u*.16)*3+np.sin(u*1.45)*2+field(14,28)*2
    a[:]=[129,71,43]+grain[:,:,None]*[1.15,.89,.58]
    for k in range(4):
        edge=np.abs(np.arange(192)-95.5)
        a[:,192*k:192*k+192]+=np.clip((edge-78)*3,0,38)[None,:,None]*[1,1,.75]
    stone=field(26,55)*10+field(94,160)*4+field(9,14)*7
    a[:,768:936]=[118,89,74]+stone[:,768:936,None]*[1,1,.94]
    a[:,936:]=[81,75,79]+stone[:,936:,None]*.78
    # 鉚釘端面高光，凸緣較亮。
    a[:,984:]=[95,88,88]+stone[:,984:,None]
    a[:,989:994]+=67
    a[:,951:954]+=51
    a[:,968:970]+=27
    img=Image.fromarray(np.clip(a,0,255).astype('uint8'))
    draw=ImageDraw.Draw(img,'RGBA')
    for cx,cy,r in knots:
        for size,c,b in [(1,(69,28,10,112),3),(.84,(244,160,82,70),3),(.65,(77,36,21,170),4),(.41,(60,26,14,210),7)]:
            pts=[]
            for i in range(49):
                t=i*math.pi/24
                v=r*size*(1+.14*math.sin(3*t)+.09*math.cos(5*t))
                pts.append((cx+math.cos(t)*16*v,cy+math.sin(t)*32*v))
            draw.line(pts,c,b)
        draw.ellipse((cx-4,cy-9,cx+5,cy+8),fill=(76,33,19,155))
    for i in range(1250):
        x0=rng.randrange(768)
        y0=rng.randrange(2048)
        length=rng.randint(9,167)
        crack=i<104
        wide=rng.choice([2,3,4]) if crack else rng.choice([1,2])
        pts=[(x0,y0)]
        for j in range(1,10):
            pts.append((pts[-1][0]+rng.uniform(-3,3),y0+j*length/9))
        draw.line([(x+wide,y) for x,y in pts],(255,180,91,115 if crack else 48),wide)
        draw.line(pts,(55,21,11,175 if crack else 48),wide)
    for j in range(45):
        x0,y0=rng.randint(775,911),rng.randrange(h)
        pts=[(x0,y0),(x0+14,y0+8),(x0+22,y0+6),(x0+36,y0+19)]
        draw.line([(x,y+3) for x,y in pts],(243,202,151,105),2)
        draw.line(pts,(64,38,28,175),3)
    img.filter(ImageFilter.GaussianBlur(.72)).save(path,quality=94,subsampling=0)
