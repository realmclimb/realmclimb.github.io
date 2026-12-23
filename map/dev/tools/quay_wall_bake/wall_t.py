import numpy as np,ctypes as C,cv2,sys,os
L=C.CDLL('/dev/shm/quay/libwall_t.so');fp=np.ctypeslib.ndpointer(np.float32,flags='C');ip=np.ctypeslib.ndpointer(np.int32,flags='C');bp=np.ctypeslib.ndpointer(np.uint8,flags='C')
L.add.argtypes=[fp,C.c_int,fp,C.c_float,C.c_int];L.setup.argtypes=[C.c_int,fp,fp,C.c_float,C.c_int];L.setbox.argtypes=[C.c_int,fp];L.barn.argtypes=[fp]
L.field.argtypes=[C.c_int,C.c_int,fp,fp,fp,fp,C.c_float,C.c_float,C.c_int,fp,C.c_void_p];L.bake.argtypes=[C.c_int,fp,fp,C.c_int,fp,fp,fp,fp];L.raster.argtypes=[C.c_int,C.c_int,ip,fp,fp,fp,fp,fp,fp,fp,bp]
f=lambda *a:np.array(a,np.float32)
YT=[0,.74,1.54,2.40,3.16,4.00,4.90,5.80,6.72,7.85,9.25];ZT=[0,.02,.06,.10,.15,.20,.27,.35,.43,.50];NC=10;PER=5.5
def stone(n,x0,x1,j,z,seed,k=.034,out=.0,ret=None):   # 圓角方石：六面微斜＋十二稜倒角＋八角
    g=np.random.default_rng(seed);gap=-.019;y1=-YT[j]-gap*.8;y0=-YT[j+1]+gap*.8;x0+=gap;x1-=gap
    if j==0:y1=0
    zb=z-.62 if ret is None else ret;zf=z+out+g.uniform(-.012,.016);c=f((x0+x1)/2,(y0+y1)/2,(zb+zf)/2);h=np.array([(x1-x0)/2,(y1-y0)/2,(zf-zb)/2]);P=[]
    t=lambda s:g.normal(0,s)
    for a in range(3):
        for s in(-1,1):
            v=np.zeros(3);v[a]=s
            if a==2 and s>0:v[0]+=t(.02);v[1]+=t(.03)+.015
            elif a==1:v[0]+=t(.012);v[2]+=t(.03)
            elif a==0:v[1]+=t(.02);v[2]+=t(.03)
            if a==2 and s>0:   # 正面：五個大切面，中間鼓、往邊緣收
                for ex,ey in((-.55,.3),(.5,.45),(-.4,-.5),(.55,-.35),(0,0)):
                    w=np.array([ex*.15+t(.035),ey*.22+t(.045),1.]);w/=np.linalg.norm(w);P.append([*w,w[0]*ex*h[0]+w[1]*ey*h[1]+w[2]*(h[2]+.010+t(.006))])
                continue
            l=np.linalg.norm(v);P.append([*(v/l),h[a]/l])
    b0=min(.085+.03*j/9,h[1]*.3)
    for a in range(3):
        for q in range(a+1,3):
            for s in(-1,1):
                for r in(-1,1):
                    if s*(a==2)+r*(q==2)<0:continue
                    v=np.zeros(3);v[a]=s*g.uniform(.75,1.25);v[q]=r*g.uniform(.75,1.25);l=np.linalg.norm(v);bb=b0*g.uniform(.55,1.35)
                    if j==0 and a==1 and s>0 or j==0 and q==1 and r>0:bb*=.7
                    P.append([*(v/l),((np.abs(v)*h).sum()-bb*1.05)/l])
    for s in(-1,1):
        for r in(-1,1):
            v=np.array([s*g.uniform(.8,1.2),r*g.uniform(.8,1.2),1.]);l=np.linalg.norm(v);P.append([*(v/l),((np.abs(v)*h).sum()-b0*g.uniform(2.1,3.1))/l])
    P=np.array(P,np.float32);PL.append(P[:,:3]);L.add(c,len(P),P,k,0);L.setbox(n[0],f(x0-.07,x1+.07,y0-.07,y1+.07,zb-.07,zf+.07));n[0]+=1;return P
