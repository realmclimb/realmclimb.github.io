"""裂天劍。沿用 v020 雙手重擊及破空巨刃握柄姿勢，原地延長高舉段，髖先下沉，肩手最後甩出。"""
from skill_wave import curve,steer,knee0
from sole_height import *
from scipy.optimize import least_squares
def lock(a,w,target,axis,u):
    # 固定腕關節，在鎖骨、上臂和前臂分攤舉劍，掌心約束比劍尖優先。
    bones=[s+b for s in ('Left','Right') for b in ('Shoulder','Arm','ForeArm','Hand')]
    p=np.array([w[b][:3,3] for b in bones]).reshape(2,4,3)
    R=np.array([w[b][:3,:3] for b in bones]).reshape(2,4,3,3)
    offset=np.array([E.palm(w['LeftHand'],'L')-p[0,3],a.gear(w)['trial-sword'][:3,3]-p[1,3]])
    v=a.gear(w)['trial-sword'][:3,2]
    def fk(x,apply=False):
        B=Rotation.from_rotvec(x.reshape(-1,3)).as_matrix().reshape(2,3,3,3)
        rot=B[:,0];pos=p[:,0].copy()
        for j in range(3):
            if j:rot=rot@B[:,j]
            if j==2:elbow=pos.copy()
            if apply:
                for k in range(2):
                    w[bones[4*k+j]]=E.mat(rot[k]@R[k,j],pos[k])
            pos+=(rot@(p[:,j+1]-p[:,j])[:,:,None])[:,:,0]
        if apply:
            for k in range(2):w[bones[4*k+3]]=E.mat(rot[k]@R[k,3],pos[k])
        L,P=pos+(rot@offset[:,:,None])[:,:,0]
        d=rot[1]@v
        return np.r_[720*(P-L-.142*d),u*37*(P-target),u*13*(d-axis),u*17*(elbow[1]-np.array([-.24,target[1]-.36,target[2]-.24])),u*4*(elbow[0]-np.array([.23,target[1]-.25,target[2]-.24])),x*np.tile([1,1,1,2,2,2,5,5,5],2)]
    x=least_squares(fk,np.zeros(18),max_nfev=17,ftol=1e-6).x
    fk(x,True)

