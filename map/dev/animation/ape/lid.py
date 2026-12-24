# 上眼皮：貼著眼睛表面做一片薄殼。睜眼時整片收在眉毛底下，閉眼時沿眼窩滑下來蓋到下眼線。骨 080 左、081 右，位移 LID_T 就是全閉
import os,sys
os.environ['NOLID']='1'
from ray import *
import scipy.ndimage as nd
z=np.load('eye_ray.npz');P,C,d,r,u,gu,gv=[z[k] for k in('P','C','d','r','u','gu','gv')];nv,nu=P.shape[:2]
m=((C.min(2)>150)&(C.max(2)-C.min(2)<60))|((C[...,0]>140)&(C[...,2]<90)&(C[...,1]>85))|(C.max(2)<46);m=nd.binary_closing(m,iterations=2);lb,n=nd.label(m);k=lb[int(nv*.55),44];m=nd.binary_fill_holes(lb==k)
xs=np.where(m.any(0))[0];x0,x1=xs[0],xs[-1];print('眼 欄',x0,x1);lo=np.array([np.where(m[:,x])[0][0] for x in range(x0,x1+1)],float);hi=np.array([np.where(m[:,x])[0][-1] for x in range(x0,x1+1)],float)
X=np.arange(x0,x1+1);t=(X-x0)/(x1-x0)*2-1;lo=np.polyval(np.polyfit(t,lo,5),t);hi=np.polyval(np.polyfit(t,hi,4),t)
nc,nr=21,9;cx=np.linspace(-1.,.95,nc);jx=np.interp(cx,t,X);b=np.interp(cx,t,lo)-1.6;h=np.interp(cx,t,hi)+1.5;h=np.maximum(h,b+.5)
# 深度抹平：只取眼睛表面，眉毛、臉頰落差用鄰近補
D=((P-P[nv//2,nu//2])@d);good=nd.binary_dilation(m,iterations=1)&np.isfinite(D);ii,jj=np.where(good);cf=lambda a,b_:np.c_[np.ones_like(a),a,b_,a*a,a*b_,b_*b_,a**3,a*a*b_,a*b_*b_,b_**3]
A_=cf((jj-44)/25.,(ii-28)/15.);w_,*_=np.linalg.lstsq(A_,D[ii,jj],rcond=None);print('眼面擬合殘差 mm',np.abs(A_@w_-D[ii,jj]).max()*1000);res=nd.gaussian_filter(np.where(good,D-(cf((np.tile(np.arange(nu),(nv,1)).ravel()-44)/25.,(np.repeat(np.arange(nv),nu)-28)/15.)@w_).reshape(nv,nu),0),1.)
def surf(j,i):
    base=P[nv//2,nu//2];gx=np.interp(j,np.arange(nu),gu)-gu[nu//2];gy=np.interp(i,np.arange(nv),gv)-gv[nv//2];dep=cf((j-44)/25.,(i-28)/15.)@w_+np.maximum(0,nd.map_coordinates(res,[i,j],order=1,mode='nearest'));return base+gx[:,None]*r+gy[:,None]*u+dep[:,None]*d
K=np.repeat(np.linspace(0,1,nr),nc);J_=np.tile(jx,nr);Bv=np.tile(b,nr);Hv=np.tile(h,nr);iv=Hv+(Bv-Hv)*K;closed=surf(J_,iv).reshape(nr,nc,3)
nrm=np.cross(np.gradient(closed,axis=1),np.gradient(closed,axis=0));nrm/=np.linalg.norm(nrm,axis=2,keepdims=True)
if (nrm@d).mean()<0:nrm=-nrm
closed=closed+nrm*(.0055+.0045*np.sin(np.pi*K.reshape(nr,nc))[:,:,None])
top=closed[0];hgt=np.linalg.norm(closed[-1]-top,axis=1);jm=hgt.argmax();T=(closed[-1]-top)[jm];T=T*1.02;print('全閉位移',T.round(4),'長 mm',round(np.linalg.norm(T)*1000,1))
UPX=float(os.environ.get('UPX','.23'));w=np.clip(((closed-top[None])@T)/(T@T),0,1)*(1-UPX)+UPX;In=float(os.environ.get('INN','0'))
opn=closed-w[:,:,None]*T
# 貼圖空白
from PIL import ImageDraw
f=dict(np.load('ape_full.npz'));tex_=f['tex'].copy()
if int(f['P'].shape[0])>25140:raise SystemExit('已經有眼皮')
im=Image.new('L',(2048,2048));dr=ImageDraw.Draw(im)
for a in (f['U'][f['I'].astype(int)]*2048):dr.polygon([tuple(p) for p in a],fill=255,outline=255)
occ=nd.binary_dilation(np.asarray(im)>0,iterations=6)
for x,y,S in f['paint']:occ[max(0,y-4):y+S+4,max(0,x-4):x+S+4]=True
for S in(48,40,32,24):
    cs=np.pad(occ.astype(np.int64).cumsum(0).cumsum(1),((1,0),(1,0)));fr=cs[S:,S:]-cs[:-S,S:]-cs[S:,:-S]+cs[:-S,:-S]
    if fr.min()==0:break
y,x=np.unravel_index(fr.argmin(),fr.shape);assert fr.min()==0;print('眼皮貼圖',S,x,y)
sk=C[2:8,40:60].reshape(-1,3);skin_=np.median(sk[sk[:,0]>170],axis=0);print('臉色',skin_);v=np.linspace(0,1,S)[:,None,None];col=skin_*(.90+.17*np.clip(v*1.6,0,1));ln=np.clip((v-.88)/.05,0,1);col=col*(1-ln)+np.array([58,32,20])*ln
rg=np.random.default_rng(5);ns=nd.gaussian_filter(rg.normal(size=(S,S)),(1.5,5));col=col*(1+ns[:,:,None]/abs(ns).max()*.04);tex_[y:y+S,x:x+S]=col.clip(0,255).round()
uv=np.c_[(x+3+np.tile(np.linspace(0,1,nc),nr)*(S-6))/2048,(y+2+K*(S-4))/2048]
tri=[]
for a in range(nr-1):
    for q in range(nc-1):p0,p1,p2,p3=a*nc+q,a*nc+q+1,(a+1)*nc+q,(a+1)*nc+q+1;tri+=[(p0,p1,p2),(p1,p3,p2)]
tri=np.array(tri);op=opn.reshape(-1,3);nn=nrm.reshape(-1,3);fn=np.cross(op[tri[:,1]]-op[tri[:,0]],op[tri[:,2]]-op[tri[:,0]]);c_=closed.reshape(-1,3);fc=np.cross(c_[tri[:,1]]-c_[tri[:,0]],c_[tri[:,2]]-c_[tri[:,0]])
if (fc@d).mean()<0:tri=tri[:,[0,2,1]]
# 嘴角骨 082：往下拉就把上揚的嘴角放平（死亡時用）。只帶兩個嘴角附近
P0=f['P'];Wd=np.zeros((len(P0),NJ+3));np.add.at(Wd,(np.arange(len(P0))[:,None],f['J']),f['W'])
CN=np.array([.235,1.105,1.74]);dc=np.linalg.norm((np.abs(P0*[1,0,0])+P0*[0,1,1]-CN)*[1,1.25,.8],axis=1);wc=.95*np.exp(-(dc/.10)**2)*(P0[:,2]>1.5);wc[wc<.03]=0
face=Wd[:,ID['030']]+Wd[:,ID['074']]+Wd[:,ID['075']];wc*=face;print('嘴角點',(wc>0).sum());Wd*=(1-wc)[:,None];Wd[:,NJ+2]=wc
o4=np.argsort(-Wd,1)[:,:4];w4=np.take_along_axis(Wd,o4,1);w4/=w4.sum(1,keepdims=True);f['J'],f['W']=o4,w4
# 兩腿之間零碎的褐色毛塊改成肚子的淺色絨毛：只動那一帶的貼圖
U_=f['U']*2048;I_=f['I'].astype(int);N_=f['N'];ce=P0[I_].mean(1);cand=np.where((np.abs(ce[:,0])<.26)&(ce[:,1]>.55)&(ce[:,1]<1.02)&(ce[:,2]>-.42)&(ce[:,2]<.22))[0]
ssm=lambda a,b_,x_:(lambda k_:k_*k_*(3-2*k_))(np.clip((x_-a)/(b_-a),0,1));wt_=np.zeros((2048,2048));hit=np.zeros((2048,2048),bool)
for t_ in cand:
    a_=U_[I_[t_]];lo_=np.floor(a_.min(0)).astype(int)-1;hi_=np.ceil(a_.max(0)).astype(int)+2;gx,gy=np.meshgrid(np.arange(lo_[0],hi_[0]),np.arange(lo_[1],hi_[1]));q=np.stack([gx+.5,gy+.5],2);M_=np.array([a_[1]-a_[0],a_[2]-a_[0]]).T
    if abs(np.linalg.det(M_))<1e-9:continue
    uv_=np.linalg.solve(M_,(q-a_[0]).reshape(-1,2).T).T;bc=np.c_[1-uv_.sum(1),uv_];ins=(bc>-.12).all(1)
    if not ins.any():continue
    p3=bc[ins]@P0[I_[t_]];n3=bc[ins]@N_[I_[t_]];n3/=np.linalg.norm(n3,axis=1,keepdims=True)
    rb_=tex_[gy.reshape(-1)[ins].clip(0,2047),gx.reshape(-1)[ins].clip(0,2047)].astype(int);k_=ssm(30,62,rb_[:,0]-rb_[:,2])*ssm(-.24,-.17,p3[:,2])*ssm(-.6,-.2,n3[:,2])*ssm(.235,.195,np.abs(p3[:,0]))*ssm(.50,.58,p3[:,1])*ssm(1.0,.94,p3[:,1])*ssm(-.36,-.24,p3[:,2]+.12*n3[:,2])*ssm(-.55,-.10,n3[:,2]-.55*n3[:,1])
    yy,xx=gy.reshape(-1)[ins].clip(0,2047),gx.reshape(-1)[ins].clip(0,2047);wt_[yy,xx]=np.maximum(wt_[yy,xx],k_);hit[yy,xx]=True
be=np.where((np.abs(P0[:,0])<.1)&(P0[:,1]<.8)&(P0[:,2]>.1)&(P0[:,2]<.6)&(N_[:,1]<-.7)&(np.arange(len(P0))<NBODY))[0];q=(U_[be]).astype(int).clip(0,2047);bel=np.median(tex_[q[:,1],q[:,0]],axis=0);print('肚色',bel,'改到像素',(wt_>.02).sum())
old=tex_.astype(float);lum=old.mean(2);sm=nd.gaussian_filter(lum,6);new=bel*(1+np.clip((lum-sm)/np.maximum(sm,20),-.25,.25)*.6)[:,:,None];tex_=(old*(1-wt_[:,:,None])+new*wt_[:,:,None]).clip(0,255).round().astype('u1')
import rig;n0=len(f['P']);N80=rig.NJ;Pn,Nn,Un,Jn,Wn,In_=[f['P']],[f['N']],[f['U']],[f['J']],[f['W']],[f['I'].astype(int)]
for s,bone in((1,N80),(-1,N80+1)):
    mir=np.array([s,1,1]);Pn.append(op*mir);Nn.append(nn*mir);Un.append(uv);Jn.append(np.tile([bone,rig.ID['030'],0,0],(nr*nc,1)));Wn.append(np.c_[w.ravel(),1-w.ravel(),np.zeros((nr*nc,2))]);In_.append((tri if s>0 else tri[:,[0,2,1]])+n0+(0 if s>0 else nr*nc))
f.update(P=np.concatenate(Pn),N=np.concatenate(Nn),U=np.concatenate(Un).astype('f4'),J=np.concatenate(Jn),W=np.concatenate(Wn),I=np.concatenate(In_).astype('u4'),tex=tex_,paint=np.r_[f['paint'],[[x,y,S]]],lidT=T,lidD=d,lidH=top.mean(0))
np.savez('ape_lid.npz',**f);print('頂點',len(f['P']),'三角',len(f['I']))
