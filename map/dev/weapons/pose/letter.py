"""Blender --background --factory-startup --python dev/weapons/pose/letter.py（在 map 執行）。
摺紙以中脊和翼根為軸。焙出各面紙色和局部座標，十二隻共用一份。"""
import bpy, json, math
from pathlib import Path
out={}
def fold(name,V,F):
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(V,[],[f[:-1] for f in F])
    mesh.update()
    obj=bpy.data.objects.new(name,mesh)
    bpy.context.scene.collection.objects.link(obj)
    mesh.calc_loop_triangles()
    out[name]=[[*[round(x,3) for i in face.vertices for x in mesh.vertices[i].co],F[face.polygon_index][-1]] for face in mesh.loop_triangles]
fold('bird',[(0,.38,0),(0,-.19,0),(-.14,0,0),(.14,0,0),(0,.29,-.69),(0,.08,.22),(0,.55,.43),(0,.42,.61),(0,.44,.40),(-.07,.14,.19),(.07,.14,.19),(0,.04,-.22)],
 [(0,2,11,1),(0,11,3,0),(1,2,11,3),(1,11,3,2),(2,4,11,0),(3,11,4,2),(2,0,5,1),(0,3,5,0),(1,5,2,2),(1,3,5,1),(9,5,6,2),(10,6,5,0),(9,6,10,1),(8,6,7,3),(2,9,5,0),(3,5,10,2)])
fold('wing',[(.08,.08,-.2),(.08,.11,.22),(.94,.15,-.34),(.39,.13,-.03),(.8,.13,-.27),(.15,.18,.13)],
 [(0,2,3,2),(1,3,2,0),(0,3,5,1),(5,3,1,0),(5,4,3,3)])
fold('paper',[(-.5,-.3,0),(.5,-.3,0),(.5,.3,0),(-.5,.3,0),(0,.02,.03),(0,-.06,-.03)],
 [(0,3,4,1),(1,4,2,2),(0,4,1,0),(4,3,2,3),(3,0,5,0),(5,1,2,1),(5,0,1,2),(3,5,2,0)])
fold('lid',[(-.5,0,0),(.5,0,0),(0,-.39,.04),(0,-.32,.041)],
 [(0,1,3,0),(0,3,2,3),(1,2,3,2)])
fold('seal',[(0,0,.05)]+[(.086*math.sin(i*math.pi/5),.086*math.cos(i*math.pi/5),0) for i in range(10)],[(0,i+1,(i+1)%10+1,4+i%2) for i in range(10)])
Path('dev/render/letter_mesh.mjs').write_text('// Blender · letter.py\nexport const paper='+json.dumps(out,separators=(',',':'))+'\n')
