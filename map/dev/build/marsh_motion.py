"""從 art/marsh-beast 的原始目錄烘焙八段動作，使用 numpy 與 scipy。"""
import sys
import numpy as np,json,base64
from scipy.spatial.transform import Rotation
from pathlib import Path
path=Path(sys.argv[1])
m=json.load(open(path/'marsh.json'));nodes=m['nodes'];sk=m['skins'][0]
buf=base64.b64decode(m['buffers'][0]['uri'].split(',')[1])
def val(i):
 a=m['accessors'][i];v=m['bufferViews'][a['bufferView']]
 return np.frombuffer(buf,{5126:'f4',5123:'u2',5121:'u1'}[a['componentType']],offset=v['byteOffset'],count=a['count']*{'MAT4':16,'VEC3':3,'VEC4':4}[a['type']]).reshape(a['count'],-1)
V,J,W,B=val(0),val(4),val(5)/255,val(8).reshape(-1,4,4).transpose(0,2,1)
k=2.55*1.45/np.ptp(V[:,2]);g=-V[:,1].min()
P=np.c_[V,np.ones(len(V))]
nose=V[:,2]>.75;foot=(V[:,1]<-.29)&(V[:,2]<.7)
def mesh(a):
 tr={t['name']:np.array(t['values']).reshape(len(t['times']),-1) for t in a['tracks']}
 l=len(tr['root.position'])
 mats={}
 def go(i,M):
  n=nodes[i];key=n['name'].replace('.','')
  local=np.repeat(np.eye(4)[None,:,:],l,axis=0)
  local[:,:3,3]=tr.get(key+'.position',n.get('translation',[0,0,0]))
  local[:,:3,:3]=Rotation.from_quat(tr[key+'.quaternion']).as_matrix()
  mats[i]=M@local
  for j in n.get('children',[]):go(j,mats[i])
 go(1,np.eye(4))
 world=np.stack([mats[i] for i in sk['joints']],1)
 bones=world@B
 r=np.zeros((l,len(V),3))
 for i in range(len(sk["joints"])):
  ids,slots=np.where(J==i)
  q=(bones[:,i,:3]@P[ids].T).transpose(0,2,1)
  if len(slots):r[:,ids]+=q*W[ids,slots][None,:,None]
 return (r+[0,g,0])*k
def fix(id):
 a=json.load(open(path/('marsh_croc_'+id+'.json')));a['name']='marsh_'+id
 for tr in a['tracks']:
  if tr['name']=='root.position':
   v=np.array(tr['values']).reshape(-1,3)
   if id=='lunge':v[:,2]=nodes[1]['translation'][2]
   tr['values']=v.flatten().tolist()
  if tr['name'] in ('neck1.quaternion','head.quaternion'):
   t=np.array(tr['times'])
   # 抬起吻端，讓預警低於待機。保留每幀的甩頭與側傾。
   ang=np.ones_like(t)*6
   if id=='warn':ang=np.interp(t,[0,.34,1.19,1.4],[6,3,3,6])
   if id=='walk':ang[:]=6
   if id=='lunge':ang=np.interp(t,[0,.38,.75,.90,1.12,1.48,2.3],[6,5,5,5,2,6,6])
   if id=='emerge':ang=np.interp(t,[0,.34,.6,1,1.5,2],[12,34,30,14,6,6])
   if id=='death':ang=np.interp(t,[0,.6,1,2.4],[6,5,6,6])
   rot=Rotation.from_quat(np.array(tr['values']).reshape(-1,4))
   tr['values']=(Rotation.from_euler('x',-ang[:,None]*(.77 if tr['name'].startswith('neck') else .23),degrees=True)*rot).as_quat().flatten().tolist()
  tr['values']=[round(v,6) for v in tr['values']]
  tr['times']=[round(v,6) for v in tr['times']]
 # 骨盆離地，同時保留掌底原有接地。
 R=mesh(a)
 t=np.array(a['tracks'][0]['times'])
 delta=np.maximum(0,.028-R[:,(V[:,2]<.5)&(abs(V[:,0])<.16),1].min(1))/k
 tr=next(t for t in a['tracks'] if t['name']=='root.position')
 P0=np.array(tr['values']).reshape(-1,3);P0[:,1]+=delta
 tr['values']=P0.round(6).flatten().tolist()
 for n in nodes:
  if not n.get('name','').startswith(('frontUpr','rearUpr')):continue
  v=np.tile(n['translation'],(len(t),1));v[:,1]-=delta
  a['tracks'].append(dict(type='vector',name=n['name'].replace('.','')+'.position',times=t.tolist(),values=v.round(6).flatten().tolist()))
 neck=next(n for n in nodes if n.get('name')=='neck1')
 tr=next(t for t in a['tracks'] if t['name']=='neck1.quaternion')
 t=np.array(tr['times']);v=np.tile(neck['translation'],(len(t),1))
 R=mesh(a)
 low=R[:,V[:,2]>.54,1].min(1)
 goal=np.ones_like(t)*.17
 if id=='warn':goal=np.interp(t,[0,.38,1.2,1.4],[.17,.03,.03,.17])
 if id=='lunge':goal=np.interp(t,[0,.38,.82,1.12,1.5,2.3],[.17,.03,.03,.26,.1,.17])
 if id=='emerge':goal=np.interp(t,[0,.35,.65,1.1,1.6,2],[.05,.33,.31,.20,.14,.17])
 if id=='death':goal=np.interp(t,[0,.25,.9,2.4],[.17,.22,.01,.01])
 if id=='walk':goal[:]=.18
 if id=='hit':goal=np.interp(t,[0,.28,1],[.17,.24,.17])
 v[:,1]+=(goal-low)/k
 a['tracks'].append(dict(type='vector',name='neck1.position',times=t.tolist(),values=v.round(6).flatten().tolist()))
 return a
if __name__=='__main__':
 result={}
 for p in sorted(path.glob('marsh_croc_*.json')):
  id=p.stem[11:];c=fix(id);R=mesh(c)
  b=R[:,nose,1].min(1)
  print(id,'ground',round(R[:,:,1].min(),3),'nose',round(b.min(),3),round(b.max(),3),'at .2',b[::6].round(2))
  result[id]=c
 assert len(result)==8
 dest=Path(sys.argv[2]) if len(sys.argv)>2 else Path(__file__).resolve().parents[2]/'g/marsh_moves.json'
 dest.write_text(json.dumps(result,separators=(',',':'))+'\n')
