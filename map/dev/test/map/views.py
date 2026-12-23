from check import Scene,np,C,ptr,TREE,BUSH
from PIL import Image,ImageDraw,ImageFont
from functools import lru_cache
from pathlib import Path
class View:
 def __init__(self,s,lib):
  self.s=s;self.c=C.CDLL(lib)
 @lru_cache(maxsize=64)
 def mesh(self,i):return self.s.mesh(i)
 def photo(self,ids,center,width,angle,top,caption,full=False):
  s=self.s;w,h=960,640
  z=np.full((h,w),-1e9,'f');im=np.full((h,w,3),[185,203,216],'B')
  az=np.radians(angle);p=np.radians(90 if top else (32 if not full and s.rows[ids[0]][0]=="rock" else 18))
  a,b=np.cos(az),np.sin(az);u,v=np.cos(p),np.sin(p)
  R=np.array([[a,b,0],[b*v,-a*v,-u],[b*u,-a*u,v]],'f').T*(w/width)
  shift=np.array([w/2,h/2,0],'f')-np.array(center,'f')@R
  def draw(x,f,col):
   q=np.ascontiguousarray(x@R+shift,'f');t=np.ascontiguousarray(f,'I')
   self.c.draw(w,h,ptr(z),ptr(im),ptr(q),ptr(t),len(t),C.cast((C.c_ubyte*3)(*col),C.c_void_p))
  x,y,H=center
  l=np.arange(-25,26)
  X,Y=np.meshgrid((round(x/2.5)+l).clip(0,480),(round(y/2.5)+l).clip(0,440))
  g=np.stack([X*2.5,Y*2.5,s.g[Y,X]],2).reshape(-1,3)
  i=np.arange(g.shape[0]).reshape(X.shape)[:-1,:-1].flatten()[:,None]
  draw(g,(i+[0,1,51,52,51,1]).reshape(-1,3),(139,158,117))
  mid=(s.lo+s.hi)/2;sel=((s.hi[:,:2]>[x-width,y-width])&(s.lo[:,:2]<[x+width,y+width])).all(1)
  for j in np.flatnonzero(sel):
   k=s.rows[j][0]
   if max(s.hi[j]-s.lo[j])>90:continue
   if j in ids:continue
   if not full and ((mid[j]-center)@R[:,2]>0 or (top and s.hi[j,2]>H+.2) or k in TREE|BUSH):continue
   draw(*self.mesh(j),(154,163,171)if k not in TREE|BUSH else (96,134,109))
  for i,j in enumerate(ids):
   points,faces=self.mesh(j)
   if top and not full and s.rows[j][0] in TREE|{'TW1','A21A','A21B','A21C'}:
    faces=faces[(points[faces,2].min(1)<H+1)]
   draw(points,faces,[(255,155,65),(37,214,250)][min(i,1)])
  if not full:
   # 將受遮蔽的第一件以半透明剖視顯示。
   saved=z.copy();z.fill(-1e9)
   pts,tri=self.mesh(ids[0])
   if top and s.rows[ids[0]][0] in TREE:tri=tri[pts[tri,2].min(1)<H+1]
   base=im.copy()
   draw(pts,tri,(255,155,65))
   hide=(saved>z+.02)&(z>-1e8)
   im[hide]=.7*base[hide]+.30*im[hide]
  photo=Image.fromarray(im).resize((480,320),Image.Resampling.LANCZOS)
  d=ImageDraw.Draw(photo);d.rectangle((0,0,480,23),fill='#142334')
  d.text((9,4),caption+('    TOP' if top else '    SIDE')+'   %.1f m'%width,font=ImageFont.load_default(size=14))
  return photo
