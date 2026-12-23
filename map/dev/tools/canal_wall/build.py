# 水道石牆段：在 Blender 裡逐塊疊石、刻浮雕、長青苔，再把製作人的四面圖投到表面
import bpy,bmesh,math,random,sys,numpy as np
VOX=float(sys.argv[1]) if len(sys.argv)>1 else .022
random.seed(7);S=9.4/700;D=2.62;CX=387.5;BY=449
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
def paver(x0,x1,y0,y1,z0,z1,side):
    """縴道石板：走面平、縫淺；朝牆外的那條上緣才有大倒角"""
    bm=bmesh.new();bmesh.ops.create_cube(bm,size=1);j=.004
    for v in bm.verts:
        v.co.x=(x0 if v.co.x<0 else x1)+random.uniform(-j,j);v.co.y=(y0 if v.co.y<0 else y1)+random.uniform(-j,j);v.co.z=(z0 if v.co.z<0 else z1)+random.uniform(-j,j)*.6
    if side:
        ed=[e for e in bm.edges if all((v.co.y-(y0+y1)/2)*side>0 for v in e.verts) and abs(e.verts[0].co.x-e.verts[1].co.x)>.1]
        bmesh.ops.bevel(bm,geom=ed,offset=.075,segments=3,profile=.55,affect='EDGES')
    bm.normal_update();ed=[e for e in bm.edges if len(e.link_faces)==2 and e.calc_face_angle()>1.0]
    bmesh.ops.bevel(bm,geom=ed,offset=.024,segments=2,profile=.6,affect='EDGES')
    me=bpy.data.meshes.new('stone');bm.to_mesh(me);bm.free();o=bpy.data.objects.new('stone',me);col.objects.link(o);OB.append(o);return o
RIB=[]
def ribbon(P,y,depth=.095):
    """浮雕：變粗細的掃掠曲線，壓扁貼在牆面"""
    RIB.append(np.array([(a,b,w) for a,b,w in P],float))
    c=bpy.data.curves.new('rib','CURVE');c.dimensions='3D';c.bevel_depth=1;c.bevel_resolution=4;c.use_fill_caps=True
    s=c.splines.new('NURBS');s.points.add(len(P)-1);s.use_endpoint_u=True;s.order_u=3;s.resolution_u=6
    for p,(x,z,w) in zip(s.points,P):p.co=(fx(x),0,fz(z),1);p.radius=max(.6,w)*S*1.02
    o=bpy.data.objects.new('rib',c);col.objects.link(o);o.scale=(1,1,1);bpy.context.view_layer.update()
    me=bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()));bpy.data.objects.remove(o)
    for v in me.vertices:v.co.y=y+max(-depth,min(.12,v.co.y*1.7))
    o=bpy.data.objects.new('rib',me);col.objects.link(o);OB.append(o)
g=.6
rows=[(127.5,189.5),(190.5,260.5),(261.5,330.5),(331.5,449)]
F=[[(38,195),(196,578),(579,737)],[(41,107.5),(108.5,297.5),(299,467),(469,639),(641,733)],[(42,212.5),(214,368.5),(370,535.5),(537,682.5),(684.5,733)],[(39,110),(112,294.5),(296,514.5),(516,736)]]
B=[[(801,867.5),(869.5,986),(988,1067),(1069,1232.5),(1234,1497)],[(801,948),(950.5,1119.5),(1121.5,1336),(1338.5,1496)],[(801,856),(857.5,1054.5),(1057,1233.5),(1236,1377),(1379.5,1495)],[(800,944),(946,1124),(1126.5,1261.5),(1263,1456),(1458,1497)]]
Brows=[(127.5,183),(184,255.5),(257,330.5),(331.5,449)]
L=[[(323,455),(457,518)],[(326,389),(391,517)],[(327,454.5),(456.5,518)],[(326,413.5),(416,520)]]
Rr=[[(1016,1084.5),(1086,1208)],[(1016,1138.5),(1140,1206)],[(1017,1205)],[(1013,1062),(1063.5,1207)]]
Erows=[(584,645),(646.5,718),(719.5,796),(797.5,920)]
T=.62
def rnd(a=.016):return random.uniform(-a,a)
for (a,b),R in zip(rows,F):
    for x0,x1 in R:stone(fx(x0+g),fx(x1-g),-D/2+rnd(),-D/2+T,fz(b-g),fz(a+g))
