from form import *
def reduced(p,f,budget):
    if len(f)>budget:
        for exponent in (10,9,8,7,11,6):
            v,g=fs.simplify(p.copy(),f.copy(),target_count=budget,agg=exponent)
            _,idx,num=np.unique(np.sort(g,1),axis=0,return_index=True,return_counts=True)
            tri=g[idx[num==1]]
            edges=np.concatenate([tri[:,[i,(i+1)%3]] for i in range(3)])
            if len(tri)<=budget and len(tri) and np.max(np.unique(np.sort(edges,1),axis=0,return_counts=True)[1])==2:
                return v[tri]
        raise ValueError(budget)
    _,indices,counts=np.unique(np.sort(f,1),axis=0,return_index=True,return_counts=True)
    # A collapsed fin yields two coincident opposite triangles.
    return p[f[indices[counts==1]]]
def anchor_depressions(tri):
    # Preserve authored cavity floors when reduction spans across a seam.
    for U,V in sites:
        point=np.array([(U-330)*3.2/630,(345-V)*1.55/329,datum(V)-.198])
        a,b,c=tri.transpose(1,0,2);d=b-a;e=c-a
        det=d[:,0]*e[:,1]-e[:,0]*d[:,1]
        det[abs(det)<1e-10]=np.nan
        x,y,z=point
        u=((x-a[:,0])*e[:,1]-(y-a[:,1])*e[:,0])/det
        v=((y-a[:,1])*d[:,0]-(x-a[:,0])*d[:,1])/det
        q=np.where((u>=0)&(v>=0)&(u+v<=1),a[:,2]+u*d[:,2]+v*e[:,2],-10.)
        j=q.argmax()
        if q[j]-z>.032:
            new=np.array([[a[j],b[j],point],[b[j],c[j],point],[c[j],a[j],point]])
            tri=np.concatenate([tri[:j],tri[j+1:],new])
    return tri

def norm(x):return x/np.maximum(1e-9,np.linalg.norm(x,axis=-1,keepdims=True))
def uv(tri,kind):
    x,y,z=tri.transpose(2,0,1)
    u=x*630/3.2+330;v=345-y*329/1.55
    if kind=='body':
        normals=norm(np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]))
        cx=u.mean(1);cy=v.mean(1)
        top=np.interp(cx,*zip(*outline))
        side=(cx<19)|(cx>641)|(cy<=top+1.8)|(cy>350)
        # Recess walls stay on the excavated front chart, even nearly vertical.
        front=z.mean(1)>datum(cy)-.34
        side|=(~front)&(z.mean(1)>-.51+.00177*(345-np.minimum(cy,345)))
        rear=(~front)&~side
        U=np.clip(u,4,643);V=np.clip(v,5,349)
        V[rear]=np.clip(v[rear]+480,489,1000)
        # Separate planar chart on each exposed shoulder.
        for coord in [0,1]:
            mask=side&(np.argmax(abs(normals[:,:2]),axis=1)==coord)
            q=tri[mask][:,:,1-coord]
            U[mask]=848+z[mask]*157
            V[mask]=440+q*98
        return np.stack([U,V],2)/1024
    if kind=='pickup':
        # Continuous cylindrical wrap with the seam on the rear flank.
        theta=np.arctan2(x/.125,z/.092)
        seam=np.ptp(theta,axis=1)>np.pi
        theta[seam]=np.mod(theta[seam],2*np.pi)
        latitude=np.arctan2((y-.24*x)/.083,np.hypot(x/.125,z/.092))
        return np.stack([850+np.clip(theta*48,-159,158),838-99*latitude],2)/1024
    st=np.stack([np.clip(672+(u-77)*352/476,675,1020),np.clip((v-49)*247/296,4,244)],2)
    a,b,c=tri.transpose(1,0,2)
    normal=norm(np.cross(b-a,c-a))
    side=abs(normal[:,2])<.53
    st[side,0:3,0]=np.clip(745+z[side]*297,679,1014)
    st[side,0:3,1]=np.clip(700+y[side]*195,680,981)
    return st/1024
def store(name,t,k,base=None,uvs=None):
    a=np.round(t*10000).astype(np.int16)
    x,y,z=a.astype(float).transpose(1,0,2)
    valid=np.any(np.cross(y-x,z-x)!=0,1);a=a[valid]
    np.savez(cache/(name+'.npz'),p=a,uv=uvs[valid] if uvs is not None else uv(base[valid] if base is not None else a/10000.,k))
    print(name,len(a),a.min((0,1)),a.max((0,1)),flush=True)
