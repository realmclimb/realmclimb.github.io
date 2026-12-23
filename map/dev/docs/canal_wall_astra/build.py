"""Blender 4.3。以米建模。程式內座標為遊戲的 X、Y（高）、Z（正面）。"""
from pathlib import Path
import sys, random, json, base64
import bpy, bmesh
from math import sin,cos,pi
import numpy as np
from scipy import ndimage as nd
here=Path(__file__).resolve().parent
sys.dont_write_bytecode=True
sys.path.insert(0,str(here))
from atlas import H,W,X,Y,meters,height,tex,paving,bake
out=here.parents[2]/'m'
src=Path(sys.argv[sys.argv.index('--')+1])
# 逐層記錄原畫石縫的位置。斜裂兩端另有座標，會切出兩塊石頭。
cuts=[
 [[110,295,514],[214,369,536,684],[108,298,468,640],[195,579]],
 [[944,1125,1261,1454],[855,1056,1234,1378],[950,1119,1338],[868,986,1068,1233,1397]],
 [[414],[454],[390],[455]],[[1062],[1111],[1137],[1085]]]
cracks={(0,1,2):[(430,330),(529,261)],(1,2,1):[(1104,255),(1066,184)],
        (1,0,1):[(945,385),(1049,332)]}
# 縴道三列錯縫，兩條外列的接縫延續正背面，中央石板可逐塊替換。
stones=[]
for i,(b,t) in enumerate(zip([-1.44,-.41,.35],[-.41,.35,1.44])):
    edges=[-4.83]+[sorted([-meters(1,x,True) for x in [840,915,1031,1198,1359,1461]]),
            [-3.44,-1.09,.72,2.86],[meters(0,x,True) for x in [73,140,239,330,430,563,694]]][i]+[4.83]
    stones.extend((l,r,b,t) for l,r in zip(edges,edges[1:]))
# 左端三塊，右端兩塊。轉角處以丁字接縫收尾。
left=meters(1,1461,True)*-1
right=meters(0,694,True)
stones=[(max(l,left),min(r,right),b,t) for l,r,b,t in stones if l<right and r>left]
for l,r,lines in [(-4.83,left,[-1.44,meters(2,390,True),meters(2,485,True),1.44]),
                  (right,4.83,[-1.44,-meters(3,1127,True),1.44])]:
    stones.extend((l,r,b,t) for b,t in zip(lines,lines[1:]))
art=bake(src,out,stones)
def local(f,u,v,d):
    return [(u,v,d),(-u,v,-d),(-d,v,u),(d,v,-u)][f]

def shape(f,poly,r,depth,back,scale=1,kind='stone'):
    # 切角與兩圈不等寬倒角，保留工具敲出的平面。後圈埋進灰漿內芯。
    p=np.array(poly,float)
    center=p.mean(0)
    points=[]
    for i,q in enumerate(p):
        a=p[i-1]-q;b=p[(i+1)%len(p)]-q
        if r and (not far or kind=="stone" and abs(q[0])>W[f]/2-.05):
            for delta in (a,b):
                points.append(q+delta*min(.23,r*rng.uniform(.55,1.48)/np.linalg.norm(delta)))
        else:points.append(q)
    edge=np.array(points)
    if not far and kind=='stone':
        extra=[]
        for a,b in zip(edge,np.roll(edge,-1,0)):
            extra.append(a)
            for j in range(1,int(np.linalg.norm(a-b)/.79)+1):
                t=(j+rng.uniform(-.24,.24))/(int(np.linalg.norm(a-b)/.79)+1)
                extra.append(a*(1-t)+b*t+rng.uniform(-.011,.011))
        edge=np.array(extra)
    def ring(pad,deviation,z,noise):
        result=[]
        for q in edge:
            # 把端部沿角平分線收進去，兩面石塊不會穿出另一面的倒角。
            a=q+np.clip((center-q)*2,-1,1)*(pad+rng.uniform(-deviation,deviation))
            d=z+rng.uniform(-noise,0)
            if kind=='stone':
                a[0]=np.clip(a[0],-W[f]/2+max(0,depth-d-.016),W[f]/2-max(0,depth-d-.016))
                a[1]=max(a[1],0)
            result.append(local(f,*a,d))
        return result
    rings=[ring(.004,0,back,0)]
    if not far and r:
        rings.extend([ring(0,0,depth-.063*scale,.02*scale),
                      ring(.046*scale,.019*scale,depth-.013*scale,.016*scale)])
    rings.append(ring(.087*scale,.023*scale,depth,0 if kind=='stone' and depth in (1.31,4.7) else .008*scale) if not far and r else ring(0,0,depth,0))
    loft(rings,f)

