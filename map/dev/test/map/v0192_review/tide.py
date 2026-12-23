from utils import *
D=json.load(open('river.json'));V=np.array(D['p']).reshape(-1,3);V[:,0]+=600;V[:,2]=550-V[:,2];V=np.c_[V[:,0],V[:,2],V[:,1],D['f']]
def sample(x,y,o):
 for a,b,c in V[np.array(D['i']).reshape(-1,3)]:
  u=b-a;v=c-a;M=np.array([u[:2],v[:2]]).T
  if abs(np.linalg.det(M))<1e-8:continue
  i,j=np.linalg.solve(M,[x-a[0],y-a[1]])
  if min(i,j,1-i-j)>-1e-7:
   p=a+i*u+j*v;return p[2]+p[3]*o
 return np.nan
for x,y in [(576.048,862.905),(565,885),(584.002,819.99),(583.998,820.01),(564,840.5),(563.75,842.75),(564,842),(573,870),(580,853),(558,870)]:
 print(x,y,[round(sample(x,y,o),4) for o in [-1,0,.8]])
