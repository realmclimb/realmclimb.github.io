import sys;sys.path.append("/usr/local/lib/python3.13/site-packages")
import bpy,numpy as np,math,sys
z=np.load('/dev/shm/staff/woodA.npz');P,F,U,W,H,rows,rel=[z[k] for k in('P','F','U','W','H','rows','rel')];W=int(W);H=int(H);dz=float(z['dz'])
S=1.9/970;CX=142.5;CY=(27+998)/2
from scipy import ndimage as nd
bpy.ops.wm.read_factory_settings(use_empty=True);col=bpy.context.scene.collection
mt=bpy.data.materials.new('staff');mt.use_nodes=True;nt=mt.node_tree;tx=nt.nodes.new('ShaderNodeTexImage');tx.image=bpy.data.images.load('/dev/shm/staff/atlasA.png');b=nt.nodes['Principled BSDF'];nt.links.new(tx.outputs[0],b.inputs['Base Color']);b.inputs['Roughness'].default_value=.8
OB=[]
def add(P,F,U,smooth=True,pane=0,name='p'):
    P=np.asarray(P,float);V=np.c_[(P[:,0]-CX)*S,P[:,2]*S,(CY-P[:,1])*S].astype(np.float32);F=np.asarray(F)
    me=bpy.data.meshes.new(name);k=F.shape[1];me.vertices.add(len(V));me.vertices.foreach_set('co',V.ravel());me.loops.add(F.size);me.loops.foreach_set('vertex_index',F.ravel().astype(np.int32));me.polygons.add(len(F));me.polygons.foreach_set('loop_start',np.arange(0,F.size,k,dtype=np.int32));me.polygons.foreach_set('loop_total',np.full(len(F),k,np.int32))
    me.update(calc_edges=True);me.validate();U=np.asarray(U,float)
    uv=U if len(U)==F.size else U[F.ravel()]
    l=me.uv_layers.new(name='uv');l.data.foreach_set('uv',np.c_[(uv[:,0]+pane*W)/(2*W),1-uv[:,1]/H].astype(np.float32).ravel())
    me.polygons.foreach_set('use_smooth',np.full(len(F),smooth));me.materials.append(mt);o=bpy.data.objects.new(name,me);col.objects.link(o);OB.append(o);return o
def grid(nu,nv,wrapu=True):
    a=np.arange(nu*nv).reshape(nv,nu);b=np.roll(a,-1,1) if wrapu else a
    f=np.stack([a[:-1],b[:-1],b[1:],a[1:]],-1);f=f if wrapu else f[:,:-1];return f.reshape(-1,4)
add(P,F,U,name='wood')
np.savez('/dev/shm/staff/side.npz',V=np.c_[(P[:,0]-CX)*S,(CY-P[:,1])*S,-P[:,2]*S],sc=z['sc'],sw=z['sw'])
def lathe(prof,relief=0,nu=96,pane=1,name='lathe'):
    """prof: [(y,半徑,中心x)]"""
    pr=np.array(prof,float);nv=len(pr);th=np.arange(nu)/nu*2*np.pi;Q=[];T=[]
    for y,r,c in pr:
        # θ=0 是正面；圖上取樣沿弧長攤平，背面鏡射
        tri=2/np.pi*np.arcsin(np.sin(th));u=c+tri*min(r,span(y))*.9;T.append(np.c_[u,np.full(nu,y)])
        rr=r+(relief*nd.map_coordinates(rel,[np.full(nu,y),u+W],order=1,mode='nearest') if relief else 0)
        Q.append(np.c_[c+rr*np.sin(th),np.full(nu,y),-rr*np.cos(th)*.97])
    f=grid(nu,nv);add(np.vstack(Q),f[:,::-1],np.vstack(T),True,pane,name)
def span(y):return rows[int(np.clip(round(y)-480,0,len(rows)-1))][1]
cen=lambda y:np.interp(y,np.arange(480,999),rows[:,0])
def band(y0,y1,r,c,ri=14):
    b=3.2;pf=[(y0+3,ri),(y0+.3,r-b),(y0+.8,r-1.6),(y0+2,r-.4),(y0+b,r)]+[(y,r) for y in np.linspace(y0+b+1,y1-b-1,7)]+[(y1-b,r),(y1-2,r-.4),(y1-.8,r-1.6),(y1-.3,r-b),(y1-3,ri)]
    lathe([(y,q,c) for y,q in pf],.25,name='band')
