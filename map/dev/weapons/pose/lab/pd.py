import sys
from rows import *
s,scn,cl=sys.argv[1:4];S=Set(s,'t2');ix=S.ix;t=S.I['tags'];pr=['Spine2']+[KEYS[k] for k in range(3)]
q0=S.rows('up:'+cl)
for i,x in enumerate(t):
  if x[0]!=scn or x[1]!=cl:continue
  u=min(x[2],1)*(len(q0)-1);a=int(min(u,len(q0)-2));f=u-a;q=q0[a]*(1-f)+q0[a+1]*f;M=unit(S.mats(np.array([i]))[:,:S.nb+len(S.t['gear'])])[0];o=[]
  for h,sd in enumerate(('Left','Right')):
    C=M[ix['Spine2']]
    for k in range(4):
      p=M[ix['Spine2']] if k==0 else M[ix[sd+KEYS[k-1]]];L=np.linalg.inv(p)@M[ix[sd+KEYS[k]]];o.append(round(float(np.degrees(np.arccos(np.clip((np.trace(L[:3,:3].T@q2m(q[16*h+4*k:16*h+4*k+4]))-1)/2,-1,1))))))
  # 左掌到杖軸
  g=M[S.nb];p=np.linalg.inv(g)@(M[ix['LeftHand']]@np.array([.046,.084,-.017,1]));print(i,round(x[2],2),'左',o[:4],'右',o[4:],'左掌離杖軸cm',round(float(np.hypot(p[0],p[1]))*100,1),'沿杖',round(float(p[2]),2))
