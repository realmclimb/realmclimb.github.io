from mo import *
E3=np.eye(3)
def foot(ph,duty,step,z0,x0,lift,front,kick=0.,land=.12):
    """一個步相的掌：支撐時釘在地上往後走，擺動時抬、跨、落。回傳 (z,y,掌俯仰,手指彎曲,踩著嗎)"""
    ph%=1
    if ph<duty:
        u=ph/duty;z=z0+step*(.5-u);off=ss(.80,1.,u);on=1-ss(0,.10,u)
        return z,0.,rad(-4 if front else 0)*on*0+0.*off,-.04*on,1.,0.
    u=(ph-duty)/(1-duty);e=ss(0,1,u);e=e*.75+u*.25;z=z0+step*(-.5+e)
    # 正弦抬腳；先折腕（腳跟先離地），落地前把掌打開
    y=lift*np.sin(np.pi*u**.85)**1.15;p=rad(58 if front else 46)*np.sin(np.pi*min(1,u*1.25))**1.3*(1 if u<.8 else 1)-rad(6)*ss(.62,.84,u)*(1-ss(.82,1,u))      # 翹掌要慢慢放平，不然手指在一格內彈下去
    c=.75*np.sin(np.pi*min(1,u*1.2))**1.2-.10*ss(.62,.84,u)+.06*ss(.84,1,u)
    return z,y,p,c,0.,(.055 if front else .05)*np.sin(np.pi*u)**.6
WALK=dict(T=58/60,step=.86,duty=.64);WALK['v']=WALK['step']/WALK['duty']/WALK['T']
def walk(t):
    w=WALK;f=t/w['T'];P=Pose();c=lambda k,o=0:np.cos(2*np.pi*(k*f+o))
    # 靈長類對角序列：右後→左前→左後→右前
    off={'RH':0.,'LF':-.27,'LH':-.5,'RF':-.77};c1=lambda o:np.cos(2*np.pi*(f+o))
    P.root=np.array([.034*c1(-.32),-.058+.021*c(2,.12),.014*c(2,.3)])
    P.R['000']=eul(rad(1.5)*c(2,.05)+rad(1),rad(4.5)*c1(.05),rad(4.4)*c1(-.30))
    spine(P,p=rad(2)+rad(2.8)*c(2,.35),y=-rad(11)*c1(.05),r=-rad(6.5)*c1(-.30),n=rad(-3)+rad(4)*c(2,.62),ny=rad(3)*c1(.05),h=rad(2)-rad(3.6)*c(2,.70),hy=rad(2.5)*c1(.02),hr=rad(1.5)*c1(-.2))
    P.tail=[(rad(1.2)*c1(.1-.06*i),rad(4.2)*c1(.30-.075*i)) for i in range(9)]
    for k in LIMB:
        fr=LIMB[k][3];z,y,p,cu,st,cl=foot(f+off[k],w['duty'],w['step'],REST[k][2]-(.10 if fr else -.10),0,.15 if fr else .13,fr);s=1 if k[0]=='L' else -1
        x=REST[k][0]-s*(.10 if fr else .055)+s*.035*np.sin(np.pi*max(0,((f+off[k])%1-w['duty'])/(1-w['duty'])))
        P.limb[k]=((x,REST[k][1]+y,z),rx(p),cu,(s*.15 if fr else s*.05,0,0),0,st,cl,0. if st else float(ss(0,.7,(cl/(.055 if fr else .05))**(1/.6))))
    return P
