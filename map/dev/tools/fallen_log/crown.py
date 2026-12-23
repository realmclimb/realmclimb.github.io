"""Metaball-style signed-distance crown. Distances in metres."""
from pathlib import Path
import numpy as np, mcubes, fast_simplification as fs, xatlas, os
from scipy.interpolate import CubicSpline,PchipInterpolator
from scipy.ndimage import gaussian_filter,map_coordinates,distance_transform_edt
from scipy.spatial import cKDTree
from PIL import Image
from math import pi
tmp=Path(os.environ.get('LOGCACHE','/tmp/log-crown'))
tmp.mkdir(exist_ok=True)
step=.06
origin=np.array([-3.48,-5.52,-5.52])
S=(152,185,185)
def normalize(x):return x/np.maximum(1e-8,np.linalg.norm(x,axis=-1,keepdims=True))
def blend(a,b,k):return np.minimum(a,b)-.25*k*np.maximum(1-abs(a-b)/k,0)**2
def curve(nodes,width):
    p=np.array(nodes)
    t=np.r_[0,np.linalg.norm(np.diff(p,axis=0),axis=1).cumsum()]
    s=np.linspace(0,t[-1],97)
    return CubicSpline(t,p,bc_type='natural')(s),PchipInterpolator(t,width)(s)
def skeleton():
    # azimuth from top, crown radius, reach, crossing, curl, girth
    spec=[(-.08,4.93,4.4,-.17,.04,.79),(.43,4.51,4.96,.22,.02,.91),
          (.86,4.13,3.81,-.21,-.17,.58),(1.36,4.70,4.72,-.23,.18,.95),
          (1.76,4.17,4.94,.23,.06,.79),(2.36,4.91,4.18,-.24,.18,.86),
          (2.85,4.49,4.93,.31,-.31,.72),(3.33,4.9,4.66,-.21,-.12,.87),
          (3.89,4.28,4.93,.28,-.10,.65),(4.44,4.69,4.52,-.15,-.13,.83),
          (4.87,4.57,4.88,.13,-.05,.66),(5.32,4.57,4.96,-.28,.08,.8),
          (5.81,4.02,3.44,.13,.26,.64)]
    for i,(a,L,Q,b,c,w) in enumerate(spec):
        def at(x,r,offset):return np.array([x,r*np.cos(a+offset),r*np.sin(a+offset)])
        top=np.cos(a)>.57
        sign=1 if i%2 else -1
        nodes=[at(.09 if top else -1.94+.58*np.cos(5*i),1.26,b*.4),at(.65 if top else -.26,2.01,-b*.3),
               at(1.17,2.84+.23*np.sin(i*4),b*.57),at(1.88+.3*np.sin(i*3.5),3.21,b),
               at(Q*.68,L-.55,b*.23),at(Q*.86,L-.05,c*.59),at(Q,L+(.07 if i in (0,5,7) else -.39),c)]
        p,r=curve(nodes,w*np.array([ .52,1.15,1.01,.72,.46,.237,.044]))
        yield p,r
        # Secondary tips peel off before the last turn.
        yield curve([p[53],p[64]+at(.01,.22,-.04),at(Q*.79,L-.54,b*.3+c*.48+.11*sign),at(Q*.91,L-.24,c*.83+.151*sign)],
                    w*np.array([.41,.29,.155,.04]))
    for a,b in [(2.07,.13),(3.58,-.10),(5.64,.08),(.94,.14)]:
        yield curve([at(1.03,2.38,.2),at(1.84,2.65,-.09),at(2.91,2.73,b),at(3.93,3.47,b*.6),at(4.62,3.83,b*.84)],[.59,.51,.38,.19,.041])
    # Two buttresses traverse the hollow before separating on its lip.
    yield curve([(.34,2.04,1.33),(1.38,2.26,1.03),(2.63,1.84,.94),(3.12,.41,1.18),(3.98,-.58,.51),(4.36,-1.43,.14),(4.98,-2.46,.55)],[.82,.72,.65,.55,.41,.23,.05])
    yield curve([(3.75,-.29,.72),(4.13,-.63,.47),(4.28,-1.27,-.26),(4.8,-1.73,-.57)],[.29,.23,.16,.035])
    yield curve([(.63,1.62,1.69),(1.87,1.82,2.44),(2.77,.92,2.66),(2.89,-.48,2.62),(3.75,-1.6,3.01),(4.67,-2,3.25)],[.79,.76,.69,.58,.37,.052])
    yield curve([(2.74,.31,2.75),(3.03,-.41,3.15),(3.43,-.9,3.93),(3.65,-1.44,4.11)],[.42,.33,.21,.047])
