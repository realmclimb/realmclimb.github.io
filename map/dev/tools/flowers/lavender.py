"""blender -b -t 2 --python-exit-code 1 -P dev/tools/flowers/lavender.py"""
from pathlib import Path
from math import cos, sin, pi
from random import Random
import bpy
from mathutils import Vector as V

bpy.ops.wm.read_factory_settings(use_empty=True)
Z = V((0, 0, 1))
def ray(a):
    return V((cos(a), sin(a), 0))

def rgb(code, light=1):
    return tuple(min(.985, c*light/255) for c in bytes.fromhex(code)) + (1,)

class Layer:
    def __init__(self):
        self.p, self.f, self.color, self.anchor = [], [], [], []

    def vertex(self, p, col, root):
        self.p.append(tuple(p))
        self.color.append(col)
        self.anchor.append((root.x, root.z, -root.y))
        return len(self.p)-1

    def spindle(self, axis, rings, sides, phase, anchor):
        # 由萼到瓣尖逐圈上色，迎光面的亮筆沿同一條稜走。
        x = axis.cross(V((0,1,0))).normalized()
        y = axis.cross(x).normalized()
        prev = []
        for center, radius, col, light in rings:
            ring = []
            for i in range(sides if radius else 1):
                t = phase+2*pi*i/sides
                point = center+radius*(x*cos(t)+y*sin(t))
                ring.append(self.vertex(point, rgb(col, light*(1+.091*cos(t))), anchor))
            if prev:
                for i in range(sides):
                    j = (i+1)%sides
                    ids = [prev[i%len(prev)],prev[j%len(prev)],ring[j%len(ring)],ring[i%len(ring)]]
                    self.f.append(list(dict.fromkeys(ids)))
            prev = ring

    def blade(self, p, a, reach, rise, width, light, fine):
        d, side = ray(a), ray(a+pi/2)
        base = self.vertex(p, rgb('364b35', light), p)
        last = None
        for t, w in ([(.36,.77),(.72,1)] if fine else [(.57,1)]):
            center = p+d*reach*t+Z*rise*(1-(1-t)**1.8)
            # 中脈與兩側不同筆色，銀綠外緣略扭轉。
            row = [self.vertex(center+width*w*(side*j+Z*(.39*(1-abs(j))+.24*j*(t-.35))),
                               rgb(col, light*(.63+.54*t)), p)
                   for j,col in zip([-1,0,1],['78905b','adc182','627c51'])]
            for k in range(2):
                self.f.append([base,row[k],row[k+1]] if not last else
                              [last[k],row[k],row[k+1],last[k+1]])
            last = row
        top = self.vertex(p+d*reach+Z*rise, rgb('bdc894', light), p)
        for k in range(2):
            self.f.append([last[k],top,last[k+1]])

    def export(self,name):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.p,[],self.f)
        col = mesh.color_attributes.new(name='Color',type='FLOAT_COLOR',domain='POINT')
        for v,c in zip(col.data,self.color):
            v.color=c
        attr=mesh.attributes.new('_bud','FLOAT_VECTOR','POINT')
        for v,c in zip(attr.data,self.anchor):
            v.vector=(0,0,0) if name.endswith('L0') else c
        for poly in mesh.polygons:
            poly.use_smooth=True
        mesh.update()
        mesh.calc_loop_triangles()
        obj=bpy.data.objects.new(name,mesh)
        bpy.context.collection.objects.link(obj)
        print(name,len(mesh.loop_triangles))

for variant,count in enumerate([9,11,8]):
    rng=Random(611+variant)
    rand=rng.uniform
    core,middle,fine=layers=[Layer() for _ in range(3)]
    for i in range(count):
        theta=2.4*i+rand(-.24,.24)
        d=ray(theta)
        r=(i/count)**.58
        tip=d*r*[.368,.401,.329][variant]+Z*(1-r*.27+rand(-.05,.046))
        if variant==2:
            tip.x+=.065*tip.z
        root=d*(.076*r)-Z*.102
        axis=(tip-root).normalized()
        start=tip-axis*rand(.22,.295)
        mid=root.lerp(start,.55)
        core.spindle(axis,[(root,.014,'425032',1),(mid,.013,'7c924e',1),
                            (start,.009,'aec071',1)],3,theta,root)
        core.spindle(axis,[(start,0,'60547d',1),(start.lerp(tip,.16),.033,'694e8b',1),
                            (start.lerp(tip,.78),.027,'966aba',1),(tip,0,'c49ad9',1)],4,theta,start)
        n=5+(i+variant)%2
        hue=rand(.89,1.04)
        for j in range(n):
            t=j/(n-1)
            center=start.lerp(tip,.07+.86*t)
            radius=(.047-.017*t**2)*rand(.88,1.05)
            a=theta+2.03*j
            middle.spindle(axis,[(center-axis*.027,0,'443269',hue),
                                (center,radius,'745299',hue),
                                (center+axis*.024,radius*.77,'ad80ca',hue),
                                (center+axis*.034,0,'9970ba',hue)],5,a,center)
            for k in range(3):
                out=ray(a+k*2*pi/3)
                v=(out*.73+axis).normalized()
                p=center+out*radius*.68
                fine.spindle(v,[(p-axis*.011,0,'533579',hue),
                                (p+v*.014,.019,'8760b1',hue),
                                (p+v*.031,.015,'ae81cb',hue),
                                (p+v*.04,0,'d6b1e3',hue)],4,a,center)
        for j in range(3):
            fine.blade(root.lerp(start,.46+.115*j),theta+pi*j+.5,.068,.095,.013,.95,True)
    for i in range(48):
        a=2.4*i+rand(-.25,.25)
        r=rand(.08,.36)
        layer=layers[i%3]
        layer.blade(ray(a)*.06-Z*.061,a,r,.455-.69*r+rand(-.045,.042),
                    rand(.021,.037),rand(.77,1.02),layer!=core)
    for level,layer in enumerate(layers):
        layer.export('Lavender%dL%d'%(variant,level))

path=Path(__file__).resolve().parents[3]/'m/Lavender'
bpy.ops.export_scene.gltf(filepath=str(path)+'.gltf',export_format='GLTF_SEPARATE',
                          export_attributes=True,export_vertex_color='ACTIVE',export_all_vertex_colors=True)
path.with_suffix('.gltf').replace(path.with_suffix('.json'))
