"""旋刃，60 Hz。高度由播放器依 air 加 0.9 m 拋物線。僅烘原地旋轉與屈膝。"""
from skill_back import ready, E, knee0, body, Curves, sole_fn, np, json, sys, HERE, smooth_quats, local, Rotation

def roll(t,side):
    return np.eye(3)

def plan(a):
    frames=[0,4,7,9,15,24,34,43,51,54,60]
    def curve(values):return [(i/60,v) for i,v in zip(frames,values)]
    crouch=[0,-.087,-.114,-.012,-.01,-.02,-.035,-.02,-.012,-.106,0]
    K=dict(hip=curve([[0,h,0]for h in crouch]),
           spine=curve([[t,p,0]for t,p in zip([0,-12,-21,-8,7,1,-4,4,13,8,0],[0,11,14,4,0,3,5,2,4,13,0])]),
           reach=curve([0,.04,.13,.47,.95,1,1,.94,.54,.19,0]),
           tuck=curve([0,0,0,0,.85,1,.75,.48,0,0,0]))
    for s in 'LR':
        k=knee0(a,s)
        K['knee'+s]=curve([k,.34,.37,k,.32,.32,.32,.32,k,.35,k])
    C=Curves(K,1,soft=.004)
    F=[]
    sole=sole_fn(a);floor=sole(a.W0)
    for i in range(61):
        t=i/60;w=body(a,C,t);lift=C('tuck',t)
        for j,(side,(b,k)) in enumerate(E.SIDE.items()):
            foot=w[b+'Foot']
            pos=foot[:3,3]+[0,(floor[j]-sole(w)[j])*.001,0]
            pos+=lift*np.array([-.04*k,.055 if j==0 else .19,-.09])
            E.leg(a,w,side,pos,w[b+'Leg'][:3,3]-w[b+'UpLeg'][:3,3],foot[:3,:3]@E.rx(25*lift))
        f=C('reach',t)
        for side,(b,k) in E.SIDE.items():
            a0=a.q0[side]
            target=dict(φ=7,a=88+10*k*np.sin((i-10)*.23),r=0,b=16,p=-38,d=12,e=1)
            q={key:value+(target[key]-value)*f for key,value in a0.items()}
            A,H,P=E.limb(w,q,side,a.sex)
            w[b+'Arm'],w[b+'ForeArm'],w[b+'Hand']=A,H,P
        if 9<i<51:
            E.bend(a,w,'Hips',E.ry(1440*(i-9)/42))
        F.append(w if 0<i<60 else a.W0)
    return F

def posegear(a,t):
    a.gear=lambda w:{k:w[E.SIDE[s][0]+'Hand']@g for k,(s,g) in a.grip.items()}

if __name__=='__main__':
    out={}
    parts=json.loads((HERE.parents[2]/'c/skill020.json').read_text())['parts']
    for sex in 'mf':
        a=ready(sys.argv[1],sex)
        F=plan(a)
        rows=[local(a,w)[0] for w in F]
        encode=lambda v:np.rint(np.array(v)*10000).astype(int).ravel().tolist()
        out[sex]=dict(dur=1,hips=encode([w['Hips'][:3,3] for w in F]),rot=[encode(smooth_quats([r[b] for r in rows],0)) for b in parts])
    (HERE.parents[2]/'c/tw_whirl.json').write_text(json.dumps(dict(fps=60,parts=parts,clips=dict(TW_WHIRL=out)),separators=(',',':')))
