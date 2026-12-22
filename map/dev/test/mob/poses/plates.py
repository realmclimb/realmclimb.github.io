"""Blender 背景模式重建近景逐骨矩陣，輸出五向正交檢視。Y 上、Z 前。"""
import sys,gzip,json,itertools,bpy
from pathlib import Path
import numpy as np
from mathutils import Vector,Matrix
from PIL import Image,ImageDraw,ImageFont
D, *species=sys.argv[sys.argv.index('--')+1:]
D=Path(D)
paint='--paint' in species
if paint:
    species.remove('--paint')
    sys.dont_write_bytecode=True
    sys.path.insert(0,str(Path(__file__).parent))
    from belly import patch
    patches={}
resting='--rest' in species
if resting:
    species.remove('--rest')
    sys.dont_write_bytecode=True
    sys.path.insert(0,str(Path(__file__).parent))
    from rest import sculpt
    restClips={}
bake='--bake' in species
if bake:
    species.remove('--bake')
    if "--graze" in species:species.remove("--graze")
    sys.dont_write_bytecode=True
    sys.path.insert(0,str(Path(__file__).parent))
    from posture import bake_pose,graze_neck
    library={}
font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',13)
for sp in species:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    def add(name,data):
        ob=bpy.data.objects.new(name,data)
        bpy.context.scene.collection.objects.link(ob)
        return ob
    mesh=json.load(gzip.open(D/(sp+'Mesh.gz')))
    data=json.load(gzip.open(D/(sp+'Frames.gz')))
    rig=add(sp,bpy.data.armatures.new('Meshy'))
    bpy.context.view_layer.objects.active=rig
    bpy.ops.object.mode_set(mode='EDIT')
    bones=rig.data.edit_bones
    for n,parent,p in mesh['bones']:
        b=bones.new(n); b.head=p;b.tail=Vector(p)+Vector((0,.04,0))
    for n,parent,p in mesh['bones']:
        if parent in bones:bones[n].parent=bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    body=add('skin',bpy.data.meshes.new('skin'))
    tris=np.array(mesh['ix']).reshape(-1,3)
    xyz=np.array(mesh['position']).reshape(-1,3)
    body.data.from_pydata(xyz.tolist(),[],tris.tolist())
    groups=[body.vertex_groups.new(name=n) for n,_,_ in mesh['bones']]
    weights=np.array(mesh['skinWeight']).reshape(-1,4)
    weights=weights/weights.sum(axis=1)[:,None]
    for i,(ids,ws) in enumerate(zip(np.array(mesh['skinIndex']).reshape(-1,4),weights)):
        for k,w in zip(ids,ws):
            if w:groups[k].add([i],float(w),'REPLACE')
    body.modifiers.new('Meshy','ARMATURE').object=rig
    if paint:
        patches[sp]=patch(sp,body,mesh)
        continue
    pb=rig.pose.bones
    seq=list(data['samples'])
    picks={}
    for i in seq:
        name=data['rows'][int(i)-1][0]
        if name!='ready' and not name.endswith('_chase'):picks.setdefault(name,[]).append(i)
    chosen={k:v[len(v)//2] for k,v in picks.items()}
    sheet=Image.new('RGB',(1050,len(chosen)*150),(32,40,46))
    graph=bpy.context.evaluated_depsgraph_get()
    scales={}
    # 兩版骨架的同格包圍盒取聯集，倒下與抬頭都不可切到。
    peer=D.parent/('r2ref' if D.name=='r6' else 'r6')
    if not (bake or resting) and D.name in ('r2ref','r6'):
        other=json.load(gzip.open(peer/(sp+'Mesh.gz')))
        poses=json.load(gzip.open(peer/(sp+'Frames.gz')))['samples']
        pts=np.array(other['position']).reshape(-1,3)
        idx=np.array(other['skinIndex']).reshape(-1,4)
        wt=np.array(other['skinWeight']).reshape(-1,4)
        weighted=np.column_stack((pts,np.ones(len(pts))))[:,None,:]*(wt/wt.sum(axis=1)[:,None])[:,:,None]
    # 以實際綁定逆矩陣重建骨頭的變形，包含模型父節點縮放
    for row,(key,i) in enumerate(chosen.items()):
        mm={n:Matrix([m[x:x+4] for x in range(0,16,4)]).transposed() for (n,_,_),m in zip(mesh['bones'],data['samples'][i])}
        for b in pb:
            rest=b.bone.matrix_local
            delta=mm[b.name]
            if b.parent:delta=mm[b.parent.name].inverted()@delta
            b.matrix_basis=rest.inverted()@delta@rest
        graph.update()
        if resting:
            if key in ('sniff','idle','lie'):sculpt(sp,key,rig,mm,restClips)
            continue
        if bake:
            if key in ('sniff','hit','idle','tiger_swipe_strike','lie'):
                bake_pose(sp,key,rig,body,mm,library)
                if key=="sniff" and sp=="ibex" and "--graze" in sys.argv:graze_neck(rig)
            continue
        obj=body.evaluated_get(graph)
        vs=np.empty(len(xyz)*3,dtype=np.float32)
        obj.data.vertices.foreach_get('co',vs)
        vs=vs.reshape(-1,3)
        # 五視角用同一骨架，正反對照沿用基準版的構圖
        limits=vs
        if not (bake or resting) and D.name in ('r2ref','r6'):
            matrices=np.array(poses[i]).reshape(-1,4,4)
            limits=np.concatenate((vs,np.einsum('ijk,ijkm->im',weighted,matrices[idx,:,:3])))
        a,b,c=vs[tris.T]
        normal=np.cross(b-a,c-a)
        normal/=np.maximum(1e-8,np.linalg.norm(normal,axis=1))[:,None]
        for col,(h,v,z,sgn) in enumerate([(0,1,2,1),(0,1,2,-1),(2,1,0,-1),(2,1,0,1),(0,2,1,1)]):
            id=key+str(col)
            x,y=limits[:,h]*sgn,limits[:,v]
            scale=min(184/(max(x)-min(x)),117/(max(y)-min(y)))
            cx,cy=(max(x)+min(x))/2,(max(y)+min(y))/2
            scales[id]=[float(u) for u in (scale,cx,cy)]
            ref=D.parent/'base'/(sp+'.json')
            if D.name=='post' and ref.exists():scale,cx,cy=json.loads(ref.read_text())[id]
            x,y=vs[:,h]*sgn,vs[:,v]
            tile=Image.new('RGB',(210,150),(33,43,48))
            pen=ImageDraw.Draw(tile)
            xy=np.column_stack((105+(x-cx)*scale,81-(y-cy)*scale))
            if v==1:pen.line((0,81+cy*scale,210,81+cy*scale),fill='#668080')
            shade=np.clip(104+106*normal[:,v]+66*normal[:,z]*sgn-30*normal[:,h]*sgn,56,247).astype(int)
            depth=vs[:,z][tris].mean(axis=1)*sgn
            # 依三角形繞序剔除背面
            vis=np.nonzero(normal[:,z]*sgn>0)[0]
            pts=xy[tris[vis[np.argsort(depth[vis])]]].reshape(-1,6).tolist()
            for t,s in zip(pts,shade[vis[np.argsort(depth[vis])]].tolist()):
                pen.polygon(t,(s,int(s*.94),int(s*.82)))
            pen.text((3,1),(key+' '+i if col==0 else ['','back','left','right','top'][col]),font=font,fill='#a4ddd4')
            sheet.paste(tile,(210*col,150*row))
    if bake or resting:continue
    (D/(sp+'.json')).write_text(json.dumps(scales))
    sheet.save(D/(sp+'.jpg'),quality=86)
    print(sp,chosen,flush=True)

if bake:
    module=Path(__file__).resolve().parents[3]/'animation'/'pose_clips.mjs'
    module.write_text('// Blender 烘焙。每列為四元數 xyzw × 10000，每段正規化為 32 個間隔。\nexport default {\n'+''.join('  '+json.dumps(k)+': '+json.dumps(v,separators=(',',':'))+',\n' for k,v in library.items())+'}\n')

if paint:
    module=Path(__file__).resolve().parents[3]/'animation'/'belly_weights.mjs'
    module.write_text('// Blender 腹側局部分權。每筆依序為頂點編號、四骨索引及四個 byte 權重。\nexport default '+json.dumps(patches,separators=(',',':'))+'\n')

if resting:
    module=Path(__file__).resolve().parents[3]/'animation'/'rest_clips.mjs'
    module.write_text('// Blender 烘焙的肩頸放鬆、聞地與側倒。\nexport default '+json.dumps(restClips,separators=(',',':'))+'\n')
