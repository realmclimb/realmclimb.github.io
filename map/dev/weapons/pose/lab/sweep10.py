# sweep10.py 組 併發：強制所有換招走同一候選中途點，逐一重播＋真網格檢查，留每個換招的扣分
import json,os,subprocess,sys
from concurrent.futures import ThreadPoolExecutor
SETS,J=sys.argv[1].split(','),int(sys.argv[2]);T='C:/realmclimb/tmp/p10/';O=T+'t5/';os.makedirs(O,exist_ok=True)
C=['now',None]+[['up:Idle',0],['up:Sword_Idle',0],['up:MH_WALK',.27],['up:MH_WALK',.77],['up:MH_RUN',0],['up:MH_RUN',.5],['up:Sword_Block',0],['up:MH_A1',.2],['up:MH_A1',.85],['up:MH_A2',.25],['up:MH_A2',.5],['up:MH_A3',.3],['up:MH_HV',.12],['up:MH_JUMP',.25],['up:MH_JUMP_AIR',.5],['up:MH_THRUST',.2],['up:MH_KICK',.3],['up:MH_TURN',.1],['up:MH_TURN',.6],['up:Hit_Light',0],['up:Dodge_Forward',.1],['up:Dodge_Forward',.5],['up:Dodge_Forward',.9],['up:Cheer',.5],['up:Throw',.3],['up:Spellcast_Raise',.5]]
def run(a):
  n,k=a;skin='STA' if n[:2]=='st' else 'k'
  f=f'{O}{n}_{k}';e=dict(os.environ)
  if C[k]!='now':e['W']=json.dumps(C[k])
  subprocess.run(['node','zz_replay.mjs',T+'rec',n,f,'--tour'],env=e,stdout=subprocess.DEVNULL,check=True)
  subprocess.run(['node','verify.mjs',T+'skin/'+skin,f,n,f+'_v.json','--jobs=2','--bow=C:/realmclimb/tmp/p3/劍盾弓杖/arm'],stdout=subprocess.DEVNULL,check=True)
  v=json.load(open(f+'_v.json',encoding='utf8'));L=json.load(open(f+'.sw'));[os.remove(f+x) for x in('.bin','.json','_v.json','.sw')]
  N=v['n'];pen=[0]*(N+1)
  for x in v['手臂']:pen[x[0]]+=max(0,x[2]-3)          # mm
  for x in v['穿插']:pen[x[0]]+=12*x[2]                 # cm
  for x in v['轉角']:pen[x[0]]+=3*max(0,x[2]-33)**2/10
  for x in v['腕']:pen[x[0]]+=8*max(0,x[2]-20)
  na=set(i for x in v['自然'] for i in x[6])
  for i in na:pen[i]+=6
  o={}
  for j,(i,key) in enumerate(L):
    e_=min(i+22,L[j+1][0] if j+1<len(L) else N);o.setdefault(key,[0,0]);o[key][0]+=sum(pen[i:e_]);o[key][1]+=1
  return n,k,o,sum(pen)
R={n:[] for n in SETS}
with ThreadPoolExecutor(J) as p:
  for n,k,o,t in p.map(run,[(n,k) for k in range(len(C)) for n in SETS]):
    R[n].append((C[k],o));print(n,C[k],round(t),flush=True)
for n in SETS:json.dump(R[n],open(O+f'sw_{n}.json','w',encoding='utf8'),ensure_ascii=False)
