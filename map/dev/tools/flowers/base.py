# 三叢蘆葦：莖、葉、穗在 Blender 用曲線掃出來，貼設定圖切下來的零件；每叢一個網格
import bpy,math,random,json,numpy as np
from mathutils import Vector,Matrix
UV=json.load(open('/dev/shm/flower/uv.json'))
bpy.ops.wm.read_factory_settings(use_empty=True);col=bpy.context.scene.collection
mt=bpy.data.materials.new('flower');mt.use_nodes=True;nt=mt.node_tree;tx=nt.nodes.new('ShaderNodeTexImage');tx.image=bpy.data.images.load('/dev/shm/flower/flower.png');b=nt.nodes['Principled BSDF'];nt.links.new(tx.outputs[0],b.inputs['Base Color']);nt.links.new(tx.outputs[1],b.inputs['Alpha']);b.inputs['Roughness'].default_value=1
def uv(k,u,v):x0,y0,x1,y1=UV[k];return(x0+(x1-x0)*u,1-(y0+(y1-y0)*v))
class M:
    def __init__(s):s.v=[];s.f=[];s.u=[];s.n=[]
    def strip(s,k,L,R,Us,N,flip=False):
        """L、R 兩側點列；Us 沿長度的貼圖座標；法線 N 往上偏，光影才柔"""
        b=len(s.v)
        for l,r,n in zip(L,R,N):s.v+=[l,r];s.n+=[n,n]
        for i in range(len(L)-1):
            a=b+i*2;q=[a,a+1,a+3,a+2];t=[uv(k,Us[i],1),uv(k,Us[i],0),uv(k,Us[i+1],0),uv(k,Us[i+1],1)]
            g=(s.v[q[1]]-s.v[q[0]]).cross(s.v[q[2]]-s.v[q[0]])
            if g.dot(s.n[a]+s.n[a+2])<0:q.reverse();t.reverse()
            s.f.append(tuple(q));s.u+=t
    def tube(s,C,R,k='stalk',ns=5,ulen=.42):
        b=len(s.v);d=0
        for i,c in enumerate(C):
            t=(C[min(i+1,len(C)-1)]-C[max(i-1,0)]).normalized();x=t.orthogonal().normalized();y=t.cross(x)
            for j in range(ns):
                a=j/ns*2*math.pi;o=x*math.cos(a)+y*math.sin(a);s.v.append(c+o*R[i]);s.n.append((o*.6+Vector((0,0,.55))).normalized())
        z=[0]
        for i in range(1,len(C)):z.append(z[-1]+(C[i]-C[i-1]).length)
        T=z[-1]
        for i in range(len(C)-1):
            for j in range(ns):
                q=b+i*ns+j;w=b+i*ns+(j+1)%ns;s.f.append((q,w,w+ns,q+ns));u0,u1=.02+.96*z[i]/T,.02+.96*z[i+1]/T;a0,a1=.1+.8*j/ns,.1+.8*(j+1)/ns
                s.u+=[uv(k,u0,a0),uv(k,u0,a1),uv(k,u1,a1),uv(k,u1,a0)]
def bez(p0,p1,p2,n):return[(p0*(1-t)**2+p1*2*t*(1-t)+p2*t*t) for t in[i/(n-1) for i in range(n)]]
UPZ=Vector((0,0,1))
def leaf(m,p,az,L,w,rise,droop,n=7):
    d=Vector((math.cos(az),math.sin(az),0));side=Vector((-d.y,d.x,0))
    c=bez(p,p+d*L*.38+UPZ*rise,p+d*L*.9+UPZ*(rise*1.15-droop),n);W=[.30,.85,1,.92,.72,.42,.06] if n==7 else [.3,1,.8,.1]
    tw=random.uniform(-.35,.35);A=[];B=[];N=[]
    for i,q in enumerate(c):
        t=(c[min(i+1,n-1)]-c[max(i-1,0)]).normalized();s=(Matrix.Rotation(tw*i/n,3,t)@side);nn=s.cross(t);nn=nn if nn.z>0 else -nn
        A.append(q-s*w*W[i]*.5);B.append(q+s*w*W[i]*.5);N.append((nn*.45+UPZ*.75+d*.2).normalized())
    m.strip('leaf',A,B,[i/(n-1) for i in range(n)],N)
def plume(m,p,dirv,L,cards=2,n=4):
    dirv=dirv.normalized();h=Vector((dirv.x,dirv.y,0));h=h.normalized() if h.length>.01 else Vector((1,0,0))
    c=[p+dirv*L*t+(h*.22-UPZ*.10)*L*t*t for t in[i/(n-1) for i in range(n)]]
    for k in range(cards):
        an=k*math.pi/cards+.5;A=[];B=[];N=[]
        for i,q in enumerate(c):
            t=(c[min(i+1,n-1)]-c[max(i-1,0)]).normalized();s=t.cross(UPZ).normalized();s=Matrix.Rotation(an,3,t)@s;hw=L*.29
            A.append(q-s*hw);B.append(q+s*hw);N.append((UPZ*.8+h*.3).normalized())
        m.strip('plume',A,B,[i/(n-1) for i in range(n)],N)
