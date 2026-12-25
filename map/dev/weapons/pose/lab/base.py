# 雙手劍換底求解：身體動作固定，兩臂＋劍一起調整。軌跡一次最佳化，硬門檻全部當成懲罰：手腕、自然度、穿身、單格轉動、手肘速度
# solve(sex, W[T,B,4,4] 世界矩陣, G[T,4,4], loop, opt) → W2, G2, 資訊
import hashlib,os,json,gzip,math,sys,time,numpy as np,torch
torch.set_num_threads(int(os.environ.get('TH','12')))
SRC='C:/realmclimb/tmp/src/';NAT=json.load(open('C:/realmclimb/tmp/p9/nat.json',encoding='utf8'));D2=math.pi/180
GRIP=torch.tensor([[0,-1,0,-.046],[1,0,0,.084],[0,0,1,-.026],[0,0,0,1.]]);PALM=(.046,.084,-.017);HOLD=-.133
KEYS=['Shoulder','Arm','ForeArm','Hand'];t32=lambda a:torch.tensor(np.asarray(a),dtype=torch.float32)
nz=lambda v,e=1e-9:v/(v.pow(2).sum(-1,keepdim=True)+e).sqrt()
unit=lambda W:np.concatenate([np.concatenate([W[...,:3,:3]/np.linalg.norm(W[...,:3,:3],axis=-2,keepdims=True),W[...,:3,3:]],-1),W[...,3:,:]],-2)
def aa(v):   # 軸角 → 矩陣
  a=(v.pow(2).sum(-1)+1e-12).sqrt();k=v/a[...,None];x,y,z=k.unbind(-1);s,c=a.sin(),a.cos();o=torch.zeros_like(x);K=torch.stack([o,-z,y,z,o,-x,-y,x,o],-1).view(*x.shape,3,3);return torch.eye(3)+s[...,None,None]*K+(1-c)[...,None,None]*(K@K)
def ry(a):c,s,o,i=a.cos(),a.sin(),torch.zeros_like(a),torch.ones_like(a);return torch.stack([c,o,s,o,i,o,-s,o,c],-1).view(*a.shape,3,3)
def rz(a):c,s,o,i=a.cos(),a.sin(),torch.zeros_like(a),torch.ones_like(a);return torch.stack([c,-s,o,s,c,o,o,o,i],-1).view(*a.shape,3,3)
def twist(R):return torch.atan2(R[...,0,2]-R[...,2,0],R[...,0,0]+R[...,2,2])
def angle(A,B):c=((A*B).sum((-1,-2))-1)/2;return torch.acos(c.clamp(-1+1e-6,1-1e-6))
def q2m(q):x,y,z,w=np.array(q)/np.linalg.norm(q);return t32([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])
class Body:
  def __init__(s,sex):
    c=json.load(gzip.open(SRC+f'clips{sex}.json.gz'));s.names=[b.replace('mixamorig','') for b in c['bones']];s.ix={n:i for i,n in enumerate(s.names)};d=json.load(gzip.open(SRC+f'gs{sex}.json.gz'));M=lambda a:np.array(a,float).reshape(4,4).T;s.sex=sex;s.head=[]
    for m in d['meshes']:
      p=np.array(m['pos'],float).reshape(-1,3);f=np.array(m['idx']).reshape(-1,3)
      if m['name']=='Mesh_0':
        B=M(m['bind']);s.v=p@B[:3,:3].T+B[:3,3];w=np.array(m['sw'],float).reshape(-1,4);s.w=w/np.maximum(w.sum(1,keepdims=True),1e-9);nm=[b.replace('mixamorig','') for b in m['bones']];s.bi=np.array([s.ix[b] for b in nm]);s.si=np.array(m['si']).reshape(-1,4);s.f=f
        iv=[]
        for i in m['inv']:A=np.linalg.inv(M(i));A[:3,:3]/=np.linalg.norm(A[:3,:3],axis=0);iv.append(np.linalg.inv(A))
        s.iv=np.array(iv)
        part=lambda n:3 if 'LeftHand' in n else 4 if 'RightHand' in n else 5 if any(k in n for k in('Leg','Foot','Toe')) else 1 if n in('LeftArm','LeftForeArm') else 2 if n in('RightArm','RightForeArm') else 0
        top=s.si[np.arange(len(s.v)),s.w.argmax(1)];tag=np.array([part(n) for n in nm])[top];a,b,c2=tag[f[:,0]],tag[f[:,1]],tag[f[:,2]];ft=np.where(b==c2,b,a);s.rest=f[(ft==0)|(ft==5)]
        arm=np.array([n.startswith(('LeftHand','RightHand')) or n in('LeftArm','LeftForeArm','RightArm','RightForeArm') for n in nm]);oth=(s.w*~arm[s.si]).sum(1)
        cls=[lambda n,h=h,k=k:(n.startswith(h+'Hand') if k==0 else n==h+'ForeArm' if k==1 else n==h+'Arm') for h in('Left','Right') for k in range(3)];s.limb=[]
        for k,g in enumerate(cls):
          own=np.array([g(n) for n in nm])[top]
          if k%3==2:own&=oth<.02
          s.limb.append(np.unique(f[own[f].all(1)]))
      elif not m['parent'].startswith('trial'):A=M(m['local']);s.head.append(p@A[:3,:3].T+A[:3,3])
      elif m['name']!='shieldStrap':A=M(m['local']);s.gun=(p@A[:3,:3].T+A[:3,3],f)
  def skin(s,W,vi):   # W[T,B,4,4] numpy
    X=W[:,s.bi]@s.iv;ph=np.c_[s.v[vi],np.ones(len(vi))];o=np.zeros((len(W),len(vi),3))
    for k in range(4):o+=s.w[vi,k][None,:,None]*np.einsum('tvij,vj->tvi',X[:,s.si[vi,k]][...,:3,:],ph)
    return o
