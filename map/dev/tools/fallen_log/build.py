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
def rim(p):
    if p.y>=-.001:return p
    a=atan2(p.z,p.y+1.55)
    peel=.20+.263*sin(5*a+.4)+.09*sin(13*a-1)
    flare=.055+.105*max(0,cos(7*a+.2))**3
    return p+X*peel+unit((0,p.y+1.55,p.z))*flare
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
    # Six unsawn run-outs. The top face continues the original grain.
    edges=[-1.30,-.88,-.37,.02,.38,.93,1.30]
    for j,(L,slope) in enumerate(zip([.57,.82,.64,.93,.47,.69],[.34,.09,-.285,-.44,.13,-.23])):
        def plank(f,h,t):
            x=22+t*(L+slope*(f-(1 if slope>0 else 0)))
            return point(x,-.006*t-(.228+.312*(abs(edges[j+f])/1.30)**3)*h,edges[j+f])
        for h in [0,1]:
            pts=[plank(f,h,t) for f,t in [(0,0),(1,0),(1,1),(0,1)]]
            face(pts,[uv(1012+(p.x-22)*10,455+(1.3-p.z)*145/2.6) if not h else uv(32+(p.x-22)*220,981+14*p.z) for p in pts],Y*(1-2*h))
        face([plank(f,h,1) for f,h in [(0,0),(1,0),(1,1),(0,1)]],
             [uv(793+153*f,749+52*h) for f,h in [(0,0),(1,0),(1,1),(0,1)]],X)
        for f in (0,1):
            if level==0 and j+f not in (0,6):continue
            face([plank(f,h,t) for t,h in [(0,0),(1,0),(1,1),(0,1)]],
                 [uv(21+255*t,961+44*h) for t,h in [(0,0),(1,0),(1,1),(0,1)]],Z*(2*f-1))
    # Roll the broken bark into the solid wood, leaving no open shell.
    A=profile(22)
    ring=[]
    n=[1,4,10][level]
    for i in range(10):
        for j in range(n):
            p=A[i].lerp(A[i+1],j/n)
            if not level and i==1:ring.append(distant_fold(A[0],1))
            if -.32*radius(22)<p.y<-.001:p=raised(p,p.y)
            ring.append(rim(p))
        if not level and i==9:ring.append(distant_fold(A[-1],-1))
    ring.append(A[-1])
    A=ring
    C=[point(21.81,-1.55,0)+unit((0,p.y+1.55,p.z))*1.24 for p in A]
    for inner,outer in zip(C,A):
        if outer.y>-.2:inner.x=22.035
    for i in range(len(A)-1):
        b=420/(len(A)-1)
        k=i-i%4 if level==2 else i
        face([A[i],A[i+1],C[k]],[uv(1012,10+b*i),uv(1012,10+b*(i+1)),uv(994,10+b*k)],X)
        if level!=2 or i%4==3:
            face([A[i+1],C[i+1],C[k]],[uv(1012,10+b*(i+1)),uv(994,10+b*(i+1)),uv(994,10+b*k)],X)
    face([A[0],C[0],C[-1],A[-1]],[uv(20,959),uv(20,1007),uv(590,1007),uv(590,959)],X)
    group='fracture'
    # Angular strips of the original shell. The fibres run parallel to X.
    lengths=[1.23,1.77,1.17,2.18,1.66,2.60,1.90,2.51,1.49,2.21,1.24,1.75]
    def ridge(a):return 1.395+.018*cos(5*a)
    def pt(x,a,r):
        u=abs((a+pi)%tau-pi)*6/pi
        if u<=3 and r>.73:
            k=min(int(u),2);t=u-k
            row=[(0,1.405),(.65,1.372),(1.29,1.119),(1.405,0)]
            z,y=[a0+(a1-a0)*t for a0,a1 in zip(row[k],row[k+1])]
            return point(22+x,-1.55+r*y/1.405,copysign(z*r/1.405,sin(a)))
        return point(22+x,-1.55+r*cos(a),r*sin(a))
    def grain(x,v):
        return uv(779+60*(x+1),v)
    for layer,N in enumerate([12,6]):
        da=tau/N
        for i in range(N):
            start=da*i+layer*pi/12
            centre=start+da/2
            L=lengths[i] if not layer else lengths[2*i+1]-.73
            peak=[.27,.68,.33,.71,.39][i%5]

            V0=1042+((i*117+layer*82)%521)
            fractions=([0,1] if not level else [0,peak,1] if level==1 else
                       [0,peak*.61,peak,peak+.24*(1-peak),.74+.26*peak,1])
            begin=.46*min(L,lengths[(i-1)%12],lengths[(i+1)%12]) if not layer else .36
            if not layer and i in (0,1,10,11):begin=min(.96,L*.74)
            def vertex(f,j,h):
                a=start+da*f
                cut=L-(min(.78,L*.49)+.075*cos(2*i))*abs(f-peak)-(.06 if level==2 and abs(f-peak-.24*(1-peak))<.001 else 0)
                if level==0:cut=L-.43*abs(f-peak)
                x=[-1.1,begin,cut][j]
                if j==2:
                    a+=da*(.35*(peak-f)+.067*cos(i+f))
                fold=.018*(1 if int(f*18)%2 else -1) if level==2 and 0<f<1 else 0
                r=ridge(a)-.267*layer+fold-(.273 if j<2 else (.048 if level else 0))*h
                return pt(x,a,r),grain(x,V0+89*f+8*h)
            def panel(row,n):
                face([v[0] for v in row],[v[1] for v in row],n)
            for left,right in zip(fractions,fractions[1:]):
                for h in [0,1]:
                    for j in ([0,1] if level else [1]):
                        row=[vertex(f,k,h) for f,k in [(left,j),(right,j),(right,j+1),(left,j+1)]]
                        panel(row,radial(centre)*(1-2*h))
                if level:
                    panel([vertex(f,2,h) for f,h in [(left,0),(right,0),(right,1),(left,1)]],X)
            for f in [0,1]:
                row=[vertex(f,j,h) for j,h in [(1,0),(2,0),(2,1),(1,1)]]
                panel(row,(2*f-1)*radial(start+da*f+pi/2))
            if level==0:
                for h in (0,1):
                    if h and layer:continue
                    panel([vertex(f,j,h) for f,j in [(0,0),(1,0),(1,1),(0,1)]],radial(centre)*(1-2*h))
    # Split heartwood tapers into a recessed uneven bore, backed by wood grain.
    n=[6,10,27][level]
    def throat(i,j):
        a=tau*i/n+pi/12
        r=.492+.067*cos(3*a+.4)+.049*sin(5*a)
        return pt([.42+.24*sin(5*a),-.17+.22*cos(4*a),-1.55][j],a,[.964,r,r*.84][j])
    for i in range(n):
        a,b,c,d=[throat(k,j) for k,j in [(i,0),(i+1,0),(i+1,1),(i,1)]]
        e,g=throat(i,2),throat(i+1,2)
        face([a,b,c,d],[uv(844,1752),uv(864,1836),uv(975,1836),uv(951,1752)],X)
        face([d,c,g,e],[uv(1007,1941),uv(1007,2015),uv(786,2015),uv(786,1941)],-radial(i*tau/n))
        face([e,g,pt(-1.55,0,0)],[uv(782,1942),uv(882,2012),uv(947,1963)],X)
    # Brittle tongues of bark overlap the tear, on both flanks.
    if level==2:
        for i in range(2,11):
            a=i*pi/6
            base=pt(-.24,a,1.438)
            for sign in (-1,1):
                angle=a+.115*sign
                ridge0=pt(.06,a,1.546)
                tip=pt(.3+.49*sin(4*i)**2,a+.08*cos(i),1.496)
                l=pt(-.26,angle,1.455)
                r=pt(.17,angle,1.468)
                face([base,l,r,ridge0],[uv(830,27*i),uv(830,27*i+19),uv(849,27*i+19),uv(849,27*i)],radial(a))
                face([ridge0,r,tip],[uv(849,27*i),uv(849,27*i+19),uv(885,27*i+10)],radial(a))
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
        if g=='wood' and x>21.999 and y<-.001:
            p=rim(p)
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
    for p,g in zip(mesh.polygons,groups):p.use_smooth=g not in ('fracture','split','trail','fern')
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
