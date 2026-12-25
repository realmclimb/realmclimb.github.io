# one.py 組(shm…) 動作,動作… [--iters=400]：單手武器（劍盾、弓、法杖）整段重解。身體不動，兩臂各自微調手位、手肘、肩帶；硬門檻同 solve
# 握武器的手：武器跟著手走。兩手有關聯的列（法杖雙手握、弓搭箭）用懲罰保持相對位置。輸出 tmp/p10/fix/<組>_<動作>.npz（列資料）
import sys,os,json,gzip,math,time,hashlib;sys.argv0=sys.argv[:];sys.path.insert(0,'C:/realmclimb/pose3_repo/map/dev/weapons/pose/lab')
import base;from base import *;from rows import Set,T4,q2m,m2q,unit as un
N1=json.load(open('C:/realmclimb/tmp/p10/nat1.json',encoding='utf8'));SK={'sh':'k','bo':'k','st':'STA'}
OP=lambda k,d:next((a.split('=')[1] for a in sys.argv if a.startswith(f'--{k}=')),d)
def capsule(X,A,B):v=B-A;s=(((X-A)*v).sum(-1,keepdim=True)/(v*v).sum(-1,keepdim=True)).clamp(0,1);return ((X-A-v*s).pow(2).sum(-1)+1e-9).sqrt()
HIT={'MH_A1':.5,'MH_A2':.48,'MH_A3':.47,'MH_HV':.36,'MH_THRUST':.48,'MH_JUDGE':.45,'MH_REAP':.39,'MH_SPIN':.43,'MH_KICK':.4,'MH_TURN':.36,'MH_JUMP':.52,'1H_Melee_Attack_Slice_Diagonal':.4,'1H_Melee_Attack_Slice_Horizontal':.4,'1H_Melee_Attack_Chop':.45,'1H_Melee_Attack_Stab':.45,'Spellcast_Shoot':.4,'Throw':.4,'Unarmed_Melee_Attack_Kick':.4}
def gunpts(name):   # 武器表面點（武器座標）
  t=name[:2];d=json.load(gzip.open(f'C:/realmclimb/tmp/p10/skin/{SK[t]}/{name}.json.gz'));o={}
  L=d['meshes']+([m for k in('ST2','ST3') for m in json.load(gzip.open(f'C:/realmclimb/tmp/p10/skin/{k}/{name}.json.gz'))['meshes']] if t=='st' else [])
  for m in L:
    p=m.get('parent') or ''
    if not p.startswith('trial-') or m['name']=='shieldStrap':continue
    A=np.array(m['local'],float).reshape(4,4).T;v=np.array(m['pos'],float).reshape(-1,3);o.setdefault(p[6:],[]).append(v@A[:3,:3].T+A[:3,3])
  R=np.random.default_rng(1);return {k:t32(v[R.permutation(len(v))[:420]]) for k,v in((k,np.concatenate(v)) for k,v in o.items())}