_b={}
def getbody(sex):
  if sex not in _b:_b[sex]=Body(sex)
  return _b[sex]
HARD={'wrist','nat','pen','gun','fast','spin','cross'}
SOFT=float(os.environ.get('SOFT','.005'));ST=.0135;N3=(80,132,80)          # 世界方向的格子，原點＝骨盆
def sdf(P,F):
  """P[V,3] 已扣掉原點 → 有號距離格（外正內負），表面 6 公分以內精確"""
  tri=P[F];n=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]);ar=np.linalg.norm(n,axis=1);n/=np.maximum(ar,1e-12)[:,None];pts=[tri.mean(1)];nn=[n]
  big=np.sqrt(ar)>.014
  for i in range(1,6):
    for j in range(1,6-i):a,b=i/6,j/6;pts.append((tri[:,0]*a+tri[:,1]*b+tri[:,2]*(1-a-b))[big]);nn.append(n[big])
  p=torch.from_numpy(np.concatenate(pts)).float();q=torch.from_numpy(np.concatenate(nn)).float();lo=-torch.tensor(N3)*ST/2;lo[1]+=.05;N=torch.tensor(N3);R=4
  base=((p-lo)/ST).round().long();r=torch.arange(-R,R+1);o=torch.stack(torch.meshgrid(r,r,r,indexing='ij'),-1).view(-1,3);size=N3[0]*N3[1]*N3[2];best=torch.full((size,),.07);sgn=torch.zeros(size)
  bd=[];bi=[];bs=[]
  for ch in torch.arange(len(p)).split(4000):
    c=base[ch][:,None]+o;ok=((c>=0)&(c<N)).all(-1);x=lo+c*ST;v=x-p[ch][:,None];d2=v.norm(dim=-1);s=(v*q[ch][:,None]).sum(-1);id=(c[...,0]*N3[1]+c[...,1])*N3[2]+c[...,2];k=ok&(d2<.062);bi.append(id[k]);bd.append(d2[k]);bs.append(s[k])
  bi=torch.cat(bi);bd=torch.cat(bd);bs=torch.cat(bs);best.scatter_reduce_(0,bi,bd,'amin')
  m=bd<=best[bi]+.002;cnt=torch.zeros(size).index_add_(0,bi[m],torch.ones(int(m.sum())));sgn.index_add_(0,bi[m],bs[m]);pl=(sgn/cnt.clamp(min=1));near=pl.abs()>.5*best;g=torch.where(near&(best<.03),pl,torch.where(sgn<0,-best,best)).view(N3)
  known=(best<.062).view(N3)      # 深處：沿 x 往外看，被「內」包住的未知格＝內
  s=torch.where(known,torch.sign(g),torch.zeros(N3));L=s.clone();
  for i in range(1,N3[0]):L[i]=torch.where(s[i]==0,L[i-1],s[i])
  Rr=s.clone()
  for i in range(N3[0]-2,-1,-1):Rr[i]=torch.where(s[i]==0,Rr[i+1],s[i])
  return torch.where(~known&(L<0)&(Rr<0),torch.tensor(-.07),g),lo