for (a,b),R in zip(Brows,B):
    for x0,x1 in R:stone(bx(x0+g),bx(x1-g),D/2+rnd(),D/2-T,fz(b-g),fz(a+g))
XR=fx(735);XL=fx(40)
for (a,b),R,Q in zip(Erows,L,Rr):
    za,zb=ez(a),ez(b)
    for x0,x1 in R:stone(XR+rnd(.01),XR-T,eyL(x0+g),eyL(x1-g),zb+.008,za-.008)
    for x0,x1 in Q:stone(XL+rnd(.01),XL+T,eyR(x0+g),eyR(x1-g),max(zb,0)+.008,za-.008)
# 水面下再接一排長滿青苔的石頭（圖上沒有，遊戲裡牆腳要伸到河床）
Z5=-1.55
for x0,x1 in [(39,205),(207,372),(374,560),(562,735)]:stone(fx(x0),fx(x1),-D/2+rnd(),-D/2+T,Z5,-.02)
for x0,x1 in [(801,980),(982,1180),(1182,1370),(1372,1497)]:stone(bx(x0),bx(x1),D/2+rnd(),D/2-T,Z5,-.02)
for y0,y1 in [(-D/2,-.3),(-.27,D/2)]:
    stone(XR+rnd(.01),XR-T,y0,y1,Z5,-.02);stone(XL+rnd(.01),XL+T,y0,y1,Z5,-.02)
# 裡面的實心石芯，比牆面退 11 公分，就是石縫底
stone(XL+.12,XR-.12,-D/2+.11,D/2-.11,Z5,fz(127),b=.02,j=0)
# 蓋頂石：三排，前後排的接縫照圖
O=.135;CZ0,CZ1=fz(127),fz(88);cx0,cx1=fx(38),fx(737)
cf=[38,140,240,429,566,691,737];cb=[800,915.5,1031.5,1197.5,1361,1461,1498]
cm=[38,96,205,333,470,604,737]
ya,yb=-D/2-O,D/2+O;w=(yb-ya)/3;TOP=[]
for i in range(6):
    for tag,(p,q),(y0,y1) in (('f',(fx(cf[i]),fx(cf[i+1])),(ya,ya+w*.98)),('m',(fx(cm[i]),fx(cm[i+1])),(ya+w,yb-w)),('b',(bx(cb[i]),bx(cb[i+1])),(yb-w*.98,yb))):
        lo,hi=min(p,q)+.016,max(p,q)-.016;dz=rnd(.003)
        o=paver(lo,hi,y0+(.016 if tag!='f' else 0),y1-(.016 if tag!='b' else 0),CZ0+.01,CZ1+dz,{'f':-1,'m':0,'b':1}[tag]);TOP.append((lo,hi,y0,y1,tag))
stone(cx0+.012,cx1-.012,ya+.09,yb-.09,CZ0+.03,CZ1-.021,b=.004,j=0)   # 縫底的苔泥，也是兩段相接處的承托層
# 中央渦卷頂到蓋頂石：把蓋頂石前緣挖一個圓弧
bpy.ops.mesh.primitive_cylinder_add(radius=39*S,depth=.36,location=(fx(378),ya,fz(145)),rotation=(math.pi/2,0,0),vertices=64)
cut=bpy.context.object
for o in list(OB):
    if o.name.startswith('stone') and abs(max(v.co.z for v in o.data.vertices)-CZ1)<.03 and min(v.co.y for v in o.data.vertices)<ya+.05:
        m=o.modifiers.new('b','BOOLEAN');m.operation='DIFFERENCE';m.object=cut;m.solver='EXACT'
dg=bpy.context.evaluated_depsgraph_get()
for o in OB:
    if o.modifiers:
        me=bpy.data.meshes.new_from_object(o.evaluated_get(dg));o.modifiers.clear();o.data=me
