"""blender -b -t 4 -P build.py. Model in Y-up metres, no conversion at export."""
import bpy, json, sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from transition import shape
import numpy as np
from math import *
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
def raised(p,base=None):
    x,y,z=p
    sign=1 if z>0 else -1
    f=-(y if base is None else base)/(.32*radius(x))
    crest=.085+.035*sin(1.53*x+.7*sign+.71*sin(3.3*x+sign))
    if f<=.251:
        p.y=crest*min(1,f*10)
    else:
        p.y+=.34*(1-f)**2
    p.z+=sign*.086*sin(pi*f)
    return p

def distant_fold(pt,sign):
    return pt+Y*(.083+.032*sin(1.53*pt.x+.7*sign+.71*sin(3.3*pt.x+sign)))+sign*Z*.085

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
            if not level and i in (0,9):
                sign=1 if i==0 else -1
                a,b=A[0 if i==0 else -1],B[0 if i==0 else -1]
                aa,bb=distant_fold(a,sign),distant_fold(b,sign)
                face([a,b,bb,aa],[uv(u,lo),uv(v,lo),uv(v,lo+8),uv(u,lo+8)],Y)
                a1,b1=A[1 if i==0 else -2],B[1 if i==0 else -2]
                face([aa,bb,b1,a1],[uv(u,lo+8),uv(v,lo+8),uv(v,hi),uv(u,hi)],sign*Z)
                continue
            face([A[i],B[i],B[j],A[j]],[uv(u,lo),uv(v,lo),uv(v,hi),uv(u,hi)],A[i]-point(x,-radius(x),0),2)
        group='trail'
        face([A[0],B[0],B[-1],A[-1]],[uv(u,455),uv(v,455),uv(v,600),uv(u,600)],Y,2)
        group='wood'
    group='split'
    # Use one planar UV projection, including the return under each raised lip.
    center=point(22,-1.6,0)
    for i,a in enumerate(profile(22)):
        b=profile(22)[(i+1)%11]
        # One contiguous shadowed end-grain patch across the entire cross section.
        def enduv(p):return uv(711+p.z*26,937+(p.y+1.55)*42)
        if i in (0,9):
            start,finish=(a,b) if i==0 else (b,a)
            rim=[start]
            if level:
                n=[1,4,10][level]
                for k in range(1,n):
                    rim.append(raised(start.lerp(finish,k/n)))
            else:rim.append(distant_fold(start,1 if i==0 else -1))
            rim.append(finish)
            for l,r in zip(rim,rim[1:]):face([l,r,center],[enduv(l),enduv(r),enduv(center)],X)
        else:face([a,b,center],[enduv(a),enduv(b),enduv(center)],X)
    # Six extensions of the trail and three recessed tiers of heartwood.
    # The broken edge is a thickness-bearing strip, including its notches.
    def shard(k,j,z0,z1,L,y,H,skew):
        plank=k<0
        n=[1,3,11][level]
        fall=.006 if plank else (.105,.52,1.03)[k]+.061*cos(j*4)
        def vertex(f,tip,under):
            offset=skew*(f-(1 if skew>0 else 0))
            notch=0
            if level==2 and round(f*n) in (2+j%2,7+j%3,5 if j%2 else -1):
                notch=.056+.056*sin(f*7+j)**2
            dx=(L+offset-notch)*tip
            width=(1 if plank else 1-tip*(.177+.088*cos(j*3+k)))
            z=(z0+z1)*.5+(f-.5)*(z1-z0)*width
            h=y-fall*dx/L+(.0 if plank else .026*cos(j+4*k)*(2*f-1))
            thick=H*(1-(.22 if plank else .57)*tip)
            return point(22+dx,h-thick*under,z)
        def tex(p,under):
            if plank and not under:return uv(1012+(p.x-22)*10,455+(1.30-p.z)*145/2.6)
            if under:return uv(22+(p.x-22)*170,962+(p.z-z0)*64)
            return uv(777+(p.x-22)/L*235,1031+(k*5+j)*64+(p.z-z0)*74)
        for m in range(n):
            a,b=m/n,(m+1)/n
            for under in (0,1):
                row=[vertex(f,t,under) for f,t in [(a,0),(b,0),(b,1),(a,1)]]
                face(row,[tex(p,under) for p in row],Y*(1-2*under))
            face([vertex(f,1,h) for f,h in [(a,0),(b,0),(b,1),(a,1)]],
                 [uv(790+190*f,751+h*53) for f,h in [(a,0),(b,0),(b,1),(a,1)]],X)
        for f in (0,1):
            face([vertex(f,t,h) for t,h in [(0,0),(1,0),(1,1),(0,1)]],
                 [uv(22+556*t,958+46*h) for t,h in [(0,0),(1,0),(1,1),(0,1)]],Z*(2*f-1))
    edges=[-1.30,-.88,-.37,.02,.38,.93,1.30]
    for j,L in enumerate([.39,.66,.91,.45,.76,.32]):
        shard(-1,j,edges[j],edges[j+1],L,0,.19,[.06,-.14,.22,-.10,-.12,.08][j])
    for k,(edges,lengths) in enumerate([
        ([-1.32,-.83,-.25,.31,.84,1.32],[1.29,1.73,1.48,1.88,1.37]),
        ([-1.43,-.89,-.31,.24,.91,1.43],[1.99,1.81,2.28,2.14,1.72]),
        ([-1.48,-.90,-.24,.38,.94,1.48],[2.34,2.86,2.53,3.,2.49])]):
        for j,L in enumerate(lengths):
            shard(k,j,edges[j]+.008,edges[j+1]-.008,L,-.207-.503*k,.17+.024*sin(2*j+k),
                  (-1)**(k+j)*(.25+.19*sin(3*j+k)**2))
    # Continuous returned shell, ending on a different split at each ridge.
    shell=profile(22)
    end=[]
    for i,d in enumerate([0,.36,.72,1.47,1.26,1.91,1.66,1.04,.86,.48,0]):
        a=shell[i]
        p=a+X*d
        p.y+=.27*max(0,-a.y-1.68)
        p.z*=.95
        end.append(p)
    for i in range(1,9):
        a,b=shell[i:i+2];c,d=end[i:i+2]
        n=(a+b)*.5-point(22,-1.55,0)
        def inside(p):return p-(p-point(p.x,-1.55,0))*.082
        C,D=inside(c),inside(d)
        face([a,b,d,c],[uv(827+(p.x-22)*24,10+42*j) for p,j in [(a,i),(b,i+1),(d,i+1),(c,i)]],n)
        face([a,b,D,C],[uv(660,920),uv(660,964),uv(752,964),uv(752,920)],-n)
        face([c,d,D,C],[uv(20,958),uv(219,958),uv(219,1009),uv(20,1009)],X)
        if i==1:face([a,c,C],[uv(22,958),uv(210,958),uv(210,994)],Y)
        if i==8:face([b,d,D],[uv(22,958),uv(210,958),uv(210,994)],Y)
    group='stubs'
    for s,x,l in [(1,-7.4,2.36),(-1,8.8,1.69)]:
        N=9
        axis=unit((.57,1,.15*s));cross=unit(axis.cross(Z))
        rings=[]
        for k,(c,r) in enumerate([(point(x,-.83,s*1.64),.42),(point(x+.25,.32,s*1.72),.34),(point(x+l*.62,l-.47,s*1.82),.213)]):
            rings.append([c+(cross*cos(a)+Z*sin(a))*r+axis*((.30 if i%3==0 else -.11)+.115*sin(i*8))*(k==2) for i,a in enumerate(np.arange(N)*tau/N)])
        for k in range(2):band(rings[k],rings[k+1],60+173*k,233+173*k,41,248,lambda p,i:p-sum(rings[k],V())/N)
        for i,a in enumerate(rings[-1]):
            face([a,rings[-1][(i+1)%N],c-axis*.25],[uv(803,743),uv(931,815),uv(808,782)],axis)
    group='moss'
    cards=[]
    # Lobes with rolled-under edges, locally exposed bark, drooping flanks.
    for s in [-1,1]:
        for i,x in enumerate([-21,-19,-16.5,-14.6,-11.5,-9.6,-6.5,-4.3,-2.2,.7,4,6.2,8.4,11.8,14,16,18.3,20.9]):
            x+=.32*sin(i*2+s)
            span=1.33+.34*cos(i*3+s)
            depth=.46+.56*(.5+.5*cos(i*2.2+s))**2
            nx,ny=[(2,2),(6,4),(12,8)][level]
            if level==1 and (s,i) in [(-1,5),(1,3),(1,4),(-1,6),(1,8),(1,9)]:nx,ny=12,8
            if level==1 and (s,i)==(1,5):nx,ny=12,4

            # Fade relief into the substrate along both edges.
            P=[];U=[]
            for j in range(nx+1):
                f=2*j/nx-1;xx=min(22.13,max(-22.16,x+span*f))
                r=radius(xx);shape=(1-f*f)**.56
                D=depth*(.17+.83*shape)*(.93+.10*sin(xx*5+s)+.11*sin(11*xx))
                row=[];T=[]
                for m in range(ny+1):
                    a=m/ny
                    p=point(xx,0,0)
                    if a<=.5:
                        y=.017-.34*a
                        z=1.329+(r*.947-1.329)*a*2
                    else:
                        y=-.153-(D-.153)*(a-.5)*2
                        z=.947*r+(a-.5)*.073
                    bump=(.06+.14*shape)*(.89+.11*sin(xx*9+a*4))*(.68+.32*sin(a*pi))
                    y+=bump*max(0,1-a*1.17);z+=bump*min(1,a*1.75)
                    if m==ny:z=1.29+(r*.887-1.3)*min(1,D/(.32*r))
                    lip=.085+.035*sin(1.27*xx+s+.6*sin(2*xx))
                    if a<.55:
                        y+=(lip+.062*(.5+.5*sin(xx*2.14+s)))*shape*(1-.62*a)
                        z=max(1.307,z-.16*shape*(1-a*1.75))
                    if m==0:
                        y=-.051;z=1.304
                        if level and (i+s)%4==0 and shape>.25:
                            z=1.3-.21*shape
                            y=.012
                    elif level and m==1 and (i+s)%4==0:
                        z=1.312;y=.014
                    # Thin feathered shoulders, scalloped sides and hanging corners.
                    ripple=sin(5*xx+i)+.55*sin(13*xx-3*a)
                    if m:
                        y-=.075*(1-a)**2
                        y+=.019*ripple*sin(pi*a)+.033*sin(8*xx+s)*a*a
                        z=max(1.312,z+.021*ripple*sin(pi*a))
                    row.append(point(xx+.061*sin(6*a+i)*abs(f),y,s*z))
                    T.append(uv(36+(133*i+70*s)%735+58*span*(f+1),618+107*a+5*sin(xx*3+a)))
                P.append(row);U.append(T)
            for j in range(nx):
                for m in range(ny):
                    idx=[(j,m),(j+1,m),(j+1,m+1),(j,m+1)]
                    face([P[a][b] for a,b in idx],[U[a][b] for a,b in idx],Y+s*Z)
            rr=radius(x)
            l=.54+.27*cos(i+2*s)
            base=point(x,-.21,s*(rr*.96+.121))
            cards.append(([base-X*l,base+X*l,base+X*(l+.06)-Y*(D+.74)+s*Z*.057,base-X*(l-.16)-Y*(D+.72)+s*Z*.09],s))
    # Turn the living bark and moss onto the worn wood in thin, low tongues.
    # These sit inside the flatness allowance and do not narrow the lane.
    group='selvedge'
    if level:
        for sign in (-1,1):
            for i,x in enumerate([-16.8,-12.7,-8.1,-4.8,-1.4,2.25,5.4,9.8,14.1,17.6]):
                green=(i+sign)%3!=0
                if level==1 and i not in (1,5,7):continue
                length=1.09+.52*sin(i*1.65+sign)
                x+=.49*cos(4*i+sign)
                width=.245+.105*sin(4.31*i+sign)
                n=12 if level==2 else 1
                bank=[];st=[]
                for j in range(n+1):
                    a=j/n
                    xx=x+(2*a-1)*length
                    w=width*(.08+.92*sin(a*pi)**.64)*(.87+.14*cos(a*15+i)+.11*sin(32*a+2*i)) if level==2 else width*(1-a*.85)
                    Y0=.014+.0015*sin(xx*3+sign)
                    row=[point(xx,Y0,sign*(1.31-w)),point(xx,Y0,sign*1.308)]
                    if level==2:
                        row.append(point(xx,-.05,sign*1.43))
                    bank.append(row)
                    u=51+33*i+224*a
                    st.append([uv(u,v) for v in ((624,672,717) if green else (68,96,120))])
                for j in range(n):
                    for k in range(len(bank[0])-1):
                        ids=[(j,k),(j+1,k),(j+1,k+1),(j,k+1)]
                        face([bank[h][l] for h,l in ids],[st[h][l] for h,l in ids],Y)
    group='fungi'
    for x,s in [(-16.7,1),(15.2,1),(-11,-1)]:
        for h,(dx,dy,R) in enumerate([(0,0,.59),(.57,-.25,.415),(-.14,-.47,.475)]):
            c=point(x+dx,-.96+dy,s*(radius(x)-.09))
            N=[2 if s<0 else 3,5,15][level]
            profile2=[(.001,.24),(.76,.164),(1,.051),(.98,-.086),(.78,-.119),(.001,-.213)]
            if not level:profile2=[(.001,.16),(1,.0),(.001,-.15)]
            def cap(k,j):
                u,y=profile2[k];a=(j/N)*pi
                pt=c+X*cos(a)*R*u+s*Z*sin(a)*R*u+Y*(R*(y+.057*sin(3*a)*u))
                v=(u if k<=len(profile2)/2 else .97-.18*u)
                return pt,uv(896+112*v*cos(a),998-124*v*sin(a))
            for k in range(len(profile2)-1):
                for j in range(N):
                    A,B,C,D=[cap(*idx) for idx in [(k,j),(k,j+1),(k+1,j+1),(k+1,j)]]
                    row=[A,B,C,D] if k and k<len(profile2)-2 else ([A,C,D] if not k else [A,B,C])
                    face([p for p,t in row],[t for p,t in row],Y*(1 if k<(len(profile2)-1)/2 else -1)+Z*s*.16)
    group='fern'
    for pts,s in cards:
        face(pts,[uv(4,470),uv(1020,470),uv(1020,1020),uv(4,1020)],Z*s)
    for x,s in [(-18,1),(-13,-1),(-4,1),(6,-1),(15,1),(18,-1)]:
        for f in [-1,1]:
            c=point(x,-.37,s*1.57);e=unit(X+Z*f*.237)
            face([c-e,c+e,c+e+Y*1.32+s*Z*.14,c-e+Y*1.32+s*Z*.14],[uv(1,447),uv(1023,447),uv(1023,1),uv(1,1)],Z)
    return parts
