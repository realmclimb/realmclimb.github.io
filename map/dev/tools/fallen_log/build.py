"""blender -b -t 4 -P build.py. Model in Y-up metres, no conversion at export."""
import bpy, json
import numpy as np
from math import *
from pathlib import Path
from mathutils import Vector as V
out=Path(__file__).resolve().parents[2]/'docs/weapon_refs/fallen_log'
def unit(v):return V(v).normalized()
def radial(a):return V((0,cos(a),sin(a)))
def radius(x):return 1.725-.175*x/22
def point(x,y,z):return V((x,y,z))
X=V((1,0,0));Y=V((0,1,0));Z=V((0,0,1))
def profile(x):
    r=radius(x)
    right=[(0,1.30),(-.16,r*.887),(-.48,r*.997),(-.76,r*.94),(-.925,r*.61)]
    return [point(x,y*2*r,z) for y,z in right+[(-1,0)]+[(a,-b) for a,b in right[::-1]]]
def uv(x,y):return V((x/1024,y/1024))
def build(level):
    parts=[];group='wood'
    def face(pts,tex,direction,n=1):
        p=list(pts);t=list(tex)
        if (p[1]-p[0]).cross(p[2]-p[0]).dot(direction)<0:
            p.reverse();t.reverse()
        if len(p)==4:
            face(p[:3],t[:3],direction,n);face([p[0],p[2],p[3]],[t[0],t[2],t[3]],direction,n);return
        parts.append((group,p,t,n))
    def band(A,B,u,v,lo,hi,center,sub=1):
        for i,a in enumerate(A):
            j=(i+1)%len(A)
            s,t=[lo+(hi-lo)*k/len(A) for k in (i,i+1)]
            face([a,B[i],B[j],A[j]],[uv(u,s),uv(v,s),uv(v,t),uv(u,t)],center(a,i),sub)
    # top is separate in UV space, but shares its exact perimeter with the bark
    xs=[-22,-16,-9,-2,5,12,18,22]
    for k,(x,w) in enumerate(zip(xs,xs[1:])):
        A=profile(x);B=profile(w)
        for i in range(len(A)-1):
            j=i+1
            u,v=[12+1000*(s+22)/44 for s in (x,w)]
            lo,hi=10+42*i,10+42*j
            face([A[i],B[i],B[j],A[j]],[uv(u,lo),uv(v,lo),uv(v,hi),uv(u,hi)],A[i]-point(x,-radius(x),0),2)
        group='trail'
        face([A[0],B[0],B[-1],A[-1]],[uv(u,455),uv(v,455),uv(v,600),uv(u,600)],Y,2)
        group='wood'
    # Return lip, recessed heartwood and closed blind hollow.
    group='flare'
    rim=profile(-22);o=point(-22,-1.9,0)
    dirs=[unit(p-o) for p in rim]
    rings=[rim]+[[o-X*(dx+.36*sin(3*i))+d*R*(1+.11*sin(7*i)) for i,d in enumerate(dirs)] for dx,R in [(1.1,3.19),(1.65,1.58),(-1.7,1.14)]]
    for k,(A,B) in enumerate(zip(rings,rings[1:])):
        band(A,B,22+302*k,324+302*k,12,435,lambda a,i:[dirs[i],-X,-dirs[i]][k])
    def lid(A,c,d,size=75,offset=896):
        for i,a in enumerate(A):
            j=(i+1)%len(A)
            face([a,A[j],c],[uv(offset+size*cos(t*tau/len(A)),960+size*.73*sin(t*tau/len(A))) for t in (i,i+1)]+[uv(offset,960)],d)
    lid(rings[-1],o+X*2,-X,65)
    # Move the heart of the hollow onto the shaded end of the grain strip.
    for idx in range(len(parts)-33,len(parts)):
        g,p,t,n=parts[idx]
        parts[idx]=(g,p,[uv(711+(a.y+2)*22,937+a.z*34) for a in p],n)
    group='split'
    rim=profile(22);c=point(22,-1.55,0)
    inner=[c+(a-c)*(.57+.15*sin(i*5))+X*(.64+.81*cos(i*7)) for i,a in enumerate(rim)]
    lid(inner,c-X*.94,X)
    for i,a in enumerate(rim):
        j=(i+1)%len(rim);b=rim[j];d=unit((a+b)*.5-c)
        length=[1.77,2.89,1.11,2.08,3,1.29,2.74,1.66,2.52,.88,.57][i]
        tip=a.lerp(b,.49+.44*sin(5*i))+X*length+d*(.14*cos(i*3)-.06)
        if i in (1,3,4,6,8,9):
            spur=tip-X*(.47+.21*cos(i))+(a-b)*.39-d*.14
            base=[a,inner[i],(a+b)*.5-X*.32]
            for j in range(3):
                face([base[j],base[(j+1)%3],spur],[uv(40,751),uv(39,831),uv(597,788)],d)
        loop=[a,b,inner[j],inner[i]]
        for k,p in enumerate(loop):
            face([p,loop[(k+1)%4],tip],[uv(26+i*16,743),uv(12+i*16,842),uv(491+i*44,789)],[d,b-a,-d,a-b][k])
    def sweep(path,width,N,offset,cut=False):
        P=[V(p) for p in path];rings=[]
        e=Z if cut else Y
        for i,(c,r) in enumerate(zip(P,width)):
            t=unit(P[min(i+1,len(P)-1)]-P[max(0,i-1)])
            f=unit(t.cross(e));e=f.cross(t)
            if i==len(P)-1 and not cut:r=0
            rings.append([c+r*(e*cos(a)+f*sin(a)) for a in [j*tau/N+i*.19 for j in range(N)]])
        for i,(A,B) in enumerate(zip(rings,rings[1:])):
            if i==len(P)-2 and not cut:
                for j,a in enumerate(A):
                    face([a,A[(j+1)%N],B[0]],[uv(453,42+j*41),uv(453,83+j*41),uv(657,63+j*41)],a-P[i])
            elif not cut and offset%3==0:
                band(A,B,522+i*24,546+i*24,863,1012,lambda a,j:a-P[i])
            else:
                band(A,B,10+offset*37+i*102,112+offset*37+i*102,40+offset*13,242+offset*13,lambda a,j:a-P[i])
        if not cut and len(path)>3:
            for j,a in enumerate(rings[0]):
                face([a,rings[0][(j+1)%N],P[0]],[uv(66,45),uv(150,107),uv(123,129)],P[0]-P[1])
        if cut:lid(rings[-1],P[-1]+t*.055,t,54)
    for i in range(9):
        group='root'+str(i)
        a=i*tau/9+.12+.13*sin(4*i)
        def root(dx,l,turn):return o-X*dx+l*radial(a+turn)
        f=(-1)**i;L=4.36+.46*cos(i*2)
        path=[root(-1.25 if i not in (0,8,1) else .78,1.51 if i not in (0,8,1) else 2.02,0),root(1.08,2.55,.18*f),root(1.82,3.22,.34*f),root(3.28,L-.32,.21*f),root(4.29,L,.035*f),root(4.94-.91*sin(i*4)**2,L-.41-.64*sin(i*7)**2,-.09*f)]
        # Fillet the outer elbow of each main root in the shared silhouette.
        path.insert(4,path[3].lerp(path[4],.52)+radial(a+.12*f)*.185)
        sweep(path,[.41,.86,.82,.59,.47,.33,.025],5 if i%3 else 4,i)
        if i in (0,2,8):
            # moss riding the ridges of the root crown
            A,B,C=path[1:4]
            for a0,b0,r0,r1 in [(A,B,.87,.84),(B,C,.84,.61)]:

                tangent=unit(b0-a0)
                axis=unit(Y-tangent*tangent.dot(Y))
                side=axis.cross(tangent)
                def cap(q,r):
                    return [q+axis*(r*.46)+side*r*.55,q+axis*(r*1.18),q+axis*(r*.46)-side*r*.55]
                L=cap(a0,r0);R=cap(b0,r1)
                for j in range(2):
                    face([L[j],R[j],R[j+1],L[j+1]],[uv(53,618),uv(221,618),uv(221,721),uv(53,721)],axis)
        if i in (1,3,7):
            sweep([path[2],root(3.48,3.97,.48*f),root(4.54,3.29,.59*f)],[.43,.31,.018],4,i)
    group='stubs'
    for s,x,l in [(1,-7.4,2.36),(-1,8.8,1.69)]:
        sweep([(x,-.83,s*1.64),(x+.25,.32,s*1.72),(x+l*.62,l-.43,s*1.82)],[.46,.32,.19],6,3,True)
    group='moss'
    for s in [-1,1]:
        def bank(x,dep):
            r=radius(x)
            return [point(x,y,s*z) for y,z in [(-.12,1.24),(.108,1.48),(-.305,r*.988+.105),(-dep,r*.88-.05)]]
        knots=[-22,-19,-15,-10,-6,-3,2,6,10,14,18,22]
        for i,(x,w) in enumerate(zip(knots,knots[1:])):
            A=bank(x,.85+.22*cos(i*4+s));B=bank(w,.85+.22*cos((i+1)*4+s))
            for k in range(3):
                u,v=[20+(q+22)*22 for q in [x,w]]
                l=615+37*k
                face([A[k],B[k],B[k+1],A[k+1]],[uv(u,l),uv(v,l),uv(v,l+37),uv(u,l+37)],Y if k==0 else s*Z+Y*.21,2)
            if i%2==0 or i==3:
                m=(x+w)/2;r=radius(m)
                ridge=point(m,-.56,s*(r+.165));tip=point(m+.38*sin(i*7+s),-1.32-.43*sin(i*5+s),s*(r-.02))
                P=[bank(m-.75-.24*sin(i),.38)[2],bank(m+.75+.14*sin(i*5),.38)[2],tip]
                for j in range(3):
                    face([P[j],P[(j+1)%3],ridge],[uv(145,625),uv(212,722),uv(186,668)],s*Z)
    group='fungi'
    for x,s in [(-16.7,1),(15.2,1),(-11,-1),(3,-1)]:
        for h in range(3 if s>0 else (1 if x>0 else 2)):
            c=point(x+.54*(h%2),-.92-.32*h,s*(radius(x)-.045))
            A=[c+X*cos(a)*.58+Z*s*sin(a)*.54 for a in [0,.76,1.56,2.4,pi]]
            for j in range(4):
                tex=[uv(896+112*cos(a),985-116*sin(a)) for a in [j*pi/4,(j+1)*pi/4]]+[uv(896,984)]
                for b in [-1,1]:face([A[j],A[j+1],c+Y*b*.145],tex,Y*b)
    group='fern'
    for x,s in [(-18,1),(-13,-1),(-4,1),(6,-1),(15,1),(18,-1)]:
        for f in [-1,1]:
            c=point(x,-.135,s*1.6);e=unit(X+Z*f*.28)
            face([c-e,c+e,c+e+Y*1.32+s*Z*.43,c-e+Y*1.32+s*Z*.43],[uv(1,1017),uv(511,1017),uv(511,875),uv(1,875)],Z)
    return parts
