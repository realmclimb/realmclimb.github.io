import json,numpy as np
from turn import R,step
T='C:/realmclimb/tmp/p15/k2/';N={'MH_SPIN':'迴旋斬','MH_JUDGE':'審判','1H_Melee_Attack_Chop':'直劈','1H_Melee_Attack_Stab':'突刺'};out=['# 15a 數字表（真播放器切入，60 格／秒逐格，每段 66 格）','','每格最大轉角（度，門檻 35）；「過正前方」為劍身掃過正前方的格數，傷害在 15.6 格。','']
def load(w,s):
  J=json.load(open(f'{T}nw_{w}_gs{s}.json',encoding='utf8'));k=[x.replace('mixamorig','') for x in J['names']].index('Hips');o={}
  for r in J['res']:
    h=step(R([x['W'][k] for x in r['F']]));a=R([x['G'][0] for x in r['F']])[:,:,2];b=np.degrees(np.arccos(np.clip((a[1:]*a[:-1]).sum(1),-1,1)));y=np.degrees(np.unwrap(np.arctan2(a[:,0],a[:,2])));z=(y+180)%360-180;c=[i-z[i]/(z[i+1]-z[i]) for i in range(9,28) if z[i]<=0<z[i+1] and z[i+1]-z[i]<90]
    o[r['from'],r['to']]=(h.max(),b.max(),min(c,key=lambda q:abs(q-15.6)) if c and r['to']=='MH_SPIN' else None)
  return o
for s,nm in(('m','男'),('f','女')):
  a,b=load('old',s),load('new',s)
  for t in N:
    out+=[f'## {nm}　{N[t]}','','| 切入自 | 髖 修前→修後 | 劍身 修前→修後 |'+(' 過正前方 修前→修後 |' if t=='MH_SPIN' else ''),'|---|---|---|'+('---|' if t=='MH_SPIN' else '')]
    for k in b:
      if k[1]!=t:continue
      p,q=a[k],b[k];f=lambda v:'沒對到' if v is None else f'{v:.1f}';out.append(f'| {k[0]} | {p[0]:.0f} → {q[0]:.0f} | {p[1]:.0f} → {q[1]:.0f}{" ✗" if q[1]>35.5 else ""} |'+(f' {f(p[2])} → {f(q[2])} |' if t=='MH_SPIN' else ''))
    out.append('')
out+=['## 審判：劍穿腿（毫米，門檻 5）','','| 切入自 | 女 修前→修後 | 男 修前→修後 |','|---|---|---|']
D={(w,s):{r['from']:max([q[0] for q in r['deep'].get('腿',[])]+[0]) for r in json.load(open(f'{T}in_{w}_gs{s}.json',encoding='utf8')) if r['to']=='MH_JUDGE'} for w in('old','new') for s in 'mf'}
for k in D['new','f']:out.append(f"| {k} | {D['old','f'][k]} → {D['new','f'][k]} | {D['old','m'][k]} → {D['new','m'][k]} |")
open('C:/realmclimb/out/15a/數字表.md','w',encoding='utf8').write('\n'.join(out)+'\n');print('\n'.join(out))
