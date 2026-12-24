"""從 WL1 原色取大色塊，於獨立圖集繪製乾筆、短鑿痕與不連續的裂邊。"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter
from random import Random
import numpy as np

out=Path(__file__).resolve().parents[3]/'m'
src=Image.open(out/'DryStone.jpg')
dst=Image.new('RGB',(3072,1536))
rng=Random(815)
noise=np.random.default_rng(649)
w,h=768,384
for k in range(16):
    x=k%4*384
    y=k//4*192
    old=src.crop((x,y,x+384,y+192))
    base=old.filter(ImageFilter.GaussianBlur(.93)).resize((w,h),Image.Resampling.BICUBIC).filter(ImageFilter.UnsharpMask(radius=4,percent=73,threshold=5))
    def field(scale):
        grid=noise.standard_normal((h//scale,w//scale)).astype('f')
        return np.asarray(Image.fromarray(grid).resize((w,h),Image.Resampling.BICUBIC))
    wash=field(32)*.026+field(13)*.026+field(5)*.013
    # 用不等寬的色階與碎面代替照片顆粒。
    shade=.50*wash+.50*np.round(wash*14)/14+field(2)*.008
    tile=Image.fromarray(np.clip(np.asarray(base)*(1+shade[...,None]),0,255).astype('uint8'))
    strokes=Image.new('L',(w,h),128)
    brush=ImageDraw.Draw(strokes)
    def daub(x,y,dx,dy,width):
        pts=[(x,y),(x+dx*.4,y+dy*.4-width),(x+dx,y+dy),(x+dx*.55,y+dy*.5+width*.24)]
        brush.polygon([(a,b+width*.8) for a,b in pts],rng.randint(147,171))
        brush.polygon(pts,rng.randint(84,115))
    for _ in range(238):
        daub(rng.randrange(w),rng.randrange(h),rng.uniform(2,11),rng.uniform(-4,3),rng.uniform(.8,2.7))
    for _ in range(7):
        u,v=rng.uniform(0,w),rng.uniform(0,h)
        sign=rng.choice([1,-1])
        for n in range(rng.randrange(3,10)):
            dx=rng.uniform(4,15)*sign
            dy=rng.uniform(-8,16)
            brush.line((u,v+2,u+dx,v+dy+2),rng.randint(147,169),2)
            brush.line((u,v,u+dx,v+dy),rng.randint(68,102),rng.choice([1,1,2,3]))
            u+=dx
            v+=dy
            if rng.random()<.26:daub(u-3,v,7,2,4)
    delta=np.asarray(strokes.filter(ImageFilter.GaussianBlur(.5)),dtype='f')-128
    tile=Image.fromarray(np.clip(np.asarray(tile)+delta[...,None]*[1,.86,.67],0,255).astype('uint8'))
    dst.paste(tile,(x*2,y*2))
dst.save(out/'DryWestHD.jpg',quality=96,subsampling=0)
