"""blender -b -t 2 -P dev/tools/abut20/build.py after source.mjs.
Cut each block at the original triangle boundaries before conforming it to
the battered faces. Coordinates in the Blender mesh are east, north, up.
"""
import bpy,json,random,struct,math
from mathutils import Vector
from pathlib import Path
import sys
if '--' in sys.argv:
    ident,spec,grids=json.loads(Path(sys.argv[-1]).read_text())
    cap=grids[4]
    length,width,run=spec[2]+.6,2*spec[3],spec[6]
    seed=626+ident*179
    scale=2000
    target=f'm/AbutBank{ident}.bin'
else:
    grids=json.loads(Path('/tmp/abut.json').read_text())
    cap=[grids[3][0][::-1]]+[q[0] for q in grids[4:7]]
    length,width,run=3.6,7.7,2
    seed,scale,target=626,5000,'m/Abut626.bin'
# Centres and half extents of individual hand painted stone faces in the atlas.
chips=[(846,401,112,46),(1218,320,121,43),(1469,420,82,46),
 (1136,475,75,32),(539,562,73,59),(953,626,124,65),
 (1780,440,75,60),(1263,612,61,42),(1550,590,105,30),(243,600,75,62)]
def cut(poly,a,b,c):
    out=[]
    u=poly[-1]
    p=a*u[0]+b*u[1]+c
    for v in poly:
        q=a*v[0]+b*v[1]+c
        if p*q<0:
            t=p/(p-q)
            out.append(tuple(x+(y-x)*t for x,y in zip(u,v)))
        if q>=0: out.append(v)
        u,p=v,q
    return out

