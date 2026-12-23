"""LOG1 positive X fracture. Distances measured from the end of the walk."""
from crown import *
from surfaces import read,split,gradients
import ctypes as C,subprocess
subprocess.run(['cc','-O3','-fPIC','-shared',str(Path(__file__).with_name('project.c')),'-o',str(tmp/'project.so')],check=True)
draw=C.CDLL(str(tmp/'project.so')).project
ptr=lambda a:C.c_void_p(a.ctypes.data)
dx=.05
origin5=np.array([-2.65,-1.85,-1.85])
# angle from +Y, heel radius, heel x, tip x, width, thickness, sweep, radial drift
rays=[]
for i,(deg,L) in enumerate(zip([4,39,71,109,146,179,208,245,282,325],
                              [1.13,1.43,1.78,2.37,2.72,3.17,2.89,2.50,1.98,1.51])):
    rays.append((np.deg2rad(deg),1.27+.059*np.sin(i*3.8),-.12,L,.69+.095*np.cos(i*4),
                 .313+.034*np.sin(i*7),.215*np.cos(i*2.4),-.12+.16*np.sin(i*2.1)))
for i,(deg,L) in enumerate([(16,.92),(96,1.27),(155,1.82),(222,1.56),(294,1.13)]):
    rays.append((np.deg2rad(deg),.86,-.68,L,.56+.07*np.cos(i),.31,.13*np.cos(i*3),-.35-.14*np.sin(i*2)))
for i in (2,5,8):
    a,r,x,L,w,h,u,v=rays[i]
    rays.append((a,r+v*.45,L*.38,L-.29,.22,.186,.43+u*.4,v*.39))

def axes(i,x,y,z):
    a,r,start,L,w,h,u,v=rays[i]
    t=np.clip((x-start)/(L-start),0,1)
    phi=a+.041*np.sin(4*t+i)+.035*t
    dy=y*np.cos(phi)+z*np.sin(phi)-r-v*t-.043*np.sin(5*t+i)
    dz=z*np.cos(phi)-y*np.sin(phi)-u*t
    W=.041+(.5*w-.041)*(1-t**1.52)
    H=.036+(.5*h-.036)*(1-t**1.29)
    return t,dy,dz,W,H

def field5():
    x,y,z=[v*dx+b for v,b in zip(np.ogrid[:122,:75,:75],origin5)]
    a=np.arctan2(z,y)
    R=np.hypot(y,z)
    end=.15+.14*np.sin(5*a+.7)+.075*np.cos(11*a)
    solid=np.maximum.reduce(np.broadcast_arrays(R-1.41,x-end,-2.5-x))
    void=R-.86-.093*np.cos(5*a+1.7*x)-.066*np.sin(8*a-x)-.102*x
    void=-blend(-void,x+1.91+.09*np.cos(a*3),.34)
    D=-blend(-solid,void,.16)
    for i,(_,_,start,L,*_) in enumerate(rays):
        t,h,w,Hw,H=axes(i,x,y,z)
        d=((abs(w/Hw)**3+abs(h/H)**3)**(1/3)-1)*H
        d=np.maximum(d,np.maximum(start-x,x-L+.37*w))
        D=blend(D,d,.18 if i<15 else .072)
    # Narrow, interrupted channels cut across the combined surface only.
    furrows=np.zeros_like(D)
    for i in range(15):
        t,h,w,W,H=axes(i,x,y,z)
        for k in (-1,0,1):
            offset=(.53*k+.094*np.sin(4*t+i+k))*W
            length=np.clip((.72+.21*np.cos(i+3*k)-t)*9,0,1)*np.clip((t-.06)*8,0,1)
            cut=(.035+.015*np.cos(i*2+k))*length*np.exp(-((w-offset)/.041)**2)
            furrows=np.maximum(furrows,cut*(abs(h)<H+.07))
    return D+furrows
D=field5()
P,F=mcubes.marching_cubes(D,0)
P=P*dx+origin5
# Weld level-set samples that meet exactly on a lattice corner.
_,ids,reverse=np.unique(np.rint(P*10000),axis=0,return_index=True,return_inverse=True)
P=P[ids];F=reverse[F]
F=F[(np.diff(np.sort(F,axis=1),axis=1)>0).all(1)]
def sample5(A,p):return map_coordinates(A,((p-origin5)/dx).T,order=1,mode='nearest')
H=normalize(np.stack([sample5(a,P) for a in np.gradient(D,dx)],1))
if np.mean((np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]])*H[F[:,0]]).sum(1))<0:F=F[:,::-1].copy()
ao=np.zeros(len(P))
for r in (.10,.24,.47,.93):
    ao+=np.clip(1-sample5(gaussian_filter(D,.22*r/dx),P+H*r)/r,0,1)*.25