def crags(l):
    # Independent return stones straddling the rim and bury line.
    rows=[(-1.245,.26,.39,.337,.39,.37),(-1.12,.31,-.36,.454,.45,.42),
          (-.91,.127,.70,.29,.19,.222),(-.49,.107,.769,.25,.18,.176),
          (.56,.064,.76,.24,.145,.173),(1.14,.316,.394,.42,.506,.43),
          (1.11,.31,-.35,.431,.43,.47),(.63,.139,-.68,.38,.28,.26),
          (-.55,.09,-.738,.34,.295,.194),(-.86,.625,-.057,.359,.251,.218),
          (.90,.586,-.037,.376,.282,.255),(.09,.147,-.61,.359,.335,.311)]
    for i,(x,y,z,w,h,d) in enumerate(rows):
        rng=np.random.default_rng(i+325)
        n=[4,6,9][l]
        v=[]
        for k,(r,dy) in enumerate([(.82,-1.15),(1.,.12),(.81,.76),(.53,.96)]):
            for j in range(n):
                a=j*2*np.pi/n+.29*i+rng.normal()*.04
                c,s=np.cos(a),np.sin(a)
                u=r*np.sign(c)*abs(c)**.78*rng.uniform(.92,1.02)
                t=r*np.sign(s)*abs(s)**.78*rng.uniform(.92,1.02)
                v.append([x+w*(u-.13*dy*np.sign(x)),y+h*(dy+.16*u-.06*t+rng.uniform(-.067,.067)),z+d*t])
        v=np.array(v);hull=ConvexHull(v);F=hull.simplices.copy()
        a,b,c=v[F].transpose(1,0,2)
        flip=(np.cross(b-a,c-a)*hull.equations[:,:3]).sum(1)<0
        F[flip]=F[flip,::-1]
        tri=reduced(v,F,[12,34,62][l])
        q=(tri-[x,y,z])/[w,h,d]
        a,b,c=q.transpose(1,0,2)
        n=np.argmax(abs(np.cross(b-a,c-a)),1)
        # Per-face survey coordinates inside clean planes of the reference.
        ids=np.arange(len(n))
        u=q[ids,:,(n+1)%3];v=q[ids,:,(n+2)%3]
        m=(q[:,:,1].mean(1)>.72)
        cu,cv=730+(i%3)*107,330+(i%2)*144
        uv=np.stack([cu+u*44,cv-v*59],2)
        uv[m]=np.stack([309+u[m]*27,101-v[m]*14],2)
        yield tri,uv/1024

def drop():
    rng=np.random.default_rng(546)
    p=norm(rng.normal(size=(310,3)))
    p/=np.power(np.sum(abs(p)**3.4,axis=1,keepdims=True),1/3.4)
    p*=rng.uniform(.96,1.04,(len(p),1))
    p*=np.array([.125,.083,.092])
    p[:,1]+=.24*p[:,0]
    hull=ConvexHull(p)
    f=hull.simplices.copy();a,b,c=p[f].transpose(1,0,2)
    flip=(np.cross(b-a,c-a)*hull.equations[:,:3]).sum(1)<0
    f[flip]=f[flip,::-1]
    t=p[f]
    for _ in range(2):
        a,b,c=t.transpose(1,0,2);d=(a+b)/2;e=(b+c)/2;g=(a+c)/2
        t=np.vstack([np.stack(q,1) for q in [(a,d,g),(b,e,d),(c,g,e),(d,e,g)]])
    p,f=np.unique(t.reshape(-1,3),axis=0,return_inverse=True)
    t=reduced(p*(1+rng.uniform(-.037,.037,(len(p),1))),f.reshape(-1,3),596)
    return t*.25/np.ptp(t[:,:,0])
if __name__=='__main__':
    p,f=cloth()
    blocks=ore()
    for i,(suffix,budget,cap) in enumerate([('',6990,2490),('m',2190,800),('f',500,200)]):
        extras=list(crags(2-i))
        budget-=18
        budget-=sum(len(t) for t,u in extras)
        tri=reduced(*(cloth(43,38) if i==2 else cloth(101,89) if i==1 else (p,f)),budget)
        tri=anchor_depressions(tri)
        s=np.array([3.2,2.35,1.9])/np.ptp(tri,axis=(0,1))
        shift=[-1.6,-.8,-.95]-tri.min((0,1))*s
        np.savez(cache/("scale"+suffix+".npz"),s=s,offset=shift)
        body=np.vstack([tri*s+shift]+[t for t,u in extras])
        body=np.clip(body,[-1.6,-.8,-.95],[1.6,1.55,.95])
        store('VN1'+suffix,body,'body',uvs=np.vstack([uv(tri,'body')]+[u for t,u in extras]))
        budgets=[[1240]+[136]*9,[304,58,86,48,86,42,48,44,42,42],[64,14,24,12,24,10,12,12,10,10]][i]
        items=[reduced(*o,b) for o,b in zip(blocks,budgets)]
        # A low-poly hull loses its high silver facet when collapsed.
        if i==2:
            for j in [2,6]:
                items[j+1][:,:,2]+=.017
        store('VN1o'+suffix,np.vstack(items)*s+shift,'ore',np.vstack(items))
    store('VN1p',drop(),'pickup')
