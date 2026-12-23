# 用法：python3 -I weld_atlas.py 高模.glb 輸出.glb 目標面數
# 給 UV 很碎、減面卡在接縫的模型（例如 S5 廢棄郵筒的蔓草）：先按位置焊接、無視 UV 減面，再用 xatlas 重新展 UV。
# 輸出的 GLB 沒有貼圖，接著用 bake_color.py 把高模顏色烤上去。
import sys; sys.path.insert(0,'/home/claude/tools')
import numpy as np, glbio, fastsimp, xatlas
src,dst,tg=sys.argv[1],sys.argv[2],int(sys.argv[3])
j,acc,img=glbio.load(src); pr=j['meshes'][0]['primitives'][0]
P=acc(pr['attributes']['POSITION']).astype(np.float64); F=acc(pr['indices']).reshape(-1,3).astype(np.int64)
q=np.round(P*20000).astype(np.int64); _,first,wid=np.unique(q,axis=0,return_index=True,return_inverse=True); wid=wid.ravel()
V=P[first]; Fw=wid[F]; Fw=Fw[(Fw[:,0]!=Fw[:,1])&(Fw[:,1]!=Fw[:,2])&(Fw[:,0]!=Fw[:,2])]
fn=np.cross(V[Fw[:,1]]-V[Fw[:,0]],V[Fw[:,2]]-V[Fw[:,0]]); N=np.zeros_like(V)
for k in range(3): np.add.at(N,Fw[:,k],fn)
N/=np.linalg.norm(N,axis=1,keepdims=True)+1e-12
Fo,er=fastsimp.simplify(V,Fw,tg,None,N,wn=0.5)
Fo,(Vc,Nc)=fastsimp.compact(Fo,V,N)
# 縫底墊一片固定高度的薄板：減面後端部、外緣再怎麼凹，也不會低於走面 3 公分
S=9.4/700;x0,x1,y,z=(38-387.5)*S-.004,(737-387.5)*S+.004,(449-88)*S-.0245,1.372
n=len(Vc);Vc=np.vstack([Vc,[[x0,y,-z],[x0,y,z],[x1,y,z],[x1,y,-z]]]);Nc=np.vstack([Nc,[[0,1,0]]*4]);Fo=np.vstack([Fo,[[n,n+1,n+2],[n,n+2,n+3]]])
print('焊接頂點',len(V),'減面',len(Fw),'->',len(Fo),'誤差',round(er,4))
vm,idx,uv=xatlas.parametrize(Vc.astype(np.float32),Fo.astype(np.uint32))
V2=Vc[vm]; N2=Nc[vm]
glbio.write(dst,V2,N2,uv,idx.astype(np.int64),[],{'pbrMetallicRoughness':{'baseColorFactor':[1,1,1,1],'metallicFactor':0,'roughnessFactor':1}})
print('xatlas 頂點',len(V2),'面',len(idx),'輸出',dst)
