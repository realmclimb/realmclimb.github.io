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
    center=vertex((0,0),.011,(77,125,40))
    prev=None
    for f in rings:
        row=[]
        for j in range(n+1):
            xy,z=point(j/n,f)
            light=.91+.125*sin(2*pi*j/n+.9)+.06*cos(2*pi*j/n*7)+.045*sin(17*f+j*4)
            c=[(87+53*f)*light,(146+44*f)*light,(41+22*f)*light]
            if f>.97:c=[a+b for a,b in zip(c,(33,24,11))]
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
        low.append(vertex(((a-x)*.987,(b-y)*.987),h-.017,(70,109,36)))
    bottom=vertex((0,0),-.012,(53,72,36))
    for j,b in enumerate(boundary):
        faces.append((boundary[j-1],low[j-1],low[j],b))
        faces.append((bottom,low[j],low[j-1]))
    # Raised tapering ribs follow the actual curved surface, between radial rows.
    if lod<2:
        for j in range(2,n,5 if lod==0 else 4):
            last=None
            # Broader at the belly, dry brush on one side, tapered tip.
            pressure=.92+.18*cos(j*1.7+k)
            for i,f in enumerate(rings[:-1]):
                bend=.019*sin(pi*f)*sin(j*2.31+k)
                xy,h=point(j/n+bend,f)
                w=r*pressure*(.012+.062*sin(pi*f)**1.35)*(1.1-.65*f)
                a=spin+split+(j/n+bend)*(2*pi-2*split)
                rib=[]
                for q in (-1,0,1):
                    c=(177,205,76) if not q else ((115,157,48) if q<0 else (132,173,54))
                    width=w*q*(1+.18*sin(i*3.7+j+q))
                    rib.append(vertex((xy[0]-width*sin(a),xy[1]+width*cos(a)),h+(.003 if not q else .0006),c))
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
