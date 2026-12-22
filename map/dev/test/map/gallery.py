from views import View,Image,Path,np,Scene,C
from check import json,sys,ptr
src,lib,pairs,picks,dest=sys.argv[1:]
s=Scene(src);view=View(s,lib)
path=Path(dest);path.mkdir(exist_ok=True)
D=json.load(open(pairs));hit={tuple(a[:2]):a for a in D['pairs']}
def surface(i,x,y,sign):
 p,f=s.mesh(i);q=np.ascontiguousarray(p*[1,1,sign],'f')
 a=np.full(len(x),-1e5,'f');xy=np.stack([x,y,x*0],1).astype('f')
 view.c.top(ptr(q),ptr(f),len(f),ptr(xy),len(a),ptr(a));return a*sign
out=[]
for n,line in enumerate(open(picks),1):
 i,j=map(int,line.split()[:2])
 k,l=s.rows[i][0],s.rows[j][0]
 a,b=(s.lo+s.hi)[[i,j]]/2
 r=hit.get((i,j),hit.get((j,i)))
 if r:
  low,high=np.array(r[7:10]),np.array(r[10:13])
  center=(low+high)/2;size=max(high-low)
  depth=r[5]
 else:
  assert k==l and k in ['P2','HB1']
  # 兩件堆疊物的上、下表面，以 8 mm 取樣找最窄的空隙
  low=np.maximum(s.lo[i],s.lo[j]);high=np.minimum(s.hi[i],s.hi[j])
  x,y=[z.ravel()for z in np.mgrid[low[0]:high[0]:.008,low[1]:high[1]:.008]]
  z=surface(j,x,y,1);g=surface(i,x,y,-1)-z
  ix=g.argmin();depth=-float(g[ix]);center=np.array([*a[:2],z[ix]+g[ix]/2]);size=1.35
 angle=np.degrees(np.arctan2(*(a-b)[:2][::-1]))+19 if r else 24
 width=max(3.6,min(16,size*2.7+1.6))
 if k=='小屋':width=14
 if k=='A31':width=4.2;angle-=95
 if k=='rock':width=max(6,width)
 if k in ['oak','birch','fir','dead']:width=max(6,width)
 if k=='fe':width=3.4
 if not r:width=3.35
 if len(line.split())>2:angle=float(line.split()[2])
 if len(line.split())>3:width=float(line.split()[3])
 print(n,i,j,k,l,round(depth,3),*np.round(center,2),round(angle),flush=True)
 out.append([n,i,j,k,l,depth,*center.tolist()])
 for top in [False,True]:
  im=view.photo([i,j],center,width*(1.32 if top else 1),0 if top else angle,top,'%02d     %.2f, %.2f'%(n,*center[:2]))
  im.save(path/('%02d-%s.jpg'%(n,'top' if top else 'near')),quality=87)
json.dump(out,open(path/'rank.json','w'),ensure_ascii=False)
