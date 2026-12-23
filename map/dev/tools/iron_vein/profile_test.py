import numpy as np
def raster(tri,x,y,px,extent):
    X,Y=extent
    G=np.full((Y,X),-10.)
    t=tri.copy()
    t[:,:,:2]=(t[:,:,:2]-[x,y])/px
    for v in t:
        a,b,c=v;u=b-a;w=c-a;det=u[0]*w[1]-u[1]*w[0]
        if abs(det)<1e-9:continue
        i,j=np.maximum(np.ceil(v[:,:2].min(0)).astype(int),0)
        r,s=np.minimum(np.floor(v[:,:2].max(0)).astype(int),[X-1,Y-1])
        if i>r or j>s:continue
        q,p=np.ogrid[j:s+1,i:r+1]
        e=((p-a[0])*w[1]-(q-a[1])*w[0])/det
        f=((q-a[1])*u[0]-(p-a[0])*u[1])/det
        m=(e>=-1e-9)&(f>=-1e-9)&(e+f<1.000000001)
        cell=G[j:s+1,i:r+1];val=a[2]+e*u[2]+f*w[2]
        cell[m]=np.maximum(cell[m],val[m])
    return G
