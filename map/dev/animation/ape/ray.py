from rig import *
def cast(O,Dv,V=V0,F=None):
    """O:(n,3) Dv:(3,) → 最近交點 t、三角、重心"""
    F=TRI if F is None else F;A,B,C=V[F[:,0]],V[F[:,1]],V[F[:,2]];e1,e2=B-A,C-A;h=np.cross(Dv,e2);a=(e1*h).sum(1);ok=np.abs(a)>1e-12;f=np.where(ok,1/np.where(ok,a,1),0);T=np.full(len(O),np.inf);I=np.full(len(O),-1);BC=np.zeros((len(O),3))
    for i,o in enumerate(O):
        s=o-A;u=f*(s*h).sum(1);q=np.cross(s,e1);v=f*(q@Dv);t=f*(e2*q).sum(1);m=ok&(u>=0)&(v>=0)&(u+v<=1)&(t>1e-6)
        if m.any():j=np.where(m)[0][t[m].argmin()];T[i]=t[j];I[i]=j;BC[i]=(1-u[j]-v[j],u[j],v[j])
    return T,I,BC
def tex(I,BC):
    q=(UV[TRI[I]]*BC[:,:,None]).sum(1)%1*2048;return TEX[q[:,1].astype(int).clip(0,2047),q[:,0].astype(int).clip(0,2047)].astype(int)
