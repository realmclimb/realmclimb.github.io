"""貫虹突離線求解。輸入 capture.py 的 clips{m,f}.json.gz 和 skill_cap.py 的 a/gs{m,f}.json.gz。
架勢由 9249a6ef 的 cross.mjs 從 Sword_Idle 取樣。位移只由遊戲帶，這裡的髖位移為局部重心。
python -B gs_lunge.py 工作目錄 輸出.json 格圖目錄
"""
from skill_pose import *
from skill_gs import knee0
from scipy.spatial.transform import Slerp

def motion(A, src):
    d=json.load(gzip.open(src/f'clips{A.sex}.json.gz'))
    clip=d['clips']['MH_THRUST']
    samples=clip['frames']
    # 原生突刺的轉肩與送胸，保留左腳領先的雙手劍下盤。
    def sample(b):
        j=d['bones'].index('mixamorig'+b)
        return Slerp(np.linspace(0,1,len(samples)),Rotation.from_matrix([ras.unit(ras.M4(f[j]))[:3,:3] for f in samples]))
    source={b:sample(b) for b in ('Spine','Spine1','Spine2')}
    kl,kr=knee0(A,'L'),knee0(A,'R')
    keys={
      'hip':[(0,(0,0,0)),(5,(0,-.065,-.04)),(10,(0,.015,.02)),(14,(0,.048,.067)),(20,(0,-.056,.233)),(23,(0,-.096,.226)),(30,(0,-.045,.06)),(39,(0,0,0))],
      'footL':[(0,(0,0,0)),(5,(0,.03,-.14)),(10,(0,.16,-.05)),(15,(0,.19,.16)),(20,(0,0,.11)),(26,(0,0,.11)),(30,(0,.073,.065)),(34,(0,0,0))],
      'footR':[(0,(0,0,0)),(5,(-.07,.014,-.12)),(10,(-.15,.06,-.32)),(16,(-.14,.12,-.4)),(20,(-.14,.045,-.24)),(24,(-.09,.018,-.04)),(28,(0,0,0))],
      'ballR':[(0,(0,0)),(6,(-45,24)),(12,(-75,53)),(19,(-66,48)),(24,(-36,22)),(28,(0,0))],
      'ballL':[(0,(0,0)),(7,(0,21)),(15,(0,-9)),(20,(0,0))],
      'kneeL':[(0,kl),(8,.85),(21,.71),(39,kl)],
      'kneeR':[(0,kr),(9,.16),(21,.23),(32,kr)],
      'phase':[(0,0),(6,.23),(13,.43),(20,.66),(26,.84),(39,1)],
      'mix':[(0,0),(6,.48),(20,.54),(24,.68),(39,0)],
      'lean':[(0,0),(6,13),(13,38),(20,20),(24,27),(39,0)],
      'shrugR':[(0,(0,0)),(7,(-5,0)),(20,(44,16)),(39,(0,0))],
      'shrugL':[(0,(0,0)),(7,(12,0)),(20,(40,16)),(39,(0,0))],
      'drive':[(0,0),(6,.35),(11,.43),(19,1),(21,1),(25,.78),(39,0)]
    }
    C=Curves({k:[(i/60,v) for i,v in rows] for k,rows in keys.items()},.65,soft=0)
    W0=A.W0
    start=E.palm(W0['RightHand'],'R')
    axis=W0['RightHand'][:3,2]
    def torso(A,W,*args):
        for b,track in source.items():
            ref=Clip.mix(Rotation.from_matrix(W0[b][:3,:3]),track(C('phase',t)),C('mix',t))
            E.bend(A,W,b,E.tip(C('lean',t)*(.45 if b=='Spine' else 1 if b=='Spine2' else .75))@ref.as_matrix()@W[b][:3,:3].T)
        E.bend(A,W,'Head',W0['Head'][:3,:3]@W['Head'][:3,:3].T)
    Ws=[];Q=[]; solvers=[]
    # 雙手共用一條劍軸。腕角留插值餘裕，碰撞求解先用膠囊，
    # 驗收改用穿戴實際髮型、握拳後的蒙皮與 GS1 網格。
    from scipy.optimize import least_squares
    from skill_body import frames
    ready=frames(A,'','GS_CRAG',False)[0]
    prep=E.angles(ready,A.sex)
    for i in range(40):
        t=i/60
        W=body(A,C,t,torso)
        Ws.append(W)
        k=C('drive',t)
        u=min(1,k/.35)
        v=max(0,(k-.35)/.65)
        target=(1-u)*start+u*((1-v)*np.array([-.26,.72,.32])+v*np.array([-.125,.61,.625]))
        direction=E.nz((1-u)*axis+u*((1-v)*np.array([.025,.12,1])+v*np.array([.035,.075,1])))
        thrust=float(np.interp(i,[0,10,12,17,19,22,26,30,39],[0,0,.12,.85,1,1,.45,0,0]))
        target=target*(1-thrust)+np.array([-.09,.74,.69])*thrust
        direction=nz(direction*(1-thrust)+np.array([.063,.08,1])*thrust)
        field=E.Body(W,.062)
        funcs=[E.wrists(W,s) for s in 'LR']
        def solve(seed,reg=.006,funcs=funcs,field=field,W=W,direction=direction,target=target,u=u,v=v,i=i,thrust=thrust):
            x0=np.array([seed[s][a] for s in 'LR' for a in KEYS])
            def res(X):
                (l,le),(r,re)=[f(x) for f,x in zip(funcs,np.hsplit(X,2))]
                def point(h,s):
                    return h[:,:3,3]+h[:,:3,:3]@(E.PALM*(s,1,1))
                pr,pl=point(r,-1),point(l,1)
                a=r[:,:3,2]
                points=np.stack((pr-.31*a,pr-.24*a,pr,pl,l[:,:3,3],r[:,:3,3],le,re,(le+l[:,:3,3])/2,(re+r[:,:3,3])/2),1)
                avoid=field.push(points.reshape(-1,3)).reshape(len(X),-1)
                dist=np.linalg.norm(pr[:,None]+a[:,None]*np.arange(.1,.85,.1)[None,:,None]-(W['Head']@np.array([0,.14,0,1]))[:3],axis=2)
                return np.column_stack((
                    55*(pl-pr+.142*a),
                    (2.3+1.8*u+52*thrust)*(a-direction),
                    .68*(l[:,:3,2]-a),
                    (5+19*thrust)*(pr-target),
                    21*avoid,
                    7*np.minimum(0,dist-.29),
                    (pr[:,0]+a[:,0]*1.393-.002-.016*np.clip(i-20.4,-3,3))*v**6*24,
                    reg*(X-x0),
                    24*np.minimum(0,pr[:,1]-.77+.19*v+.02*u),
                    22*np.minimum(0,pr[:,1]-.31*a[:,1]-.582+.29*u**4),
                    17*np.minimum(0,pr[:,2]-.27-v*.30),
                    .045*(1-thrust)*v**4*np.maximum(0,X[:,10]-25),
                    10*np.maximum(0,pr[:,0]+.195*u-.10*v),
                    22*np.maximum(0,pr[:,0]-.31*a[:,0]+.123-.08*v)*u
                ))
            def jac(x):
                y=res(x+np.vstack([np.zeros(14),np.eye(14)*.001]))
                return (y[1:]-y[0]).T*1000
            lo=np.array([-83,-55,-95,4,-82,-18.4,-18.4]*2)
            hi=np.array([89,95,110,140,95,18.4,18.4]*2)
            lo[4]=-64 if A.sex=='f' else -80
            hi[8]=160
            lo[11]=-170
            fit=least_squares(lambda x:res(x[None])[0],np.clip(x0,lo,hi),jac=jac,bounds=(lo,hi),max_nfev=30)
            return {s:dict(zip(KEYS,x)) for s,x in zip('LR',fit.x.reshape(2,7))}
        from skill_gs import HOLD
        a=np.clip(k/.4,0,1)**1.8
        base={s:{x:(1-a)*A.q0[s][x]+a*HOLD[A.sex]['q'][s][x] for x in KEYS} for s in 'LR'}
        q=solve(base)
        if 12<=i<=25:
            base={s:dict(zip(KEYS,row)) for s,row in zip('LR',[(6,24,60,75,-65,17,-6),(84,128,42,70,-169,17,17)])}
            q=solve(base)
        Q.append(q);solvers.append(solve)
    # 將起手、回收的腕肘動作分配到相鄰格，再把兩手約束回劍柄。
    anchors=[0,2,8,12,16,20,24,29,37,39]
    Q[37]=Q[2]
    Q[24]=Q[20];Q[29]=Q[12];Q[0]=Q[39]=prep
    X=PchipInterpolator(anchors,[[Q[i][s][a] for s in 'LR' for a in KEYS] for i in anchors])(np.arange(40))
    for sigma,reg in [(1.4,.042),(1.7,.029)]:
        X=gaussian_filter1d(X,sigma,axis=0,mode='nearest')
        Q=[fn({s:dict(zip(KEYS,z)) for s,z in zip('LR',x.reshape(2,7))},reg) for fn,x in zip(solvers,X)]
        X=np.array([[q[s][a] for s in 'LR' for a in KEYS] for q in Q])
    # 頭尾貼回指定架勢，掌根多留一點淨空。
    for i in (0,39):
        Q[i]=solvers[i](prep,.092)

    F=[E.put(w,q,A.sex) for w,q in zip(Ws,Q)]

    # 命中前把重心送到前腳上，煞停時順勢把肩帶回。
    for i,w in enumerate(F):
        pitch=np.interp(i,[0,7,12,16,20,23,28,39],[0,0,4,4,2,4,0,0])
        E.bend(A,w,'Spine',E.tip(pitch))
        E.bend(A,w,'Neck',E.tip(-pitch*.75))
        # 肩線當共同轉軸，讓女角起手從腿前繞過，兩手的相對位置不變。
        if A.sex=='f' and i<3:
            ax=E.nz(w['LeftShoulder'][:3,3]-w['RightShoulder'][:3,3])
            turn=Rotation.from_rotvec(ax*np.radians([-4,-8,-3][i])).as_matrix()
            for side in ('Left','Right'):
                E.bend(A,w,side+'Shoulder',turn)
        # 回架勢先由後腳承重。原站姿後靴比前靴高約 4 cm，不能直接用它換腳。
        # 上身握點已求好，僅重算髖以下的二節鏈。
        if 23 < i < 39:
            lower = np.interp(i,[23,24,25,26,27,28,34,36,39],
                              [0,.018,.035,.044,.044,.039,.039,.025,0])
            goal = w['RightFoot'][:3,3].copy()
            goal[1] -= lower
            E.leg(A,w,'R',goal,w['RightLeg'][:3,3]-w['RightUpLeg'][:3,3],w['RightFoot'][:3,:3])
        if A.sex=='m' and 0 < i < 8:
            goal = w['LeftFoot'][:3,3].copy()
            goal[1] += np.interp(i,[0,2,4,6,8],[0,.012,.017,.010,0])
            E.leg(A,w,'L',goal,w['LeftLeg'][:3,3]-w['LeftUpLeg'][:3,3],w['LeftFoot'][:3,:3])
    # 收劍時左掌沿柄往護手滑，避開柄尾鼓起處。
    if A.sex=='m':
        for i,advance in [(35,.004),(36,.017),(37,.028),(38,.016)]:
            w=F[i]
            r=w['RightHand']
            aim=E.palm(r,'R')-(.142-advance)*r[:3,2]
            def close(H):
                return np.r_[10*(E.palm(H['L'],'L')-aim),.22*(H['L'][:3,2]-w['LeftHand'][:3,2])]
            fixed,_=E.solve(w,A.sex,E.angles(w,A.sex),'L',close,keep=.045,limit={**FREE,'d':(-18.5,18.5),'e':(-18.5,18.5)})
            F[i]=E.put(w,fixed,A.sex)
    return F

