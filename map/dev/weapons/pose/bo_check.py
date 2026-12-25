"""從交件 JSON 重新解碼。用 skill_body.Audit 的三射線與頭髮尺，另量足底、弦、箭。"""
from bo_skills import *
from skill_body import Audit
from types import SimpleNamespace

def items(a,w,m,t):
    b,o,d=arrow(a,w)
    count=sum(lo<=t<=hi for lo,hi in m['nock'])
    if not count:o=(b@[0,0,-.1945,1])[:3]
    ends=[(b@[0,j*.531,-.1945,1])[:3] for j in [-1,1]]
    tubes=[ras.tube(p,o,.0015) for p in ends]
    for i in range(count):
        v=E.nz(d+.018*(i-(count-1)*.5)*b[:3,0])
        tubes.extend([ras.tube(o,o+v*.55,.004),ras.tube(o+v*.54,o+v*.58,.012,0)])
    return tubes,count,d

def read(a,path):
    data=json.loads(Path(path).read_text())
    c=next(iter(data['clips'].values()))[a.sex]
    base=local(a,a.W0)[0]
    r=[np.array(x).reshape(-1,4)*1e-4 for x in c['rot']]
    rows=[({**base,**dict(zip(data['parts'],q))},h) for q,h in zip(zip(*r),np.array(c['hips']).reshape(-1,3)*1e-4)]
    return data['motion'],lambda t:interp(a,rows,min(60*t,len(rows)-1))

def check(src,path,sex,preview=False):
    a=setup(src,sex);m,at=read(a,path)
    # 把完整弓身、兩段弦和箭分別交給同一把武器尺，保留所有頂點。
    audit=Audit(a)
    bow=next(q@l[:3,:3].T+l[:3,3] for q,_,_,g,l,_ in a.model.rigid if g=='trial-bow')
    audit.gear={'trial-sword':bow}
    audit.A=SimpleNamespace(model=a.model,gear=lambda w:{'trial-sword':a.gear(w)['trial-bow'],'trial-right':np.eye(4),'trial-left':np.eye(4)})
    cache={}
    for hz in ([60] if preview else [60,120,144]):
        bottom=[]
        hits=[];wr=[];ground=[];z=[];draw=[];steps=[];up=[]
        times=np.unique(np.round(np.r_[np.arange(0,m['dur'],1/hz),m['shots'],m['dur']],8))
        for t in times:
            w=at(t)
            bottom.append(soles(a,w))
            tubes,n,d=items(a,w,m,t)
            if n:z.append(d[2]);draw.append(np.linalg.norm(d))
            steps.append([w[s+b][:3,3] for s in ('Left','Right') for b in ('Foot','ToeBase')])
            wr.extend(abs(q[k]) for q in E.angles(w,sex).values() for k in 'de')
            key=(n,*(v.tobytes() for b,v in w.items() if 'Hand' not in b or b.endswith('Hand')))
            if key not in cache:
                audit.gear['trial-right']=np.concatenate([u[0] for u in tubes[:2]])
                audit.gear['trial-left']=np.concatenate([u[0] for u in tubes[2:]]) if n else np.empty((0,3))
                h=a.model.build(w,{})[0][:,1].min()*1000
                cache[key]=h,audit.frame(w)
            h,errors=cache[key];ground.append(h)
            for k,(depth,part) in errors.items():
                if '上臂' in k:up.append(depth)
                else:hits.append((round(float(t)*60,2),{'劍':'弓','右刀':'弦','左刀':'箭'}.get(k,k),str(part),round(float(depth),1)))
        foot=np.array(steps)
        if 'landing' in m:
            import subprocess
            script="""import {startCast,stepCast} from '../../game/skill_rules.mjs'
const me={X:0,Y:0,head:0}, c=startCast('bowHop',{me,d:{atkSpeed:1}})
const world={me,shots:[],zones:[],enemies:()=>[],move(d,yaw){me.Y+=d*Math.cos(yaw)}}
let last=0
console.log(JSON.stringify(JSON.parse(process.argv[1]).map(t=>{
  stepCast(c,t-last,world); last=t; return me.Y
})))"""
            y=json.loads(subprocess.check_output(['node','--input-type=module','-e',script,json.dumps(times.tolist())],cwd=HERE))
            foot[:,:,2]+=np.array(y)[:,None]
        move=np.linalg.norm(np.diff(foot[:,:,[0,2]],axis=0),axis=2)*1000
        # 原弓架勢逐腳比，包含蹬地前與落地後。起跳後也不可往下穿地。
        on=(times[:,None]>=m.get('landing',[0,0]))|(times[:,None]<=m.get('takeoff',0))
        delta=(np.array(bottom)-soles(a,a.W0))*1000
        error=(np.abs(delta)*on).max(0)
        print('逐腳誤差 mm',error.round(3),'世界最低 mm',np.round(np.min(bottom,axis=0)*1000,3))
        if error.max()>5 or delta.min() < -5:raise SystemExit(1)
        if 'landing' in m:
            # 空中不算支撐。每腳自落地格開始，踝與趾都要釘住。根位移於 .30 秒停止。
            start=np.repeat(m['landing'],2)
            contact=(delta<=5)|on
            slip=move[np.repeat(contact[1:]&contact[:-1],2,axis=1)].max()
            print('正式位移 m',round(y[-1],3),'第 5 格鞋底升高 mm',delta[np.argmin(abs(times-5/60))].round(2),'滑步 mm',round(slip,3))
            if abs(y[-1]+5)>1e-5:raise SystemExit(1)
            planted=np.array(ground)[times>=min(start)]
            print('落地離地 mm',round(min(planted),2),round(max(planted),2))
        else:slip=move.max()
        np.set_printoptions(suppress=True,linewidth=210)
        print(Path(path).stem,sex,hz,len(times),len(hits),np.round([max(wr),min(ground),max(ground),slip,min(z),max(draw),max(up,default=0)],3),hits[:6],flush=True)
        if hits or max(wr)>19.5 or min(z)<=0 or max(draw)>.58 or slip>6:raise SystemExit(1)

if __name__=='__main__':check(*sys.argv[1:])
