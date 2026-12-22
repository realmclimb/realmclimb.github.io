"""在正式蒙皮上量指定姿勢。量肩到腕相對鉛直線的夾角，關節角與臉朝向均為度。"""
from pathlib import Path
import numpy as np
import gzip,json,sys,math
for path in sys.argv[1:]:
 for sp in ('wolf','boar'):
    j=json.load(gzip.open(Path(path)/(sp+'Mesh.gz')))
    d=json.load(gzip.open(Path(path)/(sp+'Frames.gz')))
    names=[k[0] for k in j['bones']]
    p=np.array(j['position']).reshape(-1,3)
    ix=np.array(j['skinIndex']).reshape(-1,4)
    w=np.array(j['skinWeight']).reshape(-1,4)
    w=w/w.sum(axis=1)[:,None]
    pp=np.column_stack((p,np.ones(len(p))))[:,None,:]*w[:,:,None]
    a,b,c=np.array(j['ix']).reshape(-1,3).T
    nose=p[:,2]>p[:,2].max()-.055
    targets=[48,176,479,1087,1182,1267] if sp=='wolf' else [48,176,1082,1102,1177,1262]
    print(path,sp,flush=True)
    for t in targets:
        r=d['rows'][t-1]
        M=np.array(d['samples'][str(t)]).reshape(-1,4,4)
        v=np.einsum('ijk,ijkm->im',pp,M[ix,:,:3])
        pair={479:(8963,8965),1087:(9461,9471),1082:(11635,11634),1102:(10937,10938)}.get(t)
        if pair:print('同邊 mm',pair,round(np.linalg.norm(v[pair[0]]-v[pair[1]])*1000))
        limb=lambda n:np.array(r[6][n])
        def slope(side):
            u=limb(('clavicle' if sp=='boar' else 'frontUpr')+side)-limb('frontHorselink'+side)
            return round(np.degrees(np.arctan2(np.linalg.norm(u[[0,2]]),u[1])),1)
        line=np.array(r[3])-limb('chest')
        axis=limb('chest')-limb('hips')
        yaw=math.degrees(math.atan2(line[0],line[2])-math.atan2(axis[0],axis[2]))
        print(t,'吻端／鼻下／最低 mm',round(r[3][1]*1000),round(v[nose,1].min()*1000),round(v[:,1].min()*1000),'最長邊 mm',round(max(np.max(np.linalg.norm(v[u]-v[z],axis=1)) for u,z in [(a,b),(a,c),(b,c)])*1000),'前肢',float(slope('L')),float(slope('R')),'朝向',round(yaw),'尾尖',round(limb('tail_07')[1]*1000),'掌',*[round(limb(s+'Toe'+k)[1]*1000) for s in ['front','rear']for k in 'LR'],flush=True)
