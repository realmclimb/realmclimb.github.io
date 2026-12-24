from ray import *
yaw,pit=np.radians(42),np.radians(-32);d=np.array([np.sin(yaw)*np.cos(pit),np.sin(pit),np.cos(yaw)*np.cos(pit)]);r=np.array([np.cos(yaw),0,-np.sin(yaw)]);u=np.cross(d,r)   # d 指向相機
c0=np.array([.22,1.33,1.72]);nu,nv=90,60;gu=np.linspace(-.20,.06,nu);gv=np.linspace(-.16,.06,nv);G=c0+d*.6+gu[None,:,None]*r+gv[:,None,None]*u
near=np.where((np.abs(V0[TRI].mean(1)-c0)<.35).all(1))[0];T,I,B=cast(G.reshape(-1,3),-d,F=TRI[near]);I=near[I];C=tex(I,B);P=G.reshape(-1,3)-d*T[:,None]
np.savez('eye_ray.npz',P=P.reshape(nv,nu,3),C=C.reshape(nv,nu,3),d=d,r=r,u=u,gu=gu,gv=gv)
C=C.reshape(nv,nu,3);w=(C.min(2)>150)&(C.max(2)-C.min(2)<55);y=(C[...,0]>140)&(C[...,2]<90)&(C[...,1]>85);k=C.max(2)<42;m=w|y
for v in range(nv-1,-1,-2):print(''.join('W' if w[v,x] else 'Y' if y[v,x] else 'K' if k[v,x] else 'd' if C[v,x].max()<95 else '.' for x in range(nu)))
