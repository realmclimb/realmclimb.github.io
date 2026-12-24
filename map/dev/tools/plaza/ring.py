"""在 map 下執行 blender -b -t 2 --python-exit-code 1 -P dev/tools/plaza/ring.py"""
from pathlib import Path
from math import pi, sin, cos, floor, ceil
from random import Random
import bpy
from mathutils import Vector as V

bpy.ops.wm.read_factory_settings(use_empty=True)
rng=Random(565255)
rand=rng.uniform
start,end=-3*pi/4,-pi/4
def xy(r,a,h):
    return V((r*cos(a),r*sin(a),h))

class Part:
    def __init__(self):
        self.points,self.faces,self.ink=[],[],[]
    def v(self,p,ink):
        if self is field and p.z>0:
            p.z*=min(1,max(0,clearance(p)/.36))
        self.points.append(tuple(p))
        self.ink.append(tuple(ink))
        return len(self.points)-1
    def save(self,name):
        m=bpy.data.meshes.new(name)
        m.from_pydata(self.points,[],self.faces)
        attr=m.attributes.new('_ink','FLOAT_VECTOR','POINT')
        for a,c in zip(attr.data,self.ink):
            a.vector=c
        for f in m.polygons:
            f.use_smooth=True
        m.update()
        m.calc_loop_triangles()
        bpy.context.collection.objects.link(bpy.data.objects.new(name,m))
        print(name,len(m.loop_triangles),flush=True)
field,rim,sprouts,grit=[Part() for _ in range(4)]
def clearance(p):
    # 鐘樓含門前石階，東北燈柱含腳座。交接處回到舊走面，保留暗側。
    return min((p.x*p.x+p.y*p.y)**.5-4.53, ((p.x-5.5)**2+(p.y-3)**2)**.5-.62)

def tuft(p):
    visible=clearance(p)>.14
    for i in range(rng.randint(4,8)):
        a=i*2.4
        root=p+xy(rand(.001,.016),a,0)
        cross=xy(rand(.005,.011),a+pi/2,0)
        tip=root+xy(rand(.02,.065),a,rand(.026,.078))
        knee=root.lerp(tip,.54)+V((0,0,.012))
        shade=rand(.94,1.18)
        if not visible:
            continue
        ids=[sprouts.v(q,V(c)*shade) for q,c in [
            (root-cross,(.14,.17,.038)),(root+cross,(.18,.20,.04)),
            (knee+cross,(.4,.5,.09)),(knee-cross,(.28,.36,.056)),(tip,(.68,.73,.17))]]
        sprouts.faces.extend([ids[:4],ids[2:]])
def gravel(p):
    size=rand(.005,.015)
    tint=V((.73,.59,.43))*rand(.55,1.15)
    phase=sin(p.x*49+p.y*32)*pi
    tri=[grit.v(p+xy(size*(.72 if i%2 else 1),phase+pi*i/2,0),tint*.58) for i in range(4)]
    top=grit.v(p+V((0,0,rand(.003,.007))),tint)
    for i in range(4):
        grit.faces.append([tri[i-1],tri[i],top])

