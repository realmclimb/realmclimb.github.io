from ape import *
g=Glb('/home/claude/fixwork/keep/ape_tool/ape_rig.glb')
P,N,U,J,W,I=g.P,g.N/np.linalg.norm(g.N,axis=1,keepdims=True),g.U.astype(float),g.J,g.W,g.I.astype(int)
ZC=1.60;q=np.load('dark.npy')
th=lambda x:np.arctan2(x[...,0],x[...,2]-ZC)
# 唇線：先用粗略弧線圈住暗點，再逐角度取中線，擬合左右對稱的曲線
g0=lambda t:1.012+.118*(np.abs(t)/1.05)**1.7
t=th(q);k=(abs(q[:,1]-g0(t))<.022)&(abs(t)<1.15)&(q[:,2]>1.6);t,y=abs(t[k]),q[k,1]
b=np.arange(0,1.2,.04);c=[];
for a in b:
    s=y[(t>=a)&(t<a+.04)]
    if len(s)>6:c.append((a+.02,np.median(s),len(s)))
c=np.array(c);print(np.c_[c].round(3).tolist())
np.save('lip.npy',c)
TC=.925;co=np.polyfit(np.r_[-c[:,0],c[:,0]],np.r_[c[:,1],c[:,1]],6,w=np.r_[c[:,2],c[:,2]]**.5);H=lambda t:np.polyval(co,np.clip(t,-1.0,1.0))
f=lambda x:x[...,1]-H(th(x));key=lambda x:tuple(np.round(np.asarray(x)*1e6).astype(int))
nw=len(g.joints);Wd=np.zeros((len(P),nw));np.add.at(Wd,(np.arange(len(P))[:,None],J),W)
ss=lambda a,b,x:(lambda k:k*k*(3-2*k))(np.clip((x-a)/(b-a),0,1))
iJ,iH=g.id['074'],g.id['030'];nl=nw
def share(x,side=0):
    """這一點該有多少跟著下顎：唇線以下是 1、以上是 0，嘴角附近各半，往耳後與喉嚨淡出"""
    t=np.abs(th(x));d=f(x);back=ss(1.40,1.68,x[...,2]);k=ss(.55,TC,t)
    s=np.where(d<0,-1,1) if side==0 else np.full(np.shape(t),side)
    near=np.where(s<0,1-.5*k*ss(-.09,0,d),.5*k*ss(.09,0,d))
    return np.where(t<TC,near,ss(.09,-.09,d))*back
s0=Wd[:,iJ]+Wd[:,iH];F=(P[:,2]>1.38)&(P[:,1]<1.26)&(P[:,1]>.85);j=np.where(F,share(P),0.);Wd[:,iJ]=s0*j;Wd[:,iH]=s0*(1-j)
reg=(P[I][:,:,2].min(1)>1.62)&(abs(th(P[I])).max(1)<1.25)&(P[I][:,:,1].max(1)<1.2)
fv=f(P);fv[abs(fv)<1e-7]=1e-7;cr={}
def crossing(a,b):
    a,b=min(a,b),max(a,b)
    if (a,b) not in cr:
        r=None
        if fv[a]*fv[b]<0:
            lo,hi=0.,1.
            for _ in range(40):
                m=(lo+hi)/2;lo,hi=(m,hi) if f(P[a]+(P[b]-P[a])*m)*fv[a]>0 else (lo,m)
            x=P[a]+(P[b]-P[a])*lo;r=(lo,x,float(th(x)))
        cr[a,b]=r
    return cr[a,b]
for T in I[reg]:
    for e in range(3):crossing(T[e],T[(e+1)%3])
