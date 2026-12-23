import numpy as np,sys,time
from shape import *
from skimage.measure import marching_cubes
import fast_simplification as fs,xatlas,trimesh
build();h=.015
def surf(part,lo,hi):
    n=[int(np.ceil((b-a)/h))+1 for a,b in zip(lo,hi)];o=np.zeros(n,np.float32);L.grid(f(*lo),h,*n,part,1,o)
    v,t,_,_=marching_cubes(o,0,spacing=(h,)*3);v=(v+np.array(lo)).astype(np.float32);t=t[:,::-1].astype(np.int32)
    m=trimesh.Trimesh(v,t,process=False)
    if m.volume<0:t=t[:,::-1].copy();m=trimesh.Trimesh(v,t,process=False)
    c=m.split(only_watertight=False);c=[x for x in c if len(x.faces)>400];m=trimesh.util.concatenate(c);return np.asarray(m.vertices,np.float32),np.asarray(m.faces,np.int32)
def clean(v,t,part):   # 埋在岩石裡看不到的面拿掉
    if part==0:
        c=v[t].mean(1);return v,t
    c=v[t].mean(1).astype(np.float32);d=np.zeros((len(c),1,1),np.float32);one=np.zeros((1,1,1),np.float32)
    k=np.ones(len(c),bool)
    for i,p in enumerate(c):
        L.grid(f(*p),.01,1,1,1,0,1,one);k[i]=one[0,0,0]>-.03
    return v,t[k]
def comp(v,t):
    u,i=np.unique(t,return_inverse=True);return v[u],i.reshape(-1,3).astype(np.int32)
R={}
for part,name,targets in((0,'rock',(15000,3600,640)),(1,'ore',(7500,2700,1050))):
    t0=time.time();v,t=surf(part,(-2.05,-1.15,-1.6),(2.05,1.95,1.35));v,t=comp(*clean(v,t,part));print(name,len(t),round(time.time()-t0,1),flush=True)
    for lv,n in enumerate(targets):
        a,b=fs.simplify(v,t,target_count=n,agg=4);a=a.astype(np.float32);b=b.astype(np.int32)
        m=trimesh.Trimesh(a,b,process=True);a,b=np.asarray(m.vertices,np.float32),np.asarray(m.faces,np.uint32);nn=np.asarray(m.vertex_normals,np.float32)
        at=xatlas.Atlas();w=1-.62*np.clip((-.12-a[:,1])/.12,0,1);q=a.copy();q[:,0]*=w;q[:,2]=(q[:,2]+.1)*w-.1;q[:,1]=np.where(a[:,1]<-.12,-.12+(a[:,1]+.12)*.4,a[:,1]);at.add_mesh(q.astype(np.float32),b,nn);co=xatlas.ChartOptions();co.max_cost=2.5;po=xatlas.PackOptions();po.resolution=(2048 if part==0 else 1024)>>lv;po.padding=(4,3,2)[lv];po.bruteForce=False;at.generate(co,po)
        vm,ix,uv=at[0];R[f'{name}{lv}']=(a[vm],nn[vm],uv.astype(np.float32),ix.astype(np.int32));print(name,lv,len(ix),len(vm),at.width,at.height,round(at.utilization,2),round(time.time()-t0,1),flush=True)
np.savez('mesh.npz',**{f'{k}_{i}':x for k,q in R.items() for i,x in enumerate(q)})
