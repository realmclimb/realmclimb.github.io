"""弓技離線求解。輸入 e112e3bf 只取 Sword_Idle 的 bo{m,f}.json.gz。
輸出獨立 60 Hz 骨架、搭箭區間與精確放箭秒數，無判定或遊戲接線。
"""
from skill_pose import *
from scipy.optimize import least_squares

PLANS = {}
HOOK = [-.046,.092,.004,1]
REST = [.038,.076,0,1]

def setup(src,sex):
    a=Actor(src,'bo',sex)
    w=a.W0
    g=a.d['frames'][0]['gear']
    a.grips={k:np.linalg.inv(w[b])@ras.unit(ras.M4(g[k])) for k,b in [('trial-bow','LeftHand'),('trial-bag','Spine2')]}
    a.gear=lambda w:{'trial-bow':w['LeftHand']@a.grips['trial-bow'],'trial-bag':w['Spine2']@a.grips['trial-bag']}
    return a

def arrow(a,w):
    bow=a.gear(w)['trial-bow']
    tail=(w['RightHand']@HOOK)[:3]
    return bow,tail,(bow@REST)[:3]-tail

def arms(a,pose,cant=47):
    if pose=='idle':return a.W0
    w=E.lean(a,a.W0,-10,2)
    for joint,angle in [('Spine',-10),('Spine1',-8),('Neck',-13),('Head',13)]:E.bend(a,w,joint,E.rz(angle))
    # 左手固定弓把與箭台，右手以勾弦點為目標。角度順序照 arm.read。
    aim=np.array([-.177,.881,.51])
    if pose=='anchor':aim=np.array([-.158,1.065,.46])
    tilt=E.rz(cant)
    L=[30,36,-30,32,35,10,-6]
    R=[15,49,44,99,-58,4,12]
    out={}
    for side,start in [('L',L),('R',R)]:
        left=side=='L'
        if pose=='fetch' and not left:
            # 回手取箭時，鎖骨先抬起向後帶，避免把扭角全壓在上臂。
            base=w.copy()
            J=json.loads((HERE.parents[2]/f'cc/base_{a.sex}.json').read_text())
            rest=next(n['rotation'] for n in J['nodes'] if n['name'].endswith('RightArm'))
            rest=Rotation.from_quat(rest).as_matrix()
            target=(a.gear(w)['trial-bag']@[0,.093,0,1])[:3]
            def grab(x,apply=False):
                y=base.copy()
                E.bend(a,y,'RightShoulder',Rotation.from_rotvec(x[7:],degrees=True).as_matrix())
                u,v,h=E.limb(y,dict(zip(a.q0[side],x[:7])),side,a.sex)
                off=Rotation.from_matrix(rest.T@y['RightShoulder'][:3,:3].T@u[:3,:3])
                q=off.as_quat(canonical=True)
                twist=-2*np.degrees(np.arctan2(q[1],q[3]))
                if apply:return y
                return np.r_[((h@HOOK)[:3]-target)*160,(x[:7]-[-12,78,15,79,-47,0,0])*.022,
                             x[7:]*.042,max(0,np.degrees(off.magnitude())-103),max(0,twist-28,-81-twist),max(0,v[0,3]+.18)*24]
            x=least_squares(grab,[-30,86,-20,69,-30,0,0,0,0,0],
                            bounds=([-80,0,-120,20,-110,-17,-17,-42,-42,-42],[70,158,105,107,95,17,17,42,42,42]),max_nfev=90).x
            w=grab(x,True)
            out[side]=dict(zip(a.q0[side],x))
            continue
        def err(x):
            m,e=fn(x[None])
            if left:
                b=m[0]@a.grips['trial-bow']
                z=np.r_[((b@REST)[:3]-aim)*110,(b[:3,2]-tilt[:,2])*10,(b[:3,1]-tilt[:,1])*9]
            else:
                target=aim-[0,0,{'short':.37,'anchor':.552,'snap':.51,'full':.48,'nock':.25}[pose]]
                z=((m[0]@HOOK)[:3]-target)*110
            return np.r_[z,(x-start)*.029]
        fn=E.wrists(w,side)
        x=least_squares(err,start,bounds=([-38,-35,-48,12,-100,-18,-18],[85,130,100,110,100,18,18]),max_nfev=70).x
        out[side]=dict(zip(a.q0[side],x))
        if left:aim=((fn(x[None])[0][0]@a.grips['trial-bow'])@REST)[:3]
    return E.put(w,out,a.sex)

