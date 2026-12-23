# 三叢蘆葦：先定整株參數，近景全用、中景從同一批莖葉挑、遠景卡直接從近景烘；量八方向遮蔽面積讓三級密度接近
import sys,math,random,json,numpy as np;sys.path[:0]=['/dev/shm/pk'];sys.path.append('/usr/local/lib/python3.13/site-packages')
import bpy,cv2,pk
from mathutils import Vector,Matrix
A=cv2.imread('/dev/shm/reed/reed.png',-1).astype(np.float32);UV=json.load(open('/dev/shm/reed/uv.json'))
A[520:,:,3]=0
Z=Vector((0,0,1));U=random.uniform
def rect(k):return UV[k]
def uv(k,u,v):x0,y0,x1,y1=rect(k);return(x0+(x1-x0)*u,1-(y0+(y1-y0)*v))
class M:
    def __init__(s):s.v=[];s.f=[];s.u=[];s.n=[]
    def strip(s,k,L,R,Us,N):
        b=len(s.v)
        for l,r,n in zip(L,R,N):s.v+=[l,r];s.n+=[n,n]
        for i in range(len(L)-1):
            a=b+i*2;q=[a,a+1,a+3,a+2];t=[uv(k,Us[i],1),uv(k,Us[i],0),uv(k,Us[i+1],0),uv(k,Us[i+1],1)]
            if (s.v[q[1]]-s.v[q[0]]).cross(s.v[q[2]]-s.v[q[0]]).dot(s.n[a]+s.n[a+2])<0:q.reverse();t.reverse()
            s.f.append(tuple(q));s.u+=t
    def tube(s,C,R,ns):
        b=len(s.v);z=[0]
        for i,c in enumerate(C):
            t=(C[min(i+1,len(C)-1)]-C[max(i-1,0)]).normalized();x=t.orthogonal().normalized();y=t.cross(x)
            if i:z.append(z[-1]+(C[i]-C[i-1]).length)
            for j in range(ns):a=j/ns*2*math.pi;o=x*math.cos(a)+y*math.sin(a);s.v.append(c+o*R[i]);s.n.append((o*.6+Z*.55).normalized())
        for i in range(len(C)-1):
            for j in range(ns):
                q=b+i*ns+j;w=b+i*ns+(j+1)%ns;s.f.append((q,w,w+ns,q+ns));u0,u1=.02+.96*z[i]/z[-1],.02+.96*z[i+1]/z[-1];a0,a1=.1+.8*j/ns,.1+.8*(j+1)/ns;s.u+=[uv('stalk',u0,a0),uv('stalk',u0,a1),uv('stalk',u1,a1),uv('stalk',u1,a0)]
def bez(p,q,r,ts):return[p*(1-t)**2+q*2*t*(1-t)+r*t*t for t in ts]
def leaf(m,g,n,wide):
    p,az,L,w,rise,droop,roll,k,kink=g;d=Vector((math.cos(az),math.sin(az),0));side=Vector((-d.y,d.x,0));ts=[i/(n-1) for i in range(n)] if n>5 else [0,.3,.68,1][:n] if n==4 else [0,.5,1]
    c=bez(p,p+d*L*.30+Z*rise*1.25,p+d*L*.95+Z*(rise*.95-droop),ts)
    if kink:   # 枯葉在中段折下去
        for i,t in enumerate(ts):
            if t>.55:c[i]=c[i]-Z*(t-.55)*L*.75-d*(t-.55)*L*.45
    A=[];B=[];N=[]
    for i,q in enumerate(c):
        t=(c[min(i+1,n-1)]-c[max(i-1,0)]).normalized();s=(Matrix.Rotation(roll*(1-.5*ts[i]),3,t)@side);s=(s-t*s.dot(t)).normalized();nn=s.cross(t);nn=nn if nn.z>0 else -nn;W=np.interp(ts[i],[0,.12,.32,.55,.8,.93,1],[.30,.72,1,.95,.66,.34,.05])
        A.append(q-s*w*wide*W*.5);B.append(q+s*w*wide*W*.5);N.append((nn*.45+Z*.75+d*.2).normalized())
    m.strip(k,A,B,ts,N)
def plume(m,p,dv,L,n,ph,wide):
    dv=dv.normalized();h=Vector((dv.x,dv.y,0)).normalized();c=[p+dv*L*t+(h*.22-Z*.10)*L*t*t for t in[i/(n-1) for i in range(n)]]
    for k in range(2):
        A=[];B=[];N=[]
        for i,q in enumerate(c):
            t=(c[min(i+1,n-1)]-c[max(i-1,0)]).normalized();s=Matrix.Rotation(k*math.pi/2+ph,3,t)@t.cross(Z).normalized();A.append(q-s*L*.29*wide);B.append(q+s*L*.29*wide);N.append((Z*.8+h*.3).normalized())
        m.strip('plume',A,B,[i/(n-1) for i in range(n)],N)
