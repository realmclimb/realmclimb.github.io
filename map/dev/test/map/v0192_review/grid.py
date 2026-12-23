from utils import *
from scipy.spatial import cKDTree
w=list(csv.reader(open('walk.csv')))[1:]
for name in ['DK2','CWC']:
 a=np.array([r[1:8] for r in w if r[0]==name and r[8]=='walk'],float)
 pts=[];index={};m=0
 for b in (q['BWSEG'] if name=='DK2' else q['CWSEG']):
  if name=='DK2':
   dx=b['bx']-b['ax'];dy=b['by']-b['ay'];l=np.hypot(dx,dy);co=dx/l;si=dy/l;X=(b['ax']+b['bx'])/2;Y=(b['ay']+b['by'])/2;sl=(b['tb']-b['ta'])/l;H=(b['tb']+b['ta'])/2;N=max(1,int(l/(4*b['width']/2.43)+.5))
  else:co=np.cos(b['ang']);si=np.sin(b['ang']);X,Y,sl,H=b['X'],b['Y'],b['d'],b['top'];N=1
  for j in range(N):
   m+=1;i,sg,x,y,v,h,d=a[a[:,0]==m].T;z=H+sl*((x-X)*co+(y-Y)*si)
   pts.extend(np.c_[i,x,y,z,x-sg*si*d,y+sg*co*d,d])
 p=np.array(pts);u=p[np.isfinite(p[:,4])];tree=cKDTree(u[:,[4,5,3]]);dd=tree.query(p[:,1:4])[0]
 print(name,dd.max(),p[dd.argmax()],np.percentile(dd,[50,95,99]),(dd>.4).sum())
 np.savetxt(name+'.csv',np.c_[p[:,:4],dd],delimiter=',',header='id,x,y,height,nearest_edge_m',fmt='%.5f')