def sdfs(PV,re):
  o=[sdf(p,re) for p in PV];return torch.stack([a.half().float() for a,_ in o]),o[0][1]
def look(S,lo,X):   # S[T,nx,ny,nz]，X[T,M,3]
  g=(X-lo)/ST;N=torch.tensor(N3,dtype=torch.float32);u=(2*g/(N-1)-1).flip(-1);return torch.nn.functional.grid_sample(S[:,None],u[:,:,None,None],align_corners=True,padding_mode='border').view(X.shape[:2])
BOX=[(.034,.034,-.29,.1),(.165,.046,.1,.25),(.108,.039,.25,.35),(.076,.04,.35,1.35)]
def inbox(p,boxes=BOX):   # 點在劍裡面多深（正＝在裡面）
  d=[]
  for x,y,a,b in boxes:d.append(torch.minimum(torch.minimum(x-p[...,0].abs(),y-p[...,1].abs()),torch.minimum(p[...,2]-a,b-p[...,2])))
  return torch.stack(d).amax(0)
THETA={'m':(-38,36),'f':(-24.5,23.5)};CEN=(0,60);SIDE=(1,-1)
def skinset(L):
  g=t32([c['g'] for c in L]).permute(1,0,2);b=torch.tensor([c['b'] for c in L]);r=t32([c['r'] for c in L]);M=torch.nn.functional.one_hot(b,4).float();return dict(g=g,seg=(b>1),M=M/M.sum(0)/((r[:,None]*M).sum(0)/M.sum(0)))
