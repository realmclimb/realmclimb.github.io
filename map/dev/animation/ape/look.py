import sys
from clips import *
VIEW={'側':(90,4),'斜前':(38,12)}
def sheet(fr,name,n=8,cols=4,tgt=(0,.80,.22),dist=7.4,W=480,H=330,views=('側','斜前'),speed=0.,slope=(0,0),fps=60,out=None,title='',ids=None):
    ids=ids if ids is not None else np.linspace(0,len(fr)-1,n).round().astype(int);rows=(len(ids)+cols-1)//cols;A=Image.new('RGB',(W*cols,(H*rows)*len(views)+30),(24,28,36));d=ImageDraw.Draw(A);d.text((10,2),title or name,font=FT,fill=(255,233,173))
    for vi,v in enumerate(views):
        y,p=VIEW[v]
        for q,i in enumerate(ids):
            o=fr[i];P_,N_=skin(o['M']);zz=speed*o['t'];P_=P_+np.array([0,0,zz]);cam=camera((tgt[0],tgt[1],tgt[2]+zz),y,p,dist,W,fov=32)
            im=render(P_,N_,UV,TRI,TEX,cam,W,H,slope=slope);ImageDraw.Draw(im).text((8,4),f"{v} {o['t']:.2f} 秒",font=FT,fill=(20,24,32));A.paste(im,((q%cols)*W,30+(vi*rows+q//cols)*H))
    A.save(out or f'{name}.jpg',quality=88)
def measure(fr,speed=0.,loop=False,ground=None):
    g=ground or (lambda x,z:np.zeros_like(np.asarray(x,float)));n=len(fr);idx=np.unique(np.concatenate(list(PAD.values())));rep={};prev=None;lowall=9;slip={k:0. for k in PAD};worst={k:0. for k in PAD};cur=dict(slip);fl=0;turn=0;tw='';lows={k:[] for k in PAD}
    seq=fr+([dict(f,t=f['t']+len(fr)/FPS) for f in fr[:1]] if loop else [])
    for o in seq:
        q={k:skin_at(o['M'],PAD[k])+np.array([0,0,speed*o['t']]) for k in PAD};h={k:q[k][:,1]-g(q[k][:,0],q[k][:,2]-speed*o['t']) for k in PAD}
        for k in PAD:
            lows[k].append(h[k].min());lowall=min(lowall,h[k].min())
            if prev is not None:
                m=(h[k]<.012)&(prev[1][k]<.012)
                if m.sum()>=4:cur[k]+=np.linalg.norm((q[k]-prev[0][k])[m][:,[0,2]],axis=1).mean()
                else:worst[k]=max(worst[k],cur[k]);cur[k]=0.
        if min(h[k].min() for k in PAD)>.03:fl+=1
        if prev is not None:
            for i in range(NJ):
                a=prev[2][i];b=o['M'][i];ang=np.degrees(np.arccos(np.clip((np.trace(a[:3,:3].T@b[:3,:3])-1)/2,-1,1)))
                if ang>turn:turn,tw=ang,NAMES[i]+'@%.2f'%o['t']
        prev=(q,h,o['M'])
    for k in PAD:worst[k]=max(worst[k],cur[k])
    flex=[min(o['info'][k]['flex'] for o in fr if k in o['info']) for k in PAD];fx=[max(o['info'][k]['flex'] for o in fr if k in o['info']) for k in PAD];sh=max([(o['info'][k]['short'],k,round(o['t'],2)) for o in fr for k in PAD if k in o['info']])
    allow=min(skin(o['M'],False)[:,1].min() for o in fr[::3]) if ground is None else 0
    print('每步最大腳滑 cm',{k:float(round(v*100,1)) for k,v in worst.items()},'最低 mm',round(lowall*1000,1),'全身最低 mm',round(allow*1000,1),'騰空格',fl,'/',n,'單格最大轉',round(turn,1),tw,'肘膝角',np.round(flex).astype(int).tolist(),'~',np.round(fx).astype(int).tolist(),'搆不到 mm',(round(sh[0]*1000,1),)+sh[1:])
TI=dict(idle_look='待機一・張望',idle_scratch='待機二・抓癢',threat='威嚇・半立拍胸齜牙',monkey_bite='咬',monkey_tug='扯',monkey_steal='偷',hit='受擊',death='死亡')
LEAN={'go':(.3,.05),'act':(.5,.15)}     # （上坡，下坡）重心往掌的正上方移回多少；走跑、原地動作
def slope_gait(f,w,d):
    '''坡地走跑：速度不變，踩地的時間與距離縮短（腿才搆得到，跟真的動物一樣）'''
    def h(t):
        o=dict(w);w['step']=o['step']*d/o['duty'];w['duty']=d
        try:return f(t)
        finally:w.update(o)
    return h
def slope_fn(ax,az,mode='act'):
    """整隻站在斜面上：身體前後順坡、左右順一半，掌的目標落在坡面上。
    重心留在掌的正上方（不然上坡手搆不到地）；立起上身時對著重力直立，躺下才整個貼坡"""
    kx,kz=np.tan(rad(ax)),np.tan(rad(az));g=lambda x,z:kx*x+kz*z;nrm=np.array([-kx,1,-kz]);nrm/=np.linalg.norm(nrm)
    def W(n):
        a=np.cross([0,1,0],n);s_=np.linalg.norm(a);return np.eye(3) if s_<1e-9 else Rot.from_rotvec(a/s_*np.arcsin(s_)).as_matrix()
    nb=np.array([-kx*.5,1,-kz]);B0=W(nb/np.linalg.norm(nb));v0=Rot.from_matrix(B0).as_rotvec();F=W(nrm);o=HEAD[ID['000']]
    def wrap(f):
        def h(t):
            P=f(t);lying=float(np.clip(abs(np.arctan2(P.R['000'][1,0],P.R['000'][0,0]))/1.2,0,1));rear=float(ss(.15,.75,np.arcsin(np.clip(P.R['000'][1,2],-1,1))))*(1-lying);B=Rot.from_rotvec(v0*(1-.7*rear)).as_matrix();P.R['000']=B@P.R['000'];c=o+P.root;q=B@c;sh=np.array([c[0]-q[0],0,c[2]-q[2]])*LEAN[mode][0 if az>=0 else 1]*(1-float(ss(.15,.75,lying)));sh[1]=g(sh[0],sh[2]);P.root=q+sh-o
            for k in P.limb:
                L=list(P.limb[k]);p=np.array(L[0],float);st=L[5];p[2]-=.034*(REST[k][2]-.25);p2=np.array([p[0],p[1]+g(p[0],p[2]),p[2]]);p3=B@p+sh;w=max(float(np.clip((p[1]-REST[k][1])/.35,0,1)),float(ss(.1,.6,lying)))*(1-st);L[0]=p2*(1-w)+p3*w;L[1]=F@L[1] if w<=0 else B@Rot.from_rotvec(Rot.from_matrix(B.T@F).as_rotvec()*(1-w)).as_matrix()@L[1];P.limb[k]=tuple(L)
            return P
        return h
    return wrap,g
HANDV={k:np.where(np.isin(MAIN,[ID[LIMB[k][2]]]+[ID[x] for f in FING[k] for x in f]))[0] for k in LIMB}
OTH={k:np.where(~np.isin(MAIN,SUB[k]+[ID[b] for b in('076','077','078','079')]))[0] for k in LIMB}
from scipy.spatial import cKDTree
VF=[[] for _ in V0]
for _i,_t in enumerate(TRI):
    for _v in _t:VF[_v].append(_i)
def tri_dist(p,t):
    """點到一批三角形的最近距離"""
    A,B,C=t[:,0],t[:,1],t[:,2];dt=lambda u,v:(u*v).sum(1);r=[]
    for O,e in((A,B-A),(A,C-A),(B,C-B)):r.append(np.linalg.norm(O+np.clip(dt(p-O,e)/np.maximum(dt(e,e),1e-18),0,1)[:,None]*e-p,axis=1))
    u,v=B-A,C-A;n=np.cross(u,v);nn=np.maximum(dt(n,n),1e-24);h=dt(p-A,n);w=p-A-(h/nn)[:,None]*n;b=dt(np.cross(w,v),n)/nn;c=dt(np.cross(u,w),n)/nn
    r.append(np.where((b>=0)&(c>=0)&(b+c<=1),abs(h)/np.sqrt(nn),9.));return np.min(r)
OTHT={k:TRI[np.isin(TRI,v).all(1)] for k,v in OTH.items()}
def inside(P,k,q):
    '''繞數：點是不是真的在身體裡（毛片多的地方光看頂點法線會誤判）'''
    a,b,c=[P[OTHT[k][:,j]]-q for j in range(3)];x,y,z=[np.sqrt((v*v).sum(1)) for v in(a,b,c)];d=lambda u,v:(u*v).sum(1)
    return np.arctan2(d(a,np.cross(b,c)),x*y*z+d(a,b)*z+d(b,c)*x+d(c,a)*y).sum()/(2*np.pi)>.5
def hand_pen(P,N,k):
    """手腳插進身體／頭／另一肢多深、該往哪推（最近三點都說在裡面才算）"""
    p=P[HANDV[k]];lo,hi=p.min(0)-.1,p.max(0)+.1;q=OTH[k];q=q[((P[q]>lo)&(P[q]<hi)).all(1)]
    if len(q)<3:return 0.,np.zeros(3),''
    d,i=cKDTree(P[q]).query(p,k=3,distance_upper_bound=.12);ok=np.isfinite(d).all(1)
    if not ok.any():return 0.,np.zeros(3),''
    i=q[i[ok]];dep=-((p[ok][:,None]-P[i])*N[i]).sum(2);m=np.where((dep>0).any(1),1.,0.);sure=(dep>0).all(1);pk=p[ok]
    for a in np.where(m>0)[0]:
        m[a]=tri_dist(pk[a],P[TRI[sorted({f for x in i[a] for f in VF[x]})]])      # 真正到皮的距離，不用頂點猜
    for a in np.argsort(-m):       # 由深到淺，拿到第一個確定在裡面的就停
        if m[a]<.0015 or sure[a] or inside(P,k,pk[a]):break
        m[a]=0
    w_=(~sure)&(m<m.max());m[w_]=0
    j=m.argmax()
    if m[j]<=0:return 0.,np.zeros(3),''
    w=m>m[j]*.5;n=(N[i[w][:,0]]*m[w][:,None]).sum(0);return float(m[j]),n/max(np.linalg.norm(n),1e-9),k+'→'+NAMES[MAIN[i[j,0]]]
def smooth(a,loop,r=5):
    pad=dict(mode='wrap') if loop else dict(mode='edge');b=np.pad(a,[(r,r)]+[(0,0)]*(a.ndim-1),**pad);k=np.hanning(2*r+3)[1:-1];k/=k.sum();return sum(k[i]*b[i:len(a)+i] for i in range(2*r+1))
def refine(fn,dur,loop,g,speed,nm,push=True):
    """兩件事：踩著的腳搆不到就把身子放低；手腳插進身體就推出來。都抹平後加回去"""
    n=int(round(dur*FPS))+(0 if loop else 1);dn=np.zeros(n);of={k:np.zeros((n,3)) for k in LIMB}
    def f(t):
        P=fn(t);x=t*FPS;i=int(x)%n if loop else min(n-1,int(x));j=(i+1)%n if loop else min(n-1,i+1);a=x-int(x);P.root=P.root-np.array([0,dn[i]*(1-a)+dn[j]*a,0])
        for k in P.limb:
            o=of[k][i]*(1-a)+of[k][j]*a
            if o.any():L=list(P.limb[k]);L[0]=np.asarray(L[0],float)+o*(1-L[5]);P.limb[k]=tuple(L)
        return P
    hot=np.ones(n,bool);G=g or (lambda x,z:0*x);body=~np.isin(MAIN,[ID[b] for b in TAIL])
    for it in range(26):
        fr=bake(f,dur,loop,speed,ground=g,warm=1);sh=np.array([max([o['info'][k]['short']*(o['limb'][k][5]>.3) for k in LIMB]+[0]) for o in fr]);bad=0
        if sh.max()>.001:
            hot[:]=True;m=np.array([max(sh[(i+d)%n] if loop else sh[min(n-1,max(0,i+d))] for d in range(-4,5)) for i in range(n)]);dn=np.minimum(dn+smooth(m,loop,4)*1.15,.20)
        if g is not None and not loop:      # 坡地：全身（尾巴另有貼地）都不准插進坡面，插了就墊高
            need=np.array([max(0,.001-(lambda q:(q[:,1]-G(q[:,0],q[:,2])).min())(skin(o['M'],False)[body])) for o in fr])
            if need.max()>.002:hot[:]=True;bad=1;dn=dn-smooth(np.array([need[max(0,i-5):i+6].max() for i in range(n)]),loop,4)
        nx=np.zeros(n,bool)
        stuck=np.zeros(n)
        for i,o in enumerate(fr):
            if not push or not hot[i]:continue
            P,N=skin(o['M'])
            for k in LIMB:
                d,v,_=hand_pen(P,N,k);s_=o['limb'][k][5]
                if d>.002 and s_<.5:of[k][i]=of[k][i]+v*(d*1.5+.002);bad=max(bad,d);nx[max(0,i-3):i+4]=True;stuck[i]=max(stuck[i],d)
        if bad<.0025 and (sh.max()<.001 or dn.max()>.199):
            if hot.all():break
            hot[:]=True;continue      # 收斂後全片再查一次才放行
        if it>7 and g is not None and not loop and stuck.max()>.002:      # 手夾在地面與身體之間推不開：把身子墊高一點
            dn=dn-smooth(np.array([stuck[max(0,i-5):i+6].max() for i in range(n)])*.6,loop,4)
        for k in LIMB:
            of[k]=np.where(hot[:,None],of[k]*.6+smooth(of[k],loop,2)*.4,of[k]);q=np.linalg.norm(of[k],axis=1,keepdims=True);of[k]*=np.minimum(1,.14/np.maximum(q,1e-9))
        if loop and nx.any():nx|=np.roll(nx,3)|np.roll(nx,-3)
        hot=nx
    print(nm,'身子放低最多 mm',round(dn.max()*1000,1),'手腳推出最多 mm',{k:round(float(np.linalg.norm(v,axis=1).max()*1000),1) for k,v in of.items()},'第',it+1,'輪');return f
_REF={};DUTY=dict(walk=.58,run=.215)
def get(nm,slope=None,ref=True,**k):
    wrap,g=slope_fn(*slope,'go' if nm in('walk','run') else 'act') if slope else ((lambda f:f),None);key=(nm,slope)
    if nm in('walk','run'):w={'walk':WALK,'run':RUN}[nm];f_=globals()[nm];f_=slope_gait(f_,w,DUTY[nm]) if slope else f_;fn,dur,lp,v=wrap(f_),w['T'],True,w['v']
    else:
        A=ACT[nm];fn=FN.get(nm,lambda t:pose_of(A,t));dur,lp,v=A.dur,A.loop,0.
        if nm=='death' and key not in _REF:fn=settle(nm,.45,1.6,wrap,g)
        fn=wrap(fn)
    if ref:
        if key not in _REF:_REF[key]=refine(fn,dur,lp,g,v,nm)
        fn=_REF[key]
    return bake(fn,dur,lp,v,ground=g,**k),v,lp
if __name__=='__main__':
    for nm in sys.argv[1:]:
        fr,v,lp=get(nm);print(nm,len(fr));measure(fr,v,lp);n=8 if nm in('walk','run') else 12
        sheet(fr,nm,n,speed=v,**({'threat':dict(tgt=(0,1.12,.15),dist=9.2),'monkey_tug':dict(tgt=(0,1.05,.3),dist=9.0),'death':dict(tgt=(-.35,.55,.2),dist=8.6),'monkey_bite':dict(tgt=(0,.75,.4),dist=8.),'monkey_steal':dict(tgt=(0,.75,.4),dist=8.)}.get(nm,{})),title={'walk':'走','run':'跑'}.get(nm) or TI[nm],ids=np.arange(n)*len(fr)//n if lp else None)
