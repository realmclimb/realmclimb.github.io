# 三款花叢（金雀花、野玫瑰、藍鈴雛菊）：零件卡組成近景，中景減量後放寬，遠景卡直接從近景烘；八方向遮蔽面積對齊
import sys,math,random,json,numpy as np;sys.path[:0]=['../reeds','/dev/shm/pk'];sys.path.append('/usr/local/lib/python3.13/site-packages')
import bpy,cv2,pk,pickle
from scipy import ndimage as nd
from mathutils import Vector,Matrix
A=cv2.imread('flower.png',-1).astype(np.float32);A[340:,:,3]=0
UV0=json.load(open('uv.json'));UV={k:[(v[0]+.5)/1024,(v[1]+.5)/1024,(v[0]+v[2]-.5)/1024,(v[1]+v[3]-.5)/1024] for k,v in UV0.items()}
def uv(k,u,v):x0,y0,x1,y1=UV[k];return(x0+(x1-x0)*u,1-(y0+(y1-y0)*v))
WID=1.
class M:
    def __init__(s):s.v=[];s.f=[];s.u=[];s.n=[]
    def strip(s,k,L,R,Us,N,flip=False):
        """L、R 兩側點列；Us 沿長度的貼圖座標；法線 N 往上偏，光影才柔"""
        b=len(s.v)
        for l,r,n in zip(L,R,N):s.v+=[l,r];s.n+=[n,n]
        for i in range(len(L)-1):
            a=b+i*2;q=[a,a+1,a+3,a+2];t=[uv(k,Us[i],1),uv(k,Us[i],0),uv(k,Us[i+1],0),uv(k,Us[i+1],1)]
            g=(s.v[q[1]]-s.v[q[0]]).cross(s.v[q[2]]-s.v[q[0]])
            if g.dot(s.n[a]+s.n[a+2])<0:q.reverse();t.reverse()
            s.f.append(tuple(q));s.u+=t
    def tube(s,C,R,k='stalk',ns=5,ulen=.42):
        b=len(s.v);d=0
        for i,c in enumerate(C):
            t=(C[min(i+1,len(C)-1)]-C[max(i-1,0)]).normalized();x=t.orthogonal().normalized();y=t.cross(x)
            for j in range(ns):
                a=j/ns*2*math.pi;o=x*math.cos(a)+y*math.sin(a);s.v.append(c+o*R[i]);s.n.append((o*.6+Vector((0,0,.55))).normalized())
        z=[0]
        for i in range(1,len(C)):z.append(z[-1]+(C[i]-C[i-1]).length)
        T=z[-1]
        for i in range(len(C)-1):
            for j in range(ns):
                q=b+i*ns+j;w=b+i*ns+(j+1)%ns;s.f.append((q,w,w+ns,q+ns));u0,u1=.02+.96*z[i]/T,.02+.96*z[i+1]/T;a0,a1=.1+.8*j/ns,.1+.8*(j+1)/ns
                s.u+=[uv(k,u0,a0),uv(k,u0,a1),uv(k,u1,a1),uv(k,u1,a0)]
def bez(p0,p1,p2,n):return[(p0*(1-t)**2+p1*2*t*(1-t)+p2*t*t) for t in[i/(n-1) for i in range(n)]]
UPZ=Vector((0,0,1))

def sprig(m,k,p,d,L,asp,face,bend=.18,n=4,up=.75):
    """一枝零件：從 p 沿 d 長 L，寬＝L*asp；face＝卡片正面朝向；bend＝往下垂的量"""
    d=d.normalized();f=(face-d*face.dot(d));f=f.normalized() if f.length>.01 else d.orthogonal();s=d.cross(f).normalized()*WID;A=[];B=[];N=[]
    for i in range(n):
        t=i/(n-1);q=p+d*L*t-UPZ*bend*L*t*t;A.append(q-s*L*asp*.5);B.append(q+s*L*asp*.5);N.append((f*.45+UPZ*up).normalized())
    b=len(m.v)
    for l,r,nn in zip(A,B,N):m.v+=[l,r];m.n+=[nn,nn]
    for i in range(n-1):
        a=b+i*2;q=[a,a+1,a+3,a+2];t=[uv(k,0,1-i/(n-1)),uv(k,1,1-i/(n-1)),uv(k,1,1-(i+1)/(n-1)),uv(k,0,1-(i+1)/(n-1))]
        g=(m.v[q[1]]-m.v[q[0]]).cross(m.v[q[2]]-m.v[q[0]])
        if g.dot(m.n[a]+m.n[a+2])<0:q.reverse();t.reverse()
        m.f.append(tuple(q));m.u+=t
