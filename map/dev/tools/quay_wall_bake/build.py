# build.py <A|B> : 高度場 → 三階減面 → 逐階烘焙
import sys,time,numpy as np,cv2,os,json,trimesh,fast_simplification as fs
import sys
if sys.argv[1]=='T':import wall_t as _w
else:import wall as _w
globals().update({k:v for k,v in vars(_w).items() if not k.startswith('__')});from paint import color
from scipy import ndimage as nd
try:open('/proc/self/autogroup','w').write('-4')
except Exception:pass
kind=sys.argv[1];only=[int(x) for x in sys.argv[2].split(',')] if len(sys.argv)>2 else [0,1,2];t0=time.time();log=lambda *a:print(*a,round(time.time()-t0),flush=True)
E=.012;X0,X1=-E,PER+E;TW=kind=='T'
if TW:X0,X1=-5.14,5.14;_w.ZB=W0-1.55;tower();L.settmax.argtypes=[C.c_float];L.settmax(4.6)
else:panel(kind)
o,VH=frame()
def mesh():
    W,H=(600,640) if TW else (368,640);T,P=field(W,H,1,None,X0,X1);P=P.copy()
    if not TW:P[:,0,0]=X0;P[:,-1,0]=X1   # 2：每 1.5 公分一點
    i=np.arange(W*H).reshape(H,W);a,b,c,d=i[:-1,:-1],i[:-1,1:],i[1:,1:],i[1:,:-1];F=np.concatenate([np.stack([a,d,c],-1).reshape(-1,3),np.stack([a,c,b],-1).reshape(-1,3)]);return P.reshape(-1,3),F.astype(np.int32)
color_=lambda *a:color(*a).clip(4,240).astype(np.uint8)
V,F=mesh()
if TW:   # 只留正面這一片：沿 x=±z 兩個對角面切（和轉九十度的鄰面剛好接上）
    q=V[F].mean(1);F=F[np.abs(q[:,0])<=q[:,2]+.035]   # 多留 3.5 公分包過稜，兩面疊住不露縫
    u_,i_=np.unique(F,return_inverse=True);V,F=V[u_],i_.reshape(-1,3).astype(np.int32)
log('mesh',len(F));out={}
SZ=[(2560,2304),(1280,1152),(320,288)] if TW else [(1536,2304),(768,1152),(192,288)]
for lv,n in enumerate((8000,2000,360) if TW else (9000,2400,420)):
    v,t=V,F
    for ag in(4,5,6,7,8,8):
        if len(t)<=n*1.05:break
        v,t=fs.simplify(v.astype(np.float32),t.astype(np.int32),target_count=n,agg=ag)
    v=v.astype(np.float32)
    # 邊界釘回接縫；上下緣釘平
    if not TW:v[v[:,0]<X0+.02,0]=X0;v[v[:,0]>X1-.02,0]=X1
    m=trimesh.Trimesh(v,t,process=True);v,t=np.asarray(m.vertices,np.float32),np.asarray(m.faces,np.int32);nn=np.asarray(m.vertex_normals,np.float32).copy()
    e=(v[:,0]<=X0+1e-4)|(v[:,0]>=X1-1e-4)
    if not TW:nn[e,0]=0
    nn/=np.maximum(np.linalg.norm(nn,axis=1,keepdims=True),1e-6);us=np.zeros(len(v),bool);us[t]=True;mp_=np.cumsum(us)-1;v,nn,t=v[us],nn[us],mp_[t].astype(np.int32)
    uv=np.stack([(v[:,0]-X0)/(X1-X0),((o-v)@RD[1]+(0))/VH],1).astype(np.float32);uv[:,1]=np.clip(uv[:,1],0,1);out[lv]=(v,nn,uv,t);log(lv,len(t),len(v))
np.savez(f'mesh_{kind}.npz',**{f'{k}_{i}':x for k,q in out.items() for i,x in enumerate(q)})
w,h=SZ[0];ck=f'bake_{kind}.npz'
if os.path.exists(ck) and '-f' not in sys.argv:d=np.load(ck);P,n,c,a,i=[d[x] for x in 'Pncai']
else:
    q,_=field(w//4,h//4,1,None,X0,X1);T0=nd.minimum_filter(cv2.resize(q,(w,h),interpolation=cv2.INTER_NEAREST),9)-.02
    _,P=field(w,h,1,T0,X0,X1);log('field');P=P.reshape(-1,3);n,c,a,i=bake(P);np.savez(ck,P=P,n=n,c=c,a=a,i=i)
log('bake');col=np.concatenate([color_(P[k:k+250000],n[k:k+250000],c[k:k+250000],a[k:k+250000],i[k:k+250000]) for k in range(0,len(P),250000)])
IM=col.reshape(h,w,3);NN=n.reshape(h,w,3);del P,c,a,i,V,F
for lv in only:
    W,H=SZ[lv];im,N=IM,NN
    if lv:im=cv2.resize(im,(W,H),interpolation=cv2.INTER_AREA);N=cv2.resize(N,(W,H),interpolation=cv2.INTER_AREA);N=N/np.linalg.norm(N,axis=2,keepdims=True)
    v,nn,uv,t=out[lv];S=max(W,H);k=S*S;Pm,Nr,Tn,Bn=[np.zeros((k,3),np.float32) for _ in range(4)];mk=np.zeros(k,np.uint8);u2=uv.copy();u2[:,0]*=W/S;u2[:,1]*=H/S
    L.raster(S,len(t),t.astype(np.int32).copy(),v.copy(),nn.copy(),u2.copy(),Pm,Nr,Tn,Bn,mk);g=mk.reshape(S,S)[:H,:W]>0;cut=lambda q:q.reshape(S,S,3)[:H,:W]
    nr=cut(Nr);nr=np.where(g[...,None],nr,N);nr=nr/np.maximum(np.linalg.norm(nr,axis=2,keepdims=True),1e-6);tt=np.where(g[...,None],cut(Tn),np.array([1.,0,0]));bb=np.where(g[...,None],cut(Bn),-RD[1][None,None])
    f1=lambda x:x/np.maximum(np.linalg.norm(x,axis=2,keepdims=True),1e-9);tt=f1(tt-nr*(tt*nr).sum(2,keepdims=True));bb=f1(bb-nr*(bb*nr).sum(2,keepdims=True))
    tn=np.stack([(N*tt).sum(2),(N*bb).sum(2),np.clip((N*nr).sum(2),.15,1)],2);tn=f1(tn);nm=(tn*.5+.5)*255
    cv2.imwrite(f'{kind}{lv}_c.png',im.astype(np.uint8));cv2.imwrite(f'{kind}{lv}_n.png',nm[...,::-1].astype(np.uint8));log('done',lv,round(g.mean(),3))