def interp(a,frames,t):
    i=min(len(frames)-2,int(t));f=t-i
    q,h=frames[i];r,j=frames[i+1]
    u=np.array(list(q.values()));v=np.array(list(r.values()))
    v*=np.where((u*v).sum(1)<0,-1,1)[:,None]
    theta=np.arccos(np.clip((u*v).sum(1),-1,1))
    b=u*((1-f)*np.sinc((1-f)*theta/np.pi))[:,None]+v*(f*np.sinc(f*theta/np.pi))[:,None]
    return world(a,dict(zip(q,b)),h+f*(j-h))

def plant(a,w,down,forward,heel=0):
    # 髖相對腳移動。以原膝蓋的投影為彎曲方向，腳趾為提踵軸。
    for b in w:w[b]=E.mat(np.eye(3),np.array([0,-down,forward]))@w[b]
    for s,n in [('L','Left'),('R','Right')]:
        h,k,f,t=[a.W0[n+b][:3,3] for b in ('UpLeg','Leg','Foot','ToeBase')]
        axis=E.nz(f-h)
        pole=k-h-axis*((k-h)@axis)
        rot=E.tip(heel if s=='R' else 0)
        if s=='R' and heel:
            # 支點在靴底前緣，低於趾骨。繞前緣轉，避免提踵把鞋尖壓入土裡。
            t=t+np.array([0,-.053,.066])
        E.leg(a,w,s,t+rot@(f-t),pole,rot@a.W0[n+'Foot'][:3,:3])

def soles(a,w):
    # 用同角色原弓架勢當固定基準，逐腳讀蒙皮靴底，不取片段第一格歸零。
    if not hasattr(a,'boots'):
        p,_,_,si,sw,bones,inv=a.model.skin[0]
        main=np.array(bones)[si[np.arange(len(p)),sw.argmax(1)]]
        a.boots=[]
        for side in ('Left','Right'):
            mask=np.isin(main,[b for b in bones if b.startswith((side+'Foot',side+'Toe'))])
            a.boots.append((np.c_[p[mask],np.ones(sum(mask))],si[mask],sw[mask]/sw[mask].sum(1)[:,None]))
    bones,inv=a.model.skin[0][-2:]
    y=np.array([w[b][1]@m for b,m in zip(bones,inv)])
    return np.array([np.einsum('vki,vi,vk->v',y[j],p,g).min() for p,j,g in a.boots])

def support(a,w,down,forward,kneel,heel):
    for b in w:w[b]=E.mat(np.eye(3),np.array([0,-down,forward]))@w[b]
    ref=soles(a,a.W0)
    for j,(s,n) in enumerate([('L','Left'),('R','Right')]):
        h,k,f,t=[a.W0[n+b][:3,3] for b in ('UpLeg','Leg','Foot','ToeBase')]
        axis=E.nz(f-h)
        pole=E.nz(k-h-axis*((k-h)@axis))
        rot=np.eye(3)
        if s=='R':
            pole=(1-kneel)*pole+kneel*np.array([-.28,-.54,.85])
            rot=E.tip(heel)
            t=t+np.array([0,-.053,.066])
        pos=t+rot@(f-t)
        for _ in range(4):
            E.leg(a,w,s,pos,pole,rot@a.W0[n+'Foot'][:3,:3])
            delta=ref[j]-soles(a,w)[j]
            if abs(delta)<.0001:break
            pos[1]+=delta

def curve(i,keys):
    return PchipInterpolator(*zip(*keys))(i)

