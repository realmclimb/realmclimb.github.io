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
from scipy.spatial import ConvexHull
from scipy.optimize import linprog
def overlap(a,b):
    e=np.vstack([ConvexHull(t.reshape(-1,3)).equations for t in (a,b)])
    return -linprog([0,0,0,-2],A_ub=np.c_[e[:,:3],np.ones(len(e))],b_ub=-e[:,3],bounds=(None,None)).fun

def cross_edges(a,b):
    # Check actual triangle crossings even for the non-convex cavity and ore.
    lo=b.min(1);hi=b.max(1)
    for x in np.array_split(a,max(1,len(a)//50)):
        i,j=np.where(((x.min(1)[:,None]<=hi)&(x.max(1)[:,None]>=lo)).all(2))
        if not len(i):continue
        v,f,g=b[j].transpose(1,0,2)
        e=f-v;h=g-v
        for k in range(3):
            u=x[i,k];d=x[i,(k+1)%3]-u
            t=u-v
            p=np.cross(d,h);q=np.cross(t,e)
            dot=lambda x,y:(x*y).sum(1)
            det=dot(e,p)
            r,s,z=np.array([dot(t,p),dot(d,q),dot(h,q)])*np.sign(det)
            if ((abs(det)>1e-12)&(r>=0)&(s>=0)&(r+s<=abs(det))&(z>=0)&(z<=abs(det))).any():return True
    return False

def connected(p):
    found={'A'}
    while True:
        prev=len(found)
        for k in p.keys()-found:
            a=p[k]
            for j in found:
                b=p[j]
                if (a.min((0,1))>b.max((0,1))).any() or (b.min((0,1))>a.max((0,1))).any():continue
                if cross_edges(a,b) or cross_edges(b,a):
                    found.add(k);break
        if prev==len(found):break
    assert found==set(p),set(p)-found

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
        base=-raster(t*[1,1,-1],x,y,.001,extent)
        fill=np.zeros_like(z)
        hide=np.zeros_like(visible)
        for k,T in p.items():
            if k==label:continue
            a=T.min((0,1));b=T.max((0,1))
            if a[0]>=X or a[1]>=Y or b[0]<=x or b[1]<=y:continue
            front=raster(T,x,y,.001,extent)
            hide|=(front>z)&visible
            if k in rocks or k.startswith(('S','R')):
                back=-raster(T*[1,1,-1],x,y,.001,extent)
                fill=np.maximum(fill,np.minimum(front,z)-np.maximum(back,base))
        buried=fill.sum()/(z-base)[visible].sum()
        print(label,round(buried,3),round(hide.sum()/visible.sum(),3))
        assert buried>=1/3
        delta=t[:,:,2].max()-p[neighbor][:,:,2].max()
        assert .06<=delta<=.12
        report[label]=dict(samples=int(visible.sum()),hidden=int(hide.sum()),buriedLowerBound=round(float(buried),4),relativeTo=neighbor,advance_mm=round(delta*1000))
    return report

metrics={}
for suffix,budget,cap in [('',7000,2500),('m',2200,800),('f',500,200)]:
    body=load('VN1'+suffix)
    ore=load('VN1o'+suffix)
    shoulder=[round(overlap(body['E'],body[k]),4) for k in 'AB']
    assert min(shoulder)>=.08
    connected(body)
    connected({**body,**ore})
    a,b=[sum(map(len,s.values())) for s in (body,ore)]
    assert a<=budget and b<=cap
    metrics['VN1'+suffix]=dict(shoulder=shoulder,body=a,ore=b,front=audit({**body,**ore}))
    print(suffix,a,b,flush=True)
metrics['VN1p']=sum(map(len,load('VN1p').values()))
metrics['jpgBytes']=sum(f.stat().st_size for f in out.glob('VN1_*.jpg'))
assert metrics['jpgBytes']<=1200000
(out/'metrics.json').write_text(json.dumps(metrics,indent=2)+'\n')
# The upper rear block also covers the otherwise exposed central core.
boxes={k:limits(v).reshape(-1).tolist() for k,v in rocks.items() if k!='I'}
boxes['H3'][0]=-.69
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
