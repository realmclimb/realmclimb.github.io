import sys,json
from look import *
from scipy.spatial import cKDTree
SL=(None,)
ORDER=['idle_look','idle_scratch','walk','run','threat','monkey_bite','monkey_tug','monkey_steal','hit','death']
def pen(fr,step):
    w=(0,'','')
    for o in fr[::step]:
        P,N=skin(o['M'])
        for k in LIMB:
            d,_,b=hand_pen(P,N,k)
            if d>w[0]:w=(d,b,round(o['t'],2))
    return w
def stats(fr,v,g):
    G=g or (lambda x,z:0*x);n=len(fr);slip=0;cur={k:0. for k in PAD};prev=None;lo=9;fl=[0.,''];turn=(0,'')
    for o in fr:
        qs={k:skin_at(o['M'],PAD[k]) for k in PAD};h={k:q[:,1]-G(q[:,0],q[:,2]) for k,q in qs.items()};st={k:o['limb'][k][5]>.98 for k in PAD}
        for k in PAD:
            lo=min(lo,h[k].min())
            if st[k] and h[k].min()>fl[0]:fl=[h[k].min(),k+'@%.2f'%o['t']]
            if prev and st[k] and prev[2][k]:
                m=(h[k]<.012)&(prev[1][k]<.012);cur[k]+=np.linalg.norm((qs[k]-prev[0][k])[m]+np.array([0,0,v/60]),axis=1).mean() if m.sum()>3 and not v else (np.linalg.norm(((qs[k]-prev[0][k])[m]+np.array([0,0,v/60]))[:,[0,2]],axis=1).mean() if m.sum()>3 else 0);slip=max(slip,cur[k])
            else:cur[k]=0.
        if prev:
            for i in range(NJ):
                a=np.degrees(np.arccos(np.clip((np.trace(prev[3][i][:3,:3].T@o['M'][i][:3,:3])-1)/2,-1,1)))
                if a>turn[0]:turn=(a,NAMES[i]+'@%.2f'%o['t'])
        prev=(qs,h,st,o['M'])
    body=min((lambda q:(q[:,1]-G(q[:,0],q[:,2])).min())(skin(o['M'],False)) for o in fr[::2]+[fr[-1]]);q=skin(fr[-1]['M'],False);end=(q[:,1]-G(q[:,0],q[:,2])).min()
    fx=[o['info'][k]['flex'] for o in fr for k in PAD];sh=max([o['info'][k]['short']*(o['limb'][k][5]>.98) for o in fr for k in PAD])
    return dict(格=n,滑cm=round(slip*100,1),掌最低mm=round(lo*1000,1),踩地懸空mm=round(fl[0]*1000,1),全身最低mm=round(body*1000,1),末格最低mm=round(end*1000,1),單格轉度=round(turn[0],1),在=turn[1],肘膝度=f'{min(fx):.0f}~{max(fx):.0f}',踩地搆不到mm=round(float(sh)*1000,1))
if __name__=='__main__':
    P,N=skin(np.stack([np.eye(4)]*NJ));print('原姿勢手腳互穿 mm',{k:round(hand_pen(P,N,k)[0]*1000,1) for k in LIMB})
    for nm in (sys.argv[1:] or ORDER):
        for sl in SL:
            fr,v,lp=get(nm,sl);s=stats(fr,v,slope_fn(*sl)[1] if sl else None)
            if sl is None:p=pen(fr,1);s['互穿mm']=round(p[0]*1000,1);s['處']=p[1:]
            print(nm,sl or '平地',json.dumps(s,ensure_ascii=False,default=str),flush=True)