def loft(rings,f):
    # 每塊為獨立封閉體。面朝向及三角化交給 Blender BMesh。
    n=len(rings[0]);start=len(verts)
    for row in rings:
        assert len(row)==n
        verts.extend(row)
    faces.append(tuple(range(start+n-1,start-1,-1)))
    for j in range(len(rings)-1):
        a=start+j*n
        for i in range(n):
            b=a+(i+1)%n
            faces.append((a+i,b,b+n,a+i+n))
    end=start+n*(len(rings)-1)
    faces.append(tuple(range(end,end+n)))
    tags.extend([f]*(2+(len(rings)-1)*n))

def block(l,r,b,t,lo,hi,bevel=False):
    rings=[]
    for pad,y in ([(.012,lo),(.004,lo+.048),(.004,hi-.016),(.019,hi)] if bevel else [(0,lo),(0,hi)]):
        pts=[]
        p=np.array([(l+pad,b+pad),(r-pad,b+pad),(r-pad,t-pad),(l+pad,t-pad)])
        for i,q in enumerate(p):
            if bevel:
                for j in [-1,1]:
                    v=p[(i+j)%4]-q
                    # 外緣保留定稿的 13 公分出挑。
                    corner=q.copy()
                    for axis,limit in enumerate((4.83,1.44)):
                        if abs(q[axis])+pad>limit-.0001:corner[axis]+=np.sign(q[axis])*.004
                    pts.append(corner+v*.037/np.linalg.norm(v))
            else:pts.append(q)
        rings.append([(x,y,z) for x,z in pts])
    loft(rings,4)

def keystone(l,r,b,t,hi):
    # 中間壓頂石的下緣依捲紋拱起，讓雕帶上半圈從陰影中露出。
    rings=[]
    for u in np.linspace(0,1,8 if far else 17):
        x=l+.005+(r-l-.01)*u
        y=4.375+.236*sin(pi*u)**.87
        profile=[(b,y),(t,y),(t,hi),(b,hi)] if far else [
            (b+.004,y),(t-.036,y),(t,y+.038),(t,hi-.016),
            (t-.019,hi),(b+.019,hi),(b+.004,hi-.014)]
        rings.append([(x,v,z) for z,v in profile])
    loft(rings,4)
    # 拱下暗石襯底，與下方雕帶石相接。
    block(l+.003,r-.003,b+.01,1.288,4.288,4.687)

def body():
    block(-4.58,4.58,-1.19,1.19,0,4.84)
    for f,rows in enumerate(cuts):
        d=1.31 if f<2 else 4.70
        for j,edges in enumerate(rows):
            xs=[-W[f]/2]+[meters(f,x) for x in edges]+[W[f]/2]
            for k,(l,r) in enumerate(zip(xs,xs[1:])):
                b=H[j]+(.007 if j else 0);t=H[j+1]-.007
                l+=.008 if k else 0;r-=.008 if k<len(xs)-2 else 0
                rect=[(l,b),(r,b),(r,t),(l,t)]
                polys=[rect]
                if (f,j,k) in cracks:
                    a,c=cracks[f,j,k]
                    u=meters(f,a[0]);v=meters(f,c[0])
                    if j==0:
                        h=height(f,a[1])
                        polys=[[(l,b),(r,b),(r,t),(v+.012,t),(l,h-.015)],
                               [(l,h+.01),(v-.02,t),(l,t)]]
                    else:
                        polys=[[(l,b),(u-.014,b),(v-.014,t),(l,t)],
                               [(u+.014,b),(r,b),(r,t),(v+.014,t)]]
                for p in polys:
                    scale=min(1,(r-l)*1.6)
                    shape(f,p,.103*scale,d-(0 if k==0 and j==2 else rng.uniform(.001,.014)),d-.18,scale)
    # 蓋石下方連續支撐面只比最高走面低 18 mm。
    block(-4.816,4.816,-1.426,1.426,4.68,4.832)
    for l,r,b,t in stones:
        hi=4.85-rng.uniform(0,.005)
        if l<0<r and t==1.44:keystone(l,r,b,t,hi)
        else:block(l,r,b,t,4.375,hi,not far)
    # 雙直條嵌石
    for x in [167.5,605.5]:
        for u in [-8.8,8.8]:
            a=meters(0,x+u)
            shape(0,[(a-.081,1.60),(a+.081,1.60),(a+.081,3.52),(a-.081,3.52)],
                  .018,1.367,1.19,.34,'rib')

