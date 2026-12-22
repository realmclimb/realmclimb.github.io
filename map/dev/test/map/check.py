"""從完整網格列候選。支撐、附著及同館舍結構需另看圖確認。"""
import sys,ctypes as C,json,math
from collections import defaultdict
from functools import lru_cache
from scene import Scene,np
TREE={'oak','birch','fir','pine','dead'}
BUSH={'sb','fe','ht'}
VEG=TREE|BUSH
def ptr(a):return C.c_void_p(a.ctypes.data)
def check(src,lib,out):
 s=Scene(src);c=C.CDLL(lib);n=len(s.rows)
 print(n,'件',flush=True)
 def mesh(i):
  if i<s.first:return s.mesh(i)
  p,ix,a=s.meshes[i];v=np.empty_like(p);c.plant(len(p),ptr(p),ptr(a),ptr(v));return v,ix
 @lru_cache(maxsize=100)
 def shape(i):
  v,t=mesh(i)
  if key[i] in TREE:
   h=lo[i,2]+min(4.,.28*(hi[i,2]-lo[i,2]))
   t=t[(v[:,2]<=h)[t].all(1)]
  return v,t
 key=[a[0]for a in s.rows];lo=s.lo.copy();hi=s.hi.copy()
 bins=defaultdict(list);pairs=[];floor=[];buf=np.zeros(9,'f')
 for i,k in enumerate(key):
  if np.max(hi[i]-lo[i])>90 or k in ('PlaneGeometry','OB1'):continue
  v,t=mesh(i)
  if k in TREE:
   p=v[v[:,2]<=lo[i,2]+min(4.,.28*(hi[i,2]-lo[i,2]))];lo[i],hi[i]=p.min(0),p.max(0)
  c.floorGap(len(v),ptr(v),ptr(s.g),C.c_float(lo[i,2]+.035),ptr(buf))
  floor.append([i,k,*buf[:5].tolist()])
  x,y=np.floor(lo[i,:2]/6).astype(int);X,Y=np.floor(hi[i,:2]/6).astype(int)
  cells=[bins[a,b]for a in range(x,X+1)for b in range(y,Y+1)]
  adj=list({j for z in cells for j in z})
  for z in cells:z.append(i)
  if not adj:continue
  adj=np.array(adj)
  for j in adj[((hi[adj]>lo[i]+.006)&(hi[i]>lo[adj]+.006)).all(1)]:
   j=int(j);k2=key[j]
   if s.rows[i][1]==s.rows[j][1] or k in VEG and k2 in VEG and (k in BUSH or k2 in BUSH):continue
   if k==k2 and k in ('WL1','DK1','BR1','FN1'):continue
   a,b=shape(i);d,e=shape(j);box=np.array([np.maximum(lo[i],lo[j]),np.minimum(hi[i],hi[j])],'f')
   pitch=max(.035,min(.14,float((box[1,:2]-box[0,:2]).min())*.06))
   hit=c.intersect(ptr(a),ptr(b),len(b),ptr(d),ptr(e),len(e),ptr(box),C.c_float(pitch),ptr(buf),ptr(s.g))
   if hit<0:raise RuntimeError([i,j])
   if hit:pairs.append([i,j,k,k2,hit,*buf.tolist()])
  if i==s.first or i%4000==0:print(i,len(pairs),flush=True)
 json.dump(dict(pairs=pairs,floor=floor),open(out,'w'))
if __name__=='__main__':check(*sys.argv[1:])
