"""Validate packaged ST3 geometry, separate ornament pivots and maps."""
from pathlib import Path
import json
import numpy as np
from PIL import Image
root=Path(__file__).resolve().parents[3]/'m'
pivots=[]
for name,side,budget in [('ST3',1024,11000),('ST3f',512,1550)]:
    obj=json.loads((root/(name+'.json')).read_text())
    nodes=obj['nodes']
    assert [n['name'] for n in nodes]==['Staff','Pennant','Feather']
    pivots.append([n['translation'] for n in nodes])
    raw=(root/obj['buffers'][0]['uri']).read_bytes()
    assert len(raw)==obj['buffers'][0]['byteLength']
    def buf(i,dt,n):
        view=obj['bufferViews'][i]
        return np.frombuffer(raw,dt,view['byteLength']//np.dtype(dt).itemsize,view['byteOffset']).reshape(-1,n)
    count=0
    for i,node in enumerate(nodes):
        k=4*i
        pos=buf(k,'<i2',4)[:,:3]*node['scale']+node['translation']
        nor=buf(k+1,'i1',4)[:,:3]/127
        uv=buf(k+2,'<u2',2)/65535
        faces=buf(k+3,'<u2',3)
        count+=len(faces)
        assert len(pos)==len(uv)==len(nor)
        if i==0:
            assert np.allclose([pos[:,1].min(),pos[:,1].max()],[-.95,.95],atol=.00001)
        else:
            assert abs(pos[:,1].max()-node['translation'][1])<.004
        assert np.allclose(np.linalg.norm(nor,axis=1),1,atol=.008)
        tri=pos[faces]
        normal=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0])
        assert np.all(np.linalg.norm(normal,axis=1)>1e-10)
        du,dv=(uv[faces[:,j]]-uv[faces[:,0]] for j in (1,2))
        assert np.all(abs(du[:,0]*dv[:,1]-du[:,1]*dv[:,0])>1e-10)
        print(name,node['name'],len(faces),'faces',node['translation'])
        assert np.all((normal*nor[faces].mean(axis=1)).sum(axis=1)>0)
    assert len(obj['images'])==2 and count<=budget
    for image in obj['images']:
        im=Image.open(root/image['uri']); im.load()
        assert im.size==(side,side)
    print(name,count,'triangles',side,'OK')
assert pivots[0]==pivots[1]
