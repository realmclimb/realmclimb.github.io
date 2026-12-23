# 遠模：牆身照常減面，牆頂換成一整塊有倒角的頂板（石縫交給烘焙），走面與兩端輪廓不會被減面吃掉
import sys; sys.path.insert(0,'/home/claude/tools')
import numpy as np, glbio, fastsimp, xatlas
src,dst,tg=sys.argv[1],sys.argv[2],int(sys.argv[3])
j,acc,img=glbio.load(src); pr=j['meshes'][0]['primitives'][0]
P=acc(pr['attributes']['POSITION']).astype(np.float64); F=acc(pr['indices']).reshape(-1,3).astype(np.int64)
S=9.4/700; Y0=(449-127)*S; Y1=(449-88)*S-.004; X0=(38-387.5)*S; X1=(737-387.5)*S; Z=1.31+.135; B=.07
q=np.round(P*20000).astype(np.int64); _,first,wid=np.unique(q,axis=0,return_index=True,return_inverse=True); wid=wid.ravel()
V=P[first]; Fw=wid[F]; Fw=Fw[(Fw[:,0]!=Fw[:,1])&(Fw[:,1]!=Fw[:,2])&(Fw[:,0]!=Fw[:,2])]
Fw=Fw[V[Fw][:,:,1].min(1)<Y0+.06]
def nor(V,F):
    n=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]]); N=np.zeros_like(V)
    for k in range(3): np.add.at(N,F[:,k],n)
    return N/(np.linalg.norm(N,axis=1,keepdims=True)+1e-12)
Fo,er=fastsimp.simplify(V,Fw,tg-60,None,nor(V,Fw),wn=0.5)
Fo,(Vc,Nc)=fastsimp.compact(Fo,V,nor(V,Fw))
pf=[(-Z,Y0-.012),(-Z,Y1-B),(-Z+B,Y1),(Z-B,Y1),(Z,Y1-B),(Z,Y0-.012)]   # 斷面（z,y），繞一圈
cv,cn,cf=[],[],[]
def quad(a,b,c,d):
    n=np.cross(np.subtract(b,a),np.subtract(c,a)); n=n/np.linalg.norm(n); i=len(cv); cv.extend([a,b,c,d]); cn.extend([n]*4); cf.extend([[i,i+1,i+2],[i,i+2,i+3]])
for k in range(6):
    a,b=pf[k],pf[(k+1)%6]
    for m in range(4):
        xa,xb=X0+(X1-X0)*m/4,X0+(X1-X0)*(m+1)/4; quad((xa,a[1],a[0]),(xb,a[1],a[0]),(xb,b[1],b[0]),(xa,b[1],b[0]))
for x,s in((X0,1),(X1,-1)):
    o=[(x,y,z) for z,y in pf][::s]
    for k in(1,3): quad(o[0],o[k],o[k+1],o[min(k+2,5)] if k==1 else o[5])
cv=np.array(cv,float);cn=np.array(cn,float);cf=np.array(cf)
c=np.array([0,(Y0+Y1)/2,0]); ctr=cv[cf].mean(1); g=np.cross(cv[cf[:,1]]-cv[cf[:,0]],cv[cf[:,2]]-cv[cf[:,0]]); bad=(g*(ctr-c)).sum(1)<0
cf[bad]=cf[bad][:,::-1]; fnn=np.cross(cv[cf[:,1]]-cv[cf[:,0]],cv[cf[:,2]]-cv[cf[:,0]]); ok=np.linalg.norm(fnn,axis=1)>1e-9; cf=cf[ok]; fnn=fnn[ok]
for f,n in zip(cf,fnn): cn[f]=n/np.linalg.norm(n)
A=np.vstack([Vc,cv]);N=np.vstack([Nc,cn]);T=np.vstack([Fo,cf+len(Vc)])
vm,idx,uv=xatlas.parametrize(A.astype(np.float32),T.astype(np.uint32))
glbio.write(dst,A[vm],N[vm],uv,idx.astype(np.int64),[],{'pbrMetallicRoughness':{'baseColorFactor':[1,1,1,1],'metallicFactor':0,'roughnessFactor':1}})
print('牆身',len(Fo),'頂板',len(cf),'誤差',round(er,4),'總面',len(idx))
