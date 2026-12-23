"""雙刀專用。沿用遊戲骨長、步相與命中時間，Blender 內以人體關節角度擺兩側完整指鏈。
兩版擇優合併：站、走是 Claude 版（身體略側、右刀在後左刀在前、刀尖朝下外）；跑、戰鬥待機、三連、格擋、拔收是 Astra 版。"""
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


STEP = {'feet': {'L': (.19, .15, 14), 'R': (-.2, -.15, 58)}, 'yaw': -20, 'twist': -8, 'fwd': 3}
#          φ    a   r   b    p   d   e    順序同 arm.KEYS
STAND = {'R': (-33, 32, 2, 20, 4, 18, 0), 'L': (0, 35, -2, 22, -34, 18, 0)}
# 走：右手的一圈（左手差半圈）。前擺到底、往回擺、後擺到底、往前擺
WALK = [(.25, (2, 25, 4, 21, -14, 16, 0)), (.5, (-11, 24, 2, 18, -14, 12, 0)), (.75, (-27, 25, 0, 13, -16, 18, 0)), (0, (-15, 24, 2, 17, -14, 18, 0))]


def rest(u, alert=False):
    a = np.sin(2*np.pi*u)
    b = np.cos(2*np.pi*u)
    if alert:
        return dict(L=arm(6+2*a,38,-10,52+2*b,-54,16,1),
                    R=arm(-32+a,46,-6,39-3*b,-47,16,1))
    # 呼吸時兩把刀尖各自小幅晃，左右差四分之一拍
    q = {}
    for s in SIDE:
        t = 2*np.pi*(u + (.27 if s=='L' else 0)); q[s] = arm(*STAND[s])
        q[s]['d'] += 1.5*np.sin(t)-1.5; q[s]['p'] += 2.2*np.sin(t-.8); q[s]['a'] += .8*np.sin(t-1.6); q[s]['b'] += 1.2*np.sin(t-.4)
    return q


def phases(F):
    # 用兩膝前後差的一次諧波消除原片重複格與腳落地時的折點。
    # 左膝在前時右臂在前。頭尾共用相同取樣，不用世界時間。
    z = np.array([W['RightLeg'][2,3]-W['LeftLeg'][2,3] for W in F[:-1]])
    t = 2*np.pi*np.arange(len(F))/len(z)
    a = np.angle(z @ np.exp(-1j*t[:-1]))
    return np.cos(t+a-.06)


# 跑步三種握法（製作人 12-23 要看過再選）。每側兩組角度：手臂擺到最後面、最前面；中間照步相內插，side＝中途多外展幾度。
# 甲＝反手貼前臂往後收；乙＝正手壓低拖在身後兩側；丙＝右刀在前、左刀在後，兩臂小幅交錯
TRAIL = ((-52, 21, -20, 12, -66, 18, 2), (-44, 23, -26, 16, -74, 18, 2))      # 拖在身後的那隻手
RUNS = {
    '甲': dict(back=True, slant=36, L=((-40, 21, 4, 62, 2, 18, 2), (20, 18, 16, 88, 10, 18, 2)), side=6),
    '乙': dict(slant=42, L=TRAIL, side=2),
    '丙': dict(slant=(26, 42), R=((-4, 24, 22, 52, 2, 14, 2), (18, 18, 26, 64, 4, 12, 2)), L=TRAIL, side=3),
}
RUN = '現行'      # 還沒選定前，遊戲裡維持原本的跑步


def gait(phase, style=None):
    style = style or RUN; q = {}
    if style == '現行':
        for s, (_, k) in SIDE.items():
            t = (1+k*phase)*.5      # 前擺折肘，後擺時先打開手肘，保留離腰空間讓護手通過
            q[s] = arm(-59+69*t, 23+7*np.sin(np.pi*t)+2*t*t, -8-14*t, 15+76*t, -83+40*t, 18-5*t, 1)
        return q
    st = RUNS[style]
    for s, (_, k) in SIDE.items():
        t = (1+k*phase)*.5; a, b = [np.array(v, float) for v in st.get(s, st['L'])]
        q[s] = arm(*(a+(b-a)*t)); q[s]['a'] += st['side']*np.sin(np.pi*t)
    return q


def GRIP(kit, W, name):
    """跑步的握法：slant＝握把斜過手掌幾度（可右左不同）；back＝反手，刀從小指側出來、刀背貼著前臂、刃朝外"""
    side, st = HAND[name], RUNS[RUN]; a = st['slant']; a = a if np.isscalar(a) else a[side == 'L']
    return kit.held(W, side, a, turn=rx(180) @ rz(-EDGE[side]) if st.get('back') else rz(EDGE[side]))


def walk(u):
    q = {s: arm(*map(float, cycle(WALK, u + (.5 if s=='L' else 0)))) for s in SIDE}
    q['L']['a'] += 3; q['L']['p'] -= 5; q['L']['b'] += 4      # 左右不要完全一樣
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
    base_=F
    if key in ('up:Idle', 'up:MH_WALK', 'up:MH_RUN'):      # 連腰腿一起擺，只匯出和原動作的差
        F=[stance(kit,W,**STEP) if clip=='Idle' else lean(kit,W,16 if clip=='MH_RUN' else 3) for W in F]
    waves=phases(F) if clip=='MH_RUN' else None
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
            q=gait(waves[i])
        elif clip=='MH_WALK':
            q=walk(u)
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
        grip = GRIP if waves is not None and RUN in RUNS else HELD
        out.append(Pose(w,q,{n:(s,grip(kit,w,n)) for n,s in HAND.items()},(1,1),base_[i] if F is not base_ else None))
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
