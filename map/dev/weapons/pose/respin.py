"""迴旋斬只重排時間（姿勢不變）：新第 t 格播原本第 g(t) 格。逐點調 g，讓真播放器從各種起手切入時，髖、胸、劍單格都在 33 度內、劍在傷害那格過正前方。
整圈轉身的總角度不可少於原版；命中後允許全身順勢多轉一點（δ）再回來。審判同法，命中格固定。
用法：python respin.py gsm 錄影目錄 暫存目錄 輪數 片段（輪數 0＝只套用 respin_*.json）"""
import gzip,json,subprocess,sys,os,numpy as np
from pathlib import Path
from turn import R,step
def PchipInterpolator(x,y): # 單調三次插值（Fritsch–Carlson），不會衝過頭
  h=np.diff(x);d=np.diff(y)/h;m=np.zeros(len(x));m[0],m[-1]=d[0],d[-1]
  for i in range(1,len(x)-1):
    if d[i-1]*d[i]>0:a=2*h[i]+h[i-1];b=h[i]+2*h[i-1];m[i]=(a+b)/(a/d[i-1]+b/d[i])
  def f(t):
    t=np.clip(t,x[0],x[-1]);i=np.clip(np.searchsorted(x,t,side='right')-1,0,len(x)-2);z=(t-x[i])/h[i]
    return y[i]*(1+2*z)*(1-z)**2+h[i]*m[i]*z*(1-z)**2+y[i+1]*z*z*(3-2*z)+h[i]*m[i+1]*z*z*(z-1)
  return f
H=Path(__file__).resolve().parents[2];n,SRC,TMP=sys.argv[1:4];N=int(sys.argv[4]);CL=sys.argv[5];K='up:'+CL;SPIN=CL=='MH_SPIN';HIT,IMP,LEN=(15.6,.35,36.) if SPIN else (27.,.45,60.)
txt=(H/'animation/weapon_tracks.mjs').read_text(encoding='utf8');h='export const tracks = ';T=json.loads(txt[txt.index(h)+len(h):].rstrip().rstrip(';'))[n]
f=H/f'weapons/{n}.bin';keep=Path(TMP)/f'{n}_before_{CL}.bin'
if not keep.exists():keep.write_bytes(f.read_bytes())
raw=np.frombuffer(keep.read_bytes(),'<i2');W=34+7*len(T['gear']);size=max(a+c+1 for a,c in T['ranges'].values());a,c=T['ranges'][K];b,d=T['body'][K];assert c==d
arm=raw[a*W:(a+c+1)*W].reshape(-1,W).astype(float);body=raw[size*W+b*51:size*W+(b+c+1)*51].reshape(-1,51)/16000
D=json.load(gzip.open(f'{SRC}/clips{n[2]}.json.gz'));nm=[x.replace('mixamorig','') for x in D['bones']];pa=[x.replace('mixamorig','') for x in D['parents']];X=D['clips'][CL];dur=X['dur']
BODY=['Hips','Spine','Spine1','Spine2','Neck','Head']+[s+k for s in('Left','Right') for k in('UpLeg','Leg','Foot')]
F=np.array([[np.array(m).reshape(4,4).T for m in fr] for fr in X['frames']]);u=np.linspace(0,1,c+1)
def qr(r):
  from numpy.linalg import eigh
  k=np.array([[r[0,0]-r[1,1]-r[2,2],0,0,0],[r[0,1]+r[1,0],r[1,1]-r[0,0]-r[2,2],0,0],[r[0,2]+r[2,0],r[1,2]+r[2,1],r[2,2]-r[0,0]-r[1,1],0],[r[2,1]-r[1,2],r[0,2]-r[2,0],r[1,0]-r[0,1],np.trace(r)]]);return eigh(k,UPLO='L')[1][:,-1]
mul=lambda p,q:np.stack([p[:,3]*q[:,0]+p[:,0]*q[:,3]+p[:,1]*q[:,2]-p[:,2]*q[:,1],p[:,3]*q[:,1]-p[:,0]*q[:,2]+p[:,1]*q[:,3]+p[:,2]*q[:,0],p[:,3]*q[:,2]+p[:,0]*q[:,1]-p[:,1]*q[:,0]+p[:,2]*q[:,3],p[:,3]*q[:,3]-p[:,0]*q[:,0]-p[:,1]*q[:,1]-p[:,2]*q[:,2]],1)
def cont(q):
  q=q/np.linalg.norm(q,axis=1,keepdims=True)
  for i in range(1,len(q)):
    if q[i]@q[i-1]<0:q[i]*=-1
  return q
