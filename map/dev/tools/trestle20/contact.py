"""blender -b -P dev/tools/trestle20/contact.py -- /tmp/inputs
Read i0..i26 from source.mjs and check the shipped, quantized turns.
"""
import sys, json, math, struct, gzip
from pathlib import Path
from mathutils import Vector
from mathutils.bvhtree import BVHTree

def split(a,n):
    return [a[i:i+n] for i in range(0,len(a),n)]

for i in range(27):
    src=json.loads((Path(sys.argv[-1])/('i%d'%i)).read_text())
    data=gzip.decompress(Path('m/Trestle%02d.bin'%i).read_bytes())
    n,k=struct.unpack_from('<II',data)
    off=8+19*n+2*k
    n,k=struct.unpack_from('<II',data,off)
    points=[Vector(v)/2000 for v in struct.iter_unpack('<3h',data[off+8:off+8+n*6])]
    triangles=struct.unpack_from('<%dH'%k,data,len(data)-2*k)
    positions=split(src['pos'],3)
    faces=split(src['idx'],3)
    step=len(src['lay'][1])
    cursor=0
    tests=[]
    span=src['p']['half']-.42
    for side,(_,first,count) in zip((1,-1),[p for p in src['parts'] if p[0]=='pile']):
        tree=BVHTree.FromPolygons(positions,[t for t in faces if first<=t[0]<first+count],all_triangles=True)
        turns=4 if not i else 3+(i+(side+1)//2)%3
        for _ in range(turns):
            lo=[1]*48
            hi=[-1]*48
            for v in set(triangles[cursor:cursor+8*step]):
                p=points[v]
                r=Vector((p.x,0,p.z-side*(span+.04*(3.928-p.y))))
                q=tree.find_nearest(p)[0]
                dist=(p-q).dot(r.normalized())
                sector=math.floor(math.atan2(r.z,r.x)*48/math.tau)%48
                lo[sector]=min(lo[sector],dist)
                hi[sector]=max(hi[sector],dist)
            assert max(lo)<0<min(hi),(i,side,max(lo),min(hi))
            tests.append((max(lo),min(hi)))
            cursor+=8*step
        cursor+=5*step
    assert cursor==len(triangles)
    print('contact',i,len(tests),max(t[0] for t in tests),min(t[1] for t in tests))
