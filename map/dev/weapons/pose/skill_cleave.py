"""斷岳斬。沿用橫掃雙手握柄，去掉翻身，右足進步，低位送刃。"""
from skill_wave import knee0,curve
from sole_height import *
from skill_sky import lock

def solve(A):
    ground(A)
    sweep=reader(A,json.load(open('c/skill020.json')),'GS_SWEEP')
    clock=curve([(0,0),(4,1),(12,9),(18,12),(22,17),(25.2,22),(29,25),(32,25.2),(37,22),(41,13),(47,2),(49,0)])
    step=curve([(0,0),(13,0),(16,.093),(20,0),(33,0),(38,.08),(44,0),(50,0)])
    reach=curve([(0,0),(14,0),(19,1),(34,1),(43,0),(50,0)])
    pose={'hip':[(0,(0,0,0)),(6,(0,-.01,0)),(17,(.03,-.164,-.01)),(24,(-.02,-.149,.133)),(30,(-.056,-.122,.168)),(39,(0,-.114,.093)),(49,(0,0,0))],
          'hipRot':[(0,(0,0,0)),(6,(0,0,0)),(17,(-14,9,0)),(23,(28,10,2)),(29,(80,11,0)),(33,(75,10,0)),(49,(0,0,0))],
          'footR':[(i,(-.02*reach(i),step(i),.315*reach(i))) for i in range(51)]}
    for s in 'LR':
        k=knee0(A,s)
        pose['knee'+s]=[(0,k),(6,k),(17,.38),(29,-.3),(35,-.24),(49,k)]
    C=Curves(pose,50,soft=0,fine=1)
    height=sole_fn(A);ref=height(A.W0)
    for i in range(51):
        W=body(A,C,i)
        v=sweep(max(0,float(clock(min(i,49)))))
        R=v['Spine2'][:3,:3]
        yaw=curve([(0,0),(17,-9),(25,0),(30,-35),(37,-16),(41,22),(49,0)])(i)
        R=E.ry(yaw)@R
        from skill_wave import steer
        for b,w in [('Spine',.34),('Spine1',.52),('Spine2',1)]:
            steer(A,W,b,R@W['Spine2'][:3,:3].T@W[b][:3,:3],w)
        H=A.W0['Head'][:3,:3]
        steer(A,W,'Neck',H@W['Head'][:3,:3].T@W['Neck'][:3,:3],.44)
        steer(A,W,'Head',H)
        q,h=local(A,W)
        q0=local(A,v)[0]
        for s in ('Left','Right'):
            for b in ('Shoulder','Arm','ForeArm','Hand'):q[s+b]=q0[s+b]
        W=world(A,q,h)
        for j,b in enumerate(('Left','Right')):
            t=W[b+'Foot'][:3,3].copy()
            t[1]-=(height(W)[j]-ref[j])*.001-j*step(i)
            E.leg(A,W,'LR'[j],t,W[b+'Leg'][:3,3]-W[b+'UpLeg'][:3,3],W[b+'Foot'][:3,:3])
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
        lift=curve([(0,0),(4,1),(6,1),(10,0),(43,0),(47,1),(49,0)])(min(49,i))
        lock(A,W,p+lift*np.array([0,.075,.07]),d,lift)
        yield W
def main(src,out):
    parts=json.loads((HERE/'../../../c/skill020.json').read_text())['parts']
    clips={}
    for sex in 'mf':
        A=Actor(src,'gs',sex)
        F=solve(A)
        rows=[local(A,W) for W in F]
        pack=lambda arr:(np.asarray(arr)*1e4).round().astype(int).ravel().tolist()
        clips[sex]=dict(dur=.82,hips=pack([h for q,h in rows]),
                        rot=[pack(smooth_quats([q[b] for q,h in rows],0)) for b in parts])
    j=dict(fps=60,parts=parts,clips={'GS_CLEAVE':clips})
    Path(out).write_text(json.dumps(j,separators=(",",":")))
if __name__=="__main__":main(*sys.argv[1:])
