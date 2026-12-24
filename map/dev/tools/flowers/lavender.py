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
        base = self.vertex(p, rgb('546942', light), p)
        last = None
        for t, w in ([(.36,.77),(.72,1)] if fine else [(.57,1)]):
            center = p+d*reach*t+Z*rise*(1-(1-t)**1.8)
            # 中脈與兩側不同筆色，銀綠外緣略扭轉。
            row = [self.vertex(center+width*w*(side*j+Z*(.39*(1-abs(j))+.24*j*(t-.35))),
                               rgb(col, light*(.63+.54*t)), p)
                   for j,col in zip([-1,0,1],['94ac6b','bed887','7e9856'])]
            for k in range(2):
                self.f.append([base,row[k],row[k+1]] if not last else
                              [last[k],row[k],row[k+1],last[k+1]])
            last = row
        top = self.vertex(p+d*reach+Z*rise, rgb('d4e69a', light), p)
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

for variant,count in enumerate([11,12,10]):
    rng=Random(611+variant)
    rand=rng.uniform
    core,middle,fine=layers=[Layer() for _ in range(3)]
    for i in range(count):
        theta=2.4*i+rand(-.24,.24)
        d=ray(theta)
        r=(i/count)**.58
        tip=d*r*[.368,.401,.329][variant]+Z*(1.07-r*.31+rand(-.083,.073))
        if variant==2:
            tip.x+=.065*tip.z
        root=d*(.076*r)-Z*.102
        axis=(tip-root).normalized()
        start=tip-axis*rand(.30,.375)
        mid=root.lerp(start,.55)
        # 保留內外圈各三支粗穗。其餘連同分節一起收回同一個根點。
        stalk=core if i in (0,2,3,6,7,9) else middle
        pivot=start if stalk==core else root
        stalk.spindle(axis,[(root,.014,'425032',1),(mid,.013,'7c924e',1),
                            (start,.009,'aec071',1)],4,theta,root)
        stalk.spindle(axis,[(start,0,'9164b8',1),(start.lerp(tip,.16),.043,'a870df',1),
                            (start.lerp(tip,.78),.036,'daabfb',1),(tip,0,'f7daff',1)],4,theta,pivot)
        n=5+(i+variant)%2
        hue=rand(.89,1.04)
        for j in range(n):
            t=j/(n-1)
            center=start.lerp(tip,.07+.86*t)
            radius=(.056-.019*t**2)*rand(.88,1.05)
            a=theta+2.03*j
            middle.spindle(axis,[(center-axis*.027,0,'7643a4',hue),
                                (center,radius,'ae75e2',hue),
                                (center+axis*.024,radius*.77,'e7bdff',hue),
                                (center+axis*.034,0,'c99bf7',hue)],4,a,center if stalk==core else root)
            for k in range(2):
                out=ray(a+k*pi)
                v=(out*.73+axis).normalized()
                p=center+out*radius*.68
                fine.spindle(v,[(p-axis*.011,0,'8650bb',hue),
                                (p+v*.014,.023,'b67be9',hue),
                                (p+v*.031,.018,'e2b2fa',hue),
                                (p+v*.04,0,'fbe2ff',hue)],3,a,center)
        for j in range(3):
            p=root.lerp(start,.48+.168*j)
            layer=middle if j==1 else fine
            layer.blade(p,theta+pi*j+.5,.108,.142,.021,1,False)
            if layer==middle and stalk==middle:
                layer.anchor[-5:]=[(root.x,root.z,-root.y)]*5
    for i in range(48):
        a=2.4*i+rand(-.25,.25)
        r=rand(.08,.36)
        layer=layers[i%3]
        layer.blade(ray(a)*.06-Z*.061,a,r,.55-.72*r+rand(-.045,.042),
                    rand(.021,.037),rand(.94,1.14),layer!=core)
    for level,layer in enumerate(layers):
        layer.export('Lavender%dL%d'%(variant,level))

def save(name):
    path=Path(__file__).resolve().parents[3]/'m'/name
    bpy.ops.export_scene.gltf(filepath=str(path)+'.gltf',export_format='GLTF_SEPARATE',
                              export_attributes=True,export_vertex_color='ACTIVE',export_all_vertex_colors=True)
    path.with_suffix('.gltf').replace(path.with_suffix('.json'))

save('Lavender')
bpy.ops.wm.read_factory_settings(use_empty=True)

