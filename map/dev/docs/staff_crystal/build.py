"""Blender 4.3, model coordinates in reference pixels until final conversion to Y up."""
import bpy, sys, math, json
import numpy as np
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from atlas import boxes,out
from math import sin,cos,pi
tau=2*pi
C=511.5
S=1.9/973
def make(name):
    far=name.endswith('f')
    verts=[];faces=[];uvs=[];smooth=[]
    def skin(key,rings,vs,flat=False,cut=False):
        # Cross sections proceed down the staff. Duplicate UV corners only.
        n=len(rings[0]);start=len(verts)
        for row in rings:verts.extend(row)
        x,y,X,Y=boxes[key]
        def uv(u,v):return ((x+(X-x)*u)/1024,1-(y+(Y-y)*v)/1024)
        def face(a,b,c):
            faces.append(tuple(k[0] for k in (a,b,c)))
            uvs.extend([q[1] for q in (a,b,c)])
            smooth.append(not flat)
        if cut:
            ridges={}
            for i in (1,4):
                q=np.mean(rings[1][i:i+2],0)
                q[1]+=13
                q[2]+=1.7 if i==1 else -1.7
                ridges[i]=(len(verts),uv((i+.5)/n,.351))
                verts.append(q)
        for j in range(len(rings)-1):
            for i in range(n):
                def pt(r,k):return (start+r*n+k%n,uv(k/n,vs[r]))
                a,b,c,d=pt(j,i),pt(j+1,i),pt(j+1,i+1),pt(j,i+1)
                if cut and i in ridges:
                    e=ridges[i]
                    if j==0:
                        face(a,b,e);face(a,e,d);face(e,c,d)
                    else:
                        face(a,b,e);face(e,b,c);face(e,c,d)
                else:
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
    def lathe(key,prof,n=24,m=7,keep=None,flat=False,phase=0,warp=None,transform=None):
        if far and keep:prof=[prof[i] for i in keep]
        n=m if far else n
        rings=[]
        for y,r in prof:
            row=[]
            for i in range(n):
                a=tau*i/n+phase
                R=r+(warp(a,y) if warp else 0)
                p=(R*sin(a),C-y,R*cos(a))
                if key=='wood':
                    # Shallow bends taper to zero at the collars, grip and ferrule.
                    upper=y<500.1
                    f=(y-271)/229 if upper else (y-627)/325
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
    for ys,rs,steps in [([271,355,423,500],[20.4,20,19.1,17.6],8),([627,725,831,952],[17.1,17.6,16.7,17.9],12)]:
        lathe('wood',[(y,np.interp(y,ys,rs)) for y in np.linspace(ys[0],ys[-1],3 if far else steps)],warp=flute)
    def grip(a,y):
        p=(y-507)/112*4.22
        return -.85*(abs(cos(pi*(a/pi+p)))**8+abs(cos(pi*(a/pi-p)))**8)
    lathe('wrap',[(y,19.5) for y in np.linspace(507,619,3 if far else 18)],24,7,warp=None if far else grip)
    for y in [492,615]:
        lathe('gold',[(y+j,r) for j,r in [(0,18.2),(1,20.7),(3,21.6),(4.6,21.2),(14,21.2),(16,21.5),(18,20),(19,18)]],keep=[0,2,5,7])
    lathe('brass',[(947,17.2),(948,20),(951,22),(956,22),(959,21),(960,19),(961,22),(964,23.6),(972,23.4),(979,22.2),(986,18.8),(992,13.9),(996,8.3),(998,2.8)],keep=[0,2,5,7,9,11,13])
    # Chased, flared brass collet, upper lip and two rows of studs.
    lathe('socket',[(223,42),(229,39),(235,34),(242,29),(251,26),(262,23.8),(266,22)],32,10,[0,2,4,6])
    lathe('gold',[(259,23),(260,25),(262,26),(264,25),(272,25),(275,25.6),(277,22)],28,8,[0,2,5])
    lathe('gold',[(205,44),(206,48),(208,50),(211,50.6),(213,50),(224,49),(227,49.6),(230,46),(231,41)],36,12,[0,2,6,8])
    for k in range(8):
        a=k*tau/8
        def bolt(x,y,z):
            r=49-y
            return (x*cos(a)+r*sin(a),C-217+z,r*cos(a)-x*sin(a))
        lathe('stud',[(C-2,6.4),(C,6.8),(C+2,6.3),(C+4,4.6),(C+5,1.4)],12,4,[0,2,4],transform=bolt)
        if not far:
            def pin(x,y,z):
                r=25-y
                return (x*cos(a)+r*sin(a),C-268+z,r*cos(a)-x*sin(a))
            lathe('stud',[(C-1,3.3),(C+1,3.1),(C+2.5,1)],8,4,transform=pin)
    # The main cut rises to the left of the collar centre. The two satellite
    # stones lean away from it and forward, so the three roots fit in the rim.
    for side in (0,-1,1):
        def section(y,cx,z,r,slant):
            ring=[]
            for k in range(6):
                a=-pi/2+k*tau/6
                x=r*sin(a)
                rise=(5 if k in (0,3) else -9) if not side and y==95 else 0
                ring.append((cx+x,C-y-slant*x+rise,z+.87*r*cos(a)))
            return ring
        if not side:
            rings=[section(25,-6,-5,.65,0),section(95,-7,-5,34.5,0),section(210,-5,-5,25,0)]
        else:
            rings=[section(147 if side<0 else 135,60*side,12,.6,0),
                   section(171 if side<0 else 166,46*side,14,14,.38*side),
                   section(211,29*side,18,10,.38*side)]
        skin('gem',rings,[0,.405,1],flat=True,cut=True)
    # Tube section normals are transported along each cord.
    def tube(key,path,radii,n,closed=False):
        path=np.asarray(path);rings=[]
        s=np.array([1.,0.,0.])
        for i,p in enumerate(path):
            delta=path[(i+1)%len(path) if closed else min(i+1,len(path)-1)]-path[i-1 if closed else max(0,i-1)]
            t=delta/np.linalg.norm(delta)
            if closed and radii==3.6:s=np.array([0.,1.,0.])
            s=s-t*(s@t);s/=np.linalg.norm(s)
            r=radii[i] if isinstance(radii,list) else radii
            rings.append([p+r*(s*cos(k*tau/n)+np.cross(t,s)*sin(k*tau/n)) for k in range(n)])
        if closed:rings.append(rings[0])
        skin(key,rings,np.linspace(0,1,len(rings)))
    lathe('tie',[(280,22.2),(284,22.5),(292,22.8),(304,22.7),(311,22.5),(314,22.1)],24,9,[0,2,5],
          warp=lambda a,y:.66*sin(a*2+y*.33))
    for j in [-1,1]:
        loop=[]
        for a in np.linspace(.47,.47+tau,10 if far else 32,endpoint=False):
            r=26.1+.5*sin(a*2+.4)+j*.8*sin(2*a)
            loop.append((r*sin(a),C-302+j*(5.6+2*sin(a+.5))+3.3*sin(a*2+.7),r*cos(a)))
        tube('cord',loop,3.6,4 if far else 8,True)
    # Knot and its crossing turns bind the feather stem at the front right.
    for k in [-1,1]:
        pts=[]
        for a in np.linspace(0,tau,6 if far else 16,endpoint=False):
            pts.append((14+6.3*cos(a)+k*2.7+2.7*sin(a),C-301+6.6*sin(a)-k*2,25+5.2*cos(a+.62*k)))
        tube('cord',pts,3.35,4 if far else 8,True)
    split=[len(faces)]
    # Two-sided fabric with sealed thickness. Edge strips have their own UVs
    # and hard boundary normals. Coordinates on both faces follow the design.
    def panel(key,nu,nv,surface):
        x,y,X,Y=boxes[key]
        def uv(a,b):return ((x+(X-x)*a)/1024,1-(y+(Y-y)*b)/1024)
        grid=np.empty((2,nv+1,nu+1),int);tex={}
        for k in range(2):
            for j in range(nv+1):
                for i in range(nu+1):
                    p,a,b=surface(i/nu,j/nv,1-2*k)
                    g=len(verts);grid[k,j,i]=g;tex[g]=uv(a,b);verts.append(p)
        def quad(ids,uvs4,flip=False,shade=True):
            for seq in [(0,1,2),(0,2,3)]:
                seq=seq[::-1] if flip else seq
                faces.append(tuple(ids[m] for m in seq))
                uvs.extend(uvs4[m] for m in seq);smooth.append(shade)
        for k,g in enumerate(grid):
            for j in range(nv):
                for i in range(nu):
                    ids=[g[j,i],g[j+1,i],g[j+1,i+1],g[j,i+1]]
                    quad(ids,[tex[m] for m in ids],bool(k))
        border=[(j,0) for j in range(nv)]+[(nv,i) for i in range(nu)]+[(j,nu) for j in range(nv,0,-1)]+[(0,i) for i in range(nu,0,-1)]
        for a,b in zip(border,border[1:]+border[:1]):
            ids=[grid[0][b],grid[0][a],grid[1][a],grid[1][b]]
            quad(ids,[uv(.02,.23),uv(.02,.31),uv(.05,.31),uv(.05,.23)],shade=False)
    def fabric(u,v,sign):
        hem=np.interp(u,[0,.07,.18,.25,.5,.64,.72,.83,.88,1],[435,427,421,426,412,425,422,431,428,437])
        y=303+(hem-303)*v
        h=(y-303)/134
        left=np.interp(y,[303,321,350,382,415,437],[-21,-24,-33,-43,-50,-51])
        width=np.interp(y,[303,321,350,382,415,437],[20,23,30,35,40,41])
        x=left+width*u
        z=21+6*h+5*sin(1.5*pi*h)+h*8*(u-.5)+2.7*sin(3*pi*u+h*4)+1.7*sin(tau*u-h*5)
        # Wrap the hidden upper edge onto the shaft, then let the fabric spread.
        blend=np.clip((y-307)/17,0,1)
        z=blend*z+(1-blend)*math.sqrt(max(2,22.4**2-x*x))
        return (x,C-y,z+sign*1.1),u,(y-303)/134
    panel('blue',5 if far else 16,5 if far else 16,fabric)
    split.append(len(faces))
    # Concave vanes meet at a raised, curved rachis. Saw cuts are geometry.
    def stem(v):
        return np.array([14+46*v+5*sin(pi*v),C-305-119*v,26+12*sin(pi*v)-11*v])
    def feather(u,v,sign):
        a=2*u-1
        w=np.interp(v,[0,.12,.34,.57,.79,.94,1],[1.6,11,18,17,11,5,.6])
        cuts=[.15,.31,.55,.662,.808] if a<0 else [.092,.184,.498,.719]
        notch=max(max(0,1-abs(v-k)/.022) for k in cuts)
        dx=a*w*(1-.30*notch*abs(a)**4)
        point=stem(v)+[dx,.32*dx-abs(dx)*.74, -4.3*a*a*sin(pi*v)+.45*dx*sin(v*4.1)+sign*(.48+.52*(1-abs(a)))]
        return point,u,v
    panel('vane',4 if far else 10,7 if far else 32,feather)
    seq=np.linspace(0,1,5 if far else 19)
    tube('quill',[stem(v)+[0,0,.83] for v in seq],[1.78-1.47*v for v in seq],4 if far else 7)
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata((np.asarray(verts)*S).tolist(),[],faces)
    mesh.update()
    assert not mesh.validate()
    mesh.polygons.foreach_set('use_smooth',np.array(smooth,bool))
    layer=mesh.uv_layers.new()
    layer.data.foreach_set('uv',np.asarray(uvs,'f').ravel())
    print(name,len(faces),split,flush=True)
    assert len(faces)<=(1550 if far else 11000)
    return mesh,split
