import os,json
from rig import *
from scipy.interpolate import PchipInterpolator,Akima1DInterpolator
ss=lambda a,b,x:(lambda k:k*k*(3-2*k))(np.clip((x-a)/(b-a),0,1))
rad=np.radians
def eul(p=0,y=0,r=0):return ry(y)@rx(p)@rz(r)
LIMB={'LF':('025','023','022',1),'RF':('029','027','026',1),'LH':('008','007','005',0),'RH':('012','011','009',0)}
FING={'LF':[('054','053'),('056','055'),('058','057'),('060','059'),('062','061')],'RF':[('064','063'),('066','065'),('068','067'),('070','069'),('072','071')],'LH':[('034','033'),('036','035'),('038','037'),('040','039'),('042','041')],'RH':[('044','043'),('046','045'),('048','047'),('050','049'),('052','051')]}
MID={'025':'024','029':'028','007':'006','011':'010'}
TAIL=['021','020','019','018','017','016','015','014','013']
_w=np.zeros((len(V0),NJ));np.add.at(_w,(np.arange(len(V0))[:,None],JI),JW);MAIN=_w.argmax(1)
PAD={k:np.where(np.isin(MAIN,[ID[v[2]]]+[ID[x] for f in FING[k] for x in f])&(V0[:,1]<.16))[0] for k,v in LIMB.items()}
REST={k:HEAD[ID[v[2]]].copy() for k,v in LIMB.items()}
def frame(u,p):
    u=u/np.linalg.norm(u);p=p-u*(p@u);p=p/max(np.linalg.norm(p),1e-9);return np.c_[u,p,np.cross(u,p)]
class Bend:pass
GEO={}
for k,(a,b,c,front) in LIMB.items():
    A,B,C=(HEAD[ID[x]] for x in(a,b,c));u,v=B-A,C-B;d=C-A;pole=u-d*(u@d)/(d@d);G=Bend();G.u,G.v,G.lu,G.lv,G.pole=u,v,np.linalg.norm(u),np.linalg.norm(v),pole/np.linalg.norm(pole)
    dn=d/np.linalg.norm(d);e1=np.cross([1,0,0],dn);e1/=np.linalg.norm(e1);G.s=np.sign(e1@G.pole);e1*=G.s;e2=np.cross(dn,e1);G.phi=np.arctan2(G.pole@e2,G.pole@e1);G.n=np.cross(dn,G.pole);G.out=np.sign(e2[0])*(1 if k[0]=='L' else -1);GEO[k]=G
class Pose:
    """一格的姿勢。root 位移、body 骨盆角、spine/neck 每節角；limb：k→(位置 或 None, 掌角矩陣, 手指彎曲, 外擺)"""
    def __init__(s):s.root=np.zeros(3);s.R={};s.T={};s.limb={};s.stretch={}
def solve(P,ground=None,fix=True,info=None):
    R=dict(P.R);M=fk(R,P.T,P.root)
    for k,(a,b,c,front) in LIMB.items():
        if k not in P.limb:continue
        tgt,rot,curl,pol=P.limb[k][:4];splay=P.limb[k][4] if len(P.limb[k])>4 else 0;G=GEO[k]
        for f,(q,t) in enumerate(FING[k]):
            cu=curl[f] if np.ndim(curl) else curl;sp=(f-1.2)*0;side=(1 if k[0]=='L' else -1)*[0,-1,1,2,-2][f]*splay
            R[q]=ry(side)@rx(cu);R[t]=rx(cu*1.15)
            if f==4:sg=1 if k[0]=='L' else -1;c_=max(0,cu);R[q]=ry(side+sg*.55*c_)@rz(sg*.75*c_)@rx(cu*.45);R[t]=ry(sg*.7*c_)@rx(cu*.5)   # 拇指往掌心收，不是跟著四指捲
        up=UP[ID[a]];MP=M[up];J0=(MP@np.r_[HEAD[ID[a]],1])[:3];tg=np.array(tgt,float);Bq=MP[:3,:3]
        for it in range(3 if fix and ground is not None else 1):
            d=tg-J0;L=np.linalg.norm(d);mx=(G.lu+G.lv)*.9985;mn=abs(G.lu-G.lv)*1.05;Lc=np.clip(L,mn,mx);s0=.90*mx;st_=1-P.limb[k][7] if len(P.limb[k])>7 else 1
            # 沒踩地的手腳快伸直時漸漸收住，不然肘膝會在一格內彈直
            if L>s0 and st_<1:Lc=Lc*st_+(s0+(.985*mx-s0)*(1-np.exp(-(L-s0)/(.985*mx-s0))))*(1-st_)
            dn=d/max(L,1e-9)
            e1=np.cross(Bq[:,0],dn);e1/=max(np.linalg.norm(e1),1e-9);e1*=G.s;e2=np.cross(dn,e1);an=G.phi+G.out*(pol if np.isscalar(pol) else abs(pol[0]));pole=e1*np.cos(an)+e2*np.sin(an)
            x=(G.lu**2-G.lv**2+Lc**2)/(2*Lc);h=np.sqrt(max(0,G.lu**2-x*x));u=dn*x+pole*h;v=dn*Lc-u
            nn=np.cross(dn,pole);Qu=frame(u,nn)@frame(G.u,G.n).T;Qv=frame(v,nn)@frame(G.v,G.n).T
            R[a]=Bq.T@Qu;R[b]=Qu.T@Qv;R[c]=Qv.T@rot
            if info is not None:info[k]=dict(short=L-Lc,flex=np.degrees(np.arccos(np.clip(-(u@v)/G.lu/G.lv,-1,1))))
            if fix and ground is not None and it<2:
                # 用整片掌皮量高度：踩著的貼到地，其餘不准插地
                M2=chain(M,R,k);p=skin_at(M2,PAD[k]);h_=p[:,1]-ground(p[:,0],p[:,2]);lo=h_.min();stand=P.limb[k][5] if len(P.limb[k])>5 else 0;clear=P.limb[k][6] if len(P.limb[k])>6 else .004
                tg=tg+np.array([0,(-lo+.001)*stand+max(0,clear-lo)*(1-stand),0])
    return R,fk(R,P.T,P.root)
