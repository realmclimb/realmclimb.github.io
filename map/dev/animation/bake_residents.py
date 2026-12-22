"""與 bake_rescue.py 共用 Blender 骨架。7 個實際模型各有兩段獨立上身片段。"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from blender_rig import *

roles = dict(brock='smith', fishv='vendor', ropev='vendor', vegv='vendor',
             warden='guard', selene='herb', kyle='passer')
duration = 3.5

def pose(a, variant, u):
    role = roles[a.name]
    t = 2*pi*u
    # 兩段首尾回到相同待機，手腕先停、肩稍後沉下。
    active = ease(.04,.245,u)*(1-ease(.77,.98,u))
    sway = sin(t)*.035
    beat = sin(3*t-.75)
    hit = ease(.12,.40,(u*3)%1)*(1-ease(.45,.68,(u*3)%1))
    pitch, yaw, lean = .03, 0, sway*.3
    look, nod = 0, 0
    # 腕相對肩，以兩節手臂總長為單位。末三值是掌指朝向。
    if role=='smith':
        if not variant:
            pitch=.08+.19*hit
            yaw=-.115+.16*hit
            nod=.26+.08*hit
            right=(.025,.11-.65*hit,.84, .12,.37-.96*hit,1)
            left=(-.09,-.51,.81, -.18,-.47,.76)
        else:
            yaw=-.21+.08*beat
            nod=.25
            right=(.07,-.24+.14*beat,.88, .39,-.04,.84)
            left=(-.09,-.38,.86,-.29,-.15,.82)
    if role=='vendor':
        if not variant:
            pitch=.18-.04*beat
            yaw=.18*sin(2*t)
            nod=.26
            right=(-.12+.16*sin(2*t),-.36,.91+.061*beat,.12,-.25,.74)
            left=(.12+.16*sin(2*t),-.36,.91-.061*beat,-.12,-.25,.77)
        else:
            yaw=-.24+.12*sin(t)
            look=-.25
            right=(-.53,-.18+.13*beat,.55,-.5,.27,.59)
            left=(.12,-.44,.83,-.21,.06,.71)
    if role=='guard':
        yaw=.35*sin(t)
        look=.46*sin(t+.32)
        right=(-.38,-.89,.22,-.07,-1,.08)
        left=(.38,-.89,.22,.07,-1,.08)
        if variant:
            nod=-.12
            right=(-.24,.39,.85,.71,.23,.55)
            left=(.38,-.86,.23,-.25,-.93,.16)
    if role=='herb':
        pitch=.115
        nod=.34
        if not variant:
            right=(.025+.072*cos(4*t),.065+.034*beat,.78+.081*sin(4*t),.28,-.86,.24)
            left=(-.09,-.61,.72,-.28,.06,.63)
        else:
            yaw=.14*sin(t)
            nod=.15
            right=(.19,.05+.075*beat,.76,.24,.46,.65)
            left=(-.13,-.48,.67,-.24,-.04,.69)
    if role=='passer':
        if not variant:
            right=(-.55,.19,.55,.51*beat,.92,.27)
            left=(.14,-.92,.12,.13,-.92,.19)
            look=-.38
            nod=.055+.075*sin(2*t)
        else:
            yaw=.18*sin(t)
            nod=-.13
            right=(-.71,.29,.17,-.61,.57,.12)
            left=(.68,.32,.19,.61,.55,.19)
    a.frame(a.p['Hips'])
    a.bend(pitch*active,lean,yaw*active, nod*active)
    a.d['Hips']=Q()
    a.d['Neck'] @= turn(0,look*active*.38)
    a.d['Head'] @= turn(0,look*active)
    for side,s in sides:
        arm,elbow,wrist=[a.p[side+k] for k in ('Arm','ForeArm','Hand')]
        length=(elbow-arm).length+(wrist-elbow).length
        x,y,z,dx,dy,dz=right if s<0 else left
        offset=V((.37*s,-.88,.22)).lerp(V((x,y,z)),active)
        # 提貨時腕部保留前伸，給腿和裙襬留空。放低手時不把掛物掃回褲管。
        if side=='Left' and role in ('vendor','herb'):
            offset=V((.4,-.48,.76)).lerp(V((x,y,z)),active)
        if role in ('smith','vendor','guard'):
            offset.z+=.17*sin(pi*active)
            offset.x+=.15*s*sin(pi*active)
        target=a.pos(side+'Arm')+offset*length
        line=a.p.get(side+'HandMiddle2',wrist+(wrist-elbow))-wrist
        direction=V((.17*s,-1,.21)).lerp(V((dx,dy,dz)),active)
        if side=="Left" and role in ("vendor","herb"):
            direction=V((.05,-.41,.84)).lerp(V((dx,dy,dz)),active)
        q=line.rotation_difference(direction)
        a.hand(side,target,V((.66*s,-.59,-1)),q)

def bake():
    clear()
    clips={}
    for name in roles:
        a=Actor(name,(.62,.48,.32,1))
        parts=clips[name]=[]
        for i in range(2):
            for j in range(85):
                pose(a,i,j/84)
                a.sample(j/24)
            c=a.clip(name+str(i),duration)
            c['tracks']=[o for o in c['tracks'] if 'Hips' not in o['name']]
            parts.append(c)
    Path('resident_clips.mjs').write_text('// Blender · bake_residents.py\nexport default '+json.dumps(clips,separators=(',',':'))+'\n')
if __name__=='__main__':bake()
