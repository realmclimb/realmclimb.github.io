# weld_parts.py 高模 輸出 近|遠：每個零件各自減面（照零件大小配面數），附零件編號，烘焙時不會互相染色
import sys;sys.path.insert(0,'/home/claude/tools')
import numpy as np,glbio,fastsimp,xatlas,json
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
src,dst,lv=sys.argv[1:4];B=json.load(open(sys.argv[4]))[lv]
j,acc,img=glbio.load(src);pr=j['meshes'][0]['primitives'][0]
P=acc(pr['attributes']['POSITION']).astype(np.float64);F=acc(pr['indices']).reshape(-1,3).astype(np.int64)
q=np.round(P*20000).astype(np.int64);_,first,wid=np.unique(q,axis=0,return_index=True,return_inverse=True);wid=wid.ravel();V=P[first];W=wid[F]
n=len(V);_,lab=connected_components(coo_matrix((np.ones(len(W)*2),(np.r_[W[:,0],W[:,1]],np.r_[W[:,1],W[:,2]])),(n,n)),directed=False);t=lab[W[:,0]]
np.save('/dev/shm/staff/hi_tag.npy',t);cnt=np.bincount(t);order=np.argsort(-cnt);print([int(cnt[i]) for i in order][:20])
VV=[];FF=[];TT=[];NN=[];o=0
for i in order:
    if cnt[i]<20:continue
    f=W[t==i];f=f[(f[:,0]!=f[:,1])&(f[:,1]!=f[:,2])&(f[:,0]!=f[:,2])];u,inv=np.unique(f,return_inverse=True);v=V[u];f=inv.reshape(-1,3)
    c=(v.min(0)+v.max(0))/2;s=v.max(0)-v.min(0)
    want=next((b[1] for b in B if b[0][0]<=len(f)<=b[0][1]),len(f))
    N=np.zeros_like(v);fn=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]])
    for k in range(3):np.add.at(N,f[:,k],fn)
    N/=np.linalg.norm(N,axis=1,keepdims=True)+1e-12
    if want<len(f):
        g,er=fastsimp.simplify(v,f,want,None,N,wn=.5);g,(v,N)=fastsimp.compact(g,v,N);f=g
    print('零件',i,int(cnt[i]),'->',len(f),'中心',c.round(2),'大小',s.round(2))
    VV.append(v);NN.append(N);FF.append(np.asarray(f)+o);TT.append(np.full(len(f),i));o+=len(v)
V=np.vstack(VV);N=np.vstack(NN);F=np.vstack(FF);T=np.concatenate(TT)
vm,idx,uv=xatlas.parametrize(V.astype(np.float32),F.astype(np.uint32))
same=np.all(np.sort(vm[idx],1)==np.sort(F,1),1).mean();print('面順序一致',same)
np.save('/dev/shm/staff/lo_tag.npy',T);glbio.write(dst,V[vm],N[vm],uv,idx.astype(np.int64),[],{'pbrMetallicRoughness':{'baseColorFactor':[1,1,1,1],'metallicFactor':0,'roughnessFactor':1}});print('面',len(idx))
