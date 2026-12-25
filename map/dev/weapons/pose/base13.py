"""雙手劍換底：把解好的整身逐格（角色座標、60 fps）寫進 gsm／gsf。
用法：python base13.py 姿勢目錄 錄影目錄 [後綴]   需要 r_<底>_<後綴>_<性別>.json
- 四招（直劈、迴旋斬、突刺、審判）：手臂段加密成接近 60 fps，另加身體差值段（相對遊戲原片段，播放器 stance() 套用）
- 跑步：只換手臂
- 別的換招拿舊姿勢當中途點的，舊段另存成 mid:舊鍵，那些換招不受影響
- 換到這四招的舊中途點與避讓路線作廢（起手姿勢變了），改由播放器現場挑
"""
import gzip,hashlib,json,sys,numpy as np
from pathlib import Path
H=Path(__file__).resolve().parents[2];P,SRC=sys.argv[1:3];SUF=sys.argv[3] if len(sys.argv)>3 else '收'
MOVE={'直劈':('1H_Melee_Attack_Chop',.26,.235,.56,40),'迴旋斬':('MH_SPIN',.26,.35,.6,44),'突刺':('1H_Melee_Attack_Stab',.22,.215,.46,36),'審判':('MH_JUDGE',.45,.45,1.,70)}
KEYS=['Shoulder','Arm','ForeArm','Hand'];BODY=['Hips','Spine','Spine1','Spine2','Neck','Head']+[s+k for s in('Left','Right') for k in('UpLeg','Leg','Foot')]
M=lambda a:np.array(a,float).reshape(-1,4,4).transpose(0,2,1)
def unit(W):W=W.copy();W[...,:3,:3]/=np.linalg.norm(W[...,:3,:3],axis=-2,keepdims=True);return W
def quat(R):
  o=[];
  for r in R:
    K=np.array([[r[0,0]-r[1,1]-r[2,2],0,0,0],[r[0,1]+r[1,0],r[1,1]-r[0,0]-r[2,2],0,0],[r[0,2]+r[2,0],r[1,2]+r[2,1],r[2,2]-r[0,0]-r[1,1],0],[r[2,1]-r[1,2],r[0,2]-r[2,0],r[1,0]-r[0,1],r[0,0]+r[1,1]+r[2,2]]]);w,v=np.linalg.eigh(K,UPLO='L');o.append(v[:,-1])
  o=np.array(o)
  if o[0,3]<0:o[0]*=-1
  for i in range(1,len(o)):
    if o[i]@o[i-1]<0:o[i]*=-1
  return o
def lerpM(W,x):
  x=np.clip(x,0,len(W)-1.0001);i=x.astype(int);f=(x-i)[:,None,None,None];o=W[i]*(1-f)+W[np.minimum(i+1,len(W)-1)]*f;U,_,V=np.linalg.svd(o[...,:3,:3]);o[...,:3,:3]=U@V;return o