def petal(layer, center, axis, d, size, inner, tint):
    # 外圈舌狀瓣下彎，內瓣向心上捲。瓣心一筆亮黃，兩側留蜜橙色陰影。
    side=axis.cross(d)
    base=layer.vertex(center+d*size*.17, rgb('b54809',tint), center)
    mid=center+size*(d*.69+axis*(.39 if inner else .23))
    tip=center+size*(d+axis*(.72 if inner else rand(.05,.29)))
    w=.34 if inner else .285
    left=layer.vertex(mid-side*size*w,rgb('ed8110',tint),center)
    right=layer.vertex(mid+side*size*w,rgb('fc9a10',tint),center)
    light=layer.vertex(tip+axis*size*.06,rgb('ffde55',tint),center)
    for j,v in [(-1,left),(1,right)]:
        corner=layer.vertex(tip+size*(side*j*w*.65-d*.076),rgb('ffc334',tint),center)
        layer.f.append([base,v,corner,light] if j<0 else [base,light,corner,v])

def frond(layer,base,a,length):
    # 成對羽片沿共同葉軸漸縮，淡綠葉尖。
    axis=ray(a)*length+Z*.107
    side=ray(a+pi/2)
    tip=base+axis
    def leaf(p,q,width):
        cross=Z.cross(q-p).normalized()*width
        v=[layer.vertex(pt,rgb(col),base) for pt,col in [
            (p,'425e1e'),(p.lerp(q,.54)-cross,'708928'),(q,'bfd453'),
            (p.lerp(q,.49)+cross,'96b638')]]
        layer.f.append(v)
    leaf(base,tip,.015)
    for j in range(3):
        p=base+axis*(.15+.21*j)
        for sign in [-1,1]:
            leaf(p,p+axis*.295+side*(sign*(.094-.017*j))+Z*rand(-.035,.025),.026-.003*j)

for variant,count in enumerate([7,8,6]):
    rng=Random(823+variant)
    rand=rng.uniform
    core,middle,fine=layers=[Layer() for _ in range(3)]
    for i in range(count+2):
        a=i*2.4+rand(-.18,.18)
        d=ray(a)
        bud=i>=count
        r=(i/count)**.5 if not bud else .88
        root=d*r*.063-Z*.105
        head=d*r*.316+Z*(.97-.289*r+rand(-.088,.065))
        stem=(head-root).normalized()
        layer=middle if bud else core
        layer.spindle(stem,[(root,.018,'394f21',1),(head,.012,'8fa53d',1)],4,a,root)
        axis=(Z+d*rand(.31,.98)).normalized()
        if bud:
            middle.spindle(axis,[(head-axis*.06,0,'395525',1),(head,.051,'668d28',1),
                (head+axis*.053,.036,'c0ae2e',1),(head+axis*.081,0,'f5a627',1)],6,a,root)
            continue
        size=rand(.119,.151)
        tint=rand(.83,1)
        core.spindle(axis,[(head-axis*.062,0,'517024',1),(head,.84*size,'f2880e',tint),
                (head+axis*.032,.69*size,'ffc438',tint),(head+axis*.047,0,'de6507',tint)],6,a,root)
        x=axis.cross(d).normalized()
        y=axis.cross(x)
        for inner,n in [(False,12),(True,9)]:
            for j in range(n):
                t=2*pi*j/n+a+.24*inner
                petal(fine if inner else middle,head+axis*(.024 if inner else .007),
                      axis,x*cos(t)+y*sin(t),size*rand(.93,1.06)*(.66 if inner else 1),inner,tint)
        middle.spindle(axis,[(head+axis*.037,.044,'a94004',1),(head+axis*.066,.032,'dc6209',1),
                             (head+axis*.075,0,'ffb41a',1)],7,a,head)
        for j in range(6):
            p=head+axis*.067+.028*ray(a+j*pi/3)
            fine.spindle(axis,[(p,.011,'cf620a',1),(p+axis*.017,0,'ffcf32',1)],3,a,head)
        for j in range(3):
            frond(middle if j==0 else fine,root.lerp(head,.31+.173*j),a+j*2.39,.233-.034*j)
    for j in range(32):
        a=2.4*j
        (core if j%2 else middle).blade(ray(a)*.045-Z*.072,a,rand(.21,.39),
            rand(.28,.49),.046,.94,False)
    for level,layer in enumerate(layers):
        layer.export('Marigold%dL%d'%(variant,level))
save('Marigold')
