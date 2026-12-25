import json,os,shutil,subprocess,sys,numpy as np
from concurrent.futures import ThreadPoolExecutor
T='C:/realmclimb/tmp/q15/L/';BASE='C:/realmclimb/pose15_repo/map/dev';N=12;J=json.load(open(T+'cj.json',encoding='utf8'));nm=[x.replace('mixamorig','') for x in J['names']];F=J['res'][0]['F'][2:]
U=[x['U'] for x in F];C=[]
for x in F:m=np.array(x['W'][nm.index('Spine2')],float).reshape(4,4).T[:3,:3];C.append((m/np.linalg.norm(m,axis=0)).T)
TX=open(BASE+'/animation/weapon_tracks.mjs',encoding='utf8').read();h='export const tracks = ';TR=json.loads(TX[TX.index(h)+len(h):].rstrip().rstrip(';'))['gsf'];A0,AC=TR['ranges']['up:MH_JUDGE'];RAW=np.fromfile(T+'gsf_base.bin','<i2')
WM=[]
for x in F:
  m=np.array(x['W'],float).reshape(-1,4,4).transpose(0,2,1).copy();m[:,:3,:3]/=np.linalg.norm(m[:,:3,:3],axis=1,keepdims=True);WM.append(m)
OFF={s_:[(np.linalg.inv(WM[0][nm.index(u_)])@WM[0][nm.index(s_+k_)])[:3,3] for u_,k_ in(('Spine2','Shoulder'),(s_+'Shoulder','Arm'),(s_+'Arm','ForeArm'),(s_+'ForeArm','Hand'))] for s_ in('Left','Right')}
def lag(p,out): # 手臂收招延後：原本 0.70 到 0.765 的那段改在 p6 到 p7 播
  x=np.linspace(0,1,AC+1);y=np.interp(x,[0,.62,p[6],p[7],.985,1],[0,.62,.70,.765,.985,1])*AC;i=np.minimum(y.astype(int),AC-1);f=(y-i)[:,None];o=RAW.copy();a=RAW[A0*41:(A0+AC+1)*41].reshape(-1,41).astype(float);b=a.copy()
  for k in range(8):
    u,v=a[i,4*k:4*k+4],a[i+1,4*k:4*k+4];v=v*np.sign((u*v).sum(1,keepdims=True));q=u*(1-f)+v*f;b[:,4*k:4*k+4]=q/np.linalg.norm(q,axis=1,keepdims=True)*16000
  size=max(a_+c_+1 for a_,c_ in TR['ranges'].values());b0,bc=TR['body']['up:MH_JUDGE'];S=size*41+b0*51
  for r in range(bc+1):
    w=max(0,1-abs(r/bc-p[9])/p[10]);w=w*w*(3-2*w);th=np.radians(p[8])*w
    if not w:continue
    t=int(np.argmin(np.abs(np.array(U)-r/bc)));g=lambda k:WM[t][nm.index(k)];hp,an=g('RightUpLeg')[:3,3],g('RightFoot')[:3,3];ax=(an-hp)/np.linalg.norm(an-hp);sn=np.sin(th/2)
    for j,sg,k in((9,1,'RightUpLeg'),(11,-1,'RightFoot')):
      v=g(k)[:3,:3].T@ax*sg*sn;q=np.array([*v,np.cos(th/2)]);z=S+r*51+3+4*j;d=o[z:z+4]/16000;d=d/np.linalg.norm(d);x1,y1,z1,w1=d;x2,y2,z2,w2=q
      m=np.array([w1*x2+x1*w2+y1*z2-z1*y2,w1*y2-x1*z2+y1*w2+z1*x2,w1*z2+x1*y2-y1*x2+z1*w2,w1*w2-x1*x2-y1*y2-z1*z2]);o[z:z+4]=np.round(m/np.linalg.norm(m)*16000)
  mq=lambda p_,q_:np.array([p_[3]*q_[0]+p_[0]*q_[3]+p_[1]*q_[2]-p_[2]*q_[1],p_[3]*q_[1]-p_[0]*q_[2]+p_[1]*q_[3]+p_[2]*q_[0],p_[3]*q_[2]+p_[0]*q_[1]-p_[1]*q_[0]+p_[2]*q_[3],p_[3]*q_[3]-p_[0]*q_[0]-p_[1]*q_[1]-p_[2]*q_[2]]);cj=lambda q_:q_*[-1,-1,-1,1];rv=lambda q_,v_:mq(mq(q_,np.array([*v_,0.])),cj(q_))[:3]
  for r in range(AC+1): # 手肘繞「肩—手」軸轉，手和劍不動
    w=max(0,1-abs(r/AC-p[3])/(p[4]*1.3));w=w*w*(3-2*w)
    if not w:continue
    for h_,sd_ in enumerate(('Left','Right')):
      th=np.radians(p[11+h_])*w;q=[b[r,16*h_+4*k:16*h_+4*k+4]/np.linalg.norm(b[r,16*h_+4*k:16*h_+4*k+4]) for k in range(4)];g1=mq(q[0],q[1]);g2=mq(g1,q[2]);g3=mq(g2,q[3]);S_=OFF[sd_][1];E_=rv(g1,OFF[sd_][2]);H_=E_+rv(g2,OFF[sd_][3]);ax=H_/np.linalg.norm(H_);R_=np.array([*(ax*np.sin(th/2)),np.cos(th/2)]);n1=mq(R_,g1);n2=mq(R_,g2)
      for k,v_ in((1,mq(cj(q[0]),n1)),(2,mq(cj(n1),n2)),(3,mq(cj(n2),g3))):z=16*h_+4*k;b[r,z:z+4]=v_*np.sign(v_@q[k])*16000
  o[A0*41:(A0+AC+1)*41]=np.round(b).astype('<i2').ravel();o.tofile(out)