def generate(src,out):
    import skill_pose
    for sex in 'mf':
        A=Actor(src/'a','gs',sex)
        from lunge_fit import fit
        # 先量化一次，再按成品的局部旋轉與骨盆位置做蒙皮約束。
        rows=[local(A,w) for w in motion(A,src)]
        parts=json.loads((HERE.parents[2]/'c/skill020.json').read_text())['parts']
        R=[(1e4*smooth_quats([q[b] for q,h in rows],0)).round() for b in parts]
        rest=local(A,A.W0)[0]
        seed=[world(A,{**rest,**{b:r[i] for b,r in zip(parts,R)}},(h*1e4).round()*1e-4)
              for i,(q,h) in enumerate(rows)]
        F=fit(A,seed,src/'a')
        np.save(src/'a'/f'GS_LUNGE_{sex}.npy',[[W[b] for b in A.bones] for W in F])
    skill_pose.CLIPS={'GS_LUNGE':('gs',.65)}
    skill_pose.export(src/'a',out)
    place_feet(src,out)

def place_feet(src,out):
    # 上身解算使用原始錄影座標，輸出時將骨盆和足底還原到正式片段座標。
    from sole_height import ground, reader, floor, sole_fn
    data=json.loads(Path(out).read_text())
    for sex in 'mf':
        A=Actor(src/'a','gs',sex)
        get=reader(A,data,'GS_LUNGE')
        delta=ground(A)
        height=sole_fn(A)
        ref=height(floor(A))
        clip=data['clips']['GS_LUNGE'][sex]
        for i in range(40):
            w=get(i)
            for b in A.bones: w[b][1,3]+=delta
            clip['hips'][3*i+1]=round(w['Hips'][1,3]*10000)
            for j,n in enumerate(['Left','Right']):
                y=height(w)[j]-ref[j]
                plant=(20<=i<=26 or i>=34) if j==0 else i>=28
                lift = np.interp(i,[22,24,25,26,27,28],[0,20,23,22,9,0]) if j==1 else 0
                if not plant and y>=lift: continue
                goal=w[n+'Foot'][:3,3].copy()
                goal[1]+=(lift-y)*.001
                E.leg(A,w,'LR'[j],goal,w[n+'Leg'][:3,3]-w[n+'UpLeg'][:3,3],w[n+'Foot'][:3,:3])
                q=local(A,w)[0]
                for b in ['UpLeg','Leg','Foot']:
                    r=clip['rot'][data['parts'].index(n+b)]
                    v=q[n+b]
                    if np.dot(v,r[4*i:4*i+4])<0:v=-v
                    r[4*i:4*i+4]=(v*10000).round().astype(int).tolist()
    Path(out).write_text(json.dumps(data,separators=(',',':')))