def samp(v,x,quat=True):
  x=np.clip(x,0,len(v)-1);i=np.minimum(x.astype(int),len(v)-2);g=(x-i)[:,None]
  if not quat:return v[i]*(1-g)+v[i+1]*g
  v=cont(v);return cont(v[i]*(1-g)+v[i+1]*g)
loc=[];g0=np.linspace(0,1,len(F))
for j in BODY:
  i=nm.index(j);m=F[:,i];p=pa[i]
  if p in nm:m=np.linalg.inv(F[:,nm.index(p)])@m
  r=m[:,:3,:3]/np.linalg.norm(m[:,:3,:3],axis=1,keepdims=True);loc.append(samp(np.array([qr(x) for x in r]),u*(len(F)-1)))
hp=samp(F[:,nm.index('Hips'),:3,3],u*(len(F)-1),False)
t_of=lambda ct:np.where(ct<=IMP,ct/IMP*HIT,HIT+(ct-IMP)/(.8*(dur-IMP))*(LEN-HIT))
ct_of=lambda t:np.where(t<=HIT,t/HIT*IMP,IMP+(t-HIT)/(LEN-HIT)*.8*(dur-IMP))
tm=t_of(u*dur);END=34.2 if SPIN else 999.
kx=np.array([0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,15.6,17,19,22,26,32,60.]) if SPIN else np.array([0,1.5,3,4.5,6,7.5,9,10.5,12,13.5,15,17,19,21,24,27,80.])
dx=np.array([0,8,12,15.6,18,21,25,30,99.]) if SPIN else np.array([0,99.])
G,Dn=len(kx),len(dx)
def Ry(a):o=np.zeros((len(a),4));o[:,1]=np.sin(a/2);o[:,3]=np.cos(a/2);return o
TI=np.arange(0,62.);HS=5.;LAG,G0,T0,T1=[float(x) for x in os.environ.get('LAGS','1,2,0,14' if SPIN else '0,2,0,14').split(',')];HS=5. if SPIN else .01
def write(gd,dh=None,dc=None):
  dh=np.zeros(62) if dh is None else dh;dc=np.zeros(62) if dc is None else dc
  gy=gd[:G];row=ct_of(np.minimum(PchipInterpolator(kx,gy)(tm),END))/dur*c;A=arm.copy();B=np.zeros_like(body)
  for k in range(8):A[:,4*k:4*k+4]=samp(arm[:,4*k:4*k+4],row)*16000
  # 手臂原本先拖後 45 度再追上，追的那段劍會超過 35 度：拖後的量減掉 LAG 成（起手與命中的手臂姿勢不變）
  z=np.clip((tm-T0)/(T1-T0),0,1);z=z*z*(3-2*z);r2=ct_of(np.array([G0]*len(tm)))/dur*c;r3=ct_of(np.array([float(PchipInterpolator(kx,gy)(np.array([T1]))[0])]*len(tm)))/dur*c;mk=LAG*np.clip((T1-tm)/2,0,1)
  for k in range(8):
    p0=samp(arm[:,4*k:4*k+4],r2);p1=samp(arm[:,4*k:4*k+4],r3);p1=p1*np.sign((p0*p1).sum(1,keepdims=True));st=cont(p0*(1-z[:,None])+p1*z[:,None]);q0=A[:,4*k:4*k+4]/16000;st=st*np.sign((st*q0).sum(1,keepdims=True));A[:,4*k:4*k+4]=cont(q0*(1-mk[:,None])+st*mk[:,None])*16000
  A[:,32:]=samp(arm[:,32:],row,False)
  a0=np.radians(np.interp(tm,TI,dh));a3=np.radians(np.interp(tm,TI,dc))
  p=samp(hp+body[:,:3],row,False);cs,sn=np.cos(a0),np.sin(a0);p=np.stack([cs*p[:,0]+sn*p[:,2],p[:,1],cs*p[:,2]-sn*p[:,0]],1);B[:,:3]=p-hp
  w=[samp(cont(mul(loc[j],body[:,3+4*j:7+4*j]/np.linalg.norm(body[:,3+4*j:7+4*j],axis=1,keepdims=True))),row) for j in range(len(BODY))]
  O=[w[0]];[O.append(mul(O[-1],w[j])) for j in range(1,6)];Nw=[mul(Ry(a0+(a3-a0)*j/3),O[j]) for j in range(4)]
  global OY;yw=lambda q:np.degrees(np.unwrap(np.arctan2(2*(q[:,0]*q[:,2]+q[:,3]*q[:,1]),1-2*(q[:,0]**2+q[:,1]**2))));OY=[np.interp(TI,tm,yw(cont(O[j]))) for j in(0,3)] # 沒加 δ 時髖、胸朝向（每遊戲格）
  w[0]=Nw[0]
  re=yw(cont(O[5]))-yw(cont(O[3]));re-=360*np.round(re/360);re=np.unwrap(re,period=360);gw=np.exp(-((tm[:,None]-tm)/HS)**2);sm=(gw@re)/gw.sum(1);sm=sm*(1-np.clip((tm-30)/8,0,1))+re*np.clip((tm-30)/8,0,1);ah=np.radians(sm-re);Nw+=[mul(Ry(a3+ah/2),O[4]),mul(Ry(a3+ah),O[5])] # 頭跟著胸平順轉，不要晚一步再猛甩
  for j in range(1,6):w[j]=mul(Nw[j-1]*[-1,-1,-1,1],Nw[j])
  for j in range(len(BODY)):B[:,3+4*j:7+4*j]=cont(mul(loc[j]*[-1,-1,-1,1],w[j]))
  o=raw.copy();o[a*W:(a+c+1)*W]=np.round(A).astype('<i2').ravel();o[size*W+b*51:size*W+(b+c+1)*51]=np.round(B*16000).astype('<i2').ravel();f.write_bytes(o.tobytes())
