"""Blender 4.3 背景烘焙。暫存 .rig 由 extract_rig.mjs 取樣，保留遊戲 Y 向上、+Z 朝前。"""
import bpy, json, math, uuid
from pathlib import Path
from mathutils import Vector as V, Quaternion as Q
from math import pi, sin, cos, sqrt

X,Y,Z=V((1,0,0)),V((0,1,0)),V((0,0,1))
sides=[('Right',-1),('Left',1)]
def turn(x=0,y=0,z=0):return Q(Y,y)@Q(X,x)@Q(Z,z)
def quat(v):return Q((v[3],*v[:3])).normalized()
def clamp(x):return max(0,min(1,x))
def ease(a,b,t):
    k=clamp((t-a)/(b-a))
    return k*k*(3-2*k)
def lerp(a,b,u):return a+(b-a)*u

def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)

class Actor:
    def __init__(self,name,color):
        self.name=name
        d=json.loads(Path(name+'.rig').read_text())
        self.b={o['name']:o for o in d['joints']}
        self.p={k:V(o['point']) for k,o in self.b.items()}
        self.w={k:quat(o['rotation']) for k,o in self.b.items()}
        self.palms={}
        arm=bpy.data.armatures.new(name)
        obj=self.arm=bpy.data.objects.new(name,arm)
        bpy.context.collection.objects.link(obj)
        bpy.context.view_layer.objects.active=obj
        bpy.ops.object.mode_set(mode='EDIT')
        for k in self.b:
            b=arm.edit_bones.new(k)
            b.head=self.p[k];b.tail=b.head+self.w[k]@Y*.065
            b.align_roll(self.w[k]@Z)
        for k,o in self.b.items():
            if o['parent']:arm.edit_bones[k].parent=arm.edit_bones[o['parent']]
        bpy.ops.object.mode_set(mode='OBJECT')
        mesh=bpy.data.meshes.new(name)
        idx=d['indices']
        # 舊抽樣檔的整數蒙皮權重與座標都是 255 倍。
        points=[V(p)/(255 if sum(a for _,a in weights)>2 else 1) for p,weights in d['vertices']]
        mesh.from_pydata(points,[],list(zip(idx[::3],idx[1::3],idx[2::3])))
        m=self.mesh=bpy.data.objects.new(name+'Skin',mesh)
        m.color=color
        bpy.context.collection.objects.link(m)
        m.modifiers.new('Skin','ARMATURE').object=obj
        keys=list(self.b)
        groups=[m.vertex_groups.new(name=k) for k in keys]
        self.skin={k:[] for k in keys}
        for i,(_,weights) in enumerate(d['vertices']):
            total=sum(a for _,a in weights)
            for j,a in weights:groups[j].add([i],a/total,'REPLACE')
            self.skin[keys[max(weights,key=lambda w:w[1])[0]]].append(points[i])
        self.frame(self.p['Hips'])
        self.record={}
    def frame(self,hips):
        self.d={};self.at={'Hips':V(hips)}
    def pos(self,k):
        if k not in self.at:
            p=self.b[k]['parent']
            self.at[k]=self.pos(p)+self.delta(p)@(self.p[k]-self.p[p])
        return self.at[k]
    def delta(self,k):
        if not k:return Q()
        if k in self.d:return self.d[k]
        return self.delta(self.b[k]['parent'])
    def bend(self,pitch,lean=0,yaw=0,neck=0):
        for k,u in [('Hips',.36),('Spine',.58),('Spine1',.82),('Spine2',1),('Neck',1),('Head',1)]:
            self.d[k]=turn(pitch*u+(neck if k=='Head' else neck*.4 if k=='Neck' else 0),yaw*u,lean*u)
    def solve(self,k,j,end,target,pole,limit=147):
        # 兩節反解，固定骨長。限制肘膝折角，再沿極向量決定彎曲平面。
        a=self.p[j]-self.p[k];b=self.p[end]-self.p[j]
        l,h=a.length,b.length
        v=V(target)-self.pos(k)
        n=v.normalized()
        r=max(sqrt(l*l+h*h+2*l*h*cos(math.radians(limit))),min(l+h-.0004,v.length))
        f=(l*l-h*h+r*r)/(2*r)
        u=(pole-n*pole.dot(n)).normalized()
        one=n*f+u*sqrt(max(0,l*l-f*f))
        two=n*r-one
        # 先把上段對準，再將同一轉角帶到下段，保留原始扭轉。
        q=self.delta(self.b[k]['parent'])
        self.d[k]=(q@a).rotation_difference(one)@q
        q=self.d[k]
        self.d[j]=(q@b).rotation_difference(two)@q
    def foot(self,side,goal,pitch=0,pole=Z):
        self.solve(side+'UpLeg',side+'Leg',side+'Foot',goal,pole,149)
        self.d[side+'Foot']=turn(pitch)
    def hand(self,side,goal,pole,rotation):
        self.solve(side+'Arm',side+'ForeArm',side+'Hand',goal,pole)
        self.d[side+'Hand']=rotation
    def draw(self):
        for k,o in self.b.items():
            b=self.arm.pose.bones[k]
            if k not in self.d:
                b.rotation_quaternion=Q()
                continue
            w=self.w[k]
            b.rotation_quaternion=w.inverted()@self.delta(o['parent']).inverted()@self.d[k]@w
        self.arm.pose.bones['Hips'].location=self.w['Hips'].inverted()@(self.at['Hips']-self.p['Hips'])
    def sample(self,t):
        self.draw()
        for k in self.d:
            q=quat(self.b[k]['local'])@self.arm.pose.bones[k].rotation_quaternion
            self.record.setdefault(k+'.quaternion',[]).append((t,q.normalized()))
        w=self.w['Hips'];offset=V(self.b['Hips']['offset'])
        self.record.setdefault('Hips.position',[]).append((t,offset+quat(self.b['Hips']['local'])@self.arm.pose.bones['Hips'].location/self.b['Hips']['scale']))
    def clip(self,name,duration):
        tracks=[]
        for key,data in self.record.items():
            rotation=key.endswith('quaternion')
            # 遞迴刪除可用球面插值還原的中間鍵，最大誤差 0.08 度／0.3 mm。
            keep={0,len(data)-1}
            def thin(i,j):
                if j<=i+1:return
                a,u=data[i];b,v=data[j]
                error,mid=(.0014 if rotation else .0003),None
                for k in range(i+1,j):
                    t,q=data[k];x=(t-a)/(b-a)
                    if rotation:
                        r=u.slerp(v,x)
                        d=min(sum((m-n)**2 for m,n in zip(r,q)),sum((m+n)**2 for m,n in zip(r,q)))**.5*2
                    else:d=(u.lerp(v,x)-q).length
                    if d>error:error,mid=d,k
                if mid:
                    keep.add(mid);thin(i,mid);thin(mid,j)
            thin(0,len(data)-1)
            times=[];values=[];prev=None
            for i in sorted(keep):
                t,q=data[i];times.append(round(t,6))
                if rotation:
                    if prev and q.dot(prev)<0:q=-q
                    prev=q
                    q=(q.x,q.y,q.z,q.w)
                values.extend(round(x,6) for x in q)
            tracks.append(dict(name='mixamorig'+key,times=times,values=values,type='quaternion' if rotation else 'vector'))
        self.record={}
        return dict(name=name,duration=duration,tracks=tracks,uuid=str(uuid.uuid5(uuid.NAMESPACE_URL,"realmclimb/"+name)))
