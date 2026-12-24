# 葉子加四根骨（左右各前後一根）：只帶葉尖，靠近背脊的根部不動，果子不動
import os;os.environ['NOLEAF']='1'
import rig as r,numpy as np
from ape import *
c=r.TEX[(r.UV[:,1]%1*2048).astype(int),(r.UV[:,0]%1*2048).astype(int)].astype(int)
P=r.V0;gr=(c[:,1]>c[:,0]*1.02)&(c[:,1]>c[:,2]*1.3)&(P[:,1]>.95)&(P[:,2]<1.05)&(P[:,2]>-.55)&(np.arange(len(P))<r.NBODY)
# 沿網格擴散一圈，免得葉緣接縫的點顏色判錯
import collections;key={};
for i,p in enumerate(np.round(P*1e5).astype(int)):key.setdefault(tuple(p),[]).append(i)
g2=gr.copy()
for v in key.values():
    if gr[v].any():g2[v]=True
ss=lambda a,b,x:(lambda k:k*k*(3-2*k))(np.clip((x-a)/(b-a),0,1))
ax=abs(P[:,0]);w=np.where(g2,ss(.13,.34,ax),0.);print('葉點',g2.sum(),'z',P[g2,2].min().round(2),P[g2,2].max().round(2),'y',P[g2,1].min().round(2),'|x| 最大',ax[g2].max().round(2))
W=np.zeros((len(P),r.NJ+4));np.add.at(W,(np.arange(len(P))[:,None],r.JI),r.JW);back=ss(.40,.05,P[:,2])
for k,(s,b) in enumerate(((1,0),(1,1),(-1,0),(-1,1))):W[:,r.NJ+k]=w*(np.sign(P[:,0])==s)*(back if b else 1-back)*.9
W[:,:r.NJ]*=(1-W[:,r.NJ:].sum(1))[:,None]
o=np.argsort(-W,1)[:,:4];v=np.take_along_axis(W,o,1);print('丟掉',(1-v.sum(1)).max().round(3));v/=v.sum(1,keepdims=True)
z=dict(np.load('ape_mouth.npz'));z['J']=o;z['W']=v;np.savez('ape_full.npz',**z)
