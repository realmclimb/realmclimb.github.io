"""路線核心、草尖、任務入口及領地窄點。"""
from check import Scene,np,ptr,C,json,sys,TREE
from scipy.spatial import cKDTree
from scipy.ndimage import label
from collections import Counter
src,lib,dest=sys.argv[1:]
s=Scene(src);c=C.CDLL(lib);nav=json.load(open(src+'.json'))
path=nav['path'];routes=s.meta['routes']
axis=np.array([p[1:3] for p in path]);rt=cKDTree(axis)
p=np.array([[600+a[3,0],550-a[3,2]]for _,_,a in s.meshes[s.first:]])
d,k=rt.query(p)
road=[]
for j in np.where(d<3)[0]:
 tag=path[k[j]][0];w=routes[tag]['w'];i=int(j+s.first)
 if d[j]<w/2:road.append([i,s.rows[i][0],tag,*p[j].tolist(),round(w/2-d[j],3)])
cells=[];zones=[]
for h in nav['homes']:
 f=np.array(h['flags']);a,b=(f[:,:2]-f[:,:2].min(0)).astype(int).T
 grid=np.zeros((max(a)+1,max(b)+1),int);grid[a,b]=f[:,2]
 groups,n=label(grid>16)
 zones.append([h['sp'],h['X'],h['Y'],h['width'],len(a),int((grid==16).sum()),int(np.bincount(groups.ravel())[1:].max())])
 for x,y,flag in f:
  if flag==16:cells.append([h['sp'],h['X']+int(x),h['Y']+int(y)])
grass=np.memmap(src+'.grass','f','r').reshape(-1,4)
# 路中央半徑約 0.75m。包括只供導航的路線，另分草叢、長草適生格。
raster=np.zeros((1203,1103),bool)
for x,y in axis.astype(int):raster[max(x-1,0):x+2,max(y-1,0):y+2]=1
q=grass[raster[grass[:,0].astype(int),grass[:,1].astype(int)]]
d,k=rt.query(q[:,:2]);counts=Counter((path[j][0],'grass' if t>0 else 'potential')for j,t in zip(k[d<=.75],q[d<=.75,3]))
print('road',Counter((a[1],a[2])for a in road),counts,'cells',len(cells),flush=True)
gt=cKDTree(grass[:,:2],balanced_tree=False);deck=[]
for i,(key,_,lo,hi)in enumerate(s.rows[:s.first]):
 if key not in 'DK1 BR1 小屋 BoxGeometry BufferGeometry W3 A07 A09 A10 A13 A15 A16 A17 A21A A21B A21C A23'.split() or max(hi-lo)>90:continue
 idx=gt.query_ball_point(((hi+lo)/2)[:2],np.linalg.norm((hi-lo)[:2])*.5)
 if not idx:continue
 g=grass[idx];g=g[(g[:,2]+.65>lo[2])&(g[:,2]<hi[2])&(g[:,0]>=lo[0])&(g[:,1]>=lo[1])&(g[:,0]<=hi[0])&(g[:,1]<=hi[1])]
 if not len(g):continue
 v,t=s.mesh(i);z=np.full(len(g),-1e4,'f');xy=g[:,:3].copy()
 c.top(ptr(v),ptr(t),len(t),ptr(xy),len(g),ptr(z))
 for a,b in zip(g,z):
  if b>a[2] and a[2]+abs(a[3])*.4-.03>b:deck.append([i,key,*a.tolist(),float(b)])
print('deck',Counter(a[1] for a in deck),flush=True)
json.dump(dict(road=road,deck=deck,grass=[[a,b,n]for(a,b),n in counts.items()],cells=cells,zones=zones,quests=nav['quests'],tight=[r for r in path if not r[4]or r[3]<.75]),open(dest,'w'),ensure_ascii=False)
