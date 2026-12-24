"""從 map/ 跑 blender -b -t 2 -P dev/build/service_grate.py。單材質，公尺，原點在半埋處。"""
import bpy, json, tempfile, math
from pathlib import Path
from mathutils import Vector, noise

bpy.ops.wm.read_factory_settings(use_empty=True)
parts = []

def finish(band, bevel=0):
    ob = bpy.context.object
    if bevel:
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        mod = ob.modifiers.new('磨圓', 'BEVEL')
        mod.width = bevel
        mod.segments = 1
        bpy.ops.object.modifier_apply(modifier=mod.name)
    # 三條色帶：黑鐵、磨亮的稜、鏽銅鎖。正反面沿柵身連續取色。
    mesh = ob.data
    uv = mesh.uv_layers.active or mesh.uv_layers.new()
    for face in mesh.polygons:
        axis = max(range(3), key=lambda i:abs(face.normal[i]))
        b = 1 if bevel and not band and abs(face.normal[axis]) < .95 else band
        for i in face.loop_indices:
            x,y,z = ob.matrix_world @ mesh.vertices[mesh.loops[i].vertex_index].co
            u,v = [(y,z),(x,z),(x,y)][axis]
            uv.data[i].uv = (.5 + .4*u, (b+.41+.36*v)/3)
    parts.append(ob)

def bar(x,y,z,w,d,h,band=0,r=.014):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x,y,z))
    bpy.context.object.dimensions=(w,d,h)
    finish(band,r)

for i in range(-5,6):
    w = .116 if abs(i)==5 else .069
    bar(i*.18,0,.15,w,.105,2.04)
for z in (-.69,.17,1.09):
    bar(0,-.075,z,1.97,.071,.138)
    for i in range(-5,6,2):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1,radius=.037,location=(i*.18,-.108,z))
        finish(1)
# 左邊殘留的鉸鏈與右邊鏽斷的鎖梁
for z in (.17,1.09):
    bpy.ops.mesh.primitive_cylinder_add(vertices=10,radius=.093,depth=.235,location=(-.955,0,z))
    finish(1,.01)
bar(.75,-.092,.54,.39,.095,.18)
bar(.69,-.174,.39,.21,.105,.195,2,.024)
bar(.69,-.233,.39,.036,.019,.07,0,.005)
for i in range(9):
    a = i*math.pi/8
    bpy.ops.mesh.primitive_cylinder_add(vertices=8,radius=.023,depth=.039,
        location=(.69+.071*math.cos(a),-.171,.551+.071*math.sin(a)),rotation=(0,-a,0))
    finish(2)
bar(.619,-.171,.51,.044,.044,.102,2,.006)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.join()
obj=bpy.context.object
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
obj.name='WG_GRATE'
img=bpy.data.images.new('WG_GRATE_0',width=256,height=768)
pixels=[]
for dark,light in [((49,47,54),(171,76,34)),((104,100,95),(213,134,70)),((101,47,19),(228,152,65))]:
    for j in range(256):
        for i in range(256):
            v=Vector((i/29,j/32,3.4))
            n=noise.noise(v)+.47*noise.noise(v*3)+.24*noise.noise(v*11)
            t=max(0,min(1,.32+n*1.6))
            pixels.extend(((a+(b-a)*t)*(1+n*.24)/255 for a,b in zip(dark,light)))
            pixels.append(1)
img.pixels[:]=pixels
mat=bpy.data.materials.new('鏽鐵')
mat.use_nodes=True
tree=mat.node_tree
tex=tree.nodes.new('ShaderNodeTexImage')
tex.image=img
tree.links.new(tex.outputs['Color'],tree.nodes.get('Principled BSDF').inputs['Base Color'])
obj.data.materials.append(mat)
with tempfile.TemporaryDirectory() as td:
    path=Path(td)/'WG_GRATE.gltf'
    bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLTF_SEPARATE',
        export_image_format='JPEG',export_jpeg_quality=91,export_extras=False)
    doc=json.loads(path.read_text())
    for ref in doc['images']+doc['buffers']:
        name=ref['uri']
        Path('m',name).write_bytes((path.parent/name).read_bytes())
    Path('m/WG_GRATE.json').write_text(json.dumps(doc,separators=(',',':')))
