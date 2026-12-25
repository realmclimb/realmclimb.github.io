import json,re,hashlib,numpy as np
A='C:/realmclimb/pose3_repo/map/dev/';P='C:/realmclimb/tmp/p10/'
TR=A+'animation/weapon_tracks.mjs'
def tracks():s=open(TR,encoding='utf8').read();return json.loads(s[s.index('export const tracks = ')+22:])
def q2m(q):
  q=np.asarray(q,float);q=q/np.linalg.norm(q,axis=-1,keepdims=True);x,y,z,w=np.moveaxis(q,-1,0);return np.stack([np.stack([1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],-1),np.stack([2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],-1),np.stack([2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)],-1)],-2)
def m2q(R):
  R=np.asarray(R);o=[]
  for m in R.reshape(-1,3,3):
    t=np.trace(m);K=np.array([[m[0,0]-m[1,1]-m[2,2],m[0,1]+m[1,0],m[0,2]+m[2,0],m[2,1]-m[1,2]],[0,m[1,1]-m[0,0]-m[2,2],m[1,2]+m[2,1],m[0,2]-m[2,0]],[0,0,m[2,2]-m[0,0]-m[1,1],m[1,0]-m[0,1]],[0,0,0,t]]);K=K+np.triu(K,1).T;w,v=np.linalg.eigh(K/3);o.append(v[:,-1])
  return np.array(o).reshape(*R.shape[:-2],4)
def T4(R,p):M=np.zeros(R.shape[:-2]+(4,4));M[...,:3,:3]=R;M[...,:3,3]=p;M[...,3,3]=1;return M
unit=lambda W:np.concatenate([np.concatenate([W[...,:3,:3]/np.linalg.norm(W[...,:3,:3],axis=-2,keepdims=True),W[...,:3,3:]],-1),W[...,3:,:]],-2)
KEYS=['Shoulder','Arm','ForeArm','Hand'];SAME={'MH_BLOCK':'Sword_Block'}
class Set:
  def __init__(s,name,src='out'):
    s.name=name;s.t=tracks()[name];s.w=34+7*len(s.t['gear']);s.raw=np.fromfile(A+f'weapons/{name}.bin','<i2');I=json.load(open(P+f'{src}/{name}.json',encoding='utf8'));s.I=I;s.R=np.fromfile(P+f'{src}/{name}.bin','<f4').reshape(-1,I['per']);s.names=I['names'];s.ix={n:i for i,n in enumerate(s.names)};s.nb=len(s.names)
  def rows(s,key):a,n=s.t['ranges'][key];return s.raw[a*s.w:(a+n+1)*s.w].reshape(-1,s.w)/16000.
  def frames(s,key,n):   # 每一列配一格重播裡的身體（握著武器、離段落開頭最遠、時間最近）
    c=key[3:];L=[];st=0
    for i,t in enumerate(s.I['tags']):
      if i==0 or s.I['tags'][i-1][:2]!=t[:2]:st=i
      if t[1]==c and t[0][0]!='~' and t[3]>.999:L.append((i,t[2],i-st))
    if not L:
      for i,t in enumerate(s.I['tags']):
        if t[1]==c:L.append((i,t[2],0))
    if not L:return None,None
    i=np.array([x[0] for x in L]);u=np.array([x[1] for x in L]);a=np.array([x[2] for x in L]);u=u%1.0001;o=[];e=[]
    for r in range(n+1):d=abs(u-r/n)*30+(a<9)*.4;k=d.argmin();o.append(i[k]);e.append(abs(u[k]-r/n))
    return np.array(o),np.array(e)
  def mats(s,i):M=s.R[i,:(s.nb+len(s.t['gear']))*16].reshape(len(i),-1,4,4).transpose(0,1,3,2).astype(float);return M
  def body(s,key):
    q=s.rows(key);n=len(q)-1;i,e=s.frames(key,n)
    if i is None:return None
    W=unit(s.mats(i)[:,:s.nb]);W0=W.copy();C=W[:,s.ix['Spine2']]
    for h,sd in enumerate(('Left','Right')):
      up=C;I=[s.ix[sd+k] for k in KEYS];pr=[s.ix['Spine2']]+I[:3];fing=[j for j,b in enumerate(s.names) if b.startswith(sd+'Hand') and j!=I[3]];rel=np.linalg.inv(W0[:,I[3]])[:,None]@W0[:,fing]
      for k in range(4):off=np.linalg.inv(W0[:,pr[k]])@W0[:,I[k]];up=up@T4(q2m(q[:,16*h+4*k:16*h+4*k+4]),off[:,:3,3]);W[:,I[k]]=up
      W[:,fing]=W[:,I[3]][:,None]@rel
    g=[]
    for k in range(len(s.t['gear'])):   # 握住以後，武器記的是手骨座標；沒握住記胸口座標
      L=T4(q2m(q[:,34+7*k+3:34+7*k+7]),q[:,34+7*k:34+7*k+3]);h=s.t['hold'].get(key,[None]*9)[k];X=C@L
      if h and h[0] is not None:r=np.arange(n+1)>=h[0];X[r]=(W[:,s.ix[('Left' if h[1]=='L' else 'Right')+'Hand']]@L)[r]
      g.append(X)
    g=np.stack(g,1);return W,g,q,e,W0
