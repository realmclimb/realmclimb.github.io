"""Independent support-plane cuts and two successive bevel bands, Y up."""
import numpy as np
from scipy.spatial import ConvexHull,HalfspaceIntersection
from pathlib import Path
out=Path(__file__).resolve().parents[2]/'docs/weapon_refs/iron_vein'
cache=Path('/tmp/vn1');cache.mkdir(exist_ok=True)
# xmin, xmax, ymin, ymax, zmin, zmax. Keep the central stone in the fissure.
rocks={
'A':(-.63,.75,.60,1.55,-.55,.45),
'B':(.15,1.45,-.80,.95,-.50,.65),
'C':(-1.60,-.50,-.80,.70,-.40,.60),
'D':(-1.40,-.55,.55,1.,-.40,.30),
'E':(.415,1.16,.585,1.098,-.355,.25),
'F':(-.95,-.30,-.30,.28,.45,.95),
'G1':(.20,.65,-.20,.18,.361,.90),
'G2':(1,1.50,-.22,.155,.361,.90),
'G3':(-1.25,-.95,-.18,.12,.361,.90),
'H1':(-1.42,-.28,-.77,.86,-.93,-.08),
'H2':(.24,1.36,-.78,.77,-.92,-.14),
'H3':(-.67,.91,-.5,1.29,-.95,-.21),
'I':(-1.12,1.02,-.8,1.14,-.41,.39)}
sites=[(-1.05,-.57,.59,.81),(-.432,.312,.011,.599),(-.20,.20,.59,.78),(.172,.868,.82,1.30),(.879,1.069,.947,1.127)]
def unit(p):return p/np.maximum(1e-12,np.linalg.norm(p,axis=-1,keepdims=True))
def limits(box):return np.array(box,float).reshape(3,2).T
def fit(p,box):
    lo,hi=limits(box)
    return lo+(p-p.min(0))/np.ptp(p,axis=0)*(hi-lo)
def cut(box,n,seed,tilt=0,bevel=0):
    rng=np.random.default_rng(seed)
    i=np.arange(n)
    h=1-2*(i+.5)/n
    a=i*2.399963+rng.uniform(0,6.28)
    normal=unit(np.stack([np.sqrt(1-h*h)*np.cos(a),h,np.sqrt(1-h*h)*np.sin(a)],1)+rng.normal(0,.10,(n,3)))
    normal[:,1]-=tilt*normal[:,0]
    normal[:,0]-=tilt*.65*normal[:,1]
    normal[:,2]+=.14*normal[:,1]
    lo,hi=limits(box)
    normal=unit(normal/(hi-lo))
    half=.5*np.linalg.norm(normal*(hi-lo),axis=1)
    # Distances in world units. Offset the planes inwards before rolling edges.
    eq=np.c_[normal,-half+bevel]
    hull=HalfspaceIntersection(eq,np.zeros(3))
    core=hull.intersections
    if not bevel:return [fit(core,box)]
    band=[];chamfer=[]
    for p,planes in zip(core,hull.dual_facets):
        N=normal[planes]
        chamfer.extend(p+bevel*N)
        # Two flat bevel segments across each original edge, plus corner cap.
        arc=unit(N+np.roll(N,1,0))
        band.extend(p+bevel*np.vstack([N,arc,unit(N.sum(0))]))
    return [fit(np.array(band),box),fit(np.array(chamfer),box),fit(core,box)]
def select(p,count):
    if len(p)<=count:return p
    # Retain extrema before filling the largest missing facets.
    chosen=list(dict.fromkeys([*p.argmax(0),*p.argmin(0)]))
    if count==4:
        chosen=[np.argmax(p@v) for v in np.array([[1,1,1],[-1,-1,1],[-1,1,-1],[1,-1,-1]])/np.ptp(p,axis=0)]
        if len(set(chosen))<4:chosen=[0,1,2,3]
    while len(chosen)<count:
        h=ConvexHull(p[chosen]).equations
        score=(p@h[:,:3].T+h[:,3]).max(1)
        score[chosen]=-np.inf
        chosen.append(int(score.argmax()))
    return p[chosen]
def face_mesh(p):
    # Quantize before computing connectivity for consistently closed parts.
    p=np.unique(np.rint(p*10000),axis=0)/10000
    hull=ConvexHull(p)
    f=hull.simplices.copy()
    t=p[f];a,b,c=t.transpose(1,0,2)
    flip=(np.cross(b-a,c-a)*hull.equations[:,:3]).sum(1)<0
    f[flip]=f[flip,::-1]
    return p[f]
def components():
    parts={}
    slopes=[.37,-.28,-.34,.32,-.15,.22,-.21,.17,-.22,.2,-.24,-.32,.05]
    for i,(name,box) in enumerate(rocks.items()):
        n=[15,14,14,15,14,16,14,14,14,16,17,16,14][i]
        r=[.023,.024,.022,.029,.022,.027,.021,.022,.020,.033,.032,.035,.026][i]
        hi,mid,low=cut(box,n,dict(B=14,F=213,G3=130).get(name,56+i),slopes[i],r)
        parts[name]=[face_mesh(q) for q in [hi,mid,select(low,21 if i<6 else 20)]]
    return parts
def planes(t):
    a,b,c=t.transpose(1,0,2)
    n=unit(np.cross(b-a,c-a))
    return np.unique(np.round(np.c_[n,-(n*a).sum(1)],5),axis=0)
