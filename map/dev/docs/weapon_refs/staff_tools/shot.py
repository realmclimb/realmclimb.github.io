import sys;sys.path.append("/usr/local/lib/python3.13/site-packages")
import bpy,sys,math,numpy as np
f,out=sys.argv[1],sys.argv[2];bpy.ops.wm.open_mainfile(filepath=f);sc=bpy.context.scene;o=[x for x in sc.objects if x.type=='MESH'][0]
sc.render.engine='CYCLES';sc.cycles.samples=14;sc.cycles.use_denoising=False;sc.view_settings.view_transform='Standard'
w=bpy.data.worlds.new('w');sc.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.8,.85,.95,1);w.node_tree.nodes['Background'].inputs[1].default_value=.75
l=bpy.data.lights.new('s','SUN');l.energy=2.6;l.angle=.05;lo=bpy.data.objects.new('s',l);lo.rotation_euler=(.9,.15,-.6);sc.collection.objects.link(lo)
cs=[]
import cv2
for i,(ang,zc,sz,rw,rh) in enumerate([(0,0,2.0,300,900),(-45,0,2.0,300,900),(-90,0,2.0,300,900),(180,0,2.0,300,900),(-28,.68,.66,720,900)]):
    c=bpy.data.cameras.new('c');c.type='ORTHO';c.ortho_scale=sz*(1 if rh>=rw else 1);co=bpy.data.objects.new('c',c);sc.collection.objects.link(co);a=math.radians(ang);co.location=(math.sin(a)*4+(.05 if i==4 else .1*math.cos(a)),-math.cos(a)*4,zc);co.rotation_euler=(math.pi/2,0,a);sc.camera=co
    sc.render.resolution_x=rw;sc.render.resolution_y=rh;sc.render.filepath=f'/tmp/st{i}.png';bpy.ops.render.render(write_still=True);cs.append(cv2.imread(f'/tmp/st{i}.png'))
cv2.imwrite(out,np.hstack(cs))
