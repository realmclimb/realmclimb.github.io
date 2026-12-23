import numpy as np
from shape import *
build();M=np.load('mesh.npz')
def own(V,N,part):
    n=len(V);a,b,c,d=[np.zeros(s,np.float32) for s in((n,3),(n,2),n,(n,7))];L.bake(n,V.astype(np.float32).copy(),N.astype(np.float32).copy(),part,a,b,c,d);return d
V,N=M['rock0_0'],M['rock0_1'];i=own(V,N,0);R=[]
for r in np.unique(i[:,0]).astype(int):
    q=V[(i[:,0]==r)&(V[:,1]>-.05)]
    if len(q)<40 or r in(15,16):continue
    lo,hi=np.percentile(q,5,0),np.percentile(q,95,0);R.append([*lo,*hi]);print(r,len(q),lo.round(2),hi.round(2))
print('VEIN',str([[round(float(b[0]),2),-.4,round(float(b[2]),2),round(float(b[3]),2),round(float(b[4]),2),round(float(b[5]),2)] for b in R]).replace(' ','').replace('0.','.'))
V,N=M['ore0_0'],M['ore0_1'];c=[]
import trimesh
i=own(V,N,1);O=[]
for r in np.unique(i[i[:,6]>.5,0]).astype(int):
    q=V[(i[:,0]==r)&(i[:,6]>.5)]
    if len(q)<20:continue
    O.append([*np.percentile(q,4,0),*np.percentile(q,96,0)])
print('ORE',str([[round(float(x),2) for x in b] for b in O]).replace(' ','').replace('0.','.'))