c0=float(np.mean(cen(np.arange(495,632))));c1=float(np.mean(cen(np.arange(955,990))))
rb1=np.median([span(y) for y in range(496,508)]);rb2=np.median([span(y) for y in range(620,631)])
band(491,511.5,rb1,c0);band(614,634,rb2,c0)
wr=nd.gaussian_filter1d([span(y) for y in range(505,622)],3);wr=np.clip(wr,17.5,20.2)
lathe([(y,wr[int(round(y))-505]-.3,c0) for y in np.arange(508,618,1.)],.8,nu=160,name='wrap')
band(946,958.5,np.median([span(y) for y in range(949,956)]),c1)
rr=[(957,15),(957.6,20)]+[(y,span(y)) for y in np.arange(960,996,1.5)]+[(997,8),(998,.3)]
ry=np.array(rr);ry[4:-2,1]=nd.gaussian_filter1d(ry[4:-2,1],1.2);ry[-6:-1,1]=np.sqrt(np.maximum(0,1-((ry[-6:-1,0]-ry[-7,0])/(998.3-ry[-7,0]))**2))*ry[-7,1]
lathe([(y,r,c1) for y,r in ry],.25,name='pommel')
# ---- 水晶：八面稜柱雙錐，平面著色；正面照圖、背面鏡射
X0=163.;sec=[(121.5,3.2),(134.,13.5),(177.5,27.),(220.,.6)];nf=8;ph=np.pi/nf
ring=[np.array([(X0+r*np.sin(a),y,-r*np.cos(a)*.92) for a in np.arange(nf)*2*np.pi/nf+ph]) for y,r in sec]
Q=[];Fc=[];T=[]
for a,b_ in zip(ring[:-1],ring[1:]):
    for i in range(nf):
        k=len(Q);q=[a[i],b_[i],b_[(i+1)%nf],a[(i+1)%nf]];Q+=q;Fc.append([k,k+1,k+2,k+3])
        up=[(153,161,156,170),(161,171,156,175),(173,182,158,172)][(i+(a is ring[0]))%3] if a is not ring[1] and a is not ring[2] else [(150,161,183,205),(163,172,184,206),(141,151,181,193)][i%3]
        if a is ring[1]:up=[(153,161,156,171),(172,181,158,172),(146,151,163,174)][i%3]
        T+=[(up[0]+1,up[2]),(up[0],up[3]),(up[1],up[3]),(up[1]-1,up[2])]
Q=[(p[0],p[1],p[2]+dz) for p in Q];add(Q,Fc,T,False,1,'crystal')
def tube(C,r,closed=False,ns=12,uvc=None,name='tube'):
    C=np.asarray(C,float)+[0,0,dz];n=len(C);tg=np.roll(C,-1,0)-np.roll(C,1,0)
    if not closed:tg[0]=C[1]-C[0];tg[-1]=C[-1]-C[-2]
    tg/=np.linalg.norm(tg,axis=1)[:,None];r=np.broadcast_to(r,(n,)).copy();ref=np.array([0,0,1.]) if abs(tg[0][2])<.9 else np.array([1.,0,0]);Q=[];T=[]
    for i in range(n):
        ref=ref-tg[i]*(ref@tg[i]);ref/=np.linalg.norm(ref);bi=np.cross(tg[i],ref)
        for a in np.arange(ns)/ns*2*np.pi:
            d=np.cos(a)*ref+np.sin(a)*bi;Q.append(C[i]+r[i]*d);T.append((uvc[0]+uvc[2]*(d[0]*.5+(i%23)/23-.5),uvc[1]+uvc[3]*d[1]))
    f=grid(ns,n)
    if closed:
        a=np.arange(ns);k=(n-1)*ns;f=np.vstack([f,np.c_[k+a,k+(a+1)%ns,(a+1)%ns,a]])
    add(Q,f,T,True,1,name)
gold=(370-240+12.5,964,14,4)   # 取杖尾銅色那一塊
th=np.arange(48)/48*2*np.pi
tube(np.c_[166.5+10.6*np.sin(th),104-10.6*np.cos(th),0*th],2.6,True,uvc=gold,name='ring')
tube([(166.5,70,0),(166.5,80,0),(166.5,90,0),(166.5,97.5,0)],[3.4,3.4,3.2,2.6],uvc=gold,ns=14)
s=np.arange(28)/28*2*np.pi;tube(np.c_[165+0*s,118.3+5.2*np.cos(s),5.2*np.sin(s)],2.1,True,uvc=gold)
rad=lambda y:np.interp(y,[a for a,_ in sec],[b for _,b in sec])
def loop(yc,tilt,rw,ph2):
    C=[]
    for a in np.arange(64)/64*2*np.pi:
        y=yc+tilt*np.sin(a)*(1 if True else 0)+1.2*np.sin(2*a+ph2);r=rad(y)*(.955+.045*np.cos(nf*(a-ph)-np.pi))+1.1
        C.append((X0+r*np.sin(a),y,-r*np.cos(a)*.92))
    tube(C,rw,True,ns=10,uvc=gold,name='wire')
loop(142,9.5,1.7,0);loop(142,-9.5,1.7,1.);loop(134.5,1.5,1.5,2.)
bpy.ops.object.select_all(action='DESELECT')
for o in OB:o.select_set(True)
bpy.context.view_layer.objects.active=OB[0];bpy.ops.object.join();o=bpy.context.object
bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.quads_convert_to_tris();bpy.ops.object.mode_set(mode='OBJECT')
bpy.ops.wm.save_as_mainfile(filepath='/dev/shm/staff/A.blend')
bpy.ops.export_scene.gltf(filepath='/dev/shm/staff/highA.glb',export_format='GLB',use_selection=True,export_yup=True);print('完成',len(o.data.polygons))
