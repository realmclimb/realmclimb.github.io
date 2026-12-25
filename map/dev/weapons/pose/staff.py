"""輸入 e112e3bf 架勢與正式握點，從共用 skill_pose 工具目錄啟動。"""
from sole_height import *
from skill_gs import knee0
from scipy.interpolate import PchipInterpolator
from staff_fit import fit
from skill_body import Audit
import importlib

def actor(src,s):
    a=Actor(src,'st',s)
    ground(a)
    a.grip['trial-staff']=('R',E.mat(E.rx(-6),E.PALM*[-1,1,1]))
    return a

def clip(A,src,design):
    n,hit,dual,keys,steps,plant,pin,point=design
    g=A.gear(A.W0)['trial-staff']
    P=g[:3,3];D=g[:3,2];L=E.palm(A.W0['LeftHand'],'L')
    reset=(np.zeros(3),np.zeros(3),P,D,L,1)
    rows=[(0,*reset),*keys,(n,*reset)]
    def seq(k):return PchipInterpolator([r[0] for r in rows],[r[k] for r in rows])(np.arange(n+1))
    hips,chest,pr,z,pl,lock=map(seq,range(1,7))
    z/=np.linalg.norm(z,axis=1)[:,None]
    pose={'hip':list(enumerate(hips)),'spine':list(enumerate(chest)),'head':list(enumerate(-.55*chest)),**steps}
    for side in 'LR':pose['knee'+side]=[(0,knee0(A,side)),(n,knee0(A,side))]
    C=Curves(pose,n,soft=0,fine=1)
    F=[];q=A.q0
    for i in range(n+1):
        w=body(A,C,i)
        if i in (0,n):w=dict(A.W0)
        def goal(H):
            r=E.palm(H['R'],'R');l=E.palm(H['L'],'L')
            d=H['R'][:3,:3]@A.grip['trial-staff'][1][:3,2]
            return np.r_[r-pr[i],(d-z[i])*.44,l-pl[i],(l-r-d*((l-r)@d))*lock[i]]
        q,_=E.solve(w,A.sex,q,'LR',goal,keep=.067,rounds=14,limit={'p':(-135,110),'d':(-18,18),'e':(-18,18)})
        F.append(E.put(w,q,A.sex))
    t=np.arange(n+1)
    if n==84:
        # 向天、壓下分別以雙手提杖與前刺的肩肘路徑為初值。
        poses=[]
        for k in ('nova','ice'):
            j=json.loads(Path('c/st_'+k+'.json').read_text())
            poses.append(reader(A,j,'ST_'+k.upper()))
        for i,w in enumerate(F):
            t=np.interp(i,[0,12,24,42,50,56,64,76,84],[0,6,10,12,13,16,16,8,0])
            u=np.interp(i,[0,36,49,54,58,65,76,84],[0,4,14,19,21,23,29,36])
            v=np.interp(i,[45,52],[0,1])
            q,h=local(A,w)
            a,b=local(A,poses[0](t))[0],local(A,poses[1](u))[0]
            for name in q:
                if name.endswith(('Shoulder','Arm','Hand')):
                    q[name]=Slerp([0,1],Rotation.from_quat([a[name],b[name]]))(v).as_quat()
            F[i]=world(A,q,h)
    t=np.arange(n+1)
    if n==51 and hit==25 and A.sex=="f":
        # 使用男角同一條外旋支線，再按女角肩寬、握點與截面重解。
        srcm=json.loads((src/"ST_CHAINm.json").read_text())
        arm=srcm["clips"]["ST_CHAIN"]["m"]["rot"]
        for i,w in enumerate(F):
            q,h=local(A,w)
            for b,r in zip(srcm["parts"],arm):
                if b.startswith(("Right","Left")) and b.endswith(("Arm","Hand","Shoulder")):q[b]=np.array(r[4*i:4*i+4])*.0001
            F[i]=world(A,q,h)
    F=fit(A,F,src,(pr,z,pl,lock,np.isin(t,pin),np.isin(t,point)),dual)
    if (n,hit)==(51,25):importlib.import_module('st_chain').whip(A,F)
    height=sole_fn(A);ref=height(floor(A))
    for i,w in enumerate(F):
        for j,b in enumerate(('Left','Right')):
            delta=height(w)[j]-ref[j]
            if not plant(i)[j] and delta>0:continue
            target=w[b+'Foot'][:3,3].copy();target[1]-=delta*.001
            E.leg(A,w,'LR'[j],target,w[b+'Leg'][:3,3]-w[b+'UpLeg'][:3,3],w[b+'Foot'][:3,:3])
    return F

def generate(name,src,sex,design):
    A=actor(src,sex)
    F=clip(A,src,design)
    rows=[local(A,W) for W in F]
    parts=json.loads((HERE.parents[2]/'c/skill020.json').read_text())['parts']
    pack=lambda a:(np.asarray(a)*1e4).round().astype(int).ravel().tolist()
    c=dict(dur=(len(F)-1)/60,hips=pack([h for q,h in rows]),rot=[pack(smooth_quats([q[b] for q,h in rows],0)) for b in parts])
    j=dict(fps=60,parts=parts,clips={name:{sex:c}})
    (src/(name+sex+'.json')).write_text(json.dumps(j))
    print(name,sex,flush=True)

if __name__=='__main__':
    key,src,sex=sys.argv[1:];src=Path(src)
    design=importlib.import_module(key).design
    generate(key.upper(),src,sex,design)
    if key=='st_meteor' and sex=='m':
        # 左臂預先分攤補插最遠點的軸向外偏，手腕局部角不變。
        path=src/'ST_METEORm.json'
        data=json.loads(path.read_text())
        a=actor(src,sex);get=reader(a,data,'ST_METEOR');w=get(51.5)
        point=E.palm(w['LeftHand'],'L');g=a.gear(w)['trial-staff']
        off=point-g[:3,3];shift=.32*(g[:3,2]*(g[:3,2]@off)-off)
        b='LeftArm';rot=data['clips']['ST_METEOR']['m']['rot'][data['parts'].index(b)]
        for i in (51,52):
            w=get(i)
            r=E.palm(w['LeftHand'],'L')-w[b][:3,3]
            adjust=Rotation.from_rotvec(np.cross(r,shift)/(r@r))
            q=Rotation.from_matrix(w['LeftShoulder'][:3,:3].T@adjust.as_matrix()@w[b][:3,:3])
            rot[i*4:4*i+4]=(q.as_quat()*1e4).round().astype(int).tolist()
        path.write_text(json.dumps(data))