bpy.data.objects.remove(cut)
stone(fx(341),fx(415),-D/2-.004,-D/2+.4,fz(150),fz(108),b=.03,j=0)
f=-D/2
ribbon([(214,151,1),(219,156,3.5),(228,161.5,5),(238,164,5.5),(248,163.5,6),(258,161,6.2),(268,157,6.5),(278,152.5,6.8),(290,149.5,7),(300,149.5,7),(310,151.5,7),(320,156,7.5),(330,162,7.5),(340,168,8),(350,173.5,8),(360,177,8),(370,178,7.8),(380,177.5,7.6),(390,174,7.6),(398,168.5,7.8),(404,161,8),(407.5,152,8.2),(407,143,8.3),(402,134,8.3),(395,128,7.5),(386,124,7),(376,122.7,6.5),(367,124.5,6.5),(359.5,129.5,7),(355,137,7.5),(354,145,7.5),(357.5,152.5,7),(364,157,6),(371,157.5,6),(377,154,6),(380,148.5,4.5),(378,143.5,3.5),(374,142,3)],f)
ribbon([(404,184,2.5),(412,178.5,5),(420,172,6.5),(430,163,7),(440,156.5,7),(450,151.5,7),(462,149,7),(474,150,6.5),(484,153,6),(494,157.5,6),(504,162,5.5),(514,164.5,5.2),(524,164.5,5),(534,161,4.2),(542,155.5,3),(547,150.5,1.2)],f)
ribbon([(74,151,1.2),(80,154,4),(90,161,6.5),(100,167,7.5),(110,171.5,7.2),(120,175,7),(130,176.8,6.8),(140,176.8,6.5),(150,175,6.5),(160,171,7),(168,165,7.5),(174,157,8),(174,148,8),(169,141,7),(160,137.5,5),(150,137.5,5),(142,141,5.5),(138,148,6),(133,155,5.5),(124,154.5,4.5),(115,151.5,2.5),(106,147,1)],f)
ribbon([(136,150,6),(146,154,5.5),(153,152,3.5),(156,150.5,2)],f)
ribbon([(697,151,1.2),(690,154.5,3.5),(680,160,5.5),(670,166,6.5),(660,170.5,6.8),(650,174.5,6.5),(640,176.5,6.3),(630,176.5,6.5),(620,174.5,7),(610,169.5,7.5),(602,163,7.5),(597,155,7.5),(597,146,7),(602,139,6),(611,136.5,4.5),(620,137.5,5),(628,142,5.5),(634,149,6),(640,154,5),(648,151.5,4),(655,148.5,2),(660,145,.8)],f)
ribbon([(636,150,6),(626,155,5),(619,153,3),(615,152,1.5)],f)
for x in(158.5,174,184,598.5,614.5):ribbon([(x,192,3.4),(x,225,3.4),(x,260,3.4),(x,295,3.4),(x,328,3.4)],f+.02,.075)
# 合併、融成一整塊
for o in OB:o.select_set(True)
bpy.context.view_layer.objects.active=OB[0];bpy.ops.object.join();o=bpy.context.object
m=o.modifiers.new('r','REMESH');m.mode='VOXEL';m.voxel_size=VOX;m.use_smooth_shade=True
me=bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()));o.modifiers.clear();o.data=me
bpy.ops.object.modifier_add(type='SMOOTH');o.modifiers[0].factor=.5;o.modifiers[0].iterations=2;bpy.ops.object.modifier_apply(modifier=o.modifiers[0].name);me=o.data
n=len(me.vertices);V=np.empty(n*3,np.float32);me.vertices.foreach_get('co',V);V=V.reshape(-1,3);N=np.empty(n*3,np.float32);me.vertex_normals.foreach_get('vector',N);N=N.reshape(-1,3)
print('點',n,'面',len(me.polygons),flush=True)
# ---- 投影：每個點、每個面決定看哪一格
mp=np.load('maps.npz');rel=mp['rel'];moss=mp['moss'];H,W=rel.shape
def clampx(x,y,tabs,rw):
    x=x.copy()
    for (a,b),R in zip(rw,tabs):
        k=(y>=a-.8)&(y<b+.8);x[k]=np.clip(x[k],R[0][0]+6,R[-1][1]-6)
    return x
SRC=[(300,466,193,259),(214,368,264,329),(801,947,183,254),(1122,1335,183,254),(1339,1496,192,254),(1057,1233,259,328),(1236,1376,259,329),(1380,1495,259,329),(870,986,130,182),(1069,1232,130,182)]
TS=[]
for k,(lo,hi,y0,y1,tag) in enumerate(TOP):
    asp=(hi-lo)/(y1-y0);c=sorted(SRC,key=lambda s:abs(math.log((s[1]-s[0])/(s[3]-s[2])/asp))+random.uniform(0,.35));s=c[0]
    if TS and TS[-1][0]==s:s=c[1]
    TS.append((s,random.random()<.5,random.random()<.5))