PL=[]
def rows(kind):   # 每層的直縫位置（0＝左側接縫、右端扶壁柱右緣＝5.5）；最左右固定，兩款可互換
    g=np.random.default_rng({'A':5,'B':11}[kind]);R=[]
    A=[[1.33,3.05,4.55],[.52,2.02,4.05],[1.18,3.35,4.55],[.60,1.62,2.55,3.98],[2.22,4.55],[1.45,3.60,4.55],[1.02,2.58,4.55],[1.95,4.55],[1.40,3.20,4.55],[2.62]]
    B=[[.90,2.60,3.45,4.55],[1.75,2.80,4.55],[.68,2.62,4.55],[1.40,3.45,4.55],[.95,2.05,3.92,4.55],[2.35,3.42,4.55],[1.80,4.55],[.88,2.95,4.55],[2.30,4.55],[1.75,3.85]]
    A[1].append(4.55);A[3].append(4.55)
    return [[0,*r,PER] for r in (A if kind=='A' else B)]
def panel(kind):
    L.reset();PL.clear();y=f(*[-v for v in YT]);z=f(*[1.55+v for v in ZT]);L.setup(NC,y,z,PER,0);n=[0];S=[]
    for j,r in enumerate(rows(kind)):
        for i in range(len(r)-1):
            pil=j<9 and i==len(r)-2;S.append((r[i],r[i+1],j,pil))
    for i,(a,b,j,pil) in enumerate(S):
        sd=(9000+j if pil else 100*j+i+(0 if kind=='A' else 5000))
        for o in(0,-PER,PER):   # 左右各多放一段，讓接縫兩側形狀一致
            if o and not (b+o>-.4 and a+o<PER+.4):continue
            stone(n,a+o,b+o,j,1.55+ZT[j],sd,out=.075 if pil else 0)
    g=np.random.default_rng(3 if kind=='A' else 4);barnacles([(g.uniform(.25,PER-.25),y,g.uniform(.03,.05)) for y in(-6.35,-6.62,-7.2,-7.7,-7.75,-8.4,-8.9,-9.05) for _ in range(2)],g);return n[0]
def barnacles(C_,g,face=None):   # 一叢三到五顆，貼在石面上
    B=[]
    for cx,cy,r in C_:
        for k in range(g.integers(3,6)):
            a=g.uniform(0,6.28);d=0 if k==0 else r*g.uniform(1.7,2.7);rr=r*g.uniform(.55,1.) if k else r;x,y=cx+np.cos(a)*d,cy+np.sin(a)*d*.8;z=3.+(3.6 if ZB else 0)
            for _ in range(200):
                q=L.probe(C.c_float(x),C.c_float(y),C.c_float(z))
                if q<.002:break
                z-=q*.8
            B.append((x,y,z-rr*.12,rr))
    for b in B:L.barn(f(*b))