FROM='架勢,站,走,跑1,跑2,跑3,跑4,起跑,架勢起跑,急停'
REF={}
def score(gd,show=False,ref=False,dh=None,dc=None,curve=None):
  write(gd,dh,dc);out=f'{TMP}/rs_{n}_{CL}.json';subprocess.run(['node','cross.mjs',SRC,n,out,'-',CL],env={**os.environ,'FRAMES':'38','FROM':FROM},check=True,stdout=subprocess.DEVNULL)
  J=json.load(open(out,encoding='utf8'));k=[x.replace('mixamorig','') for x in J['names']];cost=.02*(gd[G:]**2).sum()
  for r in J['res']:
    g=R([x['G'][0] for x in r['F']]);O=[R([x['W'][k.index(q)] for x in r['F']]) for q in('Hips','Spine2','Head')];S=[step(o) for o in O]+[step(g)]
    y=np.degrees(np.unwrap(np.arctan2(g[:,0,2],g[:,2,2])));h_=np.degrees(np.unwrap(np.arctan2(O[0][:,0,2],O[0][:,2,2])));tr=h_[-1]-h_[0]
    if curve is not None:curve[r['from']]=(h_,np.degrees(np.unwrap(np.arctan2(O[1][:,0,2],O[1][:,2,2]))),y,S[0],S[1])
    if ref:REF[r['from']]=(tr,h_[-1]);continue
    dn=360*round((REF[r['from']][1]-h_[-1])/360);cost+=20*abs(REF[r['from']][0]-tr if abs(REF[r['from']][0]-tr)>40 else 0)
    cost+=sum((np.maximum(0,s-32.5)**2).sum()*2 for s in S)+.04*sum((np.diff(s)**2).sum() for s in(S[0],S[3]))
    x=v=0
    if SPIN:
      yy=(y+180)%360-180;v=yy[15]+((yy[16]-yy[15]+180)%360-180)*.6;c=[i-yy[i]/(yy[i+1]-yy[i]) for i in range(8,28) if yy[i]<=0<yy[i+1] and yy[i+1]-yy[i]<90];x=min(c,key=lambda q:abs(q-15.6)) if c else 99
      cost+=.2*v*v+(60*max(0,abs(x-15.6)-.25) if c else 300)
    if show:print('  ',r['from'],*[f'{q}{s.max():.0f}@{s.argmax()+1}' for q,s in zip(('髖','胸','頭','劍'),S)],f'整圈 {tr:.0f}（原 {REF[r["from"]][0]:.0f}）',f'過正前方 {x:.1f}' if SPIN else '')
  return cost
P=Path(__file__).with_name(f'respin_{n}_{CL}.json');kk=np.clip(np.arange(62)/10.2,0,1);kk=kk*kk*(3-2*kk)
def plan(start,hit,rate_up,after): # 從起點加速到等速、傷害那格到 hit、再收掉
  t=np.arange(0,62.);r=np.zeros(62);r[1:4]=rate_up;n_=HIT-3;v=(hit-start-sum(rate_up))/n_;r[4:16]=v;H=start+np.cumsum(r);r2=np.array(after)*v;H[16]=H[15]+v*.6+r2[0]*.4
  for q in range(1,len(r2)):H[16+q]=H[15+q]+r2[q]
  return H,v,16+len(r2)-1
