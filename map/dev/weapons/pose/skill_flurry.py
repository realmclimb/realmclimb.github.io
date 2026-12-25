"""亂舞單獨匯出。輸入為 skill_cap.py 的雙刀資料，站姿採交叉斬的末格。"""
from skill_body import Actor, Audit, frames
from skill_pose import (HERE, Curves, E, body, facing, local, world, smooth_quats,
                        np, json, Path, sys, picture, unread, ras)
from skill_gs import knee0
import arm as anatomy
from scipy.spatial.transform import Rotation, Slerp

PARTS = json.loads((HERE.parents[2]/'c/skill020.json').read_text())['parts']
HITS = np.arange(6)*9.6 + 8.4
ARMS = [b for b in PARTS if b.endswith(('Shoulder','Arm','Hand'))]


def tip(A, W, hand):
    g = A.gear(W)['trial-'+hand]
    return (g @ [.085 if hand=='right' else -.085,0,.63,1])[:3]


def mix(A, u, v, t):
    q, h = local(A,u)
    r, j = local(A,v)
    return world(A, {b: Rotation.from_quat(a*(1-t)+r[b]*np.copysign(t,a@r[b])).as_quat()
                     for b,a in q.items()}, h*(1-t)+j*t)


def build(A):
    ref = frames(A,'','TW_CROSS',False)
    A.W0 = ref[-1]
    rows = [local(A,W)[0] for W in ref]
    arm = {b:Slerp(np.arange(len(rows)),Rotation.from_quat([r[b] for r in rows])) for b in ARMS}
    # 格、骨盆平移(cm)、腰轉、脊椎轉／前傾／側傾、右左手各自取樣 MH_A2 的相位
    keys = [
        (0,0,0,0,0,0,0,0,43,43),
        (3,-2,-2,-2,-9,-15,-7,-6,43,43),
        (6,0,-3,1,13,2,-9,-11,8,7),
        (8.4,2,-4,3,35,31,6,8,10.7,11),
        (11,3,-7,4,44,38,5,11,12.4,13),
        (15,2,-4,4,23,14,4,9,9,16.6),
        (18,-3,-2,3,-8,-15,-4,11,7,19.9),
        (21,-5,-5,2,-17,-28,-9,9,10,22.5),
        (24,-6,-10,3,-8,1,18,-11,15,19),
        (27.6,-2,-7,6,36,47,0,-19,12,15),
        (31,2,-2,8,51,50,-16,-6,9.8,11),
        (34,3,-3,10,23,15,-5,-3,8,15),
        (37.2,-2,-8,9,-1,-17,19,2,8,19.1),
        (40,-4,-9,7,-12,-27,20,-4,9,22),
        (44,2,-8,6,39,32,5,5,14,17.8),
        (46.8,4,-10,7,18,10,3,10,13,14),
        (50,1,-7,7,13,-10,1,8,9.5,12),
        (52.5,0,-2,9,27,9,-19,-1,8,15),
        (56.4,-1,-9,13,12,-5,15,-5,11,19.9),
        (60,-2,-10,14,5,-15,19,-6,14,21.4),
        (65,-2,-9,12,4,-14,16,-4,16,23),
        (72,-1,-5,4,2,-5,9,-2,20,34),
        (78,0,0,0,0,0,0,0,43,43)]
    K = {k:[] for k in ('hip','hipRot','spine','gaze','R','L')}
    for f,x,y,z,h,a,p,r,right,left in keys:
        gaze = facing(A) if f in (0,78) else ((h-15)*.2,-5-p*.25,r*.4)
        for k,v in zip(K,(np.array([x,y,z])*.01,(h,p*.35,0),(a,p,r),gaze,right,left)):
            K[k].append((f/60,v))
    # 右腳跟進接上撩，左腳前踏踩實再下劈。回架先收前腳，再收後腳。
    for s,start,back,length in [('R',18,70,.19),('L',46,61,.135)]:
        k = knee0(A,s)
        K['knee'+s]=[(0,k),(.2,.24),(.99,.24),(1.3,k)]
        K['foot'+s]=[(f/60,(0,y,length*z)) for f,y,z in [
            (0,0,0),(start,0,0),(start+2,.055,.08),(start+4,.09,.52),
            (start+6,.047,.94),(start+8,0,1),(back,0,1),
            (back+2,.048,.93),(back+4,.068,.5),(back+6,.037,.07),(back+8,0,0)]]
    # 肩帶刀：斜劈、高橫掃、低位上撩、深斜斬、反向橫切。正值向下。
    K['cutR']=[(f/60,a) for f,a in [(0,0),(5,-14),(7,-12),(9,4),(12,0),
                    (20,0),(24,25),(27,8),(30,-24),(34,0),
                    (40,0),(44,-7),(47,-6),(48,-5),(50,17),(53,0)]]
    K['cutL']=[(f/60,a) for f,a in [(0,0),(12,0),(16,26),(18,0),(20,-21),(21,-22),(25,0),(40,0),(44,8),(47,24),(51,0)]]
    # 開場以交叉斬的架勢進入第一刀，避免逆播整段收招。
    K['R'][:2]=[(0,0),(.065,5)]
    K['L'][:2]=[(0,0),(.055,3)]
    # 末刀右臂向前合攏，與主刀保持錯位。
    K['chop']=[(i/60,v) for i,v in [(0,(0,0)),(49,(0,0)),(53,(24,-10)),
                                    (56.5,(36,6)),(60,(26,6)),(65,(16,5)),(73,(0,0))]]
    # 上撩讓右肘拖後，反手切則右肩先送出，避免三次右刀都靠同樣的腰轉對準。
    K['lead']=[(f/60,a) for f,a in [(0,0),(23,0),(28,-21),(33,0),(41,0),(44,12),(47,23),(51,0)]]
    C = Curves(K,1.3,soft=.009)
    out=[]
    for f in range(79):
        if f in (0,78):
            out.append(A.W0)
            continue
        W=body(A,C,f/60)
        q,h=local(A,W)
        for b in ARMS:
            q[b]=arm[b](float(C(b[0],f/60))).as_quat()
        W=world(A,q,h)
        E.bend(A,W,'RightArm',E.ry(C('lead',f/60)))
        turn,down=C('chop',f/60)
        E.bend(A,W,'RightArm',E.tip(down)@E.ry(turn))
        for side,(name,_) in E.SIDE.items():
            E.bend(A,W,name+'Arm',E.tip(C('cut'+side,f/60)))
        # 保留四元數量化與內插餘量。
        for side,(n,k) in E.SIDE.items():
            angles=unread(W,side,A.sex)
            for axis in 'de':
                angles[axis]=np.clip(angles[axis],-19.1,19.1)
            hand=anatomy.build(angles,k,A.sex,np.zeros(3),anatomy.yaw(W['Spine2']),1,1)[2]
            E.bend(A,W,n+'Hand',hand[:3,:3]@W[n+'Hand'][:3,:3].T)
        out.append(W)
    # 刀尖過中線校時。校正分攤在胸椎，頸部反向抵消，視線不跟著甩。
    for _ in range(3):
        for i,t in enumerate(HITS):
            f=int(t)
            x,_,z=tip(A,mix(A,out[f],out[f+1],t-f),('right','left')[i%2])
            delta=-np.degrees(np.arctan2(x,z))
            for j in range(f-4,f+6):
                W=out[j]
                d=delta*np.cos(min(1,abs(j-t)/4.8)*np.pi/2)**2
                for b in ('Spine','Spine1','Spine2'):
                    E.bend(A,W,b,E.ry(d/3))
                E.bend(A,W,'Neck',E.ry(-d))
    return out


def pack(A,F):
    rows=[local(A,W)[0] for W in F]
    def encode(v):
        return (np.array(v)*1e4).round().astype(int).ravel().tolist()
    return dict(dur=1.30,hips=encode([W['Hips'][:3,3] for W in F]),
                rot=[encode(smooth_quats([r[b] for r in rows],0)) for b in PARTS])


if __name__=='__main__':
    src,out=sys.argv[1:]
    clips={}
    for sex in 'mf':
        actor=Actor(src,'tw',sex)
        clips[sex]=pack(actor,build(actor))
    Path(out).write_text(json.dumps(dict(fps=60,parts=PARTS,clips=dict(TW_FLURRY=clips)),separators=(',',':')))
