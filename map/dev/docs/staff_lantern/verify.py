"""Check exported buffers after quantization. Run with Python 3 and NumPy/Pillow."""
import json
from pathlib import Path
import numpy as np
from PIL import Image
root=Path(__file__).resolve().parents[3]/'m'
for name,side,budget in [('ST2',1024,10468),('ST2f',512,1550)]:
    obj=json.loads((root/(name+'.json')).read_text())
    node=obj['nodes'][0]
    raw=(root/obj['buffers'][0]['uri']).read_bytes()
    assert len(raw)==obj['buffers'][0]['byteLength']
    def buf(i,dt,n):
        view=obj['bufferViews'][i]
        return np.frombuffer(raw,dt,view['byteLength']//np.dtype(dt).itemsize,view['byteOffset']).reshape(-1,n)
    pos=buf(0,'<i2',4)[:,:3]*node['scale']+node['translation']
    nor=buf(1,'i1',4)[:,:3]/127
    uv=buf(2,'<u2',2)/65535
    faces=buf(3,'<u2',3)
    assert len(faces)<=budget and len(pos)==len(uv)==len(nor)
    assert np.allclose([pos[:,1].min(),pos[:,1].max()],[-.95,.95],atol=.00001)
    assert np.allclose(np.linalg.norm(nor,axis=1),1,atol=.008)
    tri=pos[faces]
    normal=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0])
    assert np.all(np.linalg.norm(normal,axis=1)>1e-10)
    assert np.all((normal*nor[faces].mean(axis=1)).sum(axis=1)>0)
    du,dv=(uv[faces[:,i]]-uv[faces[:,0]] for i in (1,2))
    assert np.all(abs(du[:,0]*dv[:,1]-du[:,1]*dv[:,0])>1e-10)
    assert len(obj['images'])==2
    for image in obj['images']:
        im=Image.open(root/image['uri']); im.load()
        assert im.size==(side,side)
    # Four horizontal stations in the open cage must each intersect six separated bows.
    for y in [105,140,155,181]:
        h=(510-y)*1.9/976
        ribs=tri[(tri[:,:,1].min(1)<h)&(tri[:,:,1].max(1)>h)]
        centers=ribs.mean(1)
        angles=np.arctan2(centers[:,0],centers[:,2])[np.hypot(centers[:,0],centers[:,2])>.063]
        sectors=((angles%(2*np.pi))/(np.pi/3)).astype(int)
        assert len(set(sectors))==6
        assert np.max(abs(angles%(np.pi/3)-np.pi/6))<.3
    print(name, len(faces), 'triangles',np.ptp(pos,axis=0),side,'OK')