def build(a,plan):
    times,keys=zip(*plan['poses'])
    poses={p:local(a,arms(a,p,plan.get("cant",47))) for p in set(keys)}
    F=[]
    for i in range(times[-1]+1):
        j=max(0,np.searchsorted(times,i)-1)
        u=(i-times[j])/(times[j+1]-times[j])
        w=interp(a,[poses[k] for k in keys[j:j+2]],u if plan is PLANS['BO_QUICK'] and 17<=i<=33 else u*u*(3-2*u))
        if plan is PLANS['BO_TRIPLE']:
            # 低架橫弓，先扭腰再轉正；三個短促後座各自回復。
            kick=float(curve(i,[(0,0),(17,0),(19,1),(22,0),(24,1),(27,0),(30,1),(35,0),(42,0)]))
            crouch,yaw,roll=curve(i,[(0,[0,0,0]),(7,[.064,19,17]),(12,[.104,26,35]),
                                    (17,[.119,0,40]),(28,[.126,0,42]),(34,[.082,-19,29]),(42,[0,0,0])])
            plant(a,w,crouch+.009*kick,-.2*crouch-.045*kick)
            E.bend(a,w,'Spine',E.ry(yaw-7*kick)@E.tip(3*crouch*10-10*kick))
            E.bend(a,w,'Spine2',E.rz(roll*.39+2*kick))
            E.bend(a,w,'Neck',E.ry(-.8*yaw)@E.rz(-roll*.21))
        if plan is PLANS['BO_PIERCE']:
            down,step,pitch=curve(i,[(0,[0,0,0]),(12,[.048,-.04,-4]),(24,[.078,-.073,-11]),
                                     (27,[.068,-.024,-2]),(32,[.081,.075,13]),(40,[.05,.036,7]),(51,[0,0,0])])
            plant(a,w,down,step)
            E.bend(a,w,'Spine',E.tip(pitch))
        if plan is PLANS['BO_HOP']:
            # 蹲、蹬、騰空。後腳先接地，前腳多留三格，再以屈膝吸收衝擊。
            u=np.clip(i/21,0,1)
            height=1.46*u*(1-u)*min(1,.31+.69*max(0,i-3)/6)
            down,twist,pitch=curve(i,[(0,[0,0,0]),(3,[.095,0,12]),(5,[0,0,-6]),
                (12,[.018,32,-12]),(18,[.012,9,1]),(21,[.016,0,6]),(25,[.127,0,14]),(36,[0,0,0])])
            support(a,w,down,0,0,0)
            E.bend(a,w,'Hips',E.ry(twist))
            clearance=curve(i,[(0,0),(3,15),(7,0),(25,0),(31,12),(36,0)]) if a.sex=='m' else 0
            E.bend(a,w,'Spine',E.tip(pitch-clearance)@E.ry(-.82*twist))
            lift=E.mat(np.eye(3),np.array([0,height,0]))
            for b in w:w[b]=lift@w[b]
            tuck=curve(i,[(0,0),(5,0),(12,1),(16,.56),(20,0),(36,0)])
            delay=curve(i,[(0,0),(15,0),(20,.094),(24,0),(36,0)])
            for side,n,last,sign in [('L','Left',24,1),('R','Right',21,-1)]:
                if 0<i<last:
                    foot=a.W0[n+'Foot']
                    goal=foot[:3,3]+np.array([.045*sign*tuck,height+.174*tuck+(delay if side=='L' else 0),.13*sign*tuck])
                    pole=w[n+'Leg'][:3,3]-w[n+'UpLeg'][:3,3]
                    E.leg(a,w,side,goal,pole,E.tip(22*tuck)@foot[:3,:3])
        if plan is PLANS['BO_CHARGE']:
            # 蓄力只動腰以上。滿弦循環和放箭段由同一格出入。
            pitch,shift=curve(i,[(0,[0,0]),(15,[-17,-5]),(35,[-8,3]),(62,[-2,0]),
                                 (72,[2,0]),(76,[2,0]),(80,[9,0]),(96,[0,0])])
            E.bend(a,w,'Spine',E.ry(shift)@E.tip(pitch))
            r=float(curve(i,[(0,0),(76,0),(80,1),(90,0),(96,0)]))
            E.bend(a,w,'RightShoulder',E.ry(-34*r))
            E.bend(a,w,'RightArm',E.ry(-21*r))
            E.bend(a,w,'LeftArm',E.tip(-6*r))
            E.bend(a,w,'Spine1',E.tip(float(curve(i,[(0,0),(76,0),(79,3),(87,0),(96,0)]))))
        if plan is PLANS['BO_BIND']:
            down,step,pitch,roll=curve(i,[(0,[0,0,0,0]),(10,[.03,.015,-3,9]),(22,[.066,.054,19,14]),
                (24,[.069,.055,20,15]),(30,[.077,.061,32,24]),(38,[.043,.035,12,12]),(45,[0,0,0,0])])
            plant(a,w,down,step)
            E.bend(a,w,'Spine1',E.tip(pitch)@E.rz(roll))
            E.bend(a,w,'Neck',E.tip(-.32*pitch))
        if plan is PLANS['BO_RAIN']:
            pitch=curve(i,[(0,0),(11,-6),(22,-66),(27,-80),(31,-81),(39,-6),(57,0)])
            lean=.21*pitch
            E.bend(a,w,'Spine1',E.tip(lean))
            for side in ('Left','Right'):
                E.bend(a,w,side+'Shoulder',E.tip((pitch-lean)*.55))
                E.bend(a,w,side+'Arm',E.tip((pitch-lean)*.45))
            E.bend(a,w,'Neck',E.tip(.39*pitch))
            if a.sex=='m':
                twist=curve(-pitch,[(0,0),(15,21),(48,21),(70,0),(81,0)])
                axis=E.nz(w['LeftHand'][:3,3]-w['LeftArm'][:3,3])
                keep=w['LeftHand'][:3,:3].copy()
                E.bend(a,w,'LeftArm',Rotation.from_rotvec(axis*twist,degrees=True).as_matrix())
                E.bend(a,w,'LeftHand',keep@w['LeftHand'][:3,:3].T)
                q=E.angles(w,a.sex)['L']
                for key in 'de':q[key]=np.clip(q[key],-18.7,18.7)
                hand=E.limb(w,q,'L',a.sex)[2]
                E.bend(a,w,'LeftHand',hand[:3,:3]@keep.T)
        if plan is PLANS['BO_EAGLE']:
            if a.sex=='m':
                E.bend(a,w,'Neck',E.rz(-curve(i,[(0,0),(22,0),(30,19),(35,9),(54,9),(62,0),(78,0)])))
                twist=curve(i,[(0,0),(23,0),(34,-19),(54,-19),(63,0),(78,0)])
                axis=E.nz(w['RightHand'][:3,3]-w['RightArm'][:3,3])
                keep=w['RightHand'][:3,:3].copy()
                E.bend(a,w,'RightArm',Rotation.from_rotvec(axis*twist,degrees=True).as_matrix())
                E.bend(a,w,'RightHand',keep@w['RightHand'][:3,:3].T)
                q=E.angles(w,a.sex)['R']
                for key in 'de':q[key]=np.clip(q[key],-18.6,18.6)
                hand=E.limb(w,q,'R',a.sex)[2]
                E.bend(a,w,'RightHand',hand[:3,:3]@keep.T)
            # 半跪拉滿，定住二十格。放箭後雙膝伸展、軀幹彈起，右肘往背後打開。
            crouch,step=curve(i,[(0,[0,0]),(12,[.48,.045]),(32,[1,.11]),(54,[1,.11]),
                                 (63,[.08,-.024]),(69,[.21,-.02]),(78,[0,0])])
            heel=curve(i,[(0,0),(37,0),(53,17),(56,17),(74,0),(78,0)])
            support(a,w,crouch*(.242 if a.sex=='m' else .273),step,crouch,heel)
            kick=float(curve(i,[(0,0),(54,0),(63,1),(65,.9),(77,0),(78,0)]))
            E.bend(a,w,'Spine',E.tip(-12*kick-(11.6 if a.sex=='m' else 7.6)*crouch))
            E.bend(a,w,'RightShoulder',E.ry(-62*kick))
            E.bend(a,w,'RightArm',E.ry(-37*kick))
            E.bend(a,w,'LeftArm',E.tip(-9*kick))
        if a.sex=='m' and plan.get('sole'):
            offset=-plan.get('lower',.0044)
            for b in w:w[b]=E.mat(np.eye(3),np.array([0,offset,0]))@w[b]
        F.append(w)
    return F

