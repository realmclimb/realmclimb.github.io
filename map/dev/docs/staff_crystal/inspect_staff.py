"""Render the actual glTF buffers and UVs, including split normals."""
import bpy, sys, json, math
import numpy as np
from mathutils import Vector
from pathlib import Path
from PIL import Image
here=Path(__file__).resolve().parent
folder=here.parents[2]/'m'
args=sys.argv[sys.argv.index('--')+1:]
name=args[0]
size=int(args[1])
target=Path(args[2]).resolve()
j=json.loads((folder/(name+'.json')).read_text())
data=(folder/j["buffers"][0]["uri"]).read_bytes()
def buf(i,fmt,k):
    v=j['bufferViews'][i]
    return np.frombuffer(data,fmt,v['byteLength']//np.dtype(fmt).itemsize,v['byteOffset']).reshape(-1,k)
pos=[];tri=[];uv=[];ns=[]
for i,node in enumerate(j['nodes']):
    k=4*i
    tri.append(buf(k+3,'<u2',3)+sum(map(len,pos)))
    pos.append(buf(k,'<i2',4)[:,:3]*node['scale']+node['translation'])
    uv.append(buf(k+2,'<u2',2)/65535)
    ns.append(buf(k+1,'i1',4)[:,:3]/127.)
pos,tri,uv,norm=map(np.concatenate,(pos,tri,uv,ns))
v=pos[tri]
area=np.linalg.norm(np.cross(v[:,1]-v[:,0],v[:,2]-v[:,0]),axis=1)
print(name,'面數',len(tri),'範圍',pos.min(0),pos.max(0),'零面積',sum(area<1e-9),flush=True)
s=bpy.data.scenes.new('水晶杖檢查')
s.render.engine='CYCLES'
s.cycles.samples=16 if size<1100 else 48
s.cycles.use_denoising=False
s.cycles.max_bounces=3
s.cycles.sample_clamp_indirect=2.0
s.cycles.use_adaptive_sampling=True
s.cycles.adaptive_threshold=.065
s.render.resolution_x=size
s.render.resolution_y=int(size*.69)
s.render.resolution_percentage=100
s.render.image_settings.file_format='PNG'
s.view_settings.view_transform='AgX'
s.view_settings.look='AgX - Medium High Contrast'
s.world=bpy.data.worlds.new('天光')
s.world.use_nodes=True
sky=s.world.node_tree.nodes.get('Background')
sky.inputs[0].default_value=(.68,.77,.97,1)
sky.inputs[1].default_value=.74
def link(label,data):
    o=bpy.data.objects.new(label,data);s.collection.objects.link(o)
    return o
def aim(o,loc,p):
    o.location=loc;o.rotation_euler=(Vector(p)-o.location).to_track_quat('-Z','Y').to_euler()
cam=link('正交',bpy.data.cameras.new('相機'))
cam.data.type='ORTHO'
s.camera=cam
for loc,power,tint in [((-6,-6,11),1450,(1,.86,.67)),((3,4,8),950,(.93,.94,1)),((7,-6,5),510,(1,.94,.9))]:
    l=link('柔光',bpy.data.lights.new('燈','AREA'))
    l.data.energy=power;l.data.shape='DISK';l.data.size=5;l.data.color=tint
    aim(l,loc,(0,0,0))
def geom(label,verts,faces):
    m=bpy.data.meshes.new(label);m.from_pydata(verts,[],faces);m.update()
    return link(label,m)
staff=geom(name,[(x,-z,y) for x,y,z in pos],tri.tolist())
layer=staff.data.uv_layers.new()
arr=uv[tri.ravel()].copy();arr[:,1]=1-arr[:,1]
layer.data.foreach_set('uv',arr.astype('f').ravel())
mat=bpy.data.materials.new(name);mat.use_nodes=True
staff.data.materials.append(mat)
nodes=mat.node_tree.nodes;connect=mat.node_tree.links.new
bs=nodes.get('Principled BSDF');bs.inputs['Roughness'].default_value=1.
def image(i):
    n=nodes.new('ShaderNodeTexImage')
    n.image=bpy.data.images.load(str(folder/j['images'][i]['uri']))
    return n
connect(image(0).outputs[0],bs.inputs['Base Color'])
n=image(1);n.image.colorspace_settings.name='Non-Color'
normal=nodes.new('ShaderNodeNormalMap')
connect(n.outputs[0],normal.inputs['Color']);connect(normal.outputs[0],bs.inputs['Normal'])

staff.data.polygons.foreach_set('use_smooth',np.ones(len(tri),bool))
staff.data.normals_split_custom_set_from_vertices([(x,-z,y) for x,y,z in norm])
s.render.film_transparent=True
s.render.resolution_y=size
s.view_settings.view_transform='Standard'
s.view_settings.look='None'
bg=(232,229,224)
sheet=Image.new('RGB',(round(size*.255)*4+round(size*.76),size),bg)
offset=0
for k,a in enumerate([0,45,90,180,12]):
    staff.rotation_euler.z=math.radians(a)
    s.render.resolution_x=round(size*(.255 if k<4 else .76))
    cam.data.ortho_scale=2.02 if k<4 else .89
    z=0 if k<4 else .54
    aim(cam,(0,-4,z+(0 if k<4 else .29)),(0,0,z))
    p=target.with_suffix(f'.{k}.png')
    s.render.filepath=str(p)
    bpy.ops.render.render(write_still=True,scene=s.name)
    im=Image.open(p).convert('RGBA')
    sheet.paste(im,(offset,0),im)
    offset+=im.width
sheet.save(target,quality=96,subsampling=0)