def clump(kind,seed,low=False):
    random.seed(seed);m=M();ns,rad,H=dict(a=(8,.16,.85),b=(15,.30,1.75),c=(7,.22,1.5))[kind];wind=Vector((.8,.35,0)).normalized()
    if low:ns=max(3,round(ns*.5))
    for i in range(ns):
        a=i*2.39996+random.uniform(-.3,.3);r=rad*math.sqrt((i+.5)/ns);p=Vector((math.cos(a)*r,math.sin(a)*r,-.05))
        out=Vector((math.cos(a),math.sin(a),0));h=H*random.uniform(.62,1.05)*(1.08-.35*r/rad)
        top=p+UPZ*h+out*r*random.uniform(.5,1.1)+wind*h*random.uniform(.06,.17);mid=p+UPZ*h*.55+out*r*.25
        broken=kind=='c' and i in(1,4);n=4 if low else 6;R0=random.uniform(.012,.017)*(1 if kind!='a' else .75)
        if broken:top=p+(top-p)*.55;mid=p+(mid-p)*.55
        c=bez(p,mid,top,n);m.tube(c,[R0*(1-.45*k/(n-1)) for k in range(n)],ns=3 if low else 4)
        t=(c[-1]-c[-2]).normalized()
        if broken:
            s=t.cross(UPZ).normalized()
            for an in(0,1.57):
                q=Matrix.Rotation(an,3,t)@s;L=.17;A=[c[-1]-t*L*.35-q*.03,c[-1]+t*L*.65-q*.03];B=[c[-1]-t*L*.35+q*.03,c[-1]+t*L*.65+q*.03]
                b0=len(m.v);m.v+=[A[0],B[0],B[1],A[1]];m.n+=[UPZ]*4;m.f.append((b0,b0+1,b0+2,b0+3));m.u+=[uv('broke',0,1),uv('broke',1,1),uv('broke',1,0),uv('broke',0,0)]
        elif kind!='a' and (i%2==0 or kind=='c' or random.random()<.35):plume(m,c[-1]-t*.03,t+wind*.35,random.uniform(.36,.5),2,3 if low else 4)
        for j in range({'a':4,'b':3,'c':3}[kind] if not low else 2):
            q=c[min(len(c)-2,(1+j+(i%2)) if not low else 1+j)];az=a+random.uniform(-1.,1.)+j*2.2;L=random.uniform(.6,1.05)*(1 if kind!='a' else .7)
            leaf(m,q,az,L,random.uniform(.085,.12)*(1 if kind!='a' else .8)*(1.35 if low else 1),L*random.uniform(.35,.6),L*random.uniform(.35,.75)*(1.35 if kind=='c' else 1),4 if low else 7)
    return m
OB=[]
for low in(False,True):
    for i,k in enumerate('abc'):
        m=clump(k,{'a':3,'b':11,'c':5}[k],low);me=bpy.data.meshes.new('RD'+k+('f' if low else ''));me.from_pydata([tuple(v) for v in m.v],[],m.f);l=me.uv_layers.new(name='uv')
        l.data.foreach_set('uv',np.array(m.u,np.float32).ravel());me.materials.append(mt);me.polygons.foreach_set('use_smooth',[True]*len(me.polygons));me.normals_split_custom_set_from_vertices([tuple(n) for n in m.n])
        o=bpy.data.objects.new(me.name,me);col.objects.link(o);OB.append(o);print(me.name,'面',sum(len(p.vertices)-2 for p in me.polygons),'高',round(max(v[2] for v in m.v),2))
        np.savez('/dev/shm/flower/'+me.name+'.npz',v=np.array([tuple(v) for v in m.v]),f=np.array(m.f),u=np.array(m.u),n=np.array([tuple(n) for n in m.n]))
bpy.ops.wm.save_as_mainfile(filepath='/dev/shm/flower/reed.blend')
# 看圖
import sys
sc=bpy.context.scene;sc.render.engine='CYCLES';sc.cycles.samples=20;sc.cycles.use_denoising=False;sc.view_settings.view_transform='Standard'
w=bpy.data.worlds.new('w');sc.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.75,.85,1,1);w.node_tree.nodes['Background'].inputs[1].default_value=.8
l=bpy.data.lights.new('s','SUN');l.energy=2.8;l.angle=.04;lo=bpy.data.objects.new('s',l);lo.rotation_euler=(.8,.2,-.7);col.objects.link(lo)
for i,o in enumerate(OB):o.location=((i%3)*1.9-1.9,(i//3)*0,0);o.location.x+=(i//3)*6.2
bpy.ops.mesh.primitive_plane_add(size=40);g=bpy.context.object;gm=bpy.data.materials.new('g');gm.use_nodes=True;gm.node_tree.nodes['Principled BSDF'].inputs[0].default_value=(.16,.24,.07,1);g.data.materials.append(gm)
c=bpy.data.objects.new('c',bpy.data.cameras.new('c'));col.objects.link(c);sc.camera=c;c.data.lens=50;c.location=(3.0,-11,2.1);c.rotation_euler=((Vector((3.0,0,.85))-c.location).to_track_quat('-Z','Y')).to_euler();sc.render.resolution_x=1600;sc.render.resolution_y=460;c.data.lens=38;sc.render.filepath='/dev/shm/flower/v.png'
bpy.ops.render.render(write_still=True)