def pack(a,plan,parts):
    rows=[local(a,w) for w in build(a,plan)]
    enc=lambda q:np.rint(np.array(q)*1e4).astype(int).ravel().tolist()
    return dict(dur=plan['dur'],hips=enc([h for q,h in rows]),rot=[enc(smooth_quats([q[b] for q,h in rows],0)) for b in parts])

def export(src,name,path):
    parts=json.loads((HERE.parents[2]/'c/skill020.json').read_text())['parts']
    plan=PLANS[name]
    j=dict(fps=60,parts=parts,clips={name:{s:pack(setup(src,s),plan,parts) for s in 'mf'}},motion={k:v for k,v in plan.items() if k not in ('poses','lower')})
    if 'segments' in plan:
        # 三段使用同一份骨架；按住時的定格可從任意一輪切入 release。
        j['segments']={}
        for key,(start,end) in plan['segments'].items():
            j['segments'][key]={s:dict(dur=(end-start)/60,hips=c['hips'][start*3:end*3+3],
                rot=[q[start*4:end*4+4] for q in c['rot']]) for s,c in j['clips'][name].items()}
    Path(path).write_text(json.dumps(j,separators=(',',':'))+'\n')

PLANS['BO_QUICK']=dict(sole=True,dur=.8,shots=[.28,.58],nock=[[0,.28],[.55,.58]],poses=[
 (0,'idle'),(9,'nock'),(17,'short'),(25,'fetch'),(33,'nock'),(35,'short'),(39,'full'),(48,'idle')])