tr=H/'animation/weapon_tracks.mjs';text=tr.read_text(encoding='utf8');head='export const tracks = ';pre=text[:text.index(head)];T=json.loads(text[text.index(head)+len(head):].rstrip().rstrip(';'))
for sex in 'mf':
  n='gs'+sex;t=T[n];wd=34+7*len(t['gear']);raw=np.fromfile(H/f'weapons/{n}.bin','<i2');size=max(a+c+1 for a,c in t['ranges'].values());arm=raw[:size*wd].reshape(size,wd);rows=[arm];BW=3+4*len(BODY);body=[raw[size*wd:].reshape(-1,BW)];at=size;bt=len(body[0]);old={}
  D=json.load(gzip.open(f'{SRC}/clips{sex}.json.gz'));nm=[b.replace('mixamorig','') for b in D['bones']];ix={b:i for i,b in enumerate(nm)};par=[b.replace('mixamorig','') for b in D['parents']]
  loc=lambda W,b:(np.linalg.inv(W[:,ix[par[ix[b]]]])@W[:,ix[b]]) if par[ix[b]] in ix else W[:,ix[b]]
  load=lambda b,s:unit(np.stack([M(f['W']) for f in json.load(open(f'{P}/r_{b}_{s}_{sex}.json',encoding='utf8'))[0]['frames']]))
  def armrows(W,ref):
    o=np.tile(ref,(len(W),1)).astype(float)
    for h,s in enumerate(('Left','Right')):
      up='Spine2'
      for k,b in enumerate(KEYS):o[:,16*h+4*k:16*h+4*k+4]=np.round(quat((np.linalg.inv(W[:,ix[up]])@W[:,ix[s+b]])[:,:3,:3])*16000);up=s+b
    return o.astype('<i2')
  todo={'up:MH_RUN'}|{'up:'+v[0] for v in MOVE.values()};used={v[0] for k,v in t['via'].items() if v and v[0] in todo and k.split('>')[1].split('|')[0] not in {v[0] for v in MOVE.values()}}
  for k in sorted(used):old[k]='mid:old_'+k[3:];t['ranges'][old[k]]=t['ranges'][k];t['hold'][old[k]]=t['hold'][k]
  a,c=t['ranges']['up:MH_RUN'];W=load('跑步','甲');W=lerpM(W,np.linspace(0,1,c+1)*(len(W)-1));r=armrows(W,arm[a]);r[-1]=r[0];t['ranges']['up:MH_RUN']=[at,c];rows.append(r);at+=c+1
  for b,(clip,hit,imp,end,c) in MOVE.items():
    key='up:'+clip;X=D['clips'][clip];dur=X['dur'];ct=np.linspace(0,1,c+1)*dur;tm=np.where(ct<=imp,ct/imp*hit,hit+(ct-imp)/(.8*(dur-imp))*(end-hit));tm=np.minimum(tm,.57) if b=='迴旋斬' else tm;W=lerpM(load(b,SUF),tm*60);N=unit(np.stack([M(f) for f in X['frames']]));N=lerpM(N,np.linspace(0,1,c+1)*(len(N)-1))
    rows.append(armrows(W,arm[t['ranges'][key][0]]));t['ranges'][key]=[at,c];at+=c+1
    d=np.zeros((c+1,BW));d[:,:3]=W[:,ix['Hips'],:3,3]-N[:,ix['Hips'],:3,3]
    for j,q in enumerate(BODY):d[:,3+4*j:7+4*j]=quat((np.linalg.inv(loc(N,q))@loc(W,q))[:,:3,:3])
    body.append(np.round(d*16000).astype('<i2'));t['body'][key]=[bt,c];bt+=c+1
    w=W[int(np.argmin(abs(tm-.13)))];C=np.linalg.inv(w[ix['Spine2']]);p=lambda q:(C@w[ix[q]])[:3,3];u=C[:3,:3]@w[ix['Head'],:3,1];pts=[p('Hips'),p('Spine1'),p('Neck'),p('Head')+.12*u,p('Head')+.26*u]+[p(s+k) for s in('Left','Right') for k in('UpLeg','Leg','Foot')];t['torso'][key]=[round(float(v),3) for q in pts for v in q]
    print(n,b,'骨盆差最大 cm',round(float(abs(d[:,:3]).max()*100),1))
  gone=0
  for k in list(t['via']):
    to=k.split('>')[1].split('|')[0]
    if to in {v[0] for v in MOVE.values()}:del t['via'][k];gone+=1
    elif t['via'][k] and t['via'][k][0] in old:t['via'][k][0]=old[t['via'][k][0]]
  for k in list(t['detour']):
    if k.split('>')[1].split('|')[0] in {v[0] for v in MOVE.values()}:del t['detour'][k]
  blob=np.concatenate([np.concatenate(rows).ravel(),np.concatenate(body).ravel()]).astype('<i2').tobytes();(H/f'weapons/{n}.bin').write_bytes(blob);t['v']=hashlib.sha256(blob).hexdigest()[:10];print(n,len(blob),'位元組，作廢舊中途點',gone,t['v'])
L=json.dumps(T,ensure_ascii=False,separators=(',',':'));tr.write_bytes((pre+head+L+'\n').encode('utf8'))
