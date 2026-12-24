"""blender -b -t 2 --python-exit-code 1 -P map/dev/tools/stair_frame/build.py"""
import bpy, csv, sys, re, math, random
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
    cut=bevel*.52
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
                light*=(.91,1.12,.82,1.03)[(idx+side)%4]
            if kind=='stone' and length>.2:
                light*=.54 if t<.03 else .88
            # 只將木料從偏紅調向 P28 的橙棕，石墩、苔土與鐵件保持原色。
            v=min(1,light*.64)
            colors.append((v*.955,min(1,v*1.065),v,1) if kind=='wood' else (v,v,v,1))
    for j in range(len(levels)-1):
        for k in range(n):
            a=start+j*n+k
            b=start+j*n+(k+1)%n
            lower,upper=levels[j][0],levels[j+1][0]
            edge=1.38 if (bevel and k%2 or len(levels)>2 and j!=1) else 1
            face([a,b,b+n,a+n],[(0,lower),(1,lower),(1,upper),(0,upper)],k//2 if bevel else k,edge)
    for top in (0,1):
        order=list(range(n)) if top else list(reversed(range(n)))
        face([start+top*(len(levels)-1)*n+k for k in order],[(.5+points[k][0]/width,points[k][1]) for k in order],1)
def patch(ids,coords,light):
    faces.append(ids)
    uv.extend((x/1024,1-y/2048) for x,y in coords)
    colors.extend([(min(1,light*.64),)*3+(1,)]*len(ids))

def courses(rings,shade):
    for j,(low,high) in enumerate(zip(rings,rings[1:])):
        for i in range(8):
            k=(i+1)%8
            ids=[low[i],low[k],high[k],high[i]]
            patch([a for a,b in ids],[b for a,b in ids],shade(j,i))

def plinth(base,extra):
    # 斜切、削角與鼓腹三種輪廓。底層埋入地面，頂面略咬住柱腳。
    variant=stone_index%3
    heights=(.369,.409,.386)
    h=heights[variant]
    if lod==2:
        solid(base,X,Y,Z,.30+extra,.30,h,'stone')
        return h
    rng=random.Random(134+idx)
    w=.15+extra/2
    cuts=[rng.uniform(.022,.058) for _ in range(8)]
    corners=[(-w+cuts[0],-.15),(w-cuts[1],-.15),(w,-.15+cuts[2]),(w,.15-cuts[3]),
             (w-cuts[4],.15),(-w+cuts[5],.15),(-w,.15-cuts[6]),(-w,-.15+cuts[7])]
    rings=[]
    profile=[(0,.89),(.127,1),(h-.083,(.99,.90,.96)[variant]),(h-(.049,.037,.057)[variant],.91),(h,.745)]
    for j,(z,f) in enumerate(profile):
        line=[]
        for k,(x,y) in enumerate(corners):
            scale=f*rng.uniform(.947,1)
            dz=rng.uniform(-.012,.012) if 0<j<4 else 0
            shift=math.sin(k*1.6+variant)*.016 if j==3 else 0
            line.append(len(verts))
            verts.append(base+X*x*scale+Y*y*scale+Z*(z+dz+shift)-anchor)
        rings.append(line)
    for j in range(4):
        for k in range(8):
            q=(k+1)%8
            v=256*((idx+k//2)%8)
            lo,hi=(235,168,76,40,16)[j:j+2]
            patch([rings[j][k],rings[j][q],rings[j+1][q],rings[j+1][k]],
                  [(774,v+lo),(928,v+lo),(928,v+hi),(774,v+hi)],
                  (.82,.95,1.02,.98)[j]*rng.uniform(.85,1.08))
    patch(rings[-1],[(852+x*250,84-y*250) for x,y in corners],.94)
    return h

def joint(o,A,B,C,w):
    for D,N in [(A,-B),(-A,B)]:
        root=o+N*(w/2)-C*.111
        if lod==1:
            solid(root-C*.113,D,-N,C,.113,.042,.226,'iron')
            continue
        # 耳板背面沉入木面；前緣外翻，中心錘凹。
        rings=[]
        corners=[(-.037,-.114),(.041,-.114),(.057,-.098),(.055,.103),
                 (.039,.116),(-.044,.114),(-.056,.094),(-.057,-.094)]
        for f,depth in [(1,-.006),(1,.019),(.84,.028)]:
            line=[]
            for i,(x,y) in enumerate(corners):
                line.append((len(verts),(979+x*663*f,105-y*830*f)))
                verts.append(root+D*x*f+C*y*f+N*(depth+.002*math.sin(i*2+idx))-anchor)
            rings.append(line)
        courses(rings,lambda j,i:(.72,1.42)[j])
        middle=len(verts)
        verts.append(root+N*.017-anchor)
        for i,(a,p) in enumerate(line):
            b,q=line[(i+1)%8]
            patch([a,b,middle],[p,q,(979,105)],.80+.12*math.sin(i))
        for y in (-.064,.064):
            domes.append(len(faces))
            center=root+C*y
            rings=[]
            for radius,depth in [(.024,.019),(.019,.037)]:
                line=[]
                for i in range(8):
                    t=i*math.pi/4
                    x,z=math.cos(t),math.sin(t)
                    line.append((len(verts),(980+x*32*radius/.024,258-z*32*radius/.024)))
                    verts.append(center+(D*x+C*z)*radius+N*depth-anchor)
                rings.append(line)
            courses(rings,lambda j,i:.85+.32*math.sin(i*.785))
            tip=len(verts)
            verts.append(center+N*.045-anchor)
            for i,(a,p) in enumerate(line):
                b,q=line[(i+1)%8]
                patch([a,b,tip],[p,q,(980,258)],1.1)
anchor=Vector((513,293,11))
for lod in range(3):
    stone_index=0
    verts,faces,uv,colors=[],[],[],[]
    domes=[]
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
                rise=plinth(base-Z*.03,extra)-.050
                stone_index+=1
            solid(foot+Z*rise,X,Y,Z,w,d,h-rise,'wood',.026 if lod<2 else 0)
            if lod<2:joint(high,Y,-X,Z,w)
        else:
            axis=X if angle==0 else -Y
            solid(center-axis*w/2,Z.cross(axis),Z,axis,d,h,w,'wood',.026 if lod<2 else 0)
            if lod<2:joint(center+axis*w/2,Z,-Z.cross(axis),axis,d)
    mesh=bpy.data.meshes.new('Frame'+str(lod))
    mesh.from_pydata(verts,[],faces)
    mesh.update()
    for first in domes:
        for j in range(first,first+16):mesh.polygons[j].use_smooth=True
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
