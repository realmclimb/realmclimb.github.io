# 舊棧道段：在 Blender 裡一片一片疊木板、樑與鐵釘，再把製作人的四面圖投到表面
import bpy,bmesh,math,random,sys,numpy as np
VOX=float(sys.argv[1]) if len(sys.argv)>1 else .0105
random.seed(7);S=1/182.5
def wipe():
    bpy.ops.wm.read_factory_settings(use_empty=True)
wipe();col=bpy.context.scene.collection;OB=[]
fx=lambda x:(x-CX)*S
fz=lambda y:(BY-y)*S
bx=lambda x:-(x-1149)*S            # 背面圖左邊＝世界的右邊
ez=lambda y:(449-(y-546)/1.036-88)*S+0*y
def eyL(x):return -D/2+(x-323)*D/196   # 左下格：正面在畫面左
def eyR(x):return  D/2-(x-1013)*D/195  # 右下格：正面在畫面右
def stone(x0,x1,y0,y1,z0,z1,b=.10,j=.014):
    """一塊石頭：先抖動八個角，再倒角"""
    if x0>x1:x0,x1=x1,x0
    if y0>y1:y0,y1=y1,y0
    if z0>z1:z0,z1=z1,z0
    bm=bmesh.new();bmesh.ops.create_cube(bm,size=1)
    for v in bm.verts:
        v.co.x=(x0 if v.co.x<0 else x1)+random.uniform(-j,j)*.6;v.co.y=(y0 if v.co.y<0 else y1)+random.uniform(-j,j);v.co.z=(z0 if v.co.z<0 else z1)+random.uniform(-j,j)*.5
    b=min(b,.24*min(x1-x0,y1-y0,z1-z0));bmesh.ops.bevel(bm,geom=bm.edges[:]+bm.verts[:],offset=b,segments=3,profile=.55,affect='EDGES')
    me=bpy.data.meshes.new('stone');bm.to_mesh(me);bm.free();o=bpy.data.objects.new('stone',me);col.objects.link(o);OB.append(o);return o

L=4.0;W2=2.43/2;K=4.0/667
XB=[(p/2+825) for p in (22,130,232,332,434,541,643,746,846,943,1047,1152,1253,1362)]
tx=lambda p:(p-836)*K-L/2+.0          # 上視圖直欄 → 長邊
ty=lambda q:-((q-347.5)*(2*W2/405))  # 上視圖橫列 → 寬（圖下緣＝正面 −Y）
for i in range(13):
    a,b=tx(XB[i])+.004,tx(XB[i+1])-.004;a=max(a,-L/2);b=min(b,L/2);e0,e1=random.uniform(-.012,.012),random.uniform(-.012,.012);dz=random.uniform(-.006,.004)
    stone(a,b,-W2+.012+e0,W2-.012+e1,-.135,dz,b=.020,j=.003)
for s_ in(-1,1):
    stone(-L/2+.012,L/2-.012,s_*(W2-.02),s_*(W2-.02-.17),-.345,-.125,b=.018,j=.004)
    stone(-L/2+.02,L/2-.02,s_*.853-.17,s_*.853+.17,-.50,-.125,b=.03,j=.004)
    stone(s_*1.575-.19,s_*1.575+.19,-1.10,1.10,-.525,-.33,b=.025,j=.005)
NT=[(61,93),(166,196),(268,),(376,400),(471,505),(583,606),(680,707),(784,),(883,),(982,1011),(1091,1110),(1195,1212),(1290,1321)]
NB=[(62,91),(169,196),(268,),(385,),(471,505),(585,606),(682,703),(790,),(886,),(980,1013),(1090,1108),(1196,1211),(1290,1321)]
for R,q in((NT,72/2+130),(NB,788/2+130)):
    for r in R:
        for p in r:
            bpy.ops.mesh.primitive_uv_sphere_add(segments=14,ring_count=8,radius=.036,location=(tx(p/2+825),ty(q),-.004));o=bpy.context.object;o.scale=(1,1,.62);bpy.ops.object.transform_apply(location=True,rotation=True,scale=True);OB.append(o)