def export(level,name):
    parts=build(level);verts={};faces=[];tex=[];groups=[]
    def add(p,g):
        x,y,z=p
        amp=[0,.84,1][level]
        if g in ('trail','wood') and abs(y)<.0001 and abs(x)<21.999:
            p=p+Y*amp*.011*(sin(x*1.8+z)*.74+sin(x*4-z*9)*.42)
        if g=='wood' and y<-.001 and abs(x)<21.999:
            p=p+unit((0,y+radius(x),z))*amp*(.023*sin(17*y+8*z+x*.85)+.015*sin(z*18+x*3))*min(1,abs(y)*3)
        if g=='wood' and y<-.001:
            if x< -20 and y<-.65:
                # Return the heel under the buttress rather than leaving
                # the lower edge of the trunk poking through its outer skin.
                p-=unit((0,y+radius(x),z))*.25*min(1,(-x-20)/2)*min(1,-y-.65)
            # Carry the buttress ridges into the unpeeled wood. Both sides and
            # the underside use the same angular coordinate as the crown.
            t=x+22
            if 0<t<8:
                a=atan2(y+1.90,z)
                phase=9*a+.83*sin(3*a+1.6)+.76*sin(t*.73+4*a)
                bump=(.03+.112*(.5+.5*cos(phase))**3)*sin(t*pi/8)**1.3
                p+=unit((0,y+radius(x),z))*bump*min(1,-y)
            # The inner edge remains shared with the untouched trail.
            if y>-.32*radius(x):
                p=raised(p,y)
        return verts.setdefault(tuple(round(f,5) for f in p),len(verts))
    for g,(a,b,c),(u,v,w),detail in parts:
        n=[1,4,10][level] if detail==2 else 1
        def at(i,j):
            e=i/n;f=j/n
            p=a*(1-e-f)+b*e+c*f
            st=(u*(1-e-f)+v*e+w*f)
            if g!='fern':st.y*=.5
            return add(p,g),st
        for i in range(n):
            for j in range(n-i):
                A=at(i,j);B=at(i+1,j);C=at(i,j+1)
                for tri in [(A,B,C)]+([(B,at(i+1,j+1),C)] if i+j<n-1 else []):
                    faces.append([k for k,t in tri]);tex.extend([tuple(t) for k,t in tri]);groups.append(g)
    import os
    root=np.load(Path(os.environ.get("LOGCACHE","/tmp/log-crown"))/f'root{level}.npz')
    for P,T in zip(shape(root['p']),root['uv']*[.25,.25,.5][level]+[(.5,.75),(.5,.5),(0,.5)][level]):
        faces.append([add(V(p),'root') for p in P])
        tex.extend(T.tolist());groups.append('root')
    # Quantization can collapse a small triangle at the seam of a moss lobe.
    q=np.rint(np.array(list(verts))[faces]*32767/27.1)
    valid=np.any(np.cross(q[:,1]-q[:,0],q[:,2]-q[:,0])!=0,axis=1)
    groups=[g for g,v in zip(groups,valid) if v]
    faces=np.array(faces)[valid].tolist()
    tex=np.array(tex).reshape(-1,3,2)[valid].reshape(-1,2)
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
    assert len(faces)<=[2000,14000,60000][level]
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
      accessors=acc,bufferViews=views,images=[dict(uri='LOG1_0.jpg'),dict(uri='LOG1_n.jpg'),dict(uri='LOG1_1.png')],samplers=[dict(wrapS=33071,wrapT=33071),dict(wrapS=33071,wrapT=33071,minFilter=9729)],textures=[dict(source=0,sampler=0),dict(source=1,sampler=0),dict(source=2,sampler=1)],buffers=[dict(byteLength=len(data),uri=name+'.bin')])
    (out/(name+'.bin')).write_bytes(data)
    (out/(name+'.json')).write_text(json.dumps(obj,separators=(',',':')))
for i,name in enumerate(['LOG1f','LOG1m','LOG1']):export(i,name)
