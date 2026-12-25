"""viaspin.py 組 片段 接招秒數…：每個中途點強制套到所有起手，只量髖胸劍最大單格轉角，列每種起手最好的幾個"""
import json,os,re,subprocess,sys
from concurrent.futures import ThreadPoolExecutor
from turn import R,step
n,CL=sys.argv[1:3];BUD=sys.argv[3:];P='../../animation/weapon_play.mjs';src=open(P,encoding='utf8',newline='').read();tg='SPIN|REAP/, 0.32' 
FROM='站,架勢,走,跑1,跑2,跑3,跑4,起跑,架勢起跑,急停';KEYS=['rest','Sword_Idle','drag0','drag1','drag2','drag3','sling0','sling1','sling2','pivot0','pivot1','pivot2','lift']
CAND=[None]+[[k,u] for k,us in {'up:Idle':(0,),'alt:Idle':(0,),'alt:MH_WALK':(0,),'up:Sword_Idle':(0,),'up:MH_RUN':(0,.5),'up:Sword_Block':(0,),'up:MH_A1':(0,.2,.6,.95),'up:MH_A2':(0,.3,.5,.95),'up:MH_A3':(.1,.5,.9),'up:MH_HV':(.12,.4,.95),'up:MH_JUMP':(.1,.25,.6),'up:MH_THRUST':(.1,.5),'up:MH_TURN':(.1,.6),'up:MH_REAP':(.1,.4),'up:MH_JUDGE':(.05,.15,.3),'up:MH_SPIN':(.05,.15,.25,.35),'up:1H_Melee_Attack_Chop':(.1,.3),'pivot':(.12,.3,.6),'up:Dodge_Forward':(.2,),'up:Hit_Light':(0,)}.items() for u in us]
def run(i):
  f=f'C:/realmclimb/tmp/p15/vs_{n}_{i}.json';e={**os.environ,'FRAMES':'24','FROM':FROM,'VIA':json.dumps({f'{k}>{CL}':CAND[i] for k in KEYS})}
  subprocess.run(['node','cross.mjs','C:/realmclimb/tmp/src',n,f,'-',CL],env=e,stdout=subprocess.DEVNULL,check=True);J=json.load(open(f,encoding='utf8'));os.remove(f);k=[x.replace('mixamorig','') for x in J['names']]
  return {r['from']:(round(step(R([x['G'][0] for x in r['F']])).max(),1),round(max(step(R([x['W'][k.index(h)] for x in r['F']])).max() for h in('LeftHand','RightHand')),1),r['F'][-1].get('E') or r['F'][3].get('E')) for r in J['res']}
try:
  for b in BUD:
    open(P,'w',encoding='utf8',newline='').write(src.replace('/SPIN|REAP/, 0.32',f'/SPIN/, {b}], [/REAP/, 0.32'))
    with ThreadPoolExecutor(12) as p:A=list(p.map(run,range(len(CAND))))
    print('接招',b,'平均最好',sum(min(A[i][q][0] for i in range(len(CAND))) for q in A[0])/len(A[0]))
    for s in A[0]:
      o=sorted(range(len(CAND)),key=lambda i:A[i][s][0]);print('  ',s,A[0][s][2],*[f'{CAND[i]}:{A[i][s][0]}' for i in o[:5]],'｜現在',A[0][s][0])
finally:open(P,'w',encoding='utf8',newline='').write(src)
