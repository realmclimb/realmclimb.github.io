"""blender -b -t 2 -P dev/tools/trestle20/bake.py -- /tmp/trestle.json
Input from source.mjs. Local Three coordinates, Y up, in metres.
"""
import sys, json, math, struct, random
from pathlib import Path
import bpy, bmesh
from mathutils.geometry import closest_point_on_tri
from mathutils import Vector as V
from mathutils.bvhtree import BVHTree
from math import sin,cos,tau
s=json.loads(Path(sys.argv[-1]).read_text())
rng=random.Random(635125)
def split(a,n):
    return [a[i:i+n] for i in range(0,len(a),n)]
source=list(map(V,split(s['pos'],3)))
faces=split(s['idx'],3)
original=BVHTree.FromPolygons(source,faces,all_triangles=True)
verts=[]; tris=[]; blocks=[]; lookup={}
def point(p,n,uv,shade=1):
    if type(shade) in (float,int): shade=[shade]*3
    key=tuple(round(a*f) for a,f in zip((*p,*n,*uv,*shade),[2000]*3+[32767]*3+[65535]*2+[150]*3))
    if key not in lookup:
        lookup[key]=len(verts)
        verts.append(key)
    return lookup[key]
def quad(a,b,c,d):
    tris.extend([(a,b,c),(a,c,d)])
def emit(copies):
    print('block',len(verts),len(tris))
    data=bytearray(struct.pack('<II',len(verts),len(tris)*3))
    for i,j,fmt in [(0,3,'3h'),(3,6,'3h'),(6,8,'2H'),(8,11,'3B')]:
        for v in verts:data.extend(struct.pack('<'+fmt,*v[i:j]))
    for t in tris:data.extend(struct.pack('<3H',*t))
    blocks.append(data)
    for dy in copies:
        allpoints.extend(V((v[0]/2000,v[1]/2000+dy,v[2]/2000)) for v in verts)
        allfaces.extend(tuple(k+len(allpoints)-len(verts) for k in t) for t in tris)
    verts.clear();tris.clear();lookup.clear()
allpoints=[];allfaces=[]
piles=[]
for name,start,count in s['parts']:
    pp=source[start:start+count]
    ff=[tuple(i-start for i in f) for f in faces if start<=f[0]<start+count]
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(pp,[],ff)
    mesh.update()
    tree=BVHTree.FromPolygons(pp,ff,all_triangles=True)
    metal=name in ('plate','bolt','collar')
    if name=='pile': piles.append(tree)
    bm=bmesh.new();bm.from_mesh(mesh)
    tex=bm.loops.layers.uv.new()
    for f in bm.faces:
        for l in f.loops:
            k=(l.vert.index+start)*2
            l[tex].uv=s['uv'][k:k+2]
    bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=.0001)
    bm.normal_update()
    if name in ('cap','brace','tie','plate'):
        # Reverse inward-facing plank shells and round both the chamfer and end.
        bmesh.ops.reverse_faces(bm,faces=list(bm.faces))
        bm.normal_update()
        edges=[e for e in bm.edges if e.is_manifold and e.calc_face_angle()>.42]
        bmesh.ops.bevel(bm,geom=edges,offset=.004 if metal else .013,segments=3,affect='EDGES',clamp_overlap=True)
    if name=='collar':
        rim=[e for e in bm.edges if e.is_boundary]
        result=bmesh.ops.extrude_edge_only(bm,edges=rim)
        for v in result['geom']:
            if isinstance(v,bmesh.types.BMVert):
                v.co.x*=.96
                v.co.z+=(math.copysign(3.18,v.co.z)-v.co.z)*.04
    if name in ('pile','collar'):
        bmesh.ops.subdivide_edges(bm,edges=list(bm.edges),cuts=1,use_grid_fill=True)
    bm.normal_update()
    for v in bm.verts:
        if metal:
            v.co+=v.normal*rng.uniform(-.0025,.002)
    bm.normal_update()
    bm.to_mesh(mesh);bm.free()
    mesh.calc_loop_triangles()
    for tri in mesh.loop_triangles:
        ids=[]
        for l in tri.loops:
            v=mesh.vertices[mesh.loops[l].vertex_index]
            p=v.co;n=v.normal
            uv=mesh.uv_layers.active.data[l].uv
            x,y,z=p
            shade=1.04
            if metal:
                shade=.9+.24*sin(v.index*31.43+v.index)+.25*max(0,n.y)
                if name=='collar':
                    uv=(.516+.205*(uv.x-.5)*4,.025+.115*(y-3.76)*5)
            if name in ('cap','tie','brace'):
                shade=1.36 if .25<abs(n.y)<.95 else 1.04
                if name!='brace' and abs(tri.normal.z)<.8:
                    # Keep grain running along Z even between widely spaced cuts.
                    uv=(.245+.388*((x-(0 if name=='cap' else .29))*1.15+(y-(4.14 if name=='cap' else 2.58))*1.3),.015+.97*(z+4)/8)
            if name=='pile':
                shade=1.13 if y>1.25 else (.72,1.06,.58)
                if y<.77:shade=(.58,.8,.54)
                if y>3.68:shade=.73
            ids.append(point(p,n,uv,shade))
        tris.append(tuple(ids))
    # Model tapered checks with a narrow light lip into the dry pile faces.
    if name=='pile':
        for j in range(16):
            a=j*tau/16
            h=rng.uniform(1.2,3.6);length=rng.uniform(.21,.81)
            prev=None
            for i in range(10):
                t=i/9;y=h-t*length
                w=a+.04*sin(t*5)+rng.uniform(-.013,.013)
                o=V((0,y,math.copysign(3.18+.04*(3.928-y),pp[0].z)))
                row=[]
                for delta,col in [(-.026,1.51),(-.014,.29),(.018,.38)]:
                    u=w+delta*(.06+sin(t*3.14))
                    r=V((cos(u),0,sin(u)))
                    p,n,_,_=tree.ray_cast(o+r,-r)
                    row.append(point(p+n*.0017,n,(.17,.74),col))
                if prev:
                    for k in (0,1):quad(prev[k],prev[k+1],row[k+1],row[k])
                prev=row
        # Irregular patches follow the battered pile, not a horizontal cuff.
        moss=random.Random(353+start)
        for j in range(28):
            a=moss.uniform(0,tau)
            h=moss.uniform(.24,1.08)
            for k in range(moss.randint(3,6)):
                w=a+moss.uniform(-.17,.17)
                y=h+moss.uniform(-.055,.055)
                r=V((cos(w),0,sin(w)))
                o=V((0,y,math.copysign(3.18+.04*(3.928-y),pp[0].z)))
                p,n,_,_=tree.ray_cast(o+r,-r)
                width=moss.uniform(.012,.035)
                up=V((0,1,0))
                side=n.cross(up).normalized()
                tip=point(p+n*.011,n,(.853,.059),(.54,1.16,.35))
                edge=[]
                for q in range(6):
                    t=q*tau/6
                    d=cos(t)*up+sin(t)*side*.81
                    e=p+d*width-n*.004
                    edge.append(point(e,(n+d).normalized(),(.853,.059),(.28,.46,.13)))
                for q in range(6):tris.append((tip,edge[q-1],edge[q]))