ts=sorted({round(r[2],7) for r in cr.values() if r and abs(r[2])<TC+.03});L0,L1=ts[0],ts[-1];inside=lambda t:L0+1e-5<t<L1-1e-5;on=lambda r:r is not None and L0-1e-5<=r[2]<=L1+1e-5
ext=[[],[],[],[]];new={};n0=len(P)
def vert(a,b,side):
    a,b=min(a,b),max(a,b);lam,x,t=cr[a,b];side=side if inside(t) else 0;k=(a,b,side)
    if k not in new:
        new[k]=n0+len(ext[0]);w=Wd[a]*(1-lam)+Wd[b]*lam;s=w[iJ]+w[iH];e=float(share(x,side)) if side else .5*float(ss(1.40,1.68,x[2]));w[iJ]=s*e;w[iH]=s*(1-e)
        for q_,v in zip(ext,(x,N[a]*(1-lam)+N[b]*lam,U[a]*(1-lam)+U[b]*lam,w)):q_.append(v)
    return new[k]
out=[];tri3=0
for T,rg in zip(I,reg):
    x=[crossing(T[e],T[(e+1)%3]) if rg else None for e in range(3)];x=[r if on(r) else None for r in x];n=sum(r is not None for r in x)
    if n==0:out.append(tuple(T))
    elif n==1:
        e=next(i for i in range(3) if x[i]);a,b,o=T[e],T[(e+1)%3],T[(e+2)%3];assert not inside(x[e][2]),x[e][2];v=vert(a,b,0);out+=[(a,v,o),(v,b,o)]
    else:
        e=next(i for i in range(3) if x[i] is None);a,b,o=T[e],T[(e+1)%3],T[(e+2)%3];so=1 if fv[o]>0 else -1
        p1,p2,q1,q2=vert(b,o,so),vert(o,a,so),vert(b,o,-so),vert(o,a,-so);out+=[(p1,o,p2),(a,b,q1),(a,q1,q2)];tri3+=1
P2=np.r_[P,ext[0]];N2=np.r_[N,ext[1]];U2=np.r_[U,ext[2]];W2=np.c_[np.r_[Wd,ext[3]],np.zeros(n0+len(ext[0]))]
sd=np.zeros(len(P2),int);sd[n0:]=[k[2] for k in new]
def lifted(x,side):
    """上唇骨的份量：唇緣最多，往鼻翼與嘴角淡出"""
    return (1-ss(0,.10,np.maximum(f(x),0)))*(1-ss(.40,.88,np.abs(th(x))))*(side>=0)
q_=np.where(sd!=0,sd,np.where(f(P2)<0,-1,1));q_[(sd==0)&(np.arange(len(P2))>=n0)]=-1
l_=np.where((P2[:,2]>1.6)&(P2[:,1]>.95)&(P2[:,1]<1.2),lifted(P2,q_),0.);W2[:,nl]=W2[:,iH]*l_;W2[:,iH]*=1-l_
# ---- 口腔袋
rim={}
for (a,b),r in cr.items():
    if on(r):rim.setdefault(key(r[1]),(r[2],r[1]))
rim=sorted(rim.values(),key=lambda r:r[0]);X=np.array([r[1] for r in rim]);T_=np.array([r[0] for r in rim]);m=len(X);print('切口',round(L0,3),round(L1,3),'切開三角',tri3,'唇緣點',m)
A=dict(P=[],N=[],U=[],W=[],I=[])
UV0=None
def colour(name):return PATCH[name]
def add(p,uv,w,tri,n=None):
    p=np.asarray(p,float);tri=np.asarray(tri,int);b=len(P2)+sum(len(x) for x in A['P'])
    if n is None:
        n=np.zeros_like(p);fn=np.cross(p[tri[:,1]]-p[tri[:,0]],p[tri[:,2]]-p[tri[:,0]])
        for k in range(3):np.add.at(n,tri[:,k],fn)
        n/=np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
    A['P'].append(p);A['N'].append(n);A['U'].append(np.asarray(uv,float));A['W'].append(w);A['I'].append(tri+b)
def wt(jaw,lip=0.):
    w=np.zeros((len(jaw),nw+1));w[:,iJ]=jaw;w[:,nl]=(1-jaw)*lip;w[:,iH]=1-w.sum(1);return w
