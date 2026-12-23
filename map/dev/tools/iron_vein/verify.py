from pathlib import Path
import numpy as np,json
from scipy.ndimage import binary_fill_holes
from itertools import permutations
out=Path(__file__).resolve().parents[2]/'docs/weapon_refs/iron_vein'
def load(name):
    doc=json.loads((out/(name+'.json')).read_text())
    data=(out/(name+'.bin')).read_bytes()
    def buf(i,dt,n):
        b=doc['bufferViews'][i]
        return np.frombuffer(data,dt,b['byteLength']//np.dtype(dt).itemsize,b['byteOffset']).reshape(-1,n)
    tri=(buf(0,'<i2',4)[:,:3]*doc['nodes'][0]['scale'])[buf(3,'<u2',3)]
    e=np.vstack([tri[:,[i,(i+1)%3]] for i in range(3)])
    directed,count=np.unique(e.reshape(-1,6),axis=0,return_counts=True)
    assert count.max()==1 and np.array_equal(directed,np.unique(e[:,::-1].reshape(-1,6),axis=0))
    a,b,c=tri.transpose(1,0,2)
    assert (np.linalg.norm(np.cross(b-a,c-a),axis=1)>1.e-10).all()
    return tri
# Triangle vs cell separating-axis test. Only intersected cells plus solid
# interiors are covered. Each boundary cell has diagonal under 8 cm.
lo=np.array([-1.60,-.80,-.95]);hi=np.array([1.6,1.55,.95])
size=np.ceil((hi-lo)/.045).astype(int)
step=(hi-lo)/size
def voxels(tri):
    M=np.zeros(size,bool)
    for t in (tri-lo)/step:
        a=np.maximum(0,np.floor(t.min(0)-1.e-8).astype(int))
        b=np.minimum(size,np.ceil(t.max(0)+1.e-8).astype(int))
        e=t-np.roll(t,1,0)
        axes=np.vstack([np.cross(e[0],e[1]),np.cross(e[:,None],np.eye(3)).reshape(-1,3)])
        span=t@axes.T
        radius=.5*abs(axes).sum(1)+1.e-8
        pos=np.indices(b-a).reshape(3,-1).T+a
        q=(pos+.5)@axes.T
        ok=((q>=span.min(0)-radius)&(q<=span.max(0)+radius)).all(1)
        M[tuple(pos[ok].T)]=True
    return binary_fill_holes(M)
def boxes(M):
    # Run-length encode then fuse matching spans across the other two axes.
    def grow(order):
        m=M.transpose(order)
        merged=[];prev={}
        for i,slab in enumerate(m):
            rows=[];prior={}
            for j,row in enumerate(slab):
                edges=np.flatnonzero(np.diff(np.r_[False,row,False])).reshape(-1,2)
                state={}
                for k,l in edges:
                    if (k,l) in prior:
                        box=prior[k,l];box[4]+=1
                    else:
                        box=[i,j,k,i+1,j+1,l];rows.append(box)
                    state[k,l]=box
                prior=state
            cur={}
            for b in rows:
                key=(*b[1:3],*b[4:])
                if key in prev:b=prev[key];b[3]+=1
                else:merged.append(b)
                cur[key]=b
            prev=cur
        return np.array(merged).reshape(-1,2,3)[:,:,np.argsort(order)]
    chosen=min((grow(p) for p in permutations(range(3))),key=len)
    check=np.zeros_like(M)
    for a,b in chosen:check[tuple(slice(u,v) for u,v in zip(a,b))]=1
    assert np.array_equal(check,M)
    return np.round(lo+step*chosen,5).reshape(-1,6).tolist()
def ray(t,x,y):
    a,b,c=t.transpose(1,0,2)
    u=b-a;v=c-a;det=u[:,0]*v[:,1]-v[:,0]*u[:,1]
    det[abs(det)<1e-10]=np.nan
    s=((x-a[:,0])*v[:,1]-(y-a[:,1])*v[:,0])/det
    q=((y-a[:,1])*u[:,0]-(x-a[:,0])*u[:,1])/det
    return (a[:,2]+u[:,2]*s+v[:,2]*q)[(s>=0)&(q>=0)&(s+q<=1)].max(initial=-9)
if __name__=='__main__':
    info={}
    for name,limit in zip(['VN1','VN1m','VN1f','VN1o','VN1om','VN1of','VN1p'],[7000,2200,500,2500,800,200,600]):
        t=load(name);assert len(t)<=limit
        info[name]=dict(triangles=len(t),min=t.min((0,1)).round(4).tolist(),max=t.max((0,1)).round(4).tolist())
        print(name,len(t),flush=True)
    t,u=load('VN1'),load('VN1o')
    from form import cache,sites,datum
    from profile_test import outline
    for suffix in ('','m','f'):
        a=np.load(cache/('scale'+suffix+'.npz'))
        rock,ore=load('VN1'+suffix),load('VN1o'+suffix)
        rays=[]
        for U,V in sites:
            x,y,z=np.array([(U-330)*3.2/630,(345-V)*1.55/329,datum(V)])*a['s']+a['offset']
            depth=z-ray(rock,x,y);rise=ray(ore,x,y)-z
            assert .15<=depth<=.25 and .06<=rise<=.12
            rays.append(np.round([x,y,z,depth,rise],5).tolist())
        info['VN1'+suffix]['samplesXYZDepthRise']=rays
        widths=outline(rock,ore)
        assert max(widths.values())==0
        info['VN1'+suffix]['profileDelta']=widths
        print(suffix,'profile OK',flush=True)
    info['texturesBytes']=sum(p.stat().st_size for p in out.glob('VN1_*.jpg'))
    assert info['texturesBytes']<=1200000
    body=voxels(t);add=voxels(u)&~body
    solid=boxes(body);iron=boxes(add)
    print(len(solid),len(iron),np.linalg.norm(step))
    assert np.linalg.norm(step)+.00002<.08
    doc=dict(unit='m',format=['minX','minY','minZ','maxX','maxY','maxZ'],cell=step.tolist(),VN1=solid,VN1o=iron)
    (out/'collision.json').write_text(json.dumps(doc,separators=(',',':')))
    (out/'metrics.json').write_text(json.dumps(info,indent=2))
