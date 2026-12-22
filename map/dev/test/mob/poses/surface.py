"""綁定邊長與承重篩查。腳底 5 cm 內接地，肩髖中點只作靜態支撐的代理量。"""
import json,gzip,sys
from pathlib import Path
import numpy as np
from scipy.spatial import ConvexHull
for path in Path(sys.argv[1]).glob('*Frames.gz'):
    sp=path.stem[:-6]
    j=json.load(gzip.open(path.parent/(sp+'Mesh.gz')))
    d=json.load(gzip.open(path))
    xyz=np.array(j['position']).reshape(-1,3)
    ix=np.array(j['skinIndex']).reshape(-1,4)
    wt=np.array(j['skinWeight']).reshape(-1,4)
    wt=wt/wt.sum(axis=1)[:,None]
    main=ix[np.arange(len(xyz)),wt.argmax(axis=1)]
    parts=np.array([j['bones'][k][0] for k in main])
    mask=np.array([any(s in n for s in ['Toe','Horselink','Foot']) for n in parts])
    wxyz=np.column_stack((xyz,np.ones(len(xyz))))[:,None,:]*wt[:,:,None]
    a,b,c=np.array(j['ix']).reshape(-1,3).T
    a,b=np.concatenate((a,b,c)),np.concatenate((b,c,a))
    length=np.linalg.norm(xyz[a]-xyz[b],axis=1)
    sel=length>.012*np.ptp(xyz,axis=0).max()
    a,b,length=a[sel],b[sel],length[sel]
    strain=[];balance=[];ground=[]
    for frame,ms in d['samples'].items():
        i=int(frame);row=d['rows'][i-1]
        mats=np.array(ms).reshape(-1,4,4)
        vs=np.einsum('ijk,ijkm->im',wxyz,mats[ix,:,:3])
        factor=np.linalg.norm(mats[0,0,:3])
        ratio=np.linalg.norm(vs[a]-vs[b],axis=1)/length/factor
        worst=ratio.argmax()
        strain.append((round(float(ratio[worst]),2),i,str(parts[a[worst]]),str(parts[b[worst]])))
        ground.append((round(float(vs[:,1].min())*1000),i,str(parts[vs[:,1].argmin()])))
        if row[0] not in ('idle','sniff'):continue
        pts=vs[mask & (vs[:,1]<.05)][:,[0,2]]
        if len(pts)<3:continue
        center=(np.array(row[6]['chest'])+np.array(row[6]['hips']))[[0,2]]*.5
        hull=ConvexHull(pts).equations
        balance.append((round(float(max(hull[:,:2]@center+hull[:,2]))*1000),i))
    print(sp,'最長邊倍率',max(strain),'靜態支撐邊界 mm',max(balance,default=None),'最低點 mm',min(ground),'取樣',len(strain),flush=True)
