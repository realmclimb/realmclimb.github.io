"""Blender 4.3, model coordinates in reference pixels until final conversion to Y up."""
import bpy, sys, math, json
import numpy as np
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from atlas import boxes,out
from math import sin,cos,pi
tau=2*pi
S=1.9/976
def make(name):
    far=name.endswith('f')
    verts=[];faces=[];uvs=[];smooth=[];rails=set()
    def skin(key,rings,vs,flat=False):
        # Cross sections proceed down the staff. Duplicate UV corners only.
        n=len(rings[0]);start=len(verts)
        if key.startswith('rib'):
            # Preserve the bevel boundaries but smooth the tangent down each rail.
            rails.update((i,i+n) for i in range(start,start+n*(len(rings)-1)))
        for row in rings:verts.extend(row)
        x,y,X,Y=boxes[key]
        def uv(u,v):return ((x+(X-x)*u)/1024,1-(y+(Y-y)*v)/1024)
        def face(a,b,c):
            faces.append(tuple(k[0] for k in (a,b,c)))
            uvs.extend([q[1] for q in (a,b,c)])
            smooth.append(not flat)
        for j in range(len(rings)-1):
            for i in range(n):
                def pt(r,k):return (start+r*n+k%n,uv(k/n,vs[r]))
                a,b,c,d=pt(j,i),pt(j+1,i),pt(j+1,i+1),pt(j,i+1)
                face(a,b,c);face(a,c,d)
        for j in (0,len(rings)-1):
            mid=len(verts);verts.append(np.mean(rings[j],0))
            for i in range(n):
                a=start+j*n+i;b=start+j*n+(i+1)%n
                faces.append((mid,b,a) if j else (mid,a,b))
                for k in (mid,*faces[-1][1:]):
                    f=0 if k==mid else (.026 if key=="stud" else .12)
                    u=tau*(k-start)/n
                    uvs.append(uv(.5+f*sin(u),(.13 if not j else (.97 if key=="stud" else .87))+f*cos(u)))
                smooth.append(False)
    def lathe(key,prof,n=24,m=8,keep=None,flat=False,phase=0,warp=None,transform=None):
        if far and keep:prof=[prof[i] for i in keep]
        n=m if far else n
        rings=[]
        for y,r in prof:
            row=[]
            for i in range(n):
                a=tau*i/n+phase
                R=r+(warp(a,y) if warp else 0)
                p=(R*sin(a),510-y,R*cos(a))
                if key=='wood':
                    # Shallow bends taper to zero at the collars, grip and ferrule.
                    upper=y<500.1
                    f=(y-298)/202 if upper else (y-627)/325
                    dx=sin(pi*f)*(1.45*sin(tau*f-.9) if upper else 1.88*sin(tau*f+.7))
                    dz=sin(pi*f)*1.3*cos(tau*f-.4)
                    p=(p[0]+dx,p[1],p[2]+dz)
                row.append(transform(*p) if transform else p)
            rings.append(row)
        v=[(y-prof[0][0])/(prof[-1][0]-prof[0][0]) for y,r in prof]
        if key=='wood':
            v=[.389*f if prof[0][0]<400 else .415+.585*f for f in v]
        skin(key,rings,v,flat)
    # Carved ash, slight longitudinal fluting without moving the grip axis.
    def flute(a,y):
        swell=sum(1.7*math.exp(-((y-at)/22)**2-((1-cos(a-tau*knot))/.14))
                  for knot,at in [(.11,385),(.914,745),(.47,863)])
        return swell+.47*sin(5*a+.019*y)+.28*cos(8*a-.01*y)+.19*sin(3*a+.08*y)
    for ys,rs,steps in [([298,355,423,500],[20.7,18.5,18.2,17.6],8),([627,725,831,952],[17.1,17.6,16.7,17.9],12)]:
        lathe('wood',[(y,np.interp(y,ys,rs)) for y in np.linspace(ys[0],ys[-1],3 if far else steps)],warp=flute)
    def grip(a,y):
        p=(y-507)/112*4.22
        return -.85*(abs(cos(pi*(a/pi+p)))**8+abs(cos(pi*(a/pi-p)))**8)
    lathe('wrap',[(y,19.5) for y in np.linspace(507,619,3 if far else 19)],24,8,warp=None if far else grip)
    for y in [492,615]:
        lathe('gold',[(y+j,r) for j,r in [(0,18.2),(1,20.7),(3,21.6),(4.6,21.2),(14,21.2),(16,21.5),(18,20),(19,18)]],keep=[0,2,5,7])
    lathe('brass',[(947,17.2),(948,20),(951,22),(956,22),(959,21),(960,19),(961,22),(964,23.6),(972,23.4),(979,22.2),(986,18.8),(992,13.9),(996,8.3),(998,2.8)],keep=[0,2,5,7,9,11,13])
    # Upper and lower iron courses have independent raised lips.
    lathe('iron',[(280,22),(282,25),(284,26),(286,25.4),(296,25.4),(298,25.9),(301,24),(302,21)],keep=[0,2,5,7])
    lathe('neck',[(243,39),(249,39),(254,34),(260,29.8),(266,26.9),(274,24.4),(283,23)],28,8,[0,2,4,6])
    lathe('iron',[(222,43),(223,48),(225,50),(227,50),(229,49),(243,48.5),(245,49.5),(247,49),(249,46),(250,38)],32,12,[0,2,6,9])
    lathe('socket',[(213,30),(214,34),(216,35),(220,35),(223.6,33)],24,10,[0,2,4])
    # Hammered bronze rivets with a dark flange.
    for k in range(8):
        a=k*tau/8
        def bolt(x,y,z):
            r=48-y
            return (x*cos(a)+r*sin(a),510-235.5+z,r*cos(a)-x*sin(a))
        lathe('stud',[(508,6.5),(510,6.7),(511,6.3),(512,5.5),(513.5,4.3),(514.8,1.2)],12,5,[0,2,5],transform=bolt)
    for k in range(8 if not far else 0):
        a=k*tau/8
        def pin(x,y,z):
            r=25-y
            return (x*cos(a)+r*sin(a),219.5+z,r*cos(a)-x*sin(a))
        lathe('stud',[(509,3.1),(510.6,3.3),(512,2.3),(513,.7)],10,5,transform=pin)
    # Prism facets stay hard around the hexagon and across the crown.
    lathe('gem',[(114,.65),(143,24.5),(211,24.5),(216,22)],6,6,flat=True,phase=-pi/2)
    # Cubic Bezier centreline with transverse bevels on all four corners.
    controls=[[(9,63),(15,90),(73,101),(73,154)],[(73,154),(73,186),(47,193),(42,227)]]
    curve=[]
    for seg,cp in enumerate(controls):
        times=np.linspace(0,1,(6-seg) if far else (19-2*seg))
        if not far:
            # Concentrate sections on either side of the widest point.
            times+=.18*times*(1-times)*(1 if not seg else -1)
        for t in times[int(seg>0):]:
            A,B,C,D=np.array(cp);q=1-t
            R,y=q**3*A+3*t*q*q*B+3*t*t*q*C+t**3*D
            dr,dy=q*q*(B-A)+2*q*t*(C-B)+t*t*(D-C)
            curve.append((R,y,math.atan2(dr,dy)))
    for k in range(6):
        a=pi/6+k*pi/3
        rings=[]
        cross=[(-1,1),(1,1),(1,-1),(-1,-1)] if far else [(-.68,1),(.68,1),(1,.68),(1,-.68),(.68,-1),(-.68,-1),(-1,-.68),(-1,.68)]
        for R,y,b in curve:
            row=[]
            for dx,dz in cross:
                f=np.interp(y,[63,78,131,160,218,227],[3.6,4.4,6.3,6.6,5.4,6])
                r=R+dz*f*cos(b);x=dx*f
                row.append((r*sin(a)+x*cos(a),510-y+dz*f*sin(b),r*cos(a)-x*sin(a)))
            rings.append(row)
        skin('rib' if k%2 else 'rib2',rings,[(y-63)/164 for R,y,b in curve],flat=False)
    lathe('iron',[(55,11),(58,13),(61,13),(62,14.7),(65,15),(67,13)],16,8,[0,3,5])
    lathe('tip',[(22,.8),(48,18),(51,18.7),(54,15.6),(58,12.3)],8,8,[0,2,4],True)
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata((np.asarray(verts)*S).tolist(),[],faces)
    mesh.update()
    assert not mesh.validate()
    mesh.polygons.foreach_set('use_smooth',np.array(smooth,bool))
    for e in mesh.edges:
        if tuple(sorted(e.vertices)) in rails:e.use_edge_sharp=True
    mesh.update()
    layer=mesh.uv_layers.new()
    layer.data.foreach_set('uv',np.asarray(uvs,'f').ravel())
    print(name,len(verts),len(faces),flush=True)
    return mesh
