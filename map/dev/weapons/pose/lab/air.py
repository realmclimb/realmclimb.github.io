"""空中段右臂重解：原本「起跳末格→空中首格」手的方向差不多，上臂卻轉到另一種解（差 95～150 度），空中一路在追。
改成從起跳末格平順接到落地首格當起點，再照同一套門檻解。左臂不動起點。用法：air.py 組"""
import sys
sys.argv=[sys.argv[0]]+sys.argv[1:]
from one import *
def sl(a,b,u):
  d=(a*b).sum(-1,keepdims=True);b=np.where(d<0,-b,b);d=abs(d).clip(0,1);w=np.arccos(d);s=np.sin(w);o=np.where(s>1e-4,(np.sin((1-u)*w)*a+np.sin(u*w)*b)/np.maximum(s,1e-9),a);return o/np.linalg.norm(o,axis=-1,keepdims=True)
for name in sys.argv[1].split(','):
  S=Set(name);F=lambda c:np.load(f'C:/realmclimb/tmp/p10/fix/{name}_{c}.npz')['q'];a=F('MH_JUMP_START')[-1];b=F('MH_JUMP_LAND')[0];s0,n=S.t['ranges']['up:MH_JUMP_AIR'];raw=S.raw.copy()
  for r in range(n+1):
    u=r/n;u=u*u*(3-2*u);row=raw[(s0+r)*S.w:(s0+r+1)*S.w]
    for k in range(4,8):
      v=sl(a[4*k:4*k+4]/np.linalg.norm(a[4*k:4*k+4]),b[4*k:4*k+4]/np.linalg.norm(b[4*k:4*k+4]),u);row[4*k:4*k+4]=np.round(v*16000)
  S.raw=raw;q,i=solve1(S,'up:MH_JUMP_AIR',500,3);np.savez(f'C:/realmclimb/tmp/p10/fix/{name}_MH_JUMP_AIR.npz',q=q,info=json.dumps(i,ensure_ascii=False))
