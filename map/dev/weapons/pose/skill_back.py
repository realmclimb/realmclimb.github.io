"""雙刀背襲。輸入 skill_cap 角色目錄及 capture 的片段目錄。時間軸 60 Hz。
第 7.2 格由規則帶到敵背後，不烘世界位移。
"""
from sole_height import *
from skill_gs import knee0
from scipy.interpolate import PchipInterpolator

def ready(src,s):
    a=Actor(src,'tw',s)
    dy=ground(Actor(src,'gs',s))
    for m in a.W0.values():m[1,3]+=dy
    return a

def plan(a,src,clips):
    n=Native(a,src,clips)
    # 髖先斜沉，瞬移後胸椎跟進；肘從腰後送出，最後兩格抬腕。
    keys=[
      # 格  x    y    z   髖   胸  俯   側   刺擊相位   混合
      (0, 0,  0,  0,   0,   0,  0,  0,   7, 0),
      (4,-2, -8, -2, -10, -12,  8, -4,   9,.53),
      (7,-4,-16,  1, -16,  -8, 14, -6,  13,1),
      (10,-3,-20, 4,  -6,  -6, 17, -3,  16,1),
      (13,-1,-17, 8,   8,  -1, 17,  1,  20,1),
      (17, 2, -9,12,  16,   3,  7,  2,  25,1),
      (20, 3, -7,11,  17,   4,  4,  4,  29,1),
      (24, 1,-10, 6,   9,   2,  6,  1,  36,.85),
      (28,-1, -7, 2,  -3,  -3,  2, -2,  38,.36),
      (33, 0,  0, 0,   0,   0,  0,  0,  40,0)]
    K={b:[] for b in ['hip','hipRot','spine','gaze','phase','mix']}
    for i,x,y,z,h,r,p,l,u,k in keys:
        for b,v in zip(K,([x*.01,y*.01,z*.01],[h,p*.3,0],[r,p,l],facing(a)*(1-k)+k*np.array([0,-3,l*.2]),u,k)):
            K[b].append((i/60,v))
    for s in 'LR':
        k=knee0(a,s)
        K['knee'+s]=[(0,k),(.115,.34),(.21,.38),(.34,.24),(.55,k)]
    K['turn']=[(i/60,v) for i,v in [(0,0),(4,14),(7,38),(10,44),(13,33),(17,32),(20,30),(24,24),(28,8),(33,0)]]
    K['aim']=[(i/60,v) for i,v in [(0,0),(4,0),(7,-3),(10,7),(13,29),(15,42),(17,53),(20,53),(24,39),(28,15),(33,0)]]
    K['open']=[(i/60,v) for i,v in [(0,0),(2,24),(4,56),(7,45),(11,24),(14,8),(17,0),(25,0),(33,0)]]
    C=Curves(K,.55,soft=.006)
    F=[]
    sole=sole_fn(a);floor0=sole(a.W0)
    for i in range(34):
        t=i/60;w=body(a,C,t);r,h=local(a,w)
        for side,(b,sign) in E.SIDE.items():
            u=C('phase',t)/60
            for joint,x,y in zip(('Shoulder','Arm','ForeArm','Hand'),n.stance(side),n.local('MH_THRUST',u,side,'R')):
                x,y=Rotation.from_quat(x),Rotation.from_quat(y)
                r[b+joint]=(x*Rotation.from_rotvec((x.inv()*y).as_rotvec()*C('mix',t))).as_quat()
        w=world(a,r,h)
        for b in ('Spine','Spine1','Spine2'):E.bend(a,w,b,E.ry(C('turn',t)/3))
        E.bend(a,w,'Neck',E.ry(-C('turn',t)))
        for key,(b,sign) in E.SIDE.items():
            E.bend(a,w,b+'Arm',E.ry((-1 if key=='L' else 1)*C('aim',t)))
        E.bend(a,w,'LeftArm',E.rz(C('open',t)*.63)@E.rx(-np.interp(i,[0,2,4,6,10],[0,21,31,23,0])))
        for side,(b,sign) in E.SIDE.items():
            q=unread(w,side,a.sex)
            for k in 'de':q[k]=np.clip(q[k],-18,18)
            w[b+'Hand']=E.limb(w,q,side,a.sex)[2]
        for j,side in enumerate('LR'):
            b=E.SIDE[side][0];foot=w[b+'Foot']
            off=(floor0[j]-sole(w)[j])*.001
            E.leg(a,w,side,foot[:3,3]+[0,off,0],w[b+'Leg'][:3,3]-w[b+'UpLeg'][:3,3],foot[:3,:3])
        # 刀尖過中線時兩刀上下錯開。
        for side,(b,k) in E.SIDE.items():
            gain=((17.7 if side=='R' else -10.8) if a.sex=='m' else (1 if side=='R' else 5.66))*np.interp(i,[10,14,16,17,18,21,25],[0,.45,.86,1,1,.76,0])
            E.bend(a,w,b+'Arm',E.ry(gain))
        F.append(w if 0<i<33 else a.W0)
    rows=[local(a,w)[0] for w in F]
    for b in rows[0]:
        if not b.endswith(('Hand','Arm','Shoulder')):continue
        curve=smooth_quats([r[b] for r in rows],1.25 if b=='LeftArm' else 1.14)
        if b=='LeftArm' and a.sex=='m':
            for i in range(12,15):curve[i]=.947*curve[i]+.053*curve[i+1]
        for j in range(1,33):
            t=.81 if j==1 else 1
            r=rows[0][b]
            rows[j][b]=r*(1-t)*np.sign(r@curve[j])+t*curve[j]
    out=[]
    for i,(r,w) in enumerate(zip(rows,F)):
        w=world(a,r,w['Hips'][:3,3])
        for b in ('LeftArm',):
            E.bend(a,w,b,E.rx(-5*np.interp(i,[9,14,17,20,26],[0,.28,1,1,0])))
        out.append(w)
    return out

def pack(a,F):
    rows=[local(a,w)[0] for w in F]
    encode=lambda v:np.rint(np.array(v)*10000).astype(int).ravel().tolist()
    return dict(dur=.55,hips=encode([w['Hips'][:3,3] for w in F]),rot=[encode(smooth_quats([r[b] for r in rows],0)) for b in parts])

def roll(t,side):
    # 兩把刀各從掌外翻過，換位時反扣，起身同時沿外側甩正。
    angle=np.interp(t,[0,2,7,9,14,16,17,19,24,33],[0,6,106,110,24,4,0,0,0,0])
    return Rotation.from_euler('x',-angle,degrees=True).as_matrix()

def posegear(a,t):
    a.gear=lambda w:{k:w[E.SIDE[s][0]+'Hand']@g@E.mat(roll(t,s),np.zeros(3)) for k,(s,g) in a.grip.items()}

if __name__=='__main__':
    src,clips=sys.argv[1:3]
    parts=json.loads((HERE.parents[2]/'c/skill020.json').read_text())['parts']
    out={}
    for s in 'mf':
        a=ready(src,s)
        out[s]=pack(a,plan(a,src,clips))
    (HERE.parents[2]/'c/tw_back.json').write_text(json.dumps(dict(fps=60,parts=parts,clips=dict(TW_BACK=out)),separators=(',',':')))
