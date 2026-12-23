# 基礎法杖（漂流木）：設定圖的輪廓撐成圓木、照筆觸起浮雕，水晶、銅環、繩線、銅箍用 Blender 另外建
import sys,numpy as np,cv2,math
from scipy import ndimage as nd
from skimage import measure
K=1.5;S=1.9/970
img=cv2.imread('/dev/shm/staff/L.png');img=cv2.bilateralFilter(img,7,16,2.2);m0=cv2.imread('/dev/shm/staff/Lm.png',0)>0
m0=nd.binary_opening(m0,iterations=1)
H,W=m0.shape
lab,n=nd.label(m0);m0=lab==np.argmax(np.bincount(lab.ravel())[1:])+1
cry=np.zeros_like(m0);cry[79:130,150:184]=1;cry[130:206,134:194]=1;cry[206:226,150:177]=1;wood=m0&~cry;lb,_n=nd.label(wood);wood=lb==np.argmax(np.bincount(lb.ravel())[1:])+1;wood=nd.binary_fill_holes(wood);wood[953:]=0
yy=np.arange(H);rows={}
def span(y):
    x=np.where(m0[y])[0];return (x[0]+x[-1]+1)/2,(x[-1]-x[0]+1)/2
for y in range(480,999):rows[y]=span(y)
for y in range(487,640):
    c,h=rows[y];wood[y]=0;wood[y,int(round(c-15.5)):int(round(c+15.5))]=1
for y in range(936,953):
    c,h=rows[934];wood[y]=0;wood[y,int(round(c-h+.4)):int(round(c+h-.4))]=1
# 孔洞補實：捲鬚中間的小洞保留
def fill(tex,ok):
    i=nd.distance_transform_edt(~ok,return_distances=False,return_indices=True);return tex[i[0],i[1]]
inner=nd.binary_erosion(wood,iterations=3);inner[485:640]=0
woodtex=fill(img,inner);woodtex=np.where(inner[...,None],img,cv2.GaussianBlur(woodtex,(0,0),1.2))
metal=m0.copy();metal[:486]=0;metal|=m0&cry
lab,n=nd.label(m0[79:226,132:198]);
mi=nd.binary_erosion(metal,iterations=2);metaltex=fill(img,mi);metaltex=np.where(mi[...,None],img,cv2.GaussianBlur(metaltex,(0,0),1.))
atlas=np.hstack([woodtex,metaltex]).astype(np.uint8);atlas=cv2.resize(atlas,None,fx=3,fy=3,interpolation=cv2.INTER_LANCZOS4)
sh=cv2.GaussianBlur(atlas,(0,0),2.2);atlas=np.clip(atlas.astype(np.float32)*1.18-sh.astype(np.float32)*.18,0,255).astype(np.uint8);q=atlas[340:670,(W+134)*3:(W+194)*3].astype(np.float32);q=np.clip((q-q.mean((0,1)))*1.35+q.mean((0,1))+6,0,255);atlas[340:670,(W+134)*3:(W+194)*3]=q.astype(np.uint8);cv2.imwrite('/dev/shm/staff/atlasA.png',atlas)
gray=cv2.cvtColor(np.hstack([woodtex,metaltex]).astype(np.uint8),cv2.COLOR_BGR2GRAY).astype(np.float32)
rel=cv2.GaussianBlur(gray,(0,0),.8)-cv2.GaussianBlur(gray,(0,0),6);rel=np.clip(rel/26,-1.3,1.3)
# ---- 木身：解泊松方程撐出圓截面
big=cv2.resize(wood.astype(np.float32),None,fx=K,fy=K,interpolation=cv2.INTER_CUBIC);big=cv2.GaussianBlur(big,(0,0),1.6);M=big>.5
h,w=M.shape;u=np.zeros((h,w),np.float32);d=nd.distance_transform_edt(M);u=(d*30).astype(np.float32)
from scipy.sparse import lil_matrix,coo_matrix
from scipy.sparse.linalg import spsolve
idx=-np.ones((h,w),int);ys,xs=np.where(M);idx[ys,xs]=np.arange(len(ys));r=[];c=[];v=[]
N=len(ys);r.append(np.arange(N));c.append(np.arange(N));v.append(np.full(N,4.))
for dy,dx in((1,0),(-1,0),(0,1),(0,-1)):
    q=idx[np.clip(ys+dy,0,h-1),np.clip(xs+dx,0,w-1)];k=q>=0;r.append(np.arange(N)[k]);c.append(q[k]);v.append(np.full(k.sum(),-1.))
