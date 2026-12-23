"""讀回量化幾何，按公分網格向下檢查整個牆身上方的縴道。"""
import base64
import json
from pathlib import Path

import numpy as np
from PIL import Image

models=Path(__file__).resolve().parents[3]/'m'
for name,limit in [('CWA',15000),('CWAf',2500)]:
    doc=json.loads((models/(name+'.json')).read_bytes())
    for image,size in zip(doc['images'],[2048,1024],strict=True):
        with Image.open(models/image['uri']) as im:
            assert im.size==(size,size)
            im.verify()
    data=base64.b64decode(doc['buffers'][0]['uri'].split(',')[1])
    assert len(data)==doc['buffers'][0]['byteLength']
    def read(i,kind,n):
        a=doc['accessors'][i]
        v=doc['bufferViews'][a['bufferView']]
        return np.frombuffer(data,kind,a['count']*n,v['byteOffset']).reshape(-1,n)
    node=doc['nodes'][0]
    p=read(0,'<i2',4)[:,:3]*node['scale']+node['translation']
    normals=read(1,'i1',4)[:,:3]/127
    assert np.allclose(np.linalg.norm(normals,axis=1),1,atol=.01)
    faces=read(3,'<u2',1).reshape(-1,3)
    assert len(faces)<=limit
    assert np.allclose(np.ptp(p,axis=0),[9.66,4.85,2.88],atol=.001)
    assert abs(p[:,1].min())<1e-7
    tris=p[faces]
    area=np.cross(tris[:,1]-tris[:,0],tris[:,2]-tris[:,0])
    assert (np.linalg.norm(area,axis=1)>1e-10).all()
    # 只計朝上表面，包含所有橫縫和丁字交接，避開牆身外的滴水邊。
    xs=np.linspace(-4.7,4.7,941)
    zs=np.linspace(-1.31,1.31,263)
    hits=np.full((len(zs),len(xs)),-np.inf)
    for a,b,c in tris[(area[:,1]>0)&(tris[:,:,1].max(1)>4.8)]:
        i,j=np.searchsorted(xs,[min(a[0],b[0],c[0])-1e-8,max(a[0],b[0],c[0])+1e-8])
        k,l=np.searchsorted(zs,[min(a[2],b[2],c[2])-1e-8,max(a[2],b[2],c[2])+1e-8])
        x=xs[None,i:j]-a[0]
        z=zs[k:l,None]-a[2]
        u,v=b-a,c-a
        d=u[0]*v[2]-u[2]*v[0]
        r=(x*v[2]-z*v[0])/d
        s=(z*u[0]-x*u[2])/d
        y=a[1]+r*u[1]+s*v[1]
        dst=hits[k:l,i:j]
        np.maximum(dst,y,out=dst,where=(r>=-1e-7)&(s>=-1e-7)&(r+s<=1+1e-7))
    print(name,len(faces),'面',hits.size,'點',hits.min(),hits.max(),'起伏',np.ptp(hits)*1000,'mm')
    assert np.isfinite(hits).all() and np.ptp(hits)<=.03