def pack(name,mesh):
    # Single material, 4-byte aligned vertex attributes, glTF 2.0.
    uv=mesh.uv_layers.active.data
    keys={};idx=[]
    for p in mesh.polygons:
        for j in p.loop_indices:
            k=mesh.loops[j].vertex_index
            normal=tuple(round(x*127) for x in mesh.corner_normals[j].vector)
            u,v=uv[j].uv
            key=(k,*normal,round(u*65535),round((1-v)*65535))
            idx.append(keys.setdefault(key,len(keys)))
    a=np.array(list(keys))
    pos=np.array([v.co[:] for v in mesh.vertices])[a[:,0]]
    center=np.zeros(3)
    scale=np.ptp(pos,axis=0).max()/65534
    pos=np.rint((pos-center)/scale).astype('<i2')
    assert len(mesh.polygons)<=(1550 if name.endswith('f') else 10468)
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
      materials=[mat],accessors=acc,bufferViews=views,images=[dict(uri=name+'_'+c+'.jpg') for c in '01'],
      textures=[dict(source=i,sampler=0) for i in range(2)],samplers=[dict(magFilter=9729,minFilter=9987,wrapS=33071,wrapT=33071)],
      buffers=[dict(byteLength=len(data),uri=name+'.bin')])
    (out/(name+'.bin')).write_bytes(data)
    (out/(name+'.json')).write_text(json.dumps(obj,separators=(',',':')))

for name in ('ST2','ST2f'):
    pack(name,make(name))