def seam(x,y):
    """縴道石縫：填滿苔土，取圖上青苔最厚的一塊來回鋪"""
    tri=lambda t,n:n-np.abs(np.mod(t,2*n)-n)
    lush=np.c_[808+tri(x/S*.9+y*40,48),272+tri(y/S*.9+x*9,16)]      # 青苔最厚的一塊
    damp=np.c_[330+tri(x/S*.9+y*40,120),424+tri(y/S*.9+x*9,18)]      # 牆腳濕暗的苔土
    n=noise(np.c_[x,y,np.zeros(len(x))],.62,8)+.45*noise(np.c_[x,y,np.zeros(len(x))],.16,9)
    return np.where((n>.42)[:,None],lush,damp)
def proj(P,M):
    """點與法線 → 圖上的像素座標"""
    out=np.zeros((len(P),2),np.float32);x,y,z=P.T
    aw=np.abs(M)*np.array([1,1.0,.92]);d=aw.argmax(1);cap=z>CZ0-.02
    px=x/S+CX;py=BY-z/S;py=np.where(z<0,446+z*38,py)
    # 浮雕的側壁：正面圖照不到側面，往圖案外緣挪著取色，貼圖才不會拉成一條
    rib=(y<-D/2+.05)&(y>-D/2-.2)&(z<CZ0-.02)&(z>0)&(M[:,1]<.35);d=np.where(rib,1,d);dep=np.clip(y+D/2+.1,0,.12)*rib/S*.4
    px=px+M[:,0]*dep;py=py-M[:,2]*dep
    M=np.where(rib[:,None],np.array([0,-1.,0]),M)
    k=(d==1)&(M[:,1]<0);q=np.where(cap[k],np.clip(px[k],30.5,744.5),clampx(px[k],py[k],F,rows));out[k]=np.c_[q,np.clip(py[k],89.5,446.5)]
    k=(d==1)&(M[:,1]>=0);q=1149-x[k]/S;q=np.where(cap[k],np.clip(q,792.5,1505.5),clampx(q,py[k],B,Brows));out[k]=np.c_[q,np.clip(py[k],89.5,446.5)]
    ey=(py-88)*1.036+546
    k=(d==0)&(M[:,0]>0);q=323+(y[k]+D/2)*196/D;q=np.where(cap[k],np.clip(q,313.5,529.5),clampx(q,ey[k],L,Erows));out[k]=np.c_[q,np.clip(ey[k],547.5,917)]
    k=(d==0)&(M[:,0]<=0);q=1013+(D/2-y[k])*195/D;q=np.where(cap[k],np.clip(q,1004.5,1219.5),clampx(q,ey[k],Rr,Erows));out[k]=np.c_[q,np.clip(ey[k],547.5,917)]
    k=np.where((d==2)&(M[:,2]<0))[0];out[k]=np.c_[np.clip(px[k],60,700),np.full(len(k),188.)]
    k=np.where((d==2)&(M[:,2]>=0))[0];kk=k[~cap[k]];out[kk]=np.c_[np.clip(px[kk],60,700),np.clip(py[kk],130,445)]
    k=k[cap[k]];best=np.full(len(k),-1);bd=np.full(len(k),9.)
    for i,(lo,hi,y0,y1,_) in enumerate(TOP):
        dd=np.maximum(np.maximum(lo-x[k],x[k]-hi),np.maximum(y0-y[k],y[k]-y1));m=dd<bd;bd[m]=dd[m];best[m]=i
    dk=z[k]<CZ1-.011
    for i,((lo,hi,y0,y1,_),(s,fxx,fyy)) in enumerate(zip(TOP,TS)):
        m=k[best==i];u=np.clip((x[m]-lo)/(hi-lo),.02,.98);v=np.clip((y[m]-y0)/(y1-y0),.045,.955)
        if fxx:u=1-u
        if fyy:v=1-v
        q=np.c_[s[0]+u*(s[1]-s[0]),s[2]+v*(s[3]-s[2])];g=dk[best==i];q[g]=seam(x[m][g],y[m][g]);out[m]=q
    # 蓋頂石之間的縫壁：不看正面圖（會沾到最上緣的亮線），一律用石縫的深灰
    k=cap&(((d==1)&(np.abs(y)<yb-.2))|((d==0)&(np.abs(x-(cx0+cx1)/2)<(cx1-cx0)/2-.2)))
    out[k]=seam(x[k],y[k])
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
pv=proj(V,N);r=samp(rel,pv);ms=samp(moss,pv)
ms*=(N[:,2]>-.5)
h=.013*r*(1-ms)+.013*noise(V,.30,1)+.006*noise(V,.11,2)+ms*(.030+.022*noise(V,.085,3)+.012*noise(V,.04,4))
def crack(a,b,back=False,w=1.5,dp=.075):
    global h
    p=pv;ab=np.subtract(b,a).astype(float);t=np.clip(((p-a)@ab)/(ab@ab),0,1);d=np.linalg.norm(p-(np.array(a)+t[:,None]*ab),axis=1)
    side=(N[:,1]>.5) if back else (N[:,1]<-.5);h=h-side*dp*np.clip(1.25-d/w/1.6,0,1)
