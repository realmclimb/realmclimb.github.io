"""Blender 4.3。輸入 WL1n 解碼後的公尺座標、UV 與索引三個陣列。"""
import bpy, bmesh, math, json, sys
from pathlib import Path
from mathutils import Vector
out=Path(__file__).resolve().parent
p,u,t=json.loads(Path(sys.argv[-1]).read_text())
bpy.ops.wm.read_factory_settings(use_empty=True)
mesh=bpy.data.meshes.new('West218')
mesh.from_pydata(p,[],[t[i:i+3] for i in range(0,len(t),3)])
uv=mesh.uv_layers.new()
for loop in mesh.loops:
    uv.data[loop.index].uv=u[loop.vertex_index]
bm=bmesh.new()
bm.from_mesh(mesh)
# 保留原作底部大石與三排錯縫磚，沿灰縫上緣以上裁切，頂端埋入牆體。
for xyz,n in [((0,0,-1.09),(0,0,1)),((2.736,0,0),(1,0,0)),((-2.736,0,0),(-1,0,0))]:
    result=bmesh.ops.bisect_plane(bm,geom=list(bm.verts)+list(bm.edges)+list(bm.faces),
        plane_co=xyz,plane_no=n,clear_outer=True,dist=1e-6)
    edges=[e for e in result['geom_cut'] if isinstance(e,bmesh.types.BMEdge) and e.is_boundary]
    if edges:bmesh.ops.holes_fill(bm,edges=edges)
bm.to_mesh(mesh)
bm.free()
col=mesh.color_attributes.new(name='Color',type='FLOAT_COLOR',domain='POINT')
for i,v in enumerate(mesh.vertices):
    x,y,z=v.co
    # 轉向取另一側磚面，底部略放腳；保留兩端搭接量。
    x,y=-x,-y
    wave=math.sin(x*3.5+.7*z)+.45*math.sin(x*7.4-z)
    y*=1.116+.014*wave if z> -2.95 else 1.045
    y=max(-1.45,min(1.45,y))
    h=(z+1.09)*.977+.052+.017*wave
    v.co=(x,y,h)
    # 西側坡面向北抬升。暗部沿斜坡走，避免畫出一條水平底線。
    moss=min(1,max(0,(-1.17+.23*x-h+.083*math.sin(x*13))*3))
    light=.78+.035*wave
    col.data[i].color=(light*(1-.27*moss),light*(1-.15*moss),light*(1-.53*moss),1)
for poly in mesh.polygons:poly.use_smooth=True
mesh.update()
obj=bpy.data.objects.new('West218',mesh)
bpy.context.collection.objects.link(obj)
mesh.calc_loop_triangles()
print('sample',len(mesh.loop_triangles))
bpy.ops.export_scene.gltf(filepath=str(out/'West218.gltf'),export_format='GLTF_SEPARATE',export_vertex_color='ACTIVE',export_all_vertex_colors=True)
(out/'West218.gltf').replace(out/'West218.json')
# 共用 WL1n 原始材質與貼圖，不複製圖檔。
asset=out/'West218.json'
doc=json.loads(asset.read_text())
wl=json.loads((out.parents[3]/'m/WL1n.json').read_text())
for key in ('materials','textures','images','samplers'):
    doc[key]=wl[key]
for image in doc['images']:
    image['uri']='../../../../m/'+image['uri']
doc['meshes'][0]['primitives'][0]['material']=0
asset.write_text(json.dumps(doc,indent=2)+'\n')