def plan(kind,seed):
    random.seed(seed);ns,rad,H=dict(a=(8,.17,.80),b=(15,.34,1.72),c=(8,.25,1.48))[kind];wind=Vector((.8,.35,0)).normalized();S=[]
    for i in range(ns):
        a=i*2.39996+U(-.3,.3);r=rad*math.sqrt((i+.5)/ns);p=Vector((math.cos(a)*r,math.sin(a)*r,-.06));out=Vector((math.cos(a),math.sin(a),0));h=H*U(.66,1.05)*(1.08-.32*r/rad);bk=kind=='c' and i in(1,3,6)
        top=p+Z*h+out*r*U(.6,1.2)+wind*h*U(.06,.17);mid=p+Z*h*.55+out*r*.25
        if bk:f=U(.42,.62);top=p+(top-p)*f+out*.05;mid=p+(mid-p)*f
        pl=not bk and(kind=='b' and(i%2==0 or i==7) or kind=='c' and i in(0,2,5));G=[]
        for j in range(dict(a=4,b=4,c=3)[kind]):
            t=[.04,.26,.46,.64][j]+U(-.05,.05) if not bk else [.08,.3,.5][j%3];q=bez(p,mid,top,[t])[0];az=a+(j*2.4+U(-.7,.7))*(1 if j else .35);sc=dict(a=.62,b=1.0,c=.86)[kind]*(1.12-.14*j);L=U(.80,1.12)*sc
            dry=kind=='c' and (j+i)%3!=0;G.append((q,az,L,L*U(.115,.14)*(1.12 if kind=='a' else 1),L*U(.55,.8),L*U(.30,.62),random.choice((-1,1))*U(.45,.95),'dry' if dry else 'leaf',dry and U(0,1)<.7))
        S.append(dict(c=(p,mid,top),R=U(.0125,.0175)*(.8 if kind=='a' else 1),bk=bk,pl=(U(.38,.5),U(.3,.8),wind) if pl else None,G=G))
    return S
def mesh(S,lod,keep=1.,wl=1.,wt=1.,wp=1.):
    m=M();allg=sorted((g[2]*g[3],i,j) for i,s in enumerate(S) for j,g in enumerate(s['G']));cut=len(allg)-round(len(allg)*keep);drop={(i,j) for _,i,j in allg[:cut]};gone=set()
    if lod:   # 中景：沒有穗的細莖隔根拿掉，留下的加粗補回來
        bare=[i for i,s in enumerate(S) if not s['pl'] and not s['bk']];gone=set(bare[::2])
    for i,s in enumerate(S):
        p,mid,top=s['c'];n=3 if lod else 6;c=bez(p,mid,top,[k/(n-1) for k in range(n)]);t=(c[-1]-c[-2]).normalized()
        if i not in gone:
            m.tube(c,[s['R']*wt*((1-.45*k/(n-1)) if s['pl'] or s['bk'] else (1-.3*k/(n-1) if k<n-1 else .12)) for k in range(n)],3 if lod else 5)
            if s['bk']:
                q0=t.cross(Z).normalized()
                for an in(0,1.57):
                    q=Matrix.Rotation(an,3,t)@q0;L=.27;e=c[-1];b=len(m.v);w=.045;m.v+=[e-t*L*.5-q*w,e-t*L*.5+q*w,e+t*L*.5+q*w,e+t*L*.5-q*w];m.n+=[Z]*4;m.f.append((b,b+1,b+2,b+3));m.u+=[uv('broke',0,.62),uv('broke',1,.62),uv('broke',1,0),uv('broke',0,0)]
            if s['pl']:L,ph,wd=s['pl'];plume(m,c[-1]-t*.03,t+wd*.35,L,3 if lod else 4,ph,wp)
        for j,g in enumerate(s['G']):
            if (i,j) not in drop:leaf(m,g,4 if lod else 7,wl)
    return m
T=lambda m:pk.tris((m.v,m.f,m.u,m.n));nt=lambda m:sum(len(f)-2 for f in m.f)
pk.tex(A);OUT={};PL={k:plan(k,s) for k,s in dict(a=3,b=11,c=5).items()};TILE=dict(a=('c1',4,744,300,276,1.0),b=('c2',312,560,440,460,1.42),c=('c3',760,640,260,380,1.12))
BD=dict(low=24,mid=80)
for k in 'abc':
    near=mesh(PL[k],0);Tn=T(near);w0=pk.cover(Tn,24);best=None
    for wl in np.arange(1.0,1.9,.06):
        md=mesh(PL[k],1,.62,wl,1.35,1.0);c=pk.cover(T(md),24)
        if best is None or abs(c/w0-1)<best[0]:best=(abs(c/w0-1),wl,c,md)
    OUT[k]=near;OUT[k+'f']=best[3];print(k,'近',nt(near),'面',round(w0),'→ 中',nt(best[3]),'面',round(best[2]),'葉寬×%.2f'%best[1])
