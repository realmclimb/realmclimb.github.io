"""blender -b -t 2 -P dev/tools/rigging/lay.py (from map/).
Bake rest meshes, longitudinal Z in turns (knot in radii). Runtime bends
the same mesh onto all lines, including the moving rod and pillar.
"""
import bpy, json, math, random
from mathutils import Vector
from math import sin, cos, tau
from pathlib import Path

rng = random.Random(14)
def radial(t):
    return Vector((cos(t), sin(t), 0))

def sweep(fn, steps, sides, shade):
    start = len(verts)
    for i in range(steps+1):
        u = i / steps
        p, a, b, r = fn(u)
        for j in range(sides):
            w = tau*j/sides
            v = cos(w)*a + sin(w)*b
            verts.append(p+r*v)
            ink.append((.38+.15*cos(w), .14+.65*u, shade*(.8+.2*cos(w))))
            if i:
                k = start+i*sides+j
                l = start+i*sides+(j+1)%sides
                faces.append((k-sides,l-sides,l,k))

def bake(name):
    m = bpy.data.meshes.new(name)
    m.from_pydata(verts, [], faces)
    assert not m.validate()
    m.update()
    m.calc_loop_triangles()
    out = []
    for i,v in enumerate(m.vertices):
        out.extend(round(x,5) for x in (*v.co,*ink[i]))
    if name.startswith('lay'):
        def xy(v):
            return tuple(round(c,4) for c in v.co.xy)
        ends = {xy(v):i for i,v in enumerate(m.vertices) if v.co.z==1}
        data.setdefault('seams', []).append([[i,ends[xy(v)]] for i,v in enumerate(m.vertices) if v.co.z==0])
    data[name] = [out,[j for f in m.loop_triangles for j in f.vertices]]
    print(name,len(m.loop_triangles))
    verts.clear()
    ink.clear()
    faces.clear()

data, verts, ink, faces = {}, [], [], []
for level in range(3):
    if not level:
        for j in range(3):
            def ply(u):
                t = tau*(j/3+u)
                return radial(t)*.49+Vector((0,0,u)),radial(t),radial(t+tau/4),.535
            sweep(ply,12,7,[1,.93,1.06][j])
        for j in range(4):
            t = rng.random()*tau
            z = rng.uniform(.08,.78)
            def lint(u):
                a = t+.68*u
                p = radial(a)*(.78+.66*u)+Vector((0,0,z+.15*u))
                return p,radial(a),radial(a+tau/4),.055-.05*u
            sweep(lint,3,3,1.28)
    else:
        # One envelope with three shallow grooves at middle distance.
        def core(u):
            t = u*tau if level==1 else 0
            return Vector((0,0,u)),radial(t),radial(t+tau/4),.95
        sweep(core,6 if level==1 else 1,9 if level==1 else 6,1.15)
        if level==1:
            for i,v in enumerate(verts):
                if i%3==0:
                    v.x*=.79
                    v.y*=.79
                    ink[i]=(*ink[i][:2],.56)
                else:
                    ink[i]=(*ink[i][:2],1.04)
    bake('lay'+str(level))
    if not level:
        for j in range(3):
            sweep(ply,6,4,1)
        bake('silk')
    # Two tight turns, tucked ends and diagonal keeper.
    for cross in [False,True]:
        def hitch(u):
            t = (1.8+u*.64 if cross else u*2.28)*tau
            r = (.96+1.08*sin(math.pi*u) if cross else .7+.76*min(1,5*sin(math.pi*u)))
            p = radial(t)*r+Vector((0,0,(u-.5)*(-3.4 if cross else 3.4)))
            return p,radial(t),Vector((0,0,-1)),.68
        sweep(hitch,([13,8,4] if cross else [40,24,14])[level],[8,6,4][level],1.02)
    bake('hitch'+str(level))
Path('m/Rigging.json').write_text(json.dumps(data,separators=(',',':'))+'\n')