if N==0:
  Z=json.loads(P.read_text());g_,dh,dc=[np.array(x,float) for x in Z];idn=np.r_[kx,np.zeros(Dn)];score(idn,ref=True)
  if len(sys.argv)>6: # 攤平：髖、胸單格超過上限的那幾格，把多的分給前後幾格，總角度不變
    lim=float(sys.argv[6]);worst=lambda c:max(max(v[3].max(),v[4].max()) for v in c.values())+.1*max(v[3].max() for v in c.values())+(999 if any(abs(v[0][-1]-v[0][0]-REF[k][0])>40 for k,v in c.items()) else 0);cv={};score(g_,dh=dh,dc=dc,curve=cv);best=(worst(cv),dh.copy(),dc.copy())
    for it in range(16):
      cv={};score(g_,dh=dh,dc=dc,curve=cv)
      for q,d in((0,dh),(1,dc)):
        y=cv['架勢'][q];st=np.diff(y);top=lim*np.clip(st/np.maximum(cv['架勢'][3+q],1),.75,1)
        for _ in range(60):
          ex=np.maximum(0,st-top);st=st-ex;sp=np.convolve(ex,[.55,0,.45],'same');st=st+sp
        t_=y[0]+np.r_[0,np.cumsum(st)];m=len(y);e=(t_-y)/np.maximum(kk[:m],.3);e[HIT.__int__()+3:]*=0;e[:3]=0;d[:m]+=.5*e
      cv={};score(g_,dh=dh,dc=dc,curve=cv);v=worst(cv)
      if v<best[0]:best=(v,dh.copy(),dc.copy())
    _,dh,dc=best;P.write_text(json.dumps([g_.tolist(),dh.round(2).tolist(),dc.round(2).tolist()]))
  print(score(g_,True,dh=dh,dc=dc));sys.exit()
g_=np.r_[np.interp(kx,[0,HIT,36,60],[0,17,34.2,34.2]),np.zeros(Dn)];idn=np.r_[kx,np.zeros(Dn)];score(idn,ref=True)
HH,CC=[float(x) for x in sys.argv[6:8]];RUP=tuple(float(x) for x in os.environ.get("RUP","10,22,30").split(","));AFT=(.72,.42,.2,.05,-.04)
cv={};score(g_,curve=cv);wrap=lambda a:(a+180)%360-180;h0,c0=wrap(cv['架勢'][0][0]),wrap(cv['架勢'][1][0]);oh,oc=[y+360*round((40-y[0])/360) for y in OY];oc=oc-360*np.round((oc-oh)/360)
H_,vh,e=plan(h0,HH,RUP,AFT);C_,vc,e=plan(c0,CC,RUP,AFT);print('目標轉速',round(vh,1),round(vc,1),'原本朝向',oh[:40:3].round(),oc[:40:3].round())
tail=lambda t:(lambda x:x*x*(3-2*x))(np.clip((t-e)/12,0,1));Tm=np.arange(62.)
H_=np.where(Tm>e,H_[min(e,61)]*(1-tail(Tm))+oh*tail(Tm),H_);C_=np.where(Tm>e,C_[min(e,61)]*(1-tail(Tm))+oc*tail(Tm),C_)
k1=np.maximum(kk,.02);Wh=h0+np.minimum((H_-h0)/k1,[150,150,290,430]+[999]*58);Wh[0]=Wh[1];tw=C_-H_;tw0=c0-h0;Tw=tw0+np.clip((tw-tw0)/np.maximum(kk,.3),-45,45);Tw=np.where(kk>=1,tw,Tw)
dh=Wh-oh;dc=dh+Tw-(oc-oh);best=(1e9,)
for it in range(N):
  cv={};co=score(g_,dh=dh,dc=dc,curve=cv);h_,c_,y=cv['架勢'][:3];m=len(h_)
  if co<best[0]:best=(co,dh.copy(),dc.copy())
  h_=h_-h_[0]+h0;c_=c_-c_[0]+c0;eh=np.clip(H_[:m]-h_,-15,15)/np.maximum(kk[:m],.3);ec=np.clip(C_[:m]-c_,-15,15)/np.maximum(kk[:m],.3);eh[:5]=ec[:5]=0;print(it,round(co),'差最大',abs(H_[:m]-h_).max().round(1),abs(C_[:m]-c_).max().round(1),flush=True)
  dh[:m]+=.7*eh;dc[:m]+=.7*ec
_,dh,dc=best;cv={};score(g_,True,dh=dh,dc=dc,curve=cv);h_,c_,y=cv['架勢'][:3]
print('劍',y.round()[:26].tolist());print('髖',h_.round()[:26].tolist());print('胸',c_.round()[:26].tolist());P.write_text(json.dumps([g_.tolist(),dh.round(2).tolist(),dc.round(2).tolist()]))
