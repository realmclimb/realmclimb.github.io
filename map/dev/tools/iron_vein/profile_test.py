from verify import *
def limits(t,a,b):
    # Maximum projected extent per scanline, linear triangle edge intersections.
    l=np.full(3401,-9.)
    t=t*np.array([1,1,1])
    for i in range(3):
        p=t[:,i];q=t[:,(i+1)%3]
        for x,y in zip(np.where((p[:,a]<q[:,a])[:,None],p,q),np.where((p[:,a]<q[:,a])[:,None],q,p)):
            if x[a]==y[a]:continue
            j=int(np.ceil(x[a]*1000))+1700;k=int(np.floor(y[a]*1000))+1701
            h=x[b]+((np.arange(j,k)-1700)*.001-x[a])*(y[b]-x[b])/(y[a]-x[a])
            l[j:k]=np.maximum(l[j:k],h)
    return l
def outline(t,u):
    result={}
    for a,b in [(0,1),(2,1),(1,2),(1,0),(0,2),(2,0)]:
        for s in [-1,1]:
            v=np.ones(3);v[b]=s
            r=limits(t*v,a,b);m=limits(u*v,a,b)
            gap=np.maximum(0,m-r)
            if b==1 and s<0:continue
            result[str((a,b,s))]=round(float(gap.max()),4)
    return result
if __name__=='__main__':
    for s in ['','m','f']:
        t=load('VN1'+s);u=load('VN1o'+s)
        print(s,outline(t,u),flush=True)