def panel(grid,w,h,normal,rows,size,kind):
    P=[[Vector(x) for x in row] for row in grid]
    n,m=len(P[0])-1,len(P)-1
    N=Vector(normal)
    flat=kind=='path'
    # The original cap has the opposite diagonal. Reverse the columns.
    if kind=='cap': P=[row[::-1] for row in P]
    def add(xyz,u,v,light):
        x,y,z=xyz
        moss=0 if flat else max(0,min(1,(-z-1.9+.3*math.sin(x*5+y*2))*.72))
        rgb=[light*(1-.36*moss),light*(1-.14*moss),light*(1-.58*moss)]
        key=(*[round(t*scale) for t in xyz],round(u*32),round(v*32),*[min(255,round(t*150)) for t in rgb])
        if key not in ids:
            ids[key]=len(verts)
            verts.append(tuple(x/scale for x in key[:3]))
            attrib.append(key[3:])
        return ids[key]
    def face(poly):
        a,b,c=[Vector(verts[j]) for j in poly[:3]]
        if (b-a).cross(c-a).dot(N)<0:poly.reverse()
        for i in range(1,len(poly)-1):
            f=(poly[0],poly[i],poly[i+1])
            a,b,c=[Vector(verts[j]) for j in f]
            if (b-a).cross(c-a).length>1e-8:faces.append(f)
    # Recessed continuous earth and mortar backing.
    low=-.017 if flat else (-.003 if level==2 else -.012)
    base=[[add(p+N*low,470+94*(i%2),530+64*(j%2),.49 if not flat else .63) for i,p in enumerate(row)] for j,row in enumerate(P)]
    for j in range(m):
        for i in range(n):
            a,b=base[j][i:i+2];c,d=base[j+1][i:i+2]
            face([a,b,c]);face([b,d,c])
    def stamp(poly):
        X,Y=zip(*[v[:2] for v in poly])
        for j in range(max(0,int(min(Y))),min(m,math.ceil(max(Y)))):
            line=cut(poly,0,1,-j)
            if line:line=cut(line,0,-1,j+1)
            if len(line)<3:continue
            for i in range(max(0,int(min(X))),min(n,math.ceil(max(X)))):
                cell=cut(line,1,0,-i)
                if cell:cell=cut(cell,-1,0,i+1)
                if len(cell)<3:continue
                for sign in (1,-1):
                    sub=cut(cell,sign,sign,-sign*(i+j+1))
                    if len(sub)<3:continue
                    a,b=P[j][i:i+2];c,d=P[j+1][i:i+2]
                    def emit(x,y,z,u,v,l):
                        s,t=x-i,y-j
                        p=a+(b-a)*s+(c-a)*t if sign<0 else d+(c-d)*(1-s)+(b-d)*(1-t)
                        return add(p+N*z,u,v,l)
                    f=list(dict.fromkeys(emit(*v) for v in sub))
                    if len(f)>2:face(f)
    def block(x,y,W,H,small=False):
        U,V,A,B=rng.choice(chips)
        val=rng.uniform(.86,1.1)
        if small:val*=.82
        peak=rng.uniform(-.003,.005) if flat else rng.uniform(.002,.011)
        # Rounded chipped corners and broad painted shoulder.
        outline=[]
        for sx,sy in [(1,1),(-1,1),(-1,-1),(1,-1)]:
            r=min(W,H)*rng.uniform(.17,.36)
            for angle in (0,.7854,1.5708):
                a=angle if sx==sy else 1.5708-angle
                outline.append((sx*(W/2-r+r*math.cos(a)),sy*(H/2-r+r*math.sin(a))))
        prev=None
        for inset,z,l in [(0,low-.0008,.49),(.034,peak-.003,1.39),(.071,peak,1)]:
            if level>=1 and inset==.071:continue
            if level==2 and inset==0 and not flat:continue
            if level and inset==.034:l=1.04;z=peak
            loop=[]
            for k,(a,b) in enumerate(outline):
                if (level or small) and k%3==1:continue
                t=min(1,inset/min(W,H)*2)
                dx,dy=a*(1-.58*t),b*(1-.58*t)
                loop.append(((x+dx)*n/w,(y+dy)*m/h,z,U+A*dx*2/W,V+B*dy*2/H,l*val))
            if prev:
                for k in range(len(loop)):stamp([prev[k-1],prev[k],loop[k],loop[k-1]])
            prev=loop
        stamp(loop)
    for j in range(rows):
        H=h/rows
        count=max(1,round(w/size)+(j%2))
        edges=[0]+[(i+rng.uniform(-.18,.18))*w/count for i in range(1,count)]+[w]
        for a,b in zip(edges,edges[1:]):
            gap=rng.uniform(.014,.033)
            # Irregular grass-facing lip, with smaller split setts in the soil.
            lip=rng.uniform(.02,.21) if flat and j==rows-1 else 0
            block((a+b)/2,(j+.5)*H-lip/2,b-a-gap,H-gap-lip)
            if lip>.09:
                for k in range(3):
                    block(a+(k+.5)*(b-a)/3,h-lip*.47,(b-a)*.28,lip*.83,True)
    if flat and level==0:
        for j in range(24):
            block(rng.uniform(.09,w-.09),h-.23+rng.uniform(-.1,.13),rng.uniform(.04,.11),rng.uniform(.035,.08),True)

with open(target,'wb') as out:
 for level in range(3):
    rng=random.Random(seed)
    verts,faces,attrib,ids=[],[],[],{}
    for k,normal,width,size in [(0,(1,0,0),width,1.15),(1,(0,-1,0),length,1.08),(2,(0,1,0),length,1.08),(3,(-1,0,0),width,1.06),(-3,(0,1,0),run,.76),(-2,(0,-1,0),run,.76)]:
        grid=grids[k]
        height=(len(grid)-1)*.16
        panel(grid,width,height,normal,max(1,round(height/.57)),size,'wall')
    panel(cap,width,length,(0,0,1),round(length/.6),1.2,'cap')
    panel(grids[-1],width-.66,run,(0,0,1),round(run/.5),.85,'path')
    if len(verts)>65535 and len(verts)%2:
        verts.append(verts[-1]);attrib.append(attrib[-1])
    mesh=bpy.data.meshes.new('Landing' +str(level))
    mesh.from_pydata(verts,[],faces)
    mesh.update()
    print(level,len(verts),len(faces))
    out.write(struct.pack('<II',len(verts),len(faces)*3))
    for p,(u,v,r,g,b) in zip(mesh.vertices,attrib):
        out.write(struct.pack('<hhhHHBBBx',*[round(t*scale) for t in (p.co.x,p.co.z,-p.co.y)],u,v,r,g,b))
    for f in mesh.polygons:out.write(struct.pack('<HHH' if len(verts)<=65535 else '<III',*f.vertices))
