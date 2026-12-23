"""直接解碼交付版 glTF。四個視角都用同一個網格和原材質。"""
import bpy, sys, json, base64, math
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
data=base64.b64decode(j['buffers'][0]['uri'].split(',')[1])
def buf(i,fmt,k):
    v=j['bufferViews'][i]
    return np.frombuffer(data,fmt,v['byteLength']//np.dtype(fmt).itemsize,v['byteOffset']).reshape(-1,k)
node=j['nodes'][0]
pos=buf(0,'<i2',4)[:,:3]*node['scale']+node['translation']
tri=buf(3,'<u2',3)
uv=buf(2,'<u2',2)/65535
v=pos[tri]
area=np.linalg.norm(np.cross(v[:,1]-v[:,0],v[:,2]-v[:,0]),axis=1)
print(name,'面數',len(tri),'範圍',pos.min(0),pos.max(0),'零面積',sum(area<1e-9),flush=True)
s=bpy.data.scenes.new('石牆檢查')
s.render.engine='CYCLES'
s.cycles.samples=6 if size<1100 else 22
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
sky.inputs[1].default_value=.87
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
    aim(l,loc,(0,0,2))
def geom(label,verts,faces):
    m=bpy.data.meshes.new(label);m.from_pydata(verts,[],faces);m.update()
    return link(label,m)
floor=geom('背景',[(-60,-60,0),(60,-60,0),(60,60,0),(-60,60,0)],[(0,1,2,3)])
ground=bpy.data.materials.new('灰');ground.diffuse_color=(.26,.29,.34,1)
floor.data.materials.append(ground)
wall=geom(name,[(x,-z,y) for x,y,z in pos],tri.tolist())
layer=wall.data.uv_layers.new()
arr=uv[tri.ravel()].copy();arr[:,1]=1-arr[:,1]
layer.data.foreach_set('uv',arr.astype('f').ravel())
mat=bpy.data.materials.new(name);mat.use_nodes=True
wall.data.materials.append(mat)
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
# 上排前、後，下排左端、右端兼看鋪面。
gap=max(4,size//150)
sheet=Image.new('RGB',(2*size+gap,2*s.render.resolution_y+gap),(34,38,43))
for k,(rot,angle,scale) in enumerate([(-6,8,10.85),(174,10,10.95),(66,17,12.2),(-63,24,13.5)]):
    wall.rotation_euler.z=math.radians(rot)
    cam.data.ortho_scale=scale
    aim(cam,(0,-20,2.42+20*math.tan(math.radians(angle))),(0,0,2.42))
    s.render.filepath=str(target.with_suffix('.view%d.png'%k))
    bpy.ops.render.render(write_still=True,scene=s.name)
    sheet.paste(Image.open(s.render.filepath),(k%2*(size+gap),k//2*(s.render.resolution_y+gap)))
sheet.save(target,quality=96,subsampling=0)