print('high',len(F),flush=True)
tree=cKDTree(P)
def wood(xyz,occlusion):
    x,y,z=xyz.T
    best=np.full(len(x),np.inf)
    q=np.arctan2(z,y)*86
    u=x*131
    for i,(_,_,start,L,*_) in enumerate(rays):
        t,h,w,W,B=axes(i,x,y,z)
        d=np.hypot(h,w*.62)+np.maximum(x-L,0)+np.maximum(start-x,0)
        mask=d<best
        best[mask]=d[mask]
        q[mask]=(w*146+81*i+41*h)[mask]
        u[mask]+=91*i
    shade=1-.47*occlusion
    recess=np.clip((.46-x)/1.15,0,1)*np.clip((1.42-np.hypot(y,z))*3.5,0,1)
    return read(split,u,q,True)*shade[:,None]*(1-recess[:,None]*np.array([.61,.73,.80]))
def bake(level,count):
    # Preserve the open spaces between neighbouring spurs through reduction.
    scale=np.random.default_rng([54,8,0][level]).uniform(.65,1.4,3) if level<2 else np.ones(3)
    p,f=fs.simplify(P*scale,F.copy(),target_count=count,agg=[11,9,6][level])
    p/=scale
    # Clip the hidden rear cap and body inside the existing unbroken bark.
    f=f[p[f,0].max(1)>-2.46]
    outer=np.hypot(p[f,1],p[f,2]).min(1)>1.23
    f=f[~(outer & (p[f,0].max(1)<-.71))]
    q=np.rint((p[f]+[22,-1.55,0])*32767/27.1)
    f=f[np.any(np.cross(q[:,1]-q[:,0],q[:,2]-q[:,0])!=0,axis=1)]
    print(level,len(f),flush=True)
    atlas=xatlas.Atlas()
    atlas.add_mesh(p.astype('f'),f.astype('i'))
    opt=xatlas.PackOptions();opt.resolution=1024;opt.padding=[14,10,6][level]
    atlas.generate(pack_options=opt)
    vm,ix,st=atlas[0]
    a=np.ascontiguousarray(p[vm[ix]])
    uv=np.ascontiguousarray(st[ix],dtype=float)
    np.savez(tmp/f'fracture{level}.npz',p=a+[22,-1.55,0],uv=uv)

    ab=a[:,1]-a[:,0];ac=a[:,2]-a[:,0]
    norm=np.zeros_like(p)
    for j in range(3):np.add.at(norm,vm[ix[:,j]],np.cross(ab,ac))
    norm=normalize(norm)
    u=uv[:,1]-uv[:,0];v=uv[:,2]-uv[:,0]
    sign=np.sign(u[:,0]*v[:,1]-v[:,0]*u[:,1])
    tan=normalize(ab*v[:,1:]-ac*u[:,1:])*sign[:,None]
    ids=np.full((1024,1024),-1,np.int32);weights=np.zeros((1024,1024,3))
    draw(ptr(uv),len(f),ptr(ids),ptr(weights))
    valid=ids>=0
    I=ids[valid];b=weights[valid,:,None]
    xyz=(b*a[I]).sum(1)
    N=normalize((b*norm[vm[ix[I]]]).sum(1))
    T=normalize(tan[I]-N*(N*tan[I]).sum(1,keepdims=True));B=np.cross(N,T)*sign[I,None]
    dist,k=tree.query(xyz,4,workers=4)
    weight=1/(.00025+dist**2);weight/=weight.sum(1,keepdims=True)
    nh=normalize((weight[:,:,None]*H[k]).sum(1))
    local=np.stack([(nh*t).sum(1) for t in (T,B,N)],1)
    local[:,2]=np.maximum(local[:,2],.2)
    col=wood(xyz,(weight*ao[k]).sum(1))
    dilate=distance_transform_edt(~valid,return_indices=True,return_distances=False)
    rgb=np.zeros((1024,1024,3),np.uint8)
    rgb[valid]=np.clip(col,0,255)
    rgb=rgb[tuple(dilate)]
    local[:,:2]+=gradients(rgb)[valid]*.70
    normals=np.zeros_like(rgb)
    normals[valid]=127.5+127*normalize(local)
    for key,dst in [('albedo',rgb),('normal',normals[tuple(dilate)])]:
        Image.fromarray(dst).save(tmp/f'fracture{key}{level}.png')

import sys
for l in map(int,sys.argv[1:] or [0,1,2]):bake(l,[232,564,4700][l])
