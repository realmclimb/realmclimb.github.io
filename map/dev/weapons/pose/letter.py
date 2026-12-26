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
# 長頸從兩肩間摺起，喙、尾與翼緣各有獨立金箔。色號 6 以上為箔。
fold('bird',[(0,.34,-.03),(0,-.15,0),(-.16,0,0),(.16,0,0),(0,.48,-1.02),(0,.08,.27),(0,.82,.55),(0,.64,.88),(0,.69,.54),(-.085,.13,.18),(.085,.13,.18),(0,.04,-.32),(0,.36,-.70),(-.035,.76,.5),(.035,.76,.5)],
 [(0,2,11,1),(0,11,3,0),(1,2,11,3),(1,11,3,2),(2,4,11,0),(3,11,4,2),(2,0,5,1),(0,3,5,0),(1,5,2,2),(1,3,5,1),(9,5,6,1),(10,6,5,0),(9,13,6,0),(10,6,14,1),(9,10,13,2),(10,14,13,1),(8,6,7,6),(13,6,8,2),(14,8,6,0),(2,9,5,0),(3,5,10,2),(2,12,4,6),(3,4,12,6)])
fold('wing',[(.08,.08,-.29),(1.12,.18,-.45),(.08,.11,.25),(.50,.235,-.04),(.38,.095,-.29),(.14,.165,.12),(.91,.17,-.28),(.91,.17,-.39),(.12,.092,-.245)],
 [(0,1,8,6),(2,5,6,6),(8,7,3,1),(3,6,5,0),(3,7,6,2),(5,8,3,0),(6,7,1,0),(0,8,5,2),(2,6,1,6),(8,1,7,6),(2,0,5,1)])
fold('paper',[(-.5,-.3,0),(.5,-.3,0),(.5,.3,0),(-.5,.3,0),(0,.02,.03),(0,-.06,-.03)],
 [(0,3,4,1),(1,4,2,2),(0,4,1,0),(4,3,2,3),(3,0,5,0),(5,1,2,1),(5,0,1,2),(3,5,2,0)])
fold('lid',[(-.5,0,0),(.5,0,0),(0,-.39,.04),(0,-.32,.041)],
 [(0,1,3,0),(0,3,2,3),(1,2,3,2)])
fold('seal',[(0,0,.05)]+[(.086*math.sin(i*math.pi/5),.086*math.cos(i*math.pi/5),0) for i in range(10)],[(0,i+1,(i+1)%10+1,4+i%2) for i in range(10)])
Path('dev/render/letter_mesh.mjs').write_text('// Blender · letter.py\nexport const paper='+json.dumps(out,separators=(',',':'))+'\n')
