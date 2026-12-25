"""把 one.py 解好的段落寫回武器資料。每次都從原檔（tmp/p10/bin0）重組，只改兩臂八根骨，武器座標不動。
用法：apply.py 組,…  [--skip=組:動作,…]"""
import sys,glob,os,json,re,hashlib,numpy as np
from rows import A,P,TR,tracks
skip=set(next((a[7:] for a in sys.argv if a.startswith('--skip=')),'').split(','));T=tracks();src=open(TR,encoding='utf8').read()
for s in sys.argv[1].split(','):
  t=T[s];w=34+7*len(t['gear']);d=np.fromfile(P+f'bin0/{s}.bin','<i2');n0=len(d);k=0
  assert hashlib.sha256(d.tobytes()).hexdigest()[:10]==json.loads(open(P+'bin0/weapon_tracks.mjs',encoding='utf8').read().split('export const tracks = ')[1])[s]['v'],'v 算法'
  for f in sorted(glob.glob(P+f'fix/{s}_*.npz')):
    c=os.path.basename(f)[len(s)+1:-4]
    if f'{s}:{c}' in skip:continue
    q=np.load(f)['q'];a,n=t['ranges']['up:'+c];assert len(q)==n+1
    B=d[a*w:(a+n+1)*w].reshape(-1,w);b=json.loads(str(np.load(f)['info']))['後']
    for h in(0,1):   # 解完武器估算仍埋進身體 5 毫米以上的那隻手，保留原版（播放時的讓開會處理）；弓、法杖兩手有關聯，要留就整段留
      bad=any(v>5 for x,v in b.items() if x.startswith('武穿' if s[:2]!='sh' else f'武穿{h}'))
      if bad:print('  保留原版',s,c,'兩手' if s[:2]!='sh' else '左右'[h]);continue
      B[:,16*h:16*h+16]=np.round(q[:,16*h:16*h+16]*16000).clip(-32767,32767)
    k+=1
  assert len(d)==n0;v=hashlib.sha256(d.tobytes()).hexdigest()[:10];old=t['v'];assert src.count(old)==1;src=src.replace(old,v);d.tofile(A+f'weapons/{s}.bin');print(s,k,'段',old,'→',v)
open(TR,'w',encoding='utf8',newline='').write(src)