def solve(A):
    ground(A)
    arms=[s+b for s in ('Left','Right') for b in ('Shoulder','Arm','ForeArm','Hand')]
    clock=curve([(0,0),(5,15),(12,25),(20,33),(30,34),(34,34),(37,47),(40,63),(42,66),(47,69),(52,71),(60,80),(69,87)])
    raiseK=curve([(0,0),(11,0),(24,1),(34,1),(41,0),(69,0)])
    heel=[(0,(0,0)),(17,(0,0)),(26,(0,7)),(32,(0,7)),(42,(0,0)),(69,(0,0))]
    pose={'hip':[(0,(0,0,0)),(5,(0,-.017,-.014)),(12,(-.02,-.201,-.06)),(15,(-.02,-.201,-.05)),(26,(0,.027,0)),(32,(0,.027,0)),(37,(0,-.028,.02)),(42,(0,-.13,.13)),(45,(0,-.18,.157)),(51,(0,-.149,.14)),(61,(0,-.06,.02)),(69,(0,0,0))],
          'hipRot':[(0,(0,0,0)),(6,(0,0,0)),(11,(-21,8,0)),(24,(20,-6,0)),(32,(21,-6,0)),(39,(48,13,0)),(45,(85,10,0)),(54,(41,12,0)),(69,(0,0,0))],
          'ballL':heel,'ballR':heel}
    for s in 'LR':
        k=knee0(A,s)
        pose['knee'+s]=[(0,k),(6,k),(12,.35),(28,k),(42,-.45),(50,-.42),(55,.24),(69,k)]
    C=Curves(pose,69,soft=0,fine=1)
    height=sole_fn(A);ref=height(A.W0)
    wave=reader(A,json.loads(Path('c/gs_wave.json').read_text()),'GS_WAVE')
    out=[]
    for i in range(70):
        W=body(A,C,i)
        wt=float(np.clip(clock(i),0,87))
        v=wave(wt);u=float(raiseK(i))
        R=v['Spine2'][:3,:3]
        R=Slerp([0,1],Rotation.from_matrix([R,Rotation.from_euler('YXZ',[-4,-11,1],degrees=True).as_matrix()]))(u).as_matrix()
        if 40<=i<=51:
            v=float(curve([(40,0),(42,1),(45,1),(51,0)])(i))
            R=E.tip(v*20)@R
        for b,w in [('Spine',.34),('Spine1',.52),('Spine2',1)]:
            steer(A,W,b,R@W['Spine2'][:3,:3].T@W[b][:3,:3],w)
        H=E.tip(np.interp(i,[0,9,16,26,35,40,43,51,69],[0,0,-59,-72,-72,-61,3,8,0]))@A.W0['Head'][:3,:3]
        steer(A,W,'Neck',H@W['Head'][:3,:3].T@W['Neck'][:3,:3],.44)
        steer(A,W,'Head',H)
        q,h=local(A,W)
        srcq=local(A,wave(float(wt)))[0]
        for b in arms:q[b]=srcq[b]
        W=world(A,q,h)
        for j,b in enumerate(('Left','Right')):
            target=W[b+'Foot'][:3,3].copy()
            target[1]-=(height(W)[j]-ref[j])*.001
            E.leg(A,W,'LR'[j],target,W[b+'Leg'][:3,3]-W[b+'UpLeg'][:3,3],W[b+'Foot'][:3,:3])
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
        g=A.gear(W)['trial-sword'];p=g[:3,3];d=g[:3,2]
        if u>0:
            if i>=34:u=max(u,(41-i)/7)
            target=np.array([.095,1.46,.55])
            if i>34:
                target=np.array([.095,1.46-.075*(i-34),.55+.055*(i-34)])
                u=min(1,u+.34*np.sin((i-34)*np.pi/7))

            lock(A,W,p+u*(target-p),E.nz(d+u*(np.array([.15,1,.38+max(0,i-34)*.2])-d)),1)
        out.append(W)
    return out
def ease_arms(A,F):
    # 用累積肘尖路程分配下劈的轉角，緩和急甩時的補插速度。
    joints=[s+b for s in ('Left','Right') for b in ('Shoulder','Arm','ForeArm','Hand')]
    rows=[local(A,W) for W in F]
    for i in range(37,42):
        q,h=rows[i]
        t=[37.2,38.48,39.45,40.18,40.89][i-37]
        q=dict(q)
        for b in joints:q[b]=Slerp(range(36,44),Rotation.from_quat([row[b] for row,_ in rows[36:44]]))(t).as_quat()
        W=world(A,q,h)
        g=A.gear(W)['trial-sword']
        lock(A,W,g[:3,3],g[:3,2],0)
        F[i]=W
    return F

def main(src,out):
    parts=json.loads((HERE/'../../../c/skill020.json').read_text())['parts']
    clips={}
    for sex in 'mf':
        A=Actor(src,'gs',sex)
        F=solve(A)
        rows=[local(A,W) for W in F]
        pack=lambda arr:(np.asarray(arr)*1e4).round().astype(int).ravel().tolist()
        clips[sex]=dict(dur=1.15,hips=pack([h for q,h in rows]),
                        rot=[pack(smooth_quats([q[b] for q,h in rows],0)) for b in parts])
    j=dict(fps=60,parts=parts,clips={'GS_SKY':clips})
    # 先讀回量化值再分攤肘速，兩段求解使用相同的插值。
    for s in 'mf':
        a=Actor(src,'gs',s);ground(a);f=reader(a,j,'GS_SKY')
        rows=[local(a,W) for W in ease_arms(a,[f(i) for i in range(70)])]
        clips[s]['rot']=[pack(smooth_quats([q[b] for q,h in rows],0)) for b in parts]
    Path(out).write_text(json.dumps(j,separators=(',',':')))

if __name__=='__main__':main(*sys.argv[1:])
