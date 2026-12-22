"""在真實姿勢的父骨座標擺動作。保留原片的髖、脊椎與足底動畫。"""
import bpy
from mathutils import Euler,Quaternion

def bake_pose(sp,key,rig,body,mm,library):
    pb=rig.pose.bones
    scene=bpy.context.scene
    scene.render.fps=60
    def track(name,keys):
        b=pb[name]
        basis=b.matrix_basis.copy()
        parent=mm[b.parent.name].to_quaternion()
        q0=b.rotation_quaternion.copy()
        for frame,x,y,z in [(0,0,0,0),*keys,(32,0,0,0)]:
            delta=Euler((x,y,z),'YXZ').to_quaternion()
            b.rotation_quaternion=parent.inverted()@delta@parent@q0
            b.keyframe_insert('rotation_quaternion',frame=frame)
        values=[]
        for t in range(33):
            scene.frame_set(t)
            local=b.rotation_quaternion.normalized()@q0.inverted()
            q=parent@local@parent.inverted()
            if q.w<0:q.negate()
            values.extend(round(v*10000) for v in (q.x,q.y,q.z,q.w))
            if t in (8,16,24):
                evaluated=body.evaluated_get(bpy.context.evaluated_depsgraph_get())
                assert len(evaluated.data.vertices)>9000
        library.setdefault(sp+'_'+key,{})[name]=values
        rig.animation_data_clear()
        b.matrix_basis=basis
    if key=='sniff' and sp in ('wolf','boar'):
        # 肩端先探，鼻尖稍後掃兩次，短頸的野豬多由頸根帶動。
        pig=sp=='boar'
        track('neck_01' if pig else 'neck1',[(4,.035,.01,0),(11,.23 if pig else .17,-.035,0),(17,.2,-.025,.02),(22,.23,.055,0),(28,.04,.025,0)])
        track('neck1' if pig else 'neck2',[(6,.04,0,0),(12,.16,.04,.015),(15,.09,.025,0),(19,.15,-.03,0),(25,.05,0,0)])
        track('head',[(8,.025,.015,.03),(12,.06,-.03,0),(16,-.018,-.075,.03),(20,.045,.035,-.04),(25,-.04,.06,0)])
    if key=='hit' and sp in ('wolf','boar','lynx'):
        # 頭晚於胸部回彈，兩側沒有完全對稱。
        track('head',[(3,.035,0,0),(8,.112,-.055,-.065),(14,.06,-.075,-.038),(24,-.025,.02,.015)])
    if key=='idle' and sp in ('deer','ibex','lynx'):
        track('earL',[(4,0,0,0),(6,-.16,.09,.14),(9,.04,0,0),(12,0,0,0)])
        track('earR',[(13,0,0,0),(16,-.11,-.08,-.12),(19,.015,0,0),(23,0,0,0)])
    if key=='tiger_swipe_strike':
        track('neck_01',[(3,.01,.03,0),(8,.025,.12,-.03),(16,.01,.02,0),(24,-.01,-.10,.015),(30,0,-.01,0)])