crack((444,330),(470,303));crack((470,303),(523,264));crack((1077,185),(1092,216),1);crack((1092,216),(1112,251),1);crack((947,363),(985,354),1);crack((985,354),(1014,333),1)
tp=(N[:,2]>.6)&(V[:,2]>CZ1-.06);h=np.where(tp,np.clip(.0025*r+.002*noise(V,.30,1)+.0015*noise(V,.11,2),-.004,.004)+(V[:,2]<CZ1-.014)*(.005+.006*noise(V,.05,5)),h)
# 渦卷本身已經是實體，圖上的明暗不要再疊一次起伏
q=np.c_[V[:,0]/S+CX,BY-V[:,2]/S];dm=np.full(len(V),99.);fr=(V[:,1]<-D/2+.05)&(V[:,2]>2)
for P in RIB:
    for a,b in zip(P[:-1],P[1:]):
        ab=b[:2]-a[:2];t=np.clip(((q[fr]-a[:2])@ab)/(ab@ab),0,1);dm[fr]=np.minimum(dm[fr],np.linalg.norm(q[fr]-(a[:2]+t[:,None]*ab),axis=1)-(a[2]+(b[2]-a[2])*t))
h=h*(.22+.78*np.clip(dm/3,0,1))
V2=V+N*h[:,None].astype(np.float32);V2[:,2]=np.maximum(V2[:,2],Z5-.02)
me.vertices.foreach_set('co',V2.ravel());me.update()
# ---- 展到圖上的座標
np_=len(me.polygons);li=np.empty(len(me.loops),np.int32);me.loops.foreach_get('vertex_index',li);pn=np.empty(np_*3,np.float32);me.polygons.foreach_get('normal',pn);pn=pn.reshape(-1,3)
lt=np.empty(np_,np.int32);me.polygons.foreach_get('loop_total',lt);pi=np.repeat(np.arange(np_),lt)
# 面朝哪格用平滑後的法線決定，免得小凹凸來回跳格
fn=np.zeros((np_,3),np.float32);np.add.at(fn,pi,N[li]);fn/=np.linalg.norm(fn,axis=1)[:,None]+1e-9
fc=np.zeros((np_,3),np.float32);np.add.at(fc,pi,V[li]);fc/=lt[:,None]
uv=proj(V[li],fn[pi]);uv=np.c_[(uv[:,0]+.5)/W,1-(uv[:,1]+.5)/H].astype(np.float32)
l=me.uv_layers.new(name='uv');l.data.foreach_set('uv',uv.ravel())
keep=~((fn[:,2]<-.7)&(fc[:,2]<Z5+.15))
bm=bmesh.new();bm.from_mesh(me);bm.faces.ensure_lookup_table();bmesh.ops.delete(bm,geom=[bm.faces[i] for i in np.where(~keep)[0]],context='FACES');bmesh.ops.triangulate(bm,faces=bm.faces[:]);bm.to_mesh(me);bm.free()
mt=bpy.data.materials.new('wall');mt.use_nodes=True;nt=mt.node_tree;tx=nt.nodes.new('ShaderNodeTexImage');tx.image=bpy.data.images.load('/dev/shm/wall/art4.png');nt.links.new(tx.outputs[0],nt.nodes['Principled BSDF'].inputs['Base Color']);me.materials.clear();me.materials.append(mt)
bpy.ops.wm.save_as_mainfile(filepath='/dev/shm/wall/wall.blend')
bpy.ops.export_scene.gltf(filepath='/dev/shm/wall/high.glb',export_format='GLB',use_selection=True,export_yup=True)
print('完成',len(me.polygons))
