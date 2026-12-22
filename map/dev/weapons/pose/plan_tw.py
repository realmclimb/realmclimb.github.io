"""雙刀專用。沿用遊戲骨長、步相與命中時間，Blender 內以人體關節角度擺兩側完整指鏈。"""
from engine import *

GEAR = ('right', 'left')
HAND = {'trial-right': 'R', 'trial-left': 'L'}
EDGE = {'R': -90, 'L': 90}
TILT = 26
HIT = {'MH_A1': .188, 'MH_A2': .26, 'MH_A3': .336}
UP = {'Idle': 24, 'MH_WALK': 40, 'MH_RUN': 40, 'Sword_Idle': 24,
      'MH_A1': 32, 'MH_A2': 36, 'MH_A3': 44, 'Sword_Block': 16, 'Sword_BlockHit': 16}
STATES = {'up:' + n: dict(clip=n, n=c, up=1) for n, c in UP.items()}
STATES.update({'dn:'+n:dict(clip=n,n=32) for n in ('MH_WALK','MH_RUN')})
STATES['draw'] = dict(clip='Idle', n=50, up=0)


def HELD(kit, W, name):
    side = HAND[name]
    return kit.held(W, side, TILT, turn=rz(EDGE[side]))


def arm(*v):
    # 前擺、外展、上臂內旋、屈肘、旋前、尺偏、掌屈。後兩者含插值預留誤差。
    return dict(zip(KEYS, v))


def rest(u, alert=False):
    a = np.sin(2*np.pi*u)
    b = np.cos(2*np.pi*u)
    if alert:
        return dict(L=arm(17+2*a,24,3,74+2*b,-41,5,2),
                    R=arm(-32+a,46,-6,39-3*b,-47,16,1))
    return dict(L=arm(-3+1.8*a,28+.8*b,6,15+b,-73,17,1),
                R=arm(-24-1.4*a,28-.9*b,18,14+1.3*a,-57,17,2))


def phases(F):
    # 用兩膝前後差的一次諧波消除原片重複格與腳落地時的折點。
    # 左膝在前時右臂在前。頭尾共用相同取樣，不用世界時間。
    z = np.array([W['RightLeg'][2,3]-W['LeftLeg'][2,3] for W in F[:-1]])
    t = 2*np.pi*np.arange(len(F))/len(z)
    a = np.angle(z @ np.exp(-1j*t[:-1]))
    return np.cos(t+a-.06)


def gait(phase, run):
    q = {}
    for s, (_, k) in SIDE.items():
        t = (1+k*phase)*.5
        if run:
            # 前擺折肘，後擺時先打開手肘，保留離腰空間讓護手通過。
            q[s] = arm(-59+69*t, 17+8*np.sin(np.pi*t)+4*t*t, -6-14*t,
                       15+76*t, -83+40*t, 18-5*t, 1)
        else:
            q[s] = arm(-33+45*t, 26+3*np.sin(np.pi*t), 6-12*t,
                       13+18*t, -63-9*t, 17, 1)
    return q


def attack(clip, t, duration):
    # 收刀、揮入、帶過目標、還原。命中鍵以秒對準三個判定點。
    wait = rest(0, True)
    ready = arm(-29,48,-26,72,-41,8,3)
    cut = arm(38,21,12,27,-18,17,4)
    finish = arm(31,21,23,42,-10,17,4)
    off = arm(-25,52,-9,28,-52,16,0)
    if clip=='MH_A3':
        pre = {s:arm(56,50,-11,54,-43,8,0) for s in 'LR'}
        hit = {s:arm(47,29,-6,14,-24,18,0) for s in 'LR'}
        past = {s:arm(1,31,-12,22,-44,17,1) for s in 'LR'}
    else:
        def pair(a):
            return dict(R=a,L=off) if clip=='MH_A1' else dict(L=a,R=off)
        pre,hit,past = pair(ready),pair(cut),pair(finish)
    h=HIT[clip]
    return track([(0,wait),(.44*h,pre),(h,hit),(h+.37*(duration-h),past),(duration,wait)],t)


def pose(kit, key, spec, F, base):
    if not hasattr(kit, 'rack'):
        kit.rack = rack(kit)
    if key=='draw':
        return draw(kit,F,base)
    clip=spec['clip']
    if key in ('up:Idle', 'up:MH_RUN'):
        F=balance(kit,key,F)
    waves=phases(F) if clip in ('MH_WALK','MH_RUN') else None
    out=[]
    for i,W in enumerate(F):
        u=i/spec['n']
        if key.startswith('dn:'):
            q={s:dict(base[i][s]) for s in SIDE}
            for j in q.values():
                if j['φ']<0:j['φ']*=.33
                j['a']+=16
                for k in ('d','e'):j[k]=float(np.clip(j[k],-17,17))
            w=put(W,q,kit.sex)
            # 短腿高抬跟時腳跟會撞背架。只在收刀跑步提高背架，走跑間由播放器淡入。
            lift = mat(np.eye(3), (0, .082 if clip=='MH_RUN' else 0, 0))
            out.append(Pose(w,q,{n:(None,lift@kit.hang(w,n)) for n in HAND},(.25,.25)))
            continue
        if waves is not None:
            q=gait(waves[i],clip=='MH_RUN')
        elif clip in HIT:
            duration=kit.clips.dur(clip)
            q=attack(clip,u*duration,duration)
        elif clip.startswith('Sword_Block'):
            recoil=np.sin(np.pi*u)**2 if clip.endswith('Hit') else 0
            q=dict(L=arm(22,41,5,48+3*recoil,-40,5,3),
                   R=arm(24,40,9,51+3*recoil,-35,8,2))
        else:
            q=rest(u,clip=='Sword_Idle')
        w=put(W,q,kit.sex)
        out.append(Pose(w,q,{n:(s,HELD(kit,w,n)) for n,s in HAND.items()},(1,1)))
    return out