def scrolls():
    from scipy.interpolate import CubicSpline
    # 以原畫紋帶的兩倍像素記錄雕帶中線和寬度，凹槽兩側留刀口。
    small=[(75,102,3),(102,116,22),(157,145,28),(215,154,26),(263,137,29),(278,109,33),
           (261,88,34),(226,81,31),(201,94,27),(208,108,20),(231,102,4)]
    curl=[(354,102,4),(377,121,18),(413,129,24),(449,123,24),(513,99,29),
          (558,108,30),(624,143,32),(676,153,33),(724,137,36),(743,100,38),
          (729,67,35),(695,49,34),(658,54,33),(636,76,32),(639,102,30),(662,115,26),
          (679,104,22),(676,91,13),(666,90,3)]
    tail=[(706,178,4),(742,158,21),(777,129,30),(836,101,32),(880,106,28),
          (943,128,26),(982,126,22),(1005,115,15),(1021,102,3)]
    for line,num in [(small,31),([(1393-x,y,w) for x,y,w in small],31),(curl,58),(tail,25)]:
        a=np.array(line)
        s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(a[:,:2],axis=0),axis=1))]
        spline=CubicSpline(s,a,bc_type='natural')
        # 橫斷面先抬起，再收窄成淺弧形脊面。
        outline=[(-1,1.26),(1,1.26),(1,1.405),(-1,1.405)] if far else [
          (-1,1.255),(1,1.255),(1,1.36),(.81,1.4),(.52,1.414),(-.55,1.414),(-.82,1.40),(-1,1.36)]
        rings=[]
        for t in np.linspace(0,s[-1],max(7,int(num*.47)) if far else num):
            x,y,w=spline(t);dx,dy,_=spline(t,1)
            half=np.clip(w,2,36)/2/np.hypot(dx,dy)
            rings.append([(meters(0,37+(x-dy*k*half)/2),height(0,99+(y+dx*k*half)/2),z) for k,z in outline])
        loft(rings,0)

def lichen():
    # 從原畫取樣濕苔色域。每簇用相互咬合的小丘表達，靠石面處深埋。
    rr=np.random.default_rng(465)
    for f in range(4):
        x0,x1=X[f][:2];y0,y1=Y[f][4],Y[f][0]
        a=art[y0:y1,x0:x1];r,g,b=a.transpose(2,0,1)
        hit=(g>b*1.6)&(g>72)&(g>r*.91)
        if f==0:hit[:65]=False
        dist=nd.distance_transform_edt(hit)
        points=np.argwhere(dist>1)
        rr.shuffle(points)
        chosen=[]
        for y,x in points:
            size=min(12,dist[y,x]*.82+1.3)
            if far and size<5:continue
            if any((x-i)**2+(y-j)**2<((s+size)*(.86 if far else .58))**2 for i,j,s in chosen):continue
            if len(chosen)>=(12 if far else [63,72,23,30][f]):break
            if x<size*.83 or x1-x0-x<size*.83:continue
            chosen.append((x,y,size))
            u,v=meters(f,x+x0),height(f,y+y0)
            d=1.31 if f<2 else 4.70
            rad=size*.0133;rise=rad*.38+.021
            n=4 if far else 6
            angles=np.arange(n)*(2*pi/n)+rr.random()
            outline=[(cos(t)*rr.uniform(.88,1.24),sin(t)*rr.uniform(.72,1.05)) for t in angles]
            rings=[]
            for k,h in ([(1,-.09),(.56,rise)] if far else [(.84,-.097),(1,rise*.38),(.53,rise)]):
                rings.append([local(f,np.clip(u+rad*i*k,-W[f]/2+.012,W[f]/2-.012),v+rad*j*k,d+h+rr.uniform(-.01,0)) for i,j in outline])
            loft(rings,f)

def project(tag,p,n):
    x,y,z=p
    if tag==4 and abs(n[1])>.58:return paving(x,z)
    f=tag if tag!=4 else (0 if n[2]>0 else 1) if abs(n[2])>abs(n[0]) else (3 if n[0]>0 else 2)
    u=(x,-x,z,-z)[f]
    # 側壁在原石色域內展開少量 UV，避免縫內被拉成單色亮線。
    depth=(z,-z,-x,x)[f]-(1.31 if f<2 else 4.7)
    if tag!=4 and abs((n[2] if f<2 else n[0]))<.12:
        if abs(n[1])>.71:y+=depth*.13
        else:u+=depth*.16
    return tex(f,u,y)

