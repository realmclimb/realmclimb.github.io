"""在 .rig 暫存目錄執行 blender -b -t 4 -P /.../bake_rescue.py。片段格式為 THREE.AnimationClip。"""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from blender_rig import *

def lift(t):
    return ease(1.72,2.76,t)*(1-ease(4.45,5.34,t))

def palm(r,side,s):
    # 找掌面最高點而非腕骨。握住橫木時手掌朝上，指尖向前。
    if side not in r.palms:
        k=side+'Hand'
        line=(r.p[k+'Middle2']-r.p[k]).normalized()
        q=line.rotation_difference(Z)
        points=[q@(v-r.p[k]) for key,vv in r.skin.items() if key.startswith(k) for v in vv]
        flat=[v for v in points if .04<v.z<.16]
        tilt=math.atan2(sum(p.x*p.y for p in flat)*2,sum(p.x*p.x-p.y*p.y for p in flat))*.5
        q=Q(Z,-tilt)@q
        points=[Q(Z,-tilt)@p for p in points]
        r.palms[side]=(q,max(p.y for p in points if 0<p.z<.22))
    return r.palms[side]

def hero(r,t):
    # 前兩步以腳掌承重；第一次只繃住肩帶，第二次用髖伸展推起。
    low=ease(.68,1.23,t)*(1-ease(5.50,6.25,t))
    grasp=ease(.83,1.30,t)*(1-ease(5.36,5.68,t))
    effort=ease(1.30,1.46,t)*(1-ease(1.46,1.70,t))
    up=lift(t)
    run=1-ease(.38,.83,t)
    h=r.p['Hips'].y
    z=-.54-1.36*(1-ease(-.35,.79,t))+.093*low+.033*up
    if r.name=='f':z-=.023*low
    y=lerp(h-.029,.308,low)+.32*up+.018*effort+(.035 if r.name=='f' else -.003)*low+.035*run*sin(5*pi*t)
    r.frame((0,y,z))
    angle=.2*run+1.43*low-.72*up-.048*effort
    r.bend(angle,.05*low-.04*up,0,-angle*.98)
    for side,s in sides:
        phase=5*pi*t+(pi if s>0 else 0)
        rear=s<0
        sole=r.p[side+'Foot'].y
        ankle=V((s*.152,sole+run*.081*max(0,sin(phase)),z+run*.186*cos(phase)))
        foot=V((s*(.145 if rear else .176+.082*low),sole,.0))
        foot.z=-.283 if not rear else -.726-(.14 if r.name=="f" else .06)*low+.105*up
        if rear:foot.y+=(.078 if r.name=='f' else .09)*low
        r.foot(side,ankle.lerp(foot,1-run),(.78*low if rear else 0),V((s*.145,-1.35*low if rear else 0,1)))
        k=side+'Hand'
        q,dy=palm(r,side,s)
        rest=r.pos(side+'Arm')+V((s*.095,-.311+run*.155,.04+run*.206*cos(phase)))
        goal=V((s*.166,.30+.43*up-dy-.010,-.156))
        target=rest.lerp(goal,grasp)
        target.z-=.044*sin(pi*grasp)
        target.y-=.02*sin(pi*grasp)
        r.hand(side,target,V((s*.58,-.82+.71*run,-.64-.36*run)),Q().slerp(q,grasp))

def stride(u,side):
    # 支撐相的落腳點固定於地面；擺腿前後用五次曲線把速度接回地面。
    v=(u+(.5 if side=='Left' else 0))%1
    p=clamp((v-.54)/.46)
    return .27-v+p**3*(10-15*p+6*p*p),sin(pi*p)**2