def field():
    q,h,z=np.ogrid[:S[0],:S[1],:S[2]]
    q=q*step+origin[0];h=h*step+origin[1];z=z*step+origin[2]
    R=np.hypot(h,z);a=np.arctan2(z,h)
    base=R-1.49-1.41*np.exp(-((q-1)/1.54)**2)-.12*np.sin(5*a+q*1.4)
    d=-blend(-base,-(q-1.82-.39*np.sin(a*3)-.24*np.sin(a*7)),.62)
    d=np.maximum(d,-2.34-q)
    hole=R-1.10-.14*q-.15*np.sin(7*a+1.2*q)-.084*np.sin(13*a-.87*q)
    hole=-blend(-hole,q+1.61+.16*np.cos(6*a),.59)
    for i,(p,r) in enumerate(skeleton()):
        if i==30:d=-blend(-d,hole,.27)
        lo=np.maximum(0,np.floor((p.min(0)-r.max()-.58-origin)/step).astype(int))
        hi=np.minimum(S,np.ceil((p.max(0)+r.max()+.58-origin)/step).astype(int))
        sl=tuple(slice(x,y) for x,y in zip(lo,hi))
        coords=np.moveaxis(np.indices(hi-lo),0,-1)*step+origin+step*lo
        dist,k=cKDTree(p).query(coords,workers=3)
        dir=normalize(np.gradient(p,axis=0));u=normalize(np.cross(dir,[0,0,1] if abs(dir[:,2]).max()<.97 else [0,1,0]))
        v=np.cross(dir,u);rel=coords-p[k]
        phi=np.arctan2((rel*v[k]).sum(-1),(rel*u[k]).sum(-1))
        g=phi+1.34*k/96+.17*np.sin(k*.12+i)
        ridge=(.055*np.cos(7*g)+.03*np.sin(4*g)+.015*np.sin(13*g))*np.clip(r[k]/.44,0,1)
        d[sl]=blend(d[sl],dist-r[k]-ridge,.44 if not i%2 else .21)
    lane=np.maximum.reduce(np.broadcast_arrays(q-.23,abs(z)-1.55,1.72-h))
    d=-blend(-d,lane,.23)
    return gaussian_filter(d,.83)
def sample(a,p):return map_coordinates(a,((p-origin)/step).T,order=1,mode='nearest')
def high():
    D=field()
    p,f=mcubes.marching_cubes(D,0)
    p=p*step+origin
    g=np.gradient(D,step)
    n=normalize(np.stack([sample(a,p) for a in g],1))
    ao=np.zeros(len(p))
    for r in (.14,.37,.84,1.51):
        ao+=np.clip(1-sample(gaussian_filter(D,r*.28/step),p+n*r)/r,0,1)*.25
    q,h,z=p.T
    mood=np.arctan2(z,h)
    grain=7*mood+q
    # grooves and fibre lines use the transported local curve frames
    best=np.full(len(p),10.)
    for i,(path,r) in enumerate(skeleton()):
        dist,k=cKDTree(path).query(p,workers=3)
        active=(dist-r[k]<best)&(dist-r[k]<.31)
        best[active]=(dist-r[k])[active]
        t=normalize(np.gradient(path,axis=0));u=normalize(np.cross(t,[0,0,1] if abs(t[:,2]).max()<.97 else [0,1,0]))
        v=np.cross(t,u)
        rel=p-path[k]
        phi=np.arctan2((rel*v[k]).sum(-1),(rel*u[k]).sum(-1))
        grain[active]=(7*(phi+1.34*k/96+.17*np.sin(k*.12+i)))[active]
    shade=1-.93*ao-.2*np.clip(2.1-np.hypot(h,z),0,1)
    shade*=1-.58*np.clip((2.12-np.hypot(h,z))*.99,0,1)*np.clip(2.8-q,0,1)
    value=(106+15*np.cos(grain)+8*np.sin(grain*2)+9*np.sin(mood*4+q*1.7))*shade
    p=p*[-1,1,1]+[-22,-1.9,0];n*=np.array([-1,1,1])
    if np.mean((np.cross(p[f[:,1]]-p[f[:,0]],p[f[:,2]]-p[f[:,0]])*n[f[:,0]]).sum(1))<0:f=f[:,::-1]
    print('high',len(f),p.min(0),p.max(0),flush=True)
    np.savez(tmp/'high.npz',p=p,f=f,n=n,value=value,grain=grain)
if __name__=='__main__':high()