def make(name):
    global verts,faces,tags,far,rng
    far=name.endswith('f')
    verts=[];faces=[];tags=[];rng=random.Random(5410)
    body();scrolls();lichen()
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    attr=mesh.attributes.new('wall_side','INT','FACE')
    attr.data.foreach_set('value',np.array(tags,dtype=np.int32))
    bm=bmesh.new();bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    bmesh.ops.triangulate(bm,faces=list(bm.faces),quad_method='BEAUTY',ngon_method='EAR_CLIP')
    assert all(e.is_manifold for e in bm.edges)
    bm.to_mesh(mesh);bm.free();mesh.update()
    print(name,'三角形',len(mesh.polygons),flush=True)
    uv=mesh.uv_layers.new(name='UVMap')
    attr=mesh.attributes['wall_side']
    for i,p in enumerate(mesh.polygons):
        for j in p.loop_indices:
            q=mesh.vertices[mesh.loops[j].vertex_index].co
            x,y=project(attr.data[i].value,q,p.normal)
            uv.data[j].uv=(x/2048,1-y/2048)
    return mesh

def pack(name,mesh):
    # 與 WG_END 相同的單材質、量化 glTF 2.0，位置及法線每列對齊四位元組。
    uv=mesh.uv_layers.active.data
    keys={};idx=[]
    for p in mesh.polygons:
        for j in p.loop_indices:
            k=mesh.loops[j].vertex_index
            normal=tuple(round(x*127) for x in p.normal)
            u,v=uv[j].uv
            key=(k,*normal,round(u*65535),round((1-v)*65535))
            idx.append(keys.setdefault(key,len(keys)))
    a=np.array(list(keys))
    pos=np.array([v.co[:] for v in mesh.vertices])[a[:,0]]
    center=(pos.max(0)+pos.min(0))/2
    scale=np.ptp(pos,axis=0).max()/65534
    pos=np.rint((pos-center)/scale).astype('<i2')
    center[1]=-float(pos[:,1].min())*scale
    assert len(mesh.polygons)<=(2500 if name.endswith('f') else 15000)
    pad=lambda x:np.pad(x,((0,0),(0,1)))
    data=bytearray();views=[];acc=[]
    def add(buf,ctype,typ,norm=False):
        views.append(dict(buffer=0,byteOffset=len(data),byteLength=buf.nbytes,target=34963 if typ=='SCALAR' else 34962))
        item=dict(bufferView=len(acc),componentType=ctype,type=typ,count=len(buf))
        if norm:item['normalized']=True
        if typ!='SCALAR':views[-1]['byteStride']=buf.strides[0]
        data.extend(buf.tobytes());acc.append(item)
    add(pad(pos),5122,'VEC3')
    acc[0].update(min=pos.min(0).tolist(),max=pos.max(0).tolist())
    add(pad(a[:,1:4].astype('i1')),5120,'VEC3',True)
    assert a[:,4:].min()>=0 and a[:,4:].max()<=65535 and len(keys)<65536
    add(a[:,4:].astype('<u2'),5123,'VEC2',True)
    add(np.array(idx,dtype='<u2'),5123,'SCALAR')
    ext=['KHR_mesh_quantization']
    mat=dict(pbrMetallicRoughness=dict(baseColorTexture=dict(index=0),metallicFactor=0.,roughnessFactor=1.),normalTexture=dict(index=1))
    obj=dict(asset=dict(version='2.0',generator='Blender / Astra'),extensionsUsed=ext,extensionsRequired=ext,
      scene=0,scenes=[dict(nodes=[0])],nodes=[dict(mesh=0,name=name,translation=center.tolist(),scale=[scale]*3)],
      meshes=[dict(primitives=[dict(attributes=dict(POSITION=0,NORMAL=1,TEXCOORD_0=2),indices=3,material=0)])],
      materials=[mat],accessors=acc,bufferViews=views,images=[dict(uri='CWA_'+c+'.jpg') for c in 'cn'],
      textures=[dict(source=i,sampler=0) for i in range(2)],samplers=[dict(magFilter=9729,minFilter=9987,wrapS=33071,wrapT=33071)],
      buffers=[dict(byteLength=len(data),uri='data:application/octet-stream;base64,'+base64.b64encode(data).decode())])
    (out/(name+'.json')).write_text(json.dumps(obj,separators=(',',':')))

for name in ('CWA','CWAf'):
    pack(name,make(name))