def slab(mesh,r0,r1,a0,a1):
    # 以弧長建圓角矩形，沿同心圈彎曲。四圈輪廓依次是埋入、暗側、亮稜及磨平的石面。
    radius=(r0+r1)/2
    w=(a1-a0)*radius
    h=r1-r0
    if w<.09:
        return
    z=rand(-.0037,.0064)
    bevel=min(rand(.034,.061),w*.12)
    corners=[min(rand(.055,.133),w*.21) for _ in range(4)]
    path=[]
    for j in range(4):
        for k in range(3):
            path.append((j,k/2))
        # 沿弧加分段，留一兩筆斑駁缺角。
        for k in range(1,4 if j%2==0 else 2):
            path.append((j,1+k/(4 if j%2==0 else 2)))
    chip=rng.randrange(len(path)) if rng.random()<.41 else -1
    worn=[(rand(-.005,.006)+(.024 if i==chip else 0),rand(.948,1.036)) for i in range(len(path))]
    prev=[]
    hue=V((1,rand(.967,1.018),rand(.925,1.033)))*rand(.93,1.025)
    for step,(inset,height,light) in enumerate([(.016,-.011,.31),(.021,-.0057,.56),
        (.022+bevel*.55,z-.0006,1.19),(.023+bevel,z,.995)]):
        row=[]
        for i,(j,t) in enumerate(path):
            dent,shade=worn[i]
            margin=min(w*.17,inset+dent)
            def arc(k,u):
                r=corners[k]
                a=pi+(k+u)*pi/2
                x=r if k in (0,3) else w-r
                y=r if k<2 else h-r
                rad=max(.008,r-margin)
                return V((x+rad*cos(a),y+rad*sin(a)))
            pt=arc(j,t) if t<=1 else arc(j,1).lerp(arc((j+1)%4,0),t-1)
            # y 沿半徑，x 沿角度的反向，維持向上繞序。
            p=xy(r0+pt.y,a1-pt.x/radius,height+rand(-.00045,.00045))
            row.append(mesh.v(p,hue*(light*shade*(.78 if i==chip else 1))))
        if prev:
            for i in range(len(row)):
                mesh.faces.append([prev[i-1],prev[i],row[i],row[i-1]])
        prev=row
    center=mesh.v(xy(radius,(a0+a1)/2,z+.001),hue*1.01)
    for i in range(len(prev)):
        mesh.faces.append([prev[i-1],prev[i],center])
    if r1>5:
        if rng.random()<.37:
            tuft(xy(r0,rand(a0,a1),-.009))
        for _ in range(3):
            gravel(xy(r0+rand(-.009,.009),rand(a0,a1),-.007))
        for _ in range(3):
            gravel(xy(rand(r0,r1-.019),a0,-.007))

# 中心在塔下，單塊圓心石。先消耗原樣品中心石的亂數，保留已審南側的磨損。
slab(Part(),0,1.25,start,end)
center=field.v(xy(0,0,0),(1,1,1))
prev=[]
for r,z,shade in [(1.232,-.011,.35),(1.218,-.004,.58),(1.19,0,1.12),(1.16,.001,1)]:
    row=[field.v(xy(r,2*pi*i/48,z),(shade,)*3) for i in range(48)]
    if prev:
        for i in range(48):
            field.faces.append([prev[i-1],prev[i],row[i],row[i-1]])
    prev=row
for i in range(48):
    field.faces.append([row[i-1],row[i],center])

# 和原著色器的 floor(a) 一致。每圈只由磚號決定起訖角，
# 跨過四條對角線或 atan 的 ±π 時仍是同一塊磚。
remaining=[]
for ring in range(1,11):
    outer=ring==10
    r0=12.1 if outer else 1.25*ring
    r1=13 if outer else min(12.1,r0+1.25)
    n=56 if outer else floor(2*pi*(ring+.5)*1.25/1.75)
    phase=0 if outer else (ring*.382%1)*.9
    for k in range(n):
        a=2*pi*((k-phase)/n-.5)
        b=a+2*pi/n
        args=(rim if outer else field,r0,r1,a,b)
        if (min(b,end)-max(a,start))*(r0+r1)/2>=.09:
            slab(*args)
        else:
            remaining.append(args)
rng.seed(255565)
for args in remaining:
    slab(*args)
for obj,name in [(field,'Paving'),(rim,'Border'),(grit,'Grains'),(sprouts,'Weeds')]:
    obj.save(name)
path=Path(__file__).resolve().parents[3]/'m/PlazaRing'
bpy.ops.export_scene.gltf(filepath=str(path)+'.gltf',export_format='GLTF_SEPARATE',export_attributes=True)
path.with_suffix('.gltf').replace(path.with_suffix('.json'))
