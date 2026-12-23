import numpy as np,cv2,sys,json,os
try:open('/proc/self/autogroup','w').write('-8')
except Exception:pass
from shape import *
from scipy import ndimage as nd
M=np.load('mesh.npz');ref=cv2.imread('/home/claude/fixwork/show/art/鐵礦脈_定稿圖.png').astype(np.float32) if 0 else cv2.imdecode(np.fromfile('/home/claude/fixwork/show/art/鐵礦脈_定稿圖.png',np.uint8),1).astype(np.float32)
ip=np.ctypeslib.ndpointer(np.int32,flags='C');bp=np.ctypeslib.ndpointer(np.uint8,flags='C')
L.raster.argtypes=[C.c_int,C.c_int,ip,fp,fp,fp,fp,fp,fp,fp,bp]
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def patch(x0,y0,x1,y1,s):   # 定稿石面 → 只留筆觸，去掉大片明暗
    p=ref[y0:y1,x0:x1];p=cv2.resize(p,None,fx=s,fy=s,interpolation=cv2.INTER_CUBIC);lo=cv2.GaussianBlur(p,(0,0),14,borderType=cv2.BORDER_REFLECT);return np.clip(p/np.maximum(lo,8),.5,1.7)
_Q=np.load('strokes.npz');ROCK=[np.minimum(_Q['rock'].astype(np.float32),1.14)];IRON=[_Q['iron'].astype(np.float32)];RUST=[_Q['rust'].astype(np.float32)]
def refl(u,n):u=np.mod(u,2*n-2);return np.where(u>=n,2*n-2-u,u)
def strokes(P,ax,rid,lib,px=.0022):   # 每個大切面有自己的座標與位移，筆觸不重複
    n=ax/np.maximum(np.linalg.norm(ax,axis=1,keepdims=True),1e-6);a=np.where(np.abs(n[:,1:2])<.85,np.array([[0,1.,0]]),np.array([[1.,0,0]]));t=np.cross(a,n);t/=np.linalg.norm(t,axis=1,keepdims=True);b=np.cross(n,t)
    u=(P*t).sum(1)/px;v=-(P*b).sum(1)/px;r=np.abs(np.sin(rid*12.9898)*43758.5453)%1;r2=np.abs(np.sin(rid*78.233)*12543.123)%1;out=np.ones((len(P),3),np.float32)
    w=(rid.astype(np.int64)*7)%len(lib)
    for k,p in enumerate(lib):
        m=w==k
        if not m.any():continue
        h,W=p.shape[:2];x=refl(u[m]+r[m]*977*3,W);y=refl(v[m]+r2[m]*733*3,h);
        q=len(x);z=-(-q//4096)*4096;fx=np.zeros(z,np.float32);fy=np.zeros(z,np.float32);fx[:q]=x;fy[:q]=y;out[m]=np.concatenate([cv2.remap(p,fx[i:i+4096*4096].reshape(-1,4096),fy[i:i+4096*4096].reshape(-1,4096),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REFLECT_101).reshape(-1,3) for i in range(0,z,4096*4096)])[:q]
    return out
def ramp(t,cols):
    t=np.clip(t,0,1)*(len(cols)-1);c=np.array(cols,np.float32);i=np.minimum(t.astype(int),len(cols)-2);f_=(t-i)[:,None];return c[i]*(1-f_)+c[i+1]*f_
L.vn=None
def noise(P,c,s):
    q=P/c;b=np.floor(q).astype(np.int64);fr=q-b;fr=fr*fr*(3-2*fr);o=np.zeros(len(P),np.float32)
    for i in(0,1):
        for j in(0,1):
            for k in(0,1):
                h=((b[:,0]+i)*73856093^(b[:,1]+j)*19349663^(b[:,2]+k)*83492791^s*2654435761)&0xffffffff;h=(h*2246822519)&0xffffffff;h^=h>>13;h=(h*3266489917)&0xffffffff
                o+=((h>>8&0xffff)/32767.5-1)*(fr[:,0] if i else 1-fr[:,0])*(fr[:,1] if j else 1-fr[:,1])*(fr[:,2] if k else 1-fr[:,2])
    return o
def color(part,p,nr,on,cv,ao,inf):
    rid,pl,gap,vd,cell,ce,flag=inf.T;up=on[:,1];h1=lambda x,s:np.abs(np.sin(x*12.9898+s*4.1)*43758.5453)%1
    brk=noise(p,.045,3)*.5+noise(p,.017,4)*.5;big=noise(p,.35,5);cv0,cv1=cv.T
    W_=max(len(q) for q in PL);T_=np.zeros((len(PL),W_,3),np.float32)
    for i_,q_ in enumerate(PL):T_[i_,:len(q_)]=q_
    ax=T_[rid.astype(int),pl.astype(int)]
    if part==0:
        fac=rid*31+pl;st=strokes(p,ax,fac,ROCK)
        v=.50+.40*(h1(fac,1)-.5)-.10*on[:,0]+.13*(h1(cell,2)-.5)+.36*up+.05*noise(p,.22,41)+.08*big+.05*brk
        col=ramp(v,[(50,64,82),(72,90,112),(92,113,138),(118,143,170),(150,180,206)])
        col*=1+.10*(h1(rid,7)-.5)[:,None]*np.array([-1.2,0,1.2]);col*=1+(st-1)*.72
        # 磨亮的稜：斷斷續續、粗細不一，朝上的更亮
        e=ss(.05,.13,cv1*-1+brk*.045)*.70+ss(.03,.10,-cv0+brk*.035)*.8;e=np.clip(e*(.42+.58*ss(-.35,.45,up)),0,1)*(.62+.38*ss(-.5,.3,noise(p,.11,9)))
        g_=np.maximum(1.15*ss(.032,.008,gap+brk*.014+noise(p,.13,9)*.014),.38*ss(.075,.012,gap+brk*.034+noise(p,.13,9)*.034))*(.45+.55*ss(-.35,.30,up));fl=ss(.011,.002,ce+brk*.005)*ss(-.25,.25,noise(p,.16,31)+.45*up)*.9*ss(.03,.09,-cv1);e=np.clip(np.maximum(np.maximum(e*.8,g_*.95),fl),0,1)
        col=col*(1-e[:,None]*.9)+np.array([148,196,234])*(1+(st-1)*.6)*e[:,None]*.9
        c=np.clip(ss(.05,.24,cv1+brk*.04)*.75+ss(.06,.2,cv0+brk*.04)*.6,0,1);col*=(1-.52*c)[:,None]*np.array([.92,.96,1.])*1
        inside=flag>.5;col[inside]=col[inside]*np.array([.66,.70,.76])
        ru=ss(.075,.0,vd+brk*.035+noise(p,.08,12)*.03)*np.where(inside,.35+.65*ss(-.10,-.0,vd),1)*(vd>-.25);ru=np.clip(ru,0,1)*.72
        rc=ramp(.5+.5*brk+.25*up,[(40,72,122),(56,102,170),(86,140,204)])*(1+(strokes(p,ax,rid*5+pl,RUST)-1)*.9)
        col=col*(1-ru[:,None])+rc*ru[:,None];col*=(.46+.54*ao**1.1)[:,None]*np.array([.95,.975,1.])+(1-ao[:,None])*.02
        low=ss(.22,-.05,p[:,1]+brk*.05)*.35;col=col*(1-low[:,None])+np.array([38,62,70])*low[:,None]
    else:
        ir=flag>.5;st=strokes(p,ax,rid*17+pl,IRON);v=.42+.30*(h1(cell,2)-.5)+.12*(h1(rid*13+pl,5)-.5)+.26*up+.08*brk
        a=ramp(v,[(42,42,45),(62,62,66),(85,85,90),(114,115,121),(150,152,158)])*(1+(st-1)*1.0)
        e=np.clip(ss(.03,.16,-cv1+brk*.05)*.6+ss(.04,.16,-cv0+brk*.05)*.6,0,1)*(.4+.6*ss(-.4,.5,up));a=a*(1-e[:,None]*.8)+np.array([176,178,184])*e[:,None]*.8
        c=np.clip(ss(.05,.2,cv1+brk*.05)*.7+ss(.05,.2,cv0)*.5,0,1);rs=np.clip((c*.75+ss(.45,.85,noise(p,.09,21)+brk*.35)*.8)*(1-.85*ss(-.05,.45,up+.35*on[:,2])),0,.92)
        rr=ramp(.45+.42*brk+.3*up+.2*(h1(cell,4)-.5),[(27,48,84),(36,68,124),(47,91,167),(70,124,204)])*(1+(strokes(p,ax,rid*5+pl,RUST)-1)*1.1)
        re=np.clip(ss(.04,.2,-cv0+brk*.05),0,1)*.45;rr=rr*(1-re[:,None]*.55)+np.array([66,116,192])*re[:,None]*.55;rr*=(1-.45*np.clip(ss(.05,.22,cv0),0,1))[:,None]
        a=a*(1-rs[:,None])+rr*.85*rs[:,None];col=np.where(ir[:,None],a,rr);col*=(.52+.48*ao)[:,None]
    return col
def run(name,part,S):
    build();V,N,UV,F=[M[f'{name}_{i}'] for i in range(4)];n=S*S;P,Nr,T,B=[np.zeros((n,3),np.float32) for _ in range(4)];mk=np.zeros(n,np.uint8)
    L.raster(S,len(F),F.astype(np.int32).copy(),V.astype(np.float32).copy(),N.astype(np.float32).copy(),UV.astype(np.float32).copy(),P,Nr,T,B,mk);g=mk>0;p=P[g].copy();nr=np.nan_to_num(Nr[g]);nl=np.linalg.norm(nr,axis=1,keepdims=True);nr=np.where(nl>1e-6,nr/np.maximum(nl,1e-6),np.array([[0,1.,0]],np.float32)).astype(np.float32);m=len(p)
    on=np.zeros((m,3),np.float32);cv=np.zeros((m,2),np.float32);ao=np.zeros(m,np.float32);inf=np.zeros((m,7),np.float32);
    ck=f'bake_{name}_{S}.npz'
    if os.path.exists(ck):d=np.load(ck);p,on,cv,ao,inf=[d[x] for x in('p','on','cv','ao','inf')]
    else:
        q=nr.astype(np.float32).copy();mid=m//2;import multiprocessing as mp
        def half(a,b,Q):o1=np.zeros((b-a,3),np.float32);o2=np.zeros((b-a,2),np.float32);o3=np.zeros(b-a,np.float32);o4=np.zeros((b-a,7),np.float32);pp=p[a:b].copy();L.bake(b-a,pp,q[a:b].copy(),part,o1,o2,o3,o4);np.savez(f'{ck}.{a}.npz',p=pp,on=o1,cv=o2,ao=o3,inf=o4)
        J=[mp.get_context('fork').Process(target=half,args=(a,b,0)) for a,b in((0,mid),(mid,m))];[j.start() for j in J];[j.join() for j in J]
        D=[np.load(f'{ck}.{a}.npz') for a in(0,mid)];p,on,cv,ao,inf=[np.concatenate([d[x] for d in D]) for x in('p','on','cv','ao','inf')];np.savez(ck,p=p,on=on,cv=cv,ao=ao,inf=inf);[os.remove(f'{ck}.{a}.npz') for a in(0,mid)]
    # 切線空間法線
    t=T[g];b=B[g];t-=nr*(t*nr).sum(1,keepdims=True);t/=np.linalg.norm(t,axis=1,keepdims=True)+1e-9;b-=nr*(b*nr).sum(1,keepdims=True);b/=np.linalg.norm(b,axis=1,keepdims=True)+1e-9
    nz=np.clip((on*nr).sum(1),.15,1);tn=np.stack([(on*t).sum(1),(on*b).sum(1),nz],1);tn/=np.linalg.norm(tn,axis=1,keepdims=True)
    col=color(part,p,nr,on,cv,ao,inf)
    im=np.zeros((n,3),np.float32);im[g]=np.clip(col,4,238);nm=np.zeros((n,3),np.float32);nm[:]=(128,128,255);nm[g]=(tn*.5+.5)*255;im=im.reshape(S,S,3);nm=nm.reshape(S,S,3)[...,::-1]
    k=mk.reshape(S,S)>0;ix=nd.distance_transform_edt(~k,return_distances=False,return_indices=True);im=im[ix[0],ix[1]];nm=nm[ix[0],ix[1]]
    cv2.imwrite(f'{name}_c.png',im);cv2.imwrite(f'{name}_n.png',nm);np.savez(f'{name}_ao.npz',a=1);print(name,m,im[k].mean(0)[::-1].round(),flush=True)
if __name__=='__main__':
    for a in sys.argv[1:]:
        q,S=a.split(':');run(q,0 if q.startswith('rock') else 1,int(S))