# 貼圖上找沒用到的空白
from PIL import ImageDraw
im=Image.new('L',(2048,2048));dr=ImageDraw.Draw(im)
for a,b_,c_ in U[I]*2048:dr.polygon([tuple(a),tuple(b_),tuple(c_)],fill=255,outline=255)
occ=np.asarray(im)>0;import scipy.ndimage as nd
occ0=occ.copy();occ=nd.binary_dilation(occ0,iterations=6);PATCH={};rg=np.random.default_rng(3);paint=[]
def stroke(c0,c1,h,w,amp=7,sm=(6,1.6)):
    v=np.linspace(0,1,h)[:,None,None];b=np.array(c0)*(1-v)+np.array(c1)*v;n=nd.gaussian_filter(rg.normal(size=(h,w)),sm);n/=abs(n).max();return b*(1+n[:,:,None]*amp/100)
for name,c0,c1,amp in(('cavity',(150,66,58),(58,18,20),7),('tooth',(214,186,146),(246,238,220),5),('tongue',(206,104,98),(166,70,70),9),('gum',(196,104,92),(172,82,76),7)):
    for S in(72,64,56,48,40,32,24):
        cs=np.pad(occ.astype(np.int64).cumsum(0).cumsum(1),((1,0),(1,0)));fr=cs[S:,S:]-cs[:-S,S:]-cs[S:,:-S]+cs[:-S,:-S]
        if fr.min()==0:break
    y,x=np.unravel_index(fr.argmin(),fr.shape);assert fr.min()==0,name;PATCH[name]=(x,y,S);occ[y:y+S,x:x+S]=True;paint.append((x,y,S,stroke(c0,c1,S,S,amp)));print('貼圖空白',name,S,'px',x,y)
def UVof(name,u,v):
    x,y,S=PATCH[name];return np.c_[(x+3+np.clip(np.broadcast_to(u,np.broadcast(u,v).shape),0,1)*(S-6))/2048,(y+3+np.clip(np.broadcast_to(v,np.broadcast(u,v).shape),0,1)*(S-6))/2048]
# 外皮的密集取樣：內部零件都要在它裡面 4 公釐以上
from scipy.spatial import cKDTree
Tm=I[(P[I][:,:,2].min(1)>1.5)&(P[I][:,:,1].max(1)<1.26)&(P[I][:,:,1].min(1)>.9)];bb=rg.random((len(Tm),40,2));fl=bb.sum(2)>1;bb[fl]=1-bb[fl];bb=np.concatenate([1-bb.sum(2,keepdims=True),bb],2)
SK=np.einsum('tkc,tcd->tkd',bb,P[Tm]).reshape(-1,3);SN=np.repeat(np.cross(P[Tm[:,1]]-P[Tm[:,0]],P[Tm[:,2]]-P[Tm[:,0]]),40,0);SN/=np.linalg.norm(SN,axis=1,keepdims=True);KD=cKDTree(SK)
def out_by(p,keep=.004):
    _,q=KD.query(p,k=6);d=np.einsum('nkd,nkd->nk',p[:,None]-SK[q],SN[q]);return np.sort(d,1)[:,4]+keep     # 正值＝要往裡推多少
def tuck(p,o):
    for _ in range(30):
        e=out_by(p).max()
        if e<=0:break
        p=p-np.asarray(o)*max(e,.001)
    return p
# 口腔袋：上緣由左到右、下緣由右到左繞一圈，一環一環往裡收；上半跟頭、下半跟顎
idx=[(i,1) for i in range(m)]+[(i,-1) for i in range(m-2,0,-1)];M=len(idx)
xi=np.array([i for i,_ in idx]);sg=np.array([a if 0<i<m-1 else 0 for i,a in idx]);tq=T_[xi];edge=1-ss(.55,.92,abs(tq))
nrm=np.c_[np.sin(tq),np.zeros(M),np.cos(tq)];TH=np.array([0,1.055,1.60])      # 喉嚨
R=[]
for k,(inn,upv,dn) in enumerate([(0,0,0),(.009,0,-.0085),(.020,.009,.002),(.026,.030,.022),(.050,.046,.030),(.095,.052,.032),(.150,.045,.030),(.215,.028,.022)]):
    p=X[xi]-nrm*np.minimum(inn,np.linalg.norm((X[xi]-TH)[:,[0,2]],axis=1)*.8)[:,None];p[:,1]+=np.where(sg>0,upv,np.where(sg<0,-dn,0))*(edge if dn>=0 else 1-ss(.80,.92,abs(tq)));R.append(p)