L.probe.restype=C.c_float
W0=4.48
def tower():
    L.reset();PL.clear();y=f(*[-v for v in YT]);z=f(*[W0+v for v in ZT]);L.setup(NC,y,z,0,1);n=[0];g=np.random.default_rng(21)
    for j in range(NC):
        D=W0+ZT[j];a,b=(1.45,.78) if j%2==0 else (.80,1.50);a+=g.uniform(-.1,.1);b+=g.uniform(-.1,.1)
        if j>=8:a+=.3;b+=.3
        sd=7000+j;m=n[0];P=corner(n,D,a,b,j,sd);L.setrot(m,1+4*(300+j))      # 右角
        Q=P.copy();Q[:,0]=-P[:,2];Q[:,2]=P[:,0];m=n[0];put(n,Q,(-CC[2],CC[1],CC[0]),(-BB[5],-BB[4],BB[2],BB[3],BB[0],BB[1]));L.setrot(m,2+4*(300+j))   # 左角＝右角轉過來
        x0,x1=-D+b,D-a;k=max(2,round((x1-x0)/(2.0 if j<8 else 2.6)));w=g.uniform(.65,1.35,k);e=np.r_[0,np.cumsum(w)]/w.sum()*(x1-x0)+x0
        for q in range(k):stone(n,float(e[q]),float(e[q+1]),j,D,6000+100*j+q)
    barnacles([(g.uniform(-4.2,4.2),yy,g.uniform(.03,.05)) for yy in(-6.35,-6.62,-7.2,-7.7,-7.75,-8.4,-8.9,-9.05) for _ in range(3)],g);return n[0]
CC=BB=None
def put(n,P,c,b,k=.040):
    P=np.array(P,np.float32,order='C');PL.append(P[:,:3]);L.add(f(*c),len(P),P,k,0);L.setbox(n[0],f(*b));n[0]+=1
def corner(n,D,a,b,j,seed):   # 轉角石：正面與側面都露出，各四個切面，稜較利
    global CC,BB
    g=np.random.default_rng(seed);t=lambda s:g.normal(0,s);y1=0 if j==0 else -YT[j]+.015;y0=-YT[j+1]-.015;x0,x1,z0,z1=D-a-.019,D+g.uniform(0,.012),D-b-.019,D+g.uniform(0,.012)
    c=np.array([(x0+x1)/2,(y0+y1)/2,(z0+z1)/2]);h=np.array([(x1-x0)/2,(y1-y0)/2,(z1-z0)/2]);P=[]
    for ax,s in((0,-1),(1,-1),(1,1),(2,-1)):
        v=np.zeros(3);v[ax]=s;v[(ax+1)%3]+=t(.015);v[(ax+2)%3]+=t(.015);l=np.linalg.norm(v);P.append([*(v/l),h[ax]/l])
    for ax,o in((2,0),(0,2)):
        for ex,ey in((-.55,.35),(.35,.45),(-.4,-.5),(.4,-.4)):
            w=np.zeros(3);w[ax]=1;w[o]=ex*.10+t(.025);w[1]=ey*.20+t(.04);w/=np.linalg.norm(w);P.append([*w,w[o]*ex*h[o]+w[1]*ey*h[1]+w[ax]*(h[ax]+.010+t(.005))])
    b0=min(.085+.03*j/9,h[1]*.3)
    def bev(v,m):v=np.array(v,float)*g.uniform(.8,1.2,3);l=np.linalg.norm(v);P.append([*(v/l),((np.abs(v)*h).sum()-b0*m)/l])
    for s in(-1,1):
        m=g.uniform(.6,1.3)*(.7 if j==0 and s>0 else 1);bev((0,s,1),m);bev((1,s,0),g.uniform(.6,1.3)*(.7 if j==0 and s>0 else 1));bev((1,s,1),g.uniform(1.3,2.0))
        bev((-1,s,1),g.uniform(2.,3.));bev((1,s,-1),g.uniform(2.,3.))
    bev((1,0,1),.45);bev((-1,0,1),g.uniform(.6,1.2));bev((1,0,-1),g.uniform(.6,1.2))
    P=np.array(P,np.float32);CC=c;BB=(x0-.07,x1+.07,y0-.07,y1+.07,z0-.07,z1+.07);put(n,P,c,BB);return P
L.setrot.argtypes=[C.c_int,C.c_int]
TH=np.radians(20);RD=(f(1,0,0),f(0,np.cos(TH),-np.sin(TH)),f(0,-np.sin(TH),-np.cos(TH)))
ZB=0.
def frame():   # 左上角起點與展開高度
    r,u,fw=RD;top=np.array([0,0,1.0+ZB]);bot=np.array([0,-YT[-1],2.14+ZB]);vt=top@u;vb=bot@u;o=u*(vt)-fw*3.2;o=o-fw*((np.array([0,0,ZB])@-fw))*1.0;return o.astype(np.float32),float(vt-vb)