def pair(g,l,t,walk=False):
    # 角色面朝 +Z，斷木沿 X。兩人走路共用相位與支撐腳，傷腳著地時多沉一下。
    reach=1 if walk else ease(5.18,6.32,t)
    u=t if walk else 0
    move=1 if walk else ease(6.25,6.8,t)
    if walk:t=6.8
    crawl=ease(2.46,3.45,t)+ease(3.45,4.45,t)
    rise=ease(4.30,5.63,t)
    kneel=ease(3.76,4.84,t)
    wiggle=(1-ease(2.4,2.85,t))*(.04*sin(t*6)+.02*sin(14*t))
    gz=.403+.56*crawl-.085*kneel
    phase=2*pi*u
    sink=(-.018*cos(2*phase)-.013*sin(phase))*move
    sway=.029*sin(phase)*move
    gy=.225+.128*sin(pi*kneel)+.09*kneel+.405*rise+sink
    g.frame((.68+sway,gy,gz))
    a=1.43-.63*kneel-.59*rise+wiggle
    g.bend(a,-.041*reach+.03*sin(phase)*move,.03*sin(t*11)*(1-rise),-.58*a)
    g.d['Hips']=turn(1.51*(1-kneel)+.18*kneel)
    approach=1-ease(3.36,5.43,t)
    lz=lerp(gz-.012,-2.02,approach)
    lx=1.269+.49*(1-ease(4.94,6.32,t))
    la=(t-3.36)*pi*3.7
    fast=ease(3.18,3.70,t)*approach**.35
    l.frame((lx+sway,.710+.028*fast*sin(2*la)+.6*sink,lz))
    l.bend(.12*fast+.083*reach,.009*reach,.03*sin(phase)*move,-.05*reach)
    l.d["Neck"]@=turn(0,0,-.16*reach)
    l.d["Head"]@=turn(0,0,-.18*reach)
    for side,s in sides:
        z,h=stride(u,side)
        start=.54*2*pi*t+(pi if s<0 else 0)
        step=sin(start)*sin(pi*crawl*.5)
        crawlFoot=V((.68+s*.153,.261+.034*max(0,step),gz-.639+.125*step))
        kneeFoot=V((.68+s*.157,.146,gz+(.24 if s<0 else -.392)))
        stand=V((.68+s*.158,.151+.086*h*move,gz+lerp(-s*.12,.968*z,move)))
        kneebase=crawlFoot.lerp(kneeFoot,kneel).lerp(stand,rise)
        kneebase.y+=(.104 if s>0 else -.032)*sin(pi*kneel)
        g.foot(side,kneebase,1.04*(1-kneel),V((s*.38,-1+kneel,kneel+.11)))
        lt=V((lx+s*.148,.12+.095*h*move+.093*fast*max(0,s*sin(la)),lz+.215*s*fast*cos(la)+lerp(-s*.11,.968*z,move)))
        l.foot(side,lt,0,V((.14*s,0,1)))
    for side,s in sides:
        k=side+'Hand'
        step=sin(2*pi*crawl*.85+(pi if s<0 else 0))
        struggle=wiggle*(1-kneel)
        crawlHand=V((.68+s*.38,.105+.092*max(0,step),gz+.61+step*.134+struggle))
        knee=g.pos(side+'Leg')+V((s*.062,.13,.046))
        hand=crawlHand.lerp(knee,ease(3.95,4.88,t))
        hand=hand.lerp(g.pos(side+'Arm')+V((.133*s,-.392,.072-.09*s*cos(phase)*move)),ease(5.26,5.88,t))
        orient=turn(-1.29*(1-kneel),0,-s*.37)
        if s>0:
            # 蓋文左手搭過露米後肩，前臂繞過後頸。
            contact=l.pos('RightArm')+V((-.128,.154,.155))
            hand=hand.lerp(contact,reach)+V((-.18,.09,.13))*sin(pi*reach)
            orient=orient.slerp(turn(.67,-.15,.32),reach)
        g.hand(side,hand,V((s*.83-(1.7*reach if s>0 else 0),-.31+.24*reach+.37*sin(pi*reach) if s>0 else -.31+.24*reach,-.71+2.7*reach)),orient)
        if s>0:
            axis=(g.pos("LeftForeArm")-g.pos("LeftArm")).normalized()
            g.d["LeftArm"]=Q(axis,-.82*reach)@g.d["LeftArm"]
        hand=l.pos(side+'Arm')+V((.101*s,-.272+.115*fast,.058-.17*s*fast*cos(la)-.11*s*move*cos(phase)))
        if s<0:hand=hand.lerp(g.pos('Spine1')+V((.246,-.014,-.111)),reach)
        l.hand(side,hand,V((s*.65,-.32,-.78)),turn(-.27,0,-s*.29))

def bake():
    clear()
    m,f,g,l=actors=[Actor(n,c) for n,c in zip(['m','f','gavin','lumi'],[(.27,.57,.81,1),(.27,.57,.81,1),(.74,.34,.14,1),(.28,.71,.51,1)])]
    clips={}
    for j in range(171):
        t=j/25
        hero(m,t);hero(f,t);pair(g,l,t)
        for a in actors:a.sample(t)
    # 伸臂經過身體中線時，極向量會接近腕軸。只平滑尚未搭上肩的這段，
    # 兩端的接觸鍵、手掌位置、腳步和整段時長均保留。
    for k in ['LeftArm', 'LeftForeArm', 'LeftHand']:
        data=g.record[k+'.quaternion']
        for _ in range(8):
            old=data.copy()
            for i in range(137,153):
                t,q=old[i]
                data[i]=(t,q.slerp(old[i-1][1].slerp(old[i+1][1],.5),.55))
    for a in actors:clips[a.name]=a.clip(a.name,6.8)
    for j in range(33):
        pair(g,l,j/32,True)
        for a in [g,l]:a.sample(.88*j/32)
    for a in [g,l]:clips[a.name+'Walk']=a.clip(a.name+'Walk',.88)
    Path('rescue.json').write_text(json.dumps(clips,separators=(',',':')))
    return actors

if __name__=='__main__':bake()