RUN=dict(T=26/60,duty=.234,step=.78);RUN['v']=RUN['step']/RUN['duty']/RUN['T']
def run(t):
    """跳跑：兩後腳幾乎一起蹬 → 騰空伸展 → 兩手先後撐 → 弓背收腳"""
    w=RUN;f=t/w['T'];P=Pose();c=lambda o:np.cos(2*np.pi*(f-o));off={'LH':0.,'RH':-.075,'LF':-.47,'RF':-.555}
    # 高度：後腳蹬出後最高、手撐時最低
    P.root=np.array([.012*c(.3),-.055+.045*c(.34)+.022*np.cos(4*np.pi*(f-.41)),.05*c(.20)])
    P.R['000']=eul(rad(-1)+rad(8)*c(.60),rad(2)*c(.1),rad(2.5)*c(.05))
    fl=c(.78)   # 弓背：收腳那一拍最弓
    spine(P,p=rad(3)+rad(19)*fl,y=rad(3)*c(.4),n=rad(-5)-rad(13)*c(.72),h=rad(3)-rad(11)*c(.74),hr=rad(2)*c(.2))
    P.tail=[(rad(-9)*(1 if i<3 else .3)+rad(7)*c(.12+.07*i),rad(2)*c(.3+.05*i)) for i in range(9)]
    for k in LIMB:
        fr=LIMB[k][3];lead=.10 if k in('RF','RH') else 0.;z,y,p,cu,st,cl=foot(f+off[k],w['duty'],w['step'],REST[k][2]+(0. if fr else .10)+lead*.5,0,.30 if fr else .27,fr);s=1 if k[0]=='L' else -1
        x=REST[k][0]+s*(-.185 if fr else .12);P.limb[k]=((x,REST[k][1]+y,z),rx(p*1.15),cu,(s*.15 if fr else s*.08,0,0),0,st,cl,0. if st else float(ss(0,.7,(cl/(.055 if fr else .05))**(1/.6))))
    return P
# ---- 原地動作：每條曲線都是關鍵格，四肢預設釘在站姿
from scipy.spatial.transform import Rotation as Rot,Slerp
LOW=.045   # 平常站姿微蹲，手肘膝蓋留餘裕
SX=np.diag([-1.,1,1])
def hand(n,f):
    """左手掌心朝 n、手指朝 f 的旋轉（右手由鏡射得到）"""
    y=-np.array(n,float);y/=np.linalg.norm(y);f=np.array(f,float);z=f-y*(f@y);z/=np.linalg.norm(z);return np.c_[np.cross(y,z),y,z]
class Act:
    """關鍵格表：名稱→[(秒,值)…]。身體類單位是度，位移是公尺。
    四肢：step=[(起,迄,(x,y,z),抬高)…] 先抬後移再落；hold=[(秒,權重,骨,本地位置,掌角)…] 讓手跟著身體走"""
    def __init__(s,dur,loop=False,step={},hold={},**k):
        s.dur,s.loop=dur,loop;s.c={n:curve(v,dur if loop else None) for n,v in k.items()};s.step=step;s.hold={}
        for q,h in hold.items():
            t=[x[0] for x in h];m=-1 if q[0]=='R' else 1
            pos=curve([(x[0],np.array(x[3],float)*[m,1,1]) for x in h]);rot=Slerp(t,Rot.from_matrix(np.array([SX@x[4]@SX if m<0 else x[4] for x in h])));w=curve([(x[0],x[1]) for x in h]);s.hold[q]=([(x[0],x[2]) for x in h],pos,rot,w,t[0],t[-1])
    def g(s,n,t,d=0.):return s.c[n](t) if n in s.c else d
    def foot(s,k,t):
        """回傳位移、掌俯仰、彎曲、離地"""
        p=np.zeros(3);pit=cu=up=0.;fr=k[1]=='F'
        for a,b,to,h in s.step.get(k,[]):
            to=np.array(to,float)
            if t>=b:p=to;continue
            if t<=a:break
            u=(t-a)/(b-a);m=float(ss(.24,.80,u));up=h*np.sin(np.pi*u**.9)**1.1;p=p+(to-p)*m+np.array([0,up,0]);q=min(1,h/.12);w_=min(1,(b-a)/.26)
            pit=q*(rad(44 if fr else 36)*np.sin(np.pi*min(1,u*1.25))**1.3-w_*rad(9)*ss(.58,.76,u)*(1-ss(.76,1,u)));cu=q*(.55*np.sin(np.pi*min(1,u*1.12))**1.2-w_*.2*ss(.58,.78,u)*(1-ss(.78,1,u)));break
        return p,float(pit),float(cu),float(up)