SUB={}
for k,(a,b,c,front) in LIMB.items():
    s=[i for i in ORD if any(True for _ in [0]) and (lambda i:(lambda f,i:f(f,i))(lambda f,i:i==ID[a] or (UP[i]>=0 and f(f,UP[i])),i))(i)];SUB[k]=s
def chain(M,R,k):
    M=M.copy()
    for i in SUB[k]:
        L=np.eye(4);n=NAMES[i]
        if n in R:L[:3,:3]=R[n]
        L[:3,3]=HEAD[i]-L[:3,:3]@HEAD[i];M[i]=M[UP[i]]@L
    return M
def skin_at(M,ix):
    A=(M[JI[ix]]*JW[ix][:,:,None,None]).sum(1);return np.einsum('nij,nj->ni',A,H1[ix])[:,:3]
def curve(keys,loop=None,kind='p'):
    """keys: [(t,值)]；loop=週期時首尾相接"""
    t=np.array([k[0] for k in keys],float);v=np.array([k[1] for k in keys],float)
    if len(t)==1:return lambda x:v[0]
    if loop:
        t=np.r_[t-loop,t,t+loop];v=np.concatenate([v,v,v]);u=np.unique(t.round(6),return_index=True)[1];t,v=t[u],v[u]
    f=PchipInterpolator(t,v,axis=0) if kind=='p' else Akima1DInterpolator(t,v,axis=0);a,b=t[0],t[-1];return lambda x:f(np.clip(x,a,b))
class Spring:
    def __init__(s,f,z,x=0.):s.w=2*np.pi*f;s.z=z;s.x=np.array(x,float);s.v=np.zeros_like(s.x)
    def step(s,to,dt,push=0.):
        for _ in range(4):
            h=dt/4;s.v=s.v+(s.w**2*(to-s.x)-2*s.z*s.w*s.v+push)*h;s.x=s.x+s.v*h
        return s.x