for k in range(1,8):
    e_=np.maximum(out_by(R[k],(.0055,.0095,.012)[min(k,3)-1]),0);R[k]=R[k]-nrm*e_[:,None]
R.append(R[-1]*.35+TH*.65);R=np.array(R);nr=len(R)
js=np.where(sg>0,[share(x,1) for x in X[xi]],np.where(sg<0,[share(x,-1) for x in X[xi]],[.5*ss(1.40,1.68,x[2]) for x in X[xi]]));lp=np.where(sg>=0,lifted(X[xi],np.ones(M)),0)
pv,uv,ww=[],[],[]
for k in range(nr):
    a=k/(nr-1);pv.append(R[k]);uv.append(UVof('cavity',(np.arange(M)/M*3)%1*.9+.05,np.full(M,min(1,a*1.25))));ww.append(wt(js*(1-.5*max(0,a-.62)/.38),lp*[1,1,1,.85,.5,.2,0,0,0][k]))
pv.append(TH[None]);uv.append(UVof('cavity',np.array([.5]),np.array([1.])));ww.append(wt(np.array([.4])))
tr=[]
for k in range(nr-1):
    for q in range(M):a,b_,c_,d_=k*M+q,k*M+(q+1)%M,(k+1)*M+q,(k+1)*M+(q+1)%M;tr+=[(a,b_,c_),(b_,d_,c_)]
tr+=[((nr-1)*M+q,(nr-1)*M+(q+1)%M,nr*M) for q in range(M)];pv=np.concatenate(pv);tr=np.array(tr)
fn=np.cross(pv[tr[:,1]]-pv[tr[:,0]],pv[tr[:,2]]-pv[tr[:,0]]);ctr=pv[tr].mean(1)
if (fn*(np.array([0,1.055,1.75])-ctr)).sum()<0:tr=tr[:,[0,2,1]]
add(pv,np.concatenate(uv),np.concatenate(ww),tr)
# 牙：沿齒弓排，牙根埋在牙齦裡；上排閉嘴時落在下唇內側
def arc(inset):
    a=np.linspace(-.80,.80,161);x=np.array([np.interp(a,T_,X[:,d_]) for d_ in range(3)]).T;x-=np.c_[np.sin(a),0*a,np.cos(a)]*inset;L=np.r_[0,np.cumsum(np.linalg.norm(np.diff(x[:,[0,2]],axis=0),axis=1))];return a,x,L-L[80]
def tooth(c_,out,w,d_,y0,y1,tip,jaw,lip):
    """上寬下窄、四邊圓角的小牙；tip 0 平、1 尖"""
    s_=np.cross([0,1,0],out);n=10;an=np.arange(n)/n*2*np.pi;P_,V_=[],[]
    for v,k in((0,.86),(.35,1),(.72,1-.18-.34*tip),(.92,.60-.42*tip),(1,.18-.14*tip)):
        q=c_+s_[None]*(np.sign(np.cos(an))*abs(np.cos(an))**.6*w/2*k)[:,None]+out[None]*(np.sin(an)*d_/2*k)[:,None]-out[None]*0;q[:,1]=y0+(y1-y0)*v;q+=out[None]*(tip*.006*np.sin(v*np.pi/2)+0);P_.append(q);V_.append(np.full(n,.15+.85*v))
    P_.append(np.array([[*(P_[-1].mean(0))]]));V_.append([1.]);p=np.concatenate(P_);v=np.concatenate(V_);t_=[]
    for k in range(4):
        for q in range(n):a,b_,e,h_=k*n+q,k*n+(q+1)%n,(k+1)*n+q,(k+1)*n+(q+1)%n;t_+=[(a,b_,e),(b_,h_,e)]
    t_+=[(4*n+q,4*n+(q+1)%n,5*n) for q in range(n)];t_=np.array(t_);fn=np.cross(p[t_[:,1]]-p[t_[:,0]],p[t_[:,2]]-p[t_[:,0]])
    if (fn*(p[t_].mean(1)-p.mean(0))).sum()<0:t_=t_[:,[0,2,1]]
    p=tuck(p,out)
    add(p,UVof('tooth',np.tile(np.linspace(.1,.9,n),6)[:len(p)],v),wt(np.full(len(p),jaw),lip),t_)
