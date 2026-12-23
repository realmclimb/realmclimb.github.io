from pathlib import Path
import numpy as np,json
from profile_test import raster
from form import rocks,limits,sites,planes
out=Path(__file__).resolve().parents[2]/'docs/weapon_refs/iron_vein'
def load(name):
    doc=json.loads((out/(name+'.json')).read_text())
    data=(out/(name+'.bin')).read_bytes()
    def buf(i,dt,n):
        b=doc['bufferViews'][i]
        return np.frombuffer(data,dt,b['byteLength']//np.dtype(dt).itemsize,b['byteOffset']).reshape(-1,n)
    tri=(buf(0,'<i2',4)[:,:3]*doc['nodes'][0]['scale'])[buf(3,'<u2',3)]
    parts={k:tri[i:i+n] for k,(i,n) in doc['meshes'][0]['extras']['parts'].items()}
    assert sum(map(len,parts.values()))==len(tri)
    for k,t in parts.items():check(t)
    return parts
def check(tri):
    e=np.vstack([tri[:,[i,(i+1)%3]] for i in range(3)])
    directed,count=np.unique(e.reshape(-1,6),axis=0,return_counts=True)
    assert count.max()==1 and np.array_equal(directed,np.unique(e[:,::-1].reshape(-1,6),axis=0))
    a,b,c=tri.transpose(1,0,2)
    assert (np.linalg.norm(np.cross(b-a,c-a),axis=1)>1.e-10).all()
from scipy.optimize import linprog
def graph(p):
 limits={k:(t.min((0,1)),t.max((0,1))) for k,t in p.items()}
 eq={k:planes(t) for k,t in p.items()}
 adj={k:set() for k in p}
 for i,(k,(lo,hi)) in enumerate(limits.items()):
    for j,(l,(a,b)) in enumerate(limits.items()):
        if i<=j or (lo>b).any() or (hi<a).any():continue
        e=np.vstack([eq[k],eq[l]])
        if linprog([0]*3,A_ub=e[:,:3],b_ub=-e[:,3],bounds=(None,None)).success:
            adj[k].add(l);adj[l].add(k)
 return adj
def connected(p):
    a=graph(p)
    s={'A'}
    for _ in range(len(a)):s|=set.union(*(a[k] for k in s))
    assert s==set(p),set(p)-s

def audit(p):
    report={}
    for i,neighbor in enumerate('DBAAE'):
        label='N'+str(i+1)
        t=p[label]
        x,y=t.min((0,1))[:2]
        X,Y=t.max((0,1))[:2]
        assert np.allclose([x,X,y,Y],sites[i])
        extent=np.ceil([(X-x)*1000,(Y-y)*1000]).astype(int)+1
        z=raster(t,x,y,.001,extent)
        visible=z>-1
        for k,T in p.items():
            if k==label:continue
            a=T.min((0,1));b=T.max((0,1))
            if a[0]>=X or a[1]>=Y or b[0]<=x or b[1]<=y:continue
            hide=(raster(T,x,y,.001,extent)>z)&visible
            assert not hide.any(),(label,k,hide.sum())
        delta=t[:,:,2].max()-p[neighbor][:,:,2].max()
        assert .06<=delta<=.12
        report[label]=dict(samples=int(visible.sum()),hidden=0,relativeTo=neighbor,advance_mm=round(delta*1000))
    return report

metrics={}
for suffix,budget,cap in [('',7000,2500),('m',2200,800),('f',500,200)]:
    body=load('VN1'+suffix)
    ore=load('VN1o'+suffix)
    connected(body)
    connected({**body,**ore})
    a,b=[sum(map(len,s.values())) for s in (body,ore)]
    assert a<=budget and b<=cap
    metrics['VN1'+suffix]=dict(body=a,ore=b,front=audit({**body,**ore}))
    print(suffix,a,b,flush=True)
metrics['VN1p']=sum(map(len,load('VN1p').values()))
metrics['jpgBytes']=sum(f.stat().st_size for f in out.glob('VN1_*.jpg'))
assert metrics['jpgBytes']<=1200000
(out/'metrics.json').write_text(json.dumps(metrics,indent=2)+'\n')
# The upper rear block also covers the otherwise exposed central core.
boxes={k:limits(v).reshape(-1).tolist() for k,v in rocks.items() if k!='I'}
boxes['H3'][1]=-.8
boxes['H3'][5]=.39
for suffix in ('','m','f'):
    p=load('VN1'+suffix)
    xyz=np.vstack(list(p.values())).reshape(-1,3)
    covered=np.zeros(len(xyz),bool)
    for row in boxes.values():
        lo,hi=np.array(row).reshape(2,3)
        covered|=((xyz>=lo-.00005)&(xyz<=hi+.00005)).all(1)
    assert covered.all(),xyz[~covered][:3]
collision=dict(unit='m',format=['minX','minY','minZ','maxX','maxY','maxZ'],
               labels=list(boxes),VN1=list(boxes.values()))
(out/'collision.json').write_text(json.dumps(collision,indent=2)+'\n')