# 先用與射線垂直的投影剔除整批測點都碰不到的面，再交原尺逐點判斷。
import skill_body
raw=skill_body.odd
def fast(P,V):
    keep=np.zeros(len(V),bool)
    for ray in skill_body.RAYS:
        a=np.cross(ray,[0.,1.,0.]);b=np.cross(ray,a)
        x=V@a;y=V@b
        keep|=(x.max(1)>=(P@a).min()-1e-9)&(x.min(1)<=(P@a).max()+1e-9)&(y.max(1)>=(P@b).min()-1e-9)&(y.min(1)<=(P@b).max()+1e-9)
    return raw(P,V[keep])

def check(A, data, dest):
    from sole_height import measure as soles
    soles(A,data,"GS_LUNGE",lambda t:(t==0 or 20<=t<=26 or t>=34,t==0 or t>=28))
    from skill_body import Audit
    from scipy.spatial.transform import Slerp
    from PIL import Image
    audit = Audit(A)
    assert len(audit.gear['trial-sword'])
    clip = data['clips']['GS_LUNGE'][A.sex]
    keys = np.arange(40)/60
    hips = np.array(clip['hips']).reshape(-1,3) / 10000
    tracks = {b:Slerp(keys,Rotation.from_quat(np.reshape(q,(-1,4)))) for b,q in zip(data['parts'],clip['rot'])}
    rest = local(A,A.W0)[0]
    def at(t):
        q = {b:fn(t).as_quat() for b,fn in tracks.items()}
        return world(A,{**rest,**q},np.array([np.interp(t,keys,x) for x in hips.T]))
    views = ['右前','左','後','上']
    frames = [0,5,10,15,20,24,30,39]
    sheet = Image.new('RGB',(340*len(frames),260*4))
    for j,v in enumerate(views):
        for k,i in enumerate(frames):
            im = picture(A,at(i/60),v,size=(340,260),text=f'{v} {i:02d}',dist=6.6 if v=='上' else 5.7,at=(0,.92,.46))
            sheet.paste(im,(340*k,260*j))
    sheet.save(dest/f'{A.sex}.jpg',quality=92)
    axis=lambda w: A.gear(w)['trial-sword'][:3,2]
    def tip(w):
        return (A.gear(w)['trial-sword']@np.array([0,0,1.402,1]))[:3]
    from scipy.optimize import brentq
    cross = brentq(lambda t:tip(at(t))[0],19/60,22/60)
    speed = max(np.degrees(np.arccos(np.clip(axis(at(i/60))@axis(at((i+1)/60)),-1,1))) for i in range(39))
    # 落腳後以前腳掌追蹤，髖與腳踝都用匯出值還原。世界位移在 .34 秒結束。
    plant = np.array([at(t)['LeftToeBase'][[0,2],3] for t in [.34,*keys[21:27]]])
    back = np.array([at(t)['RightToeBase'][[0,2],3] for t in keys[28:35]])
    rear = np.max(np.linalg.norm(np.diff(back,axis=0),axis=1))*1000
    slip = np.max(np.linalg.norm(np.diff(plant,axis=0),axis=1))*1000
    print(A.sex,'過中線秒',cross,'劍尖',tip(at(.34)),'劍轉速',speed,'前腳滑動 mm',slip,'後腳',rear,flush=True)
    assert abs(cross-.34)*60<.5 and speed<=50 and max(slip,rear)<=6
    depth=Depth(A)
    cache={}
    for fps in (60,120,144):
        times = np.unique(np.r_[np.arange(int(.65*fps)+1)/fps,.34,.65])
        up = grip = wrist = 0
        failures = []
        for t in times:
            W=at(t)
            Q=E.angles(W,A.sex)
            wrist=max(wrist,*(abs(Q[s][x]) for s in 'LR' for x in 'de'))
            grip=max(grip,np.linalg.norm(np.cross(E.palm(W['LeftHand'],'L')-E.palm(W['RightHand'],'R'),W['RightHand'][:3,2]))*1000)
            if t not in cache:
                cache[t]=audit.frame(W)
                for part,(d,target) in depth(W).items():
                    failures.append((round(t*60,2),part,target,round(d*1000,2)))
            for part,(d,target) in cache[t].items():
                if '上臂' in part: up=max(up,d)
                else: failures.append((round(t*60,2),part,target,round(d,2)))
        print(A.sex,fps,len(times),len(failures),failures[:6],round(up,2),round(grip,2),round(wrist,2),flush=True)

        assert not failures and grip<=15 and wrist<=19.5

if __name__=='__main__':
    src,out,dest=map(Path,sys.argv[1:])
    dest.mkdir(exist_ok=True,parents=True)
    skill_body.odd=fast
    generate(src,out)
    for sex in 'mf':
        check(Actor(src/'a','gs',sex),json.loads(out.read_text()),dest)
