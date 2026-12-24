# 一次做完：推開互穿 → 量測（平地＋三種斜坡）→ 輸出片段 → 連續格圖。final.py 動作…
import sys,json,os
import look,meas,export
from look import *
S='/home/claude/fixwork/show/beast/1224果脊猴/';VW={'threat':dict(tgt=(0,1.12,.15),dist=9.2),'monkey_tug':dict(tgt=(0,1.05,.3),dist=9.0),'death':dict(tgt=(-.35,.55,.2),dist=8.6),'monkey_bite':dict(tgt=(0,.75,.4),dist=8.),'monkey_steal':dict(tgt=(0,.75,.4),dist=8.)}
TI.update(walk='走',run='跑')
for q,nm in enumerate(sys.argv[1:]):
    fr,v,lp=get(nm);s=meas.stats(fr,v,None);p=meas.pen(fr,1);s['互穿mm']=round(p[0]*1000,1);s['處']=str(p[1:]);R={'平地':s};print(nm,json.dumps(s,ensure_ascii=False,default=str),flush=True)
    export.get=lambda n,**k:(fr,v,lp);export.clips([nm])
    n=8 if nm in('walk','run') else 16 if nm=='death' else 12;ids=np.arange(n)*len(fr)//n if lp else np.r_[0:78:6,84,100,144] if nm=='death' else None
    sheet(fr,nm,n,speed=v,title=TI[nm],ids=ids,out=S+'%02d_%s.jpg'%(meas.ORDER.index(nm)+1,TI[nm].replace('・','_')),**VW.get(nm,{}))
    try:R={**json.load(open(D+'m_'+nm+'.json')),**R}
    except FileNotFoundError:pass
    for sl,t in() if nm not in('run','death') else (((0,15),'上坡15度'),((0,-15),'下坡15度'),((15,0),'側坡15度')):
        fr2,v,lp=get(nm,sl);R[t]=meas.stats(fr2,v,slope_fn(*sl)[1]);print(nm,t,json.dumps(R[t],ensure_ascii=False,default=str),flush=True)
    if nm=='death':
        q_=np.array(NAMES)[MAIN];Y=skin(fr[-1]['M'],False)[:,1];R_=V0[:,0]<0;part=lambda i:round(float(Y[i].min()*1000),1)
        R['末格各部位離地mm']={'頭':part((q_=='030')&R_&(V0[:,0]>-.44)),'耳':part((q_=='030')&(V0[:,0]<-.46)),'肩':part(np.isin(q_,['028','029'])&R_),'胸側':part(np.isin(q_,['001','002','003'])&R_),'髖':part(np.isin(q_,['010','011','012','000'])&R_),**{k:part(np.isin(np.arange(len(V0)),HV[k])) for k in LIMB},'尾尖':part(q_=='013'),'尾中':part(q_=='017')};print(R['末格各部位離地mm'],flush=True)
    json.dump(R,open(D+'m_'+nm+'.json','w'),ensure_ascii=False,default=str)
