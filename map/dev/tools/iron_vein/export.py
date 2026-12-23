"""Blender 4.3: preserve flat rock facets; one indexed, quantized primitive per asset."""
import bpy,numpy as np,json
from pathlib import Path
out=Path(__file__).resolve().parents[2]/'docs/weapon_refs/iron_vein'
for name in ('VN1','VN1m','VN1f','VN1o','VN1om','VN1of','VN1p'):
    a=np.load('/tmp/vn1/'+name+'.npz')
    p,f=np.unique(a['p'].reshape(-1,3),axis=0,return_inverse=True)
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata((p/10000).tolist(),[],f.reshape(-1,3).tolist())
    mesh.uv_layers.new().data.foreach_set('uv',a['uv'].astype('f').ravel())
    ob=bpy.data.objects.new(name,mesh);bpy.context.collection.objects.link(ob)
    mesh.update()
    normals=np.empty(len(mesh.polygons)*3,dtype='f')
    mesh.polygons.foreach_get('normal',normals)
    n=a["norm"].reshape(-1,3)
    assert np.min(np.linalg.norm(n,axis=1))>.98
    data=bytearray();acc=[];views=[]
    def put(arr,typ,ct,unit=False):
        data.extend(bytes(-len(data)%4));i=len(acc)
        v=dict(buffer=0,byteOffset=len(data),byteLength=arr.nbytes)
        if typ!='SCALAR':v['byteStride']=arr.strides[0]
        views.append(v);data.extend(arr.tobytes())
        acc.append(dict(bufferView=i,componentType=ct,type=typ,count=len(arr)))
        if unit:acc[-1]['normalized']=True
        return i
    pts=np.pad(p[f.ravel()],((0,0),(0,1)))
    put(pts,'VEC3',5122);acc[0].update(min=p.min(0).tolist(),max=p.max(0).tolist())
    put(np.pad(np.rint(n*127).astype('i1'),((0,0),(0,1))),'VEC3',5120,True)
    put(np.rint(a['uv'].reshape(-1,2)*65535).astype('<u2'),'VEC2',5123,True)
    put(np.arange(len(pts),dtype='<u2'),'SCALAR',5123)
    put(np.pad(np.rint(a["color"].reshape(-1,3)*255).astype("u1"),((0,0),(0,1)),constant_values=255),"VEC4",5121,True)
    mat=dict(pbrMetallicRoughness=dict(baseColorTexture=dict(index=0),metallicRoughnessTexture=dict(index=2)),normalTexture=dict(index=1,scale=.69))
    doc=dict(asset=dict(version='2.0',generator='Blender / Astra'),extensionsUsed=['KHR_mesh_quantization'],extensionsRequired=['KHR_mesh_quantization'],scene=0,scenes=[dict(nodes=[0])],nodes=[dict(mesh=0,name=name,scale=[.0001]*3)],meshes=[dict(extras=dict(parts=json.loads(str(a["spans"]))),primitives=[dict(attributes=dict(POSITION=0,NORMAL=1,TEXCOORD_0=2,COLOR_0=4),indices=3,material=0)])],buffers=[dict(byteLength=len(data),uri=name+'.bin')],bufferViews=views,accessors=acc,materials=[mat],images=[dict(uri='VN1_'+k+'.jpg') for k in ('0','n','mr')],textures=[dict(source=i) for i in range(3)])
    (out/(name+'.json')).write_text(json.dumps(doc,separators=(',',':')))
    (out/(name+'.bin')).write_bytes(data)
