"""在待機與側倒的蒙皮原姿勢上建立胸椎、頸部和尾部曲線，採等時間重取樣。"""
import bpy
from mathutils import Euler

def sculpt(sp,key,rig,mm,lib):
    pig=sp=='boar'
    def bake(n,poses):
        b=rig.pose.bones[n]
        keep=b.matrix_basis.copy()
        q0=b.rotation_quaternion.copy()
        parent=mm[b.parent.name].to_quaternion()
        for frame,angle in poses:
            b.rotation_quaternion=parent.inverted()@Euler(angle,'YXZ').to_quaternion()@parent@q0
            b.keyframe_insert('rotation_quaternion',frame=frame)
        result=[]
        for i in range(33):
            bpy.context.scene.frame_set(i)
            delta=parent@b.rotation_quaternion.normalized()@q0.inverted()@parent.inverted()
            if delta.w<0:delta.negate()
            result.extend(round(x*10000) for x in (delta.x,delta.y,delta.z,delta.w))
        lib.setdefault(sp+'_'+key,{})[n]=result
        rig.animation_data_clear()
        b.matrix_basis=keep
    if key=='idle':
        for name,angle in [('spine2',-.105 if pig else -.146),('neck_01' if pig else 'neck1',-.16 if pig else -.18),('head',.012 if pig else .09)]:
            bake(name,[(0,(0,0,0)),(14,(angle*.39,0,0)),(32,(angle,0,0))])
    if key=='sniff':
        # 先放鬆肩胛，鼻子連聞兩下後微抬頭偏看，再低頭確認。
        for name,angle,lag in [('spine2',.34 if pig else .32,0),('neck_01' if pig else 'neck1',.31 if pig else .12,1),('neck1' if pig else 'neck2',.24 if pig else .095,1),('head',.28 if pig else .052,2)]:
            keys=[(0,0,0),(5,.29,0),(9,1,-.03),(12,.92,-.01),(15,1,.022),(19,.65,.13),(23,1,-.015),(26,.97,0),(32,0,0)]
            bake(name,[(i+(lag if i not in (0,32) else 0),(v*angle,yaw*lag*.38,lag*yaw*.13)) for i,v,yaw in keys])
    if key=='lie' and pig:
        # 以躺姿右側在上的方向為基準，執行時取實際在上方的那側。
        for n,r in [('frontLwrR',.19),('frontHorselinkR',-.39),('rearLwrR',-.33),('rearHorselinkR',.35)]:
            bake(n,[(0,(0,0,0)),(10,(r*.18,0,0)),(23,(r,0,0)),(32,(r*.92,0,0))])