FPS=60
def bake(fn,dur,loop=False,speed=0.,ground=None,warm=3,tail=(0.,0.)):
    """fn(t)->Pose（含四肢世界座標，已扣前進）；回傳每格 (R,T,root,M)。尾、葉、冠用彈簧延遲跟隨"""
    n=int(round(dur*FPS));dt=1/FPS;g=ground or (lambda x,z:np.zeros_like(np.asarray(x,float)))
    ts=[(i,(i%n)*dt) for i in range(-warm*n if loop else -20,n if loop else n+1)];out=[]
    N=len(TAIL);tp=[Spring(3.6-.24*i,.42) for i in range(N)];ty=[Spring(3.2-.22*i,.40) for i in range(N)];lf=[Spring(5.2,.30) for _ in range(4)];cr=Spring(6.,.35);pv=[None]*3;vel=[np.zeros(3)]*3
    for i,t in ts:
        if not loop:t=max(0,i)*dt
        P=fn(t);R0=dict(P.R);M=fk(R0,P.T,P.root);pts=[(M[ID['021']]@np.r_[HEAD[ID['021']],1])[:3],(M[ID['003']]@np.r_[HEAD[ID['003']],1])[:3],(M[ID['030']]@np.r_[HEAD[ID['073']],1])[:3]];acc=[]
        for q,p in enumerate(pts):
            p=p+np.array([0,0,speed*i*dt if loop else 0]);v=(p-pv[q])/dt if pv[q] is not None else np.zeros(3);a=(v-vel[q])/dt if pv[q] is not None and i>ts[1][0] else np.zeros(3);pv[q]=p;vel[q]=v;acc.append(np.clip(a,-60,60))
        base=M[ID['000']][:3,:3];tc=getattr(P,'tail',None) or [(0,0)]*N
        for k in range(N):
            loc=base.T@acc[0];a=tp[k].step(tc[k][0],dt,loc[1]*(.5+.12*k)+loc[2]*.12*k);b=ty[k].step(tc[k][1],dt,-loc[0]*(.5+.14*k));P.R[TAIL[k]]=ry(float(b))@rx(float(a))
        la=base.T@acc[1]
        for q,n_ in enumerate(('076','077','078','079')):
            s_=1 if q<2 else -1;a=lf[q].step(getattr(P,'leaf',0.),dt,-la[1]*4.5-s_*la[0]*3.0);P.R[n_]=rz(s_*float(np.clip(a,-.03,.42)))
        ca=M[ID['030']][:3,:3].T@acc[2];P.R['073']=rx(float(np.clip(cr.step(0,dt,-ca[2]*2.4+ca[1]*1.2),-.5,.5)))@P.R.get('073',np.eye(3))
        if i<0:continue
        nf={};R,M=solve(P,g,info=nf);R0=dict(R);M0=M;a=np.zeros(N)
        if getattr(P,'guard',True):R,M=tail_guard(P,R,M,g,rec=a)
        out.append(dict(t=i*dt,R=R,T=P.T,root=P.root.copy(),M=M,info=nf,limb=P.limb,_t=(P,R0,M0,a)))
    # 尾巴碰地的抬角先往前後攤開再套，不然碰到的那一格會彈一下
    A=np.array([o['_t'][3] for o in out]);k_=np.hanning(11)[1:-1];k_/=k_.sum()
    if A.max()>.03:
        nn=len(A);ix=(lambda j:j%nn) if loop else (lambda j:min(nn-1,max(0,j)));mx=np.array([np.max([A[ix(j+d)] for d in range(-4,5)],0) for j in range(nn)]);A=np.array([sum(k_[d+4]*mx[ix(j+d)] for d in range(-4,5)) for j in range(nn)])
        for o,a in zip(out,A):
            P,R0,M0,_=o['_t']
            if a.max()>.002 and getattr(P,'guard',True):o['R'],o['M']=tail_guard(P,R0,M0,g,pre=a)
    for o in out:del o['_t']
    return out
TV=[np.where(MAIN==ID[b])[0] for b in TAIL]
def tail_guard(P,R,M,g,rec=None,pre=None):
    '''尾巴碰到地就貼著地彎，不插進去：由根到尖逐節往上轉一點'''
    def bend(k,b,d,a):
        d=d-np.array([0,d[1],0]);ax=np.cross(d/max(np.linalg.norm(d),1e-6),[0,1,0]);K=np.array([[0,-ax[2],ax[1]],[ax[2],0,-ax[0]],[-ax[1],ax[0],0]]);W=np.eye(3)+np.sin(a)*K+(1-np.cos(a))*K@K;Bq=M[UP[ID[b]]][:3,:3];R[b]=Bq.T@W@Bq@R[b];return tchain(M,R,k)
    for k,b in enumerate(TAIL):
        if pre is not None and pre[k]>.002:
            q=TV[k] if k==8 else TV[k+1];o=(M[ID[b]]@np.r_[HEAD[ID[b]],1])[:3];M=bend(k,b,skin_at(M,q).mean(0)-o,pre[k])
        for _ in range(3):
            q=np.concatenate(TV[k:k+2]) if k<8 else TV[k];p=skin_at(M,q);h=p[:,1]-g(p[:,0],p[:,2]);i=h.argmin()
            if h[i]>.004:break
            o=(M[ID[b]]@np.r_[HEAD[ID[b]],1])[:3];d=p[i]-o;L=max(np.linalg.norm(d*[1,0,1]),.08);a=min(.6,(.006-h[i])/L);M=bend(k,b,d,a)
            if rec is not None:rec[k]+=a
    return R,M
def tchain(M,R,k):
    M=M.copy()
    for b in TAIL[k:]:
        i=ID[b];L=np.eye(4);L[:3,:3]=R[b];L[:3,3]=HEAD[i]-R[b]@HEAD[i];M[i]=M[UP[i]]@L
    return M
def spine(P,p=0,y=0,r=0,n=0,ny=0,nr=0,h=0,hy=0,hr=0):
    """脊、頸、頭：每組的總角（弧度）平均分給各節"""
    for b,k in(('004',.30),('003',.35),('002',.35)):P.R[b]=eul(p*k,y*k,r*k)
    for b,k in(('032',.5),('031',.5)):P.R[b]=eul(n*k,ny*k,nr*k)
    P.R['030']=eul(h,hy,hr)
