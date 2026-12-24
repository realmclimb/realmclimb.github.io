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
    u=x+field(14,6)*3+field(40,14)*.9
    knots=[]
    for k in range(4):
        for j in range(3):
            cx,cy=k*192+rng.randrange(46,146),j*645+rng.randrange(145,482)
            r=rng.uniform(.7,1.22)
            d=np.hypot((x-cx)/(22*r),(y-cy)/(56*r))
            u-=.87*(x-cx)*np.exp(-d*d*.43)
            knots.append((cx,cy,r))
    grain=field(19,7)*13+field(42,5)*6+field(91,17)*3
    grain=grain[y,np.clip(u.astype(int),0,w-1)]
    grain+=np.round(grain/10)*4+field(16,14)*4
    a[:]=[129,71,43]+grain[:,:,None]*[1.15,.89,.58]
    for k in range(4):
        edge=np.abs(np.arange(192)-95.5)
        a[:,192*k:192*k+192]+=np.clip((edge-74)*4,0,60)[None,:,None]*[1,1,.75]
    stone=field(26,55)*10+field(94,160)*4+field(9,14)*7
    # 每塊石面 256 列，苔斑隨土線起伏。
    grit=field(76,114)*5+field(230,320)*3
    sy=y%256
    moss=np.clip((sy+stone*1.2+grit-134)/22,0,1)
    rock=[104,77,60]+stone[:,:,None]*[1,.93,.7]+grit[:,:,None]
    rock+=np.clip((48-sy)/36,0,1)[:,:,None]*[50,40,32]
    soil=[68,71,19]+(stone+grit)[:,:,None]*[1.2,1.2,.5]
    rock=rock*(1-moss[:,:,None])+soil*moss[:,:,None]
    a[:,768:936]=rock[:,768:936]
    # 鐵面錘痕，邊緣以暖灰提亮，避免夜色疊藍。
    metal=[43,38,35]+stone[:,936:,None]*.65+grit[:,936:,None]*.58
    a[:,936:]=metal
    a[:,942:946]+=47
    a[:,1013:1016]+=27
    a[10:14,940:1018]+=56
    a[196:200,940:1018]+=34
    a[218:298,937:1023]=[50,45,41]+stone[218:298,937:1023,None]*.6
    spot=np.exp(-((x[218:298,937:1023]-966)**2+(y[218:298,937:1023]-246)**2)/48)
    a[218:298,937:1023]+=spot[:,:,None]*163
    img=Image.fromarray(np.clip(a,0,255).astype('uint8'))
    draw=ImageDraw.Draw(img,'RGBA')
    for _ in range(54):
        cx,cy=rng.randint(944,1012),rng.randint(16,192)
        r=rng.randint(2,9)
        draw.arc((cx-r,cy-r,cx+r,cy+r),8,96,(196,173,137,43),2)
        draw.arc((cx-r,cy-r,cx+r,cy+r),191,334,(9,7,10,80),3)
    for cx,cy,r in knots:
        for size,c,b in [(1,(69,28,10,112),3),(.84,(244,160,82,70),3),(.65,(77,36,21,170),4),(.41,(60,26,14,210),7)]:
            pts=[]
            for i in range(49):
                t=i*math.pi/24
                v=r*size*(1+.14*math.sin(3*t)+.09*math.cos(5*t))
                pts.append((cx+math.cos(t)*16*v,cy+math.sin(t)*32*v))
            draw.line(pts,c,b)
        draw.ellipse((cx-4,cy-9,cx+5,cy+8),fill=(76,33,19,155))
    for i in range(365):
        x0=rng.randrange(768)
        y0=rng.randrange(2048)
        length=rng.randint(20,240)
        crack=i<28
        wide=rng.choice([5,7,9]) if crack else rng.choice([1,2])
        pts=[(x0,y0)]
        for j in range(1,10):
            pts.append((pts[-1][0]+rng.uniform(-3,3),y0+j*length/9))
        for j,(p,q) in enumerate(zip(pts,pts[1:])):
            w0=max(1,round(wide*math.sin((j+.5)*math.pi/9)))
            tip=(p[0]+(j%3-1)*w0*.3,p[1])
            draw.line([(x+w0*.65,y) for x,y in (tip,q)],(245,172,91,98 if crack else 30),w0)
            draw.line([tip,q],(52,19,10,215 if crack else 32),w0)
            if crack and j==5:
                draw.line([tip,(p[0]-wide,p[1]+length*.045),(p[0]-wide*1.5,p[1]+length*.18)],(58,24,9,165),2)
    for j in range(45):
        x0,y0=rng.randint(775,911),rng.randrange(h)
        pts=[(x0,y0),(x0+14,y0+8),(x0+22,y0+6),(x0+36,y0+19)]
        draw.line([(x,y+3) for x,y in pts],(243,202,151,105),2)
        draw.line(pts,(64,38,28,175),3)
    img.filter(ImageFilter.GaussianBlur(.72)).save(path,quality=94,subsampling=0)
