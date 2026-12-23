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
'E':(.90,1.25,.80,1.10,-.30,.25),
'F':(-.95,-.30,-.30,.28,.45,.95),
'G1':(.20,.65,-.20,.18,.55,.90),
'G2':(1,1.50,-.22,.155,.55,.90),
'G3':(-1.25,-.95,-.18,.12,.55,.90),
'H1':(-1.42,-.28,-.77,.86,-.93,-.08),
'H2':(.24,1.36,-.78,.77,-.92,-.14),
'H3':(-.67,.91,-.5,1.29,-.95,-.21),
'I':(-1.12,1.02,-.8,1.14,-.41,.39)}
sites=[(-1.05,-.57,.59,.81),(-.37,.25,.06,.55),(-.20,.20,.59,.78),(.23,.81,.86,1.26),(.81,1.,.99,1.17)]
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
        n=[18,18,16,15,14,16,14,14,14,16,17,16,14][i]
        r=[.036,.039,.036,.029,.022,.027,.021,.022,.020,.033,.032,.035,.026][i]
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
def assemble():
    parts=components()
    # Each half-space intersection is a separate closed shell.
    def stone(name,box,count,seed,tilt,mid,far):
        p=cut(box,count,seed,tilt)[0]
        parts[name]=[face_mesh(select(p,k)) for k in (len(p),mid,far)]
    depths=[.413,.725,.533,.556,.361]
    for i,((x,X,y,Y),z) in enumerate(zip(sites,depths)):
        h=[.145,.310,.155,.175,.163][i]
        tilt=[-.35,-.49,.42,.36,-.25][i]
        stone('N'+str(i+1),(x,X,y,Y,z-h,z),[39,54,37,49,33][i],450+i,tilt,[33,48,32,43,25][i],[12,18,11,16,9][i])
        lip=[.062,.082,.061,.064,.060][i]
        stone('R'+str(i+1),(x-lip,X+lip,y-lip,Y+lip,z-h-.205,z-[.115,.14,.108,.124,.117][i]),19,91+i,tilt,18,6)
    def path(a,b,n,w):
        for j in range(n):
            t=(j+.5)/n
            x,y,z=np.array(a)*(1-t)+np.array(b)*t
            yield x,y,z,w*(.91+.14*np.sin(j*7.7))
    for j,(a,b) in enumerate([((-.645,.647,.302),(-.28,.473,.574)),((-.076,.515,.53),(.021,.634,.345)),((.131,.717,.358),(.344,.921,.431)),((.73,1.038,.389),(.87,1.07,.279))]):
        x,y,z=(np.array(a)+b)/2
        w,h,d=abs(np.array(a)-b)/2
        stone('T'+str(j),(x-w-.028,x+w+.028,y-h-.047,y+h+.047,z-d-.205,z+d-.041),15,723+j,[-.47,.29,.61,.12][j],10,6)
        for i,(x,y,z,w) in enumerate(path(a,b,6,.043)):
            x+=.02*np.sin(i*1.5+j);y+=.018*np.cos(i*3+j)
            r=w/2
            stone('P%d_%d'%(j,i),(x-r,x+r,y-r,y+r,z-.037,z+.008),9,720+i+j*15,0,5,4)
        for i,(x,y,z,w) in enumerate(path(a,b,4,.12)):
            r=.5*w
            stone('S%d_%d'%(j,i),(x-r,x+r,y-r,y+r,z-.11,z-.009),11,244+j*6+i,.25,5,4)
    # Fit the oxide beds around the pieces rather than across their faces.
    # Each transform is affine, preserving convexity.
    for name,lods in parts.items():
        for t in lods:
            x,y,z=t.transpose(2,0,1)
            if name=='R2':z-=.46*(y-.21)+.028
            if name=='R4':z-=.27*(x-.337)+.027
            if name.startswith('T'):
                z[:]=[.43,.40,.36,.287][int(name[1])]+(z-z.max())*.72
                if name=='T0':z+=.70*(x+.455)
                if name=='T1':z-=1.1*(y-.56)
                if name=='T3':z-=.44*(x-.79)
            if name[0] in 'PS':
                if name[1]=='0':z-=.035
                if name[1]=='1':z-=.044
                if name[1]=='2':z-=.021
                if name[1]=='3':z-=.076
            if name=='T3':z-=.026
            if name=='N4':z+=.011-(.080 if len(t)<35 else .055)*(.556-z)/.175
            if name.startswith('N'):
                lo,hi=sites[int(name[1])-1][:2]
                x+=[-.33,-.51,.4,.36,-.18][int(name[1])-1]*(y-y.mean())
                x[:]=lo+(x-x.min())/np.ptp(x)*(hi-lo)
            t[:]=np.round(t,4)
    parts['drop']=[face_mesh(cut((-.125,.125,-.082,.082,-.095,.095),23,95,.39,.006)[0])]*3
    return parts
if __name__=='__main__':
    p=assemble()
    print(np.sum([list(map(len,t)) for k,t in p.items() if k not in rocks and k!='drop'],axis=0))
