"""破空巨刃。參數依序為 skill_cap.py 角色目錄、cross.mjs 的 MH_HV 目錄、輸出 JSON。"""
from skill_pose import *
from scipy.interpolate import PchipInterpolator
from scipy.spatial.transform import Slerp
from skill_gs import knee0

def curve(keys):
    return PchipInterpolator(*zip(*keys))

def steer(A,W,b,target,factor=1):
    r=Rotation.from_matrix(target @ W[b][:3,:3].T)
    E.bend(A,W,b,Rotation.from_rotvec(factor*r.as_rotvec()).as_matrix())

def solve(A,path):
    from skill_body import frames
    # MH_HV 的軀幹前傾與側傾，扭身角度另做。手臂使用同系重擊的雙手握柄姿勢。
    src=json.loads(path.read_text())
    base=[{b:ras.unit(ras.M4(m)) for b,m in zip(src['names'],f['W'])} for f in src['res'][0]['F']]
    spine=Rotation.from_matrix([w['Spine2'][:3,:3] for w in base]).as_euler('YXZ',degrees=True)
    heavy=curve(list(enumerate(spine)))
    rows=[local(A,W)[0] for W in frames(A,'','GS_CRAG',False)]
    arms=[s+b for s in ('Left','Right') for b in ('Shoulder','Arm','ForeArm','Hand')]
    tracks={b:Slerp(range(len(rows)),Rotation.from_quat([q[b] for q in rows])) for b in arms}
    clock=curve([(0,0),(6,1),(17,6),(32,14),(50,34),(60,54),(63,60),(66,65),(70,70),(74,77),(80,90),(87,100)])
    route=curve([(0,0),(6,1.2),(18,8),(37,17),(60,21),(62,18.5),(64,14.6),(66,9),(70,5),(74,4),(87,0)])
    T0=Rotation.from_matrix(A.W0['Spine2'][:3,:3]).as_euler('YXZ',degrees=True)
    chest=curve([(0,T0),(15,(-53,23,4)),(35,(-72,28,-6)),(60,(-76,29,-20)),
                 (63,(-44,24,-9)),(66,(23.2 if A.sex=="m" else 22,32,7)),(70,(50,49,6)),(76,(21,32,0)),(87,T0)])
    pose={
      'hip':[(0,(0,0,0)),(25,(-.022,-.037,-.024)),(60,(-.05,-.113,-.055)),
             (66,(.008,-.036,.075)),(70,(.025,-.078,.12)),(78,(.014,-.049,.056)),(87,(0,0,0))],
      'hipRot':[(0,(0,0,0)),(11,(6,12,-4)),(60,(-14,-5,2)),(66,(49,12,-6)),(70,(66,6,-7)),(87,(0,0,0))]}
    # 離地後才送腳，著地前先停止水平移動。
    height=curve([(0,0),(60,0),(63,.092),(66,0),(76,0),(77,.021),(81,.051),(85,.021),(86,0),(87,0)])
    reach=curve([(0,0),(61,0),(65,1),(77,1),(85,0),(87,0)])
    pose['footL']=[(i,(.032*reach(i),height(i),.142*reach(i))) for i in range(88)]
    k=knee0(A,'R')
    pose['kneeR']=[(0,k),(55,.42),(70,.26),(87,k)]
    k=knee0(A,'L')
    pose['kneeL']=[(0,k),(8,k),(19,.48),(32,.42),(58,.42),(65,-.05),(72,.36),(79,-.24),(87,k)]
    C=Curves(pose,87,soft=0,fine=1)
    # 由 9249a6ef 架勢與雙手重擊起手間的補插求得。右鎖骨、右上臂、
    # 左鎖骨、左上臂的局部旋轉向量（弧度），防止混合期間左掌短暫離柄。
    correction={
        'm':[(.006468,-.011290,-.002101),(-.008159,-.002741,.011510),
             (.015093,.001845,.005453),(.005212,-.017312,.009823)],
        'f':[(.003220,-.009991,-.007220),(-.003276,-.007254,.000222),
             (.010667,-.000935,.010798),(.014366,-.024417,-.003841)]
    }[A.sex]
    out=[]
    for i in range(88):
        W=body(A,C,i)
        if i in (0,87): W=dict(A.W0)
        yaw,pitch,roll=chest(i)
        _,bend,lean=heavy(float(clock(i)))
        weight=np.sin(np.pi*i/87)**.65
        pitch+=weight*(bend-32)*.48
        roll+=weight*lean*.38
        tremor=(i/60)**3 if i<=60 else 0
        pitch+=.58*tremor*np.sin(i*.94)
        roll+=.42*tremor*np.sin(i*1.17)
        R=Rotation.from_euler('YXZ',[yaw,pitch,roll],degrees=True).as_matrix()
        for b,w in [('Spine',.34),('Spine1',.52),('Spine2',1)]:
            steer(A,W,b,R@W['Spine2'][:3,:3].T@W[b][:3,:3],w)
        H=E.ry(20*np.sin(np.pi*i/87))@A.W0['Head'][:3,:3]
        steer(A,W,'Neck',H@W['Head'][:3,:3].T@W['Neck'][:3,:3],.44)
        steer(A,W,'Head',H)
        q,h=local(A,W)
        for b in arms:q[b]=tracks[b](float(route(i))).as_quat()
        u=np.clip((min(i,87-i)-1)/3,0,1)
        strength=(1-u*u*(3-2*u))*(.90 if A.sex=='m' else 1)
        for b,delta in zip(('RightShoulder','RightArm','LeftShoulder','LeftArm'),correction):
            q[b]=(Rotation.from_quat(q[b])*Rotation.from_rotvec(np.array(delta)*strength)).as_quat()
        W=world(A,q,h)
        # 依前臂與掌軸計算尺偏及掌屈，保留補插餘量。
        for side,(n,sign) in E.SIDE.items():
            hand=W[n+'Hand']
            f=nz(hand[:3,3]-W[n+'ForeArm'][:3,3])
            axis=hand[:3,2]
            v=nz(axis-f*(axis@f))
            d=np.arcsin(np.clip(axis@f,-1,1))
            y=f*np.cos(d)-v*np.sin(d)
            normal=-sign*np.cross(axis,y)
            e=np.arctan2(hand[:3,1]@normal,hand[:3,1]@y)
            limit=np.radians(19.16)
            d,e=np.clip([d,e],-limit,limit)
            z=v*np.cos(d)+f*np.sin(d)
            y=(f*np.cos(d)-v*np.sin(d))*np.cos(e)+normal*np.sin(e)
            steer(A,W,n+'Hand',np.column_stack((np.cross(y,z),y,z)))
        out.append(W)
    return out

def main(src,base,out):
    parts=json.loads((HERE/'../../../c/skill020.json').read_text())['parts']
    clips={}
    for sex in 'mf':
        A=Actor(src,'gs',sex)
        F=solve(A,Path(base)/('gs'+sex+'.json'))
        rows=[local(A,W) for W in F]
        pack=lambda arr:(np.asarray(arr)*1e4).round().astype(int).ravel().tolist()
        clips[sex]=dict(dur=1.45,hips=pack([h for q,h in rows]),
                        rot=[pack(smooth_quats([q[b] for q,h in rows],0)) for b in parts])
    Path(out).write_text(json.dumps(dict(fps=60,parts=parts,clips={'GS_WAVE':clips}),separators=(',',':')))

if __name__=='__main__':main(*sys.argv[1:])
