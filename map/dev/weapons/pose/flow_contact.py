"""從 7495f890 的片段重解，保留原步相、出手節奏、上臂與前臂。
python flow_contact.py skill_cap輸出目錄 原skill020.json 輸出.json
最後同步 skill_track.py TW_FLOW。
"""
from sole_height import *
from scipy.interpolate import PchipInterpolator

def ready(src,s):
    a=Actor(src,'tw',s)
    # cross.mjs 的角色根帶有站姿高度偏移。用同角色 GS_CRAG 固定地面換回遊戲座標。
    dy=ground(Actor(src,'gs',s))
    for m in a.W0.values():m[1,3]+=dy
    return a

def legs(a,w,sole,goal):
    for j,key in enumerate('LR'):
        n=E.SIDE[key][0]
        foot=w[n+'Foot']
        knee=w[n+'Leg'][:3,3]-w[n+'UpLeg'][:3,3]
        for _ in range(3):
            off=(goal[j]-sole(w)[j])*.001
            if abs(off)<.00002:break
            ankle=w[n+'Foot'][:3,3]+[0,off,0]
            E.leg(a,w,key,ankle,knee,foot[:3,:3])

def probes(a,ref):
    # 淡入時混到走跑片段，用腳掌外殼在各傾角的支撐點算下限。只保存少數頂點的局部加權座標。
    p,_,_,si,sw,B,inv=a.model.skin[0]
    out=[]
    for side,y in zip(('Left','Right'),ref):
        indices=[i for i,b in enumerate(B) if b.startswith(side) and ('Foot' in b or 'Toe' in b)]
        m=np.where(np.isin(si[np.arange(len(p)),sw.argmax(1)],indices))[0]
        wt=sw[m]/sw[m].sum(1)[:,None]
        pos=np.einsum('vkij,vj,vk->vki',np.array(inv)[si[m]],np.c_[p[m],np.ones(len(m))],wt)
        w=np.einsum('vkij,vkj->vi',np.array([a.W0[b] for b in B])[si[m]],pos)
        keep={int((w[:,:3]@[x,1,z]).argmin()) for x in np.arange(-.9,1,.25) for z in np.arange(-1.5,1.6,.13)}
        out.append([round(y*.001,6),[[[B[b],*q.round(6).tolist()] for b,q in zip(si[m[i]],pos[i]) if q[3]>0] for i in sorted(keep)]])
    return out

def solve(src,j,s):
    a=ready(src,s)
    c=j['clips']['TW_FLOW'][s]
    at=reader(a,j,'TW_FLOW')
    sole=sole_fn(a)
    # 原設計支撐時段與離地弧線。高度以蒙皮後靴底計，避免翻腳時鞋尖入土。
    lift=[PchipInterpolator([0,1.32,3,7,10,13,13.92,37],[0,0,16,51,27,7,0,0]),
          PchipInterpolator([0,2.4,4,9,14,19,22,24,37],[0,0,11,20,21,26,15,0,0])]
    ref=sole(a.W0)
    c["soles"]=probes(a,ref)
    for i in range(len(c['hips'])//3):
        w=at(i)
        # 跨到最遠處時髖跟著前送，減小兩格間膝蓋旋轉量造成的下沉。
        sink=np.exp(-((i-13.25)/1.8)**2)
        d=np.array([0,-.018,.048])*sink
        for b in w:
            w[b][:3,3]+=d
        for side in 'LR':
            n=E.SIDE[side][0]; foot=w[n+'Foot']
            E.leg(a,w,side,foot[:3,3]-d,w[n+'Leg'][:3,3]-w[n+'UpLeg'][:3,3],foot[:3,:3])
        c['hips'][3*i:3*i+3]=np.rint(w['Hips'][:3,3]*1e4).astype(int).tolist()
        bias=[4.1 if i in (14,15) else 0,2.2 if i in (1,2) else 0]
        legs(a,w,sole,ref+np.array([f(i) for f in lift])+bias)
        for k in 'LR':
            q=E.angles(w,s)[k]
            if abs(q['d'])>18.1:
                q['d']=np.clip(q['d'],-18.1,18.1)
                w[E.SIDE[k][0]+'Hand']=E.limb(w,q,k,s)[2]
        rot=local(a,w)[0]
        for b,row in zip(j['parts'],c['rot']):
            if not b.endswith(('Leg','Foot','Hand')):continue
            old=row[4*i:4*i+4]
            row[4*i:4*i+4]=np.rint(rot[b]*np.copysign(10000,rot[b]@old)).astype(int).tolist()

if __name__=='__main__':
    j=json.loads(Path(sys.argv[2]).read_text())
    for s in 'mf':solve(sys.argv[1],j,s)
    Path(sys.argv[3]).write_text(json.dumps(j,separators=(',',':'),ensure_ascii=False))
