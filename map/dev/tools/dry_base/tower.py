"""Blender 4.3。三座旱側塔腳，沿用 DryStone 圖集與 WL1 石基的排高。"""
import bpy, math, random, json
from pathlib import Path

here=Path(__file__).resolve().parent
sites=json.loads((here/'tower_ground.json').read_text())
bpy.ops.wm.read_factory_settings(use_empty=True)
# 以西南角為起點，沿四邊逆時針繞一圈，角磚的 UV 與網格不在角上切斷。
half=4.42
span=2*half

def ground(s):
    t=(s/span)%4
    side=int(t)
    h=sides[side]
    f=(t-side)*64
    j=int(f)
    return h[j]+(h[j+1]-h[j])*(f-j)

def point(s,h,d,light,u,v,tile):
    gap=h-ground(s)+.032*math.sin(12*s+7*h)+.021*math.cos(24*s)
    moss=max(0,min(1,(.39-gap)*2.65))
    earth=max(0,min(1,(.19-gap)*6))
    value=light*(1-.34*moss)*(1-.34*earth)
    colors.append((value*(1-.35*moss+.16*earth),value*(1-.09*earth),value*(1-.65*moss),1))
    tex.append(((tile%4+.012+.976*u)/4,1-(tile//4+.012+.976*(1-v))/4))
    # 塔腳最底面收窄，頂排退入 TW1。下緣順地表收進土層。
    d-=.43*max(0,h-5.89)+.029*earth
    t=s/span%4
    side=int(t)
    a=(2*(t-side)-1)*d
    # 轉角以連續三段切出寬倒角，角尖隨高度略有磨耗。
    cut=.19+.021*math.sin(13*h+site)
    wear=max(0,abs(a)-d+cut)*.5
    x,y=a-math.copysign(wear,a),-d+wear
    for _ in range(side):x,y=-y,x
    verts.append((x,y,h-6.11))
    return len(verts)-1

def strip(a,b):
    for i in range(len(a)-1):
        faces.append((a[i],a[i+1],b[i+1],b[i]))

def stone(a,b,row,seed,tile):
    rng=random.Random(seed)
    tone=rng.uniform(.73,.94)
    depth=rng.uniform(4.388,4.412)
    flip=rng.randrange(2)
    top=6.202-.59*row
    base=top-.607
    # 橫豎灰縫都壓在舊牆基同一排，轉角兩翼長短每排互換。
    width=b-a
    corner=round((a+b)/2/span)*span
    turn=a<corner<b
    left,right=[rng.uniform(.055,.101) for _ in range(2)]
    rows=[
        (0,.035,4.244,.51),(.035,.027,depth-.055,.85),
        (.095,0,depth,1),(.49,0,depth+.006,1),(.89,0,depth,1),
        (.966,.032,depth-.05,1.09),(1,.046,4.244,.59)]
    if level==1:rows=[rows[i] for i in (0,2,4,6)]
    if level==2:rows=[(0,0,4.34,1),(1,0,4.34,1)]
    axis=[0,1]
    if level<2:axis+=[.05,.11,.89,.95]
    if level==0:axis+=[.29,.53,.74]
    if turn:
        for c in [-.2,0,.2]:
            u=(corner+c-a)/width
            axis=[p for p in axis if abs(p-u)>.039]
            axis.append(u)
    axis.sort()
    old=None
    for v,wear,d,light in rows:
        line=[]
        for u in axis:
            s=a+width*u
            z=base+.607*v
            if level<2:
                s+=wear*(1-2*u)
                e=min(u,1-u)
                bevel=max(0,1-e/.11)
                z+=(1-2*v)*bevel*(left if u<.5 else right)+rng.uniform(-.009,.009)
                d1=d-(.145 if e==0 else .039 if e<.08 else 0)+rng.uniform(-.005,.005)
            else:d1=d
            line.append(point(s,z,d1,light*tone*(.68 if u in (0,1) and level!=2 else 1),1-u if flip else u,v,tile))
        if old:strip(old,line)
        old=line

for site,(x,y,*sides) in enumerate(sites):
    low=min(map(min,sides))
    for level in range(3):
        verts,faces,tex,colors=[],[],[],[]
        # 灰縫背襯深入地表，封住 TW1 底下。
        path=[i*span+j for i in range(4) for j in [0,.25,span-.25]]
        rings=[[point(s,h,4.30,.22,.06,.52,1) for s in path] for h in [low-.62,5.85,6.25]]
        for a,b in zip(rings,rings[1:]):strip(a+a[:1],b+b[:1])
        faces.extend([rings[0][::-1],rings[-1]])
        for row in range(2):
            for side in range(4):
                rng=random.Random(301*site+row*17+side)
                start=span*side
                l,r=(.61,1.06) if (side+row)%2 else (1.06,.61)
                cuts=[start-l,start+r]+[start+r+(span-2*r)*i/5+rng.uniform(-.068,.068) for i in range(1,5)]+[start+span-r]
                for k,(a,b) in enumerate(zip(cuts,cuts[1:])):
                    if min(ground(a+(b-a)*i/12) for i in range(13))>6.23-.59*row:continue
                    stone(a,b,row,rng.randrange(1000000),(site*3+side*7+row*9+k*5)%16)
        name=f'Tower{site}L{level}'
        mesh=bpy.data.meshes.new(name)
        mesh.from_pydata(verts,[],faces)
        assert not mesh.validate()
        layer=mesh.uv_layers.new()
        for loop in mesh.loops:layer.data[loop.index].uv=tex[loop.vertex_index]
        color=mesh.color_attributes.new(name='Color',type='FLOAT_COLOR',domain='POINT')
        for v,c in zip(color.data,colors):v.color=c
        for poly in mesh.polygons:poly.use_smooth=poly.index>=26
        mesh.update()
        obj=bpy.data.objects.new(name,mesh)
        bpy.context.collection.objects.link(obj)
        mesh.calc_loop_triangles()
        print(name,len(mesh.loop_triangles))
path=here.parents[2]/'m/DryTower.gltf'
bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLTF_SEPARATE',export_vertex_color='ACTIVE',export_all_vertex_colors=True)
path.replace(path.with_suffix('.json'))