GRAB = .36
# 以胸骨為基準反求兩把刀的背架。握住那一格同時定義手和刀，收拔共用。
def rack(kit):
    W = kit.clips.frames('Idle', 50, False, True)[0]
    grip = dict(R=arm(-29,84,100,74,18,-18,18), L=arm(-41,83,100,61,32,-18,18))
    w = put(W, grip, kit.sex)
    kit.stow = {n: np.linalg.inv(w['Spine2']) @ HELD(kit, w, n) for n in HAND}
    return grip


def draw(kit, F, base):
    start = {s: {k: float(np.clip(v,-17,17)) if k in ('d','e') else v
                 for k,v in base[0][s].items()} for s in SIDE}
    grip = kit.rack
    out = []
    for i, W in enumerate(F):
        u = i / (len(F)-1)
        # 胸骨局部的握點不能隨呼吸相位漂移，抓住前後用同一組肩胛基準。
        W = mix(W, F[0], 1-ease(abs(u-GRAB)/.24))
        # 肘先向外、手往後探。抽離時先向兩側分開，再轉前臂，避開大腿。
        q = track([(0, start), (GRAB, grip),
                   (.62, dict(R=arm(-22,72,96,40,24,-18,-3), L=arm(-32,70,94,39,35,-18,-3))),
                   (1, rest(0))], u)
        if u < GRAB:
            for j in q.values():
                j['a'] += 8*np.sin(np.pi*u/GRAB)**2
        elif u > .62:
            z = (u-.62)/.38
            for j in q.values():
                j['a'] += 26*np.sin(np.pi*z)
                j['p'] -= 27*np.sin(np.pi*z)**2
        w = put(W, q, kit.sex)
        g = {n: (s, HELD(kit,w,n)) if u >= GRAB else (None, kit.hang(w,n)) for n,s in HAND.items()}
        out.append(Pose(w, q, g, (.25+.75*ease((u-GRAB+.085)/.085),)*2))
    return out


def balance(kit, key, frames):
    """用角色原始骨長解站距。輸出局部差值，保留地圖每幀的地形修正和呼吸。"""
    W=frames[0]
    parent=kit.clips.parent
    delta={}
    drop=0.
    def joint(b,change):
        r=W[b][:3,:3]
        p=W[parent[b]][:3,:3]
        delta[b]=(p.T@r).T@(p.T@change@r)
    if key=='up:MH_RUN':
        joint('Spine',rx(11))
        joint('Neck',rx(-7))
    else:
        drop=.028
        down=np.array([0.,-drop,0.])
        for side,sign in SIDE.values():
            a,b,c=[side+i for i in ('UpLeg','Leg','Foot')]
            hip,knee,foot=[W[k][:3,3] for k in (a,b,c)]
            target=foot.copy()
            target[0]=hip[0]+sign*.11
            axis=target-hip-down
            length=np.linalg.norm(axis)
            axis/=length
            l1,l2=np.linalg.norm(knee-hip),np.linalg.norm(foot-knee)
            pole=np.array([sign*.35,0.,1.])
            u=(length*length+l1*l1-l2*l2)/(2*length)
            mid=hip+down+u*axis+nz(pole-axis*(axis@pole))*np.sqrt(max(0,l1*l1-u*u))
            def align(x,y):
                return np.array(Vector(x).rotation_difference(Vector(y)).to_matrix())
            thigh=align(knee-hip,mid-hip-down)
            shin=align(foot-knee,target-mid)
            joint(a,thigh)
            joint(b,thigh.T@shin)
            joint(c,shin.T)
    if not hasattr(kit,'balance'):kit.balance={}
    def save(r):
        q=Matrix(r.tolist()).to_quaternion()
        return [round(v,7) for v in (q.x,q.y,q.z,q.w)]
    kit.balance[key]={'drop':drop,'local':{k:save(v) for k,v in delta.items()}}
    def apply(F):
        result={}
        for name,v in F.items():
            up=parent[name]
            if up in result:
                m=result[up]@np.linalg.inv(F[up])@v
            else:
                m=v.copy()
                if name=='Hips':m[1,3]-=drop
            if name in delta:m[:3,:3]=m[:3,:3]@delta[name]
            result[name]=m
        return result
    return [apply(F) for F in frames]
