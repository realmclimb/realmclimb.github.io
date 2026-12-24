"""從 WL1n 的兩側正投影烘出石面選材，供 Blender 逐磚配置 UV。"""
import sys,json
import numpy as np
from PIL import Image
from pathlib import Path
out=Path(__file__).resolve().parents[3]/'m'
p,u,t=map(np.array,json.loads(Path(sys.argv[1]).read_text()))
tex=np.array(Image.open(out/'WL1n_0.jpg'))
u[:,1]=1-u[:,1]
result=[]
for side in [-1,1]:
    w,h=1536,1536
    xy=(p[:,[0,2]]*[1,-1]+[3,2])*256
    z=p[:,1]*side
    depth=np.zeros((h,w))
    pixels=np.zeros((h,w,3),np.uint8)
    for tri in t.reshape(-1,3):
        if z[tri].max()<.8:continue
        q=xy[tri]
        x0,y0=np.maximum(np.floor(q.min(0)).astype(int),0)
        x1,y1=np.minimum(np.ceil(q.max(0)).astype(int),[w,h])
        if x1<=x0 or y1<=y0:continue
        a,b=q[1:]-q[0]
        det=a[0]*b[1]-a[1]*b[0]
        if abs(det)<1e-6:continue
        j,i=np.mgrid[y0:y1,x0:x1]
        x,y=i-q[0,0],j-q[0,1]
        v=(x*b[1]-y*b[0])/det
        r=(a[0]*y-a[1]*x)/det
        co=np.stack([1-v-r,v,r],axis=-1)
        dist=co@z[tri]
        good=(co.min(2)>=-.00001)&(dist>depth[j,i])
        U,V=((co[good]@u[tri])*tex.shape[1::-1]).astype(int).T
        pixels[j[good],i[good]]=tex[V,U,:3]
        depth[j[good],i[good]]=dist[good]
    result.append(pixels)
Image.fromarray(np.hstack(result)).save(sys.argv[2])
# 取兩側交錯的整磚，補四周灰縫以免縮圖滲色。每格 384 × 192。
atlas=Image.new('RGB',(1536,768))
for k in range(16):
    row=k%8
    left=[82,151,220,289,357,30,82,151][row]
    width=[137,136,135,136,137,120,137,136][row]
    top=19+row*56.8
    rect=tuple(round(v*256/96) for v in (left,top,left+width,top+57))
    tile=Image.fromarray(result[k//8]).crop(rect).resize((384,192),Image.Resampling.LANCZOS)
    atlas.paste(tile,(384*(k%4),192*(k//4)))
atlas.save(out/'DryStone.jpg',quality=95,subsampling=0)
