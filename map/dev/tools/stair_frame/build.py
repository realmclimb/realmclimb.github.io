"""blender -b -t 2 --python-exit-code 1 -P map/dev/tools/stair_frame/build.py"""
import bpy, csv, sys, re
from pathlib import Path
from mathutils import Vector
here=Path(__file__).resolve().parent
sys.dont_write_bytecode=True
sys.path.insert(0,str(here))
from paint import paint
root=here.parents[2]
out=root/'m'
rows=list(csv.reader((root/'dev/docs/proc_audit/locations.csv').open()))[1:24]
bpy.ops.wm.read_factory_settings(use_empty=True)
texture=out/'A13Frame_0.jpg'
paint(texture)
mat=bpy.data.materials.new('A13Frame')
mat.use_nodes=True
nt=mat.node_tree
pic=nt.nodes.new('ShaderNodeTexImage')
pic.image=bpy.data.images.load(str(texture))
nt.links.new(pic.outputs['Color'],nt.nodes.get('Principled BSDF').inputs['Base Color'])
X,Y,Z=Vector((1,0,0)),Vector((0,1,0)),Vector((0,0,1))
# 稜面和端面分色。UV 每公尺 640 像素，木柱高度不參與縮放。
def solid(origin,A,B,C,width,depth,length,kind,bevel=0):
    def ring(w,d,b):
        if not b:return [(-w,-d),(w,-d),(w,d),(-w,d)]
        return [(-w+b,-d),(w-b,-d),(w,-d+b),(w,d-b),(w-b,d),(-w+b,d),(-w,d-b),(-w,-d+b)]
    w,d=width/2,depth/2
    cut=bevel*.66
    levels=[(0,0),(length,0)]
    if bevel and lod==0 and kind in ('wood','stone'):levels=[(0,cut),(cut,0),(length-cut,0),(length,cut)]
    start=len(verts)
    for z,inset in levels:
        points=ring(w-inset,d-inset,bevel-inset*.48)
        for x,y in points:verts.append(origin+A*x+B*y+C*z-anchor)
    n=len(points)
    def face(indices,coords,side,edge=1):
        faces.append(indices)
        lo,hi={'stone':(781,922),'iron':(950,974),'bolt':(985,1012),'wood':(8,184)}[kind]
        if kind=='wood':
            lo+=192*((idx+side)%4)
            hi+=192*((idx+side)%4)
        uv.extend([((lo+s*(hi-lo))/1024,(idx*.379+side*.311+t/3.2)) for s,t in coords])
        tint={'iron':.81,'bolt':1.23}.get(kind,1)*edge
        for _,t in coords:
            light=tint
            if kind=='wood' and length>.80:
                light*=.84 if t<.012 or t>length-.012 else 1
            if kind=='stone' and length>.2:
                light*=.54 if t<.03 else .88
            colors.append((min(1,light*.64),)*3+(1,))
    for j in range(len(levels)-1):
        for k in range(n):
            a=start+j*n+k
            b=start+j*n+(k+1)%n
            lower,upper=levels[j][0],levels[j+1][0]
            edge=1.32 if (bevel and k%2 or len(levels)>2 and j!=1) else 1
            face([a,b,b+n,a+n],[(0,lower),(1,lower),(1,upper),(0,upper)],k//2 if bevel else k,edge)
    for top in (0,1):
        order=list(range(n)) if top else list(reversed(range(n)))
        face([start+top*(len(levels)-1)*n+k for k in order],[(.5+points[k][0]/width,points[k][1]) for k in order],1)
def joint(o,A,B,C,w):
    # 帶斜角的短耳板和方頭鉚釘，只落在支承端。
    for side,(D,N) in enumerate([(A,-B),(-A,B)]):
        solid(o+N*(w/2+.004)-C*.224,D,-N,C,.108,.015,.23,'iron',.005 if not side and lod==0 else 0)
        if lod==0:
            for z in (.045,.176):
                solid(o+N*(w/2+.012)-C*z,D,C,N,.036,.036,.015,'bolt',.007)
anchor=Vector((513,293,11))
for lod in range(3):
    verts,faces,uv,colors=[],[],[],[]
    for idx,(name,x,y,z,info) in enumerate(rows):
        center=Vector((float(x),float(y),float(z)))
        if name=='平台':
            if lod==2:
                w,d,h=[(1.153,1.153,.16),(1.15,1.153,.16),(1.004,1.058,.12)][idx-20]
                solid(center-Z*h,X,Y,Z,w,d,h,'wood')
            continue
        w,d,h,angle=map(float,re.findall(r'-?\d+\.\d+',info))
        if name=='立柱':
            foot=center-Z*(h/2)
            high=foot+Z*h
            # 角落兩柱相距 24 cm，共用長石墩。
            pair=abs(center.y-295.94933)<.001 and 510.15<center.x<510.42
            if not pair or center.x<510.3:
                base=foot+X*(.12 if pair else 0)
                extra=.24 if pair else 0
                solid(base,X,Y,Z,.30+extra,.30,.34,'stone',.03 if lod<2 else 0)
                if lod<2:solid(base+Z*.315,X,Y,Z,.296+extra,.296,.08,'stone',.016)
            rise=.38 if lod<2 else .33
            solid(foot+Z*rise,X,Y,Z,w,d,h-rise,'wood',.012 if lod<2 else 0)
            if lod<2:joint(high,Y,-X,Z,w)
        else:
            axis=X if angle==0 else -Y
            solid(center-axis*w/2,Z.cross(axis),Z,axis,d,h,w,'wood',.012 if lod<2 else 0)
            if lod<2:joint(center+axis*w/2,Z,-Z.cross(axis),axis,d)
    mesh=bpy.data.meshes.new('Frame'+str(lod))
    mesh.from_pydata(verts,[],faces)
    mesh.update()
    layer=mesh.uv_layers.new()
    for loop,v in zip(layer.data,uv):loop.uv=v
    color=mesh.color_attributes.new(name='Color',type='FLOAT_COLOR',domain='CORNER')
    for loop,v in zip(color.data,colors):loop.color=v
    mesh.materials.append(mat)
    obj=bpy.data.objects.new(mesh.name,mesh)
    bpy.context.collection.objects.link(obj)
    mesh.calc_loop_triangles()
    print(mesh.name,len(mesh.loop_triangles))
bpy.ops.export_scene.gltf(filepath=str(out/'A13Frame.gltf'),export_format='GLTF_SEPARATE',export_image_format='AUTO',export_vertex_color='ACTIVE',export_all_vertex_colors=True)
(out/'A13Frame.gltf').replace(out/'A13Frame.json')
