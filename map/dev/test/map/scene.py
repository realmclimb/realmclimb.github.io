"""讀取離線實際世界矩陣。X、Y 為遊戲地圖座標，第三軸海拔。"""
import numpy as np, json, collections
from pathlib import Path
class Scene:
 def __init__(self,path):
  b=np.memmap(path,'u1','r')
  a,n=map(int,np.frombuffer(b[-16:],'<f8')); self.meta=m=json.loads(b[a:a+n].tobytes())
  t={'Float32Array':'f','Uint32Array':'I'}
  z={k:np.frombuffer(b,t[typ],n,o) for k,(o,n,typ) in m['parts'].items()}
  self.g=z['G'].reshape(441,481)
  p=z['P'].reshape(-1,3);ix=z['IX'].reshape(-1,3)
  self.rows=[]; self.meshes=[]
  for o in m['items']:
   j,k=o['p'];d,e=o['ix'];v=p[j:j+k]
   if not len(v): continue
   self.add(o['key'],o['root'],v,ix[d:d+e]-j)
  self.first=len(self.rows)
  for i,key in enumerate(m['plants']):
   p=z['pg'+str(i)].reshape(-1,3);ix=z.get('pi'+str(i))
   low,high=p.min(0),p.max(0)
   corners=np.array([[x,y,h]for x in [low[0],high[0]]for y in [low[1],high[1]]for h in [low[2],high[2]]],'f')
   aa=z['pm'+str(i)].reshape(-1,4,4)
   vv=corners@aa[:,:3,:3]+aa[:,3:4,:3];vv[:,:,0]+=600;vv[:,:,2]=550-vv[:,:,2]
   for a,lo,hi in zip(aa,vv.min(1)[:,[0,2,1]],vv.max(1)[:,[0,2,1]]):
    if not a[3,3]:continue
    self.rows.append((key,-len(self.rows),lo,hi));self.meshes.append((p,ix.reshape(-1,3),a))
  self.lo,self.hi=[np.array([q[k] for q in self.rows]) for k in [2,3]]
 def mesh(self,i):
  if i<self.first:return self.meshes[i]
  p,t,a=self.meshes[i];v=p@a[:3,:3]+a[3,:3];v[:,0]+=600;v[:,2]=550-v[:,2]
  return np.ascontiguousarray(v[:,[0,2,1]]),t
 def add(self,key,root,v,ix):
  self.rows.append((key,root,v.min(0),v.max(0)));self.meshes.append((v,ix))
 def ground(self,x,y):
  u,v=np.clip(x/2.5,0,479.999),np.clip(y/2.5,0,439.999)
  i,j=u.astype(int),v.astype(int);u,v=u-i,v-j;g=self.g
  a,b,c,d=g[j,i],g[j,i+1],g[j+1,i],g[j+1,i+1]
  return np.where(u+v<=1,a+(b-a)*u+(c-a)*v,d+(c-d)*(1-u)+(b-d)*(1-v))
if __name__=='__main__':
 import sys
 s=Scene(sys.argv[1]);print(len(s.rows),s.meta['notes'][:15])
 for k in dict.fromkeys(r[0] for r in s.rows):
  ids=[i for i,r in enumerate(s.rows) if r[0]==k];a=s.hi[ids]-s.lo[ids]
  print(k,len(ids),np.round(np.median(a,axis=0),2),np.round(a.max(0),2))