ASP={k:v[2]/v[3] for k,v in UV0.items()}
R=random.uniform
def out(a,e):return Vector((math.cos(a)*math.cos(e),math.sin(a)*math.cos(e),math.sin(e)))
def broom(m,low):
    n=24 if not low else 13
    for i in range(n):
        a=i*2.39996+R(-.3,.3);k=math.sqrt((i+.5)/n);e=1.48-k*.80;L=R(.75,1.0)*(1.05-.18*k);p=Vector((math.cos(a),math.sin(a),0))*.10*k;d=out(a,e)
        sprig(m,'leafy',p-UPZ*.03,d,L*.55,ASP['leafy']*.62,out(a+1.2,.2),.05,3 if not low else 2)
        for q in range(4 if not low else 2):
            t=.26+q*(.20 if not low else .30);b=p+d*L*t-UPZ*.10*t*t*L;a2=a+R(-.7,.7)
            if not low or q==0:sprig(m,'leafy',b,(d+out(a2+2.,.6)*.55),L*R(.22,.30)*(1.35 if low else 1),ASP['leafy']*.8,out(a2,.3),.08,2)
            sprig(m,'broom',b,(d+out(a2,.5)*.4),L*R(.32,.42)*(1.35 if low else 1),ASP['broom']*.95,out(a2+1.57*(q%2)+R(-.4,.4),.3),.12,3 if not low else 2)
def rose(m,low):
    P=[]
    n=76 if not low else 36
    for i in range(n):
        a=i*2.39996+R(-.25,.25);h=(i+.5)/n;e=.05+1.38*(1-h)**1.1;b=1+.13*math.sin(a*3+1)+.08*math.sin(a*5);c=Vector((math.cos(a)*math.cos(e)*.58*b,math.sin(a)*math.cos(e)*.58*b,.10+math.sin(e)*.50*(.94+.10*math.sin(a*2))));nrm=out(a,e*.8+.15)
        d=(nrm*.8+UPZ*.35+Vector((R(-.5,.5),R(-.5,.5),R(-.2,.4)))).normalized();s=R(.20,.28)*(1.3 if low else 1);sprig(m,'rleaf',c-d*s*.62,d,s,ASP['rleaf']*1.1,nrm,.22,3 if not low else 2)
    for i in range(14 if not low else 6):
        a=i*2.4;sprig(m,'rleaf',Vector((math.cos(a)*.14,math.sin(a)*.14,0)),out(a,1.0),.42,ASP['rleaf']*1.3,out(a,.3),.1,2)
    for i in range(7 if not low else 4):   # 幾枝伸出去的長枝，輪廓不要像一顆球
        a=i*2.39996+.5;e=R(.25,1.1);d=out(a,e);sprig(m,'rleaf',Vector((math.cos(a)*.30,math.sin(a)*.30,.18+.25*math.sin(e))),d,R(.44,.54),ASP['rleaf']*.72,out(a+1.4,.5),.28,4 if not low else 2)
    for i in range(15 if not low else 11):
        a=i*2.39996+.9+R(-.3,.3);e=.18+.80*((i*.618)%1);b=1+.13*math.sin(a*3+1)+.08*math.sin(a*5);nrm=out(a,e*.75+.1);c=Vector((math.cos(a)*math.cos(e)*.63*b,math.sin(a)*math.cos(e)*.63*b,.12+math.sin(e)*.54));up=(UPZ-nrm*UPZ.dot(nrm)).normalized();s=R(.17,.23)*(1.1 if low else 1)
        k='rosew' if i%3==1 else 'rose';sprig(m,k,c-up*s*.62,up,s,ASP[k],nrm,.0,2,.45)
def wild(m,low):
    n=24 if not low else 14
    for i in range(n):
        a=i*2.39996+R(-.3,.3);k=math.sqrt((i+.5)/n);p=Vector((math.cos(a),math.sin(a),0))*.34*k-UPZ*.03;d=out(a,1.45-.36*k)
        kind='bell' if i%2==0 else 'daisy';L=(R(.50,.92) if kind=='bell' else R(.36,.60))*(1.04 if low else 1)
        sprig(m,kind,p,d,L,ASP[kind]*.78,out(a+R(-.7,.7),.25),.06,4 if not low else 2)
        if not low and i%3==0:sprig(m,kind,p,d,L*.92,ASP[kind]*.78,out(a+1.57,.25),.06,4)
    for i in range(34 if not low else 15):
        N=34 if not low else 15;a=i*2.39996+.5;k=math.sqrt((i+.5)/N);sprig(m,'leafy',Vector((math.cos(a),math.sin(a),0))*.30*k-UPZ*.02,out(a,1.3-.6*k),R(.26,.44)*(1.12 if low else 1),ASP['leafy']*1.1,out(a+R(-.6,.6),.3),.18,3 if not low else 2)
def clump(kind,seed,low=False):
    random.seed(seed);m=M();dict(a=broom,b=rose,c=wild)[kind](m,low);return m

