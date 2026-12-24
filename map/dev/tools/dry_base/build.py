"""Blender 4.3，單面重建用 -- West、South、East 或 North。"""
import bpy, bmesh, json, math, random, sys
from pathlib import Path
here=Path(__file__).resolve().parent
data=json.loads((here/'ground.json').read_text())
side=sys.argv[-1]
sample=side.endswith('HD')
if sample:
    side,chosen=side[:-2].rstrip('1'),int(side.endswith('1HD'))
    sys.dont_write_bytecode=True
    sys.path.insert(0,str(here))
    import west_detail, refine

groups={'West':[(14,19),(12,14)],'South':[(0,2),(2,4)],'East':[(4,11)],'North':[(11,12)]}
bpy.ops.wm.read_factory_settings(use_empty=True)

def add(x,y,z,uv,rgb):
    verts.append((y,x,z) if vertical else (x,y,z))
    tex.append(uv)
    colors.append((*rgb,1))
    return len(verts)-1

def face(ids):
    faces.append(ids[::-1] if vertical else ids)

def uv(i,u,v):
    return ((i%4+.012+.976*u)/4,1-(i//4+.012+.976*(1-v))/4)

def ground(x,s):
    f=max(0,min(24*len(run)-.00001,(x+width/2)*24/run[0][2]))
    j=int(f)
    g=run[j//24][4+(s>0)]
    return g[j%24]+(g[j%24+1]-g[j%24])*(f-j)-6.11

def tint(x,z,s,light):
    # 磚面吃土的下緣以苔色遮掉白邊，土線下繼續延伸。
    dist=z-ground(x,s)+.055*math.sin(16*x+z*8)+.034*math.cos(27*x)
    moss=min(1,max(0,(.39-dist)*2.65))
    earth=min(1,max(0,(.19-dist)*6))
    v=light*(1-.34*moss)*(1-.34*earth)
    return (v*(1-.35*moss+.16*earth),v*(1-.09*earth),v*(1-.65*moss))

def core(bottom):
    # 退入磚面後的灰縫芯，封住端點及牆內外兩側。
    k=len(verts)
    for z in (bottom,.14):
        for x,y in [(-1,-1),(1,-1),(1,1),(-1,1)]:
            add(x*(width/2+.022),y*1.217,z,uv(1,.01,.51),(.18,.15,.10))
    for i in range(4):
        j=(i+1)%4
        face([k+i,k+j,k+j+4,k+i+4])
    face([k+4,k+5,k+6,k+7])
    face([k+3,k+2,k+1,k])

def brick(a,b,top,s,seed,tile):
    if sample and part is None:
        slot=int(((a+b)/2+width/2)/run[0][2])
        selected[slot+(s>0)*len(run)].append((a,b,top,seed,tile))
        return
    r=random.Random(seed)
    tone=r.uniform(.68,.94)
    flip=r.choice([0,1])
    depth=r.uniform(1.301,1.352)
    bottom=top-.607
    # 牆腳向內退入土層；相鄰排共用同一高程函數。
    def point(u,v,d,light):
        x=a+(b-a)*u
        z=bottom+.607*v
        gap=z-ground(x,s)
        d-=max(0,min(.045,(.18-gap)*.18))
        if top>0 and v>.5:
            z+=.14*(v-.5)
            d-=max(0,z+.10)*.49
        return add(x,s*d,z,uv(tile,1-u if flip else u,v),(tone*light,)*3)
    if lod==2:
        ids=[point(u,v,1.28,1) for u,v in [(0,0),(1,0),(1,1),(0,1)]]
        face(ids if s<0 else ids[::-1])
        return
    cuts=[r.uniform(.04,.095) for _ in range(8)]
    rings=[]
    for inset,d in ([(0,1.188),(.012,depth-.052),(.041,depth)] if lod==0 else [(0,1.19),(.035,depth)]):
        ring=[]
        for i,(u,v) in enumerate([(cuts[0],0),(1-cuts[1],0),(1,cuts[2]*2),(1,1-cuts[3]*2),
                                   (1-cuts[4],1),(cuts[5],1),(0,1-cuts[6]*2),(0,cuts[7]*2)]):
            u=u*(1-2*inset)+inset
            v=v*(1-3.6*inset)+1.8*inset
            ring.append(point(u,v,d+r.uniform(-.009,.009),1 if inset else .59))
        rings.append(ring)
    for lo,hi in zip(rings,rings[1:]):
        for i in range(8):
            j=(i+1)%8
            quad=[lo[i],lo[j],hi[j],hi[i]]
            face(quad if s<0 else quad[::-1])
    center=point(.5,.5,depth+.016,1)
    for i in range(8):
        tri=[ring[i],ring[(i+1)%8],center]
        face(tri if s<0 else tri[::-1])

for group,(first,end) in enumerate(groups[side]):
    if sample and group!=chosen:continue
    vertical=data[first][3]
    run=sorted(data[first:end],key=lambda e:e[int(vertical)])
    width=sum(e[2] for e in run)
    base=min(min(g) for e in run for g in e[4:])-6.11
    # 同一排先切整磚，再成對輸出原磚與高模，避免分段換級切過磚面。
    selected=[[] for _ in range(2*len(run))]
    jobs=[(0,None)]+[(level,k) for k in range(len(selected)) for level in (0,-1)]
    for lod,part in (jobs if sample else [(level,None) for level in range(3)]):
        verts,faces,tex,colors=[],[],[],[]
        shared=sample and side in ('East','West','South') and lod==-1
        def copy_vertex(p,uv,rgba):
            verts.append(tuple(p))
            tex.append(tuple(uv))
            colors.append(tuple(rgba))
        if part is None:core(base-.6)
        for s in ([-1,1] if part is None else []):
            # 跨越原區段排整列，奇偶排錯半磚，以固定種子打散深淺、石紋與切角。
            for row in range(math.ceil((.32-base)/.59)):
                top=.092-row*.59
                n=round(width/1.37)
                step=width/n
                rng=random.Random(first*7919+row*137+s)
                cuts=[-width/2-.028]+[-width/2+step*(j-(row%2)*.5+rng.uniform(-.085,.085))
                         for j in range(1,n+row%2)]+[width/2+.028]
                for j,(a,b) in enumerate(zip(cuts,cuts[1:])):
                    if top-min(ground(q,s) for q in (a,b,(a+b)/2))<-.035:continue
                    brick(a,b,top,s,rng.randrange(1<<30),(j*5+row*7+first+3*s)%16)
        name='Strip%dL%d'%(group,lod)
        if part is not None:
            if not selected[part]:continue  # 整段高於牆腳的土坡沒有外露磚面
            n=len(run)
            sign=-1 if part<n else 1
            if lod==0:
                name='Base%d'%part
                for a,b,top,seed,tile in selected[part]:
                    brick(a,b,top,sign,seed,tile)
            else:
                name='Detail%d'%part
                length=run[0][2]
                center=tuple(sum(e[j] for e in run)/n for j in (0,1))
                surface=west_detail.wall_surface(center,vertical,sign)
                compact=not (first==14 and sign<0)
                def emit(x,y,z,uv,rgb):return add(x,-sign*y,z,uv,rgb)
                def polygon(ids):face(ids if sign<0 else ids[::-1])
                def height_at(x,_):return ground(x,sign)
                def color_at(x,z,_,v):return tint(x,z,sign,v)
                if not shared:
                    for index,block in enumerate(selected[part]):
                        west_detail.block(index,*block,emit,polygon,height_at,color_at,part,length,n,compact)
                # 西門兩塔內不堆碎石。每個底圈都在最終世界座標取地表。
                def hidden(x):
                    return side=='West' and any(abs(center[1]+x-y)<3.9 for y in (233,257))
                west_detail.foot(emit,polygon,west_detail.uv,surface,part%n,length,n,compact,hidden,
                                 first*73+part if compact else 714)
        if shared:
            feet=len(verts)
            attrs,normals=refine.refine(base_mesh,base_mesh.uv_layers.active,base_mesh.color_attributes['Color'],copy_vertex,faces,feet,vertical)
        mesh=bpy.data.meshes.new(name)
        mesh.from_pydata(verts,[],faces)
        layer=mesh.uv_layers.new()
        for loop in mesh.loops:layer.data[loop.index].uv=tex[loop.vertex_index]
        if lod==-1:west_detail.rock_uv(mesh,layer,tex)
        color=mesh.color_attributes.new(name='Color',type='FLOAT_COLOR',domain='POINT')
        for v,c in zip(color.data,colors):v.color=c
        for poly in mesh.polygons:poly.use_smooth=part is not None or poly.index>=6
        # 僅細分與地表相交的三角形，把泥土接觸帶限制在腳下。
        bm=bmesh.new()
        bm.from_mesh(mesh)
        def height(v):
            x,y,z=v.co
            return (y,x,z) if vertical else (x,y,z)
        if lod==0:
            edges=[]
            for e in bm.edges:
                a,b=[z-ground(x,y) for x,y,z in map(height,e.verts)]
                if min(a,b)<.36 and max(a,b)>-.06 and .29<e.calc_length()<1.8:edges.append(e)
            bmesh.ops.subdivide_edges(bm,edges=edges,cuts=2,use_grid_fill=True)
        layer=bm.verts.layers.float_color['Color']
        for v in bm.verts:
            x,y,z=height(v)
            if lod==-1:continue
            v[layer]=(*tint(x,z,y,v[layer][0]),1)
        bm.to_mesh(mesh)
        bm.free()
        mesh.update()
        if sample and part is not None and lod==0:base_mesh=mesh
        if shared:
            field=mesh.attributes.new('_stone','FLOAT_VECTOR','POINT')
            for i,value in enumerate([(0,1,1)]*feet+attrs):field.data[i].vector=value
            mesh.normals_split_custom_set_from_vertices([(0,0,0)]*feet+normals)
        obj=bpy.data.objects.new(name,mesh)
        bpy.context.collection.objects.link(obj)
        mesh.calc_loop_triangles()
        print(side,name,len(mesh.loop_triangles))
path=here.parents[2]/'m'/('Dry'+sys.argv[-1])
bpy.ops.export_scene.gltf(filepath=str(path)+'.gltf',export_format='GLTF_SEPARATE',export_attributes=True,export_vertex_color='ACTIVE',export_all_vertex_colors=True)
path.with_suffix('.gltf').replace(path.with_suffix('.json'))
