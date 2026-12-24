"""From map/ run blender -b -t 2 -P dev/tools/lily/pads.py.
Four equal-topology sculpts at each distance. Y up after export.
"""
from math import pi,cos,sin
from pathlib import Path
import json
import bpy

def pad(x,y,r,spin,k,lod,tint):
    # Opposite leaves overhang each other slightly. Keep the split down to the stem.
    n=(40,24,12)[lod]
    rings=([.12,.32,.54,.74,.91,.976,1],[.21,.56,.91,1],[.45,1])[lod]
    aspect,split,tip,phase=[(.93,.135,.14,1),(.81,.235,.24,4),(1.04,.18,.082,2),(.9,.09,.17,5)][k]
    def vertex(xy,z,c):
        pts.append((x+xy[0],y+xy[1],z))
        colors.append(tuple(round(a*tint) for a in c))
        return len(pts)-1
    def point(t,f):
        a=split+t*(2*pi-2*split)
        turn=spin+a+.12*f*sin(a*2+phase)
        wave=.055*sin(3*a+phase)+.034*cos(5*a+phase)+.019*sin(9*a)
        b=r*f*(1+wave*f-.125*cos(a))
        u=b*cos(turn-spin)
        v=b*aspect*sin(turn-spin)
        edge=.5+.5*cos(3*a+phase)
        z=.007+r*(.048*f+.026*sin(a*2+phase)*f*f+(tip*edge+.032)*f**7)
        z+=.004*(2-(tint==1))+.005*sin(7*a)*f
        return (u*cos(spin)-v*sin(spin),u*sin(spin)+v*cos(spin)),z
    center=vertex((0,0),.011,(49,82,38))
    prev=None
    for f in rings:
        row=[]
        for j in range(n+1):
            xy,z=point(j/n,f)
            light=.78+.17*sin(2*pi*j/n+.9)+.06*cos(2*pi*j/n*7)+.045*sin(17*f+j*4)
            c=[(64+59*f)*light,(116+53*f)*light,(47+14*f)*light]
            if f>.97:c=[a+b for a,b in zip(c,(42,30,12))]
            row.append(vertex(xy,z,c))
            if j:
                faces.append((prev[j-1],row[j-1],row[j],prev[j]) if prev else (center,row[j-1],row[j]))
        prev=row
        if f==rings[0]:lip1,lip2=[],[]
        lip1.append(row[0]);lip2.append(row[-1])
    boundary=[center]+lip1+row[1:]+lip2[-2::-1]
    # Rolled rim, shaded cut faces and closed underside.
    low=[]
    for j in boundary:
        a,b,h=pts[j]
        low.append(vertex(((a-x)*.987,(b-y)*.987),h-.017,(51,79,34)))
    bottom=vertex((0,0),-.012,(53,72,36))
    for j,b in enumerate(boundary):
        faces.append((boundary[j-1],low[j-1],low[j],b))
        faces.append((bottom,low[j],low[j-1]))
    # Raised tapering ribs follow the actual curved surface, between radial rows.
    if lod<2:
        for j in range(2,n,5 if lod==0 else 4):
            last=None
            for f in rings[:-1]:
                xy,h=point(j/n,f)
                w=(1-f)*.026*r
                a=spin+split+j/n*(2*pi-2*split)
                rib=[]
                for q in (-1,0,1):
                    c=(144,164,69) if not q else (98,146,49)
                    rib.append(vertex((xy[0]-w*q*sin(a),xy[1]+w*q*cos(a)),h+(.004 if not q else -.0004),c))
                if last:
                    for l in (0,1):faces.append((last[l],rib[l],rib[l+1],last[l+1]))
                last=rib

out=[]
for lod in range(3):
    batch={'forms':[]}
    for k in range(4):
        pts,faces,colors=[],[],[]
        for j,(x,y,r,a,tint) in enumerate([(-.214,.19,.269,-1.58,1),(.25,-.093,.184,1,.93),(-.165,-.292,.139,-.54,.84)]):
            pad(x,y,r,a+.42*sin(k*2+j),(k+j)%4,lod,tint)
        mesh=bpy.data.meshes.new(f'Belo_{k}_{lod}')
        mesh.from_pydata(pts,[],faces)
        assert not mesh.validate()
        mesh.update()
        # Consistent quad diagonals between the four variants.
        idx=[]
        for f in mesh.polygons:
            v=f.vertices[:]
            idx.extend(v[:3])
            if len(v)==4:idx.extend((v[0],v[2],v[3]))
        if k==0:
            batch['index']=idx
            batch['color']=[a for c in colors for a in c]
        assert idx==batch['index']
        form=[]
        for v in mesh.vertices:
            for p in (v.co,v.normal):
                form.extend(round(a,5) for a in (p.x,p.z,-p.y))
        batch['forms'].append(form)
    print(lod,len(form)//6,len(idx)//3)
    out.append(batch)
Path('m/Lily.json').write_text(json.dumps(out,separators=(',',':'))+'\n')