T=lambda m:pk.tris((m.v,m.f,m.u,m.n));nt=lambda m:sum(len(f)-2 for f in m.f)
pk.tex(A);OUT={};SEED=dict(a=3,b=11,c=5);TILE=dict(a=('c1',4,372,340,300,.95),b=('c2',356,372,340,220,.85),c=('c3',4,690,300,280,.72));NEAR,FAR=22,60
for k in 'abc':
    WID=1.;near=clump(k,SEED[k]);w0=pk.cover(T(near),NEAR,1.2);best=None
    for WID in np.arange(.8,2.6,.08):
        md=clump(k,SEED[k],True);c=pk.cover(T(md),NEAR,1.2)
        if best is None or abs(c/w0-1)<best[0]:best=(abs(c/w0-1),WID,c,md)
    WID=1.;OUT[k]=near;OUT[k+'f']=best[3];print(k,'近',nt(near),'面',round(w0),'→ 中',nt(best[3]),'面',round(best[2]),'寬×%.2f'%best[1],'外伸',round(max(math.hypot(v[0],v[1]) for v in near.v),2),'高',round(max(v[2] for v in near.v),2))
def bake(k,g):
    n,x,y,w,h,R=TILE[k];SS=4;ppm=w*SS/(2*R);_,I,Mk=pk.shot(T(OUT[k]),ppm,w*SS,h*SS,.35,w*SS/2,h*SS-ppm*.04,.42,.12)
    c=I[...,:3]*(.80+.22*I[...,3:]);c[~Mk]=0;a=Mk.astype(np.float32);s=lambda z:cv2.resize(z,(w,h),interpolation=cv2.INTER_AREA);al=s(a);col=s(c)/np.maximum(al,1e-3)[...,None]
    i=nd.distance_transform_edt(al<.25,return_distances=False,return_indices=True);col=col[i[0],i[1]];B=A.copy();B[y:y+h,x:x+w,:3]=col;al=np.clip(al*g,0,1);al[:2]=0;al[:,:2]=0;al[:,-2:]=0;B[y:y+h,x:x+w,3]=al*255;UV[n]=[x/1024,y/1024,(x+w)/1024,(y+h)/1024];return B
def card(k):
    n,x,y,w,h,R=TILE[k];m=M();H=h/w*2*R
    for a in(0,math.pi/2):
        d=Vector((math.cos(a),math.sin(a),0))*R;b=len(m.v);m.v+=[-d-UPZ*.04,d-UPZ*.04,d+UPZ*(H-.04),-d+UPZ*(H-.04)];m.n+=[(UPZ*.9+d.cross(UPZ).normalized()*.1).normalized()]*4;m.f.append((b,b+1,b+2,b+3));m.u+=[uv(n,0,1),uv(n,1,1),uv(n,1,0),uv(n,0,0)]
    return m
for k in 'abc':
    tgt=pk.cover(T(OUT[k+'f']),FAR,1.2);best=None
    for g in(.35,.45,.55,.65,.75,.85,1,1.2,1.45,1.8,2.3,3.2,4.5):
        B=bake(k,g);pk.tex(B);c=pk.cover(T(card(k)),FAR,1.2)
        if best is None or abs(c/tgt-1)<best[0]:best=(abs(c/tgt-1),g,c,B)
    A=best[3];OUT[k+'c']=card(k);pk.tex(A);print(k,'中',round(tgt),'→ 遠',round(best[2]),'濃度×%.2f'%best[1])
A=np.clip(A,0,255);cv2.imwrite('flower2.png',A.astype(np.uint8));json.dump(UV,open('uv2.json','w'))
pickle.dump({k:([tuple(v) for v in m.v],m.f,m.u,[tuple(n) for n in m.n]) for k,m in OUT.items()},open('out.pk','wb'))
R=[]
for sfx in('','f','c'):
    r=[]
    for k in 'abc':_,I,Mk=pk.shot(T(OUT[k+sfx]),300,620,420,.35 if sfx!='c' else .0,310,390,.42,.18);r.append(pk.paint(I,Mk,(120,165,130)))
    R.append(np.hstack(r))
cv2.imwrite('p2.jpg',np.clip(np.vstack(R),0,255).astype(np.uint8))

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
open('flower.bin','wb').write(np.array(VP,'<f4').tobytes()+np.array(VN,'i1').tobytes()+np.array(VU,'<u2').tobytes()+np.array(ID,'<u2').tobytes())
print('const PARTS =',json.dumps(P).replace('"',"'").replace(' ',''));print('const VERTS =',v0)
from PIL import Image
a=A.astype(np.uint8);Image.fromarray(a[...,[2,1,0,3]]).save('flower.webp',quality=88,method=5,exact=True);import os;print(os.path.getsize('flower.webp'),os.path.getsize('flower.bin'))
