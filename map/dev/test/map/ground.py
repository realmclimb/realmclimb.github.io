"""逐頂點複查。岩石已接入斜坡、箱子有支撐時不能只看最低點。"""
from check import Scene,np,sys,C,json,ptr
src,lib,out=sys.argv[1:]
s=Scene(src);c=C.CDLL(lib)
records=[]
for i,(k,r,l,h) in enumerate(s.rows):
 if i>=s.first:break
 if max(h-l)>90:continue
 v,t=s.mesh(i)
 gap=v[:,2]-s.ground(v[:,0],v[:,1])
 m=gap.argmin();delta=gap[m];support=-1;above=gap.max()
 if delta>.03 and k not in ('BR1','DK1','WL1','TW1','BufferGeometry','BoxGeometry','A35','小屋'):
  for j in np.flatnonzero(((s.hi[:s.first,:2]>=l[:2])&(s.lo[:s.first,:2]<=h[:2])).all(1)&(s.hi[:s.first,2]>l[2]-delta)&(s.lo[:s.first,2]<l[2]+.04)):
   if j==i or max(s.hi[j]-s.lo[j])>90:continue
   p,f=s.mesh(j)
   q=v[v[:,2]<=l[2]+.04].copy()[::max(1,len(v)//3000)]
   a=np.full(len(q),-1e5,'f')
   c.top(ptr(p),ptr(f),len(f),ptr(q),len(a),ptr(a))
   d=(q[:,2]-a).min()
   if d<delta:delta=d;support=int(j)
 records.append([i,k,round(float(gap[m]),4),round(float(above),4),round(float(delta),4),support,*v[m].tolist()])
json.dump(records,open(out,'w'),ensure_ascii=False)