def front(t,X,Y):
    eq=planes(t)
    lo=np.full(X.shape,-10.);hi=np.full(X.shape,10.)
    for a,b,c,d in eq:
        z=-(a*X+b*Y+d)
        if c>1e-8:hi=np.minimum(hi,z/c)
        elif c< -1e-8:lo=np.maximum(lo,z/c)
        else:hi=np.where(z<0,-100.,hi)
    return np.where(hi>=lo,hi,-10.)
# Two unequal ten-point rims. A recessed corner fractures each silhouette.
def chunk(box,i,n):
    rng=np.random.default_rng(3402+i)
    a=np.arange(n)*2*np.pi/n+rng.uniform(-.094,.094,n)
    r=rng.uniform(.84,1.16,n)
    r[[2,n-2]]=[.73,.79]
    x,y=r*np.cos(a),r*np.sin(a)
    x+=y*[-.32,-.39,.34,.39,-.25][i]
    rim=np.c_[x,y,rng.uniform(.565,.925,n)]
    back=rim*[.83,.86,0]+[.02,0,.07]
    back[:,2]+=rng.uniform(-.07,.07,n)
    p=fit(np.vstack([rim,back,[.08,.12,1],[0,0,-.12]]),box)
    faces=[]
    for j in range(n):
        q=(j+1)%n
        faces.extend([(j,q,2*n),(q,j,n+j),(q,n+j,n+q),(n+q,n+j,2*n+1)])
    return p[faces]

pits=[(-.62,.56,.23,.14),(-.21,.33,.245,.21),(.12,.49,.17,.13),(.025,.74,.21,.13),(.43,.89,.215,.17)]
def heart(nx,ny):
    # A single front grid with shared edges, clipped shoulders and five excavations.
    verts=[];faces=[]
    for j in range(ny+1):
        for i in range(nx+1):
            u,v=i/nx,j/ny
            x=-.69+1.30*u;y=-.8+1.676*v-.235*v**3*abs(2*u-1)**2
            z=.34-.265*(2*u-1)**4-.146*(2*v-1)**4
            z-=sum(.109*max(0,1-((x-a)/w)**2-((y-b)/h)**2)**1.4 for a,b,w,h in pits)
            z+=.008*np.sin(x*43+y*17)
            verts.append([x,y,z])
            if i and j:
                q=len(verts)-1
                faces.extend([(q-nx-2,q-nx-1,q),(q,q-1,q-nx-2)])
    rim=[*range(nx),*[j*(nx+1)+nx for j in range(ny)],*range(len(verts)-1,ny*(nx+1),-1),*[j*(nx+1) for j in range(ny,0,-1)]]
    m=len(verts)
    verts.extend([[verts[q][0]*.84,verts[q][1]*.86,-.41] for q in rim])
    verts.append([0,.1,-.41])
    for i,q in enumerate(rim):
        j=(i+1)%len(rim)
        faces.extend([(q,m+i,m+j),(q,m+j,rim[j]),(m+j,m+i,len(verts)-1)])
    return np.array(verts)[faces]
def assemble():
    p=components()
    p['I']=[heart(31,28),heart(9,8),heart(3,2)]
    def rock(k,box,count,seed,mid,far):
        vertices=cut(box,count,seed,.25)[0]
        p[k]=[face_mesh(select(vertices,j)) for j in (len(vertices),mid,far)]
    for i,((x,X,y,Y),z) in enumerate(zip(sites,[.412,.74,.545,.557,.352])):
        h=[.245,.46,.26,.39,.238][i]
        p['N'+str(i+1)]=[chunk((x,X,y,Y,z-h,z),i,n) for n in [10,10,4 if i in (2,4) else 5]]
        rock('R'+str(i+1),(x-.025,X+.025,y-.045,Y+.045,z-h-.18,z-h*.277),16,921+i,17,7)
    # Interlocked vein crags across the four exposed channels.
    paths=[((-.68,.67,.39),(-.245,.46,.68),6),((-.115,.505,.66),(.016,.647,.525),3),
           ((.11,.709,.52),(.34,.96,.55),4),((.713,1.084,.51),(.955,1.034,.34),3)]
    for j,(a,b,n) in enumerate(paths):
        # A continuous tapered section replaces individual grains at distance.
        a,b=np.array(a),np.array(b)
        side=unit(np.cross(b-a,[0,0,1]))*.067
        ridge=face_mesh(np.array([q+side*s+[0,0,z] for q in (a,b) for s in (-1,1) for z in (-.18,.008)]))
        for i in range(n):
            t=(i+.5)/n
            x,y,z=np.array(a)*(1-t)+np.array(b)*t
            y+=.018*np.sin(2.3*i+2*j)
            r=.054+.005*np.cos(i*2+j)
            rock('P%d_%d'%(j,i),(x-r,x+r,y-r,y+r,z-.19,z+.017),11,i+24*j+5,9,4)
            if i==0:p['P%d_0'%j][2]=ridge
            rock('S%d_%d'%(j,i),(x-.068,x+.068,y-.076,y+.076,z-.31,z-.05),10,i+98*j+31,7,4)
    p['drop']=[face_mesh(cut((-.125,.125,-.082,.082,-.095,.095),23,95,.39,.006)[0])]*3
    return p
