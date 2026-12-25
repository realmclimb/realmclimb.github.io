import json,numpy as np,sys
from turn import R,step
T='C:/realmclimb/tmp/q15/';o=['# 15d 數字表','','## 女角審判：劍穿腿最深（毫米，門檻 5）','','| 切入自 | 修前 480 | 修後 60 | 修後 120 | 修後 144 | 修後 480 |','|---|---|---|---|---|---|']
L=lambda f:{(r['from'],r['to']):r for r in json.load(open(T+f,encoding='utf8'))};b=L('d480_gsf.json');E={f:L(f'e{f}_gsf.json') for f in(60,120,144,480)}
m=lambda r:max([q[0] for q in r['deep'].get('腿',[]) if q[2]>5]+[0])
for k in b:
  if k[1]=='MH_JUDGE':o.append(f'| {k[0]} | {m(b[k])} | '+' | '.join(str(m(E[f][k])) for f in E)+' |')
o+=['','## 其餘超過 5 毫米的（男女四招、10 種切入，取四種取樣裡最深的）','','| 角色 | 招 | 部位 | 最深 | 格（60 格制） | 起手 |','|---|---|---|---|---|---|'];N={'MH_SPIN':'迴旋斬','MH_JUDGE':'審判','1H_Melee_Attack_Chop':'直劈','1H_Melee_Attack_Stab':'突刺'}
for s,fs in(('女',['e60_gsf','e120_gsf','e144_gsf','e480_gsf']),('男',['e60_gsm','e120_gsm','e144_gsm','d480_gsm'])):
  D={}
  for f in fs:
    for (a,t),r in L(f+'.json').items():
      for g in('deep','arm'):
        for k,v in r[g].items():
          for q in v:
            if q[0]>5 and k!='披肩':D.setdefault((t,'劍柄→'+k if g=='deep' else k),[]).append((q[0],q[2],a))
  for (t,k),v in sorted(D.items()):
    st={}
    for d,i,a in v:st[a]=max(st.get(a,0),d)
    o.append(f"| {s} | {N[t]} | {k} | {max(v)[0]} | {min(x[1] for x in v):.1f}～{max(x[1] for x in v):.1f} | {'、'.join(f'{a} {d}' for a,d in sorted(st.items(),key=lambda z:-z[1]))} |")
J=json.load(open(T+'t.json',encoding='utf8'));k=[x.replace('mixamorig','') for x in J['names']].index('Hips');o+=['','## 女角審判單格轉角（60 格，度，門檻 35）','','| 切入自 | 髖 | 劍身 |','|---|---|---|']
for r in J['res']:a=R([x['G'][0] for x in r['F']])[:,:,2];o.append(f"| {r['from']} | {step(R([x['W'][k] for x in r['F']])).max():.0f} | {np.degrees(np.arccos(np.clip((a[1:]*a[:-1]).sum(1),-1,1))).max():.0f} |")
open('C:/realmclimb/out/15d/數字表.md','w',encoding='utf8').write('\n'.join(o)+'\n');print('\n'.join(o))
