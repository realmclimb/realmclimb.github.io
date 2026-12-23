from utils import *
exec(open('survey.py').read().split("out=open")[0])
a=np.load('wg.npz');x=a['x']
for s,t in [(-1,a['a']),(1,a['c'])]:
 print(s,[(X,t[np.argmin(abs(x-X))]) for X in [610,629,640,652,674,690]])
D=list(csv.reader(open('details.csv')));W=csv.writer(open('adjust.csv','w'));W.writerow(D[0]);rows=[r for r in D[1:] if r[0]=='WG'];b=np.array([r[1:-1] for r in rows],float);I,l,x,y,z,d,g,sl,side,oc,ic,ap,dz,dx,dy=b.T
z=gh(x,y).astype(float);P=np.c_[x,y,z];U=np.full(len(x),4.)
for k in ['WG_ARCH','WG_END','WG_PIER']:
 for t in obj(k):
  m=t.min((0,1));M=t.max((0,1));ids=np.where((x>m[0]-3)&(x<M[0]+3)&(z<M[2])&(z+1.7>m[2]))[0]
  for j in np.unique(x[ids]//3):
   ii=ids[x[ids]//3==j];p=P[ii];V=t[(t[:,:,2].max(1)>p[:,2].min())&(t[:,:,0].min(1)<p[:,0].max()+3)&(t[:,:,0].max(1)>p[:,0].min()-3)]
   u=U[ii];fn(V,len(V),p,len(ii),u,.05,1.7);U[ii]=u
print('WG outer at ground')
for j,r in enumerate(rows):
 r[5]=round(z[j],5);r[6]=round(U[j],5);r[7]=round(U[j]-.35,5)
 if z[j]+1.7<([c for c in cols(1817,1819) if 'bot'in c][int(I[j])-1]['bot']) or z[j]+.3> [c for c in cols(1817,1819) if 'bot'in c][int(I[j])-1]['top']:r[-1]='other'
 W.writerow(r)
for r in D[1:]:
 if r[0]!='WG':W.writerow(r)