def export(name):
    mesh,split=make(name)
    views=[];acc=[];data=bytearray();nodes=[];meshes=[]
    def add(a,ctype,kind,norm=False):
        while len(data)%4:data.append(0)
        v=dict(buffer=0,target=34963 if kind=='SCALAR' else 34962,byteOffset=len(data),byteLength=a.nbytes)
        b=dict(bufferView=len(views),componentType=ctype,count=len(a),type=kind)
        if kind!='SCALAR':v['byteStride']=a.strides[0]
        if norm:b['normalized']=True
        views.append(v);acc.append(b);data.extend(a.tobytes())
        return len(acc)-1
    uv=mesh.uv_layers.active.data
    anchors=[(0,0,0),(-11,C-303,19.52),(14,C-305,26)]
    for i,(key,start,end) in enumerate(zip(['Staff','Pennant','Feather'],[0]+split,split+[len(mesh.polygons)])):
        keys={};indices=[]
        for p in mesh.polygons[start:end]:
            for j in p.loop_indices:
                normal=tuple(round(x*127) for x in mesh.corner_normals[j].vector)
                u,v=uv[j].uv
                a=(mesh.loops[j].vertex_index,*normal,round(65535*u),round(65535*(1-v)))
                indices.append(keys.setdefault(a,len(keys)))
        a=np.array(list(keys))
        origin=np.array(anchors[i])*S
        pos=np.array([v.co[:] for v in mesh.vertices])[a[:,0]]-origin
        scale=np.abs(pos).max()/32767
        pos=np.rint(pos/scale).astype('<i2')
        pad=lambda x:np.pad(x,((0,0),(0,1)))
        k=add(pad(pos),5122,'VEC3')
        acc[k].update(min=pos.min(0).tolist(),max=pos.max(0).tolist())
        normal=add(pad(a[:,1:4].astype('i1')),5120,'VEC3',True)
        assert a[:,4:].min()>=0 and a[:,4:].max()<=65535
        tex=add(a[:,4:].astype('<u2'),5123,'VEC2',True)
        idx=add(np.array(indices,'<u2'),5123,'SCALAR')
        nodes.append(dict(name=key,mesh=i,translation=origin.tolist(),scale=[scale]*3))
        meshes.append(dict(primitives=[dict(attributes=dict(POSITION=k,NORMAL=normal,TEXCOORD_0=tex),indices=idx,material=0)]))
    mat=dict(pbrMetallicRoughness=dict(baseColorTexture=dict(index=0),metallicFactor=0.,roughnessFactor=1.),normalTexture=dict(index=1))
    obj=dict(asset=dict(version='2.0',generator='Blender / Astra'),extensionsUsed=['KHR_mesh_quantization'],extensionsRequired=['KHR_mesh_quantization'],
      scene=0,scenes=[dict(nodes=[0,1,2])],nodes=nodes,meshes=meshes,materials=[mat],accessors=acc,bufferViews=views,
      images=[dict(uri=name+'_'+c+'.jpg') for c in '01'],textures=[dict(source=i) for i in range(2)],buffers=[dict(byteLength=len(data),uri=name+'.bin')])
    (out/(name+'.bin')).write_bytes(data)
    (out/(name+'.json')).write_text(json.dumps(obj,separators=(',',':')))
for name in ('ST3','ST3f'):export(name)