A=coo_matrix((np.concatenate(v),(np.concatenate(r),np.concatenate(c))),(N,N)).tocsc();sol=spsolve(A,np.full(N,2.));u[:]=0;u[ys,xs]=sol
print('最大半徑',np.sqrt(u.max())/K)
gy,gx=np.gradient(cv2.GaussianBlur(u,(0,0),1));R=np.sqrt(np.maximum(u+(gx*gx+gy*gy)/4,1))
e4=nd.binary_erosion(M,iterations=4);ii=nd.distance_transform_edt(~e4,return_distances=False,return_indices=True);R=np.where(e4,R,R[ii[0],ii[1]]);R=cv2.GaussianBlur(R.astype(np.float32),(0,0),2)
# 邊界外往下延伸的斜率要接得上圓截面（2×半徑），不然側面會多一條平的稜
out,io=nd.distance_transform_edt(~M,return_indices=True);f2=np.where(M,u,-(out-.5)*2*R[io[0],io[1]]).astype(np.float32);f2=np.maximum(f2,-400)
Z=int(np.sqrt(u.max())+4);z=np.arange(-Z,Z+1)
vol=f2[...,None]-(z[None,None]**2/.92).astype(np.float32);print(vol.shape)
V,F,_,_=measure.marching_cubes(vol,0,step_size=1);del vol
P=np.c_[V[:,1]/K,V[:,0]/K,(V[:,2]-Z)/K]   # x右 y下 z前後（負＝正面）
# 平滑階梯
import scipy.sparse as sp
E_=np.r_[F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]];n_=len(P);G=sp.coo_matrix((np.ones(len(E_)),(E_[:,0],E_[:,1])),(n_,n_)).tocsr();G=((G+G.T)>0).astype(np.float32);D=sp.diags(1/np.asarray(G.sum(1)).ravel());L=D@G
for i in range(10):
    P=P+.5*(L@P-P);P=P-.52*(L@P-P)
def nor(P,F):
    f=np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]]);n=np.zeros_like(P)
    for k in range(3):np.add.at(n,F[:,k],f)
    return n/(np.linalg.norm(n,axis=1)[:,None]+1e-9)
n=nor(P,F)
if (n*(P-P.mean(0))).sum()<0:F=F[:,::-1];n=-n
bl=lambda a,x,y:nd.map_coordinates(a,[y,x],order=1,mode='nearest')
Rr=bl(R,P[:,0]*K,P[:,1]*K)/K;lat=np.linalg.norm(n[:,:2],axis=1);lat=np.clip(lat,1e-4,1);dn=lat*Rr;dt=2/np.pi*np.arcsin(np.minimum(lat,.9999))*Rr*.95
U=P[:,:2]-n[:,:2]/lat[:,None]*(dn-dt)[:,None]
tg=np.c_[-n[:,1],n[:,0]]/lat[:,None];tg*=np.sign(tg[:,1:]+1e-6);side=np.clip(1-np.abs(n[:,2])/.75,0,1)
U=U+tg*(P[:,2]*.55*side)[:,None]          # 側面取樣沿木紋斜著走，正反面交界才不是左右鏡射的一條縫
def noise(P,sc,seed):
    q=P/sc+seed*17.3;i=np.floor(q).astype(np.int64);f=q-i;f=f*f*(3-2*f);o=0
    for a in(0,1):
        for b in(0,1):
            for c in(0,1):
                h=(i[:,0]+a)*374761393+(i[:,1]+b)*668265263+(i[:,2]+c)*2147483647+seed*9973;h=(h^(h>>13))*1274126177;h=((h^(h>>16))&0xffff)/65535.
                o=o+h*np.abs(1-a-f[:,0])*np.abs(1-b-f[:,1])*np.abs(1-c-f[:,2])
    return o*2-1
# 側面中央：順著木身弧長鋪一條直木紋（取自杖身下段），和正面投影漸混
from skimage.graph import MCP_Geometric
g=MCP_Geometric(np.where(wood,1.,1e6));yb,xb=np.argwhere(wood)[-1];gd,_=g.find_costs([(int(yb),int(xb))]);gd[~wood]=0
ii=nd.distance_transform_edt(~wood,return_distances=False,return_indices=True);gd=nd.gaussian_filter(gd[ii[0],ii[1]],2)
gv=bl(gd,P[:,0],P[:,1]);tw=np.abs((gv+40)%540-270);sy=648+tw;sx=np.interp(sy,np.arange(480,999),[rows[y][0] for y in range(480,999)])+np.clip(P[:,2]/np.maximum(Rr,4),-1,1)*11
wt=woodtex.astype(np.float32);sc=np.stack([bl(wt[...,k],sx,sy) for k in range(3)],1);fr=np.stack([bl(cv2.GaussianBlur(wt[...,k],(0,0),14),P[:,0],P[:,1]) for k in range(3)],1);ref=np.stack([bl(cv2.GaussianBlur(wt[...,k],(0,0),14),sx,sy) for k in range(3)],1)
sc=np.clip(sc*(.25+.75*fr/np.maximum(ref,1)),0,255);sw=np.clip((lat-.62)/.26,0,1);sw=sw*sw*(3-2*sw)
hgt=bl(rel,U[:,0],U[:,1])*1.0*(1-.85*side)+side*(1.1*noise(P*[1,.28,1],7,1)+.5*noise(P*[1,.3,1],3.2,2))
back=n[:,2]>0
P=P+n*hgt[:,None]
# 深度方向：上半段往前彎，捲鬚朝前，正側面都有姿態
def deform(x,y):
    t=np.clip((470-y)/440,0,1);w=2.4*np.sin(y/61)*np.clip(np.abs(y-562)/110-.7,0,1)*np.clip((930-y)/60,0,1)
    tip=np.clip((x-150)/95,0,1)*np.clip((215-y)/60,0,1);return w+10*np.sin(t*np.pi*1.15)*(y<470)-22*tip**1.4
P[:,2]+=deform(P[:,0],P[:,1]);dz=float(deform(np.array(166.5),np.array(60.)))
np.savez('/dev/shm/staff/woodA.npz',P=P,F=F,U=U,W=W,H=H,rows=np.array([rows[y] for y in range(480,999)]),rel=rel,dz=dz,sc=sc[:,::-1].astype(np.uint8),sw=sw.astype(np.float32))
print('木身',len(F))