PLANS['BO_TRIPLE']=dict(lower=.002,cant=69,sole=True,dur=.7,shots=[.28,.37,.46],nock=[[0,.28],[0,.37],[0,.46]],poses=[
 (0,'idle'),(10,'nock'),(16,'short'),(18,'full'),(20,'short'),(23,'full'),(25,'short'),(28,'full'),(31,'short'),(42,'idle')])

PLANS['BO_PIERCE']=dict(dur=.85,shots=[.45],nock=[[0,.45]],poses=[
 (0,'idle'),(10,'nock'),(17,'short'),(26,'full'),(30,'full'),(38,'short'),(51,'idle')])

PLANS['BO_HOP']=dict(dur=.60,shots=[.30],nock=[[0,.30]],takeoff=0,landing=[24/60,21/60],poses=[
 (0,'idle'),(8,'nock'),(12,'short'),(18,'full'),(21,'full'),(27,'short'),(36,'idle')])

PLANS['BO_CHARGE']=dict(dur=1.60,shots=[1.26],nock=[[0,1.26]],holdMax=3,draw=[.25,1.2],
    segments={'raise':[0,72],'hold':[72,75],'release':[72,96]},upperRoot='Spine',
    poses=[(0,'idle'),(15,'nock'),(35,'short'),(72,'full'),(76,'full'),(80,'short'),(96,'idle')])

PLANS['BO_BIND']=dict(lower=.002,sole=True,dur=.75,shots=[.38],nock=[[0,.38]],poses=[
 (0,'idle'),(10,'nock'),(16,'short'),(22,'full'),(25,'full'),(30,'short'),(45,'idle')])

PLANS['BO_RAIN']=dict(sole=True,dur=.95,shots=[.45],nock=[[0,.45]],poses=[
 (0,'idle'),(9,'nock'),(14,'short'),(26,'full'),(29,'full'),(38,'short'),(57,'idle')])

PLANS['BO_EAGLE']=dict(cant=32,lower=.002,sole=True,dur=1.30,shots=[.90],nock=[[0,.90]],poses=[
 (0,'idle'),(12,'nock'),(23,'short'),(34,'anchor'),(54,'anchor'),(63,'short'),(66,'short'),(78,'idle')])

if __name__=='__main__':export(*sys.argv[1:])
