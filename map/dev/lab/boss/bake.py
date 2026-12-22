"""blender -b -t 2 --factory-startup -P map/dev/lab/boss/bake.py -- 暫存目錄
先執行 skin.mjs。直接保留 Meshy 的 Y 上、Z 前座標。只烘焙骨架局部旋轉，不輸出根位移。
"""
import bpy,json,sys
from mathutils import Vector, Quaternion
from pathlib import Path
out=Path(sys.argv[-1])
tracks={}
for sp in ('lynx','marsh'):
    j=json.loads((out/(sp+'.json')).read_text())
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc=bpy.context.scene
    sc.render.fps=30
    def add(name,data):
        ob=bpy.data.objects.new(name,data)
        sc.collection.objects.link(ob)
        return ob
    rig=add(sp,bpy.data.armatures.new('Meshy'))
    bpy.context.view_layer.objects.active=rig
    bpy.ops.object.mode_set(mode='EDIT')
    bones=rig.data.edit_bones
    for name,parent,pt in j['bones']:
        b=bones.new(name)
        b.head=Vector(pt)
        b.tail=b.head+Vector((0,.04,0))
    for name,parent,pt in j['bones']:
        if parent:bones[name].parent=bones[parent]
    bpy.ops.object.mode_set(mode='POSE')
    cat=sp=='lynx'
    pb=rig.pose.bones
    duration=87 if cat else 48
    names=[]
    def curve(bone,axis,keys):
        names.append(bone)
        b=pb[bone]
        b.rotation_mode='QUATERNION'
        for t,a in keys:
            b.rotation_quaternion=Quaternion({'X':(1,0,0),'Y':(0,1,0),'Z':(0,0,1)}[axis],a)
            b.keyframe_insert('rotation_quaternion',frame=t)
    if cat:
        # 落地先壓胸，再昂首，右爪由離地、前伸到拖回。腕關節 IK 不拉長骨架。
        curve('chest','X',[(0,0),(13,.08),(22,.14),(29,0),(53,0),(63,.046),(77,0),(87,0)])
        curve('head','Y',[(0,0),(50,0),(65,-.15),(78,0),(87,0)])
        curve('earR','Z',[(0,0),(18,.19),(30,0),(60,.12),(81,0),(87,0)])
        # Meshy 的骨軸沿 Y，實際前臂卻往 -Y。以肩、肘、腕的真實樞紐做二節逆解。
        limb=['frontUprR','frontLegR_03','frontHorselinkR']
        names.extend(limb)
        shoulder,elbow,wrist=[pb[n].bone.head_local for n in limb]
        upper,lower=elbow-shoulder,wrist-elbow
        for t,h,z in [(0,0,0),(48,0,0),(55,.054,.069),(60,.04,.111),(63,.012,.056),(68,.004,-.039),(73,.028,-.026),(80,0,0),(87,0,0)]:
            reach=wrist+Vector((0,h,z))-shoulder
            length=min(reach.length,upper.length+lower.length-.0001)
            axis=reach.normalized()
            mid=(upper.length_squared+length**2-lower.length_squared)/(2*length)
            bend=Vector((0,axis.z,-axis.y)).normalized()
            a=axis*mid+bend*max(0,upper.length_squared-mid**2)**.5
            b=axis*length-a
            q=upper.rotation_difference(a)
            r=lower.rotation_difference(b)
            for n,rot in zip(limb,[q,q.inverted()@r,r.inverted()]):
                pb[n].rotation_quaternion=rot.normalized()
                pb[n].keyframe_insert('rotation_quaternion',frame=t)
    else:
        curve('head','Y',[(0,0),(3,-.09),(8,.21),(14,-.24),(19,.205),(24,-.166),(30,.094),(36,-.042),(41,0),(48,0)])
        curve('chest','Z',[(0,0),(5,.035),(10,-.075),(16,.086),(21,-.078),(26,.063),(32,-.036),(38,.022),(45,0),(48,0)])
        curve('spine_03','Z',[(0,0),(7,.022),(12,-.046),(18,.05),(23,-.043),(28,.032),(34,-.017),(42,0),(48,0)])
    bpy.ops.object.mode_set(mode='OBJECT')
    mesh=bpy.data.meshes.new('原蒙皮')
    body=add('body',mesh)
    ix=j['index']
    mesh.from_pydata(j['position'],[],list(zip(ix[::3],ix[1::3],ix[2::3])))
    groups=[body.vertex_groups.new(name=n) for n,_,_ in j['bones']]
    for i,(ids,weights) in enumerate(zip(j['skinIndex'],j['skinWeight'])):
        for k,w in zip(ids,weights):
            if w:groups[int(k)].add([i],w,'REPLACE')
    body.modifiers.new('骨架','ARMATURE').object=rig
    values={n:[] for n in names}
    for f in range(duration+1):
        sc.frame_set(f)
        for n in names:
            b=pb[n]
            q=(b.parent.matrix.inverted()@b.matrix).to_quaternion()
            if q.w<0:q.negate()
            values[n].extend(round(v,6) for v in (q.x,q.y,q.z,q.w))
        if f==(60 if cat else 14):
            ob=body.evaluated_get(bpy.context.evaluated_depsgraph_get())
            (out/(sp+'-pose.json')).write_text(json.dumps([list(v.co) for v in ob.data.vertices]))
    times=[round(i/30,6) for i in range(duration+1)]
    tracks[sp]=dict(name=sp+'_intro',duration=duration/30,tracks=[dict(name=n+'.quaternion',type='quaternion',times=times,values=v) for n,v in values.items()])
    print(sp,len(mesh.vertices),{k:round(max(map(abs,v[::4])),3) for k,v in values.items()})
Path('map/dev/animation/boss_clips.mjs').write_text('// 由 dev/lab/boss/bake.py 匯出，Three.js AnimationClip 格式。\nexport default '+json.dumps(tracks,separators=(',',':'))+'\n')