_g={}
def solve1(S,key,iters=400,K=2,soft0=.005,wr=19.,log=True,seed=0):
  t0=time.time();torch.manual_seed(seed);name=S.name;sex=name[2];typ=name[:2];b=S.body(key)
  if b is None:return None
  Wn,gn,q0,ue,_=b;T=len(Wn);B=getbody(sex);assert B.names==S.names,'骨名';ix=B.ix;nat=N1[('bo' if typ=='bo' else '')+sex];gp=_g.setdefault(name,None) or gunpts(name);_g[name]=gp
  loop=bool(re.search('Idle$|WALK|RUN$|Walking|Strafe|Block$',key));O=Wn[:,ix['Hips'],:3,3].copy();Wn=Wn.copy();Wn[:,:,:3,3]-=O[:,None];gn=gn.copy();gn[:,:,:3,3]-=O[:,None]
  W=t32(Wn);C=W[:,ix['Spine2']];CR=C[:,:3,:3];Cp=C[:,:3,3];Ci=CR.transpose(1,2)
  tors=[i for i,n in enumerate(B.names) if not n.startswith(('LeftHand','RightHand','LeftArm','RightArm','LeftForeArm','RightForeArm','LeftShoulder','RightShoulder'))];h=hashlib.md5(Wn[:,tors].round(4).tobytes()+Wn[:,[ix['LeftShoulder'],ix['RightShoulder']]].round(2).tobytes()+sex.encode()).hexdigest();cf=f'C:/realmclimb/tmp/p10/sdf/{h}.pt'
  if os.path.exists(cf):Sd,lo=torch.load(cf);Sd=Sd.float()
  else:rv=np.unique(B.rest);re_=np.searchsorted(rv,B.rest);Sd,lo=sdfs(B.skin(Wn,rv),re_)
  ts=time.time()-t0;hp=np.concatenate(B.head);hp=hp[::max(1,len(hp)//700)]
  # 每隻手拿什麼、從哪一列起
  hold=S.t['hold'][key];carry={0:[],1:[]}
  for g,h_ in enumerate(hold):
    if h_:carry[0 if h_[1]=='L' else 1].append((g,h_[0]))
  sh_=S.t.get('show');nock=S.t.get('nock',{}).get(key,[]);both=S.t.get('both',{}).get(key,[]);inr=lambda L:t32([any(a<=r<=b for a,b in L) for r in range(T)])
  A=[]
  for h,s in enumerate(('Left','Right')):
    I=[ix[s+k] for k in KEYS];off=[(torch.linalg.inv(W[0,a])@W[0,b])[:3,3] for a,b in((ix['Spine2'],I[0]),(I[0],I[1]),(I[1],I[2]),(I[2],I[3]))];Rs=Ci@W[:,I[0],:3,:3];rest=[q2m_(nat['rest'][s+k]) for k in KEYS]
    vi=np.concatenate([B.limb[3*h+k] for k in range(3)]);sel=np.sort(np.random.default_rng(0).permutation(len(vi))[:750]);vi=vi[sel];fing=[i for i,n in enumerate(B.names) if n.startswith(s+'Hand')];grp={ix['Spine2']:0,I[0]:1,I[1]:2,I[2]:3};vv=t32(np.c_[B.v[vi],np.ones(len(vi))]);acc=torch.zeros(5,len(vi),4)
    for k in range(4):
      bs=B.bi[B.si[vi,k]];ws=t32(B.w[vi,k]);q=torch.einsum('vij,vj->vi',t32(B.iv[B.si[vi,k]]),vv)
      for bb in np.unique(bs):
        m=torch.tensor(bs==bb);g=grp.get(bb,4 if bb in fing else 0);X=q[m]
        if bb not in grp:X=X@t32(np.linalg.inv(Wn[0,I[3] if g==4 else ix['Spine2']])@Wn[0,bb]).T
        acc[g][m]+=ws[m][:,None]*X
    a=W[:,I[1],:3,3];e=W[:,I[2],:3,3];hh=W[:,I[3],:3,3];n=nz(hh-a);ed=(e-a)-((e-a)*n).sum(-1,keepdim=True)*n;ed=torch.einsum('tij,tj->ti',Ci,ed);ln=ed.norm(dim=-1)
    for i in range(1,T):
      if ln[i]<.02:ed[i]=ed[i-1]
    gear=[];Hi=np.linalg.inv(Wn[:,I[3]])
    for g,r0 in carry[h]:gear.append(dict(k=S.t['gear'][g],rel=t32(Hi@gn[:,g]),on=(torch.arange(T)>=r0).float(),pts=gp[S.t['gear'][g]],g=g))
    A.append(dict(I=I,off=off,Rs=Rs,rest=rest,acc=acc,ed=nz(ed),rng=nat['range'],lst=t32([x for x in nat['list'] if x[6]>=15]),l1=off[2].norm(),l2=off[3].norm(),cs=skinset(nat['skin'][s]),R0=Ci@W[:,I[3],:3,:3],p0=torch.einsum('tij,tj->ti',Ci,hh-Cp),gear=gear,held=torch.stack([x['on'] for x in gear]).amax(0) if gear else torch.zeros(T)))
  if typ=='st':A[0]['held']=torch.maximum(A[0]['held'],inr(both))
  P=dict(dp=torch.zeros(K,T,2,3),dr=torch.zeros(K,T,2,3),sw=torch.zeros(K,T,2),cl=torch.zeros(K,T,2,3),sp=torch.full((K,T,2),.35))
  for k,(a,b_) in enumerate([(0,0),(.5,.5),(-.5,-.5),(.5,-.5)][:K]):P['sw'][k,:,0]=a;P['sw'][k,:,1]=b_
  for v in P.values():v.requires_grad_(True)
  lr=dict(dp=.004,dr=.02,sw=.025,cl=.006,sp=.01);op=torch.optim.Adam([dict(params=[P[k]],lr=lr[k],base=lr[k]) for k in P]);mm=lambda x:x.pow(2);r=np.arange(T)/max(1,T-1);wt=torch.ones(T)
  if key[3:] in HIT:wt=t32(1+5*np.exp(-((r-HIT[key[3:]])*(T-1)/2.5)**2))
  wt=wt[None];HW=Wn[:,ix['Head']];hair=t32(np.einsum('tij,vj->tvi',HW[:,:3,:3],hp)+HW[:,None,:3,3])
  def fk(P):
    K=P['dp'].shape[0];o=[]
    for h,a in enumerate(A):
      Rh=torch.einsum('tij,tjm,ktml->ktil',CR,a['R0'],aa(P['dr'][:,:,h]));ph=torch.einsum('tij,ktj->kti',CR,a['p0']+P['dp'][:,:,h])+Cp
      Sr=torch.einsum('tij,tjm,ktml->ktil',CR,a['Rs'],aa(P['cl'][:,:,h]));sp=(Cp+CR@a['off'][0]).expand(K,-1,-1);ap=sp+Sr@a['off'][1];l1,l2=a['l1'],a['l2'];v=ph-ap;d=(v.pow(2).sum(-1)+1e-9).sqrt();n=v/d[...,None];dd=d.clamp(.3*(l1+l2),.995*(l1+l2));far=(d-dd).abs();ph2=ap+n*dd[...,None]
      e0=torch.einsum('tij,tj->ti',CR,a['ed']);e=nz(e0-(e0*n).sum(-1,keepdim=True)*n,1e-6);sw=P['sw'][...,h,None];e=e*sw.cos()+torch.cross(n,e,dim=-1)*sw.sin();cs=((l1**2+dd**2-l2**2)/(2*l1*dd)).clamp(-.9999,.9999);E=ap+n*(l1*cs)[...,None]+e*(l1*(1-cs**2).sqrt())[...,None]
      u=nz(E-ap);f=nz(ph2-E);nn=nz(torch.cross(u,f,dim=-1));b=torch.cross(nn,u,dim=-1);th=THETA[sex][h]*D2;U=torch.stack([math.cos(th)*nn-math.sin(th)*b,u,math.sin(th)*nn+math.cos(th)*b],-1);b2=torch.cross(nn,f,dim=-1);F0=torch.stack([math.cos(th)*nn-math.sin(th)*b2,f,math.sin(th)*nn+math.cos(th)*b2],-1)
      H0=F0.transpose(-1,-2)@Rh;cen=CEN[h]*D2;tw=twist(H0);tw=torch.remainder(tw-cen+math.pi,2*math.pi)-math.pi+cen;F=F0@ry(P['sp'][...,h].clamp(0,1)*tw);H=F.transpose(-1,-2)@Rh;o.append(dict(Sr=Sr,sp=sp,ap=ap,U=U,E=E,F=F,Rh=Rh,ph=ph2,H=H,far=far,n=n,e=e,bend=torch.acos((u*f).sum(-1).clamp(-.9999,.9999)),L=l1+l2))
    return o
  ang=lambda x:x/D2
  def pen_(s,soft):d=torch.relu(soft-s)*1000;return d.pow(2).mean(-1)*4+d.amax(-1).pow(2)*.12
  def cost(P,o,soft):
    K=P['dp'].shape[0];c={};nx=(lambda x:torch.cat([x,x[:,1:2]],1)) if loop else (lambda x:x);val={};z=torch.zeros(K)
    hw=torch.stack([.25+.75*a['held'] for a in A],-1)     # 空手可以動多一點
    c['track']=(((mm(P['dp']).sum(-1)*250+mm(P['dr']).sum(-1)*5)*hw).sum(-1)*wt).sum(1);c['self']=(mm(P['cl']).sum((-1,-2))*3).sum(1)+(mm(P['sw'])*.03).sum((1,2))+(mm(P['sp']-.3)*.5+torch.relu(-P['sp'])*20+torch.relu(P['sp']-1)*20).sum((1,2))
    def sm(x,k1,k2):x=nx(x);d=x[:,1:]-x[:,:-1];dd=d[:,1:]-d[:,:-1];return mm(d).flatten(1).sum(1)*k1+mm(dd).flatten(1).sum(1)*k2
    c['smooth']=sm(P['dp'],250,3000)+sm(P['dr'],6,50)+sm(P['sw'],3,40)+sm(P['cl'],10,60)+sm(P['sp'],4,40);w=z.clone();na=z.clone();pen=z.clone();gun=z.clone();fast=z.clone();far=z.clone()
    for h,(a,x) in enumerate(zip(A,o)):
      sg=SIDE[h];H=x['H'];cw=H[...,1,1].clamp(-.99999,.99999);wa=ang(torch.acos(cw));lim_=wr*a['held']+34*(1-a['held']);w=w+torch.relu(wa-lim_).pow(2).sum(1)*.3;val[f'腕{h}']=wa*a['held'];far=far+(x['far']*1000).pow(2).sum(1)*.1
      Rl=nx(x['Rh'].transpose(-1,-2)@CR);sh=ang(angle(Rl[:,1:],Rl[:,:-1]));R0=nx(a['R0'][None]).transpose(-1,-2);s0=ang(angle(R0[:,1:],R0[:,:-1]));fast=fast+torch.relu(sh-torch.maximum(s0+1,torch.tensor(31.))).pow(2).sum(1)*.3
      la=x['Sr'].transpose(-1,-2)@x['U'];r=a['rng'];a1=ang(angle(la,a['rest'][1]));a2=ang(twist(a['rest'][1].T@la))*sg;lf=x['U'].transpose(-1,-2)@x['F'];a3=ang(twist(a['rest'][2].T@lf)+twist(a['rest'][3].T@H))*sg;a3=torch.remainder(a3+180,360)-180
      lim=lambda v,k:torch.relu((r[k]['low'] if r[k]['low'] is not None else -999)+2-v)+torch.relu(v+2-(r[k]['high'] if r[k]['high'] is not None else 999));na=na+(lim(a1,'肩轉').pow(2)+lim(a2,'上臂扭').pow(2)+lim(a3,'前腕扭').pow(2)).clamp(max=6400).sum(1)*.15
      val[f'擰超{h}']=torch.maximum(torch.maximum(lim(a1,'肩轉'),lim(a2,'上臂扭')),lim(a3,'前腕扭'))-2
      fl=torch.tensor([sg,1.,1.]);iv=lambda v:torch.einsum('tji,ktj->kti',CR,v)*fl;hp_=iv(x['ph']-x['ap'])/x['L'];ev=iv(x['e']);ds=torch.cdist(hp_.reshape(-1,3),a['lst'][:,:3]);le=ang(torch.acos((ev.reshape(-1,3)@a['lst'][:,3:6].T).clamp(-.9999,.9999)));big=torch.where(ds<.155,le,torch.full_like(le,999.)).amin(-1).view(K,T);big=torch.where((big>900)|(ang(x['bend'])<25),torch.zeros_like(big),big);na=na+torch.relu(big-nat["elbow"]+2.5).pow(2).sum(1)*.12;val[f'肘向超{h}']=big-nat['elbow']
      et=nx(iv(x['E']-x['ap'])/x['L']);es=(et[:,1:]-et[:,:-1]).norm(dim=-1);fast=fast+(torch.relu(es-.21)*100).pow(2).sum(1)*.3
      M=[(CR.expand(K,-1,-1,-1),Cp.expand(K,-1,-1)),(x['Sr'],x['sp']),(x['U'],x['ap']),(x['F'],x['E']),(x['Rh'],x['ph'])];X=0;Y=0
      for g,(R,p) in enumerate(M):
        q=a['acc'][g];X=X+torch.einsum('ktij,vj->ktvi',R,q[:,:3])+p[:,:,None]*q[:,3][None,None,:,None];q=a['cs']['g'][g];Y=Y+torch.einsum('ktij,vj->ktvi',R,q[:,:3])+p[:,:,None]*q[:,3][None,None,:,None]
      sg2=a['cs']['seg'][None,None,:,None];P0=torch.where(sg2,x['E'][:,:,None],x['ap'][:,:,None]);P1=torch.where(sg2,x['ph'][:,:,None],x['E'][:,:,None]);n0=P1-P0;u=((Y-P0)*n0).sum(-1,keepdim=True)/(n0*n0).sum(-1,keepdim=True);cr=((Y-P0-n0*u.clamp(0,1)).pow(2).sum(-1)+1e-9).sqrt()@a['cs']['M'];lo4=t32([r[q]['low'] for q in('袖口','肘上','肘下','前臂')]);na=na+(torch.relu(lo4+.006-cr)*100).pow(2).sum((-1,-2))*4;val[f"截面{h}"]=(lo4-cr).amax(-1)*100
      s=look(Sd,lo,X.transpose(0,1).reshape(T,-1,3)).view(T,K,-1).transpose(0,1);pen=pen+pen_(s,soft).sum(1);val[f'臂穿{h}']=-s.amin(-1)*1000
      y=o[1-h]
      for g in a['gear']:
        GR=x['Rh']@g['rel'][:,:3,:3];Gp=x['ph']+torch.einsum('ktij,tj->kti',x['Rh'],g['rel'][:,:3,3]);X=torch.einsum('ktij,vj->ktvi',GR,g['pts'])+Gp[:,:,None];s=look(Sd,lo,X.transpose(0,1).reshape(T,-1,3)).view(T,K,-1).transpose(0,1);hx=(X-torch.einsum('ij,j->i',torch.eye(3),torch.zeros(3)));gun=gun+(pen_(s,soft)*g['on']).sum(1);val[f'武穿{h}{g["k"]}']=-s.amin(-1)*1000*g['on']
        Hc=t32(HW[:,:3,:3]@np.array([0,.17,.0])+HW[:,:3,3]);d=(X-Hc[None,:,None]).norm(dim=-1);gun=gun+(pen_(d-float(os.environ.get('HAIR','.2')),0)*g['on']).sum(1)*.5
        if not(typ=='st') and g['k']!='arrow':
          rb=.045 if g['k']!='shield' else .05;d=torch.minimum(capsule(X,y['ap'][:,:,None],y['E'][:,:,None]),capsule(X,y['E'][:,:,None],y['ph'][:,:,None]))-rb
          if typ=='bo' and nock:d=d+inr(nock)[None,:,None]*1.
          gun=gun+(pen_(d,.002)*g['on']).sum(1)*.5
    a,b=o;ts_=torch.linspace(0,1,7)[:,None];pt=lambda x:torch.cat([x['ap'][:,:,None]*(1-ts_)+x['E'][:,:,None]*ts_,x['E'][:,:,None]*(1-ts_)+x['ph'][:,:,None]*ts_],2);ds=torch.cdist(pt(a),pt(b));c['cross']=(torch.relu(.06-ds[:,:,:12,:12])*1000).amax((-1,-2)).pow(2).sum(1)*.05
    # 兩手關聯：保持原本的相對位置。法杖左手可沿杖滑、繞杖轉；弓搭箭時右手跟著弓
    if (typ=='st' and both) or (typ=='bo' and nock):
      ci=0 if typ=='bo' else 1;m,sl=o[ci],o[1-ci];g=[g for g in A[ci]['gear'] if g['k'] in('staff','bow')][0];GR=m['Rh']@g['rel'][:,:3,:3];Gp=m['ph']+torch.einsum('ktij,tj->kti',m['Rh'],g['rel'][:,:3,3]);G0=torch.einsum('tij,tjk->tik',A[ci]['R0'],g['rel'][:,:3,:3]);g0=A[ci]['p0']+torch.einsum('tij,tj->ti',A[ci]['R0'],g['rel'][:,:3,3]);pl=torch.tensor(PALM)*torch.tensor([1. if ci else -1.,1,1]);L0=G0.transpose(1,2)@A[1-ci]['R0'];l0=torch.einsum('tji,tj->ti',G0,A[1-ci]['p0']+torch.einsum('tij,j->ti',A[1-ci]['R0'],pl)-g0);L1=GR.transpose(-1,-2)@sl['Rh'];l1_=torch.einsum('ktji,ktj->kti',GR,sl['ph']+torch.einsum('ktij,j->kti',sl['Rh'],pl)-Gp);on=inr(both if typ=='st' else nock)[None]
      if typ=='st':
        # 左掌真的握在杖上：離杖軸 0、在右手前方 10 公分到杖頭 18.5 公分之間（與 weapon_hold.mjs twoHands 相同）、虎口順著杖
        pr=torch.tensor([-.046,.084,-.017]);zR=torch.einsum('ktji,ktj->kti',GR,m['ph']+torch.einsum('ktij,j->kti',m['Rh'],pr)-Gp)[...,2];lo_=zR+.1;hi_=torch.maximum(lo_,torch.tensor(.185));z_=l1_[...,2]
        c['pair']=(((l1_[...,:2]*1000).pow(2).sum(-1)*.05+((torch.relu(lo_+.002-z_)+torch.relu(z_-hi_))*1000).pow(2)*.05+torch.relu(ang(torch.acos(L1[...,2,2].clamp(-.9999,.9999)))-4).pow(2)*.05)*on).sum(1);val['左掌離杖']=l1_[...,:2].norm(dim=-1)*1000*on
      else:c['pair']=(((l1_-l0)*1000).pow(2).sum(-1)*on).sum(1)*.1+(ang(angle(L1,L0[None].expand_as(L1))).pow(2)*on).sum(1)*.02
    c.update(wrist=w,nat=na,pen=pen,gun=gun,fast=fast,far=far)
    if loop:c['loop']=sum(((v[:,0]-v[:,-1])**2).reshape(K,-1).sum(1)*500 for v in P.values())
    return c,val
  HD=HARD|{'pair'}
  with torch.no_grad():z0={k:v[:1]*0+(.35 if k=='sp' else 0) for k,v in P.items()};c0,v0=cost(z0,fk(z0),.004)
  for i in range(iters):
    f=min(1,(i+1)/40)*(.5+.5*math.cos(math.pi*i/iters))+.03
    for g in op.param_groups:g['lr']=g['base']*f
    o=fk(P);c,val=cost(P,o,soft0+(.003 if i<iters*.3 else 0));rp=min(1,.04+i/(iters*.4));tot=sum(v*(rp if q in HD else 1) for q,v in c.items());op.zero_grad();tot.sum().backward()
    for v in P.values():v.grad=torch.nan_to_num(v.grad)
    torch.nn.utils.clip_grad_norm_(list(P.values()),500);op.step()
  with torch.no_grad():
    o=fk(P);c,val=cost(P,o,.004);tot=sum(c.values());k=int(tot.argmin());q=q0.copy();N=lambda x:x.numpy().astype(float);Cn=N(CR)
    for h,a in enumerate(A):
      x=o[h];ch=[Cn,N(x['Sr'][k]),N(x['U'][k]),N(x['F'][k]),N(x['Rh'][k])]
      for j in range(4):
        v=m2q(ch[j].transpose(0,2,1)@ch[j+1]);old=q0[:,16*h+4*j:16*h+4*j+4]
        v*=np.sign((v*old).sum(1,keepdims=True)+1e-12);q[:,16*h+4*j:16*h+4*j+4]=v
    if loop:q[-1]=q[0]
    mx=lambda v,k:{n:round(float(x[k].max()),1) for n,x in v.items()};info=dict(前=mx(v0,0),後=mx(val,k),成本=[round(float(sum(c0.values())),0),round(float(tot[k]),0)],細={a:round(float(b[k]),1) for a,b in c.items()},移=[round(float(P['dp'][k].norm(dim=-1).max())*100,1),round(float(P['dr'][k].norm(dim=-1).max())/D2)])
  if log:print(name,key,T,f'格{ts:.0f}s 共{time.time()-t0:.0f}s',json.dumps(info,ensure_ascii=False),flush=True)
  return q,info
import re
q2m_=base.q2m
if __name__=='__main__':
  os.makedirs('C:/realmclimb/tmp/p10/sdf',exist_ok=True);os.makedirs('C:/realmclimb/tmp/p10/fix',exist_ok=True);name,keys=sys.argv[1:3];S=Set(name,OP('src','out'));ks=[k for k in S.t['ranges'] if k[:2]=='up' and k!='up:Death_A'] if keys=='all' else ['up:'+k for k in keys.split(',')]
  for k in ks:
    r=solve1(S,k,int(OP('iters',400)),int(OP('K',2)),float(OP('soft','.005')))
    if r:np.savez(f'C:/realmclimb/tmp/p10/fix/{name}_{k[3:]}.npz',q=r[0],info=json.dumps(r[1],ensure_ascii=False))