def field(W,H,detail=1,T0=None,x0=0.,x1=PER,procs=2):
    o,VH=frame();o=o+f(x0,0,0);su=(x1-x0)/W;sv=VH/H;import multiprocessing as mp
    def job(a,b,k):
        T=np.zeros((b-a,W),np.float32);oo=(o-RD[1]*a*sv).astype(np.float32);t0=None
        if T0 is not None:q=T0[a:b].copy();t0=q.ctypes.data_as(C.c_void_p)
        L.field(W,b-a,oo,RD[0],RD[1],RD[2],su,sv,detail,T,t0);np.save(f'/dev/shm/quay/_f{k}.npy',T)
    J=[mp.get_context('fork').Process(target=job,args=(H*k//procs,H*(k+1)//procs,k)) for k in range(procs)];[j.start() for j in J];[j.join() for j in J]
    T=np.concatenate([np.load(f'/dev/shm/quay/_f{k}.npy') for k in range(procs)]);X,Y=np.meshgrid((np.arange(W)+.5)*su,(np.arange(H)+.5)*sv)
    P=o+X[...,None]*RD[0]-Y[...,None]*RD[1]+T[...,None]*RD[2];return T,P.astype(np.float32)
def bake(P,procs=2):
    import multiprocessing as mp;q=P.reshape(-1,3);m=len(q)
    def job(a,b,k):
        o1=np.zeros((b-a,3),np.float32);o2=np.zeros((b-a,2),np.float32);o3=np.zeros(b-a,np.float32);o4=np.zeros((b-a,8),np.float32);L.bake(b-a,q[a:b].copy(),q[a:b].copy(),0,o1,o2,o3,o4);np.savez(f'/dev/shm/quay/_b{k}.npz',n=o1,c=o2,a=o3,i=o4)
    J=[mp.get_context('fork').Process(target=job,args=(m*k//procs,m*(k+1)//procs,k)) for k in range(procs)];[j.start() for j in J];[j.join() for j in J]
    D=[np.load(f'/dev/shm/quay/_b{k}.npz') for k in range(procs)];return [np.concatenate([d[x] for d in D]) for x in 'ncai']
def shade(n,al=None,l=(-.45,.75,.6)):
    l=np.array(l)/np.linalg.norm(l);d=np.clip(n@l,0,1)*.8+.2;return d
if __name__=='__main__':
    try:open('/proc/self/autogroup','w').write('-4')
    except Exception:pass
    import time;t=time.time();k_=sys.argv[1] if len(sys.argv)>1 else 'A'
    if k_=='T':ZB=W0-1.55;print(tower());W,H=980,940;T,P=field(W,H,1,None,-5.15,5.15)
    else:print(panel(k_));W,H=560,960;T,P=field(W,H);print('field',time.time()-t,P[...,1].min(),P[...,1].max(),P[...,2].min(),P[...,2].max(),(T>8.9).sum())
    n,c,a,i=bake(P);print('bake',time.time()-t);im=(shade(n)*(.35+.65*a)*225).reshape(H,W);k=i[:,6].reshape(H,W);im=np.dstack([im]*3);im[k==2]*=(.4,1,.8);cv2.imwrite('/dev/shm/quay/form.png',np.clip(im,0,255))
    from paint import color
    col=color(P.reshape(-1,3),n,c,a,i);l=np.array((-.45,.75,.6));l/=np.linalg.norm(l);im=col*(.55+.75*np.clip(n@l,0,1))[:,None];cv2.imwrite('/dev/shm/quay/col.png',np.clip(im,0,255).reshape(H,W,3).astype(np.uint8))