W_=[.030,.026,.031,.026,.028,.030];nt=0      # 門牙、側門牙、犬齒、前臼齒…（單側）
for up_,inset,gap in((1,.019,.0),(-1,.030,.0)):
    a,x,L=arc(inset);k_=1. if up_>0 else .86;s_=0
    for i_,w in enumerate(W_):
        w=w*k_;mid=s_+w/2;s_+=w*1.02
        for side in(1,-1):
            c_=np.array([np.interp(side*mid,L,x[:,d_]) for d_ in range(3)]);t0=np.interp(side*mid,L,a);o_=np.array([np.sin(t0),0,np.cos(t0)]);y=c_[1];can=i_==2
            if up_>0:tooth(c_,o_,w*(1.08 if can else 1),.017,y+.030,y-(.031 if can else .012-.001*i_),.9 if can else .12,0.,0.)
            else:tooth(c_,o_,w*(1.02 if can else 1),.015,y-.026,y+(.020 if can else .004),.85 if can else .12,1.,0.)
            nt+=1
    # 牙齦
    g_=np.linspace(-.80,.80,41);gx=np.array([np.interp(g_,a,x[:,d_]) for d_ in range(3)]).T;o_=np.c_[np.sin(g_),0*g_,np.cos(g_)];pr=[]
    for off,yy_ in((.0095,.034),(.0115,.018),(.0085,.0105),(-.0085,.0105),(-.0125,.020),(-.012,.034)):
        q=gx+o_*off;q[:,1]+=up_*yy_*(1 if up_>0 else .92);pr.append(q)
    n=41;pr=np.array(pr)
    for q in range(n):pr[:,q]=tuck(pr[:,q],o_[q])
    lw=[np.zeros(n)]*6
    if up_>0:
        # 上牙齦往外接到上唇內側：接唇的兩排跟著上唇骨，翻唇時牙齦留在原位、中間這片撐開，不會露出縫
        rx_=np.array([np.interp(g_,T_,X[:,d_]) for d_ in range(3)]).T;lf_=lifted(rx_,np.ones(n));ex=[]
        for in_,yy_,kk in((.004,.0015,1.),(.0075,.016,.62),(.0085,.030,.22)):
            q_=rx_-o_*in_;q_[:,1]+=yy_;ex.append(np.array([tuck(q_[None,i],o_[i])[0] for i in range(n)]));lw=[None]+lw
        pr=np.r_[np.array(ex),pr];lw=[lf_*k_ for k_ in(1.,.62,.22)]+lw[3:]
    nk=len(pr);p=np.concatenate(pr);t_=[]
    for k in range(nk-1):
        for q in range(n-1):a1,b1,c1,d1=k*n+q,k*n+q+1,(k+1)*n+q,(k+1)*n+q+1;t_+=[(a1,b1,c1),(b1,d1,c1)]
    t_=np.array(t_);fn=np.cross(p[t_[:,1]]-p[t_[:,0]],p[t_[:,2]]-p[t_[:,0]]);ce=np.repeat(np.array([gx.mean(0)]),len(t_),0)
    if (fn[2*(nk-5)*(n-1)+n]@o_[n//2])<0:t_=t_[:,[0,2,1]]
    gn=np.zeros_like(p);fn=np.cross(p[t_[:,1]]-p[t_[:,0]],p[t_[:,2]]-p[t_[:,0]])
    for k in range(3):np.add.at(gn,t_[:,k],fn)
    gn/=np.maximum(np.linalg.norm(gn,axis=1,keepdims=True),1e-12)
    if nk>6:   # 接唇那片朝下，照原法線會黑成一條縫：法線改朝外，和牙齦同樣受光
        gn[:4*n]=np.tile(o_,(4,1))*.9+np.array([0,.25,0]);gn/=np.linalg.norm(gn,axis=1,keepdims=True)
    add(p,UVof('gum',np.tile(np.linspace(0,1,n),nk),np.repeat(np.r_[np.linspace(.35,0,nk-6),np.linspace(0,1,6)] if nk>6 else np.linspace(0,1,6),n)),wt(np.full(len(p),0. if up_>0 else 1.),np.concatenate(lw)),t_,n=gn)
# 舌：前端圓、中央一道溝，躺在下排牙後面
nx,nz=9,15;p,uvs=[],[]
for face in(1,-1):
    for a in range(nz):
        v=a/(nz-1);z=1.63+v*.205;w=.066*np.sqrt(max(0,1-max(0,(v-.62)/.38)**2.2))*(.86+.14*np.sin(v*2.6));yb=np.interp(z-ZC,[.0,.1,.2,.3],[H(.55)-.052,H(.4)-.040,H(.2)-.026,H(0)-.020])
        for b_ in range(nx):
            u=b_/(nx-1)*2-1;h_=.013*(1-u*u)**.5*(1-.55*max(0,v-.7)/.3);p.append([u*w,yb+(h_-.005*np.exp(-(u*4)**2) if face>0 else -h_*.7),z]);uvs.append((b_/(nx-1),.15+.8*(1-v)))
p=np.array(p);e_=np.maximum(out_by(p,.008),0);p[:,1]+=e_*.6;p[:,2]-=e_*.8;p[:,1]+=max(0,0);t_=[]
for fc in(0,1):
    for a in range(nz-1):
        for b_ in range(nx-1):
            q=fc*nx*nz+a*nx+b_;x4=(q,q+1,q+nx,q+nx+1);t_+=[(x4[0],x4[2],x4[1]),(x4[1],x4[2],x4[3])] if fc==0 else [(x4[0],x4[1],x4[2]),(x4[1],x4[3],x4[2])]
uvs=np.array(uvs);add(p,UVof('tongue',uvs[:,0],uvs[:,1]),wt(np.full(len(p),1.)*np.clip((p[:,2]-1.58)/.08,.6,1)),np.array(t_))
P3=np.r_[P2,*A['P']];N3=np.r_[N2,*A['N']];U3=np.r_[U2,*A['U']];W3=np.r_[W2,*A['W']];I3=np.r_[np.array(out),*A['I']];tex=g.tex.copy()
for x,y,S,c_ in paint:tex[y:y+S,x:x+S]=np.clip(c_,0,255).round().astype('u1')
chg=(tex!=g.tex).any(2);print('改到使用中的貼圖像素',(chg&occ0).sum(),'牙',nt,'頂點',len(P),'→',len(P3),'三角',len(I),'→',len(I3))
# 每點最多四根骨
o4=np.argsort(-W3,1)[:,:4];w4=np.take_along_axis(W3,o4,1);print('丟掉的權重 最大',(1-w4.sum(1)).max().round(4));w4/=w4.sum(1,keepdims=True)
np.savez('ape_mouth.npz',P=P3,N=N3,U=U3.astype('f4'),J=o4,W=w4,I=I3.astype('u4'),tex=tex,n0=n0,nbody=len(P2),paint=np.array([(x,y,S) for x,y,S,_ in paint]))