def solve(sex,W0,G0,loop=False,hit=None,starts=6,iters=700,rot=1.,pos=1.,seed=0,log=True,keep=None,left_ref=True,wr=19.2,free=None,gap=(-.17,-.115)):
  torch.manual_seed(seed);B=getbody(sex);ix=B.ix;Wn=unit(np.asarray(W0,float));Gn=unit(np.asarray(G0,float));T=len(Wn);O=Wn[:,ix['Hips'],:3,3].copy();Wn=Wn.copy();Wn[:,:,:3,3]-=O[:,None];Gn=Gn.copy();Gn[:,:3,3]-=O
  W=t32(Wn);G=t32(Gn);C=W[:,ix['Spine2']];Ci=C[:,:3,:3].transpose(1,2);nat=NAT[sex]
  t0=time.time();h=hashlib.md5(Wn[:,::3].round(4).tobytes()+sex.encode()).hexdigest();cf=f'C:/realmclimb/tmp/p9/sdf_{h}.pt';rv=np.unique(B.rest);re=np.searchsorted(rv,B.rest);PV=B.skin(Wn,rv);t1=time.time();S,lo=torch.load(cf) if os.path.exists(cf) else sdfs(PV,re);torch.save((S,lo),cf)
  hp=np.concatenate(B.head);hp=hp[::max(1,len(hp)//1500)];HW=Wn[:,ix['Head']];hair=t32(np.einsum('tij,vj->tvi',HW[:,:3,:3],hp)+HW[:,None,:3,3])
  bodyv=t32(PV[:,::3]);gp=B.gun[0];gs=t32(gp[np.random.default_rng(1).permutation(len(gp))[:500]]);zz=torch.arange(.36,1.36,.03);edge=torch.cat([torch.stack([torch.full_like(zz,a),torch.full_like(zz,b),zz],-1) for a in(-.075,0,.075) for b in(-.03,.03)]);gs=torch.cat([gs,edge])
  # 手臂皮膚：只用手臂四根＋手指（手指跟著手掌不動）
  A=[];ref=[]
  for h,s in enumerate(('Left','Right')):
    I=[ix[s+k] for k in KEYS];off=[(torch.linalg.inv(W[0,a])@W[0,b])[:3,3] for a,b in((ix['Spine2'],I[0]),(I[0],I[1]),(I[1],I[2]),(I[2],I[3]))];Rs=Ci@W[:,I[0],:3,:3];rest=[q2m(nat['rest'][s+k]) for k in KEYS]
    vi=np.concatenate([B.limb[3*h+k] for k in range(3)]);kind=np.concatenate([np.full(len(B.limb[3*h+k]),k) for k in range(3)]);sel=np.arange(len(vi)) if len(vi)<1100 else np.sort(np.random.default_rng(0).permutation(len(vi))[:1100]);vi=vi[sel];kind=kind[sel]
    hand0=W[0,I[3]];parts=[];fing=[i for i,n in enumerate(B.names) if n.startswith(s+'Hand')]
    # 每個頂點拆成 5 組：Spine2 系（其他）、Shoulder、Arm、ForeArm、Hand
    grp={ix['Spine2']:0,I[0]:1,I[1]:2,I[2]:3};
    vv=t32(np.c_[B.v[vi],np.ones(len(vi))]);acc=torch.zeros(5,len(vi),4)
    for k in range(4):
      bs=B.bi[B.si[vi,k]];ws=t32(B.w[vi,k]);q=torch.einsum('vij,vj->vi',t32(B.iv[B.si[vi,k]]),vv)
      for b in np.unique(bs):
        m=torch.tensor(bs==b);g=grp.get(b,4 if b in fing else 0);X=q[m]
        if b not in grp:X=X@t32(np.linalg.inv(Wn[0,I[3] if g==4 else ix['Spine2']])@Wn[0,b]).T
        acc[g][m]+=ws[m][:,None]*X
    a=W[:,I[1],:3,3];e=W[:,I[2],:3,3];hh=W[:,I[3],:3,3];n=nz(hh-a);ed=(e-a)-((e-a)*n).sum(-1,keepdim=True)*n;ed=torch.einsum('tij,tj->ti',Ci,ed)
    # 手肘方向參考：太直的格沿用鄰格
    ln=ed.norm(dim=-1)
    for i in range(1,T):
      if ln[i]<.02:ed[i]=ed[i-1]
    rng=nat['range'][s];lst=t32([x for x in nat['list'] if x[6]>=15])
    A.append(dict(I=I,off=off,Rs=Rs,rest=rest,acc=acc,kind=torch.tensor(kind),ed=nz(ed),rng=rng,lst=lst,l1=off[2].norm(),l2=off[3].norm(),cs=skinset(nat['skin'][s])))
  if log:print(f'  格 {t1-t0:.1f} {sex} 準備 {time.time()-t0:.1f}s {T} 格 臂點 {[a["acc"].shape[1] for a in A]}',flush=True)
  K=starts;g0r=torch.einsum('tij,tjk->tik',Ci,G[:,:3,:3]);g0p=torch.einsum('tij,tj->ti',Ci,G[:,:3,3]-C[:,:3,3])
  # 左手參考：滾轉角
  Lh=torch.einsum('tji,tjk->tik',G[:,:3,:3],W[:,A[0]['I'][3],:3,:3]);roll0=torch.atan2(Lh[:,1,1],Lh[:,0,1])
  roll0=t32(np.unwrap(roll0.numpy()));
  if not left_ref:roll0=roll0*0-1.2
  P=dict(dp=torch.zeros(K,T,3),dr=torch.zeros(K,T,3),sw=torch.zeros(K,T,2),cl=torch.zeros(K,T,2,3),roll=roll0.expand(K,T).clone(),tilt=torch.zeros(K,T,2),slide=torch.full((K,T),HOLD),sp=torch.full((K,T,2),.35))
  ini=[(0,0,0),(.7,0,0),(-.7,0,0),(0,.8,0),(0,-.8,0),(.6,.6,0),(-.6,-.6,0),(0,0,.8),(.6,0,.8),(0,0,-.8),(-.6,0,-.8),(.6,-.6,0)][:K]
  for k,(a,b,c) in enumerate(ini):P['sw'][k,:,0]=a;P['sw'][k,:,1]=b;P['roll'][k]+=c
  if K>1:P['dp'][1:]+=torch.randn(K-1,1,3)*.02
  for v in P.values():v.requires_grad_(True)
  lr=dict(dp=.004,dr=.02,sw=.025,cl=.006,roll=.025,tilt=.012,slide=.001,sp=.01);op=torch.optim.Adam([dict(params=[P[k]],lr=lr[k],base=lr[k]) for k in P])
  wt=torch.ones(T) if keep is None else t32(keep);mm=lambda x:x.pow(2)
  def fk(P):
    K=P['dp'].shape[0];R=g0r@aa(P['dr']);Rw=torch.einsum('tij,ktjl->ktil',C[:,:3,:3],R);pw=torch.einsum('tij,ktj->kti',C[:,:3,:3],g0p+P['dp'])+C[:,:3,3];o=dict(R=Rw,p=pw,Rc=R,arms=[])
    for h,a in enumerate(A):
      if h==1:Rh=Rw@GRIP[:3,:3].T;ph=pw-torch.einsum('ktij,j->kti',Rh,GRIP[:3,3])
      else:
        # 左手：手的 z 沿劍柄（可小幅斜握），y 朝 roll；掌心落在柄上
        z=torch.zeros(*P['roll'].shape,3);z=torch.stack([P['tilt'][...,0],P['tilt'][...,1],torch.zeros_like(P['roll'])],-1);r=P['roll'];y=torch.stack([r.cos(),r.sin(),torch.zeros_like(r)],-1);zv=nz(torch.tensor([0,0,1.])+z);y=nz(y-(y*zv).sum(-1,keepdim=True)*zv);x=torch.cross(y,zv,dim=-1);L=torch.stack([x,y,zv],-1);Rh=Rw@L;c=torch.stack([torch.zeros_like(r),torch.zeros_like(r),P['slide']],-1);palm=pw+torch.einsum('ktij,ktj->kti',Rw,c);ph=palm-torch.einsum('ktij,j->kti',Rh,torch.tensor(PALM))
      Sr=torch.einsum('tij,tjm,ktml->ktil',C[:,:3,:3],a['Rs'],aa(P['cl'][:,:,h]));sp=(C[:,:3,3]+C[:,:3,:3]@a['off'][0]).expand(K,-1,-1);ap=sp+Sr@a['off'][1];l1,l2=a['l1'],a['l2'];v=ph-ap;d=(v.pow(2).sum(-1)+1e-9).sqrt();n=v/d[...,None];dd=d.clamp(.3*(l1+l2),.992*(l1+l2));far=(d-dd).abs();ph2=ap+n*dd[...,None]
      e0=torch.einsum('tij,tj->ti',C[:,:3,:3],a['ed']);e=nz(e0-(e0*n).sum(-1,keepdim=True)*n,1e-6);sw=P['sw'][...,h,None];e=e*sw.cos()+torch.cross(n,e,dim=-1)*sw.sin();cs=((l1**2+dd**2-l2**2)/(2*l1*dd)).clamp(-.9999,.9999);E=ap+n*(l1*cs)[...,None]+e*(l1*(1-cs**2).sqrt())[...,None]
      u=nz(E-ap);f=nz(ph2-E);nn=nz(torch.cross(u,f,dim=-1));b=torch.cross(nn,u,dim=-1);th=THETA[sex][h]*D2;U=torch.stack([math.cos(th)*nn-math.sin(th)*b,u,math.sin(th)*nn+math.cos(th)*b],-1);b2=torch.cross(nn,f,dim=-1);F0=torch.stack([math.cos(th)*nn-math.sin(th)*b2,f,math.sin(th)*nn+math.cos(th)*b2],-1)
      H0=F0.transpose(-1,-2)@Rh;cen=CEN[h]*D2;tw=twist(H0);tw=torch.remainder(tw-cen+math.pi,2*math.pi)-math.pi+cen;F=F0@ry(P['sp'][...,h].clamp(0,1)*tw);H=F.transpose(-1,-2)@Rh
      o['arms'].append(dict(Sr=Sr,sp=sp,ap=ap,U=U,E=E,F=F,Rh=Rh,ph=ph2,H=H,far=far,n=n,e=e,bend=torch.acos((u*f).sum(-1).clamp(-.9999,.9999)),L=l1+l2,tw=tw))
    return o
  ang=lambda x:x/D2
  def cost(P,o,soft,full=False):
    K=P['dp'].shape[0];c={};nx=(lambda x:torch.cat([x,x[:,1:2]],1)) if loop else (lambda x:x);z=torch.zeros(K)
    c['track']=((mm(P['dp']).sum(-1)*300*pos+mm(P['dr']).sum(-1)*4*rot)*wt).sum(1)
    c['self']=(mm(P['cl']).sum((-1,-2))*3).sum(1)+(mm(P['tilt']).sum(-1)*1.5).sum(1)+(torch.relu(P['tilt'].norm(dim=-1)-.5)*20).sum(1)+(mm(P['slide']-HOLD)*400+torch.relu(gap[0]-P['slide'])*300+torch.relu(P['slide']-gap[1])*300).sum(1)+(mm(P['sw'])*.03).sum((1,2))+(mm(P['sp']-.3)*.5+torch.relu(-P['sp'])*20+torch.relu(P['sp']-1)*20).sum((1,2))
    def sm(x,k1,k2):x=nx(x);d=x[:,1:]-x[:,:-1];dd=d[:,1:]-d[:,:-1];return mm(d).flatten(1).sum(1)*k1+mm(dd).flatten(1).sum(1)*k2
    c['smooth']=sm(P['dp'],300,4000)+sm(P['dr'],6,60)+sm(P['sw'],3,40)+sm(P['cl'],10,60)+sm(P['roll'],2,25)+sm(P['tilt'],3,25)+sm(P['slide'],100,100)+sm(P['sp'],4,40)
    Rr=nx(o['Rc']);st=ang(angle(Rr[:,1:],Rr[:,:-1]));c['spin']=torch.relu(st-31).pow(2).sum(1)*.3;val={'劍轉':st}
    w=z.clone();na=z.clone();pen=z.clone();gun=z.clone();fast=z.clone();far=z.clone();V=[]
    for h,(a,x) in enumerate(zip(A,o['arms'])):
      sg=SIDE[h];H=x['H'];th=H[...,:,2];d=torch.asin(th[...,1].clamp(-.999,.999));t=nz(torch.stack([th[...,0],torch.zeros_like(d),th[...,2]],-1));ne=torch.stack([torch.zeros_like(d),d.cos(),torch.zeros_like(d)],-1)-t*d.sin()[...,None];pa=-sg*torch.cross(th,ne,dim=-1);y=H[...,:,1];pf=torch.atan2((y*pa).sum(-1),(y*ne).sum(-1));wv=torch.maximum(ang(d).abs(),ang(pf).abs());w=w+(torch.relu(ang(d).abs()-wr).pow(2)+torch.relu(ang(pf).abs()-wr).pow(2)).sum(1)*.25;val[f'腕{h}']=wv;far=far+(x['far']*1000).pow(2).sum(1)*.3
      Rl=nx(x['Rh'].transpose(-1,-2)@C[:,:3,:3]);sh=ang(angle(Rl[:,1:],Rl[:,:-1]));fast=fast+torch.relu(sh-31).pow(2).sum(1)*.3;val[f'手轉{h}']=sh
      la=x['Sr'].transpose(-1,-2)@x['U'];r=a['rng'];a1=ang(angle(la,a['rest'][1]));a2=ang(twist(a['rest'][1].T@la))*sg;lf=x['U'].transpose(-1,-2)@x['F'];a3=ang(twist(a['rest'][2].T@lf)+twist(a['rest'][3].T@H))*sg;a3=torch.remainder(a3+180,360)-180
      lim=lambda v,k:torch.relu((r[k]['low'] if r[k]['low'] is not None else -999)+2-v)+torch.relu(v+2-(r[k]['high'] if r[k]['high'] is not None else 999))
      na=na+(lim(a1,'肩轉').pow(2)+lim(a2,'上臂扭').pow(2)*(a1<150)+lim(a3,'前腕扭').pow(2)).sum(1)*.06;val[f'擰{h}']=torch.stack([a1,a2,a3],-1)
      fl=torch.tensor([sg,1.,1.]);iv=lambda v:torch.einsum('tji,ktj->kti',C[:,:3,:3],v)*fl;hp=iv(x['ph']-x['ap'])/x['L'];ev=iv(x['e']);ds=torch.cdist(hp.reshape(-1,3),a['lst'][:,:3]);le=ang(torch.acos((ev.reshape(-1,3)@a['lst'][:,3:6].T).clamp(-.9999,.9999)));big=torch.where(ds<.155,le,torch.full_like(le,999.)).amin(-1).view(K,T);big=torch.where((big>900)|(ang(x['bend'])<25),torch.zeros_like(big),big);na=na+torch.relu(big-nat['elbow']+2.5).pow(2).sum(1)*.06;val[f'肘向{h}']=big
      et=nx(iv(x['E']-x['ap'])/x['L']);es=(et[:,1:]-et[:,:-1]).norm(dim=-1);fast=fast+(torch.relu(es-.225)*100).pow(2).sum(1)*.3;val[f'肘速{h}']=es
      M=[(C[:,:3,:3].expand(K,-1,-1,-1),C[:,:3,3].expand(K,-1,-1)),(x['Sr'],x['sp']),(x['U'],x['ap']),(x['F'],x['E']),(x['Rh'],x['ph'])];X=0
      for g,(R,p) in enumerate(M):q=a['acc'][g];X=X+torch.einsum('ktij,vj->ktvi',R,q[:,:3])+p[:,:,None]*q[:,3][None,None,:,None]
      Y=0
      for g,(R,p) in enumerate(M):q=a['cs']['g'][g];Y=Y+torch.einsum('ktij,vj->ktvi',R,q[:,:3])+p[:,:,None]*q[:,3][None,None,:,None]
      sg2=a['cs']['seg'][None,None,:,None];P0=torch.where(sg2,x['E'][:,:,None],x['ap'][:,:,None]);P1=torch.where(sg2,x['ph'][:,:,None],x['E'][:,:,None]);n0=P1-P0;u=((Y-P0)*n0).sum(-1,keepdim=True)/(n0*n0).sum(-1,keepdim=True);cr=((Y-P0-n0*u.clamp(0,1)).pow(2).sum(-1)+1e-9).sqrt()@a['cs']['M']
      lo4=t32([r[q]['low'] for q in('袖口','肘上','肘下','前臂')]);na=na+(torch.relu(lo4+.006-cr)*100).pow(2).sum((-1,-2))*1.2;val[f'截面{h}']=(lo4-cr).amax(-1)*100
      V.append(X);s=look(S,lo,X.transpose(0,1).reshape(T,-1,3)).view(T,K,-1).transpose(0,1);dp=torch.relu(soft-s)*1000;pen=pen+dp.pow(2).mean(-1).sum(1)*4+dp.amax(-1).pow(2).sum(1)*.12;val[f'臂穿{h}']=-s.amin(-1)*1000
      loc=torch.einsum('ktji,ktvj->ktvi',o['R'],X-o['p'][:,:,None]);md=inbox(loc[:,:,a['kind']>0],BOX[1:]+[(.03,.03,-.29,.02)]);hold=0 if h else HOLD;ok=((loc[:,:,a['kind']>0,2]-hold).abs()>.11);md=torch.where(ok,md,torch.full_like(md,-1.));q=torch.relu(md+soft)*1000;gun=gun+q.pow(2).mean(-1).sum(1)*3+q.amax(-1).pow(2).sum(1)*.12;val[f'劍臂{h}']=md.amax(-1)*1000
    X=torch.einsum('ktij,vj->ktvi',o['R'],gs)+o['p'][:,:,None];s=look(S,lo,X.transpose(0,1).reshape(T,-1,3)).view(T,K,-1).transpose(0,1);q=torch.relu(soft+.002-s)*1000;gun=gun+q.pow(2).mean(-1).sum(1)*4+q.amax(-1).pow(2).sum(1)*.12;val['劍身體']=-s.amin(-1)*1000
    for nm,pt,k in(('劍身體2',bodyv,1),('劍髮',hair,.5)):
      md=inbox(torch.einsum('ktji,ktvj->ktvi',o['R'],pt[None]-o['p'][:,:,None]));q=torch.relu(md+soft)*1000;gun=gun+k*(q.pow(2).mean(-1).sum(1)*3+q.amax(-1).pow(2).sum(1)*.12);val[nm]=md.amax(-1)*1000
    # 兩臂互穿：左右前臂當膠囊
    a,b=o['arms'];ts=torch.linspace(0,1,7)[:,None];pt=lambda x:torch.cat([x['ap'][:,:,None]*(1-ts)+x['E'][:,:,None]*ts,x['E'][:,:,None]*(1-ts)+x['ph'][:,:,None]*ts],2);ds=torch.cdist(pt(a),pt(b));tq=torch.relu(.062-ds[:,:,:12,:12])*1000;c['cross']=tq.amax((-1,-2)).pow(2).sum(1)*.05;val['臂距']=ds[:,:,:12,:12].amin((-1,-2))
    if free is not None:c['free']=free(P,o)
    c.update(wrist=w,nat=na,pen=pen,gun=gun,fast=fast,far=far)
    if loop:c['loop']=sum(((v[:,0]-v[:,-1])**2).reshape(K,-1).sum(1)*500 for v in P.values())
    return c,val
  for i in range(iters):
    if i==iters//3 and K>3:
      k=tot.detach().argsort()[:3];
      for n in P:P[n]=P[n].detach()[k].clone().requires_grad_(True)
      K=3;op=torch.optim.Adam([dict(params=[P[k]],lr=lr[k],base=lr[k]) for k in P])
    f=min(1,(i+1)/40)*(.5+.5*math.cos(math.pi*i/iters))+.03
    for g in op.param_groups:g['lr']=g['base']*f
    soft=SOFT if i>iters*.3 else SOFT+.003;o=fk(P);c,val=cost(P,o,soft);rp=min(1,.04+i/(iters*.4));tot=sum(v*(rp if q in HARD else 1) for q,v in c.items());op.zero_grad();tot.sum().backward()
    for v in P.values():v.grad=torch.nan_to_num(v.grad)
    torch.nn.utils.clip_grad_norm_(list(P.values()),500);op.step()
    if log and i%200==199:print('   ',i+1,[round(x,0) for x in tot.tolist()],{k:round(v[tot.argmin()].item(),1) for k,v in c.items()},f'{time.time()-t0:.0f}s',flush=True)
  with torch.no_grad():
    o=fk(P);c,val=cost(P,o,.004);tot=sum(c.values());k=int(tot.argmin());W2=Wn.copy();R2=lambda R,p:np.concatenate([np.concatenate([R[k].numpy(),p[k].numpy()[...,None]],-1),np.tile([[[0,0,0,1.]]],(T,1,1))],1)
    for h,s in enumerate(('Left','Right')):
      x=o['arms'][h];I=A[h]['I'];hand=Wn[:,I[3]].copy()
      for j,(R,p) in enumerate(((x['Sr'],x['sp']),(x['U'],x['ap']),(x['F'],x['E']),(x['Rh'],x['ph']))):W2[:,I[j]]=R2(R,p)
      for b,n in enumerate(B.names):
        if n.startswith(s+'Hand') and b!=I[3]:W2[:,b]=W2[:,I[3]]@(np.linalg.inv(hand[0])@Wn[0,b])
    G2=R2(o['R'],o['p']);W2[:,:,:3,3]+=O[:,None];G2[:,:3,3]+=O
    info={n:(float(v[k].max()) if '擰' not in n and n!='臂距' else (float(v[k].min()) if n=='臂距' else None)) for n,v in val.items()};info={a:round(b,2) for a,b in info.items() if b is not None};info['成本']={a:round(float(b[k]),1) for a,b in c.items()};info['移動']=[round(float(P['dp'][k].norm(dim=-1).max())*100,1),round(float(P['dr'][k].norm(dim=-1).max())/D2,0)]
  return W2,G2,info
def dump(path,items):
  T=lambda M:[[round(float(v),5) for v in m.T.reshape(-1)] for m in M]
  json.dump([dict(name=n,sex=s,**x,frames=[dict(W=T(w),G=T(g[None])[0],t=i) for i,(w,g) in enumerate(zip(W,G))]) for n,s,W,G,x in items],open(path,'w'))