def ev(a):
  i,p=a;d=f'{T}w{i}/map/dev';o=np.array([c@np.array([-p[2],p[0],p[1]])*10 for c in C]);json.dump([[float(np.interp(r/70,U,o[:,k])) for k in range(3)] for r in range(71)],open(f'{T}o{i}.json','w'))
  lag(p,d+'/weapons/gsf.bin');shutil.copy(BASE+'/animation/weapon_tracks.mjs',d+'/animation/')
  subprocess.run(['node',d+'/weapons/pose/gs_nudge.mjs','C:/realmclimb/tmp/src','gsf','up:MH_JUDGE',str(p[3]),str(p[4]),f'@{T}o{i}.json',str(p[5])],check=True,stdout=subprocess.DEVNULL)
  subprocess.run(['node',d+'/weapons/pose/sink.mjs','C:/realmclimb/tmp/src','gsf',f'{T}s{i}.json','--to=MH_JUDGE','--from=架勢','--arms','--jobs=1'],check=True,stdout=subprocess.DEVNULL,env={**os.environ,'FRAMES':'72','FPS':'240'})
  r=json.load(open(f'{T}s{i}.json',encoding='utf8'))[0];c=0;w={}
  for t in('deep','arm'):
    for k,v in r[t].items():
      if k=='披肩':continue
      for q in v:
        if q[2]>20:c+=max(0,q[0]-3.5)*(.5 if '掌' in k else 1)/4;w[k]=max(w.get(k,0),q[0])
  z=subprocess.run(['node','natone.mjs',d+'/weapons/gsf.bin','gsf','up:MH_JUDGE'],capture_output=True,text=True,encoding='utf8').stdout
  for l in z.splitlines():
    x=l.split(' ');v,lo,hi=map(float,[q.replace('Infinity','inf') for q in x[2:5]]);bad=[q for q in json.loads(x[5]) if q>20]
    if bad:c+=(1+len(bad)*.6)*(1+max(lo-v,v-hi,0)*(20 if abs(v)<3 else .2));w[x[0][0]+x[1]]=len(bad)
  c+=.02*abs(p[8])+.02*np.abs(p[11:]).sum()+.03*np.abs(p[:3]).sum()+5*max(0,max(r['gear'][0],r['hand'][0])*4-29-6);return c,w,round(r['hand'][0],1)
for i in range(N):
  d=f'{T}w{i}/map/dev'
  if not os.path.exists(d):
    shutil.copytree(BASE+'/animation',d+'/animation');shutil.copytree(BASE+'/weapons',d+'/weapons',ignore=shutil.ignore_patterns('*.json'))
  h=f'{T}w{i}/map/dev/test'
  if not os.path.exists(h):shutil.copytree(BASE+'/test/hero',h+'/hero',ignore=shutil.ignore_patterns('*.bin','*.gz','*.png'))
os.environ['NODE_PATH']='C:/realmclimb/pose_repo/node_modules'
import _winapi
if not os.path.exists(T+'node_modules'):_winapi.CreateJunction('C:/realmclimb/pose_repo/node_modules',T+'node_modules')
rng=np.random.default_rng(int(sys.argv[2]));mu=np.array([3.5,2,0,.75,.07,0,.698,.757,5,.735,.12,0,0]);sd=np.array([3,3,3,.015,.03,5.,.01,.015,12,.015,.04,15,15]);best=(1e9,)
with ThreadPoolExecutor(N) as ex:
  for g in range(int(sys.argv[1])):
    P=[mu+sd*rng.normal(size=13) for _ in range(N*2)]
    if g==0:P[0]=mu*1.
    elif g:P[0]=best[1]
    for p in P:p[3]=np.clip(p[3],.66,.9);p[6]=np.clip(p[6],.66,.88);p[10]=np.clip(p[10],.08,.22);p[8]=np.clip(p[8],-30,8);p[7]=np.clip(p[7],p[6]+.05,.97);p[4]=np.clip(p[4],.05,.25)
    R=[]
    for b in(0,N):R+=list(ex.map(ev,[(i,P[b+i]) for i in range(N)]))
    o=np.argsort([r[0] for r in R])[:6];mu=.5*best[1]+.5*np.mean([P[i] for i in o],0) if g else P[o[0]];sd=.8*sd+.3*np.std([P[i] for i in o],0) if g>2 else sd
    if R[o[0]][0]<best[0]:best=(R[o[0]][0],P[o[0]],R[o[0]][1:])
    print(g,round(best[0],1),best[1].round(3).tolist(),best[2],flush=True)
    json.dump(best[1].tolist(),open(T+'best_leg2.json','w'))
    if best[0]<1.2:break
json.dump(best[1].tolist(),open(T+'best_leg2.json','w'))
