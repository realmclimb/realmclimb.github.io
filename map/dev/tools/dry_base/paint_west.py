"""Blender 4.3。逐塊雕刻 2048 × 1024 高模，沿正面正交烘焙切線法線、筆色與凹凸明暗。"""
import bpy
from PIL import Image,ImageDraw
from pathlib import Path
import numpy as np
from random import Random

out=Path(__file__).resolve().parents[3]/'m'
bpy.ops.wm.read_factory_settings(use_empty=True)
# WL1 只取色票，丟掉空間位置。以暖灰石的中間調與受光面分別調色。
palette=np.asarray(Image.open(out/'WL1n_0.jpg'),dtype='f').reshape(-1,3)
r,g,b=palette.T
pigment=palette[(r>105)&(r<240)&(r-b>25)&(r-b<68)&(g-b<24)]
dark,mid,lit=np.percentile(pigment,[12,52,90],axis=0).astype('f')
del palette,pigment,r,g,b
W,H=2048,1024
color=Image.new('RGB',(W*2,H*2))
normal=Image.new('RGB',color.size)
Y,X=np.indices((H,W),dtype='f')
def clip(a):
    return np.clip(a,0,1)

def field(k):
    grid=noise.standard_normal((H//k,W//k),dtype='f')
    return np.asarray(Image.fromarray(grid).resize((W,H),Image.Resampling.BICUBIC))

def blur(a,k):
    # 多個鄰域的平均高度，保留窄槽與大面凹痕。
    return np.asarray(Image.fromarray(a.astype('f')).resize((W//k,H//k),Image.Resampling.BILINEAR).resize((W,H),Image.Resampling.BILINEAR))

def sculpt(k):
    # 淺鑿由寬平面轉成銳邊，避開等距的格子。
    planes=field(128)
    broad=field(64)
    fleck=field(13)
    tool=field(5)
    height=planes*3+broad*1.42+fleck*.26+tool*.073
    edge=np.minimum(np.minimum(X,W-1-X),np.minimum(Y,H-1-Y))
    edge=np.minimum(edge,(np.minimum(X,W-1-X)+np.minimum(Y,H-1-Y)-110)*.707)
    # 上倒角改用低頻筆勢，取消跟著碎鑿痕逐像素起伏的亮絲。
    upper=clip((167-Y)/55)
    edge=edge+(8*broad+3*fleck)*(1-upper)+upper*(6*np.sin(.013*X+k)+3*np.cos(.027*X))
    height-=clip((88-edge)/85)**2*36
    # 不連續的斜向鑿路，每道刀口有寬窄變化及打缺的側枝。
    mask=Image.new('L',(W,H))
    pen=ImageDraw.Draw(mask)
    for direction in (-1,1):
        for start in range(-1050,W+1080,540):
            x=start+rng.uniform(-100,100)
            y=-40
            while y<H:
                dy=rng.uniform(18,68)
                u=x+direction*dy*rng.uniform(.57,1.28)
                v=y+dy
                if rng.random()<.78:
                    pen.line((x,y,u,v),rng.randint(130,245),rng.randint(3,10))
                    if rng.random()<.3:
                        pen.polygon([(x,y),(u,v),(x+rng.uniform(-32,32),y+9)],190)
                x,y=u,v
    for _ in range(560):
        x,y=rng.randrange(W),rng.randrange(H)
        a=rng.uniform(2,15)
        pen.polygon([(x-a,y),(x+a*.6,y-a*.45),(x+a,y+a*.15),(x,y+a*.35)],rng.randint(55,205))
    gouge=np.asarray(mask,dtype='f')/255
    groove=blur(gouge,5)*.73+gouge*.27
    height-=groove*6.5+blur(gouge,18)*4
    # 用筆觸大小分層鋪色，亮緣由雕刻後的表面轉折決定。
    brush=planes*.024+broad*.024+fleck*.019+tool*.01
    # 平順法線和明暗烘焙的共同底稿，保留上緣兩側的凹痕。
    band=upper*clip((49-abs(edge-79))/22)
    height+=band*(blur(height,11)-height)
    return height,edge,brush

def bake(k):
    height,edge,brush=sculpt(k)
    # 每個網格頂點對應一個烘焙像素。使用 Blender 自身計算的面積加權法線。
    mesh=bpy.data.meshes.new('WestSculpt%d'%k)
    mesh.vertices.add(W*H)
    xyz=np.stack([X,Y,height],axis=2)
    mesh.vertices.foreach_set('co',xyz.ravel())
    ids=np.arange(W*H,dtype=np.int32).reshape(H,W)[:-1,:-1].ravel()
    mesh.loops.add(len(ids)*4)
    mesh.loops.foreach_set('vertex_index',np.stack([ids,ids+1,ids+W+1,ids+W],axis=1).ravel())
    mesh.polygons.add(len(ids))
    mesh.polygons.foreach_set('loop_start',np.arange(len(ids),dtype=np.int32)*4)
    mesh.update(calc_edges=True)
    mesh.vertices.foreach_get('co',xyz.ravel())
    mesh.vertices.foreach_get('normal',norm.ravel())
    assert norm[:,:,2].min()>0
    bpy.data.meshes.remove(mesh)
    h=xyz[:,:,2]
    narrow=h-blur(h,6)
    broad=h-blur(h,28)
    bevel=clip(1-abs(edge-78)/27)
    cavity=clip(-narrow*.23-broad*.11)
    rim=clip(narrow*.46+broad*.135)
    day=clip(-norm[:,:,1]*1.3+norm[:,:,0]*.55)
    # 保留錘痕的單邊亮線，凹槽用暖深色，不畫黑框。
    value=brush+.035*np.round(brush*11)+.16*day-.44*cavity+.33*rim+.27*bevel-.23*clip((56-edge)/54)
    rgb=(mid*.31+lit*.69)*(1+value[:,:,None])
    rgb+=np.maximum(value,0)[:,:,None]*(lit-dark)*.41
    # 連續圓筆隨壓力收放，筆心和兩側共用軸線。筆色強度降三成。
    width=28+8*np.sin(.014*X+k)+5*np.cos(.024*X-2*k)
    upper=clip((170-Y)/60)*clip((edge-27)/30)
    stroke=clip(1-((edge-77)/width)**2)**2*upper
    rgb+=stroke[:,:,None]*.70*(.43+.045*np.sin(.011*X+k))[:,:,None]*[174,145,104]
    # 烘焙倒角與遊戲打光會疊加，筆峰先收掉高光，避免成片過曝。
    shoulder=upper*clip(1-((edge-77)/(width+15))**2)
    rgb*=1-.16*shoulder[:,:,None]
    rgb*=1-.26*clip((64-edge)/47)[:,:,None]
    origin=(k%2*W,k//2*H)
    color.paste(Image.fromarray(np.clip(rgb,0,255).astype('uint8')),origin)
    normal.paste(Image.fromarray(np.rint((norm+1)*127.5).astype('uint8')),origin)

norm=np.empty((H,W,3),'f')
for k in range(4):
    rng=Random(813+k)
    noise=np.random.default_rng(927+k)
    bake(k)
color.save(out/'DryWestHD.jpg',quality=95,subsampling=0)
normal.save(out/'DryWestHD_n.jpg',quality=93,subsampling=0)
