"""用密集垂線重查疊放物，避免把撞不到下層最高頂點的偏心上層誤報為浮空。"""
from check import Scene,sys,json,ptr,C,np
src,lib,ground=sys.argv[1:]
s=Scene(src);c=C.CDLL(lib)
def surface(i,x,y,sign):
 p,f=s.mesh(i);q=np.ascontiguousarray(p*[1,1,sign],'f')
 a=np.full(len(x),-1e5,'f');xy=np.stack([x,y,x*0],1).astype('f')
 c.top(ptr(q),ptr(f),len(f),ptr(xy),len(a),ptr(a));return a*sign
for i,k,g,a,b,j,x,y,z in json.load(open(ground)):
 if k not in ('P2','HB1') or b<=.03 or j<0:continue
 ix=np.flatnonzero(((s.hi[:s.first,:2]>=s.lo[i,:2])&(s.lo[:s.first,:2]<=s.hi[i,:2])).all(1))
 gap=1e5
 for q in ix:
  if q==i or s.rows[q][0]!=k or s.lo[q,2]>=s.lo[i,2]:continue
  lo=np.maximum(s.lo[i],s.lo[q]);hi=np.minimum(s.hi[i],s.hi[q])
  X,Y=[u.ravel() for u in np.mgrid[lo[0]:hi[0]:.008,lo[1]:hi[1]:.008]]
  if len(X):gap=min(gap,float(np.min(surface(i,X,Y,-1)-surface(q,X,Y,1))))
 if gap<10:print(i,k,round(gap*1000,1))