# 遠景卡：近景正面烘進貼圖
def bake(k,g):
    n,x,y,w,h,R=TILE[k];SS=4;ppm=w*SS/(2*R);_,I,Mk=pk.shot(T(OUT[k]),ppm,w*SS,h*SS,.35,w*SS/2,h*SS-ppm*.06-0,.42,0.)
    c=I[...,:3]*(.80+.22*I[...,3:]);c[~Mk]=0;a=Mk.astype(np.float32);s=lambda z:cv2.resize(z,(w,h),interpolation=cv2.INTER_AREA);al=s(a);col=s(c)/np.maximum(al,1e-3)[...,None]
    from scipy import ndimage as nd
    i=nd.distance_transform_edt(al<.25,return_distances=False,return_indices=True);col=col[i[0],i[1]];B=A.copy();B[y:y+h,x:x+w,:3]=col;al=np.clip(al*g,0,1);al[:2]=0;al[:,:2]=0;al[:,-2:]=0;B[y:y+h,x:x+w,3]=al*255;UV[n]=[x/1024,y/1024,(x+w)/1024,(y+h)/1024];return B
def card(k,wd=1.):
    n,x,y,w,h,R=TILE[k];m=M();H=h/w*2*R
    for a in(0,math.pi/2):
        d=Vector((math.cos(a),math.sin(a),0))*R*wd;b=len(m.v);m.v+=[-d-Z*.06,d-Z*.06,d+Z*(H-.06),-d+Z*(H-.06)];m.n+=[(Z*.9+d.cross(Z).normalized()*.1).normalized()]*4;m.f.append((b,b+1,b+2,b+3));m.u+=[uv(n,0,1),uv(n,1,1),uv(n,1,0),uv(n,0,0)]
    return m
for k in 'abc':
    # 舊的遠景格先清空
    n,x,y,w,h,R=TILE[k];tgt=pk.cover(T(OUT[k+'f']),80);best=None
    for g in(.45,.55,.65,.75,.85,1,1.2,1.45,1.8,2.3,3.2,4.5):
        B=bake(k,g);pk.tex(B);c=pk.cover(T(card(k)),80)
        if best is None or abs(c/tgt-1)<best[0]:best=(abs(c/tgt-1),g,c,B)
    A=best[3];OUT[k+'c']=card(k);pk.tex(A);print(k,'中',round(tgt),'→ 遠',round(best[2]),'濃度×%.2f'%best[1],{d:(round(pk.cover(T(OUT[k+'f']),d)),round(pk.cover(T(OUT[k+'c']),d))) for d in(60,130)},'近中',{d:(round(pk.cover(T(OUT[k]),d)),round(pk.cover(T(OUT[k+'f']),d))) for d in(10,38)})
A=np.clip(A,0,255);cv2.imwrite('reed2.png',A.astype(np.uint8));json.dump(UV,open('uv2.json','w'))
import pickle;pickle.dump({k:([tuple(v) for v in m.v],m.f,m.u,[tuple(n) for n in m.n]) for k,m in OUT.items()},open('out.pk','wb'))
R=[]
for sfx in('','f','c'):
    r=[]
    for k in 'abc':
        _,I,Mk=pk.shot(T(OUT[k+sfx]),340 if 0 else 200,620,480,.35 if sfx!='c' else .0,310,455,.42,.12);r.append(pk.paint(I,Mk,(190,185,180)))
    R.append(np.hstack(r))
cv2.imwrite('p2.jpg',np.vstack(R))

# 打包：位置 float32×3、法線 int8×4、貼圖座標 uint16×2、索引 uint16；軸向轉成遊戲的 (x, z, -y)
P=[];VP=[];VN=[];VU=[];ID=[];v0=i0=0
for sfx in('','f','c'):
    for k in 'abc':
        m=OUT[k+sfx];mp={};vs=[];ii=[];c=0
        for f in m.f:
            t=[]
            for j,vi in enumerate(f):
                u=m.u[c+j];key=(vi,round(u[0]*65535),round((1-u[1])*65535))
                if key not in mp:mp[key]=len(vs);v=m.v[vi];n=m.n[vi];vs.append(((v[0],v[2],-v[1]),(round(n[0]*127),round(n[2]*127),round(-n[1]*127),0),key[1:]))
                t.append(mp[key])
            c+=len(f);ii+=[t[0],t[1],t[2]]+([t[0],t[2],t[3]] if len(f)==4 else [])
        P.append([k+sfx,v0,len(vs),i0,len(ii)]);v0+=len(vs);i0+=len(ii);VP+=[v[0] for v in vs];VN+=[v[1] for v in vs];VU+=[v[2] for v in vs];ID+=ii
open('reed.bin','wb').write(np.array(VP,'<f4').tobytes()+np.array(VN,'i1').tobytes()+np.array(VU,'<u2').tobytes()+np.array(ID,'<u2').tobytes())
print('const PARTS =',json.dumps(P).replace('"',"'").replace(' ',''));print('const VERTS =',v0)
from PIL import Image
a=A.astype(np.uint8);Image.fromarray(a[...,[2,1,0,3]]).save('reed.webp',quality=88,method=5,exact=True);import os;print(os.path.getsize('reed.webp'),os.path.getsize('reed.bin'))