def export(level,name):
    parts=build(level);verts={};faces=[];tex=[];groups=[]
    def add(p,g):
        x,y,z=p
        if g.startswith('root') and g in ('root0','root1','root8'):
            p=point(min(-22.12,x),y,z)
        if g=='flare' and x<-22.01 and y>.01:
            p=point(min(-22.14,x),y,z)
        amp=[0,.84,1][level]
        if g in ('trail','wood') and abs(y)<.0001 and abs(x)<21.999:
            p=p+Y*amp*.011*(sin(x*1.8+z)*.74+sin(x*4-z*9)*.42)
        if g=='wood' and y<-.001 and abs(x)<21.999:
            p=p+unit((0,y+radius(x),z))*amp*(.023*sin(17*y+8*z+x*.85)+.015*sin(z*18+x*3))*min(1,abs(y)*3)
        if g=='moss':
            p=p+unit((0,.8,1 if z>0 else -1))*amp*(.029*sin(7*x+8*y)+.021*sin(12*x+4*z))
        return verts.setdefault(tuple(round(f,5) for f in p),len(verts))
    normals={}
    for g,(a,b,c),_,_ in parts:
        nrm=unit((b-a).cross(c-a))
        for p in (a,b,c):
            key=(g,tuple(p))
            normals[key]=normals.get(key,V())+nrm
    for normal in normals.values():normal.normalize()
    for g,(a,b,c),(u,v,w),detail in parts:
        n=[1,2,5][level]
        if g=='fern' or g.startswith('root') or g=='flare':n=1
        elif detail==2:n=[1,5,10][level] if g!="moss" else [1,4,10][level]
        if g in ("split","fungi"):n=[1,2,5][level]
        if g=="split":n=1
        if g=="stubs":
            na,nb,nc=[normals[g,tuple(P)] for P in (a,b,c)]
        def at(i,j):
            e=i/n;f=j/n
            p=a*(1-e-f)+b*e+c*f
            if g=='stubs':
                off=sum((N*((Q-p).dot(N)*weight) for N,Q,weight in ((na,a,1-e-f),(nb,b,e),(nc,c,f))),V())
                p+=off*min(.45,.036/max(1e-8,off.length))
            st=u*(1-e-f)+v*e+w*f
            if g=='moss':
                st.y+=.004*sin(p.x*7+p.z)
            return add(p,g),st
        for i in range(n):
            for j in range(n-i):
                A=at(i,j);B=at(i+1,j);C=at(i,j+1)
                for tri in [(A,B,C)]+([(B,at(i+1,j+1),C)] if i+j<n-1 else []):
                    faces.append([k for k,t in tri]);tex.extend([tuple(t) for k,t in tri]);groups.append(g)
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(list(verts),[],faces)
    obj=bpy.data.objects.new(name,mesh);bpy.context.scene.collection.objects.link(obj)
    layer=mesh.uv_layers.new()
    layer.data.foreach_set('uv',np.array(tex,dtype='f').ravel())
    for p,g in zip(mesh.polygons,groups):p.use_smooth=g not in ('split','trail','fern')
    mesh.update()
    print(name,len(faces),len(verts),flush=True)
    views=[];acc=[];data=bytearray();nodes=[];meshes=[]
    def addbuf(a,ctype,kind,norm=False):
        data.extend(bytes(-len(data)%4))
        v=dict(buffer=0,target=34963 if kind=='SCALAR' else 34962,byteOffset=len(data),byteLength=a.nbytes)
        b=dict(bufferView=len(views),componentType=ctype,count=len(a),type=kind)
        if kind!='SCALAR':v['byteStride']=a.strides[0]
        if norm:b['normalized']=True
        views.append(v);acc.append(b);data.extend(a.tobytes())
        return len(acc)-1
    assert len(faces)<=[1200,9000,40000][level]
    for i,key in enumerate(['Timber','Ferns']):
        keys={};indices=[];ranges={}
        for p,g in zip(mesh.polygons,groups):
            if (g=='fern')!=bool(i):continue
            ranges.setdefault(g,[]).append(len(indices)//3)
            for j in p.loop_indices:
                normal=tuple(round(x*127) for x in mesh.corner_normals[j].vector)
                u,v=layer.data[j].uv
                a=(mesh.loops[j].vertex_index,*normal,round(65535*u),round(65535*v))
                indices.append(keys.setdefault(a,len(keys)))
        a=np.array(list(keys))
        scale=27.1/32767
        pos=np.rint(np.array(list(verts))[a[:,0]]/scale).astype('<i2')
        pad=lambda x:np.pad(x,((0,0),(0,1)))
        k=addbuf(pad(pos),5122,'VEC3')
        acc[k].update(min=pos.min(0).tolist(),max=pos.max(0).tolist())
        normal=addbuf(pad(a[:,1:4].astype('i1')),5120,'VEC3',True)
        assert a[:,4:].min()>=0 and a[:,4:].max()<=65535 and len(a)<65536
        if not i:assert not np.any((a[:,4]<512*64)&(a[:,5]>874*64))
        texid=addbuf(a[:,4:].astype('<u2'),5123,'VEC2',True)
        idx=addbuf(np.array(indices,'<u2'),5123,'SCALAR')
        if not i:
            ranges['body']=ranges['wood']+ranges['trail']
            ranges.pop('wood');ranges.pop('trail')
        nodes.append(dict(name=key,mesh=i,scale=[scale]*3))
        meshes.append(dict(extras=dict(parts={g:[min(ids),max(ids)+1] for g,ids in ranges.items()}),primitives=[dict(attributes=dict(POSITION=k,NORMAL=normal,TEXCOORD_0=texid),indices=idx,material=i)]))
    def mat(i):
        return dict(doubleSided=True,pbrMetallicRoughness=dict(baseColorTexture=dict(index=i),metallicFactor=0.,roughnessFactor=1.))
    obj=dict(asset=dict(version='2.0',generator='Blender / Astra'),extensionsUsed=['KHR_mesh_quantization'],extensionsRequired=['KHR_mesh_quantization'],
      scene=0,scenes=[dict(nodes=[0,1])],nodes=nodes,meshes=meshes,materials=[dict(mat(0),normalTexture=dict(index=1,scale=.75)),dict(mat(2),alphaMode='MASK',alphaCutoff=.37)],
      accessors=acc,bufferViews=views,images=[dict(uri='LOG1_0.jpg'),dict(uri='LOG1_1.png')],samplers=[dict(wrapS=33071,wrapT=33071),dict(wrapS=33071,wrapT=33071,minFilter=9729)],textures=[dict(source=0,sampler=0),dict(source=1,sampler=0),dict(source=1,sampler=1)],buffers=[dict(byteLength=len(data),uri=name+'.bin')])
    (out/(name+'.bin')).write_bytes(data)
    (out/(name+'.json')).write_text(json.dumps(obj,separators=(',',':')))
for i,name in enumerate(['LOG1f','LOG1m','LOG1']):export(i,name)