bpy.ops.object.select_all(action='DESELECT')
for o in OB:o.select_set(True)
bpy.context.view_layer.objects.active=OB[0];bpy.ops.object.join();o=bpy.context.object
m=o.modifiers.new('r','REMESH');m.mode='VOXEL';m.voxel_size=VOX;m.use_smooth_shade=True
me=bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()));o.modifiers.clear();o.data=me
bpy.ops.object.modifier_add(type='SMOOTH');o.modifiers[0].factor=.5;o.modifiers[0].iterations=1;bpy.ops.object.modifier_apply(modifier=o.modifiers[0].name);me=o.data
n=len(me.vertices);V=np.empty(n*3,np.float32);me.vertices.foreach_get('co',V);V=V.reshape(-1,3);N=np.empty(n*3,np.float32);me.vertex_normals.foreach_get('vector',N);N=N.reshape(-1,3)
print('點',n,flush=True)
mp=np.load('dmaps.npz');rel=mp['rel'];moss=mp['moss'];H,W=rel.shape
GX=np.array(XB)
def proj(P,M):
    out=np.zeros((len(P),2),np.float32);x,y,z=P.T
    d=(np.abs(M)*np.array([1,1,.95])).argmax(1);bd=z>-.128
    px=836+(x+L/2)/K;py=347.5-y/(2*W2/405)
    # 每片板各自夾在板內，邊線只留一點
    i=np.clip(np.searchsorted(GX,px)-1,0,12);pc=np.clip(px,GX[i]+2.2,GX[i+1]-2.2)
    sx=48+(x+L/2)*182.5;sz=816-z*182.5;e=953+(y+W2)*180;ez=815-z*180
    k=(d==2);out[k]=np.c_[np.clip(pc[k],839,1502),np.clip(py[k],149,546)]
    k=(d==2)&(M[:,2]<0)&~bd;out[k]=np.c_[np.clip(sx[k],60,765),852+((y[k]*180)%20)]
    k=(d==1);q=np.where(bd[k],np.clip(sz[k],819,837),np.clip(sz[k],845,876));out[k]=np.c_[np.clip(sx[k],51,775),q]
    k=(d==1)&(z<-.35)&(np.abs(y)>1.0)&(np.abs(np.abs(x)-1.575)<.2);out[k]=np.c_[np.clip(sx[k],95,732),np.clip(sz[k],884,909)]
    k=(d==0);inn=np.abs(x[k])<L/2-.06;q=np.clip(ez[k],818,914);q=np.where(inn,np.where(bd[k],843.,np.clip(ez[k],888,912)),q);r=np.clip(e[k],957,1386);r=np.where(inn,np.clip(1060+(y[k]*60),1060,1285),r);r=np.where(~inn&(q>882),np.clip(r,977,1366),r);out[k]=np.c_[r,q]
    return out
def samp(a,p):
    x=np.clip(p[:,0],0,W-1.01);y=np.clip(p[:,1],0,H-1.01);i=x.astype(int);j=y.astype(int);u=x-i;v=y-j
    return (a[j,i]*(1-u)+a[j,i+1]*u)*(1-v)+(a[j+1,i]*(1-u)+a[j+1,i+1]*u)*v
def noise(P,sc,seed):
    q=P/sc+seed*17.3;i=np.floor(q).astype(np.int64);f=q-i;f=f*f*(3-2*f);o=0
    for a in(0,1):
        for b in(0,1):
            for c in(0,1):
                h=(i[:,0]+a)*374761393+(i[:,1]+b)*668265263+(i[:,2]+c)*2147483647+seed*9973;h=(h^(h>>13))*1274126177;h=((h^(h>>16))&0xffff)/65535.
                o=o+h*np.abs(1-a-f[:,0])*np.abs(1-b-f[:,1])*np.abs(1-c-f[:,2])
    return o*2-1

pv=proj(V,N);r=samp(rel,pv);ms=samp(moss,pv)*(N[:,2]>-.5)
top=(N[:,2]>.6)
h=.0045*r*(1-ms)+.002*noise(V*np.array([1,.12,1],np.float32),.035,1)+ms*(.010+.010*noise(V,.028,3))*np.where(top,.6,1)
def crack(a,b,w,dp):
    global h
    a=np.array([a[0]/2+825,a[1]/2+130]);b=np.array([b[0]/2+825,b[1]/2+130]);ab=b-a;t=np.clip(((pv-a)@ab)/(ab@ab),0,1);d=np.linalg.norm(pv-(a+t[:,None]*ab),axis=1);h=h-top*dp*np.clip(1.25-d/w,0,1)
crack((943,115),(924,210),2.6,.045);crack((924,210),(905,318),3.2,.05);crack((905,318),(916,375),3.0,.05);crack((916,375),(899,440),2.0,.035);crack((899,440),(894,760),1.4,.018);crack((916,375),(930,445),1.4,.02)
me.vertices.foreach_set('co',(V+N*h[:,None].astype(np.float32)).ravel());me.update()
np_=len(me.polygons);li=np.empty(len(me.loops),np.int32);me.loops.foreach_get('vertex_index',li);pn=np.empty(np_*3,np.float32);me.polygons.foreach_get('normal',pn);pn=pn.reshape(-1,3)
lt=np.empty(np_,np.int32);me.polygons.foreach_get('loop_total',lt);pi=np.repeat(np.arange(np_),lt)
# 面朝哪格用平滑後的法線決定，免得小凹凸來回跳格
fn=np.zeros((np_,3),np.float32);np.add.at(fn,pi,N[li]);fn/=np.linalg.norm(fn,axis=1)[:,None]+1e-9
fc=np.zeros((np_,3),np.float32);np.add.at(fc,pi,V[li]);fc/=lt[:,None]
uv=proj(V[li],fn[pi]);uv=np.c_[(uv[:,0]+.5)/W,1-(uv[:,1]+.5)/H].astype(np.float32)
l=me.uv_layers.new(name='uv');l.data.foreach_set('uv',uv.ravel())
keep=np.ones(np_,bool)
bm=bmesh.new();bm.from_mesh(me);bmesh.ops.triangulate(bm,faces=bm.faces[:]);bm.to_mesh(me);bm.free()
mt=bpy.data.materials.new('wall');mt.use_nodes=True;nt=mt.node_tree;tx=nt.nodes.new('ShaderNodeTexImage');tx.image=bpy.data.images.load('/dev/shm/wall/dock4.png');nt.links.new(tx.outputs[0],nt.nodes['Principled BSDF'].inputs['Base Color']);me.materials.clear();me.materials.append(mt)
bpy.ops.wm.save_as_mainfile(filepath='/dev/shm/wall/dock.blend')
bpy.ops.export_scene.gltf(filepath='/dev/shm/wall/dock.glb',export_format='GLB',use_selection=True,export_yup=True)
print('完成',len(me.polygons))