def pose_of(A,t):
    P=Pose();g=lambda n,d=0.:A.g(n,t,d);r=lambda n:rad(float(g(n)));P.root=np.array([float(g('x')),-LOW+float(g('y')),float(g('z'))])
    P.R['000']=eul(r('pit'),r('yaw'),r('rol'));spine(P,r('sp'),r('sy'),r('sr'),r('np'),r('ny'),r('nr'),r('hp'),r('hy'),r('hr'))
    j=r('jaw');P.R['074']=rx(max(0,j));l=float(g('lip'));P.R['075']=rx(-rad(10)*l);P.T['075']=np.array([0,.030,-.012])*l;P.leaf=float(g('leaf'))
    P.T['074']=np.array([0,0,.05*min(1,j/.4)])*float(ss(.02,.3,j))
    tu,tl,ty=r('tu'),r('ts'),r('ty');P.tail=[((tu if i<4 else tu*.5)/4,(ty/4 if i<4 else r('ty2')/5)+tl*np.sin(2*np.pi*(t/(A.dur if A.loop else 1.3)-.09*i))/3) for i in range(9)]
    if LID is not None:lids(P.T,1.05*float(np.clip(g('lid'),0,1)));P.T['082']=np.array([0,-.085,-.012])*float(g('mc'))
    fl=float(g('flat'))   # 側躺時壓在身下的那排葉子被壓平
    if fl:P.T['078']=np.array([.075*fl,0,0]);P.T['079']=np.array([.05*fl,0,0])
    M=None
    for k in LIMB:
        fr=LIMB[k][3];s_=1 if k[0]=='L' else -1;d,pit,cu,up=A.foot(k,t);pos=REST[k]-np.array([s_*(.06 if fr else .02),0,0])+d;rot=rx(pit);w=0.
        if k in A.hold:
            b,ps,rt,wf,a0,a1=A.hold[k];w=float(wf(t))
            if w>0:
                if M is None:M=fk(dict(P.R),P.T,P.root)
                q,Q=np.zeros(3),None;i=max(0,min(len(b)-2,int(np.searchsorted([x[0] for x in b],t))-1));m_=float(ss(b[i][0],b[i+1][0],t));L4=np.r_[ps(t),1];rl=rt(np.clip(t,a0,a1)).as_matrix()
                Ba,Bb=M[ID[b[i][1]]],M[ID[b[i+1][1]]];q=((Ba@L4)*(1-m_)+(Bb@L4)*m_)[:3];Qa,Qb=Ba[:3,:3]@rl,Bb[:3,:3]@rl;Q=Qa@Rot.from_rotvec(Rot.from_matrix(Qa.T@Qb).as_rotvec()*m_).as_matrix();wh=w*float(ss(.04,.35,w));pos=pos+(q-pos)*np.array([wh,w,wh])+np.array([0,.07*float(ss(0,.12,w)*(1-ss(.4,1,w))),0]);rv=Rot.from_matrix(rot.T@Q).as_rotvec();rot=rot@Rot.from_rotvec(rv*wh).as_matrix()
        st=float(1-ss(0,.012,up))*float(1-ss(0,.06,w));P.limb[k]=(pos,rot,cu+float(g(k+'c')),float(g(k+'o',.1 if fr else .05)),float(g(k+'s')),st,min(.05,.45*up) if w<=0 else float(.022*ss(0,.10,w)),max(float(ss(0,.06,up)),float(ss(0,.5,w))))
    return P
ACT={};FN={}
exec(open('/dev/shm/ape/acts.py').read())
