"""錄影的蒙皮＋播放器算出來的戰鬥站姿 → skill_pose.py 用的角色檔。用法：skill_cap.py 錄影目錄 站姿目錄 輸出目錄
錄影目錄＝capture.py 的輸出（gs、tw、clips、moves，男女）。站姿目錄先用播放器各算一份：
  for k in gsm gsf twm twf; do FROM=架勢 FRAMES=2 node cross.mjs 錄影目錄 $k 站姿目錄/$k.json x MH_A1; done"""
import json,gzip,numpy as np,sys
SRC,STAND,OUT=sys.argv[1:4]
def stp(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
for kind,gear in(('gs',['trial-sword']),('tw',['trial-right','trial-left'])):
  for sex in'mf':
    t=json.load(gzip.open(f'{SRC}/{kind}{sex}.json.gz','rt')); c=json.load(open(f'{STAND}/{kind}{sex}.json')); F=c['res'][0]['F'][0]
    idx={n:i for i,n in enumerate(c['names'])}; W=[F['W'][idx[b.replace('mixamorig','')]] for b in t['bones']]
    if kind=='tw':
        for m in t['meshes']:
            if m['name']=='TW1':
                L=np.array(m['local']).reshape(4,4).T; p=np.array(m['pos']).reshape(-1,3)@L[:3,:3].T+L[:3,3]; z=p[:,2].copy(); h=1.26+.36*(1-stp(-.074,-.056,z)); u=stp(.088,.102,z)
                p[:,0]*=h+(1.45-h)*u; p[:,1]*=h+(1.5-h)*u; p[:,2]=np.where(z>.1,.1+(z-.1)*1.154,z); m['pos']=p.round(6).ravel().tolist(); m['local']=np.eye(4).ravel().tolist()
    I=np.eye(4).ravel().tolist()
    out=dict(bones=t['bones'],parents=t['parents'],parentW=I,frames=[dict(s='ready',W=W,L=[[0]*10]*len(W),gear=dict(zip(gear,F['G'])))],meshes=t['meshes'])
    json.dump(out,gzip.open(f'{OUT}/{kind}{sex}.json.gz','wt',compresslevel=3))
    for m in t['meshes']:
        if m['name'] in('GS1','TW1'):
            L=np.array(m['local']).reshape(4,4).T; p=np.array(m['pos']).reshape(-1,3)@L[:3,:3].T+L[:3,3]; print(kind,sex,m['name'],p.min(0).round(3),p.max(0).round(3))