emit([0])
# Reuse the approved lay0 strands and fraying. One closed turn around each
# pile, repeated vertically, fitted against the exact irregular leg surface.
for side,tree in zip([1,-1],piles):
    lay,idx=s['lay']
    for j in range(10):
        ids=[]
        for x,y,t,u,v,gain in split(lay,6):
            w=tau*(j+t)/10
            r=V((cos(w),0,sin(w)))
            origin=V((0,3.46,side*(3.18+.04*(3.928-3.46))))
            p,n,_,_=tree.ray_cast(origin+r,-r)
            p+=r*(.005+.0078*x)
            p.y+=.0078*y+.002*sin(w*3)
            normal=(x*r+V((0,y,0))).normalized()
            ids.append(point(p,normal,(.754+u*.24,.045+v*.034),gain))
        for a,b,c in split(idx,3):tris.append((ids[a],ids[b],ids[c]))
emit([0,.016,.032])
new=BVHTree.FromPolygons(allpoints,allfaces,all_triangles=True)
for points,ff,other in [(allpoints,allfaces,original),(source,faces,new)]:
    probes=points+[(points[a]+points[b]+points[c])/3 for a,b,c in ff]
    probes.extend((points[f[i]]+points[f[i-1]])*.5 for f in ff for i in range(3))
    dist,p=max((other.find_nearest(p)[3],tuple(p)) for p in probes)
    print('deviation',dist,p)
    assert dist<.02
# Distance to any single convex triangle is convex. If a source patch's
# corners all fit the 20 mm neighbourhood of that triangle, so does its
# interior. Otherwise bisect the longest edge and try smaller patches.
def verify(pts,ff,other,op,of):
    stack=[tuple(pts[k] for k in f) for f in ff]
    count=0
    while stack:
        a,b,c=stack.pop()
        count+=1
        center=(a+b+c)/3
        _,_,j,d=other.find_nearest(center)
        assert d<.01995,(center,d)
        radius=.01995-d
        if max((v-center).length for v in (a,b,c))<radius:continue
        tri=[op[k] for k in of[j]]
        if all((closest_point_on_tri(v,*tri)-v).length<.01995 for v in (a,b,c)):continue
        a,b,c=max(((a,b,c),(b,c,a),(c,a,b)),key=lambda t:(t[0]-t[1]).length_squared)
        mid=(a+b)*.5
        assert (a-b).length>1e-6
        stack.extend([(a,mid,c),(b,mid,c)])
    print('verified',count)
verify(source,faces,new,allpoints,allfaces)
verify(allpoints,allfaces,original,source,faces)
Path('m/Trestle635.bin').write_bytes(b''.join(blocks))
