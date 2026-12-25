"""nudgeup.py 上 前 右(公分) 中心相位 半寬：把世界方向的位移換成每列的胸口座標，給 gs_nudge.mjs"""
import json,sys,gzip,numpy as np
u,f_,r_,mid,half=map(float,sys.argv[1:6]);D=json.load(open('C:/realmclimb/tmp/p15/k2/cj.json',encoding='utf8'));n=[x.replace('mixamorig','') for x in D['names']];F=D['res'][0]['F']
U=[x['U'] for x in F[2:]];R=[]
for x in F[2:]:
  m=np.array(x['W'][n.index('Spine2')],float).reshape(4,4).T[:3,:3];m/=np.linalg.norm(m,axis=0);R.append(m.T@np.array([-r_,u,f_])*10)
R=np.array(R);print(np.round(R[[45,48,50]]),file=sys.stderr);json.dump([[float(np.interp(i/70,U,R[:,k])) for k in range(3)] for i in range(71)],open('C:/realmclimb/tmp/p15/k2/off.json','w'))
