from form import *
import json
def small(k,l):
    return l==2 and (k.startswith('S') or k.startswith('P') and not k.endswith('_0'))
def kind(k):
    return 'body' if k in rocks else 'ore' if k[0] in 'NP' or k=='drop' else 'sand'
# Shared, constant-density triangle charts. Vertex colours are linear.
regions={'body':(6,6,620),'ore':(642,6,374),'sand':(642,398,374)}
def project(t,k,parts):
    a,b,c=t.transpose(1,0,2)
    raw=np.cross(b-a,c-a)
    norm=unit(raw)
    i=abs(norm).argmax(1)
    u=unit(np.cross(norm,np.eye(3)[(i+2)%3]))
    v=np.cross(norm,u)
    xy=np.stack([(t*u[:,None]).sum(2),(t*v[:,None]).sum(2)],2)*300
    if k=='I':
        front=norm[:,2]>.38
        xy[front]=t[front,:,:2]*[300,-300]+[303,300]
    x,y,w=regions[kind(k)]
    span=np.ptp(xy,1)
    assert span.max()<w,(k,span.max())
    phase=np.mod(xy.min(1),w-span)
    if k=='I':phase[front]=xy[front].min(1)
    uv=(xy-xy.min(1)[:,None]+phase[:,None]+[x,y])/1024
    color=np.ones_like(t)
    n=np.repeat(norm[:,None,:],3,axis=1)
    if k in rocks:
        pos=t.reshape(-1,3)
        occ=np.ones(len(pos));rust=occ.copy()
        for j,lods in parts.items():
            if k==j or j=='drop' or j.startswith(('P','N')):continue
            q=lods[2]
            ok=((pos>q.min((0,1))-.17)&(pos<q.max((0,1))+.17)).all(1)
            if ok.any():
                e=ConvexHull(q.reshape(-1,3)).equations
                dest=occ if j in rocks else rust
                dest[ok]=np.minimum(dest[ok],(pos[ok]@e[:,:3].T+e[:,3]).max(1))
        clip=lambda a:np.clip(a,0,1)
        val=color.reshape(-1,3)
        val*=1-.57*clip((.14-occ)/.19)[:,None]
        if k=='I':
            val*=[.41,.45,.49]
            for x,y,w,h in pits:
                d=1-((pos[:,0]-x)/w)**2-((pos[:,1]-y)/h)**2
                val*=1-.55*clip(d[:,None])
            stain=clip((.055-abs(occ))/.038)
        else:
            stain=clip((.052-abs(rust))/.032)
        val*=1+stain[:,None]*[.24,-.22,-.42]
        if k!='I' and len(t)>100:
            # Narrow bevel facets carry the chipped edge. Do not brighten large faces.
            shortest=np.linalg.norm(raw,axis=1)/np.linalg.norm(t-np.roll(t,1,1),axis=2).max(1)
            color[shortest<.019]*=[1.67,1.64,1.52]
            points,ids=np.unique(pos,axis=0,return_inverse=True)
            total=np.zeros_like(points)
            np.add.at(total,ids,np.repeat(raw,3,axis=0))
            smooth=unit(total)[ids].reshape(t.shape)
            n=unit(.78*n+.22*smooth)
    elif kind(k)=='ore':
        shade=.76+.22*np.cos(np.round(norm*12)@[12,31,5])
        color*=shade[:,None,None]
    return uv,n,np.clip(color/1.75,0,1)
def make():
    parts=assemble()

    for l,suffix in enumerate(('','m','f')):
        for name,keys in [('VN1',list(rocks)),('VN1o',[k for k in parts if k not in rocks and k!='drop']),('VN1p',['drop'])]:
            if suffix and name=='VN1p':continue
            geom=[];st=[];ns=[];colors=[];spans={}
            for k in keys:
                if small(k,l):continue
                t=parts[k][l];base=parts[k][0]
                uv,n,col=project(t,k,parts);colors.append(col)
                spans[k]=[sum(map(len,geom)),len(t)]
                geom.append(t);st.append(uv);ns.append(n)
            p=np.rint(np.vstack(geom)*10000).astype('<i2')
            print(name+suffix,len(p))
            np.savez(cache/(name+suffix+'.npz'),p=p,uv=np.vstack(st),norm=np.vstack(ns),color=np.vstack(colors),spans=json.dumps(spans))
    return parts
if __name__=='__main__':make()
